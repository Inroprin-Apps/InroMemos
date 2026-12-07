"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useCatalogos } from "@/lib/catalogos";
import type { Catalogo } from "@/lib/tipos";
import {
  arbolDelArea,
  cambiarIrp,
  cambiarTrabajador,
  codigoIrp,
  jefeDeSubarea,
  leerIrps,
  crearTrabajador,
  leerCambiosTrabajador,
  leerTrabajadores,
  nombrePropio,
  type CambioTrabajador,
  type DatosTrabajador,
  type Empresa,
  type Irp,
  type Trabajador,
} from "@/lib/trabajadores";
import { PaginaAdmin } from "../administracion";
import { IconoCerrar } from "../iconos";
import { Aviso, Etiqueta, botonPrincipal, botonSecundario, campo, campoSuelto } from "../piezas";

export function Trabajadores() {
  const [nuevo, setNuevo] = useState(0);
  return (
    <PaginaAdmin
      activo="trabajadores"
      titulo="Trabajadores"
      descripcion="Quién trabaja en cada área y quién es su jefe. Haz clic en una persona para editarla; cada cambio queda anotado."
      permitido={(p) => p.es_administracion || Boolean(p.gestiona_personal)}
      aviso="Esta pantalla es para administración y RRHH. Pide el acceso a administración."
      acciones={
        <button type="button" className={botonPrincipal} onClick={() => setNuevo((n) => n + 1)}>
          Agregar trabajador
        </button>
      }
    >
      {() => <Contenido nuevo={nuevo} />}
    </PaginaAdmin>
  );
}

type Falta = "" | "irp" | "jefe" | "correo" | "revisar";
type Filtro = { texto: string; empresa: "" | Empresa; falta: Falta; inactivos: boolean };
const FALTA: Record<Exclude<Falta, "">, { texto: string; cumple: (t: Trabajador) => boolean }> = {
  irp: { texto: "sin IRP", cumple: (t) => t.irp == null },
  jefe: { texto: "sin jefe", cumple: (t) => !t.jefe_dni },
  correo: { texto: "sin correo", cumple: (t) => !t.correo },
  revisar: { texto: "por revisar", cumple: (t) => !!t.revisar },
};
const SIN_IRP = -1;
const nombreCorto = (n: string) => nombrePropio(n).split(",").reverse().join(" ").trim();

