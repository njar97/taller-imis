-- ============================================================================
-- v3.118 · ETIQUETAS K (BULTO CON QR) DESDE LA APP  (21-dic-2026)
-- Pedido de Javier, 21-dic: «imprimir etiquetas para marcar, pero que pregunte
-- de dónde sale para no duplicar nada; si sale de producción tuvo que haber
-- registro de corte y si no hay, que quede reflejado».
-- ESCRITA, NO APLICADA. Se aplica solo con el «dale» de Javier.
--
--  · Cada tanda de etiquetas K queda anotada: quién, cuándo, de dónde sale,
--    prenda, talla, cuántas y qué bulto lleva cada código.
--  · De dónde sale:
--      produccion → se elige el bulto cortado (corte · rollo · talla). El QR
--                   lleva el id de ESE bulto (escanear lo abre) y el bulto
--                   queda con el código K. Un bulto con K vivo no recibe otra.
--      sin_corte  → «sale de producción pero no aparece el corte»: se imprime
--                   igual y la tanda queda en «Revisar» (sin registro de corte).
--                   No se suma nada a producción ni a bodega.
--      bodega     → prendas guardadas / del año anterior. No se mueve bodega
--                   (la etiqueta de bolsa la descuenta después, como siempre);
--                   se lleva la cuenta para que la misma prenda no salga dos
--                   veces: si se pide más de lo que hay del año anterior en
--                   bodega, queda en «Revisar».
--  · Los códigos nunca se repiten: siguen después de KFX (KAA–KFX ya los usó
--    la compu, lote_conteo_21nov) y saltan cualquier código que ya tenga un
--    bulto. Un código anulado NO vuelve a salir.
--  · Nada se borra: anular deja la marca y devuelve al bulto el código que
--    tenía antes.
--
-- Se deshace (en este orden):
--   1) volver a correr las definiciones ANTERIORES de _etiqueta_trabajo_fallo,
--      _etiqueta_trabajo_especial_ok y etiqueta_trabajo_tomar (son las mismas
--      de abajo SIN el bloque «k_tanda_id»: basta con quitar esas líneas);
--   2) ALTER TABLE etiqueta_trabajo DROP CONSTRAINT etiqueta_trabajo_de_quien_check,
--        ADD CONSTRAINT etiqueta_trabajo_de_quien_check CHECK (num_nonnulls(impresion_id, especial_ids) = 1);
--      (si ya hubo trabajos K, ese CHECK falla: dejar el de 3 columnas)
--   3) DROP TRIGGER trg_etiqueta_k_bulto ON produccion_bulto;
--      DROP FUNCTION etiqueta_k_imprimir, etiqueta_k_anular, etiqueta_k_revisado, etiqueta_k_salio,
--        _etiqueta_k_siguientes, _etiqueta_k_bulto; DROP VIEW vw_etiqueta_k;
--   4) las tablas etiqueta_k / etiqueta_k_tanda, _etiqueta_k_orden y la columna
--      etiqueta_trabajo.k_tanda_id se pueden dejar (no estorban).
-- ============================================================================

