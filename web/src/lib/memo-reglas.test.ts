import { describe, expect, it } from "vitest";
import {
  periodoViaje,
  bancoCanonico,
  avisoComprobante,
  comprobante,
  revisarNumeroCuenta,
  enmascarar,
  idTecnico,
  monto,
  numeroVisible,
  proximoCiclo,
  revisarCci,
  rucValido,
  textoCorte,
  textoDia,
  medirCorte,
  textoDias,
  textoHora,
  tipoDocumento,
} from "./memo-reglas";

describe("RUC y DNI", () => {
  it("acepta un RUC con su dígito verificador", () => {
    expect(rucValido("20100047218")).toBe(true);
    expect(rucValido("20131312955")).toBe(true);
  });
  it("rechaza un dígito equivocado, un prefijo raro o un largo distinto", () => {
    expect(rucValido("20100047219")).toBe(false);
    expect(rucValido("30100047218")).toBe(false);
    expect(rucValido("2010004721")).toBe(false);
  });
  it("reconoce el tipo de documento por su forma", () => {
    expect(tipoDocumento("20100047218")).toBe("RUC");
    expect(tipoDocumento("45678912")).toBe("DNI");
    expect(tipoDocumento("I00001A")).toBe("OTRO");
  });
});

describe("bancos y cuentas", () => {
  it("nombre canónico del banco", () => {
    expect(bancoCanonico("Banco de Crédito del Perú (BCP)")).toBe("BCP");
    expect(bancoCanonico("bbva continental")).toBe("BBVA");
    expect(bancoCanonico("Banco de la Nación")).toBe("BANCO DE LA NACION");
    expect(bancoCanonico("Banco Fantasma")).toBeNull();
  });
  it("el CCI tiene 20 dígitos y su prefijo dice el banco", () => {
    expect(revisarCci("002-191-001234567890-12")).toEqual({ valido: true, banco: "BCP", aviso: null });
    expect(revisarCci("1234").valido).toBe(false);
  });
  it("avisa si el CCI es de otro banco que el declarado", () => {
    expect(revisarCci("00219100123456789012", "BBVA").aviso).toBe("El CCI es de BCP, pero el banco dice BBVA.");
  });
  it("una cuenta se muestra con sus últimos 4 dígitos", () => {
    expect(enmascarar("191-12345678-0-21")).toBe("••••8021");
    expect(enmascarar("12")).toBe("12");
  });
});

describe("comprobantes y montos", () => {
  it("normaliza serie y número", () => {
    expect(comprobante(" f001 - 599 ")).toEqual({ serie: "F001", numero: "00000599", texto: "F001-00000599", clave: "F001-599" });
    expect(comprobante("F001-00000599")?.clave).toBe("F001-599");
    expect(comprobante("0001-003936")?.clave).toBe("1-3936");
    expect(comprobante("sin número")).toBeNull();
    // Boleta, recibo por honorarios electrónico y en papel: cualquier serie vale.
    expect(comprobante("B001-1234")?.texto).toBe("B001-00001234");
    expect(comprobante("E001-45")?.clave).toBe("E001-45");
    // Sin guion: con espacio, o pegado si la serie empieza con letra.
    expect(comprobante("E001 45")?.clave).toBe("E001-45");
    expect(comprobante("e00145")?.clave).toBe("E001-45");
    expect(comprobante("F001599")?.clave).toBe("F001-599");
    // Solo números: no se sabe dónde termina la serie.
    expect(comprobante("431413413434")).toBeNull();
  });
  it("lee montos como los escribe la gente", () => {
    expect(monto("S/ 1,799.00")).toBe(1799);
    expect(monto("1.799,00")).toBe(1799);
    expect(monto("12,5")).toBe(12.5);
    expect(monto("3632.95")).toBe(3632.95);
    expect(monto("1,500")).toBe(1500);
    expect(monto("abc")).toBeNull();
  });
});

describe("número del memo", () => {
  it("visible y técnico", () => {
    const v = numeroVisible(29, 2026, "FINANZAS");
    expect(v).toBe("029-2026-FINANZAS");
    expect(idTecnico("INR", v)).toBe("INR|029-2026-FINANZAS");
    expect(numeroVisible(625, 2026, "RRHH")).toBe("625-2026-RRHH");
  });
});

describe("corte lunes y miércoles 16:00, pago martes y jueves", () => {
  // Hora de Lima = UTC-5: las 16:00 de Lima son las 21:00 UTC.
  const lima = (iso: string) => new Date(`${iso}-05:00`);

  it("el sábado entra al corte del lunes y se paga el martes", () => {
    const c = proximoCiclo(lima("2026-11-07T10:00:00"));
    expect(c.corte.toISOString()).toBe("2026-11-09T21:00:00.000Z");
    expect(textoCorte(c.corte)).toBe("lunes 9 nov, 4:00 pm");
    expect(textoDia(c.pago)).toBe("martes 10 nov");
  });
  it("el lunes a las 15:59 todavía entra", () => {
    expect(textoCorte(proximoCiclo(lima("2026-11-09T15:59:00")).corte)).toBe("lunes 9 nov, 4:00 pm");
  });
  it("a las 16:00 exactas ya no: pasa al miércoles", () => {
    const c = proximoCiclo(lima("2026-11-09T16:00:00"));
    expect(textoCorte(c.corte)).toBe("miércoles 11 nov, 4:00 pm");
    expect(textoDia(c.pago)).toBe("jueves 12 nov");
  });
  it("el miércoles en la noche pasa al lunes siguiente", () => {
    expect(textoCorte(proximoCiclo(lima("2026-11-11T20:00:00")).corte)).toBe("lunes 16 nov, 4:00 pm");
  });
});

