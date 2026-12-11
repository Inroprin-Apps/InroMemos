"use client";

import { FORMAS_PAGO, dinero, type Contexto, type Evento, type Linea, type Memo } from "@/modules/memos/infrastructure/memos";
import { IconoCarpeta } from "@/shared/ui/iconos";
import { botonPrincipal, botonSecundario } from "@/shared/ui/piezas";
import { ChipPago, Tarjeta } from "../piezas-memo";
import { LineaDeTiempo } from "../panel-lateral";
import { carriles, lineaDeTiempo, tiemposDelMemo } from "@/modules/memos/domain/memo-linea";
import { etiqueta } from "./comun";

// El memo ya enviado: resumen, líneas de pago, seguimiento, bitácora y legajo.

/** Resumen en grilla, como el detalle del diseño de Franco. */
export function Resumen({ memo, contexto }: { memo: Memo; contexto: Contexto }) {
  const unidad = contexto.catalogos.unidades.find((u) => u.id === memo.unidad_id);
  const tipo = contexto.catalogos.tipos.find((t) => t.codigo === memo.tipo_codigo);
  const fecha = (iso: string | null) =>
    iso
      ? new Date(iso).toLocaleString("es-PE", {
          timeZone: "America/Lima",
          day: "2-digit",
          month: "2-digit",
          year: "numeric",
          hour: "2-digit",
          minute: "2-digit",
          hour12: false,
        })
      : "—";
  const datos: [string, React.ReactNode][] = [
    ["Empresa", unidad?.empresa?.nombre ?? "—"],
    ["Área", unidad?.nombre ?? "—"],
    ["Tipo", tipo?.nombre ?? memo.tipo_codigo],
    ["Emisor", memo.emisor_nombre],
    ["Destinatario principal", memo.destinatario_nombre || memo.destinatario_correo || "—"],
    ["En copia", memo.copias.length ? memo.copias.join(", ") : "—"],
    [
      "Fecha de emisión",
      <span key="f" className="tabular-nums">
        {fecha(memo.emitido_en)}
      </span>,
    ],
    ["Versión", memo.version > 1 ? `${memo.version} (corregido)` : "1"],
    [
      "ID técnico",
      <span key="i" className="tabular-nums">
        {memo.id_tecnico ?? "—"}
      </span>,
    ],
  ];
  if (memo.requiere_pago)
    datos.push([
      "Total",
      <b key="t" className="tabular-nums">
        {dinero(memo.total, memo.moneda)}
      </b>,
    ]);
  if (memo.recibido_en) datos.push(["Cargo", `${fecha(memo.recibido_en)}${memo.valoracion ? ` · valoró ${memo.valoracion}/5` : ""}`]);
  return (
    <Tarjeta titulo="Resumen" nota={memo.confidencialidad !== "normal" ? `Confidencialidad: ${memo.confidencialidad}` : undefined}>
      <dl className="grid gap-x-5 gap-y-3 sm:grid-cols-3">
        {datos.map(([k, v]) => (
          <div key={k} className="min-w-0">
            <dt className={etiqueta}>{k}</dt>
            <dd className="break-words text-[13.5px] font-semibold text-ink">{v}</dd>
          </div>
        ))}
      </dl>
      {memo.drive_carpeta_id && (
        <a
          href={`https://drive.google.com/drive/folders/${memo.drive_carpeta_id}`}
          target="_blank"
          rel="noreferrer"
          className="mt-4 flex items-center gap-2.5 rounded-row bg-surface-2 px-3 py-2.5 text-[12.5px] text-ink-2 hover:text-ink"
        >
          <IconoCarpeta className="h-4 w-4 shrink-0" />
          <span className="min-w-0 truncate">
            Legajo: {unidad?.empresa?.nombre ?? ""} › {unidad?.nombre ?? ""} › MEMO {memo.numero_visible ?? ""}
          </span>
        </a>
      )}
    </Tarjeta>
  );
}

