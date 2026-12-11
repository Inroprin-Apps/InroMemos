"use client";

import { useEffect, useState } from "react";
import {
  avisoComprobante,
  bancoCanonico,
  BANCOS,
  comprobante,
  EJEMPLO_COMPROBANTE,
  revisarCci,
  revisarNumeroCuenta,
  rucValido,
  soloDigitos,
  tipoDocumento,
} from "@/modules/memos/domain/memo-reglas";
import {
  FORMAS_PAGO,
  fichaRuc,
  verificarCuenta,
  type CambiosLinea,
  type Contexto,
  type Contribuyente,
  type FormaPago,
  type Linea,
} from "@/modules/memos/infrastructure/memos";
import { campo, Etiqueta, type Tono } from "@/shared/ui/piezas";
import { etiqueta } from "./comun";

// Una línea de pago editable: a quién, cuánto, a qué cuenta y el estado de esa cuenta.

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

export function LineaEditable({
  n,
  linea,
  contexto,
  modo,
  entrega,
  onCambiar,
  onQuitar,
  onPendiente,
}: {
  n: number;
  linea: Linea;
  contexto: Contexto;
  modo: string;
  /** Entrega de viáticos: en vez del comprobante, las fechas del viaje. */
  entrega: boolean;
  onCambiar: (l: Linea, c: CambiosLinea) => void;
  onQuitar: (l: Linea) => void;
  /** Lo escrito que no se pudo guardar (comprobante, cuenta o CCI mal escritos): bloquea el envío. */
  onPendiente: (id: string, faltas: string[]) => void;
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
    fichaRuc(linea.beneficiario_doc).then(
      (f) => vigente && setFicha(f),
      () => vigente && setFicha(null),
    );
    return () => {
      vigente = false;
    };
  }, [linea.beneficiario_doc]);
  const doc = tipoDocumento(l.beneficiario_doc);
  const revCci = cci ? revisarCci(cci, l.banco) : null;
  const revCuenta = cuenta.trim() ? revisarNumeroCuenta(cuenta) : null;
  const compMal = Boolean(comp.trim()) && !comprobante(comp);

  // Lo que quedó escrito pero no se guardó no puede pasar como «listo para
  // enviar»: se avisa arriba del botón hasta que se corrija o se borre.
  const faltas = [
    compMal && `Línea ${n}: el comprobante «${comp.trim()}» no se entiende (${avisoComprobante(comp, l.tipo_comprobante)})`,
    revCuenta && `Línea ${n}: ${revCuenta}`,
    revCci && !revCci.valido && `Línea ${n}: ${revCci.aviso}`,
  ].filter((f): f is string => Boolean(f));
  const claveFaltas = faltas.join("|");
  useEffect(() => {
    onPendiente(linea.id, claveFaltas ? claveFaltas.split("|") : []);
  }, [onPendiente, linea.id, claveFaltas]);
  useEffect(() => () => onPendiente(linea.id, []), [onPendiente, linea.id]);
  const { catalogos } = contexto;

  return (
    <fieldset className="rounded-row border border-line bg-surface-2 p-3.5">
      <legend className="sr-only">Línea {n}</legend>
      <div className="mb-2.5 flex flex-wrap items-center gap-2">
        <span className="text-[13px] font-bold text-ink">Línea {n}</span>
        {l.beneficiario_doc &&
          (doc === "RUC" ? (
            rucValido(l.beneficiario_doc) ? (
              <Chip tono="ok">RUC válido</Chip>
            ) : (
              <Chip tono="danger">RUC con dígito equivocado</Chip>
            )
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
                    placeholder={EJEMPLO_COMPROBANTE[l.tipo_comprobante] ?? EJEMPLO_COMPROBANTE[""]}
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
              {compMal && <p className="mt-1 text-[12px] text-danger-strong">{avisoComprobante(comp, l.tipo_comprobante)}</p>}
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
                  if (!soloDigitos(cuenta) || revisarNumeroCuenta(cuenta)) return;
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
          {revCuenta && <p className="mt-1 text-[12px] text-danger-strong">{revCuenta}</p>}
          {revCci && !revCci.valido && <p className="mt-1 text-[12px] text-danger-strong">{revCci.aviso}</p>}
          {revCci?.aviso && revCci.valido && <p className="mt-1 text-[12px] text-warning-strong">{revCci.aviso}</p>}
          {l.estado_cuenta !== "sin_verificar" && (
            <p className="mt-1.5">
              <Chip tono={ESTADO_CUENTA[l.estado_cuenta]?.[1] ?? "muted"}>{ESTADO_CUENTA[l.estado_cuenta]?.[0] ?? l.estado_cuenta}</Chip>
            </p>
          )}
          {errorCuenta && <p className="mt-1 text-[12px] text-danger-strong">{errorCuenta}</p>}
          <p className="mt-1.5 text-[12px] text-ink-3">
            La cuenta completa solo viaja al servidor para compararla con las bases de cuentas (Compras, Importaciones, RRHH): la base guarda los últimos 4
            dígitos y una huella que no se puede revertir.
          </p>
        </>
      )}
    </fieldset>
  );
}

// ---------------------------------------------------------------------------
// Enviar
// ---------------------------------------------------------------------------
