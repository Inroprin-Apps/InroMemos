import { describe, expect, it } from "vitest";
import { nombreArea, ordenAreas, type Unidad } from "./memos";

const u = (id: number, irp: number | null, activo = true): Unidad => ({
  id,
  empresa_id: 1,
  codigo: `A${id}`,
  nombre: `Área ${id}`,
  requiere_aprobacion: true,
  jefe_correo: null,
  suplente_correo: null,
  activo,
  irp,
  empresa: null,
});

describe("áreas por IRP", () => {
  it("muestra el IRP con dos dígitos", () => {
    expect(nombreArea({ irp: 4, nombre: "Finanzas y gestión corporativa" })).toBe("IRP 04 · Finanzas y gestión corporativa");
    expect(nombreArea({ irp: null, nombre: "Pruebas" })).toBe("Pruebas");
  });
  it("ordena activas por IRP y deja al final las inactivas", () => {
    const orden = [u(1, null), u(2, 15), u(3, 0, false), u(4, 2)].sort(ordenAreas).map((x) => x.id);
    expect(orden).toEqual([4, 2, 1, 3]);
  });
});
