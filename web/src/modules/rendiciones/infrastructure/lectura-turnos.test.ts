import { describe, expect, it, vi } from "vitest";

// La función «leer» del servidor, simulada: cuenta cuántas lecturas corren a la vez.
let activas = 0;
let maximo = 0;
const llamadas: string[] = [];
vi.mock("../../../shared/supabase/supabase", () => ({
  supabase: () => ({
    functions: {
      invoke: async (_: string, { body }: { body: { archivo_id: string } }) => {
        llamadas.push(body.archivo_id);
        activas++;
        maximo = Math.max(maximo, activas);
        await new Promise((ok) => setTimeout(ok, 5));
        activas--;
        return { data: { ok: true }, error: null };
      },
    },
  }),
}));

const { esPasajero, leer } = await import("./subida");

describe("turnos de lectura", () => {
  it("con veinte fotos juntas, la IA nunca recibe más de dos a la vez", async () => {
    await Promise.all(Array.from({ length: 20 }, (_, i) => leer(`a${i}`)));
    expect(llamadas).toHaveLength(20);
    expect(maximo).toBe(2);
  });

  it("el mismo archivo pedido dos veces se lee una", async () => {
    llamadas.length = 0;
    await Promise.all([leer("x"), leer("x")]);
    expect(llamadas).toEqual(["x"]);
  });

  it("reconoce los errores que pasan solos", () => {
    expect(esPasajero("La lectura está saturada en este momento. Reintenta en un minuto.")).toBe(true);
    expect(esPasajero("La lectura tardó demasiado: se reintenta en un momento.")).toBe(true);
    expect(esPasajero("No tienes permiso sobre esa rendición.")).toBe(false);
    expect(esPasajero(null)).toBe(false);
  });
});
