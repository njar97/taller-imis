-- ============================================================================
-- v3.80 · LA ETIQUETA DE PLANCHA HACE SU ENTRADA A BODEGA  (14-dic-2026)
-- Publicada con el «dale» de Javier, 14-dic-2026.
--
--  · Al imprimir una tanda que «viene de plancha», si en bodega no alcanza, la
--    diferencia entra sola (ENTRADA_PRODUCCION con el nombre de quien imprime)
--    y baja de «en proceso». Antes solo quedaba el aviso «sin entrada».
--  · Entra solo lo que falta, nunca lo contado, y nunca más de lo que hay en
--    proceso; si se pasa, el resto queda en «Revisar».
--  · No duplica con el cuaderno ni con los bultos: esa entrada es un ADELANTO.
--    Cuando después se carga plancha de la misma talla (cuaderno o bulto
--    terminado), el adelanto baja por la misma cantidad.
--  · Si la etiqueta no salió (corregir / anular) o se deshace el conteo, la
--    entrada se baja y las prendas vuelven a «en proceso». Nada se borra.
-- Se deshace: volver a correr las funciones de v3.77 (imprimir), v3.73
--   (conteo_deshacer) y v3.58 (corregir), y
--   DROP TRIGGER trg_etiqueta_plancha_cuadrar ON public.bodega_movimiento;
-- ============================================================================

ALTER TABLE public.etiqueta_bolsa_conteo
  ADD COLUMN IF NOT EXISTS en_proceso_id uuid REFERENCES public.produccion_en_proceso(id),
  ADD COLUMN IF NOT EXISTS cuadradas integer NOT NULL DEFAULT 0;

-- Baja el adelanto de un conteo de plancha (bodega, «en proceso» y conteo a la vez).
CREATE OR REPLACE FUNCTION public._etiqueta_bolsa_plancha_bajar(p_conteo uuid, p_n integer, p_motivo text)
RETURNS integer LANGUAGE plpgsql SET search_path TO '' AS $function$
DECLARE c public.etiqueta_bolsa_conteo; v integer; v_quien text := public._etiqueta_bolsa_quien();
BEGIN
  SELECT * INTO c FROM public.etiqueta_bolsa_conteo WHERE id = p_conteo FOR UPDATE;
  IF NOT FOUND OR c.deshecho OR c.origen <> 'produccion' THEN RETURN 0; END IF;
  v := LEAST(c.entran, GREATEST(COALESCE(p_n, 0), 0));
  IF v = 0 THEN RETURN 0; END IF;
  IF v = c.entran THEN
    UPDATE public.bodega_movimiento SET anulado = true, anulado_en = now(), anulado_por = v_quien, anulado_motivo = p_motivo
     WHERE id = c.movimiento_id AND NOT anulado;
    UPDATE public.produccion_en_proceso SET estado = 'ANULADO', observaciones = concat_ws(' · ', observaciones, 'ANULADO: ' || p_motivo)
     WHERE id = c.en_proceso_id;
  ELSE
    UPDATE public.bodega_movimiento SET cantidad = cantidad - v, observaciones = concat_ws(' · ', observaciones, 'bajan ' || v || ': ' || p_motivo)
     WHERE id = c.movimiento_id;
    UPDATE public.produccion_en_proceso SET cantidad = cantidad + v, observaciones = concat_ws(' · ', observaciones, 'vuelven ' || v || ': ' || p_motivo)
     WHERE id = c.en_proceso_id;
  END IF;
  UPDATE public.etiqueta_bolsa_conteo SET entran = entran - v WHERE id = c.id;
  RETURN v;
END $function$;

