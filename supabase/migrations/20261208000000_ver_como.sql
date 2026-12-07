-- «Ver como…»: quien es superadmin entra a la plataforma como otra persona
-- para probar lo que esa persona ve y puede hacer, con sus permisos reales.
--
-- Cómo funciona: la función «ver-como» (con la llave de servicio) comprueba
-- que quien la llama es superadmin, anota la suplantación y entrega un enlace
-- de un solo uso para abrir una sesión de la otra persona en ESE navegador.
-- La sesión nueva se ata a la suplantación (reclamar_suplantacion), y desde
-- ahí cada bitácora anota «suplantado_por»: lo que se hizo como Ana queda
-- como «Ana, hecho por Tomás».
--
-- Nadie se vuelve superadmin desde la app: solo con SQL directo en la base.

alter table public.personas add column superadmin boolean not null default false;

create function public.personas_sin_autoascenso() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.superadmin is distinct from old.superadmin and current_user in ('authenticated', 'anon') then
    raise exception 'El rol de superadmin no se da ni se quita desde la plataforma.';
  end if;
  return new;
end $$;

create trigger sin_autoascenso before update on public.personas
  for each row execute function public.personas_sin_autoascenso();

create function public.es_superadmin() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.personas p where p.id = auth.uid() and p.activo and p.superadmin)
$$;

create table public.suplantaciones (
  id uuid primary key default gen_random_uuid(),
  real_id uuid not null references public.personas (id),
  real_correo text not null,
  como_id uuid not null references public.personas (id),
  como_correo text not null,
  creada_en timestamptz not null default now(),
  -- Pasado este momento la pantalla cierra la sesión prestada sola.
  hasta timestamptz not null default now() + interval '2 hours',
  -- La sesión de Supabase (session_id del JWT) que quedó atada.
  sesion text unique,
  terminada_en timestamptz,
  check (real_id <> como_id)
);

create index suplantaciones_real on public.suplantaciones (real_id, creada_en desc);

alter table public.suplantaciones enable row level security;
-- La ve quien es superadmin (todas: entre ustedes se auditan).
create policy leer on public.suplantaciones for select to authenticated using (public.es_superadmin());
revoke insert, update, delete, truncate on public.suplantaciones from anon, authenticated;
revoke all on public.suplantaciones from anon;

-- Si ESTA sesión es una suplantación vigente, el correo de quien la hace.
create function public.suplantador() returns text
language sql stable security definer set search_path = '' as $$
  select s.real_correo from public.suplantaciones s
   where s.sesion = auth.jwt() ->> 'session_id' and s.terminada_en is null
   limit 1
$$;

-- La sesión recién abierta con el enlace se ata a su suplantación. Solo la
-- persona suplantada (es decir, esa sesión nueva), una vez, en los primeros
-- dos minutos y con el id que solo conoce quien la pidió.
create function public.reclamar_suplantacion(sid uuid) returns timestamptz
language plpgsql security definer set search_path = '' as $$
declare
  s public.suplantaciones;
  mi_sesion text := auth.jwt() ->> 'session_id';
begin
  select * into s from public.suplantaciones where id = sid for update;
  if s.id is null or s.como_id is distinct from auth.uid() or s.sesion is not null
     or s.terminada_en is not null or s.creada_en < now() - interval '2 minutes' or mi_sesion is null then
    raise exception 'Esta suplantación no es válida o ya se usó.';
  end if;
  update public.suplantaciones set sesion = mi_sesion where id = sid;
  return s.hasta;
end $$;

-- Para la franja de arriba: ¿esta sesión es prestada? ¿de quién y hasta cuándo?
create function public.mi_suplantacion() returns table (real_correo text, real_nombre text, hasta timestamptz)
language sql stable security definer set search_path = '' as $$
  select s.real_correo, coalesce(nullif(p.nombre, ''), s.real_correo), s.hasta
    from public.suplantaciones s join public.personas p on p.id = s.real_id
   where s.sesion = auth.jwt() ->> 'session_id' and s.terminada_en is null
$$;

create function public.terminar_suplantacion() returns void
language sql security definer set search_path = '' as $$
  update public.suplantaciones set terminada_en = now()
   where sesion = auth.jwt() ->> 'session_id' and terminada_en is null
$$;

-- A quién puede suplantar un superadmin: a cualquiera con cuenta, menos a sí
-- mismo y a otro superadmin.
create function public.personas_para_ver_como()
returns table (id uuid, correo text, nombre text, area text, es_administracion boolean, activo boolean)
language sql stable security definer set search_path = '' as $$
  select p.id, p.correo, p.nombre, coalesce(a.nombre, ''), p.es_administracion, p.activo
    from public.personas p left join public.areas a on a.id = p.area_id
   where public.es_superadmin() and p.id <> auth.uid() and not p.superadmin
   order by p.nombre, p.correo
$$;

-- Las bitácoras anotan si lo hizo alguien suplantando.
alter table public.historial add column suplantado_por text default public.suplantador();
alter table public.memo_eventos add column suplantado_por text default public.suplantador();
alter table public.trabajadores_cambios add column suplantado_por text default public.suplantador();

revoke all on function public.personas_sin_autoascenso() from public, anon, authenticated;
revoke all on function public.es_superadmin(), public.suplantador(), public.reclamar_suplantacion(uuid),
  public.mi_suplantacion(), public.terminar_suplantacion(), public.personas_para_ver_como() from public, anon;
grant execute on function public.es_superadmin(), public.suplantador(), public.reclamar_suplantacion(uuid),
  public.mi_suplantacion(), public.terminar_suplantacion(), public.personas_para_ver_como() to authenticated;
