-- v3.110 (Javier, 21-dic): hojas de caja de TALLAS ESPECIALES.
-- Las cajas las arma el taller: una escuela grande sola o varias chicas juntas por
-- proveedor. La app propone (escuelas, alumnos con bolsa completa, unidades) y todo
-- se puede cambiar antes de sacar la hoja: lo que se imprime queda en «detalle».
-- La hoja va a la Kyocera por la misma cola que las cajas normales (caja_trabajo).

CREATE TABLE IF NOT EXISTS public.especial_caja (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  temporada_id uuid NOT NULL REFERENCES public.temporada(id),
  proveedor_id uuid NOT NULL REFERENCES public.proveedor(id),
  numero       integer NOT NULL CHECK (numero BETWEEN 1 AND 999),
  detalle      jsonb NOT NULL,            -- {unidades, bolsas, escuelas:[{nombre,codigo,alumnos,unidades}]}
  alumnos      uuid[] NOT NULL DEFAULT '{}',   -- talla_especial.id que van adentro (para no repetirlos)
  piezas       integer NOT NULL DEFAULT 0,
  veces        integer NOT NULL DEFAULT 1,
  anulada      boolean NOT NULL DEFAULT false,
  anulada_en   timestamptz,
  anulada_por  text,
  usuario      text DEFAULT public._etiqueta_bolsa_quien(),
  creado_en    timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS especial_caja_numero_uq ON public.especial_caja (temporada_id, proveedor_id, numero) WHERE NOT anulada;
ALTER TABLE public.especial_caja ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS biz_select ON public.especial_caja;
CREATE POLICY biz_select ON public.especial_caja FOR SELECT TO authenticated
  USING (public.current_user_role() = ANY (ARRAY['admin','operador']));
REVOKE ALL ON public.especial_caja FROM anon;
REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON public.especial_caja FROM authenticated;

-- La cola de la Kyocera también lleva hojas de especiales.
ALTER TABLE public.caja_trabajo ALTER COLUMN caja_id DROP NOT NULL;
ALTER TABLE public.caja_trabajo ADD COLUMN IF NOT EXISTS especial_caja_id uuid REFERENCES public.especial_caja(id);
ALTER TABLE public.caja_trabajo DROP CONSTRAINT IF EXISTS caja_trabajo_de_que_caja;
ALTER TABLE public.caja_trabajo ADD CONSTRAINT caja_trabajo_de_que_caja CHECK (caja_id IS NOT NULL OR especial_caja_id IS NOT NULL);

-- Anotar una caja (número propuesto o el que pongan).
CREATE OR REPLACE FUNCTION public.especial_caja_sacar(p_temporada uuid, p_proveedor uuid, p_numero integer,
  p_detalle jsonb, p_alumnos uuid[], p_piezas integer) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE n integer; r public.especial_caja; rep text;
BEGIN
  IF COALESCE(public.current_user_role(), '') NOT IN ('admin', 'operador') THEN
    RAISE EXCEPTION 'no autorizado' USING ERRCODE = '42501';
  END IF;
  PERFORM pg_advisory_xact_lock(hashtext('especial_caja|' || p_temporada || '|' || p_proveedor));
  n := COALESCE(p_numero, (SELECT COALESCE(max(numero), 0) + 1 FROM public.especial_caja
                            WHERE temporada_id = p_temporada AND proveedor_id = p_proveedor AND NOT anulada));
  IF EXISTS (SELECT 1 FROM public.especial_caja WHERE temporada_id = p_temporada AND proveedor_id = p_proveedor
              AND NOT anulada AND numero = n) THEN
    RAISE EXCEPTION 'Ya hay una caja % de esta lista', n;
  END IF;
  SELECT string_agg(t.nombre, ', ') INTO rep FROM public.talla_especial t
   WHERE t.id = ANY (COALESCE(p_alumnos, '{}'))
     AND EXISTS (SELECT 1 FROM public.especial_caja c WHERE NOT c.anulada AND t.id = ANY (c.alumnos));
  IF rep IS NOT NULL THEN RAISE EXCEPTION 'Ya van en otra caja: %', rep; END IF;
  INSERT INTO public.especial_caja (temporada_id, proveedor_id, numero, detalle, alumnos, piezas)
  VALUES (p_temporada, p_proveedor, n, p_detalle, COALESCE(p_alumnos, '{}'), COALESCE(p_piezas, 0))
  RETURNING * INTO r;
  RETURN to_jsonb(r);
END $$;

-- Volver a sacar la misma hoja (no anota otra caja).
CREATE OR REPLACE FUNCTION public.especial_caja_reimprimir(p_id uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE r public.especial_caja;
BEGIN
  IF COALESCE(public.current_user_role(), '') NOT IN ('admin', 'operador') THEN
    RAISE EXCEPTION 'no autorizado' USING ERRCODE = '42501';
  END IF;
  UPDATE public.especial_caja SET veces = veces + 1 WHERE id = p_id AND NOT anulada RETURNING * INTO r;
  IF NOT FOUND THEN RAISE EXCEPTION 'Esa caja no existe o se borró'; END IF;
  RETURN to_jsonb(r);
END $$;

-- Borrar (anular) una caja: sus alumnos quedan libres para otra.
CREATE OR REPLACE FUNCTION public.especial_caja_borrar(p_id uuid) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF COALESCE(public.current_user_role(), '') NOT IN ('admin', 'operador') THEN
    RAISE EXCEPTION 'no autorizado' USING ERRCODE = '42501';
  END IF;
  UPDATE public.especial_caja SET anulada = true, anulada_en = now(), anulada_por = public._etiqueta_bolsa_quien()
   WHERE id = p_id AND NOT anulada;
  UPDATE public.caja_trabajo SET estado = 'cancelado', terminado_en = now(), mensaje = 'La caja se borró antes de imprimir'
   WHERE especial_caja_id = p_id AND estado = 'pendiente';
  RETURN true;
END $$;

REVOKE ALL ON FUNCTION public.especial_caja_sacar(uuid, uuid, integer, jsonb, uuid[], integer) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.especial_caja_reimprimir(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.especial_caja_borrar(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.especial_caja_sacar(uuid, uuid, integer, jsonb, uuid[], integer) TO authenticated;
GRANT EXECUTE ON FUNCTION public.especial_caja_reimprimir(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.especial_caja_borrar(uuid) TO authenticated;

INSERT INTO public._migraciones (nombre, aplicada_en)
SELECT 'migracion_v3_110_cajas_especiales.sql', now()
WHERE NOT EXISTS (SELECT 1 FROM public._migraciones WHERE nombre = 'migracion_v3_110_cajas_especiales.sql');