-- Llega plancha de verdad (cuaderno o bulto): reemplaza el adelanto, no se suma.
CREATE OR REPLACE FUNCTION public._etiqueta_plancha_cuadrar()
RETURNS trigger LANGUAGE plpgsql SET search_path TO '' AS $function$
DECLARE v_resta integer; v_talla text; v_bajo integer; c record;
BEGIN
  IF NEW.tipo <> 'ENTRADA_PRODUCCION' OR NEW.anulado OR COALESCE(current_setting('app.entrada_etiqueta', true), '') = '1' THEN RETURN NULL; END IF;
  v_resta := NEW.cantidad;
  IF TG_OP = 'UPDATE' THEN
    IF OLD.tipo = NEW.tipo AND NOT OLD.anulado THEN v_resta := NEW.cantidad - OLD.cantidad; END IF;
    IF EXISTS (SELECT 1 FROM public.etiqueta_bolsa_conteo x WHERE x.movimiento_id = NEW.id) THEN RETURN NULL; END IF;
  END IF;
  IF v_resta <= 0 THEN RETURN NULL; END IF;
  -- Prenda sin conteo de bodega: el plan solo cuenta entradas con bulto; sin bulto no reemplaza nada.
  IF NEW.produccion_bulto_id IS NULL AND NOT EXISTS (
       SELECT 1 FROM public.bodega_movimiento a WHERE a.cod_prenda = NEW.cod_prenda AND a.tipo = 'AJUSTE_INVENTARIO' AND NOT a.anulado) THEN RETURN NULL; END IF;
  SELECT e.talla_2026 INTO v_talla FROM public.vw_bodega_equivalente e
   WHERE e.cod_prenda = NEW.cod_prenda AND e.talla_key = NEW.talla_key AND e.largo_alcanza LIMIT 1;
  v_talla := COALESCE(v_talla, 'T' || substr(NEW.talla_key, length(NEW.cod_prenda) + 1));
  FOR c IN SELECT id FROM public.etiqueta_bolsa_conteo
            WHERE cod_prenda = CASE WHEN NEW.cod_prenda = 'B' THEN 'C' ELSE NEW.cod_prenda END AND talla_2026 = v_talla
              AND origen = 'produccion' AND NOT deshecho AND entran > 0 ORDER BY creado_en, id LOOP
    EXIT WHEN v_resta <= 0;
    v_bajo := public._etiqueta_bolsa_plancha_bajar(c.id, v_resta, 'llegó por cuaderno o bulto');
    UPDATE public.etiqueta_bolsa_conteo SET cuadradas = cuadradas + v_bajo WHERE id = c.id;
    v_resta := v_resta - v_bajo;
  END LOOP;
  RETURN NULL;
END $function$;
DROP TRIGGER IF EXISTS trg_etiqueta_plancha_cuadrar ON public.bodega_movimiento;
CREATE TRIGGER trg_etiqueta_plancha_cuadrar AFTER INSERT OR UPDATE OF cantidad, anulado ON public.bodega_movimiento
  FOR EACH ROW EXECUTE FUNCTION public._etiqueta_plancha_cuadrar();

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
  v_pl integer := 0; v_ent_pl integer := 0; v_pl_falta integer := 0; v_mov_pl uuid; v_proc_pl uuid;
