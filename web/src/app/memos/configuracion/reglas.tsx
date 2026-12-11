"use client";

import { useState } from "react";
import { dinero, ENTREGA_VIATICOS, type Contexto, type TipoMemo, type Unidad } from "@/modules/memos/infrastructure/memos";
import {
  activarTipo,
  cambiarPermisoTipo,
  darPermisoTipo,
  guardarParametros,
  type NuevoPermiso,
  type PermisoTipo,
  type UsuarioMemo,
} from "@/modules/memos/infrastructure/memos-admin";
import { proximoCiclo, textoCorte, textoDia } from "@/modules/memos/domain/memo-reglas";
import { Interruptor } from "../../administracion";
import { botonPrincipal, botonSecundario, campoSuelto, Etiqueta } from "@/shared/ui/piezas";
import { ChipPropuesta, Tarjeta } from "../piezas-memo";

// Las reglas del flujo: corte, pago y plazos; qué funciones están prendidas; y qué tipos salen directo sin aprobación.

const DIAS_HABILES = [
  { n: 1, corto: "Lun" },
  { n: 2, corto: "Mar" },
  { n: 3, corto: "Mié" },
  { n: 4, corto: "Jue" },
  { n: 5, corto: "Vie" },
];

const HORAS = Array.from({ length: 17 }, (_, i) => i + 6);

/** Días hábiles como botones que se marcan y desmarcan. */
function Dias({ etiqueta, valor, onCambiar }: { etiqueta: string; valor: number[]; onCambiar: (v: number[]) => void }) {
  return (
    <div role="group" aria-label={etiqueta} className="flex flex-wrap gap-1.5">
      {DIAS_HABILES.map((d) => {
        const marcado = valor.includes(d.n);
        return (
          <button
            key={d.n}
            type="button"
            aria-pressed={marcado}
            onClick={() => onCambiar(marcado ? valor.filter((x) => x !== d.n) : [...valor, d.n].sort((a, b) => a - b))}
            className={`min-w-12 rounded-[9px] border px-2.5 py-1.5 text-[13px] font-semibold transition-colors duration-100 ${
              marcado ? "border-primary bg-primary text-on-fill" : "border-control bg-surface text-ink-2 hover:bg-surface-2"
            }`}
          >
            {d.corto}
          </button>
        );
      })}
    </div>
  );
}

/**
 * Cuándo se corta y se paga, y los plazos de los avisos. Antes estaban fijos;
 * ahora administración los ajusta y la plataforma entera los usa.
 */
