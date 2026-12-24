-- v3.141 · 24-dic-2026 (Javier, 23-dic): «si alguien que está en bodega quiere escanearle y
-- ponerle que entró, aquí no hay opción para poner eso». Y auditoría de la app (24-dic).
--
-- 1) vw_plan_produccion: en las prendas SIN conteo de bodega (faldas) lo que entraba a bodega
--    anotado sin bulto (cuaderno de plancha) no sumaba a «en bodega»: salía de producción y no
--    aparecía en ningún lado. Ahora suma (lo anotado al imprimir etiquetas ya iba por su conteo).
-- 2) _etiqueta_plancha_cuadrar: como ahora esas entradas cuentan, también se cuadran con lo que
--    Nelson ya había anotado al imprimir etiquetas (para no contar dos veces).
-- 3) bulto_a_bodega: pasa un bulto a bodega, entero o una parte (la parte que entra se aparta
--    en un bulto hijo y el resto sigue en producción con su misma etiqueta). Todo o nada.
-- 4) etiqueta_k_a_bodega / etiqueta_k_bodega_deshacer: lo mismo para una etiqueta K suelta
--    (sin bulto del corte): entra a bodega y baja de producción, como el cuaderno de plancha.
--    Queda anotado en etiqueta_k_bodega para poder deshacerlo exacto.
--
-- Para deshacer la migración hay un SQL de regreso guardado fuera del repo (no va en
-- migrations/ porque migrar.ps1 corre todo lo que encuentra ahí).

-- ── 1) El plan cuenta las entradas sin bulto en prendas sin conteo ───────────────────────────
DO $mig$
DECLARE v_def text := pg_get_viewdef('public.vw_plan_produccion'::regclass, true);
        v_ancla text := 'AND NOT ec.deshecho))::numeric, 0::numeric) AS nuevo,';
BEGIN
  IF position('sb.produccion_bulto_id IS NULL' in v_def) > 0 THEN
    RAISE NOTICE 'vw_plan_produccion ya cuenta las entradas sin bulto';
  ELSE
    IF position(v_ancla in v_def) = 0 THEN RAISE EXCEPTION 'vw_plan_produccion cambió: no encuentro dónde sumar las entradas sin bulto'; END IF;
    v_def := replace(v_def, v_ancla,
      'AND NOT ec.deshecho))::numeric, 0::numeric) + COALESCE((( SELECT sum(sb.cantidad) FROM bodega_movimiento sb'
      || ' WHERE sb.tipo = ''ENTRADA_PRODUCCION''::text AND sb.produccion_bulto_id IS NULL AND NOT sb.anulado'
      || ' AND sb.cod_prenda = p.cod_prenda AND (''T''::text || substr(sb.talla_key, length(sb.cod_prenda) + 1)) = p.talla_2026'
      || ' AND sb.fecha >= (( SELECT cfg.inicio FROM cfg))'
      || ' AND NOT (EXISTS ( SELECT 1 FROM etiqueta_bolsa_conteo ec2 WHERE ec2.movimiento_id = sb.id))))::numeric, 0::numeric) AS nuevo,');
    EXECUTE 'CREATE OR REPLACE VIEW public.vw_plan_produccion AS ' || v_def;
  END IF;
END $mig$;

-- ── 2) Cuadrar también las entradas sin bulto de prendas sin conteo ──────────────────────────
CREATE OR REPLACE FUNCTION public._etiqueta_plancha_cuadrar()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
DECLARE v_resta integer; v_talla text; v_bajo integer; c record;
BEGIN
  IF NEW.tipo <> 'ENTRADA_PRODUCCION' OR NEW.anulado OR COALESCE(current_setting('app.entrada_etiqueta', true), '') = '1' THEN RETURN NULL; END IF;
  v_resta := NEW.cantidad;
  IF TG_OP = 'UPDATE' THEN
    IF OLD.tipo = NEW.tipo AND NOT OLD.anulado THEN v_resta := NEW.cantidad - OLD.cantidad; END IF;
    IF EXISTS (SELECT 1 FROM public.etiqueta_bolsa_conteo x WHERE x.movimiento_id = NEW.id) THEN RETURN NULL; END IF;
  END IF;
  IF v_resta <= 0 THEN RETURN NULL; END IF;
  -- v3.141: el plan ya cuenta las entradas sin bulto de las prendas sin conteo de bodega
  -- (faldas), así que también reemplazan lo anotado al imprimir etiquetas.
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

