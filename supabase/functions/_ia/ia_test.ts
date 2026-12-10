import { assertEquals, assertThrows } from "jsr:@std/assert@1";
import { aJsonSchema, jsonDeTexto, partesParaGemini, partesParaMac, preguntarIA, respuestaDeMac } from "./ia.ts";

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

const jpg = () => ({ mime: "image/jpeg", datos: new Uint8Array([1, 2, 3]).buffer });
const pdf = { mime: "application/pdf", datos: new ArrayBuffer(4) };

Deno.test("un PDF con sus páginas en imagen lo lee la Mac, cada página con su número", async () => {
  const original = globalThis.fetch;
  let cuerpo: { messages: { content: { type: string; text?: string }[] }[] } | null = null;
  globalThis.fetch = ((u: string | URL | Request, init?: RequestInit) => {
    if (String(u).includes("mac.test")) {
      cuerpo = JSON.parse(String(init?.body));
      return Promise.resolve(
        new Response(JSON.stringify({ choices: [{ message: { content: '{"r":{"x":"mac"}}' } }] })),
      );
    }
    throw new Error("no debía llamar a Gemini");
  }) as typeof fetch;
  Deno.env.set("MAC_IA_URL", "https://mac.test/v1");
  Deno.env.set("MAC_IA_TOKEN", "x");
  try {
    const r = await preguntarIA({ ...pedido, archivo: pdf, paginas: [jpg(), jpg()] });
    assertEquals(r.datos, { x: "mac" });
    const partes = cuerpo!.messages[0].content;
    assertEquals(partes.map((p) => p.type), ["text", "text", "image_url", "text", "image_url"]);
    assertEquals(partes[1].text, "Página 1 de 2 del PDF:");
    assertEquals(partes[3].text, "Página 2 de 2 del PDF:");
  } finally {
    globalThis.fetch = original;
    for (const k of ["MAC_IA_URL", "MAC_IA_TOKEN"]) Deno.env.delete(k);
  }
});

Deno.test("si la Mac falla con las páginas, Gemini recibe el PDF original", async () => {
  const original = globalThis.fetch;
  let mime = "";
  globalThis.fetch = ((u: string | URL | Request, init?: RequestInit) => {
    if (String(u).includes("mac.test")) return Promise.resolve(new Response("caída", { status: 503 }));
    mime = JSON.parse(String(init?.body)).contents[0].parts[1].inline_data.mime_type;
    return Promise.resolve(gemini('{"x":"gemini"}'));
  }) as typeof fetch;
  Deno.env.set("MAC_IA_URL", "https://mac.test/v1");
  Deno.env.set("MAC_IA_TOKEN", "x");
  Deno.env.set("GEMINI_API_KEY", "g");
  try {
    assertEquals((await preguntarIA({ ...pedido, archivo: pdf, paginas: [jpg()] })).datos, { x: "gemini" });
    assertEquals(mime, "application/pdf");
  } finally {
    globalThis.fetch = original;
    for (const k of ["MAC_IA_URL", "MAC_IA_TOKEN", "GEMINI_API_KEY"]) Deno.env.delete(k);
  }
});

Deno.test("una foto se manda tal cual, sin rótulo de página", () => {
  const partes = partesParaMac({ archivo: jpg() }) as { type: string }[];
  assertEquals(partes.map((p) => p.type), ["image_url"]);
  assertEquals(partesParaMac({}), []);
});

Deno.test("la respuesta de la Mac en sus variantes", () => {
  assertEquals(respuestaDeMac({ content: '{"r":[{"a":1}]}' }), [{ a: 1 }]);
  assertEquals(respuestaDeMac({ content: '[{"a":1}]' }), [{ a: 1 }]);
  assertEquals(respuestaDeMac({ content: '{"comprobantes":[{"a":1}]}' }, "stop", true), [{ a: 1 }]);
  assertEquals(respuestaDeMac({ content: '{"lineas":[{"a":1}]}' }), { lineas: [{ a: 1 }] });
  assertEquals(respuestaDeMac({ content: "", reasoning_content: '<think>x</think>{"r":2}' }), 2);
  assertEquals(respuestaDeMac({ content: '{"a":1}' }), { a: 1 });
});

Deno.test("si la Mac no manda JSON, el error dice qué llegó", () => {
  assertThrows(
    () => respuestaDeMac({ content: "Lo siento, no puedo" }, "stop"),
    Error,
    "empieza: «Lo siento, no puedo»",
  );
  assertThrows(() => respuestaDeMac({ content: "" }, "length"), Error, "fin: length; respuesta vacía");
});

Deno.test("una tanda de un PDF largo lleva el número real de cada página", () => {
  const partes = partesParaMac({ paginas: [jpg(), jpg()], desdePagina: 7, totalPaginas: 20 } as never) as {
    text?: string;
  }[];
  assertEquals(partes[0].text, "Página 7 de 20 del PDF:");
  assertEquals(partes[2].text, "Página 8 de 20 del PDF:");
});

Deno.test("sin el PDF original, Gemini recibe las páginas en imagen con su número", () => {
  const partes = partesParaGemini({ ...pedido, paginas: [jpg()], desdePagina: 4, totalPaginas: 9 }) as {
    text?: string;
    inline_data?: { mime_type: string };
  }[];
  assertEquals(partes[1].text, "Página 4 de 9 del PDF:");
  assertEquals(partes[2].inline_data?.mime_type, "image/jpeg");
  const conPdf = partesParaGemini({ ...pedido, archivo: pdf, paginas: [jpg()] }) as {
    inline_data?: { mime_type: string };
  }[];
  assertEquals(conPdf.length, 2);
  assertEquals(conPdf[1].inline_data?.mime_type, "application/pdf");
});

Deno.test("sin tiempo, no se pregunta", async () => {
  Deno.env.set("GEMINI_API_KEY", "g");
  try {
    let error = "";
    await preguntarIA(pedido, { mac: 1000, gemini: 1000, hasta: Date.now() + 1000 }).catch((e) => error = e.message);
    assertEquals(error.startsWith("No alcanzó el tiempo"), true);
  } finally {
    Deno.env.delete("GEMINI_API_KEY");
  }
});
