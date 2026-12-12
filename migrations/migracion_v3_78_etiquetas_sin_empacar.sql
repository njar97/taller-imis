-- v3.78 · ETIQUETAS DE BOLSA: tanda «IMPRESA SIN EMPACAR»
-- Javier, 12-dic-2026 (camisa blanca T14, 51 etiquetas de IMIS que se imprimieron
-- y no se usaron): «¿Por qué no marcarla como impresas pero no como empacada?»
-- Una tanda marcada así conserva sus números (no se vuelven a imprimir), pero sus
-- prendas NO cuentan como empacadas ni gastan los saldos de origen: vuelven a
-- quedar sueltas en bodega. Al empacarlas de verdad se desmarca diciendo el origen;
-- si la bodega de la app no alcanza para esa tanda, frena.
-- Se deshace: UPDATE etiqueta_bolsa_impresion SET sin_empacar = false (las vistas
-- quedan igual que antes cuando ninguna tanda está marcada).

ALTER TABLE public.etiqueta_bolsa_impresion
  ADD COLUMN IF NOT EXISTS sin_empacar boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS sin_empacar_por text,
  ADD COLUMN IF NOT EXISTS sin_empacar_en timestamptz;

-- Las tres vistas se parchan sobre su definición vigente (no se reescriben).
DO $m$
DECLARE d text; n text;
BEGIN
  -- 1) cuenta: columna nueva al final, bolsas impresas sin empacar
  d := pg_get_viewdef('public.vw_etiqueta_bolsa_cuenta'::regclass);
  IF d NOT LIKE '%sin_empacar%' THEN
    n := regexp_replace(d, 'AS repuestas\s+FROM etiqueta_bolsa_impresion',
      'AS repuestas, (COALESCE(sum(((etiqueta_bolsa_impresion.hasta - etiqueta_bolsa_impresion.desde) + 1)) FILTER (WHERE ((etiqueta_bolsa_impresion.tipo = ''nueva''::text) AND etiqueta_bolsa_impresion.sin_empacar)), (0)::bigint))::integer AS sin_empacar FROM etiqueta_bolsa_impresion');
    IF n = d THEN RAISE EXCEPTION 'cuenta: ancla 1 no encontrada'; END IF;
    d := n;
    n := regexp_replace(d, 'END AS repuestas\s+FROM \(ped',
      'END AS repuestas, CASE WHEN ped.activo THEN COALESCE(imp.sin_empacar, 0) ELSE 0 END AS sin_empacar FROM (ped');
    IF n = d THEN RAISE EXCEPTION 'cuenta: ancla 2 no encontrada'; END IF;
    EXECUTE 'CREATE OR REPLACE VIEW public.vw_etiqueta_bolsa_cuenta AS ' || n;
  END IF;
  -- 2) plan de producción: empacado = etiquetas impresas menos las sin empacar
  d := pg_get_viewdef('public.vw_plan_produccion'::regclass);
  IF d NOT LIKE '%sin_empacar%' THEN
    n := replace(d, 'sum(LEAST((e.impresas * 2), e.piezas))', 'sum(LEAST(((e.impresas - e.sin_empacar) * 2), e.piezas))');
    IF n = d THEN RAISE EXCEPTION 'plan: ancla no encontrada'; END IF;
    EXECUTE 'CREATE OR REPLACE VIEW public.vw_plan_produccion AS ' || n;
  END IF;
  -- 3) origen: las tandas sin empacar no gastan saldo
  d := pg_get_viewdef('public.vw_etiqueta_bolsa_origen'::regclass);
  IF d NOT LIKE '%sin_empacar%' THEN
    n := replace(d, '(NOT i.anulada)', '(NOT i.anulada) AND (NOT i.sin_empacar)');
    IF n = d THEN RAISE EXCEPTION 'origen: ancla no encontrada'; END IF;
    EXECUTE 'CREATE OR REPLACE VIEW public.vw_etiqueta_bolsa_origen AS ' || n;
  END IF;
