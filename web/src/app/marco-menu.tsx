"use client";

import Image from "next/image";
import Link from "next/link";
import { type ReactNode } from "react";
import { ruta } from "@/shared/config/base";
import { usePendientes } from "@/modules/rendiciones/infrastructure/cola";
import { cuentas } from "@/modules/rendiciones/domain/cuentas";
import { espera, useContextoMemos } from "@/modules/memos/infrastructure/memos";
import { useMemos } from "@/modules/memos/infrastructure/memos-almacen";
import { EN_CURSO, tituloRendicion, useRendiciones } from "@/modules/rendiciones/application/rendiciones";
import { useSolicitudes } from "@/modules/memos/infrastructure/solicitudes";
import { type Persona } from "@/shared/auth/sesion";
import { Campana } from "./campana";
import {
  IconoAjustes,
  IconoBandeja,
  IconoCheck,
  IconoCaja,
  IconoDerecha,
  IconoEnviar,
  IconoInicio,
  IconoIzquierda,
  IconoLista,
  IconoMas,
  IconoMemo,
  IconoReloj,
  IconoNube,
  IconoPago,
  IconoOrganigrama,
  IconoPersonas,
  IconoReportes,
  IconoSubir,
} from "@/shared/ui/iconos";
import { BotonSalir, Marca } from "./marco-cuenta";
import { type Activo, type Modulo, usePestanaPanel } from "./marco-estado";

// El menú: qué ve cada quien, la barra lateral (en computadora), y la cabecera y la barra de abajo (en teléfono).

type Item = {
  clave: Activo;
  texto: string;
  href: string;
  Icono: (p: { className?: string }) => ReactNode;
  /** Lleva a una pestaña del panel de memos. */
  pestana?: string;
};

/** Lo que un ítem del menú abre en vez de navegar. */
type Accion = "nueva" | "solicitar-memo" | "solicitar-viaticos";

// Administración de cada módulo, y la que comparten (personas, catálogos, Drive).
const ADMIN_MEMOS: Item[] = [{ clave: "memos-config", texto: "Áreas y permisos", href: "/memos/configuracion/", Icono: IconoAjustes }];

const ADMIN_RENDICIONES: Item[] = [
  { clave: "bandeja", texto: "Bandeja de revisión", href: "/bandeja/", Icono: IconoBandeja },
  { clave: "cajas", texto: "Cajas chicas", href: "/cajas/", Icono: IconoCaja },
  { clave: "reportes", texto: "Reportes", href: "/reportes/", Icono: IconoReportes },
];

const TRABAJADORES: Item = { clave: "trabajadores", texto: "Trabajadores", href: "/trabajadores/", Icono: IconoOrganigrama };

const ADMIN_GENERAL: Item[] = [
  TRABAJADORES,
  { clave: "personas", texto: "Cuentas de acceso", href: "/personas/", Icono: IconoPersonas },
  { clave: "catalogos", texto: "Catálogos", href: "/catalogos/", Icono: IconoLista },
  { clave: "drive", texto: "Drive", href: "/drive/", Icono: IconoNube },
];

// Ítem del menú: 13.5px, 600, esquina de botón grande; activo en azul suave.
const enlace = (activo: boolean) =>
  `flex min-h-10 items-center gap-2.5 rounded-button-lg px-2.5 text-[13.5px] font-semibold transition-colors duration-150 ${
    activo ? "bg-primary-soft text-primary-strong" : "text-ink-2 hover:bg-surface-2 hover:text-ink"
  }`;

export const grupo = "mb-1 px-2.5 text-[11px] font-bold uppercase tracking-[0.07em] text-ink-3";

/** Contador del menú: discreto (gris); lo que espera de ti se nota por el número. */
function Insignia({ n }: { n: number }) {
  if (!n) return null;
  return <span className="ml-auto rounded-full bg-surface-3 px-1.75 py-px text-[11px] font-bold tabular-nums text-ink-2">{n}</span>;
}

/** Cuántos memos esperan algo de quien está dentro (aprobar, dar cargo, corregir). */
function useMemosPorAtender(persona: Persona): number {
  const { memos } = useMemos();
  const { contexto } = useContextoMemos(persona.correo);
  return (memos ?? []).filter((m) => espera(m, persona, contexto?.permisos ?? null)).length;
}

/** Los KPIs son para las jefaturas (y administración, o quien tenga el permiso). */
export function veKpis(persona: Persona, permisos: { aprueba: number[]; verKpis: boolean } | null | undefined): boolean {
  return persona.es_administracion || Boolean(permisos?.verKpis) || (permisos?.aprueba.length ?? 0) > 0;
}

