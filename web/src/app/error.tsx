"use client";

import Link from "next/link";
import { useEffect } from "react";
import { reportarError } from "@/shared/errores-web";
import { botonPrincipal, botonSecundario } from "@/shared/ui/piezas";

/**
 * Si una pantalla falla, en vez de la página en blanco: un aviso con
 * «Reintentar». El menú sigue en su sitio (está en el layout, fuera de esto)
 * y el error queda anotado para administración.
 */
export default function ErrorDePantalla({ error, retry }: { error: unknown; retry: () => void }) {
  useEffect(() => reportarError(error, "pantalla"), [error]);
  return (
    <main className="flex flex-1 items-center justify-center p-6">
      <div role="alert" className="max-w-md rounded-card border border-control bg-surface p-6 text-center">
        <h1 className="text-[17px] font-bold text-ink">Algo salió mal en esta pantalla</h1>
        <p className="mt-2 text-[13.5px] text-ink-2">
          No se perdió nada de lo que ya estaba guardado. Prueba otra vez; si se repite, ya quedó anotado para que administración lo revise.
        </p>
        <div className="mt-5 flex justify-center gap-2">
          <button type="button" onClick={retry} className={botonPrincipal}>
            Reintentar
          </button>
          <Link href="/" className={botonSecundario}>
            Ir al inicio
          </Link>
        </div>
      </div>
    </main>
  );
}
