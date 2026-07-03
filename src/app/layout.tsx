import type { Metadata, Viewport } from "next";
import { Inter, Space_Grotesk } from "next/font/google";
import "./globals.css";
import { DensityScript } from "./components/DensityScript";
import { ServiceWorkerRegistration } from "./components/ServiceWorkerRegistration";
import { InstallPrompt } from "./components/InstallPrompt";

const inter = Inter({
  variable: "--font-sans",
  subsets: ["latin"],
});

const spaceGrotesk = Space_Grotesk({
  variable: "--font-display",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "Tavò — Sistema operativo per la nightlife",
  description: "Tavò è il sistema operativo per locali e club: eventi, liste PR, accessi e prenotazioni in un’unica piattaforma.",
  manifest: "/manifest.webmanifest",
  icons: {
    icon: "/brand/icon-192.png",
    apple: "/brand/icon-192.png",
  },
  appleWebApp: {
    capable: true,
    title: "Tavò",
    statusBarStyle: "black-translucent",
  },
};

export const viewport: Viewport = {
  themeColor: "#0b0a08",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="it" className={`${inter.variable} ${spaceGrotesk.variable}`}>
      <head>
        <DensityScript />
      </head>
      <body>
        {children}
        <ServiceWorkerRegistration />
        <InstallPrompt />
      </body>
    </html>
  );
}