BEGIN
  IF p_n IS NULL OR p_n < 1 OR p_n > 500 THEN
    RAISE EXCEPTION 'La cantidad tiene que ser de 1 a 500';
  END IF;
  PERFORM pg_advisory_xact_lock(hashtext('etq_bolsa|' || p_temporada || '|' || p_proveedor || '|' || p_prenda || '|' || p_color || '|' || p_talla));
  -- v3.80: candado por talla (las tres listas comparten bodega y producción).
  PERFORM pg_advisory_xact_lock(hashtext('etq_talla|' || p_prenda || '|' || p_color || '|' || p_talla));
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
      v_revisar := v_entran > 0 AND (COALESCE(b.en_proceso, 0) > 0 OR v_enc > 0);
      v_sin := GREATEST(v_nuevas - GREATEST(p_contadas, v_libre::integer), 0);
    ELSE
      NULL;   -- de esta producción: la entrada se hace abajo (v3.80)
    END IF;
  END IF;

  -- v3.80: la tanda viene de plancha y la bodega no alcanza → la entrada se hace
  -- aquí mismo por la diferencia, y baja de «en proceso» (Javier, 14-dic).
  -- Nunca entra más de lo que hay en proceso: lo que pase queda marcado.
  IF v_hay AND v_sin > 0 THEN
    v_pl := CASE WHEN p_de_viejas IS NOT NULL THEN v_nuevas - p_de_viejas
                 WHEN p_origen = 'produccion' THEN v_nuevas ELSE 0 END;
    v_pl := LEAST(v_pl, v_sin);
    v_ent_pl := LEAST(v_pl, GREATEST(COALESCE(b.en_proceso, 0), 0)::integer);
    v_pl_falta := v_pl - v_ent_pl;
    IF v_ent_pl > 0 THEN
      SELECT m.nombre_prenda INTO v_nombre FROM public.bodega_movimiento m WHERE m.cod_prenda = b.cod_prenda LIMIT 1;
      PERFORM set_config('app.entrada_etiqueta', '1', true);
      INSERT INTO public.bodega_movimiento (tipo, cod_prenda, nombre_prenda, talla_key, cantidad, fecha, usuario, observaciones)
      VALUES ('ENTRADA_PRODUCCION', b.cod_prenda, COALESCE(v_nombre, b.cod_prenda), public._etiqueta_bolsa_talla_key(b.cod_prenda, b.talla), v_ent_pl,
              (now() AT TIME ZONE 'America/El_Salvador')::date, v_quien,
              'Plancha anotada al imprimir etiquetas · ' || p_prenda || ' ' || p_color || ' ' || p_talla
              || ' · bolsas ' || (v.ultimo + 1) || '–' || (v.ultimo + p_n) || ' · sin bulto; se cuadra sola al cargar el cuaderno o el bulto')
      RETURNING id INTO v_mov_pl;
      PERFORM set_config('app.entrada_etiqueta', '', true);
      INSERT INTO public.produccion_en_proceso (fecha, cod_prenda, talla_2026, cantidad, estado, fuente, usuario, observaciones)
      VALUES ((now() AT TIME ZONE 'America/El_Salvador')::date, b.cod_prenda, b.talla, -v_ent_pl, 'EN_PROCESO',
              'Etiquetas de bolsa (plancha)', v_quien,
              'Salió a bodega: ' || v_ent_pl || ' · anotado solo al imprimir etiquetas · movimiento ' || v_mov_pl)
      RETURNING id INTO v_proc_pl;
      v_sin := v_sin - v_ent_pl;
    END IF;
    IF v_pl_falta > 0 AND NOT v_cv THEN v_revisar := true; END IF;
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
  ELSIF v_hay AND p_contadas IS NOT NULL AND p_origen = 'vieja' AND (v_nuevas - v_libre) > 0 THEN
    INSERT INTO public.etiqueta_bolsa_conteo (impresion_id, prenda, color, talla, cod_prenda, talla_2026, contadas, libre_antes, nuevas,
           origen, de_donde, entran, del_apartado, encontradas, en_proceso, revisar, movimiento_id, usuario)
    VALUES (v_id, p_prenda, p_color, p_talla, b.cod_prenda, b.talla, p_contadas, v_libre::integer, v_nuevas,
           p_origen, NULLIF(btrim(COALESCE(p_de_donde, '')), ''), v_entran, v_apart, v_enc, COALESCE(b.en_proceso, 0)::integer, v_revisar, v_mov, v_quien)
    RETURNING id INTO v_conteo;
  END IF;

  -- v3.80: lo de plancha lleva su propia fila (también cuando la tanda es «de las dos»).
  IF v_hay AND (v_ent_pl > 0 OR v_pl_falta > 0 OR (NOT v_cv AND p_contadas IS NOT NULL AND p_origen = 'produccion' AND (v_nuevas - v_libre) > 0)) THEN
    INSERT INTO public.etiqueta_bolsa_conteo (impresion_id, prenda, color, talla, cod_prenda, talla_2026, contadas, libre_antes, nuevas,
           origen, entran, en_proceso, revisar, movimiento_id, en_proceso_id, usuario)
    VALUES (v_id, p_prenda, p_color, p_talla, b.cod_prenda, b.talla, CASE WHEN v_cv THEN 0 ELSE COALESCE(p_contadas, 0) END,
           v_libre::integer, CASE WHEN v_pl > 0 THEN v_pl ELSE v_nuevas END,
           'produccion', v_ent_pl, COALESCE(b.en_proceso, 0)::integer, v_pl_falta > 0, v_mov_pl, v_proc_pl, v_quien)
    RETURNING id INTO v_conteo;
    v_revisar := v_revisar OR v_pl_falta > 0;
  END IF;

  RETURN jsonb_build_object('id', v_id, 'entran_plancha', v_ent_pl, 'plancha_falta', v_pl_falta, 'desde', v.ultimo + 1, 'hasta', v.ultimo + p_n, 'bolsas', v.bolsas, 'piezas', v.piezas,
    'sin_entrada', v_sin, 'conteo_id', v_conteo, 'entran', v_entran, 'del_apartado', v_apart, 'encontradas', v_enc, 'revisar', v_revisar, 'paso_tope', v_paso,
    'de_viejas', p_de_viejas, 'prendas', v_nuevas);
