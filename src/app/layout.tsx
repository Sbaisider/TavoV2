import type { Metadata } from "next";
import { Inter, Space_Grotesk } from "next/font/google";
import "./globals.css";
import { DensityScript } from "./components/DensityScript";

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
      <body>{children}</body>
    </html>
  );
}