function Contenido({ nuevo }: { nuevo: number }) {
  const { catalogos } = useCatalogos();
  const [lista, setLista] = useState<Trabajador[] | null>(null);
  const [irps, setIrps] = useState<Irp[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [filtro, setFiltro] = useState<Filtro>({ texto: "", empresa: "", falta: "", inactivos: false });
  // Lo que está abierto en el panel: un DNI, «nuevo», o nada.
  const [abierto, setAbierto] = useState<string | null>(null);
  const ultimoNuevo = useRef(nuevo);

  const cargar = useCallback(async () => {
    try {
      const [t, i] = await Promise.all([leerTrabajadores(), leerIrps()]);
      setLista(t);
      setIrps(i);
    } catch (e) {
      setError((e as Error).message);
    }
  }, []);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    cargar();
  }, [cargar]);
  useEffect(() => {
    if (nuevo !== ultimoNuevo.current) {
      ultimoNuevo.current = nuevo;
      setAbierto("nuevo");
    }
  }, [nuevo]);

  const porDni = useMemo(() => new Map((lista ?? []).map((t) => [t.dni, t])), [lista]);

  if (!lista || !irps || !catalogos) return error ? <Aviso>{error}</Aviso> : <p className="text-ink-3">Cargando…</p>;

  const activos = lista.filter((t) => t.activo);
  const texto = filtro.texto.trim().toLowerCase();
  const visibles = lista.filter(
    (t) =>
      (filtro.inactivos || t.activo) &&
      (!filtro.falta || FALTA[filtro.falta].cumple(t)) &&
      (!filtro.empresa || t.empresa === filtro.empresa) &&
      (!texto || `${t.nombre} ${t.dni} ${t.correo ?? ""} ${t.puesto} ${t.subarea} ${t.codigo ?? ""}`.toLowerCase().includes(texto)),
  );
  const grupos: { irp: Irp | null; gente: Trabajador[] }[] = [
    ...irps.map((i) => ({ irp: i, gente: visibles.filter((t) => t.irp === i.codigo) })),
    { irp: null, gente: visibles.filter((t) => t.irp == null) },
  ].filter((g) => g.gente.length > 0);

  const guardado = (t: Trabajador) => {
    setLista((l) => (l ? [...l.filter((x) => x.dni !== t.dni), t].sort((a, b) => a.nombre.localeCompare(b.nombre, "es")) : l));
    setAbierto(t.dni);
  };
  const cambiarJefeIrp = async (codigo: number, jefe: string | null) => {
    setError(null);
    try {
      const n = await cambiarIrp(codigo, { jefe_dni: jefe });
      setIrps((l) => l && l.map((i) => (i.codigo === codigo ? n : i)));
    } catch (e) {
      setError((e as Error).message);
    }
  };

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap gap-2">
        <Etiqueta tono="neutro">{activos.length} activos</Etiqueta>
        {/* Cada etiqueta filtra: un clic muestra solo a esas personas, otro clic lo quita. */}
        {(Object.keys(FALTA) as Exclude<Falta, "">[]).map((k) => {
          const n = (filtro.inactivos ? lista : activos).filter(FALTA[k].cumple).length;
          const puesto = filtro.falta === k;
          return (
            <button
              key={k}
              type="button"
              aria-pressed={puesto}
              title={puesto ? "Quitar el filtro" : `Ver solo a quienes están ${FALTA[k].texto}`}
              onClick={() => setFiltro({ ...filtro, falta: puesto ? "" : k })}
              className={`rounded-full transition-shadow ${puesto ? "ring-2 ring-primary ring-offset-1" : "hover:ring-1 hover:ring-line"}`}
            >
              <Etiqueta tono={n === 0 ? "ok" : k === "irp" || k === "revisar" ? "aviso" : "neutro"}>
                {n} {FALTA[k].texto}
                {puesto ? " ✕" : ""}
              </Etiqueta>
            </button>
          );
        })}
      </div>

      <div className="flex flex-wrap items-center gap-3 rounded-card border border-control bg-surface p-3">
        <input
          aria-label="Buscar trabajador"
          placeholder="Buscar por nombre, DNI, correo, puesto o subárea"
          className={`${campoSuelto} w-80`}
          value={filtro.texto}
          onChange={(e) => setFiltro({ ...filtro, texto: e.target.value })}
        />
        <select aria-label="Empresa" className={campoSuelto} value={filtro.empresa} onChange={(e) => setFiltro({ ...filtro, empresa: e.target.value as Filtro["empresa"] })}>
          <option value="">Todas las empresas</option>
          <option value="INROPRIN">Trabaja en INROPRIN</option>
          <option value="INROPLAS">Trabaja en INROPLAS</option>
        </select>
        <label className="flex items-center gap-2 text-[13.5px] text-ink-2">
          <input type="checkbox" checked={filtro.inactivos} onChange={(e) => setFiltro({ ...filtro, inactivos: e.target.checked })} />
          Ver cesados
        </label>
      </div>

      {error && <Aviso>{error}</Aviso>}
      {grupos.length === 0 && <p className="text-ink-3">Nadie coincide con el filtro.</p>}

      {/* Índice: saltar a un IRP. */}
      {grupos.length > 1 && (
        <nav aria-label="IRP" className="flex flex-wrap gap-1.5">
          {grupos.map((g) => (
            <a
              key={g.irp?.codigo ?? SIN_IRP}
              href={`#irp-${g.irp?.codigo ?? SIN_IRP}`}
              className="rounded-full border border-line bg-surface px-2.5 py-1 text-[12.5px] font-semibold text-ink-2 hover:bg-surface-2"
            >
              {g.irp ? `${codigoIrp(g.irp.codigo)} · ${g.irp.nombre}` : "Sin IRP"} <span className="tabular-nums text-ink-3">{g.gente.length}</span>
            </a>
          ))}
        </nav>
      )}

      {grupos.map((g) => (
        <TarjetaIrp key={g.irp?.codigo ?? SIN_IRP} irp={g.irp} gente={g.gente} todos={lista} porDni={porDni} onAbrir={setAbierto} onJefe={cambiarJefeIrp} />
      ))}

      {abierto && (
        <Panel
          key={abierto}
          trabajador={abierto === "nuevo" ? null : (porDni.get(abierto) ?? null)}
          todos={lista}
          irps={irps}
          areas={catalogos.areas}
          onGuardado={guardado}
          onCerrar={() => setAbierto(null)}
        />
      )}
    </div>
  );
}

