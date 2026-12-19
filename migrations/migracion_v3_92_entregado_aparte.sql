-- v3.92 (Javier, 18-dic): lo ya ENTREGADO a la escuela se guarda aparte en las pantallas.
-- La cuenta de etiquetas por proveedor / prenda / talla ahora dice también cuántas
-- piezas de ese renglón ya se entregaron (suma de pedido.cantidad_entregada).
-- Solo AGREGA una columna al final de la vista: lo que ya la lee sigue igual.
create or replace view public.vw_etiqueta_bolsa_cuenta as
 WITH ped AS (
         SELECT c.temporada_id,
            c.proveedor_id,
            m.prenda,
            m.color,
            'T'::text || substr(p.talla_key, length(p.cod_prenda) + 1) AS talla,
            m.activo,
            min(m.orden) AS orden,
            string_agg(DISTINCT m.nota, ' · '::text) AS nota,
            sum(p.cantidad_solicitada)::integer AS piezas,
            sum(COALESCE(p.cantidad_entregada, 0))::integer AS entregadas
           FROM pedido p
             JOIN contrato c ON c.id = p.contrato_id
             JOIN etiqueta_bolsa_prenda m ON m.cod_prenda = p.cod_prenda
          GROUP BY c.temporada_id, c.proveedor_id, m.prenda, m.color, ('T'::text || substr(p.talla_key, length(p.cod_prenda) + 1)), m.activo
         HAVING sum(p.cantidad_solicitada) > 0
        ), imp AS (
         SELECT etiqueta_bolsa_impresion.temporada_id,
            etiqueta_bolsa_impresion.proveedor_id,
            etiqueta_bolsa_impresion.prenda,
            etiqueta_bolsa_impresion.color,
            etiqueta_bolsa_impresion.talla,
            COALESCE(sum(etiqueta_bolsa_impresion.hasta - etiqueta_bolsa_impresion.desde + 1) FILTER (WHERE etiqueta_bolsa_impresion.tipo = 'nueva'::text), 0::bigint)::integer AS impresas,
            COALESCE(max(etiqueta_bolsa_impresion.hasta) FILTER (WHERE etiqueta_bolsa_impresion.tipo = 'nueva'::text), 0) AS ultimo,
            COALESCE(sum(cardinality(etiqueta_bolsa_impresion.controles)) FILTER (WHERE etiqueta_bolsa_impresion.tipo = 'reposicion'::text), 0::bigint)::integer AS repuestas,
            COALESCE(sum(etiqueta_bolsa_impresion.hasta - etiqueta_bolsa_impresion.desde + 1) FILTER (WHERE etiqueta_bolsa_impresion.tipo = 'nueva'::text AND etiqueta_bolsa_impresion.sin_empacar), 0::bigint)::integer AS sin_empacar
           FROM etiqueta_bolsa_impresion
          WHERE NOT etiqueta_bolsa_impresion.anulada
          GROUP BY etiqueta_bolsa_impresion.temporada_id, etiqueta_bolsa_impresion.proveedor_id, etiqueta_bolsa_impresion.prenda, etiqueta_bolsa_impresion.color, etiqueta_bolsa_impresion.talla
        )
 SELECT ped.temporada_id,
    ped.proveedor_id,
    ped.prenda,
    ped.color,
    ped.talla,
    ped.activo,
    ped.nota,
    ped.orden,
    ped.piezas,
    ceil(ped.piezas::numeric / 2.0)::integer AS bolsas,
        CASE WHEN ped.activo THEN COALESCE(imp.impresas, 0) ELSE 0 END AS impresas,
        CASE WHEN ped.activo THEN COALESCE(imp.ultimo, 0) ELSE 0 END AS ultimo,
        CASE WHEN ped.activo THEN COALESCE(imp.repuestas, 0) ELSE 0 END AS repuestas,
        CASE WHEN ped.activo THEN COALESCE(imp.sin_empacar, 0) ELSE 0 END AS sin_empacar,
    ped.entregadas
   FROM ped
     LEFT JOIN imp ON imp.temporada_id = ped.temporada_id AND imp.proveedor_id = ped.proveedor_id AND imp.prenda = ped.prenda AND imp.color = ped.color AND imp.talla = ped.talla;
