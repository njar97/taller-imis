-- v3.83 (17-dic-2026, Javier: «es la misma idea de cómo se imprimen las etiquetas, que hay que saber de dónde salieron las prendas…
--        excepto las que se van a mandar a hacer, que esas sí se sabe que van aparte»).
-- Al imprimir la etiqueta de un alumno de talla especial se anota de dónde sale cada prenda.
-- Lo que sale de bodega o de producción se descuenta de «en bodega» en vw_plan_produccion; lo que se hace aparte no toca nada.
-- Deshacer: UPDATE talla_especial_salida SET anulado=true ...; la vista vieja está guardada en el comentario de la tabla.

create table if not exists public.talla_especial_salida (
  id uuid primary key default gen_random_uuid(),
  talla_especial_id uuid not null references public.talla_especial(id),
  cod_prenda text not null,
  talla_2026 text,
  cantidad int not null check (cantidad > 0),
  origen text not null check (origen in ('bodega','produccion','vieja','aparte')),
  usuario text,
  creado_en timestamptz not null default now(),
  anulado boolean not null default false,
  anulado_en timestamptz,
  nota text
);
create unique index if not exists talla_especial_salida_uq on public.talla_especial_salida (talla_especial_id, cod_prenda) where not anulado;
create index if not exists talla_especial_salida_prenda on public.talla_especial_salida (cod_prenda, talla_2026) where not anulado;
alter table public.talla_especial_salida enable row level security;
create policy biz_select on public.talla_especial_salida for select to authenticated using (current_user_role() = any (array['admin','operador']));
create policy biz_insert on public.talla_especial_salida for insert to authenticated with check (current_user_role() = any (array['admin','operador']));
create policy biz_update on public.talla_especial_salida for update to authenticated using (current_user_role() = any (array['admin','operador'])) with check (current_user_role() = any (array['admin','operador']));
create trigger trg_audit after insert or delete or update on public.talla_especial_salida for each row execute function fn_audit();

do $$
declare d text; n text;
begin
  d := pg_get_viewdef('public.vw_plan_produccion'::regclass, true);
  execute format('comment on table public.talla_especial_salida is %L', 'Respaldo vw_plan_produccion antes de v3.83: ' || d);
  n := replace(d,
    '0::numeric) AS nuevo
           FROM ped p',
    '0::numeric) AS nuevo,
            COALESCE(( SELECT sum(s.cantidad) AS sum
                   FROM talla_especial_salida s
                  WHERE s.cod_prenda = p.cod_prenda AND s.talla_2026 = p.talla_2026 AND NOT s.anulado AND (s.origen = ANY (ARRAY[''bodega''::text, ''produccion''::text]))), 0::bigint)::numeric AS esp_salida
           FROM ped p');
  if n = d then raise exception 'no encontré dónde agregar esp_salida'; end if;
  d := n;
  n := replace(d,
    '                CASE
                    WHEN x.contado THEN x.sirve
                    ELSE x.nuevo
                END AS en_bodega,',
    '                CASE
                    WHEN x.contado THEN x.sirve
                    ELSE x.nuevo
                END - x.esp_salida AS en_bodega,');
  if n = d then raise exception 'no encontré en_bodega'; end if;
  execute 'create or replace view public.vw_plan_produccion as ' || n;
end $$;
