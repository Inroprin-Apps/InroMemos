"use client";

import Link from "next/link";
import { numeroCompleto, partirNumero, tipoCorto, type EstadoFila } from "@/modules/rendiciones/domain/comprobante";
import { aNumero } from "@/modules/rendiciones/domain/cuentas";
import type { CambiosComprobante } from "@/modules/rendiciones/infrastructure/datos";
import type { Archivo, Catalogos, Comprobante } from "@/shared/tipos";
import { Lista, ListaProyecto, Miniatura, TONOS_FILA as TONOS, Texto, celda, celdaChica, celdaFalta, type Opcion } from "./celdas";

// Un comprobante de la hoja: sus campos, su estado, y cómo se ve como fila (computadora) o tarjeta (teléfono).

type PropsFila = {
  c: Comprobante;
  e: EstadoFila;
  rendicionId: string;
  archivo: Archivo | undefined;
  enlace: string | undefined;
  catalogos: Catalogos;
  conceptos: Opcion[];
  editable: boolean;
  intento: number;
  onGuardar: (id: string, cambios: CambiosComprobante) => void;
  onReleer: (archivoId: string) => void;
  onBorrar: (archivoId: string) => void;
};

/** Los campos de una fila, compartidos entre la tabla y la tarjeta del teléfono. */
function campos({ c, e, catalogos, conceptos, editable, intento, onGuardar }: PropsFila) {
  const puede = editable && e.clave !== "descartado";
  const k = (campo: string, valor: unknown) => `${c.id}-${campo}-${String(valor)}-${intento}`;
  const num = (v: string) => (v ? Number(v) : null);
  // Lo que falta se marca, salvo mientras se lee: la lectura lo va a llenar.
  const marca = (vacio: boolean) => (vacio && e.clave !== "leyendo" && e.clave !== "descartado" ? celdaFalta : "");
  const tachado = e.clave === "descartado" ? "line-through" : "";

  return {
    fecha: (
      <input
        key={k("fecha", c.fecha)}
        type="date"
        aria-label="Fecha"
        className={`${celda} ${marca(!c.fecha)} ${tachado}`}
        defaultValue={c.fecha ?? ""}
        disabled={!puede}
        onBlur={(ev) => ev.target.value !== (c.fecha ?? "") && onGuardar(c.id, { fecha: ev.target.value || null })}
      />
    ),
    tipo: (
      <Lista
        valor={c.tipo_comprobante_id}
        etiqueta="Tipo de comprobante"
        opciones={catalogos.tipos.map((t) => ({ ...t, nombre: tipoCorto(t.id, t.nombre) }))}
        disabled={!puede}
        className={`${celda} font-semibold ${marca(!c.tipo_comprobante_id)}`}
        vacio="Tipo…"
        onGuardar={(v) => onGuardar(c.id, { tipo_comprobante_id: v || null })}
      />
    ),
    numero: (
      <Texto
        key={k("numero", numeroCompleto(c))}
        valor={numeroCompleto(c)}
        etiqueta="N° de comprobante"
        disabled={!puede}
        className={`${celdaChica} ${tachado} ${marca(!c.numero && c.tipo_comprobante_id !== "DJ")}`}
        placeholder={puede ? "N°" : undefined}
        onGuardar={(v) => onGuardar(c.id, partirNumero(v))}
      />
    ),
    proveedor: (
      <Texto
        key={k("proveedor", c.proveedor)}
        valor={c.proveedor}
        etiqueta="Proveedor"
        disabled={!puede}
        className={`${celda} ${tachado}`}
        onGuardar={(v) => onGuardar(c.id, { proveedor: v })}
      />
    ),
    ruc: (
      <Texto
        key={k("ruc", c.ruc)}
        valor={c.ruc}
        etiqueta="RUC"
        inputMode="numeric"
        disabled={!puede}
        className={celdaChica}
        placeholder={puede ? "RUC" : undefined}
        onGuardar={(v) => onGuardar(c.id, { ruc: v })}
      />
    ),
    proyecto: (
      <ListaProyecto
        valor={c.proyecto_id}
        proyectos={catalogos.proyectos}
        disabled={!puede}
        className={`${celda} ${marca(c.proyecto_id == null)}`}
        onGuardar={(id) => onGuardar(c.id, { proyecto_id: id })}
      />
    ),
    area: (
      <Lista
        valor={c.area_id}
        etiqueta="Área del solicitante"
        opciones={catalogos.areas}
        disabled={!puede}
        vacio="Área…"
        onGuardar={(v) => onGuardar(c.id, { area_id: num(v) })}
      />
    ),
    solicitante: (
      <Texto
        key={k("solicitante", c.solicitante)}
        valor={c.solicitante}
        etiqueta="Solicitante"
        disabled={!puede}
        className={celdaChica}
        placeholder={puede ? "Solicitante" : undefined}
        onGuardar={(v) => onGuardar(c.id, { solicitante: v })}
      />
    ),
    concepto: (
      <Lista
        valor={c.concepto_id}
        etiqueta="Concepto"
        opciones={conceptos}
        disabled={!puede}
        className={`${celda} ${marca(c.concepto_id == null)}`}
        vacio="Concepto…"
        onGuardar={(v) => onGuardar(c.id, { concepto_id: num(v) })}
      />
    ),
    descripcion: (
      <Texto
        key={k("descripcion", c.descripcion)}
        valor={c.descripcion}
        etiqueta="Descripción"
        disabled={!puede}
        className={celdaChica}
        placeholder={puede ? "Motivo del gasto" : undefined}
        onGuardar={(v) => onGuardar(c.id, { descripcion: v })}
      />
    ),
    total: (
      <Texto
        key={k("total", c.total)}
        valor={c.total == null ? "" : aNumero(c.total).toFixed(2)}
        etiqueta="Total"
        inputMode="decimal"
        disabled={!puede}
        className={`${celda} text-right font-semibold tabular-nums ${tachado} ${marca(c.total == null)}`}
        onGuardar={(v) => onGuardar(c.id, { total: v === "" ? null : aNumero(v) })}
      />
    ),
  };
}

