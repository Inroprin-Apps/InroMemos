"use client";

/**
 * Las páginas de un PDF como imágenes JPEG, para que la IA de la oficina (que
 * solo recibe imágenes) pueda leerlo. Corre en el navegador al subir.
 *
 * Nunca impide la subida: si el PDF no se puede dibujar (dañado, con clave,
 * demasiadas páginas, navegador antiguo), devuelve null y el PDF se lee entero
 * con Gemini, como antes.
 */

/** Más páginas que esto ya no es un comprobante: el PDF va entero a Gemini. */
export const MAX_PAGINAS = 40;
/** Lado mayor de cada página: el mismo que una foto subida. */
const LADO = 2000;
/** Lado menor mínimo: un ticket largo y angosto no debe quedar ilegible. */
const LADO_MENOR_MINIMO = 900;
/** Lado mayor máximo cuando se agranda por el lado menor. */
const LADO_TOPE = 3200;

/** Cuánto agrandar o achicar una página de ancho × alto (en puntos del PDF). */
export function escalaDePagina(ancho: number, alto: number): number {
  const mayor = Math.max(ancho, alto);
  const menor = Math.min(ancho, alto);
  let escala = LADO / mayor;
  if (menor * escala < LADO_MENOR_MINIMO) escala = Math.min(LADO_MENOR_MINIMO / menor, LADO_TOPE / mayor);
  return escala;
}

type Pdfjs = typeof import("pdfjs-dist/legacy/build/pdf.mjs");
let cargado: Promise<Pdfjs> | null = null;

/** pdf.js pesa: se descarga solo la primera vez que alguien sube un PDF. */
function pdfjs(): Promise<Pdfjs> {
  cargado ??= import("pdfjs-dist/legacy/build/pdf.mjs").then((m) => {
    m.GlobalWorkerOptions.workerPort = new Worker(new URL("pdfjs-dist/legacy/build/pdf.worker.min.mjs", import.meta.url), { type: "module" });
    return m;
  });
  return cargado;
}

export async function paginasDePdf(pdf: Blob): Promise<Blob[] | null> {
  try {
    const { getDocument } = await pdfjs();
    const tarea = getDocument({ data: new Uint8Array(await pdf.arrayBuffer()) });
    const doc = await tarea.promise;
    try {
      if (doc.numPages < 1 || doc.numPages > MAX_PAGINAS) return null;
      const imagenes: Blob[] = [];
      for (let n = 1; n <= doc.numPages; n++) {
        const pagina = await doc.getPage(n);
        const base = pagina.getViewport({ scale: 1 });
        const vista = pagina.getViewport({ scale: escalaDePagina(base.width, base.height) });
        const lienzo = document.createElement("canvas");
        lienzo.width = Math.ceil(vista.width);
        lienzo.height = Math.ceil(vista.height);
        const ctx = lienzo.getContext("2d");
        if (!ctx) return null;
        // Fondo blanco: un PDF sin fondo saldría negro en JPEG.
        ctx.fillStyle = "#ffffff";
        ctx.fillRect(0, 0, lienzo.width, lienzo.height);
        await pagina.render({ canvas: lienzo, canvasContext: ctx, viewport: vista }).promise;
        pagina.cleanup();
        const jpg = await new Promise<Blob | null>((ok) => lienzo.toBlob(ok, "image/jpeg", 0.88));
        lienzo.width = lienzo.height = 0; // libera memoria en el teléfono
        if (!jpg) return null;
        imagenes.push(jpg);
      }
      return imagenes;
    } finally {
      await tarea.destroy();
    }
  } catch (e) {
    console.warn("No se pudieron sacar las páginas del PDF; se leerá entero.", e);
    return null;
  }
}

/** Dónde van las páginas: junto al PDF («<id>.p1.jpg»…). La función «leer» usa la misma regla. */
export function rutasDePaginas(rutaPdf: string, cuantas: number): string[] {
  const base = rutaPdf.replace(/\.pdf$/i, "");
  return Array.from({ length: cuantas }, (_, i) => `${base}.p${i + 1}.jpg`);
}
