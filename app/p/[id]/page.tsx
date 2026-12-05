import Link from "next/link";
import { notFound } from "next/navigation";
import { RecheckButton } from "@/components/RecheckButton";
import { CHANGE_LABEL, diffChecks } from "@/lib/history";
import { ICON, WORD, shows } from "@/lib/present";
import { store } from "@/lib/services";

export const dynamic = "force-dynamic";
export const metadata = { title: "Claim history" };
const utc = (iso: string) => new Date(iso).toUTCString().replace("GMT", "UTC").slice(5, 22);

/**
 * Claim History: every immutable check of one promotion, oldest first, and what changed between the first and the
 * latest. A change after the first observation never means the claim was false when it was published.
 */
export default async function History({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9A-HJKMNP-TV-Z]{26}$/.test(id)) notFound();
  const checks = (await store().promotionChecks(id)).filter((c) => c.card);
  const all = await store().promotionChecks(id);
  if (!all.length) notFound();
  const first = checks[0], latest = checks[checks.length - 1];
  const diff = first && latest && first.id !== latest.id ? diffChecks(first.card!, latest.card!) : [];
  const p = all[0].promotion;

  return (
    <div style={{ maxWidth: 900, margin: "0 auto" }}>
      <header className="card-hero">
        <span className="eyebrow">Claim history · promotion {id}</span>
        <h1 className="card-title">{checks.length} check{checks.length === 1 ? "" : "s"} of <em>one promotion</em></h1>
        <p className="doc" style={{ fontSize: 22 }}>“{all[0].inputText}”</p>
        <div className="card-meta"><span>token {all[0].tokenAddress}</span>{p.publishedAt && <span>published {utc(p.publishedAt)}</span>}{p.sourceUrl && <a href={p.sourceUrl} rel="noreferrer nofollow">original source ↗</a>}</div>
        <div className="actions"><RecheckButton promotionId={id} /></div>
      </header>

      {diff.length > 0 && (
        <section className="panel" style={{ marginBottom: 16 }}>
          <div className="panel-head"><span className="eyebrow">What changed: first check vs latest</span><span className="small mono">{utc(first.card!.checkedAt)} → {utc(latest.card!.checkedAt)}</span></div>
          <ul className="feed">
            {diff.map((h) => (
              <li key={h.key} className="feed-row">
                <span className="q">“{h.span}”</span>
                <span className={`prov ${h.state === "unchanged" ? "" : "test"}`}>{CHANGE_LABEL[h.state]}</span>
                <span className="feed-meta">
                  <span>first: {h.first ? <>{ICON[h.first.verdict]} {WORD[h.first.verdict]} · {shows(h.first)}</> : "—"}</span>
                  <span>latest: {h.latest ? <>{ICON[h.latest.verdict]} {WORD[h.latest.verdict]} · {shows(h.latest)}</> : "—"}</span>
                </span>
              </li>
            ))}
          </ul>
          <p className="small panel-body" style={{ margin: 0 }}>Each verdict describes the data at its own check time. A later change does not mean the claim was false when it was first checked or published{first.rulesVersion !== latest.rulesVersion ? `; note the checks used different rules (${first.rulesVersion} → ${latest.rulesVersion})` : ""}.</p>
        </section>
      )}

      <section className="panel">
        <div className="panel-head"><span className="eyebrow">Every check (immutable, each with its own receipt)</span></div>
        <ul className="feed">
          {all.map((c) => {
            const n = { supported: 0, contradicted: 0, cant_verify: 0 }; c.card?.claims.forEach((x) => { if (x.type !== "other") n[x.verdict]++; });
            return (
              <li key={c.id} className="feed-row">
                <Link className="q" href={`/c/${c.id}`}>{c.kind === "initial" ? "First check" : "Recheck"} · {utc(c.createdAt)}</Link>
                <span className="tally"><span className="t-ok">✓ {n.supported}</span><span className="t-bad">× {n.contradicted}</span><span className="t-cv">? {n.cant_verify}</span></span>
                <span className="feed-meta"><span>rules v{c.rulesVersion}</span><span>status {c.status}</span><span className="mono">{c.cardHash?.slice(0, 16)}…</span><Link href={`/c/${c.id}`}>open card & verify →</Link></span>
              </li>
            );
          })}
        </ul>
      </section>
      <p className="small" style={{ marginTop: 18 }}>On-chain data powered by Coingecko API · Point-in-time data, not investment advice.</p>
    </div>
  );
}