/** Lo que hay en cada módulo para esta persona, en orden. */
function useMenu(persona: Persona, modulo: Modulo) {
  const { contexto } = useContextoMemos(persona.correo);
  const permisos = contexto?.permisos;
  const { rendiciones } = useRendiciones();
  const porAtender = useMemosPorAtender(persona);
  const porRevisar = (rendiciones ?? []).filter((r) => r.estado === "enviada").length;
  const observadas = (rendiciones ?? []).filter((r) => r.responsable_id === persona.id && r.estado === "observada").length;
  const { solicitudes } = useSolicitudes();
  // Las que esperan a mis áreas (si emito o soy jefatura): no las mías.
  const solicitudesPendientes = (solicitudes ?? []).filter((s) => s.estado === "pendiente" && s.solicitante_id !== persona.id).length;
  const emite = persona.es_administracion || (permisos?.emite.length ?? 0) > 0;
  const solicitarMemo = Boolean(contexto?.catalogos.parametros.solicitar_memo);
  const { memos } = useMemos();
  const lista = memos ?? [];
  // Los contadores del menú, como en el diseño de Franco: lo que espera de ti.
  const porAprobar = lista.filter((m) => espera(m, persona, permisos ?? null) === "aprobar").length;
  const porCargo = lista.filter((m) => espera(m, persona, permisos ?? null) === "cargo").length;

  const items: (Item & { n?: number; accion?: Accion })[] =
    modulo === "memos"
      ? [
          { clave: "memos", texto: "Panel de memos", href: "/memos/", Icono: IconoMemo, n: porAtender },
          // Emite quien está en un área; los demás se lo piden al área.
          ...(emite ? [{ clave: "emitir", texto: "Emitir memo", href: "/memos/emitir/", Icono: IconoMas }] : []),
          { clave: "memos", pestana: "pendiente", texto: "Por aprobar", href: "/memos/?ver=pendiente", Icono: IconoCheck, n: porAprobar },
          { clave: "memos", pestana: "sin-cargo", texto: "Cargos pendientes", href: "/memos/?ver=sin-cargo", Icono: IconoReloj, n: porCargo },
          ...(permisos?.registraPagos || persona.es_administracion || emite
            ? [{ clave: "memos", pestana: "por-pagar", texto: "Seguimiento de pagos", href: "/memos/?ver=por-pagar", Icono: IconoPago }]
            : []),
          ...(solicitarMemo
            ? [{ clave: "solicitar", texto: "Solicitar memo", href: "/memos/solicitudes/", Icono: IconoEnviar, accion: "solicitar-memo" as const }]
            : []),
          ...(solicitarMemo || emite || (solicitudes ?? []).length > 0
            ? [{ clave: "solicitudes", texto: "Solicitudes", href: "/memos/solicitudes/", Icono: IconoBandeja, n: solicitudesPendientes }]
            : []),
          ...(veKpis(persona, permisos) ? [{ clave: "kpis", texto: "Métricas y KPIs", href: "/memos/kpis/", Icono: IconoReportes }] : []),
          ...(persona.es_administracion || permisos?.verificaCuentas
            ? [{ clave: "cuentas", texto: "Cuentas por verificar", href: "/memos/cuentas/", Icono: IconoAjustes }]
            : []),
        ]
      : [
          { clave: "inicio", texto: "Mis rendiciones", href: "/", Icono: IconoInicio, n: observadas },
          { clave: "nueva", texto: "Nueva rendición", href: "/", Icono: IconoMas, accion: "nueva" as const },
          { clave: "solicitar-viaticos", texto: "Solicitar viáticos", href: "/memos/solicitudes/", Icono: IconoEnviar, accion: "solicitar-viaticos" as const },
        ];
  const admin = persona.es_administracion ? (modulo === "memos" ? ADMIN_MEMOS : ADMIN_RENDICIONES) : [];
  return {
    items,
    admin,
    general: persona.es_administracion ? ADMIN_GENERAL : persona.gestiona_personal ? [TRABAJADORES] : [],
    porAtender,
    porRevisar,
    observadas,
    emite,
    solicitarMemo,
  };
}

