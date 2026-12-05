"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import type { CaseFacts } from "@/lib/casefile";
import { ICON, REASONS, WORD, shows, venueLine } from "@/lib/present";
import { DistributionBar, PriceChart } from "./Charts";

type Line = { id: string; says: string; proposition: string; result: { verdict: "supported" | "contradicted" | "cant_verify"; explanation: string; reason: string; actual: Record<string, unknown> | null; ruleId: string; ruleVersion?: string; limitations?: string[] } };
const money = (n: number | null) => n === null ? "—" : n > 0 && n < 0.01 ? "< $0.01" : n >= 1e9 ? `$${(n / 1e9).toFixed(2)}B` : n >= 1e6 ? `$${(n / 1e6).toFixed(2)}M` : n >= 1e3 ? `$${(n / 1e3).toFixed(1)}k` : n >= 1 ? `$${n.toFixed(2)}` : n > 0 ? `$${n.toPrecision(3)}` : "$0";
const price = (n: number | null) => n === null ? "—" : n >= 1 ? `$${n.toLocaleString("en-US", { maximumFractionDigits: 4 })}` : `$${n.toPrecision(3)}`;
const RISKY_EXT = new Set(["permanentDelegate", "transferHook", "transferFeeConfig", "pausableConfig", "defaultAccountState", "nonTransferable"]);

function lineShows(l: Line): string {
  const a = l.result.actual;
  const st = (v: unknown) => (v === null ? "revoked" : v === "unknown" || v === undefined ? "unknown" : "set");
  if (a && l.id === "mint_off") return `Mint authority ${st(a.mintAuthority)}`;
  if (a && l.id === "freeze_off") return `Freeze authority ${st(a.freezeAuthority)}`;
  return shows({ actual: a, reason: l.result.reason } as never);
}

