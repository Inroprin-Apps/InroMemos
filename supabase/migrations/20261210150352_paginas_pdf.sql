-- Un PDF subido puede traer sus páginas en imagen (hasta 8), guardadas junto
-- a él como «<id>.p1.jpg», «<id>.p2.jpg»… Las arma el navegador al subir y
-- sirven para que la IA de la oficina (que solo recibe imágenes) lo lea.
-- La función «leer» las borra cuando termina de leer.
alter table public.archivos add column paginas smallint
  check (paginas is null or (paginas between 1 and 8 and tipo_mime = 'application/pdf'));
