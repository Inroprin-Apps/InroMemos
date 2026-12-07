-- Pruebas de los permisos por persona y tipo de memo: quien tiene permiso de
-- envío directo para un tipo lo emite aprobado; sin permiso, pasado el tope,
-- vencido o apagado, va a la bandeja del jefe. Corre después de ciclo.sql
-- (usa a emi@ de Finanzas, a jefa@ y a carla@ de administración).

\set ON_ERROR_STOP on
\set QUIET on
\o /dev/null
set client_min_messages = notice;

reset role;
select id as emi from personas where correo = 'emi@inroprin.com' \gset
select id as inroprin from empresas where nombre = 'INROPRIN' \gset
select id as finanzas from unidades where codigo = 'FINANZAS' and empresa_id = :inroprin \gset
select id as rrhh from unidades where codigo = 'RRHH' and empresa_id = :inroprin \gset
select id as concepto from conceptos order by id limit 1 \gset

-- Un memo de pago de Emi en Finanzas, listo para enviar.
create function pruebas.pago_de_emi(tipo text, monto numeric, moneda text default 'PEN') returns uuid
language plpgsql as $$
declare
  mid uuid;
begin
  insert into public.memos (unidad_id, tipo_codigo, asunto, cuerpo, destinatario_correo)
  values ((select id from public.unidades where codigo = 'FINANZAS' and empresa_id = (select id from public.empresas where nombre = 'INROPRIN')),
          tipo, 'Pago de prueba', 'Texto', 'dora@inroprin.com')
  returning id into mid;
  insert into public.lineas_pago (memo_id, empresa_pagadora_id, beneficiario_doc, beneficiario, concepto_id, monto, moneda)
  values (mid, (select id from public.empresas where nombre = 'INROPRIN'), '45678913', 'Dora Destino',
          (select id from public.conceptos order by id limit 1), monto, moneda);
  return mid;
end $$;
grant execute on function pruebas.pago_de_emi(text, numeric, text) to public;

\echo '\n· Permisos por tipo: quién los da'

reset role; select pruebas.como('emi@inroprin.com');
select pruebas.falla(format($$insert into permisos_tipo (correo, unidad_id, tipo_codigo) values ('emi@inroprin.com', %s, 'RR-VIA')$$, :finanzas),
  'quien emite no se da permisos');
select pruebas.falla(format($$insert into permisos_tipo (correo, unidad_id, tipo_codigo) values ('rita@inroprin.com', %s, 'RR-VIA')$$, :rrhh),
  'ni se los da a otra persona: solo administración');

reset role; select pruebas.como('carla@inroprin.com');
select pruebas.falla(format($$insert into permisos_tipo (correo, unidad_id, tipo_codigo) values ('carla@inroprin.com', %s, 'RR-VIA')$$, :finanzas),
  'ni administración se los da a sí misma');
insert into permisos_tipo (correo, unidad_id, tipo_codigo, tope, nota)
values (' EMI@inroprin.com ', :finanzas, 'RR-VIA', 500, 'Viáticos de rutina') returning id as permiso \gset
select pruebas.ok((select correo = 'emi@inroprin.com' and creado_por = 'carla@inroprin.com' and activo from permisos_tipo where id = :permiso),
  'administración lo da; queda quién y cuándo');
select pruebas.falla(format($$update permisos_tipo set tipo_codigo = 'IN-COM' where id = %s$$, :permiso),
  'un permiso no cambia de tipo: es otro permiso');
delete from permisos_tipo where id = :permiso;
select pruebas.ok((select count(*) = 1 from permisos_tipo where id = :permiso), 'no se borra (se apaga): sigue ahí');

reset role; select pruebas.como('jefa@inroprin.com');
select pruebas.ok((select count(*) = 0 from permisos_tipo), 'la jefa no ve permisos ajenos');
reset role; select pruebas.como('emi@inroprin.com');
select pruebas.ok((select count(*) = 1 from permisos_tipo), 'Emi ve el suyo');

\echo '\n· Permisos por tipo: cómo sale el memo'

reset role; select pruebas.como('emi@inroprin.com');
select pruebas.pago_de_emi('RR-VIA', 300) as d1 \gset
select pruebas.ok((select modo = 'permiso' and permiso_id = :permiso from modo_envio(:'d1')),
  'la pantalla sabe antes de enviar que sale directo');
select emitir_memo(:'d1');
select pruebas.ok((select estado = 'aprobado' and codigo_sello is not null from memos where id = :'d1'),
  'con permiso y bajo el tope, sale aprobado al emitir');
