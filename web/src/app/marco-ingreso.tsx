"use client";

import Image from "next/image";
import Link from "next/link";
import { useState } from "react";
import { ruta } from "@/shared/config/base";
import { usePendientes } from "@/modules/rendiciones/infrastructure/cola";
import { useEnLinea } from "@/shared/conexion";
import { procesarCola } from "@/modules/rendiciones/application/envio";
import { tituloRendicion, useRendiciones } from "@/modules/rendiciones/application/rendiciones";
import { entrar } from "@/shared/auth/sesion";
import { IconoSinSenal } from "@/shared/ui/iconos";
import { Aviso, botonPrincipal } from "@/shared/ui/piezas";

// La pantalla de ingreso y la lista de lo que falta subir desde el teléfono.

export function Ingreso({ aviso }: { aviso: string | null }) {
  const [yendo, setYendo] = useState(false);
  const [falla, setFalla] = useState<string | null>(null);

  const ir = async () => {
    setYendo(true);
    setFalla(null);
    const { error } = await entrar();
    // Si todo va bien el navegador ya se fue a Google y esto no se ve.
    if (error) {
      setFalla(`No se pudo abrir Google: ${error.message}`);
      setYendo(false);
    }
  };

  return (
    <main className="flex flex-1 items-center justify-center p-4 sm:p-6">
      <section className="w-full max-w-md rounded-card border border-control bg-surface p-6 sm:p-8">
        <Image src={ruta("inroprin.svg")} alt="INROPRIN" width={183} height={41} priority />
        <h1 className="mt-6 text-2xl font-bold text-ink">INROMEMOS</h1>
        <p className="mt-2 text-ink-2">Memorandums de las empresas del grupo, y rendiciones de caja chica y viáticos.</p>

        {(aviso || falla) && (
          <div className="mt-5">
            <Aviso>{falla ?? aviso}</Aviso>
          </div>
        )}

        <button type="button" onClick={ir} disabled={yendo} className={`mt-6 w-full py-3 ${botonPrincipal}`}>
          {yendo ? "Abriendo Google…" : "Entrar con Google"}
        </button>
        <p className="mt-3 text-center text-sm text-ink-3">Solo cuentas @inroprin.com o @inroplas.com</p>
      </section>
    </main>
  );
}

/** Lo que espera en el teléfono, de todas las rendiciones. */
export function PorSubir({ onCerrar }: { onCerrar: () => void }) {
  const pendientes = usePendientes();
  const { rendiciones } = useRendiciones();
  const enLinea = useEnLinea();
  const titulo = (id: string) => {
    const r = rendiciones?.find((x) => x.id === id);
    return r ? tituloRendicion(r) : "Rendición";
  };
  const grupos = [...new Set(pendientes.map((p) => p.rendicionId))];

  return (
    <div className="animar-velo fixed inset-0 z-40 flex items-end justify-center bg-ink/40 sm:items-center sm:p-4" onClick={onCerrar}>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="cola-titulo"
        className="animar-dialogo w-full max-w-md rounded-t-card bg-surface p-5 shadow-card sm:rounded-card"
        onClick={(e) => e.stopPropagation()}
      >
        <h2 id="cola-titulo" className="text-lg font-bold text-ink">
          Por subir
        </h2>
        {!enLinea && (
          <p className="mt-3 flex gap-2.5 rounded-control bg-warning-soft px-3 py-2.5 text-sm text-warning-strong">
            <IconoSinSenal className="mt-0.5 h-5 w-5 shrink-0" />
            Sin señal. Las fotos están guardadas en este teléfono y se suben solas cuando vuelva la conexión.
          </p>
        )}
        {pendientes.length === 0 ? (
          <p className="mt-3 text-ink-2">Todo subido.</p>
        ) : (
          <ul className="mt-3 space-y-2">
            {grupos.map((id) => {
              const deEsta = pendientes.filter((p) => p.rendicionId === id);
              return (
                <li key={id}>
                  <Link href={`/rendicion/?id=${id}`} onClick={onCerrar} className="flex justify-between gap-3 rounded-control border border-line px-3 py-2.5">
                    <span className="font-semibold">{titulo(id)}</span>
                    <span className="text-sm text-ink-2">
                      {deEsta.length} foto{deEsta.length === 1 ? "" : "s"}
                      {deEsta.some((p) => p.bloqueado) ? " · con error" : ""}
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
        <p className="mt-4 text-[13px] text-ink-3">En iPhone, abre la app cuando tengas internet para que se suba todo.</p>
        <div className="mt-4 flex gap-2">
          <button type="button" className={`flex-1 ${botonPrincipal}`} disabled={!enLinea || !pendientes.length} onClick={() => procesarCola()}>
            Subir ahora
          </button>
          <button type="button" className="rounded-control border border-control px-4 font-medium text-ink-2" onClick={onCerrar}>
            Cerrar
          </button>
        </div>
      </div>
    </div>
  );
}
