-- ============================================================================
-- v3.74 · TOPE DE ETIQUETAS POR FALTA DE TELA + lista general «Revisar»  (12-dic-2026)
-- Los topes salen de la SIMULACIÓN de tela por lista (papel, aparte de la realidad):
--   _LAIP_uniformes_2026\planificacion\guia_corte_11dic\simulacion_tela_v4_por_lista_12dic.py
-- Van en PRENDAS; la etiqueta va por bolsa de 2, así que el impar baja (tope / 2 entero).
-- Sin DELETE: un tope se quita con activo = false.
-- PARTE A (no cambia nada de lo que está en vivo): tabla + datos.
-- PARTE B (ES LA PUESTA EN VIVO, solo con el «dale» de Javier): la función que bloquea.
-- ============================================================================

-- ── PARTE A ────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.etiqueta_bolsa_tope (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  temporada_id  uuid NOT NULL REFERENCES public.temporada(id),
  proveedor_id  uuid NOT NULL REFERENCES public.proveedor(id),
  prenda        text NOT NULL,
  color         text NOT NULL,
  talla         text NOT NULL,
  tope_prendas  integer NOT NULL CHECK (tope_prendas >= 0),
  motivo        text NOT NULL DEFAULT 'Falta de tela (simulación por lista)',
  activo        boolean NOT NULL DEFAULT true,
  creado_por    text,
  creado_en     timestamptz NOT NULL DEFAULT now(),
  UNIQUE (temporada_id, proveedor_id, prenda, color, talla)
);
ALTER TABLE public.etiqueta_bolsa_tope ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS biz_select ON public.etiqueta_bolsa_tope;
DROP POLICY IF EXISTS adm_insert ON public.etiqueta_bolsa_tope;
DROP POLICY IF EXISTS adm_update ON public.etiqueta_bolsa_tope;
CREATE POLICY biz_select ON public.etiqueta_bolsa_tope FOR SELECT TO authenticated USING (public.current_user_role() = ANY (ARRAY['admin','operador']));
CREATE POLICY adm_insert ON public.etiqueta_bolsa_tope FOR INSERT TO authenticated WITH CHECK (public.current_user_role() = 'admin');
CREATE POLICY adm_update ON public.etiqueta_bolsa_tope FOR UPDATE TO authenticated USING (public.current_user_role() = 'admin') WITH CHECK (public.current_user_role() = 'admin');
REVOKE ALL ON public.etiqueta_bolsa_tope FROM anon;
REVOKE DELETE, TRUNCATE ON public.etiqueta_bolsa_tope FROM authenticated;

-- Topes de la simulación v4 por lista (12-dic-2026). Solo donde el tope es menor que el pedido.
INSERT INTO public.etiqueta_bolsa_tope (temporada_id, proveedor_id, prenda, color, talla, tope_prendas, creado_por)
SELECT '6409c652-6a77-4991-ac9d-6e4262a036da'::uuid, p.id, x.prenda, x.color, x.talla, x.tope, 'claude · simulación de tela por lista 12-dic-2026'
FROM (VALUES
  ('NELSON', 'CAMISA', 'BLANCA', 'T16', 821),
  ('NELSON', 'FALDA', 'AZUL', 'T16', 323),
  ('NELSON', 'FALDA C/ ELÁSTICO', 'AZUL', 'T6', 0),
  ('NELSON', 'FALDA C/ ELÁSTICO', 'AZUL', 'T8', 0),
  ('NELSON', 'SHORT', 'AZUL', 'T6', 4),
  ('NELSON', 'SHORT', 'AZUL', 'T8', 0),
  ('AMERICA', 'CAMISA', 'CELESTE', 'T10', 109),
  ('AMERICA', 'FALDA', 'AZUL', 'T16', 111),
  ('AMERICA', 'PANTALÓN', 'AZUL', 'T14', 289),
  ('AMERICA', 'FALDA C/ ELÁSTICO', 'AZUL', 'T6', 0),
  ('AMERICA', 'FALDA C/ ELÁSTICO', 'AZUL', 'T10', 0),
  ('AMERICA', 'SHORT', 'AZUL', 'T10', 1),
  ('IMIS', 'CAMISA', 'CELESTE', 'T10', 226),
  ('IMIS', 'FALDA', 'AZUL', 'T16', 321),
  ('IMIS', 'FALDA', 'BEIGE', 'T20', 398),
  ('IMIS', 'FALDA C/ ELÁSTICO', 'AZUL', 'T6', 0),
  ('IMIS', 'FALDA C/ ELÁSTICO', 'AZUL', 'T10', 0),
  ('IMIS', 'SHORT', 'AZUL', 'T6', 0),
  ('IMIS', 'SHORT', 'AZUL', 'T10', 0)
) AS x(codigo, prenda, color, talla, tope)
JOIN public.proveedor p ON p.codigo = x.codigo
ON CONFLICT (temporada_id, proveedor_id, prenda, color, talla) DO NOTHING;

