// La IA que usan «leer» (comprobantes) e «ia» (memos), con dos proveedores:
//
// 1. Principal: la IA de la oficina (Qwen en la Mac mini), por su API
//    compatible con OpenAI. Secretos: MAC_IA_URL (termina en /v1),
//    MAC_IA_TOKEN y, opcional, MAC_IA_MODELO.
// 2. Respaldo: Gemini. Secretos: GEMINI_API_KEY y, opcional, GEMINI_MODELO.
//
// Si la Mac no está configurada, no responde, tarda o devuelve algo que no es
// JSON, se pregunta a Gemini. La API de la Mac solo recibe imágenes: un PDF
// le llega como las imágenes de sus páginas (las arma el navegador al subirlo,
// en «paginas»); sin ellas, el PDF va directo a Gemini. Gemini recibe el
// archivo original si se le pasa; si no (un PDF largo leído por tandas),
// recibe las mismas páginas en imagen.

import { encodeBase64 } from "jsr:@std/encoding@1.0.10/base64";

export type Pedido = {
  prompt: string;
  /** Esquema al estilo Gemini (subconjunto de OpenAPI). */
  esquema: unknown;
  temperatura: number;
  archivo?: { mime: string; datos: ArrayBuffer };
  /** Páginas de un PDF como imágenes, en orden. */
  paginas?: { mime: string; datos: ArrayBuffer }[];
  /** Número de la primera de «paginas» en el PDF (si es una tanda de un PDF largo). Por omisión, 1. */
  desdePagina?: number;
  /** Cuántas páginas tiene el PDF entero. Por omisión, las de «paginas». */
  totalPaginas?: number;
};
/** Plazos en milisegundos; «hasta» es la hora (Date.now()) en que todo debe haber terminado. */
export type Plazos = { mac: number; gemini: number; hasta?: number };
export type Respuesta = { datos: unknown; modelo: string };

const MAC_MODELO_POR_DEFECTO = "qwen/qwen3.6-35b-a3b";
const GEMINI_MODELO_POR_DEFECTO = "gemini-3.1-flash-lite-preview";
const IMAGENES_MAC = ["image/jpeg", "image/png", "image/webp"];

export async function preguntarIA(p: Pedido, plazos: Plazos = { mac: 100_000, gemini: 90_000 }): Promise<Respuesta> {
  const url = Deno.env.get("MAC_IA_URL");
  const token = Deno.env.get("MAC_IA_TOKEN");
  const clave = Deno.env.get("GEMINI_API_KEY");
  const conPaginas = !!p.paginas?.length && p.paginas.every((x) => IMAGENES_MAC.includes(x.mime));
  const macSirve = !!url && !!token && (!p.archivo || IMAGENES_MAC.includes(p.archivo.mime) || conPaginas);
  let fallo: Error | null = null;
  if (macSirve) {
    try {
      // Cada página más le toma su tiempo a la Mac.
      const plazoMac = Math.min(plazos.mac + 15_000 * Math.max(0, (p.paginas?.length ?? 1) - 1), 160_000);
      return await preguntarMac(url!, token!, p, recorte(plazoMac, plazos.hasta, 20_000));
    } catch (e) {
      fallo = e as Error;
      console.error("IA de la oficina falló, se usa Gemini:", fallo.message);
    }
  }
  if (!clave) throw fallo ?? new Error("Falta configurar la IA en el servidor. Avísale a administración.");
  return await preguntarGemini(clave, p, plazos.gemini, plazos.hasta);
}

/** Un plazo que no pasa de «hasta» (guardando «reserva» para lo que viene después). */
function recorte(plazo: number, hasta: number | undefined, reserva = 0): number {
  if (!hasta) return plazo;
  const queda = hasta - Date.now() - reserva;
  if (queda < 5_000) throw new Error("No alcanzó el tiempo para leer: se sigue en la próxima vuelta.");
  return Math.min(plazo, queda);
}

// ---------------------------------------------------------------------------
// IA de la oficina (API compatible con OpenAI)
// ---------------------------------------------------------------------------

