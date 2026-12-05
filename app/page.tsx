import { Suspense } from "react";
import Link from "next/link";
import { CountUp } from "@/components/CountUp";
import { DotHero } from "@/components/DotHero";
import { HomeForm } from "@/components/HomeForm";
import { Arrow, GhIcon, TgIcon } from "@/components/Icons";
import { Reveal } from "@/components/Reveal";
import { TamperLab } from "@/components/TamperLab";
import { WalletPicker } from "@/components/WalletConnect";
import { COMMON_PROMISES } from "@/lib/casefile";
import { env } from "@/lib/env";
import { GITHUB_URL, ICON, TELEGRAM_BOT, TELEGRAM_URL, WORD, short, shows, solscan } from "@/lib/present";
import { services } from "@/lib/showcase";
import type { RecentCheck, Stats } from "@/lib/store";
import { renderCard } from "@/lib/telegram";
import type { PublicCheck } from "@/lib/view";

export const dynamic = "force-dynamic";

const REAL_KINDS = new Set(["user_web", "user_telegram", "collected_public"]);
async function load(): Promise<{ stats: Stats | null; feed: RecentCheck[]; example: PublicCheck | null; lab: { id: string; signature: string; network: string; other: string | null } | null }> {
  try {
    const s = services();
    const [stats, recent, example, lab] = await Promise.all([s.stats(), s.recent(40), s.example(), s.lab()]);
    // The home feed shows real checks only (users, collected public promotions), never builder tests or demos.
    return { stats, feed: recent.filter((r) => REAL_KINDS.has(r.sourceKind as string)).slice(0, 6), example, lab };
  } catch { return { stats: null, feed: [], example: null, lab: null }; }
}
const ago = (iso: string) => {
  const m = Math.max(0, Math.round((Date.now() - Date.parse(iso)) / 60000));
  return m < 1 ? "just now" : m < 60 ? `${m} min ago` : m < 1440 ? `${Math.round(m / 60)} h ago` : `${Math.round(m / 1440)} d ago`;
};
const usd = (n: number) => n >= 1e6 ? `$${(n / 1e6).toFixed(1)}M` : n >= 1e3 ? `$${Math.round(n / 1e3)}k` : `$${n.toFixed(2)}`;

const PIPE = [
  { n: "01", t: "Read", d: "A model splits the promo into typed claims. Each must quote the text word for word, or it is dropped. It never sees data or gives a verdict.", chips: ["forced tool call", "verbatim spans", "negation & modality guard"] },
  { n: "02", t: "Fetch", d: "Live evidence from Coingecko’s onchain API and Solana RPC, with the request path and read time kept for every value.", chips: ["token info", "pools", "liquidity events", "getAccountInfo"] },
  { n: "03", t: "Rule", d: "Pure, versioned functions decide. Missing, stale or out-of-scope data can only give Can’t verify.", chips: [`rules v${env.rulesVersion}`, "golden-tested", "no scores"] },
  { n: "04", t: "Seal", d: "The card is canonicalised, hashed and written to Solana with the Memo program, bound to its signer and network.", chips: ["RFC 8785", "SHA-256", "SPL Memo", "vett:v2"] },
];

