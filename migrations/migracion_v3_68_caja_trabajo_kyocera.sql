-- v3.68 (3-dic-2026) · Hojas de caja impresas en la Kyocera por la compu del taller.
-- La app dibuja la hoja (PNG carta acostada, 150 dpi) y la deja en caja_trabajo.
-- El ayudante de la ProBook (v6) la toma con su contraseña y la imprime en la
-- Kyocera a tamaño real. Si falla, la caja NO se toca (ya está anotada): se
-- vuelve a sacar desde la app.

CREATE TABLE IF NOT EXISTS public.caja_trabajo (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  caja_id      uuid NOT NULL REFERENCES public.etiqueta_caja(id),
  png          text NOT NULL CHECK (length(png) BETWEEN 100 AND 3000000),
  nombre       text,
  estado       text NOT NULL DEFAULT 'pendiente' CHECK (estado IN ('pendiente', 'imprimiendo', 'impreso', 'error', 'cancelado')),
  mensaje      text,
  pedido_por   text DEFAULT public._etiqueta_bolsa_quien(),
  creado_en    timestamptz NOT NULL DEFAULT now(),
  tomado_en    timestamptz,
  terminado_en timestamptz
);
CREATE INDEX IF NOT EXISTS caja_trabajo_pendiente_idx ON public.caja_trabajo (creado_en) WHERE estado = 'pendiente';
CREATE INDEX IF NOT EXISTS caja_trabajo_caja_idx ON public.caja_trabajo (caja_id);
ALTER TABLE public.caja_trabajo ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS biz_select ON public.caja_trabajo;
DROP POLICY IF EXISTS biz_insert ON public.caja_trabajo;
CREATE POLICY biz_select ON public.caja_trabajo FOR SELECT TO authenticated
  USING (public.current_user_role() = ANY (ARRAY['admin','operador']));
CREATE POLICY biz_insert ON public.caja_trabajo FOR INSERT TO authenticated
  WITH CHECK (public.current_user_role() = ANY (ARRAY['admin','operador']) AND estado = 'pendiente');
REVOKE ALL ON public.caja_trabajo FROM anon;
REVOKE UPDATE, DELETE, TRUNCATE ON public.caja_trabajo FROM authenticated;

-- El ayudante toma la siguiente hoja (solo con su contraseña).
CREATE OR REPLACE FUNCTION public.caja_trabajo_tomar(p_token text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE t public.caja_trabajo;
BEGIN
  IF p_token IS NULL OR NOT EXISTS (
       SELECT 1 FROM public.app_secreto WHERE clave = 'etiqueta_impresora_token' AND valor = p_token) THEN
    RAISE EXCEPTION 'no autorizado' USING ERRCODE = '42501';
  END IF;
  -- Hojas de cajas que se borraron antes de imprimir: no salen.
  UPDATE public.caja_trabajo w SET estado = 'cancelado', terminado_en = now(), mensaje = 'La caja se borró antes de imprimir'
    FROM public.etiqueta_caja c
   WHERE w.caja_id = c.id AND w.estado = 'pendiente' AND c.anulada;
  -- Lo que quedó «imprimiendo» más de 10 min (se apagó la compu a medias) vuelve a la cola.
  UPDATE public.caja_trabajo SET estado = 'pendiente', tomado_en = NULL
   WHERE estado = 'imprimiendo' AND tomado_en < now() - interval '10 minutes';
  SELECT * INTO t FROM public.caja_trabajo
   WHERE estado = 'pendiente' ORDER BY creado_en LIMIT 1 FOR UPDATE SKIP LOCKED;
  IF NOT FOUND THEN RETURN NULL; END IF;
  UPDATE public.caja_trabajo SET estado = 'imprimiendo', tomado_en = now() WHERE id = t.id;
  RETURN jsonb_build_object('id', t.id, 'nombre', COALESCE(t.nombre, 'Hoja de caja'), 'png', t.png);
END $$;

-- El ayudante avisa cómo le fue.
CREATE OR REPLACE FUNCTION public.caja_trabajo_terminar(p_token text, p_id uuid, p_ok boolean, p_mensaje text DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF p_token IS NULL OR NOT EXISTS (
       SELECT 1 FROM public.app_secreto WHERE clave = 'etiqueta_impresora_token' AND valor = p_token) THEN
    RAISE EXCEPTION 'no autorizado' USING ERRCODE = '42501';
  END IF;
  UPDATE public.caja_trabajo SET estado = CASE WHEN p_ok THEN 'impreso' ELSE 'error' END,
         mensaje = left(p_mensaje, 300), terminado_en = now()
   WHERE id = p_id AND estado = 'imprimiendo';
  IF NOT FOUND THEN RAISE EXCEPTION 'Esa hoja no estaba imprimiéndose'; END IF;
  RETURN jsonb_build_object('id', p_id, 'ok', p_ok);
END $$;

-- Cancelar desde la app lo que todavía no tomó la compu del taller.
CREATE OR REPLACE FUNCTION public.caja_trabajo_cancelar(p_ids uuid[]) RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE n integer;
BEGIN
  IF COALESCE(public.current_user_role(), '') NOT IN ('admin', 'operador') THEN
    RAISE EXCEPTION 'no autorizado' USING ERRCODE = '42501';
  END IF;
  UPDATE public.caja_trabajo SET estado = 'cancelado', terminado_en = now(), mensaje = 'Cancelada desde la app'
   WHERE id = ANY (p_ids) AND estado = 'pendiente';
  GET DIAGNOSTICS n = ROW_COUNT;
  RETURN n;
END $$;

REVOKE ALL ON FUNCTION public.caja_trabajo_tomar(text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.caja_trabajo_terminar(text, uuid, boolean, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.caja_trabajo_cancelar(uuid[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.caja_trabajo_tomar(text) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.caja_trabajo_terminar(text, uuid, boolean, text) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.caja_trabajo_cancelar(uuid[]) TO authenticated;

INSERT INTO public._migraciones (nombre, aplicada_en)
SELECT 'migracion_v3_68_caja_trabajo_kyocera.sql', now()
WHERE NOT EXISTS (SELECT 1 FROM public._migraciones WHERE nombre = 'migracion_v3_68_caja_trabajo_kyocera.sql');
