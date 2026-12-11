# INROMEMOS · app web

Next.js publicado como sitio estático en Vercel: <https://inromemos.vercel.app>.
Supabase hace de servidor: login con Google, base de datos con permisos por
fila e imágenes. Ver `CONTEXTO.md` en la raíz del repo.

```bash
npm install
npm run dev      # http://localhost:3000/
npm run build    # exporta a out/
npm run lint
npm run format   # ordena el formato (Prettier)
npm run perf     # cuánto baja cada pantalla (después de build)
npm run depcruise  # que nadie cruce las carpetas (ver abajo)
```

Al instalar (`npm install`) queda activo un paso antes de cada commit
(husky): ordena el formato de lo que cambiaste, lo revisa con el lint y
comprueba los tipos. El CI revisa lo mismo.

Esta versión de Next.js tiene cambios respecto a versiones anteriores: antes
de escribir código, leer la guía correspondiente en
`node_modules/next/dist/docs/` (ver `AGENTS.md`).

## Cómo está ordenado `src/`

El mismo orden que INROCONTA, para reconocerlo de un vistazo:

```
src/app/                           las pantallas (una carpeta por ruta)
src/modules/<tema>/domain/         reglas puras: sin React, sin Supabase, sin red
src/modules/<tema>/application/    lo que coordina: estado compartido, cola, envío
src/modules/<tema>/infrastructure/ lo que habla con afuera: Supabase, Drive, IndexedDB, Excel, PDF
src/shared/                        lo común: supabase/, auth/, config/, ui/, tipos, fechas, dinero
```

Temas: `rendiciones` (comprobantes, hoja, cola sin señal), `memos`
(plataforma de memorandums), `trabajadores` y `administracion` (reportes).
Las reglas las vigila `.dependency-cruiser.cjs` (`npm run depcruise`, en el
CI). A diferencia de INROCONTA, la app es solo navegador (Supabase hace de
servidor), así que las pantallas llaman directo a `application/` o
`infrastructure/`, sin un `composition.ts` en medio.
