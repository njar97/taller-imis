-- v3.73 (11-dic-2026) · CONTEO AL IMPRIMIR ETIQUETAS DE BOLSA (Javier).
-- Hasta v3.72: si bodega no tenía las prendas de la tanda, la app avisaba y
-- dejaba imprimir; la tanda quedaba marcada (sin_entrada) y alguien tenía que
-- arreglar la entrada a mano después.
-- Ahora, cuando las etiquetas pasan de lo que la app tiene en bodega:
--   1. Quien imprime ANOTA cuántas hay en total, sin bolsa, de esa prenda y
--      talla (número obligatorio en la app) y marca de dónde vienen.
--   2. «No viene de esta producción» (vieja): escribe de dónde salió y la
--      diferencia ENTRA a bodega con su nombre. Sale primero del APARTADO de
--      inventario viejo 2025; lo que pase del apartado entra como encontrado
--      y queda para revisar.
--   3. «De esta producción»: imprime y NO suma nada; la entrada se hace con
--      el cuaderno de plancha o el bulto (que es lo que descuenta de proceso).
--   4. Todo conteo queda registrado (quién, cuándo, cuántas, qué marcó) y un
--      admin lo puede DESHACER (se anula el movimiento; no se borra nada).
-- La app vieja (sin conteo) sigue funcionando igual: marca sin_entrada.

-- 1) APARTADO de inventario viejo: a la vista, sin contar para el plan.
CREATE TABLE IF NOT EXISTS public.bodega_apartado_viejo (
  cod_prenda  text NOT NULL,
  talla_2026  text NOT NULL,
  cantidad    integer NOT NULL CHECK (cantidad >= 0),
  nota        text,
  creado_en   timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (cod_prenda, talla_2026)
);
INSERT INTO public.bodega_apartado_viejo (cod_prenda, talla_2026, cantidad, nota) VALUES
  ('CC', 'T10', 25, 'Inventario viejo 2025 sin etiqueta (Javier 11-dic-2026)'),
  ('S',  'T6',  53, 'Inventario viejo 2025 sin etiqueta (Javier 11-dic-2026)'),
  ('S',  'T8',  47, 'Inventario viejo 2025 sin etiqueta (Javier 11-dic-2026)'),
  ('S',  'T10',  6, 'Inventario viejo 2025 sin etiqueta (Javier 11-dic-2026)')
ON CONFLICT (cod_prenda, talla_2026) DO NOTHING;

-- 2) Cada conteo hecho al imprimir.
CREATE TABLE IF NOT EXISTS public.etiqueta_bolsa_conteo (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  impresion_id  uuid REFERENCES public.etiqueta_bolsa_impresion(id),
  prenda        text NOT NULL,
  color         text NOT NULL,
  talla         text NOT NULL,
  cod_prenda    text NOT NULL,
  talla_2026    text NOT NULL,
  contadas      integer NOT NULL CHECK (contadas >= 0),      -- total sin bolsa que contó
  libre_antes   integer NOT NULL,                             -- lo que la app tenía sin bolsa
  nuevas        integer NOT NULL,                             -- prendas de la tanda
  origen        text NOT NULL CHECK (origen IN ('vieja', 'produccion')),
  de_donde      text,
  entran        integer NOT NULL DEFAULT 0,                   -- lo que entró a bodega
  del_apartado  integer NOT NULL DEFAULT 0,
  encontradas   integer NOT NULL DEFAULT 0,                   -- entró y no estaba ni en el apartado
  en_proceso    integer NOT NULL DEFAULT 0,                   -- lo que había en producción al contar
  revisar       boolean NOT NULL DEFAULT false,
  movimiento_id uuid REFERENCES public.bodega_movimiento(id),
  deshecho      boolean NOT NULL DEFAULT false,
  deshecho_en   timestamptz,
  deshecho_por  text,
  usuario       text,
  creado_en     timestamptz NOT NULL DEFAULT now(),
  CHECK (origen <> 'vieja' OR length(btrim(COALESCE(de_donde, ''))) >= 3)
);
CREATE INDEX IF NOT EXISTS etiqueta_bolsa_conteo_talla_idx ON public.etiqueta_bolsa_conteo (cod_prenda, talla_2026);
CREATE INDEX IF NOT EXISTS etiqueta_bolsa_conteo_impresion_idx ON public.etiqueta_bolsa_conteo (impresion_id);

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['bodega_apartado_viejo', 'etiqueta_bolsa_conteo'] LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('DROP POLICY IF EXISTS biz_select ON public.%I', t);
    EXECUTE format('DROP POLICY IF EXISTS biz_insert ON public.%I', t);
    EXECUTE format('DROP POLICY IF EXISTS biz_update ON public.%I', t);
    EXECUTE format($p$CREATE POLICY biz_select ON public.%I FOR SELECT TO authenticated USING (public.current_user_role() = ANY (ARRAY['admin','operador']))$p$, t);
    EXECUTE format($p$CREATE POLICY biz_insert ON public.%I FOR INSERT TO authenticated WITH CHECK (public.current_user_role() = ANY (ARRAY['admin','operador']))$p$, t);
    EXECUTE format($p$CREATE POLICY biz_update ON public.%I FOR UPDATE TO authenticated USING (public.current_user_role() = ANY (ARRAY['admin','operador'])) WITH CHECK (public.current_user_role() = ANY (ARRAY['admin','operador']))$p$, t);
    EXECUTE format('REVOKE ALL ON public.%I FROM anon', t);
    EXECUTE format('REVOKE DELETE, TRUNCATE ON public.%I FROM authenticated', t);
  END LOOP;
  DROP TRIGGER IF EXISTS trg_audit ON public.etiqueta_bolsa_conteo;
  CREATE TRIGGER trg_audit AFTER INSERT OR UPDATE OR DELETE ON public.etiqueta_bolsa_conteo
    FOR EACH ROW EXECUTE FUNCTION public.fn_audit();
