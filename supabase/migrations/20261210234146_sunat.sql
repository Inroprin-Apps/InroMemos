-- Lo que dice SUNAT de cada comprobante, según INROCONTA (función «verificar»):
-- {estado, mensaje, total, notas, pdf, proveedor}. Null = todavía no se
-- preguntó (o la conexión con INROCONTA no está configurada). Solo avisa: la
-- función lo reescribe cuando cambia, y la app no lo edita.
--
-- Reloj: 06:40 de Lima, todas las rendiciones abiertas, enviadas u
-- observadas, para ver la nota de crédito que llega días después.

alter table public.comprobantes
  add column sunat jsonb constraint comprobantes_sunat_objeto check (sunat is null or jsonb_typeof(sunat) = 'object');

-- Solo el sistema la escribe (como «via»): la app no puede marcar «emitida en SUNAT».
create function public.comprobante_sunat_del_sistema() returns trigger
language plpgsql set search_path = '' as $$
begin
  if auth.uid() is null then
    return new;
  end if;
  if tg_op = 'INSERT' then
    new.sunat := null;
  elsif new.sunat is distinct from old.sunat then
    raise exception 'Lo que dice SUNAT lo anota el sistema.';
  end if;
  return new;
end $$;

create trigger comprobante_sunat_del_sistema
  before insert or update of sunat on public.comprobantes
  for each row execute function public.comprobante_sunat_del_sistema();

do $$
begin
  if not exists (select 1 from pg_namespace where nspname = 'cron')
     or not exists (select 1 from pg_namespace where nspname = 'vault')
     or not exists (select 1 from pg_extension where extname = 'pg_net') then
    return;
  end if;
  perform cron.schedule('verificar-diario', '40 11 * * *',
    format($c$select net.http_post(url := %L, headers := %s, body := '{}'::jsonb, timeout_milliseconds := 300000)$c$,
           'https://vqabgnynidehfqueupki.supabase.co/functions/v1/verificar',
           $h$jsonb_build_object('Content-Type', 'application/json', 'Authorization', 'Bearer ' ||
             (select decrypted_secret from vault.decrypted_secrets where name = 'reloj_token'))$h$));
end $$;