async function preguntarMac(base: string, token: string, p: Pedido, plazo: number): Promise<Respuesta> {
  const modelo = Deno.env.get("MAC_IA_MODELO") || MAC_MODELO_POR_DEFECTO;
  // Se envuelve en un objeto: no todos los servidores aceptan un arreglo como raíz.
  const schema = { type: "object", properties: { r: aJsonSchema(p.esquema) }, required: ["r"] };
  const contenido: unknown[] = [{
    type: "text",
    text: `${p.prompt}\n\nResponde SOLO con JSON que cumpla este esquema, con la respuesta dentro de «r»:\n${
      JSON.stringify(schema)
    }`,
  }];
  for (const parte of partesParaMac(p)) contenido.push(parte);
  const r = await fetch(`${base.replace(/\/+$/, "")}/chat/completions`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
    body: JSON.stringify({
      model: modelo,
      messages: [{ role: "user", content: contenido }],
      temperature: p.temperatura,
      max_tokens: 8192,
      response_format: { type: "json_schema", json_schema: { name: "respuesta", strict: true, schema } },
    }),
    signal: AbortSignal.timeout(plazo),
  });
  if (!r.ok) throw new Error(`la Mac respondió ${r.status}: ${(await r.text()).slice(0, 200)}`);
  const j = await r.json();
  const eleccion = j?.choices?.[0];
  return { datos: respuestaDeMac(eleccion?.message, eleccion?.finish_reason, esLista(p.esquema)), modelo };
}

const esLista = (esquema: unknown) => String((esquema as { type?: unknown })?.type ?? "").toUpperCase() === "ARRAY";

/**
 * Lo útil de la respuesta de la Mac. Acepta las variantes de los servidores
 * locales: el JSON envuelto en «r» (lo pedido), la respuesta sin envolver, o
 * el texto en «reasoning_content» cuando el modelo deja vacío «content».
 * Si no hay nada usable, el error dice qué llegó, para poder corregirlo.
 */
export function respuestaDeMac(mensaje: unknown, fin?: unknown, esperaLista = false): unknown {
  const m = (mensaje ?? {}) as { content?: unknown; reasoning_content?: unknown };
  const textos = [m.content, m.reasoning_content].map((x) => String(x ?? "")).filter((x) => x.trim());
  for (const texto of textos) {
    const datos = jsonDeTexto(texto);
    if (Array.isArray(datos)) return datos;
    if (datos && typeof datos === "object") {
      if ("r" in datos) return (datos as { r: unknown }).r;
      // {"comprobantes": [...]}: si se pidió una lista, la de una sola clave.
      const valores = Object.values(datos);
      if (esperaLista && valores.length === 1 && Array.isArray(valores[0])) return valores[0];
      // Un solo objeto sin envolver: un comprobante, o la respuesta de un memo.
      return datos;
    }
  }
  const muestra = (textos[0] ?? "").replace(/\s+/g, " ").slice(0, 300);
  throw new Error(
    `la Mac no devolvió el JSON esperado (fin: ${String(fin ?? "?")}; ${
      muestra ? `empieza: «${muestra}»` : "respuesta vacía"
    })`,
  );
}

/**
 * Lo que ve la Mac: la imagen subida, o las páginas del PDF cada una con su
 * número delante (así sabe qué poner en «pagina»).
 */
export function partesParaMac(p: Pick<Pedido, "archivo" | "paginas">): unknown[] {
  const imagen = (x: { mime: string; datos: ArrayBuffer }) => ({
    type: "image_url",
    image_url: { url: `data:${x.mime};base64,${encodeBase64(x.datos)}` },
  });
  if (p.paginas?.length && (!p.archivo || !IMAGENES_MAC.includes(p.archivo.mime))) {
    return p.paginas.flatMap((x, i) => [{ type: "text", text: rotuloPagina(p, i) }, imagen(x)]);
  }
  return p.archivo ? [imagen(p.archivo)] : [];
}

/** «Página 7 de 20 del PDF:»: el número real en el PDF, también en una tanda. */
export function rotuloPagina(p: Pick<Pedido, "paginas" | "desdePagina" | "totalPaginas">, i: number): string {
  const desde = p.desdePagina ?? 1;
  const total = p.totalPaginas ?? (p.paginas?.length ?? 0) + desde - 1;
  return `Página ${desde + i} de ${total} del PDF:`;
}