-- ── 3) Bulto a bodega, entero o una parte ────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.bulto_a_bodega(p_id uuid, p_cantidad integer, p_resto text DEFAULT 'sigue', p_nombre_prenda text DEFAULT NULL)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
declare
  v      produccion_bulto%rowtype;
  v_cant int;
  v_suf  text;
  v_new  uuid;
  r      jsonb;
begin
  select * into v from produccion_bulto where id = p_id for update;
  if not found then raise exception 'No se encontró el bulto.'; end if;
  if p_cantidad is null or p_cantidad <= 0 then raise exception 'Falta cuántas entraron a bodega.'; end if;
  v_cant := coalesce(v.cantidad_ajustada, (select cantidad from tendido_rollo_salida where id = v.tendido_rollo_salida_id));
  -- Entero (o más de lo anotado), o lo que falta ya no sale: es el «terminar» de siempre.
  if v_cant is null or p_cantidad >= v_cant or coalesce(p_resto, 'sigue') <> 'sigue' then
    r := terminar_bulto(p_id, p_cantidad, p_nombre_prenda,
           case when v_cant is not null and p_cantidad < v_cant
                then 'Entraron ' || p_cantidad || ' de ' || v_cant || ' a bodega; el resto no sale' end);
    return r || jsonb_build_object('resto', 0, 'bulto_id', p_id);
  end if;
  -- Una parte: lo que entró se aparta en un bulto hijo y ese pasa a bodega. El resto sigue.
  v_suf := dividir_bulto(p_id, p_cantidad, 'Entró a bodega una parte (' || p_cantidad || ' de ' || v_cant || ')');
  select id into v_new from produccion_bulto
   where bulto_origen_id = p_id and sufijo_division = v_suf order by creado_en desc limit 1;
  if v_new is null then raise exception 'No se pudo apartar la parte que entró.'; end if;
  r := terminar_bulto(v_new, p_cantidad, p_nombre_prenda, null);
  return r || jsonb_build_object('resto', v_cant - p_cantidad, 'bulto_id', v_new, 'parte', v_suf);
end $function$;
REVOKE ALL ON FUNCTION public.bulto_a_bodega(uuid, integer, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.bulto_a_bodega(uuid, integer, text, text) TO authenticated, service_role;

-- ── 4) Etiqueta K suelta a bodega ────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public._etiqueta_k_cod_prenda(p_prenda text, p_color text)
 RETURNS text
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO ''
AS $function$
  SELECT CASE
    WHEN lower(btrim(p_prenda)) LIKE 'falda c%' THEN 'FCE'
    WHEN lower(btrim(p_prenda)) LIKE 'falda%'   THEN CASE WHEN lower(btrim(COALESCE(p_color, ''))) = 'beige' THEN 'FB' ELSE 'F' END
    WHEN lower(btrim(p_prenda)) LIKE 'pantal%'  THEN CASE WHEN lower(btrim(COALESCE(p_color, ''))) = 'beige' THEN 'PB' ELSE 'P' END
    WHEN lower(btrim(p_prenda)) LIKE 'short%'   THEN 'S'
    WHEN lower(btrim(p_prenda)) LIKE 'camisa%' OR lower(btrim(p_prenda)) LIKE 'blusa%'
         THEN CASE WHEN lower(btrim(COALESCE(p_color, ''))) = 'celeste' THEN 'CC' ELSE 'C' END
  END;
$function$;

-- Registro de lo que entró a bodega con una etiqueta K: sirve para deshacerlo exacto.
CREATE TABLE IF NOT EXISTS public.etiqueta_k_bodega (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  codigo         text NOT NULL,
  cantidad       integer NOT NULL CHECK (cantidad > 0),
  cantidad_antes integer NOT NULL,
  estado_antes   text,
  movimiento_id  uuid NOT NULL,
  en_proceso_id  uuid,
  cuadre         jsonb NOT NULL DEFAULT '[]'::jsonb,
  usuario        text,
  creado_en      timestamptz NOT NULL DEFAULT now(),
  deshecho       boolean NOT NULL DEFAULT false,
  deshecho_en    timestamptz,
  deshecho_por   text
);
CREATE INDEX IF NOT EXISTS etiqueta_k_bodega_codigo ON public.etiqueta_k_bodega (codigo, creado_en DESC);
ALTER TABLE public.etiqueta_k_bodega ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.etiqueta_k_bodega FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.etiqueta_k_bodega TO authenticated;
DROP POLICY IF EXISTS biz_select ON public.etiqueta_k_bodega;
CREATE POLICY biz_select ON public.etiqueta_k_bodega FOR SELECT TO authenticated
  USING (public.current_user_role() = ANY (ARRAY['admin'::text, 'operador'::text]));