export function CortePago({ contexto, hacer }: { contexto: Contexto; hacer: (f: () => Promise<unknown>, ok: string) => void }) {
  const p = contexto.catalogos.parametros;
  const inicial = {
    dias_corte: p.dias_corte,
    hora_corte: p.hora_corte,
    dias_pago: p.dias_pago,
    horas_recordatorio: p.horas_recordatorio,
    meta_atencion_horas: p.meta_atencion_horas,
    umbral_agrupacion: p.umbral_agrupacion,
  };
  const [f, setF] = useState(inicial);
  const cambio = JSON.stringify(f) !== JSON.stringify(inicial);
  const problema =
    f.dias_corte.length === 0
      ? "Marca al menos un día de corte."
      : f.dias_pago.length === 0
        ? "Marca al menos un día de pago."
        : !(f.horas_recordatorio >= 1 && f.horas_recordatorio <= 48)
          ? "El recordatorio va de 1 a 48 horas."
          : !(f.meta_atencion_horas >= 1 && f.meta_atencion_horas <= 72)
            ? "La meta de atención va de 1 a 72 horas."
            : !(f.umbral_agrupacion >= 1)
              ? "La planilla empieza desde 1 persona o más."
              : null;
  const ejemplo = f.dias_corte.length && f.dias_pago.length ? proximoCiclo(new Date(), f) : null;
  const numero = (clave: "horas_recordatorio" | "meta_atencion_horas" | "umbral_agrupacion", etiqueta: string, sufijo: string, ayuda: string) => (
    <label className="block">
      <span className="text-[13px] font-semibold text-ink">{etiqueta}</span>
      <span className="mt-1 flex items-center gap-2">
        <input
          type="number"
          min={1}
          inputMode="numeric"
          className={`w-20 ${campoSuelto}`}
          value={Number.isFinite(f[clave]) ? f[clave] : ""}
          onChange={(e) => setF({ ...f, [clave]: e.target.valueAsNumber })}
        />
        <span className="text-[13px] text-ink-2">{sufijo}</span>
      </span>
      <span className="mt-1 block text-[12.5px] text-ink-3">{ayuda}</span>
    </label>
  );
  return (
    <Tarjeta titulo="Corte, pago y plazos" nota="Lo usa toda la plataforma: el aviso de corte, el panel, los recordatorios y los KPIs">
      <div className="grid gap-5 md:grid-cols-2">
        <div className="space-y-4">
          <div>
            <p className="mb-1.5 text-[13px] font-semibold text-ink">Días de corte</p>
            <Dias etiqueta="Días de corte" valor={f.dias_corte} onCambiar={(v) => setF({ ...f, dias_corte: v })} />
          </div>
          <label className="block">
            <span className="text-[13px] font-semibold text-ink">Hora de corte</span>
            <select className={`mt-1 block ${campoSuelto}`} value={f.hora_corte} onChange={(e) => setF({ ...f, hora_corte: Number(e.target.value) })}>
              {HORAS.map((h) => (
                <option key={h} value={h}>
                  {`${h % 12 || 12}:00 ${h < 12 ? "am" : "pm"}`}
                </option>
              ))}
            </select>
            <span className="mt-1 block text-[12.5px] text-ink-3">Lo aprobado a esa hora exacta ya pasa al corte siguiente.</span>
          </label>
          <div>
            <p className="mb-1.5 text-[13px] font-semibold text-ink">Días de pago</p>
            <Dias etiqueta="Días de pago" valor={f.dias_pago} onCambiar={(v) => setF({ ...f, dias_pago: v })} />
            <p className="mt-1 text-[12.5px] text-ink-3">Cada corte se paga el primer día de pago que viene después.</p>
          </div>
        </div>
        <div className="space-y-4">
          {numero("horas_recordatorio", "Recordatorio", "horas", "Cada cuánto se recuerda a quien tiene un memo esperando (aprobar o dar el cargo).")}
          {numero(
            "meta_atencion_horas",
            "Meta de atención",
            "horas",
            "Lo que se espera que tarde una aprobación. Pasado ese tiempo, el memo sale en rojo y cuenta en los KPIs.",
          )}
          {numero(
            "umbral_agrupacion",
            "Planilla desde",
            "personas",
            "Un memo con esa cantidad de personas o más se paga agrupado, en planilla (salvo que el tipo diga otra cosa).",
          )}
        </div>
      </div>
      {ejemplo && (
        <p className="mt-4 rounded-row bg-surface-2 px-3 py-2 text-[13px] text-ink-2">
          Con esto, lo aprobado ahora entra al corte del <b className="font-semibold text-ink">{textoCorte(ejemplo.corte)}</b> y se paga el{" "}
          <b className="font-semibold text-ink">{textoDia(ejemplo.pago)}</b>.
        </p>
      )}
      {problema && <p className="mt-3 text-[13px] text-danger-strong">{problema}</p>}
      <div className="mt-4 flex flex-wrap gap-2">
        <button
          type="button"
          className={botonPrincipal}
          disabled={!cambio || !!problema}
          onClick={() => hacer(() => guardarParametros(f), "Corte, pago y plazos guardados.")}
        >
          Guardar
        </button>
        {cambio && (
          <button type="button" className={botonSecundario} onClick={() => setF(inicial)}>
            Deshacer
          </button>
        )}
      </div>
    </Tarjeta>
  );
}

/**
 * Lo que INROMEMOS agregó al diseño original se puede apagar: así Franco
 * decide. Apagado, la plataforma se comporta como en su diseño.
 */
