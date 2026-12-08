"use client";

import { useEffect, useState } from "react";
import { bancoCanonico, BANCOS, comprobante, revisarCci, rucValido, soloDigitos, tipoDocumento } from "@/lib/memo-reglas";
import { ENTREGA_VIATICOS, FORMAS_PAGO, agregarLinea, dinero, fichaRuc, quitarLinea, verificarCuenta, type CambiosLinea, type Contexto, type Contribuyente, type FormaPago, type Linea, type Memo } from "@/lib/memos";
import { IconoMas } from "../../iconos";
import { botonSecundario, campo, Etiqueta, type Tono } from "../../piezas";
import { Tarjeta } from "../piezas-memo";
import { etiqueta } from "./comun";

// Las líneas de pago mientras el memo se escribe: cada beneficiario, su cuenta y su comprobante.

export function LineasEditables({
  memo,
  lineas,
  contexto,
  onCambiar,
  onLineas,
  onFalla,
}: {
  memo: Memo;
  lineas: Linea[];
  contexto: Contexto;
  onCambiar: (l: Linea, c: CambiosLinea) => void;
  onLineas: (ls: Linea[]) => void;
  onFalla: (f: string | null) => void;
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
          Una línea por persona que viaja, con las fechas del viaje. Los comprobantes no van acá: después del viaje se escanean en{" "}
          <b>Mis rendiciones</b>. Si la persona no tiene cuenta en INROMEMOS, rinde quien emite este memo.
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

const ESTADO_CUENTA: Record<string, [string, "ok" | "warn" | "danger" | "muted"]> = {
  coincide: ["Cuenta verificada: coincide con la base", "ok"],
  pendiente: ["Cuenta nueva: queda pendiente de verificación", "warn"],
  distinta: ["Distinta a la registrada: la revisa el verificador", "warn"],
  rechazada: ["Cuenta rechazada por el verificador", "danger"],
  datos_incompletos: ["Faltan datos de la cuenta", "muted"],
};

function Chip({ tono, children }: { tono: "ok" | "warn" | "danger" | "muted"; children: React.ReactNode }) {
  return <Etiqueta tono={{ ok: "ok", warn: "aviso", danger: "peligro", muted: "neutro" }[tono] as Tono}>{children}</Etiqueta>;
}

function LineaEditable({
  n,
  linea,
  contexto,
  modo,
  entrega,
  onCambiar,
  onQuitar,
}: {
  n: number;
  linea: Linea;
  contexto: Contexto;
  modo: string;
  /** Entrega de viáticos: en vez del comprobante, las fechas del viaje. */
  entrega: boolean;
  onCambiar: (l: Linea, c: CambiosLinea) => void;
  onQuitar: (l: Linea) => void;
}) {
  const [l, setL] = useState(linea);
  const [cuenta, setCuenta] = useState("");
  const [cci, setCci] = useState("");
  const [comp, setComp] = useState(linea.numero ? `${linea.serie}-${linea.numero}` : "");
  const [ficha, setFicha] = useState<Contribuyente | null>(null);
  const [errorCuenta, setErrorCuenta] = useState<string | null>(null);
  const guardar = (c: CambiosLinea) => onCambiar(linea, c);

  // La cuenta completa va solo a la función: vuelve enmascarada y con su estado.
  const verificar = async (datos: { cuenta?: string; cci?: string; banco?: string }) => {
    setErrorCuenta(null);
    try {
      const r = await verificarCuenta(linea.id, datos);
      setL({ ...l, ...r });
      setCuenta("");
      setCci("");
    } catch (e) {
      setErrorCuenta((e as Error).message);
    }
  };

  // La ficha SUNAT del RUC (copia local de INROCONTA): completa la razón
  // social si falta y avisa lo que importa antes de pagar.
  useEffect(() => {
    let vigente = true;
    fichaRuc(linea.beneficiario_doc).then((f) => vigente && setFicha(f), () => vigente && setFicha(null));
    return () => {
      vigente = false;
    };
  }, [linea.beneficiario_doc]);
  const doc = tipoDocumento(l.beneficiario_doc);
  const revCci = cci ? revisarCci(cci, l.banco) : null;
  const { catalogos } = contexto;

  return (
    <fieldset className="rounded-row border border-line bg-surface-2 p-3.5">
      <legend className="sr-only">Línea {n}</legend>
      <div className="mb-2.5 flex flex-wrap items-center gap-2">
        <span className="text-[13px] font-bold text-ink">Línea {n}</span>
        {l.beneficiario_doc &&
          (doc === "RUC" ? (
            rucValido(l.beneficiario_doc) ? <Chip tono="ok">RUC válido</Chip> : <Chip tono="danger">RUC con dígito equivocado</Chip>
          ) : doc === "DNI" ? (
            <Chip tono="ok">DNI</Chip>
          ) : (
            <Chip tono="warn">Documento no reconocido</Chip>
          ))}
        {ficha?.ssco && <Chip tono="danger">En la lista SSCO de SUNAT: no se le paga</Chip>}
        {ficha && !ficha.ssco && (ficha.estado ?? "ACTIVO") !== "ACTIVO" && <Chip tono="danger">{ficha.estado}</Chip>}
        {ficha && (ficha.condicion ?? "HABIDO") !== "HABIDO" && <Chip tono="warn">{ficha.condicion}</Chip>}
        {ficha?.buen_contribuyente && <Chip tono="muted">Buen contribuyente</Chip>}
        {ficha?.agente_retencion && <Chip tono="muted">Agente de retención</Chip>}
        <button type="button" onClick={() => onQuitar(linea)} className="ml-auto text-[12.5px] font-semibold text-danger-strong hover:underline">
          Quitar
        </button>
      </div>

      <div className="grid gap-2.5 sm:grid-cols-2">
        {modo !== "agrupado_cc" && (
          <>
            <label className="block">
              <span className={etiqueta}>RUC o DNI</span>
              <input
                className={campo}
                inputMode="numeric"
                value={l.beneficiario_doc}
                onChange={(e) => setL({ ...l, beneficiario_doc: e.target.value.replace(/\s/g, "") })}
                onBlur={async () => {
                  if (l.beneficiario_doc === linea.beneficiario_doc) return;
                  const f = await fichaRuc(l.beneficiario_doc).catch(() => null);
                  const nombre = !l.beneficiario.trim() && f?.razon_social ? f.razon_social : null;
                  if (nombre) setL({ ...l, beneficiario: nombre });
                  guardar({ beneficiario_doc: l.beneficiario_doc, ...(nombre ? { beneficiario: nombre } : {}) });
                }}
              />
            </label>
            <label className="block">
              <span className={etiqueta}>Beneficiario{ficha?.razon_social ? " (SUNAT)" : ""}</span>
              <input
                className={campo}
                value={l.beneficiario}
                onChange={(e) => setL({ ...l, beneficiario: e.target.value })}
                onBlur={() => l.beneficiario !== linea.beneficiario && guardar({ beneficiario: l.beneficiario.trim() })}
              />
            </label>
          </>
        )}
        <label className="block">
          <span className={etiqueta}>Concepto</span>
          <select
            className={campo}
            value={l.concepto_id ?? ""}
            onChange={(e) => {
              const v = e.target.value ? Number(e.target.value) : null;
              setL({ ...l, concepto_id: v });
              guardar({ concepto_id: v });
            }}
          >
            <option value="">Elige</option>
            {catalogos.conceptos
              .filter((c) => c.activo)
              .map((c) => (
                <option key={c.id} value={c.id}>
                  {c.nombre}
                </option>
              ))}
          </select>
        </label>
        <label className="block">
          <span className={etiqueta}>Proyecto o centro de costo</span>
          <select
            className={campo}
            value={l.proyecto_id ?? ""}
            onChange={(e) => {
              const v = e.target.value ? Number(e.target.value) : null;
              setL({ ...l, proyecto_id: v });
              guardar({ proyecto_id: v });
            }}
          >
            <option value="">Sin proyecto</option>
            {catalogos.proyectos
              .filter((p) => p.activo)
              .map((p) => (
                <option key={p.id} value={p.id}>
                  {p.nombre}
                </option>
              ))}
          </select>
        </label>
        <label className="block">
          <span className={etiqueta}>Empresa que paga</span>
          <select
            className={campo}
            value={l.empresa_pagadora_id ?? ""}
            onChange={(e) => {
              const v = e.target.value ? Number(e.target.value) : null;
              setL({ ...l, empresa_pagadora_id: v });
              guardar({ empresa_pagadora_id: v });
            }}
          >
            {catalogos.empresas
              .filter((e) => e.activo)
              .map((e) => (
                <option key={e.id} value={e.id}>
                  {e.nombre}
                </option>
              ))}
          </select>
        </label>
        <div className="grid grid-cols-[1fr_5.5rem] gap-2">
          <label className="block">
            <span className={etiqueta}>Monto</span>
            <input
              className={`${campo} text-right tabular-nums`}
              inputMode="decimal"
              value={l.monto === 0 || l.monto === "0" ? "" : String(l.monto)}
              onChange={(e) => setL({ ...l, monto: e.target.value })}
              onBlur={() => {
                const v = Math.round((Number(String(l.monto).replace(/,/g, "")) || 0) * 100) / 100;
                setL({ ...l, monto: v });
                if (v !== Number(linea.monto)) guardar({ monto: v });
              }}
            />
          </label>
          <label className="block">
            <span className={etiqueta}>Moneda</span>
            <select
              className={campo}
              value={l.moneda}
              onChange={(e) => {
                const v = e.target.value as Linea["moneda"];
                setL({ ...l, moneda: v });
                guardar({ moneda: v });
              }}
            >
              <option value="PEN">S/</option>
              <option value="USD">US$</option>
              <option value="EUR">€</option>
            </select>
          </label>
        </div>
        <label className="block">
          <span className={etiqueta}>Forma de pago</span>
          <select
            className={campo}
            value={l.forma_pago}
            onChange={(e) => {
              const v = e.target.value as FormaPago;
              setL({ ...l, forma_pago: v });
              guardar({ forma_pago: v });
            }}
          >
            {Object.entries(FORMAS_PAGO).map(([k, t]) => (
              <option key={k} value={k}>
                {t}
              </option>
            ))}
          </select>
        </label>
        {(l.forma_pago === "adelanto" || l.forma_pago === "saldo") && (
          <label className="block">
            <span className={etiqueta}>% de adelanto o saldo</span>
            <input
              className={campo}
              inputMode="decimal"
              value={l.pct_adelanto_saldo ?? ""}
              onChange={(e) => setL({ ...l, pct_adelanto_saldo: e.target.value })}
              onBlur={() => guardar({ pct_adelanto_saldo: Number(l.pct_adelanto_saldo) || null })}
            />
          </label>
        )}
        {l.forma_pago === "credito_factura" && (
          <label className="block">
            <span className={etiqueta}>Días de crédito</span>
            <input
              className={campo}
              inputMode="numeric"
              value={l.dias_credito ?? ""}
              onChange={(e) => setL({ ...l, dias_credito: Number(soloDigitos(e.target.value)) || null })}
              onBlur={() => guardar({ dias_credito: l.dias_credito })}
            />
          </label>
        )}
      </div>

      {entrega && (
        <>
          <p className="mb-1.5 mt-3.5 text-[11px] font-bold uppercase tracking-[0.07em] text-ink-3">Fechas del viaje</p>
          <div className="grid gap-2.5 sm:grid-cols-3">
            <label className="block">
              <span className={etiqueta}>Desde</span>
              <input
                className={campo}
                type="date"
                value={l.viaje_desde ?? ""}
                onChange={(e) => {
                  setL({ ...l, viaje_desde: e.target.value || null });
                  guardar({ viaje_desde: e.target.value || null });
                }}
              />
            </label>
            <label className="block">
              <span className={etiqueta}>Hasta</span>
              <input
                className={campo}
                type="date"
                min={l.viaje_desde ?? undefined}
                value={l.viaje_hasta ?? ""}
                onChange={(e) => {
                  setL({ ...l, viaje_hasta: e.target.value || null });
                  guardar({ viaje_hasta: e.target.value || null });
                }}
              />
            </label>
          </div>
        </>
      )}

      {modo !== "agrupado_cc" && (
        <>
          {!entrega && (
            <>
          <p className="mb-1.5 mt-3.5 text-[11px] font-bold uppercase tracking-[0.07em] text-ink-3">
            Comprobante {modo === "por_documento" ? "" : "(si lo hay)"}
          </p>
          <div className="grid gap-2.5 sm:grid-cols-3">
            <label className="block">
              <span className={etiqueta}>Tipo</span>
              <select
                className={campo}
                value={l.tipo_comprobante}
                onChange={(e) => {
                  const v = e.target.value as Linea["tipo_comprobante"];
                  setL({ ...l, tipo_comprobante: v });
                  guardar({ tipo_comprobante: v });
                }}
              >
                <option value="">—</option>
                <option value="FT">Factura</option>
                <option value="BV">Boleta</option>
                <option value="RH">Recibo por honorarios</option>
                <option value="OTRO">Otro</option>
              </select>
            </label>
            <label className="block">
              <span className={etiqueta}>Serie y número</span>
              <input
                className={campo}
                value={comp}
                placeholder="F001-599"
                onChange={(e) => setComp(e.target.value)}
                onBlur={() => {
                  const c = comprobante(comp);
                  if (c) {
                    setComp(c.texto);
                    guardar({ serie: c.serie, numero: c.numero });
                  } else if (!comp.trim()) guardar({ serie: "", numero: "" });
                }}
              />
            </label>
            <label className="block">
              <span className={etiqueta}>Fecha de emisión</span>
              <input
                className={campo}
                type="date"
                value={l.fecha_comprobante ?? ""}
                onChange={(e) => {
                  setL({ ...l, fecha_comprobante: e.target.value || null });
                  guardar({ fecha_comprobante: e.target.value || null });
                }}
              />
            </label>
          </div>
          {comp && !comprobante(comp) && <p className="mt-1 text-[12px] text-danger-strong">Escríbelo como serie-número: F001-599.</p>}
            </>
          )}

          <p className="mb-1.5 mt-3.5 text-[11px] font-bold uppercase tracking-[0.07em] text-ink-3">Cuenta bancaria para verificación</p>
          <div className="grid gap-2.5 sm:grid-cols-3">
            <label className="block">
              <span className={etiqueta}>Banco</span>
              <select
                className={campo}
                value={bancoCanonico(l.banco) ?? l.banco}
                onChange={(e) => {
                  setL({ ...l, banco: e.target.value });
                  guardar({ banco: e.target.value });
                }}
              >
                <option value="">—</option>
                {BANCOS.map((b) => (
                  <option key={b} value={b}>
                    {b}
                  </option>
                ))}
              </select>
            </label>
            <label className="block">
              <span className={etiqueta}>N° de cuenta {l.cuenta && `(${l.cuenta})`}</span>
              <input
                className={campo}
                inputMode="numeric"
                autoComplete="off"
                value={cuenta}
                placeholder={l.cuenta ? "Cambiar" : "Se guardan solo los últimos 4"}
                onChange={(e) => setCuenta(e.target.value)}
                onBlur={() => {
                  if (!soloDigitos(cuenta)) return;
                  verificar({ cuenta, banco: l.banco });
                }}
              />
            </label>
            <label className="block">
              <span className={etiqueta}>CCI {l.cci && `(${l.cci})`}</span>
              <input
                className={campo}
                inputMode="numeric"
                autoComplete="off"
                value={cci}
                placeholder={l.cci ? "Cambiar" : "20 dígitos"}
                onChange={(e) => setCci(e.target.value)}
                onBlur={() => {
                  const r = revisarCci(cci, l.banco);
                  if (!r.valido) return;
                  verificar({ cci, banco: l.banco || r.banco || "" });
                }}
              />
            </label>
          </div>
          {revCci && !revCci.valido && <p className="mt-1 text-[12px] text-danger-strong">{revCci.aviso}</p>}
          {revCci?.aviso && revCci.valido && <p className="mt-1 text-[12px] text-warning-strong">{revCci.aviso}</p>}
          {l.estado_cuenta !== "sin_verificar" && (
            <p className="mt-1.5">
              <Chip tono={ESTADO_CUENTA[l.estado_cuenta]?.[1] ?? "muted"}>{ESTADO_CUENTA[l.estado_cuenta]?.[0] ?? l.estado_cuenta}</Chip>
            </p>
          )}
          {errorCuenta && <p className="mt-1 text-[12px] text-danger-strong">{errorCuenta}</p>}
          <p className="mt-1.5 text-[12px] text-ink-3">
            La cuenta completa solo viaja al servidor para compararla con las bases de cuentas (Compras, Importaciones, RRHH): la base
            guarda los últimos 4 dígitos y una huella que no se puede revertir.
          </p>
        </>
      )}
    </fieldset>
  );
}

// ---------------------------------------------------------------------------
// Enviar
// ---------------------------------------------------------------------------
