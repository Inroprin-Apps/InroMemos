"use client";

import { useCallback, useEffect, useState } from "react";
import { ordenAreas, recargarContexto, useContextoMemos } from "@/modules/memos/infrastructure/memos";
import {
  guardarSemilla,
  guardarUnidad,
  leerConfiguracion,
  leerPermisosTipo,
  type Correlativo,
  type PermisoTipo,
  type UsuarioMemo,
} from "@/modules/memos/infrastructure/memos-admin";
import type { Persona } from "@/shared/auth/sesion";
import { PaginaAdmin } from "../../administracion";
import { Aviso } from "@/shared/ui/piezas";
import { Tarjeta } from "../piezas-memo";
import { ConexionInroPay, DatosInroconta, ErroresApp, SaludSistema } from "./conexiones";
import { FilaUnidad, Personas, Revision } from "./personas";
import { CortePago, EnvioDirecto, Funciones } from "./reglas";

export function ConfiguracionMemos() {
  return (
    <PaginaAdmin
      activo="memos-config"
      titulo="Áreas y permisos de memos"
      descripcion="Quién aprueba en cada área, quién emite, qué tipos envía directo, quién ve KPIs o memos de otras áreas, y desde qué número sigue cada serie."
    >
      {(persona) => <Contenido persona={persona} />}
    </PaginaAdmin>
  );
}

const anioLima = () => Number(new Date().toLocaleDateString("en-CA", { timeZone: "America/Lima" }).slice(0, 4));

function Contenido({ persona }: { persona: Persona }) {
  const { contexto, error } = useContextoMemos(persona.correo);
  const [config, setConfig] = useState<{ usuarios: UsuarioMemo[]; correlativos: Correlativo[]; permisos: PermisoTipo[] } | null>(null);
  const [falla, setFalla] = useState<string | null>(null);
  const [hecho, setHecho] = useState<string | null>(null);

  const recargar = useCallback(() => {
    Promise.all([leerConfiguracion(), leerPermisosTipo()]).then(
      ([c, permisos]) => setConfig({ ...c, permisos }),
      (e: Error) => setFalla(e.message),
    );
  }, []);
  useEffect(recargar, [recargar]);

  const hacer = async (f: () => Promise<unknown>, ok: string) => {
    setFalla(null);
    setHecho(null);
    try {
      await f();
      setHecho(ok);
      recargar();
      recargarContexto(persona.correo);
    } catch (e) {
      setFalla((e as Error).message);
    }
  };

  if (error) return <Aviso>{error}</Aviso>;
  if (!contexto || !config) return <p className="text-ink-3">Abriendo…</p>;

  const unidades = [...contexto.catalogos.unidades].sort(ordenAreas);
  const anio = anioLima();

  return (
    <div className="space-y-4">
      {falla && <Aviso>{falla}</Aviso>}
      {hecho && <Aviso tono="info">{hecho}</Aviso>}

      <Revision contexto={contexto} usuarios={config.usuarios} permisos={config.permisos} />

      <CortePago contexto={contexto} hacer={hacer} />

      <Funciones contexto={contexto} hacer={hacer} />

      <Tarjeta
        titulo="Áreas emisoras"
        nota={`Una por IRP, cada una con su serie: empresa + área + año. El jefe se toma del IRP si no pones otro. Semilla = último número ya emitido en ${anio}.`}
      >
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-[13.5px]">
            <thead>
              <tr className="border-b border-control text-left text-[11px] font-semibold uppercase tracking-[0.05em] text-ink-3">
                <th className="py-2.5 pr-3 font-semibold">Área</th>
                <th className="py-2.5 pr-3 font-semibold">Aprobación</th>
                <th className="py-2.5 pr-3 font-semibold">Jefe que aprueba</th>
                <th className="py-2.5 pr-3 font-semibold">Suplente</th>
                <th className="py-2.5 font-semibold">Último N° {anio}</th>
              </tr>
            </thead>
            <tbody>
              {unidades.map((u) => (
                <FilaUnidad
                  key={u.id}
                  u={u}
                  ultimo={config.correlativos.find((c) => c.unidad_id === u.id && c.anio === anio)?.ultimo ?? 0}
                  onUnidad={(c) => hacer(() => guardarUnidad(u.id, c), `${u.nombre}: guardado.`)}
                  onSemilla={(n) => hacer(() => guardarSemilla(u.id, anio, n), `${u.nombre}: el siguiente memo será el ${String(n + 1).padStart(3, "0")}.`)}
                />
              ))}
            </tbody>
          </table>
        </div>
      </Tarjeta>

      <Personas usuarios={config.usuarios} unidades={unidades} hacer={hacer} />
      <EnvioDirecto
        permisos={config.permisos}
        usuarios={config.usuarios}
        unidades={unidades}
        tipos={contexto.catalogos.tipos}
        yo={persona.correo}
        hacer={hacer}
      />
      <DatosInroconta />
      <ConexionInroPay />
      <SaludSistema />
      <ErroresApp />
    </div>
  );
}
