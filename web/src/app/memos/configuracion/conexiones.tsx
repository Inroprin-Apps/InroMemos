"use client";

import { useCallback, useEffect, useState } from "react";
import { leerErroresWeb, type ErrorWeb } from "@/shared/errores-web";
import { generarTokenInroPay, leerInroconta, leerSalud, traerDeInroconta, type EstadoInroconta, type Salud } from "@/modules/memos/infrastructure/memos-admin";
import { botonPrincipal } from "@/shared/ui/piezas";
import { Tarjeta } from "../piezas-memo";

// Lo que viene de fuera: los datos de INROCONTA, la conexión con InroPay y la salud del sistema.

const NOMBRES = { padron: "Padrón de RUC", ssco: "Lista SSCO", sire: "Registro de compras (SIRE)" } as const;

/**
 * La copia local de INROCONTA: lo que los memos consultan para avisar de un
 * proveedor SSCO, no habido, o de una factura que SUNAT no registra.
 */
export function DatosInroconta() {
  const [estado, setEstado] = useState<EstadoInroconta | null>(null);
  const [trayendo, setTrayendo] = useState(false);
  const [falla, setFalla] = useState<string | null>(null);

  const leer = useCallback(() => {
    leerInroconta().then(setEstado, (e: Error) => setFalla(e.message));
  }, []);
  useEffect(leer, [leer]);

  const traer = async () => {
    setTrayendo(true);
    setFalla(null);
    try {
      await traerDeInroconta();
    } catch (e) {
      setFalla((e as Error).message);
    } finally {
      setTrayendo(false);
      leer();
    }
  };

  const cifras = estado && { padron: estado.contribuyentes, ssco: estado.ssco, sire: estado.sire };
  return (
    <Tarjeta titulo="Datos de INROCONTA" nota="Padrón de RUC, lista SSCO y registro de compras de SUNAT, para revisar cada pago">
      <div className="grid gap-3.5 sm:grid-cols-3">
        {(["padron", "ssco", "sire"] as const).map((c) => {
          const u = estado?.ultimas[c];
          return (
            <div key={c} className="rounded-row bg-surface-2 px-4 py-3">
              <p className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.06em] text-ink-3">
                {u?.resultado === "ERROR" && <span className="h-2 w-2 rounded-full bg-danger" aria-label="Hay algo que revisar" />}
                {NOMBRES[c]}
              </p>
              <p className="mt-1 text-xl font-extrabold tabular-nums text-ink">
                {cifras ? cifras[c].toLocaleString("en-US") : <span className="hueco h-6 w-16" />}
              </p>
              <p className="mt-0.5 text-xs text-ink-2">
                {!estado
                  ? " "
                  : !u
                    ? "Todavía no se trajo"
                    : u.resultado === "ERROR"
                      ? u.error
                      : `Traído ${new Date(u.terminada_en ?? u.iniciada_en).toLocaleString("es-PE", { timeZone: "America/Lima", dateStyle: "short", timeStyle: "short" })}`}
              </p>
            </div>
          );
        })}
      </div>
      {falla && (
        <p className="mt-3 text-[13px] text-danger-strong" role="alert">
          {falla}
        </p>
      )}
      <button type="button" onClick={traer} disabled={trayendo} className={`mt-3.5 text-[13px] ${botonPrincipal}`}>
        {trayendo ? "Trayendo…" : "Traer ahora"}
      </button>
    </Tarjeta>
  );
}

/** El token con que InroPay lee la cola de pagos y devuelve los estados. */
export function ConexionInroPay() {
  const [token, setToken] = useState<string | null>(null);
  const [falla, setFalla] = useState<string | null>(null);
  return (
    <Tarjeta titulo="Conexión con InroPay" nota="Análisis y Registro lee la cola de pagos y devuelve los estados">
      <p className="text-[13px] text-ink-2">
        InroPay pide <b className="font-semibold">GET …/functions/v1/inropay</b> (la cola, con los 17 campos del RG) y devuelve el estado con{" "}
        <b className="font-semibold">POST {"{memo, estado, detalle}"}</b>. Las dos con el token en «Authorization: Bearer».
      </p>
      {token ? (
        <p className="mt-3 break-all rounded-row bg-warning-soft px-3 py-2 font-mono text-[12.5px] text-warning-strong">
          {token}
          <span className="mt-1 block font-sans">Cópialo ahora en las propiedades del script de InroPay: no se vuelve a mostrar.</span>
        </p>
      ) : (
        <button
          type="button"
          className={`mt-3 text-[13px] ${botonPrincipal}`}
          onClick={() =>
            window.confirm("¿Generar un token nuevo? El anterior deja de funcionar.") && generarTokenInroPay().then(setToken, (e: Error) => setFalla(e.message))
          }
        >
          Generar token de InroPay
        </button>
      )}
      {falla && <p className="mt-2 text-[13px] text-danger-strong">{falla}</p>}
    </Tarjeta>
  );
}

