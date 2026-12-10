-- Pruebas de la base de trabajadores: quién la ve, quién la edita, que no se
-- borre, que no queden círculos de jefes y que cada cambio quede anotado.
-- Usa a carla@ (administración), ana@ (le damos el rol de personal) y dario@.

\set ON_ERROR_STOP on
\set QUIET on
\o /dev/null
set client_min_messages = notice;

reset role;
select id as contab from areas where nombre = 'CONTABILIDAD' \gset

\echo '\n· Trabajadores: quién los gestiona'

reset role; select pruebas.como('ana@inroprin.com');
select pruebas.falla($$insert into trabajadores (dni, nombre) values ('11111111', 'PEREZ, JUAN')$$,
  'sin el rol de personal no se da de alta a nadie');
update personas set gestiona_personal = true where correo = 'ana@inroprin.com';
reset role;
select pruebas.ok((select not gestiona_personal from personas where correo = 'ana@inroprin.com'),
  'ni se da el rol a sí misma: solo administración lo da');

reset role; select pruebas.como('carla@inroprin.com');
update personas set gestiona_personal = true where correo = 'ana@inroprin.com';
insert into trabajadores (dni, nombre, area_id, correo, puesto)
values ('22222222', '  rojas  diaz,  maria ', :contab, ' Maria.Rojas@INROPRIN.com ', 'Jefa de contabilidad');
select pruebas.ok((select nombre = 'ROJAS DIAZ, MARIA' and correo = 'maria.rojas@inroprin.com' and actualizado_por = 'carla@inroprin.com'
                     from trabajadores where dni = '22222222'),
  'administración da de alta; nombre y correo quedan limpios y queda quién');

reset role; select pruebas.como('ana@inroprin.com');
insert into trabajadores (dni, nombre, area_id, jefe_dni, correo)
values ('33333333', 'DIAZ, DARIO', :contab, '22222222', 'dario@inroprin.com');
insert into trabajadores (dni, nombre, jefe_dni) values ('44444444', 'LOPEZ, LUIS', '33333333');
select pruebas.ok((select count(*) = 3 from trabajadores), 'con el rol de personal, ana da de alta y ve a todos');
select pruebas.falla($$insert into trabajadores (dni, nombre) values ('1234', 'CORTO, DNI')$$, 'un DNI mal escrito no entra');
select pruebas.falla($$insert into trabajadores (dni, nombre, correo) values ('55555555', 'X, Y', 'y@gmail.com')$$,
  'solo correos de la empresa');
select pruebas.falla($$insert into trabajadores (dni, nombre, correo) values ('55555555', 'X, Y', 'dario@inroprin.com')$$,
  'un correo no es de dos personas');

\echo '\n· Trabajadores: editar sin romper nada'

select pruebas.falla($$update trabajadores set jefe_dni = '44444444' where dni = '22222222'$$,
  'la jefa no puede depender de alguien de su equipo (círculo)');
select pruebas.falla($$update trabajadores set jefe_dni = '33333333' where dni = '33333333'$$,
  'nadie es su propio jefe');
select pruebas.falla($$update trabajadores set dni = '66666666' where dni = '44444444'$$,
  'el DNI no se cambia');
update trabajadores set puesto = 'Asistente', activo = false where dni = '44444444';
select pruebas.falla($$delete from trabajadores where dni = '44444444'$$, 'borrar está prohibido');
select pruebas.ok((select count(*) = 1 from trabajadores where dni = '44444444' and not activo), 'no se borra: se desactiva');

select pruebas.ok((select quien = 'ana@inroprin.com'
                          and cambios -> 'puesto' ->> 'despues' = 'Asistente'
                          and cambios -> 'activo' ->> 'antes' = 'true'
                          and not cambios ? 'nombre'
                     from trabajadores_cambios where dni = '44444444' order by id desc limit 1),
  'la bitácora dice quién cambió qué (y solo lo que cambió)');
select pruebas.falla($$insert into trabajadores_cambios (dni, quien, cambios) values ('44444444', 'yo', '{}')$$,
  'la bitácora no se escribe a mano');
select pruebas.falla($$update trabajadores_cambios set quien = 'otro'$$, 'ni se corrige');

\echo '\n· Trabajadores: quién ve qué'

reset role; select pruebas.como('dario@inroprin.com');
select pruebas.ok((select count(*) = 1 and min(dni) = '33333333' from trabajadores), 'dario ve solo su fila');
select pruebas.ok((select count(*) = 0 from trabajadores_cambios), 'y no ve la bitácora');
update trabajadores set puesto = 'Gerente' where dni = '33333333';
reset role;
select pruebas.ok((select puesto = '' from trabajadores where dni = '33333333'), 'ni cambia su propia fila');

select pruebas.como('carla@inroprin.com');
update personas set gestiona_personal = false where correo = 'ana@inroprin.com';
reset role; select pruebas.como('ana@inroprin.com');
select pruebas.ok((select count(*) = 0 from trabajadores), 'sin el rol, ana deja de verlos');

reset role; select pruebas.como_anonimo();
select pruebas.falla($$select count(*) from trabajadores$$, 'sin sesión no se ve nada');

reset role;
\echo '\nTrabajadores en orden\n'

\echo '\n· IRP: quién los cambia'
reset role; select pruebas.como('dario@inroprin.com');
select pruebas.ok((select count(*) >= 12 from irps), 'todos ven los IRP');
update irps set jefe_dni = '33333333' where codigo = 5;
reset role;
select pruebas.ok((select jefe_dni is null from irps where codigo = 5), 'sin el rol de personal no se cambia quién lo tiene a cargo');
select pruebas.como('carla@inroprin.com');
update irps set jefe_dni = '22222222' where codigo = 5;
select pruebas.ok((select jefe_correo = 'maria.rojas@inroprin.com' from unidades where irp = 5),
  'el área emisora del IRP toma como jefe al jefe del IRP');
update irps set jefe_dni = '33333333' where codigo = 5;
select pruebas.ok((select jefe_correo = 'dario@inroprin.com' from unidades where irp = 5),
  'y lo sigue cuando el IRP cambia de jefe');
update unidades set jefe_correo = 'jefa@inroprin.com' where irp = 5;
update irps set jefe_dni = '22222222' where codigo = 5;
select pruebas.ok((select jefe_correo = 'jefa@inroprin.com' from unidades where irp = 5),
  'pero no pisa un jefe puesto a mano');
update trabajadores set irp = 5, subarea = 'Contabilidad' where dni = '22222222';
select pruebas.ok((select i.jefe_dni = t.dni from irps i join trabajadores t on t.irp = i.codigo where i.codigo = 5),
  'administración pone el IRP y quién lo tiene a cargo');
select pruebas.ok((select cambios ? 'irp' from trabajadores_cambios where dni = '22222222' order by id desc limit 1),
  'el cambio de IRP queda en la bitácora');
select pruebas.falla($$delete from irps where codigo = 5$$, 'un IRP no se borra: se desactiva');
reset role;
\echo '\nIRP en orden\n'