export default async function Home() {
  const { stats, feed, example, lab } = await load();
  const decided = stats ? stats.supported + stats.contradicted : 0;
  const chart = (example?.context?.chart ?? []) as [number, number][];
  const removed = example?.claims.find((c) => c.type === "liquidity_no_removal" && c.verdict === "contradicted");
  const holders = example?.claims.find((c) => c.type === "holder_count");
  const removedUsd = removed?.actual && typeof (removed.actual as Record<string, unknown>).removedUsd === "number" ? (removed.actual as Record<string, number>).removedUsd : null;
  const tgText = example ? renderCard(example, env.baseUrl || "https://vett-orcin.vercel.app") : null;

  return (
    <>
      <section className="h2-hero">
        {example && chart.length > 3 && (
          <DotHero lines={["LP LOCKED", "NO LP REMOVED", "5K HOLDERS"]} candles={chart}
            caption={{ says: "“LP locked 100%, no LP removed, 5k holders”", shows: `${removedUsd ? `${usd(removedUsd)} of liquidity pulled` : "liquidity pulled"}${holders?.actual ? ` · ${(holders.actual as Record<string, unknown>).holdersCount} holders` : ""} · ${example.context?.symbol ? `$${example.context.symbol}` : short(example.tokenAddress)}, 3 Dec 2026` }} />
        )}
        <div className="h2-grid">
          <div>
            <span className="eyebrow signal">Solana · Coingecko onchain data · receipts on Solana</span>
            <h1>Shills make promises.<br /><span className="hlite">The chain keeps receipts.</span></h1>
            <p className="lede">Connect your wallet and Vett opens a <b>case file</b> on every token you hold: is the liquidity still there, can more be minted, who holds the supply. Paste any promo and each claim is checked against <b>live onchain data</b> by fixed rules, then sealed on Solana.</p>
            <div className="hero-ctas">
              <Link className="btn primary" href="#check">Check a promo <Arrow /></Link>
              <a className="btn" href={TELEGRAM_URL}><TgIcon /> Use it in Telegram</a>
            </div>
          </div>
          <div className="panel open-case">
            <div className="panel-head"><span className="eyebrow">Open your case files</span><span className="small mono">read-only</span></div>
            <div className="panel-body"><WalletPicker /></div>
          </div>
        </div>
      </section>

      {stats && (
        <Reveal className="stats">
          <div className="stat"><CountUp value={stats.checks} /><span>promos checked</span></div>
          <div className="stat"><CountUp value={stats.claims} /><span>claims tested</span></div>
          <div className="stat"><CountUp value={decided ? Math.round((stats.contradicted / decided) * 100) : 0} suffix="%" /><span>of decided claims contradicted by the data</span></div>
          <div className="stat"><CountUp value={stats.receipts} /><span>receipts on Solana {stats.lastReceipt && <> · <a href={solscan("tx", stats.lastReceipt.signature, stats.lastReceipt.network)}>latest ↗</a></>}</span></div>
        </Reveal>
      )}

      <section className="section" id="wallet">
        <div className="split">
          <Reveal className="section-head">
            <span className="eyebrow">01 · Your wallet</span>
            <h2>Every token you hold, <em>on trial.</em></h2>
            <p>For each token, Vett tests the promises almost every Solana promotion makes, using the same rules as a promo check. No score, no “safe” badge: each line says what the data shows, or that it can’t tell.</p>
            <ul className="promises">{COMMON_PROMISES.map((p) => <li key={p.id}>“{p.says}”</li>)}</ul>
          </Reveal>
          {example && (
            <Reveal className="panel casefile" delay={100}>
              <div className="cf-tab">CASE FILE · {example.context?.symbol ? `$${example.context.symbol}` : short(example.tokenAddress)}</div>
              <div className="cf-head">
                <div><span className="lbl">Token</span><span className="mono">{short(example.tokenAddress, 6)}</span></div>
                <div><span className="lbl">Read</span><span className="mono">{new Date(example.createdAt).toISOString().slice(0, 16).replace("T", " ")} UTC</span></div>
              </div>
              <ul className="cf-lines">
                {example.claims.map((c, i) => (
                  <li key={i}><span className="cf-says">“{c.span}”</span><span className={`stamp ${c.verdict}`}>{ICON[c.verdict]} {WORD[c.verdict]}</span><span className="cf-shows">{shows(c)}</span></li>
                ))}
              </ul>
              <div className="cf-foot"><span className="small">Example: a real token after a liquidity pull. The promo text was written by Vett’s builder.</span><Link href={`/c/${example.id}`}>Open the full card →</Link></div>
            </Reveal>
          )}
        </div>
      </section>

      <section className="section" id="check">
        <Reveal className="section-head"><span className="eyebrow">02 · Check a promo</span><h2>Paste the <em>promo.</em></h2><p>No account, no wallet needed. A check takes a few seconds and gives you a permanent card with every source and a receipt on Solana.</p></Reveal>
        <div className="grid-2">
          <Reveal className="panel"><div className="panel-head"><span className="eyebrow">New check</span><span className="small mono">20 / hour</span></div><div className="panel-body"><Suspense><HomeForm /></Suspense></div></Reveal>
          <Reveal className="panel" delay={120}>
            <div className="panel-head"><span className="eyebrow">Or in Telegram</span><a className="small" href={TELEGRAM_URL}>@{TELEGRAM_BOT} ↗</a></div>
            <div className="panel-body" style={{ display: "grid", gap: 16 }}>
              <div className="tg" aria-label="What the bot posts (real output for the example check)">
                <div className="tg-head"><span className="tg-ava" aria-hidden>V</span><div><div style={{ fontWeight: 600, fontSize: 14 }}>Vett</div><div className="small" style={{ fontSize: 12 }}>bot</div></div></div>
                <div className="tg-body">
                  <div className="bubble out"><div className="q">LP locked 100%, no LP removed…</div>/check<time>12:04</time></div>
                  {tgText && <div className="bubble in">{tgText}<time>12:04</time></div>}
                </div>
              </div>
              <ol className="tg-steps">
                <li>Add <a href={TELEGRAM_URL}>@{TELEGRAM_BOT}</a> to your group.</li>
                <li>Reply <code>/check</code> to any promotion.</li>
                <li>In a DM: <code>/check &lt;address&gt; &lt;promo text&gt;</code></li>
              </ol>
            </div>
          </Reveal>
        </div>
      </section>

      {lab && (
        <section className="section" id="verify">
          <Reveal className="section-head"><span className="eyebrow">03 · Verify</span><h2>Don’t trust the card. <em>Break it.</em></h2><p>Every card’s SHA-256 is written to Solana. Tamper with a real sealed card the way a dishonest publisher would, and watch the exact check that catches it.</p></Reveal>
          <Reveal className="panel lab-panel">
            <div className="panel-head"><span className="eyebrow">Real sealed card · {short(lab.id, 6)}</span><a className="small" href={solscan("tx", lab.signature, lab.network)}>receipt on Solscan ({lab.network}) ↗</a></div>
            <div className="panel-body"><TamperLab id={lab.id} signature={lab.signature} network={lab.network} otherSignature={lab.other} /></div>
          </Reveal>
        </section>
      )}

      <section className="section" id="how">
        <Reveal className="section-head"><span className="eyebrow">04 · How it works</span><h2>A model reads. <em>Rules decide.</em></h2></Reveal>
        <div className="pipe">
          {PIPE.map((p, i) => (
            <Reveal key={p.n} className="panel stage" delay={i * 90}><span className="n">{p.n}</span><h3>{p.t}</h3><p>{p.d}</p><div className="chips">{p.chips.map((c) => <span key={c} className="chip">{c}</span>)}</div></Reveal>
          ))}
        </div>
        <p className="small" style={{ marginTop: 16 }}>Every threshold, limit and coverage test: <Link href="/method">Method</Link>.</p>
      </section>

      {feed.length > 0 && (
        <section className="section" id="latest">
          <Reveal className="section-head"><span className="eyebrow">05 · Live</span><h2>What people <em>checked.</em></h2><p>Real checks only, newest first. They add up in the <Link href="/ledger">Shill Ledger</Link>.</p></Reveal>
          <Reveal className="panel">
            <ul className="feed">
              {feed.map((c) => (
                <li key={c.id} className="feed-row">
                  <Link className="q" href={`/c/${c.id}`}>“{c.inputText}”</Link>
                  <span className="tally" aria-label={`${c.counts.supported} supported, ${c.counts.contradicted} contradicted, ${c.counts.cant_verify} can't verify`}>
                    <span className="t-ok">✓ {c.counts.supported}</span><span className="t-bad">× {c.counts.contradicted}</span><span className="t-cv">? {c.counts.cant_verify}</span>
                  </span>
                  <span className="feed-meta"><span>token <a href={solscan("token", c.tokenAddress, "mainnet-beta")}>{short(c.tokenAddress)}</a></span><span>{ago(c.createdAt)}</span><Link href={`/c/${c.id}`}>open card →</Link></span>
                </li>
              ))}
            </ul>
          </Reveal>
        </section>
      )}

      <section className="section">
        <div className="guar">
          {[
            ["No AI verdicts", "The model has one tool and no data. Numbers come only from Coingecko and Solana."],
            ["Missing ≠ wrong", "A timeout, a null field or stale holder data gives Can’t verify, never Contradicted."],
            ["Data, not people", "Cards describe what the data shows. No scores, no labels, no advice."],
            ["Read-only wallet", "Connecting shares your public address only. Vett never asks you to sign anything."],
          ].map(([t, d], i) => <Reveal key={t} className="panel" delay={i * 80}><b>{t}</b><p>{d}</p></Reveal>)}
        </div>
      </section>

      <Reveal className="band">
        <h2>Before you ape, <em>vett it.</em></h2>
        <p>Open your wallet’s case files, paste a promo, or reply <span className="kbd">/check</span> in your Telegram group.</p>
        <div className="actions"><Link className="btn primary" href="#wallet">Open my case files <Arrow /></Link><a className="btn" href={TELEGRAM_URL}><TgIcon /> Telegram bot</a><a className="btn" href={GITHUB_URL}><GhIcon /> Source</a></div>
      </Reveal>
    </>
  );
}
