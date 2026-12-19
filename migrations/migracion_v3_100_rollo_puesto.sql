-- v3.100 (19-dic-2026, Javier: «si ponelo y también si se imprime de la sesión»): la Brother no avisa qué rollo tiene.
-- Se recuerda el último tamaño impreso o confirmado para avisar antes de cambiar. YA APLICADA el 19-dic-2026.
-- Deshacer: drop trigger trg_etiqueta_trabajo_rollo on etiqueta_trabajo; drop function _etiqueta_trabajo_rollo(), etiqueta_rollo_anotar(text);
--           alter table etiqueta_impresora_estado drop column rollo, drop column rollo_en, drop column rollo_por;
alter table public.etiqueta_impresora_estado
  add column if not exists rollo text check (rollo in ('chico', 'grande')),
  add column if not exists rollo_en timestamptz,
  add column if not exists rollo_por text;
comment on column public.etiqueta_impresora_estado.rollo is 'Último rollo usado o confirmado en la Brother: chico 51x26, grande 102x50. La impresora no lo reporta';

create or replace function public.etiqueta_rollo_anotar(p_rollo text)
returns void language plpgsql security definer set search_path to '' as $f$
begin
  if coalesce(public.current_user_role(), '') not in ('admin', 'operador') and coalesce(auth.role(), '') <> 'service_role' then
    raise exception 'no autorizado' using errcode = '42501';
  end if;
  if p_rollo is null or p_rollo not in ('chico', 'grande') then raise exception 'rollo no válido'; end if;
  update public.etiqueta_impresora_estado
     set rollo = p_rollo, rollo_en = now(), rollo_por = coalesce(auth.jwt() ->> 'email', 'sesión de Claude')
   where id = 'brother';
end $f$;
revoke all on function public.etiqueta_rollo_anotar(text) from public, anon;
grant execute on function public.etiqueta_rollo_anotar(text) to authenticated, service_role;

-- Lo que sale por la cola del taller también deja anotado el rollo. Nunca frena la impresión.
create or replace function public._etiqueta_trabajo_rollo()
returns trigger language plpgsql security definer set search_path to '' as $f$
begin
  update public.etiqueta_impresora_estado
     set rollo = case when new.especial_ids is null then 'chico' else 'grande' end, rollo_en = now(), rollo_por = new.pedido_por::text
   where id = 'brother';
  return null;
exception when others then return null;
end $f$;
revoke all on function public._etiqueta_trabajo_rollo() from public, anon, authenticated;
drop trigger if exists trg_etiqueta_trabajo_rollo on public.etiqueta_trabajo;
create trigger trg_etiqueta_trabajo_rollo after update of estado on public.etiqueta_trabajo
  for each row when (new.estado = 'impreso' and old.estado is distinct from 'impreso') execute function public._etiqueta_trabajo_rollo();

insert into public._migraciones (nombre) select 'v3_100_rollo_puesto'
 where exists (select 1 from information_schema.tables where table_schema = 'public' and table_name = '_migraciones')
   and not exists (select 1 from public._migraciones where nombre = 'v3_100_rollo_puesto');