export function CaseFile({ mint, wallet }: { mint: string; wallet: string | null }) {
  const [d, setD] = useState<{ facts: CaseFacts; lines: Line[]; rulesVersion: string } | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  useEffect(() => {
    fetch(`/api/case/${mint}`).then(async (r) => { const j = await r.json(); if (r.ok) setD(j); else setErr(j.error ?? "UNAVAILABLE"); }).catch(() => setErr("NETWORK"));
  }, [mint]);

  if (err) return <div className="panel panel-body"><p className="err" style={{ margin: 0 }}>{err === "UNSUPPORTED_TOKEN" ? "This is a quote token (SOL, USDC, USDT) or the quote side of its main pool, which Vett does not check." : err === "RATE_LIMITED" ? "Too many requests from your network. Try again in a few minutes." : "The data could not be read right now. Try again shortly."}</p></div>;
  if (!d) return <div className="panel panel-body wload"><span className="strip loading">{Array.from({ length: 7 }, (_, i) => <i key={i} />)}</span><span className="small">Reading Coingecko onchain data and Solana…</span></div>;
  const f = d.facts;
  const n = { supported: 0, contradicted: 0, cant_verify: 0 }; d.lines.forEach((l) => n[l.result.verdict]++);
  const risky = f.extensions.filter((e) => RISKY_EXT.has(e));

  return (
    <>
      <div className="panel tok">
        <div className="tok-id" style={{ minWidth: 0 }}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {f.imageUrl ? <img src={f.imageUrl} alt="" width={48} height={48} /> : <span className="tok-ph" aria-hidden>{(f.symbol ?? "?").slice(0, 1)}</span>}
          <div style={{ minWidth: 0 }}><div><span className="tok-name">{f.name ?? "Unnamed token"}</span>{f.symbol && <span className="tok-sym">${f.symbol}</span>}</div>
            <div className="card-meta" style={{ marginTop: 6 }}><span>{mint}</span><a href={`https://solscan.io/token/${mint}`}>Solscan ↗</a><a href={`https://www.geckoterminal.com/solana/tokens/${mint}`}>GeckoTerminal ↗</a></div>
            {venueLine(f.venue) && <div className="venue">{venueLine(f.venue)}</div>}</div>
        </div>
        <div className="kpis">
          <div className="kpi"><span>Price</span><b>{price(f.priceUsd)}</b></div>
          <div className="kpi"><span>24h</span><b className={f.priceChange24hPct === null ? "" : f.priceChange24hPct >= 0 ? "up" : "down"}>{f.priceChange24hPct === null ? "—" : `${f.priceChange24hPct >= 0 ? "+" : ""}${f.priceChange24hPct.toFixed(1)}%`}</b></div>
          <div className="kpi"><span>Liquidity (all pools)</span><b>{money(f.listedReserveUsd)}</b></div>
          <div className="kpi"><span>FDV</span><b>{money(f.fdvUsd)}</b></div>
          <div className="kpi"><span>Holders</span><b>{f.holders === null ? "—" : f.holders.toLocaleString("en-US")}</b></div>
        </div>
      </div>

      <div className="panel casefile big" style={{ marginTop: 16 }}>
        <div className="cf-tab">COMMON PROMISES · TESTED</div>
        <div className="cf-head">
          <div><span className="lbl">Result</span><span className="mono"><span className="up">✓ {n.supported}</span> · <span className="down">× {n.contradicted}</span> · ? {n.cant_verify}</span></div>
          <div><span className="lbl">Rules</span><span className="mono">v{d.rulesVersion}</span></div>
          <div><span className="lbl">Read</span><span className="mono">{f.readAt.slice(0, 16).replace("T", " ")} UTC</span></div>
        </div>
        <ul className="cf-lines">
          {d.lines.map((l) => (
            <li key={l.id} className="cf-item">
              <button className="cf-btn" aria-expanded={open === l.id} onClick={() => setOpen(open === l.id ? null : l.id)}>
                <span className="cf-says">“{l.says}”</span>
                <span className={`stamp ${l.result.verdict}`}>{ICON[l.result.verdict]} {WORD[l.result.verdict]}</span>
                <span className="cf-shows">{lineShows(l)}</span>
              </button>
              {open === l.id && (
                <div className="evidence">
                  <p>{l.result.explanation}</p>
                  <span className="prop">Read as: {l.proposition} · {l.result.ruleId} v{l.result.ruleVersion ?? d.rulesVersion} · {REASONS[l.result.reason] ?? l.result.reason}</span>
                  {l.result.limitations?.length ? <ul className="limits">{l.result.limitations.map((x) => <li key={x}>{x}</li>)}</ul> : null}
                </div>
              )}
            </li>
          ))}
        </ul>
        <div className="cf-foot"><span className="small">These are the claims most Solana promotions make, not claims anyone necessarily made about this token. Unsealed and not counted in the Shill Ledger.</span></div>
      </div>

      <div className="snap-grid" style={{ marginTop: 16, alignItems: "start" }}>
        <div className="panel panel-body">
          <span className="eyebrow">Price · main pool{f.dex ? ` · ${f.dex}` : ""}</span>
          {f.chart.length > 2 ? <PriceChart data={f.chart as [number, number][]} change={f.priceChange24hPct} /> : <p className="small">No price history returned.</p>}
        </div>
        <div className="panel panel-body" style={{ display: "grid", gap: 14, alignContent: "start" }}>
          <span className="eyebrow">Supply & controls</span>
          {f.distribution ? <DistributionBar d={f.distribution} /> : <p className="small" style={{ margin: 0 }}>No holder distribution returned.</p>}
          <dl className="kv">
            <dt>Token program</dt><dd>{f.program ?? "—"}</dd>
            <dt>Mint authority</dt><dd>{f.mintState === "null" ? "revoked" : f.mintState ?? "—"}</dd>
            <dt>Freeze authority</dt><dd>{f.freezeState === "null" ? "revoked" : f.freezeState ?? "—"}</dd>
            {f.extensions.length > 0 && <><dt>Token-2022 extensions</dt><dd>{f.extensions.join(", ")}{risky.length ? ` (${risky.join(", ")} can restrict or redirect transfers)` : ""}</dd></>}
            <dt>Locked liquidity (main pool)</dt><dd>{f.lockedPct === null ? "—" : `${f.lockedPct}%`}{f.mainPoolReserveUsd !== null && f.mainPoolReserveUsd < 1000 ? " · pool reserve under $1,000" : ""}</dd>
            <dt>Liquidity removals</dt><dd>{f.removals ? `${f.removals.count} · ${money(f.removals.usd)}${f.removals.last ? ` · last ${f.removals.last.slice(0, 10)}` : ""}${f.removals.complete ? "" : " (partial history)"}` : "not available for this DEX"}</dd>
            <dt>Pools listed</dt><dd>{f.listedPools ?? "—"}</dd>
          </dl>
        </div>
      </div>

      <div className="band" style={{ marginTop: 40 }}>
        <h2>Got a promo about <em>{f.symbol ? `$${f.symbol}` : "this token"}?</em></h2>
        <p>Paste it and Vett checks the exact claims it makes, with a permanent card sealed on Solana.</p>
        <div className="actions">
          <Link className="btn primary" href={`/?token=${mint}#check`}>Check a promo</Link>
          {wallet && <Link className="btn" href={`/w/${wallet}`}>← Back to wallet</Link>}
        </div>
      </div>
      <p className="small" style={{ marginTop: 14 }}>Point-in-time data, not investment advice. Verdicts describe data, never people. On-chain data powered by <a href="https://www.coingecko.com/en/api?utm_source=vett&utm_medium=referral">Coingecko API</a>.</p>
    </>
  );
}
