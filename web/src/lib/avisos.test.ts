import { describe, expect, it } from "vitest";
import { esNuevo, textoAviso, type AvisoMio } from "./avisos";

const aviso = (creado_en: string): AvisoMio => ({ id: 1, tipo: "por_aprobar", creado_en, fuera_de_meta: false, memo_id: "m", memo: null });

describe("campana", () => {
  it("es nuevo si llegó después de la última vez que se abrió", () => {
    expect(esNuevo(aviso("2026-12-08T15:00:00.123456+00:00"), "2026-12-08T14:59:00.000Z")).toBe(true);
    expect(esNuevo(aviso("2026-12-08T15:00:00+00:00"), "2026-12-08T15:01:00.000Z")).toBe(false);
  });
  it("si nunca se abrió, todo es nuevo", () => {
    expect(esNuevo(aviso("2026-01-01T00:00:00+00:00"), "")).toBe(true);
  });
  it("cada tipo se lee en palabras; uno desconocido no rompe", () => {
    expect(textoAviso("observado")).toBe("Te lo observaron: corrígelo");
    expect(textoAviso("otro")).toBe("Novedad en un memo");
  });
});
