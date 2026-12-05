import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { CardView } from "@/components/CardView";
import { env } from "@/lib/env";
import { store } from "@/lib/services";
import { publicCheck } from "@/lib/view";

export const dynamic = "force-dynamic";
async function load(id: string) {
  if (!/^[0-9A-HJKMNP-TV-Z]{26}$/.test(id)) return null;
  const c = await store().getCheck(id);
  return c ? publicCheck(c, await store().getReceipt(id), env.network) : null;
}
export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const c = await load((await params).id);
  const chk = c ? c.claims.filter((x) => x.type !== "other") : [];
  if (!c || !chk.length) return { title: "Vett check" };
  const n = chk.length, bad = chk.filter((x) => x.verdict === "contradicted").length;
  const title = `${n} claim${n === 1 ? "" : "s"} checked: ${bad} contradicted`;
  const description = "Checked with Vett against Coingecko onchain data and Solana. On-chain data powered by Coingecko API · point-in-time data, not investment advice.";
  return { title, description, openGraph: { title, description }, twitter: { card: "summary_large_image", title, description } };
}
export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const c = await load((await params).id);
  if (!c) notFound();
  return <CardView initial={c} url={`${env.baseUrl || "https://the-vett.vercel.app"}/c/${c.id}`} />;
}
