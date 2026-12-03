-- v3.69 (3-dic-2026) · La app muestra si la Kyocera del taller está lista y no
-- deja sacar hojas de caja si está apagada (Javier). El ayudante v7 manda el
-- estado de la Kyocera junto con el de la Brother; queda en la fila 'kyocera'
-- de etiqueta_impresora_estado. El ayudante v6 sigue funcionando (no manda esos
-- datos: la fila 'kyocera' no se toca).
DROP FUNCTION IF EXISTS public.etiqueta_impresora_reportar(text, text, text, integer, text, integer);
CREATE OR REPLACE FUNCTION public.etiqueta_impresora_reportar(
  p_token text, p_estado text, p_mensaje text DEFAULT NULL, p_cola integer DEFAULT 0,
  p_equipo text DEFAULT NULL, p_version integer DEFAULT NULL,
  p_kyocera text DEFAULT NULL, p_kyocera_mensaje text DEFAULT NULL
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
  INSERT INTO public.etiqueta_impresora_estado (id, estado, mensaje, trabajos_en_cola, equipo, version, actualizado_en)
  VALUES ('brother', p_estado, left(p_mensaje, 200), GREATEST(COALESCE(p_cola, 0), 0), left(p_equipo, 60), p_version, now())
  ON CONFLICT (id) DO UPDATE SET estado = EXCLUDED.estado, mensaje = EXCLUDED.mensaje,
    trabajos_en_cola = EXCLUDED.trabajos_en_cola, equipo = EXCLUDED.equipo,
    version = EXCLUDED.version, actualizado_en = now();
  IF p_kyocera IS NOT NULL THEN
    INSERT INTO public.etiqueta_impresora_estado (id, estado, mensaje, trabajos_en_cola, equipo, version, actualizado_en)
    VALUES ('kyocera', p_kyocera, left(p_kyocera_mensaje, 200),
            (SELECT count(*) FROM public.caja_trabajo WHERE estado IN ('pendiente', 'imprimiendo'))::integer,
            left(p_equipo, 60), p_version, now())
    ON CONFLICT (id) DO UPDATE SET estado = EXCLUDED.estado, mensaje = EXCLUDED.mensaje,
      trabajos_en_cola = EXCLUDED.trabajos_en_cola, equipo = EXCLUDED.equipo,
      version = EXCLUDED.version, actualizado_en = now();
  END IF;
END $$;
REVOKE ALL ON FUNCTION public.etiqueta_impresora_reportar(text, text, text, integer, text, integer, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.etiqueta_impresora_reportar(text, text, text, integer, text, integer, text, text) TO anon, authenticated;

INSERT INTO public._migraciones (nombre, aplicada_en)
SELECT 'migracion_v3_69_kyocera_estado.sql', now()
WHERE NOT EXISTS (SELECT 1 FROM public._migraciones WHERE nombre = 'migracion_v3_69_kyocera_estado.sql');
