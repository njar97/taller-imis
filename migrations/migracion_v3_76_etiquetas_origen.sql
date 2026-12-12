-- ============================================================================
-- v3.76 · ORIGEN DE LAS PRENDAS AL IMPRIMIR ETIQUETAS DE BOLSA  (12-dic-2026)
-- Sugerencia de Nelson, aprobada por Javier («Pasáselo así», 12-dic) PARA LA
-- COPIA DE PRUEBA. NO CORRER EN VIVO sin el «dale» de Javier.
--
-- Dos saldos por talla en bodega (los comparten las tres listas):
--   · del año anterior = lo que hay en bodega menos lo que trajo el cuaderno de plancha
--   · de plancha       = lo cargado del cuaderno de plancha (ENTRADA_PRODUCCION)
-- Cada tanda guarda cuántas de sus prendas son del año anterior (de_viejas);
-- el resto son de plancha. Marcar «plancha» NO mete nada a bodega: si el
-- cuaderno aún no está cargado el saldo de plancha queda en negativo y se
-- empareja solo cuando se cargue (no entra dos veces).
-- Sin DELETE. Se deshace con: UPDATE etiqueta_bolsa_impresion SET de_viejas = NULL,
-- origen_estimado = false, origen_por = NULL, origen_en = NULL.
-- La app v3.75 (en vivo) sigue funcionando igual: el parámetro nuevo es opcional.
-- ============================================================================

ALTER TABLE public.etiqueta_bolsa_impresion
  ADD COLUMN IF NOT EXISTS de_viejas integer CHECK (de_viejas >= 0),
  ADD COLUMN IF NOT EXISTS origen_estimado boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS origen_por text,
  ADD COLUMN IF NOT EXISTS origen_en timestamptz;

-- ── Los dos saldos por prenda, color y talla ───────────────────────────────
CREATE OR REPLACE VIEW public.vw_etiqueta_bolsa_origen WITH (security_invoker = true) AS
WITH cfg AS (
  SELECT to_date((SELECT valor FROM public.plan_produccion_config WHERE clave = 'fecha_inicio')::integer::text, 'YYYYMMDD') AS inicio
), mapa AS (
  SELECT DISTINCT prenda, color, CASE WHEN cod_prenda = 'B' THEN 'C' ELSE cod_prenda END AS cod
    FROM public.etiqueta_bolsa_prenda
), eq AS (
  SELECT DISTINCT cod_prenda, talla_key, talla_2026 FROM public.vw_bodega_equivalente WHERE largo_alcanza
), pl AS (   -- cuaderno de plancha cargado
  SELECT CASE WHEN m.cod_prenda = 'B' THEN 'C' ELSE m.cod_prenda END AS cod,
         COALESCE(e.talla_2026, 'T' || substr(m.talla_key, length(m.cod_prenda) + 1)) AS talla,
         sum(m.cantidad)::integer AS cant, min(m.fecha) AS primera
    FROM public.bodega_movimiento m
    LEFT JOIN eq e ON e.cod_prenda = m.cod_prenda AND e.talla_key = m.talla_key
   WHERE m.tipo = 'ENTRADA_PRODUCCION' AND NOT m.anulado AND m.fecha >= (SELECT inicio FROM cfg)
   GROUP BY 1, 2
), tan AS (  -- tandas impresas, en prendas
  SELECT mp.cod, i.talla,
         (LEAST(i.hasta * 2, c.piezas) - LEAST((i.desde - 1) * 2, c.piezas))::integer AS prendas,
         i.de_viejas
    FROM public.etiqueta_bolsa_impresion i
    JOIN public.vw_etiqueta_bolsa_cuenta c ON c.temporada_id = i.temporada_id AND c.proveedor_id = i.proveedor_id
         AND c.prenda = i.prenda AND c.color = i.color AND c.talla = i.talla AND c.activo
    JOIN mapa mp ON mp.prenda = i.prenda AND mp.color = i.color
   WHERE i.tipo = 'nueva' AND NOT i.anulada
), us AS (
  SELECT cod, talla,
         COALESCE(sum(LEAST(de_viejas, prendas)) FILTER (WHERE de_viejas IS NOT NULL), 0)::integer AS viejas_usadas,
         COALESCE(sum(prendas - LEAST(de_viejas, prendas)) FILTER (WHERE de_viejas IS NOT NULL), 0)::integer AS plancha_usadas,
         COALESCE(sum(prendas) FILTER (WHERE de_viejas IS NULL), 0)::integer AS sin_origen
    FROM tan GROUP BY cod, talla
)
SELECT b.prenda, b.color, b.talla, b.cod_prenda,
       b.en_bodega::integer AS en_bodega,
       LEAST(COALESCE(pl.cant, 0), b.en_bodega)::integer AS plancha_cargada,
       pl.primera AS primera_plancha,
       GREATEST(b.en_bodega - COALESCE(pl.cant, 0), 0)::integer AS viejas_total,
       COALESCE(us.viejas_usadas, 0) AS viejas_usadas,
       COALESCE(us.plancha_usadas, 0) AS plancha_usadas,
       COALESCE(us.sin_origen, 0) AS sin_origen,
       (GREATEST(b.en_bodega - COALESCE(pl.cant, 0), 0) - COALESCE(us.viejas_usadas, 0))::integer AS saldo_viejas,
       (LEAST(COALESCE(pl.cant, 0), b.en_bodega) - COALESCE(us.plancha_usadas, 0))::integer AS saldo_plancha
  FROM public.vw_etiqueta_bolsa_bodega b
  LEFT JOIN pl ON pl.cod = b.cod_prenda AND pl.talla = b.talla
  LEFT JOIN us ON us.cod = b.cod_prenda AND us.talla = b.talla;

