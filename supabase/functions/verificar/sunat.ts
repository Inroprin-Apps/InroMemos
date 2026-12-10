/**
 * Lo que dice SUNAT de cada comprobante, preguntado a INROCONTA
 * (POST /api/apps/inromemos/verificar, hasta 100 por pedido), sin base ni
 * red: qué se le manda, en tandas, y qué se guarda en `comprobantes.sunat`.
 */

/** Lo de una fila que sirve para preguntar. */
export type FilaParaVerificar = {
  id: string;
  ruc: string;
  tipo_comprobante_id: string | null;
  serie: string;
  numero: string;
  total: number | string | null;
  sunat: unknown;
};

export type Pedido = { ruc: string; tipo: string; serie: string; numero: string; total: number | null };

/** Lo que responde INROCONTA por comprobante (src/modules/apps/domain/verification.ts allá). */
export type Respuesta = {
  estado: string;
  mensaje: string;
  total_sunat: number | null;
  notas: { tipo: string; serie: string; numero: string; moneda: string | null; total: number | null }[];
  pdf_drive_id: string | null;
  proveedor: { ruc: string; razon_social: string | null; estado: string | null; condicion: string | null } | null;
};

/** Lo que se guarda en la fila: lo mismo, sin la hora (así solo se escribe cuando cambia). */
export type Sunat = {
  estado: string;
  mensaje: string;
  total: number | null;
  notas: Respuesta["notas"];
  pdf: string | null;
  proveedor: { razon_social: string | null; estado: string | null; condicion: string | null } | null;
};

/** Cuántos van en cada pedido: el tope de INROCONTA. */
export const POR_PEDIDO = 100;

/** Solo se pregunta por lo que tiene RUC, serie y número: una planilla o una DJ no están en SUNAT. */
export const verificable = (f: FilaParaVerificar) => /^\d{11}$/.test(f.ruc) && !!f.serie && !!f.numero;

export function pedido(f: FilaParaVerificar): Pedido {
  const total = f.total == null || f.total === "" ? null : Number(f.total);
  return {
    ruc: f.ruc,
    tipo: f.tipo_comprobante_id ?? "",
    serie: f.serie,
    numero: f.numero,
    total: Number.isFinite(total) ? total : null,
  };
}

export function tandas<T>(lista: T[], n = POR_PEDIDO): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < lista.length; i += n) out.push(lista.slice(i, i + n));
  return out;
}

export function aGuardar(r: Respuesta): Sunat {
  return {
    estado: String(r.estado ?? ""),
    mensaje: String(r.mensaje ?? ""),
    total: r.total_sunat ?? null,
    notas: Array.isArray(r.notas) ? r.notas : [],
    pdf: r.pdf_drive_id ?? null,
    proveedor: r.proveedor
      ? { razon_social: r.proveedor.razon_social, estado: r.proveedor.estado, condicion: r.proveedor.condicion }
      : null,
  };
}

/** Igual por contenido, sin importar el orden de las claves (jsonb las reordena). */
export function mismo(a: unknown, b: unknown): boolean {
  const orden = (x: unknown): unknown =>
    Array.isArray(x)
      ? x.map(orden)
      : x && typeof x === "object"
      ? Object.fromEntries(Object.entries(x).sort(([p], [q]) => p.localeCompare(q)).map(([k, v]) => [k, orden(v)]))
      : x;
  return JSON.stringify(orden(a)) === JSON.stringify(orden(b));
}

/** Pregunta una tanda a INROCONTA; las respuestas vienen en el mismo orden. */
export async function preguntar(
  hacer: typeof fetch,
  base: string,
  token: string,
  lista: Pedido[],
): Promise<Respuesta[]> {
  const r = await hacer(`${base.replace(/\/+$/, "")}/api/apps/inromemos/verificar`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
    body: JSON.stringify({ comprobantes: lista }),
    signal: AbortSignal.timeout(30_000),
  });
  if (!r.ok) {
    const texto = (await r.text()).slice(0, 200);
    throw new Error(
      r.status === 401
        ? "INROCONTA no reconoce el token de INROMEMOS (APPS_DATOS_TOKENS)."
        : r.status === 404
        ? "INROCONTA todavía no tiene la verificación publicada."
        : `INROCONTA respondió ${r.status}: ${texto}`,
    );
  }
  const j = await r.json();
  if (!Array.isArray(j?.resultados) || j.resultados.length !== lista.length) {
    throw new Error("INROCONTA respondió algo que no calza con lo pedido.");
  }
  return j.resultados as Respuesta[];
}
