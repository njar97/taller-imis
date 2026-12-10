-- v3.72 (10-dic-2026) · Ver y limpiar la COLA DE IMPRESIÓN desde la app (Javier).
-- Antes la app solo sabía CUÁNTOS trabajos había en la cola de la compu del taller;
-- si uno se trababa («Paused, Error») había que quitarlo desde una PC.
-- Ahora:
--   1. El ayudante (v10) reporta la LISTA de trabajos de la Brother y de la Kyocera
--      (columna cola_detalle: [{id, nombre, estado, paginas, total, enviado}]).
--   2. La app deja ÓRDENES en impresora_orden: quitar un trabajo, quitar todos
--      o seguir (reanudar) uno detenido. El ayudante las toma con su contraseña,
--      las cumple en Windows y dice cómo le fue.
-- El ayudante v9 sigue funcionando: no manda la lista ni toma órdenes.

ALTER TABLE public.etiqueta_impresora_estado ADD COLUMN IF NOT EXISTS cola_detalle jsonb;

CREATE TABLE IF NOT EXISTS public.impresora_orden (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  impresora    text NOT NULL CHECK (impresora IN ('brother', 'kyocera')),
  accion       text NOT NULL CHECK (accion IN ('quitar', 'quitar_todos', 'seguir')),
  trabajo_id   integer,              -- id del trabajo en Windows; NULL con quitar_todos
  trabajo_nombre text,
  estado       text NOT NULL DEFAULT 'pendiente' CHECK (estado IN ('pendiente', 'hecha', 'fallo')),
  mensaje      text,
  pedido_por   text DEFAULT public._etiqueta_bolsa_quien(),
  creado_en    timestamptz NOT NULL DEFAULT now(),
  terminado_en timestamptz,
  CHECK ((accion = 'quitar_todos') = (trabajo_id IS NULL))
);
CREATE INDEX IF NOT EXISTS impresora_orden_pendiente_idx ON public.impresora_orden (creado_en) WHERE estado = 'pendiente';
ALTER TABLE public.impresora_orden ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS biz_select ON public.impresora_orden;
DROP POLICY IF EXISTS biz_insert ON public.impresora_orden;
CREATE POLICY biz_select ON public.impresora_orden FOR SELECT TO authenticated
  USING (public.current_user_role() = ANY (ARRAY['admin','operador']));
CREATE POLICY biz_insert ON public.impresora_orden FOR INSERT TO authenticated
  WITH CHECK (public.current_user_role() = ANY (ARRAY['admin','operador']) AND estado = 'pendiente');
REVOKE ALL ON public.impresora_orden FROM anon;
REVOKE UPDATE, DELETE, TRUNCATE ON public.impresora_orden FROM authenticated;

