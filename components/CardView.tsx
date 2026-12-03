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
  BETWEEN_THRESHOLDS: "between rule thresholds", STALE_OR_UNDATED: "data too old", NO_REMOVAL_DATA: "removals unchecked", AMBIGUOUS_CLAIM: "claim too vague", RULE_ERROR: "rule error", TYPE_DISABLED: "claim type switched off",
};
const STEPS = ["Reading claims", "Fetching evidence", "Applying rules", "Writing receipt"];
const ERR: Record<string, string> = { EXTRACTION_FAILED: "We couldn’t read claims from that text.", UNSUPPORTED_TOKEN: "This token is the quote side of its main pool, so it can’t be checked.", INTERNAL_ERROR: "Something went wrong on our side." };

function short(a: string) { return a.length > 12 ? `${a.slice(0, 4)}…${a.slice(-4)}` : a; }
function summary(c: PublicCheck) {
  const v = c.claims;
  return `${v.length} claim${v.length === 1 ? "" : "s"} checked: ${v.filter((x) => x.verdict === "contradicted").length} contradicted`;
}
function valueText(c: PublicCheck["claims"][number]) {
  const a = c.actual as Record<string, unknown> | null;
  if (!a) return REASONS[c.reason] ?? "";
  const first = Object.entries(a).find(([, v]) => v !== null && v !== undefined);
  return first ? `${first[0]}: ${String(first[1])}` : (REASONS[c.reason] ?? "");
}

export function CardView({ initial }: { initial: PublicCheck }) {
  const [c, setC] = useState(initial);
  const [open, setOpen] = useState<number | null>(null);
  const settled = c.status === "failed" ? false : (c.status === "ruled" || c.status === "complete");
  const stepIdx = c.status === "pending" || c.status === "extracting" ? 0 : c.status === "fetching" ? 1 : c.status === "ruled" ? 3 : 4;
  useEffect(() => {
    if (c.status === "failed" || (c.status === "complete") || (c.status === "ruled" && c.receipt.status === "failed")) return;
    const t = setInterval(async () => {
      const r = await fetch(`/api/checks/${c.id}`, { cache: "no-store" });
      if (r.ok) setC(await r.json());
    }, 1500);
    return () => clearInterval(t);
  }, [c.id, c.status, c.receipt.status]);

  const segs = segments(c.text, c.claims.map((x) => x.span));
  const verdictOf = (i: number | null) => (i === null ? null : c.claims[i]?.verdict);
  const explorer = c.receipt.signature ? `https://solscan.io/tx/${c.receipt.signature}${c.receipt.network === "devnet" ? "?cluster=devnet" : ""}` : null;

  return (
    <div>
      <h1>{c.status === "failed" ? "Check failed" : settled ? summary(c) : "Checking…"}</h1>
      <div className="quote" aria-label="Promotion text">{segs.map((s, i) => s.claim === null ? <span key={i}>{s.text}</span> : <mark key={i} className={verdictOf(s.claim) ?? ""}>{s.text}</mark>)}</div>
      <div className="meta">Token <span className="mono">{short(c.tokenAddress)}</span> · checked {new Date(c.createdAt).toUTCString().replace("GMT", "UTC")}{c.pool.address && <> · <a href={`https://www.geckoterminal.com/solana/pools/${c.pool.address}`}>pool data</a></>}</div>

      {!settled && c.status !== "failed" && (
        <ol aria-live="polite" className="card">{STEPS.map((s, i) => <li key={s} style={{ fontWeight: i === stepIdx ? 700 : 400 }}>{i < stepIdx ? "✓ " : ""}{s}{i === stepIdx ? "…" : ""}</li>)}</ol>
      )}
      {c.status === "failed" && (
        <div className="banner" role="alert">{ERR[c.errorCode ?? ""] ?? "The check could not be completed."}{" "}
          <Link href={`/?text=${encodeURIComponent(c.text)}&token=${c.tokenAddress}`}>Retry</Link></div>
      )}
      {settled && c.partial && <div className="banner" role="status">Partial result: some data could not be read. Affected claims show Can’t verify. Use Re-check to try again.</div>}

      {settled && c.claims.map((cl, i) => (
        <div key={i} className={`row ${cl.verdict}`}>
          <button aria-expanded={open === i} aria-controls={`d${i}`} onClick={() => setOpen(open === i ? null : i)}>
            <span className={`v ${cl.verdict}`}>{ICON[cl.verdict]} {WORD[cl.verdict]}</span> · “{cl.span}” <span className="small">· {valueText(cl)}</span>
          </button>
          {open === i && (
            <div className="detail" id={`d${i}`}>
              <p>{cl.explanation}</p>
              <table><tbody>
                <tr><th>Rule</th><td>{cl.rule} v{c.rulesVersion}</td></tr>
                {cl.actual && Object.entries(cl.actual).map(([k, v]) => <tr key={k}><th>{k}</th><td className="mono">{v === null ? "—" : String(v)}</td></tr>)}
                {cl.evidence.map((e) => <tr key={e.key}><th>Read {e.key}</th><td><span className="mono">{e.path}</span><br /><span className="small">{e.fetchedAt ? new Date(e.fetchedAt).toUTCString().replace("GMT", "UTC") : ""}</span></td></tr>)}
              </tbody></table>
            </div>
          )}
        </div>
      ))}

      {settled && (
        <>
          <div className={`badge ${c.receipt.status === "confirmed" ? "ok" : ""}`} aria-live="polite">
            {c.receipt.status === "confirmed" ? <>Receipt anchored · <a href={explorer!}>Solscan</a></> : c.receipt.status === "failed" ? "Receipt pending: sending failed, it retries when this page is viewed. Verdicts above are final." : "Receipt pending"}
          </div>
          <div className="actions">
            {c.receipt.status === "confirmed" && <VerifyButton id={c.id} signature={c.receipt.signature!} network={c.receipt.network} />}
            <button onClick={() => navigator.clipboard?.writeText(window.location.href)}>Copy link</button>
            <Link className="btn" href={`/?text=${encodeURIComponent(c.text)}&token=${c.tokenAddress}`}>Re-check</Link>
          </div>
          <div className="small">Card hash <span className="mono">{c.cardHash}</span></div>
        </>
      )}
      <p className="small">Data by Coingecko API · Point-in-time data, not investment advice</p>
    </div>
  );
}
