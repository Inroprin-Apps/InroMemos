"use client";

import { FallaDeBase } from "./errores-de-base";
import { supabase } from "./supabase";

/**
 * La base de trabajadores: quién trabaja, en qué área y con qué jefe. La ven
 * y la editan administración y quien tenga el rol de personal; la base lo
 * exige (estas funciones fallan con un mensaje claro si no).
 */

export type Empresa = "INROPRIN" | "INROPLAS";

export type Trabajador = {
  dni: string;
  codigo: string | null;
  nombre: string;
  empresa_planilla: Empresa | null;
  empresa: Empresa | null;
  area_id: number | null;
  area_origen: string;
  subarea: string;
  puesto: string;
  sede: string;
  correo: string | null;
  jefe_dni: string | null;
  activo: boolean;
  revisar: string;
  actualizado_por: string;
  actualizado_en: string;
};

export type DatosTrabajador = Omit<Trabajador, "area_origen" | "actualizado_por" | "actualizado_en">;

export type CambioTrabajador = {
  id: number;
  cuando: string;
  quien: string;
  /** Si lo hizo un superadmin «viendo como» esta persona. */
  suplantado_por: string | null;
  cambios: Record<string, { antes: unknown; despues: unknown }>;
};

function exigir<T>({ data, error }: { data: T | null; error: unknown }): T {
  if (error || data == null) throw new FallaDeBase(error as never);
  return data;
}

export async function leerTrabajadores(): Promise<Trabajador[]> {
  return exigir(await supabase().from("trabajadores").select("*").order("nombre")) as Trabajador[];
}

export async function crearTrabajador(t: DatosTrabajador): Promise<Trabajador> {
  return exigir(await supabase().from("trabajadores").insert(t).select("*").single()) as Trabajador;
}

export async function cambiarTrabajador(dni: string, cambios: Partial<DatosTrabajador>): Promise<Trabajador> {
  return exigir(await supabase().from("trabajadores").update(cambios).eq("dni", dni).select("*").single()) as Trabajador;
}

export async function leerCambiosTrabajador(dni: string): Promise<CambioTrabajador[]> {
  return exigir(
    await supabase().from("trabajadores_cambios").select("id, cuando, quien, suplantado_por, cambios").eq("dni", dni).order("cuando", { ascending: false }).limit(50),
  ) as CambioTrabajador[];
}

/** «GARCIA ROSELL, RODRIGO» → «Garcia Rosell, Rodrigo», para leer sin gritar. */
export function nombrePropio(nombre: string): string {
  return nombre.toLocaleLowerCase("es-PE").replace(/(^|[\s,(-])(\p{L})/gu, (_, a: string, b: string) => a + b.toLocaleUpperCase("es-PE"));
}

/** Cómo se ordena un área: primero quien no tiene jefe dentro del área, y debajo su equipo. */
export function arbolDelArea(gente: Trabajador[]): { t: Trabajador; nivel: number }[] {
  const dnis = new Set(gente.map((t) => t.dni));
  const hijos = new Map<string, Trabajador[]>();
  const raices: Trabajador[] = [];
  for (const t of gente) {
    if (t.jefe_dni && dnis.has(t.jefe_dni)) hijos.set(t.jefe_dni, [...(hijos.get(t.jefe_dni) ?? []), t]);
    else raices.push(t);
  }
  // Quien tiene equipo va antes; después, por nombre.
  const orden = (a: Trabajador, b: Trabajador) =>
    Number(hijos.has(b.dni)) - Number(hijos.has(a.dni)) || a.nombre.localeCompare(b.nombre, "es");
  const fuera: { t: Trabajador; nivel: number }[] = [];
  const vistos = new Set<string>();
  const poner = (t: Trabajador, nivel: number) => {
    if (vistos.has(t.dni)) return;
    vistos.add(t.dni);
    fuera.push({ t, nivel });
    for (const h of [...(hijos.get(t.dni) ?? [])].sort(orden)) poner(h, nivel + 1);
  };
  for (const r of raices.sort(orden)) poner(r, 0);
  // Si quedara un círculo de jefes (la base no lo deja), igual se muestran.
  for (const t of [...gente].sort(orden)) poner(t, 0);
  return fuera;
}
