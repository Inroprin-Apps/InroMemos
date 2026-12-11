"use client";

import { useState } from "react";
import { nombreArea, type Contexto, type Unidad } from "@/modules/memos/infrastructure/memos";
import { agregarUsuario, guardarUsuario, ponerEnUnidad, sacarDeUnidad, type PermisoTipo, type UsuarioMemo } from "@/modules/memos/infrastructure/memos-admin";
import { revisarConfiguracion } from "@/modules/memos/application/revision-config";
import { Interruptor } from "../../administracion";
import { botonPrincipal, campoSuelto } from "@/shared/ui/piezas";
import { Tarjeta } from "../piezas-memo";

// Quién usa los memos: las unidades (aprobación y jefes), las personas con sus funciones y la revisión de lo que falta configurar.

export function FilaUnidad({
  u,
  ultimo,
  onUnidad,
  onSemilla,
}: {
  u: Unidad;
  ultimo: number;
  onUnidad: (c: { requiere_aprobacion?: boolean; jefe_correo?: string | null; suplente_correo?: string | null }) => void;
  onSemilla: (n: number) => void;
}) {
  const [jefe, setJefe] = useState(u.jefe_correo ?? "");
  const [suplente, setSuplente] = useState(u.suplente_correo ?? "");
  const [semilla, setSemilla] = useState(String(ultimo));
  const correo = (s: string) => s.trim().toLowerCase() || null;
  return (
    <tr className={`border-b border-line align-middle last:border-0 ${u.activo ? "" : "opacity-60"}`}>
      <td className="py-2.5 pr-3">
        <b className="font-semibold text-ink">{nombreArea(u)}</b>
        <span className="block text-[11.5px] text-ink-3">
          {u.empresa?.nombre} · serie {u.codigo}
          {u.activo ? "" : " · inactiva"}
        </span>
      </td>
      <td className="py-2.5 pr-3">
        <span className="flex items-center gap-2">
          <Interruptor activo={u.requiere_aprobacion} etiqueta={`${u.nombre} exige aprobación`} onCambiar={(v) => onUnidad({ requiere_aprobacion: v })} />
          <span className="text-[12.5px] text-ink-2">{u.requiere_aprobacion ? "La exige" : "No"}</span>
        </span>
      </td>
      <td className="py-2.5 pr-3">
        <input
          className={`w-52 text-[13px] ${campoSuelto}`}
          type="email"
          value={jefe}
          placeholder="Jefe del IRP"
          onChange={(e) => setJefe(e.target.value)}
          onBlur={() => correo(jefe) !== u.jefe_correo && onUnidad({ jefe_correo: correo(jefe) })}
        />
      </td>
      <td className="py-2.5 pr-3">
        <input
          className={`w-52 text-[13px] ${campoSuelto}`}
          type="email"
          value={suplente}
          placeholder="suplente@inroprin.com"
          onChange={(e) => setSuplente(e.target.value)}
          onBlur={() => correo(suplente) !== u.suplente_correo && onUnidad({ suplente_correo: correo(suplente) })}
        />
      </td>
      <td className="py-2.5">
        <input
          className={`w-20 text-right text-[13px] tabular-nums ${campoSuelto}`}
          inputMode="numeric"
          value={semilla}
          onChange={(e) => setSemilla(e.target.value.replace(/\D/g, ""))}
          onBlur={() => Number(semilla) !== ultimo && onSemilla(Number(semilla))}
        />
      </td>
    </tr>
  );
}

