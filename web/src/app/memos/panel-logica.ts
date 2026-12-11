import { ESTADOS_MEMO, ESTADOS_PAGO, espera, type Contexto, type EstadoPago, type Memo } from "@/modules/memos/infrastructure/memos";
import type { Persona } from "@/shared/auth/sesion";

// Lo que el panel calcula sin pintar nada: pestañas, filtros (en la URL), fechas en Lima, vencidos y el CSV.

export type Pestana = "todos" | "te-esperan" | "pendiente" | "observado" | "sin-cargo" | "por-pagar" | "borradores" | "mios";

export const PESTANAS: { clave: Pestana; texto: string }[] = [
  { clave: "todos", texto: "Todos" },
  { clave: "te-esperan", texto: "Te esperan" },
  { clave: "pendiente", texto: "Por aprobar" },
  { clave: "observado", texto: "Observados" },
  { clave: "sin-cargo", texto: "Sin cargo" },
  { clave: "por-pagar", texto: "Por pagar" },
  { clave: "borradores", texto: "Mis borradores" },
  { clave: "mios", texto: "Mis memos" },
];

/** En el teléfono, la bandeja del diseño de Franco: lo que hay que hacer con una mano. */
export const BANDEJA_MOVIL: { clave: Pestana; texto: string }[] = [
  { clave: "pendiente", texto: "Por aprobar" },
  { clave: "sin-cargo", texto: "Dar cargo" },
  { clave: "mios", texto: "Mis memos" },
];

/** Estado del pago para filtrar: además de los de InroPay, «sin pago» y «aún no pasa». */
export type FiltroPago = "" | "sin-pago" | "por-pasar" | EstadoPago;

export const POR_PAGINA = 30;

const HORA = 3600e3;

/**
 * Los filtros viven en la dirección: compartir el enlace muestra lo mismo.
 * Se escriben con history.replaceState (sin pedirle nada al servidor ni
 * llenar el historial), como hace INROCONTA.
 */
export function leerFiltros() {
  const q = new URLSearchParams(typeof window === "undefined" ? "" : window.location.search);
  const n = (k: string) => (q.get(k) && Number(q.get(k))) || null;
  const p = q.get("ver") as Pestana | null;
  return {
    pestana: p && PESTANAS.some((x) => x.clave === p) ? p : ("todos" as Pestana),
    empresa: n("empresa"),
    unidad: n("area"),
    texto: q.get("q") ?? "",
    tipo: q.get("tipo") ?? "",
    pago: (q.get("pago") ?? "") as FiltroPago,
    mes: q.get("mes") ?? "",
  };
}

type Filtros = ReturnType<typeof leerFiltros>;

export function escribirFiltros(f: Filtros) {
  const q = new URLSearchParams();
  if (f.pestana !== "todos") q.set("ver", f.pestana);
  if (f.empresa) q.set("empresa", String(f.empresa));
  if (f.unidad) q.set("area", String(f.unidad));
  if (f.texto.trim()) q.set("q", f.texto.trim());
  if (f.tipo) q.set("tipo", f.tipo);
  if (f.pago) q.set("pago", f.pago);
  if (f.mes) q.set("mes", f.mes);
  const s = q.toString();
  window.history.replaceState(window.history.state, "", `${window.location.pathname}${s ? `?${s}` : ""}`);
}

export function filtrar(m: Memo, p: Pestana, persona: Persona, ctx: Contexto | null): boolean {
  switch (p) {
    case "todos":
      return m.estado !== "borrador" || m.emisor_id === persona.id;
    case "te-esperan":
      return espera(m, persona, ctx?.permisos ?? null) !== null;
    case "pendiente":
      return m.estado === "pendiente";
    case "observado":
      return m.estado === "observado";
    case "sin-cargo":
      return m.estado === "aprobado" || m.estado === "enviado";
    case "por-pagar":
      return m.requiere_pago && ["aprobado", "enviado", "recibido"].includes(m.estado) && m.estado_pago !== "pagado";
    case "borradores":
      return m.estado === "borrador" && m.emisor_id === persona.id;
    case "mios":
      return m.emisor_id === persona.id && m.estado !== "anulado";
  }
}