END $function$;

CREATE OR REPLACE FUNCTION public.etiqueta_bolsa_corregir(
  p_id uuid, p_salio_hasta integer DEFAULT NULL, p_motivo text DEFAULT NULL
) RETURNS jsonb LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE r public.etiqueta_bolsa_impresion; v_ult integer;
        v_nota text := NULLIF(btrim(COALESCE(p_motivo, '')), '');
        c record; v_piezas integer; v_menos integer;
BEGIN
  SELECT * INTO r FROM public.etiqueta_bolsa_impresion WHERE id = p_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'No se encontró esa impresión'; END IF;
  IF r.anulada THEN RAISE EXCEPTION 'Esa impresión ya estaba anulada'; END IF;
  PERFORM pg_advisory_xact_lock(hashtext('etq_bolsa|' || r.temporada_id || '|' || r.proveedor_id || '|' || r.prenda || '|' || r.color || '|' || r.talla));
  IF r.tipo = 'nueva' THEN
    SELECT max(hasta) INTO v_ult FROM public.etiqueta_bolsa_impresion
     WHERE temporada_id = r.temporada_id AND proveedor_id = r.proveedor_id AND prenda = r.prenda
       AND color = r.color AND talla = r.talla AND tipo = 'nueva' AND NOT anulada;
    IF r.hasta <> v_ult THEN
      RAISE EXCEPTION 'Solo se corrige la última tanda (la que llega a la %)', v_ult;
    END IF;
    IF p_salio_hasta IS NOT NULL AND p_salio_hasta >= r.desde THEN
      IF p_salio_hasta >= r.hasta THEN RAISE EXCEPTION 'Esa tanda llega a la %: no hay nada que corregir', r.hasta; END IF;
      UPDATE public.etiqueta_bolsa_impresion
         SET hasta = p_salio_hasta,
             nota = concat_ws(' · ', nota, 'Se mandó hasta la ' || r.hasta || '; salió hasta la ' || p_salio_hasta, v_nota)
       WHERE id = p_id;
      -- v3.80: lo que no salió tampoco entró de plancha.
      SELECT x.piezas INTO v_piezas FROM public.vw_etiqueta_bolsa_cuenta x
       WHERE x.temporada_id = r.temporada_id AND x.proveedor_id = r.proveedor_id AND x.prenda = r.prenda AND x.color = r.color AND x.talla = r.talla;
      v_menos := LEAST(r.hasta * 2, v_piezas) - LEAST((p_salio_hasta) * 2, v_piezas);
      FOR c IN SELECT id FROM public.etiqueta_bolsa_conteo WHERE impresion_id = p_id AND origen = 'produccion' AND NOT deshecho AND entran > 0 LOOP
        PERFORM public._etiqueta_bolsa_plancha_bajar(c.id, v_menos, 'la etiqueta no salió');
      END LOOP;
      RETURN jsonb_build_object('id', p_id, 'recortada', true, 'hasta', p_salio_hasta);
    END IF;
  END IF;
  UPDATE public.etiqueta_bolsa_impresion
     SET anulada = true, anulada_en = now(), anulada_por = public._etiqueta_bolsa_quien(),
         nota = concat_ws(' · ', nota, v_nota)
   WHERE id = p_id;
  IF r.tipo = 'nueva' THEN
    -- v3.80: lo que no salió tampoco entró de plancha.
    SELECT x.piezas INTO v_piezas FROM public.vw_etiqueta_bolsa_cuenta x
     WHERE x.temporada_id = r.temporada_id AND x.proveedor_id = r.proveedor_id AND x.prenda = r.prenda AND x.color = r.color AND x.talla = r.talla;
    v_menos := LEAST(r.hasta * 2, v_piezas) - LEAST((r.desde - 1) * 2, v_piezas);
    FOR c IN SELECT id FROM public.etiqueta_bolsa_conteo WHERE impresion_id = p_id AND origen = 'produccion' AND NOT deshecho AND entran > 0 LOOP
      PERFORM public._etiqueta_bolsa_plancha_bajar(c.id, v_menos, 'la etiqueta no salió');
    END LOOP;
  END IF;
  RETURN jsonb_build_object('id', p_id, 'anulada', true);