/** Las líneas de pago con su estado en el registro de gastos. */
export function LineasDePago({ memo, lineas, contexto }: { memo: Memo; lineas: Linea[]; contexto: Contexto }) {
  const conceptos = new Map(contexto.catalogos.conceptos.map((c) => [c.id, c.nombre]));
  const empresas = new Map(contexto.catalogos.empresas.map((e) => [e.id, e.nombre]));
  const reservado = memo.confidencialidad !== "normal";
  const estado = memo.estado_pago ? (
    <ChipPago estado={memo.estado_pago} />
  ) : ["aprobado", "enviado", "recibido"].includes(memo.estado) ? (
    <span className="text-[12px] text-ink-3">Por pasar</span>
  ) : (
    <span className="text-[12px] text-ink-3">—</span>
  );
  return (
    <Tarjeta titulo="Líneas de pago" nota="Una línea por comprobante, para trazar cada pago">
      {reservado ? (
        <p className="text-[13px] text-ink-2">
          Reservado: {lineas.length} líneas por {dinero(memo.total, memo.moneda)}. El detalle nominal va en el anexo restringido.
        </p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-[13px]">
            <thead>
              <tr className="border-b border-control text-left text-[11px] font-semibold uppercase tracking-[0.05em] text-ink-3">
                <th className="py-2 pr-3 font-semibold">Empresa pagadora</th>
                <th className="py-2 pr-3 font-semibold">Beneficiario</th>
                <th className="py-2 pr-3 font-semibold">Comprobante</th>
                <th className="py-2 pr-3 font-semibold">Forma</th>
                <th className="py-2 pr-3 text-right font-semibold">Monto</th>
                <th className="py-2 font-semibold">En el registro</th>
              </tr>
            </thead>
            <tbody>
              {lineas.map((l) => (
                <tr key={l.id} className="border-b border-line align-top">
                  <td className="py-2 pr-3">{l.empresa_pagadora_id ? empresas.get(l.empresa_pagadora_id) : "—"}</td>
                  <td className="py-2 pr-3">
                    {l.beneficiario || "—"}
                    <span className="block text-[11.5px] tabular-nums text-ink-3">
                      {l.beneficiario_doc}
                      {l.concepto_id ? ` · ${conceptos.get(l.concepto_id)}` : ""}
                    </span>
                  </td>
                  <td className="py-2 pr-3 tabular-nums">{l.numero ? `${l.tipo_comprobante} ${l.serie}-${l.numero}` : "—"}</td>
                  <td className="py-2 pr-3">
                    {FORMAS_PAGO[l.forma_pago]}
                    <span className="block text-[11.5px] text-ink-3">{l.banco ? `${l.banco} ${l.cuenta || l.cci}` : "Sin cuenta"}</span>
                  </td>
                  <td className="py-2 pr-3 text-right tabular-nums">{dinero(l.monto, l.moneda)}</td>
                  <td className="py-2">{estado}</td>
                </tr>
              ))}
              <tr>
                <td colSpan={4} className="py-2 pr-3 text-right text-[12px] font-bold uppercase tracking-[0.05em] text-ink-2">
                  Total
                </td>
                <td className="py-2 pr-3 text-right font-bold tabular-nums">{dinero(memo.total, memo.moneda)}</td>
                <td />
              </tr>
            </tbody>
          </table>
        </div>
      )}
    </Tarjeta>
  );
}

/** Pasos de la trazabilidad: del memo al pago, como la del diseño de Franco. */
const TRAZA: { titulo: string; nota: string; llega: (m: Memo) => boolean }[] = [
  { titulo: "Memo", nota: "aprobado", llega: (m) => ["aprobado", "enviado", "recibido"].includes(m.estado) },
  { titulo: "Registro de gastos", nota: "Análisis y Registro", llega: (m) => ["registrado", "programado", "pagado"].includes(m.estado_pago ?? "") },
  { titulo: "Programación y pagos", nota: "Tesorería", llega: (m) => ["programado", "pagado"].includes(m.estado_pago ?? "") },
  { titulo: "Pago", nota: "y voucher en el legajo", llega: (m) => m.estado_pago === "pagado" },
];

/** El seguimiento del memo: línea de tiempo en dos carriles, tiempos y trazabilidad. */
export function Seguimiento({ memo, eventos }: { memo: Memo; eventos: Evento[] }) {
  const linea = lineaDeTiempo(memo, eventos);
  const { documento, pago } = carriles(linea);
  const t = tiemposDelMemo(memo, eventos);
  const titulo = "mb-2 text-[11px] font-bold uppercase tracking-[0.07em] text-ink-3";
  const cifras: [string, string][] = [
    ["Emisión → aprobación", t.aprobacion ?? "—"],
    ["Emisión → cargo", t.cargo ?? "—"],
    ...(memo.requiere_pago
      ? ([
          ["Emisión → registro", t.registro ?? "—"],
          ["Emisión → pago", t.pago ?? "—"],
        ] as [string, string][])
      : []),
    ["Observaciones", t.observaciones === 0 ? "Ninguna" : t.observaciones === 1 ? "1 vez" : `${t.observaciones} veces`],
  ];
  return (
    <>
      <Tarjeta titulo="Línea de tiempo">
        <p className={titulo}>Estado del documento</p>
        <LineaDeTiempo pasos={documento} />
        {memo.requiere_pago && pago.length > 0 && (
          <>
            <p className={`${titulo} mt-2`}>Estado del pago</p>
            <LineaDeTiempo pasos={pago} />
          </>
        )}
      </Tarjeta>
      <Tarjeta titulo="Tiempos del memo">
        <dl className="grid grid-cols-2 gap-2.5">
          {cifras.map(([k, v]) => (
            <div key={k} className="rounded-row border border-line px-3 py-2.5">
              <dd className="text-[18px] font-extrabold tabular-nums tracking-[-0.02em] text-ink">{v}</dd>
              <dt className="text-[10.5px] font-bold uppercase tracking-[0.06em] text-ink-3">{k}</dt>
            </div>
          ))}
        </dl>
      </Tarjeta>
      {memo.requiere_pago && (
        <Tarjeta titulo="Trazabilidad" nota="Del memo al pago">
          <ol className="space-y-1.5">
            {TRAZA.map((p, i) => {
              const llego = p.llega(memo);
              return (
                <li key={p.titulo}>
                  {i > 0 && (
                    <span aria-hidden="true" className="block pb-1.5 text-center text-[11px] text-ink-3">
                      ↓
                    </span>
                  )}
                  <div
                    className={`flex items-center justify-between gap-3 rounded-row border px-3 py-2 text-[13px] ${
                      llego ? "border-line bg-surface-2" : "border-dashed border-control"
                    }`}
                  >
                    <span className={`flex items-center gap-2 font-semibold ${llego ? "text-ink" : "text-ink-3"}`}>
                      <span aria-hidden="true" className={`h-1.5 w-1.5 rounded-full ${llego ? "bg-success" : "bg-control"}`} />
                      {p.titulo}
                    </span>
                    <span className={`text-[12px] ${llego ? "text-ink-2" : "text-ink-3"}`}>
                      {llego ? (i === 0 ? (memo.id_tecnico ?? "aprobado") : "hecho") : `pendiente · ${p.nota}`}
                    </span>
                  </div>
                </li>
              );
            })}
          </ol>
        </Tarjeta>
      )}
    </>
  );
}