export function Funciones({ contexto, hacer }: { contexto: Contexto; hacer: (f: () => Promise<unknown>, ok: string) => void }) {
  const p = contexto.catalogos.parametros;
  const viaticos = contexto.catalogos.tipos.find((t) => t.codigo === ENTREGA_VIATICOS);
  const filas: { clave: string; titulo: string; que: string; apagado: string; activo: boolean; cambiar: (v: boolean) => Promise<unknown> }[] = [
    {
      clave: "segundo",
      titulo: "Segundo control de pagos",
      que: "Un memo con pago que emite el jefe o el suplente lo aprueba la otra persona del área o, si no hay, administración.",
      apagado: "Apagado: el jefe que emite un pago lo aprueba al emitir.",
      activo: p.segundo_control_pagos,
      cambiar: (v) => guardarParametros({ segundo_control_pagos: v }),
    },
    {
      clave: "cuenta",
      titulo: "Cuenta verificada antes de pagar",
      que: "Un memo con una cuenta bancaria nueva o distinta no pasa a InroPay hasta que quien verifica cuentas la apruebe.",
      apagado: "Apagado: pasa a InroPay con la cuenta pendiente de verificar.",
      activo: p.cuenta_verificada_para_pagar,
      cambiar: (v) => guardarParametros({ cuenta_verificada_para_pagar: v }),
    },
    {
      clave: "solicitar",
      titulo: "Solicitar memo",
      que: "Cualquier persona pide un memo a un área desde Memorandums; le llega a su jefatura.",
      apagado: "Apagado: no aparece en Memorandums. «Solicitar viáticos» sigue en Rendiciones.",
      activo: p.solicitar_memo,
      cambiar: (v) => guardarParametros({ solicitar_memo: v }),
    },
  ];
  if (viaticos) {
    filas.push({
      clave: "viaticos",
      titulo: "Entrega de viáticos (a rendir)",
      que: "Un tipo de memo para entregar viáticos antes del viaje, separado del reembolso. Se rinde en Rendiciones.",
      apagado: "Apagado: no se puede emitir; queda solo el reembolso de viáticos.",
      activo: viaticos.activo,
      cambiar: (v) => activarTipo(ENTREGA_VIATICOS, v),
    });
  }
  return (
    <Tarjeta titulo="Funciones de INROMEMOS" nota="Lo que se agregó al diseño original. Apagado, funciona como en el diseño de Franco">
      <ul className="divide-y divide-line">
        {filas.map((f) => (
          <li key={f.clave} className="flex items-start gap-4 py-3 first:pt-0 last:pb-0">
            <div className="min-w-0 flex-1">
              <p className="flex flex-wrap items-center gap-2 text-[14px] font-semibold text-ink">
                {f.titulo}
                <ChipPropuesta />
              </p>
              <p className="mt-0.5 text-[13px] text-ink-2">{f.que}</p>
              {!f.activo && <p className="mt-0.5 text-[12.5px] text-ink-3">{f.apagado}</p>}
            </div>
            <Interruptor activo={f.activo} etiqueta={f.titulo} onCambiar={(v) => hacer(() => f.cambiar(v), `${f.titulo}: ${v ? "encendido" : "apagado"}.`)} />
          </li>
        ))}
      </ul>
    </Tarjeta>
  );
}

const hoyLima = () => new Date().toLocaleDateString("en-CA", { timeZone: "America/Lima" });

/**
 * Permisos por persona y tipo de memo (reunión del 7-dic-2026): lo que una
 * persona tiene permitido sale aprobado al emitir; lo demás va a su jefe.
 * Ejemplos: firma de fianzas, pago de luz o de agua.
 */
