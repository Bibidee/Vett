"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Fragment, useEffect, useState } from "react";
import { segments } from "@/lib/highlight";
import { ICON, LABEL, MODALITY, REASONS, WORD, fmtVal, short, shows, solscan, TELEGRAM_URL } from "@/lib/present";
import type { PublicCheck } from "@/lib/view";
import { TgIcon } from "./Icons";
import { VerifyButton } from "./VerifyButton";
import { NumberLine } from "./Charts";
import { TokenSnapshot } from "./TokenSnapshot";
import { lineFor } from "@/lib/zones";

const STEPS = ["Reading the claims", "Fetching live evidence from Coingecko and Solana", "Applying rules v1", "Sealing the card on Solana"];
const ERR: Record<string, string> = { NOT_A_MINT: "That address is not a token mint (it may be a pool or a wallet). Paste the token’s mint address.", EXTRACTION_FAILED: "We couldn’t read claims from that text.", UNSUPPORTED_TOKEN: "This token is the quote side of its main pool, so it can’t be checked.", INTERNAL_ERROR: "Something went wrong on our side." };
const utc = (iso: string) => new Date(iso).toUTCString().replace("GMT", "UTC");

/** Links that let a reader check the evidence themselves. */
function sources(c: PublicCheck, cl: PublicCheck["claims"][number]) {
  const out: [string, string][] = [];
  const a = (cl.actual ?? {}) as Record<string, unknown>;
  if (cl.type !== "other") out.push(["Token on Solscan", solscan("token", c.tokenAddress, "mainnet-beta")]);
  if (typeof a.developerAddress === "string") out.push(["Developer wallet on Solscan", solscan("account", a.developerAddress, "mainnet-beta")]);
  if (cl.type === "liquidity_locked" && c.pool.address) out.push(["Pool on GeckoTerminal", `https://www.geckoterminal.com/solana/pools/${c.pool.address}`]);
  if (["holder_count", "top10_share", "dev_holding"].includes(cl.type)) out.push(["Token on GeckoTerminal", `https://www.geckoterminal.com/solana/tokens/${c.tokenAddress}`]);
  return out;
}