-- 1) Tandas ------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.etiqueta_k_tanda (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  origen          text NOT NULL CHECK (origen IN ('produccion', 'sin_corte', 'bodega')),
  cod_prenda      text NOT NULL,
  talla_2026      text NOT NULL,
  n               integer NOT NULL CHECK (n BETWEEN 1 AND 100),
  piezas          integer,                       -- suma de lo anotado (sin_corte / bodega)
  de_donde        text,                          -- nota libre de quien imprime
  disponible      integer,                       -- bodega: lo que la app tenía libre del año anterior al imprimir
  revisar         boolean NOT NULL DEFAULT false,
  motivo          text,                          -- por qué quedó en «Revisar»
  revisado_por    text,
  revisado_en     timestamptz,
  impresa_en      timestamptz,                   -- la cola confirmó que salió
  anulada         boolean NOT NULL DEFAULT false,
  anulada_en      timestamptz,
  anulada_por     text,
  anulada_motivo  text,
  usuario         text,
  creado_en       timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS etiqueta_k_tanda_talla_idx ON public.etiqueta_k_tanda (cod_prenda, talla_2026);

-- 2) Cada código K --------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.etiqueta_k (
  codigo               text PRIMARY KEY CHECK (codigo ~ '^K[A-Z]{2}$'),
  qr_id8               text UNIQUE,            -- lo que lleva el QR: …/B/<qr_id8>
  tanda_id             uuid REFERENCES public.etiqueta_k_tanda(id),
  produccion_bulto_id  uuid REFERENCES public.produccion_bulto(id),
  cantidad             integer CHECK (cantidad IS NULL OR cantidad BETWEEN 1 AND 500),
  etiqueta_antes       text,                   -- código que tenía el bulto antes de la K
  fuente               text NOT NULL DEFAULT 'app' CHECK (fuente IN ('app', 'pc')),
  anulada              boolean NOT NULL DEFAULT false,
  creado_en            timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS etiqueta_k_bulto_idx ON public.etiqueta_k (produccion_bulto_id);
CREATE INDEX IF NOT EXISTS etiqueta_k_tanda_idx ON public.etiqueta_k (tanda_id);

-- Orden de los códigos: K + 2 letras sin I, O, Q, W, Ñ (igual que lote_conteo_21nov.py).
CREATE OR REPLACE FUNCTION public._etiqueta_k_orden()
 RETURNS TABLE (codigo text, pos integer) LANGUAGE sql IMMUTABLE SET search_path TO '' AS $f$
  SELECT 'K' || a.l || b.l, ((a.i - 1) * 22 + b.i)::integer
    FROM unnest(string_to_array('A,B,C,D,E,F,G,H,J,K,L,M,N,P,R,S,T,U,V,X,Y,Z', ',')) WITH ORDINALITY a(l, i)
   CROSS JOIN unnest(string_to_array('A,B,C,D,E,F,G,H,J,K,L,M,N,P,R,S,T,U,V,X,Y,Z', ',')) WITH ORDINALITY b(l, i)
$f$;

-- KAA–KFX: los reservó la compu el 21-nov (reserva.csv, 130 códigos). Quedan tomados.
INSERT INTO public.etiqueta_k (codigo, fuente)
SELECT o.codigo, 'pc' FROM public._etiqueta_k_orden() o WHERE o.pos <= 130
ON CONFLICT (codigo) DO NOTHING;
-- Comprobación: el 130 tiene que ser KFX (si no, el orden no es el de la compu).
DO $$ BEGIN
  IF (SELECT codigo FROM public._etiqueta_k_orden() WHERE pos = 130) <> 'KFX' THEN
    RAISE EXCEPTION 'El orden de las K no coincide con reserva.csv (el 130 no es KFX). No se aplica v3.118.';
  END IF;
END $$;

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['etiqueta_k_tanda', 'etiqueta_k'] LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('DROP POLICY IF EXISTS biz_select ON public.%I', t);
    EXECUTE format($p$CREATE POLICY biz_select ON public.%I FOR SELECT TO authenticated USING (public.current_user_role() = ANY (ARRAY['admin','operador']))$p$, t);
    -- Se escribe solo por las funciones de abajo (SECURITY DEFINER).
    EXECUTE format('REVOKE ALL ON public.%I FROM anon', t);
    EXECUTE format('REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON public.%I FROM authenticated', t);
    EXECUTE format('DROP TRIGGER IF EXISTS trg_audit ON public.%I', t);
    EXECUTE format('CREATE TRIGGER trg_audit AFTER INSERT OR UPDATE OR DELETE ON public.%I FOR EACH ROW EXECUTE FUNCTION public.fn_audit()', t);
  END LOOP;
END $$;

-- 3) La cola de la Brother acepta también trabajos K ------------------------------
ALTER TABLE public.etiqueta_trabajo ADD COLUMN IF NOT EXISTS k_tanda_id uuid REFERENCES public.etiqueta_k_tanda(id);
ALTER TABLE public.etiqueta_trabajo DROP CONSTRAINT IF EXISTS etiqueta_trabajo_de_quien_check;
ALTER TABLE public.etiqueta_trabajo ADD CONSTRAINT etiqueta_trabajo_de_quien_check
  CHECK (num_nonnulls(impresion_id, especial_ids, k_tanda_id) = 1);

