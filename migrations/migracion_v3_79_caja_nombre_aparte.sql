-- v3.79 · HOJA DE CAJA: nombre del proveedor aparte del de la etiqueta de bolsa
-- Javier, 13-dic-2026: en la hoja de caja de IMIS (03-095) debe decir
-- «UDP CONFECCIONES IMIS»; las etiquetas de bolsa siguen con el nombre de siempre.
-- Columna nueva proveedor.nombre_caja: si esta vacia, la hoja usa nombre_etiqueta
-- (JAV y AME quedan igual). Las hojas ya sacadas se vuelven a sacar desde la app
-- con «Volver a sacar» (no crea caja nueva).
-- Se deshace: UPDATE proveedor SET nombre_caja = NULL WHERE codigo = 'IMIS'.

ALTER TABLE public.proveedor ADD COLUMN IF NOT EXISTS nombre_caja text;

UPDATE public.proveedor SET nombre_caja = 'UDP CONFECCIONES IMIS'
 WHERE codigo = 'IMIS' AND nombre_caja IS DISTINCT FROM 'UDP CONFECCIONES IMIS';

INSERT INTO public._migraciones (nombre, aplicada_en)
SELECT 'migracion_v3_79_caja_nombre_aparte.sql', now()
WHERE NOT EXISTS (SELECT 1 FROM public._migraciones WHERE nombre = 'migracion_v3_79_caja_nombre_aparte.sql');
