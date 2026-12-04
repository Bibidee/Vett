import type { Metadata, Viewport } from "next";
import Link from "next/link";
import "./globals.css";
import { Brand } from "@/components/Brand";
import { Footer } from "@/components/Footer";
import { GeistMono, GeistSans, serif } from "@/lib/fonts";
import { env } from "@/lib/env";

const title = "Vett: check the claims in a Solana token promotion";
const description = "Paste a token promo. Every claim is checked against CoinGecko onchain data and Solana, by fixed rules, with a receipt on Solana.";
export const metadata: Metadata = {
  metadataBase: env.baseUrl ? new URL(env.baseUrl) : undefined,
  title: { default: title, template: "%s · Vett" }, description,
  openGraph: { type: "website", siteName: "Vett", title, description }, twitter: { card: "summary", title, description },
};
export const viewport: Viewport = { width: "device-width", initialScale: 1, themeColor: "#f5f3ee" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${GeistSans.variable} ${GeistMono.variable} ${serif.variable}`}><body>
      <header className="top"><div className="wrap">
        <Brand />
        <nav className="nav" aria-label="Main"><Link className="hide-sm" href="/#how">How it works</Link><Link href="/method">Method</Link><Link className="btn sm primary" href="/#check">Check a promo</Link></nav>
      </div></header>
      <main className="wrap">{children}</main>
      <Footer />
    </body></html>
  );
}
