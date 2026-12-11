"use client";

import { useState } from "react";
import {
  anularMemo,
  aprobarMemo,
  darCargo,
  emitirMemo,
  espera,
  observarMemo,
  publicarMemo,
  type ModoEnvio,
  type Contexto,
  type Memo,
  type Revision,
} from "@/modules/memos/infrastructure/memos";
import type { Persona } from "@/shared/auth/sesion";
import { IconoAprobar, IconoEnviar } from "@/shared/ui/iconos";
import { botonPrincipal, botonSecundario, campo } from "@/shared/ui/piezas";
import { Tarjeta } from "../piezas-memo";

// Enviar el memo y lo que se hace después: aprobar, observar, dar el cargo, anular.

export function Enviar({
  memo,
  revision,
  envio,
  pendientes = [],
  onHecho,
}: {
  memo: Memo;
  revision: Revision[] | null;
  envio: ModoEnvio | null;
  /** Lo escrito en el formulario que todavía no se pudo guardar. */
  pendientes?: string[];
  onHecho: () => void;
}) {
  const [enviando, setEnviando] = useState(false);
  const [falla, setFalla] = useState<string | null>(null);
  const [descartar, setDescartar] = useState(false);
  const [motivo, setMotivo] = useState("");
  const errores = [...pendientes.map((mensaje) => ({ nivel: "error", mensaje })), ...(revision ?? []).filter((r) => r.nivel === "error")];
  const avisos = (revision ?? []).filter((r) => r.nivel === "aviso");

  const enviar = async () => {
    setEnviando(true);
    setFalla(null);
    try {
      const m = await emitirMemo(memo.id);
      if (m.estado === "aprobado") publicarMemo(m.id);
      onHecho();
    } catch (e) {
      setFalla((e as Error).message);
    } finally {
      setEnviando(false);
    }
  };

  return (
    <div className="mt-4 border-t border-line pt-4">
      {revision === null ? (
        <p className="text-[13px] text-ink-3">Revisando…</p>
      ) : errores.length ? (
        <ul className="space-y-1 text-[13px] text-danger-strong">
          {errores.map((r) => (
            <li key={r.mensaje}>· {r.mensaje}</li>
          ))}
        </ul>
      ) : (
        <p className="text-[13px] text-success-strong">Listo para enviar.</p>
      )}
      {avisos.map((r) => (
        <p key={r.mensaje} className="mt-1 text-[13px] text-warning-strong">
          · {r.mensaje}
        </p>
      ))}
      {falla && (
        <p className="mt-2 text-[13px] text-danger-strong" role="alert">
          {falla}
        </p>
      )}
      <button
        type="button"
        onClick={enviar}
        disabled={enviando || revision === null || errores.length > 0}
        className={`mt-3 flex w-full items-center justify-center gap-2 ${botonPrincipal}`}
      >
        <IconoEnviar className="h-4 w-4" />
        {enviando ? "Enviando…" : envio && envio.modo !== "aprobacion" ? "Emitir (sale aprobado)" : "Enviar a aprobación"}
      </button>
      {envio && <p className={`mt-2 text-[12px] ${envio.modo === "permiso" ? "font-semibold text-success-strong" : "text-ink-3"}`}>{envio.explicacion}</p>}
      {memo.estado === "borrador" &&
        (descartar ? (
          <div className="mt-3 space-y-2">
            <input className={campo} value={motivo} onChange={(e) => setMotivo(e.target.value)} placeholder="Motivo (al menos 5 letras)" />
            <button
              type="button"
              className={`w-full text-[13px] ${botonSecundario}`}
              disabled={motivo.trim().length < 5}
              onClick={async () => {
                try {
                  await anularMemo(memo.id, motivo);
                  onHecho();
                } catch (e) {
                  setFalla((e as Error).message);
                }
              }}
            >
              Descartar el borrador
            </button>
          </div>
        ) : (
          <button type="button" onClick={() => setDescartar(true)} className="mt-2 w-full text-[12.5px] font-semibold text-ink-2 hover:text-ink">
            Descartar borrador
          </button>
        ))}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Detalle y acciones
// ---------------------------------------------------------------------------

export function Acciones({ memo, persona, contexto, onHecho }: { memo: Memo; persona: Persona; contexto: Contexto; onHecho: () => void }) {
  const comoAdmin = persona.es_administracion && memo.estado === "pendiente" && memo.emisor_id !== persona.id;
  const mia = espera(memo, persona, contexto.permisos) ?? (comoAdmin ? "aprobar" : null);
  const [modo, setModo] = useState<"observar" | "anular" | null>(null);
  const [texto, setTexto] = useState("");
  const [puntaje, setPuntaje] = useState<number | null>(null);
  const [trabajando, setTrabajando] = useState(false);
  const [falla, setFalla] = useState<string | null>(null);

  const puedeAnular =
    memo.estado !== "anulado" &&
    !["registrado", "programado", "pagado"].includes(memo.estado_pago ?? "") &&
    (persona.es_administracion || contexto.permisos.aprueba.includes(memo.unidad_id) || (memo.emisor_id === persona.id && memo.estado === "pendiente"));

  const hacer = async (f: () => Promise<unknown>) => {
    setTrabajando(true);
    setFalla(null);
    try {
      await f();
      setModo(null);
      setTexto("");
      onHecho();
    } catch (e) {
      setFalla((e as Error).message);
    } finally {
      setTrabajando(false);
    }
  };

  if (!mia && !puedeAnular) return null;

  return (
    <Tarjeta titulo={mia === "aprobar" ? "Te toca aprobar" : mia === "cargo" ? "Te toca dar cargo" : "Acciones"}>
      {mia === "aprobar" && comoAdmin && !contexto.permisos.aprueba.includes(memo.unidad_id) && (
        <p className="mb-2.5 text-[12.5px] text-ink-2">
          Apruebas como administración: sirve cuando quien emitió es la jefatura del área y no hay otra persona que lo apruebe.
        </p>
      )}
      {mia === "aprobar" && (
        <div className="flex flex-wrap gap-2.5">
          <button
            type="button"
            disabled={trabajando}
            onClick={() => hacer(async () => (await aprobarMemo(memo.id), publicarMemo(memo.id)))}
            className={`inline-flex items-center gap-2 ${botonPrincipal}`}
          >
            <IconoAprobar className="h-4.5 w-4.5" />
            Aprobar
          </button>
          <button type="button" disabled={trabajando} onClick={() => setModo(modo === "observar" ? null : "observar")} className={botonSecundario}>
            Observar
          </button>
        </div>
      )}

      {mia === "cargo" && (
        <div className="space-y-3">
          <p className="text-[13px] text-ink-2">Confirma que lo recibiste. Si quieres, valora qué tan claro y completo llegó (1 a 5).</p>
          <div role="radiogroup" aria-label="Valoración" className="flex gap-1.5">
            {[1, 2, 3, 4, 5].map((n) => (
              <button
                key={n}
                type="button"
                role="radio"
                aria-checked={puntaje === n}
                onClick={() => setPuntaje(puntaje === n ? null : n)}
                className={`h-10 w-10 rounded-control border text-[14px] font-bold ${
                  puntaje === n ? "border-ink bg-ink text-on-fill" : "border-control bg-surface text-ink-2 hover:bg-surface-2"
                }`}
              >
                {n}
              </button>
            ))}
          </div>
          <input className={campo} value={texto} onChange={(e) => setTexto(e.target.value)} placeholder="Comentario (opcional)" />
          <button type="button" disabled={trabajando} onClick={() => hacer(() => darCargo(memo.id, puntaje, texto))} className={botonPrincipal}>
            Dar cargo
          </button>
        </div>
      )}

      {puedeAnular && mia !== "cargo" && (
        <button
          type="button"
          onClick={() => setModo(modo === "anular" ? null : "anular")}
          className="mt-3 text-[12.5px] font-semibold text-danger-strong hover:underline"
        >
          Anular el memo
        </button>
      )}

      {modo && (
        <div className="mt-3 space-y-2">
          <textarea
            className={`${campo} min-h-20`}
            value={texto}
            onChange={(e) => setTexto(e.target.value)}
            placeholder={modo === "observar" ? "Qué hay que corregir" : "Por qué se anula (el número no se vuelve a usar)"}
          />
          <button
            type="button"
            disabled={trabajando || texto.trim().length < 5}
            onClick={() => hacer(() => (modo === "observar" ? observarMemo(memo.id, texto) : anularMemo(memo.id, texto)))}
            className={`text-[13px] ${
              modo === "anular"
                ? "rounded-control bg-danger px-4 py-2.5 font-semibold text-on-fill hover:bg-danger-hover disabled:bg-disabled disabled:text-disabled-ink"
                : botonPrincipal
            }`}
          >
            {modo === "observar" ? "Devolver con la observación" : "Anular"}
          </button>
        </div>
      )}
      {falla && (
        <p className="mt-2 text-[13px] text-danger-strong" role="alert">
          {falla}
        </p>
      )}
    </Tarjeta>
  );
}
