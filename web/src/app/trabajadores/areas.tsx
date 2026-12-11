"use client";

import { useState } from "react";
import { arbolDelArea, codigoIrp, jefeDeSubarea, nombrePropio, type Irp, type Trabajador } from "@/modules/trabajadores/infrastructure/trabajadores";
import { Etiqueta, campoSuelto } from "@/shared/ui/piezas";

// La vista por áreas: una tarjeta por IRP con su jefe, y dentro cada subárea con su gente.

export const SIN_IRP = -1;

const nombreCorto = (n: string) => nombrePropio(n).split(",").reverse().join(" ").trim();

/** Un IRP: quién lo tiene a cargo y, dentro, cada subárea con su jefe y su equipo. */
export function TarjetaIrp({
  irp,
  gente,
  todos,
  porDni,
  onAbrir,
  onJefe,
}: {
  irp: Irp | null;
  gente: Trabajador[];
  todos: Trabajador[];
  porDni: Map<string, Trabajador>;
  onAbrir: (dni: string) => void;
  onJefe: (codigo: number, jefe: string | null) => void;
}) {
  const [eligiendo, setEligiendo] = useState(false);
  const jefe = irp?.jefe_dni ? porDni.get(irp.jefe_dni) : null;
  // Quien tiene el IRP a cargo va en el encabezado, no dentro de una subárea:
  // así los que le reportan (p. ej. Kory, Jossepe, Mónica) encabezan cada una al mismo nivel.
  const equipo = gente.filter((t) => !irp?.jefe_dni || t.dni !== irp.jefe_dni);
  const subareas = [...new Set(equipo.map((t) => t.subarea || ""))].sort((a, b) => Number(a === "") - Number(b === "") || a.localeCompare(b, "es"));
  const revisar = gente.filter((t) => t.revisar).length;
  return (
    <section id={`irp-${irp?.codigo ?? SIN_IRP}`} className={`scroll-mt-4 rounded-card border bg-surface ${irp ? "border-control" : "border-warning/60"}`}>
      <header className="flex flex-wrap items-start justify-between gap-3 border-b border-line px-4 py-3">
        <div className="min-w-0">
          <p className="text-[11px] font-bold uppercase tracking-wider text-ink-3">{irp ? codigoIrp(irp.codigo) : "Por ubicar"}</p>
          <h2 className="text-[17px] font-bold text-ink">{irp ? irp.nombre : "Sin IRP"}</h2>
          {/* La Gerencia general no tiene a nadie por encima: no se muestra «A cargo». */}
          {irp?.codigo === 0 ? null : irp ? (
            eligiendo ? (
              <select
                aria-label={`Quién tiene a cargo ${codigoIrp(irp.codigo)}`}
                autoFocus
                className={`${campoSuelto} mt-1 text-[13px]`}
                value={irp.jefe_dni ?? ""}
                onBlur={() => setEligiendo(false)}
                onChange={(e) => {
                  onJefe(irp.codigo, e.target.value || null);
                  setEligiendo(false);
                }}
              >
                <option value="">Sin responsable</option>
                {todos
                  .filter((t) => t.activo)
                  .map((t) => (
                    <option key={t.dni} value={t.dni}>
                      {nombrePropio(t.nombre)}
                    </option>
                  ))}
              </select>
            ) : (
              <p className="text-[13px] text-ink-2">
                A cargo:{" "}
                {jefe ? (
                  <button type="button" onClick={() => onAbrir(jefe.dni)} className="font-bold text-ink hover:underline">
                    {nombreCorto(jefe.nombre)}
                  </button>
                ) : (
                  <b className="text-ink">sin responsable</b>
                )}
                {jefe && jefe.irp !== irp.codigo && <span className="text-ink-3"> (desde {jefe.irp != null ? codigoIrp(jefe.irp) : "otro IRP"})</span>}
                <button type="button" onClick={() => setEligiendo(true)} className="ml-2 text-[12px] font-semibold text-primary-strong underline">
                  cambiar
                </button>
              </p>
            )
          ) : (
            <p className="text-[13px] text-ink-3">Personas sin IRP: ábrelas y elige su IRP y subárea.</p>
          )}
        </div>
        <div className="flex gap-1.5">
          <Etiqueta tono="neutro">{gente.length} personas</Etiqueta>
          {subareas.length > 1 && <Etiqueta tono="neutro">{subareas.length} subáreas</Etiqueta>}
          {revisar > 0 && <Etiqueta tono="aviso">{revisar} por revisar</Etiqueta>}
        </div>
      </header>
      <div className={`grid gap-3 p-3 ${subareas.length > 1 ? "xl:grid-cols-2" : ""}`}>
        {subareas.map((s) => (
          <Subarea key={s} nombre={s} gente={equipo.filter((t) => (t.subarea || "") === s)} porDni={porDni} onAbrir={onAbrir} />
        ))}
      </div>
    </section>
  );
}

