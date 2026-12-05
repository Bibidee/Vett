import type { Metadata, Viewport } from "next";
import Link from "next/link";
import "./globals.css";
import { Brand } from "@/components/Brand";
import { Footer } from "@/components/Footer";
import { TgIcon } from "@/components/Icons";
import { ConnectButton } from "@/components/WalletConnect";
import { GeistMono, GeistSans } from "@/lib/fonts";
import { env } from "@/lib/env";
import { TELEGRAM_URL } from "@/lib/present";

const title = "Vett: shills make promises, the chain keeps receipts";
const description = "Connect a Solana wallet for a case file on every token you hold, or paste a promotion: each claim is checked against Coingecko onchain data and Solana by fixed rules, with a receipt on Solana.";
export const metadata: Metadata = {
  metadataBase: env.baseUrl ? new URL(env.baseUrl) : undefined,
  title: { default: title, template: "%s · Vett" }, description,
  openGraph: { type: "website", siteName: "Vett", title, description }, twitter: { card: "summary_large_image", title, description },
};
export const viewport: Viewport = { width: "device-width", initialScale: 1, themeColor: "#141414" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${GeistSans.variable} ${GeistMono.variable}`}><body>
      <a href="#main" className="btn sm" style={{ position: "absolute", left: -9999 }}>Skip to content</a>
      <header className="top"><div className="wrap">
        <Brand />
        <nav className="nav" aria-label="Main">
          <Link className="hide-sm" href="/#check">Check a promo</Link>
          <Link className="hide-sm" href="/#verify">Verify</Link>
          <Link className="hide-sm" href="/ledger">Ledger</Link>
          <Link className="hide-sm" href="/method">Method</Link>
          <a className="btn sm ghost" href={TELEGRAM_URL} aria-label="Open the Telegram bot"><TgIcon /></a>
          <ConnectButton />
        </nav>
      </div></header>
      <main id="main" className="wrap">{children}</main>
      <Footer />
    </body></html>
  );
}
