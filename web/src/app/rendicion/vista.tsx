"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useCatalogos } from "@/modules/rendiciones/application/catalogos";
import { faltan, herencia } from "@/modules/rendiciones/domain/comprobante";
import { cuentas, porProyecto } from "@/modules/rendiciones/domain/cuentas";
import {
  agregarComprobante,
  cambiarComprobante,
  cambiarComprobantes,
  cambiarRendicion,
  enviar,
  leerRendicion,
  leerRepetidos,
  razonSocial,
  verificarEnSunat,
  type CambiosComprobante,
  type DatosRendicion,
} from "@/modules/rendiciones/infrastructure/datos";
import { descargarExcel, filasDeHoja } from "@/modules/rendiciones/infrastructure/hoja-excel";
import { recargarRendiciones, tituloRendicion } from "@/modules/rendiciones/application/rendiciones";
import type { Persona } from "@/shared/auth/sesion";
import { leerVersiones, publicarEnDrive, type Version } from "@/modules/rendiciones/infrastructure/drive";
import { alSubir, procesarCola } from "@/modules/rendiciones/application/envio";
import { esPorCrear, porCrear, reintentarPorCrear } from "@/modules/rendiciones/application/por-crear";
import { borrarArchivo, esPasajero, leer } from "@/modules/rendiciones/infrastructure/subida";
import { EDITABLE, type Archivo } from "@/shared/tipos";
import { IconoBajar, IconoNube, IconoReloj } from "@/shared/ui/iconos";
import { ConSesion } from "../marco";
import { Aviso, botonPrincipal, botonSecundario } from "@/shared/ui/piezas";
import { Cabecera, Resumen } from "./cabecera";
import { Hoja } from "./hoja";
import { Historial } from "./historial";
import { PuenteMemo } from "./puente-memo";
import { BotonesSubida, EnCola, ZonaArrastre, useSubidas } from "./subidas";

export function VistaRendicion() {
  const id = useSearchParams().get("id");
  return (
    <ConSesion activo={id ?? undefined}>
      {(persona) => (id ? <HojaRendicion id={id} persona={persona} /> : <Aviso>Falta indicar qué rendición abrir.</Aviso>)}
    </ConSesion>
  );
}

export const leyendo = (a: Archivo) => a.estado_lectura === "pendiente" || a.estado_lectura === "procesando";

