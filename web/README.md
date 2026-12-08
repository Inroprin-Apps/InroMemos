# INROMEMOS · app web

Next.js publicado como sitio estático en GitHub Pages, bajo `/InroMemos/web/`.
Supabase hace de servidor: login con Google, base de datos con permisos por
fila e imágenes. Ver `CONTEXTO.md` en la raíz del repo.

```bash
npm install
npm run dev      # http://localhost:3000/InroMemos/web/
npm run build    # exporta a out/
npm run lint
npm run format   # ordena el formato (Prettier)
npm run perf     # cuánto baja cada pantalla (después de build)
```

Al instalar (`npm install`) queda activo un paso antes de cada commit
(husky): ordena el formato de lo que cambiaste, lo revisa con el lint y
comprueba los tipos. El CI revisa lo mismo.

Esta versión de Next.js tiene cambios respecto a versiones anteriores: antes
de escribir código, leer la guía correspondiente en
`node_modules/next/dist/docs/` (ver `AGENTS.md`).