-- 4) Los siguientes códigos libres (nunca uno ya usado, anulado o puesto a mano en un bulto)
CREATE OR REPLACE FUNCTION public._etiqueta_k_siguientes(p_n integer)
 RETURNS text[] LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $f$
DECLARE v text[];
BEGIN
  SELECT array_agg(o.codigo ORDER BY o.pos) INTO v FROM (
    SELECT x.codigo, x.pos FROM public._etiqueta_k_orden() x
     WHERE x.pos > COALESCE((SELECT max(y.pos) FROM public._etiqueta_k_orden() y JOIN public.etiqueta_k k ON k.codigo = y.codigo), 0)
       AND NOT EXISTS (SELECT 1 FROM public.etiqueta_k k WHERE k.codigo = x.codigo)
       AND NOT EXISTS (SELECT 1 FROM public.produccion_bulto b WHERE upper(b.etiqueta) = x.codigo)
     ORDER BY x.pos LIMIT p_n) o;
  IF COALESCE(array_length(v, 1), 0) < p_n THEN
    RAISE EXCEPTION 'Se acabaron los códigos K (quedan %). Avise a Javier.', COALESCE(array_length(v, 1), 0);
  END IF;
  RETURN v;
END $f$;
REVOKE ALL ON FUNCTION public._etiqueta_k_siguientes(integer) FROM public, anon, authenticated;

-- 5) Imprimir (reserva los códigos y anota la tanda) -------------------------------
--  p_origen     'produccion' | 'sin_corte' | 'bodega'
--  p_bultos     produccion: los bultos elegidos (una etiqueta por bulto)
--  p_cantidades sin_corte / bodega: cuántas prendas lleva cada etiqueta (una por etiqueta)
CREATE OR REPLACE FUNCTION public.etiqueta_k_imprimir(
  p_origen text, p_cod_prenda text, p_talla text,
  p_bultos uuid[] DEFAULT NULL, p_cantidades integer[] DEFAULT NULL, p_de_donde text DEFAULT NULL)
 RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $f$
DECLARE v_quien text := public._etiqueta_bolsa_quien(); v_tanda uuid; v_n integer; v_cods text[];
  v_cod text := CASE WHEN p_cod_prenda = 'B' THEN 'C' ELSE p_cod_prenda END;
  v_rev boolean := false; v_mot text; v_disp integer := 0; v_usadas integer := 0; v_piezas integer;
  b record; v_id8 text; v_out jsonb := '[]'::jsonb; i integer;
