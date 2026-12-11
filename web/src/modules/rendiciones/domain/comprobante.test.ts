import { describe, expect, it } from "vitest";
import {
  avisoSunat,
  avisosDeLaHoja,
  estadoFila,
  faltan,
  fueraDelViaje,
  herencia,
  numeroCompleto,
  partirNumero,
  sumaQueNoCuadra,
  tipoCorto,
} from "./comprobante";

describe("número de comprobante", () => {
  it("separa serie y número, conservando lo que se tecleó", () => {
    expect(partirNumero("f001-006384")).toEqual({ serie: "F001", numero: "006384" });
    expect(partirNumero(" 0001 - 003936 ")).toEqual({ serie: "0001", numero: "003936" });
  });

  it("una planilla sin guion no inventa serie", () => {
    expect(partirNumero("010010")).toEqual({ serie: "", numero: "010010" });
  });

  it("se vuelve a escribir igual", () => {
    expect(numeroCompleto({ serie: "F001", numero: "6384" })).toBe("F001-6384");
    expect(numeroCompleto({ serie: "", numero: "010010" })).toBe("010010");
  });
});

describe("qué le falta a una fila", () => {
  const completa = {
    fecha: "2026-10-20",
    tipo_comprobante_id: "BOLETA",
    numero: "123",
    total: 10,
    proyecto_id: 1,
    concepto_id: 1,
    descartado: false,
  };

  it("una fila completa no tiene faltantes", () => {
    expect(faltan(completa)).toEqual([]);
  });

  it("nombra lo que falta", () => {
    expect(faltan({ ...completa, fecha: null, total: null, concepto_id: null })).toEqual(["fecha", "total", "concepto"]);
  });

  it("la declaración jurada no lleva número", () => {
    expect(faltan({ ...completa, tipo_comprobante_id: "DJ", numero: "" })).toEqual([]);
    expect(faltan({ ...completa, numero: "" })).toEqual(["número"]);
  });

  it("un total de cero es un dato, no un faltante", () => {
    expect(faltan({ ...completa, total: 0 })).toEqual([]);
  });

  it("lo descartado no bloquea el envío", () => {
    expect(faltan({ ...completa, fecha: null, descartado: true })).toEqual([]);
  });
});

describe("herencia de una fila nueva", () => {
  const persona = { nombre: "Ana Pérez", area_id: 3 };
  const fila = (proyecto_id: number | null, area_id: number | null, solicitante: string, descartado = false) => ({
    proyecto_id,
    area_id,
    solicitante,
    descartado,
  });

  it("en un memo: proyecto de la última fila, área y solicitante de quien viaja", () => {
    expect(herencia([fila(1, 9, "OTRO"), fila(2, 9, "OTRO")], "memo", persona)).toEqual({
      proyecto_id: 2,
      area_id: 3,
      solicitante: "Ana Pérez",
    });
  });

  it("en una caja: todo de la última fila llenada, saltando descartadas y vacías", () => {
    expect(herencia([fila(1, 4, "JUAN"), fila(5, 6, "LUIS", true), fila(null, null, "")], "caja", persona)).toEqual({
      proyecto_id: 1,
      area_id: 4,
      solicitante: "JUAN",
    });
  });

  it("sin filas: en blanco (en un memo, los datos de quien viaja)", () => {
    expect(herencia([], "caja", persona)).toEqual({ proyecto_id: null, area_id: null, solicitante: "" });
    expect(herencia([], "memo", persona)).toEqual({ proyecto_id: null, area_id: 3, solicitante: "Ana Pérez" });
  });
});

