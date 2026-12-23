-- v3.136 (Javier, 23-dic): imprimir etiquetas K EN BLANCO desde la app (se llenan después al escanearlas).
-- Función public.etiqueta_k_imprimir_blanco(p_n): reserva p_n códigos K sin prenda, talla ni cantidad.
-- La tanda queda con cod_prenda = 'BLANCO' y talla_2026 = '' (esas columnas no admiten nulo).
CREATE OR REPLACE FUNCTION public.etiqueta_k_imprimir_blanco(p_n integer)
 RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $function$
DECLARE v_tanda uuid; v_cods text[]; v_id8 text; v_out jsonb := '[]'::jsonb; i integer;
BEGIN
  IF COALESCE(public.current_user_role(), '') NOT IN ('admin', 'operador') THEN
    RAISE EXCEPTION 'no autorizado' USING ERRCODE = '42501';
  END IF;
  IF p_n IS NULL OR p_n < 1 OR p_n > 100 THEN RAISE EXCEPTION 'De 1 a 100 etiquetas'; END IF;
  PERFORM pg_advisory_xact_lock(hashtext('etiqueta_k'));
  INSERT INTO public.etiqueta_k_tanda (origen, cod_prenda, talla_2026, n, de_donde, usuario)
  VALUES ('sin_corte', 'BLANCO', '', p_n, 'en blanco', public._etiqueta_bolsa_quien())
  RETURNING id INTO v_tanda;
  v_cods := public._etiqueta_k_siguientes(p_n);
  FOR i IN 1..p_n LOOP
    LOOP
      v_id8 := left(gen_random_uuid()::text, 8);
      EXIT WHEN NOT EXISTS (SELECT 1 FROM public.produccion_bulto x WHERE left(x.id::text, 8) = v_id8)
            AND NOT EXISTS (SELECT 1 FROM public.etiqueta_k k WHERE k.qr_id8 = v_id8);
    END LOOP;
    INSERT INTO public.etiqueta_k (codigo, qr_id8, tanda_id) VALUES (v_cods[i], v_id8, v_tanda);
    v_out := v_out || jsonb_build_object('codigo', v_cods[i], 'qr', v_id8);
  END LOOP;
  RETURN jsonb_build_object('tanda', v_tanda, 'etiquetas', v_out);
END $function$;
REVOKE ALL ON FUNCTION public.etiqueta_k_imprimir_blanco(integer) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.etiqueta_k_imprimir_blanco(integer) TO authenticated;
NOTIFY pgrst, 'reload schema';
