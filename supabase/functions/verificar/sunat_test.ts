import { assertEquals, assertRejects } from "jsr:@std/assert@1.0.14";
import { aGuardar, mismo, pedido, preguntar, type Respuesta, tandas, verificable } from "./sunat.ts";

const fila = {
  id: "a",
  ruc: "20505377142",
  tipo_comprobante_id: "FACTURA",
  serie: "F153",
  numero: "2391489",
  total: "10.50",
  sunat: null,
};
const resp: Respuesta = {
  estado: "nota",
  mensaje: "Tiene nota de crédito: FC01-12",
  total_sunat: 10.5,
  notas: [{ tipo: "07", serie: "FC01", numero: "12", moneda: "PEN", total: -10.5 }],
  pdf_drive_id: "pdf1",
  proveedor: { ruc: "20505377142", razon_social: "RED VIAL 5 S.A.", estado: "ACTIVO", condicion: "HABIDO" },
};

Deno.test("solo se pregunta por lo que tiene RUC, serie y número", () => {
  assertEquals([verificable(fila), verificable({ ...fila, ruc: "" }), verificable({ ...fila, serie: "" })], [
    true,
    false,
    false,
  ]);
  assertEquals(pedido(fila), { ruc: "20505377142", tipo: "FACTURA", serie: "F153", numero: "2391489", total: 10.5 });
  assertEquals(tandas([1, 2, 3, 4, 5], 2), [[1, 2], [3, 4], [5]]);
});

Deno.test("se guarda lo que dice SUNAT, y solo se reescribe si cambió", () => {
  const s = aGuardar(resp);
  assertEquals(s.proveedor, { razon_social: "RED VIAL 5 S.A.", estado: "ACTIVO", condicion: "HABIDO" });
  assertEquals(
    mismo(
      s,
      JSON.parse(
        JSON.stringify({ ...s, proveedor: { condicion: "HABIDO", estado: "ACTIVO", razon_social: "RED VIAL 5 S.A." } }),
      ),
    ),
    true,
  );
  assertEquals(mismo(s, { ...s, estado: "ok" }), false);
  assertEquals(mismo(s, null), false);
});

Deno.test("pregunta a INROCONTA con el token y explica sus errores", async () => {
  let visto: Request | null = null;
  const ok = (async (url: string, init: RequestInit) => {
    visto = new Request(url, init);
    return new Response(JSON.stringify({ resultados: [resp] }));
  }) as typeof fetch;
  const r = await preguntar(ok, "https://conta.example/", "t0k3n", [pedido(fila)]);
  assertEquals(r[0].estado, "nota");
  assertEquals(visto!.url, "https://conta.example/api/apps/inromemos/verificar");
  assertEquals(visto!.headers.get("Authorization"), "Bearer t0k3n");
  const con = (status: number) => (async () => new Response("x", { status })) as typeof fetch;
  await assertRejects(() => preguntar(con(401), "https://c", "t", []), Error, "token");
  await assertRejects(() => preguntar(con(404), "https://c", "t", []), Error, "publicada");
});
