"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type { Persona } from "@/shared/auth/sesion";
import { empezarVerComo, leerMiSuplantacion, leerParaVerComo, volverAMiCuenta, type MiSuplantacion, type ParaVerComo } from "@/shared/auth/ver-como";
import { IconoCerrar } from "@/shared/ui/iconos";
import { Aviso, campo } from "@/shared/ui/piezas";

/** La franja de arriba mientras la sesión es prestada: nunca se olvida que no eres tú. */
export function FranjaVerComo({ persona }: { persona: Persona }) {
  const [s, setS] = useState<MiSuplantacion | null>(null);
  const [volviendo, setVolviendo] = useState(false);

  useEffect(() => {
    let vigente = true;
    leerMiSuplantacion().then((x) => vigente && setS(x));
    return () => {
      vigente = false;
    };
  }, [persona.id]);

  // Pasado el plazo, se vuelve sola.
  useEffect(() => {
    if (!s) return;
    const falta = new Date(s.hasta).getTime() - Date.now();
    const t = setTimeout(() => volverAMiCuenta(), Math.max(falta, 0));
    return () => clearTimeout(t);
  }, [s]);

  if (!s) return null;
  return (
    <div
      role="status"
      className="flex flex-wrap items-center gap-x-3 gap-y-1.5 border-b border-warning/60 bg-warning-soft px-4 py-2 text-[13px] font-semibold text-warning-strong md:px-7"
    >
      <span>
        Estás viendo como <b>{persona.nombre || persona.correo}</b>. Lo que hagas queda anotado como hecho por {s.real_nombre}.
      </span>
      <button
        type="button"
        disabled={volviendo}
        onClick={() => {
          setVolviendo(true);
          volverAMiCuenta();
        }}
        className="ml-auto rounded-[9px] border border-warning/60 bg-surface px-3 py-1 text-[12.5px] font-bold text-ink hover:bg-surface-2"
      >
        {volviendo ? "Volviendo…" : "Volver a mi cuenta"}
      </button>
    </div>
  );
}

/** Elegir a quién ver: busca por nombre, correo o área. */
export function DialogoVerComo({ onCerrar }: { onCerrar: () => void }) {
  const [lista, setLista] = useState<ParaVerComo[] | null>(null);
  const [texto, setTexto] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [entrando, setEntrando] = useState<string | null>(null);
  const buscador = useRef<HTMLInputElement>(null);

  useEffect(() => {
    buscador.current?.focus();
    leerParaVerComo().then(setLista, (e: Error) => setError(e.message));
    const tecla = (e: KeyboardEvent) => e.key === "Escape" && onCerrar();
    window.addEventListener("keydown", tecla);
    return () => window.removeEventListener("keydown", tecla);
  }, [onCerrar]);

  const t = texto.trim().toLowerCase();
  const visibles = (lista ?? []).filter((p) => !t || `${p.nombre} ${p.correo} ${p.area}`.toLowerCase().includes(t)).slice(0, 60);

  const entrar = async (correo: string) => {
    setEntrando(correo);
    setError(null);
    try {
      await empezarVerComo(correo);
    } catch (e) {
      setError((e as Error).message);
      setEntrando(null);
    }
  };

  // Al cuerpo de la página, para que «fixed» sea respecto de la pantalla.
  return createPortal(
    <div className="fixed inset-0 z-50 flex items-start justify-center bg-ink/30 p-4 pt-[10vh]" onClick={onCerrar}>
      <div
        role="dialog"
        aria-label="Ver como"
        className="animar-dialogo flex max-h-[75vh] w-full max-w-lg flex-col rounded-card border border-control bg-surface shadow-card"
        onClick={(e) => e.stopPropagation()}
      >
        <header className="flex items-start justify-between gap-3 border-b border-line px-5 py-4">
          <div>
            <h2 className="text-[17px] font-bold text-ink">Ver como…</h2>
            <p className="text-[12.5px] text-ink-3">
              Entras con los permisos reales de esa persona. Todo lo que hagas queda anotado con tu nombre. Para volver, usa la franja de arriba.
            </p>
          </div>
          <button type="button" aria-label="Cerrar" onClick={onCerrar} className="rounded-md p-1 text-ink-3 hover:bg-surface-2">
            <IconoCerrar className="h-5 w-5" />
          </button>
        </header>
        <div className="px-5 pt-3">
          <input
            ref={buscador}
            aria-label="Buscar persona"
            placeholder="Buscar por nombre, correo o área"
            className={campo}
            value={texto}
            onChange={(e) => setTexto(e.target.value)}
          />
          {error && (
            <div className="mt-2">
              <Aviso>{error}</Aviso>
            </div>
          )}
        </div>
        <ul className="mt-2 flex-1 divide-y divide-line overflow-y-auto px-2 pb-3">
          {!lista && !error && <li className="px-3 py-2 text-[13px] text-ink-3">Cargando…</li>}
          {lista && visibles.length === 0 && (
            <li className="px-3 py-2 text-[13px] text-ink-3">Nadie coincide. Solo aparecen quienes ya entraron alguna vez.</li>
          )}
          {visibles.map((p) => (
            <li key={p.id}>
              <button
                type="button"
                disabled={entrando !== null}
                onClick={() => entrar(p.correo)}
                className={`flex w-full items-center gap-2 rounded-md px-3 py-2 text-left hover:bg-surface-2 disabled:opacity-60 ${p.activo ? "" : "opacity-55"}`}
              >
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[13.5px] font-semibold text-ink">{p.nombre || p.correo}</span>
                  <span className="block truncate text-[12px] text-ink-3">
                    {[p.correo, p.area, p.es_administracion ? "administración" : null, p.activo ? null : "inactiva"].filter(Boolean).join(" · ")}
                  </span>
                </span>
                {entrando === p.correo && <span className="text-[12px] text-ink-3">Entrando…</span>}
              </button>
            </li>
          ))}
        </ul>
      </div>
    </div>,
    document.body,
  );
}
