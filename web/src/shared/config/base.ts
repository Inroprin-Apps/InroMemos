/**
 * Ruta bajo la que se publica la app. En Vercel (https://inromemos.vercel.app)
 * es la raíz; NEXT_PUBLIC_BASE_PATH solo hace falta para publicarla en una
 * subcarpeta.
 *
 * Next.js la agrega solo a los <Link>, no a imágenes ni íconos: esos la
 * llevan a mano con `ruta()`. Se define una sola vez porque next.config.ts
 * también la lee y se la pasa a la app como NEXT_PUBLIC_BASE_PATH (queda
 * escrita en el código del navegador al armar: no es un secreto).
 */
export const BASE_PATH = process.env.NEXT_PUBLIC_BASE_PATH ?? "";

export const ruta = (archivo: string) => `${BASE_PATH}/${archivo.replace(/^\//, "")}`;
