import { describe, expect, it } from "vitest";
import { escalaDePagina, rutasDePaginas } from "./paginas-pdf";

describe("páginas de un PDF", () => {
  it("una hoja A4 queda con su lado mayor en 2000 px", () => {
    const e = escalaDePagina(595, 842);
    expect(Math.round(842 * e)).toBe(2000);
  });
  it("un ticket largo y angosto se agranda para que se lea", () => {
    const e = escalaDePagina(200, 2000);
    expect(Math.round(200 * e)).toBeGreaterThanOrEqual(320);
    expect(2000 * e).toBeLessThanOrEqual(3200);
  });
  it("las páginas van junto al PDF, con la misma regla que la función leer", () => {
    expect(rutasDePaginas("r1/abc.pdf", 2)).toEqual(["r1/abc.p1.jpg", "r1/abc.p2.jpg"]);
  });
});
