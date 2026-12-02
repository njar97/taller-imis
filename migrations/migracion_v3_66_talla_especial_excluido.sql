-- 2-dic-2026 · Tallas especiales: estado «excluido» (alumnos que el MINED no confecciona).
-- No se borran filas: se marcan excluido con nota. La app no los lee (estado=neq.excluido).
-- Respaldo de las filas tocadas: tabla respaldo_talla_especial_2dic.
alter table talla_especial drop constraint if exists talla_especial_estado_check;
alter table talla_especial add constraint talla_especial_estado_check
  check (estado = any (array['pendiente','tallado','en_confeccion','entregado','excluido']));
-- Aplicado: 12 alumnos de Tercer Año del Instituto Nacional Thomas Jefferson (10716).
