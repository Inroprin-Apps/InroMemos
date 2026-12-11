"use client";

import type { Herencia } from "../domain/comprobante";
import { FallaDeBase } from "../../../shared/supabase/errores-de-base";
import { paginasDePdf, rutasDePaginas } from "./paginas-pdf";
import { supabase } from "../../../shared/supabase/supabase";

/**
 * De una foto o un PDF a una fila leída: se achica, se sube a Supabase, se
 * anota y se pide su lectura. La lectura corre en el servidor (función
 * «leer»), no en el teléfono.
 */

/** Lado mayor de una foto subida. Más no lee mejor y pesa el triple. */
export const LADO_MAXIMO = 2000;
/** El límite del bucket «comprobantes». */
export const PESO_MAXIMO = 10 * 1024 * 1024;

export function medidaReducida(ancho: number, alto: number, max = LADO_MAXIMO) {
  const f = Math.min(1, max / Math.max(ancho, alto));
  return { ancho: Math.round(ancho * f), alto: Math.round(alto * f) };
}

export const esPdf = (f: { type: string; name: string }) => f.type === "application/pdf" || /\.pdf$/i.test(f.name);

export type Preparado = { blob: Blob; mime: string; ext: string };

/** Las fotos se achican y pasan a JPEG; los PDF van tal cual. */
export async function preparar(f: File): Promise<Preparado> {
  if (esPdf(f)) {
    if (f.size > PESO_MAXIMO) throw new Error("El PDF pesa más de 10 MB. Divídelo o escanéalo con menos resolución.");
    return { blob: f, mime: "application/pdf", ext: "pdf" };
  }
  let img: ImageBitmap;
  try {
    // Respeta la orientación de la foto (EXIF): una foto de costado se lee mal.
    img = await createImageBitmap(f);
  } catch {
    throw new Error("No se reconoce esa imagen. Usa una foto (JPG o PNG) o un PDF.");
  }
  const { ancho, alto } = medidaReducida(img.width, img.height);
  const lienzo = document.createElement("canvas");
  lienzo.width = ancho;
  lienzo.height = alto;
  lienzo.getContext("2d")!.drawImage(img, 0, 0, ancho, alto);
  img.close();
  const blob = await new Promise<Blob | null>((ok) => lienzo.toBlob(ok, "image/jpeg", 0.85));
  if (!blob) throw new Error("No se pudo preparar la imagen.");
  return { blob, mime: "image/jpeg", ext: "jpg" };
}

