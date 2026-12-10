-- Destinatario y copias con lógica:
-- 1. Quien va de destinatario principal no va también en copia (ya recibe el
--    memo): memo_al_guardar lo quita de las copias.
-- 2. revisar_memo revisa al destinatario antes de dejar enviar. Es quien da el
--    cargo dentro de INROMEMOS, así que tiene que poder entrar:
--    · error si no es un correo @inroprin.com (solo esos entran);
--    · error si su cuenta está desactivada;
--    · aviso si no está ni entre las personas ni en la base de trabajadores
--      (lo más probable: está mal escrito).
-- Las dos funciones se ajustan sobre su texto actual (como en
-- funciones_privadas): si el texto esperado no está, la migración falla.
do $$
declare
  def text;
  ancla text;
begin
  def := pg_get_functiondef('public.memo_al_guardar'::regproc);
  ancla := 'from unnest(new.copias) c where btrim(c) <> ''''';
  if position(ancla in def) = 0 then
    raise exception 'memo_al_guardar cambió: no se encontró la lista de copias.';
  end if;
  execute replace(def, ancla, ancla || ' and lower(btrim(c)) <> new.destinatario_correo');

  def := pg_get_functiondef('public.revisar_memo'::regproc);
  ancla := '  if (select e.codigo from public.empresas e where e.id = m.empresa_id) is null then';
  if position(ancla in def) = 0 then
    raise exception 'revisar_memo cambió: no se encontró dónde revisar al destinatario.';
  end if;
  execute replace(def, ancla, $nuevo$  if m.destinatario_correo <> '' then
    if m.destinatario_correo !~ '^[a-z0-9._%+-]+@inroprin\.com$' then
      return query select 'error', format('El destinatario (%s) tiene que ser un correo @inroprin.com: es quien da el cargo en INROMEMOS.', m.destinatario_correo);
    elsif exists (select 1 from public.personas p where p.correo = m.destinatario_correo and not p.activo) then
      return query select 'error', format('La cuenta de %s está desactivada en INROMEMOS: no podría dar el cargo.', m.destinatario_correo);
    elsif not exists (select 1 from public.personas p where p.correo = m.destinatario_correo)
          and not exists (select 1 from public.trabajadores w where w.correo = m.destinatario_correo and w.activo) then
      return query select 'aviso', format('No encontramos a %s entre las personas ni en la base de trabajadores: revisa que esté bien escrito.', m.destinatario_correo);
    end if;
  end if;
$nuevo$ || ancla);
end $$;

-- Los memos que ya tenían al destinatario también en copia se limpian.
update public.memos m set copias = array_remove(m.copias, m.destinatario_correo)
 where m.destinatario_correo = any (m.copias);
