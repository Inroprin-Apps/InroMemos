import { supabase } from "./supabase/supabase";

/**
 * Cuando algo falla en una pantalla, se deja constancia en la base (tabla
 * errores_web) para verlo en Configuración → Salud del sistema, en vez de
 * enterarse cuando alguien avisa. Nunca molesta a quien usa la app: si no
 * hay sesión o no hay señal, no pasa nada.
 */
export type OrigenError = "pantalla" | "global" | "ventana" | "promesa";

export type ErrorWeb = {
  id: number;
  en: string;
  pantalla: string;
  origen: OrigenError;
  mensaje: string;
  persona: { nombre: string; correo: string } | null;
};

// Lo que no es un error de la app: sin señal (la cola lo reintenta sola), una
// extensión del navegador, o el aviso inofensivo de ResizeObserver.
const RUIDO = [/failed to fetch/i, /load failed/i, /networkerror/i, /network request failed/i, /resizeobserver loop/i, /^script error\.?$/i];

/** Por pestaña: cada error una sola vez, y como mucho 20 (los demás ya no aportan). */
const vistos = new Set<string>();
const MAXIMO = 20;

export function describir(error: unknown): { mensaje: string; pila: string | null } {
  if (error instanceof Error) return { mensaje: error.message || error.name, pila: error.stack ?? null };
  if (typeof error === "string") return { mensaje: error, pila: null };
  try {
    return { mensaje: JSON.stringify(error) ?? String(error), pila: null };
  } catch {
    return { mensaje: String(error), pila: null };
  }
}

/** Si vale la pena guardar este error (y aún no se guardó en esta pestaña). */
export function vale(mensaje: string, pila: string | null, pantalla: string, yaVistos: Set<string> = vistos): boolean {
  if (!mensaje.trim() || RUIDO.some((r) => r.test(mensaje))) return false;
  if (pila && /(chrome|moz|safari-web)-extension:\/\//.test(pila)) return false;
  const clave = `${pantalla}|${mensaje}`;
  if (yaVistos.has(clave) || yaVistos.size >= MAXIMO) return false;
  yaVistos.add(clave);
  return true;
}

export function reportarError(error: unknown, origen: OrigenError): void {
  if (typeof window === "undefined") return;
  const { mensaje, pila } = describir(error);
  const pantalla = window.location.pathname || "/";
  if (!vale(mensaje, pila, pantalla)) return;
  const db = supabase();
  // Sin sesión la base lo rechazaría: se pregunta antes y no se insiste.
  void db.auth
    .getSession()
    .then(({ data }) => {
      if (!data.session) return;
      return db.from("errores_web").insert({
        pantalla: pantalla.slice(0, 300),
        origen,
        mensaje: mensaje.slice(0, 1000),
        pila: pila?.slice(0, 4000) ?? null,
        navegador: navigator.userAgent.slice(0, 400),
      });
    })
    .catch(() => undefined);
}

let instalada = false;

/** Atrapa lo que ninguna pantalla atrapó: errores sueltos y promesas rechazadas. */
export function instalarCapturaErrores(): void {
  if (instalada || typeof window === "undefined") return;
  instalada = true;
  window.addEventListener("error", (e) => reportarError(e.error ?? e.message, "ventana"));
  window.addEventListener("unhandledrejection", (e) => reportarError(e.reason, "promesa"));
}

/** Los últimos errores (solo administración los puede leer). */
export async function leerErroresWeb(limite = 15): Promise<{ errores: ErrorWeb[]; semana: number }> {
  const db = supabase();
  const desde = new Date(Date.now() - 7 * 86_400_000).toISOString();
  const [lista, semana] = await Promise.all([
    db.from("errores_web").select("id, en, pantalla, origen, mensaje, persona:personas(nombre, correo)").order("en", { ascending: false }).limit(limite),
    db.from("errores_web").select("*", { count: "exact", head: true }).gte("en", desde),
  ]);
  if (lista.error) throw lista.error;
  return { errores: (lista.data ?? []) as unknown as ErrorWeb[], semana: semana.count ?? 0 };
}
