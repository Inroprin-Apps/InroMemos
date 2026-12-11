/**
 * Guardián de las carpetas de la app, con el mismo orden que INROCONTA: cada
 * dependencia apunta hacia adentro y cada tema (módulo) guarda sus interiores.
 * `npm run depcruise`; corre en el CI.
 *
 *   src/app                              las pantallas (Next.js)
 *   src/modules/<tema>/domain            reglas puras: sin React, sin Supabase, sin red
 *   src/modules/<tema>/application       lo que coordina: estado compartido, cola, envío
 *   src/modules/<tema>/infrastructure    lo que habla con afuera: Supabase, Drive, IndexedDB, Excel, PDF
 *   src/shared                           lo común: cliente de Supabase, sesión, errores, tipos, piezas de UI
 *
 * Diferencia con INROCONTA: esta app es solo navegador (Supabase hace de
 * servidor), así que las pantallas llaman directo a application/ o
 * infrastructure/ sin un composition.ts en medio. Los tipos (`import type`)
 * pueden cruzar: no traen código.
 */
module.exports = {
  forbidden: [
    {
      name: "domain-puro",
      comment: "domain/ es puro: no importa application, infrastructure, pantallas, React, Next ni Supabase.",
      severity: "error",
      from: { path: "^src/modules/[^/]+/domain" },
      to: {
        path: [
          "node_modules/(next|react|react-dom|@supabase|exceljs|pdfjs-dist)",
          "^src/modules/[^/]+/(application|infrastructure)",
          "^src/app",
          "^src/shared/(auth|supabase|ui)",
        ],
        dependencyTypesNot: ["type-only"],
      },
    },
    {
      name: "temas-aislados",
      comment: "Un tema no usa la infraestructura de otro: lo común va en src/shared.",
      severity: "error",
      from: { path: "^src/modules/([^/]+)/" },
      to: { path: "^src/modules/(?!$1/)[^/]+/infrastructure", dependencyTypesNot: ["type-only"] },
    },
    {
      name: "shared-no-conoce-temas",
      comment: "src/shared no sabe de temas ni de pantallas.",
      severity: "error",
      from: { path: "^src/shared" },
      to: { path: ["^src/modules", "^src/app"], dependencyTypesNot: ["type-only"] },
    },
    {
      name: "modulos-sin-pantallas",
      comment: "Los módulos no importan pantallas.",
      severity: "error",
      from: { path: "^src/modules" },
      to: { path: "^src/app" },
    },
    {
      name: "sin-ciclos",
      comment: "Sin dependencias circulares (las de solo tipos no cuentan: no traen código).",
      severity: "error",
      from: {},
      to: { circular: true, viaOnly: { dependencyTypesNot: ["type-only"] } },
    },
  ],
  options: {
    doNotFollow: { path: "node_modules" },
    tsConfig: { fileName: "tsconfig.json" },
    tsPreCompilationDeps: true,
    exclude: { path: "\\.test\\.ts$" },
    enhancedResolveOptions: { extensions: [".ts", ".tsx", ".js", ".mjs"] },
  },
};
