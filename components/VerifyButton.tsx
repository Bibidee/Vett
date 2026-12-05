"use client";
import { useState } from "react";
import { browserRpc, verifyReceipt, type VerifyResult } from "@/lib/verify";

/**
 * J-03 in the browser: fetch the public card, recompute its hash here, then read the transaction from public Solana RPC
 * and check network, success, Memo program, memo, trusted signer and commitment (lib/verify.ts, same code as the CLI).
 */
export function VerifyButton({ id, signature, network }: { id: string; signature: string; network: string }) {
  const [busy, setBusy] = useState(false);
  const [r, setR] = useState<VerifyResult | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [shown, setShown] = useState(0);
  async function run() {
    setBusy(true); setErr(null); setR(null); setShown(0);
    try {
      const { card } = await (await fetch(`/api/checks/${id}?canonical=1`, { cache: "no-store" })).json();
      const res = await verifyReceipt({ checkId: id, card, signature, network, rpc: browserRpc(network), sealedAt: card?.checkedAt ?? null });
      setR(res);
      const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
      for (let k = 1; k <= res.steps.length; k++) { setShown(k); if (!reduce) await new Promise((x) => setTimeout(x, 110)); }
    } catch (e) { setErr(e instanceof Error ? e.message : "Verification failed"); } finally { setBusy(false); }
  }
  const label = { finalized: "✓ Verified · finalized", confirmed: "✓ Verified · confirmed (not yet finalized)", mismatch: "× Mismatch", unavailable: "? Unavailable" } as const;
  return (
    <>
      <button className="btn sm primary" onClick={run} disabled={busy}>{busy ? "Verifying…" : "Verify receipt in my browser"}</button>
      <div aria-live="polite" role="status" className="verify-result" style={{ flexBasis: "100%", display: "grid", gap: 8 }}>
        {r && (
          <ol className="vsteps">
            {r.steps.slice(0, shown).map((s) => <li key={s.name} className={s.ok ? "ok" : "bad"}><b>{s.ok ? "✓" : "×"} {s.name}</b><span className="mono">{s.detail}</span></li>)}
          </ol>
        )}
        {r && shown === r.steps.length && <p style={{ margin: 0 }}><strong className={r.status === "finalized" || r.status === "confirmed" ? "ok" : "bad"}>{label[r.status]}</strong> {r.status === "mismatch" ? "This card is not the one sealed on Solana, or the transaction is not a valid Vett receipt." : r.status === "unavailable" ? "The transaction could not be read; try again shortly." : "The card you see is exactly the card that was sealed."}</p>}
        {err && <p style={{ margin: 0 }}><strong className="bad">{err}</strong></p>}
        <p className="small" style={{ margin: 0 }}>A receipt proves this card was not changed after sealing. It does not prove the upstream data was correct.{network === "mainnet-beta" ? " Mainnet reads go through Vett’s read-only RPC relay, because public mainnet RPC refuses browsers; the hashing and checks run here." : ""} Run it yourself: <span className="mono">node scripts/verify-receipt.mjs {id}</span></p>
      </div>
    </>
  );
}
