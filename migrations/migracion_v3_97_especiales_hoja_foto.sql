-- v3.97 (19-dic-2026, Javier «sí subilas»): foto de la hoja de donde salió la talla de cada alumno especial.
-- Espacio PRIVADO (las hojas traen nombres de alumnos): solo se ve con sesión y rol del taller.
-- Deshacer: drop policy tallas_especiales_select on storage.objects; alter table talla_especial drop column hoja_foto;
alter table public.talla_especial add column if not exists hoja_foto text;
comment on column public.talla_especial.hoja_foto is 'Ruta en el bucket privado tallas-especiales de la foto de la hoja de medidas de donde salió la talla';
insert into storage.buckets (id, name, public) values ('tallas-especiales', 'tallas-especiales', false) on conflict (id) do nothing;
drop policy if exists tallas_especiales_select on storage.objects;
create policy tallas_especiales_select on storage.objects for select to authenticated
  using (bucket_id = 'tallas-especiales' and (select public.current_user_role()) = any (array['admin', 'operador']));
insert into public._migraciones (nombre) select 'v3_97_especiales_hoja_foto'
 where exists (select 1 from information_schema.tables where table_schema = 'public' and table_name = '_migraciones')
   and not exists (select 1 from public._migraciones where nombre = 'v3_97_especiales_hoja_foto');
