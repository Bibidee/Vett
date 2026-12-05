"use client";
import { useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";

const SAMPLE_TEXT = "$BONK is the community dog coin. LP burned, dev holds 0%, 100k+ holders, mint and freeze authority renounced. CEX listing next week!";
const SAMPLE_TOKEN = "DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263"; // gitleaks:allow (public BONK mint for the sample)
const ADDR = /[1-9A-HJ-NP-Za-km-z]{32,44}/; // a bare address, or a pasted link that contains one

export function HomeForm() {
  const router = useRouter();
  const sp = useSearchParams();
  const [text, setText] = useState(sp.get("text") ?? "");
  const [addr, setAddr] = useState(sp.get("token") ?? "");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [banner, setBanner] = useState<string | null>(null);
  const [candidates, setCandidates] = useState<string[] | null>(null);
  const [listed, setListed] = useState(true);
  const addrBad = addr.trim() !== "" && !ADDR.test(addr.trim());
  const textBad = text.length > 4000;

  async function submit(e: React.FormEvent | null, confirmed?: string) {
    e?.preventDefault(); setBusy(true); setErr(null); setBanner(null);
    try {
      const token = confirmed ?? (addr.trim() || undefined);
      const res = await fetch("/api/checks", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ text, tokenAddress: token, confirmToken: Boolean(confirmed), visibility: listed ? "public" : "unlisted" }) });
      const j = await res.json();
      if (res.status === 201) return router.push(`/c/${j.id}`);
      if (j.error === "AMBIGUOUS_TOKEN") { setCandidates(j.candidates); return; }
      if (res.status === 429) setBanner(`Too many checks from your network. Try again in about ${Math.ceil((j.retryAfterSec ?? 1200) / 60)} minutes.`);
      else if (j.error === "INVALID_ADDRESS") setErr("That doesn't look like a Solana token address or a link that contains one.");
      else if (j.error === "NOT_A_TOKEN") setErr("That address is neither a token nor a pool that Coingecko knows. Paste the token's address.");
      else if (j.error === "TEXT_LENGTH") setErr("Promotion text must be 20 to 4,000 characters.");
      else if (j.error === "UNSUPPORTED_TOKEN") setErr("SOL and stablecoins can't be checked: this check is for a token traded against them.");
      else setBanner("Something went wrong. Please try again.");
    } catch { setBanner("Network error. Please try again."); } finally { setBusy(false); }
  }
  return (
    <form onSubmit={submit} noValidate>
      <div className="field">
        <label htmlFor="text">Promotion text</label>
        <textarea id="text" value={text} onChange={(e) => setText(e.target.value)} aria-invalid={textBad} aria-describedby="text-meta" placeholder="Paste the promo, e.g. “LP burned, dev holds 0%, 5k holders, renounced”" />
        <div className="field-meta" id="text-meta"><span>Min 20 characters</span><span>{text.length.toLocaleString()} / 4,000</span></div>
        {textBad && <div className="err">Text is too long (max 4,000 characters).</div>}
      </div>
      <div className="field">
        <label htmlFor="addr">Token address or link <span className="small" style={{ fontWeight: 400 }}>· optional if it’s in the text</span></label>
        <input id="addr" type="text" value={addr} onChange={(e) => setAddr(e.target.value)} className="mono" spellCheck={false} autoComplete="off" aria-invalid={addrBad} placeholder="Address, or a Pump.fun / Axiom / Dexscreener / GMGN link" />
        {addrBad && <div className="err">That doesn’t look like a Solana address or a link that contains one.</div>}
        {!addrBad && addr.trim() !== "" && /^https?:\/\//i.test(addr.trim()) && <div className="small" style={{ marginTop: 6 }}>Link: only the address in it is used; Vett never opens the site.</div>}
      </div>
      <div className="field disclose">
        <label style={{ display: "flex", gap: 10, alignItems: "flex-start", fontWeight: 500 }}>
          <input type="checkbox" checked={listed} onChange={(e) => setListed(e.target.checked)} style={{ marginTop: 4, width: 18, height: 18 }} />
          <span>List this check publicly (Live checks and the Shill Ledger)</span>
        </label>
        <p className="small" style={{ margin: "6px 0 0 28px" }}>The text you paste is shown on a public card either way (unlisted cards are link-only). Only a hash goes on Solana. Don’t paste private messages or personal details.</p>
      </div>
      {err && <div className="err" role="alert">{err}</div>}
      {candidates && (
        <div className="banner info" role="alert">
          <b>Which token should be checked?</b> The text names more than one address. Pick the token the claims are about:
          <div className="actions" style={{ marginTop: 10 }}>{candidates.map((c) => <button key={c} type="button" className="btn sm mono" onClick={() => { setAddr(c); setCandidates(null); void submit(null, c); }}>{c.slice(0, 6)}…{c.slice(-6)}</button>)}</div>
        </div>
      )}
      <div aria-live="polite">{banner && <div className="banner" role="alert">{banner}</div>}</div>
      <div className="actions">
        <button className="btn primary" type="submit" disabled={busy || text.trim().length < 20 || textBad || addrBad}>{busy ? "Checking…" : "Check the claims →"}</button>
        <button className="btn" type="button" onClick={() => { setText(SAMPLE_TEXT); setAddr(SAMPLE_TOKEN); }}>Try a sample</button>
      </div>
      <p className="small" style={{ marginBottom: 0 }}>The sample text is illustrative; the token is real and the data is live.</p>
    </form>
  );
}