END $$;

-- 3) El plan cuenta lo que entró por conteo en las prendas SIN conteo físico
--    (falda, falda beige, falda c/elástico: ahí la bodega solo se veía por
--    bulto). En las prendas con conteo físico entra por el movimiento de bodega.
--    Se parcha la vista que ya está puesta (un solo renglón) y se comprueba.
DO $$
DECLARE d text; viejo text := 'COALESCE(n.cant::numeric, 0::numeric) AS nuevo';
  nuevo text := 'COALESCE(n.cant::numeric, 0::numeric) + COALESCE(( SELECT sum(ec.entran) FROM public.etiqueta_bolsa_conteo ec WHERE ec.cod_prenda = p.cod_prenda AND ec.talla_2026 = p.talla_2026 AND NOT ec.deshecho), 0::numeric)::numeric AS nuevo';
BEGIN
  d := pg_get_viewdef('public.vw_plan_produccion'::regclass, true);
  IF position('etiqueta_bolsa_conteo' IN d) > 0 THEN
    RAISE NOTICE 'vw_plan_produccion ya cuenta el conteo: no se toca';
  ELSE
    IF position(viejo IN d) = 0 THEN
      RAISE EXCEPTION 'vw_plan_produccion cambió: no encuentro el renglón de «nuevo». No se aplica v3.73.';
    END IF;
    -- security_invoker va explícito: CREATE OR REPLACE sin WITH lo quitaría (v3.62).
    EXECUTE 'CREATE OR REPLACE VIEW public.vw_plan_produccion WITH (security_invoker = true) AS ' || replace(d, viejo, nuevo);
  END IF;
END $$;

-- 4) En qué casilla de bodega (talla_key) entra una prenda y talla 2026.
CREATE OR REPLACE FUNCTION public._etiqueta_bolsa_talla_key(p_cod text, p_talla text)
 RETURNS text LANGUAGE plpgsql STABLE SET search_path TO '' AS $function$
DECLARE k text;
BEGIN
  -- La casilla que ya tiene más prendas de esa talla y con el largo que alcanza.
  SELECT e.talla_key INTO k FROM public.vw_bodega_equivalente e
   WHERE e.cod_prenda = p_cod AND e.talla_2026 = p_talla AND e.largo_alcanza
     AND (e.largo_2026_cm IS NULL OR e.largo_cm = e.largo_2026_cm)
   ORDER BY e.stock_actual DESC, e.talla_key LIMIT 1;
  IF k IS NOT NULL THEN RETURN k; END IF;
  SELECT p_cod || q.talla_vieja || COALESCE(q.largo_2026_cm::integer::text, '') INTO k
    FROM public.talla_equivalencia q
   WHERE q.cod_prenda = p_cod AND q.talla_2026 = p_talla
   ORDER BY q.talla_vieja DESC LIMIT 1;
  RETURN COALESCE(k, p_cod || substr(p_talla, 2));
