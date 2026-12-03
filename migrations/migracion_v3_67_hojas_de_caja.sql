-- v3.67 · Hojas de caja (Kyocera, carta) a partir de las etiquetas de bolsa
-- Cada caja lleva un rango continuo de bolsas YA etiquetadas de una empresa +
-- prenda + color + talla: caja 1 = bolsas 001–025, caja 2 = 026–050…
-- La cantidad de bolsas por caja queda guardada por prenda y talla.
-- Volver a sacar una hoja no suma. Borrar = anular, y solo la ÚLTIMA caja
-- (para que los rangos no queden con huecos). Nada se borra de verdad.

-- 1. Bolsas por caja, guardadas ───────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.etiqueta_caja_config (
  temporada_id    uuid NOT NULL REFERENCES public.temporada(id),
  proveedor_id    uuid NOT NULL REFERENCES public.proveedor(id),
  prenda          text NOT NULL,
  color           text NOT NULL,
  talla           text NOT NULL,
  bolsas_por_caja integer NOT NULL CHECK (bolsas_por_caja BETWEEN 1 AND 500),
  usuario         text,
  actualizado_en  timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (temporada_id, proveedor_id, prenda, color, talla)
);

-- 2. Cada caja ────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.etiqueta_caja (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  temporada_id  uuid NOT NULL REFERENCES public.temporada(id),
  proveedor_id  uuid NOT NULL REFERENCES public.proveedor(id),
  prenda        text NOT NULL,
  color         text NOT NULL,
  talla         text NOT NULL,
  numero        integer NOT NULL CHECK (numero >= 1),
  desde         integer NOT NULL CHECK (desde >= 1),
  hasta         integer NOT NULL,
  total_cajas   integer,              -- «caja 3 de 12» según la cantidad de ese momento
  veces         integer NOT NULL DEFAULT 1,   -- cuántas veces se sacó la hoja
  anulada       boolean NOT NULL DEFAULT false,
  anulada_en    timestamptz,
  anulada_por   text,
  nota          text,
  usuario       text,
  creado_en     timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT etiqueta_caja_rango_chk CHECK (hasta >= desde)
);
CREATE INDEX IF NOT EXISTS etiqueta_caja_clave_idx
  ON public.etiqueta_caja (temporada_id, proveedor_id, prenda, color, talla);

ALTER TABLE public.etiqueta_caja_config ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.etiqueta_caja        ENABLE ROW LEVEL SECURITY;
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['etiqueta_caja_config', 'etiqueta_caja'] LOOP
    EXECUTE format('DROP POLICY IF EXISTS biz_select ON public.%I', t);
    EXECUTE format($p$CREATE POLICY biz_select ON public.%I FOR SELECT TO authenticated USING (public.current_user_role() = ANY (ARRAY['admin','operador']))$p$, t);
    -- Se escribe solo por las funciones de abajo.
    EXECUTE format('REVOKE ALL ON public.%I FROM anon', t);
    EXECUTE format('REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON public.%I FROM authenticated', t);
    EXECUTE format('GRANT SELECT ON public.%I TO authenticated', t);
  END LOOP;
  DROP TRIGGER IF EXISTS trg_audit ON public.etiqueta_caja;
  CREATE TRIGGER trg_audit AFTER INSERT OR UPDATE OR DELETE ON public.etiqueta_caja
    FOR EACH ROW EXECUTE FUNCTION public.fn_audit();
END $$;

-- 3. Funciones ────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public._etiqueta_caja_permiso() RETURNS void
LANGUAGE plpgsql STABLE SET search_path = '' AS $$
BEGIN
  IF COALESCE(public.current_user_role(), '') NOT IN ('admin', 'operador') THEN
    RAISE EXCEPTION 'no autorizado' USING ERRCODE = '42501';
  END IF;
END $$;

