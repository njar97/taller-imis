-- v3.89 (Javier 17-dic-2026, «dale»): imprimir etiquetas de TALLAS ESPECIALES desde el celular.
-- La cola etiqueta_trabajo acepta también envíos de alumnos (sin tanda de bolsa).
-- Solo agrega: lo ya registrado no cambia. Para deshacer: quitar las columnas nuevas y volver
-- impresion_id a NOT NULL (antes, borrar a mano los envíos de especiales).
ALTER TABLE public.etiqueta_trabajo
  ADD COLUMN IF NOT EXISTS especial_ids uuid[],
  ADD COLUMN IF NOT EXISTS especial_salida jsonb;
ALTER TABLE public.etiqueta_trabajo ALTER COLUMN impresion_id DROP NOT NULL;
ALTER TABLE public.etiqueta_trabajo
  ADD CONSTRAINT etiqueta_trabajo_de_quien_check CHECK (num_nonnulls(impresion_id, especial_ids) = 1);

CREATE OR REPLACE FUNCTION public._etiqueta_trabajo_fallo(p_trabajo uuid, p_mensaje text)
 RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path TO ''
AS $function$
DECLARE t public.etiqueta_trabajo; i public.etiqueta_bolsa_impresion; v_hasta integer; v_nota text;
BEGIN
  SELECT * INTO t FROM public.etiqueta_trabajo WHERE id = p_trabajo;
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

-- Al salir bien un envío de especiales: marca a los alumnos como impresos y anota de dónde sale cada prenda.
CREATE OR REPLACE FUNCTION public._etiqueta_trabajo_especial_ok(p_trabajo uuid)
 RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path TO ''
AS $function$
DECLARE t public.etiqueta_trabajo;
BEGIN
  SELECT * INTO t FROM public.etiqueta_trabajo WHERE id = p_trabajo;
  IF t.especial_ids IS NULL THEN RETURN NULL; END IF;
  UPDATE public.talla_especial SET etiqueta_impresa_en = now() WHERE id = ANY (t.especial_ids);
  INSERT INTO public.talla_especial_salida (talla_especial_id, cod_prenda, talla_2026, cantidad, origen, usuario)
  SELECT x.talla_especial_id, x.cod_prenda, x.talla_2026, x.cantidad, x.origen, t.pedido_por
    FROM jsonb_to_recordset(COALESCE(t.especial_salida, '[]'::jsonb))
      AS x(talla_especial_id uuid, cod_prenda text, talla_2026 text, cantidad integer, origen text)
   WHERE x.talla_especial_id = ANY (t.especial_ids)
     AND NOT EXISTS (SELECT 1 FROM public.talla_especial_salida s
                      WHERE s.talla_especial_id = x.talla_especial_id AND NOT s.anulado);
  RETURN 'alumnos marcados';
EXCEPTION WHEN others THEN
  RETURN 'se imprimió, pero no se anotó: ' || SQLERRM;
END $function$;
REVOKE ALL ON FUNCTION public._etiqueta_trabajo_especial_ok(uuid) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.etiqueta_trabajo_terminar(p_token text, p_id uuid, p_ok boolean, p_mensaje text DEFAULT NULL::text)
 RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO ''
AS $function$
DECLARE v_res text;
BEGIN
  IF p_token IS NULL OR NOT EXISTS (
       SELECT 1 FROM public.app_secreto WHERE clave = 'etiqueta_impresora_token' AND valor = p_token) THEN
    RAISE EXCEPTION 'no autorizado' USING ERRCODE = '42501';
  END IF;
  PERFORM set_config('app.firma', 'Ayudante de etiquetas (compu del taller)', true);
  UPDATE public.etiqueta_trabajo SET estado = CASE WHEN p_ok THEN 'impreso' ELSE 'error' END,
         mensaje = left(p_mensaje, 300), terminado_en = now()
   WHERE id = p_id AND estado = 'imprimiendo';
  IF NOT FOUND THEN RAISE EXCEPTION 'Ese envío no estaba imprimiéndose'; END IF;
  IF p_ok THEN v_res := public._etiqueta_trabajo_especial_ok(p_id);
  ELSE v_res := public._etiqueta_trabajo_fallo(p_id, p_mensaje); END IF;
  IF v_res IS NOT NULL THEN
    UPDATE public.etiqueta_trabajo SET mensaje = concat_ws(' · ', mensaje, v_res) WHERE id = p_id;
  END IF;
  RETURN jsonb_build_object('id', p_id, 'ok', p_ok, 'cuenta', v_res);
END $function$;

-- Si la impresora no lo toma, la app lo retira: que no salga después con otro rollo puesto.
CREATE OR REPLACE FUNCTION public.etiqueta_trabajo_cancelar_especial(p_id uuid)
 RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path TO ''
AS $function$
BEGIN
  IF COALESCE(public.current_user_role(), '') NOT IN ('admin', 'operador') THEN
    RAISE EXCEPTION 'no autorizado' USING ERRCODE = '42501';
  END IF;
  UPDATE public.etiqueta_trabajo SET estado = 'cancelado', terminado_en = now(), mensaje = 'Cancelado desde la app'
   WHERE id = p_id AND especial_ids IS NOT NULL AND estado = 'pendiente';
  RETURN FOUND;
END $function$;
REVOKE ALL ON FUNCTION public.etiqueta_trabajo_cancelar_especial(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.etiqueta_trabajo_cancelar_especial(uuid) TO authenticated;
