-- 1) Las cuentas @inroplas.com también entran (antes, solo @inroprin.com).
-- 2) Una caja chica puede crearse con el fondo «por definir»: lo fija después
--    Administración (Finanzas) o un superadmin. Mientras falte, la caja no
--    puede abrir reposiciones.

-- --- 1. Dominios ------------------------------------------------------------

alter table public.personas drop constraint personas_correo_check;
alter table public.personas add constraint personas_correo_check
  check (correo = lower(correo) and correo ~ '^[a-z0-9._%+-]+@inro(prin|plas)\.com$');

alter table public.superadmin_al_entrar drop constraint superadmin_al_entrar_correo_check;
alter table public.superadmin_al_entrar add constraint superadmin_al_entrar_correo_check
  check (correo = lower(btrim(correo)) and correo ~ '^[a-z0-9._%+-]+@inro(prin|plas)\.com$');

alter table public.unidades drop constraint unidades_jefe_correo_check;
alter table public.unidades add constraint unidades_jefe_correo_check
  check (jefe_correo is null or jefe_correo ~ '^[a-z0-9._%+-]+@inro(prin|plas)\.com$');
alter table public.unidades drop constraint unidades_suplente_correo_check;
alter table public.unidades add constraint unidades_suplente_correo_check
  check (suplente_correo is null or suplente_correo ~ '^[a-z0-9._%+-]+@inro(prin|plas)\.com$');

alter table public.usuarios_memo drop constraint usuarios_memo_correo_check;
alter table public.usuarios_memo add constraint usuarios_memo_correo_check
  check (correo ~ '^[a-z0-9._%+-]+@inro(prin|plas)\.com$');

-- Las dos funciones se parchan por texto: el resto de su cuerpo no cambia.
do $$
declare
  f record;
  def text;
  nuevo text;
  cambios constant text[][] := array[
    array['public.alta_de_persona()',
          $a$lower(new.email) not like '%@inroprin.com'$a$,
          $a$lower(new.email) !~ '^[a-z0-9._%+-]+@inro(prin|plas)\.com$'$a$],
    array['public.alta_de_persona()',
          $a$'InroScan es solo para cuentas @inroprin.com.'$a$,
          $a$'INROMEMOS es solo para cuentas @inroprin.com o @inroplas.com.'$a$],
    array['public.revisar_memo(uuid)',
          $a$m.destinatario_correo !~ '^[a-z0-9._%+-]+@inroprin\.com$'$a$,
          $a$m.destinatario_correo !~ '^[a-z0-9._%+-]+@inro(prin|plas)\.com$'$a$]
  ];
  i int;
begin
  for i in 1 .. array_length(cambios, 1) loop
    def := pg_get_functiondef(cambios[i][1]::regprocedure);
    if position(cambios[i][2] in def) = 0 then
      raise exception 'No se encontró el texto a cambiar en %: %', cambios[i][1], cambios[i][2];
    end if;
    execute replace(def, cambios[i][2], cambios[i][3]);
  end loop;
end $$;

-- --- 2. Fondo por definir ---------------------------------------------------

alter table public.cajas alter column monto_fondo drop not null;

do $$
declare
  def text := pg_get_functiondef('public.rendicion_al_crear()'::regprocedure);
  ancla constant text := 'new.monto := c.monto_fondo;';
begin
  if position(ancla in def) = 0 then
    raise exception 'No se encontró el texto a cambiar en rendicion_al_crear';
  end if;
  execute replace(def, ancla,
    'if c.monto_fondo is null then
      raise exception ''La caja % todavía no tiene fondo definido. Pídeselo a Finanzas.'', c.numero;
    end if;
    ' || ancla);
end $$;
