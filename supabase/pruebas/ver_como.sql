-- Pruebas de «Ver como…»: quién es superadmin, que nadie se lo dé desde la
-- app, que la sesión prestada se ate una sola vez y que las bitácoras digan
-- quién lo hizo de verdad. Usa a carla@ (administración), ana@ y dario@.

\set ON_ERROR_STOP on
\set QUIET on
\o /dev/null
set client_min_messages = notice;

-- Como pruebas.como, pero con un session_id en el token (como Supabase).
create function pruebas.como_en_sesion(correo text, sesion text) returns void language plpgsql as $$
declare
  uid uuid;
begin
  select id into uid from auth.users where lower(email) = lower(correo);
  perform set_config('request.jwt.claims',
    json_build_object('sub', uid, 'role', 'authenticated', 'email', correo, 'session_id', sesion)::text, false);
  perform set_config('role', 'authenticated', false);
end $$;
grant execute on function pruebas.como_en_sesion(text, text) to public;

reset role;
select id as ana from personas where correo = 'ana@inroprin.com' \gset
select id as carla from personas where correo = 'carla@inroprin.com' \gset
select id as dario from personas where correo = 'dario@inroprin.com' \gset

\echo '\n· Ver como: quién es superadmin'

reset role; select pruebas.como('carla@inroprin.com');
select pruebas.falla($$update personas set superadmin = true where correo = 'carla@inroprin.com'$$,
  'ni administración se hace superadmin desde la app');
select pruebas.falla($$update personas set superadmin = true where correo = 'ana@inroprin.com'$$,
  'ni se lo da a otra persona');
select pruebas.ok((select count(*) = 0 from personas_para_ver_como()), 'sin ser superadmin no ve a quién suplantar');

reset role;
update personas set superadmin = true where correo = 'carla@inroprin.com';
select pruebas.ok((select superadmin from personas where correo = 'carla@inroprin.com'), 'con SQL directo en la base, sí');

reset role; select pruebas.como('carla@inroprin.com');
select pruebas.ok((select count(*) > 0 and bool_and(id <> :'carla') from personas_para_ver_como()),
  'la superadmin ve a quién puede suplantar (y no a sí misma)');
select pruebas.falla($$insert into suplantaciones (real_id, real_correo, como_id, como_correo) select id, correo, id, correo from personas limit 1$$,
  'las suplantaciones las anota solo la función con la llave de servicio');

\echo '\n· Ver como: la sesión prestada'

reset role;
insert into suplantaciones (real_id, real_correo, como_id, como_correo)
values (:'carla', 'carla@inroprin.com', :'ana', 'ana@inroprin.com') returning id as sup \gset

select pruebas.como_en_sesion('dario@inroprin.com', 'sesion-dario');
select pruebas.falla(format('select reclamar_suplantacion(%L)', :'sup'), 'otra persona no se queda con la suplantación');

reset role; select pruebas.como_en_sesion('ana@inroprin.com', 'sesion-prestada');
select reclamar_suplantacion(:'sup');
select pruebas.ok((select real_correo = 'carla@inroprin.com' from mi_suplantacion()), 'la sesión prestada sabe de quién es');
select pruebas.falla(format('select reclamar_suplantacion(%L)', :'sup'), 'se ata una sola vez');

-- Lo que hace en la sesión prestada queda con su autora real.
reset role; select pruebas.como('carla@inroprin.com');
update personas set gestiona_personal = true where correo = 'ana@inroprin.com';
reset role; select pruebas.como_en_sesion('ana@inroprin.com', 'sesion-prestada');
insert into trabajadores (dni, nombre) values ('77777777', 'PRUEBA, SUPLANTADA');
reset role;
select pruebas.ok((select quien = 'ana@inroprin.com' and suplantado_por = 'carla@inroprin.com'
                     from trabajadores_cambios where dni = '77777777'),
  'la bitácora dice «ana, hecho por carla»');

select pruebas.como_en_sesion('ana@inroprin.com', 'sesion-propia-de-ana');
update trabajadores set puesto = 'Analista' where dni = '77777777';
reset role;
select pruebas.ok((select suplantado_por is null from trabajadores_cambios where dni = '77777777' order by id desc limit 1),
  'en la sesión propia de ana no dice nada');
select pruebas.ok((select count(*) = 0 from (select 1) x where exists (
  select 1 from suplantaciones where sesion = 'sesion-propia-de-ana')), 'y su sesión no quedó atada');

select pruebas.como_en_sesion('ana@inroprin.com', 'sesion-prestada');
select pruebas.ok((select count(*) = 0 from suplantaciones), 'la persona suplantada no ve las suplantaciones');
select terminar_suplantacion();
select pruebas.ok((select count(*) = 0 from mi_suplantacion()), 'al volver, la sesión deja de ser prestada');

reset role; select pruebas.como_en_sesion('ana@inroprin.com', 'otra');
reset role;
insert into suplantaciones (real_id, real_correo, como_id, como_correo, creada_en)
values (:'carla', 'carla@inroprin.com', :'ana', 'ana@inroprin.com', now() - interval '5 minutes') returning id as vieja \gset
select pruebas.como_en_sesion('ana@inroprin.com', 'tarde');
select pruebas.falla(format('select reclamar_suplantacion(%L)', :'vieja'), 'un enlace viejo (más de 2 minutos) ya no sirve');

reset role;
update personas set superadmin = false, gestiona_personal = false where correo in ('carla@inroprin.com', 'ana@inroprin.com');
\echo '\nVer como en orden\n'

\echo '\n· Superadmin anotado antes de su primer ingreso'
reset role;
insert into superadmin_al_entrar values ('nueva.sa@inroprin.com');
insert into auth.users (email) values ('nueva.sa@inroprin.com');
select pruebas.ok((select superadmin from personas where correo = 'nueva.sa@inroprin.com'), 'al entrar recibe superadmin');
select pruebas.ok(not exists (select 1 from superadmin_al_entrar), 'y la anotación se borra');
insert into auth.users (email) values ('otra.nueva@inroprin.com');
select pruebas.ok(not (select superadmin from personas where correo = 'otra.nueva@inroprin.com'), 'quien no está anotado entra sin superadmin');
select pruebas.como('ana@inroprin.com');
select pruebas.falla($$insert into superadmin_al_entrar values ('ana@inroprin.com')$$, 'nadie se anota desde la app');
reset role;