-- Lo contrario de _etiqueta_bolsa_plancha_bajar: devuelve a un conteo de etiquetas lo que se le
-- había bajado porque «llegó por cuaderno o bulto» (se usa al deshacer esa llegada).
CREATE OR REPLACE FUNCTION public._etiqueta_bolsa_plancha_subir(p_conteo uuid, p_n integer, p_motivo text)
 RETURNS integer
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
DECLARE c public.etiqueta_bolsa_conteo; v integer;
BEGIN
  SELECT * INTO c FROM public.etiqueta_bolsa_conteo WHERE id = p_conteo FOR UPDATE;
  IF NOT FOUND OR c.deshecho OR c.origen <> 'produccion' THEN RETURN 0; END IF;
  v := LEAST(c.cuadradas, GREATEST(COALESCE(p_n, 0), 0));
  IF v = 0 THEN RETURN 0; END IF;
  IF c.entran = 0 THEN
    UPDATE public.bodega_movimiento
       SET anulado = false, anulado_en = NULL, anulado_por = NULL, anulado_motivo = NULL, cantidad = v,
           observaciones = concat_ws(' · ', observaciones, 'vuelven ' || v || ': ' || p_motivo)
     WHERE id = c.movimiento_id;
    UPDATE public.produccion_en_proceso
       SET estado = 'EN_PROCESO', cantidad = -v, observaciones = concat_ws(' · ', observaciones, 'salen otra vez ' || v || ': ' || p_motivo)
     WHERE id = c.en_proceso_id;
  ELSE
    UPDATE public.bodega_movimiento SET cantidad = cantidad + v, observaciones = concat_ws(' · ', observaciones, 'vuelven ' || v || ': ' || p_motivo)
     WHERE id = c.movimiento_id;
    UPDATE public.produccion_en_proceso SET cantidad = cantidad - v, observaciones = concat_ws(' · ', observaciones, 'salen otra vez ' || v || ': ' || p_motivo)
     WHERE id = c.en_proceso_id;
  END IF;
  UPDATE public.etiqueta_bolsa_conteo SET entran = entran + v, cuadradas = cuadradas - v WHERE id = c.id;
  RETURN v;
END $function$;
REVOKE ALL ON FUNCTION public._etiqueta_bolsa_plancha_subir(uuid, integer, text) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.etiqueta_k_a_bodega(p_codigo text, p_cantidad integer DEFAULT NULL)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE k public.etiqueta_k; v_quien text := public._etiqueta_bolsa_quien();
  v_cod text; v_n integer; v_num text; v_nombre text; v_mov uuid; v_pep uuid;
  v_antes jsonb; v_cuadre jsonb;
  v_hoy date := (now() AT TIME ZONE 'America/El_Salvador')::date;