select pruebas.ok((select detalle ->> 'modo_envio' = 'permiso' and (detalle ->> 'permiso_id')::bigint = :permiso
                     from memo_eventos where memo_id = :'d1' and tipo = 'emitido'),
  'la bitácora dice que salió directo y con qué permiso');

select pruebas.pago_de_emi('RR-VIA', 800) as d2 \gset
select pruebas.ok((select modo = 'aprobacion' and explicacion like '%pasa el tope%' from modo_envio(:'d2')),
  'pasado el tope, la pantalla avisa por qué va a aprobación');
select emitir_memo(:'d2');
select pruebas.ok((select estado = 'pendiente' from memos where id = :'d2'), 'y va a la bandeja de la jefa');

select pruebas.pago_de_emi('RR-VIA', 100, 'USD') as d3 \gset
select emitir_memo(:'d3');
select pruebas.ok((select estado = 'pendiente' from memos where id = :'d3'), 'un tope en soles no cubre un memo en dólares');

select pruebas.pago_de_emi('PV-SER', 100) as d4 \gset
select pruebas.ok((select modo = 'aprobacion' from modo_envio(:'d4')), 'otro tipo sin permiso va a aprobación');

reset role; select pruebas.como('jefa@inroprin.com');
select pruebas.falla(format($$select * from modo_envio(%L)$$, :'d4'), 'solo quien emite pregunta cómo sale su memo');

reset role; select pruebas.como('carla@inroprin.com');
update permisos_tipo set tope = null where id = :permiso;
reset role; select pruebas.como('emi@inroprin.com');
select pruebas.pago_de_emi('RR-VIA', 5000) as d5 \gset
select emitir_memo(:'d5');
select pruebas.ok((select estado = 'aprobado' from memos where id = :'d5'), 'sin tope, cualquier monto sale directo');

reset role; select pruebas.como('carla@inroprin.com');
update permisos_tipo set hasta = (now() at time zone 'America/Lima')::date - 1 where id = :permiso;
reset role; select pruebas.como('emi@inroprin.com');
select pruebas.pago_de_emi('RR-VIA', 50) as d6 \gset
select emitir_memo(:'d6');
select pruebas.ok((select estado = 'pendiente' from memos where id = :'d6'), 'vencido el permiso, va a aprobación');

reset role; select pruebas.como('carla@inroprin.com');
update permisos_tipo set hasta = null, activo = false where id = :permiso;
select pruebas.ok((select cambiado_por = 'carla@inroprin.com' and creado_por = 'carla@inroprin.com' from permisos_tipo where id = :permiso),
  'apagarlo deja quién lo cambió');
reset role; select pruebas.como('emi@inroprin.com');
select pruebas.pago_de_emi('RR-VIA', 50) as d7 \gset
select emitir_memo(:'d7');
select pruebas.ok((select estado = 'pendiente' from memos where id = :'d7'), 'apagado, va a aprobación');

reset role; select pruebas.como('carla@inroprin.com');
update permisos_tipo set activo = true where id = :permiso;
update usuarios_memo set activo = false where correo = 'emi@inroprin.com';
reset role; select pruebas.como('emi@inroprin.com');
select pruebas.ok((select modo = 'aprobacion' from modo_envio(:'d4')) , 'una persona desactivada no usa sus permisos');
reset role; select pruebas.como('carla@inroprin.com');
update usuarios_memo set activo = true where correo = 'emi@inroprin.com';

\echo '\n· Permisos por tipo: lo de antes sigue igual'

reset role; select pruebas.como('jefa@inroprin.com');
insert into memos (unidad_id, tipo_codigo, asunto, cuerpo, destinatario_correo)
values (:finanzas, 'IN-COM', 'Comunicado', 'Texto', 'dora@inroprin.com') returning id as j1 \gset
select pruebas.ok((select modo = 'jefe' from modo_envio(:'j1')), 'la jefa sin pago: lo aprueba al emitir');
select emitir_memo(:'j1');
select pruebas.ok((select estado = 'aprobado' and detalle ->> 'modo_envio' = 'jefe'
                     from memos m join memo_eventos e on e.memo_id = m.id and e.tipo = 'emitido' where m.id = :'j1'),
  'y la bitácora lo dice');

reset role; select pruebas.como('rita@inroprin.com');
insert into memos (unidad_id, tipo_codigo, asunto, cuerpo, destinatario_correo)
values (:rrhh, 'IN-COM', 'Aviso', 'Texto', 'dora@inroprin.com') returning id as r1 \gset
select pruebas.ok((select modo = 'area' from modo_envio(:'r1')), 'RRHH no exige aprobación: sale aprobado');

reset role;
\echo '\nPermisos por tipo en orden\n'
