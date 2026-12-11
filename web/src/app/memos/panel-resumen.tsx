"use client";

import { type ReactNode } from "react";
import { proximoCiclo, textoCorte, textoDia, type ReglasCorte } from "@/modules/memos/domain/memo-reglas";
import { espera, type Contexto, type Memo } from "@/modules/memos/infrastructure/memos";
import type { Persona } from "@/shared/auth/sesion";
import { IconoCheck, IconoDerecha, IconoReloj } from "@/shared/ui/iconos";
import { botonPrincipal, campoSuelto, Etiqueta } from "@/shared/ui/piezas";
import { vencido } from "./panel-logica";

// Lo de arriba del panel: el saludo con lo que te toca, las cifras, el aviso del corte y los selectores de filtro.

export const nombreMes = (m: string) => {
  const t = new Date(`${m}-15T12:00:00-05:00`).toLocaleDateString("es-PE", { month: "long", year: "numeric", timeZone: "America/Lima" });
  return t.charAt(0).toUpperCase() + t.slice(1);
};

export function Selector({
  etiqueta,
  valor,
  onCambiar,
  opciones,
}: {
  etiqueta: string;
  valor: string;
  onCambiar: (v: string) => void;
  opciones: [string, string][];
}) {
  return (
    <select aria-label={etiqueta} value={valor} onChange={(e) => onCambiar(e.target.value)} className={`max-w-56 text-[13px] ${campoSuelto}`}>
      {opciones.map(([v, t]) => (
        <option key={v} value={v}>
          {t}
        </option>
      ))}
    </select>
  );
}

/** Una cifra de la franja; si lleva a una pestaña, es un botón. */
export function Cifra({ etiqueta, valor, riesgo, onClick }: { etiqueta: string; valor: ReactNode | null; riesgo?: boolean; onClick?: () => void }) {
  const cuerpo = (
    <>
      <span className="flex items-center gap-1.5 whitespace-nowrap text-[10.5px] font-bold uppercase tracking-[0.06em] text-ink-3">
        {riesgo && <span className="h-1.75 w-1.75 rounded-full bg-danger" aria-label="Hay algo que revisar" />}
        {etiqueta}
      </span>
      <span className="text-[17px] font-extrabold tabular-nums tracking-[-0.02em] text-ink">{valor ?? <span className="hueco h-5 w-10" />}</span>
    </>
  );
  const clase = "flex min-w-fit flex-1 shrink-0 flex-col gap-0.5 border-r border-line px-4 py-2.5 text-left last:border-r-0";
  return onClick ? (
    <button type="button" onClick={onClick} className={`${clase} transition-colors duration-150 hover:bg-surface-2`}>
      {cuerpo}
    </button>
  ) : (
    <div className={clase}>{cuerpo}</div>
  );
}

/** «Tomás» de «Tomás Donoso» o de «DONOSO, TOMÁS». */
function primerNombre(n: string): string {
  const w = (n.includes(",") ? n.split(",")[1] : n).trim().split(/\s+/)[0] ?? "";
  return w.charAt(0).toUpperCase() + w.slice(1).toLowerCase();
}

function saludo(ahora: number): string {
  const h = Number(new Date(ahora).toLocaleString("en-US", { hour: "numeric", hourCycle: "h23", timeZone: "America/Lima" }));
  return h < 12 ? "Buenos días" : h < 19 ? "Buenas tardes" : "Buenas noches";
}

/**
 * Lo primero que se ve: qué te toca hoy. Cuántos memos te esperan y de qué
 * tipo, cuáles con pago tienen que aprobarse antes del corte para pagarse a
 * tiempo, y cuáles ya pasaron la meta de atención.
 */
