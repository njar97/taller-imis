-- v3.91 (17-dic-2026, Javier: «que las etiquetas especiales sigan esta lógica igual que las etiquetas normales»).
-- Al anotar de dónde sale la prenda de un alumno de talla especial (talla_especial_salida):
--  · origen 'produccion' (viene de plancha): si la bodega no alcanza, se hace la ENTRADA a bodega por la
--    diferencia y se baja de «en proceso», igual que las bolsas normales (v3.80). Lleva su fila en
--    etiqueta_bolsa_conteo (sin impresion_id) para que se cuadre sola cuando llegue el cuaderno o el bulto.
--  · origen 'vieja' (bodega del año pasado) con talla_key (el código que agarró Nelson): SALIDA_EMPAQUE de ese
--    código; si el conteo tenía menos, antes entra la diferencia como encontrada (ENTRADA_MANUAL).
--  · 'bodega' y 'aparte': como estaban.
-- Al anular la fila (anulado = true) se deshace lo que hizo.
-- Deshacer la migración: drop trigger trg_talla_especial_salida_mover / _deshacer on talla_especial_salida;
--   las columnas nuevas pueden quedarse (no estorban); _etiqueta_trabajo_especial_ok vuelve a la versión de v3.89.

alter table public.talla_especial_salida
  add column if not exists talla_key text,
  add column if not exists movimiento_id uuid references public.bodega_movimiento(id),
  add column if not exists encontrada_id uuid references public.bodega_movimiento(id),
  add column if not exists en_proceso_id uuid references public.produccion_en_proceso(id),
  add column if not exists conteo_id uuid references public.etiqueta_bolsa_conteo(id),
  add column if not exists entran integer not null default 0,
  add column if not exists encontradas integer not null default 0;

create or replace function public._talla_especial_salida_mover()
returns trigger language plpgsql set search_path to '' as $f$
declare
  v_quien text := coalesce(NEW.usuario, public._etiqueta_bolsa_quien());
  m record; p record; v_libre integer; v_proc integer; v_falta integer; v_ent integer;
  v_key text; v_cod text; v_nombre text; v_stock integer; v_enc integer;
begin
  if NEW.anulado then return NEW; end if;
  select e.prenda, e.color into m from public.etiqueta_bolsa_prenda e
   where (case when e.cod_prenda = 'B' then 'C' else e.cod_prenda end) = NEW.cod_prenda
   order by (e.color = 'BLANCA') desc, e.prenda limit 1;
  perform pg_advisory_xact_lock(hashtext('etq_talla|' || coalesce(m.prenda, NEW.cod_prenda) || '|' || coalesce(m.color, '') || '|' || coalesce(NEW.talla_2026, '')));

  if NEW.origen = 'produccion' and NEW.talla_2026 is not null then
    select greatest(coalesce(x.bodega_libre, 0), 0)::integer, greatest(coalesce(x.en_proceso, 0), 0)::integer
      into v_libre, v_proc
      from public.vw_plan_produccion x where x.cod_prenda = NEW.cod_prenda and x.talla_2026 = NEW.talla_2026;
    v_falta := greatest(NEW.cantidad - coalesce(v_libre, 0), 0);
    v_ent := least(v_falta, coalesce(v_proc, 0));
    if v_ent > 0 then
      v_key := public._etiqueta_bolsa_talla_key(NEW.cod_prenda, NEW.talla_2026);
      select b.nombre_prenda into v_nombre from public.bodega_movimiento b where b.cod_prenda = NEW.cod_prenda limit 1;
      perform set_config('app.entrada_etiqueta', '1', true);
      insert into public.bodega_movimiento (tipo, cod_prenda, nombre_prenda, talla_key, cantidad, fecha, usuario, observaciones)
      values ('ENTRADA_PRODUCCION', NEW.cod_prenda, coalesce(v_nombre, NEW.cod_prenda), v_key, v_ent,
              (now() at time zone 'America/El_Salvador')::date, v_quien,
              'Plancha anotada al imprimir etiqueta de talla especial · ' || NEW.cod_prenda || ' ' || NEW.talla_2026
              || ' · sin bulto; se cuadra sola al cargar el cuaderno o el bulto')
      returning id into NEW.movimiento_id;
      perform set_config('app.entrada_etiqueta', '', true);
      insert into public.produccion_en_proceso (fecha, cod_prenda, talla_2026, cantidad, estado, fuente, usuario, observaciones)
      values ((now() at time zone 'America/El_Salvador')::date, NEW.cod_prenda, NEW.talla_2026, -v_ent, 'EN_PROCESO',
              'Etiqueta talla especial (plancha)', v_quien,
              'Salió a bodega: ' || v_ent || ' · anotado al imprimir etiqueta de talla especial · movimiento ' || NEW.movimiento_id)
      returning id into NEW.en_proceso_id;
      insert into public.etiqueta_bolsa_conteo (impresion_id, prenda, color, talla, cod_prenda, talla_2026, contadas, libre_antes, nuevas,
             origen, de_donde, entran, en_proceso, revisar, movimiento_id, en_proceso_id, usuario)
      values (null, coalesce(m.prenda, NEW.cod_prenda), coalesce(m.color, ''), NEW.talla_2026, NEW.cod_prenda, NEW.talla_2026, 0,
             coalesce(v_libre, 0), NEW.cantidad, 'produccion', 'Talla especial', v_ent, coalesce(v_proc, 0), v_falta > v_ent,
             NEW.movimiento_id, NEW.en_proceso_id, v_quien)
      returning id into NEW.conteo_id;
      NEW.entran := v_ent;
    end if;

  elsif NEW.origen = 'vieja' and nullif(btrim(coalesce(NEW.talla_key, '')), '') is not null then
    select s.cod_prenda, s.nombre_prenda, greatest(coalesce(s.stock_actual, 0), 0)::integer into v_cod, v_nombre, v_stock
      from public.vw_bodega_stock s where s.talla_key = NEW.talla_key limit 1;
    v_cod := coalesce(v_cod, substring(NEW.talla_key from '^[A-Z]+'));
    if v_nombre is null then
      select b.nombre_prenda into v_nombre from public.bodega_movimiento b where b.cod_prenda = v_cod limit 1;
    end if;
    v_enc := greatest(NEW.cantidad - coalesce(v_stock, 0), 0);
    if v_enc > 0 then
      insert into public.bodega_movimiento (tipo, cod_prenda, nombre_prenda, talla_key, cantidad, fecha, usuario, observaciones)
      values ('ENTRADA_MANUAL', v_cod, coalesce(v_nombre, v_cod), NEW.talla_key, v_enc,
              (now() at time zone 'America/El_Salvador')::date, v_quien,
              'Encontradas al empacar talla especial · del año anterior, no estaban en el conteo (la app tenía ' || coalesce(v_stock, 0) || ')')
      returning id into NEW.encontrada_id;
      NEW.encontradas := v_enc;
    end if;
    insert into public.bodega_movimiento (tipo, cod_prenda, nombre_prenda, talla_key, cantidad, fecha, usuario, observaciones)
    values ('SALIDA_EMPAQUE', v_cod, coalesce(v_nombre, v_cod), NEW.talla_key, NEW.cantidad,
            (now() at time zone 'America/El_Salvador')::date, v_quien,
            'Empacado: etiqueta de talla especial · del año anterior · ' || NEW.cod_prenda || ' ' || coalesce(NEW.talla_2026, ''))
    returning id into NEW.movimiento_id;
  end if;
  return NEW;
