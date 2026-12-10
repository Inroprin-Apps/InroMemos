// Pregunta a INROCONTA qué dice SUNAT de los comprobantes de una rendición
// (o de todas las que siguen en curso) y lo guarda en `comprobantes.sunat`:
// emitida, con nota de crédito o débito, dada de baja, otro monto o todavía
// no registrada. Solo avisa: no cambia ningún dato de la fila.
//
// La llama la app al abrir una rendición (con sesión: {rendicion_id}) y el
// reloj de la base una vez al día (con su token: todas las abiertas,
// enviadas u observadas), así una nota de crédito que llega después se ve.
//
// Secretos: INROCONTA_URL e INROCONTA_TOKEN, los mismos de la función
// «inroconta». Sin ellos responde {configurado: false} y no hace nada.

import { createClient } from "npm:@supabase/supabase-js@2.118.0";
import { aGuardar, type FilaParaVerificar, mismo, pedido, preguntar, tandas, verificable } from "./sunat.ts";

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

const EN_CURSO = ["abierta", "enviada", "observada"];

const sha256 = async (t: string) =>
  [...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(t)))]
    .map((b) => b.toString(16).padStart(2, "0")).join("");

/** Las rendiciones a revisar: la pedida (si la persona puede verla) o, para el reloj, todas las en curso. */
async function rendiciones(req: Request, cuerpo: { rendicion_id?: string }): Promise<string[]> {
  const token = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
  const { data: reloj } = await db.from("integraciones").select("datos").eq("clave", "reloj").maybeSingle();
  const huella = (reloj?.datos as { huella?: string } | null)?.huella;
  if (token && huella && await sha256(token) === huella) {
    const { data } = await db.from("rendiciones").select("id").in("estado", EN_CURSO);
    return (data ?? []).map((r) => r.id);
  }
  const { data: quien } = await db.auth.getUser(token);
  if (!quien?.user) throw new Rechazo(401, "Tu sesión venció. Vuelve a entrar.");
  const id = String(cuerpo.rendicion_id ?? "");
  const [{ data: r }, { data: p }] = await Promise.all([
    db.from("rendiciones").select("id, responsable_id").eq("id", id).maybeSingle(),
    db.from("personas").select("es_administracion, activo").eq("id", quien.user.id).maybeSingle(),
  ]);
  if (!r) throw new Rechazo(404, "No existe esa rendición.");
  if (!p?.activo || (r.responsable_id !== quien.user.id && !p.es_administracion)) {
    throw new Rechazo(403, "No tienes permiso sobre esa rendición.");
  }
  return [r.id];
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return responder(405, { error: "Solo POST." });
  try {
    const cuerpo = await req.json().catch(() => ({}));
    const ids = await rendiciones(req, cuerpo);
    const base = Deno.env.get("INROCONTA_URL");
    const token = Deno.env.get("INROCONTA_TOKEN");
    if (!base || !token) return responder(200, { configurado: false });
    if (!ids.length) return responder(200, { configurado: true, revisados: 0, cambiados: 0 });

    const filas: FilaParaVerificar[] = [];
    for (const t of tandas(ids, 200)) {
      const { data, error } = await db
        .from("comprobantes")
        .select("id, ruc, tipo_comprobante_id, serie, numero, total, sunat")
        .in("rendicion_id", t)
        .eq("descartado", false);
      if (error) throw new Error(error.message);
      filas.push(...((data ?? []) as FilaParaVerificar[]).filter(verificable));
    }

    let cambiados = 0;
    for (const t of tandas(filas)) {
      const respuestas = await preguntar(fetch, base, token, t.map(pedido));
      for (const [i, f] of t.entries()) {
        const sunat = aGuardar(respuestas[i]);
        if (mismo(sunat, f.sunat)) continue;
        const { error } = await db.from("comprobantes").update({ sunat }).eq("id", f.id);
        if (error) throw new Error(error.message);
        cambiados++;
      }
    }
    return responder(200, { configurado: true, revisados: filas.length, cambiados });
  } catch (e) {
    if (e instanceof Rechazo) return responder(e.status, { error: e.message });
    console.error("verificar", e);
    return responder(502, { error: (e as Error).message || "No se pudo verificar con SUNAT." });
  }
});
