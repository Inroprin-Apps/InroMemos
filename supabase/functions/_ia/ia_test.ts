import { assertEquals } from "jsr:@std/assert@1";
import { aJsonSchema, jsonDeTexto, preguntarIA } from "./ia.ts";

Deno.test("esquema estilo Gemini → JSON Schema", () => {
  assertEquals(
    aJsonSchema({
      type: "ARRAY",
      items: { type: "OBJECT", properties: { a: { type: "STRING" }, b: { type: "NUMBER", nullable: true } } },
    }),
    {
      type: "array",
      items: {
        type: "object",
        properties: { a: { type: "string" }, b: { type: ["number", "null"] } },
        required: ["a", "b"],
      },
    },
  );
});

Deno.test("JSON con razonamiento o en bloque de código", () => {
  assertEquals(jsonDeTexto('<think>mmm</think>\n{"r":[1]}'), { r: [1] });
  assertEquals(jsonDeTexto('Aquí va:\n```json\n{"r":2}\n```'), { r: 2 });
  assertEquals(jsonDeTexto("nada"), null);
});

function conFetch(f: (url: string) => Response | Promise<Response>, prueba: () => Promise<void>) {
  return async () => {
    const original = globalThis.fetch;
    globalThis.fetch = ((u: string | URL | Request) => Promise.resolve(f(String(u)))) as typeof fetch;
    Deno.env.set("MAC_IA_URL", "https://mac.test/v1");
    Deno.env.set("MAC_IA_TOKEN", "x");
    Deno.env.set("GEMINI_API_KEY", "g");
    try {
      await prueba();
    } finally {
      globalThis.fetch = original;
      for (const k of ["MAC_IA_URL", "MAC_IA_TOKEN", "GEMINI_API_KEY"]) Deno.env.delete(k);
    }
  };
}
const gemini = (texto: string) =>
  new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: texto }] } }] }));
const pedido = { prompt: "hola", esquema: { type: "OBJECT", properties: { x: { type: "STRING" } } }, temperatura: 0 };

Deno.test(
  "usa la Mac primero",
  conFetch(
    (u) =>
      u.startsWith("https://mac.test/v1/chat/completions")
        ? new Response(JSON.stringify({ choices: [{ message: { content: '{"r":{"x":"mac"}}' } }] }))
        : gemini('{"x":"gemini"}'),
    async () => {
      const r = await preguntarIA(pedido);
      assertEquals(r.datos, { x: "mac" });
      assertEquals(r.modelo, "qwen/qwen3.6-35b-a3b");
    },
  ),
);

Deno.test(
  "si la Mac falla, responde Gemini",
  conFetch(
    (u) => u.includes("mac.test") ? new Response("caída", { status: 503 }) : gemini('{"x":"gemini"}'),
    async () => assertEquals((await preguntarIA(pedido)).datos, { x: "gemini" }),
  ),
);

Deno.test(
  "los PDF van directo a Gemini",
  conFetch(
    (u) =>
      u.includes("mac.test")
        ? (() => {
          throw new Error("no debía llamar a la Mac");
        })()
        : gemini('{"x":"pdf"}'),
    async () => {
      const r = await preguntarIA({ ...pedido, archivo: { mime: "application/pdf", datos: new ArrayBuffer(4) } });
      assertEquals(r.datos, { x: "pdf" });
    },
  ),
);
