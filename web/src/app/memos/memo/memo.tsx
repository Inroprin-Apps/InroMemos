"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import {
  guardarLinea,
  guardarMemo,
  leerMemo,
  revisarMemo,
  modoEnvio,
  type ModoEnvio,
  useContextoMemos,
  type CambiosLinea,
  type CambiosMemo,
  type Contexto,
  type Linea,
  type Revision,
} from "@/modules/memos/infrastructure/memos";
import type { Persona } from "@/shared/auth/sesion";
import { IconoBajar, IconoCarpeta } from "@/shared/ui/iconos";
import { ConSesion } from "../../marco";
import { Aviso, botonSecundario } from "@/shared/ui/piezas";
import { AvisoCorte, ChipEstado, ChipPago, ChipPropuesta, Encabezado, Papel, Tarjeta } from "../piezas-memo";
import { Acciones, Enviar } from "./acciones";
import { type Datos } from "./comun";
import { Bitacora, Legajo, LineasDePago, Resumen, Seguimiento } from "./detalle";
import { LineasEditables } from "./lineas-editables";
import { Destinatarios, QuienEmite, Redaccion } from "./redaccion";
import { Sustentos } from "./sustentos";
import { PanelTesoreria } from "./tesoreria";

export function VistaMemo() {
  const id = useSearchParams().get("id") ?? "";
  return <ConSesion activo="memos">{(persona) => <Cargar id={id} persona={persona} />}</ConSesion>;
}

function Cargar({ id, persona }: { id: string; persona: Persona }) {
  const { contexto, error: errorCtx } = useContextoMemos(persona.correo);
  const [datos, setDatos] = useState<Datos | null>(null);
  const [error, setError] = useState<string | null>(null);

  const recargar = useCallback(() => {
    leerMemo(id).then(setDatos, (e: Error) => setError(e.message));
  }, [id]);
  useEffect(recargar, [recargar]);

  if (error || errorCtx) return <Aviso>{error ?? errorCtx}</Aviso>;
  if (!datos || !contexto) return <p className="text-ink-3">Abriendo el memo…</p>;
  return <Memo_ datos={datos} contexto={contexto} persona={persona} onCambio={recargar} setDatos={setDatos} />;
}

