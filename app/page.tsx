import { Suspense } from "react";
import Link from "next/link";
import { HomeForm } from "@/components/HomeForm";
import { store } from "@/lib/services";
import type { RecentCheck } from "@/lib/store";

export const dynamic = "force-dynamic";

async function recent(): Promise<RecentCheck[]> {
  try { return await store().listRecent(6); } catch { return []; }
}
const ago = (iso: string) => {
  const m = Math.round((Date.now() - Date.parse(iso)) / 60000);
  return m < 60 ? `${m} min ago` : m < 1440 ? `${Math.round(m / 60)} h ago` : `${Math.round(m / 1440)} d ago`;
};

export default async function Home() {
  const feed = await recent();
  return (
    <>
      <section className="hero">
        <div>
          <div className="eyebrow">Claim checker · Solana · Data by Coingecko API</div>
          <h1 style={{ marginTop: 18 }}>Promoters make claims.<br /><em>Vett checks them.</em></h1>
          <p className="lede">“LP burned, dev holds 0%, 5k holders, renounced.” Paste the promo and get every claim back as <strong>Supported</strong>, <strong>Contradicted</strong> or <strong>Can’t verify</strong>, with the numbers, where they came from, and a receipt on Solana.</p>
          <div className="pillars" aria-label="Guarantees">
            <span className="pillar">AI never decides a verdict</span>
            <span className="pillar">Missing data ≠ Contradicted</span>
            <span className="pillar">Every card hashed on Solana</span>
          </div>
        </div>
        <div className="sheet" id="check">
          <div className="sheet-head"><span className="eyebrow">New check</span><span className="small">No account needed</span></div>
          <div className="sheet-body"><Suspense><HomeForm /></Suspense></div>
        </div>
      </section>

      <section className="section" id="how">
        <div className="section-head"><h2>How a check <em>works</em></h2><Link href="/method">Read the full method →</Link></div>
        <ol className="steps" style={{ listStyle: "none", padding: 0, margin: 0 }}>
          {[
            ["01", "Paste", "Drop in the promo text and token address, on the web or by replying /check in Telegram."],
            ["02", "Split", "The text is broken into typed claims. Each one must quote the promo word for word."],
            ["03", "Check", "Live CoinGecko onchain data and Solana RPC go through fixed, versioned rules. No model judges."],
            ["04", "Seal", "The card is hashed and the hash is written to Solana. Anyone can recompute it and compare."],
          ].map(([n, t, d]) => (
            <li key={n} className="sheet step"><div className="n">{n}</div><h3>{t}</h3><p>{d}</p></li>
          ))}
        </ol>
      </section>

      <section className="section">
        <div className="section-head"><h2>Latest <em>checks</em></h2><span className="small">Real checks, live data at the time of each check</span></div>
        <div className="sheet">
          {feed.length === 0 ? <p className="sheet-body small">No checks yet. Be the first.</p> : (
            <ul className="feed">
              {feed.map((c) => (
                <li key={c.id}><Link href={`/c/${c.id}`}>
                  <span className="q">“{c.inputText}”</span>
                  <span className="tally" aria-label={`${c.counts.supported} supported, ${c.counts.contradicted} contradicted, ${c.counts.cant_verify} can't verify`}>
                    <span className="t-ok">✓ {c.counts.supported}</span><span className="t-bad">× {c.counts.contradicted}</span><span className="t-cv">? {c.counts.cant_verify}</span>
                  </span>
                  <span className="small mono">{c.tokenAddress.slice(0, 4)}…{c.tokenAddress.slice(-4)} · {ago(c.createdAt)}</span>
                </Link></li>
              ))}
            </ul>
          )}
        </div>
      </section>
    </>
  );
}
