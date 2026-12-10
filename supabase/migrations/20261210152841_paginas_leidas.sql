-- Un PDF largo se lee por tandas de páginas: acá queda hasta dónde se leyó,
-- para seguir desde ahí (en otra llamada, o al reintentar) sin repetir.
alter table public.archivos add column paginas_leidas smallint not null default 0;
alter table public.archivos add constraint archivos_paginas_leidas_check
  check (paginas_leidas >= 0 and paginas_leidas <= coalesce(paginas, 0));

-- Hasta 40 páginas en imagen (antes 8): una caja chica escaneada trae muchas.
alter table public.archivos drop constraint archivos_check;
alter table public.archivos add constraint archivos_paginas_check
  check (paginas is null or (paginas between 1 and 40 and tipo_mime = 'application/pdf'));
