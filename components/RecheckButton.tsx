"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";

export function RecheckButton({ promotionId }: { promotionId: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  return (
    <>
      <button className="btn sm primary" disabled={busy} onClick={async () => {
        setBusy(true); setErr(null);
        const r = await fetch(`/api/promotions/${promotionId}/recheck`, { method: "POST" });
        const j = await r.json().catch(() => ({}));
        if (r.status === 201) router.push(`/c/${j.id}`); else { setBusy(false); setErr(r.status === 429 ? "Too many checks from your network; try later." : "Could not start a recheck."); }
      }}>{busy ? "Starting…" : "Re-check now with fresh data"}</button>
      {err && <span className="err">{err}</span>}
    </>
  );
}
