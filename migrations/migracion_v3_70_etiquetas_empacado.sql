-- v3.70 (4-dic-2026) · Temporada 2026: lo EMPACADO sale de las etiquetas de bolsa.
-- Javier (3/4-dic): «lo que manda es la orden de pedido»; «las etiquetas que Nelson
-- va imprimiendo son las que va metiendo en bolsa» → etiqueta impresa = bolsa
-- empacada = salida de bodega (2 prendas por bolsa; la última de una talla impar, 1).
-- Imprimir sin entrada en bodega NO se bloquea: se avisa y la tanda queda marcada,
-- «porque puede haber errores de conteo y conviene que se impriman para saber».
--
--  1) bodega_movimiento: un movimiento se puede ANULAR (nunca se borra). Lo anulado
--     no cuenta en el stock ni en el plan.
--  2) vw_bodega_stock: sin lo anulado (mismas columnas).
--  3) vw_plan_produccion: «fuera» suma lo empacado por etiquetas y eso se descuenta
--     de lo que hay en bodega. Columnas nuevas, al final:
--       empacado      prendas con etiqueta de bolsa impresa (no anulada)
--       en_bodega     lo que entró / hay en bodega y sirve, contando lo ya empacado
--       bodega_libre  en bodega todavía sin etiqueta
--       sin_entrada   con etiqueta pero sin entrada en bodega (falta anotar o error de conteo)
--  4) vw_etiqueta_bolsa_bodega: lo mismo por prenda · color · talla de la etiqueta.
--  5) etiqueta_bolsa_impresion.sin_entrada: al imprimir, cuántas prendas de la tanda
--     no tenían entrada en bodega (0 = sí había; null = tanda de antes de v3.70).
--     etiqueta_bolsa_imprimir lo calcula solo y lo devuelve.

ALTER TABLE public.bodega_movimiento
  ADD COLUMN IF NOT EXISTS anulado boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS anulado_en timestamptz,
  ADD COLUMN IF NOT EXISTS anulado_por text,
  ADD COLUMN IF NOT EXISTS anulado_motivo text;

ALTER TABLE public.etiqueta_bolsa_impresion
  ADD COLUMN IF NOT EXISTS sin_entrada integer;

CREATE OR REPLACE VIEW public.vw_bodega_stock WITH (security_invoker = true) AS
 SELECT cod_prenda,
    nombre_prenda,
    talla_key,
    sum(CASE WHEN tipo = ANY (ARRAY['ENTRADA_PRODUCCION'::text, 'ENTRADA_MANUAL'::text]) THEN cantidad ELSE 0 END) AS total_entrado,
    sum(CASE WHEN tipo = ANY (ARRAY['SALIDA_EMPAQUE'::text, 'SALIDA_ENTREGA'::text, 'DEFECTO'::text]) THEN cantidad ELSE 0 END) AS total_salido,
    sum(CASE WHEN tipo = 'AJUSTE_INVENTARIO'::text THEN cantidad ELSE 0 END) AS total_ajustes,
    sum(CASE
            WHEN tipo = ANY (ARRAY['ENTRADA_PRODUCCION'::text, 'ENTRADA_MANUAL'::text]) THEN cantidad
            WHEN tipo = ANY (ARRAY['SALIDA_EMPAQUE'::text, 'SALIDA_ENTREGA'::text, 'DEFECTO'::text]) THEN - cantidad
            WHEN tipo = 'AJUSTE_INVENTARIO'::text THEN cantidad
            ELSE 0
        END) AS stock_actual,
    sum(CASE
            WHEN tipo = ANY (ARRAY['ENTRADA_PRODUCCION'::text, 'ENTRADA_MANUAL'::text]) THEN cantidad
            WHEN tipo = ANY (ARRAY['SALIDA_ENTREGA'::text, 'DEFECTO'::text]) THEN - cantidad
            WHEN tipo = 'AJUSTE_INVENTARIO'::text THEN cantidad
            ELSE 0
        END) AS stock_disponible,
    sum(CASE WHEN tipo = 'SALIDA_EMPAQUE'::text THEN cantidad ELSE 0 END) AS reservado_empaque
   FROM public.bodega_movimiento
  WHERE NOT anulado
  GROUP BY cod_prenda, nombre_prenda, talla_key;

