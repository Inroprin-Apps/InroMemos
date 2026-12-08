-- KPIs de pagos y corte (8-dic-2026). Las fechas de los memos con pago, para
-- medir en la web, con el corte configurable (parametros_memo):
--   · periodo: aprobados en el período, con cuándo se pagaron, para el
--     «% pagado en su día» (el día de pago del corte que les tocaba).
--   · sin_pagar: aprobados que siguen sin pagarse, de cualquier fecha, para
--     «pagos atrasados» (ya pasó su día de pago).
-- Mismo alcance que kpis_memos: administración o «Ver KPIs», todas las áreas;
-- una jefatura, las suyas.

create function public.kpis_pagos(desde date, hasta date) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  todas boolean := public.ve_kpis();
  mias smallint[] := public.unidades_que_apruebo();
  inicio timestamptz := desde::timestamp at time zone 'America/Lima';
  fin timestamptz := (hasta + 1)::timestamp at time zone 'America/Lima';
begin
  if not (todas or cardinality(mias) > 0) then
    raise exception 'Los indicadores son para las jefaturas de área (y quien tenga «Ver KPIs»).';
  end if;
  return jsonb_build_object(
    'periodo', (select coalesce(jsonb_agg(jsonb_build_object(
                  'aprobado_en', m.aprobado_en,
                  'pagado_en', (select min(e.en) from public.memo_eventos e
                                 where e.memo_id = m.id and e.tipo = 'pago' and e.detalle ->> 'despues' = 'pagado'))), '[]')
                  from public.memos m
                 where m.requiere_pago and m.estado <> 'anulado'
                   and m.aprobado_en >= inicio and m.aprobado_en < fin
                   and (todas or m.unidad_id = any (mias))),
    'sin_pagar', (select coalesce(jsonb_agg(jsonb_build_object(
                    'aprobado_en', m.aprobado_en, 'total', m.total, 'moneda', m.moneda)), '[]')
                    from public.memos m
                   where m.requiere_pago and m.estado in ('aprobado', 'enviado', 'recibido')
                     and m.aprobado_en is not null
                     and m.estado_pago is distinct from 'pagado'
                     and (todas or m.unidad_id = any (mias))));
end $$;

revoke all on function public.kpis_pagos(date, date) from public, anon;
grant execute on function public.kpis_pagos(date, date) to authenticated;
