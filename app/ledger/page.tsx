import Link from "next/link";
import { CountUp } from "@/components/CountUp";
import { HolderGaps, VerdictBars } from "@/components/LedgerCharts";
import { Reveal } from "@/components/Reveal";
import { LEDGER_MIN, TYPE_LABEL, buildLedger, type Ledger } from "@/lib/ledger";
import { REASONS } from "@/lib/present";
import { store } from "@/lib/services";

export const dynamic = "force-dynamic";
export const metadata = { title: "Shill Ledger", description: "What real Solana token promotions claim, and how often onchain data backs them up." };

async function load(): Promise<Ledger | null> {
  try { return buildLedger(await store().cards(2000)); } catch { return null; }
}
const pct = (a: number, b: number) => (b ? Math.round((a / b) * 100) : 0);
const day = (iso: string | null) => (iso ? new Date(iso).toUTCString().slice(5, 16) : "—");

export default async function LedgerPage() {
  const l = await load();
  if (!l) return <p className="section small">The ledger could not be loaded right now.</p>;
  const decided = l.totals.supported + l.totals.contradicted;
  const worst = l.byType.filter((r) => r.type !== "other" && r.counts.supported + r.counts.contradicted >= 2)
    .map((r) => ({ ...r, rate: pct(r.counts.contradicted, r.counts.supported + r.counts.contradicted) })).sort((a, b) => b.rate - a.rate)[0];
  const early = l.checks < LEDGER_MIN;

  return (
    <>
      <section className="hero" style={{ gridTemplateColumns: "1fr" }}>
        <div>
          <span className="hero-pill"><span className="live">Shill Ledger</span> every real check, aggregated</span>
          <h1 style={{ marginTop: 22 }}>What promos claim, <em>and how often it’s true.</em></h1>
          <p className="lede">Every check run on Vett is a real token checked against live onchain data. Added up, they show which kinds of claim hold up and which don’t. These totals describe claims, never people or projects.</p>
          {early && <div className="banner info" style={{ maxWidth: 720, marginTop: 22 }}><b>Early data.</b> {l.checks} check{l.checks === 1 ? "" : "s"} so far; this page becomes meaningful from {LEDGER_MIN}. Treat every percentage below as anecdotal until then. The first checks were the builder’s own test runs, not collected promotions.</div>}
        </div>
      </section>

      <Reveal className="stats">
        <div className="stat"><CountUp value={l.checks} /><span>promotions checked · {day(l.from)} to {day(l.to)}</span></div>
        <div className="stat"><CountUp value={l.claims} /><span>claims extracted</span></div>
        <div className="stat"><CountUp value={pct(l.totals.contradicted, decided)} suffix="%" /><span>of decided claims contradicted by data</span></div>
        <div className="stat"><CountUp value={pct(l.totals.cant_verify, l.claims)} suffix="%" /><span>could not be verified (missing data or off-chain)</span></div>
      </Reveal>

      {worst && worst.rate > 0 && (
        <Reveal className="panel" delay={0}>
          <div className="panel-body" style={{ display: "grid", gap: 8, marginTop: 0 }}>
            <span className="eyebrow">Headline finding</span>
            <p style={{ margin: 0, font: "400 clamp(26px,3.4vw,40px)/1.2 var(--serif)" }}>
              <em style={{ color: "var(--bad)" }}>{worst.rate}%</em> of decided {TYPE_LABEL[worst.type]} claims were contradicted by onchain data
              <span className="small" style={{ fontFamily: "var(--sans)", fontSize: 15 }}> · n={worst.counts.supported + worst.counts.contradicted}</span>
            </p>
            {l.medianHolderShortfallPct !== null && <p className="small" style={{ margin: 0 }}>When a holder count was overstated, the real count was a median {Math.round(l.medianHolderShortfallPct)}% below the claim.</p>}
          </div>
        </Reveal>
      )}

      <section className="section">
        <Reveal className="section-head"><span className="eyebrow">By claim type</span><h2>Which claims <em>hold up.</em></h2><p>Share of verdicts per kind of claim. “Can’t verify” is never counted as false.</p></Reveal>
        <Reveal className="panel panel-body"><VerdictBars rows={l.byType} /></Reveal>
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

      <Reveal className="band">
        <h2>Add to the <em>ledger.</em></h2>
        <p>Every check you run on a real promotion becomes part of this record. Raw data: <a href="/api/ledger">/api/ledger</a>.</p>
        <div className="actions"><Link className="btn primary" href="/#check">Check a promo</Link><Link className="btn" href="/method">How verdicts are made</Link></div>
      </Reveal>
    </>
  );
}
