-- ============================================================================
-- v3.121 · ETIQUETA K NUEVA: ASIGNARLE PRENDA, TALLA, CANTIDAD Y ESTADO AL ESCANEARLA
-- Pedido de Javier, 22-dic: «que la cámara de QR, cuando escanee un sticker nuevo,
-- ahí pueda asignarle una cantidad de una determinada prenda y el estado que está,
-- escribiendo en una caja o que me sugiera según los últimos que haya elegido».
-- ESCRITA, NO APLICADA. Se aplica solo con el «dale» de Javier.
--
--  · Las etiquetas K de la compu (KAA–KFX) y las de la app que salieron SIN
--    bulto (sin corte / bodega) se pueden asignar al escanearlas: prenda, color,
--    talla, cantidad y estado (texto libre: «limpia», «plancha», …).
--  · Queda quién y cuándo. Corregir = nueva asignación; la anterior queda en el
--    historial marcada como reemplazada. Quitar = se anula (nunca se borra).
--  · Una K que ya es de un bulto con corte NO se asigna aquí (se ve el bulto).
--  · NO mueve bodega, NO crea bultos, NO anota operaciones ni pago.
--  · Los QR de KAA–KFX (qr_id8) se llenan aparte, con el script que vive junto
--    a reserva.csv (fuera del repo, porque son los id reservados).
--
-- Se deshace (en este orden):
--   1) DROP FUNCTION public.etiqueta_k_asignar(text, text, text, text, integer, text, text);
--      DROP FUNCTION public.etiqueta_k_quitar_asignacion(text, text);
--   2) las columnas nuevas de etiqueta_k (prenda, color, talla, estado,
--      asignado_por, asignado_en) y la tabla etiqueta_k_asignacion se pueden
--      dejar (no estorban); si se quieren quitar:
--      ALTER TABLE public.etiqueta_k DROP COLUMN prenda, DROP COLUMN color, DROP COLUMN talla,
--        DROP COLUMN estado, DROP COLUMN asignado_por, DROP COLUMN asignado_en;
--      DROP TABLE public.etiqueta_k_asignacion;
--   3) UPDATE public._migraciones … (o dejar la línea: solo es un registro).
-- ============================================================================

-- 1) Lo vigente, en la misma etiqueta (lo que lee la app).
ALTER TABLE public.etiqueta_k
  ADD COLUMN IF NOT EXISTS prenda       text,
  ADD COLUMN IF NOT EXISTS color        text,
  ADD COLUMN IF NOT EXISTS talla        text,
  ADD COLUMN IF NOT EXISTS estado       text,
  ADD COLUMN IF NOT EXISTS asignado_por text,
  ADD COLUMN IF NOT EXISTS asignado_en  timestamptz;

-- 2) El historial: cada asignación o corrección es una fila; nada se borra.
CREATE TABLE IF NOT EXISTS public.etiqueta_k_asignacion (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  codigo        text NOT NULL REFERENCES public.etiqueta_k (codigo),
  prenda        text NOT NULL,
  color         text,
  talla         text NOT NULL,
  cantidad      integer NOT NULL CHECK (cantidad BETWEEN 1 AND 500),
  estado        text,
  nota          text,
  usuario       text,
  creado_en     timestamptz NOT NULL DEFAULT now(),
  vigente       boolean NOT NULL DEFAULT true,
  reemplazada_en timestamptz,
  anulada       boolean NOT NULL DEFAULT false,
  anulada_en    timestamptz,
  anulada_por   text,
  anulada_motivo text
);
CREATE UNIQUE INDEX IF NOT EXISTS etiqueta_k_asignacion_vigente_uq
  ON public.etiqueta_k_asignacion (codigo) WHERE vigente;
CREATE INDEX IF NOT EXISTS etiqueta_k_asignacion_codigo_idx ON public.etiqueta_k_asignacion (codigo, creado_en);

ALTER TABLE public.etiqueta_k_asignacion ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS biz_select ON public.etiqueta_k_asignacion;
CREATE POLICY biz_select ON public.etiqueta_k_asignacion FOR SELECT TO authenticated
  USING (public.current_user_role() = ANY (ARRAY['admin','operador']));
REVOKE ALL ON public.etiqueta_k_asignacion FROM anon;
REVOKE INSERT, UPDATE, DELETE ON public.etiqueta_k_asignacion FROM authenticated;
GRANT SELECT ON public.etiqueta_k_asignacion TO authenticated;
DROP TRIGGER IF EXISTS trg_audit ON public.etiqueta_k_asignacion;
CREATE TRIGGER trg_audit AFTER INSERT OR UPDATE OR DELETE ON public.etiqueta_k_asignacion
  FOR EACH ROW EXECUTE FUNCTION public.fn_audit();

-- Texto parejo: sin espacios de más; talla «16» → «T16».
CREATE OR REPLACE FUNCTION public._etiqueta_k_txt(p text)
 RETURNS text LANGUAGE sql IMMUTABLE SET search_path TO '' AS $f$
  SELECT NULLIF(regexp_replace(btrim(COALESCE(p, '')), '\s+', ' ', 'g'), '')
$f$;

-- 3) Asignar o corregir.
CREATE OR REPLACE FUNCTION public.etiqueta_k_asignar(
  p_codigo text, p_prenda text, p_color text, p_talla text, p_cantidad integer,
  p_estado text DEFAULT NULL, p_nota text DEFAULT NULL)
 RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $f$
