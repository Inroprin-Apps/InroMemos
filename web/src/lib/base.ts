/**
 * Ruta bajo la que se publica la app.
 *
 *   · GitHub Pages: /InroMemos/web (la carpeta web/ del sitio del repositorio;
 *     en Pages la ruta distingue mayúsculas y coincide con el repositorio).
 *   · Vercel: la raíz. Ahí el proyecto define NEXT_PUBLIC_BASE_PATH="" .
 *
 * Next.js la agrega solo a los <Link>, no a imágenes ni íconos: esos la
 * llevan a mano con `ruta()`. Se define una sola vez porque next.config.ts
 * también la lee. NEXT_PUBLIC_ hace que el valor quede escrito en la app al
 * armarla: no es un secreto.
 */
export const BASE_PATH = process.env.NEXT_PUBLIC_BASE_PATH ?? "/InroMemos/web";

export const ruta = (archivo: string) => `${BASE_PATH}/${archivo.replace(/^\//, "")}`;