-- Guardar cuántas bolsas lleva cada caja de esa prenda y talla.
CREATE OR REPLACE FUNCTION public.etiqueta_caja_guardar_cantidad(
  p_temporada uuid, p_proveedor uuid, p_prenda text, p_color text, p_talla text, p_bolsas integer
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  PERFORM public._etiqueta_caja_permiso();
  IF p_bolsas IS NULL OR p_bolsas < 1 OR p_bolsas > 500 THEN
    RAISE EXCEPTION 'Las bolsas por caja tienen que ser de 1 a 500';
  END IF;
  INSERT INTO public.etiqueta_caja_config AS c (temporada_id, proveedor_id, prenda, color, talla, bolsas_por_caja, usuario)
  VALUES (p_temporada, p_proveedor, p_prenda, p_color, p_talla, p_bolsas, public._etiqueta_bolsa_quien())
  ON CONFLICT (temporada_id, proveedor_id, prenda, color, talla)
  DO UPDATE SET bolsas_por_caja = EXCLUDED.bolsas_por_caja, usuario = EXCLUDED.usuario, actualizado_en = now();
  RETURN jsonb_build_object('bolsas_por_caja', p_bolsas);
END $$;

-- Sacar las siguientes cajas: p_cajas cajas de p_bolsas bolsas, con bolsas
-- que ya tienen etiqueta y todavía no están en ninguna caja. La última puede
-- quedar con menos si p_incompleta (lo que sobra al final del pedido).
CREATE OR REPLACE FUNCTION public.etiqueta_caja_sacar(
  p_temporada uuid, p_proveedor uuid, p_prenda text, p_color text, p_talla text,
  p_bolsas integer, p_cajas integer DEFAULT 1, p_incompleta boolean DEFAULT false
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v record; v_en_caja integer; v_num integer; v_libres integer; v_total integer;
        v_desde integer; v_hasta integer; v_ids jsonb := '[]'::jsonb; v_id uuid; i integer;
BEGIN
  PERFORM public._etiqueta_caja_permiso();
  IF p_bolsas IS NULL OR p_bolsas < 1 OR p_bolsas > 500 THEN RAISE EXCEPTION 'Las bolsas por caja tienen que ser de 1 a 500'; END IF;
  IF p_cajas IS NULL OR p_cajas < 1 OR p_cajas > 100 THEN RAISE EXCEPTION 'De 1 a 100 cajas de una vez'; END IF;
  PERFORM pg_advisory_xact_lock(hashtext('etq_caja|' || p_temporada || '|' || p_proveedor || '|' || p_prenda || '|' || p_color || '|' || p_talla));
  SELECT * INTO v FROM public.vw_etiqueta_bolsa_cuenta
   WHERE temporada_id = p_temporada AND proveedor_id = p_proveedor
     AND prenda = p_prenda AND color = p_color AND talla = p_talla AND activo;
  IF NOT FOUND THEN RAISE EXCEPTION 'Esa prenda y talla no está en el pedido de esa empresa'; END IF;
  SELECT COALESCE(max(hasta), 0), COALESCE(max(numero), 0) INTO v_en_caja, v_num
    FROM public.etiqueta_caja
   WHERE temporada_id = p_temporada AND proveedor_id = p_proveedor
     AND prenda = p_prenda AND color = p_color AND talla = p_talla AND NOT anulada;
  v_libres := v.ultimo - v_en_caja;
  IF v_libres <= 0 THEN RAISE EXCEPTION 'No hay bolsas etiquetadas sin caja (van impresas hasta la %)', v.ultimo; END IF;
  IF NOT p_incompleta AND v_libres < p_bolsas * p_cajas THEN
    RAISE EXCEPTION 'Solo hay % bolsas etiquetadas sin caja (alcanza para % cajas de %)', v_libres, v_libres / p_bolsas, p_bolsas;
  END IF;
  -- Cajas que lleva el pedido completo con esta cantidad.
  v_total := v_num + ceil((v.bolsas - v_en_caja)::numeric / p_bolsas)::integer;
  FOR i IN 1..p_cajas LOOP
    v_desde := v_en_caja + 1;
    v_hasta := least(v_en_caja + p_bolsas, v.ultimo);
    EXIT WHEN v_hasta < v_desde;
    v_num := v_num + 1;
    INSERT INTO public.etiqueta_caja (temporada_id, proveedor_id, prenda, color, talla, numero, desde, hasta, total_cajas, usuario)
    VALUES (p_temporada, p_proveedor, p_prenda, p_color, p_talla, v_num, v_desde, v_hasta, v_total, public._etiqueta_bolsa_quien())
    RETURNING id INTO v_id;
    v_ids := v_ids || jsonb_build_object('id', v_id, 'numero', v_num, 'desde', v_desde, 'hasta', v_hasta, 'total_cajas', v_total);
    v_en_caja := v_hasta;
  END LOOP;
  RETURN jsonb_build_object('cajas', v_ids);
END $$;

-- Volver a sacar la hoja: no suma, solo cuenta las veces.
CREATE OR REPLACE FUNCTION public.etiqueta_caja_reimprimir(p_id uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE r public.etiqueta_caja;
BEGIN
  PERFORM public._etiqueta_caja_permiso();
  UPDATE public.etiqueta_caja SET veces = veces + 1 WHERE id = p_id AND NOT anulada RETURNING * INTO r;
  IF NOT FOUND THEN RAISE EXCEPTION 'Esa caja no existe o está borrada'; END IF;
  RETURN to_jsonb(r);
END $$;

-- Borrar (anular) la ÚLTIMA caja: sus bolsas vuelven a quedar sin caja.
CREATE OR REPLACE FUNCTION public.etiqueta_caja_borrar(p_id uuid, p_motivo text DEFAULT NULL) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE r public.etiqueta_caja; v_ult integer;
BEGIN
  PERFORM public._etiqueta_caja_permiso();
  SELECT * INTO r FROM public.etiqueta_caja WHERE id = p_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'No se encontró esa caja'; END IF;
  IF r.anulada THEN RAISE EXCEPTION 'Esa caja ya estaba borrada'; END IF;
  PERFORM pg_advisory_xact_lock(hashtext('etq_caja|' || r.temporada_id || '|' || r.proveedor_id || '|' || r.prenda || '|' || r.color || '|' || r.talla));
  SELECT max(numero) INTO v_ult FROM public.etiqueta_caja
   WHERE temporada_id = r.temporada_id AND proveedor_id = r.proveedor_id AND prenda = r.prenda
     AND color = r.color AND talla = r.talla AND NOT anulada;
  IF r.numero <> v_ult THEN RAISE EXCEPTION 'Solo se borra la última caja (la %)', v_ult; END IF;
  UPDATE public.etiqueta_caja
     SET anulada = true, anulada_en = now(), anulada_por = public._etiqueta_bolsa_quien(),
         nota = concat_ws(' · ', nota, NULLIF(btrim(COALESCE(p_motivo, '')), ''))
   WHERE id = p_id;
  RETURN jsonb_build_object('id', p_id, 'anulada', true);
END $$;

REVOKE ALL ON FUNCTION public._etiqueta_caja_permiso() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.etiqueta_caja_guardar_cantidad(uuid, uuid, text, text, text, integer) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.etiqueta_caja_sacar(uuid, uuid, text, text, text, integer, integer, boolean) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.etiqueta_caja_reimprimir(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.etiqueta_caja_borrar(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public._etiqueta_caja_permiso() TO authenticated;
GRANT EXECUTE ON FUNCTION public.etiqueta_caja_guardar_cantidad(uuid, uuid, text, text, text, integer) TO authenticated;
GRANT EXECUTE ON FUNCTION public.etiqueta_caja_sacar(uuid, uuid, text, text, text, integer, integer, boolean) TO authenticated;
GRANT EXECUTE ON FUNCTION public.etiqueta_caja_reimprimir(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.etiqueta_caja_borrar(uuid, text) TO authenticated;

INSERT INTO public._migraciones (nombre, aplicada_en)
SELECT 'migracion_v3_67_hojas_de_caja.sql', now()
WHERE NOT EXISTS (SELECT 1 FROM public._migraciones WHERE nombre = 'migracion_v3_67_hojas_de_caja.sql');
