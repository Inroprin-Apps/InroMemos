/**
 * Ruta bajo la que se publica la app.
 *
 *   · GitHub Pages: /InroMemos/web (la carpeta web/ del sitio del repositorio;
 *     en Pages la ruta distingue mayúsculas y coincide con el repositorio).
 *   · Vercel: la raíz. Vercel define VERCEL=1 al armar.
 *
 * Next.js la agrega solo a los <Link>, no a imágenes ni íconos: esos la
 * llevan a mano con `ruta()`. Se define una sola vez porque next.config.ts
 * también la lee y se la pasa a la app como NEXT_PUBLIC_BASE_PATH (queda
 * escrita en el código del navegador al armar: no es un secreto).
 */
export const BASE_PATH = process.env.NEXT_PUBLIC_BASE_PATH ?? (process.env.VERCEL ? "" : "/InroMemos/web");

export const ruta = (archivo: string) => `${BASE_PATH}/${archivo.replace(/^\//, "")}`;
