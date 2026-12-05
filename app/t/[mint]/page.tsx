import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { CaseFile } from "@/components/CaseFile";
import { isSolanaKey } from "@/lib/input";

export const metadata: Metadata = { title: "Token case file" };

export default async function TokenPage({ params, searchParams }: { params: Promise<{ mint: string }>; searchParams: Promise<{ w?: string }> }) {
  const { mint } = await params;
  const { w } = await searchParams;
  if (!isSolanaKey(mint)) notFound();
  return (
    <>
      <section className="card-hero">
        <span className="eyebrow signal">Token case file</span>
        <h1 className="card-title">What the data <span className="hlite">shows.</span></h1>
      </section>
      <CaseFile mint={mint} wallet={w && isSolanaKey(w) ? w : null} />
    </>
  );
}