BEGIN
  IF COALESCE(public.current_user_role(), '') NOT IN ('admin', 'operador') THEN
    RAISE EXCEPTION 'no autorizado' USING ERRCODE = '42501';
  END IF;
  IF p_origen IS NULL OR p_origen NOT IN ('produccion', 'sin_corte', 'bodega') THEN
    RAISE EXCEPTION 'Falta decir de dónde sale';
  END IF;
  IF COALESCE(v_cod, '') = '' OR COALESCE(p_talla, '') = '' THEN RAISE EXCEPTION 'Falta la prenda o la talla'; END IF;
  PERFORM pg_advisory_xact_lock(hashtext('etiqueta_k'));

  IF p_origen = 'produccion' THEN
    v_n := COALESCE(array_length(p_bultos, 1), 0);
    IF v_n = 0 THEN RAISE EXCEPTION 'Elija el bulto del corte del que sale'; END IF;
    IF v_n <> (SELECT count(DISTINCT x) FROM unnest(p_bultos) x) THEN RAISE EXCEPTION 'Hay un bulto repetido'; END IF;
  ELSE
    v_n := COALESCE(array_length(p_cantidades, 1), 0);
    IF v_n = 0 THEN RAISE EXCEPTION 'Falta cuántas etiquetas y cuántas prendas lleva cada una'; END IF;
    IF EXISTS (SELECT 1 FROM unnest(p_cantidades) c WHERE c IS NULL OR c < 1 OR c > 500) THEN
      RAISE EXCEPTION 'Cada etiqueta lleva de 1 a 500 prendas';
    END IF;
    v_piezas := (SELECT sum(c) FROM unnest(p_cantidades) c);
  END IF;
  IF v_n > 100 THEN RAISE EXCEPTION 'De a 100 etiquetas como máximo'; END IF;

  IF p_origen = 'sin_corte' THEN
    v_rev := true; v_mot := 'Sale de producción sin registro de corte';
  ELSIF p_origen = 'bodega' THEN
    -- Lo del año anterior que la app tiene en bodega (todas las listas y colores de esa prenda y talla)
    SELECT COALESCE(sum(o.viejas_total), 0)::integer INTO v_disp FROM public.vw_etiqueta_bolsa_origen o
     WHERE (CASE WHEN o.cod_prenda = 'B' THEN 'C' ELSE o.cod_prenda END) = v_cod AND o.talla = p_talla;
    SELECT COALESCE(sum(t.piezas), 0)::integer INTO v_usadas FROM public.etiqueta_k_tanda t
     WHERE t.origen = 'bodega' AND NOT t.anulada AND t.cod_prenda = v_cod AND t.talla_2026 = p_talla;
    IF v_usadas + v_piezas > v_disp THEN
      v_rev := true;
      v_mot := format('Pide %s del año anterior y en bodega quedan %s sin etiqueta K', v_piezas, GREATEST(v_disp - v_usadas, 0));
    END IF;
  END IF;

  INSERT INTO public.etiqueta_k_tanda (origen, cod_prenda, talla_2026, n, piezas, de_donde, disponible, revisar, motivo, usuario)
  VALUES (p_origen, v_cod, p_talla, v_n, v_piezas, NULLIF(btrim(COALESCE(p_de_donde, '')), ''),
          CASE WHEN p_origen = 'bodega' THEN GREATEST(v_disp - v_usadas, 0) END, v_rev, v_mot, v_quien)
  RETURNING id INTO v_tanda;

  v_cods := public._etiqueta_k_siguientes(v_n);
  FOR i IN 1..v_n LOOP
    IF p_origen = 'produccion' THEN
      SELECT pb.id, pb.etiqueta, e.cod_prenda, e.estado_manual, e.cantidad_original, e.codigo_bulto INTO b
        FROM public.produccion_bulto pb JOIN public.vw_produccion_estado e ON e.produccion_bulto_id = pb.id
       WHERE pb.id = p_bultos[i];
      IF NOT FOUND THEN RAISE EXCEPTION 'Ese bulto no está en producción'; END IF;
      IF (CASE WHEN b.cod_prenda = 'B' THEN 'C' ELSE b.cod_prenda END) <> v_cod THEN
        RAISE EXCEPTION 'El bulto % no es de esa prenda', split_part(b.codigo_bulto, '-', 1);
      END IF;
      IF EXISTS (SELECT 1 FROM public.etiqueta_k k WHERE k.produccion_bulto_id = b.id AND NOT k.anulada) THEN
        RAISE EXCEPTION 'El bulto % ya tiene etiqueta K: use «Volver a imprimir»', split_part(b.codigo_bulto, '-', 1);
      END IF;
      IF b.estado_manual = 'terminado' THEN
        v_rev := true; v_mot := concat_ws(' · ', v_mot, 'el bulto ' || split_part(b.codigo_bulto, '-', 1) || ' ya estaba terminado');
      END IF;
      v_id8 := left(b.id::text, 8);
      INSERT INTO public.etiqueta_k (codigo, qr_id8, tanda_id, produccion_bulto_id, cantidad, etiqueta_antes)
      VALUES (v_cods[i], v_id8, v_tanda, b.id, b.cantidad_original, b.etiqueta);
      PERFORM set_config('app.etiqueta_k', '1', true);
      UPDATE public.produccion_bulto SET etiqueta = v_cods[i], actualizado_en = now() WHERE id = b.id;
      PERFORM set_config('app.etiqueta_k', '', true);
      v_out := v_out || jsonb_build_object('codigo', v_cods[i], 'qr', v_id8, 'bulto', b.id,
                 'antes', split_part(b.codigo_bulto, '-', 1), 'cantidad', b.cantidad_original);
    ELSE
      -- QR nuevo: 8 letras que no choquen con ningún bulto ni con otra K.
      LOOP
        v_id8 := left(gen_random_uuid()::text, 8);
        EXIT WHEN NOT EXISTS (SELECT 1 FROM public.produccion_bulto x WHERE left(x.id::text, 8) = v_id8)
              AND NOT EXISTS (SELECT 1 FROM public.etiqueta_k k WHERE k.qr_id8 = v_id8);
      END LOOP;
      INSERT INTO public.etiqueta_k (codigo, qr_id8, tanda_id, cantidad)
      VALUES (v_cods[i], v_id8, v_tanda, p_cantidades[i]);
      v_out := v_out || jsonb_build_object('codigo', v_cods[i], 'qr', v_id8, 'cantidad', p_cantidades[i]);
    END IF;
  END LOOP;
  IF v_rev THEN UPDATE public.etiqueta_k_tanda SET revisar = true, motivo = v_mot WHERE id = v_tanda; END IF;
  RETURN jsonb_build_object('tanda', v_tanda, 'etiquetas', v_out, 'revisar', v_rev, 'motivo', v_mot,
                            'disponible', CASE WHEN p_origen = 'bodega' THEN GREATEST(v_disp - v_usadas, 0) END);
