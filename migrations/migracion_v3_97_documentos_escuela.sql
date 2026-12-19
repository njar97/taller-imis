-- v3.97 (19-dic-2026, Javier: «déjalas en la app en un lugar donde puedan ir · incluso todos los documentos escaneados»).
-- Documentos escaneados por escuela: orden de pedido, contrato, acta y lista de empaque de la tela, constancia de retiro.
-- Archivos en el bucket PRIVADO «documentos-escuela» (se ven con enlace firmado). Los que traen DUI, firmas o precios: solo admin.
-- Deshacer: drop table public.documento_escuela; y quitar las políticas docs_escuela_* y el bucket.
create table if not exists public.documento_escuela (
  id uuid primary key default gen_random_uuid(),
  escuela_id uuid not null references public.escuela(id),
  anio integer not null default 2026,
  tipo text not null check (tipo in ('orden','adjudicacion','contrato','constancia','acta','empaque')),
  pagina integer not null default 1,
  archivo text not null unique,
  creado_en timestamptz not null default now()
);
create index if not exists documento_escuela_escuela_idx on public.documento_escuela (escuela_id);
alter table public.documento_escuela enable row level security;
revoke all on public.documento_escuela from anon;
grant select, insert, update, delete on public.documento_escuela to authenticated;
drop policy if exists docs_escuela_select on public.documento_escuela;
create policy docs_escuela_select on public.documento_escuela for select to authenticated
  using ((select current_user_role()) = 'admin' or ((select current_user_role()) = 'operador' and tipo in ('orden','empaque')));
drop policy if exists docs_escuela_admin on public.documento_escuela;
create policy docs_escuela_admin on public.documento_escuela for all to authenticated
  using ((select current_user_role()) = 'admin') with check ((select current_user_role()) = 'admin');

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('documentos-escuela','documentos-escuela', false, 15728640, array['image/jpeg','image/png','application/pdf'])
on conflict (id) do nothing;
-- El archivo se puede leer solo si se puede leer su renglón en documento_escuela (aplica la misma regla de arriba).
drop policy if exists docs_escuela_archivo_select on storage.objects;
create policy docs_escuela_archivo_select on storage.objects for select to authenticated
  using (bucket_id = 'documentos-escuela' and exists (select 1 from public.documento_escuela d where d.archivo = storage.objects.name));
drop policy if exists docs_escuela_archivo_admin on storage.objects;
create policy docs_escuela_archivo_admin on storage.objects for insert to authenticated
  with check (bucket_id = 'documentos-escuela' and (select current_user_role()) = 'admin');

insert into public._migraciones (nombre) select 'v3_97_documentos_escuela'
 where exists (select 1 from information_schema.tables where table_schema = 'public' and table_name = '_migraciones')
   and not exists (select 1 from public._migraciones where nombre = 'v3_97_documentos_escuela');
