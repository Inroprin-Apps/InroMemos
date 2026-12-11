"use client";

import { numeroCompleto, partirNumero, sumaQueNoCuadra, tipoCorto, type EstadoFila } from "@/modules/rendiciones/domain/comprobante";
import { aNumero } from "@/modules/rendiciones/domain/cuentas";
import { type CambiosComprobante } from "@/modules/rendiciones/infrastructure/datos";
import type { Catalogos, Comprobante, Sunat } from "@/shared/tipos";
import { IconoCheck } from "@/shared/ui/iconos";
import { botonPrincipal, botonSecundario, campo } from "@/shared/ui/piezas";
import { Lista, ListaProyecto, TONOS_FILA as TONOS, Texto, opcionesDeConceptos } from "../celdas";

// El formulario para revisar un comprobante, con la marca de lo que leyó la IA.

export function Formulario({
  c,
  e,
  repetido,
  catalogos,
  puede,
  esAdmin,
  intento,
  onGuardar,
  onConfirmar,
  esUltimo,
}: {
  c: Comprobante;
  e: EstadoFila;
  repetido: boolean;
  catalogos: Catalogos;
  puede: boolean;
  esAdmin: boolean;
  intento: number;
  onGuardar: (id: string, cambios: CambiosComprobante) => void;
  onConfirmar: () => void;
  esUltimo: boolean;
}) {
  const leidos = new Set(c.confianza?.campos ?? []);
  const editable = puede && !c.descartado;
  const k = (campo: string, valor: unknown) => `${campo}-${String(valor)}-${intento}`;
  const num = (v: string) => (v ? Number(v) : null);
  const rotulo = "flex flex-col gap-1 text-xs font-bold uppercase tracking-wide text-ink-3";
  const falta = (vacio: boolean) => (vacio && editable ? "border-warning bg-warning-soft/60" : "");

  return (
    <section aria-label="Datos del comprobante" className="flex flex-col gap-3 overflow-y-auto rounded-card border border-control bg-surface p-4">
      <div className="flex items-center gap-2">
        <h2 className="text-base font-bold">
          {tipoCorto(c.tipo_comprobante_id)} {numeroCompleto(c)}
        </h2>
        <span className={`ml-auto text-xs font-bold ${TONOS[e.clave]}`}>{e.texto}</span>
      </div>

      <div className="grid grid-cols-2 gap-3">
        <label className={rotulo}>
          <span>
            Fecha
            <MarcaIA leidos={leidos} campo="fecha" />
          </span>
          <input
            key={k("fecha", c.fecha)}
            type="date"
            className={`${campo} ${falta(!c.fecha)}`}
            defaultValue={c.fecha ?? ""}
            disabled={!editable}
            onBlur={(ev) => ev.target.value !== (c.fecha ?? "") && onGuardar(c.id, { fecha: ev.target.value || null })}
          />
        </label>
        <label className={rotulo}>
          <span>
            Tipo
            <MarcaIA leidos={leidos} campo="tipo_comprobante_id" />
          </span>
          <Lista
            valor={c.tipo_comprobante_id}
            etiqueta="Tipo de comprobante"
            opciones={catalogos.tipos}
            disabled={!editable}
            className={`${campo} ${falta(!c.tipo_comprobante_id)}`}
            onGuardar={(v) => onGuardar(c.id, { tipo_comprobante_id: v || null })}
          />
        </label>
        <label className={rotulo}>
          <span>
            N° comprobante
            <MarcaIA leidos={leidos} campo="numero" />
          </span>
          <Texto
            key={k("numero", numeroCompleto(c))}
            valor={numeroCompleto(c)}
            etiqueta="N° de comprobante"
            disabled={!editable}
            className={campo}
            onGuardar={(v) => onGuardar(c.id, partirNumero(v))}
          />
        </label>
        <label className={rotulo}>
          <span>
            RUC
            <MarcaIA leidos={leidos} campo="ruc" />
          </span>
          <Texto
            key={k("ruc", c.ruc)}
            valor={c.ruc}
            etiqueta="RUC"
            inputMode="numeric"
            disabled={!editable}
            className={campo}
            onGuardar={(v) => onGuardar(c.id, { ruc: v })}
          />
        </label>
        <label className={`${rotulo} col-span-2`}>
          <span>
            Proveedor
            <MarcaIA leidos={leidos} campo="proveedor" />
          </span>
          <Texto
            key={k("proveedor", c.proveedor)}
            valor={c.proveedor}
            etiqueta="Proveedor"
            disabled={!editable}
            className={campo}
            onGuardar={(v) => onGuardar(c.id, { proveedor: v })}
          />
        </label>
        <label className={`${rotulo} col-span-2`}>
          Proyecto
          <ListaProyecto
            valor={c.proyecto_id}
            proyectos={catalogos.proyectos}
            disabled={!editable}
            vacio="Elegir proyecto…"
            className={`${campo} ${falta(c.proyecto_id == null)}`}
            onGuardar={(id) => onGuardar(c.id, { proyecto_id: id })}
          />
        </label>
        <label className={rotulo}>
          Área
          <Lista
            valor={c.area_id}
            etiqueta="Área del solicitante"
            opciones={catalogos.areas}
            disabled={!editable}
            className={campo}
            onGuardar={(v) => onGuardar(c.id, { area_id: num(v) })}
          />
        </label>
        <label className={rotulo}>
          <span>
            Solicitante
            <MarcaIA leidos={leidos} campo="solicitante" />
          </span>
          <Texto
            key={k("solicitante", c.solicitante)}
            valor={c.solicitante}
            etiqueta="Solicitante"
            disabled={!editable}
            className={campo}
            onGuardar={(v) => onGuardar(c.id, { solicitante: v })}
          />
        </label>
        <label className={`${rotulo} col-span-2`}>
          <span>
            Concepto
            <MarcaIA leidos={leidos} campo="concepto_id" />
          </span>
          <Lista
            valor={c.concepto_id}
            etiqueta="Concepto"
            opciones={opcionesDeConceptos(catalogos.conceptos)}
            disabled={!editable}
            className={`${campo} ${falta(c.concepto_id == null)}`}
            onGuardar={(v) => onGuardar(c.id, { concepto_id: num(v) })}
          />
        </label>
        <label className={`${rotulo} col-span-2`}>
          <span>
            Descripción · motivo
            <MarcaIA leidos={leidos} campo="descripcion" />
          </span>
          <Texto
            key={k("descripcion", c.descripcion)}
            valor={c.descripcion}
            etiqueta="Descripción"
            disabled={!editable}
            className={campo}
            onGuardar={(v) => onGuardar(c.id, { descripcion: v })}
          />
        </label>
        <label className={rotulo}>
          <span>
            Total inc. IGV
            <MarcaIA leidos={leidos} campo="total" />
          </span>
          <Texto
            key={k("total", c.total)}
            valor={c.total == null ? "" : aNumero(c.total).toFixed(2)}
            etiqueta="Total"
            inputMode="decimal"
            disabled={!editable}
            className={`${campo} font-semibold ${falta(c.total == null)}`}
            onGuardar={(v) => onGuardar(c.id, { total: v === "" ? null : aNumero(v) })}
          />
        </label>
        <label className={rotulo}>
          Moneda
          <select className={campo} value={c.moneda} disabled={!editable} onChange={(ev) => onGuardar(c.id, { moneda: ev.target.value as "PEN" | "USD" })}>
            <option value="PEN">Soles</option>
            <option value="USD">Dólares</option>
          </select>
        </label>
      </div>

      {c.ruc && c.numero && (
        <p
          className={`flex gap-2 rounded-control px-3 py-2 text-[13px] ${repetido ? "bg-warning-soft text-warning-strong" : "bg-success-soft text-success-strong"}`}
        >
          {!repetido && <IconoCheck className="mt-0.5 h-4 w-4 shrink-0" />}
          {repetido ? "Este comprobante (RUC y número) ya está en otra rendición." : "No está registrado en otra rendición."}
        </p>
      )}

      {!!c.detalle?.length && <LineasPlanilla c={c} />}
      {c.sunat && <EnSunat s={c.sunat} />}

      {e.clave === "fuera" && (
        <p className="rounded-control bg-warning-soft px-3 py-2 text-[13px] text-warning-strong">
          La fecha cae fuera del viaje. {e.detalle}. Si el gasto es del viaje (por ejemplo, el taxi de la víspera), déjalo así.
        </p>
      )}

      {esAdmin && puede ? (
        <label className="block text-sm font-semibold text-ink">
          Observación para quien rinde
          <textarea
            key={k("observacion", c.observacion)}
            className={`mt-1.5 min-h-16 ${campo} ${c.observacion ? "border-danger" : ""}`}
            defaultValue={c.observacion}
            placeholder="Solo si algo de este comprobante está mal."
            onBlur={(ev) => ev.target.value.trim() !== c.observacion && onGuardar(c.id, { observacion: ev.target.value.trim() })}
          />
        </label>
      ) : (
        c.observacion && (
          <p className="rounded-control bg-danger-soft px-3 py-2 text-[13px] text-danger-strong">
            <b>Observación de administración:</b> {c.observacion}
          </p>
        )
      )}

      {c.total != null && c.moneda === "USD" && (
        <p className="text-[13px] text-ink-2">Importe en dólares: US$ {aNumero(c.total).toFixed(2)}. Administración lo convierte al tipo de cambio del día.</p>
      )}

      <div className="mt-auto flex flex-wrap gap-2 pt-2">
        <button type="button" onClick={onConfirmar} disabled={esUltimo && !e.porRevisar} className={`flex-1 ${botonPrincipal}`}>
          {puede ? "Confirmar y siguiente" : "Siguiente"}
        </button>
        {puede && (
          <button type="button" className={botonSecundario} onClick={() => onGuardar(c.id, { descartado: !c.descartado })}>
            {c.descartado ? "Recuperar" : "Descartar"}
          </button>
        )}
      </div>
    </section>
  );
}

