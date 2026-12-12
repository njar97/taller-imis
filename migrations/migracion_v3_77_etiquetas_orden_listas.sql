-- v3.77 · ETIQUETAS DE BOLSA: ORDEN DE LAS LISTAS
-- Javier, 12-dic-2026: «Cuando vaya a imprimir algo, que le tire primero lo de
-- Javier y segundo lo de América. Que no vaya a imprimir IMIS hasta de último.»
-- (camisa blanca T14: se etiquetaron 100 para IMIS con América en 0 de 684).
-- Regla: una talla no se imprime en una lista mientras a una lista anterior
-- (JAV → AME → IMIS) le falten bolsas de esa talla, hasta su tope por tela.
-- Reponer una etiqueta no cambia. Sin columnas nuevas; misma firma de la función.
-- Se deshace volviendo a correr la función de migracion_v3_76_etiquetas_origen.sql.

CREATE OR REPLACE FUNCTION public._etiqueta_bolsa_orden_lista(p_codigo text)
RETURNS integer LANGUAGE sql IMMUTABLE SET search_path = '' AS $$
  SELECT CASE p_codigo WHEN 'NELSON' THEN 1 WHEN 'AMERICA' THEN 2 WHEN 'IMIS' THEN 3 ELSE 9 END
$$;
REVOKE ALL ON FUNCTION public._etiqueta_bolsa_orden_lista(text) FROM anon, public;
GRANT EXECUTE ON FUNCTION public._etiqueta_bolsa_orden_lista(text) TO authenticated;

CREATE OR REPLACE FUNCTION public.etiqueta_bolsa_imprimir(
  p_temporada uuid, p_proveedor uuid, p_prenda text, p_color text, p_talla text, p_n integer,
  p_contadas integer DEFAULT NULL, p_origen text DEFAULT NULL, p_de_donde text DEFAULT NULL,
  p_pasar_tope boolean DEFAULT false, p_de_viejas integer DEFAULT NULL)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
