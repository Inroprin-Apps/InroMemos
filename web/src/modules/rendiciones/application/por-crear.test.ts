import { beforeEach, describe, expect, it } from "vitest";
import { borradorDe, conPorCrear, crearLasPorCrear, esPorCrear, guardarPorCrear, porCrear, yaCreada, type DatosNueva } from "./por-crear";
import type { RendicionConResumen } from "../infrastructure/datos";

// Vitest corre en Node: un localStorage de mentira basta.
const memoria = new Map<string, string>();
globalThis.localStorage = {
  getItem: (k: string) => memoria.get(k) ?? null,
  setItem: (k: string, v: string) => void memoria.set(k, v),
  removeItem: (k: string) => void memoria.delete(k),
  clear: () => memoria.clear(),
  key: () => null,
  length: 0,
} as Storage;

const memo = (id: string): DatosNueva => ({
  id,
  tipo: "memo",
  numero_memo: "675-2026",
  monto: 300,
  fecha_solicitud: "2026-12-10",
  empresa_id: 1,
  responsable_id: "u1",
});
const guardar = (id: string) => {
  const d = memo(id);
  guardarPorCrear({ datos: d, borrador: borradorDe(d, { responsable: { nombre: "R", correo: "r@x" } }), error: null });
};
const sinSenal = (e: unknown) => /^Sin conexión/.test((e as Error).message);

describe("rendiciones abiertas sin señal", () => {
  beforeEach(() => memoria.clear());

  it("el borrador se ve como una rendición abierta, sin comprobantes", () => {
    const b = borradorDe(memo("a"), { responsable: null }, "2026-12-10T12:00:00Z");
    expect(b).toMatchObject({ id: "a", estado: "abierta", numero_memo: "675-2026", correlativo: null, comprobantes: [], version: 0 });
  });

  it("deja lista su página para abrirse sin señal", () => {
    guardar("a");
    expect(esPorCrear("a")).toBe(true);
    expect(JSON.parse(localStorage.getItem("inroscan.rendicion.a")!).rendicion.id).toBe("a");
  });

  it("aparece en la lista una sola vez, aunque ya haya llegado del servidor", () => {
    guardar("a");
    const delServidor = [{ id: "b" }] as RendicionConResumen[];
    expect(conPorCrear(delServidor).map((r) => r.id)).toEqual(["a", "b"]);
    expect(conPorCrear([{ id: "a" }] as RendicionConResumen[])).toHaveLength(1);
  });

  it("al volver la señal se crea y deja de esperar", async () => {
    guardar("a");
    const creadas: string[] = [];
    expect(await crearLasPorCrear(async (d) => void creadas.push(d.id), sinSenal)).toEqual(["a"]);
    expect(creadas).toEqual(["a"]);
    expect(porCrear()).toEqual([]);
  });

  it("sin señal todavía, sigue esperando", async () => {
    guardar("a");
    const sin = async () => {
      throw new Error("Sin conexión con el servidor.");
    };
    expect(await crearLasPorCrear(sin, sinSenal)).toEqual([]);
    expect(porCrear()[0].error).toBeNull();
  });

  it("si la base la rechaza, queda con su motivo y no se vuelve a intentar sola", async () => {
    guardar("a");
    const rechaza = async () => {
      throw new Error("Ese número de memo ya está registrado.");
    };
    await crearLasPorCrear(rechaza, sinSenal);
    expect(porCrear()[0].error).toMatch(/ya está registrado/);
    let intentos = 0;
    await crearLasPorCrear(async () => void intentos++, sinSenal);
    expect(intentos).toBe(0);
  });

  it("el id repetido de la propia rendición significa que ya se creó", () => {
    expect(yaCreada({ code: "23505", message: 'duplicate key value violates unique constraint "rendiciones_pkey"' })).toBe(true);
    expect(yaCreada({ code: "23505", message: "rendiciones_memo_unico" })).toBe(false);
  });
});
