"use client";

import { useEffect, useState } from "react";
import { ENTREGA_VIATICOS, leerDirectorio, redactar, type CambiosMemo, type Contexto, type Memo } from "@/modules/memos/infrastructure/memos";
import type { Persona } from "@/shared/auth/sesion";
import { botonPrincipal, campo } from "@/shared/ui/piezas";
import { ChipPropuesta, Tarjeta } from "../piezas-memo";
import { etiqueta } from "./comun";

// Los pasos de escribir el memo: quién emite, asunto y cuerpo, y a quién va.

/** Paso 1: quién emite. Lo pone la sesión; el número lo asigna el servidor al enviar. */
export function QuienEmite({ memo, contexto, persona }: { memo: Memo; contexto: Contexto; persona: Persona }) {
  const unidad = contexto.catalogos.unidades.find((u) => u.id === memo.unidad_id);
  const tipo = contexto.catalogos.tipos.find((t) => t.codigo === memo.tipo_codigo);
  const dato = (k: string, v: React.ReactNode) => (
    <div className="min-w-0">
      <span className={etiqueta}>{k}</span>
      <span className="block text-[14px] font-semibold text-ink">{v}</span>
    </div>
  );
  return (
    <Tarjeta paso={1} titulo="Quién emite" nota="Tomado de tu sesión">
      <div className="grid gap-3 sm:grid-cols-3">
        {dato("Empresa", unidad?.empresa?.nombre ?? "—")}
        {dato("Área", unidad?.nombre ?? "—")}
        {dato("De (emisor)", memo.emisor_nombre || persona.nombre || persona.correo)}
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-2 text-[13px] text-ink-2">
        <span className={etiqueta}>Tipo</span>
        <span className="font-semibold text-ink">{tipo?.nombre ?? memo.tipo_codigo}</span>
        {tipo?.propuesto_inromemos && <ChipPropuesta />}
      </div>
      <p className="mt-3 rounded-row bg-surface-2 px-3 py-2 text-[12.5px] text-ink-2">
        Número del memo:{" "}
        <b className="font-semibold text-ink">
          {memo.numero_visible ?? `se asigna al enviar (serie ${unidad?.empresa?.codigo ?? "—"} · ${unidad?.codigo ?? "—"})`}
        </b>
        . Nadie lo escribe ni lo repite.
      </p>
    </Tarjeta>
  );
}

// ---------------------------------------------------------------------------
// Redacción
// ---------------------------------------------------------------------------

function plantilla(memo: Memo): string {
  if (memo.tipo_codigo === ENTREGA_VIATICOS) {
    return `Me dirijo a usted a fin de solicitar la asignación de viáticos para ${memo.asunto ? memo.asunto.charAt(0).toLowerCase() + memo.asunto.slice(1) : "…"}, según el detalle de personas, fechas y montos que se indica. Los gastos se rendirán con sus comprobantes al término del viaje.\n\nFavor de proceder con el depósito de los montos indicados.`;
  }
  const pago = memo.requiere_pago ? "\n\nSu despacho servirá para disponer el pago correspondiente." : "";
  return `Me dirijo a usted a fin de ${memo.requiere_pago ? "solicitar el pago de " : "comunicarle "}${memo.asunto ? memo.asunto.charAt(0).toLowerCase() + memo.asunto.slice(1) : "…"}, según el detalle y los documentos adjuntos.${pago}`;
}

