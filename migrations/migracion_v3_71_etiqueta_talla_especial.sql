-- v3.71 (4-dic-2026, Claude): etiquetas de tallas especiales (rollo 102 x 50).
-- Solo agrega dos columnas para saber a quién ya se le imprimió la etiqueta.
-- Ya aplicada en la base el 4-dic-2026.
alter table public.talla_especial
  add column if not exists etiqueta_impresa_en timestamptz,
  add column if not exists etiqueta_impresa_por text;
comment on column public.talla_especial.etiqueta_impresa_en is 'Cuándo se mandó a imprimir la etiqueta de bolsa de talla especial (102 x 50 mm)';
