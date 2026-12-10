"use client";

/**
 * Lee del servidor y deja una copia en el teléfono; sin señal, devuelve la
 * última copia (si hay). Para lo que hace falta para abrir algo en obra: las
 * cajas propias y las entregas de viáticos por rendir.
 */
export async function conCopia<T>(clave: string, leer: () => Promise<T>): Promise<T> {
  try {
    const valor = await leer();
    try {
      localStorage.setItem(`inroscan.copia.${clave}`, JSON.stringify(valor));
    } catch {
      // lleno o bloqueado: se sigue sin copia
    }
    return valor;
  } catch (e) {
    const copia = localStorage.getItem(`inroscan.copia.${clave}`);
    if (copia == null) throw e;
    return JSON.parse(copia) as T;
  }
}
