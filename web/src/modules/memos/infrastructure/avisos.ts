"use client";

import { useCallback, useEffect, useState } from "react";
import { supabase } from "../../../shared/supabase/supabase";

/**
 * La campana: los avisos de memos que le llegan a una persona (los mismos que
 * van por correo). La base solo deja leer los propios; administración ve todos,
 * por eso se filtra igual por correo.
 */

export type TipoAviso = "por_aprobar" | "aprobado" | "observado" | "recibido" | "anulado" | "recordatorio_aprobar" | "recordatorio_cargo";

export type AvisoMio = {
  id: number;
  tipo: TipoAviso | string;
  creado_en: string;
  fuera_de_meta: boolean;
  memo_id: string;
  memo: { numero_visible: string | null; asunto: string } | null;
};

const TEXTOS: Record<TipoAviso, string> = {
  por_aprobar: "Espera tu aprobación",
  aprobado: "Te llegó un memo aprobado",
  observado: "Te lo observaron: corrígelo",
  recibido: "Dieron el cargo",
  anulado: "Se anuló",
  recordatorio_aprobar: "Recordatorio: sigue esperando tu aprobación",
  recordatorio_cargo: "Recordatorio: falta tu cargo",
};

export const textoAviso = (tipo: string) => TEXTOS[tipo as TipoAviso] ?? "Novedad en un memo";

export async function leerMisAvisos(correo: string): Promise<AvisoMio[]> {
  const c = `"${correo.replace(/"/g, "")}"`;
  const { data, error } = await supabase()
    .from("avisos")
    .select("id, tipo, creado_en, fuera_de_meta, memo_id, memo:memos(numero_visible, asunto)")
    .or(`para.cs.{${c}},copia.cs.{${c}}`)
    .order("creado_en", { ascending: false })
    .limit(20);
  if (error) throw new Error(error.message);
  return (data ?? []) as unknown as AvisoMio[];
}

/** Llegó después de la última vez que se abrió la campana. */
export const esNuevo = (a: AvisoMio, visto: string) => !visto || Date.parse(a.creado_en) > Date.parse(visto);

const clave = (correo: string) => `inromemos:avisos-vistos:${correo}`;

function leerVisto(correo: string): string {
  try {
    return localStorage.getItem(clave(correo)) ?? "";
  } catch {
    return "";
  }
}

/** Los avisos y cuántos llegaron desde la última vez que se abrió la campana. */
export function useMisAvisos(correo: string) {
  const [avisos, setAvisos] = useState<AvisoMio[] | null>(null);
  const [visto, setVisto] = useState(() => (typeof window === "undefined" ? "" : leerVisto(correo)));

  const cargar = useCallback(() => {
    leerMisAvisos(correo).then(setAvisos, () => setAvisos((a) => a ?? []));
  }, [correo]);

  useEffect(() => {
    cargar();
    const alMirar = () => document.visibilityState === "visible" && cargar();
    document.addEventListener("visibilitychange", alMirar);
    const reloj = setInterval(cargar, 120_000);
    return () => {
      document.removeEventListener("visibilitychange", alMirar);
      clearInterval(reloj);
    };
  }, [correo, cargar]);

  const nuevos = (avisos ?? []).filter((a) => esNuevo(a, visto)).length;
  const marcarVistos = useCallback(() => {
    const ahora = new Date().toISOString();
    try {
      localStorage.setItem(clave(correo), ahora);
    } catch {
      // Sin almacenamiento (modo privado): se vuelve a avisar, nada más.
    }
    setVisto(ahora);
  }, [correo]);

  return { avisos, visto, nuevos, marcarVistos, recargar: cargar };
}
