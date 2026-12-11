"use client";

import { FallaDeBase } from "../../../shared/supabase/errores-de-base";
import { supabase } from "../../../shared/supabase/supabase";
import type { ParametrosMemo } from "./memos";

/** Lo que administración configura de la plataforma de memos. */

export type UsuarioMemo = {
  correo: string;
  cargo: string;
  ver_kpis: boolean;
  interarea_todas: boolean;
  verifica_cuentas: boolean;
  registra_pagos: boolean;
  activo: boolean;
  unidades: number[];
};

export type Correlativo = { unidad_id: number; anio: number; ultimo: number };

function revisar(r: { error: unknown }) {
  if (r.error) throw new FallaDeBase(r.error as never);
}

export async function leerConfiguracion(): Promise<{ usuarios: UsuarioMemo[]; correlativos: Correlativo[] }> {
  const db = supabase();
  const [usuarios, miembros, correlativos] = await Promise.all([
    db.from("usuarios_memo").select("correo, cargo, ver_kpis, interarea_todas, verifica_cuentas, registra_pagos, activo").order("correo"),
    db.from("miembros_unidad").select("correo, unidad_id"),
    db.from("correlativos").select("unidad_id, anio, ultimo"),
  ]);
  for (const r of [usuarios, miembros, correlativos]) revisar(r);
  const porCorreo = new Map<string, number[]>();
  for (const m of miembros.data ?? []) porCorreo.set(m.correo, [...(porCorreo.get(m.correo) ?? []), m.unidad_id]);
  return {
    usuarios: (usuarios.data ?? []).map((u) => ({ ...u, unidades: porCorreo.get(u.correo) ?? [] })),
    correlativos: (correlativos.data ?? []) as Correlativo[],
  };
}

export async function guardarUnidad(id: number, cambios: { requiere_aprobacion?: boolean; jefe_correo?: string | null; suplente_correo?: string | null }) {
  revisar(await supabase().from("unidades").update(cambios).eq("id", id));
}

/** Encender o apagar una función de INROMEMOS, o cambiar el corte y los plazos (solo administración). */
export async function guardarParametros(cambios: Partial<ParametrosMemo>) {
  revisar(await supabase().from("parametros_memo").update(cambios).eq("id", 1));
}

/** Activar o desactivar un tipo de memo (por ejemplo, la entrega de viáticos). */
export async function activarTipo(codigo: string, activo: boolean) {
  revisar(await supabase().from("tipos_memo").update({ activo }).eq("codigo", codigo));
}

export async function guardarSemilla(unidadId: number, anio: number, ultimo: number) {
  revisar(await supabase().from("correlativos").upsert({ unidad_id: unidadId, anio, ultimo }));
}

export async function agregarUsuario(correo: string) {
  revisar(await supabase().from("usuarios_memo").insert({ correo }));
}

export async function guardarUsuario(correo: string, cambios: Partial<Omit<UsuarioMemo, "correo" | "unidades">>) {
  revisar(await supabase().from("usuarios_memo").update(cambios).eq("correo", correo));
}

export async function ponerEnUnidad(correo: string, unidadId: number) {
  revisar(await supabase().from("miembros_unidad").insert({ correo, unidad_id: unidadId }));
}

export async function sacarDeUnidad(correo: string, unidadId: number) {
  revisar(await supabase().from("miembros_unidad").delete().eq("correo", correo).eq("unidad_id", unidadId));
}

// ---------------------------------------------------------------------------
// Envío directo por tipo de memo: lo que una persona emite sin pasar por su jefe
// ---------------------------------------------------------------------------

export type PermisoTipo = {
  id: number;
  correo: string;
  unidad_id: number;
  tipo_codigo: string;
  /** Sin tope: cualquier monto. */
  tope: number | null;
  tope_moneda: "PEN" | "USD" | "EUR";
  /** Último día en que vale (aaaa-mm-dd). */
  hasta: string | null;
  nota: string;
  activo: boolean;
  creado_por: string;
  cambiado_por: string;
  cambiado_en: string;
};

export type NuevoPermiso = Pick<PermisoTipo, "correo" | "unidad_id" | "tipo_codigo" | "tope" | "tope_moneda" | "hasta" | "nota">;

export async function leerPermisosTipo(): Promise<PermisoTipo[]> {
  const r = await supabase()
    .from("permisos_tipo")
    .select("id, correo, unidad_id, tipo_codigo, tope, tope_moneda, hasta, nota, activo, creado_por, cambiado_por, cambiado_en")
    .order("correo")
    .order("tipo_codigo");
  revisar(r);
  return (r.data ?? []).map((p) => ({ ...p, tope: p.tope == null ? null : Number(p.tope) })) as PermisoTipo[];
}

