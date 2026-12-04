"use client";
import { useState } from "react";
import type { Ledger } from "@/lib/ledger";

const V = [
  ["supported", "✓ Supported", "var(--ok)"],
  ["contradicted", "× Contradicted", "var(--bad)"],
  ["cant_verify", "? Can’t verify", "#555a63"],
] as const;

/** 100% stacked bars, one per claim type. Legend always shown (3 series); hover shows counts; table view for every number. */
export function VerdictBars({ rows }: { rows: Ledger["byType"] }) {
  const [tip, setTip] = useState<string | null>(null);
  return (
    <figure style={{ margin: 0 }}>
      <figcaption className="legend" style={{ marginTop: 0, marginBottom: 16 }}>
        {V.map(([k, l, c]) => <span key={k}><i style={{ background: c }} />{l}</span>)}
      </figcaption>
      <div className="vbars" onMouseLeave={() => setTip(null)}>
        {rows.map((r) => (
          <div key={r.type} className="vbar-row">
            <div className="vbar-label"><span>{r.label}</span><span className="mono small">n={r.n}</span></div>
            <div className="vbar" role="img" aria-label={`${r.label}: ${r.counts.supported} supported, ${r.counts.contradicted} contradicted, ${r.counts.cant_verify} can't verify`}>
              {V.map(([k, l, c]) => r.counts[k] > 0 && (
                <span key={k} data-k={k} style={{ flexGrow: r.counts[k], background: c }} onMouseEnter={() => setTip(`${r.type}:${k}`)}>
                  {r.counts[k] / r.n >= 0.16 && <em>{Math.round((r.counts[k] / r.n) * 100)}%</em>}
                  {tip === `${r.type}:${k}` && <i className="tip">{l}: {r.counts[k]} of {r.n}</i>}
                </span>
              ))}
            </div>
          </div>
        ))}
      </div>
      <details className="tableview">
        <summary>Show as table</summary>
        <table className="rules"><thead><tr><th>Claim type</th><th>Checked</th><th>Supported</th><th>Contradicted</th><th>Can’t verify</th></tr></thead>
          <tbody>{rows.map((r) => <tr key={r.type}><td>{r.label}</td><td>{r.n}</td><td>{r.counts.supported}</td><td>{r.counts.contradicted}</td><td>{r.counts.cant_verify}</td></tr>)}</tbody></table>
      </details>
    </figure>
  );
}

/** Dumbbell: claimed holder count (hollow) vs onchain holder count (filled), one row per decided claim, log scale. */
export function HolderGaps({ gaps }: { gaps: Ledger["holderGaps"] }) {
  const rows = gaps.slice(0, 14);
  if (!rows.length) return <p className="small">No decided holder-count claims yet.</p>;
  const vals = rows.flatMap((g) => [g.claimed, g.actual]).filter((v) => v > 0);
  const lo = Math.log10(Math.max(1, Math.min(...vals) / 1.5)), hi = Math.log10(Math.max(...vals) * 1.5);
  const X = (v: number) => `${((Math.log10(Math.max(v, 1)) - lo) / (hi - lo)) * 100}%`;
  const ticks = [10, 100, 1e3, 1e4, 1e5, 1e6].filter((t) => Math.log10(t) >= lo && Math.log10(t) <= hi);
  return (
    <figure style={{ margin: 0 }}>
      <figcaption className="legend" style={{ marginTop: 0, marginBottom: 14 }}>
        <span><i style={{ background: "transparent", border: "2px solid var(--text)", borderRadius: "50%" }} />Claimed in the promo</span>
        <span><i style={{ background: "var(--bad)", borderRadius: "50%" }} />Onchain, below claim</span>
        <span><i style={{ background: "var(--ok)", borderRadius: "50%" }} />Onchain, at or above claim</span>
      </figcaption>
      <div className="dumb">
        {ticks.map((t) => <span key={t} className="dumb-tick" style={{ left: X(t) }}><b>{t >= 1e6 ? `${t / 1e6}M` : t >= 1e3 ? `${t / 1e3}K` : t}</b></span>)}
        {rows.map((g, i) => {
          const below = g.actual < g.claimed;
          const a = X(g.claimed), b = X(g.actual);
          return (
            <a key={i} className="dumb-row" href={`/c/${g.checkId}`} title={`Claimed ${g.claimed.toLocaleString()} · onchain ${g.actual.toLocaleString()}`}>
              <span className="dumb-link" style={{ left: below ? b : a, right: `calc(100% - ${below ? a : b})`, background: below ? "var(--bad)" : "var(--ok)" }} />
              <span className="dumb-dot claimed" style={{ left: a }} />
              <span className="dumb-dot" style={{ left: b, background: below ? "var(--bad)" : "var(--ok)" }} />
            </a>
          );
        })}
      </div>
      <p className="chart-axis" style={{ marginTop: 10 }}><span>Holder count, log scale · click a row to open its card</span></p>
    </figure>
  );
}
