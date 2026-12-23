-- v3.138 (Javier, 23-dic): administrar UNA etiqueta K desde la app: volver a sacarla con el mismo código o anularla.
-- public.etiqueta_k_una(p_codigo, p_accion): 'reimprimir' devuelve lo que hace falta para dibujarla (y le da tanda
-- a las que salieron de la compu, que no tenían); 'anular' la marca «no usar» (no si está amarrada a un bulto).
CREATE OR REPLACE FUNCTION public.etiqueta_k_una(p_codigo text, p_accion text)
 RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $function$
DECLARE k public.etiqueta_k; v_cod text := upper(btrim(COALESCE(p_codigo, ''))); v_tanda uuid;
BEGIN
  IF COALESCE(public.current_user_role(), '') NOT IN ('admin', 'operador') THEN
    RAISE EXCEPTION 'no autorizado' USING ERRCODE = '42501';
  END IF;
  SELECT * INTO k FROM public.etiqueta_k WHERE codigo = v_cod FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'No existe la etiqueta %', v_cod; END IF;
  IF p_accion = 'reimprimir' THEN
    IF k.anulada THEN RAISE EXCEPTION 'La etiqueta % está anulada', v_cod; END IF;
    IF k.qr_id8 IS NULL THEN RAISE EXCEPTION 'La etiqueta % no tiene su QR guardado', v_cod; END IF;
    v_tanda := k.tanda_id;
    IF v_tanda IS NULL THEN
      INSERT INTO public.etiqueta_k_tanda (origen, cod_prenda, talla_2026, n, de_donde, usuario, impresa_en)
      VALUES ('sin_corte', 'BLANCO', '', 1, 'salió de la compu; vuelta a sacar', public._etiqueta_bolsa_quien(), k.creado_en)
      RETURNING id INTO v_tanda;
      UPDATE public.etiqueta_k SET tanda_id = v_tanda WHERE codigo = v_cod;
    END IF;
    RETURN jsonb_build_object('tanda', v_tanda, 'codigo', k.codigo, 'qr', k.qr_id8, 'cantidad', k.cantidad, 'talla', k.talla);
  ELSIF p_accion = 'anular' THEN
    IF k.anulada THEN RETURN jsonb_build_object('codigo', v_cod, 'ya', true); END IF;
    IF k.produccion_bulto_id IS NOT NULL THEN RAISE EXCEPTION 'La etiqueta % está puesta en un bulto: no se anula', v_cod; END IF;
    IF k.prenda IS NOT NULL THEN RAISE EXCEPTION 'La etiqueta % ya tiene prenda anotada: primero quítesela', v_cod; END IF;
    UPDATE public.etiqueta_k SET anulada = true WHERE codigo = v_cod;
    RETURN jsonb_build_object('codigo', v_cod, 'anulada', true);
  END IF;
  RAISE EXCEPTION 'Acción desconocida';
END $function$;
REVOKE ALL ON FUNCTION public.etiqueta_k_una(text, text) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.etiqueta_k_una(text, text) TO authenticated;
NOTIFY pgrst, 'reload schema';
