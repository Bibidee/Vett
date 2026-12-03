import { Suspense } from "react";
import Link from "next/link";
import { HomeForm } from "@/components/HomeForm";

export default function Home() {
  return (
    <>
      <h1>Check the claims in a token promotion</h1>
      <p>Paste a Solana token promotion. Vett pulls each checkable claim apart and compares it with CoinGecko onchain data and Solana RPC. Fixed rules decide Supported, Contradicted or Can’t verify; a language model never does. <Link href="/method">How it works</Link></p>
      <Suspense><HomeForm /></Suspense>
    </>
  );
}
