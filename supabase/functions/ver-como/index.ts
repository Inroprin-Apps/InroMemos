// «Ver como…» para superadmin: abre en el navegador de quien la llama una
// sesión de otra persona, para probar lo que esa persona ve y puede hacer.
//
//   POST /ver-como {correo}   con la sesión de un superadmin
//     → {id, token_hash, hasta}: el navegador canjea token_hash (verifyOtp,
//       tipo magiclink) y ata la sesión nueva con reclamar_suplantacion(id).
//
// Nada se manda por correo: el enlace se genera y se entrega solo a quien lo
// pidió. Cada suplantación queda anotada; lo que se haga en esa sesión lleva
// «suplantado_por» en las bitácoras.

import { createClient } from "npm:@supabase/supabase-js@2.118.0";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const responder = (status: number, cuerpo: unknown) =>
  new Response(JSON.stringify(cuerpo), { status, headers: { ...cors, "Content-Type": "application/json" } });

const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
  auth: { persistSession: false, autoRefreshToken: false },
});

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return responder(405, { error: "Solo POST." });
  try {
    const jwt = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
    const { data: quien } = await db.auth.getUser(jwt);
    const { data: yo } = quien?.user
      ? await db.from("personas").select("id, correo, activo, superadmin").eq("id", quien.user.id).maybeSingle()
      : { data: null };
    if (!yo?.activo || !yo.superadmin) return responder(403, { error: "«Ver como» es solo para superadmin." });

    const { correo } = await req.json().catch(() => ({}));
    const buscado = String(correo ?? "").trim().toLowerCase();
    const { data: otra } = await db.from("personas").select("id, correo, superadmin").eq("correo", buscado)
      .maybeSingle();
    if (!otra) return responder(404, { error: "Esa persona todavía no entró nunca a la plataforma." });
    if (otra.id === yo.id) return responder(400, { error: "Ya eres tú." });
    if (otra.superadmin) return responder(403, { error: "No se suplanta a otro superadmin." });

    const { data: s, error: e1 } = await db.from("suplantaciones")
      .insert({ real_id: yo.id, real_correo: yo.correo, como_id: otra.id, como_correo: otra.correo })
      .select("id, hasta").single();
    if (e1) throw new Error(e1.message);

    const { data: enlace, error: e2 } = await db.auth.admin.generateLink({ type: "magiclink", email: otra.correo });
    if (e2 || !enlace?.properties?.hashed_token) {
      await db.from("suplantaciones").update({ terminada_en: new Date().toISOString() }).eq("id", s.id);
      throw new Error(e2?.message ?? "No se pudo abrir la sesión.");
    }
    return responder(200, { id: s.id, token_hash: enlace.properties.hashed_token, hasta: s.hasta });
  } catch (e) {
    return responder(500, { error: (e as Error).message });
  }
});
