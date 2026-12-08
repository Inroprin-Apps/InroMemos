-- Errores de la app web: cuando una pantalla falla, el navegador deja acá
-- qué pasó y dónde, para verlo en Configuración → Salud del sistema en vez
-- de enterarse cuando alguien avisa. Solo se escribe con sesión, cada quien
-- a su nombre; solo administración lo lee. Nadie lo cambia ni lo borra.
create table public.errores_web (
  id bigint generated always as identity primary key,
  en timestamptz not null default now(),
  persona_id uuid default auth.uid() references public.personas (id) on delete set null,
  -- Dónde: la pantalla (ruta) y cómo se atrapó.
  pantalla text not null check (char_length(pantalla) between 1 and 300),
  origen text not null check (origen in ('pantalla', 'global', 'ventana', 'promesa')),
  mensaje text not null check (char_length(mensaje) between 1 and 1000),
  pila text check (char_length(pila) <= 4000),
  navegador text check (char_length(navegador) <= 400)
);

create index errores_web_en on public.errores_web (en);
create index errores_web_persona on public.errores_web (persona_id, en);

-- Quien escribe es quien tiene la sesión, con la hora de la base. Para que un
-- error que se repite en bucle no llene la tabla: hasta 30 por persona y
-- hora (los demás se descartan sin fallar). Y lo de más de 90 días se va.
create function public.error_web_al_crear() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  new.persona_id := auth.uid();
  new.en := now();
  if (select count(*) from public.errores_web e
       where e.persona_id = new.persona_id and e.en > now() - interval '1 hour') >= 30 then
    return null;
  end if;
  delete from public.errores_web e where e.en < now() - interval '90 days';
  return new;
end $$;
revoke execute on function public.error_web_al_crear() from public, anon, authenticated;

create trigger error_web_al_crear
  before insert on public.errores_web
  for each row execute function public.error_web_al_crear();

alter table public.errores_web enable row level security;
create policy crear on public.errores_web for insert to authenticated
  with check (persona_id = (select auth.uid()));
create policy leer on public.errores_web for select to authenticated
  using ((select public.es_admin()));
revoke all on public.errores_web from anon, authenticated;
grant select, insert on public.errores_web to authenticated;
