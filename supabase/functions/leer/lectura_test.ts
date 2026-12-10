import { assertEquals, assertThrows } from "jsr:@std/assert@1.0.14";
import {
  armarPrompt,
  type Catalogo,
  completar,
  esquema,
  type Fila,
  normalizar,
  nuevos,
  rutasDePaginas,
  textoDeGemini,
} from "./lectura.ts";

const cat: Catalogo = {
  tipos: [
    { id: "FACTURA", nombre: "FACTURA ELECTRONICA" },
    { id: "BOLETA", nombre: "BOLETA DE VENTA" },
    { id: "PLANILLA_MOVILIDAD", nombre: "PLANILLA DE MOVILIDAD" },
    { id: "NOTA_CREDITO", nombre: "NOTA DE CRÉDITO" },
  ],
  conceptos: [
    { id: 10, nombre: "VIATICOS", categoria: "COMERCIAL", subcategoria: "GASTOS COMERCIALES" },
    { id: 11, nombre: "MOVILIDAD DE PERSONAL", categoria: "PERSONAL", subcategoria: "MOVILIDAD DE PERSONAL" },
  ],
};

const vacia: Fila = {
  fecha: null,
  tipo_comprobante_id: null,
  serie: "",
  numero: "",
  ruc: "",
  proveedor: "",
  total: null,
  moneda: "PEN",
  concepto_id: null,
  descripcion: "",
  solicitante: "",
};

Deno.test("normaliza una factura bien leída", () => {
  const [l] = normalizar([{
    pagina: 1,
    tipo: "FACTURA",
    serie: "f001",
    numero: "006384",
    fecha: "2026-10-20",
    ruc: "20512345678",
    proveedor: "Grifo San Juan S.A.C.",
    total: 250.5,
    moneda: "PEN",
    concepto: "viáticos",
    descripcion: "almuerzo",
    persona: "",
  }], cat);
  assertEquals(l, {
    pagina: 1,
    fecha: "2026-10-20",
    tipo_comprobante_id: "FACTURA",
    serie: "F001",
    numero: "6384",
    ruc: "20512345678",
    proveedor: "GRIFO SAN JUAN S.A.C.",
    total: 250.5,
    moneda: "PEN",
    concepto_id: 10,
    descripcion: "ALMUERZO",
    persona: "",
    detalle: [],
  });
});

Deno.test("lo que no calza con las listas o los formatos queda vacío", () => {
  const [l] = normalizar([{
    pagina: 0,
    tipo: "OTRO",
    serie: "",
    numero: "010010",
    fecha: "2026-02-30",
    ruc: "12345",
    proveedor: "x",
    total: "1,234.50",
    moneda: "EUR",
    concepto: "INVENTADO",
    descripcion: "",
    persona: "",
  }], cat);
  assertEquals(l.tipo_comprobante_id, null);
  assertEquals(l.fecha, null);
  assertEquals(l.ruc, "");
  assertEquals(l.concepto_id, null);
  assertEquals(l.moneda, "PEN");
  assertEquals(l.pagina, 1);
  assertEquals(l.total, 1234.5);
  // Sin serie, el número de una planilla se copia tal cual.
  assertEquals(l.numero, "010010");
});

Deno.test("una nota de crédito resta", () => {
  const [l] = normalizar([{ tipo: "NOTA_CREDITO", total: 30, numero: "1" }], cat);
  assertEquals(l.total, -30);
});

Deno.test("descarta entradas sin nada que las identifique y respuestas que no son lista", () => {
  assertEquals(normalizar([{ tipo: "BOLETA", fecha: "2026-10-01" }, null, "x"], cat), []);
  assertEquals(normalizar({ no: "lista" }, cat), []);
});

Deno.test("completar solo llena lo vacío", () => {
  const [l] = normalizar([{
    tipo: "BOLETA",
    serie: "EB01",
    numero: "135",
    fecha: "2026-10-21",
    ruc: "10456789012",
    proveedor: "POLLERÍA",
    total: 40,
    concepto: "VIATICOS",
    descripcion: "CENA",
    persona: "",
  }], cat);
  const fila: Fila = { ...vacia, numero: "999", total: "38.00", descripcion: "lo que escribió", solicitante: "ANA" };
  assertEquals(completar(fila, l), {
    fecha: "2026-10-21",
    tipo_comprobante_id: "BOLETA",
    ruc: "10456789012",
    proveedor: "POLLERÍA",
    concepto_id: 10,
  });
});

Deno.test("en una planilla, quien firma pasa a solicitante si está vacío", () => {
  const [l] = normalizar([{
    tipo: "PLANILLA_MOVILIDAD",
    numero: "010010",
    proveedor: "Ivan Camacho",
    persona: "Ivan Camacho",
    total: 24,
  }], cat);
  assertEquals(completar(vacia, l).solicitante, "IVAN CAMACHO");
  assertEquals(completar({ ...vacia, solicitante: "ANA" }, l).solicitante, undefined);
});

Deno.test("el prompt y el esquema llevan las listas cerradas", () => {
  const p = armarPrompt(cat, "memo");
  assertEquals(p.includes("FACTURA: FACTURA ELECTRONICA"), true);
  assertEquals(p.includes("MOVILIDAD DE PERSONAL (PERSONAL / MOVILIDAD DE PERSONAL)"), true);
  assertEquals(p.includes("MEMO DE VIÁTICOS"), true);
  assertEquals(armarPrompt(cat, "caja").includes("CAJA CHICA"), true);
  const e = esquema(cat) as { items: { properties: { tipo: { enum: string[] } } } };
  assertEquals(e.items.properties.tipo.enum, ["FACTURA", "BOLETA", "PLANILLA_MOVILIDAD", "NOTA_CREDITO", "OTRO"]);
});

