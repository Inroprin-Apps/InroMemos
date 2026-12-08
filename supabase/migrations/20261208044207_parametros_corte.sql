-- Corte y pago configurables (8-dic-2026). Hasta hoy el corte de memos
-- (lunes y miércoles a las 16:00) y el pago (martes y jueves) estaban fijos en
-- la web. Administración los cambia desde Configuración, junto con los demás
-- parámetros que ya existían y no tenían pantalla.
-- Días: 1 = lunes … 5 = viernes (como extract(isodow)); solo días hábiles.

alter table public.parametros_memo
  add column dias_corte smallint[] not null default '{1,3}'
    check (cardinality(dias_corte) between 1 and 5 and dias_corte <@ '{1,2,3,4,5}'),
  add column hora_corte smallint not null default 16 check (hora_corte between 6 and 22),
  add column dias_pago smallint[] not null default '{2,4}'
    check (cardinality(dias_pago) between 1 and 5 and dias_pago <@ '{1,2,3,4,5}');

alter table public.parametros_memo
  add constraint horas_recordatorio_razonable check (horas_recordatorio between 1 and 48),
  add constraint meta_atencion_razonable check (meta_atencion_horas between 1 and 72),
  add constraint umbral_contrato_positivo check (umbral_contrato >= 0),
  add constraint umbral_agrupacion_positivo check (umbral_agrupacion >= 1);