export function Redaccion({ memo, onCambiar }: { memo: Memo; onCambiar: (c: CambiosMemo) => void }) {
  const [asunto, setAsunto] = useState(memo.asunto);
  const [cuerpo, setCuerpo] = useState(memo.cuerpo);

  const [idea, setIdea] = useState("");
  const [redactando, setRedactando] = useState(false);
  const [avisoIA, setAvisoIA] = useState<string | null>(null);

  const conIA = async () => {
    setRedactando(true);
    setAvisoIA(null);
    try {
      const r = await redactar(memo.id, idea);
      setAsunto(r.asunto);
      setCuerpo(r.cuerpo);
      onCambiar({ asunto: r.asunto, cuerpo: r.cuerpo });
      setAvisoIA(r.aviso ?? (r.fuente === "IA" ? "Redactado con IA: revísalo y ajústalo a tu gusto." : null));
    } catch (e) {
      setAvisoIA((e as Error).message);
    } finally {
      setRedactando(false);
    }
  };

  return (
    <>
      <Tarjeta paso={2} titulo="¿Qué quieres decir?" nota="Se guarda solo al salir de cada campo">
        <div className="mb-3.5 rounded-row bg-primary-soft p-3">
          <span className="mb-1 block text-[11px] font-semibold uppercase tracking-[0.06em] text-primary-strong">
            Escribe una frase y la IA redacta el asunto y el cuerpo
          </span>
          <div className="flex flex-wrap gap-2">
            <input
              className={`min-w-50 flex-1 ${campo}`}
              value={idea}
              onChange={(e) => setIdea(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && idea.trim().length >= 3 && conIA()}
              placeholder="pago primas CESCE talleres Medrano"
            />
            <button type="button" onClick={conIA} disabled={redactando || idea.trim().length < 3} className={`text-[13px] ${botonPrincipal}`}>
              {redactando ? "Redactando…" : "Redactar"}
            </button>
          </div>
          {avisoIA && <p className="mt-1.5 text-[12.5px] text-primary-strong">{avisoIA}</p>}
        </div>
        <label className="block">
          <span className={etiqueta}>Asunto</span>
          <input
            className={campo}
            maxLength={200}
            value={asunto}
            onChange={(e) => setAsunto(e.target.value)}
            onBlur={() => asunto !== memo.asunto && onCambiar({ asunto })}
            placeholder="Pago de prima por renovación de carta fianza…"
          />
        </label>
        <label className="mt-3 block">
          <span className="mb-1 flex items-end justify-between gap-2">
            <span className={etiqueta}>Cuerpo</span>
            <button
              type="button"
              className="mb-1 text-[12.5px] font-semibold text-primary hover:text-primary-strong"
              onClick={() => {
                const t = plantilla({ ...memo, asunto });
                setCuerpo(t);
                onCambiar({ cuerpo: t });
              }}
            >
              Usar la plantilla base
            </button>
          </span>
          <textarea
            className={`${campo} min-h-40`}
            maxLength={4000}
            value={cuerpo}
            onChange={(e) => setCuerpo(e.target.value)}
            onBlur={() => cuerpo !== memo.cuerpo && onCambiar({ cuerpo })}
          />
        </label>
      </Tarjeta>
    </>
  );
}

/** Paso final: a quién va (el destinatario principal da el cargo) y con copia a quién. */
export function Destinatarios({ memo, persona, onCambiar }: { memo: Memo; persona: Persona; onCambiar: (c: CambiosMemo) => void }) {
  const [destinatario, setDestinatario] = useState(memo.destinatario_correo);
  const [copias, setCopias] = useState(memo.copias.join(", "));
  const [directorio, setDirectorio] = useState<{ correo: string; nombre: string }[]>([]);
  const copiaRepetida =
    Boolean(destinatario.trim()) &&
    copias
      .split(/[,;\s]+/)
      .map((c) => c.trim().toLowerCase())
      .includes(destinatario.trim().toLowerCase());
  useEffect(() => {
    leerDirectorio().then(setDirectorio, () => setDirectorio([]));
  }, []);
  return (
    <>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="block">
          <span className={etiqueta}>Destinatario principal (da el cargo)</span>
          <input
            className={campo}
            type="email"
            list="directorio"
            value={destinatario}
            onChange={(e) => setDestinatario(e.target.value)}
            onBlur={() => destinatario !== memo.destinatario_correo && onCambiar({ destinatario_correo: destinatario })}
            placeholder="nombre@inroprin.com"
          />
        </label>
        <label className="block">
          <span className={etiqueta}>Con copia (separados por coma)</span>
          <input
            className={campo}
            list="directorio"
            value={copias}
            onChange={(e) => setCopias(e.target.value)}
            onBlur={() => {
              const lista = copias
                .split(/[,;\s]+/)
                .map((c) => c.trim().toLowerCase())
                .filter((c) => c && c !== destinatario.trim().toLowerCase());
              setCopias(lista.join(", "));
              if (lista.join(",") !== memo.copias.join(",")) onCambiar({ copias: lista });
            }}
          />
        </label>
      </div>
      {copiaRepetida && (
        <p className="mt-1 text-[12px] text-ink-3">El destinatario principal ya recibe el memo: no hace falta ponerlo en copia (se quita solo).</p>
      )}
      <datalist id="directorio">
        {directorio
          .filter((d) => d.correo !== persona.correo)
          .map((d) => (
            <option key={d.correo} value={d.correo}>
              {d.nombre}
            </option>
          ))}
      </datalist>
    </>
  );
}

// ---------------------------------------------------------------------------
// Líneas de pago
// ---------------------------------------------------------------------------
