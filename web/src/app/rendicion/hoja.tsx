"use client";

import { useMemo, useState, type ReactNode } from "react";
import { avisosDeLaHoja, estadoFila, numeroCompleto, type Viaje } from "@/modules/rendiciones/domain/comprobante";
import { aNumero, soles } from "@/modules/rendiciones/domain/cuentas";
import type { CambiosComprobante } from "@/modules/rendiciones/infrastructure/datos";
import type { Archivo, Catalogos, Comprobante } from "@/shared/tipos";
import { IconoBuscar } from "@/shared/ui/iconos";
import { Pestanita } from "../mis-rendiciones";
import { opcionesDeConceptos, useEnlaces } from "./celdas";
import { AccionesEnBloque, ProyectoGeneral } from "./hoja-bloque";
import { Fila, Tarjeta } from "./hoja-fila";

type Filtro = "todos" | "revisar" | "leyendo" | "descartados";

export function Hoja({
  rendicionId,
  filas,
  archivos,
  repetidos,
  catalogos,
  viaje,
  editable,
  intento,
  herramientas,
  onGuardar,
  onGuardarVarios,
  onReleer,
  onBorrar,
}: {
  rendicionId: string;
  filas: Comprobante[];
  archivos: Archivo[];
  repetidos: Map<string, string>;
  /** Las fechas del viaje, si la rendición salió de una entrega de viáticos. */
  viaje?: Viaje | null;
  catalogos: Catalogos;
  editable: boolean;
  intento: number;
  /** Los botones de subir y agregar, que viven con la lógica de la página. */
  herramientas: ReactNode;
  onGuardar: (id: string, cambios: CambiosComprobante) => void;
  onGuardarVarios: (ids: string[], cambios: CambiosComprobante) => Promise<void>;
  onReleer: (archivoId: string) => void;
  onBorrar: (archivoId: string) => void;
}) {
  const [filtro, setFiltro] = useState<Filtro>("todos");
  const [busqueda, setBusqueda] = useState("");
  const [elegidas, setElegidas] = useState<Set<string>>(new Set());
  const enlaces = useEnlaces(archivos);

  const porId = useMemo(() => new Map(archivos.map((a) => [a.id, a])), [archivos]);
  const archivoDe = (c: Comprobante) => (c.archivo_id ? porId.get(c.archivo_id) : undefined);
  const avisos = useMemo(() => avisosDeLaHoja(filas), [filas]);
  const conEstado = filas.map((c) => ({ c, e: estadoFila(c, archivoDe(c), repetidos.has(c.id), viaje, avisos) }));
  // Los conceptos, agrupados por categoría: se arman una vez, no por fila.
  const conceptos = useMemo(() => opcionesDeConceptos(catalogos.conceptos), [catalogos.conceptos]);
  const cuenta = {
    todos: conEstado.filter(({ e }) => e.clave !== "descartado").length,
    revisar: conEstado.filter(({ e }) => e.porRevisar).length,
    leyendo: conEstado.filter(({ e }) => e.clave === "leyendo").length,
    descartados: conEstado.filter(({ e }) => e.clave === "descartado").length,
  };

  const texto = busqueda.trim().toUpperCase();
  const visibles = conEstado.filter(({ c, e }) => {
    if (filtro === "revisar" && !e.porRevisar) return false;
    if (filtro === "leyendo" && e.clave !== "leyendo") return false;
    if (filtro === "descartados" && e.clave !== "descartado") return false;
    if (!texto) return true;
    return [c.proveedor, c.ruc, numeroCompleto(c), c.descripcion, c.solicitante].some((v) => v.toUpperCase().includes(texto));
  });

  // Lo elegido que ya no se ve (por filtro o búsqueda) no se toca.
  const elegidasVisibles = visibles.filter(({ c }) => elegidas.has(c.id)).map(({ c }) => c.id);
  const todasElegidas = visibles.length > 0 && elegidasVisibles.length === visibles.length;
  const alternar = (id: string) =>
    setElegidas((s) => {
      const n = new Set(s);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });
  const aplicar = async (cambios: CambiosComprobante) => {
    await onGuardarVarios(elegidasVisibles, cambios);
    setElegidas(new Set());
  };

  // Los dólares no se suman a los soles: se muestran aparte.
  const vigentes = conEstado.filter(({ e }) => e.clave !== "descartado").map(({ c }) => c);
  const total = vigentes.filter((c) => c.moneda !== "USD").reduce((s, c) => s + (c.total == null ? 0 : aNumero(c.total)), 0);
  const dolares = vigentes.filter((c) => c.moneda === "USD").reduce((s, c) => s + (c.total == null ? 0 : aNumero(c.total)), 0);

  return (
    <section aria-label="Comprobantes" className="flex min-w-0 flex-col gap-3 rounded-card border border-control bg-surface p-3 sm:p-4">
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div role="tablist" aria-label="Filtrar comprobantes" className="flex flex-wrap gap-1.5">
          <Pestanita activa={filtro === "todos"} onClick={() => setFiltro("todos")}>
            Todos · {cuenta.todos}
          </Pestanita>
          <Pestanita activa={filtro === "revisar"} onClick={() => setFiltro("revisar")}>
            Por revisar · {cuenta.revisar}
          </Pestanita>
          {cuenta.leyendo > 0 && (
            <Pestanita activa={filtro === "leyendo"} onClick={() => setFiltro("leyendo")}>
              Leyendo · {cuenta.leyendo}
            </Pestanita>
          )}
          {cuenta.descartados > 0 && (
            <Pestanita activa={filtro === "descartados"} onClick={() => setFiltro("descartados")}>
              Descartados · {cuenta.descartados}
            </Pestanita>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <label className="flex h-10 min-w-56 flex-1 items-center gap-2 rounded-control border border-control px-3 text-ink-3 focus-within:border-primary">
            <IconoBuscar className="h-4 w-4 shrink-0" />
            <input
              type="search"
              value={busqueda}
              onChange={(e) => setBusqueda(e.target.value)}
              placeholder="Buscar proveedor, RUC o N°"
              aria-label="Buscar"
              className="w-full bg-transparent text-sm text-ink outline-none"
            />
          </label>
          {herramientas}
        </div>
      </div>

      {editable && vigentes.length > 0 && <ProyectoGeneral vigentes={vigentes} catalogos={catalogos} onGuardarVarios={onGuardarVarios} />}

      {editable && elegidasVisibles.length > 0 && (
        <AccionesEnBloque cuantas={elegidasVisibles.length} catalogos={catalogos} onAplicar={aplicar} onQuitar={() => setElegidas(new Set())} />
      )}

      {visibles.length === 0 ? (
        <p className="px-1 py-6 text-center text-ink-2">
          {filas.length === 0
            ? "Todavía no hay comprobantes. Sube las fotos o PDF: se leen solos (en PC también puedes arrastrarlos a la pantalla)."
            : "Nada con ese filtro."}
        </p>
      ) : (
        <>
          {/* PC: la hoja a todo el ancho. */}
          <div className="hidden overflow-x-auto rounded-control border border-line md:block">
            <table className="w-full min-w-[1040px] border-collapse">
              <thead>
                <tr className="bg-surface-2 text-left text-[11px] font-bold uppercase tracking-wider text-ink-3">
                  <th scope="col" className="w-9 px-2 py-2.5">
                    {editable && (
                      <input
                        type="checkbox"
                        aria-label="Elegir todos"
                        checked={todasElegidas}
                        onChange={() => setElegidas(todasElegidas ? new Set() : new Set(visibles.map(({ c }) => c.id)))}
                      />
                    )}
                  </th>
                  <th scope="col" className="w-12 px-1 py-2.5">
                    Imagen
                  </th>
                  <th scope="col" className="w-30 px-1 py-2.5">
                    Fecha
                  </th>
                  <th scope="col" className="w-30 px-1 py-2.5">
                    Tipo · N°
                  </th>
                  <th scope="col" className="min-w-44 px-1 py-2.5">
                    Proveedor · RUC
                  </th>
                  <th scope="col" className="w-36 px-1 py-2.5">
                    Proyecto
                  </th>
                  <th scope="col" className="w-36 px-1 py-2.5">
                    Área · solicitante
                  </th>
                  <th scope="col" className="min-w-44 px-1 py-2.5">
                    Concepto · motivo
                  </th>
                  <th scope="col" className="w-22 px-1 py-2.5 text-right">
                    Total
                  </th>
                  <th scope="col" className="w-30 px-2 py-2.5">
                    Estado
                  </th>
                </tr>
              </thead>
              <tbody>
                {visibles.map(({ c, e }) => (
                  <Fila
                    key={c.id}
                    c={c}
                    e={e}
                    rendicionId={rendicionId}
                    archivo={archivoDe(c)}
                    enlace={enlaces[c.archivo_id ?? ""]}
                    catalogos={catalogos}
                    conceptos={conceptos}
                    editable={editable}
                    intento={intento}
                    elegida={elegidas.has(c.id)}
                    onElegir={() => alternar(c.id)}
                    onGuardar={onGuardar}
                    onReleer={onReleer}
                    onBorrar={onBorrar}
                  />
                ))}
              </tbody>
              <tfoot>
                <tr className="border-t border-line">
                  <td colSpan={8} className="px-3 py-3 text-[13px] text-ink-3">
                    {cuenta.todos} comprobante{cuenta.todos === 1 ? "" : "s"}
                    {cuenta.descartados > 0 &&
                      ` · ${cuenta.descartados} descartado${cuenta.descartados === 1 ? "" : "s"} no suma${cuenta.descartados === 1 ? "" : "n"}`}
                  </td>
                  <td className="whitespace-nowrap px-2 py-3 text-right font-bold tabular-nums">
                    {soles(total)}
                    {dolares > 0 && <span className="block text-xs font-normal text-ink-3">y US$ {dolares.toFixed(2)}</span>}
                  </td>
                  <td />
                </tr>
              </tfoot>
            </table>
          </div>

          {/* Teléfono: una tarjeta corta por comprobante; los datos se abren al tocarla. */}
          <ul className="space-y-2 md:hidden">
            {visibles.map(({ c, e }) => (
              <Tarjeta
                key={c.id}
                c={c}
                e={e}
                rendicionId={rendicionId}
                archivo={archivoDe(c)}
                enlace={enlaces[c.archivo_id ?? ""]}
                catalogos={catalogos}
                conceptos={conceptos}
                editable={editable}
                intento={intento}
                onGuardar={onGuardar}
                onReleer={onReleer}
                onBorrar={onBorrar}
              />
            ))}
          </ul>
        </>
      )}
    </section>
  );
}
