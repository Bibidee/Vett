import type { Metadata } from "next";
import Link from "next/link";
import "./globals.css";
import { Footer } from "@/components/Footer";

export const metadata: Metadata = {
  title: "Vett: check the claims in a token promotion",
  description: "Paste a Solana token promotion. Get per-claim verdicts from CoinGecko onchain data, with an onchain receipt.",
};
export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en"><body>
      <header className="top"><div className="wrap"><Link className="logo" href="/">Vett</Link><Link href="/method">Method</Link></div></header>
      <main className="wrap">{children}</main>
      <Footer />
    </body></html>
  );
}