/** «IA» junto a un campo que llenó la lectura automática: a revisar contra la imagen. */
function MarcaIA({ leidos, campo }: { leidos: Set<string>; campo: string }) {
  if (!leidos.has(campo)) return null;
  return (
    <span title="Lo llenó la lectura automática" className="ml-1.5 rounded bg-primary-soft px-1.5 py-px text-[10px] font-bold text-primary-strong">
      IA
    </span>
  );
}

/** Las líneas de una planilla, como las leyó la IA, y si suman su total. */
function LineasPlanilla({ c }: { c: Comprobante }) {
  const lineas = c.detalle ?? [];
  const suma = lineas.reduce((a, l) => a + (l.monto ?? 0), 0);
  const noCuadra = sumaQueNoCuadra(c) != null;
  return (
    <div className="rounded-control border border-line px-3 py-2 text-[13px]">
      <p className="font-semibold text-ink">Líneas de la planilla</p>
      <table className="mt-1 w-full">
        <tbody>
          {lineas.map((l, i) => (
            <tr key={i} className="align-top text-ink-2">
              <td className="whitespace-nowrap pr-2 tabular-nums">{l.fecha ? `${l.fecha.slice(8, 10)}/${l.fecha.slice(5, 7)}` : "—"}</td>
              <td className="pr-2">{[l.motivo, l.destino].filter(Boolean).join(" · ")}</td>
              <td className="whitespace-nowrap text-right tabular-nums">{l.monto == null ? "—" : l.monto.toFixed(2)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className={`mt-1 text-right font-semibold ${noCuadra ? "text-warning-strong" : "text-success-strong"}`}>
        Suman {suma.toFixed(2)}
        {noCuadra ? ` · el total dice ${aNumero(c.total ?? 0).toFixed(2)}: revisa la imagen` : " · cuadra con el total"}
      </p>
    </div>
  );
}

/** Lo que dice SUNAT de este comprobante (según INROCONTA): estado, notas, el PDF real y la ficha del proveedor. */
function EnSunat({ s }: { s: Sunat }) {
  const aviso = ["nota", "baja", "monto"].includes(s.estado);
  const tono = aviso ? "text-danger-strong" : s.estado === "ok" ? "text-success-strong" : "text-ink-2";
  const p = s.proveedor;
  const raro = p && ((p.estado && p.estado !== "ACTIVO") || (p.condicion && p.condicion !== "HABIDO"));
  return (
    <div className="rounded-control border border-line px-3 py-2 text-[13px]">
      <p className="font-semibold text-ink">
        SUNAT: <span className={tono}>{s.estado === "ok" ? "Validado" : s.mensaje}</span>
      </p>
      {s.total != null && s.estado !== "ok" && <p className="text-ink-2">Total en SUNAT: {s.total.toFixed(2)}</p>}
      {s.notas.map((n) => (
        <p key={`${n.tipo}${n.serie}${n.numero}`} className="text-danger-strong">
          {n.tipo === "08" ? "Nota de débito" : "Nota de crédito"} {n.serie}-{n.numero}
          {n.total != null ? ` por ${n.moneda ?? ""} ${Math.abs(n.total).toFixed(2)}` : ""}
        </p>
      ))}
      {p?.razon_social && (
        <p className="text-ink-2">
          {p.razon_social}
          {raro && <span className="font-semibold text-warning-strong"> · {[p.estado, p.condicion].filter(Boolean).join(", ")}</span>}
        </p>
      )}
      {s.pdf && (
        <a
          className="font-semibold text-primary-strong underline"
          href={`https://drive.google.com/file/d/${encodeURIComponent(s.pdf)}/view`}
          target="_blank"
          rel="noreferrer"
        >
          PDF de SUNAT (Drive de Contabilidad)
        </a>
      )}
    </div>
  );
}
