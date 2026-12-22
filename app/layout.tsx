import "./globals.css";
import type { Metadata } from "next";
export const metadata: Metadata = {
  title: "Bravat MKT Studio",
  description: "Supervisión de contenido y operaciones de marketing.",
  robots: { index: false, follow: false },
};
export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="es-MX">
      <body>{children}</body>
    </html>
  );
}