async function huella(blob: Blob): Promise<string> {
  const h = await crypto.subtle.digest("SHA-256", await blob.arrayBuffer());
  return [...new Uint8Array(h)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

export function mensajeDeStorage(e: { message?: string; statusCode?: string | number }): string {
  const m = e.message ?? "";
  if (/failed to fetch|networkerror|load failed/i.test(m)) return "Sin conexión. Revisa tu internet e inténtalo de nuevo.";
  if (/maximum allowed size|too large/i.test(m)) return "El archivo pesa más de 10 MB.";
  if (/mime type/i.test(m)) return "Ese tipo de archivo no se acepta: usa una foto o un PDF.";
  if (/row-level security|unauthorized|403/i.test(m)) return "No tienes permiso para subir a esta rendición.";
  return m || "No se pudo subir el archivo.";
}

/**
 * Sube el archivo y deja una fila esperando su lectura, con lo que se hereda
 * de las anteriores. Devuelve el id del archivo.
 */
export async function subir(rendicionId: string, f: File, base: Herencia): Promise<string> {
  return subirPreparado(rendicionId, await preparar(f), base);
}

export async function subirPreparado(rendicionId: string, { blob, mime, ext }: Preparado, base: Herencia): Promise<string> {
  const db = supabase();
  const firma = await huella(blob);

  // Antes de subir: la misma foto dos veces es un error de captura, y subirla
  // igual dejaría una copia huérfana en el almacenamiento.
  const ya = await db.from("archivos").select("id, comprobantes(descartado)").eq("rendicion_id", rendicionId).eq("huella", firma).maybeSingle();
  if (ya.data) {
    // Si lo de ese archivo está todo descartado, se explica cómo volver a subirlo.
    const filas = (ya.data.comprobantes ?? []) as { descartado: boolean }[];
    throw new Error(filas.length && filas.every((f) => f.descartado) ? YA_DESCARTADO : YA_SUBIDO);
  }

  const clientId = crypto.randomUUID();
  const ruta = `${rendicionId}/${clientId}.${ext}`;
  const { error: errorSubida } = await db.storage.from("comprobantes").upload(ruta, blob, { contentType: mime });
  if (errorSubida) throw new Error(mensajeDeStorage(errorSubida));
  const paginas = mime === "application/pdf" ? await subirPaginas(blob, ruta) : null;

  const archivo = await db
    .from("archivos")
    .insert({ rendicion_id: rendicionId, client_id: clientId, ruta, huella: firma, tipo_mime: mime, tamano: blob.size, paginas })
    .select("id")
    .single();
  if (archivo.error) throw new FallaDeBase(archivo.error);

  const fila = await db.from("comprobantes").insert({ rendicion_id: rendicionId, archivo_id: archivo.data.id, client_id: crypto.randomUUID(), ...base });
  if (fila.error) throw new FallaDeBase(fila.error);
  return archivo.data.id;
}

/**
 * Las páginas del PDF en imagen, junto a él, para que lo lea la IA de la
 * oficina. Devuelve cuántas subió, o null si no se pudo (entonces el PDF se
 * lee entero con Gemini: nunca impide la subida).
 */
async function subirPaginas(pdf: Blob, ruta: string): Promise<number | null> {
  const imagenes = await paginasDePdf(pdf);
  if (!imagenes?.length) return null;
  const rutas = rutasDePaginas(ruta, imagenes.length);
  const subidas = await Promise.all(imagenes.map((img, i) => supabase().storage.from("comprobantes").upload(rutas[i], img, { contentType: "image/jpeg" })));
  return subidas.every((x) => !x.error) ? imagenes.length : null;
}

/** El error es la falta de señal (vale reintentar), no un problema del archivo. */
export const esSinConexion = (e: unknown) => (typeof navigator !== "undefined" && !navigator.onLine) || /^Sin conexión/.test((e as Error)?.message ?? "");

export const YA_SUBIDO = "Ese archivo ya está subido en esta rendición.";
export const YA_DESCARTADO = "Ese archivo ya está en esta rendición, descartado: toca «Borrar» en su fila y vuelve a subirlo.";

/**
 * Borra del todo un archivo cuyos comprobantes ya se descartaron (la base lo
 * exige y lo anota en el historial), y después sus imágenes guardadas.
 */
export async function borrarArchivo(archivoId: string): Promise<void> {
  const db = supabase();
  const { data, error } = await db.rpc("borrar_archivo", { p_archivo: archivoId });
  if (error) throw new FallaDeBase(error);
  const rutas = ((data as (string | null)[] | null) ?? []).filter((r): r is string => !!r);
  // Si el almacenamiento no responde queda una copia sin uso: no impide nada.
  if (rutas.length)
    await db.storage
      .from("comprobantes")
      .remove(rutas)
      .catch(() => {});
}

/**
 * La IA de la oficina lee de a una: si le llegan veinte fotos juntas, las
 * últimas se quedan esperando hasta que vence su plazo. Por eso este
 * navegador pide como mucho dos lecturas a la vez y el resto espera su turno
 * acá (y se ve «Leyendo…»).
 */
const LECTURAS_A_LA_VEZ = 2;
let ocupadas = 0;
const turnos: (() => void)[] = [];
const enCurso = new Map<string, Promise<void>>();

async function tomarTurno(): Promise<void> {
  if (ocupadas < LECTURAS_A_LA_VEZ) {
    ocupadas++;
    return;
  }
  // El turno lo pasa directo quien termina: nadie se cuela entre medio.
  await new Promise<void>((ok) => turnos.push(ok));
}

function soltarTurno(): void {
  const siguiente = turnos.shift();
  if (siguiente) siguiente();
  else ocupadas--;
}

/** Un error de lectura que pasa solo (IA saturada o lenta): vale reintentar. */
export const esPasajero = (mensaje: string | null | undefined) => /saturada|tardó demasiado|timed out|no alcanzó el tiempo/i.test(mensaje ?? "");

/**
 * Pide la lectura y espera a que termine (unos segundos por archivo). Un PDF
 * largo se lee por tandas: mientras el servidor diga «sigue», se le vuelve a
 * pedir, y «alAvanzar» avisa para mostrar el progreso. Si la IA está saturada,
 * reintenta sola un par de veces. El mismo archivo no se pide dos veces.
 */
export function leer(archivoId: string, alAvanzar?: () => void): Promise<void> {
  const ya = enCurso.get(archivoId);
  if (ya) return ya;
  const pedido = leerEnTurno(archivoId, alAvanzar).finally(() => enCurso.delete(archivoId));
  enCurso.set(archivoId, pedido);
  return pedido;
}

async function leerEnTurno(archivoId: string, alAvanzar?: () => void): Promise<void> {
  let reintentos = 0;
  for (let vuelta = 0; vuelta < 30; vuelta++) {
    await tomarTurno();
    let respuesta;
    try {
      respuesta = await supabase().functions.invoke("leer", { body: { archivo_id: archivoId } });
    } finally {
      soltarTurno();
    }
    const { data, error } = respuesta;
    if (error) {
      const mensaje = await mensajeDeLectura(error);
      if (esPasajero(mensaje) && reintentos < 2) {
        reintentos++;
        await new Promise((ok) => setTimeout(ok, 15_000 * reintentos));
        continue;
      }
      throw new Error(mensaje);
    }
    if (!(data as { sigue?: boolean } | null)?.sigue) return;
    alAvanzar?.();
  }
}

async function mensajeDeLectura(error: unknown): Promise<string> {
  const respuesta = (error as { context?: unknown }).context;
  if (respuesta instanceof Response) {
    const cuerpo = await respuesta.json().catch(() => null);
    return cuerpo?.error ?? `La lectura falló (${respuesta.status}).`;
  }
  return "Sin conexión con el servidor de lectura. Reintenta cuando tengas internet.";
}

/** Enlaces de una hora para ver las imágenes guardadas, en el mismo orden. */
export async function enlacesDeArchivos(rutas: string[]): Promise<string[]> {
  const { data, error } = await supabase().storage.from("comprobantes").createSignedUrls(rutas, 3600);
  if (error || !data) throw new Error(mensajeDeStorage(error ?? {}));
  return data.map((d) => d.signedUrl ?? "");
}
