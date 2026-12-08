import { describe, expect, it } from "vitest";
import { describir, vale } from "./errores-web";

describe("errores de la web", () => {
  it("describe lo que se lanzó, sea lo que sea", () => {
    expect(describir(new Error("Se rompió")).mensaje).toBe("Se rompió");
    expect(describir("texto").mensaje).toBe("texto");
    expect(describir({ codigo: 3 }).mensaje).toBe('{"codigo":3}');
  });

  it("deja fuera lo que no es error de la app", () => {
    const vistos = new Set<string>();
    expect(vale("Failed to fetch", null, "/", vistos)).toBe(false);
    expect(vale("ResizeObserver loop completed with undelivered notifications.", null, "/", vistos)).toBe(false);
    expect(vale("x is undefined", "at f (chrome-extension://abc/x.js:1:1)", "/", vistos)).toBe(false);
    expect(vale("   ", null, "/", vistos)).toBe(false);
  });

  it("cada error una vez por pantalla, y como mucho 20 por pestaña", () => {
    const vistos = new Set<string>();
    expect(vale("x is undefined", null, "/memos/", vistos)).toBe(true);
    expect(vale("x is undefined", null, "/memos/", vistos)).toBe(false);
    expect(vale("x is undefined", null, "/rendicion/", vistos)).toBe(true);
    for (let i = 0; i < 30; i++) vale(`error ${i}`, null, "/", vistos);
    expect(vistos.size).toBe(20);
  });
});
