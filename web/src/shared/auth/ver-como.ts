"use client";

import { BASE_PATH } from "../config/base";
import { FallaDeBase } from "../supabase/errores-de-base";
import { salir } from "./sesion";
import { supabase } from "../supabase/supabase";

/**
 * «Ver como…» (solo superadmin): entrar como otra persona para probar lo que
 * ve y puede hacer, con sus permisos reales. Lo que se hace así queda en las
 * bitácoras con «suplantado_por». La base y la función «ver-como» lo exigen.
 */

export type ParaVerComo = { id: string; correo: string; nombre: string; area: string; es_administracion: boolean; activo: boolean };
export type MiSuplantacion = { real_correo: string; real_nombre: string; hasta: string };

export async function leerParaVerComo(): Promise<ParaVerComo[]> {
  const { data, error } = await supabase().rpc("personas_para_ver_como");
  if (error) throw new FallaDeBase(error as never);
  return (data ?? []) as ParaVerComo[];
}

/** Cambia la sesión de este navegador por la de la otra persona y recarga. */
export async function empezarVerComo(correo: string): Promise<void> {
  const cliente = supabase();
  const { data, error } = await cliente.functions.invoke("ver-como", { body: { correo } });
  if (error || !data?.token_hash) {
    const cuerpo = await (error as { context?: Response } | null)?.context?.json?.().catch(() => null);
    throw new Error(cuerpo?.error ?? data?.error ?? "No se pudo entrar como esa persona.");
  }
  // La sesión propia se cierra (y se revoca) antes de abrir la prestada.
  await salir();
  const v = await cliente.auth.verifyOtp({ token_hash: data.token_hash as string, type: "magiclink" });
  if (v.error) throw new Error(v.error.message);
  const r = await cliente.rpc("reclamar_suplantacion", { sid: data.id });
  if (r.error) {
    await salir();
    throw new FallaDeBase(r.error as never);
  }
  // Recarga completa: nada de la sesión anterior queda en memoria.
  window.location.replace(`${BASE_PATH}/`);
}

/** Si esta sesión es prestada: de quién y hasta cuándo. */
export async function leerMiSuplantacion(): Promise<MiSuplantacion | null> {
  const { data, error } = await supabase().rpc("mi_suplantacion");
  if (error) return null;
  return ((data ?? []) as MiSuplantacion[])[0] ?? null;
}

/** Termina la sesión prestada y vuelve a la pantalla de ingreso. */
export async function volverAMiCuenta(): Promise<void> {
  await supabase().rpc("terminar_suplantacion");
  await salir();
  // Recarga completa: nada de la sesión anterior queda en memoria.
  window.location.replace(`${BASE_PATH}/`);
}