/** Da el permiso; si ya existía (apagado), lo vuelve a encender con los datos nuevos. */
export async function darPermisoTipo(p: NuevoPermiso) {
  revisar(
    await supabase()
      .from("permisos_tipo")
      .upsert({ ...p, activo: true }, { onConflict: "correo,unidad_id,tipo_codigo" }),
  );
}

/** Los permisos no se borran: se apagan, y queda quién lo hizo. */
export async function cambiarPermisoTipo(id: number, cambios: Partial<Pick<PermisoTipo, "activo" | "tope" | "tope_moneda" | "hasta" | "nota">>) {
  revisar(await supabase().from("permisos_tipo").update(cambios).eq("id", id));
}

// ---------------------------------------------------------------------------
// La copia de INROCONTA: cuándo se trajo y cuánto hay
// ---------------------------------------------------------------------------

export type Corrida = {
  id: number;
  job: string;
  iniciada_en: string;
  terminada_en: string | null;
  resultado: "OK" | "PARCIAL" | "ERROR" | null;
  filas: number | null;
  error: string | null;
};

export type EstadoInroconta = {
  ultimas: Record<"padron" | "ssco" | "sire", Corrida | null>;
  contribuyentes: number;
  ssco: number;
  sire: number;
};

export async function leerInroconta(): Promise<EstadoInroconta> {
  const db = supabase();
  const contar = async (tabla: string, filtro?: [string, boolean]) => {
    let q = db.from(tabla).select("*", { count: "exact", head: true });
    if (filtro) q = q.eq(filtro[0], filtro[1]);
    const r = await q;
    revisar(r);
    return r.count ?? 0;
  };
  const [corridas, contribuyentes, ssco, sire] = await Promise.all([
    db
      .from("corridas")
      .select("id, job, iniciada_en, terminada_en, resultado, filas, error")
      .like("job", "inroconta-%")
      .order("iniciada_en", { ascending: false })
      .limit(30),
    contar("contribuyentes"),
    contar("contribuyentes", ["ssco", true]),
    contar("sire_comprobantes"),
  ]);
  revisar(corridas);
  const ultima = (c: string) => ((corridas.data ?? []) as Corrida[]).find((x) => x.job === `inroconta-${c}`) ?? null;
  return { ultimas: { padron: ultima("padron"), ssco: ultima("ssco"), sire: ultima("sire") }, contribuyentes, ssco, sire };
}

/** Trae ahora padrón, SSCO y SIRE de INROCONTA (función «inroconta»). */
export async function traerDeInroconta(): Promise<Record<string, { filas?: number; error?: string }>> {
  const { data, error } = await supabase().functions.invoke("inroconta", { body: {} });
  if (error) {
    const cuerpo = await (error as { context?: Response }).context?.json?.().catch(() => null);
    throw new Error(cuerpo?.error ?? "No se pudo traer los datos de INROCONTA.");
  }
  return (data as { resultado: Record<string, { filas?: number; error?: string }> }).resultado;
}

/** Un token nuevo para InroPay: se muestra una vez; la base guarda solo su huella. */
export async function generarTokenInroPay(): Promise<string> {
  const { data, error } = await supabase().functions.invoke("inropay", { body: { accion: "token" } });
  if (error) throw new Error("No se pudo generar el token de InroPay.");
  return (data as { token: string }).token;
}

export type Salud = { pendientes: number; errores: number; ultimoError: string | null; corridas: Corrida[] };

/** Cómo va el sistema: correos por salir o con error, y lo último que corrió. */
export async function leerSalud(): Promise<Salud> {
  const db = supabase();
  const [pend, err, ultimo, corridas] = await Promise.all([
    db.from("avisos").select("*", { count: "exact", head: true }).eq("estado", "pendiente"),
    db.from("avisos").select("*", { count: "exact", head: true }).eq("estado", "error"),
    db.from("avisos").select("error").eq("estado", "error").order("creado_en", { ascending: false }).limit(1).maybeSingle(),
    db.from("corridas").select("id, job, iniciada_en, terminada_en, resultado, filas, error").order("iniciada_en", { ascending: false }).limit(8),
  ]);
  return {
    pendientes: pend.count ?? 0,
    errores: err.count ?? 0,
    ultimoError: (ultimo.data as { error?: string } | null)?.error ?? null,
    corridas: (corridas.data ?? []) as Corrida[],
  };
}