end $f$;

create or replace function public._talla_especial_salida_deshacer()
returns trigger language plpgsql set search_path to '' as $f$
declare v_quien text := public._etiqueta_bolsa_quien();
begin
  if not (NEW.anulado and not OLD.anulado) then return null; end if;
  if NEW.conteo_id is not null then
    -- lo de plancha: devuelve a «en proceso» lo que todavía no se cuadró con el cuaderno
    perform public._etiqueta_bolsa_plancha_bajar(NEW.conteo_id, 100000, 'se anuló la etiqueta de talla especial');
    update public.etiqueta_bolsa_conteo set deshecho = true, deshecho_en = now(), deshecho_por = v_quien where id = NEW.conteo_id;
  elsif NEW.origen = 'vieja' then
    update public.bodega_movimiento set anulado = true, anulado_en = now(), anulado_por = v_quien,
           anulado_motivo = 'se anuló la etiqueta de talla especial'
     where id in (NEW.movimiento_id, NEW.encontrada_id) and not anulado;
  end if;
  return null;
end $f$;

drop trigger if exists trg_talla_especial_salida_mover on public.talla_especial_salida;
create trigger trg_talla_especial_salida_mover before insert on public.talla_especial_salida
  for each row execute function public._talla_especial_salida_mover();
drop trigger if exists trg_talla_especial_salida_deshacer on public.talla_especial_salida;
create trigger trg_talla_especial_salida_deshacer after update of anulado on public.talla_especial_salida
  for each row execute function public._talla_especial_salida_deshacer();

-- La cola del taller también pasa el código de lo viejo.
create or replace function public._etiqueta_trabajo_especial_ok(p_trabajo uuid)
 returns text language plpgsql security definer set search_path to '' as $function$
declare t public.etiqueta_trabajo;
begin
  select * into t from public.etiqueta_trabajo where id = p_trabajo;
  if t.especial_ids is null then return null; end if;
  update public.talla_especial set etiqueta_impresa_en = now() where id = any (t.especial_ids);
  insert into public.talla_especial_salida (talla_especial_id, cod_prenda, talla_2026, cantidad, origen, usuario, talla_key)
  select x.talla_especial_id, x.cod_prenda, x.talla_2026, x.cantidad, x.origen, t.pedido_por, x.talla_key
    from jsonb_to_recordset(coalesce(t.especial_salida, '[]'::jsonb))
      as x(talla_especial_id uuid, cod_prenda text, talla_2026 text, cantidad integer, origen text, talla_key text)
   where x.talla_especial_id = any (t.especial_ids)
     and not exists (select 1 from public.talla_especial_salida s
                      where s.talla_especial_id = x.talla_especial_id and not s.anulado);
  return 'alumnos marcados';
exception when others then
  return 'se imprimió, pero no se anotó: ' || sqlerrm;
end $function$;

insert into public._migraciones (nombre) select 'v3_91_especiales_como_bolsas'
 where exists (select 1 from information_schema.tables where table_schema = 'public' and table_name = '_migraciones')
   and not exists (select 1 from public._migraciones where nombre = 'v3_91_especiales_como_bolsas');
