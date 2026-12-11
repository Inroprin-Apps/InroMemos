"use client";

import { useSyncExternalStore } from "react";
import { exigir } from "../../../shared/supabase/errores-de-base";
import type { Memo } from "./memos";
import { supabase } from "../../../shared/supabase/supabase";

/**
 * Los memos visibles, en el navegador UNA vez por pestaña y compartidos por la
 * barra lateral, el panel y la salud (como docs-store.ts de INROCONTA).
 *
 * La primera lectura baja la lista entera. Después, cada minuto y al volver a
 * la pestaña, se pide SOLO lo que cambió desde el último cambio visto
 * (actualizado_en, con índice: ~3 ms y casi nada por la red, aunque haya
 * miles de memos). Cada 10 minutos se vuelve a bajar entera, para recoger lo
 * que dejó de verse o lo que se empezó a ver por un cambio de permisos.
 */

type Estado = { memos: Memo[] | null; error: string | null };

// Lo que el panel necesita de cada memo: todo menos el cuerpo, que es lo que
// más pesa y solo se lee al abrir uno («pedir menos», como INROCONTA).
const COLUMNAS_PANEL =
  "pdf_drive_id, drive_carpeta_id, id, unidad_id, empresa_id, tipo_codigo, proyecto_id, anio, numero, numero_visible, id_tecnico, asunto, emisor_id, emisor_nombre, destinatario_correo, destinatario_nombre, copias, estado, estado_pago, confidencialidad, requiere_pago, total, moneda, version, ultima_observacion, aprobado_por, aprobado_en, codigo_sello, emitido_en, enviado_en, recibido_en, valoracion, motivo_anulacion, rendicion_id, creado_en, actualizado_en";

/** Supabase entrega a lo más 1000 filas por pedido: se piden por páginas hasta la última. */
const PAGINA = 1000;
/** Lo que cambió hace poco se vuelve a pedir: cubre una transacción que tardó en confirmarse. */
const SOLAPE_MS = 60_000;
const CADA = 60_000;
const MINIMO = 10_000;
const COMPLETA_CADA = 10 * 60_000;

// ---------------------------------------------------------------------------
// Lo puro: juntar lo que cambió con lo que ya había (probado en memos-almacen.test.ts)
// ---------------------------------------------------------------------------

/** El más reciente primero, como lo pide la base. */
const orden = (a: Memo, b: Memo) => b.creado_en.localeCompare(a.creado_en) || a.id.localeCompare(b.id);

/** La lista con los memos que cambiaron: reemplaza los que ya estaban y agrega los nuevos. */
export function mezclar(lista: Memo[], cambios: Memo[]): Memo[] {
  if (!cambios.length) return lista;
  const porId = new Map(lista.map((m) => [m.id, m]));
  for (const m of cambios) porId.set(m.id, m);
  return [...porId.values()].sort(orden);
}

/** Desde cuándo preguntar: el último cambio visto (hora de la base, no la del equipo), menos el solape. */
export function desdeCuando(lista: Memo[]): string | null {
  let ultimo = "";
  for (const m of lista) if (m.actualizado_en > ultimo) ultimo = m.actualizado_en;
  return ultimo ? new Date(Date.parse(ultimo) - SOLAPE_MS).toISOString() : null;
}

// ---------------------------------------------------------------------------
// La base
// ---------------------------------------------------------------------------

const sinCuerpo = (filas: Memo[]) => filas.map((m) => ({ ...m, cuerpo: "" }));

async function leerTodos(): Promise<Memo[]> {
  const todos: Memo[] = [];
  for (let desde = 0; ; desde += PAGINA) {
    const r = await supabase()
      .from("memos")
      .select(COLUMNAS_PANEL)
      .order("creado_en", { ascending: false })
      .order("id")
      .range(desde, desde + PAGINA - 1);
    const filas = exigir(r) as unknown as Memo[];
    todos.push(...sinCuerpo(filas));
    if (filas.length < PAGINA) return todos;
  }
}

async function leerCambios(desde: string): Promise<Memo[]> {
  const cambios: Memo[] = [];
  for (let pag = 0; ; pag += PAGINA) {
    const r = await supabase()
      .from("memos")
      .select(COLUMNAS_PANEL)
      .gt("actualizado_en", desde)
      .order("actualizado_en")
      .order("id")
      .range(pag, pag + PAGINA - 1);
    const filas = exigir(r) as unknown as Memo[];
    cambios.push(...sinCuerpo(filas));
    if (filas.length < PAGINA) return cambios;
  }
}

// ---------------------------------------------------------------------------
// El almacén
// ---------------------------------------------------------------------------

let actual: Estado = { memos: null, error: null };
let enCurso: Promise<void> | null = null;
/** Una lectura pedida mientras otra viajaba: va apenas termina, para no perder un cambio recién hecho. */
let otraVez: Promise<void> | null = null;
let leidoEn = 0;
let completaEn = 0;
const oyentes = new Set<() => void>();

function avisar(nuevo: Estado) {
  actual = nuevo;
  oyentes.forEach((f) => f());
}

/** Cuándo se preguntó a la base por última vez (para «Sincronizado hace…»). */
export const memosLeidosEn = () => leidoEn;

/**
 * Pone la lista al día: solo lo que cambió, o entera si todavía no hay lista,
 * si pasaron 10 minutos o si se pide `completa` (el botón «Sincronizar»).
 */
export function recargarMemos({ completa = false }: { completa?: boolean } = {}): Promise<void> {
  if (enCurso) {
    otraVez ??= enCurso.then(() => {
      otraVez = null;
      return recargarMemos({ completa });
    });
    return otraVez;
  }
  leidoEn = Date.now();
  enCurso = (async () => {
    try {
      const desde = actual.memos ? desdeCuando(actual.memos) : null;
      if (completa || !actual.memos || !desde || Date.now() - completaEn >= COMPLETA_CADA) {
        const memos = await leerTodos();
        completaEn = Date.now();
        avisar({ memos, error: null });
      } else {
        const cambios = await leerCambios(desde);
        if (cambios.length) avisar({ memos: mezclar(actual.memos, cambios), error: null });
        else if (actual.error) avisar({ ...actual, error: null });
      }
    } catch (e) {
      avisar({ ...actual, error: (e as Error).message });
    } finally {
      enCurso = null;
    }
  })();
  return enCurso;
}

// Lo que hacen otras personas (emitir, aprobar, dar cargo) llega sin recargar
// la página: al volver a la pestaña y cada minuto mientras está a la vista.
// Nunca más de una lectura cada 10 segundos.
let reloj: ReturnType<typeof setInterval> | null = null;

function refrescarSiToca() {
  if (document.visibilityState === "visible" && !enCurso && Date.now() - leidoEn >= MINIMO) recargarMemos();
}

function suscribir(f: () => void) {
  oyentes.add(f);
  if (!enCurso && (!actual.memos || Date.now() - leidoEn >= MINIMO)) recargarMemos();
  if (oyentes.size === 1) {
    document.addEventListener("visibilitychange", refrescarSiToca);
    window.addEventListener("focus", refrescarSiToca);
    reloj = setInterval(refrescarSiToca, CADA);
  }
  return () => {
    oyentes.delete(f);
    if (oyentes.size === 0) {
      document.removeEventListener("visibilitychange", refrescarSiToca);
      window.removeEventListener("focus", refrescarSiToca);
      if (reloj) clearInterval(reloj);
      reloj = null;
    }
  };
}

const sinDatos: Estado = { memos: null, error: null };
export const useMemos = (): Estado =>
  useSyncExternalStore(
    suscribir,
    () => actual,
    () => sinDatos,
  );
