"use client";

import { useEffect } from "react";
import { reportarError } from "@/shared/errores-web";

/**
 * Si falla el marco mismo (el layout), no hay estilos ni menú: una página
 * mínima con «Reintentar», con sus propios estilos en línea.
 */
export default function ErrorGlobal({ error, retry }: { error: unknown; retry: () => void }) {
  useEffect(() => reportarError(error, "global"), [error]);
  return (
    <html lang="es">
      <body
        style={{ fontFamily: "system-ui, sans-serif", display: "grid", placeItems: "center", minHeight: "100dvh", margin: 0, padding: 24, color: "#1d2733" }}
      >
        <title>INROMEMOS</title>
        <div role="alert" style={{ maxWidth: 420, textAlign: "center" }}>
          <h1 style={{ fontSize: 18 }}>Algo salió mal</h1>
          <p style={{ fontSize: 14, color: "#4a5563" }}>No se perdió nada de lo que ya estaba guardado. Prueba otra vez; si se repite, ya quedó anotado.</p>
          <button
            type="button"
            onClick={retry}
            style={{
              marginTop: 12,
              padding: "10px 18px",
              borderRadius: 8,
              border: 0,
              background: "#006db1",
              color: "white",
              fontWeight: 600,
              cursor: "pointer",
            }}
          >
            Reintentar
          </button>
        </div>
      </body>
    </html>
  );
}
