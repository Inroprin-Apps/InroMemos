# INROMEMOS

La app de INROPRIN (Roland Print) para **memorandums** de todas las empresas y
áreas, y **rendiciones** de caja chica y memos de viáticos. Se captura el comprobante (foto o PDF, desde el teléfono o la
PC), se lee solo, la persona revisa lo que falte y lo envía; administración lo
valida con la imagen al lado.

Publicado en **<https://inromemos.vercel.app>** (Vercel arma cada cambio que
entra a `main`). La dirección vieja de GitHub Pages
(`inroprin-apps.github.io/InroMemos/web/`) solo redirige ahí.

> El contexto completo —decisiones con su razón, lo aprendido con documentos
> reales y lo que queda abierto— está en **[CONTEXTO.md](CONTEXTO.md)**. La
> plataforma de memos, la conexión con INROCONTA y lo que sigue, en
> **[PLAN.md](PLAN.md)**.

## Cómo está armado

| Parte | Qué hace |
|---|---|
| `web/` | La app: Next.js con exportación estática, publicada en Vercel. Instalable en el teléfono y usable sin señal. Ordenada como INROCONTA: `src/app` (pantallas), `src/modules/<tema>/{domain,application,infrastructure}` y `src/shared` (ver `web/README.md`). |
| `supabase/migrations/` | La base: tablas, permisos por fila, historial de cambios y catálogos. |
| `supabase/functions/leer/` | La lectura de cada foto o PDF, apenas se sube: primero la IA de la Mac de la empresa (Qwen), si no responde Gemini (`_ia/`). Las claves son secretos de Supabase. |
| `supabase/functions/verificar/` | Valida cada comprobante en SUNAT a través de INROCONTA (dormida hasta cargar sus secretos; ver PLAN.md §5i). |
| `supabase/functions/drive/` | La hoja y el PDF de cada rendición en Drive. |
| `supabase/functions/inroconta/` | La copia local de padrón de RUC, lista SSCO y registro de compras (SIRE) de INROCONTA (secretos `INROCONTA_URL` e `INROCONTA_TOKEN`). |
| `supabase/pruebas/` | Permisos por fila verificados contra un Postgres de verdad. |
| `sitio/` | Lo que queda en GitHub Pages: solo redirige a <https://inromemos.vercel.app>. |

## Para trabajar

```bash
cd web && npm ci
npm run dev          # http://localhost:3000/
npm run lint && npm run typecheck && npm test

supabase/pruebas/correr.sh                       # permisos por fila (Postgres 16)
cd supabase/functions && deno test --no-lock     # la lectura
```

Cada push corre el CI (`.github/workflows/ci.yml`) y Vercel arma una vista
previa; lo que entra a `main` se publica en <https://inromemos.vercel.app>.

## Seguridad

- El repositorio es público. **Nunca** van acá: la clave `service_role` de
  Supabase, la clave de Gemini o de la Mac, secretos de OAuth, tokens, ni los ejemplos
  históricos de gastos (llevan nombres de personas).
- La clave publicable de Supabase sí está en `web/src/shared/supabase/supabase.ts`: es
  pública por diseño; lo que protege los datos son los permisos por fila.
- Solo entran cuentas `@inroprin.com` (la base rechaza cualquier otra).
