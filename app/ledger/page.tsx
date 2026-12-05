import Link from "next/link";
import { CountUp } from "@/components/CountUp";
import { HolderGaps, VerdictBars } from "@/components/LedgerCharts";
import { Reveal } from "@/components/Reveal";
import { COHORTS, LEDGER_MIN, LEDGER_SCAN_LIMIT, TYPE_LABEL, buildLedger, type Cohort, type Ledger, type Rate } from "@/lib/ledger";
import { REASONS } from "@/lib/present";
import { store } from "@/lib/services";

export const dynamic = "force-dynamic";
export const metadata = { title: "Shill Ledger", description: "What Solana token promotions claim, and how often onchain data backs them up, with sample sizes and methods." };

async function load(cohort: Cohort): Promise<{ l: Ledger; counts: Record<Cohort, number> } | null> {
  try {
    const rows = await store().ledgerRows(LEDGER_SCAN_LIMIT);
    const counts = Object.fromEntries((Object.keys(COHORTS) as Cohort[]).map((k) => [k, buildLedger(rows, { cohort: k }).promotions])) as Record<Cohort, number>;
    return { l: buildLedger(rows, { cohort }, rows.length), counts };
  } catch { return null; }
}
const day = (iso: string | null) => (iso ? new Date(iso).toUTCString().slice(5, 16) : "—");
const pct = (r: Rate) => (r.pct === null ? "—" : `${Math.round(r.pct)}%`);
const ci = (r: Rate) => (r.ci95 ? `95% CI ${Math.round(r.ci95[0] * 100)}–${Math.round(r.ci95[1] * 100)}%` : "");