END $f$;
REVOKE ALL ON FUNCTION public.etiqueta_k_imprimir(text, text, text, uuid[], integer[], text) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.etiqueta_k_imprimir(text, text, text, uuid[], integer[], text) TO authenticated;

-- 6) Anular una tanda (no salió, o me equivoqué). Los códigos NO se vuelven a usar.
CREATE OR REPLACE FUNCTION public.etiqueta_k_anular(p_tanda uuid, p_motivo text DEFAULT NULL)
 RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $f$
DECLARE t public.etiqueta_k_tanda; k record; v_quien text := public._etiqueta_bolsa_quien(); v_dev integer := 0;
BEGIN
  IF COALESCE(public.current_user_role(), '') NOT IN ('admin', 'operador') THEN
    RAISE EXCEPTION 'no autorizado' USING ERRCODE = '42501';
  END IF;
  SELECT * INTO t FROM public.etiqueta_k_tanda WHERE id = p_tanda FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'No existe esa tanda'; END IF;
  IF t.anulada THEN RETURN jsonb_build_object('tanda', t.id, 'ya', true); END IF;
  -- Ya impresa: solo un administrador la anula (las etiquetas pueden estar pegadas).
  IF t.impresa_en IS NOT NULL AND public.current_user_role() IS DISTINCT FROM 'admin' THEN
    RAISE EXCEPTION 'Esa tanda ya salió: solo Javier la puede anular';
  END IF;
  FOR k IN SELECT * FROM public.etiqueta_k WHERE tanda_id = t.id AND NOT anulada AND produccion_bulto_id IS NOT NULL LOOP
    PERFORM set_config('app.etiqueta_k', '1', true);
    UPDATE public.produccion_bulto SET etiqueta = k.etiqueta_antes, actualizado_en = now()
     WHERE id = k.produccion_bulto_id AND etiqueta = k.codigo;
    IF FOUND THEN v_dev := v_dev + 1; END IF;
    PERFORM set_config('app.etiqueta_k', '', true);
  END LOOP;
  UPDATE public.etiqueta_k SET anulada = true WHERE tanda_id = t.id;
  UPDATE public.etiqueta_k_tanda SET anulada = true, anulada_en = now(), anulada_por = v_quien,
         anulada_motivo = NULLIF(btrim(COALESCE(p_motivo, '')), ''), revisar = false
   WHERE id = t.id;
  UPDATE public.etiqueta_trabajo SET estado = 'cancelado', terminado_en = now(), mensaje = 'La tanda K se anuló antes de imprimir'
   WHERE k_tanda_id = t.id AND estado = 'pendiente';
  RETURN jsonb_build_object('tanda', t.id, 'bultos_devueltos', v_dev);
