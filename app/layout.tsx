import "./globals.css";
import type { Metadata } from "next";
import { Analytics } from "@vercel/analytics/next";
import { Oswald, Barlow, Josefin_Sans, Limelight, Poiret_One, Federo, Bodoni_Moda, Italiana, Marcellus_SC, Syncopate } from "next/font/google";
import Nav from "@/components/Nav";
import Footer from "@/components/Footer";
import Chat from "@/components/Chat";
import StatusBar from "@/components/StatusBar";
import { THEME_BOOT } from "@/lib/themes";

const oswald = Oswald({ subsets: ["latin"], weight: ["500", "600", "700"], variable: "--font-oswald", display: "swap" });
const barlow = Barlow({ subsets: ["latin"], weight: ["400", "500", "600"], variable: "--font-barlow", display: "swap" });

// Art Deco type. Josefin Sans is the shared UI face; each theme gets its own headline face.
// Headline faces are not preloaded, so a browser only downloads the one its theme uses.
const josefin = Josefin_Sans({ subsets: ["latin"], weight: ["400", "600", "700"], variable: "--font-josefin", display: "swap" });
const limelight = Limelight({ subsets: ["latin"], weight: "400", variable: "--font-limelight", display: "swap", preload: false });
const poiret = Poiret_One({ subsets: ["latin"], weight: "400", variable: "--font-poiret", display: "swap", preload: false });
const federo = Federo({ subsets: ["latin"], weight: "400", variable: "--font-federo", display: "swap", preload: false });
const bodoni = Bodoni_Moda({ subsets: ["latin"], weight: "500", variable: "--font-bodoni", display: "swap", preload: false });
const italiana = Italiana({ subsets: ["latin"], weight: "400", variable: "--font-italiana", display: "swap", preload: false });
const marcellus = Marcellus_SC({ subsets: ["latin"], weight: "400", variable: "--font-marcellus", display: "swap", preload: false });
const syncopate = Syncopate({ subsets: ["latin"], weight: "700", variable: "--font-syncopate", display: "swap", preload: false });
const fontVars = [oswald, barlow, josefin, limelight, poiret, federo, bodoni, italiana, marcellus, syncopate].map((f) => f.variable).join(" ");

export const metadata: Metadata = { title: "Chroma Noir", description: "Parlamentum Player-Run Casino" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={fontVars} suppressHydrationWarning>
      <head><script dangerouslySetInnerHTML={{ __html: THEME_BOOT }} /></head>
      <body>
        <header><Nav /></header>
        <StatusBar />
        <main>{children}</main>
        <Chat />
        <Footer />
        <Analytics />
      </body>
    </html>
  );
}