describe("estado de una fila", () => {
  const completa = {
    fecha: "2026-10-20",
    tipo_comprobante_id: "BOLETA",
    numero: "135",
    total: "45.50",
    proyecto_id: 1,
    concepto_id: 1,
    descartado: false,
    observacion: "",
    via: "ia",
  };
  it("lo que bloquea va primero", () => {
    expect(estadoFila({ ...completa, descartado: true }).clave).toBe("descartado");
    expect(estadoFila(completa, { estado_lectura: "procesando", error: null }).clave).toBe("leyendo");
    // Un PDF largo muestra por qué página va; uno corto, no.
    expect(estadoFila(completa, { estado_lectura: "pendiente", error: null, paginas: 20, paginas_leidas: 6 }).detalle).toBe("Página 7 de 20");
    expect(estadoFila(completa, { estado_lectura: "procesando", error: null, paginas: 2, paginas_leidas: 0 }).detalle).toBe("");
    expect(estadoFila(completa, { estado_lectura: "fallido", error: "x" })).toMatchObject({ clave: "fallido", porRevisar: true });
    expect(estadoFila({ ...completa, observacion: "Falta la boleta" })).toMatchObject({ clave: "observado", detalle: "Falta la boleta" });
    expect(estadoFila({ ...completa, proyecto_id: null })).toMatchObject({ texto: "Falta proyecto", porRevisar: true });
    expect(estadoFila({ ...completa, proyecto_id: null, fecha: null }).texto).toBe("Faltan 2 datos");
    expect(estadoFila(completa, undefined, true).clave).toBe("repetido");
    const planilla = { ...completa, detalle: [{ fecha: null, motivo: "", destino: "", monto: 4 }] };
    expect(estadoFila(planilla)).toMatchObject({ clave: "suma", detalle: "Las líneas suman 4.00", porRevisar: true });
    expect(estadoFila(completa)).toEqual({ clave: "listo", texto: "Listo", detalle: "Leído por IA", porRevisar: false });
  });
  it("nombres cortos de tipo", () => {
    expect(tipoCorto("FACTURA")).toBe("Factura");
    expect(tipoCorto(null)).toBe("Sin tipo");
    expect(tipoCorto("NUEVO", "NUEVO TIPO")).toBe("NUEVO TIPO");
  });
});

describe("entrega de viáticos: el viaje y su proyecto", () => {
  const viaje = { viaje_desde: "2026-11-03", viaje_hasta: "2026-11-08" };
  const fila = { fecha: "2026-11-05", tipo_comprobante_id: "BOLETA", numero: "1", total: 10, proyecto_id: 1, concepto_id: 1, descartado: false };

  it("un comprobante dentro del viaje está listo; uno de antes o después, se avisa sin bloquear", () => {
    expect(estadoFila(fila, undefined, false, viaje).clave).toBe("listo");
    const tarde = estadoFila({ ...fila, fecha: "2026-11-10" }, undefined, false, viaje);
    expect([tarde.clave, tarde.texto, tarde.detalle, tarde.porRevisar]).toEqual(["fuera", "Fuera del viaje", "El viaje fue del 03/11 al 08/11", true]);
    expect(faltan({ ...fila, fecha: "2026-11-10" })).toEqual([]);
  });

  it("sin fechas de viaje (caja chica o memo en Word) no hay nada que avisar", () => {
    expect(fueraDelViaje("2026-01-01", null)).toBe(false);
    expect(fueraDelViaje("2026-01-01", { viaje_desde: null, viaje_hasta: null })).toBe(false);
    expect(fueraDelViaje("2026-11-02", { viaje_desde: "2026-11-03", viaje_hasta: null })).toBe(true);
  });

  it("la primera fila arranca con el proyecto del memo de entrega; después manda la última fila", () => {
    const yo = { nombre: "Ana", area_id: 3 };
    expect(herencia([], "memo", yo, 7).proyecto_id).toBe(7);
    expect(herencia([{ proyecto_id: 2, area_id: 3, solicitante: "Ana", descartado: false }], "memo", yo, 7).proyecto_id).toBe(2);
    expect(herencia([], "memo", yo).proyecto_id).toBeNull();
  });
});

describe("líneas de una planilla", () => {
  const linea = (monto: number | null) => ({ fecha: null, motivo: "", destino: "", monto });
  it("avisa solo si las líneas no suman el total", () => {
    expect(sumaQueNoCuadra({ total: 34, detalle: [linea(10), linea(14), linea(10)] })).toBeNull();
    expect(sumaQueNoCuadra({ total: "34.00", detalle: [linea(10), linea(10), linea(10)] })).toBe(30);
    expect(sumaQueNoCuadra({ total: 34, detalle: [] })).toBeNull();
    expect(sumaQueNoCuadra({ total: 34, detalle: [linea(null)] })).toBeNull();
    expect(sumaQueNoCuadra({ total: null, detalle: [linea(5)] })).toBeNull();
  });
});