Deno.test("lee el JSON de la respuesta de Gemini o explica por qué no", () => {
  assertEquals(textoDeGemini({ candidates: [{ content: { parts: [{ text: '[{"a":1}]' }] } }] }), [{ a: 1 }]);
  assertThrows(() => textoDeGemini({ candidates: [{ finishReason: "SAFETY" }] }), Error, "SAFETY");
  assertThrows(() => textoDeGemini({ candidates: [{ content: { parts: [{ text: "hola" }] } }] }), Error, "JSON");
});

Deno.test("las páginas de un PDF van junto a él", () => {
  assertEquals(rutasDePaginas("r1/abc.pdf", 2), ["r1/abc.p1.jpg", "r1/abc.p2.jpg"]);
  assertEquals(rutasDePaginas("r1/abc.pdf", null), []);
  assertEquals(rutasDePaginas("r1/abc.jpg", 2), []);
  assertEquals(rutasDePaginas("r1/abc.pdf", 60).length, 40);
});

Deno.test("el código entero en la serie se separa en serie y número", () => {
  const [l] = normalizar([{ serie: "F332-02305650", numero: "74815980", ruc: "20505377142", total: 10.5 }], cat);
  assertEquals([l.serie, l.numero], ["F332", "2305650"]);
  const [m] = normalizar([{ serie: "", numero: "f353-01095562", ruc: "20505377142", total: 10.5 }], cat);
  assertEquals([m.serie, m.numero], ["F353", "1095562"]);
  // Una planilla sin serie conserva su número tal cual.
  const [n] = normalizar([{ serie: "", numero: "003371", total: 34 }], cat);
  assertEquals([n.serie, n.numero], ["", "003371"]);
});

Deno.test("no se repite un comprobante ya leído del mismo archivo", () => {
  const leidos = normalizar([
    { serie: "F009", numero: "0539005", ruc: "20523621212", total: 6.3 },
    { serie: "", numero: "103", ruc: "20523621212", total: 6.3 },
    { serie: "", numero: "103", ruc: "20523621212", total: 6.3 },
    { serie: "", numero: "", ruc: "", proveedor: "SIN NÚMERO", total: 5 },
  ], cat);
  const quedan = nuevos(leidos, [{ ruc: "20523621212", serie: "F009", numero: "539005" }]);
  assertEquals(quedan.map((l) => l.numero), ["103", ""]);
});

Deno.test("una planilla trae sus líneas, limpias, y llenan el detalle vacío", () => {
  const [l] = normalizar([{
    tipo: "PLANILLA_MOVILIDAD",
    numero: "003371",
    total: 34,
    detalle: [
      { fecha: "2026-09-15", motivo: "ingreso sobretiempo", destino: "Ancón - Puente Piedra", monto: "10.00" },
      { fecha: "15/09/26", motivo: "salida", destino: "Puente Piedra - Ancón", monto: 14 },
      { fecha: "", motivo: "", destino: "", monto: null },
      "basura",
    ],
  }], cat);
  assertEquals(l.detalle, [
    { fecha: "2026-09-15", motivo: "INGRESO SOBRETIEMPO", destino: "ANCÓN - PUENTE PIEDRA", monto: 10 },
    { fecha: null, motivo: "SALIDA", destino: "PUENTE PIEDRA - ANCÓN", monto: 14 },
  ]);
  assertEquals(completar(vacia, l).detalle, l.detalle);
  assertEquals(completar({ ...vacia, detalle: [{ monto: 1 }] }, l).detalle, undefined);
});

Deno.test("la serie manda el tipo: F es factura y B, boleta (solo entre factura, boleta y ticket)", () => {
  const c: Catalogo = {
    tipos: [...cat.tipos, { id: "TICKET", nombre: "TICKET" }],
    conceptos: [...cat.conceptos, { id: 34, nombre: "PEAJE", categoria: "OPERACIONES", subcategoria: "TRANSPORTE" }],
  };
  const leer = (tipo: string, serie: string) => normalizar([{ tipo, serie, numero: "1", total: 6.3 }], c)[0];
  assertEquals(leer("TICKET", "F009").tipo_comprobante_id, "FACTURA");
  assertEquals(leer("BOLETA", "F152").tipo_comprobante_id, "FACTURA");
  assertEquals(leer("FACTURA", "B001").tipo_comprobante_id, "BOLETA");
  assertEquals(leer("OTRO", "F001").tipo_comprobante_id, "FACTURA");
  // Una nota de crédito con serie F sigue siendo nota de crédito; un ticket sin serie electrónica, ticket.
  assertEquals(leer("NOTA_CREDITO", "FC01").tipo_comprobante_id, "NOTA_CREDITO");
  assertEquals(leer("TICKET", "0001").tipo_comprobante_id, "TICKET");
});

Deno.test("un peaje sin concepto queda como PEAJE; uno con concepto no se toca", () => {
  const c: Catalogo = {
    tipos: cat.tipos,
    conceptos: [...cat.conceptos, { id: 34, nombre: "PEAJE", categoria: "OPERACIONES", subcategoria: "TRANSPORTE" }],
  };
  const [a, b, d] = normalizar([
    { numero: "1", total: 6.3, concepto: "", descripcion: "peaje Lima Expresa - estadio vía 104" },
    { numero: "2", total: 10.5, concepto: "", proveedor: "Estación de Peaje Paraíso" },
    { numero: "3", total: 50, concepto: "MOVILIDAD DE PERSONAL", descripcion: "taxi al peaje" },
  ], c);
  assertEquals([a.concepto_id, b.concepto_id, d.concepto_id], [34, 34, 11]);
});
