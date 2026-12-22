-- v3.123 · 22-dic-2026 (Javier): el tope es hasta donde alcanza la tela entregada; la escuela
-- que queda parcial recibe hasta ahí. Cada tope dice a qué escuela se le carga el faltante.
ALTER TABLE public.etiqueta_bolsa_tope ADD COLUMN IF NOT EXISTS escuela_id uuid REFERENCES public.escuela(id);
COMMENT ON COLUMN public.etiqueta_bolsa_tope.escuela_id IS 'Escuela que recibe parcial: el faltante de tela de este tope es de ella';
-- Los topes ya no se abren solos al terminar una lista: son por tela, no por orden.
-- Deshacer: CREATE TRIGGER trg_abrir_topes AFTER INSERT OR UPDATE OF anulada, hasta, desde
--   ON public.etiqueta_bolsa_impresion FOR EACH ROW EXECUTE FUNCTION public._etiqueta_bolsa_abrir_topes();
DROP TRIGGER IF EXISTS trg_abrir_topes ON public.etiqueta_bolsa_impresion;
INSERT INTO public._migraciones (nombre, aplicada_en)
SELECT 'migracion_v3_123_tope_por_escuela.sql', now()
WHERE NOT EXISTS (SELECT 1 FROM public._migraciones WHERE nombre = 'migracion_v3_123_tope_por_escuela.sql');
