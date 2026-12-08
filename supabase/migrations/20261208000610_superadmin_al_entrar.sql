-- Superadmin para alguien que todavía no entró nunca: se anota su correo aquí
-- y, al primer ingreso, alta_de_persona le da superadmin y borra la anotación.
-- Solo se llena desde el panel de Supabase (sin acceso desde la app).

create table public.superadmin_al_entrar (
  correo text primary key check (correo = lower(btrim(correo)) and correo like '%@inroprin.com')
);
alter table public.superadmin_al_entrar enable row level security;
revoke all on public.superadmin_al_entrar from anon, authenticated;

create or replace function public.alta_de_persona() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  sa boolean;
begin
  if new.email is null or lower(new.email) not like '%@inroprin.com' then
    raise exception 'InroScan es solo para cuentas @inroprin.com.';
  end if;
  delete from public.superadmin_al_entrar where correo = lower(new.email) returning true into sa;
  insert into public.personas (id, correo, nombre, superadmin)
  values (
    new.id,
    lower(new.email),
    coalesce(new.raw_user_meta_data ->> 'full_name', new.raw_user_meta_data ->> 'name', ''),
    coalesce(sa, false))
  on conflict (id) do nothing;
  return new;
end $$;
