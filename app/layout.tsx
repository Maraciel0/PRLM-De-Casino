import "./globals.css";
import type { Metadata } from "next";
import { Analytics } from "@vercel/analytics/next";
import localFont from "next/font/local";
import Nav from "@/components/Nav";
import Footer from "@/components/Footer";
import Chat from "@/components/Chat";
import StatusBar from "@/components/StatusBar";
import LanguageProvider from "@/components/LanguageProvider";
import { THEME_BOOT } from "@/lib/themes";

const oswald = localFont({ src: [{ path: "./fonts/oswald-500-700.woff2", weight: "500 700" }], variable: "--font-oswald", display: "swap" });
const barlow = localFont({ src: [{ path: "./fonts/barlow-400.woff2", weight: "400" }, { path: "./fonts/barlow-500.woff2", weight: "500" }, { path: "./fonts/barlow-600.woff2", weight: "600" }], variable: "--font-barlow", display: "swap" });

// Fonts are stored in app/fonts (Latin subset, from Google Fonts, SIL Open Font License) so builds never
// depend on downloading them. Art Deco type: Josefin Sans is the shared UI face; each theme gets its own headline face.
// Headline faces are not preloaded, so a browser only downloads the one its theme uses.
const josefin = localFont({ src: [{ path: "./fonts/josefin-400-700.woff2", weight: "400 700" }], variable: "--font-josefin", display: "swap" });
const limelight = localFont({ src: [{ path: "./fonts/limelight-400.woff2", weight: "400" }], variable: "--font-limelight", display: "swap", preload: false });
const poiret = localFont({ src: [{ path: "./fonts/poiret-400.woff2", weight: "400" }], variable: "--font-poiret", display: "swap", preload: false });
const federo = localFont({ src: [{ path: "./fonts/federo-400.woff2", weight: "400" }], variable: "--font-federo", display: "swap", preload: false });
const bodoni = localFont({ src: [{ path: "./fonts/bodoni-500.woff2", weight: "500" }], variable: "--font-bodoni", display: "swap", preload: false });
const italiana = localFont({ src: [{ path: "./fonts/italiana-400.woff2", weight: "400" }], variable: "--font-italiana", display: "swap", preload: false });
const marcellus = localFont({ src: [{ path: "./fonts/marcellus-400.woff2", weight: "400" }], variable: "--font-marcellus", display: "swap", preload: false });
const syncopate = localFont({ src: [{ path: "./fonts/syncopate-700.woff2", weight: "700" }], variable: "--font-syncopate", display: "swap", preload: false });
const fontVars = [oswald, barlow, josefin, limelight, poiret, federo, bodoni, italiana, marcellus, syncopate].map((f) => f.variable).join(" ");

export const metadata: Metadata = { title: "Chroma Noir", description: "Parlamentum Player-Run Casino" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={fontVars} suppressHydrationWarning>
      <head><script dangerouslySetInnerHTML={{ __html: THEME_BOOT }} /></head>
      <body>
        <LanguageProvider>
          <header><Nav /></header>
          <StatusBar />
          <main>{children}</main>
          <Chat />
          <Footer />
          <Analytics />
        </LanguageProvider>
      </body>
    </html>
  );
}
