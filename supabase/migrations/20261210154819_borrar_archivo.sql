-- Borrar del todo un archivo subido por error (o que se quiere volver a
-- subir): hasta ahora solo se descartaban sus comprobantes, y la misma foto
-- no podía volver a entrar en la rendición.
--
-- Solo mientras la rendición se edita, si todavía no se archivó en Drive y
-- con todos sus comprobantes ya descartados (descartar primero es el paso de
-- «¿seguro?»). Queda en el historial quién lo borró y qué tenía.

alter table public.historial drop constraint historial_accion_check;
alter table public.historial add constraint historial_accion_check
  check (accion in ('crear', 'cambiar', 'borrar'));

create function public.borrar_archivo(p_archivo uuid) returns text[]
language plpgsql security definer set search_path = '' as $$
declare
  a public.archivos;
  estado public.estado_rendicion;
  comprobantes jsonb;
begin
  select * into a from public.archivos where id = p_archivo for update;
  if not found then
    raise exception 'No existe ese archivo.';
  end if;
  select r.estado into estado from public.rendiciones r where r.id = a.rendicion_id;
  if not privado.puede_editar(a.rendicion_id) or estado not in ('abierta', 'observada') then
    raise exception 'No puedes borrar archivos de esta rendición.';
  end if;
  if a.drive_id is not null then
    raise exception 'Ese archivo ya se guardó en Drive: no se borra.';
  end if;
  if a.estado_lectura = 'procesando' then
    raise exception 'Se está leyendo: espera a que termine para borrarlo.';
  end if;
  if exists (select 1 from public.comprobantes c where c.archivo_id = a.id and not c.descartado) then
    raise exception 'Primero descarta sus comprobantes.';
  end if;

  select coalesce(jsonb_agg(to_jsonb(c) order by c.pagina, c.creado_en), '[]') into comprobantes
    from public.comprobantes c where c.archivo_id = a.id;
  insert into public.historial (rendicion_id, tabla, fila, accion, cambios, actor)
  values (a.rendicion_id, 'archivos', a.id, 'borrar',
          to_jsonb(a) || jsonb_build_object('comprobantes', comprobantes), auth.uid());

  delete from public.comprobantes where archivo_id = a.id;
  delete from public.archivos where id = a.id;

  -- Lo que la app borra del almacenamiento: el original y, si era un PDF,
  -- las páginas en imagen que pudieran quedar.
  return array[a.ruta] || coalesce(
    (select array_agg(regexp_replace(a.ruta, '\.pdf$', '') || '.p' || i || '.jpg' order by i)
       from generate_series(1, coalesce(a.paginas, 0)) i
      where a.ruta ~ '\.pdf$'),
    '{}');
end $$;

revoke all on function public.borrar_archivo(uuid) from public, anon;
grant execute on function public.borrar_archivo(uuid) to authenticated;

-- El almacenamiento solo deja borrar lo de un archivo que ya se borró así
-- (queda su client_id en el historial): una imagen viva no se toca.
create function privado.objeto_de_archivo_borrado(nombre text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.historial h
     where h.tabla = 'archivos' and h.accion = 'borrar'
       and h.rendicion_id = public.uuid_o_nulo(split_part(nombre, '/', 1))
       and h.cambios ->> 'client_id' = substring(nombre from '^[^/]+/([0-9a-f-]{36})\.')
       and privado.puede_editar(h.rendicion_id))
$$;

grant execute on function privado.objeto_de_archivo_borrado(text) to authenticated;

create policy "comprobantes: borrar lo de un archivo borrado"
  on storage.objects for delete to authenticated
  using (bucket_id = 'comprobantes' and privado.objeto_de_archivo_borrado(name));
