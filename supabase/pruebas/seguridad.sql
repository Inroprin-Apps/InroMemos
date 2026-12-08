-- Lo que la API muestra: las funciones de ayuda de los permisos viven en
-- «privado» (la API no lo publica) y nada las llama ya por public.<nombre>(.
\set QUIET on
\echo '\nSeguridad de la API\n'

create temp table ayudas as select unnest(array[
  'es_admin', 'es_aprobador', 'es_beneficiario', 'es_miembro', 'es_superadmin',
  'es_tesoreria', 'es_verificador', 'gestiona_personal', 'mi_correo', 'persona_activa',
  'puede_editar', 'puede_editar_memo', 'puede_ver', 'puede_ver_detalle_memo',
  'puede_ver_memo', 'puede_ver_memo_id', 'suplantador', 'unidades_donde_emito',
  'unidades_interarea', 'unidades_que_apruebo', 've_interarea', 've_kpis',
  've_kpis_de_jefe', 'memos_donde_cobro', 'memo_para_tesoreria']) as nombre;

select pruebas.ok(not exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
                              where n.nspname = 'public' and p.proname in (select nombre from ayudas)),
  'ninguna función de ayuda queda en public (la API no las ofrece)');
select pruebas.ok((select count(distinct p.proname) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
                   where n.nspname = 'privado' and p.proname in (select nombre from ayudas)) = (select count(*) from ayudas),
  'todas están en privado');
select pruebas.ok(not exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
                              where n.nspname in ('public', 'privado')
                                and p.prosrc ~ ('public\.(' || (select string_agg(nombre, '|') from ayudas) || ')\(')),
  'ninguna función las llama por public.<nombre>( (se escriben privado.<nombre>()');
select pruebas.ok(not exists (select 1 from pg_namespace where nspname = 'privado' and (has_schema_privilege('authenticated', oid, 'CREATE') or has_schema_privilege('anon', oid, 'CREATE'))),
  'nadie de afuera crea cosas en privado');
select pruebas.ok((select bool_and(n = 1) from (select count(*) as n from pg_policies
                   where schemaname = 'public' and cmd = 'SELECT' and roles = '{authenticated}'
                     and tablename in ('memos', 'lineas_pago', 'memo_eventos', 'avisos') group by tablename) x),
  'memos, líneas, eventos y avisos tienen una sola regla de lectura');

select pruebas.como('emi@inroprin.com');
select pruebas.ok(privado.es_admin() = false, 'las reglas por fila las siguen usando con sesión');
reset role;
