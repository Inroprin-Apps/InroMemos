-- Base de trabajadores: quién trabaja en INROPRIN, en qué área y quién es su
-- jefe. Solo los datos que la plataforma necesita (nada de direcciones,
-- fechas de nacimiento, cuentas, sueldos ni teléfonos personales).
--
-- La ven y la editan administración y quien tenga el rol de personal (RRHH).
-- Cada persona ve su propia fila. Nada se borra: se marca inactivo. Cada
-- alta o cambio queda en trabajadores_cambios con quién, cuándo y qué.

-- Quién gestiona el personal, además de administración.
alter table public.personas add column gestiona_personal boolean not null default false;

create function public.gestiona_personal() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.personas p
     where p.id = auth.uid() and p.activo and (p.es_administracion or p.gestiona_personal))
$$;

create table public.trabajadores (
  dni text primary key check (dni ~ '^[0-9A-Z]{8,12}$'),
  -- Código de planilla (EM0001, OB0001…), si lo tiene.
  codigo text check (codigo is null or codigo ~ '^[A-Z0-9-]{2,12}$'),
  -- APELLIDOS, NOMBRES, como en planilla.
  nombre text not null check (nombre = btrim(nombre) and char_length(nombre) between 3 and 120),
  -- En qué planilla está y para qué empresa trabaja (no siempre coinciden).
  empresa_planilla text check (empresa_planilla in ('INROPRIN', 'INROPLAS')),
  empresa text check (empresa in ('INROPRIN', 'INROPLAS')),
  area_id smallint references public.areas (id),
  -- Cómo venía el área en la lista original (InroMails), para revisar el cruce.
  area_origen text not null default '' check (char_length(area_origen) <= 80),
  subarea text not null default '' check (char_length(subarea) <= 80),
  puesto text not null default '' check (char_length(puesto) <= 120),
  sede text not null default '' check (char_length(sede) <= 60),
  correo text unique check (correo is null or correo ~ '^[a-z0-9._%+-]+@inro(prin|plas)\.com$'),
  jefe_dni text references public.trabajadores (dni),
  activo boolean not null default true,
  -- Lo que falta confirmar (vacío = está en orden).
  revisar text not null default '' check (char_length(revisar) <= 500),
  creado_en timestamptz not null default now(),
  actualizado_por text not null default '',
  actualizado_en timestamptz not null default now(),
  check (jefe_dni is null or jefe_dni <> dni)
);

create index trabajadores_area on public.trabajadores (area_id);
create index trabajadores_jefe on public.trabajadores (jefe_dni);

create table public.trabajadores_cambios (
  id bigint generated always as identity primary key,
  dni text not null references public.trabajadores (dni),
  cuando timestamptz not null default now(),
  quien text not null,
  -- Solo los campos que cambiaron: {"campo": {"antes": …, "despues": …}}.
  cambios jsonb not null
);

create index trabajadores_cambios_dni on public.trabajadores_cambios (dni, cuando desc);

-- Al guardar: limpia los textos, no deja cambiar el DNI, evita que alguien
-- termine siendo jefe de su propio jefe, y deja quién y cuándo.
create function public.trabajador_al_guardar() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  paso text;
  n int := 0;
begin
  if tg_op = 'UPDATE' and new.dni <> old.dni then
    raise exception 'El DNI no se cambia: si estaba mal, da de alta a la persona con el correcto y desactiva esta fila.';
  end if;
  new.nombre := upper(regexp_replace(btrim(new.nombre), '\s+', ' ', 'g'));
  new.correo := nullif(lower(btrim(coalesce(new.correo, ''))), '');
  new.puesto := btrim(new.puesto);
  new.subarea := btrim(new.subarea);
  new.sede := btrim(new.sede);
  new.revisar := btrim(new.revisar);

  -- Sube por la cadena de jefes: si vuelve a esta persona, sería un círculo.
  paso := new.jefe_dni;
  while paso is not null loop
    if paso = new.dni then
      raise exception 'Ese jefe depende (directa o indirectamente) de esta persona: quedaría un círculo.';
    end if;
    n := n + 1;
    exit when n > 50;
    select t.jefe_dni into paso from public.trabajadores t where t.dni = paso;
  end loop;

  new.actualizado_por := coalesce(public.mi_correo(), 'sistema');
  new.actualizado_en := now();
  if tg_op = 'INSERT' then
    new.creado_en := now();
  else
    new.creado_en := old.creado_en;
  end if;
  return new;
end $$;

create trigger al_guardar before insert or update on public.trabajadores
  for each row execute function public.trabajador_al_guardar();

-- Después de guardar: anota en la bitácora qué cambió.
create function public.trabajador_anotar_cambio() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  antes jsonb := case when tg_op = 'UPDATE' then to_jsonb(old) else '{}'::jsonb end;
  despues jsonb := to_jsonb(new);
  diff jsonb := '{}'::jsonb;
  k text;
begin
  for k in select jsonb_object_keys(despues) loop
    continue when k in ('creado_en', 'actualizado_por', 'actualizado_en');
    if (antes -> k) is distinct from (despues -> k) and not (tg_op = 'INSERT' and despues -> k in ('null', '""')) then
      diff := diff || jsonb_build_object(k, jsonb_build_object('antes', antes -> k, 'despues', despues -> k));
    end if;
  end loop;
  if diff <> '{}'::jsonb then
    insert into public.trabajadores_cambios (dni, quien, cambios) values (new.dni, new.actualizado_por, diff);
  end if;
  return null;
end $$;

create trigger anotar_cambio after insert or update on public.trabajadores
  for each row execute function public.trabajador_anotar_cambio();

alter table public.trabajadores enable row level security;
alter table public.trabajadores_cambios enable row level security;

create policy leer on public.trabajadores for select to authenticated
  using (public.gestiona_personal() or (correo is not null and correo = public.mi_correo()));
create policy crear on public.trabajadores for insert to authenticated
  with check (public.gestiona_personal());
create policy cambiar on public.trabajadores for update to authenticated
  using (public.gestiona_personal()) with check (public.gestiona_personal());
-- Sin política de borrar: no se borra, se desactiva.

create policy leer on public.trabajadores_cambios for select to authenticated
  using (public.gestiona_personal());
-- La bitácora la escribe solo el disparador.

revoke all on public.trabajadores, public.trabajadores_cambios from anon;
revoke insert, update, delete, truncate on public.trabajadores_cambios from authenticated;
revoke delete, truncate on public.trabajadores from authenticated;
revoke all on function public.trabajador_al_guardar(), public.trabajador_anotar_cambio() from public, anon, authenticated;
revoke execute on function public.gestiona_personal() from public, anon;
grant execute on function public.gestiona_personal() to authenticated;

-- Solo administración da o quita el rol de personal (lo cubre la política
-- "cambiar" de personas, que ya exige es_admin()).