BEGIN
  IF COALESCE(public.current_user_role(), '') NOT IN ('admin', 'operador') THEN
    RAISE EXCEPTION 'no autorizado' USING ERRCODE = '42501';
  END IF;
  SELECT * INTO k FROM public.etiqueta_k WHERE codigo = upper(btrim(p_codigo)) FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'No existe la etiqueta %', upper(btrim(p_codigo)); END IF;
  IF k.anulada THEN RAISE EXCEPTION 'La etiqueta % está anulada: no la use', k.codigo; END IF;
  IF k.produccion_bulto_id IS NOT NULL
     OR EXISTS (SELECT 1 FROM public.produccion_bulto pb WHERE pb.etiqueta = k.codigo) THEN
    RAISE EXCEPTION 'La etiqueta % es de un bulto del corte: se pasa a bodega desde el bulto', k.codigo;
  END IF;
  IF k.prenda IS NULL OR k.talla IS NULL OR k.cantidad IS NULL THEN
    RAISE EXCEPTION 'La etiqueta % está en blanco: anote primero prenda, talla y cantidad', k.codigo;
  END IF;
  IF lower(COALESCE(k.estado, '')) LIKE 'bodega%' THEN
    RAISE EXCEPTION 'La etiqueta % ya entró a bodega', k.codigo;
  END IF;
  v_n := COALESCE(p_cantidad, k.cantidad);
  IF v_n < 1 OR v_n > k.cantidad THEN
    RAISE EXCEPTION 'La etiqueta % tiene %: pueden entrar de 1 a %', k.codigo, k.cantidad, k.cantidad;
  END IF;
  v_cod := public._etiqueta_k_cod_prenda(k.prenda, k.color);
  IF v_cod IS NULL THEN RAISE EXCEPTION 'No se reconoce la prenda «%» de la etiqueta %: corrija sus datos', k.prenda, k.codigo; END IF;
  IF k.talla !~ '^T[0-9]{1,2}$' THEN RAISE EXCEPTION 'La talla «%» de la etiqueta % no es una talla del pedido: corrija sus datos', k.talla, k.codigo; END IF;
  v_num := substr(k.talla, 2);
  v_nombre := CASE v_cod WHEN 'C' THEN 'CAMISA' WHEN 'CC' THEN 'CAMISA_CELESTE' WHEN 'P' THEN 'PANTALON'
                WHEN 'PB' THEN 'PANTALON_BEIGE' WHEN 'F' THEN 'FALDA' WHEN 'FB' THEN 'FALDA_BEIGE'
                WHEN 'FCE' THEN 'FALDA_C.E' WHEN 'S' THEN 'SHORT' END;

  -- Lo que Nelson ya había anotado al imprimir etiquetas se cuadra solo al entrar esto (no se
  -- cuenta dos veces). Se guarda cuánto bajó cada conteo para poder deshacerlo exacto.
  SELECT COALESCE(jsonb_object_agg(c.id::text, c.entran), '{}'::jsonb) INTO v_antes
    FROM public.etiqueta_bolsa_conteo c
   WHERE c.cod_prenda = v_cod AND c.origen = 'produccion' AND NOT c.deshecho AND c.entran > 0;

  INSERT INTO public.bodega_movimiento (tipo, cod_prenda, nombre_prenda, talla_key, cantidad, fecha, usuario, observaciones)
  VALUES ('ENTRADA_PRODUCCION', v_cod, v_nombre, v_cod || v_num, v_n, v_hoy, v_quien,
          'Etiqueta K ' || k.codigo || ' entró a bodega: ' || v_n
          || CASE WHEN v_n < k.cantidad THEN ' de ' || k.cantidad ELSE '' END || ' · sin bulto · anotado en la app')
  RETURNING id INTO v_mov;

  SELECT COALESCE(jsonb_agg(jsonb_build_object('conteo', c.id, 'n', (v_antes ->> c.id::text)::integer - c.entran)), '[]'::jsonb)
    INTO v_cuadre
    FROM public.etiqueta_bolsa_conteo c
   WHERE v_antes ? c.id::text AND (v_antes ->> c.id::text)::integer > c.entran;

  INSERT INTO public.produccion_en_proceso (fecha, cod_prenda, talla_2026, cantidad, estado, fuente, usuario, observaciones)
  VALUES (v_hoy, v_cod, k.talla, -v_n, 'EN_PROCESO', 'Etiqueta K (app)', v_quien,
          'Salió a bodega: etiqueta ' || k.codigo || ': ' || v_n || ' · movimiento ' || v_mov)
  RETURNING id INTO v_pep;

  INSERT INTO public.etiqueta_k_bodega (codigo, cantidad, cantidad_antes, estado_antes, movimiento_id, en_proceso_id, cuadre, usuario)
  VALUES (k.codigo, v_n, k.cantidad, k.estado, v_mov, v_pep, v_cuadre, v_quien);

  IF v_n = k.cantidad THEN
    PERFORM public.etiqueta_k_asignar(k.codigo, k.prenda, k.color, k.talla, k.cantidad, 'bodega', 'Entró a bodega');
  ELSE
    PERFORM public.etiqueta_k_asignar(k.codigo, k.prenda, k.color, k.talla, k.cantidad - v_n, k.estado,
                                      'Entraron ' || v_n || ' a bodega; quedan ' || (k.cantidad - v_n));
  END IF;
  RETURN jsonb_build_object('codigo', k.codigo, 'cantidad', v_n, 'resto', k.cantidad - v_n,
                            'cod_prenda', v_cod, 'talla', k.talla);
