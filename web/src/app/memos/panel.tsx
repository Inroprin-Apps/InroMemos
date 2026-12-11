"use client";

import Link from "next/link";
import { Fragment, useCallback, useEffect, useMemo, useState } from "react";
import { ESTADOS_PAGO, aprobarMemo, dinero, publicarMemo, useContextoMemos, type EstadoPago, type Memo } from "@/modules/memos/infrastructure/memos";
import { memosLeidosEn, recargarMemos, useMemos } from "@/modules/memos/infrastructure/memos-almacen";
import type { Persona } from "@/shared/auth/sesion";
import { IconoBajar, IconoBuscar, IconoMas, IconoPulso, IconoSincronizar } from "@/shared/ui/iconos";
import { ConSesion } from "../marco";
import { marcarPestanaPanel } from "../marco-estado";
import { Aviso, botonPrincipal, botonSecundario, campoSuelto } from "@/shared/ui/piezas";
import { ConfirmarAprobacion, Fila } from "./panel-fila";
import { PanelLateral } from "./panel-lateral";
import {
  BANDEJA_MOVIL,
  diaLima,
  escribirFiltros,
  exportar,
  filtrar,
  filtrarPago,
  type FiltroPago,
  leerFiltros,
  mesLima,
  type Pestana,
  PESTANAS,
  POR_PAGINA,
  tituloDia,
  vencido,
} from "./panel-logica";
import { Bienvenida, Cifra, Corte, nombreMes, Selector } from "./panel-resumen";
import { Encabezado } from "./piezas-memo";
import { PanelSalud } from "./salud";

export function PanelMemos() {
  return <ConSesion activo="memos">{(persona) => <Contenido persona={persona} />}</ConSesion>;
}

