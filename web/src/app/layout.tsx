import type { Metadata, Viewport } from "next";
import { Manrope } from "next/font/google";
import "./globals.css";
import { ruta } from "@/shared/config/base";
import { Marco } from "./marco";
import { RegistroSW } from "./registro-sw";

// Una sola familia, como INROCONTA: la jerarquía se arma con peso y tamaño.
const manrope = Manrope({ variable: "--font-manrope", subsets: ["latin"], weight: ["400", "500", "600", "700", "800"] });

export const metadata: Metadata = {
  title: "INROMEMOS",
  description: "Memorandums, rendiciones de caja chica y viáticos de INROPRIN.",
  icons: { icon: ruta("inroprin-marca.svg"), apple: ruta("icono-192.png") },
  manifest: ruta("manifest.webmanifest"),
  appleWebApp: { capable: true, title: "INROMEMOS", statusBarStyle: "default" },
};

export const viewport: Viewport = { themeColor: "#006db1" };

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="es" className={`${manrope.variable} h-full antialiased`}>
      <body className="min-h-full flex flex-col font-sans">
        <Marco>{children}</Marco>
        <RegistroSW />
      </body>
    </html>
  );
}