END $$;

CREATE OR REPLACE FUNCTION public.etiqueta_bolsa_conteo_deshacer(p_id uuid, p_motivo text DEFAULT NULL)
 RETURNS jsonb LANGUAGE plpgsql SET search_path TO '' AS $function$
DECLARE c public.etiqueta_bolsa_conteo; v_quien text := public._etiqueta_bolsa_quien();
BEGIN
  IF public.current_user_role() IS DISTINCT FROM 'admin' THEN
    RAISE EXCEPTION 'Solo un administrador puede deshacer un conteo';
  END IF;
  SELECT * INTO c FROM public.etiqueta_bolsa_conteo WHERE id = p_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'No existe ese conteo'; END IF;
  IF c.deshecho THEN RETURN jsonb_build_object('id', c.id, 'ya', true); END IF;
  IF c.origen = 'produccion' AND c.entran > 0 THEN   -- v3.80: sale de bodega y vuelve a «en proceso»
    PERFORM public._etiqueta_bolsa_plancha_bajar(c.id, c.entran, 'conteo deshecho' || COALESCE(': ' || NULLIF(btrim(p_motivo), ''), ''));
  ELSIF c.movimiento_id IS NOT NULL THEN
    UPDATE public.bodega_movimiento
       SET anulado = true, anulado_en = now(), anulado_por = v_quien,
           anulado_motivo = 'Conteo al imprimir etiquetas deshecho' || COALESCE(': ' || NULLIF(btrim(p_motivo), ''), '')
     WHERE id = c.movimiento_id AND NOT anulado;
  END IF;
  UPDATE public.etiqueta_bolsa_conteo SET deshecho = true, deshecho_en = now(), deshecho_por = v_quien, revisar = false WHERE id = p_id;
  RETURN jsonb_build_object('id', c.id, 'entran', c.entran);
END $function$;

REVOKE ALL ON FUNCTION public._etiqueta_bolsa_plancha_bajar(uuid, integer, text) FROM anon, public;
GRANT EXECUTE ON FUNCTION public._etiqueta_bolsa_plancha_bajar(uuid, integer, text) TO authenticated;
REVOKE ALL ON FUNCTION public._etiqueta_plancha_cuadrar() FROM anon, public;

INSERT INTO public._migraciones (nombre, aplicada_en)
SELECT 'migracion_v3_80_etiquetas_entrada_plancha.sql', now()
WHERE NOT EXISTS (SELECT 1 FROM public._migraciones WHERE nombre = 'migracion_v3_80_etiquetas_entrada_plancha.sql');
