import type { CatalogosMemo } from "../infrastructure/memos";
import type { PermisoTipo, UsuarioMemo } from "../infrastructure/memos-admin";

/**
 * Lo que está mal o a medias en la configuración de memos, para verlo antes de
 * que un memo se trabe: áreas sin quien apruebe o emita, nadie en Tesorería,
 * funciones encendidas sin quien las atienda, permisos vencidos.
 */

export type Hallazgo = { clave: string; tono: "peligro" | "aviso" | "info"; texto: string; detalle?: string };

const lista = (xs: string[], max = 4) => (xs.length <= max ? xs.join(", ") : `${xs.slice(0, max).join(", ")} y ${xs.length - max} más`);

export function revisarConfiguracion(
  c: Pick<CatalogosMemo, "unidades" | "tipos" | "sustentos" | "parametros">,
  usuarios: UsuarioMemo[],
  permisos: PermisoTipo[],
  hoy: string,
): Hallazgo[] {
  const h: Hallazgo[] = [];
  const areas = c.unidades.filter((u) => u.activo);
  const nombre = (u: (typeof areas)[number]) => (u.empresa?.codigo ? `${u.nombre} (${u.empresa.codigo})` : u.nombre);
  const activos = usuarios.filter((u) => u.activo);
  const inactivos = new Set(usuarios.filter((u) => !u.activo).map((u) => u.correo));

  const sinJefe = areas.filter((u) => u.requiere_aprobacion && !u.jefe_correo && !u.suplente_correo);
  if (sinJefe.length)
    h.push({
      clave: "sin-jefe",
      tono: "peligro",
      texto: `${sinJefe.length === 1 ? "1 área necesita" : `${sinJefe.length} áreas necesitan`} aprobación y no tiene${sinJefe.length === 1 ? "" : "n"} jefe ni suplente`,
      detalle: `Sus memos se quedan esperando: ${lista(sinJefe.map(nombre))}.`,
    });

  const conInactivo = areas.filter((u) => [u.jefe_correo, u.suplente_correo].some((x) => x && inactivos.has(x)));
  if (conInactivo.length)
    h.push({
      clave: "jefe-inactivo",
      tono: "aviso",
      texto: "Hay jefes o suplentes que ya no están activos",
      detalle: `Revisa quién aprueba en: ${lista(conInactivo.map(nombre))}.`,
    });

  const conEmisor = new Set(activos.flatMap((u) => u.unidades));
  const sinEmisor = areas.filter((u) => !conEmisor.has(u.id));
  if (sinEmisor.length)
    h.push({
      clave: "sin-emisor",
      tono: "aviso",
      texto: `${sinEmisor.length === 1 ? "1 área no tiene" : `${sinEmisor.length} áreas no tienen`} quién emita memos`,
      detalle: `Solo administración puede emitir ahí: ${lista(sinEmisor.map(nombre))}.`,
    });

  const sinSuplente = areas.filter((u) => u.requiere_aprobacion && u.jefe_correo && !u.suplente_correo);
  if (sinSuplente.length)
    h.push({
      clave: "sin-suplente",
      tono: "info",
      texto: `${sinSuplente.length === 1 ? "1 área no tiene" : `${sinSuplente.length} áreas no tienen`} suplente`,
      detalle: `Si el jefe falta, sus memos esperan: ${lista(sinSuplente.map(nombre))}.`,
    });

  const tiposPago = c.tipos.filter((t) => t.activo && t.lleva_pago);
  if (tiposPago.length && !activos.some((u) => u.registra_pagos))
    h.push({
      clave: "sin-tesoreria",
      tono: "peligro",
      texto: "Nadie registra pagos",
      detalle: "Marca a alguien de Tesorería con «Registra pagos» en Personas: si no, nadie puede marcar un memo como pagado.",
    });

  if (c.parametros.cuenta_verificada_para_pagar && !activos.some((u) => u.verifica_cuentas))
    h.push({
      clave: "sin-verificador",
      tono: "peligro",
      texto: "«Cuenta verificada antes de pagar» está encendido y nadie verifica cuentas",
      detalle: "Un memo con una cuenta nueva no pasaría a InroPay. Marca a alguien con «Verifica cuentas» o apaga la función.",
    });

  const conSustento = new Set(c.sustentos.map((s) => s.tipo_codigo));
  const sinSustento = tiposPago.filter((t) => !conSustento.has(t.codigo));
  if (sinSustento.length)
    h.push({
      clave: "sin-sustentos",
      tono: "info",
      texto: `${sinSustento.length === 1 ? "1 tipo con pago no pide" : `${sinSustento.length} tipos con pago no piden`} ningún sustento`,
      detalle: `Se pueden enviar sin adjuntar nada: ${lista(sinSustento.map((t) => t.nombre))}.`,
    });

  const vencidos = permisos.filter((p) => p.activo && p.hasta && p.hasta < hoy);
  if (vencidos.length)
    h.push({
      clave: "permisos-vencidos",
      tono: "info",
      texto: `${vencidos.length === 1 ? "1 permiso de envío directo venció" : `${vencidos.length} permisos de envío directo vencieron`}`,
      detalle: "Ya no valen; puedes quitarlos o extenderlos en «Envío directo por tipo de memo».",
    });

  const orden = { peligro: 0, aviso: 1, info: 2 };
  return h.sort((a, b) => orden[a.tono] - orden[b.tono]);
}
