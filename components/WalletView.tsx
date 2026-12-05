"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import type { WalletView as WV, Holding } from "@/lib/wallet";
import { ICON, WORD } from "@/lib/present";

type Line = { id: string; says: string; result: { verdict: "supported" | "contradicted" | "cant_verify"; explanation: string } };
type CaseState = { state: "idle" | "loading" | "done" | "error"; lines?: Line[]; error?: string };

/** Case files opened automatically for the most valuable listed holdings (≈ 6 Coingecko calls each). */
export const AUTO_CASES = 8;
const money = (n: number | null) => n === null ? "—" : n > 0 && n < 0.01 ? "< $0.01" : n >= 1e9 ? `$${(n / 1e9).toFixed(2)}B` : n >= 1e6 ? `$${(n / 1e6).toFixed(2)}M` : n >= 1e3 ? `$${(n / 1e3).toFixed(1)}k` : n >= 1 ? `$${n.toFixed(2)}` : n > 0 ? `$${n.toPrecision(2)}` : "$0";
const amt = (n: number) => n >= 1e9 ? `${(n / 1e9).toFixed(2)}B` : n >= 1e6 ? `${(n / 1e6).toFixed(2)}M` : n >= 1e3 ? `${(n / 1e3).toFixed(1)}k` : n.toLocaleString("en-US", { maximumFractionDigits: 4 });
const short = (a: string) => `${a.slice(0, 4)}…${a.slice(-4)}`;

export function Strip({ c }: { c: CaseState | undefined }) {
  if (!c || c.state === "idle") return <span className="strip idle small">open case →</span>;
  if (c.state === "loading") return <span className="strip loading" aria-label="Opening case file">{Array.from({ length: 7 }, (_, i) => <i key={i} />)}</span>;
  if (c.state === "error") return <span className="strip small">{c.error === "RATE_LIMITED" ? "rate limited, retry later" : "data unavailable"}</span>;
  const n = { supported: 0, contradicted: 0, cant_verify: 0 };
  c.lines!.forEach((l) => n[l.result.verdict]++);
  return (
    <span className="strip" aria-label={`${n.supported} supported, ${n.contradicted} contradicted, ${n.cant_verify} can't verify`}>
      {c.lines!.map((l) => <i key={l.id} className={l.result.verdict} title={`“${l.says}”: ${WORD[l.result.verdict]}`}>{ICON[l.result.verdict]}</i>)}
    </span>
  );
}