END $f$;
REVOKE ALL ON FUNCTION public.etiqueta_k_anular(uuid, text) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.etiqueta_k_anular(uuid, text) TO authenticated;

-- 7) «Ya lo revisé» (solo admin): queda el registro, se quita el aviso.
CREATE OR REPLACE FUNCTION public.etiqueta_k_revisado(p_tanda uuid)
 RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $f$
BEGIN
  IF public.current_user_role() IS DISTINCT FROM 'admin' THEN
    RAISE EXCEPTION 'Solo un administrador lo marca como revisado';
  END IF;
  UPDATE public.etiqueta_k_tanda SET revisar = false, revisado_por = public._etiqueta_bolsa_quien(), revisado_en = now()
   WHERE id = p_tanda AND revisar;
END $f$;
REVOKE ALL ON FUNCTION public.etiqueta_k_revisado(uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.etiqueta_k_revisado(uuid) TO authenticated;

-- 7b) Mandadas DIRECTO a la Brother (compu del taller, sin cola): la app avisa
--     si salieron o no. Si no salieron, los códigos quedan reservados y la
--     tanda va a «Revisar» (no se reparten de nuevo).
CREATE OR REPLACE FUNCTION public.etiqueta_k_salio(p_tanda uuid, p_ok boolean, p_mensaje text DEFAULT NULL)
 RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $f$
BEGIN
  IF COALESCE(public.current_user_role(), '') NOT IN ('admin', 'operador') THEN
    RAISE EXCEPTION 'no autorizado' USING ERRCODE = '42501';
  END IF;
  IF p_ok THEN
    UPDATE public.etiqueta_k_tanda SET impresa_en = COALESCE(impresa_en, now()) WHERE id = p_tanda AND NOT anulada;
  ELSE
    UPDATE public.etiqueta_k_tanda
       SET revisar = true, motivo = concat_ws(' · ', motivo, 'No salió por la impresora: ' || COALESCE(left(p_mensaje, 200), 'error'))
     WHERE id = p_tanda AND NOT anulada AND impresa_en IS NULL;
  END IF;
END $f$;
REVOKE ALL ON FUNCTION public.etiqueta_k_salio(uuid, boolean, text) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.etiqueta_k_salio(uuid, boolean, text) TO authenticated;

-- 8) «Cambiar código» a mano en un bulto (lo que ya tiene la app): una K de la
--    app no puede ir en dos bultos; una K «sin corte» que se pone a mano en un
--    bulto queda ligada a él (la tanda sigue en «Revisar» hasta que Javier la
--    vea, pero ya dice a qué bulto fue).
CREATE OR REPLACE FUNCTION public._etiqueta_k_bulto()
 RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $f$
DECLARE k public.etiqueta_k;
BEGIN
  IF COALESCE(current_setting('app.etiqueta_k', true), '') = '1' THEN RETURN NEW; END IF;
  IF NEW.etiqueta IS NULL OR NEW.etiqueta IS NOT DISTINCT FROM OLD.etiqueta THEN RETURN NEW; END IF;
  SELECT * INTO k FROM public.etiqueta_k WHERE codigo = upper(NEW.etiqueta);
  IF NOT FOUND OR k.fuente = 'pc' THEN RETURN NEW; END IF;
  IF k.anulada THEN RAISE EXCEPTION 'La etiqueta % está anulada: use otra', k.codigo; END IF;
  IF k.produccion_bulto_id IS NOT NULL AND k.produccion_bulto_id <> NEW.id THEN
    RAISE EXCEPTION 'La etiqueta % ya es de otro bulto', k.codigo;
  END IF;
  IF k.produccion_bulto_id IS NULL THEN
    UPDATE public.etiqueta_k SET produccion_bulto_id = NEW.id, etiqueta_antes = OLD.etiqueta WHERE codigo = k.codigo;
    UPDATE public.etiqueta_k_tanda
       SET motivo = concat_ws(' · ', motivo, k.codigo || ' se puso a mano en un bulto (' || public._etiqueta_bolsa_quien() || ')')
     WHERE id = k.tanda_id;
  END IF;
  RETURN NEW;