DECLARE k public.etiqueta_k; v_quien text := public._etiqueta_bolsa_quien();
  v_prenda text := public._etiqueta_k_txt(p_prenda);
  v_color  text := public._etiqueta_k_txt(p_color);
  v_talla  text := upper(public._etiqueta_k_txt(p_talla));
  v_estado text := lower(public._etiqueta_k_txt(p_estado));
  v_antes  public.etiqueta_k_asignacion; v_id uuid;
BEGIN
  IF COALESCE(public.current_user_role(), '') NOT IN ('admin', 'operador') THEN
    RAISE EXCEPTION 'no autorizado' USING ERRCODE = '42501';
  END IF;
  IF v_talla ~ '^[0-9]+$' THEN v_talla := 'T' || v_talla; END IF;
  IF v_prenda IS NULL THEN RAISE EXCEPTION 'Falta la prenda'; END IF;
  IF v_talla IS NULL THEN RAISE EXCEPTION 'Falta la talla'; END IF;
  IF p_cantidad IS NULL OR p_cantidad < 1 OR p_cantidad > 500 THEN RAISE EXCEPTION 'La cantidad va de 1 a 500'; END IF;

  SELECT * INTO k FROM public.etiqueta_k WHERE codigo = upper(btrim(p_codigo)) FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'No existe la etiqueta %', upper(btrim(p_codigo)); END IF;
  IF k.anulada THEN RAISE EXCEPTION 'La etiqueta % está anulada: no la use', k.codigo; END IF;
  -- Ya es de un bulto (K de la app sobre un corte, o del conteo del 21-nov: KAA–KCS).
  IF k.produccion_bulto_id IS NOT NULL
     OR EXISTS (SELECT 1 FROM public.produccion_bulto pb WHERE pb.etiqueta = k.codigo) THEN
    RAISE EXCEPTION 'La etiqueta % ya es de un bulto: se corrige en el bulto', k.codigo;
  END IF;

  -- Lo de antes queda como historial.
  SELECT * INTO v_antes FROM public.etiqueta_k_asignacion WHERE codigo = k.codigo AND vigente FOR UPDATE;
  IF FOUND THEN
    IF v_antes.prenda = v_prenda AND v_antes.color IS NOT DISTINCT FROM v_color AND v_antes.talla = v_talla
       AND v_antes.cantidad = p_cantidad AND v_antes.estado IS NOT DISTINCT FROM v_estado THEN
      RETURN jsonb_build_object('codigo', k.codigo, 'igual', true);
    END IF;
    UPDATE public.etiqueta_k_asignacion SET vigente = false, reemplazada_en = now() WHERE id = v_antes.id;
  END IF;

  INSERT INTO public.etiqueta_k_asignacion (codigo, prenda, color, talla, cantidad, estado, nota, usuario)
  VALUES (k.codigo, v_prenda, v_color, v_talla, p_cantidad, v_estado, public._etiqueta_k_txt(p_nota), v_quien)
  RETURNING id INTO v_id;

  -- K de la compu: la cantidad va a etiqueta_k.cantidad. K de la app: se respeta la que
  -- traía su tanda (cuenta de bodega); la asignada queda en el historial.
  UPDATE public.etiqueta_k
     SET prenda = v_prenda, color = v_color, talla = v_talla, estado = v_estado,
         cantidad = CASE WHEN fuente = 'pc' THEN p_cantidad ELSE cantidad END,
         asignado_por = v_quien, asignado_en = now()
   WHERE codigo = k.codigo;

  RETURN jsonb_build_object('codigo', k.codigo, 'asignacion', v_id, 'corregida', v_antes.id IS NOT NULL);
END $f$;
REVOKE ALL ON FUNCTION public.etiqueta_k_asignar(text, text, text, text, integer, text, text) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.etiqueta_k_asignar(text, text, text, text, integer, text, text) TO authenticated;

-- 4) Quitar la asignación (me equivoqué de etiqueta). Queda anulada en el historial.
CREATE OR REPLACE FUNCTION public.etiqueta_k_quitar_asignacion(p_codigo text, p_motivo text DEFAULT NULL)
 RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $f$
DECLARE k public.etiqueta_k; v_quien text := public._etiqueta_bolsa_quien(); v_n integer;
BEGIN
  IF COALESCE(public.current_user_role(), '') NOT IN ('admin', 'operador') THEN
    RAISE EXCEPTION 'no autorizado' USING ERRCODE = '42501';
  END IF;
  SELECT * INTO k FROM public.etiqueta_k WHERE codigo = upper(btrim(p_codigo)) FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'No existe la etiqueta %', upper(btrim(p_codigo)); END IF;
  UPDATE public.etiqueta_k_asignacion
     SET vigente = false, anulada = true, anulada_en = now(), anulada_por = v_quien,
         anulada_motivo = public._etiqueta_k_txt(p_motivo)
   WHERE codigo = k.codigo AND vigente;
  GET DIAGNOSTICS v_n = ROW_COUNT;
  UPDATE public.etiqueta_k
     SET prenda = NULL, color = NULL, talla = NULL, estado = NULL,
         cantidad = CASE WHEN fuente = 'pc' THEN NULL ELSE cantidad END,
         asignado_por = v_quien, asignado_en = now()
   WHERE codigo = k.codigo AND v_n > 0;
  RETURN jsonb_build_object('codigo', k.codigo, 'quitada', v_n > 0);
END $f$;
REVOKE ALL ON FUNCTION public.etiqueta_k_quitar_asignacion(text, text) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.etiqueta_k_quitar_asignacion(text, text) TO authenticated;

INSERT INTO public._migraciones (nombre, aplicada_en)
SELECT 'migracion_v3_121_k_asignar.sql', now()
WHERE NOT EXISTS (SELECT 1 FROM public._migraciones WHERE nombre = 'migracion_v3_121_k_asignar.sql');
