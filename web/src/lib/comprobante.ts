/**
 * Un comprobante como fila de la rendición: cómo se escribe su número y qué le
 * falta para poder enviar.
 */

/**
 * «F001-6384» → serie F001, número 6384. Igual que partir_numero() del
 * procesador, salvo que acá los ceros a la izquierda se conservan: es lo que la
 * persona tecleó, y para encontrar repetidos ya normaliza la base (columna
 * comprobantes.clave). Las planillas vienen sin guion (010010): sin serie.
 */
export function partirNumero(texto: string): { serie: string; numero: string } {
  const t = texto.trim();
  const m = t.match(/^([A-Za-z0-9]{1,4})\s*[-–—]\s*([A-Za-z0-9]{1,15})$/);
  if (m) return { serie: m[1].toUpperCase(), numero: m[2].toUpperCase() };
  return { serie: "", numero: t.toUpperCase() };
}

import type { LineaPlanilla, Sunat } from "./tipos";

export const numeroCompleto = (c: { serie: string; numero: string }) => [c.serie, c.numero].filter(Boolean).join("-");

export type FilaParaRevisar = {
  fecha: string | null;
  tipo_comprobante_id: string | null;
  numero: string;
  total: number | string | null;
  proyecto_id: number | null;
  concepto_id: number | null;
  descartado: boolean;
};

/**
 * Lo que le falta a una fila para poder enviarse. La declaración jurada no
 * tiene número: es un papel que la persona escribe a mano.
 */
export function faltan(c: FilaParaRevisar): string[] {
  if (c.descartado) return [];
  const falta: string[] = [];
  if (!c.fecha) falta.push("fecha");
  if (!c.tipo_comprobante_id) falta.push("tipo");
  if (!c.numero.trim() && c.tipo_comprobante_id !== "DJ") falta.push("número");
  if (c.total == null || c.total === "") falta.push("total");
  if (c.proyecto_id == null) falta.push("proyecto");
  if (c.concepto_id == null) falta.push("concepto");
  return falta;
}

export type Herencia = { proyecto_id: number | null; area_id: number | null; solicitante: string };

/**
 * Con qué arranca una fila nueva, para no volver a elegir lo mismo en cada
 * comprobante: el proyecto, el área y el solicitante de la última fila que se
 * llenó. En un memo, área y solicitante son siempre los de quien viajó.
 */
export function herencia(
  filas: { proyecto_id: number | null; area_id: number | null; solicitante: string; descartado: boolean }[],
  tipo: "memo" | "caja",
  persona: { nombre: string; area_id: number | null },
  /** El proyecto del memo de entrega: con él arranca la primera fila. */
  proyectoDelMemo: number | null = null,
): Herencia {
  const ultima = [...filas].reverse().find((f) => !f.descartado && (f.proyecto_id != null || f.area_id != null || f.solicitante));
  if (tipo === "memo") {
    return { proyecto_id: ultima?.proyecto_id ?? proyectoDelMemo, area_id: persona.area_id, solicitante: persona.nombre };
  }
  return { proyecto_id: ultima?.proyecto_id ?? null, area_id: ultima?.area_id ?? null, solicitante: ultima?.solicitante ?? "" };
}

const CORTOS: Record<string, string> = {
  FACTURA: "Factura",
  RHE: "Rec. honorarios",
  BOLETA: "Boleta",
  PLANILLA_MOVILIDAD: "Planilla movilidad",
  VOUCHER: "Voucher",
  TICKET: "Ticket",
  RECIBO: "Recibo",
  DJ: "Decl. jurada",
  NOTA_CREDITO: "Nota de crédito",
};

/** El nombre corto de un tipo, para fichas y celdas angostas. */
export const tipoCorto = (id: string | null, nombre?: string) => (id ? (CORTOS[id] ?? nombre ?? id) : "Sin tipo");

/** Las fechas del viaje de una entrega de viáticos (cualquiera puede faltar). */
export type Viaje = { viaje_desde: string | null; viaje_hasta: string | null };

/** El comprobante tiene fecha y cae antes o después del viaje. */
export function fueraDelViaje(fecha: string | null, viaje?: Viaje | null): boolean {
  if (!fecha || !viaje) return false;
  return Boolean((viaje.viaje_desde && fecha < viaje.viaje_desde) || (viaje.viaje_hasta && fecha > viaje.viaje_hasta));
}

/**
 * Lo que suman las líneas de una planilla, si no cuadra con su total (null si
 * cuadra o si no hay líneas con monto): delata un monto mal leído.
 */
export function sumaQueNoCuadra(c: { total: number | string | null; detalle?: LineaPlanilla[] }): number | null {
  const montos = (c.detalle ?? []).map((l) => l.monto).filter((m): m is number => m != null);
  if (!montos.length || c.total == null || c.total === "") return null;
  const suma = Math.round(montos.reduce((a, b) => a + b, 0) * 100) / 100;
  return Math.abs(suma - Number(c.total)) > 0.009 ? suma : null;
}

const dia = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;

export type EstadoFila = {
  clave: "descartado" | "leyendo" | "fallido" | "observado" | "falta" | "suma" | "sunat" | "repetido" | "fecha" | "fuera" | "listo";
  texto: string;
  detalle: string;
  /** Pide la atención de quien rinde antes de enviar. */
  porRevisar: boolean;
};

/** Lo que SUNAT dice que hay que mirar (avisa, no bloquea); null si no hay nada. */
export function avisoSunat(s: Sunat | null | undefined): string | null {
  if (!s) return null;
  if (s.estado === "nota") return s.notas.every((n) => n.tipo === "08") ? "Tiene nota de débito" : "Tiene nota de crédito";
  if (s.estado === "baja") return "Dada de baja en SUNAT";
  if (s.estado === "monto") return "Otro monto en SUNAT";
  return null;
}

