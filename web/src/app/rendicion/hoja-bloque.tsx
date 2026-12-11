"use client";

import { useState } from "react";
import type { CambiosComprobante } from "@/modules/rendiciones/infrastructure/datos";
import type { Catalogos, Comprobante } from "@/shared/tipos";
import { ListaProyecto, celda } from "./celdas";

// Lo que se hace a varios comprobantes a la vez: el proyecto general y las acciones en bloque.

/**
 * El proyecto de toda la rendición de una vez: se elige arriba y se pone en
 * todos los comprobantes. Si alguno ya tenía otro, se pregunta antes de
 * pisarlo. Después, cada fila se puede cambiar a mano, y lo nuevo que se suba
 * hereda el proyecto de la última fila.
 */
export function ProyectoGeneral({
  vigentes,
  catalogos,
  onGuardarVarios,
}: {
  vigentes: Comprobante[];
  catalogos: Catalogos;
  onGuardarVarios: (ids: string[], cambios: CambiosComprobante) => Promise<void>;
}) {
  const [guardando, setGuardando] = useState(false);
  const distintos = new Set(vigentes.map((c) => c.proyecto_id));
  const comun = distintos.size === 1 ? vigentes[0].proyecto_id : null;
  const sinProyecto = vigentes.filter((c) => c.proyecto_id == null).length;

  const elegir = async (id: number | null) => {
    if (id == null) return;
    const conOtro = vigentes.filter((c) => c.proyecto_id != null && c.proyecto_id !== id);
    let ids = vigentes.filter((c) => c.proyecto_id !== id).map((c) => c.id);
    if (conOtro.length > 0) {
      const todos = window.confirm(
        `${conOtro.length} comprobante${conOtro.length === 1 ? " ya tiene" : "s ya tienen"} otro proyecto.\n\n` +
          "Aceptar: ponerles a todos este proyecto.\nCancelar: ponerlo solo a los que no tienen proyecto.",
      );
      if (!todos) ids = vigentes.filter((c) => c.proyecto_id == null).map((c) => c.id);
    }
    if (!ids.length) return;
    setGuardando(true);
    try {
      await onGuardarVarios(ids, { proyecto_id: id });
    } finally {
      setGuardando(false);
    }
  };

  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 rounded-control border border-line bg-surface-2 px-3 py-2 text-sm">
      <span className="font-semibold text-ink">Proyecto de toda la rendición</span>
      <ListaProyecto
        valor={comun}
        proyectos={catalogos.proyectos}
        disabled={guardando}
        className={`${celda} h-9 min-w-64 flex-1 sm:max-w-md`}
        vacio={distintos.size > 1 ? "Varios proyectos: elige uno para todos…" : "Elegir para todos…"}
        onGuardar={elegir}
      />
      <span className="text-[12.5px] text-ink-3">
        {guardando
          ? "Aplicando…"
          : sinProyecto > 0
            ? `${sinProyecto} sin proyecto. Luego puedes cambiar cualquiera a mano.`
            : "Puedes cambiar cualquier comprobante a mano."}
      </span>
    </div>
  );
}

export function AccionesEnBloque({
  cuantas,
  catalogos,
  onAplicar,
  onQuitar,
}: {
  cuantas: number;
  catalogos: Catalogos;
  onAplicar: (cambios: CambiosComprobante) => Promise<void>;
  onQuitar: () => void;
}) {
  const [area, setArea] = useState("");
  const [solicitante, setSolicitante] = useState("");
  const control = "h-8.5 rounded-lg border border-primary-line/30 bg-surface px-2 text-[13px] text-primary-strong";
  return (
    <div
      role="toolbar"
      aria-label="Acciones sobre lo elegido"
      className="flex flex-wrap items-center gap-2 rounded-control bg-primary-soft px-3 py-2 text-sm text-primary-strong"
    >
      <b className="mr-1">
        {cuantas} elegido{cuantas === 1 ? "" : "s"}
      </b>
      <select aria-label="Asignar proyecto" className={control} value="" onChange={(e) => e.target.value && onAplicar({ proyecto_id: Number(e.target.value) })}>
        <option value="">Asignar proyecto…</option>
        {catalogos.proyectos
          .filter((p) => p.activo)
          .map((p) => (
            <option key={p.id} value={p.id}>
              {p.nombre}
            </option>
          ))}
      </select>
      <select aria-label="Asignar concepto" className={control} value="" onChange={(e) => e.target.value && onAplicar({ concepto_id: Number(e.target.value) })}>
        <option value="">Asignar concepto…</option>
        {[...new Set(catalogos.conceptos.filter((c) => c.activo).map((c) => c.categoria))].sort().map((g) => (
          <optgroup key={g} label={g}>
            {catalogos.conceptos
              .filter((c) => c.activo && c.categoria === g)
              .map((c) => (
                <option key={c.id} value={c.id}>
                  {c.nombre}
                </option>
              ))}
          </optgroup>
        ))}
      </select>
      <span className="flex flex-wrap items-center gap-1.5">
        <select aria-label="Área para lo elegido" className={control} value={area} onChange={(e) => setArea(e.target.value)}>
          <option value="">Área…</option>
          {catalogos.areas
            .filter((a) => a.activo)
            .map((a) => (
              <option key={a.id} value={a.id}>
                {a.nombre}
              </option>
            ))}
        </select>
        <input
          aria-label="Solicitante para lo elegido"
          placeholder="Solicitante"
          className={`${control} w-36`}
          value={solicitante}
          onChange={(e) => setSolicitante(e.target.value)}
        />
        <button
          type="button"
          disabled={!area && !solicitante.trim()}
          className={`${control} font-semibold disabled:bg-disabled disabled:text-disabled-ink`}
          onClick={async () => {
            await onAplicar({ ...(area ? { area_id: Number(area) } : {}), ...(solicitante.trim() ? { solicitante: solicitante.trim() } : {}) });
            setArea("");
            setSolicitante("");
          }}
        >
          Aplicar
        </button>
      </span>
      <button type="button" className={`${control} font-semibold`} onClick={() => onAplicar({ descartado: true })}>
        Descartar
      </button>
      <button type="button" className="ml-auto text-[13px] underline" onClick={onQuitar}>
        Quitar selección
      </button>
    </div>
  );
}
