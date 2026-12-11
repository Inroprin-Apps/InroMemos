import { describe, expect, it } from "vitest";
import { PARAMETROS_POR_DEFECTO, type CatalogosMemo, type TipoMemo, type Unidad } from "../infrastructure/memos";
import type { PermisoTipo, UsuarioMemo } from "../infrastructure/memos-admin";
import { revisarConfiguracion } from "./revision-config";

const area = (id: number, nombre: string, x: Partial<Unidad> = {}): Unidad => ({
  id,
  empresa_id: 1,
  codigo: nombre.toUpperCase(),
  nombre,
  requiere_aprobacion: true,
  jefe_correo: "jefa@x.com",
  irp: null,
  suplente_correo: "supl@x.com",
  activo: true,
  empresa: { nombre: "INROPRIN", codigo: "INR" },
  ...x,
});
const usuario = (correo: string, x: Partial<UsuarioMemo> = {}): UsuarioMemo => ({
  correo,
  cargo: "",
  ver_kpis: false,
  interarea_todas: false,
  verifica_cuentas: false,
  registra_pagos: false,
  activo: true,
  unidades: [],
  ...x,
});
const tipo = { codigo: "RR-VIA", nombre: "Reembolso de viáticos", activo: true, lleva_pago: true } as TipoMemo;
const catalogos = (unidades: Unidad[], x: Partial<CatalogosMemo> = {}) => ({
  unidades,
  tipos: [tipo],
  sustentos: [{ id: 1, tipo_codigo: "RR-VIA", documento: "Comprobante", nivel: "obligatorio" as const, condicion: "", umbral: null }],
  parametros: PARAMETROS_POR_DEFECTO,
  ...x,
});
const bien = [usuario("emi@x.com", { unidades: [1] }), usuario("teso@x.com", { registra_pagos: true, verifica_cuentas: true })];

describe("revisión de la configuración", () => {
  it("todo en orden: nada que avisar", () => {
    expect(revisarConfiguracion(catalogos([area(1, "Finanzas")]), bien, [], "2026-12-08")).toEqual([]);
  });
  it("un área sin jefe ni suplente es lo primero", () => {
    const h = revisarConfiguracion(
      catalogos([area(1, "Finanzas"), area(2, "Logística", { jefe_correo: null, suplente_correo: null })]),
      [...bien, usuario("lo@x.com", { unidades: [2] })],
      [],
      "2026-12-08",
    );
    expect(h[0]).toMatchObject({ clave: "sin-jefe", tono: "peligro" });
    expect(h[0].detalle).toContain("Logística (INR)");
  });
  it("sin Tesorería ni verificador, con la función encendida", () => {
    const claves = revisarConfiguracion(catalogos([area(1, "Finanzas")]), [usuario("emi@x.com", { unidades: [1] })], [], "2026-12-08").map((x) => x.clave);
    expect(claves).toEqual(expect.arrayContaining(["sin-tesoreria", "sin-verificador"]));
  });
  it("área sin quien emita, sin suplente, tipo sin sustentos y permiso vencido", () => {
    const permiso = { activo: true, hasta: "2026-11-30" } as PermisoTipo;
    const h = revisarConfiguracion(
      catalogos([area(1, "Finanzas"), area(2, "Obras", { suplente_correo: null })], { sustentos: [] }),
      bien,
      [permiso],
      "2026-12-08",
    );
    expect(h.map((x) => x.clave)).toEqual(["sin-emisor", "sin-suplente", "sin-sustentos", "permisos-vencidos"]);
  });
  it("un jefe que ya no está activo", () => {
    const h = revisarConfiguracion(catalogos([area(1, "Finanzas")]), [...bien, usuario("jefa@x.com", { activo: false })], [], "2026-12-08");
    expect(h.map((x) => x.clave)).toEqual(["jefe-inactivo"]);
  });
  it("las áreas inactivas no cuentan", () => {
    expect(
      revisarConfiguracion(
        catalogos([area(1, "Finanzas"), area(2, "Vieja", { activo: false, jefe_correo: null, suplente_correo: null })]),
        bien,
        [],
        "2026-12-08",
      ),
    ).toEqual([]);
  });
});