/** Saca el JSON de una respuesta que puede traer razonamiento (<think>) o ```json. */
export function jsonDeTexto(texto: string): unknown {
  let t = texto.replace(/<think>[\s\S]*?<\/think>/g, "").trim();
  const bloque = t.match(/```(?:json)?\s*([\s\S]*?)```/);
  if (bloque) t = bloque[1].trim();
  try {
    return JSON.parse(t);
  } catch {
    const i = t.search(/[[{]/);
    const f = Math.max(t.lastIndexOf("}"), t.lastIndexOf("]"));
    if (i >= 0 && f > i) {
      try {
        return JSON.parse(t.slice(i, f + 1));
      } catch { /* sigue abajo */ }
    }
    return null;
  }
}

/** Esquema estilo Gemini (tipos en mayúsculas, nullable) → JSON Schema. */
export function aJsonSchema(s: unknown): unknown {
  if (!s || typeof s !== "object") return s;
  const e = s as Record<string, unknown>;
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(e)) {
    if (k === "nullable") continue;
    if (k === "type") out.type = String(v).toLowerCase();
    else if (k === "properties") {
      out.properties = Object.fromEntries(Object.entries(v as object).map(([n, x]) => [n, aJsonSchema(x)]));
    } else if (k === "items") out.items = aJsonSchema(v);
    else out[k] = v;
  }
  if (e.nullable) {
    out.type = [out.type, "null"];
    if (Array.isArray(out.enum)) out.enum = [...out.enum, null];
  }
  if (out.type === "object" && out.properties && !out.required) out.required = Object.keys(out.properties as object);
  return out;
}

// ---------------------------------------------------------------------------
// Gemini (respaldo)
// ---------------------------------------------------------------------------

async function preguntarGemini(clave: string, p: Pedido, plazo: number, hasta?: number): Promise<Respuesta> {
  const modelo = Deno.env.get("GEMINI_MODELO") || GEMINI_MODELO_POR_DEFECTO;
  const partes = partesParaGemini(p);
  const cuerpo = JSON.stringify({
    contents: [{ role: "user", parts: partes }],
    generationConfig: { responseMimeType: "application/json", responseSchema: p.esquema, temperature: p.temperatura },
  });
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${modelo}:generateContent`;
  for (let intento = 1;; intento++) {
    const r = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": clave },
      body: cuerpo,
      signal: AbortSignal.timeout(recorte(plazo, hasta)),
    });
    if (r.ok) return { datos: textoDeGemini(await r.json()), modelo };
    // Gemini saturado (429/503) suele pasar en segundos: se reintenta con más espera,
    // si queda tiempo.
    const espera = intento * 5000;
    const alcanza = !hasta || Date.now() + espera + 15_000 < hasta;
    if ((r.status === 429 || r.status >= 500) && intento < 3 && alcanza) {
      await new Promise((ok) => setTimeout(ok, espera));
      continue;
    }
    const detalle = (await r.text()).slice(0, 300);
    if (r.status === 400 && /API key/i.test(detalle)) throw new Error("La clave de lectura del servidor no es válida.");
    if (r.status === 429 || r.status === 503) {
      throw new Error("La lectura está saturada en este momento. Reintenta en un minuto.");
    }
    throw new Error(`La IA respondió ${r.status}: ${detalle}`);
  }
}

/** Lo que ve Gemini: el archivo original si lo hay; si no, las páginas en imagen con su número. */
export function partesParaGemini(p: Pedido): unknown[] {
  const dato = (x: { mime: string; datos: ArrayBuffer }) => ({
    inline_data: { mime_type: x.mime, data: encodeBase64(x.datos) },
  });
  const partes: unknown[] = [{ text: p.prompt }];
  if (p.archivo) partes.push(dato(p.archivo));
  else for (const [i, x] of (p.paginas ?? []).entries()) partes.push({ text: rotuloPagina(p, i) }, dato(x));
  return partes;
}

/** Saca el JSON de la respuesta de Gemini, o explica por qué no hay. */
export function textoDeGemini(r: unknown): unknown {
  const cand = (r as { candidates?: { content?: { parts?: { text?: string }[] }; finishReason?: string }[] })
    ?.candidates?.[0];
  const texto = cand?.content?.parts?.map((p) => p.text ?? "").join("") ?? "";
  if (!texto) throw new Error(`La IA no devolvió nada (${cand?.finishReason ?? "sin respuesta"}).`);
  try {
    return JSON.parse(texto);
  } catch {
    throw new Error("La IA devolvió algo que no es JSON.");
  }
}