/** Correos por salir, errores y lo último que hicieron las funciones del sistema. */
export function SaludSistema() {
  const [s, setS] = useState<Salud | null>(null);
  useEffect(() => {
    leerSalud().then(setS, () => setS(null));
  }, []);
  return (
    <Tarjeta titulo="Salud del sistema" nota="Correos y tareas automáticas">
      {!s ? (
        <span className="hueco h-12 w-full" />
      ) : (
        <>
          <p className="text-[13.5px] text-ink">
            Correos por salir: <b>{s.pendientes}</b> · con error: <b className={s.errores ? "text-danger-strong" : ""}>{s.errores}</b>
          </p>
          {s.ultimoError && <p className="mt-1 text-[12.5px] text-danger-strong">Último error: {s.ultimoError}</p>}
          <ul className="mt-3 divide-y divide-line text-[12.5px]">
            {s.corridas.map((c) => (
              <li key={c.id} className="flex flex-wrap gap-x-3 py-1.5">
                <span className="font-semibold text-ink">{c.job}</span>
                <span className={c.resultado === "ERROR" ? "text-danger-strong" : "text-ink-2"}>
                  {c.resultado ?? "corriendo"} {c.filas != null ? `· ${c.filas} filas` : ""}
                </span>
                <span className="text-ink-3">
                  {new Date(c.iniciada_en).toLocaleString("es-PE", { timeZone: "America/Lima", dateStyle: "short", timeStyle: "short" })}
                </span>
                {c.error && <span className="w-full text-danger-strong">{c.error}</span>}
              </li>
            ))}
          </ul>
        </>
      )}
    </Tarjeta>
  );
}

const ORIGEN: Record<ErrorWeb["origen"], string> = {
  pantalla: "en la pantalla",
  global: "en el marco",
  ventana: "suelto",
  promesa: "en segundo plano",
};

/** Lo que falló en el navegador de alguien: qué, dónde, a quién y cuándo. */
export function ErroresApp() {
  const [d, setD] = useState<{ errores: ErrorWeb[]; semana: number } | null>(null);
  const [falla, setFalla] = useState(false);
  useEffect(() => {
    leerErroresWeb().then(setD, () => setFalla(true));
  }, []);
  return (
    <Tarjeta titulo="Errores de la app" nota="Lo que falló en el navegador de alguien">
      {falla ? (
        <p className="text-[13px] text-ink-3">No se pudo leer la lista.</p>
      ) : !d ? (
        <span className="hueco h-12 w-full" />
      ) : d.errores.length === 0 ? (
        <p className="text-[13.5px] text-ink">Sin errores anotados. 👍</p>
      ) : (
        <>
          <p className="text-[13.5px] text-ink">
            Últimos 7 días: <b className={d.semana ? "text-danger-strong" : ""}>{d.semana}</b>
          </p>
          <ul className="mt-3 divide-y divide-line text-[12.5px]">
            {d.errores.map((e) => (
              <li key={e.id} className="py-1.5">
                <p className="break-words font-semibold text-ink">{e.mensaje}</p>
                <p className="text-ink-3">
                  {e.pantalla} · {ORIGEN[e.origen]} · {e.persona?.nombre || e.persona?.correo || "sin nombre"} ·{" "}
                  {new Date(e.en).toLocaleString("es-PE", { timeZone: "America/Lima", dateStyle: "short", timeStyle: "short" })}
                </p>
              </li>
            ))}
          </ul>
        </>
      )}
    </Tarjeta>
  );
}
