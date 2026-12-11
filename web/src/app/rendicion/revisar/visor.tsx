"use client";

import { useState } from "react";
import type { Archivo } from "@/shared/tipos";
import { IconoGirar } from "@/shared/ui/iconos";
import { enlaceDrive, useEnlaces, vistaDrive } from "../celdas";

// El visor del archivo del comprobante (PDF o foto), al lado del formulario.

export function Visor({ archivo, archivos, pagina }: { archivo: Archivo | undefined; archivos: Archivo[]; pagina: number }) {
  const enlaces = useEnlaces(archivos);
  const [zoom, setZoom] = useState(1);
  const [giro, setGiro] = useState(0);
  const enlace = archivo ? enlaces[archivo.id] : undefined;
  const pdf = archivo?.tipo_mime === "application/pdf";
  // Ya archivada en Drive: se ve con el visor de Drive (pide estar dentro con una cuenta que tenga acceso).
  const enDrive = archivo && !archivo.ruta && archivo.drive_id ? archivo.drive_id : null;
  const boton =
    "flex h-9 w-9 items-center justify-center rounded-lg border border-white/30 text-on-fill hover:bg-white/10 disabled:bg-disabled disabled:text-disabled-ink";

  return (
    <section aria-label="Imagen del comprobante" className="flex min-h-[55dvh] flex-col overflow-hidden rounded-card bg-[#3a4654] lg:min-h-0">
      <div className="flex items-center gap-2 px-3 py-2 text-[13px] text-on-fill">
        <span>{!archivo ? "Cargado a mano, sin imagen" : pdf ? `PDF · página ${pagina}` : "Foto"}</span>
        {archivo && !pdf && !enDrive && (
          <span className="ml-auto flex gap-1.5">
            <button type="button" aria-label="Alejar" className={boton} onClick={() => setZoom((z) => Math.max(0.5, z - 0.25))} disabled={zoom <= 0.5}>
              −
            </button>
            <button type="button" aria-label="Acercar" className={boton} onClick={() => setZoom((z) => Math.min(4, z + 0.25))} disabled={zoom >= 4}>
              +
            </button>
            <button type="button" aria-label="Girar" className={boton} onClick={() => setGiro((g) => (g + 90) % 360)}>
              <IconoGirar className="h-4 w-4" />
            </button>
          </span>
        )}
        {enDrive && (
          <a href={enlaceDrive(enDrive)} target="_blank" rel="noreferrer" className="ml-auto text-on-fill underline">
            Abrir en Drive
          </a>
        )}
        {enlace && (
          <a href={pdf ? `${enlace}#page=${pagina}` : enlace} target="_blank" rel="noreferrer" className={`text-on-fill underline ${pdf ? "ml-auto" : ""}`}>
            Abrir aparte
          </a>
        )}
      </div>
      <div className="flex flex-1 items-start justify-center overflow-auto p-3">
        {!archivo ? (
          <p className="m-auto text-sm text-on-fill/80">Este comprobante se escribió a mano.</p>
        ) : enDrive ? (
          <iframe title="Comprobante archivado en Drive" src={vistaDrive(enDrive)} className="h-full min-h-[50dvh] w-full rounded-lg bg-white" />
        ) : !enlace ? (
          <span className="m-auto h-2/3 w-1/2 animate-pulse rounded-lg bg-white/10" />
        ) : pdf ? (
          <iframe title="PDF del comprobante" src={`${enlace}#page=${pagina}`} className="h-full min-h-[50dvh] w-full rounded-lg bg-white" />
        ) : (
          // eslint-disable-next-line @next/next/no-img-element -- enlace firmado y temporal: no pasa por el optimizador
          <img
            src={enlace}
            alt="Comprobante"
            style={{ width: `${zoom * 100}%`, transform: `rotate(${giro}deg)` }}
            className="max-w-none origin-center rounded-md object-contain shadow-2xl transition-transform"
          />
        )}
      </div>
    </section>
  );
}
