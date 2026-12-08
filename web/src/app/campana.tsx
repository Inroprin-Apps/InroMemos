"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { esNuevo, textoAviso, useMisAvisos } from "@/lib/avisos";
import { cuando } from "@/lib/fechas";
import type { Persona } from "@/lib/sesion";
import { IconoCampana } from "./iconos";

/**
 * La campana, al lado de la cuenta: los avisos de memos que te llegan (los
 * mismos del correo), con los nuevos marcados. Al abrirla quedan vistos.
 */
export function Campana({ persona }: { persona: Persona }) {
  const { avisos, visto, nuevos, marcarVistos } = useMisAvisos(persona.correo);
  const [abierto, setAbierto] = useState(false);
  // Lo que era nuevo al abrir sigue marcado mientras la campana está abierta.
  const [vistoAlAbrir, setVistoAlAbrir] = useState(visto);
  const caja = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!abierto) return;
    const cerrar = (e: MouseEvent | KeyboardEvent) => {
      if (e instanceof KeyboardEvent ? e.key === "Escape" : !caja.current?.contains(e.target as Node)) setAbierto(false);
    };
    document.addEventListener("mousedown", cerrar);
    document.addEventListener("keydown", cerrar);
    return () => {
      document.removeEventListener("mousedown", cerrar);
      document.removeEventListener("keydown", cerrar);
    };
  }, [abierto]);

  const abrir = () => {
    if (!abierto) {
      setVistoAlAbrir(visto);
      marcarVistos();
    }
    setAbierto(!abierto);
  };

  return (
    <div ref={caja} className="relative">
      <button
        type="button"
        onClick={abrir}
        aria-label={nuevos ? `Avisos: ${nuevos} nuevos` : "Avisos"}
        aria-expanded={abierto}
        title="Avisos"
        className="relative flex h-8 w-8 items-center justify-center rounded-full text-ink-2 outline-offset-2 hover:bg-surface-2 hover:text-ink focus-visible:outline-2 focus-visible:outline-primary"
      >
        <IconoCampana className="h-4.5 w-4.5" />
        {nuevos > 0 && (
          <span className="absolute -right-0.5 -top-0.5 min-w-4 rounded-full bg-danger px-1 text-center text-[10px] font-bold leading-4 text-on-fill tabular-nums">
            {nuevos > 9 ? "9+" : nuevos}
          </span>
        )}
      </button>
      {abierto && (
        <div className="animar-dialogo absolute right-0 top-10 z-50 w-[min(22rem,calc(100vw-2rem))] overflow-hidden rounded-card border border-control bg-surface">
          <p className="border-b border-line px-3.5 py-2.5 text-[13px] font-bold text-ink">Avisos</p>
          {avisos === null ? (
            <p className="px-3.5 py-4 text-[13px] text-ink-3">Cargando…</p>
          ) : avisos.length === 0 ? (
            <p className="px-3.5 py-4 text-[13px] text-ink-3">Todavía no tienes avisos. Cuando un memo te espere o cambie, aparece acá.</p>
          ) : (
            <ul className="max-h-[min(26rem,70vh)] divide-y divide-line overflow-y-auto">
              {avisos.map((a) => {
                const nuevo = esNuevo(a, vistoAlAbrir);
                return (
                  <li key={a.id}>
                    <Link
                      href={`/memos/memo/?id=${a.memo_id}`}
                      onClick={() => setAbierto(false)}
                      className={`flex gap-2.5 px-3.5 py-2.5 hover:bg-surface-2 ${nuevo ? "bg-primary-soft/40" : ""}`}
                    >
                      <span
                        aria-hidden="true"
                        className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${nuevo ? "bg-primary" : "bg-transparent"}`}
                      />
                      <span className="min-w-0 flex-1">
                        <span className="block text-[13px] font-semibold text-ink">
                          {textoAviso(a.tipo)}
                          {a.fuera_de_meta && <span className="ml-1.5 text-[11.5px] font-semibold text-danger-strong">· fuera de meta</span>}
                        </span>
                        <span className="block truncate text-[12.5px] text-ink-2">
                          {[a.memo?.numero_visible, a.memo?.asunto].filter(Boolean).join(" · ") || "Memo"}
                        </span>
                        <span className="block text-[11.5px] text-ink-3">
                          {cuando(a.creado_en)}
                          {nuevo && <span className="sr-only"> · nuevo</span>}
                        </span>
                      </span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
