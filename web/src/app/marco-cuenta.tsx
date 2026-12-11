"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useContextoMemos } from "@/modules/memos/infrastructure/memos";
import { salir, type Persona } from "@/shared/auth/sesion";
import { DialogoVerComo } from "./ver-como";
import { IconoSalir } from "@/shared/ui/iconos";

// La marca, quién está dentro (sus iniciales y su menú) y el botón de salir.

/** INRO en tinta y MEMOS en azul fuerte, como INRO·CONTA. */
export function Marca({ className = "text-[15px]" }: { className?: string }) {
  return (
    <span className={`font-bold text-ink ${className}`}>
      INRO<span className="text-primary-strong">MEMOS</span>
    </span>
  );
}

function Iniciales({ persona }: { persona: Persona }) {
  const iniciales = (persona.nombre || persona.correo)
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() ?? "")
    .join("");
  return (
    <span
      aria-hidden="true"
      className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-primary-soft text-[12px] font-bold text-primary-strong"
    >
      {iniciales}
    </span>
  );
}

/** La cuenta, arriba a la derecha: las iniciales y, al hacer clic, nombre, correo, rol y salir. */
export function Cuenta({ persona }: { persona: Persona }) {
  const [abierto, setAbierto] = useState(false);
  const [saliendo, setSaliendo] = useState(false);
  const [verComo, setVerComo] = useState(false);
  const cerrarVerComo = useCallback(() => setVerComo(false), []);
  const caja = useRef<HTMLDivElement>(null);
  const permisos = useContextoMemos(persona.correo).contexto?.permisos;
  const rol = persona.es_administracion
    ? "Administración"
    : permisos?.aprueba.length
      ? "Jefatura de área"
      : permisos?.emite.length
        ? "Emite memos"
        : "Consulta";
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
  return (
    <div ref={caja} className="relative">
      <button
        type="button"
        onClick={() => setAbierto(!abierto)}
        aria-label="Tu cuenta"
        aria-expanded={abierto}
        title={`${persona.nombre || persona.correo} · ${persona.correo}`}
        className="flex rounded-full outline-offset-2 hover:opacity-90 focus-visible:outline-2 focus-visible:outline-primary"
      >
        <Iniciales persona={persona} />
      </button>
      {abierto && (
        <div className="animar-dialogo absolute right-0 top-10 z-50 w-64 rounded-card border border-control bg-surface p-3.5 text-xs">
          {persona.nombre && <p className="truncate text-[13px] font-bold text-ink">{persona.nombre}</p>}
          <p className="truncate text-ink-2">{persona.correo}</p>
          <p className="mt-0.5 text-ink-3">{persona.superadmin ? `${rol} · superadmin` : rol}</p>
          {persona.superadmin && (
            <button
              type="button"
              onClick={() => {
                setAbierto(false);
                setVerComo(true);
              }}
              className="mt-3 w-full rounded-[9px] border border-control px-3 py-2 text-left text-[12.5px] font-semibold text-ink-2 hover:bg-surface-2 hover:text-ink active:bg-surface-3"
            >
              Ver como…
            </button>
          )}
          <button
            type="button"
            disabled={saliendo}
            onClick={() => {
              setSaliendo(true);
              salir();
            }}
            className="mt-3 w-full rounded-[9px] border border-control px-3 py-2 text-left text-[12.5px] font-semibold text-ink-2 hover:bg-surface-2 hover:text-ink active:bg-surface-3"
          >
            {saliendo ? "Saliendo…" : "Cerrar sesión"}
          </button>
        </div>
      )}
      {verComo && <DialogoVerComo onCerrar={cerrarVerComo} />}
    </div>
  );
}

export function BotonSalir({ conTexto }: { conTexto?: boolean }) {
  const [saliendo, setSaliendo] = useState(false);
  return (
    <button
      type="button"
      onClick={() => {
        setSaliendo(true);
        salir();
      }}
      disabled={saliendo}
      aria-label="Salir"
      title="Salir"
      className={
        conTexto
          ? "flex flex-col items-center gap-0.5 text-[11px] font-semibold text-ink-2"
          : "ml-auto flex h-9 w-9 shrink-0 items-center justify-center rounded-control border border-control text-ink-2 hover:bg-surface-2 disabled:bg-disabled disabled:text-disabled-ink"
      }
    >
      <IconoSalir className={conTexto ? "h-5.5 w-5.5" : "h-4 w-4"} />
      {conTexto && "Salir"}
    </button>
  );
}