REVOKE ALL ON public.vw_etiqueta_bolsa_origen FROM anon;
GRANT SELECT ON public.vw_etiqueta_bolsa_origen TO authenticated;

-- ── Cambiar el origen de una tanda ya impresa (Nelson, si se acuerda) ──────
CREATE OR REPLACE FUNCTION public.etiqueta_bolsa_origen_corregir(p_id uuid, p_de_viejas integer)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
DECLARE r public.etiqueta_bolsa_impresion; v_piezas integer; v_prendas integer;
BEGIN
  IF public.current_user_role() IS NULL OR public.current_user_role() NOT IN ('admin', 'operador') THEN
    RAISE EXCEPTION 'No tenés permiso para cambiar el origen';
  END IF;
  SELECT * INTO r FROM public.etiqueta_bolsa_impresion WHERE id = p_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'No se encontró esa tanda'; END IF;
  IF r.anulada OR r.tipo <> 'nueva' THEN RAISE EXCEPTION 'A esa tanda no se le pone origen'; END IF;
  SELECT c.piezas INTO v_piezas FROM public.vw_etiqueta_bolsa_cuenta c
   WHERE c.temporada_id = r.temporada_id AND c.proveedor_id = r.proveedor_id
     AND c.prenda = r.prenda AND c.color = r.color AND c.talla = r.talla;
  v_prendas := LEAST(r.hasta * 2, v_piezas) - LEAST((r.desde - 1) * 2, v_piezas);
  IF p_de_viejas IS NULL OR p_de_viejas < 0 OR p_de_viejas > v_prendas THEN
    RAISE EXCEPTION 'Las del año anterior tienen que ser de 0 a %', v_prendas;
  END IF;
  UPDATE public.etiqueta_bolsa_impresion
     SET de_viejas = p_de_viejas, origen_estimado = false,
         origen_por = public._etiqueta_bolsa_quien(), origen_en = now()
   WHERE id = p_id;
  RETURN jsonb_build_object('id', p_id, 'de_viejas', p_de_viejas, 'prendas', v_prendas);