export function Bienvenida({
  persona,
  esperan,
  contexto,
  ahora,
  viendo,
  onRevisar,
}: {
  persona: Persona;
  esperan: Memo[];
  contexto: Contexto;
  ahora: number;
  viendo: boolean;
  onRevisar: () => void;
}) {
  const hola = `${saludo(ahora)}${persona.nombre ? `, ${primerNombre(persona.nombre)}` : ""}.`;
  if (esperan.length === 0) {
    return (
      <p className="flex items-center gap-2 px-1 text-[13.5px] text-ink-2">
        <IconoCheck className="h-4 w-4 shrink-0 text-success-strong" />
        <span>
          <b className="font-semibold text-ink">{hola}</b> No tienes memos pendientes.
        </span>
      </p>
    );
  }
  const p = contexto.catalogos.parametros;
  const que = (k: ReturnType<typeof espera>) => esperan.filter((m) => espera(m, persona, contexto.permisos) === k);
  const aprobar = que("aprobar");
  const cargo = que("cargo");
  const corregir = que("corregir");
  const partes = [
    aprobar.length && `${aprobar.length} por aprobar`,
    cargo.length && `${cargo.length} por dar el cargo`,
    corregir.length && `${corregir.length} por corregir`,
  ].filter(Boolean);
  const conPago = aprobar.filter((m) => m.requiere_pago);
  const ciclo = proximoCiclo(new Date(ahora), p);
  const vencidos = esperan.filter((m) => vencido(m, p.meta_atencion_horas, ahora)).length;
  return (
    <section
      aria-label="Lo que te toca"
      className="flex flex-wrap items-center gap-x-6 gap-y-3 rounded-card border border-primary/30 bg-primary-soft/50 px-4 py-3.5"
    >
      <div className="min-w-0 flex-1">
        <p className="text-[15px] text-ink">
          <b className="font-semibold">{hola}</b> Te {esperan.length === 1 ? "espera 1 memo" : `esperan ${esperan.length} memos`}
          {partes.length > 0 && <span className="text-ink-2">: {partes.join(" · ")}</span>}.
        </p>
        {(conPago.length > 0 || vencidos > 0) && (
          <p className="mt-1.5 flex flex-wrap gap-1.5">
            {conPago.length > 0 && (
              <Etiqueta tono="aviso">
                {conPago.length === 1 ? "1 con pago" : `${conPago.length} con pago`}: apruébalos antes del {textoCorte(ciclo.corte)} para pagarse el{" "}
                {textoDia(ciclo.pago)}
              </Etiqueta>
            )}
            {vencidos > 0 && (
              <Etiqueta tono="peligro">
                {vencidos === 1 ? "1 pasó" : `${vencidos} pasaron`} la meta de {p.meta_atencion_horas} h
              </Etiqueta>
            )}
          </p>
        )}
      </div>
      {!viendo && (
        <button type="button" onClick={onRevisar} className={`inline-flex items-center gap-1.5 ${botonPrincipal}`}>
          {esperan.length === 1 ? "Revisarlo" : `Revisar los ${esperan.length}`}
          <IconoDerecha className="h-4 w-4" />
        </button>
      )}
    </section>
  );
}

/** El próximo corte (por defecto lun/mié 16:00), su día de pago y cuántos memos entran. */
export function Corte({ reglas, entran, porAprobar }: { reglas?: Partial<ReglasCorte>; entran: number | null; porAprobar: number | null }) {
  const c = proximoCiclo(new Date(), reglas);
  return (
    <p className="flex flex-wrap items-center gap-x-3 gap-y-1.5 rounded-card border border-line bg-surface px-4 py-2.5 text-[12.5px] text-ink-2">
      <IconoReloj className="h-4 w-4 shrink-0 text-warning-strong" />
      <span>
        Próximo corte: <b className="font-semibold text-ink">{textoCorte(c.corte)}</b> · pago el {textoDia(c.pago)}
      </span>
      {entran != null && entran > 0 && (
        <Etiqueta tono="ok">
          {entran} {entran === 1 ? "memo entra" : "memos entran"} a tiempo
        </Etiqueta>
      )}
      {porAprobar != null && porAprobar > 0 && <Etiqueta tono="aviso">{porAprobar} por aprobar antes del corte</Etiqueta>}
    </p>
  );
}