function Estado({ c, e, archivo, editable, onGuardar, onReleer, onBorrar }: PropsFila) {
  return (
    <div className="flex flex-col gap-0.5">
      <span className={`text-[13px] font-bold ${TONOS[e.clave]}`} role={e.clave === "leyendo" ? "status" : undefined}>
        {e.texto}
      </span>
      {e.detalle && (
        <span className="line-clamp-2 text-xs text-ink-3" title={e.detalle}>
          {e.clave === "observado" ? `«${e.detalle}»` : e.detalle}
        </span>
      )}
      {editable && (
        <span className="flex gap-2 text-xs">
          {e.clave === "fallido" && archivo && (
            <button type="button" className="font-semibold text-primary-strong underline" onClick={() => onReleer(archivo.id)}>
              Reintentar
            </button>
          )}
          {e.clave !== "leyendo" && (
            <button type="button" className="text-ink-2 underline" onClick={() => onGuardar(c.id, { descartado: !c.descartado })}>
              {c.descartado ? "Recuperar" : "Descartar"}
            </button>
          )}
          {c.descartado && archivo && !archivo.drive_id && (
            <button
              type="button"
              className="text-danger-strong underline"
              onClick={() =>
                window.confirm("¿Borrar este archivo del todo? Se quitan la imagen y sus comprobantes descartados (queda anotado en el historial).") &&
                onBorrar(archivo.id)
              }
            >
              Borrar
            </button>
          )}
        </span>
      )}
    </div>
  );
}

export function Fila(p: PropsFila & { elegida: boolean; onElegir: () => void }) {
  const { c, e, rendicionId, archivo, enlace, editable, elegida, onElegir } = p;
  const f = campos(p);
  const fondo = elegida ? "bg-primary-soft/60" : e.clave === "descartado" ? "opacity-55" : e.porRevisar ? "bg-warning-soft/30" : "";
  return (
    <tr className={`border-t border-line align-middle ${fondo}`}>
      <td className="px-2 py-1.5">{editable && <input type="checkbox" aria-label="Elegir fila" checked={elegida} onChange={onElegir} />}</td>
      <td className="px-1 py-1.5">
        <Link href={`/rendicion/revisar/?id=${rendicionId}&c=${c.id}`} title="Revisar con la imagen" className="block w-fit">
          <Miniatura archivo={archivo} pagina={c.pagina} enlace={enlace} />
        </Link>
      </td>
      <td className="px-1 py-1.5">{f.fecha}</td>
      <td className="px-1 py-1.5">
        {f.tipo}
        {f.numero}
      </td>
      <td className="px-1 py-1.5">
        {f.proveedor}
        {f.ruc}
      </td>
      <td className="px-1 py-1.5">{f.proyecto}</td>
      <td className="px-1 py-1.5">
        {f.area}
        {f.solicitante}
      </td>
      <td className="px-1 py-1.5">
        {f.concepto}
        {f.descripcion}
      </td>
      <td className="px-1 py-1.5">{f.total}</td>
      <td className="px-2 py-1.5">
        <Estado {...p} />
      </td>
    </tr>
  );
}

export function Tarjeta(p: PropsFila) {
  const { c, e, rendicionId, archivo, enlace } = p;
  const f = campos(p);
  const rotulo = "block text-[11px] font-bold uppercase tracking-wider text-ink-3";
  return (
    <li className={`rounded-card border border-line ${e.clave === "descartado" ? "opacity-55" : ""}`}>
      <details>
        <summary className="flex cursor-pointer list-none items-center gap-3 p-3">
          <Miniatura archivo={archivo} pagina={c.pagina} enlace={enlace} />
          <span className="flex min-w-0 flex-1 flex-col">
            <span className="truncate font-semibold">{c.proveedor || (e.clave === "leyendo" ? "Leyendo…" : "Sin proveedor")}</span>
            <span className={`text-xs font-semibold ${TONOS[e.clave]}`}>
              {e.clave === "listo" ? `${tipoCorto(c.tipo_comprobante_id)} · ${numeroCompleto(c) || "s/n"}` : e.texto}
            </span>
          </span>
          <span className="font-bold tabular-nums">{c.total == null ? "—" : aNumero(c.total).toFixed(2)}</span>
        </summary>
        <div className="grid grid-cols-2 gap-x-3 gap-y-2 border-t border-line p-3">
          <label className={rotulo}>Fecha{f.fecha}</label>
          <label className={rotulo}>Total{f.total}</label>
          <label className={rotulo}>Tipo{f.tipo}</label>
          <label className={rotulo}>N°{f.numero}</label>
          <label className={`${rotulo} col-span-2`}>Proveedor{f.proveedor}</label>
          <label className={rotulo}>RUC{f.ruc}</label>
          <label className={rotulo}>Proyecto{f.proyecto}</label>
          <label className={rotulo}>Área{f.area}</label>
          <label className={rotulo}>Solicitante{f.solicitante}</label>
          <label className={`${rotulo} col-span-2`}>Concepto{f.concepto}</label>
          <label className={`${rotulo} col-span-2`}>Motivo{f.descripcion}</label>
          <div className="col-span-2 flex items-end justify-between gap-3">
            <Estado {...p} />
            <Link href={`/rendicion/revisar/?id=${rendicionId}&c=${c.id}`} className="text-sm font-semibold text-primary-strong underline">
              Ver imagen
            </Link>
          </div>
        </div>
      </details>
    </li>
  );
}
