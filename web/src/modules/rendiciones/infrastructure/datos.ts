"use client";

import { FallaDeBase, exigir } from "../../../shared/supabase/errores-de-base";
import { type DatosNueva, yaCreada } from "../application/por-crear";
import { supabase } from "../../../shared/supabase/supabase";
import type { Archivo, Caja, Catalogos, Comprobante, Rendicion } from "../../../shared/tipos";
import { pedirValoracion } from "../../../shared/valoracion";

/**
 * Todo lo que la app le pide a la base, en un solo lugar. Cada función lanza
 * FallaDeBase con un mensaje ya listo para mostrar.
 */

export async function leerCatalogos(): Promise<Catalogos> {
  const db = supabase();
  const [empresas, areas, proyectos, tipos, conceptos] = await Promise.all([
    db.from("empresas").select("id, nombre, activo").order("nombre"),
    db.from("areas").select("id, nombre, activo").order("orden"),
    db.from("proyectos").select("id, nombre, activo, confirmado, propuesto_por").order("nombre"),
    db.from("tipos_comprobante").select("id, nombre, sustenta, orden, activo").order("orden"),
    db.from("conceptos").select("id, nombre, categoria, subcategoria, activo").order("nombre"),
  ]);
  return {
    empresas: exigir(empresas),
    areas: exigir(areas),
    proyectos: exigir(proyectos),
    tipos: exigir(tipos),
    conceptos: exigir(conceptos),
  };
}

// La línea del memo de entrega: de ahí salen las fechas del viaje y el proyecto.
// Si quien mira no puede ver esa línea, llega nula y no pasa nada.
const ENTREGA = "entrega:lineas_pago!linea_entrega_id(viaje_desde, viaje_hasta, proyecto_id)";

export type FilaResumen = Pick<
  Comprobante,
  "total" | "tipo_comprobante_id" | "descartado" | "fecha" | "numero" | "proyecto_id" | "concepto_id" | "moneda" | "observacion"
>;
export type RendicionConResumen = Rendicion & {
  comprobantes: FilaResumen[];
  caja: { numero: string } | null;
  responsable: { nombre: string; correo: string } | null;
};

/** Las rendiciones que quien está dentro puede ver: las suyas, o todas si es administración. */
/** Supabase entrega a lo más 1000 filas por pedido: se piden por páginas hasta la última. */
const PAGINA = 1000;

export async function leerRendiciones(): Promise<RendicionConResumen[]> {
  const todas: RendicionConResumen[] = [];
  for (let desde = 0; ; desde += PAGINA) {
    const r = await supabase()
      .from("rendiciones")
      .select(
        `*, caja:cajas(numero), responsable:personas(nombre, correo), ${ENTREGA}, comprobantes(total, tipo_comprobante_id, descartado, fecha, numero, proyecto_id, concepto_id, moneda, observacion)`,
      )
      .order("creado_en", { ascending: false })
      .order("id")
      .range(desde, desde + PAGINA - 1);
    const filas = exigir(r) as RendicionConResumen[];
    todas.push(...filas);
    if (filas.length < PAGINA) return todas;
  }
}

/**
 * La «versión» de las rendiciones que ve esta persona (cuántas hay, de cuándo
 * es el último cambio, lo mismo de sus comprobantes): si no cambió, no se
 * vuelven a bajar. Null si no se pudo saber: entonces se bajan.
 */
export async function leerVersionRendiciones(): Promise<string | null> {
  const r = await supabase().rpc("version_rendiciones");
  return r.error ? null : ((r.data as string | null) ?? null);
}

export async function leerMisCajas(uid: string): Promise<Caja[]> {
  const r = await supabase()
    .from("cajas")
    .select("id, numero, empresa_id, area_id, administrador_id, monto_fondo, activa")
    .eq("administrador_id", uid)
    .eq("activa", true)
    .order("numero");
  return exigir(r);
}

/** Un memo de viáticos por abrir; el id se elige acá para poder abrirlo también sin señal (por-crear.ts). */
export function datosMemo(datos: {
  numero_memo: string;
  monto: number;
  fecha_solicitud: string;
  empresa_id: number;
  responsable_id: string;
  /** La persona del memo de entrega de viáticos de la plataforma: la base toma de ahí número, monto y a nombre de quién. */
  linea_entrega_id?: string;
}): DatosNueva {
  return { id: crypto.randomUUID(), tipo: "memo", ...datos };
}

/** El correlativo, el fondo y el responsable los pone la base desde la caja. */
export function datosReposicion(caja: Caja, uid: string): DatosNueva {
  return { id: crypto.randomUUID(), tipo: "caja", caja_id: caja.id, empresa_id: caja.empresa_id, responsable_id: uid, monto: caja.monto_fondo ?? 0 };
}

/** Crea la rendición. Si ya existía con ese id (la respuesta de un intento anterior se perdió), ya está. */
export async function insertarRendicion(d: DatosNueva): Promise<void> {
  const r = await supabase().from("rendiciones").insert(d);
  if (yaCreada(r.error)) return;
  if (r.error) throw new FallaDeBase(r.error);
}

export type DatosRendicion = {
  rendicion: Rendicion & { responsable: { nombre: string; correo: string } | null };
  caja: Caja | null;
  comprobantes: Comprobante[];
  archivos: Archivo[];
};

