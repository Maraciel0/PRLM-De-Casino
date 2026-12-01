import "./globals.css";
import type { Metadata } from "next";
import { Analytics } from "@vercel/analytics/next";
import { Oswald, Barlow, Poiret_One, Josefin_Sans, Cinzel } from "next/font/google";
import Nav from "@/components/Nav";
import Footer from "@/components/Footer";
import Chat from "@/components/Chat";
import { THEME_BOOT } from "@/lib/themes";

const oswald = Oswald({ subsets: ["latin"], weight: ["500", "600", "700"], variable: "--font-oswald", display: "swap" });
const barlow = Barlow({ subsets: ["latin"], weight: ["400", "500", "600"], variable: "--font-barlow", display: "swap" });
const poiret = Poiret_One({ subsets: ["latin"], weight: "400", variable: "--font-poiret", display: "swap" });
const josefin = Josefin_Sans({ subsets: ["latin"], weight: ["400", "500", "600", "700"], variable: "--font-josefin", display: "swap" });
const cinzel = Cinzel({ subsets: ["latin"], weight: ["400", "600"], variable: "--font-cinzel", display: "swap" });

export const metadata: Metadata = { title: "Chroma Noir", description: "Parlamentum Player-Run Casino" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${oswald.variable} ${barlow.variable} ${poiret.variable} ${josefin.variable} ${cinzel.variable}`} suppressHydrationWarning>
      <head><script dangerouslySetInnerHTML={{ __html: THEME_BOOT }} /></head>
      <body>
        <header><Nav /></header>
        <main>{children}</main>
        <Chat />
        <Footer />
        <Analytics />
      </body>
    </html>
  );
}
