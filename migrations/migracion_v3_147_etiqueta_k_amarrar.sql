-- ══════════════════════════════════════════════════════════════════════
-- v3.147 · UNA SOLA FICHA PARA CUALQUIER CÓDIGO (Javier, 28-dic-2026)
-- «Que deje una sola para cualquier código que se ingrese.»
-- La etiqueta K anotada a mano se AMARRA a un bulto de corte de su misma prenda y talla:
--   · si el bulto trae justo esa cantidad, se le pone la etiqueta;
--   · si trae más, se aparta esa cantidad con dividir_bulto (el bulto de corte queda rebajado)
--     y la etiqueta va en la parte apartada.
-- Así la K usa la misma ficha del bulto (secuencia, bloqueos, quién lo hizo, cronómetro, bodega)
-- y nada se cuenta dos veces: no nace ningún bulto nuevo fuera de un corte.
-- Se toma el bulto de corte pendiente MÁS VIEJO de esa talla que alcance (decisión de Javier).
-- Lo que la etiqueta decía de «va en» queda marcado en el bulto como hecho, sin nombre ni pago.
--
-- REGRESO (sin borrar nada):
--   DROP FUNCTION public.etiqueta_k_amarrar(text);
--   Cada amarre queda en etiqueta_k_amarre (bulto, bulto de origen, cantidad): para soltar uno,
--   poner etiqueta = NULL en su bulto y produccion_bulto_id = NULL en la etiqueta.
-- ══════════════════════════════════════════════════════════════════════