-- El ayudante toma las órdenes pendientes (las de más de 10 min se dan por vencidas:
-- la cola ya cambió y quitar un número viejo podría tocar otro trabajo).
CREATE OR REPLACE FUNCTION public.impresora_orden_tomar(p_token text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE r jsonb;
BEGIN
  IF p_token IS NULL OR NOT EXISTS (
       SELECT 1 FROM public.app_secreto WHERE clave = 'etiqueta_impresora_token' AND valor = p_token) THEN
    RAISE EXCEPTION 'no autorizado' USING ERRCODE = '42501';
  END IF;
  UPDATE public.impresora_orden SET estado = 'fallo', mensaje = 'Vencida: la compu del taller no la tomó a tiempo', terminado_en = now()
   WHERE estado = 'pendiente' AND creado_en < now() - interval '10 minutes';
  SELECT COALESCE(jsonb_agg(jsonb_build_object('id', id, 'impresora', impresora, 'accion', accion,
           'trabajo_id', trabajo_id, 'trabajo_nombre', trabajo_nombre) ORDER BY creado_en), '[]'::jsonb)
    INTO r FROM public.impresora_orden WHERE estado = 'pendiente';
  RETURN r;
END $$;

CREATE OR REPLACE FUNCTION public.impresora_orden_terminar(p_token text, p_id uuid, p_ok boolean, p_mensaje text DEFAULT NULL)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF p_token IS NULL OR NOT EXISTS (
       SELECT 1 FROM public.app_secreto WHERE clave = 'etiqueta_impresora_token' AND valor = p_token) THEN
    RAISE EXCEPTION 'no autorizado' USING ERRCODE = '42501';
  END IF;
  UPDATE public.impresora_orden SET estado = CASE WHEN p_ok THEN 'hecha' ELSE 'fallo' END,
         mensaje = left(p_mensaje, 300), terminado_en = now()
   WHERE id = p_id AND estado = 'pendiente';
END $$;

-- El reporte del estado ahora puede traer la lista de trabajos de cada impresora.
DROP FUNCTION IF EXISTS public.etiqueta_impresora_reportar(text, text, text, integer, text, integer, text, text);
CREATE OR REPLACE FUNCTION public.etiqueta_impresora_reportar(
  p_token text, p_estado text, p_mensaje text DEFAULT NULL, p_cola integer DEFAULT 0,
  p_equipo text DEFAULT NULL, p_version integer DEFAULT NULL,
  p_kyocera text DEFAULT NULL, p_kyocera_mensaje text DEFAULT NULL,
  p_cola_brother jsonb DEFAULT NULL, p_cola_kyocera jsonb DEFAULT NULL
) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF p_token IS NULL OR NOT EXISTS (
       SELECT 1 FROM public.app_secreto WHERE clave = 'etiqueta_impresora_token' AND valor = p_token) THEN
    RAISE EXCEPTION 'no autorizado' USING ERRCODE = '42501';
  END IF;
  IF p_estado IS NULL OR p_estado NOT IN ('lista', 'desconectada', 'error', 'no_instalada') THEN
    RAISE EXCEPTION 'estado no válido';
  END IF;
  IF p_kyocera IS NOT NULL AND p_kyocera NOT IN ('lista', 'desconectada', 'error', 'no_instalada') THEN
    RAISE EXCEPTION 'estado de la Kyocera no válido';
  END IF;
  IF p_cola_brother IS NOT NULL AND (jsonb_typeof(p_cola_brother) <> 'array' OR length(p_cola_brother::text) > 20000) THEN
    RAISE EXCEPTION 'lista de la cola no válida';
  END IF;
  IF p_cola_kyocera IS NOT NULL AND (jsonb_typeof(p_cola_kyocera) <> 'array' OR length(p_cola_kyocera::text) > 20000) THEN
    RAISE EXCEPTION 'lista de la cola no válida';
  END IF;
  INSERT INTO public.etiqueta_impresora_estado (id, estado, mensaje, trabajos_en_cola, equipo, version, cola_detalle, actualizado_en)
  VALUES ('brother', p_estado, left(p_mensaje, 200), GREATEST(COALESCE(p_cola, 0), 0), left(p_equipo, 60), p_version, p_cola_brother, now())
  ON CONFLICT (id) DO UPDATE SET estado = EXCLUDED.estado, mensaje = EXCLUDED.mensaje,
    trabajos_en_cola = EXCLUDED.trabajos_en_cola, equipo = EXCLUDED.equipo,
    version = EXCLUDED.version, cola_detalle = EXCLUDED.cola_detalle, actualizado_en = now();
  IF p_kyocera IS NOT NULL THEN
    INSERT INTO public.etiqueta_impresora_estado (id, estado, mensaje, trabajos_en_cola, equipo, version, cola_detalle, actualizado_en)
    VALUES ('kyocera', p_kyocera, left(p_kyocera_mensaje, 200),
            COALESCE(jsonb_array_length(p_cola_kyocera),
                     (SELECT count(*) FROM public.caja_trabajo WHERE estado IN ('pendiente', 'imprimiendo'))::integer),
            left(p_equipo, 60), p_version, p_cola_kyocera, now())
    ON CONFLICT (id) DO UPDATE SET estado = EXCLUDED.estado, mensaje = EXCLUDED.mensaje,
      trabajos_en_cola = EXCLUDED.trabajos_en_cola, equipo = EXCLUDED.equipo,
      version = EXCLUDED.version, cola_detalle = EXCLUDED.cola_detalle, actualizado_en = now();
  END IF;
END $$;

REVOKE ALL ON FUNCTION public.etiqueta_impresora_reportar(text, text, text, integer, text, integer, text, text, jsonb, jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.etiqueta_impresora_reportar(text, text, text, integer, text, integer, text, text, jsonb, jsonb) TO anon, authenticated;
REVOKE ALL ON FUNCTION public.impresora_orden_tomar(text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.impresora_orden_terminar(text, uuid, boolean, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.impresora_orden_tomar(text) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.impresora_orden_terminar(text, uuid, boolean, text) TO anon, authenticated;

INSERT INTO public._migraciones (nombre, aplicada_en)
SELECT 'migracion_v3_72_cola_impresion_ordenes.sql', now()
WHERE NOT EXISTS (SELECT 1 FROM public._migraciones WHERE nombre = 'migracion_v3_72_cola_impresion_ordenes.sql');