END $function$;
REVOKE ALL ON FUNCTION public.etiqueta_bolsa_origen_corregir(uuid, integer) FROM anon, public;
GRANT EXECUTE ON FUNCTION public.etiqueta_bolsa_origen_corregir(uuid, integer) TO authenticated;

-- ── Lo ya etiquetado (sin origen): reparto una sola vez ────────────────────
-- Lo impreso antes de la primera entrega de plancha de esa talla es del año
-- anterior (seguro). El resto: «del año anterior primero» hasta agotar ese
-- saldo, y queda marcado como estimado. Solo toca tandas con de_viejas NULL.
CREATE OR REPLACE FUNCTION public._etiqueta_bolsa_origen_estimar()
 RETURNS integer
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
DECLARE t record; v_clave text := ''; v_saldo integer := 0; v_primera date; v integer; n integer := 0;
BEGIN
  FOR t IN
    SELECT i.id, i.prenda, i.color, i.talla, i.creado_en,
           (LEAST(i.hasta * 2, c.piezas) - LEAST((i.desde - 1) * 2, c.piezas))::integer AS prendas
      FROM public.etiqueta_bolsa_impresion i
      JOIN public.vw_etiqueta_bolsa_cuenta c ON c.temporada_id = i.temporada_id AND c.proveedor_id = i.proveedor_id
           AND c.prenda = i.prenda AND c.color = i.color AND c.talla = i.talla AND c.activo
     WHERE i.tipo = 'nueva' AND NOT i.anulada AND i.de_viejas IS NULL
     ORDER BY i.prenda, i.color, i.talla, i.creado_en
  LOOP
    IF v_clave <> t.prenda || '|' || t.color || '|' || t.talla THEN
      v_clave := t.prenda || '|' || t.color || '|' || t.talla;
      v_saldo := 0; v_primera := NULL;
      SELECT o.saldo_viejas, o.primera_plancha INTO v_saldo, v_primera
        FROM public.vw_etiqueta_bolsa_origen o
       WHERE o.prenda = t.prenda AND o.color = t.color AND o.talla = t.talla LIMIT 1;
      v_saldo := COALESCE(v_saldo, 0);
    END IF;
    IF v_primera IS NULL OR (t.creado_en AT TIME ZONE 'America/El_Salvador')::date < v_primera THEN
      v := t.prendas;
      UPDATE public.etiqueta_bolsa_impresion SET de_viejas = v, origen_estimado = false,
             origen_por = 'la app · impresa antes de la primera entrega de plancha', origen_en = now() WHERE id = t.id;
    ELSE
      v := LEAST(t.prendas, GREATEST(v_saldo, 0));
      UPDATE public.etiqueta_bolsa_impresion SET de_viejas = v, origen_estimado = true,
             origen_por = 'la app · estimado (del año anterior primero)', origen_en = now() WHERE id = t.id;
    END IF;
    v_saldo := v_saldo - v;
    n := n + 1;
  END LOOP;
  RETURN n;
END $function$;
REVOKE ALL ON FUNCTION public._etiqueta_bolsa_origen_estimar() FROM anon, authenticated, public;

-- ── Imprimir: guarda el origen de la tanda (parámetro opcional) ────────────
DROP FUNCTION IF EXISTS public.etiqueta_bolsa_imprimir(uuid, uuid, text, text, text, integer, integer, text, text, boolean);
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

-- Reparto de lo ya etiquetado (una sola vez; solo tandas sin origen).
SELECT public._etiqueta_bolsa_origen_estimar();

INSERT INTO public._migraciones (nombre, aplicada_en)
SELECT 'migracion_v3_76_etiquetas_origen.sql', now()
WHERE NOT EXISTS (SELECT 1 FROM public._migraciones WHERE nombre = 'migracion_v3_76_etiquetas_origen.sql');