/** La rendición y sus comprobantes, con todo lo que se puede hacer sobre ellos. */
export function useRendicion(id: string, persona: Persona) {
  const [datos, setDatos] = useState<DatosRendicion | null>(null);
  const [repetidos, setRepetidos] = useState<Map<string, string>>(new Map());
  const [error, setError] = useState<string | null>(null);
  // Sin señal se muestra lo último guardado en este equipo, y se puede capturar.
  const [sinSenal, setSinSenal] = useState(false);
  // Las versiones enviadas, con su hoja y PDF en Drive; se releen tras publicar.
  const [versiones, setVersiones] = useState<Version[]>([]);
  const [versionesAl, setVersionesAl] = useState(0);
  const version = datos?.rendicion.version ?? 0;
  useEffect(() => {
    if (!version) return;
    let vigente = true;
    leerVersiones(id).then(
      (v) => vigente && setVersiones(v),
      () => {},
    );
    return () => {
      vigente = false;
    };
  }, [id, version, versionesAl]);
  // Sube cuando un guardado falla: las celdas se rearman con el valor que
  // quedó en la base en vez de seguir mostrando el que se rechazó.
  const [intento, setIntento] = useState(0);
  const datosActuales = useRef(datos);
  useEffect(() => {
    datosActuales.current = datos;
  }, [datos]);
  // Archivos cuya lectura ya pidió esta pantalla: no se piden dos veces.
  const pedidos = useRef(new Set<string>());

  const cargar = useCallback(async () => {
    const clave = `inroscan.rendicion.${id}`;
    try {
      const [d, rep] = await Promise.all([leerRendicion(id), leerRepetidos(id).catch(() => new Map<string, string>())]);
      setDatos(d);
      setRepetidos(rep);
      setSinSenal(false);
      try {
        localStorage.setItem(clave, JSON.stringify(d));
      } catch {
        // sin copia: sin señal no se verá
      }
    } catch (e) {
      const mensaje = (e as Error).message;
      let copia: DatosRendicion | null = null;
      try {
        copia = JSON.parse(localStorage.getItem(clave) ?? "null");
      } catch {
        copia = null;
      }
      // Una abierta sin señal todavía no está en el servidor: se ve su borrador.
      if ((/^Sin conexión/.test(mensaje) || esPorCrear(id)) && (copia || datosActuales.current)) {
        setDatos((d) => d ?? copia);
        setSinSenal(true);
      } else {
        setError(mensaje);
      }
    }
  }, [id]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    cargar();
    // Vuelve la señal, o llega algo que se capturó sin ella: se lee de nuevo.
    const otraVez = () => cargar();
    window.addEventListener("online", otraVez);
    const dejar = alSubir((rid) => rid === id && cargar());
    return () => {
      window.removeEventListener("online", otraVez);
      dejar();
    };
  }, [cargar, id]);

  const pedirLectura = useCallback(
    async (archivoId: string) => {
      pedidos.current.add(archivoId);
      try {
        await leer(archivoId, () => void cargar());
      } finally {
        await cargar();
      }
    },
    [cargar],
  );

  // Lo que quedó subido pero sin leer (se cerró la pestaña, se cortó la señal
  // o se capturó en otro equipo) se lee al abrir la rendición; y lo que falló
  // porque la IA estaba saturada, se reintenta una vez.
  const editable = !!datos && datos.rendicion.responsable_id === persona.id && EDITABLE.includes(datos.rendicion.estado);
  useEffect(() => {
    if (!datos || !editable) return;
    for (const a of datos.archivos) {
      const toca = a.estado_lectura === "pendiente" || (a.estado_lectura === "fallido" && esPasajero(a.error));
      if (toca && !pedidos.current.has(a.id)) pedirLectura(a.id).catch(() => {});
    }
  }, [datos, editable, pedirLectura]);

  // Lo que ya tiene RUC, serie y número se pregunta a SUNAT (vía INROCONTA)
  // cuando no queda nada leyéndose; una vez por cada grupo de filas nuevas.
  const sinSunat = (datos?.comprobantes ?? [])
    .filter((c) => !c.descartado && !c.sunat && /^\d{11}$/.test(c.ruc) && c.serie && c.numero)
    .map((c) => c.id)
    .join(",");
  const sunatPedido = useRef("");
  useEffect(() => {
    if (!id || !sinSunat || datos?.archivos.some(leyendo) || sunatPedido.current === sinSunat) return;
    sunatPedido.current = sinSunat;
    verificarEnSunat(id)
      .then((n) => {
        if (n) void cargar();
      })
      .catch(() => {});
  }, [id, sinSunat, datos, cargar]);

  // Mientras el servidor lee algo, se vuelve a mirar cada pocos segundos: la
  // lectura pudo pedirla otra pestaña u otro equipo.
  const hayLectura = !!datos?.archivos.some(leyendo);
  useEffect(() => {
    if (!hayLectura) return;
    const t = setInterval(cargar, 4000);
    return () => clearInterval(t);
  }, [hayLectura, cargar]);

  const ejecutar = async (accion: () => Promise<void>) => {
    setError(null);
    try {
      await accion();
      // La barra lateral y el inicio muestran el avance: que se enteren.
      recargarRendiciones();
    } catch (e) {
      setError((e as Error).message);
      setIntento((n) => n + 1);
    }
  };

  const reemplazar = (nuevas: DatosRendicion["comprobantes"]) =>
    setDatos((d) => d && { ...d, comprobantes: d.comprobantes.map((x) => nuevas.find((n) => n.id === x.id) ?? x) });
  const conRendicion = (nueva: Partial<DatosRendicion["rendicion"]>) => setDatos((d) => d && { ...d, rendicion: { ...d.rendicion, ...nueva } });

  const acciones = {
    guardarFila: (fila: string, cambios: CambiosComprobante) =>
      ejecutar(async () => {
        // Al escribir el RUC, el proveedor sale del padrón de SUNAT si todavía no hay uno.
        const actual = datosActuales.current?.comprobantes.find((x) => x.id === fila);
        if (cambios.ruc && cambios.proveedor === undefined && actual && !actual.proveedor) {
          const nombre = await razonSocial(cambios.ruc).catch(() => null);
          if (nombre) cambios = { ...cambios, proveedor: nombre.toUpperCase() };
        }
        reemplazar([await cambiarComprobante(fila, cambios)]);
      }),
    guardarVarios: (ids: string[], cambios: CambiosComprobante) => ejecutar(async () => reemplazar(await cambiarComprobantes(ids, cambios))),
    guardarRendicion: (cambios: Parameters<typeof cambiarRendicion>[1]) => ejecutar(async () => conRendicion(await cambiarRendicion(id, cambios))),
    agregar: () =>
      ejecutar(async () => {
        const d = datosActuales.current;
        if (!d) return;
        const nueva = await agregarComprobante(id, herencia(d.comprobantes, d.rendicion.tipo, persona, d.rendicion.entrega?.proyecto_id ?? null));
        setDatos((x) => x && { ...x, comprobantes: [...x.comprobantes, nueva] });
      }),
    enviar: () =>
      ejecutar(async () => {
        conRendicion(await enviar(id));
        // La hoja y el PDF de esta versión se arman en Drive por detrás.
        publicarEnDrive(id).then(() => setVersionesAl((n) => n + 1));
      }),
    releer: (archivoId: string) =>
      ejecutar(async () => {
        setDatos((d) => d && { ...d, archivos: d.archivos.map((a) => (a.id === archivoId ? { ...a, estado_lectura: "procesando" } : a)) });
        await pedirLectura(archivoId);
      }),
    borrar: (archivoId: string) =>
      ejecutar(async () => {
        await borrarArchivo(archivoId);
        await cargar();
      }),
  };

  return { datos, repetidos, error, sinSenal, versiones, intento, editable, cargar, acciones, datosActuales, pedidos, conRendicion, ejecutar };
}