export function EnvioDirecto({
  permisos,
  usuarios,
  unidades,
  tipos,
  yo,
  hacer,
}: {
  permisos: PermisoTipo[];
  usuarios: UsuarioMemo[];
  unidades: Unidad[];
  tipos: TipoMemo[];
  yo: string;
  hacer: (f: () => Promise<unknown>, ok: string) => void;
}) {
  const vacio: NuevoPermiso = { correo: "", unidad_id: 0, tipo_codigo: "", tope: null, tope_moneda: "PEN", hasta: null, nota: "" };
  const [nuevo, setNuevo] = useState<NuevoPermiso>(vacio);
  const [tope, setTope] = useState("");
  const [verApagados, setVerApagados] = useState(false);

  const nombreUnidad = (id: number) => {
    const u = unidades.find((x) => x.id === id);
    return u ? `${u.empresa?.codigo ?? ""} · ${u.nombre}` : String(id);
  };
  const nombreTipo = (codigo: string) => tipos.find((t) => t.codigo === codigo)?.nombre ?? codigo;
  // Las áreas donde emite la persona elegida: es miembro, jefe o suplente.
  const elegido = usuarios.find((u) => u.correo === nuevo.correo);
  const areas = elegido
    ? unidades.filter((x) => elegido.unidades.includes(x.id) || x.jefe_correo === elegido.correo || x.suplente_correo === elegido.correo)
    : [];
  const familias = [...new Set(tipos.filter((t) => t.activo).map((t) => t.familia))];
  const hoy = hoyLima();
  const lista = permisos.filter((p) => verApagados || p.activo);
  const apagados = permisos.length - permisos.filter((p) => p.activo).length;
  const listo = nuevo.correo && nuevo.unidad_id && nuevo.tipo_codigo && (tope === "" || Number(tope) > 0);

  return (
    <Tarjeta titulo="Envío directo por tipo de memo" nota="Lo que una persona puede emitir sin pasar por su jefe. Lo demás sigue yendo a aprobación">
      <p className="mb-3 text-[13px] text-ink-2">
        Para memos que sí o sí se hacen (firma de fianzas, pago de luz o de agua…). El memo sale aprobado al emitir y la bitácora dice que fue «enviado directo
        por permiso». Nadie se da permisos a sí mismo, y una cuenta bancaria nueva o distinta se sigue verificando antes de pagar.
      </p>
      <form
        className="mb-4 grid gap-2.5 rounded-row bg-surface-2 p-3.5 sm:grid-cols-2 lg:grid-cols-[1.3fr_1.2fr_1.6fr_0.7fr_0.6fr_0.9fr]"
        onSubmit={(e) => {
          e.preventDefault();
          if (!listo) return;
          const p = { ...nuevo, tope: tope === "" ? null : Number(tope), nota: nuevo.nota.trim() };
          hacer(() => darPermisoTipo(p), `${p.correo}: envía directo «${nombreTipo(p.tipo_codigo)}» en ${nombreUnidad(p.unidad_id)}.`);
          setNuevo(vacio);
          setTope("");
        }}
      >
        <select
          aria-label="Persona"
          className={`text-[13px] ${campoSuelto}`}
          value={nuevo.correo}
          onChange={(e) => setNuevo({ ...nuevo, correo: e.target.value, unidad_id: 0 })}
        >
          <option value="">Persona…</option>
          {usuarios
            .filter((u) => u.activo && u.correo !== yo)
            .map((u) => (
              <option key={u.correo} value={u.correo}>
                {u.correo}
              </option>
            ))}
        </select>
        <select
          aria-label="Área donde emite"
          className={`text-[13px] ${campoSuelto}`}
          value={nuevo.unidad_id || ""}
          disabled={!elegido}
          onChange={(e) => setNuevo({ ...nuevo, unidad_id: Number(e.target.value) })}
        >
          <option value="">{elegido && !areas.length ? "No emite en ningún área" : "Área…"}</option>
          {areas.map((x) => (
            <option key={x.id} value={x.id}>
              {nombreUnidad(x.id)}
            </option>
          ))}
        </select>
        <select
          aria-label="Tipo de memo"
          className={`text-[13px] ${campoSuelto}`}
          value={nuevo.tipo_codigo}
          onChange={(e) => setNuevo({ ...nuevo, tipo_codigo: e.target.value })}
        >
          <option value="">Tipo de memo…</option>
          {familias.map((f) => (
            <optgroup key={f} label={f}>
              {tipos
                .filter((t) => t.activo && t.familia === f)
                .map((t) => (
                  <option key={t.codigo} value={t.codigo}>
                    {t.nombre}
                  </option>
                ))}
            </optgroup>
          ))}
        </select>
        <span className="flex gap-1.5">
          <input
            aria-label="Tope de monto (vacío: sin tope)"
            className={`min-w-0 flex-1 text-right text-[13px] tabular-nums ${campoSuelto}`}
            inputMode="decimal"
            placeholder="Sin tope"
            value={tope}
            onChange={(e) => setTope(e.target.value.replace(/[^0-9.]/g, ""))}
          />
          <select
            aria-label="Moneda del tope"
            className={`text-[13px] ${campoSuelto}`}
            value={nuevo.tope_moneda}
            onChange={(e) => setNuevo({ ...nuevo, tope_moneda: e.target.value as NuevoPermiso["tope_moneda"] })}
          >
            <option value="PEN">S/</option>
            <option value="USD">US$</option>
            <option value="EUR">€</option>
          </select>
        </span>
        <input
          aria-label="Vale hasta (vacío: sin fecha)"
          title="Vale hasta (vacío: sin fecha)"
          className={`text-[13px] ${campoSuelto}`}
          type="date"
          min={hoy}
          value={nuevo.hasta ?? ""}
          onChange={(e) => setNuevo({ ...nuevo, hasta: e.target.value || null })}
        />
        <button type="submit" disabled={!listo} className={`text-[13px] ${botonPrincipal}`}>
          Dar permiso
        </button>
        <input
          aria-label="Nota"
          className={`text-[13px] sm:col-span-2 lg:col-span-6 ${campoSuelto}`}
          maxLength={200}
          placeholder="Nota (opcional): por qué, quién lo pidió…"
          value={nuevo.nota}
          onChange={(e) => setNuevo({ ...nuevo, nota: e.target.value })}
        />
      </form>

      {lista.length === 0 ? (
        <p className="text-[13px] text-ink-3">Nadie tiene envío directo todavía: todos los memos van a aprobación del jefe del área.</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-[13px]">
            <thead>
              <tr className="border-b border-control text-left text-[11px] font-semibold uppercase tracking-[0.05em] text-ink-3">
                <th className="py-2.5 pr-3 font-semibold">Persona</th>
                <th className="py-2.5 pr-3 font-semibold">Área</th>
                <th className="py-2.5 pr-3 font-semibold">Tipo de memo</th>
                <th className="py-2.5 pr-3 text-right font-semibold">Tope</th>
                <th className="py-2.5 pr-3 font-semibold">Vale hasta</th>
                <th className="py-2.5 font-semibold">Activo</th>
              </tr>
            </thead>
            <tbody>
              {lista.map((p) => {
                const vencido = p.hasta != null && p.hasta < hoy;
                return (
                  <tr key={p.id} className={`border-b border-line align-middle last:border-0 ${p.activo ? "" : "text-ink-3"}`}>
                    <td className="py-2.5 pr-3">
                      <b className={`font-semibold ${p.activo ? "text-ink" : ""}`}>{p.correo}</b>
                      {p.nota && <span className="block text-[11.5px] text-ink-3">{p.nota}</span>}
                    </td>
                    <td className="py-2.5 pr-3">{nombreUnidad(p.unidad_id)}</td>
                    <td className="py-2.5 pr-3">
                      {nombreTipo(p.tipo_codigo)}
                      <span className="block text-[11.5px] text-ink-3">{p.tipo_codigo}</span>
                    </td>
                    <td className="py-2.5 pr-3 text-right tabular-nums">{p.tope == null ? "Sin tope" : dinero(p.tope, p.tope_moneda)}</td>
                    <td className="py-2.5 pr-3">
                      {p.hasta ? new Date(`${p.hasta}T12:00:00`).toLocaleDateString("es-PE", { dateStyle: "medium" }) : "Sin fecha"}
                      {vencido && (
                        <Etiqueta tono="aviso" className="ml-1.5">
                          Vencido
                        </Etiqueta>
                      )}
                    </td>
                    <td className="py-2.5">
                      <span className="flex items-center gap-2">
                        <Interruptor
                          activo={p.activo}
                          etiqueta={`${p.correo} envía directo ${nombreTipo(p.tipo_codigo)}`}
                          onCambiar={(v) => hacer(() => cambiarPermisoTipo(p.id, { activo: v }), `${p.correo}: envío directo ${v ? "encendido" : "apagado"}.`)}
                        />
                        <span className="text-[11.5px] text-ink-3" title={`Último cambio: ${p.cambiado_por || "—"}`}>
                          {p.cambiado_por ? `por ${p.cambiado_por.split("@")[0]}` : ""}
                        </span>
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      {apagados > 0 && (
        <button type="button" className="mt-2.5 text-[12.5px] font-semibold text-primary-strong hover:underline" onClick={() => setVerApagados(!verApagados)}>
          {verApagados ? "Ocultar los apagados" : `Ver los apagados (${apagados})`}
        </button>
      )}
    </Tarjeta>
  );
}
