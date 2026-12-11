"use client";

import type { RendicionConResumen } from "../infrastructure/datos";
import type { Rendicion } from "../../../shared/tipos";

/**
 * Las rendiciones abiertas sin señal (en obra, de viaje), que esperan crearse
 * en el servidor.
 *
 * Su id se elige en el teléfono, así las fotos que se capturan ahí mismo ya
 * quedan apuntando a ella en la cola (cola.ts). Al volver la señal, primero
 * se crean estas y recién después sube la cola (envio.ts). Si la creación ya
 * había llegado y solo se perdió la respuesta, la base avisa que el id existe
 * y se da por creada: nunca queda duplicada.
 */

/** Lo que se inserta en `rendiciones`, con el id ya elegido. */
export type DatosNueva = { id: string; tipo: "memo" | "caja"; empresa_id: number; responsable_id: string; monto: number | string } & Record<string, unknown>;

export type PorCrear = {
  datos: DatosNueva;
  /** Cómo se ve mientras tanto: en la lista y en su página. */
  borrador: RendicionConResumen;
  /** Por qué la base no la aceptó (el memo ya estaba, la caja ya tenía una en curso). */
  error: string | null;
};

const CLAVE = "inroscan.por-crear";

export function porCrear(): PorCrear[] {
  try {
    return JSON.parse(localStorage.getItem(CLAVE) ?? "[]");
  } catch {
    return [];
  }
}

function escribir(lista: PorCrear[]) {
  try {
    localStorage.setItem(CLAVE, JSON.stringify(lista));
  } catch {
    // lleno o bloqueado: no hay dónde guardarla
  }
}

export const esPorCrear = (id: string) => porCrear().some((p) => p.datos.id === id);

/** Cómo se ve una rendición que todavía no existe en el servidor. */
export function borradorDe(
  d: DatosNueva,
  extra: {
    caja?: { numero: string } | null;
    responsable: { nombre: string; correo: string } | null;
    entrega?: Rendicion["entrega"];
    beneficiario?: string | null;
  },
  ahora = new Date().toISOString(),
): RendicionConResumen {
  return {
    id: d.id,
    tipo: d.tipo,
    caja_id: (d.caja_id as number | undefined) ?? null,
    correlativo: null,
    numero_memo: (d.numero_memo as string | undefined) ?? null,
    empresa_id: d.empresa_id,
    fecha_solicitud: (d.fecha_solicitud as string | undefined) ?? ahora.slice(0, 10),
    responsable_id: d.responsable_id,
    linea_entrega_id: (d.linea_entrega_id as string | undefined) ?? null,
    beneficiario: extra.beneficiario ?? null,
    monto: d.monto,
    estado: "abierta",
    version: 0,
    no_sustentan: [],
    observacion: "",
    enviada_en: null,
    creado_en: ahora,
    actualizado_en: ahora,
    entrega: extra.entrega ?? null,
    comprobantes: [],
    caja: extra.caja ?? null,
    responsable: extra.responsable,
  };
}

/** La guarda para crearla después, y deja su página lista para abrirse sin señal. */
export function guardarPorCrear(p: PorCrear) {
  escribir([...porCrear().filter((x) => x.datos.id !== p.datos.id), { ...p, error: null }]);
  try {
    // La misma copia que guarda la página de la rendición (useRendicion).
    const { comprobantes: _, caja: __, ...rendicion } = p.borrador;
    localStorage.setItem(`inroscan.rendicion.${p.datos.id}`, JSON.stringify({ rendicion, caja: null, comprobantes: [], archivos: [] }));
  } catch {
    // sin copia: se abrirá al volver la señal
  }
}

/** La lista del servidor más las que esperan crearse (que todavía no vienen en ella). */
export function conPorCrear(lista: RendicionConResumen[]): RendicionConResumen[] {
  const ids = new Set(lista.map((r) => r.id));
  const faltan = porCrear()
    .map((p) => p.borrador)
    .filter((r) => !ids.has(r.id));
  return faltan.length ? [...faltan, ...lista] : lista;
}

/** Ya está en el servidor: el id existe (se creó en un intento cuya respuesta se perdió). */
export const yaCreada = (e: { code?: string; message?: string } | null) => e?.code === "23505" && /rendiciones_pkey/.test(e.message ?? "");

/**
 * Crea en el servidor las que esperan. Devuelve los ids creados. Una que la
 * base rechaza queda con su motivo (y sus fotos esperando) hasta que la
 * persona la corrija o la borre; sin señal se deja todo para después.
 */
export async function crearLasPorCrear(insertar: (d: DatosNueva) => Promise<void>, sinSenal: (e: unknown) => boolean): Promise<string[]> {
  const creadas: string[] = [];
  for (const p of porCrear().filter((x) => !x.error)) {
    try {
      await insertar(p.datos);
      creadas.push(p.datos.id);
      escribir(porCrear().filter((x) => x.datos.id !== p.datos.id));
    } catch (e) {
      if (sinSenal(e)) break;
      escribir(porCrear().map((x) => (x.datos.id === p.datos.id ? { ...x, error: (e as Error).message } : x)));
    }
  }
  return creadas;
}

/** Deja de esperarla (la persona la borró o la abrió de nuevo con otros datos). */
export function olvidarPorCrear(id: string) {
  escribir(porCrear().filter((x) => x.datos.id !== id));
}

/** Vuelve a intentar una que la base había rechazado (por ejemplo, tras corregir algo en administración). */
export function reintentarPorCrear(id: string) {
  escribir(porCrear().map((x) => (x.datos.id === id ? { ...x, error: null } : x)));
}
