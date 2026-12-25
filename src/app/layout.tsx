import type { Metadata, Viewport } from "next";
import { Mukta, Tiro_Devanagari_Hindi } from "next/font/google";
import Link from "next/link";
import { connection } from "next/server";
import type { ReactNode } from "react";
import { Logo } from "@/components/art";
import { Header, Tabs } from "@/components/chrome";
import "./globals.css";

const tiro = Tiro_Devanagari_Hindi({ weight: "400", subsets: ["latin"], variable: "--font-tiro", display: "swap" });
const mukta = Mukta({ weight: ["400", "500", "600", "700"], subsets: ["latin"], variable: "--font-mukta", display: "swap" });

export const metadata: Metadata = {
  title: { default: "RaktRelay: find blood near you in India", template: "%s | RaktRelay" },
  description: "Check live blood stock at licensed blood centres across India, ask matching donors nearby, and find upcoming blood camps.",
};
export const viewport: Viewport = { width: "device-width", initialScale: 1, themeColor: "#fffbfb" };

export default async function Layout({ children }: { children: ReactNode }) {
  // Every page is made fresh. Pages built ahead of time are kept by phones for an hour, so they showed old menus after an update.
  await connection();
  return (
    <html lang="en-IN" data-scroll-behavior="smooth" className={`${tiro.variable} ${mukta.variable}`}>
      <body>
        <a className="skip" href="#main">Skip to content</a>
        <Header />
        <main id="main">{children}</main>
        <footer className="foot">
          <Link href="/" className="logo"><Logo /></Link>
          <p>Stock and camps come from the government portal eRaktKosh and can change quickly, so call before you travel. Donors are never paid, and blood is only given at licensed blood centres. In an emergency, call 108.</p>
          <Link href="/privacy">Privacy</Link>
        </footer>
        <Tabs />
      </body>
    </html>
  );
}
