"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { useCatalogos } from "@/modules/rendiciones/application/catalogos";
import { avisosDeLaHoja, estadoFila, tipoCorto } from "@/modules/rendiciones/domain/comprobante";
import { aNumero } from "@/modules/rendiciones/domain/cuentas";
import { decidirRendicion } from "@/modules/rendiciones/infrastructure/datos";
import { publicarEnDrive } from "@/modules/rendiciones/infrastructure/drive";
import { tituloRendicion } from "@/modules/rendiciones/application/rendiciones";
import type { Persona } from "@/shared/auth/sesion";
import type { Comprobante } from "@/shared/tipos";
import { ConSesion } from "../../marco";
import { Aviso, Estado, botonPrincipal, botonSecundario, campo } from "@/shared/ui/piezas";
import { TONOS_FILA as TONOS } from "../celdas";
import { useRendicion } from "../vista";
import { Formulario } from "./formulario";
import { Visor } from "./visor";

export function VistaRevisar() {
  const params = useSearchParams();
  const id = params.get("id");
  const inicial = params.get("c");
  return (
    <ConSesion activo={id ?? undefined} contraida>
      {(persona) => (id ? <Revisar id={id} inicial={inicial} persona={persona} /> : <Aviso>Falta indicar qué rendición revisar.</Aviso>)}
    </ConSesion>
  );
}

