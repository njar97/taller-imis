-- v3.96 (19-dic-2026, Javier «dale»: «los códigos no funcionan, se pierden en producción»).
-- Tallas especiales marcadas «año pasado» SIN código descuentan de la existencia de esa talla,
-- igual que las bolsas normales. Las que traen código (talla_key) siguen como estaban.
-- Deshacer: volver a crear la vista quitando el «OR (origen = 'vieja' AND talla_key IS NULL)».
do $$
declare d text; n text;
begin
  select pg_get_viewdef('public.vw_plan_produccion'::regclass) into d;
  n := replace(d, $q$(s.origen = ANY (ARRAY['bodega'::text, 'produccion'::text]))$q$, $q$((s.origen = ANY (ARRAY['bodega'::text, 'produccion'::text])) OR ((s.origen = 'vieja'::text) AND (s.talla_key IS NULL)))$q$);
  if n = d then raise exception 'no se encontró el texto a cambiar'; end if;
  execute 'create or replace view public.vw_plan_produccion as ' || n;
end $$;
insert into public._migraciones (nombre) select 'v3_96_especiales_anio_pasado_por_talla'
 where exists (select 1 from information_schema.tables where table_schema = 'public' and table_name = '_migraciones')
   and not exists (select 1 from public._migraciones where nombre = 'v3_96_especiales_anio_pasado_por_talla');