export async function leerRendicion(id: string): Promise<DatosRendicion> {
  const db = supabase();
  const [rendicion, comprobantes, archivos] = await Promise.all([
    db.from("rendiciones").select(`*, responsable:personas(nombre, correo), ${ENTREGA}`).eq("id", id).single(),
    db.from("comprobantes").select("*").eq("rendicion_id", id).order("creado_en").order("pagina"),
    db.from("archivos").select("id, ruta, drive_id, tipo_mime, estado_lectura, error, paginas, paginas_leidas").eq("rendicion_id", id),
  ]);
  const r = exigir(rendicion) as DatosRendicion["rendicion"];
  let caja: Caja | null = null;
  if (r.caja_id != null) {
    caja = exigir(await db.from("cajas").select("*").eq("id", r.caja_id).single()) as Caja;
  }
  return {
    rendicion: r,
    caja,
    comprobantes: exigir(comprobantes) as Comprobante[],
    archivos: exigir(archivos) as Archivo[],
  };
}

export type CambiosComprobante = Partial<
  Pick<
    Comprobante,
    | "fecha"
    | "tipo_comprobante_id"
    | "serie"
    | "numero"
    | "ruc"
    | "proveedor"
    | "proyecto_id"
    | "area_id"
    | "solicitante"
    | "concepto_id"
    | "descripcion"
    | "total"
    | "moneda"
    | "descartado"
    | "observacion"
  >
>;

export async function agregarComprobante(rendicion_id: string, inicial: CambiosComprobante): Promise<Comprobante> {
  const r = await supabase()
    .from("comprobantes")
    // client_id: si la red se corta después de guardar y se reintenta, la
    // base reconoce el mismo comprobante en vez de crear otro.
    .insert({ rendicion_id, client_id: crypto.randomUUID(), ...inicial })
    .select("*")
    .single();
  return exigir(r) as Comprobante;
}

export async function cambiarComprobante(id: string, cambios: CambiosComprobante): Promise<Comprobante> {
  const r = await supabase().from("comprobantes").update(cambios).eq("id", id).select("*").single();
  return exigir(r) as Comprobante;
}

export async function cambiarRendicion(
  id: string,
  cambios: Partial<Pick<Rendicion, "no_sustentan" | "fecha_solicitud" | "monto" | "numero_memo">>,
): Promise<Rendicion> {
  const r = await supabase().from("rendiciones").update(cambios).eq("id", id).select("*").single();
  return exigir(r) as Rendicion;
}

/**
 * El proyecto con ese nombre; si no está en la lista, lo crea «por confirmar»
 * para que quien rinde no se quede esperando a administración.
 */
export async function proponerProyecto(nombre: string): Promise<number> {
  return exigir(await supabase().rpc("proponer_proyecto", { nombre })) as number;
}

/** La razón social de un RUC según el padrón de SUNAT (copia de INROCONTA); nula si no está. */
export async function razonSocial(ruc: string): Promise<string | null> {
  if (!/^(10|15|17|20)\d{9}$/.test(ruc)) return null;
  const { data } = await supabase().from("contribuyentes").select("razon_social").eq("ruc", ruc).maybeSingle();
  return (data as { razon_social: string | null } | null)?.razon_social?.trim() || null;
}

/** La base sube la versión y bloquea la edición hasta que administración la revise. */
export async function enviar(id: string): Promise<Rendicion> {
  const r = await supabase().from("rendiciones").update({ estado: "enviada" }).eq("id", id).select("*").single();
  const rendicion = exigir(r) as Rendicion;
  pedirValoracion({ accion: "rendir", rendicion_id: rendicion.id });
  return rendicion;
}

/** El mismo cambio a varias filas a la vez (asignar proyecto, descartar…). */
export async function cambiarComprobantes(ids: string[], cambios: CambiosComprobante): Promise<Comprobante[]> {
  const r = await supabase().from("comprobantes").update(cambios).in("id", ids).select("*");
  return exigir(r) as Comprobante[];
}

export type EntradaHistorial = {
  id: number;
  tabla: "rendiciones" | "comprobantes" | "archivos";
  fila: string;
  accion: "crear" | "cambiar" | "borrar";
  cambios: Record<string, unknown>;
  actor: string | null;
  en: string;
};

export async function leerHistorial(rendicionId: string): Promise<EntradaHistorial[]> {
  const r = await supabase()
    .from("historial")
    .select("id, tabla, fila, accion, cambios, actor, en")
    .eq("rendicion_id", rendicionId)
    .order("en", { ascending: false })
    .limit(300);
  return exigir(r) as EntradaHistorial[];
}

/**
 * Pide a la función «verificar» lo que dice SUNAT de los comprobantes de la
 * rendición (vía INROCONTA). Devuelve cuántas filas cambiaron; 0 si la
 * conexión con INROCONTA aún no está configurada.
 */
export async function verificarEnSunat(rendicionId: string): Promise<number> {
  const { data, error } = await supabase().functions.invoke("verificar", { body: { rendicion_id: rendicionId } });
  if (error) throw error;
  return (data as { cambiados?: number } | null)?.cambiados ?? 0;
}

/** Comprobantes de esta rendición que también aparecen (mismo RUC y número) en otra. */
export async function leerRepetidos(rendicionId: string): Promise<Map<string, string>> {
  const r = await supabase().from("comprobantes_repetidos").select("id, repetido_en").eq("rendicion_id", rendicionId);
  return new Map((exigir(r) as { id: string; repetido_en: string }[]).map((x) => [x.id, x.repetido_en]));
}

/** Nombres de personas por id. Quien no es administración solo se ve a sí mismo. */
export async function leerNombres(): Promise<Map<string, string>> {
  const r = await supabase().from("personas").select("id, nombre, correo");
  return new Map((exigir(r) as { id: string; nombre: string; correo: string }[]).map((p) => [p.id, p.nombre || p.correo]));
}

/** Administración devuelve una rendición con observaciones o la aprueba. */
export async function decidirRendicion(id: string, estado: "observada" | "aprobada", observacion: string): Promise<Rendicion> {
  const r = await supabase().from("rendiciones").update({ estado, observacion }).eq("id", id).select("*").single();
  return exigir(r) as Rendicion;
}
