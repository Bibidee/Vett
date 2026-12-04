import { Suspense } from "react";
import Link from "next/link";
import { CountUp } from "@/components/CountUp";
import { HomeForm } from "@/components/HomeForm";
import { Arrow, GhIcon, TgIcon } from "@/components/Icons";
import { Reveal } from "@/components/Reveal";
import { Scanner, type ScanData } from "@/components/Scanner";
import { env } from "@/lib/env";
import { GITHUB_URL, TELEGRAM_BOT, TELEGRAM_URL, short, shows, solscan } from "@/lib/present";
import { store } from "@/lib/services";
import type { RecentCheck, Stats } from "@/lib/store";
import { renderCard } from "@/lib/telegram";
import { publicCheck, type PublicCheck } from "@/lib/view";

export const dynamic = "force-dynamic";

async function load(): Promise<{ stats: Stats | null; feed: RecentCheck[]; showcase: PublicCheck | null }> {
  try {
    const [stats, feed] = await Promise.all([store().stats(), store().listRecent(8)]);
    // Showcase = the most recent real check with at least three claims (falls back to the latest).
    const pick = feed.find((f) => f.counts.supported + f.counts.contradicted + f.counts.cant_verify >= 3) ?? feed[0];
    let showcase: PublicCheck | null = null;
    if (pick) { const c = await store().getCheck(pick.id); if (c) showcase = publicCheck(c, await store().getReceipt(pick.id), env.network); }
    return { stats, feed, showcase };
  } catch { return { stats: null, feed: [], showcase: null }; }
}
const ago = (iso: string) => {
  const m = Math.max(0, Math.round((Date.now() - Date.parse(iso)) / 60000));
  return m < 1 ? "just now" : m < 60 ? `${m} min ago` : m < 1440 ? `${Math.round(m / 60)} h ago` : `${Math.round(m / 1440)} d ago`;
};

const PIPE = [
  { n: "01", t: "Read", d: "The promo is split into typed claims. Every claim must quote the text word for word, or it is dropped.", chips: ["record_claims (forced tool)", "verbatim span check", "≤ 12 claims"] },
  { n: "02", t: "Fetch", d: "Live evidence for the token, with the request path and read time stored for every value.", chips: ["/tokens/{addr}/info", "/tokens/{addr}/pools", "/pools/{pool}", "/pools/{pool}/liquidity_events", "Solana getAccountInfo"] },
  { n: "03", t: "Rule", d: "Five pure, versioned functions decide. Missing or stale data can only give Can’t verify.", chips: ["R-LIQ", "R-DEV", "R-AUTH", "R-HOLD", "R-TOP10"] },
  { n: "04", t: "Seal", d: "The card is canonicalised, hashed, and the hash is written to Solana so anyone can check it later.", chips: ["RFC 8785 JCS", "SHA-256", "SPL Memo", "vett:v1:{id}:{hash}"] },
];
// Each gauge is a worked example of the real thresholds in lib/rules (widths are proportional to the axis shown).
const GAUGES = [
  { id: "R-DEV", name: "“Dev holds ≤ 2%”", d: "Developer wallet and holding from Coingecko token info.", zones: [["ok", 2.5, "Supported ≤ 2.5%"], ["cv", 1.5, "band"], ["bad", 6, "Contradicted ≥ 4%"]], axis: ["0%", "2.5", "4", "10%"] },
  { id: "R-HOLD", name: "“5k+ holders”", d: "Holder count; a contradiction needs data updated in the last 24 h.", zones: [["bad", 4, "Contradicted < 4,000"], ["cv", 1, "band"], ["ok", 3, "Supported ≥ 5,000"]], axis: ["0", "4,000", "5,000", "8,000"] },
  { id: "R-TOP10", name: "“Top 10 hold < 30%”", d: "Distribution share of the 10 largest wallets, also freshness-gated.", zones: [["ok", 30, "Supported ≤ 30%"], ["cv", 5, "band"], ["bad", 25, "Contradicted ≥ 35%"]], axis: ["0%", "30", "35", "60%"] },
  { id: "R-LIQ", name: "“LP burned”", d: "Locked-liquidity % and, on PumpSwap / Meteora DAMM v2, remove events.", zones: [["bad", 50, "Contradicted ≤ 50%"], ["cv", 45, "Can’t verify"], ["ok", 5, "✓ ≥95"]], axis: ["0%", "50", "95", "100%"] },
] as const;

