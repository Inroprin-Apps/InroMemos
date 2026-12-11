"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useCatalogos } from "@/modules/rendiciones/application/catalogos";
import { cambiarIrp, codigoIrp, leerIrps, leerTrabajadores, type Empresa, type Irp, type Trabajador } from "@/modules/trabajadores/infrastructure/trabajadores";
import { PaginaAdmin } from "../administracion";
import { Aviso, Etiqueta, botonPrincipal, campoSuelto } from "@/shared/ui/piezas";
import { SIN_IRP, TarjetaIrp } from "./areas";
import { Panel } from "./ficha";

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
        <select
          aria-label="Empresa"
          className={campoSuelto}
          value={filtro.empresa}
          onChange={(e) => setFiltro({ ...filtro, empresa: e.target.value as Filtro["empresa"] })}
        >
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