export default async function LedgerPage({ searchParams }: { searchParams: Promise<{ cohort?: string }> }) {
  const sp = await searchParams;
  const cohort: Cohort = sp.cohort && sp.cohort in COHORTS ? (sp.cohort as Cohort) : "all";
  const d = await load(cohort);
  if (!d) return <p className="section small">The ledger could not be loaded right now.</p>;
  const { l, counts } = d;
  const early = l.promotions < LEDGER_MIN;
  const worst = l.byType.filter((r) => r.type !== "other" && r.contradictedOfDecided.n >= 5).sort((a, b) => (b.contradictedOfDecided.pct ?? 0) - (a.contradictedOfDecided.pct ?? 0))[0];

  return (
    <>
      <section className="hero" style={{ gridTemplateColumns: "1fr", paddingBottom: 10 }}>
        <div>
          <span className="hero-pill"><span className="live">Shill Ledger</span> claims vs onchain data, aggregated</span>
          <h1 style={{ marginTop: 22 }}>What promos claim, <em>and how often the data agrees.</em></h1>
          <p className="lede">Each promotion counts once: its first check, with near-identical reposts merged. Unlisted checks (including all Telegram checks) are never included. Can’t verify is never counted as false. These totals describe claims, never people or projects.</p>
        </div>
      </section>

      <nav className="tabs" aria-label="Cohort">
        {(Object.keys(COHORTS) as Cohort[]).map((k) => (
          <Link key={k} href={`/ledger?cohort=${k}`} className={`tab ${k === cohort ? "on" : ""}`} aria-current={k === cohort ? "page" : undefined}>{COHORTS[k].label} <span className="mono">{counts[k]}</span></Link>
        ))}
      </nav>
      {early && <div className="banner info" style={{ marginTop: 16 }}><b>Early data.</b> {l.promotions} promotion{l.promotions === 1 ? "" : "s"} in this cohort. Below {LEDGER_MIN} every rate here is anecdotal; the confidence intervals show how wide the uncertainty is.{cohort === "all" || cohort === "founder" || cohort === "legacy" ? " This cohort includes the builder’s own test checks." : ""}</div>}

      <Reveal className="stats">
        <div className="stat"><CountUp value={l.promotions} /><span>promotions · {l.distinctTokens} distinct tokens · {day(l.from)}–{day(l.to)}</span></div>
        <div className="stat"><CountUp value={l.claims} /><span>claims ({l.claims - (l.byType.find((r) => r.type === "other")?.n ?? 0)} factual onchain)</span></div>
        <div className="stat"><b>{pct(l.contradictedOfDecided)}</b><span>contradicted, of {l.contradictedOfDecided.n} decided claims · {ci(l.contradictedOfDecided)}</span></div>
        <div className="stat"><b>{pct(l.coverage)}</b><span>coverage: {l.coverage.k} of {l.coverage.n} factual claims could be decided</span></div>
      </Reveal>

      {worst && (
        <Reveal className="panel" delay={0}>
          <div className="panel-body" style={{ display: "grid", gap: 8 }}>
            <span className="eyebrow">Largest contradiction rate (types with ≥ 5 decided claims)</span>
            <p style={{ margin: 0, font: "700 clamp(22px,3vw,34px)/1.2 var(--sans)", letterSpacing: "-.03em" }}>
              <em style={{ color: "var(--bad)" }}>{pct(worst.contradictedOfDecided)}</em> of decided {TYPE_LABEL[worst.type]} claims were contradicted by onchain data
            </p>
            <p className="small" style={{ margin: 0 }}>{worst.contradictedOfDecided.k} of {worst.contradictedOfDecided.n} · {ci(worst.contradictedOfDecided)} · cohort: {COHORTS[cohort].label}{l.medianHolderShortfallPct !== null ? ` · overstated holder counts were a median ${Math.round(l.medianHolderShortfallPct)}% below the claim` : ""}</p>
          </div>
        </Reveal>
      )}

      <section className="section">
        <Reveal className="section-head"><span className="eyebrow">By claim type</span><h2>Which claims <em>hold up.</em></h2><p>Share of verdicts per kind of claim, with n beside each bar.</p></Reveal>
        <Reveal className="panel panel-body">{l.byType.length ? <VerdictBars rows={l.byType} /> : <p className="small">No claims in this cohort yet.</p>}</Reveal>
      </section>

      <section className="section">
        <div className="grid-2">
          <div>
            <Reveal className="section-head"><span className="eyebrow">Holder counts</span><h2>Claimed vs <em>onchain.</em></h2></Reveal>
            <Reveal className="panel panel-body"><HolderGaps gaps={l.holderGaps} /></Reveal>
          </div>
          <div>
            <Reveal className="section-head"><span className="eyebrow">Why “can’t verify”</span><h2>The <em>unknowns.</em></h2></Reveal>
            <Reveal className="panel panel-body">
              {l.cantReasons.length === 0 ? <p className="small">None yet.</p> : (
                <ul className="reasons">
                  {l.cantReasons.map((r) => (
                    <li key={r.reason}><span>{REASONS[r.reason] ?? r.reason}</span><span className="reason-bar"><i style={{ width: `${(r.n / l.cantReasons[0].n) * 100}%` }} /></span><b className="mono">{r.n}</b></li>
                  ))}
                </ul>
              )}
            </Reveal>
          </div>
        </div>
      </section>

      <section className="section">
        <Reveal className="panel panel-body small" >
          <b>Method for this page.</b> Unit: a promotion’s first check ({l.rechecksExcluded} recheck{l.rechecksExcluded === 1 ? "" : "s"} excluded, {l.repostsCollapsed} near-identical repost{l.repostsCollapsed === 1 ? "" : "s"} merged). Intervals are Wilson 95% and assume independent claims, which is optimistic when claims share a promotion. {l.truncated ? `Only the latest ${LEDGER_SCAN_LIMIT} checks were scanned.` : "All stored public checks were scanned."} Data: <a href={`/api/ledger?cohort=${cohort}`}>JSON</a> · <a href={`/api/ledger?cohort=${cohort}&format=csv`}>CSV</a>. Full method: <Link href="/method">Method</Link>.
        </Reveal>
      </section>

      <Reveal className="band">
        <h2>Add to the <em>ledger.</em></h2>
        <p>Every public check you run on a real promotion becomes part of this record.</p>
        <div className="actions"><Link className="btn primary" href="/#check">Check a promo</Link><Link className="btn" href="/method">How verdicts are made</Link></div>
      </Reveal>
    </>
  );
}