/** Lo que solo se ve mirando toda la rendición junta, no una fila sola. */
export type AvisosDeLaHoja = {
  /** Filas cuyo comprobante (RUC, serie y número) está más de una vez en la rendición. */
  repetidas: Set<string>;
  /** Filas con una fecha muy lejos de las demás, con qué decir. */
  fechasLejos: Map<string, string>;
};

const MESES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
/** Pasado esto de la fecha del medio, una fecha probablemente se leyó mal (el año, casi siempre). */
const DIAS_LEJOS = 90;

export function avisosDeLaHoja(
  filas: { id: string; ruc?: string; serie?: string; numero: string; fecha: string | null; descartado: boolean }[],
): AvisosDeLaHoja {
  const vivas = filas.filter((f) => !f.descartado);
  const sinCeros = (t: string) =>
    t
      .trim()
      .toUpperCase()
      .replace(/^0+(?=.)/, "");
  const porClave = new Map<string, string[]>();
  for (const f of vivas) {
    if (!f.ruc || !f.numero) continue;
    const k = `${f.ruc}|${sinCeros(f.serie ?? "")}|${sinCeros(f.numero)}`;
    porClave.set(k, [...(porClave.get(k) ?? []), f.id]);
  }
  const repetidas = new Set([...porClave.values()].filter((ids) => ids.length > 1).flat());

  const fechasLejos = new Map<string, string>();
  const conFecha = vivas.filter((f) => f.fecha).sort((a, b) => a.fecha!.localeCompare(b.fecha!));
  // Con pocas fechas no hay un «lo normal» contra qué comparar.
  if (conFecha.length >= 3) {
    const medio = conFecha[Math.floor(conFecha.length / 2)].fecha!;
    const t = (iso: string) => Date.parse(`${iso}T12:00:00Z`);
    const texto = `Las demás son de ${MESES[Number(medio.slice(5, 7)) - 1]} ${medio.slice(0, 4)}`;
    for (const f of conFecha) if (Math.abs(t(f.fecha!) - t(medio)) > DIAS_LEJOS * 86_400_000) fechasLejos.set(f.id, texto);
  }
  return { repetidas, fechasLejos };
}

/** En qué está una fila, en el orden en que importa: lo que bloquea primero. */
export function estadoFila(
  c: FilaParaRevisar & { id?: string; observacion?: string; via?: string | null; detalle?: LineaPlanilla[]; sunat?: Sunat | null },
  archivo?: { estado_lectura: string; error: string | null; paginas?: number | null; paginas_leidas?: number },
  repetido?: boolean,
  viaje?: Viaje | null,
  hoja?: AvisosDeLaHoja,
): EstadoFila {
  if (c.descartado) return { clave: "descartado", texto: "Descartado", detalle: "", porRevisar: false };
  if (archivo && (archivo.estado_lectura === "pendiente" || archivo.estado_lectura === "procesando")) {
    // Un PDF largo se lee por tandas: se muestra por dónde va.
    const n = archivo.paginas ?? 0;
    const detalle = n > 3 ? `Página ${Math.min((archivo.paginas_leidas ?? 0) + 1, n)} de ${n}` : "";
    return { clave: "leyendo", texto: "Leyendo…", detalle, porRevisar: false };
  }
  if (archivo?.estado_lectura === "fallido") {
    return { clave: "fallido", texto: "No se leyó", detalle: archivo.error ?? "", porRevisar: true };
  }
  if (c.observacion) return { clave: "observado", texto: "Observado", detalle: c.observacion, porRevisar: true };
  const f = faltan(c);
  if (f.length) {
    return { clave: "falta", texto: f.length === 1 ? `Falta ${f[0]}` : `Faltan ${f.length} datos`, detalle: f.join(", "), porRevisar: true };
  }
  const suma = sumaQueNoCuadra(c);
  if (suma != null) {
    return { clave: "suma", texto: "Revisar suma", detalle: `Las líneas suman ${suma.toFixed(2)}`, porRevisar: true };
  }
  const sunat = avisoSunat(c.sunat);
  if (sunat) return { clave: "sunat", texto: sunat, detalle: c.sunat!.mensaje, porRevisar: true };
  if (repetido) return { clave: "repetido", texto: "Repetido", detalle: "Ya está en otra rendición", porRevisar: true };
  if (c.id && hoja?.repetidas.has(c.id)) {
    return { clave: "repetido", texto: "Repetido", detalle: "Está dos veces en esta rendición", porRevisar: true };
  }
  const lejos = c.id ? hoja?.fechasLejos.get(c.id) : undefined;
  if (lejos) return { clave: "fecha", texto: "Revisar fecha", detalle: lejos, porRevisar: true };
  // Avisa, no bloquea: un taxi al aeropuerto la víspera es un gasto del viaje.
  if (fueraDelViaje(c.fecha, viaje)) {
    const periodo = [viaje?.viaje_desde && `del ${dia(viaje.viaje_desde)}`, viaje?.viaje_hasta && `al ${dia(viaje.viaje_hasta)}`].filter(Boolean).join(" ");
    return { clave: "fuera", texto: "Fuera del viaje", detalle: `El viaje fue ${periodo}`, porRevisar: true };
  }
  return { clave: "listo", texto: "Listo", detalle: c.sunat?.estado === "ok" ? "Validado en SUNAT" : c.via === "ia" ? "Leído por IA" : "", porRevisar: false };
}
