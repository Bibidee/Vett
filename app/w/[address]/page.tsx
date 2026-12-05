import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { WalletView } from "@/components/WalletView";
import { isSolanaKey } from "@/lib/input";
import { solscan } from "@/lib/present";

export const metadata: Metadata = { title: "Wallet case files", robots: { index: false } };

export default async function WalletPage({ params }: { params: Promise<{ address: string }> }) {
  const { address } = await params;
  if (!isSolanaKey(address)) notFound();
  return (
    <>
      <section className="card-hero">
        <span className="eyebrow signal">Wallet · read-only</span>
        <h1 className="card-title">Case files</h1>
        <div className="card-meta">
          <span>{address}</span>
          <a href={solscan("account", address, "mainnet-beta")}>Solscan ↗</a>
          <span>Vett reads public token balances only. Nothing is stored or signed.</span>
        </div>
      </section>
      <WalletView address={address} />
    </>
  );
}
