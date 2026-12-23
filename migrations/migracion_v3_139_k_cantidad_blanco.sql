-- v3.139 (23-dic): las etiquetas K EN BLANCO sacadas desde la app (fuente 'app', cantidad nula) perdían la cantidad
-- al anotarlas: etiqueta_k_asignar solo la guardaba en las de la compu. Ahora también cuando la etiqueta no trae cantidad.
-- Aplicada en la base el 23-dic cambiando una sola línea de public.etiqueta_k_asignar:
--   cantidad = CASE WHEN fuente = 'pc' OR cantidad IS NULL THEN p_cantidad ELSE cantidad END
-- y se repuso la cantidad de las ya anotadas desde su asignación vigente.
DO $$ DECLARE d text; BEGIN
  SELECT pg_get_functiondef(p.oid) INTO d FROM pg_proc p WHERE proname = 'etiqueta_k_asignar';
  d := replace(d, 'cantidad = CASE WHEN fuente = ''pc'' THEN p_cantidad ELSE cantidad END',
                  'cantidad = CASE WHEN fuente = ''pc'' OR cantidad IS NULL THEN p_cantidad ELSE cantidad END');
  EXECUTE d;
END $$;
UPDATE public.etiqueta_k e SET cantidad = a.cantidad FROM public.etiqueta_k_asignacion a
 WHERE a.codigo = e.codigo AND a.vigente AND e.cantidad IS NULL AND e.prenda IS NOT NULL;