function Revisar({ id, inicial, persona }: { id: string; inicial: string | null; persona: Persona }) {
  const { catalogos } = useCatalogos();
  const h = useRendicion(id, persona);
  const [elegido, setElegido] = useState<string | null>(inicial);
  const [observando, setObservando] = useState(false);

  const filas = h.datos?.comprobantes ?? [];
  const archivoDe = (c: Comprobante) => h.datos?.archivos.find((a) => a.id === c.archivo_id);
  const avisos = avisosDeLaHoja(filas);
  const conEstado = filas.map((c) => ({ c, e: estadoFila(c, archivoDe(c), h.repetidos.has(c.id), h.datos?.rendicion.entrega, avisos) }));
  const indice = Math.max(
    0,
    conEstado.findIndex(({ c }) => c.id === elegido) >= 0 ? conEstado.findIndex(({ c }) => c.id === elegido) : conEstado.findIndex(({ e }) => e.porRevisar),
  );
  const actual = conEstado[indice];

  const ir = (i: number) => {
    const destino = conEstado[Math.min(Math.max(i, 0), conEstado.length - 1)];
    if (!destino) return;
    setElegido(destino.c.id);
    // La dirección sigue a la fila: recargar o compartir el enlace abre la misma.
    window.history.replaceState(null, "", `?id=${id}&c=${destino.c.id}`);
  };
  const siguientePorRevisar = () => {
    const despues = conEstado.findIndex(({ e }, i) => i > indice && e.porRevisar);
    ir(despues >= 0 ? despues : indice + 1);
  };

  // ↑ y ↓ recorren los comprobantes, salvo mientras se escribe en un campo.
  useEffect(() => {
    const alTeclear = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (["INPUT", "SELECT", "TEXTAREA"].includes(t.tagName)) return;
      if (e.key === "ArrowDown") {
        e.preventDefault();
        ir(indice + 1);
      }
      if (e.key === "ArrowUp") {
        e.preventDefault();
        ir(indice - 1);
      }
    };
    window.addEventListener("keydown", alTeclear);
    return () => window.removeEventListener("keydown", alTeclear);
  });

  if (h.error && !h.datos) return <Aviso>{h.error}</Aviso>;
  if (!h.datos || !catalogos) {
    return (
      <p className="text-ink-3" role="status">
        Cargando…
      </p>
    );
  }

  const r = h.datos.rendicion;
  const esAdmin = persona.es_administracion;
  const puede = h.editable || (esAdmin && ["abierta", "enviada", "observada"].includes(r.estado));
  const porRevisar = conEstado.filter(({ e }) => e.porRevisar).length;
  const conObservacion = filas.filter((c) => c.observacion && !c.descartado).length;

  const aprobar = () => {
    const texto = conObservacion
      ? `Hay ${conObservacion} comprobante${conObservacion === 1 ? "" : "s"} con observación. ¿Aprobar igual?`
      : "¿Aprobar la rendición? Queda cerrada para cambios.";
    if (!window.confirm(texto)) return;
    h.ejecutar(async () => {
      h.conRendicion(await decidirRendicion(r.id, "aprobada", ""));
      // Aprobada: Drive verifica cada imagen copiada y la borra de INROMEMOS.
      publicarEnDrive(r.id);
    });
  };

  return (
    <div className="flex flex-col gap-3">
      <header className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-card border border-control bg-surface px-4 py-3 md:mr-20">
        <Link href={`/rendicion/?id=${r.id}`} className="text-sm font-semibold text-primary-strong hover:underline">
          ← Volver a la hoja
        </Link>
        <h1 className="text-lg font-bold text-ink">{tituloRendicion({ ...r, caja: h.datos.caja })}</h1>
        <Estado estado={r.estado} />
        <span className="text-sm text-ink-2 lg:ml-auto">
          {filas.length ? `${indice + 1} de ${filas.length}` : "Sin comprobantes"}
          {porRevisar > 0 && (
            <>
              {" "}
              · <b className="text-warning-strong">{porRevisar} por revisar</b>
            </>
          )}
        </span>
        <span className="flex gap-1.5">
          <button
            type="button"
            aria-label="Anterior"
            title="Anterior (↑)"
            onClick={() => ir(indice - 1)}
            disabled={indice <= 0}
            className={`${botonSecundario} px-3`}
          >
            ↑
          </button>
          <button
            type="button"
            aria-label="Siguiente"
            title="Siguiente (↓)"
            onClick={() => ir(indice + 1)}
            disabled={indice >= filas.length - 1}
            className={`${botonSecundario} px-3`}
          >
            ↓
          </button>
        </span>
        {esAdmin && r.estado === "enviada" && (
          <span className="flex gap-2">
            <button type="button" onClick={() => setObservando((v) => !v)} className={`${botonSecundario} text-sm`}>
              Observar rendición
            </button>
            <button type="button" onClick={aprobar} className={`${botonPrincipal} text-sm`}>
              Aprobar
            </button>
          </span>
        )}
      </header>

      {h.error && <Aviso>{h.error}</Aviso>}
      {r.estado === "observada" && r.observacion && (
        <Aviso tono="aviso">
          <b>Observación de administración:</b> {r.observacion}
        </Aviso>
      )}
      {esAdmin && observando && r.estado === "enviada" && (
        <Observar
          conObservacion={conObservacion}
          onDevolver={(texto) =>
            h.ejecutar(async () => {
              h.conRendicion(await decidirRendicion(r.id, "observada", texto));
              setObservando(false);
            })
          }
        />
      )}

      {!actual ? (
        <p className="rounded-card border border-control bg-surface p-6 text-ink-2">Esta rendición no tiene comprobantes.</p>
      ) : (
        <div className="grid gap-3 lg:h-[calc(100dvh-10rem)] lg:min-h-[560px] lg:grid-cols-[17rem_minmax(0,1fr)_25rem]">
          <nav aria-label="Comprobantes" className="hidden flex-col gap-1 overflow-y-auto rounded-card border border-control bg-surface p-2 lg:flex">
            {conEstado.map(({ c, e }, i) => (
              <button
                key={c.id}
                type="button"
                onClick={() => ir(i)}
                aria-current={i === indice ? "true" : undefined}
                className={`flex justify-between gap-2 rounded-control p-2.5 text-left ${
                  i === indice ? "bg-primary-soft outline-2 outline-primary" : "hover:bg-surface-2"
                } ${e.clave === "descartado" ? "opacity-55" : ""}`}
              >
                <span className="flex min-w-0 flex-col">
                  <span className="truncate text-sm font-semibold">{c.proveedor || (e.clave === "leyendo" ? "Leyendo…" : "Sin proveedor")}</span>
                  <span className="text-xs text-ink-3">
                    {tipoCorto(c.tipo_comprobante_id)}
                    {c.fecha ? ` · ${c.fecha.slice(8, 10)}/${c.fecha.slice(5, 7)}` : ""}
                  </span>
                </span>
                <span className="flex shrink-0 flex-col items-end">
                  <span className="text-sm font-semibold tabular-nums">{c.total == null ? "—" : aNumero(c.total).toFixed(2)}</span>
                  <span className={`text-[11px] font-bold ${TONOS[e.clave]}`}>{e.clave === "listo" ? "Listo" : e.texto}</span>
                </span>
              </button>
            ))}
          </nav>

          <Visor archivo={archivoDe(actual.c)} archivos={h.datos.archivos} pagina={actual.c.pagina} />

          <Formulario
            key={actual.c.id}
            c={actual.c}
            e={actual.e}
            repetido={h.repetidos.has(actual.c.id)}
            catalogos={catalogos}
            puede={puede}
            esAdmin={esAdmin}
            intento={h.intento}
            onGuardar={h.acciones.guardarFila}
            onConfirmar={siguientePorRevisar}
            esUltimo={indice >= filas.length - 1}
          />
        </div>
      )}
    </div>
  );
}

function Observar({ conObservacion, onDevolver }: { conObservacion: number; onDevolver: (texto: string) => void }) {
  const [texto, setTexto] = useState("");
  return (
    <section className="rounded-card border border-warning/40 bg-warning-soft/50 p-4">
      <label className="block text-sm font-semibold text-ink">
        Observación general para quien rinde
        <textarea
          className={`mt-1.5 min-h-20 ${campo}`}
          value={texto}
          onChange={(e) => setTexto(e.target.value)}
          placeholder="Por ejemplo: falta la boleta del almuerzo del 21; el hospedaje va al proyecto PAQ 08."
        />
      </label>
      <div className="mt-3 flex flex-wrap items-center gap-3">
        <button type="button" disabled={!texto.trim() && conObservacion === 0} onClick={() => onDevolver(texto.trim())} className={`${botonPrincipal} text-sm`}>
          Devolver con observaciones
        </button>
        <span className="text-[13px] text-ink-2">
          {conObservacion
            ? `Además van ${conObservacion} observación${conObservacion === 1 ? "" : "es"} en comprobantes.`
            : "También puedes observar cada comprobante en su ficha."}
        </span>
      </div>
    </section>
  );
}
