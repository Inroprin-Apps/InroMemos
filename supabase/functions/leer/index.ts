// Lee un archivo recién subido y llena sus comprobantes.
//
// La llama la app apenas termina de subir una foto o un PDF (o cuando vuelve
// la señal, si se capturó sin conexión). Corre en Supabase y no en el
// teléfono: la clave de la IA no sale del servidor y el teléfono no carga con
// la lectura.
//
// Secretos (Supabase → Edge Functions → Secrets): la IA de la oficina
// (MAC_IA_URL, MAC_IA_TOKEN) y Gemini de respaldo (GEMINI_API_KEY); ver
// _ia/ia.ts. SUPABASE_URL y SUPABASE_SERVICE_ROLE_KEY los pone Supabase.

import { createClient } from "npm:@supabase/supabase-js@2.118.0";
import { armarPrompt, type Catalogo, completar, esquema, type Fila, normalizar, rutasDePaginas } from "./lectura.ts";
import { preguntarIA } from "../_ia/ia.ts";

/** Pasado esto, una lectura «procesando» se da por muerta y se puede retomar. */
const PLAZO_MS = 3 * 60_000;

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const responder = (status: number, cuerpo: unknown) =>
  new Response(JSON.stringify(cuerpo), { status, headers: { ...cors, "Content-Type": "application/json" } });

class Rechazo extends Error {
  constructor(public status: number, mensaje: string) {
    super(mensaje);
  }
}

