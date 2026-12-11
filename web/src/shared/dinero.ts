/** Un importe como número, venga como venga (texto con comas, vacío, null): 0 si no se entiende. */
export const aNumero = (v: number | string | null | undefined): number => {
  const n = typeof v === "number" ? v : parseFloat(String(v ?? "").replace(/,/g, ""));
  return Number.isFinite(n) ? n : 0;
};

/** «S/ 1,234.50». */
export const soles = (n: number | string | null | undefined) =>
  `S/ ${aNumero(n).toLocaleString("es-PE", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