function HojaRendicion({ id, persona }: { id: string; persona: Persona }) {
  const { catalogos, error: errorCatalogos } = useCatalogos();
  const { datos, repetidos, error, sinSenal, versiones, intento, editable, acciones, datosActuales } = useRendicion(id, persona);
  const [verHistorial, setVerHistorial] = useState(false);
  const cerrarHistorial = useCallback(() => setVerHistorial(false), []);

  const { errores, recibir } = useSubidas({
    obtener: () => datosActuales.current?.rendicion ?? null,
    persona,
    filasActuales: () => datosActuales.current?.comprobantes ?? [],
  });
  const gastoPorProyecto = useMemo(() => porProyecto(datos?.comprobantes ?? []), [datos?.comprobantes]);

  if (error && !datos) return <Aviso>{error}</Aviso>;
  if (errorCatalogos) return <Aviso>{errorCatalogos}</Aviso>;
  if (!datos || !catalogos) {
    return (
      <p className="text-ink-3" role="status">
        Cargando…
      </p>
    );
  }

  const { rendicion: r, caja, comprobantes, archivos } = datos;
  const ultima = versiones.find((v) => v.hoja_id);
  const c = cuentas(comprobantes, r.monto, r.no_sustentan ?? []);
  const incompletas = comprobantes.filter((x) => faltan(x).length > 0).length;
  const porLeer = archivos.filter(leyendo).length;
  const responsable = r.responsable?.nombre || r.responsable?.correo || "—";
  const motivo =
    porLeer > 0
      ? `Leyendo ${porLeer} archivo${porLeer === 1 ? "" : "s"}…`
      : c.comprobantes === 0
        ? "Sube al menos un comprobante para poder enviar."
        : incompletas > 0
          ? `Faltan datos en ${incompletas} comprobante${incompletas === 1 ? "" : "s"}.`
          : null;

  const mandar = () => {
    const texto = `¿Enviar a administración${r.version > 0 ? ` como versión ${r.version + 1}` : ""}? Mientras la revisan no vas a poder editarla.`;
    if (window.confirm(texto)) acciones.enviar();
  };

  const excel = () =>
    descargarExcel(
      tituloRendicion({ ...r, caja }).replace(" · ", " - "),
      filasDeHoja({ rendicion: r, caja, administrador: r.beneficiario || responsable, comprobantes, catalogos }),
    );

  return (
    <div className="space-y-4">
      {editable && <ZonaArrastre onArchivos={recibir} />}

      <Cabecera
        r={r}
        caja={caja}
        acciones={
          <>
            {comprobantes.length > 0 && (
              <Link href={`/rendicion/revisar/?id=${r.id}`} className={`${botonSecundario} text-sm`}>
                Revisar con imagen
              </Link>
            )}
            <button type="button" onClick={() => setVerHistorial(true)} className={`flex items-center gap-2 text-sm ${botonSecundario}`}>
              <IconoReloj className="h-4 w-4" />
              Historial
            </button>
            {ultima?.hoja_id && (
              <a
                href={`https://docs.google.com/spreadsheets/d/${ultima.hoja_id}`}
                target="_blank"
                rel="noreferrer"
                className={`flex items-center gap-2 text-sm ${botonSecundario}`}
                title={`La hoja de la versión ${ultima.numero} en Drive`}
              >
                <IconoNube className="h-4 w-4" />
                Hoja v{ultima.numero}
              </a>
            )}
            {ultima?.pdf_drive_id && (
              <a href={`https://drive.google.com/file/d/${ultima.pdf_drive_id}/view`} target="_blank" rel="noreferrer" className={`text-sm ${botonSecundario}`}>
                PDF
              </a>
            )}
            {comprobantes.length > 0 && (
              <button type="button" onClick={excel} className={`flex items-center gap-2 text-sm ${botonSecundario}`}>
                <IconoBajar className="h-4 w-4" />
                Excel
              </button>
            )}
            {editable && (
              <button type="button" onClick={mandar} disabled={!!motivo} title={motivo ?? undefined} className={`text-sm ${botonPrincipal}`}>
                Enviar a administración
              </button>
            )}
          </>
        }
      />

      {editable && (
        <div className="grid grid-cols-[1fr_auto] gap-2 md:hidden">
          <BotonesSubida onArchivos={recibir} telefono />
        </div>
      )}
      <AvisoPorCrear id={r.id} sinSenal={sinSenal} />
      <EnCola rendicionId={r.id} errores={errores} />

      {r.estado === "observada" && r.observacion && (
        <Aviso tono="aviso">
          <b>Observación de administración:</b> {r.observacion}
        </Aviso>
      )}
      {r.estado === "enviada" && <Aviso tono="info">Enviada a administración (versión {r.version}). No se puede editar mientras la revisan.</Aviso>}
      <PuenteMemo rendicionId={r.id} estado={r.estado} persona={persona} />
      {editable && motivo && c.comprobantes > 0 && <p className="text-[13px] text-ink-2">Para enviar: {motivo}</p>}

      <Resumen
        r={r}
        caja={caja}
        responsable={responsable}
        catalogos={catalogos}
        c={c}
        porProyecto={gastoPorProyecto}
        editable={editable}
        intento={intento}
        onGuardar={acciones.guardarRendicion}
      />

      {error && <Aviso>{error}</Aviso>}

      <Hoja
        rendicionId={r.id}
        filas={comprobantes}
        archivos={archivos}
        repetidos={repetidos}
        catalogos={catalogos}
        viaje={r.entrega}
        editable={editable && !sinSenal}
        intento={intento}
        onGuardar={acciones.guardarFila}
        onGuardarVarios={acciones.guardarVarios}
        onReleer={acciones.releer}
        onBorrar={acciones.borrar}
        herramientas={
          editable && (
            <div className="hidden items-center gap-2 md:flex">
              {!sinSenal && (
                <button type="button" onClick={acciones.agregar} className="h-10 px-2 text-sm font-medium text-ink-2 underline">
                  Agregar a mano
                </button>
              )}
              <BotonesSubida onArchivos={recibir} />
            </div>
          )
        }
      />

      {verHistorial && <Historial rendicionId={r.id} persona={persona} filas={comprobantes} catalogos={catalogos} onCerrar={cerrarHistorial} />}
    </div>
  );
}

/** Sin señal: lo que se ve es lo guardado, o una rendición que todavía no llega al servidor. */
function AvisoPorCrear({ id, sinSenal }: { id: string; sinSenal: boolean }) {
  const [, rehacer] = useState(0);
  const espera = porCrear().find((p) => p.datos.id === id);
  if (espera?.error) {
    return (
      <Aviso tono="aviso">
        <b>No se pudo crear esta rendición:</b> {espera.error} Sus fotos siguen guardadas en este teléfono.{" "}
        <button
          type="button"
          className="font-semibold underline"
          onClick={() => {
            reintentarPorCrear(id);
            rehacer((n) => n + 1);
            void procesarCola();
          }}
        >
          Intentar de nuevo
        </button>
      </Aviso>
    );
  }
  if (espera) {
    return <Aviso tono="aviso">Creada sin señal, en este teléfono. Se guarda en el servidor apenas vuelva la señal, y después suben sus fotos.</Aviso>;
  }
  if (sinSenal) return <Aviso tono="aviso">Sin conexión: ves lo último guardado en este equipo. Puedes tomar fotos igual.</Aviso>;
  return null;
}