END $function$;
REVOKE ALL ON FUNCTION public.etiqueta_k_a_bodega(text, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.etiqueta_k_a_bodega(text, integer) TO authenticated, service_role;

-- Deshacer la última entrada a bodega de una etiqueta K (no borra: anula y deja todo como estaba).
CREATE OR REPLACE FUNCTION public.etiqueta_k_bodega_deshacer(p_codigo text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE r public.etiqueta_k_bodega; k public.etiqueta_k; m public.bodega_movimiento;
  v_quien text := public._etiqueta_bolsa_quien(); v_codigo text := upper(btrim(p_codigo)); x jsonb;
BEGIN
  IF COALESCE(public.current_user_role(), '') NOT IN ('admin', 'operador') THEN
    RAISE EXCEPTION 'no autorizado' USING ERRCODE = '42501';
  END IF;
  SELECT * INTO k FROM public.etiqueta_k WHERE codigo = v_codigo FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'No existe la etiqueta %', v_codigo; END IF;
  SELECT * INTO r FROM public.etiqueta_k_bodega
   WHERE codigo = v_codigo AND NOT deshecho ORDER BY creado_en DESC LIMIT 1 FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'La etiqueta % no tiene una entrada a bodega anotada en la app', v_codigo; END IF;
  SELECT * INTO m FROM public.bodega_movimiento WHERE id = r.movimiento_id FOR UPDATE;

  UPDATE public.bodega_movimiento
     SET anulado = true, anulado_en = now(), anulado_por = v_quien,
         anulado_motivo = 'Se deshizo «Entró a bodega» de la etiqueta ' || v_codigo
   WHERE id = r.movimiento_id AND NOT anulado;
  UPDATE public.produccion_en_proceso
     SET estado = 'ANULADO', observaciones = concat_ws(' · ', observaciones, 'ANULADO: se deshizo «Entró a bodega» (' || v_quien || ')')
   WHERE id = r.en_proceso_id AND estado = 'EN_PROCESO';
  FOR x IN SELECT * FROM jsonb_array_elements(r.cuadre) LOOP
    PERFORM public._etiqueta_bolsa_plancha_subir((x ->> 'conteo')::uuid, (x ->> 'n')::integer,
                                                 'se deshizo la entrada de la etiqueta ' || v_codigo);
  END LOOP;
  UPDATE public.etiqueta_k_bodega SET deshecho = true, deshecho_en = now(), deshecho_por = v_quien WHERE id = r.id;

  -- La etiqueta vuelve a como estaba, si sigue siendo de la misma prenda y talla.
  IF k.prenda IS NOT NULL AND k.talla IS NOT NULL AND m.id IS NOT NULL
     AND public._etiqueta_k_cod_prenda(k.prenda, k.color) = m.cod_prenda
     AND m.talla_key = m.cod_prenda || substr(k.talla, 2) THEN
    IF lower(COALESCE(k.estado, '')) LIKE 'bodega%' THEN
      PERFORM public.etiqueta_k_asignar(v_codigo, k.prenda, k.color, k.talla, r.cantidad_antes, r.estado_antes,
                                        'Se deshizo «Entró a bodega»');
    ELSE
      PERFORM public.etiqueta_k_asignar(v_codigo, k.prenda, k.color, k.talla, LEAST(COALESCE(k.cantidad, 0) + r.cantidad, 500), k.estado,
                                        'Se deshizo «Entró a bodega» de ' || r.cantidad);
    END IF;
  END IF;
  RETURN jsonb_build_object('codigo', v_codigo, 'cantidad', r.cantidad);
END $function$;
REVOKE ALL ON FUNCTION public.etiqueta_k_bodega_deshacer(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.etiqueta_k_bodega_deshacer(text) TO authenticated, service_role;

INSERT INTO public._migraciones (nombre, aplicada_en)
SELECT 'migracion_v3_141_entro_a_bodega.sql', now()
WHERE NOT EXISTS (SELECT 1 FROM public._migraciones WHERE nombre = 'migracion_v3_141_entro_a_bodega.sql');
