import "./globals.css";
import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Bravat MKT Studio",
  description: "Supervisión de contenido y operaciones de marketing.",
  robots: { index: false, follow: false },
  icons: {
    icon: [
      { url: "/favicon.svg", sizes: "any", type: "image/svg+xml" },
      { url: "/favicon.ico", type: "image/x-icon" },
      { url: "/favicon-48x48.png", sizes: "48x48", type: "image/png" },
      { url: "/favicon-96x96.png", sizes: "96x96", type: "image/png" },
      { url: "/favicon-192x192.png", sizes: "192x192", type: "image/png" },
    ],
    shortcut: "/favicon.ico",
    apple: { url: "/apple-touch-icon.png", sizes: "180x180", type: "image/png" },
  },
};

export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="es-MX">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        {/* Este layout raíz del App Router carga las dos familias en todas las páginas. */}
        {/* eslint-disable-next-line @next/next/no-page-custom-font */}
        <link
          rel="stylesheet"
          href="https://fonts.googleapis.com/css2?family=Inter:wght@400..800&family=Plus+Jakarta+Sans:wght@500..800&display=swap"
        />
      </head>
      <body>
        <div className="aurora-bg" aria-hidden="true">
          <div className="aurora-grid" />
          <div className="aurora-orb o1" />
          <div className="aurora-orb o2" />
        </div>
        {children}
      </body>
    </html>
  );
}