export function Personas({
  usuarios,
  unidades,
  hacer,
}: {
  usuarios: UsuarioMemo[];
  unidades: Unidad[];
  hacer: (f: () => Promise<unknown>, ok: string) => void;
}) {
  const [nuevo, setNuevo] = useState("");
  const nombre = (id: number) => {
    const u = unidades.find((x) => x.id === id);
    return u ? `${u.empresa?.codigo ?? ""} · ${u.nombre}` : String(id);
  };
  return (
    <Tarjeta titulo="Personas" nota="Por correo: se puede configurar antes de que la persona entre por primera vez">
      <form
        className="mb-3.5 flex flex-wrap gap-2.5"
        onSubmit={(e) => {
          e.preventDefault();
          const c = nuevo.trim().toLowerCase();
          if (!c) return;
          hacer(() => agregarUsuario(c), `${c}: agregado. Ahora elige sus áreas.`);
          setNuevo("");
        }}
      >
        <input
          className={`min-w-60 flex-1 ${campoSuelto}`}
          type="email"
          value={nuevo}
          onChange={(e) => setNuevo(e.target.value)}
          placeholder="nombre@inroprin.com"
        />
        <button type="submit" className={`text-[13px] ${botonPrincipal}`}>
          Agregar persona
        </button>
      </form>
      {usuarios.length === 0 ? (
        <p className="text-[13px] text-ink-3">Nadie todavía. Agrega a quienes emiten memos.</p>
      ) : (
        <ul className="divide-y divide-line">
          {usuarios.map((u) => (
            <li key={u.correo} className="flex flex-wrap items-center gap-x-4 gap-y-2 py-3">
              <span className="min-w-56 font-semibold text-ink">{u.correo}</span>
              <span className="flex flex-1 flex-wrap items-center gap-1.5">
                {u.unidades.map((id) => (
                  <span
                    key={id}
                    className="inline-flex items-center gap-1 rounded-full bg-primary-soft px-2.5 py-1 text-[12px] font-semibold text-primary-strong"
                  >
                    {nombre(id)}
                    <button
                      type="button"
                      aria-label={`Sacar de ${nombre(id)}`}
                      className="ml-0.5 text-primary-strong hover:text-ink"
                      onClick={() => hacer(() => sacarDeUnidad(u.correo, id), `${u.correo}: ya no emite en ${nombre(id)}.`)}
                    >
                      ×
                    </button>
                  </span>
                ))}
                <select
                  aria-label={`Agregar área a ${u.correo}`}
                  className={`text-[12.5px] ${campoSuelto}`}
                  value=""
                  onChange={(e) => {
                    const id = Number(e.target.value);
                    if (id) hacer(() => ponerEnUnidad(u.correo, id), `${u.correo}: emite en ${nombre(id)}.`);
                  }}
                >
                  <option value="">+ Área donde emite</option>
                  {unidades
                    .filter((x) => !u.unidades.includes(x.id))
                    .map((x) => (
                      <option key={x.id} value={x.id}>
                        {x.empresa?.codigo} · {x.nombre}
                      </option>
                    ))}
                </select>
              </span>
              <span className="flex items-center gap-2 text-[12.5px] text-ink-2">
                <Interruptor
                  activo={u.ver_kpis}
                  etiqueta={`${u.correo} ve KPIs`}
                  onCambiar={(v) => hacer(() => guardarUsuario(u.correo, { ver_kpis: v }), "Guardado.")}
                />
                KPIs
              </span>
              <span className="flex items-center gap-2 text-[12.5px] text-ink-2">
                <Interruptor
                  activo={u.verifica_cuentas}
                  etiqueta={`${u.correo} verifica cuentas bancarias`}
                  onCambiar={(v) => hacer(() => guardarUsuario(u.correo, { verifica_cuentas: v }), "Guardado.")}
                />
                Verifica cuentas
              </span>
              <span className="flex items-center gap-2 text-[12.5px] text-ink-2">
                <Interruptor
                  activo={u.registra_pagos}
                  etiqueta={`${u.correo} registra pagos (Tesorería)`}
                  onCambiar={(v) => hacer(() => guardarUsuario(u.correo, { registra_pagos: v }), "Guardado.")}
                />
                Tesorería
              </span>
              <span className="flex items-center gap-2 text-[12.5px] text-ink-2">
                <Interruptor
                  activo={u.interarea_todas}
                  etiqueta={`${u.correo} ve memos de todas las áreas`}
                  onCambiar={(v) => hacer(() => guardarUsuario(u.correo, { interarea_todas: v }), "Guardado.")}
                />
                Interárea
              </span>
            </li>
          ))}
        </ul>
      )}
    </Tarjeta>
  );
}

/** Lo que está mal o a medias, antes de que un memo se trabe por eso. */
export function Revision({ contexto, usuarios, permisos }: { contexto: Contexto; usuarios: UsuarioMemo[]; permisos: PermisoTipo[] }) {
  const hoy = new Date().toLocaleDateString("en-CA", { timeZone: "America/Lima" });
  const hallazgos = revisarConfiguracion(contexto.catalogos, usuarios, permisos, hoy);
  if (hallazgos.length === 0) {
    return (
      <p className="flex items-center gap-2 rounded-card border border-line bg-surface px-4 py-3 text-[13.5px] text-ink-2">
        <span aria-hidden="true" className="h-2 w-2 shrink-0 rounded-full bg-success" />
        <b className="font-semibold text-ink">Configuración en orden.</b> Todas las áreas tienen quién apruebe y quién emita, y hay quien registre pagos.
      </p>
    );
  }
  const punto = { peligro: "bg-danger", aviso: "bg-warning-strong", info: "bg-primary" };
  const graves = hallazgos.filter((x) => x.tono === "peligro").length;
  return (
    <Tarjeta
      titulo="Revisión de la configuración"
      nota={graves ? `${graves === 1 ? "1 cosa traba" : `${graves} cosas traban`} memos: atiéndelas primero` : "Nada traba memos; son mejoras"}
    >
      <ul className="divide-y divide-line">
        {hallazgos.map((x) => (
          <li key={x.clave} className="flex gap-3 py-2.5 first:pt-0 last:pb-0">
            <span aria-hidden="true" className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${punto[x.tono]}`} />
            <div className="min-w-0">
              <p className="text-[13.5px] font-semibold text-ink">
                {x.texto}
                <span className="sr-only"> ({x.tono === "peligro" ? "urgente" : x.tono === "aviso" ? "importante" : "sugerencia"})</span>
              </p>
              {x.detalle && <p className="mt-0.5 text-[13px] text-ink-2">{x.detalle}</p>}
            </div>
          </li>
        ))}
      </ul>
    </Tarjeta>
  );
}