CREATE OR REPLACE VIEW public.vw_plan_produccion WITH (security_invoker = true) AS
 WITH cfg AS (
         SELECT to_date((( SELECT plan_produccion_config.valor
                   FROM public.plan_produccion_config
                  WHERE plan_produccion_config.clave = 'conteo_valido_desde'::text))::integer::text, 'YYYYMMDD'::text) AS desde,
            to_date((( SELECT plan_produccion_config.valor
                   FROM public.plan_produccion_config
                  WHERE plan_produccion_config.clave = 'fecha_inicio'::text))::integer::text, 'YYYYMMDD'::text) AS inicio
        ), conteo AS (
         SELECT bodega_movimiento.cod_prenda,
            max(bodega_movimiento.fecha) AS ultimo_conteo
           FROM public.bodega_movimiento
          WHERE bodega_movimiento.tipo = 'AJUSTE_INVENTARIO'::text AND NOT bodega_movimiento.anulado
          GROUP BY bodega_movimiento.cod_prenda
        ), ped AS (
         SELECT
                CASE
                    WHEN pedido.cod_prenda = 'B'::text THEN 'C'::text
                    ELSE pedido.cod_prenda
                END AS cod_prenda,
            max(
                CASE
                    WHEN pedido.cod_prenda = 'B'::text THEN 'CAMISA'::text
                    ELSE pedido.nombre_prenda
                END) AS nombre_prenda,
            'T'::text || substr(pedido.talla_key, length(pedido.cod_prenda) + 1) AS talla_2026,
            sum(pedido.cantidad_solicitada) AS pedido,
            sum(COALESCE(pedido.cantidad_entregada, 0)) AS entregado
           FROM public.pedido
          GROUP BY (
                CASE
                    WHEN pedido.cod_prenda = 'B'::text THEN 'C'::text
                    ELSE pedido.cod_prenda
                END), ('T'::text || substr(pedido.talla_key, length(pedido.cod_prenda) + 1))
        ), emp AS (
         SELECT
                CASE
                    WHEN pd.cod_prenda = 'B'::text THEN 'C'::text
                    ELSE pd.cod_prenda
                END AS cod_prenda,
            'T'::text || substr(pd.talla_key, length(pd.cod_prenda) + 1) AS talla_2026,
            sum(GREATEST(COALESCE(a.cantidad_acaparada, 0) - COALESCE(a.cantidad_consumida, 0), 0)) AS empacado
           FROM public.escuela_acaparado a
             JOIN public.bodega_movimiento bm ON bm.id = a.movimiento_bodega_id
             JOIN public.pedido pd ON pd.id = bm.pedido_id
          WHERE NOT bm.anulado
          GROUP BY (
                CASE
                    WHEN pd.cod_prenda = 'B'::text THEN 'C'::text
                    ELSE pd.cod_prenda
                END), ('T'::text || substr(pd.talla_key, length(pd.cod_prenda) + 1))
        ), etq AS (
         SELECT m.cod_prenda,
            e.talla AS talla_2026,
            sum(LEAST(e.impresas * 2, e.piezas)) AS empacado
           FROM public.vw_etiqueta_bolsa_cuenta e
             JOIN ( SELECT DISTINCT etiqueta_bolsa_prenda.prenda,
                    etiqueta_bolsa_prenda.color,
                        CASE
                            WHEN etiqueta_bolsa_prenda.cod_prenda = 'B'::text THEN 'C'::text
                            ELSE etiqueta_bolsa_prenda.cod_prenda
                        END AS cod_prenda
                   FROM public.etiqueta_bolsa_prenda) m ON m.prenda = e.prenda AND m.color = e.color
          WHERE e.impresas > 0
          GROUP BY m.cod_prenda, e.talla
        ), bod AS (
         SELECT vw_bodega_equivalente.cod_prenda,
            vw_bodega_equivalente.talla_2026,
            COALESCE(sum(vw_bodega_equivalente.stock_actual) FILTER (WHERE vw_bodega_equivalente.largo_alcanza), 0::numeric) AS sirve,
            COALESCE(sum(vw_bodega_equivalente.stock_actual) FILTER (WHERE NOT vw_bodega_equivalente.largo_alcanza), 0::numeric) AS corto
           FROM public.vw_bodega_equivalente
          GROUP BY vw_bodega_equivalente.cod_prenda, vw_bodega_equivalente.talla_2026
        ), mov AS (
         SELECT bodega_movimiento.cod_prenda,
            bodega_movimiento.talla_key,
            bodega_movimiento.fecha,
            bodega_movimiento.cantidad
           FROM public.bodega_movimiento
          WHERE bodega_movimiento.tipo = 'ENTRADA_PRODUCCION'::text AND bodega_movimiento.produccion_bulto_id IS NOT NULL AND NOT bodega_movimiento.anulado
        ), entr AS (
         SELECT m.cod_prenda,
            e.talla_2026,
            m.fecha,
            m.cantidad
           FROM mov m
             CROSS JOIN ( VALUES (1), (2)) v(n)
             JOIN public.talla_equivalencia e ON e.cod_prenda = m.cod_prenda AND e.talla_vieja = substr(m.talla_key, length(m.cod_prenda) + 1, v.n)
          WHERE length(substr(m.talla_key, length(m.cod_prenda) + 1, v.n)) = v.n AND (substr(m.talla_key, length(m.cod_prenda) + 1 + v.n) ~ '^[1-9]\d{1,2}$'::text OR substr(m.talla_key, length(m.cod_prenda) + 1 + v.n) = ''::text AND e.largo_2026_cm IS NULL)
        UNION ALL
         SELECT m.cod_prenda,
            'T'::text || substr(m.talla_key, length(m.cod_prenda) + 1),
            m.fecha,
            m.cantidad
           FROM mov m
          WHERE NOT (EXISTS ( SELECT 1
                   FROM public.talla_equivalencia e
                  WHERE e.cod_prenda = m.cod_prenda))
        ), nuevo AS (
         SELECT e.cod_prenda,
            e.talla_2026,
            sum(e.cantidad) AS cant
           FROM entr e
          WHERE e.fecha >= (( SELECT cfg.inicio
                   FROM cfg))
          GROUP BY e.cod_prenda, e.talla_2026
        ), procb AS (
         SELECT produccion_en_proceso.cod_prenda,
            produccion_en_proceso.talla_2026,
            sum(produccion_en_proceso.cantidad) AS cant,
            min(produccion_en_proceso.fecha) AS desde
           FROM public.produccion_en_proceso
          WHERE produccion_en_proceso.estado = 'EN_PROCESO'::text
          GROUP BY produccion_en_proceso.cod_prenda, produccion_en_proceso.talla_2026
        ), proc AS (
         SELECT b.cod_prenda,
            b.talla_2026,
            GREATEST(b.cant - COALESCE(( SELECT sum(x_1.cantidad) AS sum
                   FROM entr x_1
                  WHERE x_1.cod_prenda = b.cod_prenda AND x_1.talla_2026 = b.talla_2026 AND x_1.fecha >= b.desde), 0::bigint), 0::bigint) AS en_proceso
           FROM procb b
        ), x AS (
         SELECT p.cod_prenda,
            p.nombre_prenda,
            p.talla_2026,
            p.pedido,
            p.entregado,
            c.ultimo_conteo,
            COALESCE(c.ultimo_conteo >= (( SELECT cfg.desde
                   FROM cfg)), false) AS contado,
            COALESCE(b.sirve, 0::numeric) AS sirve,
            COALESCE(b.corto, 0::numeric) AS corto,
            COALESCE(r.en_proceso::numeric, 0::numeric) AS en_proceso,
            LEAST(p.pedido::numeric, COALESCE(em.empacado, 0::bigint)::numeric + p.entregado::numeric + COALESCE(t.empacado, 0::bigint)::numeric) AS fuera,
            COALESCE(t.empacado, 0::bigint)::numeric AS empacado,
            COALESCE(n.cant::numeric, 0::numeric) AS nuevo
           FROM ped p
             LEFT JOIN conteo c ON c.cod_prenda = p.cod_prenda
             LEFT JOIN bod b ON b.cod_prenda = p.cod_prenda AND b.talla_2026 = p.talla_2026
             LEFT JOIN proc r ON r.cod_prenda = p.cod_prenda AND r.talla_2026 = p.talla_2026
             LEFT JOIN emp em ON em.cod_prenda = p.cod_prenda AND em.talla_2026 = p.talla_2026
             LEFT JOIN etq t ON t.cod_prenda = p.cod_prenda AND t.talla_2026 = p.talla_2026
             LEFT JOIN nuevo n ON n.cod_prenda = p.cod_prenda AND n.talla_2026 = p.talla_2026
        ), y AS (
         SELECT x.cod_prenda,
            x.nombre_prenda,
            x.talla_2026,
            x.pedido,
            x.entregado,
            x.ultimo_conteo,
            x.contado,
            x.en_proceso,
            x.fuera,
            x.empacado,
                CASE
                    WHEN x.contado THEN x.sirve
                    ELSE x.nuevo
                END AS en_bodega,
                CASE
                    WHEN x.contado THEN x.corto
                    ELSE 0::numeric
                END AS bodega_corto_c
           FROM x
        ), z AS (
         SELECT y.cod_prenda,
            y.nombre_prenda,
            y.talla_2026,
            y.pedido,
            y.entregado,
            y.ultimo_conteo,
            y.contado,
            y.en_proceso,
            y.fuera,
            y.empacado,
            y.en_bodega,
            y.bodega_corto_c,
            LEAST(GREATEST(y.en_bodega - y.empacado, 0::numeric), y.pedido::numeric - y.fuera) AS de_bodega_c
           FROM y
        )
 SELECT cod_prenda,
    nombre_prenda,
    talla_2026,
    pedido,
    entregado,
    ultimo_conteo,
    contado,
    de_bodega_c AS de_bodega,
    bodega_corto_c AS bodega_corto,
    pedido::numeric - fuera - de_bodega_c AS falta_hacer,
    en_proceso,
    GREATEST(pedido::numeric - fuera - de_bodega_c - en_proceso, 0::numeric) AS falta_iniciar,
    fuera,
    empacado,
    en_bodega,
    GREATEST(en_bodega - empacado, 0::numeric) AS bodega_libre,
    GREATEST(empacado - en_bodega, 0::numeric) AS sin_entrada
   FROM z;

