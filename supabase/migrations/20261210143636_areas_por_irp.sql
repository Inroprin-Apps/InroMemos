-- Las áreas emisoras salen de los IRP (la estructura oficial).
--
-- · Cada unidad dice a qué IRP pertenece (unidades.irp).
-- · Hay una unidad por IRP: se reusan las que ya calzaban y se crean las que
--   faltan; las que no son un IRP se desactivan (no se borran: sus números ya
--   emitidos siguen valiendo). «Pruebas» se queda como está.
-- · El jefe que aprueba se toma del jefe del IRP (su correo en la base de
--   trabajadores) cuando el área no tiene uno puesto a mano. Si cambia el
--   jefe del IRP, el área lo sigue, salvo que alguien haya puesto otro.

alter table public.unidades add column irp smallint references public.irps (codigo);
create unique index unidades_empresa_irp on public.unidades (empresa_id, irp) where irp is not null;

do $$
declare
  prin smallint := (select id from public.empresas where upper(nombre) = 'INROPRIN');
  plas smallint := (select id from public.empresas where upper(nombre) = 'INROPLAS');
  -- [empresa, código de la serie, IRP, código anterior que se reusa (o null)]
  r record;
begin
  if prin is null then
    return; -- base sin empresas (no debería pasar)
  end if;

  for r in
    select * from (values
      (prin, 'GERENCIA',               0,  null::text),
      (prin, 'PROYECTOS',              1,  'GESTION-PROYECTOS'),
      (prin, 'COMERCIAL',              2,  'COMERCIAL'),
      (plas, 'COMERCIAL',              3,  null),
      (prin, 'FINANZAS',               4,  'FINANZAS'),
      (plas, 'FINANZAS',               4,  'FINANZAS'),
      (prin, 'CONTABILIDAD',           5,  null),
      (prin, 'LOGISTICA',              7,  null),
      (prin, 'INNOVACION',             8,  null),
      (prin, 'OPERACIONES',            9,  null),
      (prin, 'TECNICA',                10, null),
      (prin, 'PRODUCCION',             11, null),
      (prin, 'TRANSFORMACION-DIGITAL', 15, null)
    ) as v(empresa, codigo, irp, antes)
    where empresa is not null and exists (select 1 from public.irps i where i.codigo = v.irp)
  loop
    if r.antes is not null and exists (
      select 1 from public.unidades u where u.empresa_id = r.empresa and u.codigo = r.antes and u.irp is null) then
      -- El código de la serie solo cambia si el área no tiene memos.
      update public.unidades u
         set irp = r.irp,
             nombre = (select i.nombre from public.irps i where i.codigo = r.irp),
             codigo = case when exists (select 1 from public.memos m where m.unidad_id = u.id) then u.codigo else r.codigo end,
             activo = true
       where u.empresa_id = r.empresa and u.codigo = r.antes;
    elsif not exists (select 1 from public.unidades u where u.empresa_id = r.empresa and u.codigo = r.codigo) then
      insert into public.unidades (empresa_id, codigo, nombre, irp)
      select r.empresa, r.codigo, i.nombre, r.irp from public.irps i where i.codigo = r.irp;
    else
      update public.unidades u
         set irp = r.irp, nombre = (select i.nombre from public.irps i where i.codigo = r.irp), activo = true
       where u.empresa_id = r.empresa and u.codigo = r.codigo;
    end if;
  end loop;

  -- Lo que no es un IRP (ni las pruebas) deja de ofrecerse.
  update public.unidades set activo = false where irp is null and codigo <> 'PRUEBAS';
end $$;

-- El correo del jefe de un IRP, si sirve para aprobar.
create function privado.correo_jefe_irp(p_irp smallint) returns text
language sql stable security definer set search_path = '' as $$
  select t.correo
    from public.irps i
    join public.trabajadores t on t.dni = i.jefe_dni
   where i.codigo = p_irp and t.activo
     and t.correo ~ '^[a-z0-9._%+-]+@inro(prin|plas)\.com$'
$$;
revoke all on function privado.correo_jefe_irp(smallint) from public, anon, authenticated;

update public.unidades u set jefe_correo = privado.correo_jefe_irp(u.irp)
 where u.irp is not null and u.jefe_correo is null;

-- Si cambia el jefe de un IRP, sus áreas lo siguen (las que tenían al
-- anterior o ninguno; las que tienen otro puesto a mano no se tocan).
create function privado.irp_cambia_jefe() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  antes text := (select t.correo from public.trabajadores t where t.dni = old.jefe_dni);
  ahora text := privado.correo_jefe_irp(new.codigo);
begin
  update public.unidades u set jefe_correo = ahora
   where u.irp = new.codigo
     and (u.jefe_correo is null or u.jefe_correo = antes);
  return new;
end $$;
revoke all on function privado.irp_cambia_jefe() from public, anon, authenticated;

create trigger cambia_jefe after update of jefe_dni on public.irps
  for each row when (old.jefe_dni is distinct from new.jefe_dni)
  execute function privado.irp_cambia_jefe();
