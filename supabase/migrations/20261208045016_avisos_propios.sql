-- Campana de avisos (8-dic-2026). Cada persona ve, dentro de la plataforma,
-- los avisos que le llegan por correo (por aprobar, observado, recibido,
-- recordatorios…): solo los que la tienen en «para» o en copia.
-- Administración sigue viéndolos todos (política «leer»).

create policy mios on public.avisos for select to authenticated
  using ((select public.mi_correo()) = any (para) or (select public.mi_correo()) = any (copia));
