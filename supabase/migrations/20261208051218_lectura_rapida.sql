-- Lectura rápida (8-dic-2026). Medido con un año simulado (20 000 memos,
-- 3 000 rendiciones con 30 000 comprobantes): dos permisos se revisaban fila
-- por fila con una consulta cada uno, y eso hacía lenta toda la lista.
--
--   · «quien cobra ve su memo» (leer_beneficiario): el panel de una jefatura
--     tardaba 968 ms por página; sin ese costo, 18 ms.
--   · comprobantes, archivos, versiones e historial: puede_ver() por fila.
--     La lista de rendiciones de administración, 1,8 s → 0,1 s.
--
-- Mismo resultado (las pruebas de permisos no cambian): la lista de memos
-- donde cobro se calcula UNA vez por consulta, y «la rendición es mía» va
-- como subconsulta que Postgres resuelve con el índice.
-- Además: índices para pedir solo lo que cambió (la web ya no baja todo cada
-- minuto) y la «versión» de las rendiciones, para no bajarlas si no cambiaron.

-- 1. Quien cobra ve su memo y sus líneas.
create function public.memos_donde_cobro() returns uuid[]
language sql stable security definer set search_path = '' as $$
  select coalesce(array_agg(distinct l.memo_id), '{}')
    from public.lineas_pago l join public.memos m on m.id = l.memo_id
   where l.beneficiario_doc = public.mi_dni() and m.estado <> 'borrador'
$$;
revoke all on function public.memos_donde_cobro() from public, anon;
grant execute on function public.memos_donde_cobro() to authenticated;

alter policy leer_beneficiario on public.memos
  using (id = any ((select public.memos_donde_cobro())::uuid[]));
alter policy leer_beneficiario on public.lineas_pago
  using (beneficiario_doc = (select public.mi_dni()) and memo_id = any ((select public.memos_donde_cobro())::uuid[]));

create index lineas_beneficiario on public.lineas_pago (beneficiario_doc);

-- 2. Lo de una rendición lo ve su responsable (activo) o administración.
--    Antes: puede_ver(rendicion_id), una consulta por fila.
do $$
declare
  t text;
begin
  foreach t in array array['comprobantes', 'archivos', 'versiones', 'historial'] loop
    execute format($f$alter policy leer on public.%I using (
      (select public.es_admin())
      or exists (select 1 from public.rendiciones r
                  where r.id = rendicion_id and r.responsable_id = (select auth.uid())
                    and (select public.persona_activa())))$f$, t);
  end loop;
end $$;

-- 3. Pedir solo lo que cambió.
create index memos_actualizado on public.memos (actualizado_en);

-- La «versión» de las rendiciones que ve quien pregunta: si no cambió, la web
-- no las vuelve a bajar (como el ETag de INROCONTA). Cuenta y última fecha de
-- las rendiciones y de sus comprobantes: un alta, un cambio o un borrado la mueven.
create function public.version_rendiciones() returns text
language sql stable security definer set search_path = '' as $$
  with r as (
    select x.id, x.actualizado_en from public.rendiciones x
     where public.es_admin() or (x.responsable_id = auth.uid() and public.persona_activa())),
  c as (
    select greatest(c.creado_en, c.actualizado_en) as en from public.comprobantes c join r on r.id = c.rendicion_id)
  select concat_ws('|', (select count(*) from r), (select max(actualizado_en) from r), (select count(*) from c), (select max(en) from c))
$$;
revoke all on function public.version_rendiciones() from public, anon;
grant execute on function public.version_rendiciones() to authenticated;
