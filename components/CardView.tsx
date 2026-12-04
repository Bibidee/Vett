"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { segments } from "@/lib/highlight";
import type { PublicCheck } from "@/lib/view";
import { VerifyButton } from "./VerifyButton";

const ICON = { supported: "✓", contradicted: "×", cant_verify: "?" } as const;
const WORD = { supported: "Supported", contradicted: "Contradicted", cant_verify: "Can’t verify" } as const;
const REASONS: Record<string, string> = {
  OUT_OF_SCOPE: "not checkable onchain", NO_POOL: "no pool found", EVIDENCE_UNAVAILABLE: "data unavailable", FIELD_MISSING: "field not returned",
  BETWEEN_THRESHOLDS: "between rule thresholds", STALE_OR_UNDATED: "data too old", NO_REMOVAL_DATA: "removals unchecked", AMBIGUOUS_CLAIM: "claim too vague",
  RULE_ERROR: "rule error", TYPE_DISABLED: "claim type switched off",
};
const LABEL: Record<string, string> = {
  developerHoldingPct: "Developer holds (%)", developerAddress: "Developer wallet", holdersCount: "Holders", top10Pct: "Top 10 hold (%)", lastUpdated: "Holder data updated",
  lockedLiquidityPct: "Liquidity locked (%)", removeEvents: "Removal events", removedUsd: "Removed (USD)", removedSharePct: "Removed vs reserve (%)",
  mintAuthority: "Mint authority", freezeAuthority: "Freeze authority",
};
const STEPS = ["Reading the claims", "Fetching live evidence", "Applying the rules", "Sealing on Solana"];
const ERR: Record<string, string> = { EXTRACTION_FAILED: "We couldn’t read claims from that text.", UNSUPPORTED_TOKEN: "This token is the quote side of its main pool, so it can’t be checked.", INTERNAL_ERROR: "Something went wrong on our side." };

const short = (a: string) => (a.length > 12 ? `${a.slice(0, 4)}…${a.slice(-4)}` : a);
const fmt = (v: unknown) => (v === null || v === undefined ? "—" : typeof v === "number" ? v.toLocaleString("en-US", { maximumFractionDigits: 2 }) : String(v));
/** One-line value for the row: the number the rule used, never a long address. */
function headline(c: PublicCheck["claims"][number]) {
  const a = c.actual as Record<string, unknown> | null;
  if (!a) return REASONS[c.reason] ?? "";
  if ("mintAuthority" in a || "freezeAuthority" in a) {
    const st = (v: unknown) => (v === null ? "revoked" : "set");
    return `Mint ${st(a.mintAuthority)} · Freeze ${st(a.freezeAuthority)}`;
  }
  const num = Object.entries(a).find(([, v]) => typeof v === "number");
  return num ? `${LABEL[num[0]] ?? num[0]}: ${fmt(num[1])}` : (REASONS[c.reason] ?? "");
}