function Contenido({ persona }: { persona: Persona }) {
  const { memos, error } = useMemos();
  const { contexto, error: errorCtx } = useContextoMemos(persona.correo);
  const [inicial] = useState(leerFiltros);
  const [pestana, setPestana] = useState<Pestana>(inicial.pestana);
  const [empresa, setEmpresa] = useState<number | null>(inicial.empresa);
  const [unidad, setUnidad] = useState<number | null>(inicial.unidad);
  const [texto, setTexto] = useState(inicial.texto);
  const [tipo, setTipo] = useState(inicial.tipo);
  const [pago, setPago] = useState<FiltroPago>(inicial.pago);
  const [mes, setMes] = useState(inicial.mes);
  const [pagina, setPagina] = useState(0);
  const [abierto, setAbierto] = useState<string | null>(null);
  const [salud, setSalud] = useState(false);
  const [porConfirmar, setPorConfirmar] = useState<Memo | null>(null);
  const [sincronizando, setSincronizando] = useState(false);
  const [falla, setFalla] = useState<string | null>(null);
  const [ahora, setAhora] = useState(() => Date.now());

  useEffect(() => escribirFiltros({ pestana, empresa, unidad, texto, tipo, pago, mes }), [pestana, empresa, unidad, texto, tipo, pago, mes]);
  // La barra lateral marca «Por aprobar», «Cargos pendientes» o «Seguimiento de pagos».
  useEffect(() => marcarPestanaPanel(pestana), [pestana]);
  useEffect(() => () => marcarPestanaPanel(null), []);
  // Los ítems del menú que llevan a una pestaña avisan sin recargar la página.
  useEffect(() => {
    const ir = (e: Event) => {
      setPestana((e as CustomEvent<Pestana>).detail);
      setPagina(0);
    };
    window.addEventListener("inromemos:pestana", ir);
    return () => window.removeEventListener("inromemos:pestana", ir);
  }, []);
  // «Sincronizado hace…» se mantiene al día.
  useEffect(() => {
    const t = setInterval(() => setAhora(Date.now()), 30_000);
    return () => clearInterval(t);
  }, []);

  const unidades = useMemo(() => new Map((contexto?.catalogos.unidades ?? []).map((u) => [u.id, u])), [contexto]);
  const tipos = useMemo(() => new Map((contexto?.catalogos.tipos ?? []).map((t) => [t.codigo, t])), [contexto]);
  const metaHoras = contexto?.catalogos.parametros.meta_atencion_horas ?? 3;

  const todos = memos ?? [];
  const empresasVisibles = [...new Set(todos.map((m) => m.empresa_id))]
    .map((id) => contexto?.catalogos.empresas.find((e) => e.id === id))
    .filter((e): e is NonNullable<typeof e> => Boolean(e));
  const unidadesVisibles = [...new Set(todos.filter((m) => !empresa || m.empresa_id === empresa).map((m) => m.unidad_id))]
    .map((id) => unidades.get(id))
    .filter((u): u is NonNullable<typeof u> => Boolean(u));
  const tiposVisibles = [...new Set(todos.map((m) => m.tipo_codigo))]
    .map((c) => tipos.get(c))
    .filter((t): t is NonNullable<typeof t> => Boolean(t))
    .sort((a, b) => a.nombre.localeCompare(b.nombre));
  const meses = [...new Set(todos.map((m) => mesLima(m.emitido_en ?? m.creado_en)))].sort().reverse();

  const base = todos.filter(
    (m) =>
      (!empresa || m.empresa_id === empresa) &&
      (!unidad || m.unidad_id === unidad) &&
      (!tipo || m.tipo_codigo === tipo) &&
      filtrarPago(m, pago) &&
      (!mes || mesLima(m.emitido_en ?? m.creado_en) === mes),
  );
  const q = texto.trim().toLowerCase();
  const lista = base
    .filter((m) => filtrar(m, pestana, persona, contexto))
    .filter(
      (m) =>
        !q ||
        [m.numero_visible, m.asunto, m.emisor_nombre, m.destinatario_nombre, m.destinatario_correo, tipos.get(m.tipo_codigo)?.nombre]
          .filter(Boolean)
          .some((s) => (s as string).toLowerCase().includes(q)),
    )
    .sort((a, b) => (b.emitido_en ?? b.creado_en).localeCompare(a.emitido_en ?? a.creado_en));

  const contar = (p: Pestana) => base.filter((m) => filtrar(m, p, persona, contexto)).length;
  const teEsperan = contar("te-esperan");
  const mesActual = diaLima(new Date().toISOString()).slice(0, 7);
  const delMes = base.filter((m) => m.emitido_en && mesLima(m.emitido_en) === mesActual);
  const enCurso = base.filter((m) => m.requiere_pago && ["aprobado", "enviado", "recibido"].includes(m.estado) && m.estado_pago !== "pagado");
  const montoEnCurso = enCurso.reduce((s, m) => s + (m.moneda === "PEN" ? Number(m.total) || 0 : 0), 0);
  // Para el aviso del corte: lo que ya entra y lo que todavía tiene que aprobarse.
  const entran = base.filter((m) => m.requiere_pago && !m.estado_pago && ["aprobado", "enviado", "recibido"].includes(m.estado)).length;
  const porAprobarConPago = base.filter((m) => m.requiere_pago && m.estado === "pendiente").length;

  const paginas = Math.max(1, Math.ceil(lista.length / POR_PAGINA));
  const visibles = lista.slice(pagina * POR_PAGINA, (pagina + 1) * POR_PAGINA);
  const puedeEmitir = (contexto?.permisos.emite.length ?? 0) > 0 || persona.es_administracion;
  const cerrarPanel = useCallback(() => setAbierto(null), []);
  const cerrarSalud = useCallback(() => setSalud(false), []);
  const cerrarConfirmar = useCallback(() => setPorConfirmar(null), []);
  // ↑ ↓ en el panel lateral: el memo anterior o el siguiente de la lista filtrada.
  const mover = (paso: -1 | 1) => {
    const i = lista.findIndex((m) => m.id === abierto);
    const otro = lista[i + paso];
    if (!otro) return;
    setAbierto(otro.id);
    const j = lista.indexOf(otro);
    if (Math.floor(j / POR_PAGINA) !== pagina) setPagina(Math.floor(j / POR_PAGINA));
  };
  const elegir = (p: Pestana) => {
    setPestana(p);
    setPagina(0);
  };
  const sincronizar = async () => {
    setSincronizando(true);
    await recargarMemos({ completa: true });
    setAhora(Date.now());
    setSincronizando(false);
  };
  const aprobarYa = async (m: Memo) => {
    setFalla(null);
    try {
      await aprobarMemo(m.id);
      publicarMemo(m.id);
      await recargarMemos();
    } catch (e) {
      setFalla((e as Error).message);
    }
  };

  const leido = memosLeidosEn();
  const haceTexto = !leido
    ? "Sincronizando…"
    : ahora - leido < 60_000
      ? "Sincronizado recién"
      : `Sincronizado hace ${Math.round((ahora - leido) / 60_000)} min`;
  const hayFiltros = Boolean(tipo || pago || mes || unidad || texto);

  // La página visible, agrupada por día de emisión.
  const grupos: { dia: string; memos: Memo[] }[] = [];
  for (const m of visibles) {
    const dia = diaLima(m.emitido_en ?? m.creado_en);
    const g = grupos[grupos.length - 1];
    if (g && g.dia === dia) g.memos.push(m);
    else grupos.push({ dia, memos: [m] });
  }

  return (
    <div className="space-y-3">
      <Encabezado titulo="Panel de memos" descripcion="Todas tus áreas, en orden de correlativo, con acceso directo al PDF y al legajo.">
        <span className="hidden items-center gap-1.5 text-[12.5px] font-semibold text-success-strong sm:inline-flex">
          <span className="h-2 w-2 rounded-full bg-success" aria-hidden="true" />
          {haceTexto}
        </span>
        {persona.es_administracion && (
          <button type="button" onClick={() => setSalud(true)} className={`hidden items-center gap-2 text-[13px] sm:inline-flex ${botonSecundario}`}>
            <IconoPulso className="h-4 w-4" />
            Salud
          </button>
        )}
        <button
          type="button"
          onClick={sincronizar}
          disabled={sincronizando}
          className={`hidden items-center gap-2 text-[13px] sm:inline-flex ${botonSecundario}`}
        >
          <IconoSincronizar className={`h-4 w-4 ${sincronizando ? "animate-spin" : ""}`} />
          Sincronizar
        </button>
        {puedeEmitir && (
          <Link href="/memos/emitir/" className={`hidden items-center gap-2 text-[13px] sm:inline-flex ${botonPrincipal}`}>
            <IconoMas className="h-4 w-4" />
            Emitir memo
          </Link>
        )}
      </Encabezado>

      {(error || errorCtx || falla) && <Aviso>{error ?? errorCtx ?? falla}</Aviso>}
      {contexto && !puedeEmitir && (
        <Aviso tono="info">
          {contexto.catalogos.parametros.solicitar_memo
            ? "Ves los memos que te enviaron. Para pedir uno, usa «Solicitar memo»: le llega a la jefatura del área y el área lo emite."
            : "Ves los memos que te enviaron. Para pedir uno, habla con quien emite memos en tu área."}
        </Aviso>
      )}

      {memos && contexto && (
        <Bienvenida
          persona={persona}
          esperan={base.filter((m) => filtrar(m, "te-esperan", persona, contexto))}
          contexto={contexto}
          ahora={ahora}
          viendo={pestana === "te-esperan"}
          onRevisar={() => elegir("te-esperan")}
        />
      )}

      {/* Teléfono: la bandeja de tres pestañas del diseño de Franco. */}
      <div role="tablist" aria-label="Bandeja" className="flex rounded-control border border-control bg-surface p-0.75 md:hidden">
        {BANDEJA_MOVIL.map((p) => (
          <button
            key={p.clave}
            type="button"
            role="tab"
            aria-selected={pestana === p.clave}
            onClick={() => elegir(pestana === p.clave ? "todos" : p.clave)}
            className={`flex flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-segment px-2 py-2 text-[12.5px] font-bold ${
              pestana === p.clave ? "bg-ink text-on-fill" : "text-ink-2"
            }`}
          >
            {p.texto}
            <span className={`rounded-full px-1.5 text-[10.5px] tabular-nums ${pestana === p.clave ? "bg-on-fill/20" : "bg-surface-3"}`}>
              {memos ? contar(p.clave) : "·"}
            </span>
          </button>
        ))}
      </div>

      {empresasVisibles.length > 1 && (
        <div role="tablist" aria-label="Empresa" className="hidden flex-wrap rounded-control border border-control bg-surface p-0.75 md:inline-flex">
          {[{ id: null as number | null, nombre: "Todas" }, ...empresasVisibles].map((e) => (
            <button
              key={e.id ?? "todas"}
              type="button"
              role="tab"
              aria-selected={empresa === e.id}
              onClick={() => {
                setEmpresa(e.id);
                setUnidad(null);
                setPagina(0);
              }}
              className={`rounded-segment px-3 py-1.5 text-[12.5px] font-semibold ${
                empresa === e.id ? "bg-ink text-on-fill" : "text-ink-2 hover:bg-surface-2 hover:text-ink"
              }`}
            >
              {e.nombre}
            </button>
          ))}
        </div>
      )}

      {/* Lo que importa, en una franja compacta (lo pidió Franco): cada cifra lleva a su pestaña. */}
      <div className="hidden overflow-hidden rounded-card border border-control bg-surface md:flex">
        <div className="no-scrollbar flex flex-1 overflow-x-auto">
          <Cifra etiqueta="Te esperan" valor={memos ? teEsperan : null} riesgo={teEsperan > 0} onClick={() => elegir("te-esperan")} />
          <Cifra etiqueta="Por aprobar" valor={memos ? contar("pendiente") : null} onClick={() => elegir("pendiente")} />
          <Cifra etiqueta="Observados" valor={memos ? contar("observado") : null} onClick={() => elegir("observado")} />
          <Cifra etiqueta="Sin cargo" valor={memos ? contar("sin-cargo") : null} onClick={() => elegir("sin-cargo")} />
          <Cifra etiqueta="Este mes" valor={memos ? delMes.length : null} />
          <Cifra
            etiqueta={`Pagos en curso · ${enCurso.length}`}
            valor={memos ? dinero(montoEnCurso, "PEN") : null}
            onClick={contexto?.permisos.registraPagos || persona.es_administracion ? () => elegir("por-pagar") : undefined}
          />
        </div>
      </div>

      <Corte reglas={contexto?.catalogos.parametros} entran={memos ? entran : null} porAprobar={memos ? porAprobarConPago : null} />

      <div className="flex flex-wrap items-center gap-2">
        <label className="relative min-w-55 flex-1">
          <span className="sr-only">Buscar</span>
          <IconoBuscar className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-3" />
          <input
            type="search"
            value={texto}
            onChange={(e) => {
              setTexto(e.target.value);
              setPagina(0);
            }}
            placeholder="Buscar N°, asunto, proveedor o emisor"
            className={`w-full pl-9 text-[13.5px] ${campoSuelto}`}
          />
        </label>
        <div className="hidden flex-wrap items-center gap-2 md:flex">
          <Selector
            etiqueta="Período"
            valor={mes}
            onCambiar={(v) => (setMes(v), setPagina(0))}
            opciones={[["", "Todo el período"], ...meses.map((x) => [x, nombreMes(x)] as [string, string])]}
          />
          <Selector
            etiqueta="Área"
            valor={unidad ? String(unidad) : ""}
            onCambiar={(v) => (setUnidad(v ? Number(v) : null), setPagina(0))}
            opciones={[["", "Todas las áreas"], ...unidadesVisibles.map((u) => [String(u.id), `${u.empresa?.codigo ?? ""} · ${u.nombre}`] as [string, string])]}
          />
          <Selector
            etiqueta="Tipo"
            valor={tipo}
            onCambiar={(v) => (setTipo(v), setPagina(0))}
            opciones={[["", "Todos los tipos"], ...tiposVisibles.map((t) => [t.codigo, t.nombre] as [string, string])]}
          />
          <Selector
            etiqueta="Pago"
            valor={pago}
            onCambiar={(v) => (setPago(v as FiltroPago), setPagina(0))}
            opciones={[
              ["", "Toda ejecución"],
              ["por-pasar", "Aprobado, aún no pasa a InroPay"],
              ...(Object.keys(ESTADOS_PAGO) as EstadoPago[]).map((k) => [k, ESTADOS_PAGO[k]] as [string, string]),
              ["sin-pago", "Sin pago"],
            ]}
          />
          <button
            type="button"
            onClick={() => exportar(lista, contexto)}
            disabled={!lista.length}
            className={`inline-flex items-center gap-2 text-[13px] ${botonSecundario}`}
          >
            <IconoBajar className="h-4 w-4" />
            Excel
          </button>
          {hayFiltros && (
            <button
              type="button"
              onClick={() => {
                setTexto("");
                setTipo("");
                setPago("");
                setMes("");
                setUnidad(null);
                setPagina(0);
              }}
              className="px-1 text-[12.5px] font-semibold text-ink-2 hover:text-ink"
            >
              Quitar filtros
            </button>
          )}
        </div>
      </div>

      <div role="tablist" aria-label="Qué memos ver" className="hidden gap-1 overflow-x-auto border-b border-line no-scrollbar md:flex">
        {PESTANAS.filter((p) => p.clave !== "mios" && (p.clave !== "por-pagar" || contexto?.permisos.registraPagos || persona.es_administracion)).map((p) => {
          const n = contar(p.clave);
          return (
            <button
              key={p.clave}
              type="button"
              role="tab"
              aria-selected={pestana === p.clave}
              onClick={() => elegir(p.clave)}
              className={`-mb-px flex shrink-0 items-center gap-2 border-b-2 px-3 py-2.5 text-[13.5px] font-semibold ${
                pestana === p.clave ? "border-primary text-ink" : "border-transparent text-ink-2 hover:text-ink"
              }`}
            >
              {p.texto}
              <span
                className={`rounded-full px-1.75 text-[11px] font-bold tabular-nums ${
                  pestana === p.clave
                    ? "bg-ink text-on-fill"
                    : p.clave === "te-esperan" && n > 0
                      ? "bg-danger-soft text-danger-strong"
                      : "bg-surface-3 text-ink-2"
                }`}
              >
                {memos ? n : "·"}
              </span>
            </button>
          );
        })}
      </div>

      <section className="overflow-hidden rounded-card border border-control bg-surface">
        {!memos ? (
          <ul aria-busy="true">
            {[0, 1, 2].map((i) => (
              <li key={i} className="flex items-center gap-4 border-b border-line px-5 py-4 last:border-0">
                <span className="hueco h-4 w-28" />
                <span className="hueco h-4 flex-1" />
                <span className="hueco h-4 w-20" />
              </li>
            ))}
          </ul>
        ) : visibles.length === 0 ? (
          <p className="px-5 py-8 text-center text-[13px] text-ink-3">
            {todos.length === 0 ? "Todavía no hay memos que puedas ver." : "Ningún memo coincide con lo elegido."}
          </p>
        ) : (
          <table className="w-full border-collapse text-[13.5px]">
            <thead className="hidden md:table-header-group">
              <tr className="border-b border-control text-left text-[11px] font-semibold uppercase tracking-[0.05em] text-ink-3">
                <th className="px-5 py-3 font-semibold">N° de memo</th>
                <th className="py-3 pr-3 font-semibold">Asunto</th>
                <th className="py-3 pr-4 text-right font-semibold">Monto</th>
                <th className="py-3 pr-3 font-semibold">Estado</th>
                <th className="py-3 pr-3 font-semibold">Pago</th>
                <th className="py-3 pr-4 font-semibold">
                  <span className="sr-only">Acciones</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {grupos.map((g) => (
                <Fragment key={g.dia}>
                  <tr className="block bg-surface-2 md:table-row">
                    <th
                      colSpan={6}
                      scope="colgroup"
                      className="block border-b border-line px-5 py-1.5 text-left text-[11.5px] font-bold uppercase tracking-[0.06em] text-ink-3 md:table-cell"
                    >
                      {tituloDia(g.dia)}
                    </th>
                  </tr>
                  {g.memos.map((m) => (
                    <Fila
                      key={m.id}
                      m={m}
                      persona={persona}
                      contexto={contexto}
                      abierto={abierto === m.id}
                      vencido={vencido(m, metaHoras, ahora)}
                      ahora={ahora}
                      onAbrir={() => setAbierto(m.id)}
                      onAprobar={() => setPorConfirmar(m)}
                    />
                  ))}
                </Fragment>
              ))}
            </tbody>
          </table>
        )}
      </section>

      {lista.length > POR_PAGINA && (
        <nav aria-label="Páginas" className="flex flex-wrap items-center justify-between gap-2.5 text-[12.5px] text-ink-2">
          <span className="tabular-nums">
            {pagina * POR_PAGINA + 1}–{Math.min((pagina + 1) * POR_PAGINA, lista.length)} de {lista.length}
          </span>
          <span className="flex gap-1.5">
            <button
              type="button"
              disabled={pagina === 0}
              onClick={() => setPagina(pagina - 1)}
              className="rounded-row border border-control bg-surface px-3 py-1.5 font-semibold text-ink hover:bg-surface-2 disabled:border-transparent disabled:bg-disabled disabled:text-disabled-ink"
            >
              Anterior
            </button>
            <button
              type="button"
              disabled={pagina >= paginas - 1}
              onClick={() => setPagina(pagina + 1)}
              className="rounded-row border border-control bg-surface px-3 py-1.5 font-semibold text-ink hover:bg-surface-2 disabled:border-transparent disabled:bg-disabled disabled:text-disabled-ink"
            >
              Siguiente
            </button>
          </span>
        </nav>
      )}

      {abierto && lista.some((m) => m.id === abierto) && (
        <PanelLateral resumen={lista.find((m) => m.id === abierto)!} contexto={contexto} onCerrar={cerrarPanel} onMover={(paso) => mover(paso)} />
      )}
      {salud && <PanelSalud contexto={contexto} onCerrar={cerrarSalud} />}
      {porConfirmar && <ConfirmarAprobacion m={porConfirmar} onAprobar={() => aprobarYa(porConfirmar)} onCerrar={cerrarConfirmar} />}
    </div>
  );
}
