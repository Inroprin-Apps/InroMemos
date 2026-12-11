import type { NextConfig } from "next";
import { BASE_PATH } from "./src/shared/config/base";

// Sitio estático (GitHub Pages o Vercel): Supabase hace de
// servidor, así que no hay código propio corriendo en ningún lado.
//
// Por eso NO van cacheComponents ni partialPrefetching, que trae el
// generador: ambos necesitan un servidor Node.js en ejecución.
const nextConfig: NextConfig = {
  output: "export",
  basePath: BASE_PATH,
  // La misma ruta en el código del navegador, que no ve VERCEL.
  env: { NEXT_PUBLIC_BASE_PATH: BASE_PATH },
  // GitHub Pages sirve carpeta/index.html, no carpeta.html.
  trailingSlash: true,
  // La optimización de imágenes por defecto necesita servidor.
  images: { unoptimized: true },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
