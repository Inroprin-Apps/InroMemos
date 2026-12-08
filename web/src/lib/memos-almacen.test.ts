import { describe, expect, it } from "vitest";
import type { Memo } from "./memos";
import { desdeCuando, mezclar } from "./memos-almacen";

const memo = (id: string, creado_en: string, actualizado_en = creado_en, asunto = ""): Memo => ({ id, creado_en, actualizado_en, asunto }) as Memo;

describe("almacén de memos: solo lo que cambió", () => {
  const lista = [memo("b", "2026-12-02T10:00:00Z"), memo("a", "2026-12-01T10:00:00Z")];

  it("reemplaza el que cambió y agrega el nuevo, el más reciente primero", () => {
    const r = mezclar(lista, [memo("a", "2026-12-01T10:00:00Z", "2026-12-08T09:00:00Z", "aprobado"), memo("c", "2026-12-08T08:00:00Z")]);
    expect(r.map((m) => m.id)).toEqual(["c", "b", "a"]);
    expect(r.find((m) => m.id === "a")?.asunto).toBe("aprobado");
  });
  it("sin cambios, la misma lista (no se vuelve a pintar)", () => {
    expect(mezclar(lista, [])).toBe(lista);
  });
  it("pregunta desde el último cambio que dio la base, un minuto antes", () => {
    const r = desdeCuando([memo("a", "2026-12-01T10:00:00Z", "2026-12-08T09:00:00.500+00:00"), memo("b", "2026-12-02T10:00:00Z")]);
    expect(r).toBe("2026-12-08T08:59:00.500Z");
  });
  it("sin memos no hay desde cuándo: se pide todo", () => {
    expect(desdeCuando([])).toBeNull();
  });
});
