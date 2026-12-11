import { describe, expect, it } from "vitest";
import { arbolDelArea, nombrePropio, type Trabajador } from "./trabajadores";

const t = (dni: string, nombre: string, jefe_dni: string | null = null): Trabajador => ({
  dni,
  codigo: null,
  nombre,
  irp: null,
  empresa_planilla: null,
  empresa: null,
  area_id: 1,
  area_origen: "",
  subarea: "",
  puesto: "",
  sede: "",
  correo: null,
  jefe_dni,
  activo: true,
  revisar: "",
  actualizado_por: "",
  actualizado_en: "",
});

describe("trabajadores", () => {
  it("nombre propio sin gritar", () => {
    expect(nombrePropio("GARCIA ROSELL, RODRIGO")).toBe("Garcia Rosell, Rodrigo");
    expect(nombrePropio("ZEPPILLI HOLYOAK, GEAN-FRANCO")).toBe("Zeppilli Holyoak, Gean-Franco");
    expect(nombrePropio("ÑAUPARI, ÁNGEL")).toBe("Ñaupari, Ángel");
  });

  it("el área se lee como organigrama: jefe y debajo su equipo", () => {
    const gente = [t("3", "C", "1"), t("2", "B"), t("1", "A", "9"), t("4", "D", "3")];
    expect(arbolDelArea(gente).map((x) => `${x.nivel}${x.t.nombre}`)).toEqual(["0A", "1C", "2D", "0B"]);
  });

  it("un círculo de jefes no esconde a nadie", () => {
    const gente = [t("1", "A", "2"), t("2", "B", "1")];
    expect(arbolDelArea(gente)).toHaveLength(2);
  });
});