export function filtrarPago(m: Memo, f: FiltroPago): boolean {
  if (!f) return true;
  if (f === "sin-pago") return !m.requiere_pago;
  if (f === "por-pasar") return m.requiere_pago && !m.estado_pago && ["aprobado", "enviado", "recibido"].includes(m.estado);
  return m.estado_pago === f;
}

export const diaLima = (iso: string) => new Date(iso).toLocaleDateString("en-CA", { timeZone: "America/Lima" });

export const mesLima = (iso: string) => diaLima(iso).slice(0, 7);

/** «Hoy · martes 11 de noviembre», como los encabezados de fecha del diseño de Franco. */
export function tituloDia(dia: string, ahora = new Date()): string {
  const fecha = new Date(`${dia}T12:00:00-05:00`);
  const largo = fecha.toLocaleDateString("es-PE", { weekday: "long", day: "numeric", month: "long", timeZone: "America/Lima" });
  const hoy = diaLima(ahora.toISOString());
  const ayer = diaLima(new Date(ahora.getTime() - 24 * HORA).toISOString());
  return dia === hoy ? `Hoy · ${largo}` : dia === ayer ? `Ayer · ${largo}` : largo.charAt(0).toUpperCase() + largo.slice(1);
}

/** Pasó la meta de atención esperando aprobación o cargo: borde rojo. */
export function vencido(m: Memo, metaHoras: number, ahora: number): boolean {
  const meta = metaHoras * HORA;
  if (m.estado === "pendiente") return ahora - Date.parse(m.actualizado_en) > meta;
  if (m.estado === "aprobado" || m.estado === "enviado") return ahora - Date.parse(m.enviado_en ?? m.aprobado_en ?? m.actualizado_en) > meta;
  return false;
}

export const drive = (id: string, carpeta = false) => (carpeta ? `https://drive.google.com/drive/folders/${id}` : `https://drive.google.com/file/d/${id}/view`);

/** La lista filtrada, en CSV para Excel (con BOM, para que respete las tildes). */
export function exportar(lista: Memo[], ctx: Contexto | null) {
  const unidades = new Map((ctx?.catalogos.unidades ?? []).map((u) => [u.id, u]));
  const tipos = new Map((ctx?.catalogos.tipos ?? []).map((t) => [t.codigo, t]));
  const celda = (v: unknown) => `"${String(v ?? "").replace(/"/g, '""')}"`;
  const filas = [
    ["N° de memo", "Empresa", "Área", "Tipo", "Asunto", "Emisor", "Destinatario", "Monto", "Moneda", "Estado", "Pago", "Emitido"],
    ...lista.map((m) => {
      const u = unidades.get(m.unidad_id);
      return [
        m.numero_visible ?? "Borrador",
        u?.empresa?.nombre ?? "",
        u?.nombre ?? "",
        tipos.get(m.tipo_codigo)?.nombre ?? m.tipo_codigo,
        m.asunto,
        m.emisor_nombre,
        m.destinatario_nombre || m.destinatario_correo,
        m.requiere_pago ? Number(m.total).toFixed(2) : "",
        m.requiere_pago ? m.moneda : "",
        ESTADOS_MEMO[m.estado].texto,
        m.estado_pago ? ESTADOS_PAGO[m.estado_pago] : "",
        m.emitido_en ? diaLima(m.emitido_en) : "",
      ];
    }),
  ];
  const csv = "﻿" + filas.map((f) => f.map(celda).join(",")).join("\r\n");
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
  a.download = `memos-${diaLima(new Date().toISOString())}.csv`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

/** «5 h», «2 d»: cuánto lleva esperando. */
export function espera_(desde: string | null, ahora: number): string | null {
  if (!desde) return null;
  const h = (ahora - Date.parse(desde)) / HORA;
  if (!(h >= 0)) return null;
  return h < 1 ? `${Math.max(1, Math.round(h * 60))} min` : h < 24 ? `${Math.round(h)} h` : `${Math.floor(h / 24)} d`;
}
