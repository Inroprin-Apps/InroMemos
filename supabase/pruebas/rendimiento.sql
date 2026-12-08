-- Rendimiento con un año de uso simulado (20 000 memos; 3 000 rendiciones con
-- 30 000 comprobantes). Corre al final de correr.sh, sobre los datos de las
-- pruebas, y falla si una lectura que hace la web se vuelve lenta otra vez.
-- Medido el 8-dic-2026 en un equipo de desarrollo, antes → después de
-- 20261208…_lectura_rapida.sql:
--   panel de memos, página de 1000:   jefatura 968 ms → 14 ms · administración 459 → 22
--   lista de rendiciones:             responsable 3,8 s → 70 ms · administración 1,8 s → 106
--   solo lo que cambió (memos):       3 ms
-- Los topes son holgados (CI es más lento y varía): atrapan un permiso que
-- vuelva a revisarse fila por fila, no unos milisegundos.

\echo '\n· Rendimiento: un año simulado'

reset role;
set session_replication_role = replica;  -- carga directa, sin disparadores

insert into memos (unidad_id, empresa_id, tipo_codigo, asunto, cuerpo, destinatario_correo, emisor_id, emisor_nombre, estado,
                   requiere_pago, total, moneda, emitido_en, creado_en, actualizado_en, numero, anio, numero_visible, id_tecnico)
select u.id, u.empresa_id, m.tipo_codigo, 'Memo de carga ' || g, repeat('Texto del cuerpo. ', 60), m.destinatario_correo, m.emisor_id,
       m.emisor_nombre, (array['pendiente', 'aprobado', 'enviado', 'recibido', 'observado'])[1 + g % 5]::estado_memo, m.requiere_pago,
       100 + g % 900, 'PEN', now() - (g % 365) * interval '1 day', now() - (g % 365) * interval '1 day',
       now() - (g % 365) * interval '1 day' - interval '1 hour', 100000 + g, 2026, 'C' || g, 'CARGA|C' || g
  from generate_series(1, 20000) g
 cross join lateral (select * from memos where estado <> 'borrador' order by id limit 1) m
 cross join lateral (select * from unidades order by id offset (g % (select count(*) from unidades)) limit 1) u;

insert into rendiciones select (r).* from (
  select jsonb_populate_record(null::rendiciones, to_jsonb(b) || jsonb_build_object('id', gen_random_uuid(), 'numero_memo', 'CARGA-' || g,
           'creado_en', now() - (g % 365) * interval '1 day', 'actualizado_en', now() - (g % 365) * interval '1 day')) r
    from (select * from rendiciones where tipo = 'memo' order by creado_en limit 1) b, generate_series(1, 3000) g) x;

do $$
declare
  cols text;
  valores text;
begin
  select string_agg(quote_ident(column_name), ', '), string_agg('b.' || quote_ident(column_name), ', ')
    into cols, valores
    from information_schema.columns
   where table_schema = 'public' and table_name = 'comprobantes' and is_generated = 'NEVER'
     and column_name not in ('id', 'rendicion_id', 'archivo_id', 'client_id');
  execute format('insert into comprobantes (rendicion_id, %s) select r.id, %s
                    from (select * from comprobantes order by creado_en limit 1) b,
                         (select id from rendiciones where numero_memo like %L) r, generate_series(1, 10) g',
                 cols, valores, 'CARGA-%');
end $$;

set session_replication_role = origin;
analyze;

-- Cuánto tarda la consulta en la base (EXPLAIN ANALYZE), con los permisos de quien la hace.
create function pruebas.ms(consulta text) returns numeric language plpgsql as $$
declare
  plan json;
begin
  execute 'explain (analyze, format json) ' || consulta into plan;
  return round((plan -> 0 ->> 'Execution Time')::numeric, 1);
end $$;
grant execute on function pruebas.ms(text) to public;

create function pruebas.rapida(consulta text, tope_ms numeric, que text) returns void language plpgsql as $$
declare
  t numeric := least(pruebas.ms(consulta), pruebas.ms(consulta));  -- la mejor de dos: sin el ruido de la primera
begin
  if t > tope_ms then
    raise exception 'FALLA (lenta): % — % ms, tope % ms', que, t, tope_ms;
  end if;
  raise notice 'ok    % — % ms (tope %)', que, t, tope_ms;
end $$;
grant execute on function pruebas.rapida(text, numeric, text) to public;

\set panel 'select pdf_drive_id, id, unidad_id, empresa_id, tipo_codigo, asunto, emisor_id, emisor_nombre, destinatario_correo, copias, estado, estado_pago, total, moneda, emitido_en, creado_en, actualizado_en from memos order by creado_en desc, id limit 1000'
\set cambios 'select id, asunto, estado, actualizado_en from memos where actualizado_en > now() - interval ''2 minutes'' order by actualizado_en, id'
\set lista_rendiciones 'select r.*, (select json_agg(c) from (select total, tipo_comprobante_id, descartado, fecha, numero, proyecto_id, concepto_id, moneda, observacion from comprobantes c where c.rendicion_id = r.id) c) from rendiciones r order by creado_en desc'

select pruebas.como('jefa@inroprin.com');
select pruebas.rapida(:'panel', 300, 'panel de memos de una jefatura, página de 1000');
select pruebas.rapida(:'cambios', 50, 'solo los memos que cambiaron');
reset role; select pruebas.como('emi@inroprin.com');
select pruebas.rapida(:'panel', 300, 'panel de memos de quien emite');
reset role; select pruebas.como('carla@inroprin.com');
select pruebas.rapida(:'panel', 300, 'panel de memos de administración');
select pruebas.rapida(:'lista_rendiciones', 800, 'lista de rendiciones de administración');
select pruebas.rapida('select version_rendiciones()', 400, 'versión de las rendiciones (administración)');
reset role; select pruebas.como('dora@inroprin.com');
select pruebas.rapida(:'lista_rendiciones', 800, 'lista de rendiciones de una persona');
reset role;