END $f$;
REVOKE ALL ON FUNCTION public._etiqueta_k_bulto() FROM public, anon, authenticated;
DROP TRIGGER IF EXISTS trg_etiqueta_k_bulto ON public.produccion_bulto;
CREATE TRIGGER trg_etiqueta_k_bulto BEFORE UPDATE OF etiqueta ON public.produccion_bulto
  FOR EACH ROW EXECUTE FUNCTION public._etiqueta_k_bulto();

-- 9) La cola: qué pasa con un trabajo K al salir o al fallar ----------------------
-- Copiadas de la base el 21-dic-2026; solo se agrega la rama «k_tanda_id».
CREATE OR REPLACE FUNCTION public._etiqueta_trabajo_especial_ok(p_trabajo uuid)
 RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $function$
declare t public.etiqueta_trabajo;
begin
  select * into t from public.etiqueta_trabajo where id = p_trabajo;
  if t.k_tanda_id is not null then
    update public.etiqueta_k_tanda set impresa_en = coalesce(impresa_en, now()) where id = t.k_tanda_id;
    return 'etiquetas K anotadas';
  end if;
  if t.especial_ids is null then return null; end if;
  update public.talla_especial set etiqueta_impresa_en = now() where id = any (t.especial_ids);
  insert into public.talla_especial_salida (talla_especial_id, cod_prenda, talla_2026, cantidad, origen, usuario, talla_key)
  select x.talla_especial_id, x.cod_prenda, x.talla_2026, x.cantidad, x.origen, t.pedido_por, x.talla_key
    from jsonb_to_recordset(coalesce(t.especial_salida, '[]'::jsonb))
      as x(talla_especial_id uuid, cod_prenda text, talla_2026 text, cantidad integer, origen text, talla_key text)
   where x.talla_especial_id = any (t.especial_ids)
     and not exists (select 1 from public.talla_especial_salida s
                      where s.talla_especial_id = x.talla_especial_id and not s.anulado);
  return 'alumnos marcados';
exception when others then
  return 'se imprimió, pero no se anotó: ' || sqlerrm;
end $function$;

CREATE OR REPLACE FUNCTION public._etiqueta_trabajo_fallo(p_trabajo uuid, p_mensaje text)
 RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $function$
DECLARE t public.etiqueta_trabajo; i public.etiqueta_bolsa_impresion; v_hasta integer; v_nota text;
BEGIN
  SELECT * INTO t FROM public.etiqueta_trabajo WHERE id = p_trabajo;
  IF t.k_tanda_id IS NOT NULL THEN
    -- Los códigos quedan reservados (no se reparten de nuevo); la tanda queda para revisar.
    UPDATE public.etiqueta_k_tanda
       SET revisar = true, motivo = concat_ws(' · ', motivo, 'No salió por la impresora del taller: ' || COALESCE(p_mensaje, 'error'))
     WHERE id = t.k_tanda_id AND NOT anulada AND impresa_en IS NULL;
    RETURN 'etiquetas K: quedan en Revisar';
  END IF;
  IF t.especial_ids IS NOT NULL THEN RETURN 'tallas especiales: no quedan como impresas'; END IF;
  UPDATE public.etiqueta_trabajo SET estado = 'cancelado', terminado_en = now(),
         mensaje = 'No se mandó porque falló un envío anterior de esta tanda'
   WHERE impresion_id = t.impresion_id AND estado = 'pendiente' AND reintento = t.reintento AND id <> t.id;
  IF t.reintento THEN RETURN 'reintento: la cuenta no cambia'; END IF;
  SELECT * INTO i FROM public.etiqueta_bolsa_impresion WHERE id = t.impresion_id;
  IF i.anulada THEN RETURN 'la tanda ya estaba anulada'; END IF;
  v_nota := 'No salió por la impresora del taller: ' || COALESCE(p_mensaje, 'error');
  v_hasta := CASE WHEN i.tipo = 'nueva' AND t.primero > i.desde THEN t.primero - 1 ELSE NULL END;
  BEGIN
    PERFORM public.etiqueta_bolsa_corregir(i.id, v_hasta, v_nota);
    RETURN CASE WHEN v_hasta IS NULL THEN 'tanda anulada' ELSE 'tanda recortada hasta la ' || v_hasta END;
  EXCEPTION WHEN others THEN
    RETURN 'no se pudo corregir la cuenta: ' || SQLERRM;
  END;