/** Un IRP: quién lo tiene a cargo y, dentro, cada subárea con su jefe y su equipo. */
function TarjetaIrp({
  irp,
  gente,
  todos,
  porDni,
  onAbrir,
  onJefe,
}: {
  irp: Irp | null;
  gente: Trabajador[];
  todos: Trabajador[];
  porDni: Map<string, Trabajador>;
  onAbrir: (dni: string) => void;
  onJefe: (codigo: number, jefe: string | null) => void;
}) {
  const [eligiendo, setEligiendo] = useState(false);
  const jefe = irp?.jefe_dni ? porDni.get(irp.jefe_dni) : null;
  // Quien tiene el IRP a cargo va en el encabezado, no dentro de una subárea:
  // así los que le reportan (p. ej. Kory, Jossepe, Mónica) encabezan cada una al mismo nivel.
  const equipo = gente.filter((t) => !irp?.jefe_dni || t.dni !== irp.jefe_dni);
  const subareas = [...new Set(equipo.map((t) => t.subarea || ""))].sort((a, b) => Number(a === "") - Number(b === "") || a.localeCompare(b, "es"));
  const revisar = gente.filter((t) => t.revisar).length;
  return (
    <section id={`irp-${irp?.codigo ?? SIN_IRP}`} className={`scroll-mt-4 rounded-card border bg-surface ${irp ? "border-control" : "border-warning/60"}`}>
      <header className="flex flex-wrap items-start justify-between gap-3 border-b border-line px-4 py-3">
        <div className="min-w-0">
          <p className="text-[11px] font-bold uppercase tracking-wider text-ink-3">{irp ? codigoIrp(irp.codigo) : "Por ubicar"}</p>
          <h2 className="text-[17px] font-bold text-ink">{irp ? irp.nombre : "Sin IRP"}</h2>
          {/* La Gerencia general no tiene a nadie por encima: no se muestra «A cargo». */}
          {irp?.codigo === 0 ? null : irp ? (
            eligiendo ? (
              <select
                aria-label={`Quién tiene a cargo ${codigoIrp(irp.codigo)}`}
                autoFocus
                className={`${campoSuelto} mt-1 text-[13px]`}
                value={irp.jefe_dni ?? ""}
                onBlur={() => setEligiendo(false)}
                onChange={(e) => {
                  onJefe(irp.codigo, e.target.value || null);
                  setEligiendo(false);
                }}
              >
                <option value="">Sin responsable</option>
                {todos
                  .filter((t) => t.activo)
                  .map((t) => (
                    <option key={t.dni} value={t.dni}>
                      {nombrePropio(t.nombre)}
                    </option>
                  ))}
              </select>
            ) : (
              <p className="text-[13px] text-ink-2">
                A cargo:{" "}
                {jefe ? (
                  <button type="button" onClick={() => onAbrir(jefe.dni)} className="font-bold text-ink hover:underline">
                    {nombreCorto(jefe.nombre)}
                  </button>
                ) : (
                  <b className="text-ink">sin responsable</b>
                )}
                {jefe && jefe.irp !== irp.codigo && <span className="text-ink-3"> (desde {jefe.irp != null ? codigoIrp(jefe.irp) : "otro IRP"})</span>}
                <button type="button" onClick={() => setEligiendo(true)} className="ml-2 text-[12px] font-semibold text-primary-strong underline">
                  cambiar
                </button>
              </p>
            )
          ) : (
            <p className="text-[13px] text-ink-3">Personas sin IRP: ábrelas y elige su IRP y subárea.</p>
          )}
        </div>
        <div className="flex gap-1.5">
          <Etiqueta tono="neutro">{gente.length} personas</Etiqueta>
          {subareas.length > 1 && <Etiqueta tono="neutro">{subareas.length} subáreas</Etiqueta>}
          {revisar > 0 && <Etiqueta tono="aviso">{revisar} por revisar</Etiqueta>}
        </div>
      </header>
      <div className={`grid gap-3 p-3 ${subareas.length > 1 ? "xl:grid-cols-2" : ""}`}>
        {subareas.map((s) => (
          <Subarea key={s} nombre={s} gente={equipo.filter((t) => (t.subarea || "") === s)} porDni={porDni} onAbrir={onAbrir} />
        ))}
      </div>
    </section>
  );
}

