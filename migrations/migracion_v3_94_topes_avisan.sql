-- v3.94 (Javier, 19-dic-2026): los topes de etiquetas y el orden de las listas AVISAN, no frenan.
-- 1) etiqueta_bolsa_imprimir: con p_pasar_tope (la pantalla lo manda después del aviso) deja seguir a
--    cualquiera y anota el aviso en la tanda (paso_tope + nota). Sin p_pasar_tope (pantalla vieja) frena igual.
-- 2) Al completar IMIS una talla se quitan solos los topes de esa talla; con todo IMIS, todos.
-- Deshacer: volver a correr la función de migracion_v3_80 y DROP TRIGGER trg_abrir_topes.
DO $m$
DECLARE d text := pg_get_functiondef('public.etiqueta_bolsa_imprimir(uuid,uuid,text,text,text,integer,integer,text,text,boolean,integer)'::regprocedure);
  a text[] := ARRAY[
    'v_paso boolean := false;',
    'v_paso boolean := false; v_aviso text;',
    'IF COALESCE(p_pasar_tope, false) AND public.current_user_role() = ''admin'' THEN
        v_paso := true;',
    'IF COALESCE(p_pasar_tope, false) THEN
        v_paso := true; v_aviso := ''Siguió con el aviso: pasó el tope de '' || v_tope_b || '' bolsas'';',
    '  IF FOUND THEN
    RAISE EXCEPTION ''Primero %: le faltan',
    '  IF FOUND AND COALESCE(p_pasar_tope, false) THEN
    v_paso := true;
    v_aviso := ''Siguió con el aviso: primero '' || CASE v_ant_cod WHEN ''NELSON'' THEN ''JAV'' WHEN ''AMERICA'' THEN ''AME'' ELSE v_ant_cod END
      || '' (le faltaban '' || v_ant_faltan || '' bolsas)'' || CASE WHEN v_aviso IS NULL THEN '''' ELSE '' · pasó el tope de '' || v_tope_b || '' bolsas'' END;
  ELSIF FOUND THEN
    RAISE EXCEPTION ''Primero %: le faltan',
    'usuario, sin_entrada, paso_tope,',
    'usuario, sin_entrada, paso_tope, nota,',
    'v_quien, v_sin, v_paso,',
    'v_quien, v_sin, v_paso, v_aviso,'];
  i int;
BEGIN
  d := replace(d, E'\r', '');
  IF position('v_aviso' in d) > 0 THEN RETURN; END IF;
  FOR i IN 1..array_length(a,1)/2 LOOP
    IF (length(d) - length(replace(d, replace(a[2*i-1], E'\r', ''), ''))) <> length(replace(a[2*i-1], E'\r', '')) THEN RAISE EXCEPTION 'No encontré una sola vez el trozo %', i; END IF;
    d := replace(d, replace(a[2*i-1], E'\r', ''), replace(a[2*i], E'\r', ''));
  END LOOP;
  EXECUTE d;
END $m$;

-- Parte 2 (ya aplicada el 19-dic como etiquetas_topes_se_abren_tras_imis).
create or replace function public._etiqueta_bolsa_abrir_topes() returns trigger language plpgsql security definer set search_path to '' as $f$
declare v_imis uuid; v_hay boolean; v_lista boolean; v_todo boolean;
begin
  select id into v_imis from public.proveedor where codigo = 'IMIS';
  with c as (
    select x.prenda, x.color, x.talla, x.ultimo >= least(x.bolsas, coalesce(t.tope_prendas / 2, x.bolsas)) as ok
      from public.vw_etiqueta_bolsa_cuenta x
      left join public.etiqueta_bolsa_tope t on t.temporada_id = x.temporada_id and t.proveedor_id = x.proveedor_id
       and t.prenda = x.prenda and t.color = x.color and t.talla = x.talla
       and (t.activo or t.motivo like '%[abierto-solo]%')
     where x.temporada_id = new.temporada_id and x.proveedor_id = v_imis and x.activo)
  select coalesce(bool_or(prenda = new.prenda and color = new.color and talla = new.talla), false),
         coalesce(bool_and(ok) filter (where prenda = new.prenda and color = new.color and talla = new.talla), false),
         coalesce(bool_and(ok), false)
    into v_hay, v_lista, v_todo from c;
  if new.proveedor_id = v_imis then
    if v_hay and v_lista then
      update public.etiqueta_bolsa_tope set activo = false, motivo = motivo || ' [abierto-solo]'
       where temporada_id = new.temporada_id and activo
         and (v_todo or (prenda = new.prenda and color = new.color and talla = new.talla));
    elsif v_hay then
      update public.etiqueta_bolsa_tope t set activo = true, motivo = replace(t.motivo, ' [abierto-solo]', '')
       where t.temporada_id = new.temporada_id and not t.activo and t.motivo like '%[abierto-solo]%'
         and ((t.prenda = new.prenda and t.color = new.color and t.talla = new.talla)
              or not exists (select 1 from public.vw_etiqueta_bolsa_cuenta x where x.temporada_id = t.temporada_id
                    and x.proveedor_id = v_imis and x.activo and x.prenda = t.prenda and x.color = t.color and x.talla = t.talla));
    end if;
  end if;
  return null;
end $f$;
revoke all on function public._etiqueta_bolsa_abrir_topes() from public, anon, authenticated;
drop trigger if exists trg_abrir_topes on public.etiqueta_bolsa_impresion;
create trigger trg_abrir_topes after insert or update of anulada, hasta, desde on public.etiqueta_bolsa_impresion
  for each row execute function public._etiqueta_bolsa_abrir_topes();