describe("avisosDeLaHoja", () => {
  const fila = (id: string, fecha: string | null, numero = id, extra: object = {}) => ({
    id,
    fecha,
    numero,
    ruc: "20505377142",
    serie: "F153",
    descartado: false,
    ...extra,
  });

  it("marca el mismo comprobante dos veces en la rendición (sin mirar ceros), salvo si uno está descartado", () => {
    const a = avisosDeLaHoja([fila("a", null, "2391489"), fila("b", null, "02391489"), fila("c", null, "999")]);
    expect([...a.repetidas].sort()).toEqual(["a", "b"]);
    expect(avisosDeLaHoja([fila("a", null, "1"), fila("b", null, "1", { descartado: true })]).repetidas.size).toBe(0);
    // Sin RUC (una planilla) no se compara.
    expect(avisosDeLaHoja([fila("a", null, "1", { ruc: "" }), fila("b", null, "1", { ruc: "" })]).repetidas.size).toBe(0);
  });

  it("marca la fecha muy lejos de las demás (el año mal leído)", () => {
    const a = avisosDeLaHoja([fila("a", "2026-09-15"), fila("b", "2026-09-26"), fila("c", "2026-10-01"), fila("d", "2024-05-26")]);
    expect([...a.fechasLejos.keys()]).toEqual(["d"]);
    expect(a.fechasLejos.get("d")).toBe("Las demás son de septiembre 2026");
    // Con menos de tres fechas no hay con qué comparar.
    expect(avisosDeLaHoja([fila("a", "2026-09-15"), fila("d", "2024-05-26")]).fechasLejos.size).toBe(0);
  });

  it("estadoFila los muestra después de lo que bloquea", () => {
    const base = { id: "d", fecha: "2024-05-26", tipo_comprobante_id: "FACTURA", numero: "1", total: 5, proyecto_id: 1, concepto_id: 1, descartado: false };
    const hoja = { repetidas: new Set(["x"]), fechasLejos: new Map([["d", "Las demás son de septiembre 2026"]]) };
    expect(estadoFila(base, undefined, false, null, hoja)).toMatchObject({ clave: "fecha", texto: "Revisar fecha", porRevisar: true });
    expect(estadoFila({ ...base, id: "x" }, undefined, false, null, hoja)).toMatchObject({ clave: "repetido", detalle: "Está dos veces en esta rendición" });
    expect(estadoFila({ ...base, proyecto_id: null }, undefined, false, null, hoja).clave).toBe("falta");
  });
});

describe("lo que dice SUNAT", () => {
  const base = { id: "a", fecha: "2026-09-26", tipo_comprobante_id: "FACTURA", numero: "1", total: 10.5, proyecto_id: 1, concepto_id: 1, descartado: false };
  const sunat = (estado: string, notas: { tipo: string }[] = []) => ({
    estado,
    mensaje: `m-${estado}`,
    total: 10.5,
    notas: notas.map((n) => ({ ...n, serie: "FC01", numero: "1", moneda: "PEN", total: -10.5 })),
    pdf: null,
    proveedor: null,
  });

  it("avisa nota, baja u otro monto; lo demás no", () => {
    expect([
      avisoSunat(sunat("nota", [{ tipo: "07" }])),
      avisoSunat(sunat("nota", [{ tipo: "08" }])),
      avisoSunat(sunat("baja")),
      avisoSunat(sunat("monto")),
    ]).toEqual(["Tiene nota de crédito", "Tiene nota de débito", "Dada de baja en SUNAT", "Otro monto en SUNAT"]);
    expect([avisoSunat(sunat("ok")), avisoSunat(sunat("no-esta")), avisoSunat(null)]).toEqual([null, null, null]);
  });

  it("estadoFila lo muestra para revisar, y «Validado en SUNAT» cuando está bien", () => {
    expect(estadoFila({ ...base, sunat: sunat("nota", [{ tipo: "07" }]) })).toMatchObject({
      clave: "sunat",
      texto: "Tiene nota de crédito",
      detalle: "m-nota",
      porRevisar: true,
    });
    expect(estadoFila({ ...base, sunat: sunat("ok") })).toMatchObject({ clave: "listo", detalle: "Validado en SUNAT" });
    expect(estadoFila({ ...base, proyecto_id: null, sunat: sunat("baja") }).clave).toBe("falta");
  });
});