END $function$;

CREATE OR REPLACE FUNCTION public.etiqueta_trabajo_tomar(p_token text)
 RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $function$
DECLARE t public.etiqueta_trabajo;
BEGIN
  IF p_token IS NULL OR NOT EXISTS (
       SELECT 1 FROM public.app_secreto WHERE clave = 'etiqueta_impresora_token' AND valor = p_token) THEN
    RAISE EXCEPTION 'no autorizado' USING ERRCODE = '42501';
  END IF;
  UPDATE public.etiqueta_trabajo w SET estado = 'cancelado', terminado_en = now(), mensaje = 'La tanda se anuló antes de imprimir'
    FROM public.etiqueta_bolsa_impresion i
   WHERE w.impresion_id = i.id AND w.estado = 'pendiente' AND i.anulada;
  UPDATE public.etiqueta_trabajo w SET estado = 'cancelado', terminado_en = now(), mensaje = 'La tanda K se anuló antes de imprimir'
    FROM public.etiqueta_k_tanda k
   WHERE w.k_tanda_id = k.id AND w.estado = 'pendiente' AND k.anulada;
  SELECT * INTO t FROM public.etiqueta_trabajo
   WHERE estado = 'pendiente' ORDER BY creado_en, primero LIMIT 1 FOR UPDATE SKIP LOCKED;
  IF NOT FOUND THEN RETURN NULL; END IF;
  UPDATE public.etiqueta_trabajo SET estado = 'imprimiendo', tomado_en = now() WHERE id = t.id;
  RETURN jsonb_build_object('id', t.id, 'nombre', COALESCE(t.nombre, 'Etiquetas de bolsa'), 'png', to_jsonb(t.png));
END $function$;

-- 10) Lo que ve la app: cada tanda con sus códigos y a qué bulto fue cada uno.
CREATE OR REPLACE VIEW public.vw_etiqueta_k WITH (security_invoker = true) AS
SELECT t.id AS tanda_id, t.origen, t.cod_prenda, t.talla_2026, t.n, t.piezas, t.de_donde, t.disponible,
       t.revisar, t.motivo, t.revisado_por, t.revisado_en, t.impresa_en, t.anulada, t.anulada_por, t.anulada_motivo,
       t.usuario, t.creado_en,
       (SELECT jsonb_agg(jsonb_build_object('codigo', k.codigo, 'qr', k.qr_id8, 'bulto', k.produccion_bulto_id,
                 'cantidad', k.cantidad, 'antes', k.etiqueta_antes, 'corte', e.codigo_corte) ORDER BY k.codigo)
          FROM public.etiqueta_k k LEFT JOIN public.vw_produccion_estado e ON e.produccion_bulto_id = k.produccion_bulto_id
         WHERE k.tanda_id = t.id) AS etiquetas
  FROM public.etiqueta_k_tanda t;
REVOKE ALL ON public.vw_etiqueta_k FROM anon;
GRANT SELECT ON public.vw_etiqueta_k TO authenticated;

INSERT INTO public._migraciones (nombre, aplicada_en)
SELECT 'migracion_v3_118_etiquetas_k.sql', now()
WHERE NOT EXISTS (SELECT 1 FROM public._migraciones WHERE nombre = 'migracion_v3_118_etiquetas_k.sql');