/** Memorandums | Rendiciones: el interruptor de módulo, arriba de la barra. */
function SelectorModulo({ modulo, porAtender, porRevisar }: { modulo: Modulo; porAtender: number; porRevisar: number }) {
  const opcion = (m: Modulo, href: string, texto: string, n: number) => (
    <Link
      href={href}
      aria-current={modulo === m ? "page" : undefined}
      className={`flex flex-1 items-center justify-center gap-1.5 rounded-segment px-2 py-1.75 text-[12.5px] font-bold transition-colors duration-150 ${
        modulo === m ? "bg-ink text-on-fill" : "text-ink-2 hover:bg-surface-2 hover:text-ink"
      }`}
    >
      {texto}
      {n > 0 && <span className={`rounded-full px-1.5 text-[10.5px] tabular-nums ${modulo === m ? "bg-on-fill/20" : "bg-surface-3 text-ink-2"}`}>{n}</span>}
    </Link>
  );
  return (
    <div role="navigation" aria-label="Módulo" className="flex rounded-control border border-control bg-surface p-0.75">
      {opcion("memos", "/memos/", "Memorandums", porAtender)}
      {opcion("rendiciones", "/", "Rendiciones", porRevisar)}
    </div>
  );
}

export function BarraLateral({
  persona,
  activo,
  modulo,
  contraida,
  onAlternar,
  onNueva,
  onCola,
  onSolicitar,
}: {
  persona: Persona;
  activo?: Activo;
  modulo: Modulo;
  contraida: boolean;
  onAlternar?: () => void;
  onNueva: () => void;
  onCola: () => void;
  onSolicitar: (origen: Modulo) => void;
}) {
  const { rendiciones } = useRendiciones();
  const enCola = usePendientes().length;
  const empresas = (useContextoMemos(persona.correo).contexto?.catalogos.empresas ?? []).filter((e) => e.activo).length;
  const mias = (rendiciones ?? []).filter((r) => r.responsable_id === persona.id && (EN_CURSO as readonly string[]).includes(r.estado));
  const { items, admin, general, porAtender, porRevisar } = useMenu(persona, modulo);
  const pestana = usePestanaPanel();
  const PESTANAS_MENU = ["pendiente", "sin-cargo", "por-pagar"];
  const marcado = (it: Item) =>
    it.pestana ? activo === "memos" && pestana === it.pestana : activo === it.clave && !(it.clave === "memos" && pestana && PESTANAS_MENU.includes(pestana));
  // Ya en el panel: cambia de pestaña sin recargar.
  const alPestana = (it: Item) => () => {
    if (it.pestana && activo === "memos") window.dispatchEvent(new CustomEvent("inromemos:pestana", { detail: it.pestana }));
  };
  const accionar = (a: Accion) => (a === "nueva" ? onNueva() : onSolicitar(a === "solicitar-memo" ? "memos" : "rendiciones"));
  const aIcono = (it: Item & { accion?: Accion }) =>
    it.accion ? (
      <button
        key={it.clave}
        type="button"
        onClick={() => accionar(it.accion!)}
        aria-label={it.texto}
        title={it.texto}
        className={`${enlace(false)} h-11 w-11 justify-center px-0`}
      >
        <it.Icono />
      </button>
    ) : (
      <Link
        key={it.href}
        href={it.href}
        onClick={alPestana(it)}
        aria-label={it.texto}
        title={it.texto}
        className={`${enlace(marcado(it))} h-11 w-11 justify-center px-0`}
      >
        <it.Icono />
      </Link>
    );

  if (contraida) {
    return (
      <nav
        aria-label="Navegación principal"
        className="sticky top-0 hidden h-dvh w-16 shrink-0 flex-col items-center gap-2 border-r border-line bg-surface py-4 md:flex"
      >
        <Link href="/" aria-label="INROMEMOS, inicio" className="mb-2">
          <Image src={ruta("inroprin-marca.svg")} alt="" width={28} height={28} />
        </Link>
        <Link
          href={modulo === "memos" ? "/" : "/memos/"}
          title={modulo === "memos" ? "Ir a Rendiciones" : "Ir a Memorandums"}
          className="mb-1 rounded-segment bg-ink px-1.5 py-1 text-[10px] font-bold text-on-fill"
        >
          {modulo === "memos" ? "MEMOS" : "REND."}
        </Link>
        {items.map(aIcono)}
        {[...admin, ...general].map(aIcono)}
        {onAlternar && (
          <button
            type="button"
            onClick={onAlternar}
            aria-label="Expandir la barra"
            title="Expandir la barra"
            className="mt-auto flex h-11 w-11 items-center justify-center rounded-control text-ink-2 hover:bg-surface-2"
          >
            <IconoDerecha />
          </button>
        )}
      </nav>
    );
  }

  return (
    <nav
      aria-label="Navegación principal"
      className="no-scrollbar sticky top-0 hidden h-dvh w-63 shrink-0 flex-col gap-4.5 overflow-y-auto border-r border-line bg-surface px-4 pb-4.5 pt-5.5 md:flex"
    >
      {/* Como INROCONTA: el ícono, el nombre y una línea de qué es (con lo del encabezado de Franco). */}
      <Link href="/" className="flex items-center gap-2.5 text-ink no-underline">
        <Image src={ruta("inroprin-marca.svg")} alt="" width={36} height={36} className="flex-none" />
        <span className="min-w-0">
          <Marca />
          <span className="block text-xs text-ink-3">
            {modulo === "memos" ? `Memorandums${empresas ? ` · ${empresas} empresas` : " · Grupo INROPRIN"}` : "Rendiciones de caja y viáticos"}
          </span>
        </span>
      </Link>

      <SelectorModulo modulo={modulo} porAtender={porAtender} porRevisar={persona.es_administracion ? porRevisar : 0} />

      <div key={modulo} className="animar-entrada flex flex-col gap-0.5">
        <p className={grupo}>{modulo === "memos" ? "Memorandums" : "Rendiciones"}</p>
        {items.map((it) =>
          it.accion ? (
            <button key={it.clave} type="button" onClick={() => accionar(it.accion!)} className={enlace(false)}>
              <it.Icono className="h-4.25 w-4.25" />
              {it.texto}
            </button>
          ) : (
            <Link key={it.href} href={it.href} onClick={alPestana(it)} className={enlace(marcado(it))}>
              <it.Icono className="h-4.25 w-4.25" />
              {it.texto}
              <Insignia n={it.n ?? 0} />
            </Link>
          ),
        )}
      </div>

      {modulo === "rendiciones" && mias.length > 0 && (
        <div className="animar-entrada flex flex-col gap-1">
          <p className={grupo}>En curso</p>
          {mias.map((r) => {
            const c = cuentas(r.comprobantes, r.monto, r.no_sustentan ?? []);
            const observada = r.estado === "observada";
            return (
              <Link
                key={r.id}
                href={`/rendicion/?id=${r.id}`}
                className={`flex flex-col gap-1.5 rounded-control px-2.5 py-2 text-[13px] transition-colors duration-150 ${
                  activo === r.id ? "bg-primary-soft font-semibold text-primary-strong" : "font-medium text-ink-2 hover:bg-surface-2"
                }`}
              >
                <span className="flex justify-between gap-2">
                  <span className="truncate">{tituloRendicion(r)}</span>
                  <span
                    className={`shrink-0 text-xs ${observada ? "font-bold text-danger-strong" : r.estado === "enviada" ? "text-warning-strong" : "text-ink-3"}`}
                  >
                    {observada ? "Observada" : r.estado === "enviada" ? "Enviada" : `${c.consumo ?? 0} %`}
                  </span>
                </span>
                <span className="h-1 overflow-hidden rounded-full bg-line">
                  <span
                    className={`block h-full transition-[width] duration-300 ${observada ? "bg-danger" : "bg-primary"}`}
                    style={{ width: `${Math.min(c.consumo ?? 0, 100)}%` }}
                  />
                </span>
              </Link>
            );
          })}
        </div>
      )}

      {admin.length > 0 && (
        <div key={`admin-${modulo}`} className="animar-entrada flex flex-col gap-0.5">
          <p className={grupo}>Administración</p>
          {admin.map((a) => (
            <Link key={a.clave} href={a.href} className={enlace(activo === a.clave)}>
              <a.Icono className="h-4.5 w-4.5" />
              {a.texto}
              {a.clave === "bandeja" && porRevisar > 0 && (
                <span className="ml-auto flex h-5.5 min-w-5.5 items-center justify-center rounded-full bg-warning-soft px-1.5 text-xs font-bold text-warning-strong">
                  {porRevisar}
                </span>
              )}
            </Link>
          ))}
        </div>
      )}

      {general.length > 0 && (
        <div className="flex flex-col gap-0.5">
          <p className={grupo}>General</p>
          {general.map((a) => (
            <Link key={a.clave} href={a.href} className={enlace(activo === a.clave)}>
              <a.Icono className="h-4.5 w-4.5" />
              {a.texto}
            </Link>
          ))}
        </div>
      )}

      {enCola > 0 && (
        <button
          type="button"
          onClick={onCola}
          className="mt-auto flex items-center gap-2 rounded-control bg-warning-soft px-2.5 py-2 text-left text-[13px] font-semibold text-warning-strong"
        >
          <IconoSubir className="h-4 w-4" />
          {enCola} por subir
        </button>
      )}
      {/* Al pie, como en INROCONTA: contraer es lo que menos se usa. */}
      {onAlternar && (
        <button
          type="button"
          onClick={onAlternar}
          className={`${enCola > 0 ? "" : "mt-auto "}flex items-center gap-2.5 border-t border-line px-2.5 pb-1 pt-3.5 text-[13px] font-semibold text-ink-3 transition-colors duration-100 hover:text-ink`}
        >
          <IconoIzquierda className="h-4.25 w-4.25" />
          Contraer
        </button>
      )}
    </nav>
  );
}