END $function$;

-- 5) Imprimir, ahora con el conteo (los tres últimos son opcionales).
DROP FUNCTION IF EXISTS public.etiqueta_bolsa_imprimir(uuid, uuid, text, text, text, integer);
CREATE OR REPLACE FUNCTION public.etiqueta_bolsa_imprimir(
  p_temporada uuid, p_proveedor uuid, p_prenda text, p_color text, p_talla text, p_n integer,
  p_contadas integer DEFAULT NULL, p_origen text DEFAULT NULL, p_de_donde text DEFAULT NULL)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
DECLARE v record; b record; v_cod text; v_id uuid; v_nuevas integer; v_libre numeric; v_sin integer;
  v_hay boolean := false; v_entran integer := 0; v_apart integer := 0; v_enc integer := 0;
  v_resto integer := 0; v_mov uuid; v_conteo uuid; v_key text; v_nombre text; v_quien text; v_revisar boolean := false;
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

  INSERT INTO public.etiqueta_bolsa_impresion (temporada_id, proveedor_id, prenda, color, talla, tipo, desde, hasta, usuario, sin_entrada)
  VALUES (p_temporada, p_proveedor, p_prenda, p_color, p_talla, 'nueva', v.ultimo + 1, v.ultimo + p_n, v_quien, v_sin)
  RETURNING id INTO v_id;

  IF v_hay AND p_contadas IS NOT NULL AND p_origen IS NOT NULL AND (v_nuevas - v_libre) > 0 THEN
    INSERT INTO public.etiqueta_bolsa_conteo (impresion_id, prenda, color, talla, cod_prenda, talla_2026, contadas, libre_antes, nuevas,
           origen, de_donde, entran, del_apartado, encontradas, en_proceso, revisar, movimiento_id, usuario)
    VALUES (v_id, p_prenda, p_color, p_talla, b.cod_prenda, b.talla, p_contadas, v_libre::integer, v_nuevas,
           p_origen, NULLIF(btrim(COALESCE(p_de_donde, '')), ''), v_entran, v_apart, v_enc, COALESCE(b.en_proceso, 0)::integer, v_revisar, v_mov, v_quien)
    RETURNING id INTO v_conteo;
  END IF;

  RETURN jsonb_build_object('id', v_id, 'desde', v.ultimo + 1, 'hasta', v.ultimo + p_n, 'bolsas', v.bolsas, 'piezas', v.piezas,
    'sin_entrada', v_sin, 'conteo_id', v_conteo, 'entran', v_entran, 'del_apartado', v_apart, 'encontradas', v_enc, 'revisar', v_revisar);
END $function$;

-- 6) Deshacer un conteo (solo admin): anula el movimiento, no borra nada.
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
  IF c.movimiento_id IS NOT NULL THEN
    UPDATE public.bodega_movimiento
       SET anulado = true, anulado_en = now(), anulado_por = v_quien,
           anulado_motivo = 'Conteo al imprimir etiquetas deshecho' || COALESCE(': ' || NULLIF(btrim(p_motivo), ''), '')
     WHERE id = c.movimiento_id AND NOT anulado;
  END IF;
  UPDATE public.etiqueta_bolsa_conteo SET deshecho = true, deshecho_en = now(), deshecho_por = v_quien, revisar = false WHERE id = p_id;
  RETURN jsonb_build_object('id', c.id, 'entran', c.entran);
END $function$;

-- 7) Marcar un conteo como revisado (queda el registro, se quita el aviso).
CREATE OR REPLACE FUNCTION public.etiqueta_bolsa_conteo_revisado(p_id uuid)
 RETURNS void LANGUAGE sql SET search_path TO '' AS $function$
  UPDATE public.etiqueta_bolsa_conteo SET revisar = false WHERE id = p_id;
$function$;

GRANT EXECUTE ON FUNCTION public.etiqueta_bolsa_imprimir(uuid, uuid, text, text, text, integer, integer, text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.etiqueta_bolsa_conteo_deshacer(uuid, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.etiqueta_bolsa_conteo_revisado(uuid) TO authenticated;

INSERT INTO public._migraciones (nombre, aplicada_en)
SELECT 'migracion_v3_73_etiquetas_conteo.sql', now()
WHERE NOT EXISTS (SELECT 1 FROM public._migraciones WHERE nombre = 'migracion_v3_73_etiquetas_conteo.sql');
