"use client";

import { useState } from "react";
import {
  ENTREGA_VIATICOS,
  agregarLinea,
  dinero,
  quitarLinea,
  type CambiosLinea,
  type Contexto,
  type Linea,
  type Memo,
} from "@/modules/memos/infrastructure/memos";
import { IconoMas } from "@/shared/ui/iconos";
import { botonSecundario } from "@/shared/ui/piezas";
import { Tarjeta } from "../piezas-memo";
import { LineaEditable } from "./linea-editable";

export function LineasEditables({
  memo,
  lineas,
  contexto,
  onCambiar,
  onLineas,
  onFalla,
  onPendiente,
}: {
  memo: Memo;
  lineas: Linea[];
  contexto: Contexto;
  onCambiar: (l: Linea, c: CambiosLinea) => void;
  onLineas: (ls: Linea[]) => void;
  onFalla: (f: string | null) => void;
  onPendiente: (id: string, faltas: string[]) => void;
}) {
  const [agregando, setAgregando] = useState(false);
  const tipo = contexto.catalogos.tipos.find((t) => t.codigo === memo.tipo_codigo);
  const total = lineas.reduce((s, l) => s + (Number(l.monto) || 0), 0);

  const agregar = async () => {
    setAgregando(true);
    onFalla(null);
    try {
      const l = await agregarLinea(memo.id, (lineas.at(-1)?.orden ?? 0) + 1, memo.empresa_id, lineas[0]?.moneda ?? "PEN");
      onLineas([...lineas, l]);
    } catch (e) {
      onFalla((e as Error).message);
    } finally {
      setAgregando(false);
    }
  };

  const quitar = async (l: Linea) => {
    onFalla(null);
    try {
      await quitarLinea(l.id);
      onLineas(lineas.filter((x) => x.id !== l.id));
    } catch (e) {
      onFalla((e as Error).message);
    }
  };

  return (
    <Tarjeta
      paso={3}
      titulo="Datos de pago"
      nota={
        tipo?.modo_lineas === "por_documento"
          ? "Una línea por comprobante"
          : tipo?.modo_lineas === "agrupado_cc"
            ? "Una línea por concepto y centro de costo"
            : `Una línea por persona · se agrupa desde ${tipo?.agrupa_desde ?? 15}`
      }
    >
      {memo.tipo_codigo === ENTREGA_VIATICOS && (
        <p className="mb-3 rounded-row bg-primary-soft px-3 py-2 text-[13px] text-primary-strong">
          Una línea por persona que viaja, con las fechas del viaje. Los comprobantes no van acá: después del viaje se escanean en <b>Mis rendiciones</b>. Si la
          persona no tiene cuenta en INROMEMOS, rinde quien emite este memo.
        </p>
      )}
      <div className="space-y-3">
        {lineas.map((l, i) => (
          <LineaEditable
            key={l.id}
            n={i + 1}
            linea={l}
            contexto={contexto}
            modo={tipo?.modo_lineas ?? "detalle"}
            entrega={memo.tipo_codigo === ENTREGA_VIATICOS}
            onCambiar={onCambiar}
            onQuitar={quitar}
            onPendiente={onPendiente}
          />
        ))}
      </div>
      <div className="mt-3 flex flex-wrap items-center justify-between gap-2.5">
        <button type="button" onClick={agregar} disabled={agregando} className={`inline-flex items-center gap-2 text-[13px] ${botonSecundario}`}>
          <IconoMas className="h-4 w-4" />
          Agregar línea
        </button>
        <span className="text-[13.5px] text-ink-2">
          Total <b className="text-ink tabular-nums">{dinero(total, lineas[0]?.moneda ?? "PEN")}</b>
        </span>
      </div>
    </Tarjeta>
  );
}