function Subarea({ nombre, gente, porDni, onAbrir }: { nombre: string; gente: Trabajador[]; porDni: Map<string, Trabajador>; onAbrir: (dni: string) => void }) {
  const arbol = arbolDelArea(gente);
  const dnis = new Set(gente.map((t) => t.dni));
  const lider = jefeDeSubarea(gente);
  const liderT = lider ? porDni.get(lider) : null;
  return (
    <div className="self-start overflow-hidden rounded-control border border-line">
      <div className="flex items-baseline justify-between gap-2 bg-surface-2 px-3 py-2">
        <h3 className="text-[13.5px] font-bold text-ink">{nombre || "Sin subárea"}</h3>
        <span className="truncate text-[12px] text-ink-3">
          {liderT ? `A cargo: ${nombreCorto(liderT.nombre)} · ` : ""}
          {gente.length}
        </span>
      </div>
      <ul className="divide-y divide-line">
        {arbol.map(({ t, nivel }) => {
          const jefe = t.jefe_dni ? porDni.get(t.jefe_dni) : null;
          // El jefe de fuera de la subárea se nombra; el de dentro se ve por la sangría.
          const jefeFuera = jefe && !dnis.has(jefe.dni);
          return (
            <li key={t.dni}>
              <button
                type="button"
                onClick={() => onAbrir(t.dni)}
                className={`flex w-full items-start gap-2 py-2 pr-3 text-left transition-colors hover:bg-surface-2 ${t.activo ? "" : "opacity-55"}`}
                style={{ paddingLeft: `${12 + Math.min(nivel, 4) * 20}px` }}
              >
                {nivel > 0 && <span aria-hidden className="mt-0.5 text-ink-3">└</span>}
                <span className="min-w-0 flex-1">
                  <span className={`block truncate text-[13.5px] text-ink ${t.dni === lider ? "font-bold" : "font-semibold"}`}>{nombrePropio(t.nombre)}</span>
                  <span className="block truncate text-[12.5px] text-ink-3">
                    {[t.puesto || "Sin puesto", t.correo, jefeFuera ? `jefe: ${nombreCorto(jefe.nombre)}` : null].filter(Boolean).join(" · ")}
                  </span>
                </span>
                <span className="flex shrink-0 flex-wrap justify-end gap-1">
                  {t.empresa && t.empresa_planilla && t.empresa !== t.empresa_planilla && (
                    <Etiqueta tono="neutro" className="!px-2 !py-0.5 !text-[11px]">
                      planilla {t.empresa_planilla}
                    </Etiqueta>
                  )}
                  {!t.activo && (
                    <Etiqueta tono="neutro" className="!px-2 !py-0.5 !text-[11px]">
                      cesado
                    </Etiqueta>
                  )}
                  {t.revisar && (
                    <span title={t.revisar}>
                      <Etiqueta tono="aviso" className="!px-2 !py-0.5 !text-[11px]">
                        revisar
                      </Etiqueta>
                    </span>
                  )}
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

const VACIO: DatosTrabajador = {
  dni: "",
  codigo: null,
  nombre: "",
  empresa_planilla: null,
  empresa: "INROPRIN",
  area_id: null,
  irp: null,
  subarea: "",
  puesto: "",
  sede: "",
  correo: null,
  jefe_dni: null,
  activo: true,
  revisar: "",
};

const CAMPOS: Record<string, string> = {
  dni: "DNI",
  codigo: "Código",
  nombre: "Nombre",
  empresa_planilla: "Planilla",
  empresa: "Trabaja en",
  area_id: "Área (rendiciones)",
  irp: "IRP",
  area_origen: "Área de origen",
  subarea: "Subárea",
  puesto: "Puesto",
  sede: "Sede",
  correo: "Correo",
  jefe_dni: "Jefe",
  activo: "Trabaja actualmente",
  revisar: "Por revisar",
};

/** El panel al costado: ver y editar una persona, o dar de alta a una nueva. */
function Panel({
  trabajador,
  todos,
  irps,
  areas,
  onGuardado,
  onCerrar,
}: {
  trabajador: Trabajador | null;
  todos: Trabajador[];
  irps: Irp[];
  areas: Catalogo[];
  onGuardado: (t: Trabajador) => void;
  onCerrar: () => void;
}) {
  const esNuevo = trabajador == null;
  const [datos, setDatos] = useState<DatosTrabajador>(() => {
    if (!trabajador) return VACIO;
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    const { area_origen, actualizado_por, actualizado_en, ...resto } = trabajador;
    return resto;
  });
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [cambios, setCambios] = useState<CambioTrabajador[] | null>(null);
  const panel = useRef<HTMLElement>(null);

  useEffect(() => {
    panel.current?.focus();
    const tecla = (e: KeyboardEvent) => e.key === "Escape" && onCerrar();
    window.addEventListener("keydown", tecla);
    return () => window.removeEventListener("keydown", tecla);
  }, [onCerrar]);

  useEffect(() => {
    if (!trabajador) return;
    let vigente = true;
    leerCambiosTrabajador(trabajador.dni).then(
      (c) => vigente && setCambios(c),
      () => vigente && setCambios([]),
    );
    return () => {
      vigente = false;
    };
  }, [trabajador]);

  const poner = <K extends keyof DatosTrabajador>(k: K, v: DatosTrabajador[K]) => setDatos((d) => ({ ...d, [k]: v }));

  // Para elegir jefe: activos, sin la propia persona.
  const posiblesJefes = todos
    .filter((t) => (t.activo || t.dni === datos.jefe_dni) && t.dni !== datos.dni)
    .sort((a, b) => a.nombre.localeCompare(b.nombre, "es"));
  const nombrePorDni = new Map(todos.map((t) => [t.dni, nombrePropio(t.nombre)]));
  const nombreArea = new Map(areas.map((a) => [a.id, a.nombre]));

  const guardar = async (extra: Partial<DatosTrabajador> = {}) => {
    setError(null);
    const final = { ...datos, ...extra, dni: datos.dni.trim().toUpperCase(), correo: datos.correo?.trim() || null, codigo: datos.codigo?.trim() || null };
    if (!/^[0-9A-Z]{8,12}$/.test(final.dni)) return setError("El DNI tiene 8 dígitos (o el documento, de 8 a 12 letras y números).");
    if (final.nombre.trim().length < 3) return setError("Falta el nombre (APELLIDOS, NOMBRES).");
    setGuardando(true);
    try {
      if (esNuevo) onGuardado(await crearTrabajador(final));
      else {
        // Solo lo que cambió: la bitácora queda limpia.
        const dif = Object.fromEntries(
          Object.entries(final).filter(([k, v]) => k !== "dni" && v !== (trabajador as Record<string, unknown>)[k]),
        ) as Partial<DatosTrabajador>;
        if (Object.keys(dif).length) {
          const t = await cambiarTrabajador(trabajador.dni, dif);
          onGuardado(t);
          setCambios(await leerCambiosTrabajador(t.dni).catch(() => cambios));
        }
      }
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setGuardando(false);
    }
  };

  const valor = (k: string, v: unknown) => {
    if (v == null || v === "") return "—";
    if (k === "jefe_dni") return nombrePorDni.get(String(v)) ?? String(v);
    if (k === "area_id") return nombreArea.get(Number(v)) ?? String(v);
    if (k === "irp") return codigoIrp(Number(v));
    if (k === "activo") return v ? "sí" : "no";
    return String(v);
  };

  const etiqueta = "mb-1 block text-[12px] font-semibold text-ink-2";
  // Al cuerpo de la página: dentro del contenido animado, «fixed» quedaría
  // pegado al contenido (y fuera de la vista al bajar), no a la pantalla.
  return createPortal(
    <>
      <div className="fixed inset-0 z-30 bg-ink/30" onClick={onCerrar} />
      <aside
        ref={panel}
        tabIndex={-1}
        role="dialog"
        aria-label={esNuevo ? "Nuevo trabajador" : nombrePropio(trabajador.nombre)}
        className="animar-panel fixed inset-y-0 right-0 z-40 flex w-full flex-col border-l border-line bg-surface shadow-card outline-none sm:w-115"
      >
        <header className="flex items-start justify-between gap-3 border-b border-line px-5 py-4">
          <div className="min-w-0">
            <h2 className="truncate text-[17px] font-bold text-ink">{esNuevo ? "Nuevo trabajador" : nombrePropio(trabajador.nombre)}</h2>
            {!esNuevo && (
              <p className="text-[12.5px] text-ink-3">
                DNI {trabajador.dni}
                {trabajador.codigo ? ` · ${trabajador.codigo}` : ""}
                {trabajador.area_origen ? ` · venía como «${trabajador.area_origen}»` : ""}
              </p>
            )}
          </div>
          <button type="button" aria-label="Cerrar" onClick={onCerrar} className="rounded-md p-1 text-ink-3 hover:bg-surface-2">
            <IconoCerrar className="h-5 w-5" />
          </button>
        </header>

        <div className="flex-1 space-y-4 overflow-y-auto px-5 py-4">
          {datos.revisar && (
            <Aviso tono="aviso">
              <span className="block">{datos.revisar}</span>
              {!esNuevo && (
                <button type="button" className="mt-2 text-[13px] font-semibold underline" disabled={guardando} onClick={() => guardar({ revisar: "" })}>
                  Ya lo revisé: quitar el aviso
                </button>
              )}
            </Aviso>
          )}

          <div className="grid grid-cols-2 gap-3">
            {esNuevo && (
              <label className="col-span-2">
                <span className={etiqueta}>DNI</span>
                <input className={campo} inputMode="numeric" value={datos.dni} onChange={(e) => poner("dni", e.target.value)} />
              </label>
            )}
            <label className="col-span-2">
              <span className={etiqueta}>Nombre (APELLIDOS, NOMBRES)</span>
              <input className={campo} value={datos.nombre} onChange={(e) => poner("nombre", e.target.value)} />
            </label>
            <label>
              <span className={etiqueta}>IRP</span>
              <select className={campo} value={datos.irp ?? ""} onChange={(e) => poner("irp", e.target.value === "" ? null : Number(e.target.value))}>
                <option value="">Sin IRP</option>
                {irps
                  .filter((i) => i.activo || i.codigo === datos.irp)
                  .map((i) => (
                    <option key={i.codigo} value={i.codigo}>
                      {codigoIrp(i.codigo)} · {i.nombre}
                    </option>
                  ))}
              </select>
            </label>
            <label>
              <span className={etiqueta}>Subárea</span>
              <input className={campo} list="subareas-del-irp" value={datos.subarea} onChange={(e) => poner("subarea", e.target.value)} />
              <datalist id="subareas-del-irp">
                {[...new Set(todos.filter((t) => t.irp === datos.irp && t.subarea).map((t) => t.subarea))].sort().map((x) => (
                  <option key={x} value={x} />
                ))}
              </datalist>
            </label>
            <label className="col-span-2">
              <span className={etiqueta}>Área en rendiciones</span>
              <select className={campo} value={datos.area_id ?? ""} onChange={(e) => poner("area_id", e.target.value ? Number(e.target.value) : null)}>
                <option value="">Sin área</option>
                {areas
                  .filter((a) => a.activo || a.id === datos.area_id)
                  .map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.nombre}
                    </option>
                  ))}
              </select>
            </label>
            <label className="col-span-2">
              <span className={etiqueta}>Jefe directo</span>
              <select className={campo} value={datos.jefe_dni ?? ""} onChange={(e) => poner("jefe_dni", e.target.value || null)}>
                <option value="">Sin jefe registrado</option>
                {posiblesJefes.map((t) => (
                  <option key={t.dni} value={t.dni}>
                    {nombrePropio(t.nombre)}
                  </option>
                ))}
              </select>
            </label>
            <label className="col-span-2">
              <span className={etiqueta}>Puesto</span>
              <input className={campo} value={datos.puesto} onChange={(e) => poner("puesto", e.target.value)} />
            </label>
            <label className="col-span-2">
              <span className={etiqueta}>Sede</span>
              <input className={campo} value={datos.sede} onChange={(e) => poner("sede", e.target.value)} />
            </label>
            <label className="col-span-2">
              <span className={etiqueta}>Correo de la empresa</span>
              <input className={campo} type="email" value={datos.correo ?? ""} onChange={(e) => poner("correo", e.target.value || null)} placeholder="nombre@inroprin.com" />
            </label>
            <label>
              <span className={etiqueta}>Trabaja en</span>
              <select className={campo} value={datos.empresa ?? ""} onChange={(e) => poner("empresa", (e.target.value || null) as Empresa | null)}>
                <option value="">—</option>
                <option value="INROPRIN">INROPRIN</option>
                <option value="INROPLAS">INROPLAS</option>
              </select>
            </label>
            <label>
              <span className={etiqueta}>Planilla</span>
              <select className={campo} value={datos.empresa_planilla ?? ""} onChange={(e) => poner("empresa_planilla", (e.target.value || null) as Empresa | null)}>
                <option value="">—</option>
                <option value="INROPRIN">INROPRIN</option>
                <option value="INROPLAS">INROPLAS</option>
              </select>
            </label>
            <label>
              <span className={etiqueta}>Código de planilla</span>
              <input className={campo} value={datos.codigo ?? ""} onChange={(e) => poner("codigo", e.target.value.toUpperCase() || null)} />
            </label>
            <label>
              <span className={etiqueta}>Situación</span>
              <select className={campo} value={datos.activo ? "activo" : "cesado"} onChange={(e) => poner("activo", e.target.value === "activo")}>
                <option value="activo">Trabaja actualmente</option>
                <option value="cesado">Cesado (ya no trabaja)</option>
              </select>
            </label>
            <label className="col-span-2">
              <span className={etiqueta}>Por revisar (vacío = en orden)</span>
              <textarea className={`${campo} min-h-16`} value={datos.revisar} maxLength={500} onChange={(e) => poner("revisar", e.target.value)} />
            </label>
          </div>

          {error && <Aviso>{error}</Aviso>}

          {!esNuevo && (
            <section>
              <h3 className="mb-2 text-[12px] font-bold uppercase tracking-wider text-ink-3">Historial de cambios</h3>
              {!cambios ? (
                <p className="text-[13px] text-ink-3">Cargando…</p>
              ) : cambios.length === 0 ? (
                <p className="text-[13px] text-ink-3">Sin cambios registrados.</p>
              ) : (
                <ol className="space-y-2">
                  {cambios.map((c) => (
                    <li key={c.id} className="rounded-control border border-line px-3 py-2 text-[12.5px]">
                      <p className="font-semibold text-ink-2">
                        {new Date(c.cuando).toLocaleString("es-PE", { dateStyle: "medium", timeStyle: "short", timeZone: "America/Lima" })} · {c.quien}
                        {c.suplantado_por ? ` (hecho por ${c.suplantado_por})` : ""}
                      </p>
                      <ul className="mt-1 text-ink-3">
                        {Object.entries(c.cambios).map(([k, v]) => (
                          <li key={k}>
                            <span className="font-semibold text-ink-2">{CAMPOS[k] ?? k}:</span> {valor(k, v.antes)} → {valor(k, v.despues)}
                          </li>
                        ))}
                      </ul>
                    </li>
                  ))}
                </ol>
              )}
            </section>
          )}
        </div>

        <footer className="flex justify-end gap-2 border-t border-line px-5 py-3">
          <button type="button" className={botonSecundario} onClick={onCerrar}>
            Cerrar
          </button>
          <button type="button" className={botonPrincipal} disabled={guardando} onClick={() => guardar()}>
            {guardando ? "Guardando…" : esNuevo ? "Dar de alta" : "Guardar cambios"}
          </button>
        </footer>
      </aside>
    </>,
    document.body,
  );
}