DECLARE v record; b record; v_cod text; v_id uuid; v_nuevas integer; v_libre numeric; v_sin integer;
  v_hay boolean := false; v_entran integer := 0; v_apart integer := 0; v_enc integer := 0;
  v_resto integer := 0; v_mov uuid; v_conteo uuid; v_key text; v_nombre text; v_quien text; v_revisar boolean := false;
  v_tope integer; v_tope_b integer; v_paso boolean := false;
  v_sv integer; v_cv boolean := false;
  v_ant_cod text; v_ant_faltan integer;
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
  -- v3.77: orden de las listas (Javier, 12-dic: «primero lo de Javier y segundo lo de
  -- América… IMIS hasta de último»). No se imprime una talla en una lista mientras
  -- a una lista anterior le falten bolsas de esa misma talla (hasta su tope por tela).
  SELECT pr.codigo, (LEAST(c.bolsas, COALESCE(t.tope_prendas / 2, c.bolsas)) - c.ultimo)::integer
    INTO v_ant_cod, v_ant_faltan
    FROM public.vw_etiqueta_bolsa_cuenta c
    JOIN public.proveedor pr ON pr.id = c.proveedor_id
    LEFT JOIN public.etiqueta_bolsa_tope t ON t.temporada_id = c.temporada_id AND t.proveedor_id = c.proveedor_id
         AND t.prenda = c.prenda AND t.color = c.color AND t.talla = c.talla AND t.activo
   WHERE c.temporada_id = p_temporada AND c.prenda = p_prenda AND c.color = p_color AND c.talla = p_talla AND c.activo
     AND public._etiqueta_bolsa_orden_lista(pr.codigo)
         < (SELECT public._etiqueta_bolsa_orden_lista(m.codigo) FROM public.proveedor m WHERE m.id = p_proveedor)
     AND c.ultimo < LEAST(c.bolsas, COALESCE(t.tope_prendas / 2, c.bolsas))
   ORDER BY public._etiqueta_bolsa_orden_lista(pr.codigo) LIMIT 1;
  IF FOUND THEN
    RAISE EXCEPTION 'Primero %: le faltan % bolsas de esta talla. Esta lista va después.',
      CASE v_ant_cod WHEN 'NELSON' THEN 'JAV' WHEN 'AMERICA' THEN 'AME' ELSE v_ant_cod END, v_ant_faltan;
  END IF;
  v_quien := public._etiqueta_bolsa_quien();
  v_nuevas := LEAST((v.ultimo + p_n) * 2, v.piezas) - LEAST(v.ultimo * 2, v.piezas);
  -- v3.76: origen de la tanda (cuántas de sus prendas son del año anterior).
  IF p_de_viejas IS NOT NULL AND (p_de_viejas < 0 OR p_de_viejas > v_nuevas) THEN
    RAISE EXCEPTION 'Las del año anterior tienen que ser de 0 a %', v_nuevas;
  END IF;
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

  -- v3.76: lo marcado «del año anterior» pasa de ese saldo → conteo OBLIGATORIO
  -- de las del año anterior; sin conteo, o si contó menos de las que va a
  -- embolsar, no imprime (Javier, 12-dic: «debe pedir conteo y no dejar avanzar»).
  IF v_hay AND COALESCE(p_de_viejas, 0) > 0 THEN
    SELECT GREATEST(o.saldo_viejas, 0) INTO v_sv FROM public.vw_etiqueta_bolsa_origen o
     WHERE o.prenda = p_prenda AND o.color = p_color AND o.talla = p_talla LIMIT 1;
    IF v_sv IS NOT NULL AND p_de_viejas > v_sv THEN
      v_cv := true;
      IF p_contadas IS NULL THEN
        RAISE EXCEPTION 'Del año anterior la app solo tiene %: hay que contarlas antes de imprimir', v_sv;
      END IF;
      IF p_contadas < p_de_viejas OR p_contadas > 5000 THEN
        RAISE EXCEPTION 'Contaste % del año anterior y vas a embolsar %: revisá el conteo o cambiá de dónde vienen', p_contadas, p_de_viejas;
      END IF;
      v_entran := p_contadas - v_sv;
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
              || ' · guardadas en bodega del año anterior'
              || ' · contó ' || p_contadas || ' del año anterior sin bolsa (la app tenía ' || v_sv || ')'
              || ' · del apartado viejo ' || v_apart || ' · encontradas ' || v_enc)
      RETURNING id INTO v_mov;
      v_revisar := COALESCE(b.en_proceso, 0) > 0 OR v_enc > 0;
      v_sin := GREATEST(v_nuevas - (v_libre::integer + v_entran), 0);
    END IF;
  END IF;

  -- v3.73: conteo de quien imprime (solo cuando no alcanza lo que la app tiene).
  IF NOT v_cv AND v_hay AND v_sin > 0 AND p_contadas IS NOT NULL THEN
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

  INSERT INTO public.etiqueta_bolsa_impresion (temporada_id, proveedor_id, prenda, color, talla, tipo, desde, hasta, usuario, sin_entrada, paso_tope,
         de_viejas, origen_por, origen_en)
  VALUES (p_temporada, p_proveedor, p_prenda, p_color, p_talla, 'nueva', v.ultimo + 1, v.ultimo + p_n, v_quien, v_sin, v_paso,
         p_de_viejas, CASE WHEN p_de_viejas IS NOT NULL THEN v_quien END, CASE WHEN p_de_viejas IS NOT NULL THEN now() END)
  RETURNING id INTO v_id;

  IF v_cv THEN
    INSERT INTO public.etiqueta_bolsa_conteo (impresion_id, prenda, color, talla, cod_prenda, talla_2026, contadas, libre_antes, nuevas,
           origen, de_donde, entran, del_apartado, encontradas, en_proceso, revisar, movimiento_id, usuario)
    VALUES (v_id, p_prenda, p_color, p_talla, b.cod_prenda, b.talla, p_contadas, v_sv, p_de_viejas,
           'vieja', 'Guardadas en bodega del año anterior', v_entran, v_apart, v_enc, COALESCE(b.en_proceso, 0)::integer, v_revisar, v_mov, v_quien)
    RETURNING id INTO v_conteo;
  ELSIF v_hay AND p_contadas IS NOT NULL AND p_origen IS NOT NULL AND (v_nuevas - v_libre) > 0 THEN
    INSERT INTO public.etiqueta_bolsa_conteo (impresion_id, prenda, color, talla, cod_prenda, talla_2026, contadas, libre_antes, nuevas,
           origen, de_donde, entran, del_apartado, encontradas, en_proceso, revisar, movimiento_id, usuario)
    VALUES (v_id, p_prenda, p_color, p_talla, b.cod_prenda, b.talla, p_contadas, v_libre::integer, v_nuevas,
           p_origen, NULLIF(btrim(COALESCE(p_de_donde, '')), ''), v_entran, v_apart, v_enc, COALESCE(b.en_proceso, 0)::integer, v_revisar, v_mov, v_quien)
    RETURNING id INTO v_conteo;
  END IF;

  RETURN jsonb_build_object('id', v_id, 'desde', v.ultimo + 1, 'hasta', v.ultimo + p_n, 'bolsas', v.bolsas, 'piezas', v.piezas,
    'sin_entrada', v_sin, 'conteo_id', v_conteo, 'entran', v_entran, 'del_apartado', v_apart, 'encontradas', v_enc, 'revisar', v_revisar, 'paso_tope', v_paso,
    'de_viejas', p_de_viejas, 'prendas', v_nuevas);
END $function$;

GRANT EXECUTE ON FUNCTION public.etiqueta_bolsa_imprimir(uuid, uuid, text, text, text, integer, integer, text, text, boolean, integer) TO authenticated;

INSERT INTO public._migraciones (nombre, aplicada_en)
SELECT 'migracion_v3_77_etiquetas_orden_listas.sql', now()
WHERE NOT EXISTS (SELECT 1 FROM public._migraciones WHERE nombre = 'migracion_v3_77_etiquetas_orden_listas.sql');