CREATE TABLE IF NOT EXISTS public.etiqueta_k_amarre (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  codigo text NOT NULL,
  produccion_bulto_id uuid NOT NULL,
  bulto_origen_id uuid,                 -- bulto de corte que se rebajó (NULL: se tomó el bulto entero)
  cantidad integer NOT NULL,
  estado_k text,                        -- lo que la etiqueta decía de «va en»
  operaciones_marcadas integer NOT NULL DEFAULT 0,
  usuario text,
  creado_en timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS etiqueta_k_amarre_codigo_idx ON public.etiqueta_k_amarre (codigo);
ALTER TABLE public.etiqueta_k_amarre ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS biz_select ON public.etiqueta_k_amarre;
CREATE POLICY biz_select ON public.etiqueta_k_amarre FOR SELECT TO authenticated
  USING (public.current_user_role() = ANY (ARRAY['admin'::text, 'operador'::text]));
REVOKE ALL ON public.etiqueta_k_amarre FROM anon, authenticated;
GRANT SELECT ON public.etiqueta_k_amarre TO authenticated;

CREATE OR REPLACE FUNCTION public.etiqueta_k_amarrar(p_codigo text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE k public.etiqueta_k; v_quien text := public._etiqueta_bolsa_quien();
  v_cod text; v_key text; c record; v_bulto uuid; v_origen uuid;
  v_est text; v_det text; v_paso uuid; v_paso_orden integer; v_det_orden integer;
  v_n integer := 0; v_m integer := 0;
  v_hoy date := (now() AT TIME ZONE 'America/El_Salvador')::date;
  v_nota text;
BEGIN
  IF auth.uid() IS NOT NULL AND COALESCE(public.current_user_role(), '') NOT IN ('admin', 'operador') THEN
    RAISE EXCEPTION 'no autorizado' USING ERRCODE = '42501';
  END IF;
  SELECT * INTO k FROM public.etiqueta_k WHERE codigo = upper(btrim(p_codigo)) FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'No existe la etiqueta %', upper(btrim(p_codigo)); END IF;
  IF k.anulada THEN RETURN jsonb_build_object('amarrada', false, 'motivo', 'La etiqueta está anulada'); END IF;
  IF k.produccion_bulto_id IS NOT NULL THEN
    RETURN jsonb_build_object('amarrada', true, 'ya', true, 'bulto', k.produccion_bulto_id);
  END IF;
  SELECT pb.id INTO v_bulto FROM public.produccion_bulto pb WHERE pb.etiqueta = k.codigo LIMIT 1;
  IF v_bulto IS NOT NULL THEN RETURN jsonb_build_object('amarrada', true, 'ya', true, 'bulto', v_bulto); END IF;
  IF k.prenda IS NULL OR k.talla IS NULL OR k.cantidad IS NULL THEN
    RETURN jsonb_build_object('amarrada', false, 'motivo', 'La etiqueta está en blanco');
  END IF;
  IF lower(COALESCE(k.estado, '')) LIKE 'bodega%' THEN
    RETURN jsonb_build_object('amarrada', false, 'motivo', 'La etiqueta ya entró a bodega');
  END IF;
  v_cod := public._etiqueta_k_cod_prenda(k.prenda, k.color);
  IF v_cod IS NULL OR k.talla !~ '^T[0-9]{1,2}$' THEN
    RETURN jsonb_build_object('amarrada', false, 'motivo', 'No se reconoce la prenda o la talla');
  END IF;
  v_key := v_cod || substr(k.talla, 2);

  -- El bulto de corte más viejo de esa prenda y talla, sin etiqueta K, que alcance.
  SELECT pb.id, COALESCE(pb.cantidad_ajustada, trs.cantidad) AS cant INTO c
    FROM public.produccion_bulto pb
    JOIN public.tendido_rollo_salida trs ON trs.id = pb.tendido_rollo_salida_id
    JOIN public.tendido_rollo tr ON tr.id = trs.tendido_rollo_id
    JOIN public.tendido t ON t.id = tr.tendido_id
    JOIN public.tendido_talla_marcada ttm ON ttm.id = trs.tendido_talla_marcada_id
   WHERE COALESCE(pb.estado, 'pendiente') IN ('pendiente', 'en_proceso')
     AND pb.unido_a_id IS NULL AND pb.etiqueta IS NULL AND NOT COALESCE(pb.guardado, false)
     AND ttm.cod_prenda = v_cod
     AND COALESCE(pb.talla_corregida, trs.talla_key_salida) = v_key
     AND COALESCE(pb.cantidad_ajustada, trs.cantidad) >= k.cantidad
     AND NOT EXISTS (SELECT 1 FROM public.etiqueta_k e WHERE e.produccion_bulto_id = pb.id AND NOT e.anulada)
   ORDER BY t.fecha, t.creado_en, tr.numero_rollo, pb.creado_en
   LIMIT 1
   FOR UPDATE OF pb;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('amarrada', false, 'motivo',
      'No hay un bulto de corte de ' || k.prenda || ' ' || k.talla || ' con ' || k.cantidad || ' o más');
  END IF;

  IF c.cant = k.cantidad THEN
    v_bulto := c.id;
  ELSE
    PERFORM public.dividir_bulto(c.id, k.cantidad, 'Pasaron a la etiqueta ' || k.codigo || ' (' || v_quien || ')');
    SELECT pb.id INTO v_bulto FROM public.produccion_bulto pb
     WHERE pb.bulto_origen_id = c.id AND pb.etiqueta IS NULL AND pb.cantidad_ajustada = k.cantidad
       AND pb.observaciones LIKE 'Pasaron a la etiqueta ' || k.codigo || ' (%' LIMIT 1;
    -- (por fecha de creación fallaba al pasar varias etiquetas en una misma corrida: todas con la misma hora)
    IF v_bulto IS NULL THEN RAISE EXCEPTION 'No se pudo apartar la parte para %', k.codigo; END IF;
    v_origen := c.id;
  END IF;

  PERFORM set_config('app.etiqueta_k', '1', true);
  UPDATE public.produccion_bulto
     SET etiqueta = k.codigo, actualizado_en = now(),
         observaciones = concat_ws(' · ', NULLIF(btrim(observaciones), ''), 'Lleva la etiqueta ' || k.codigo || ' (' || v_quien || ')')
   WHERE id = v_bulto;
  UPDATE public.etiqueta_k SET produccion_bulto_id = v_bulto WHERE codigo = k.codigo;
  PERFORM set_config('app.etiqueta_k', '', true);

  -- Lo que la etiqueta decía de «va en»: lo de antes queda hecho en el bulto, sin nombre ni pago.
  v_est := regexp_replace(lower(btrim(split_part(COALESCE(k.estado, ''), ' · ', 1))), '^para ', '');
  v_det := lower(btrim(split_part(COALESCE(k.estado, ''), ' · ', 2)));
  v_nota := 'Marcado al amarrar la etiqueta ' || k.codigo || '; sin nombre ni pago';
  IF v_est <> '' THEN
    SELECT o.id, o.orden INTO v_paso, v_paso_orden FROM public.produccion_operacion o
     WHERE o.cod_prenda = v_cod AND o.activo
       AND (lower(btrim(split_part(o.nombre, ' (', 1))) = v_est OR lower(o.nombre) LIKE '%' || v_est || '%')
     ORDER BY (lower(btrim(split_part(o.nombre, ' (', 1))) = v_est) DESC, o.orden DESC LIMIT 1;
    IF v_paso IS NOT NULL AND v_det <> '' THEN
      SELECT d.orden INTO v_det_orden FROM public.produccion_operacion d
       WHERE d.paso_id = v_paso AND d.detalle AND lower(btrim(split_part(d.nombre, ' (', 1))) = v_det LIMIT 1;
    ELSIF v_paso IS NULL THEN
      -- No es un paso: puede ser una operación de adentro de un paso («ruedo», «plancha»).
      SELECT d.paso_id, d.orden INTO v_paso, v_det_orden FROM public.produccion_operacion d
       WHERE d.cod_prenda = v_cod AND d.detalle AND d.paso_id IS NOT NULL AND lower(d.nombre) LIKE '%' || v_est || '%'
       ORDER BY d.orden DESC LIMIT 1;
      IF v_paso IS NOT NULL THEN
        SELECT o.orden INTO v_paso_orden FROM public.produccion_operacion o WHERE o.id = v_paso;
      END IF;
    END IF;
    IF v_paso IS NOT NULL THEN
      INSERT INTO public.produccion_registro_operacion (produccion_bulto_id, operacion_id, operaria, fecha, cantidad_realizada, tipo, observaciones)
      SELECT v_bulto, o.id, 'Conteo (estimado)', v_hoy, k.cantidad, 'normal', v_nota
        FROM public.produccion_operacion o
       WHERE o.cod_prenda = v_cod AND o.activo AND o.orden < v_paso_orden
         AND NOT EXISTS (SELECT 1 FROM public.produccion_registro_operacion r
                          WHERE r.produccion_bulto_id = v_bulto AND r.operacion_id = o.id AND r.tipo = 'normal');
      GET DIAGNOSTICS v_n = ROW_COUNT;
      IF v_det_orden IS NOT NULL THEN
        INSERT INTO public.produccion_registro_operacion (produccion_bulto_id, operacion_id, operaria, fecha, cantidad_realizada, tipo, observaciones)
        SELECT v_bulto, d.id, 'Conteo (estimado)', v_hoy, k.cantidad, 'normal', v_nota
          FROM public.produccion_operacion d
         WHERE d.paso_id = v_paso AND d.detalle AND d.orden < v_det_orden
           AND NOT EXISTS (SELECT 1 FROM public.produccion_registro_operacion r
                            WHERE r.produccion_bulto_id = v_bulto AND r.operacion_id = d.id AND r.tipo = 'normal');
        GET DIAGNOSTICS v_m = ROW_COUNT;
      END IF;
    END IF;
  END IF;

  INSERT INTO public.etiqueta_k_amarre (codigo, produccion_bulto_id, bulto_origen_id, cantidad, estado_k, operaciones_marcadas, usuario)
  VALUES (k.codigo, v_bulto, v_origen, k.cantidad, k.estado, v_n + v_m, v_quien);

  RETURN jsonb_build_object('amarrada', true, 'bulto', v_bulto, 'origen', v_origen,
                            'cantidad', k.cantidad, 'marcadas', v_n + v_m);
END $function$;

REVOKE ALL ON FUNCTION public.etiqueta_k_amarrar(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.etiqueta_k_amarrar(text) TO authenticated, service_role;
