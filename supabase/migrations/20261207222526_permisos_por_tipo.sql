-- Permisos por persona y tipo de memo (7-dic-2026, reunión con Franco).
--
-- «La persona tiene permisos predefinidos de envío de ciertas cosas; lo que no
-- tiene permitido enviar pasa por aprobación de su jefe inmediato.» Ejemplos:
-- firma de fianzas, pago de luz o de agua: memos que sí o sí se hacen.
--
-- Administración da a una persona, en un área donde emite, el permiso de
-- enviar DIRECTO un tipo de memo: sale aprobado al emitir, sin pasar por la
-- bandeja del jefe. Opcionalmente con un tope de monto (en una moneda) y una
-- fecha hasta la que vale. Sin permiso, todo sigue igual que antes.
--
-- Controles:
--   · Solo administración da, cambia o quita permisos; nadie se los da a sí mismo.
--   · Nada se borra: un permiso se apaga (activo = false) y queda quién y cuándo.
--   · El memo enviado así lo dice en su bitácora («enviado directo por permiso»).
--   · El paso a pagos no cambia: la cuenta nueva o distinta se sigue verificando.

create table public.permisos_tipo (
  id bigint generated always as identity primary key,
  correo text not null references public.usuarios_memo (correo),
  unidad_id smallint not null references public.unidades (id),
  tipo_codigo text not null references public.tipos_memo (codigo),
  -- Sin tope: cualquier monto. Con tope: el total del memo, en esa moneda.
  tope numeric(14, 2) check (tope > 0),
  tope_moneda text not null default 'PEN' check (tope_moneda in ('PEN', 'USD', 'EUR')),
  -- Último día en que vale (hora de Lima). Sin fecha: hasta que se apague.
  hasta date,
  nota text not null default '' check (length(nota) <= 200),
  activo boolean not null default true,
  creado_por text not null default '',
  creado_en timestamptz not null default now(),
  cambiado_por text not null default '',
  cambiado_en timestamptz not null default now(),
  unique (correo, unidad_id, tipo_codigo)
);

create index permisos_tipo_correo on public.permisos_tipo (correo) where activo;

create function public.permiso_al_guardar() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  new.correo := lower(btrim(new.correo));
  if new.correo = public.mi_correo() then
    raise exception 'Nadie se da permisos a sí mismo: pídeselo a otra persona de administración.';
  end if;
  if tg_op = 'INSERT' then
    new.creado_por := coalesce(public.mi_correo(), '');
    new.creado_en := now();
  else
    -- La persona, el área y el tipo no cambian: es otro permiso.
    if new.correo <> old.correo or new.unidad_id <> old.unidad_id or new.tipo_codigo <> old.tipo_codigo then
      raise exception 'Para otra persona, área o tipo, crea otro permiso.';
    end if;
    new.creado_por := old.creado_por;
    new.creado_en := old.creado_en;
  end if;
  new.cambiado_por := coalesce(public.mi_correo(), '');
  new.cambiado_en := now();
  return new;
end $$;

create trigger permiso_al_guardar
  before insert or update on public.permisos_tipo
  for each row execute function public.permiso_al_guardar();

alter table public.permisos_tipo enable row level security;
-- Cada persona ve los suyos (para saber qué envía directo); administración, todos.
create policy leer on public.permisos_tipo for select to authenticated
  using (correo = (select public.mi_correo()) or (select public.es_admin()));
create policy crear on public.permisos_tipo for insert to authenticated
  with check ((select public.es_admin()));
create policy cambiar on public.permisos_tipo for update to authenticated
  using ((select public.es_admin())) with check ((select public.es_admin()));

grant select, insert, update on public.permisos_tipo to authenticated;
grant all on public.permisos_tipo to service_role;

-- ---------------------------------------------------------------------------
-- Cómo sale un memo al enviarlo. Una sola regla para la base y la pantalla:
-- emitir_memo decide con ella y la pantalla la pregunta para el botón.
--   area     el área no exige aprobación
--   jefe     emite el jefe o el suplente (sin pago, o con el segundo control apagado)
--   permiso  la persona tiene permiso de envío directo para ese tipo
--   aprobacion  va a la bandeja del jefe
-- ---------------------------------------------------------------------------

create function public.modo_envio(mid uuid)
returns table (modo text, permiso_id bigint, explicacion text)
language plpgsql stable security definer set search_path = '' as $$
declare
  m public.memos;
  n public.unidades;
  segundo boolean := coalesce((select p.segundo_control_pagos from public.parametros_memo p), true);
  hoy date := (now() at time zone 'America/Lima')::date;
  total numeric;
  monedas text[];
  p public.permisos_tipo;