export function CardView({ initial, url }: { initial: PublicCheck; url: string }) {
  const [c, setC] = useState(initial);
  const firstBad = initial.claims.findIndex((x) => x.verdict === "contradicted");
  const [open, setOpen] = useState<number | null>(firstBad >= 0 ? firstBad : null);
  const [copied, setCopied] = useState(false);
  const [busy, setBusy] = useState<null | "recheck" | "receipt">(null);
  const [note, setNote] = useState<string | null>(null);
  const router = useRouter();
  const done = (st: string) => st === "confirmed" || st === "finalized";
  async function doRecheck() {
    setBusy("recheck"); setNote(null);
    const r = await fetch(`/api/promotions/${c.promotionId}/recheck`, { method: "POST" });
    const j = await r.json().catch(() => ({}));
    if (r.status === 201) return router.push(`/c/${j.id}`);
    setBusy(null); setNote(r.status === 429 ? "Too many checks from your network; try again later." : "Re-check could not start.");
  }
  async function retryReceipt() {
    setBusy("receipt"); setNote(null);
    const r = await fetch(`/api/checks/${c.id}/receipt`, { method: "POST" });
    const fresh = await fetch(`/api/checks/${c.id}`, { cache: "no-store" });
    if (fresh.ok) setC(await fresh.json());
    setBusy(null); if (!r.ok) setNote(r.status === 429 ? "Too many receipt retries; try again later." : "Receipt retry could not run.");
  }
  const settled = c.status === "ruled" || c.status === "complete";
  const stepIdx = c.status === "pending" || c.status === "extracting" ? 0 : c.status === "fetching" ? 1 : 2;
  useEffect(() => {
    // Poll only while the check runs or a receipt is in flight; polling never triggers a transaction.
    if (c.status === "failed" || c.status === "complete" || (c.status === "ruled" && !["sending", "submitted", "pending"].includes(c.receipt.status))) return;
    const t = setInterval(async () => { const r = await fetch(`/api/checks/${c.id}`, { cache: "no-store" }); if (r.ok) setC(await r.json()); }, 1500);
    return () => clearInterval(t);
  }, [c.id, c.status, c.receipt.status]);

  // Off-chain statements (price talk, hype, news) are listed apart: they are not claims and never get a verdict stamp.
  const chk = c.claims.map((x, i) => ({ x, i })).filter((e) => e.x.type !== "other");
  const skipped = c.claims.filter((x) => x.type === "other");
  const segs = segments(c.text, chk.map((e) => e.x.span));
  const n = { supported: 0, contradicted: 0, cant_verify: 0 };
  chk.forEach((e) => n[e.x.verdict]++);
  const total = chk.length || 1;
  const recheck = `/?text=${encodeURIComponent(c.text)}&token=${c.tokenAddress}#check`;
  const title = chk.length ? `${chk.length} claim${chk.length === 1 ? "" : "s"} checked: ${n.contradicted} contradicted` : "No checkable onchain claims found";
  const share = (tpl: string) => tpl.replace("{u}", encodeURIComponent(url)).replace("{t}", encodeURIComponent(`${title} · checked with Vett`));

  return (
    <div style={{ maxWidth: 900, margin: "0 auto" }}>
      <header className="card-hero">
        <span className="eyebrow">Vett check · {settled ? `rules v${c.rulesVersion}` : "running"}</span>
        <h1 className="card-title">{c.status === "failed" ? "Check failed" : settled ? chk.length === 0 ? <>No <em>checkable claims</em> found</> : <>{n.contradicted ? <><em style={{ color: "var(--bad)" }}>{n.contradicted}</em> of {chk.length} claims contradicted</> : <>{n.supported} of {chk.length} claims <em>supported</em></>}</> : "Checking…"}</h1>
        <div className="card-meta">
          <span>token <a href={solscan("token", c.tokenAddress, "mainnet-beta")}>{short(c.tokenAddress, 6)}</a></span>
          {c.pool.address && <span>pool <a href={`https://www.geckoterminal.com/solana/pools/${c.pool.address}`}>{short(c.pool.address)}</a>{c.pool.dex ? ` · ${c.pool.dex}` : ""}</span>}
          <span>checked {utc(c.createdAt)}</span>
          <span>id {c.id}</span>
          {c.extractor && <span>extractor {c.extractor}</span>}
        </div>
        <div className="actions" style={{ gap: 8 }}>
          {c.provenance.sourceKind !== "user_web" && c.provenance.sourceKind !== "user_telegram" && <span className={`prov ${["founder_test", "demo", "synthetic"].includes(c.provenance.sourceKind) ? "test" : ""}`}>{{ collected_public: "Collected public promotion", founder_test: "Builder test", demo: "Demo", synthetic: "Synthetic example", legacy_unclassified: "Checked before provenance tracking" }[c.provenance.sourceKind as string] ?? c.provenance.sourceKind}</span>}
          {c.provenance.visibility === "unlisted" && <span className="prov">Unlisted · link only</span>}
          {c.kind === "recheck" && <span className="prov">Recheck</span>}
          {c.provenance.sourceUrl && <a className="prov" href={c.provenance.sourceUrl} target="_blank" rel="noreferrer nofollow">Original source ↗{c.provenance.publishedAt ? ` · ${utc(c.provenance.publishedAt).slice(5, 16)}` : ""}</a>}
          <Link className="prov" href={`/p/${c.promotionId}`}>Claim history →</Link>
        </div>
        {c.provenance.publishedAt && <p className="small" style={{ margin: 0 }}>Published {utc(c.provenance.publishedAt)}; checked {utc(c.checkedAt ?? c.createdAt)}. Verdicts describe the data at the check time, not at publication.</p>}
      </header>

      {settled && c.context && <TokenSnapshot ctx={c.context} token={c.tokenAddress} checkedAt={c.createdAt} />}

      <article className="panel" style={{ overflow: "hidden" }}>
        <div className="panel-head"><span className="eyebrow">The promo says</span><span className="small mono">{c.text.length} chars</span></div>
        <div className="panel-body">
          <p className="doc">{segs.map((s, i) => s.claim === null ? <span key={i}>{s.text}</span>
            : <span key={i} className={`hl ${settled ? chk[s.claim]?.x.verdict : ""}`}>{s.text}<sup>{s.claim + 1}</sup></span>)}</p>
        </div>
        {settled && chk.length > 0 && <>
          <div className="bar" aria-hidden><i className="ok" style={{ flexGrow: n.supported / total }} /><i className="bad" style={{ flexGrow: n.contradicted / total }} /><i className="cv" style={{ flexGrow: n.cant_verify / total }} /></div>
          <div className="score" aria-label="Verdict totals">
            <div className="ok"><b>{n.supported}</b><span className="small">✓ Supported</span></div>
            <div className="bad"><b>{n.contradicted}</b><span className="small">× Contradicted</span></div>
            <div className="cv"><b>{n.cant_verify}</b><span className="small">? Can’t verify</span></div>
          </div>
        </>}
      </article>

      {!settled && c.status !== "failed" && (
        <ol className="panel progress" aria-live="polite">
          {STEPS.map((s, i) => <li key={s} className={i < stepIdx ? "done" : i === stepIdx ? "on" : ""}><span className="dot" />{s}</li>)}
        </ol>
      )}
      {c.status === "failed" && <div className="banner" role="alert">{ERR[c.errorCode ?? ""] ?? "The check could not be completed."} <Link href={recheck}>Try again</Link></div>}
      {settled && chk.length === 0 && (
        <section className="panel nocheck" aria-label="No checkable claims">
          <b>Nothing here that onchain data can check.</b>
          <p>Vett checks factual claims about a token: liquidity locked or pulled, mint and freeze authority, developer and top-holder share, holder count. {skipped.length ? `It found ${skipped.length} statement${skipped.length === 1 ? "" : "s"} about price, hype or news, which no onchain data can confirm or deny, so ` : "So "}no verdict is given. That is not a clean bill of health for the token.</p>
          <div className="actions"><Link className="btn primary" href={`/t/${c.tokenAddress}`}>Open this token’s case file</Link><Link className="btn" href={recheck}>Edit the text and re-check</Link></div>
        </section>
      )}
      {settled && c.partial && <div className="banner info" role="status">Partial result: some data could not be read, so those claims show Can’t verify. Re-check to try again.</div>}

      {settled && (
        <ol className="claims" aria-label="Claims and evidence">
          {chk.map(({ x: cl, i }, pos) => (
            <li key={i} className="panel claim">
              <button aria-expanded={open === i} aria-controls={`ev${i}`} onClick={() => setOpen(open === i ? null : i)}>
                <span className="num">{String(pos + 1).padStart(2, "0")}</span>
                <span><span className="lbl">Says{cl.modality && cl.modality !== "asserted" ? ` · ${MODALITY[cl.modality] ?? cl.modality}` : ""}</span><span className="said">“{cl.span}”</span>
                  {cl.proposition && cl.type !== "other" && <span className="prop">Read as: {cl.proposition}</span>}</span>
                <span className={`stamp land ${cl.verdict}`} style={{ animationDelay: `${150 + i * 90}ms` }}>{ICON[cl.verdict]} {WORD[cl.verdict]}</span>
                <span className="shown"><span><span className="lbl" style={{ textAlign: "inherit" }}>Shows</span>{shows(cl)}</span></span>
                <span className="chev" aria-hidden>›</span>
              </button>
              {open === i && (
                <div className="evidence" id={`ev${i}`}>
                  <p>{cl.explanation}</p>
                  {(() => { const l = lineFor(cl.type, cl.value, cl.actual as Record<string, unknown> | null); return l ? <NumberLine line={l} verdict={cl.verdict} /> : null; })()}
                  <dl className="kv">
                    <dt>Rule</dt><dd>{cl.rule} · v{cl.ruleVersion ?? c.rulesVersion} · {REASONS[cl.reason] ?? cl.reason} <span className="small">({cl.reason})</span></dd>
                    {cl.proposition && <><dt>Normalised claim</dt><dd>{cl.proposition}</dd></>}
                    {cl.actual && Object.entries(cl.actual).map(([k, v]) => <Fragment key={k}><dt>{LABEL[k] ?? k}</dt><dd>{fmtVal(k, v)}</dd></Fragment>)}
                    {cl.evidence.map((e) => <Fragment key={e.key}><dt>Read from</dt><dd>{e.path}<br /><span className="small">{e.fetchedAt ? utc(e.fetchedAt) : ""}</span></dd></Fragment>)}
                  </dl>
                  {cl.limitations && cl.limitations.length > 0 && <ul className="limits" aria-label="Limitations">{cl.limitations.map((l) => <li key={l}>{l}</li>)}</ul>}
                  {sources(c, cl).length > 0 && <div className="links">{sources(c, cl).map(([l, h]) => <a key={h} className="btn sm" href={h} target="_blank" rel="noreferrer">{l} ↗</a>)}</div>}
                </div>
              )}
            </li>
          ))}
        </ol>
      )}

      {settled && skipped.length > 0 && (
        <details className="panel skipped">
          <summary>{skipped.length} statement{skipped.length === 1 ? "" : "s"} not checked <span className="small">(price, hype or news: no onchain data can confirm or deny them)</span></summary>
          <ul>{skipped.map((x, k) => <li key={k}>“{x.span}”</li>)}</ul>
        </details>
      )}

      {settled && (
        <section className="panel seal" aria-label="Receipt">
          <div className="seal-row"><span className="eyebrow">Solana receipt</span><span className="netbadge">{c.receipt.network}{c.receipt.network === "devnet" ? " · test network" : ""}</span></div>
          <div aria-live="polite" className={`seal-status ${done(c.receipt.status) ? "ok" : ""}`}><i />
            {done(c.receipt.status) ? <span>{c.receipt.status === "finalized" ? "Finalized" : "Confirmed"} with the SPL Memo program · <a href={solscan("tx", c.receipt.signature!, c.receipt.network)} target="_blank" rel="noreferrer">view transaction on Solscan ↗</a></span>
              : c.receipt.status === "submitted" || c.receipt.status === "sending" ? "Submitted to Solana; waiting for confirmation."
              : c.receipt.status === "failed" ? `Receipt could not be written after ${c.receipt.attempts} attempts. The verdicts above are final and their hash is fixed.`
              : c.receipt.status === "pending" ? "Receipt pending: a retry is scheduled. The verdicts above are final and their hash is fixed."
              : "No receipt for this card (receipts were not configured when it was checked)."}
          </div>
          <div><span className="lbl">SHA-256 of this card (RFC 8785 canonical JSON)</span><div className="hash">{c.cardHash}</div></div>
          {done(c.receipt.status) && <div><span className="lbl">Memo on chain</span><div className="hash" style={{ color: "var(--mid)" }}>vett:{c.cardVersion === 2 ? "v2" : "v1"}:{c.id}:{c.cardHash}</div></div>}
          {c.seal && <div><span className="lbl">Expected signer (bound into the card)</span><div className="hash" style={{ color: "var(--mid)" }}>{c.seal.signer} on {c.seal.network}</div></div>}
          <div className="actions">
            {done(c.receipt.status) && <VerifyButton id={c.id} signature={c.receipt.signature!} network={c.receipt.network} />}
            {!done(c.receipt.status) && c.receipt.status !== "none" && <button className="btn sm" onClick={retryReceipt} disabled={busy !== null}>{busy === "receipt" ? "Checking…" : "Retry / refresh receipt"}</button>}
            <a className="btn sm" href={`/api/checks/${c.id}?canonical=1`} target="_blank" rel="noreferrer">Canonical card JSON</a>
          </div>
        </section>
      )}

      {settled && (
        <div className="actions" style={{ marginTop: 18 }}>
          <button className="btn sm" onClick={() => { navigator.clipboard?.writeText(url); setCopied(true); setTimeout(() => setCopied(false), 1500); }}>{copied ? "✓ Link copied" : "Copy link"}</button>
          <a className="btn sm" href={share("https://x.com/intent/post?text={t}&url={u}")} target="_blank" rel="noreferrer">Share on X</a>
          <a className="btn sm" href={share("https://t.me/share/url?url={u}&text={t}")} target="_blank" rel="noreferrer"><TgIcon /> Share</a>
          <button className="btn sm" onClick={doRecheck} disabled={busy !== null}>{busy === "recheck" ? "Starting…" : "Re-check with fresh data"}</button>
          <a className="btn sm" href={TELEGRAM_URL}>Get the bot</a>
        </div>
      )}
      {note && <p className="err" role="alert">{note}</p>}
      <p className="small" style={{ marginTop: 20 }}>On-chain data powered by Coingecko API · Point-in-time data, not investment advice. Verdicts describe data, never people.</p>
    </div>
  );
}
