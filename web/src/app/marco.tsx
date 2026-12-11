"use client";

import { usePathname } from "next/navigation";
import { useCallback, useEffect, useLayoutEffect, useState, type ReactNode } from "react";
import { pendientesActuales } from "@/modules/rendiciones/infrastructure/cola";
import { procesarCola } from "@/modules/rendiciones/application/envio";
import { instalarCapturaErrores } from "@/shared/errores-web";
import { porCrear } from "@/modules/rendiciones/application/por-crear";
import { useBarraContraida } from "@/shared/preferencias";
import { useSesion, type Persona } from "@/shared/auth/sesion";
import { Campana } from "./campana";
import { FranjaVerComo } from "./ver-como";
import { NuevaRendicion } from "./nueva-rendicion";
import { Solicitar } from "./solicitar";
import { Valorar } from "./valorar";
import { Cuenta } from "./marco-cuenta";
import { type Activo, marcarPantalla, type Modulo, moduloDe, usePantalla } from "./marco-estado";
import { Ingreso, PorSubir } from "./marco-ingreso";
import { BarraLateral, CabeceraMovil, NavInferior } from "./marco-menu";

/**
 * El marco de toda la app, en el layout: la barra lateral (en teléfono, la de
 * abajo) se arma una vez y queda. Al cambiar de pantalla solo cambia el
 * contenido, con un fundido corto: sin corte ni «Abriendo…».
 */
export function Marco({ children }: { children: ReactNode }) {
  const sesion = useSesion();
  const { activo, contraida } = usePantalla();
  const camino = usePathname();
  // Lo que ninguna pantalla atrapa también queda anotado (ver errores-web).
  useEffect(instalarCapturaErrores, []);
  if (sesion.estado !== "dentro") return <>{children}</>;
  return (
    <Armazon persona={sesion.persona} activo={activo} forzarContraida={contraida} camino={camino}>
      {children}
    </Armazon>
  );
}

/**
 * Toda página con datos pasa por acá: si no hay sesión muestra el ingreso, y
 * si la hay, el contenido con la persona ya resuelta (la barra la pone Marco).
 */
export function ConSesion({
  children,
  activo,
  contraida,
}: {
  children: (persona: Persona) => ReactNode;
  activo?: Activo;
  /** La pantalla necesita todo el ancho: la barra queda en íconos. */
  contraida?: boolean;
}) {
  const sesion = useSesion();
  useLayoutEffect(() => marcarPantalla({ activo, contraida: Boolean(contraida) }), [activo, contraida]);

  if (sesion.estado === "cargando") {
    return (
      <main className="flex flex-1 items-center justify-center p-6">
        <p className="text-ink-3" role="status">
          Abriendo INROMEMOS…
        </p>
      </main>
    );
  }
  if (sesion.estado === "fuera") return <Ingreso aviso={sesion.aviso} />;
  return <>{children(sesion.persona)}</>;
}

function Armazon({
  persona,
  activo,
  forzarContraida,
  camino,
  children,
}: {
  persona: Persona;
  activo?: Activo;
  forzarContraida?: boolean;
  camino: string;
  children: ReactNode;
}) {
  const [preferida, setPreferida] = useBarraContraida();
  const [nueva, setNueva] = useState(false);
  const cerrarNueva = useCallback(() => setNueva(false), []);
  const [verCola, setVerCola] = useState(false);
  const cerrarCola = useCallback(() => setVerCola(false), []);
  const [solicitar, setSolicitar] = useState<Modulo | null>(null);
  const cerrarSolicitar = useCallback(() => setSolicitar(null), []);
  const contraida = forzarContraida || preferida;
  const modulo = moduloDe(camino);

  // Lo que quedó en el teléfono sube al abrir la app, al volver la señal, al
  // volver a la app y, mientras quede algo, cada medio minuto.
  useEffect(() => {
    // Que el teléfono no borre las fotos guardadas cuando le falta espacio:
    // sin este permiso, el navegador puede limpiar lo de la app sin avisar.
    navigator.storage?.persist?.().catch(() => {});
    procesarCola();
    const alVolver = () => procesarCola();
    const alMirar = () => document.visibilityState === "visible" && procesarCola();
    window.addEventListener("online", alVolver);
    document.addEventListener("visibilitychange", alMirar);
    const quedaAlgo = () => pendientesActuales().some((p) => !p.bloqueado) || porCrear().some((p) => !p.error);
    const reloj = setInterval(() => quedaAlgo() && procesarCola(), 30_000);
    return () => {
      window.removeEventListener("online", alVolver);
      document.removeEventListener("visibilitychange", alMirar);
      clearInterval(reloj);
    };
  }, []);

  return (
    <div className="flex min-h-dvh flex-1">
      <BarraLateral
        persona={persona}
        activo={activo}
        modulo={modulo}
        contraida={contraida}
        onAlternar={forzarContraida ? undefined : () => setPreferida(!preferida)}
        onNueva={() => setNueva(true)}
        onCola={() => setVerCola(true)}
        onSolicitar={setSolicitar}
      />
      <div className="flex min-w-0 flex-1 flex-col">
        <FranjaVerComo persona={persona} />
        <CabeceraMovil persona={persona} modulo={modulo} />
        <main key={camino} className="animar-entrada relative min-w-0 flex-1 px-4 pb-28 pt-4 md:px-7 md:pb-10 md:pt-5.5">
          {/* Quién está dentro, arriba a la derecha (como INROCONTA); los títulos le dejan sitio. */}
          <div className="absolute right-7 top-4 hidden items-center gap-1.5 md:flex">
            <Campana persona={persona} />
            <Cuenta persona={persona} />
          </div>
          {children}
        </main>
      </div>
      <NavInferior
        persona={persona}
        activo={activo}
        modulo={modulo}
        onNueva={() => setNueva(true)}
        onCola={() => setVerCola(true)}
        onSolicitar={setSolicitar}
      />
      {nueva && <NuevaRendicion persona={persona} onCerrar={cerrarNueva} />}
      {verCola && <PorSubir onCerrar={cerrarCola} />}
      {solicitar && <Solicitar persona={persona} origen={solicitar} onCerrar={cerrarSolicitar} />}
      <Valorar />
    </div>
  );
}