describe("corte configurable", () => {
  const lima = (iso: string) => new Date(`${iso}-05:00`);
  it("martes y jueves a las 12:00, pago miércoles y viernes", () => {
    const c = proximoCiclo(lima("2026-11-09T10:00:00"), { dias_corte: [2, 4], hora_corte: 12, dias_pago: [3, 5] });
    expect(textoCorte(c.corte)).toBe("martes 10 nov, 12:00 pm");
    expect(textoDia(c.pago)).toBe("miércoles 11 nov");
  });
  it("el viernes se paga el lunes si el único día de pago es lunes", () => {
    const c = proximoCiclo(lima("2026-11-13T09:00:00"), { dias_corte: [5], hora_corte: 16, dias_pago: [1] });
    expect(textoCorte(c.corte)).toBe("viernes 13 nov, 4:00 pm");
    expect(textoDia(c.pago)).toBe("lunes 16 nov");
  });
  it("sin días de pago, se paga al día siguiente del corte", () => {
    expect(textoDia(proximoCiclo(lima("2026-11-07T10:00:00"), { dias_pago: [] }).pago)).toBe("martes 10 nov");
  });
  it("los días se leen en español", () => {
    expect(textoDias([3, 1])).toBe("lunes y miércoles");
    expect(textoDias([2, 4, 5])).toBe("martes, jueves y viernes");
    expect(textoHora(16)).toBe("4:00 pm");
    expect(textoHora(9)).toBe("9:00 am");
  });
});

describe("KPIs del corte", () => {
  const lima = (iso: string) => new Date(`${iso}-05:00`).toISOString();
  it("pagado en su día cuenta a tiempo; un día después, no", () => {
    const m = medirCorte(
      [
        { aprobado_en: lima("2026-11-09T10:00:00"), pagado_en: lima("2026-11-10T11:00:00") }, // lunes antes del corte → martes: a tiempo
        { aprobado_en: lima("2026-11-09T10:00:00"), pagado_en: lima("2026-11-11T09:00:00") }, // pagado el miércoles: tarde
        { aprobado_en: lima("2026-11-09T17:00:00"), pagado_en: lima("2026-11-12T09:00:00") }, // después del corte → jueves: a tiempo
        { aprobado_en: lima("2026-11-09T10:00:00"), pagado_en: null }, // sin pagar: no cuenta
      ],
      [],
      {},
      new Date(lima("2026-11-20T12:00:00")),
    );
    expect(m).toMatchObject({ pagados: 3, a_tiempo: 2, a_tiempo_pct: 66.7 });
  });
  it("atrasado: ya pasó su día de pago y sigue sin pagarse", () => {
    const m = medirCorte(
      [],
      [
        { aprobado_en: lima("2026-11-09T10:00:00"), total: "1500.50", moneda: "PEN" }, // tocaba el martes 10
        { aprobado_en: lima("2026-11-11T10:00:00"), total: 200, moneda: "USD" }, // tocaba el jueves 12
        { aprobado_en: lima("2026-11-11T17:00:00"), total: 300, moneda: "PEN" }, // toca el martes 17: todavía no
      ],
      {},
      new Date(lima("2026-11-13T09:00:00")),
    );
    expect(m).toMatchObject({ atrasados: 2, monto_atrasado_pen: 1500.5, sin_pagar: 3 });
  });
  it("sin pagos en el período no hay porcentaje", () => {
    expect(medirCorte([], [], {}, new Date()).a_tiempo_pct).toBeNull();
  });
});

describe("periodo del viaje", () => {
  it("con el año una sola vez si es el mismo", () => {
    expect(periodoViaje("2026-11-03", "2026-11-08")).toBe("03/11 al 08/11/2026");
  });
  it("con los dos años si cruza el año", () => {
    expect(periodoViaje("2026-12-28", "2027-01-03")).toBe("28/12/2026 al 03/01/2027");
  });
  it("con una sola fecha o ninguna", () => {
    expect(periodoViaje("2026-11-03", null)).toBe("desde el 03/11/2026");
    expect(periodoViaje(null, null)).toBe("");
  });
});

describe("avisos de comprobante y cuenta", () => {
  it("dice qué falta según lo escrito y el tipo", () => {
    expect(avisoComprobante("431413413434", "RH")).toBe(
      "Falta la serie: va antes del número en el comprobante. Escríbelo como serie-número, por ejemplo E001-45.",
    );
    expect(avisoComprobante("B-", "BV")).toBe("Escríbelo como serie-número, por ejemplo B001-1234.");
  });

  it("revisa el largo del número de cuenta", () => {
    expect(revisarNumeroCuenta("191-12345678-0-21")).toBeNull();
    expect(revisarNumeroCuenta("12")).toBe("El número de cuenta tiene 2 dígitos: una cuenta tiene entre 8 y 20. Revísalo.");
    expect(revisarNumeroCuenta("12ab345678")).toBe("El número de cuenta lleva solo números.");
  });
});