export function NavInferior({
  persona,
  activo,
  modulo,
  onNueva,
  onCola,
  onSolicitar,
}: {
  persona: Persona;
  activo?: Activo;
  modulo: Modulo;
  onNueva: () => void;
  onCola: () => void;
  onSolicitar: (origen: Modulo) => void;
}) {
  const enCola = usePendientes().length;
  const { porAtender, emite, solicitarMemo } = useMenu(persona, modulo);
  const item = (on: boolean) =>
    `flex min-w-16 flex-col items-center gap-0.5 text-[11px] font-semibold transition-colors duration-150 ${on ? "text-primary-strong" : "text-ink-2"}`;
  return (
    <nav
      aria-label="Navegación"
      className="fixed inset-x-0 bottom-0 z-30 flex h-17 items-center justify-around border-t border-line bg-surface pb-[env(safe-area-inset-bottom)] md:hidden"
    >
      {modulo === "memos" ? (
        <>
          <Link href="/memos/" className={item(activo === "memos")}>
            <span className="relative flex">
              <IconoMemo className="h-5.5 w-5.5" />
              {porAtender > 0 && (
                <span className="absolute -right-3 -top-1.5 flex h-4.5 min-w-4.5 items-center justify-center rounded-full bg-ink px-1 text-[10px] font-bold text-on-fill">
                  {porAtender}
                </span>
              )}
            </span>
            Panel
          </Link>
          {emite ? (
            <Link href="/memos/emitir/" className={item(activo === "emitir")}>
              <IconoMas className="h-5.5 w-5.5" />
              Emitir
            </Link>
          ) : solicitarMemo ? (
            <button type="button" onClick={() => onSolicitar("memos")} className={item(false)}>
              <IconoEnviar className="h-5.5 w-5.5" />
              Solicitar
            </button>
          ) : null}
          <Link href="/memos/solicitudes/" className={item(activo === "solicitudes")}>
            <IconoBandeja className="h-5.5 w-5.5" />
            Solicitudes
          </Link>
        </>
      ) : (
        <>
          <Link href="/" className={item(activo === "inicio")}>
            <IconoInicio className="h-5.5 w-5.5" />
            Mis rendiciones
          </Link>
          <button type="button" onClick={onNueva} className={item(false)}>
            <IconoMas className="h-5.5 w-5.5" />
            Nueva
          </button>
          {/* En el teléfono no hay menú lateral: pedir viáticos va aquí abajo. */}
          <button type="button" onClick={() => onSolicitar("rendiciones")} className={item(false)}>
            <IconoEnviar className="h-5.5 w-5.5" />
            Viáticos
          </button>
        </>
      )}
      {enCola > 0 && (
        <button type="button" onClick={onCola} className={item(false)}>
          <span className="relative flex">
            <IconoSubir className="h-5.5 w-5.5" />
            <span className="absolute -right-3 -top-1.5 flex h-4.5 min-w-4.5 items-center justify-center rounded-full bg-ink px-1 text-[10px] font-bold text-on-fill">
              {enCola}
            </span>
          </span>
          Por subir
        </button>
      )}
      {persona.es_administracion && modulo === "rendiciones" && (
        <Link href="/bandeja/" className={item(activo === "bandeja")}>
          <IconoBandeja className="h-5.5 w-5.5" />
          Bandeja
        </Link>
      )}
      <BotonSalir conTexto />
    </nav>
  );
}

export function CabeceraMovil({ persona, modulo }: { persona: Persona; modulo: Modulo }) {
  const { porAtender, porRevisar } = useMenu(persona, modulo);
  return (
    <header className="flex flex-col gap-2.5 border-b border-line bg-surface px-4 py-3 md:hidden">
      <div className="flex items-center gap-2.5">
        <Link href="/" className="flex items-center gap-2">
          <Image src={ruta("inroprin-marca.svg")} alt="" width={26} height={26} />
          <Marca />
        </Link>
        <span className="ml-auto truncate text-sm text-ink-2">{persona.nombre || persona.correo}</span>
        <Campana persona={persona} />
      </div>
      <SelectorModulo modulo={modulo} porAtender={porAtender} porRevisar={persona.es_administracion ? porRevisar : 0} />
    </header>
  );
}