function Memo_({
  datos,
  contexto,
  persona,
  onCambio,
  setDatos,
}: {
  datos: Datos;
  contexto: Contexto;
  persona: Persona;
  onCambio: () => void;
  setDatos: (d: Datos) => void;
}) {
  const { memo, lineas, eventos } = datos;
  const { catalogos, permisos } = contexto;
  const unidad = catalogos.unidades.find((u) => u.id === memo.unidad_id);
  const tipo = catalogos.tipos.find((t) => t.codigo === memo.tipo_codigo);
  const editable = memo.emisor_id === persona.id && (memo.estado === "borrador" || memo.estado === "observado");
  const [falla, setFalla] = useState<string | null>(null);
  const [revision, setRevision] = useState<Revision[] | null>(null);
  const [envio, setEnvio] = useState<ModoEnvio | null>(null);
  const [pendientes, setPendientes] = useState<Record<string, string[]>>({});
  const marcarPendiente = useCallback(
    (id: string, faltas: string[]) =>
      setPendientes((p) => {
        if ((p[id] ?? []).join("|") === faltas.join("|")) return p;
        const q = { ...p };
        if (faltas.length) q[id] = faltas;
        else delete q[id];
        return q;
      }),
    [],
  );

  const revisar = useCallback(() => {
    if (!editable) return;
    revisarMemo(memo.id).then(setRevision, () => setRevision(null));
    // Cómo sale (directo o a aprobación) depende del tipo y del total: se pregunta otra vez.
    modoEnvio(memo.id).then(setEnvio, () => setEnvio(null));
  }, [editable, memo.id]);
  useEffect(revisar, [revisar, lineas]);

  const cambiarMemo = async (cambios: CambiosMemo) => {
    setFalla(null);
    setDatos({ ...datos, memo: { ...memo, ...cambios } });
    try {
      const m = await guardarMemo(memo.id, cambios);
      setDatos({ ...datos, memo: m });
      revisar();
    } catch (e) {
      setFalla((e as Error).message);
    }
  };

  const cambiarLinea = async (l: Linea, cambios: CambiosLinea) => {
    setFalla(null);
    try {
      const nueva = await guardarLinea(l.id, cambios);
      setDatos({ ...datos, lineas: lineas.map((x) => (x.id === l.id ? nueva : x)) });
    } catch (e) {
      setFalla((e as Error).message);
    }
  };

  const titulo = memo.numero_visible ? `Memo ${memo.numero_visible}` : "Memo en borrador";
  const conPago = memo.requiere_pago;
  const pasoFinal = conPago ? 5 : 4;

  return (
    <div className="space-y-4">
      <Encabezado titulo={titulo} descripcion={`${unidad?.empresa?.nombre ?? ""} · ${unidad?.nombre ?? ""} · ${tipo?.nombre ?? memo.tipo_codigo}`}>
        <ChipEstado estado={memo.estado} />
        <ChipPago estado={memo.estado_pago} />
        {tipo?.propuesto_inromemos && <ChipPropuesta />}
        {editable && <span className="text-[12.5px] font-semibold text-success-strong">Borrador guardado</span>}
        {!editable && memo.drive_carpeta_id && (
          <a
            href={`https://drive.google.com/drive/folders/${memo.drive_carpeta_id}`}
            target="_blank"
            rel="noreferrer"
            className={`inline-flex items-center gap-2 text-[13px] ${botonSecundario}`}
          >
            <IconoCarpeta className="h-4 w-4" />
            Abrir legajo
          </a>
        )}
        {!editable && memo.pdf_drive_id && (
          <a
            href={`https://drive.google.com/file/d/${memo.pdf_drive_id}/view`}
            target="_blank"
            rel="noreferrer"
            className={`inline-flex items-center gap-2 text-[13px] ${botonSecundario}`}
          >
            <IconoBajar className="h-4 w-4" />
            Descargar PDF
          </a>
        )}
        <Link href="/memos/" className={`text-[13px] ${botonSecundario}`}>
          Volver al panel
        </Link>
      </Encabezado>

      {memo.estado === "observado" && (
        <Aviso>
          <b className="font-semibold">Observado:</b> {memo.ultima_observacion}
          {editable && " Corrige y vuelve a enviar: conserva el mismo número."}
        </Aviso>
      )}
      {memo.estado === "anulado" && <Aviso tono="aviso">Anulado: {memo.motivo_anulacion}. Su número no se vuelve a usar.</Aviso>}
      {memo.rendicion_id && (
        <Aviso tono="info">
          Este memo pide el pago de una rendición.{" "}
          <Link href={`/rendicion/?id=${memo.rendicion_id}`} className="font-semibold underline">
            Ver la rendición
          </Link>
        </Aviso>
      )}
      {falla && <Aviso>{falla}</Aviso>}

      {editable ? (
        // Emitir en pasos, como el diseño de Franco; a la derecha, el papel.
        <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,30rem)]">
          <div className="min-w-0 space-y-4">
            <QuienEmite memo={memo} contexto={contexto} persona={persona} />
            <Redaccion memo={memo} onCambiar={cambiarMemo} />
            {conPago && (
              <LineasEditables
                memo={memo}
                lineas={lineas}
                contexto={contexto}
                onCambiar={cambiarLinea}
                onLineas={(ls) => setDatos({ ...datos, lineas: ls })}
                onFalla={setFalla}
                onPendiente={marcarPendiente}
              />
            )}
            <Sustentos memoId={memo.id} tipoCodigo={memo.tipo_codigo} contexto={contexto} editable onCambio={revisar} paso={conPago ? 4 : 3} />
            <Tarjeta paso={pasoFinal} titulo="Destinatarios y envío" nota={memo.numero_visible ?? "El número se asigna al enviar"}>
              <Destinatarios memo={memo} persona={persona} onCambiar={cambiarMemo} />
              {conPago && (
                <div className="mt-4">
                  <AvisoCorte reglas={catalogos.parametros} />
                </div>
              )}
              <Enviar memo={memo} revision={revision} envio={envio} pendientes={Object.values(pendientes).flat()} onHecho={onCambio} />
            </Tarjeta>
            <Bitacora eventos={eventos} />
          </div>
          <aside className="min-w-0 space-y-4 lg:sticky lg:top-4">
            <Tarjeta titulo="Vista previa" nota={memo.confidencialidad !== "normal" ? "Sin personas: es reservado" : "Así sale el PDF"}>
              <Papel memo={memo} lineas={lineas} empresa={unidad?.empresa?.nombre ?? ""} unidad={unidad?.nombre ?? ""} />
            </Tarjeta>
          </aside>
        </div>
      ) : (
        // El detalle, con la estructura del diseño de Franco: a la izquierda el memo,
        // a la derecha su seguimiento (línea de tiempo, tiempos, trazabilidad).
        <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,26rem)]">
          <div className="min-w-0 space-y-4">
            {memo.requiere_pago &&
              ["aprobado", "enviado", "recibido"].includes(memo.estado) &&
              !memo.estado_pago &&
              catalogos.parametros.cuenta_verificada_para_pagar &&
              lineas.some((l) => ["distinta", "pendiente"].includes(l.estado_cuenta)) && (
                <Aviso tono="info">
                  Este memo todavía no pasa a pagos (InroPay): tiene una cuenta bancaria nueva o distinta a la registrada. Pasa solo cuando quien verifica
                  cuentas la apruebe; si la rechaza, el memo vuelve a quien lo emitió para corregirla.
                </Aviso>
              )}
            <Acciones memo={memo} persona={persona} contexto={contexto} onHecho={onCambio} />
            {permisos.registraPagos && <PanelTesoreria memo={memo} onHecho={onCambio} />}
            <Legajo memo={memo} />
            <Resumen memo={memo} contexto={contexto} />
            {conPago && lineas.length > 0 && <LineasDePago memo={memo} lineas={lineas} contexto={contexto} />}
            <Sustentos memoId={memo.id} tipoCodigo={memo.tipo_codigo} contexto={contexto} editable={false} />
            <Bitacora eventos={eventos} />
          </div>
          <aside className="min-w-0 space-y-4">
            <Seguimiento memo={memo} eventos={eventos} />
            <Tarjeta titulo="Vista previa" nota="Así sale el PDF">
              <Papel memo={memo} lineas={lineas} empresa={unidad?.empresa?.nombre ?? ""} unidad={unidad?.nombre ?? ""} />
            </Tarjeta>
          </aside>
        </div>
      )}
    </div>
  );
}
