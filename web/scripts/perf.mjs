// npm run perf — cuánto baja cada pantalla al abrirse (como `pnpm perf` de INROCONTA).
//
// INROMEMOS es un sitio estático: no hay servidor propio que medir. Lo que hace
// esperar a quien abre una pantalla es (1) el código que baja el navegador y
// (2) las consultas a Supabase. Las consultas las mide el CI con datos grandes
// (supabase/pruebas/rendimiento.sql); esto mide lo primero, leyendo el sitio ya
// armado en out/: para cada pantalla, el JS y el CSS que pide su HTML, en bytes
// y comprimido (gzip, lo que de verdad viaja). El código compartido lo baja una
// vez y queda en caché; la columna «propio» es lo que cada pantalla suma encima.
//
//   npm run build && npm run perf          la tabla
//   npm run perf -- --tope                 además falla si una pantalla pasa el tope (lo usa el CI)
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { gzipSync } from "node:zlib";

const OUT = new URL("../out/", import.meta.url).pathname;
// Lo máximo que puede bajar una pantalla (JS + CSS, gzip). Hoy la más pesada
// anda por debajo; si una pasa, algo grande entró sin querer (una librería
// entera, un archivo de datos) y vale la pena mirarlo antes de publicar.
const TOPE_KB = 400;

if (!existsSync(OUT)) {
  console.error("No hay out/: primero npm run build.");
  process.exit(1);
}

const paginas = [];
const buscar = (dir) => {
  for (const nombre of readdirSync(dir)) {
    const ruta = join(dir, nombre);
    if (nombre === "_next") continue;
    if (statSync(ruta).isDirectory()) buscar(ruta);
    else if (nombre === "index.html") paginas.push(ruta);
  }
};
buscar(OUT);

const cache = new Map();
const pesar = (archivo) => {
  if (!cache.has(archivo)) {
    const datos = readFileSync(archivo);
    cache.set(archivo, { bytes: datos.length, gzip: gzipSync(datos).length });
  }
  return cache.get(archivo);
};

// Los recursos que pide el HTML: scripts y hojas de estilo bajo /_next/ (con o sin la ruta base).
const recursos = (html) => {
  const vistos = new Set();
  for (const m of html.matchAll(/<(?:script|link)\b[^>]*?(?:src|href)="([^"]*\/_next\/[^"]+\.(?:js|css))"/g)) {
    vistos.add(join(OUT, m[1].slice(m[1].indexOf("/_next/"))));
  }
  return [...vistos].filter(existsSync);
};

const filas = paginas.map((p) => {
  const archivos = recursos(readFileSync(p, "utf8"));
  const ruta = "/" + relative(OUT, p).replace(/index\.html$/, "");
  return { ruta, archivos };
});

// Compartido: lo que piden todas las pantallas.
const compartido = new Set(filas[0]?.archivos ?? []);
for (const f of filas) for (const a of [...compartido]) if (!f.archivos.includes(a)) compartido.delete(a);

const kb = (n) => `${(n / 1024).toFixed(0)} KB`;
const suma = (archivos) => archivos.reduce((t, a) => ({ bytes: t.bytes + pesar(a).bytes, gzip: t.gzip + pesar(a).gzip }), { bytes: 0, gzip: 0 });

const base = suma([...compartido]);
console.log(`Compartido por todas: ${kb(base.bytes)} · gzip ${kb(base.gzip)} (${compartido.size} archivos)\n`);
console.log(`${"pantalla".padEnd(26)} ${"total".padStart(8)} ${"gzip".padStart(8)} ${"propio gzip".padStart(12)}`);

let pasan = [];
for (const f of filas.sort((a, b) => a.ruta.localeCompare(b.ruta))) {
  const total = suma(f.archivos);
  const propio = suma(f.archivos.filter((a) => !compartido.has(a)));
  if (total.gzip > TOPE_KB * 1024) pasan.push(f.ruta);
  console.log(`${f.ruta.padEnd(26)} ${kb(total.bytes).padStart(8)} ${kb(total.gzip).padStart(8)} ${kb(propio.gzip).padStart(12)}`);
}

console.log(`\nTope por pantalla: ${TOPE_KB} KB gzip.`);
if (pasan.length) {
  console.log(`Pasan el tope: ${pasan.join(", ")}`);
  if (process.argv.includes("--tope")) process.exit(1);
}