const PALABRAS_EVENTO: Record<string, string> = {
  creado: "Creó el borrador",
  emitido: "Emitió el memo",
  corregido: "Corrigió y volvió a enviar",
  aprobado: "Aprobó",
  observado: "Observó",
  anulado: "Anuló",
  recibido: "Dio el cargo",
  linea_insert: "Agregó una línea",
  linea_update: "Corrigió una línea",
  linea_delete: "Quitó una línea",
  pago: "Cambió el estado del pago",
};

export function Bitacora({ eventos }: { eventos: Evento[] }) {
  if (!eventos.length) return null;
  return (
    <Tarjeta titulo="Bitácora" nota="Quién hizo qué y cuándo. No se borra.">
      <ol className="space-y-2.5">
        {eventos.map((e) => {
          const d = e.detalle as { comentario?: string; motivo?: string; valoracion?: number; aprobado_por_emision?: boolean; modo_envio?: string };
          return (
            <li key={e.id} className="flex gap-3 text-[13px]">
              <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-primary" aria-hidden="true" />
              <span className="min-w-0">
                <b className="font-semibold text-ink">{PALABRAS_EVENTO[e.tipo] ?? e.tipo}</b>
                {d.aprobado_por_emision && (
                  <span className="text-ink-2"> · {d.modo_envio === "permiso" ? "enviado directo por permiso" : "aprobado al emitir"}</span>
                )}
                <span className="text-ink-2"> · {e.actor_nombre || "el sistema"}</span>
                <span className="block text-[11.5px] text-ink-3">
                  {new Date(e.en).toLocaleString("es-PE", { timeZone: "America/Lima", dateStyle: "medium", timeStyle: "short" })}
                </span>
                {(d.comentario || d.motivo) && <span className="mt-0.5 block text-ink-2">«{d.comentario || d.motivo}»</span>}
              </span>
            </li>
          );
        })}
      </ol>
    </Tarjeta>
  );
}

/** El PDF aprobado y el legajo en Drive (los genera el servidor al aprobarse). */
export function Legajo({ memo }: { memo: Memo }) {
  // Con el PDF listo, los botones van en la cabecera (como el diseño de Franco).
  if (!["aprobado", "enviado", "recibido"].includes(memo.estado) || memo.pdf_drive_id) return null;
  return (
    <Tarjeta titulo="PDF y legajo" nota={memo.pdf_drive_id ? "En Drive" : "Se genera en unos minutos"}>
      {memo.pdf_drive_id ? (
        <div className="flex flex-wrap gap-2.5">
          <a href={`https://drive.google.com/file/d/${memo.pdf_drive_id}/view`} target="_blank" rel="noreferrer" className={`text-[13px] ${botonPrincipal}`}>
            Abrir el PDF aprobado
          </a>
          {memo.drive_carpeta_id && (
            <a
              href={`https://drive.google.com/drive/folders/${memo.drive_carpeta_id}`}
              target="_blank"
              rel="noreferrer"
              className={`text-[13px] ${botonSecundario}`}
            >
              Carpeta del legajo
            </a>
          )}
        </div>
      ) : (
        <p className="text-[13px] text-ink-2">El PDF membretado con el sello se genera en Drive en unos minutos, con los sustentos al lado.</p>
      )}
    </Tarjeta>
  );
}
