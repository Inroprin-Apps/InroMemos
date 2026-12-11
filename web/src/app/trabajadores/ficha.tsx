"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type { Catalogo } from "@/shared/tipos";
import {
  cambiarTrabajador,
  codigoIrp,
  crearTrabajador,
  leerCambiosTrabajador,
  nombrePropio,
  type CambioTrabajador,
  type DatosTrabajador,
  type Empresa,
  type Irp,
  type Trabajador,
} from "@/modules/trabajadores/infrastructure/trabajadores";
import { IconoCerrar } from "@/shared/ui/iconos";
import { Aviso, botonPrincipal, botonSecundario, campo } from "@/shared/ui/piezas";

// La ficha de un trabajador (o uno nuevo): sus datos, su área y su jefe.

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
export function Panel({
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
              <input
                className={campo}
                type="email"
                value={datos.correo ?? ""}
                onChange={(e) => poner("correo", e.target.value || null)}
                placeholder="nombre@inroprin.com"
              />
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
              <select
                className={campo}
                value={datos.empresa_planilla ?? ""}
                onChange={(e) => poner("empresa_planilla", (e.target.value || null) as Empresa | null)}
              >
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
