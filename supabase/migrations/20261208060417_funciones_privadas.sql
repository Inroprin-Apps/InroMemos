-- Las funciones de ayuda de los permisos (es_admin, puede_ver_memo, …) salen
-- de la API: las usan las reglas por fila y otras funciones de la base, pero
-- nadie tiene por qué llamarlas desde afuera (/rest/v1/rpc/…). Van al esquema
-- «privado», que la API no publica. Aviso del asesor de Supabase
-- «authenticated_security_definer_function_executable».
--
-- Las reglas por fila (también las de storage) apuntan a la función misma, no
-- a su nombre: siguen andando solas. El texto de las funciones que las llaman
-- sí dice public.<nombre>(: se reescribe abajo con privado.<nombre>(.
-- Desde ahora, en migraciones nuevas: privado.es_admin(), no public.es_admin().
--
-- Quedan en public las que la app llama (acciones como aprobar_memo, y
-- mi_dni, mi_suplantacion, kpis_*, version_rendiciones…): esas revisan los
-- permisos por dentro y son la API.

create schema if not exists privado;
revoke all on schema privado from public;
grant usage on schema privado to anon, authenticated, service_role;

do $$
declare
  ayudas text[] := array[
    'es_admin', 'es_aprobador', 'es_beneficiario', 'es_miembro', 'es_superadmin',
    'es_tesoreria', 'es_verificador', 'gestiona_personal', 'mi_correo', 'persona_activa',
    'puede_editar', 'puede_editar_memo', 'puede_ver', 'puede_ver_detalle_memo',
    'puede_ver_memo', 'puede_ver_memo_id', 'suplantador', 'unidades_donde_emito',
    'unidades_interarea', 'unidades_que_apruebo', 've_interarea', 've_kpis',
    've_kpis_de_jefe', 'memos_donde_cobro', 'memo_para_tesoreria'];
  patron text := 'public\.(' || array_to_string(ayudas, '|') || ')\(';
  f record;
begin
  -- 1. Mudar las funciones (conservan dueño, permisos y lo que las usa por OID).
  for f in
    select p.oid::regprocedure as firma from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname = any (ayudas)
  loop
    execute format('alter function %s set schema privado', f.firma);
  end loop;

  -- 2. Reescribir el texto de las funciones que las llaman por nombre.
  for f in
    select p.oid from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname in ('public', 'privado') and p.prokind = 'f' and p.prosrc ~ patron
  loop
    execute regexp_replace(pg_get_functiondef(f.oid), patron, 'privado.\1(', 'g');
  end loop;
end $$;

-- Una sola regla de lectura por tabla (aviso «multiple_permissive_policies»):
-- varias reglas permisivas se evalúan todas; unidas con «o» es lo mismo, con
-- una sola pasada. Se arman desde las que había, así que piden exactamente lo
-- mismo.
do $$
declare
  t record;
  junta text;
  regla name;
begin
  for t in
    select tablename, array_agg(policyname order by policyname) as reglas from pg_policies
    where schemaname = 'public' and cmd = 'SELECT' and roles = '{authenticated}'
      and tablename in ('memos', 'lineas_pago', 'memo_eventos', 'avisos')
    group by tablename having count(*) > 1
  loop
    select string_agg('(' || qual || ')', ' or ' order by policyname) into junta
      from pg_policies where schemaname = 'public' and tablename = t.tablename and policyname = any (t.reglas);
    foreach regla in array t.reglas loop
      execute format('drop policy %I on public.%I', regla, t.tablename);
    end loop;
    execute format('create policy leer on public.%I for select to authenticated using (%s)', t.tablename, junta);
  end loop;
end $$;

-- valoraciones: auth.uid() y las ayudas se piden una vez por consulta, no por
-- fila (aviso «auth_rls_initplan»), como las demás tablas desde lectura_rapida.
drop policy crear on public.valoraciones;
drop policy leer on public.valoraciones;
create policy crear on public.valoraciones for insert to authenticated
  with check (persona_id = (select auth.uid()) and (select privado.persona_activa()));
create policy leer on public.valoraciones for select to authenticated
  using (persona_id = (select auth.uid()) or (select privado.es_admin()));