-- ── PARTE B · PUESTA EN VIVO (no correr sin el «dale») ──────────────────────
ALTER TABLE public.etiqueta_bolsa_impresion ADD COLUMN IF NOT EXISTS paso_tope boolean NOT NULL DEFAULT false;

DROP FUNCTION IF EXISTS public.etiqueta_bolsa_imprimir(uuid, uuid, text, text, text, integer, integer, text, text);
CREATE OR REPLACE FUNCTION public.etiqueta_bolsa_imprimir(
  p_temporada uuid, p_proveedor uuid, p_prenda text, p_color text, p_talla text, p_n integer,
  p_contadas integer DEFAULT NULL, p_origen text DEFAULT NULL, p_de_donde text DEFAULT NULL,
  p_pasar_tope boolean DEFAULT false)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
DECLARE v record; b record; v_cod text; v_id uuid; v_nuevas integer; v_libre numeric; v_sin integer;
  v_hay boolean := false; v_entran integer := 0; v_apart integer := 0; v_enc integer := 0;
  v_resto integer := 0; v_mov uuid; v_conteo uuid; v_key text; v_nombre text; v_quien text; v_revisar boolean := false;
  v_tope integer; v_tope_b integer; v_paso boolean := false;
BEGIN
  IF p_n IS NULL OR p_n < 1 OR p_n > 500 THEN
    RAISE EXCEPTION 'La cantidad tiene que ser de 1 a 500';
  END IF;
  PERFORM pg_advisory_xact_lock(hashtext('etq_bolsa|' || p_temporada || '|' || p_proveedor || '|' || p_prenda || '|' || p_color || '|' || p_talla));
  SELECT codigo_mined INTO v_cod FROM public.proveedor WHERE id = p_proveedor;
  IF COALESCE(v_cod, '') = '' THEN
    RAISE EXCEPTION 'A ese proveedor le falta el código del MINED';
  END IF;
  SELECT * INTO v FROM public.vw_etiqueta_bolsa_cuenta
   WHERE temporada_id = p_temporada AND proveedor_id = p_proveedor
     AND prenda = p_prenda AND color = p_color AND talla = p_talla AND activo;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Esa prenda y talla no está en el pedido de ese proveedor';
  END IF;
  IF v.ultimo + p_n > v.bolsas THEN
    RAISE EXCEPTION 'Solo faltan % etiquetas (el pedido lleva % bolsas)', v.bolsas - v.ultimo, v.bolsas;
  END IF;
  -- v3.74: tope por falta de tela (simulación). Bolsa de 2: el impar baja. Solo admin lo pasa.
  SELECT t.tope_prendas INTO v_tope FROM public.etiqueta_bolsa_tope t
   WHERE t.temporada_id = p_temporada AND t.proveedor_id = p_proveedor
     AND t.prenda = p_prenda AND t.color = p_color AND t.talla = p_talla AND t.activo;
  IF FOUND THEN
    v_tope_b := LEAST(v.bolsas, v_tope / 2);
    IF v.ultimo + p_n > v_tope_b THEN
      IF COALESCE(p_pasar_tope, false) AND public.current_user_role() = 'admin' THEN
        v_paso := true;
      ELSE
        RAISE EXCEPTION 'Tope por falta de tela: % bolsas (van %). El resto no se hace por falta de tela; solo Javier puede pasarlo.', v_tope_b, v.ultimo;
      END IF;
    END IF;
  END IF;
  v_quien := public._etiqueta_bolsa_quien();
  v_nuevas := LEAST((v.ultimo + p_n) * 2, v.piezas) - LEAST(v.ultimo * 2, v.piezas);
  -- ¿Hay en bodega lo que se va a empacar? Nunca se bloquea por esto.
  BEGIN
    SELECT * INTO b FROM public.vw_etiqueta_bolsa_bodega x
     WHERE x.prenda = p_prenda AND x.color = p_color AND x.talla = p_talla;
    IF FOUND THEN
      v_hay := true;
      v_libre := COALESCE(b.bodega_libre, 0);
      v_sin := GREATEST(v_nuevas - v_libre, 0)::integer;
    END IF;
  EXCEPTION WHEN OTHERS THEN
    v_hay := false; v_sin := NULL;
  END;

  -- v3.73: conteo de quien imprime (solo cuando no alcanza lo que la app tiene).
  IF v_hay AND v_sin > 0 AND p_contadas IS NOT NULL THEN
    IF p_contadas < 0 OR p_contadas > 5000 THEN
      RAISE EXCEPTION 'El conteo tiene que ser de 0 a 5,000';
    END IF;
    IF p_origen IS NULL OR p_origen NOT IN ('vieja', 'produccion') THEN
      RAISE EXCEPTION 'Falta decir de dónde vienen: de esta producción o no';
    END IF;
    IF p_origen = 'vieja' THEN
      IF length(btrim(COALESCE(p_de_donde, ''))) < 3 THEN
        RAISE EXCEPTION 'Escribí de dónde salieron';
      END IF;
      v_entran := GREATEST(p_contadas - v_libre::integer, 0);
      IF v_entran > 0 THEN
        SELECT GREATEST(a.cantidad - COALESCE((SELECT sum(c.del_apartado) FROM public.etiqueta_bolsa_conteo c
                 WHERE c.cod_prenda = b.cod_prenda AND c.talla_2026 = b.talla AND NOT c.deshecho), 0), 0)::integer
          INTO v_resto FROM public.bodega_apartado_viejo a
         WHERE a.cod_prenda = b.cod_prenda AND a.talla_2026 = b.talla;
        v_resto := COALESCE(v_resto, 0);
        v_apart := LEAST(v_entran, v_resto);
        v_enc := v_entran - v_apart;
        v_key := public._etiqueta_bolsa_talla_key(b.cod_prenda, b.talla);
        SELECT m.nombre_prenda INTO v_nombre FROM public.bodega_movimiento m WHERE m.cod_prenda = b.cod_prenda LIMIT 1;
        INSERT INTO public.bodega_movimiento (tipo, cod_prenda, nombre_prenda, talla_key, cantidad, fecha, usuario, observaciones)
        VALUES ('ENTRADA_MANUAL', b.cod_prenda, COALESCE(v_nombre, b.cod_prenda), v_key, v_entran,
                (now() AT TIME ZONE 'America/El_Salvador')::date, v_quien,
                'Conteo al imprimir etiquetas · ' || p_prenda || ' ' || p_color || ' ' || p_talla
                || ' · NO viene de esta producción: ' || btrim(p_de_donde)
                || ' · contó ' || p_contadas || ' sin bolsa (la app tenía ' || v_libre::integer || ')'
                || ' · del apartado viejo ' || v_apart || ' · encontradas ' || v_enc)
        RETURNING id INTO v_mov;
      END IF;
      -- Queda para revisar si hay producción abierta de esa talla (puede ser
      -- doble conteo) o si entró más de lo que había en el apartado.
      v_revisar := v_entran > 0 AND (COALESCE(b.en_proceso, 0) > 0 OR v_enc > 0);
      v_sin := GREATEST(v_nuevas - GREATEST(p_contadas, v_libre::integer), 0);
    ELSE
      v_revisar := true;   -- de esta producción: falta la entrada por plancha o bulto
    END IF;
  END IF;

  INSERT INTO public.etiqueta_bolsa_impresion (temporada_id, proveedor_id, prenda, color, talla, tipo, desde, hasta, usuario, sin_entrada, paso_tope)
  VALUES (p_temporada, p_proveedor, p_prenda, p_color, p_talla, 'nueva', v.ultimo + 1, v.ultimo + p_n, v_quien, v_sin, v_paso)
  RETURNING id INTO v_id;

  IF v_hay AND p_contadas IS NOT NULL AND p_origen IS NOT NULL AND (v_nuevas - v_libre) > 0 THEN
    INSERT INTO public.etiqueta_bolsa_conteo (impresion_id, prenda, color, talla, cod_prenda, talla_2026, contadas, libre_antes, nuevas,
           origen, de_donde, entran, del_apartado, encontradas, en_proceso, revisar, movimiento_id, usuario)
    VALUES (v_id, p_prenda, p_color, p_talla, b.cod_prenda, b.talla, p_contadas, v_libre::integer, v_nuevas,
           p_origen, NULLIF(btrim(COALESCE(p_de_donde, '')), ''), v_entran, v_apart, v_enc, COALESCE(b.en_proceso, 0)::integer, v_revisar, v_mov, v_quien)
    RETURNING id INTO v_conteo;
  END IF;

  RETURN jsonb_build_object('id', v_id, 'desde', v.ultimo + 1, 'hasta', v.ultimo + p_n, 'bolsas', v.bolsas, 'piezas', v.piezas,
    'sin_entrada', v_sin, 'conteo_id', v_conteo, 'entran', v_entran, 'del_apartado', v_apart, 'encontradas', v_enc, 'revisar', v_revisar, 'paso_tope', v_paso);
END $function$;

GRANT EXECUTE ON FUNCTION public.etiqueta_bolsa_imprimir(uuid, uuid, text, text, text, integer, integer, text, text, boolean) TO authenticated;

INSERT INTO public._migraciones (nombre, aplicada_en)
SELECT 'migracion_v3_74_etiquetas_tope.sql', now()
WHERE NOT EXISTS (SELECT 1 FROM public._migraciones WHERE nombre = 'migracion_v3_74_etiquetas_tope.sql');