export function CardView({ initial }: { initial: PublicCheck }) {
  const [c, setC] = useState(initial);
  const [open, setOpen] = useState<number | null>(null);
  const [copied, setCopied] = useState(false);
  const settled = c.status === "ruled" || c.status === "complete";
  const stepIdx = c.status === "pending" || c.status === "extracting" ? 0 : c.status === "fetching" ? 1 : 2;
  useEffect(() => {
    if (c.status === "failed" || c.status === "complete" || (c.status === "ruled" && c.receipt.status === "failed")) return;
    const t = setInterval(async () => {
      const r = await fetch(`/api/checks/${c.id}`, { cache: "no-store" });
      if (r.ok) setC(await r.json());
    }, 1500);
    return () => clearInterval(t);
  }, [c.id, c.status, c.receipt.status]);

  const segs = segments(c.text, c.claims.map((x) => x.span));
  const count = (v: keyof typeof WORD) => c.claims.filter((x) => x.verdict === v).length;
  const devnet = c.receipt.network === "devnet";
  const explorer = c.receipt.signature ? `https://solscan.io/tx/${c.receipt.signature}${devnet ? "?cluster=devnet" : ""}` : null;
  const recheck = `/?text=${encodeURIComponent(c.text)}&token=${c.tokenAddress}#check`;

  return (
    <div className="narrow" style={{ margin: "0 auto" }}>
      <div className="docket-top">
        <div className="eyebrow">Check · <span className="mono" style={{ fontSize: 12 }}>{c.id}</span></div>
        <div className="small">Token <span className="mono">{short(c.tokenAddress)}</span> · {new Date(c.createdAt).toUTCString().replace("GMT", "UTC")}</div>
      </div>

      <article className="sheet">
        <div className="sheet-head"><span className="eyebrow">The promotion</span>{c.pool.address && <a className="small" href={`https://www.geckoterminal.com/solana/pools/${c.pool.address}`}>Pool data ↗</a>}</div>
        <div className="sheet-body">
          <p className="doc" aria-label="Promotion text with checked claims highlighted">
            {segs.map((s, i) => s.claim === null ? <span key={i}>{s.text}</span>
              : <mark key={i} className={settled ? c.claims[s.claim]?.verdict : ""}>{s.text}<sup>{s.claim + 1}</sup></mark>)}
          </p>
        </div>
        {settled && (
          <div className="summary" aria-label="Verdict totals">
            <div className="ok"><b>{count("supported")}</b><span className="small">Supported</span></div>
            <div className="bad"><b>{count("contradicted")}</b><span className="small">Contradicted</span></div>
            <div className="cv"><b>{count("cant_verify")}</b><span className="small">Can’t verify</span></div>
          </div>
        )}
      </article>

      {!settled && c.status !== "failed" && (
        <ol className="sheet progress" aria-live="polite">
          {STEPS.map((s, i) => <li key={s} className={i < stepIdx ? "done" : i === stepIdx ? "on" : ""}><span className="dot" />{i < stepIdx ? "✓ " : ""}{s}</li>)}
        </ol>
      )}
      {c.status === "failed" && <div className="banner" role="alert">{ERR[c.errorCode ?? ""] ?? "The check could not be completed."} <Link href={recheck}>Try again</Link></div>}
      {settled && c.partial && <div className="banner info" role="status">Partial result: some data could not be read, so those claims show Can’t verify. Re-check to try again.</div>}

      {settled && (
        <ol className="claims" aria-label="Claims">
          {c.claims.map((cl, i) => (
            <li key={i} className="sheet claim">
              <button aria-expanded={open === i} aria-controls={`ev${i}`} onClick={() => setOpen(open === i ? null : i)}>
                <span className="num">{String(i + 1).padStart(2, "0")}</span>
                <span className="span">“{cl.span}”</span>
                <span className={`stamp land ${cl.verdict}`} style={{ animationDelay: `${i * 70}ms` }}>{ICON[cl.verdict]} {WORD[cl.verdict]}</span>
                <span className="val">{headline(cl)} <span className="chev" aria-hidden>›</span></span>
              </button>
              {open === i && (
                <div className="evidence" id={`ev${i}`}>
                  <p>{cl.explanation}</p>
                  <table><tbody>
                    <tr><th>Rule</th><td className="mono">{cl.rule} · v{c.rulesVersion}</td></tr>
                    {cl.actual && Object.entries(cl.actual).map(([k, v]) => <tr key={k}><th>{LABEL[k] ?? k}</th><td className="mono">{fmt(v)}</td></tr>)}
                    {cl.evidence.map((e) => <tr key={e.key}><th>Source</th><td><span className="mono">{e.path}</span><br /><span className="small">read {e.fetchedAt ? new Date(e.fetchedAt).toUTCString().replace("GMT", "UTC") : "—"}</span></td></tr>)}
                  </tbody></table>
                </div>
              )}
            </li>
          ))}
        </ol>
      )}

      {settled && (
        <section className="seal" aria-label="Receipt">
          <div style={{ display: "flex", justifyContent: "space-between", gap: 12, flexWrap: "wrap", alignItems: "center" }}>
            <span className="eyebrow">Receipt</span><span className="netbadge">Solana {c.receipt.network}</span>
          </div>
          <div aria-live="polite" className={`seal-status ${c.receipt.status === "confirmed" ? "ok" : ""}`}><i />
            {c.receipt.status === "confirmed" ? <>Anchored on Solana · <a href={explorer!}>View on Solscan ↗</a></> : c.receipt.status === "failed" ? "Receipt pending: retries when this page is opened. The verdicts above are final." : "Writing receipt…"}
          </div>
          <div><div className="eyebrow" style={{ marginBottom: 6 }}>SHA-256 of this card</div><div className="hash">{c.cardHash}</div></div>
          <div className="actions">
            {c.receipt.status === "confirmed" && <VerifyButton id={c.id} signature={c.receipt.signature!} network={c.receipt.network} />}
            <button className="btn sm" onClick={() => { navigator.clipboard?.writeText(window.location.href); setCopied(true); setTimeout(() => setCopied(false), 1500); }}>{copied ? "Link copied" : "Copy link"}</button>
            <Link className="btn sm" href={recheck}>Re-check</Link>
          </div>
        </section>
      )}
      <p className="small" style={{ marginTop: 18 }}>Data by Coingecko API · Point-in-time data, not investment advice. Verdicts describe data, not people.</p>
    </div>
  );
}