CREATE OR REPLACE VIEW public.vw_etiqueta_bolsa_bodega WITH (security_invoker = true) AS
 SELECT m.prenda,
    m.color,
    p.talla_2026 AS talla,
    p.cod_prenda,
    p.pedido,
    p.en_bodega,
    p.empacado,
    p.bodega_libre,
    p.sin_entrada,
    p.en_proceso,
    p.falta_iniciar
   FROM public.vw_plan_produccion p
     JOIN ( SELECT DISTINCT etiqueta_bolsa_prenda.prenda,
            etiqueta_bolsa_prenda.color,
                CASE
                    WHEN etiqueta_bolsa_prenda.cod_prenda = 'B'::text THEN 'C'::text
                    ELSE etiqueta_bolsa_prenda.cod_prenda
                END AS cod_prenda
           FROM public.etiqueta_bolsa_prenda) m ON m.cod_prenda = p.cod_prenda;
GRANT SELECT ON public.vw_etiqueta_bolsa_bodega TO authenticated;

CREATE OR REPLACE FUNCTION public.etiqueta_bolsa_imprimir(p_temporada uuid, p_proveedor uuid, p_prenda text, p_color text, p_talla text, p_n integer)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
DECLARE v record; v_cod text; v_id uuid; v_nuevas integer; v_libre numeric; v_sin integer;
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
  -- v3.70: ¿hay en bodega lo que se va a empacar? No se bloquea: la tanda queda
  -- marcada con las prendas que no tenían entrada. Si la cuenta falla, se imprime igual.
  v_nuevas := LEAST((v.ultimo + p_n) * 2, v.piezas) - LEAST(v.ultimo * 2, v.piezas);
  BEGIN
    SELECT b.bodega_libre INTO v_libre FROM public.vw_etiqueta_bolsa_bodega b
     WHERE b.prenda = p_prenda AND b.color = p_color AND b.talla = p_talla;
    IF FOUND THEN
      v_sin := GREATEST(v_nuevas - COALESCE(v_libre, 0), 0)::integer;
    END IF;
  EXCEPTION WHEN OTHERS THEN
    v_sin := NULL;
  END;
  INSERT INTO public.etiqueta_bolsa_impresion (temporada_id, proveedor_id, prenda, color, talla, tipo, desde, hasta, usuario, sin_entrada)
  VALUES (p_temporada, p_proveedor, p_prenda, p_color, p_talla, 'nueva', v.ultimo + 1, v.ultimo + p_n, public._etiqueta_bolsa_quien(), v_sin)
  RETURNING id INTO v_id;
  RETURN jsonb_build_object('id', v_id, 'desde', v.ultimo + 1, 'hasta', v.ultimo + p_n, 'bolsas', v.bolsas, 'piezas', v.piezas, 'sin_entrada', v_sin);
END $function$;

INSERT INTO public._migraciones (nombre, aplicada_en)
SELECT 'migracion_v3_70_etiquetas_empacado.sql', now()
WHERE NOT EXISTS (SELECT 1 FROM public._migraciones WHERE nombre = 'migracion_v3_70_etiquetas_empacado.sql');