export default async function Home() {
  const { stats, feed, showcase } = await load();
  const scan: ScanData | null = showcase && showcase.claims.length ? {
    id: showcase.id, text: showcase.text, token: showcase.tokenAddress, createdAt: showcase.createdAt,
    claims: showcase.claims.map((c) => ({ span: c.span, verdict: c.verdict, shows: shows(c) })),
  } : null;
  const decided = stats ? stats.supported + stats.contradicted : 0;
  const tgText = showcase ? renderCard(showcase, env.baseUrl || "https://vett-orcin.vercel.app") : null;

  return (
    <>
      <section className="hero">
        <div>
          <span className="hero-pill"><span className="live">Live</span> Long Tail hackathon · On-chain data powered by Coingecko API</span>
          <h1><span className="says">The promo says.</span>The chain <em>shows.</em></h1>
          <p className="lede">“LP burned, dev holds 0%, 5k holders, renounced.” Vett splits a Solana token promo into claims and checks each one against <b>live Coingecko onchain data</b> and <b>Solana</b>. Fixed rules return <b>Supported</b>, <b>Contradicted</b> or <b>Can’t verify</b>, and every result is sealed on Solana.</p>
          <div className="hero-ctas">
            <Link className="btn primary" href="#check">Check a promo <Arrow /></Link>
            <a className="btn" href={TELEGRAM_URL}><TgIcon /> Use it in Telegram</a>
          </div>
        </div>
        {scan ? <Scanner data={scan} /> : <div className="panel panel-body small">No checks yet: run the first one below.</div>}
      </section>

      {stats && (
        <Reveal className="stats" >
          <div className="stat"><CountUp value={stats.checks} /><span>checks run</span></div>
          <div className="stat"><CountUp value={stats.claims} /><span>claims tested</span></div>
          <div className="stat"><CountUp value={decided ? Math.round((stats.contradicted / decided) * 100) : 0} suffix="%" /><span>of decided claims contradicted by data</span></div>
          <div className="stat"><CountUp value={stats.receipts} /><span>receipts on Solana {stats.lastReceipt && <> · <a href={solscan("tx", stats.lastReceipt.signature, stats.lastReceipt.network)}>latest ↗</a></>}</span></div>
        </Reveal>
      )}

      <section className="section" id="check">
        <Reveal className="section-head"><span className="eyebrow">01 · Run a check</span><h2>Paste the <em>promo.</em></h2><p>No account, no wallet. A check takes a few seconds and gives you a permanent, shareable card.</p></Reveal>
        <div className="grid-2">
          <Reveal className="panel"><div className="panel-head"><span className="eyebrow">New check</span><span className="small mono">20 / hour per IP</span></div><div className="panel-body"><Suspense><HomeForm /></Suspense></div></Reveal>
          <Reveal className="panel" delay={120}>
            <div className="panel-head"><span className="eyebrow">Or in Telegram</span><a className="small" href={TELEGRAM_URL}>@{TELEGRAM_BOT} ↗</a></div>
            <div className="panel-body" style={{ display: "grid", gap: 16 }}>
              <div className="tg" aria-label="What the bot posts (real output for the latest check)">
                <div className="tg-head"><span className="tg-ava" aria-hidden>V</span><div><div style={{ fontWeight: 600, fontSize: 14 }}>Vett</div><div className="small" style={{ fontSize: 12 }}>bot</div></div></div>
                <div className="tg-body">
                  <div className="bubble out"><div className="q">{showcase ? showcase.text.slice(0, 80) : "LP burned, dev holds 0%…"}</div>/check<time>12:04</time></div>
                  {tgText && <div className="bubble in">{tgText}<time>12:04</time></div>}
                </div>
              </div>
              <ol className="tg-steps">
                <li>Add <a href={TELEGRAM_URL}>@{TELEGRAM_BOT}</a> to your group.</li>
                <li>Reply <code>/check</code> to any promotion.</li>
                <li>In a DM: <code>/check &lt;address&gt; &lt;promo text&gt;</code></li>
              </ol>
              <a className="btn" href={TELEGRAM_URL}><TgIcon /> Open @{TELEGRAM_BOT}</a>
            </div>
          </Reveal>
        </div>
      </section>

      <section className="section" id="how">
        <Reveal className="section-head"><span className="eyebrow">02 · How it works</span><h2>A model reads. <em>Rules decide.</em></h2><p>The language model only turns text into typed claims. It never sees the data and never gives a verdict. Everything after that is deterministic and logged.</p></Reveal>
        <div className="pipe">
          <svg className="pipe-line" preserveAspectRatio="none" viewBox="0 0 100 2" aria-hidden><line x1="0" y1="1" x2="100" y2="1" /></svg>
          {PIPE.map((p, i) => (
            <Reveal key={p.n} className="panel stage" delay={i * 90}><span className="n">{p.n}</span><h3>{p.t}</h3><p>{p.d}</p><div className="chips">{p.chips.map((c) => <span key={c} className="chip">{c}</span>)}</div></Reveal>
          ))}
        </div>
      </section>

      <section className="section">
        <Reveal className="section-head"><span className="eyebrow">03 · Rules v{env.rulesVersion}</span><h2>The thresholds, <em>in the open.</em></h2><p>Between the lines is always Can’t verify. Authority claims use Solana RPC directly: null is Supported, set is Contradicted.</p></Reveal>
        <div className="rules">
          {GAUGES.map((g, i) => (
            <Reveal key={g.id} className="panel rule" delay={i * 70}>
              <div className="rule-top"><span className="id">{g.id}</span><span className="small">example claim</span></div>
              <h3 style={{ marginTop: 10, fontFamily: "var(--serif)", fontWeight: 400, fontSize: 28 }}>{g.name}</h3>
              <p>{g.d}</p>
              <div className="gauge">{g.zones.map(([k, w, l]) => <span key={l} className={`g-${k}`} style={{ flex: w }} title={l}>{w >= 4 || k !== "cv" ? l : ""}</span>)}</div>
              <div className="gauge-axis">{g.axis.map((a) => <span key={a}>{a}</span>)}</div>
            </Reveal>
          ))}
        </div>
        <p className="small" style={{ marginTop: 16 }}>Full rules, limits and coverage tests: <Link href="/method">Method</Link>.</p>
      </section>

      <section className="section" id="latest">
        <Reveal className="section-head"><span className="eyebrow">04 · Live checks</span><h2>What people <em>checked.</em></h2><p>Real checks, newest first. Each is a permanent card with its evidence and its Solana receipt. All of them add up in the <Link href="/ledger">Shill Ledger</Link>.</p></Reveal>
        <Reveal className="panel">
          {feed.length === 0 ? <p className="panel-body small">No checks yet. Be the first.</p> : (
            <ul className="feed">
              {feed.map((c) => (
                <li key={c.id} className="feed-row">
                  <Link className="q" href={`/c/${c.id}`}>“{c.inputText}”</Link>
                  <span className="tally" aria-label={`${c.counts.supported} supported, ${c.counts.contradicted} contradicted, ${c.counts.cant_verify} can't verify`}>
                    <span className="t-ok">✓ {c.counts.supported}</span><span className="t-bad">× {c.counts.contradicted}</span><span className="t-cv">? {c.counts.cant_verify}</span>
                  </span>
                  <span className="feed-meta">
                    <span>token <a href={solscan("token", c.tokenAddress, "mainnet-beta")}>{short(c.tokenAddress)}</a></span>
                    <span>{ago(c.createdAt)}</span>
                    {c.sourceKind !== "user_web" && c.sourceKind !== "user_telegram" && <span>{{ collected_public: "collected public promo", founder_test: "builder test", demo: "demo", synthetic: "synthetic", legacy_unclassified: "pre-provenance" }[c.sourceKind as string] ?? c.sourceKind}</span>}
                    {c.receipt?.status === "confirmed" && c.receipt.signature ? <a href={solscan("tx", c.receipt.signature, c.receipt.network)}>receipt ↗ ({c.receipt.network})</a> : <span>receipt pending</span>}
                    <Link href={`/c/${c.id}`}>open card →</Link>
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Reveal>
      </section>

      <section className="section">
        <Reveal className="section-head"><span className="eyebrow">05 · Guarantees</span><h2>Built not to <em>lie.</em></h2></Reveal>
        <div className="guar">
          {[
            ["No AI verdicts", "The model has one tool and no data. Numbers come only from Coingecko and Solana."],
            ["Missing ≠ wrong", "A 429, a null field or stale holder data gives Can’t verify, never Contradicted."],
            ["Data, not people", "Cards describe what the data shows. No scores, no “scam” labels, no advice."],
            ["Tamper-evident", "Every card’s SHA-256 is on Solana. Your browser can recompute it and compare."],
          ].map(([t, d], i) => <Reveal key={t} className="panel" delay={i * 80}><b>{t}</b><p>{d}</p></Reveal>)}
        </div>
      </section>

      <Reveal className="band">
        <h2>Before you ape, <em>vett it.</em></h2>
        <p>Paste a promo on the web, or reply <span className="kbd">/check</span> in your Telegram group.</p>
        <div className="actions"><Link className="btn primary" href="#check">Check a promo <Arrow /></Link><a className="btn" href={TELEGRAM_URL}><TgIcon /> Telegram bot</a><a className="btn" href={GITHUB_URL}><GhIcon /> Source</a></div>
      </Reveal>
    </>
  );
}