const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
  auth: { persistSession: false, autoRefreshToken: false },
});

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return responder(405, { error: "Solo POST." });

  let archivoId: string | null = null;
  try {
    // La función no confía en la puerta de enlace: verifica la sesión ella misma.
    const token = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
    const { data: quien } = await db.auth.getUser(token);
    if (!quien?.user) throw new Rechazo(401, "Tu sesión venció. Vuelve a entrar.");

    archivoId = String((await req.json()).archivo_id ?? "");
    const { data: archivo } = await db
      .from("archivos")
      .select("id, rendicion_id, ruta, tipo_mime, paginas, estado_lectura, procesando_desde, intentos")
      .eq("id", archivoId)
      .maybeSingle();
    if (!archivo) throw new Rechazo(404, "No existe ese archivo.");

    const [{ data: rendicion }, { data: persona }] = await Promise.all([
      db.from("rendiciones").select("tipo, estado, responsable_id").eq("id", archivo.rendicion_id).single(),
      db.from("personas").select("es_administracion, activo").eq("id", quien.user.id).maybeSingle(),
    ]);
    // Las mismas reglas que puede_editar() en la base.
    const suya = rendicion?.responsable_id === quien.user.id || persona?.es_administracion;
    if (!persona?.activo || !suya) throw new Rechazo(403, "No tienes permiso sobre esa rendición.");
    if (!["abierta", "observada"].includes(rendicion!.estado)) {
      throw new Rechazo(409, "La rendición ya se envió: no se lee nada nuevo.");
    }
    if (archivo.estado_lectura === "leido") return responder(200, { ok: true, ya: true });

    // Se toma el archivo de forma atómica: si dos pestañas piden lo mismo, lee una.
    const vencido = new Date(Date.now() - PLAZO_MS).toISOString();
    const { data: tomado } = await db
      .from("archivos")
      .update({
        estado_lectura: "procesando",
        procesando_desde: new Date().toISOString(),
        intentos: archivo.intentos + 1,
      })
      .eq("id", archivo.id)
      .or(`estado_lectura.in.(pendiente,fallido),and(estado_lectura.eq.procesando,procesando_desde.lt."${vencido}")`)
      .select("id");
    if (!tomado?.length) return responder(202, { ok: true, enCurso: true });

    const [{ data: tipos }, { data: conceptos }, descarga] = await Promise.all([
      db.from("tipos_comprobante").select("id, nombre").eq("activo", true).order("orden"),
      db.from("conceptos").select("id, nombre, categoria, subcategoria").eq("activo", true).order("nombre"),
      db.storage.from("comprobantes").download(archivo.ruta!),
    ]);
    if (descarga.error || !descarga.data) throw new Error("No se encontró la imagen guardada.");
    const cat: Catalogo = { tipos: tipos ?? [], conceptos: conceptos ?? [] };

    // Un PDF trae sus páginas en imagen (las armó el navegador al subirlo):
    // con ellas lo puede leer la IA de la oficina. Si falta alguna, no se usan
    // y el PDF va entero a Gemini.
    const rutasPaginas = archivo.tipo_mime === "application/pdf" ? rutasDePaginas(archivo.ruta!, archivo.paginas) : [];
    const bajadas = await Promise.all(rutasPaginas.map((r) => db.storage.from("comprobantes").download(r)));
    const paginas = bajadas.every((b) => b.data && !b.error)
      ? await Promise.all(bajadas.map(async (b) => ({ mime: "image/jpeg", datos: await b.data!.arrayBuffer() })))
      : [];

    const { datos: crudo, modelo } = await preguntarIA({
      prompt: armarPrompt(cat, rendicion!.tipo),
      esquema: esquema(cat),
      temperatura: 0,
      archivo: { mime: archivo.tipo_mime, datos: await descarga.data.arrayBuffer() },
      paginas,
    });
    const leidos = normalizar(crudo, cat);

    const { data: filas } = await db
      .from("comprobantes")
      .select(
        "id, pagina, proyecto_id, area_id, fecha, tipo_comprobante_id, serie, numero, ruc, proveedor, total, moneda, concepto_id, descripcion, solicitante, creado_por",
      )
      .eq("archivo_id", archivo.id)
      .order("pagina")
      .order("creado_en");
    const existentes = filas ?? [];
    const base = existentes[0];

    for (const [i, l] of leidos.entries()) {
      const confianza = { modelo, campos: Object.keys(completar(vacia, l)) };
      const fila = existentes[i];
      if (fila) {
        const cambios = completar(fila as Fila, l);
        const { error } = await db
          .from("comprobantes")
          .update({ ...cambios, pagina: l.pagina, via: "ia", confianza })
          .eq("id", fila.id);
        if (error) throw new Error(`No se pudo guardar lo leído: ${error.message}`);
      } else {
        // Un comprobante más en la misma imagen o PDF: hereda lo que la persona
        // ya eligió para el primero (proyecto, área, solicitante).
        const { error } = await db.from("comprobantes").insert({
          rendicion_id: archivo.rendicion_id,
          archivo_id: archivo.id,
          pagina: l.pagina,
          proyecto_id: base?.proyecto_id ?? null,
          area_id: base?.area_id ?? null,
          solicitante: base?.solicitante ?? "",
          creado_por: base?.creado_por ?? quien.user.id,
          ...completar({ ...vacia, solicitante: base?.solicitante ?? "" }, l),
          via: "ia",
          confianza,
        });
        if (error) throw new Error(`No se pudo guardar lo leído: ${error.message}`);
      }
    }

    await db
      .from("archivos")
      .update({
        estado_lectura: "leido",
        leido_en: new Date().toISOString(),
        procesando_desde: null,
        error: leidos.length ? null : "No se reconoció ningún comprobante en la imagen.",
      })
      .eq("id", archivo.id);
    // Las páginas en imagen solo servían para leer: el original es el PDF.
    if (rutasPaginas.length) {
      await db.storage.from("comprobantes").remove(rutasPaginas).catch((e) => console.error("borrar páginas", e));
    }
    return responder(200, { ok: true, comprobantes: leidos.length });
  } catch (e) {
    const mensaje = (e as Error).message || "Error desconocido.";
    if (e instanceof Rechazo) return responder(e.status, { error: mensaje });
    console.error("leer", archivoId, e);
    if (archivoId) {
      await db
        .from("archivos")
        .update({ estado_lectura: "fallido", procesando_desde: null, error: mensaje.slice(0, 500) })
        .eq("id", archivoId)
        .eq("estado_lectura", "procesando");
    }
    return responder(502, { error: mensaje });
  }
});

const vacia: Fila = {
  fecha: null,
  tipo_comprobante_id: null,
  serie: "",
  numero: "",
  ruc: "",
  proveedor: "",
  total: null,
  moneda: "PEN",
  concepto_id: null,
  descripcion: "",
  solicitante: "",
};