END $m$;

-- Marcar / desmarcar una tanda. p_sin = true: «no se usaron». p_sin = false:
-- «ya se empacaron» (pide el origen y que la bodega alcance).
CREATE OR REPLACE FUNCTION public.etiqueta_bolsa_sin_empacar(p_id uuid, p_sin boolean, p_de_viejas integer DEFAULT NULL)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
DECLARE r public.etiqueta_bolsa_impresion; v_piezas integer; v_prendas integer; v_libre integer;
BEGIN
  IF public.current_user_role() IS NULL OR public.current_user_role() NOT IN ('admin', 'operador') THEN
    RAISE EXCEPTION 'No tenés permiso para cambiar esa tanda';
  END IF;
  SELECT * INTO r FROM public.etiqueta_bolsa_impresion WHERE id = p_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'No se encontró esa tanda'; END IF;
  IF r.anulada OR r.tipo <> 'nueva' THEN RAISE EXCEPTION 'Esa tanda no se puede marcar'; END IF;
  SELECT c.piezas INTO v_piezas FROM public.vw_etiqueta_bolsa_cuenta c
   WHERE c.temporada_id = r.temporada_id AND c.proveedor_id = r.proveedor_id
     AND c.prenda = r.prenda AND c.color = r.color AND c.talla = r.talla;
  v_prendas := LEAST(r.hasta * 2, v_piezas) - LEAST((r.desde - 1) * 2, v_piezas);
  IF COALESCE(p_sin, false) THEN
    IF r.sin_empacar THEN RAISE EXCEPTION 'Esa tanda ya está marcada sin empacar'; END IF;
    UPDATE public.etiqueta_bolsa_impresion
       SET sin_empacar = true, sin_empacar_por = public._etiqueta_bolsa_quien(), sin_empacar_en = now()
     WHERE id = p_id;
  ELSE
    IF NOT r.sin_empacar THEN RAISE EXCEPTION 'Esa tanda no está marcada sin empacar'; END IF;
    IF p_de_viejas IS NULL OR p_de_viejas < 0 OR p_de_viejas > v_prendas THEN
      RAISE EXCEPTION 'Las del año anterior tienen que ser de 0 a %', v_prendas;
    END IF;
    SELECT COALESCE(b.bodega_libre, 0)::integer INTO v_libre FROM public.vw_etiqueta_bolsa_bodega b
     WHERE b.prenda = r.prenda AND b.color = r.color AND b.talla = r.talla;
    IF COALESCE(v_libre, 0) < v_prendas THEN
      RAISE EXCEPTION 'En bodega la app tiene % sin bolsa y esta tanda lleva %: falta anotar la entrada (plancha o conteo) antes de darla por empacada', COALESCE(v_libre, 0), v_prendas;
    END IF;
    UPDATE public.etiqueta_bolsa_impresion
       SET sin_empacar = false, sin_empacar_por = public._etiqueta_bolsa_quien(), sin_empacar_en = now(),
           de_viejas = p_de_viejas, origen_estimado = false, origen_por = public._etiqueta_bolsa_quien(), origen_en = now()
     WHERE id = p_id;
  END IF;
  RETURN jsonb_build_object('id', p_id, 'sin_empacar', COALESCE(p_sin, false), 'prendas', v_prendas);
END $function$;
REVOKE ALL ON FUNCTION public.etiqueta_bolsa_sin_empacar(uuid, boolean, integer) FROM anon, public;
GRANT EXECUTE ON FUNCTION public.etiqueta_bolsa_sin_empacar(uuid, boolean, integer) TO authenticated;

INSERT INTO public._migraciones (nombre, aplicada_en)
SELECT 'migracion_v3_78_etiquetas_sin_empacar.sql', now()
WHERE NOT EXISTS (SELECT 1 FROM public._migraciones WHERE nombre = 'migracion_v3_78_etiquetas_sin_empacar.sql');
