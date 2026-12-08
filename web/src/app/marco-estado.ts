"use client";

import { useSyncExternalStore } from "react";

// Lo que cada pantalla le avisa al marco (qué está abierto, si necesita todo el ancho, la pestaña del panel) y el módulo de una dirección.

/** Qué está abierto, para marcarlo en la barra: una sección o el id de una rendición. */
export type Activo =
  | "inicio"
  | "memos"
  | "emitir"
  | "memos-config"
  | "kpis"
  | "cuentas"
  | "bandeja"
  | "cajas"
  | "catalogos"
  | "personas"
  | "trabajadores"
  | "reportes"
  | "drive"
  | "solicitudes"
  | (string & {});

/** Los dos módulos: se emiten memos sin rendir nada; se rinde solo lo que entregó un memo. */
export type Modulo = "memos" | "rendiciones";

// Lo que la pantalla abierta le dice a la barra: qué marcar y si la quiere
// en íconos. La barra vive en el layout y no se vuelve a armar al navegar.
type Pantalla = { activo?: Activo; contraida: boolean };

let pantalla: Pantalla = { contraida: false };

const oyentesPantalla = new Set<() => void>();

export function marcarPantalla(p: Pantalla) {
  if (p.activo === pantalla.activo && p.contraida === pantalla.contraida) return;
  pantalla = p;
  oyentesPantalla.forEach((f) => f());
}

export const usePantalla = () =>
  useSyncExternalStore(
    (f) => (oyentesPantalla.add(f), () => oyentesPantalla.delete(f)),
    () => pantalla,
    () => pantalla,
  );

// La pestaña abierta del panel de memos: el menú marca «Por aprobar»,
// «Cargos pendientes» o «Seguimiento de pagos» cuando corresponde.
let pestanaPanel: string | null = null;

const oyentesPestana = new Set<() => void>();

export function marcarPestanaPanel(p: string | null) {
  if (p === pestanaPanel) return;
  pestanaPanel = p;
  oyentesPestana.forEach((f) => f());
}

export const usePestanaPanel = () =>
  useSyncExternalStore(
    (f) => (oyentesPestana.add(f), () => oyentesPestana.delete(f)),
    () => pestanaPanel,
    () => null,
  );

/** El módulo de una dirección: todo lo que cuelga de /memos/ es de memorandums. */
export const moduloDe = (camino: string): Modulo => (camino.startsWith("/memos") ? "memos" : "rendiciones");
