"use client";

import { useSyncExternalStore } from "react";
import { leerRendiciones, leerVersionRendiciones, type RendicionConResumen } from "../infrastructure/datos";
import { conPorCrear } from "./por-crear";

/**
 * Las rendiciones visibles, compartidas entre la barra lateral, el inicio y la
 * bandeja: se leen una vez y se vuelven a leer cuando algo cambia, en vez de
 * que cada pantalla pida lo mismo por su lado.
 */

type Estado = { rendiciones: RendicionConResumen[] | null; error: string | null; sinSenal?: boolean };

const CLAVE = "inroscan.rendiciones";

// Lo último que se vio, para mostrar algo (y poder capturar) sin señal.
function guardada(): RendicionConResumen[] | null {
  try {
    return JSON.parse(localStorage.getItem(CLAVE) ?? "null");
  } catch {
    return null;
  }
}

let actual: Estado = { rendiciones: null, error: null };
let enCurso: Promise<void> | null = null;
const oyentes = new Set<() => void>();

function avisar(nuevo: Estado) {
  actual = nuevo;
  oyentes.forEach((f) => f());
}

/** La versión de lo que está en pantalla (ver leerVersionRendiciones). */
let version: string | null = null;

/** Baja las rendiciones de nuevo (después de un cambio propio, o si la versión cambió). */
export function recargarRendiciones(): Promise<void> {
  // Primero la versión y después la lista: si algo cambia entre las dos, la
  // próxima consulta ve otra versión y vuelve a bajar (nunca se pierde un cambio).
  enCurso = leerVersionRendiciones()
    .then(async (v) => {
      const rendiciones = await leerRendiciones();
      version = v;
      return rendiciones;
    })
    .then(
      (rendiciones) => {
        try {
          localStorage.setItem(CLAVE, JSON.stringify(rendiciones));
        } catch {
          // lleno o bloqueado: se sigue sin copia
        }
        avisar({ rendiciones: conPorCrear(rendiciones), error: null });
      },
      (e: Error) => {
        // Lo guardado, más lo abierto sin señal en este teléfono (por-crear.ts).
        const copia = guardada() ?? actual.rendiciones ?? [];
        if (/^Sin conexión/.test(e.message)) avisar({ rendiciones: conPorCrear(copia), error: null, sinSenal: true });
        else avisar({ ...actual, error: e.message });
      },
    )
    .finally(() => {
      enCurso = null;
    });
  return enCurso;
}

// Lo que cambia administración (aprobó, observó) llega sin recargar la página:
// al volver a la pestaña y cada dos minutos mientras se mira. Nunca más de una
// lectura cada 15 segundos.
const CADA = 120_000;
const MINIMO = 15_000;
let leidoEn = 0;
let reloj: ReturnType<typeof setInterval> | null = null;

/** Pregunta la versión (unos bytes) y baja la lista solo si cambió, como el 304 de INROCONTA. */
async function refrescarSiCambio() {
  const v = await leerVersionRendiciones();
  if (v && v === version && actual.rendiciones) return;
  await recargarRendiciones();
}

function refrescarSiToca() {
  if (document.visibilityState === "visible" && navigator.onLine && !enCurso && Date.now() - leidoEn >= MINIMO) {
    leidoEn = Date.now();
    enCurso = refrescarSiCambio().finally(() => {
      enCurso = null;
    });
  }
}

function suscribir(f: () => void) {
  oyentes.add(f);
  if (!actual.rendiciones && !enCurso) {
    leidoEn = Date.now();
    recargarRendiciones();
  }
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

const sinDatos: Estado = { rendiciones: null, error: null };

export function useRendiciones(): Estado {
  return useSyncExternalStore(
    suscribir,
    () => actual,
    () => sinDatos,
  );
}

export const EN_CURSO = ["abierta", "enviada", "observada"] as const;
export const ABIERTAS = ["abierta", "observada"] as const;
export const CERRADAS = ["aprobada", "repuesta", "liquidada"] as const;

export function tituloRendicion(r: {
  tipo: string;
  numero_memo: string | null;
  correlativo: number | null;
  caja?: { numero: string } | null;
  beneficiario?: string | null;
}): string {
  if (r.tipo !== "memo") return `Caja ${r.caja?.numero ?? "?"} · Reposición ${r.correlativo}`;
  // Varias personas de una misma entrega: cada rendición dice de quién es.
  return r.beneficiario ? `Memo ${r.numero_memo} · ${r.beneficiario}` : `Memo ${r.numero_memo}`;
}
