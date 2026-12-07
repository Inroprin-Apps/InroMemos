-- Los IRP: la estructura oficial de la empresa (IRP 00 Gerencia general,
-- IRP 01 Proyectos…). Cada trabajador pertenece a un IRP y, dentro, a una
-- subárea; cada IRP tiene quien lo tiene a cargo (que puede estar en otro
-- IRP: varias gerencias generales tienen un IRP a su cargo).
--
-- El catálogo «areas» sigue siendo el de las rendiciones; los IRP ordenan
-- la base de trabajadores.

create table public.irps (
  codigo smallint primary key check (codigo between 0 and 99),
  nombre text not null check (nombre = btrim(nombre) and nombre <> ''),
  jefe_dni text references public.trabajadores (dni),
  activo boolean not null default true
);

insert into public.irps (codigo, nombre) values
  (0, 'Gerencia general'),
  (1, 'Proyectos'),
  (2, 'Comercial Inroprin'),
  (3, 'Comercial Inroplas'),
  (4, 'Finanzas y gestión corporativa'),
  (5, 'Contabilidad'),
  (7, 'Logística'),
  (8, 'Innovación, diseño y pedagogía'),
  (9, 'Operaciones'),
  (10, 'Técnica e instalaciones'),
  (11, 'Producción y mantenimiento'),
  (15, 'Transformación digital');

alter table public.trabajadores add column irp smallint references public.irps (codigo);
create index trabajadores_irp on public.trabajadores (irp, subarea);

alter table public.irps enable row level security;
create policy leer on public.irps for select to authenticated using (public.persona_activa());
create policy crear on public.irps for insert to authenticated with check (public.gestiona_personal());
create policy cambiar on public.irps for update to authenticated
  using (public.gestiona_personal()) with check (public.gestiona_personal());
revoke all on public.irps from anon;
revoke delete, truncate on public.irps from authenticated;