begin
  select * into m from public.memos where id = mid;
  if not found or m.emisor_id is distinct from auth.uid() then
    raise exception 'Solo quien emite pregunta cómo sale su memo.';
  end if;
  select * into n from public.unidades where id = m.unidad_id;

  if not n.requiere_aprobacion then
    return query select 'area'::text, null::bigint, 'El área no exige aprobación: sale aprobado al emitir.'::text;
    return;
  end if;
  if public.es_aprobador(m.unidad_id) and (not m.requiere_pago or not segundo) then
    return query select 'jefe'::text, null::bigint, 'Eres jefe o suplente del área: lo apruebas al emitir.'::text;
    return;
  end if;

  select coalesce(sum(l.monto), 0), array_agg(distinct l.moneda) into total, monedas
    from public.lineas_pago l where l.memo_id = mid;

  select x.* into p
    from public.permisos_tipo x
    join public.usuarios_memo u on u.correo = x.correo and u.activo
   where x.activo
     and x.correo = public.mi_correo()
     and x.unidad_id = m.unidad_id
     and x.tipo_codigo = m.tipo_codigo
     and (x.hasta is null or x.hasta >= hoy)
     and (x.tope is null
          or (total <= x.tope
              and coalesce(monedas, array[m.moneda]) <@ array[x.tope_moneda]))
   limit 1;
  if found then
    return query select 'permiso'::text, p.id,
      ('Tienes permiso de envío directo para este tipo'
       || case when p.tope is not null then ' (hasta ' || p.tope_moneda || ' ' || to_char(p.tope, 'FM999,999,990.00') || ')' else '' end
       || ': sale aprobado al emitir.')::text;
    return;
  end if;

  -- Hay permiso pero el memo pasa el tope o está en otra moneda: decirlo.
  select x.* into p
    from public.permisos_tipo x
   where x.activo and x.correo = public.mi_correo() and x.unidad_id = m.unidad_id
     and x.tipo_codigo = m.tipo_codigo and (x.hasta is null or x.hasta >= hoy)
   limit 1;
  if found then
    return query select 'aprobacion'::text, null::bigint,
      ('Tu envío directo de este tipo llega hasta ' || p.tope_moneda || ' ' || to_char(p.tope, 'FM999,999,990.00')
       || ': este memo pasa el tope y va a aprobación.')::text;
    return;
  end if;

  return query select 'aprobacion'::text, null::bigint, 'Va a la bandeja del jefe del área para su aprobación.'::text;
end $$;

-- emitir_memo: igual que en …_funciones_activables, pero decide con modo_envio.
create or replace function public.emitir_memo(mid uuid) returns public.memos
language plpgsql security definer set search_path = '' as $$
declare
  m public.memos;
  n public.unidades;
  e public.empresas;
  c public.correlativos;
  anio_lima smallint := extract(year from now() at time zone 'America/Lima');
  problemas text;
  auto boolean;
  envio record;
begin
  select * into m from public.memos where id = mid for update;
  if not found or m.emisor_id <> auth.uid() or not public.persona_activa() then
    raise exception 'Solo quien emite envía su memo.';
  end if;
  if m.estado not in ('borrador', 'observado') then
    raise exception 'El memo está %: ya se envió.', m.estado;
  end if;
  if not (public.es_miembro(m.unidad_id) or public.es_aprobador(m.unidad_id) or public.es_admin()) then
    raise exception 'No emites memos en esa área.';
  end if;

  select string_agg(r.mensaje, ' · ') into problemas
    from public.revisar_memo(mid) r where r.nivel = 'error';
  if problemas is not null then
    raise exception 'Falta para enviar: %', problemas;
  end if;

  select * into n from public.unidades where id = m.unidad_id;
  select * into e from public.empresas where id = m.empresa_id;
  select * into envio from public.modo_envio(mid);
  auto := envio.modo <> 'aprobacion';

  perform set_config('memos.transicion', 'si', true);

  if m.numero is null then
    insert into public.correlativos (unidad_id, anio) values (m.unidad_id, anio_lima)
      on conflict do nothing;
    select * into c from public.correlativos
     where unidad_id = m.unidad_id and anio = anio_lima for update;
    update public.correlativos set ultimo = c.ultimo + 1
     where unidad_id = m.unidad_id and anio = anio_lima;
    m.anio := anio_lima;
    m.numero := c.ultimo + 1;
    m.numero_visible := lpad(m.numero::text, 3, '0') || '-' || anio_lima || '-' || n.codigo;
    m.id_tecnico := e.codigo || '|' || m.numero_visible;
    m.emitido_en := now();
  end if;

  perform set_config('memos.evento', case when m.version = 0 then 'emitido' else 'corregido' end, true);
  perform set_config('memos.detalle', jsonb_strip_nulls(jsonb_build_object(
    'aprobado_por_emision', auto,
    'modo_envio', envio.modo,
    'permiso_id', envio.permiso_id))::text, true);

  update public.memos set
    anio = m.anio, numero = m.numero, numero_visible = m.numero_visible,
    id_tecnico = m.id_tecnico, emitido_en = m.emitido_en,
    version = m.version + 1,
    -- Observado por Análisis y Registro: al corregir vuelve a la cola de pago.
    estado_pago = case when m.estado_pago = 'observado_analisis' then null else m.estado_pago end,
    total = coalesce((select sum(x.monto) from public.lineas_pago x where x.memo_id = mid), 0),
    moneda = coalesce((select min(x.moneda) from public.lineas_pago x where x.memo_id = mid), m.moneda),
    estado = case when auto then 'aprobado'::public.estado_memo else 'pendiente'::public.estado_memo end,
    aprobado_por = case when auto then auth.uid() end,
    aprobado_en = case when auto then now() end,
    codigo_sello = case when auto then public.nuevo_sello() end
  where id = mid
  returning * into m;
  return m;
end $$;

revoke all on function public.permiso_al_guardar(), public.modo_envio(uuid) from public, anon, authenticated;
grant execute on function public.modo_envio(uuid) to authenticated;