export function WalletView({ address }: { address: string }) {
  const [w, setW] = useState<WV | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [cases, setCases] = useState<Record<string, CaseState>>({});
  const [showAll, setShowAll] = useState(false);

  async function open(mint: string) {
    setCases((c) => ({ ...c, [mint]: { state: "loading" } }));
    try {
      const r = await fetch(`/api/case/${mint}`); const j = await r.json();
      setCases((c) => ({ ...c, [mint]: r.ok ? { state: "done", lines: j.lines } : { state: "error", error: j.error } }));
    } catch { setCases((c) => ({ ...c, [mint]: { state: "error", error: "NETWORK" } })); }
  }
  useEffect(() => {
    let dead = false;
    fetch(`/api/wallet/${address}`).then(async (r) => {
      const j = await r.json(); if (dead) return;
      if (!r.ok) { setErr(j.error ?? "UNAVAILABLE"); return; }
      setW(j);
      const top = (j as WV).holdings.filter((h) => h.listed && (h.valueUsd ?? 0) > 0).slice(0, AUTO_CASES);
      for (const h of top) { if (dead) break; await open(h.mint); }
    }).catch(() => !dead && setErr("NETWORK"));
    return () => { dead = true; };
  }, [address]); // eslint-disable-line react-hooks/exhaustive-deps

  if (err) return <div className="panel panel-body"><p className="err" style={{ margin: 0 }}>{err === "RATE_LIMITED" ? "Too many requests from your network. Try again in a few minutes." : err === "BAD_ADDRESS" ? "That is not a Solana address." : "Solana RPC did not answer. Nothing is shown rather than a partial wallet: try again shortly."}</p></div>;
  if (!w) return <div className="panel panel-body wload"><span className="strip loading">{Array.from({ length: 7 }, (_, i) => <i key={i} />)}</span><span className="small">Reading token accounts from Solana…</span></div>;

  const listed = w.holdings.filter((h) => h.listed), unlisted = w.holdings.filter((h) => !h.listed);
  const total = listed.reduce((s, h) => s + (h.valueUsd ?? 0), 0);
  const rows = showAll ? listed : listed.slice(0, 25);
  const tally = { supported: 0, contradicted: 0, cant_verify: 0 };
  Object.values(cases).forEach((c) => c.lines?.forEach((l) => tally[l.result.verdict]++));
  const opened = Object.values(cases).filter((c) => c.state === "done").length;

  return (
    <>
      <div className="wsum">
        <div className="kpi"><span>Tokens</span><b>{w.holdings.length}</b></div>
        <div className="kpi"><span>Priced value</span><b>{money(total)}</b></div>
        <div className="kpi"><span>SOL</span><b>{w.solBalance === null ? "—" : w.solBalance.toLocaleString("en-US", { maximumFractionDigits: 3 })}</b></div>
        <div className="kpi"><span>Case files opened</span><b>{opened}</b></div>
        <div className="kpi wide"><span>Promise lines</span><b><span className="up">✓ {tally.supported}</span> <span className="down">× {tally.contradicted}</span> <span style={{ color: "var(--cv)" }}>? {tally.cant_verify}</span></b></div>
      </div>
      <div className="panel" style={{ marginTop: 16 }}>
        <div className="panel-head"><span className="eyebrow">Holdings · listed on Coingecko onchain</span><span className="small mono">read {new Date(w.readAt).toISOString().slice(11, 19)} UTC</span></div>
        {listed.length === 0 ? <p className="panel-body small">No listed tokens in this wallet.</p> : (
          <ul className="hold">
            <li className="hold-head" aria-hidden><span>Token</span><span>Balance</span><span>Value</span><span>Liquidity</span><span title="Liquidity locked · No liquidity pulled · Mint renounced · Freeze renounced · Dev under 5% · Top 10 under 30% · 1,000+ holders">LP · pull · mint · frz · dev · top10 · hold</span></li>
            {rows.map((h) => <Row key={h.mint} h={h} c={cases[h.mint]} address={address} onOpen={() => open(h.mint)} />)}
          </ul>
        )}
        {listed.length > 25 && !showAll && <div className="panel-body"><button className="btn sm" onClick={() => setShowAll(true)}>Show all {listed.length}</button></div>}
      </div>
      {(unlisted.length > 0 || w.nfts > 0) && (
        <details className="panel tableview" style={{ marginTop: 16, padding: "14px 20px" }}>
          <summary>{unlisted.length} token{unlisted.length === 1 ? "" : "s"} not listed on Coingecko onchain{w.nfts ? ` · ${w.nfts} NFT${w.nfts === 1 ? "" : "s"} skipped` : ""}{w.unpricedOverCap ? ` · ${w.unpricedOverCap} not priced (over 100 tokens)` : ""}</summary>
          <ul className="mono small" style={{ listStyle: "none", padding: 0, margin: "10px 0 0", display: "grid", gap: 6 }}>
            {unlisted.slice(0, 60).map((h) => <li key={h.mint}><Link href={`/t/${h.mint}?w=${address}`}>{h.mint}</Link> · {amt(h.amount)}</li>)}
          </ul>
        </details>
      )}
      <p className="small" style={{ marginTop: 14 }}>Each strip tests seven common promotion claims against this token’s data. Nobody necessarily made these claims about it; they show what the data would say if someone did. Point-in-time data, not investment advice. On-chain data powered by <a href="https://www.coingecko.com/en/api?utm_source=vett&utm_medium=referral">Coingecko API</a>.</p>
    </>
  );
}

function Row({ h, c, address, onOpen }: { h: Holding; c: CaseState | undefined; address: string; onOpen: () => void }) {
  return (
    <li className="hold-row">
      <Link className="hold-tok" href={`/t/${h.mint}?w=${address}`}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {h.imageUrl ? <img src={h.imageUrl} alt="" width={32} height={32} loading="lazy" /> : <span className="tok-ph sm" aria-hidden>{(h.symbol ?? "?").slice(0, 1)}</span>}
        <span><b>{h.symbol ?? short(h.mint)}</b><span className="small">{h.name ?? short(h.mint)}{h.program === "token-2022" ? " · Token-2022" : ""}</span></span>
      </Link>
      <span className="mono hold-num" data-l="Balance">{amt(h.amount)}</span>
      <span className="mono hold-num" data-l="Value">{money(h.valueUsd)}</span>
      <span className="mono hold-num" data-l="Liquidity">{money(h.liquidityUsd)}</span>
      <span className="hold-strip">{!c || c.state === "idle" ? <button className="linkish" onClick={onOpen}>open case →</button> : <Link href={`/t/${h.mint}?w=${address}`}><Strip c={c} /></Link>}</span>
    </li>
  );
}