function Subarea({ nombre, gente, porDni, onAbrir }: { nombre: string; gente: Trabajador[]; porDni: Map<string, Trabajador>; onAbrir: (dni: string) => void }) {
  const arbol = arbolDelArea(gente);
  const dnis = new Set(gente.map((t) => t.dni));
  const lider = jefeDeSubarea(gente);
  const liderT = lider ? porDni.get(lider) : null;
  return (
    <div className="self-start overflow-hidden rounded-control border border-line">
      <div className="flex items-baseline justify-between gap-2 bg-surface-2 px-3 py-2">
        <h3 className="text-[13.5px] font-bold text-ink">{nombre || "Sin subárea"}</h3>
        <span className="truncate text-[12px] text-ink-3">
          {liderT ? `A cargo: ${nombreCorto(liderT.nombre)} · ` : ""}
          {gente.length}
        </span>
      </div>
      <ul className="divide-y divide-line">
        {arbol.map(({ t, nivel }) => {
          const jefe = t.jefe_dni ? porDni.get(t.jefe_dni) : null;
          // El jefe de fuera de la subárea se nombra; el de dentro se ve por la sangría.
          const jefeFuera = jefe && !dnis.has(jefe.dni);
          return (
            <li key={t.dni}>
              <button
                type="button"
                onClick={() => onAbrir(t.dni)}
                className={`flex w-full items-start gap-2 py-2 pr-3 text-left transition-colors hover:bg-surface-2 ${t.activo ? "" : "opacity-55"}`}
                style={{ paddingLeft: `${12 + Math.min(nivel, 4) * 20}px` }}
              >
                {nivel > 0 && (
                  <span aria-hidden className="mt-0.5 text-ink-3">
                    └
                  </span>
                )}
                <span className="min-w-0 flex-1">
                  <span className={`block truncate text-[13.5px] text-ink ${t.dni === lider ? "font-bold" : "font-semibold"}`}>{nombrePropio(t.nombre)}</span>
                  <span className="block truncate text-[12.5px] text-ink-3">
                    {[t.puesto || "Sin puesto", t.correo, jefeFuera ? `jefe: ${nombreCorto(jefe.nombre)}` : null].filter(Boolean).join(" · ")}
                  </span>
                </span>
                <span className="flex shrink-0 flex-wrap justify-end gap-1">
                  {t.empresa && t.empresa_planilla && t.empresa !== t.empresa_planilla && (
                    <Etiqueta tono="neutro" className="!px-2 !py-0.5 !text-[11px]">
                      planilla {t.empresa_planilla}
                    </Etiqueta>
                  )}
                  {!t.activo && (
                    <Etiqueta tono="neutro" className="!px-2 !py-0.5 !text-[11px]">
                      cesado
                    </Etiqueta>
                  )}
                  {t.revisar && (
                    <span title={t.revisar}>
                      <Etiqueta tono="aviso" className="!px-2 !py-0.5 !text-[11px]">
                        revisar
                      </Etiqueta>
                    </span>
                  )}
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
