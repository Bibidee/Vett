import type { Card } from "../card";
import { exactFingerprint, normFingerprint, privateFingerprint } from "../fingerprint";
import { countVerdicts, type CheckRow, type EvidenceRow, type LedgerRow, type ReceiptRow, type RecentCheck, type Stats, type Store } from "../store";
import type { Db } from "./migrations";

type R = Record<string, unknown>;
const iso = (v: unknown) => (v === null || v === undefined ? null : new Date(v as string).toISOString());
const json = <T,>(v: unknown): T => (typeof v === "string" ? JSON.parse(v) : v) as T;

function toCheck(r: R): CheckRow {
  return {
    id: String(r.id), source: r.source as CheckRow["source"], inputText: String(r.input_text), tokenAddress: String(r.token_address),
    poolAddress: (r.pool_address as string) ?? null, poolDex: (r.pool_dex as string) ?? null, status: r.status as CheckRow["status"],
    rulesVersion: String(r.rules_version), cardHash: (r.card_hash as string) ?? null, card: r.card ? json<Card>(r.card) : null,
    errorCode: (r.error_code as string) ?? null, createdAt: iso(r.created_at)!, promotionId: String(r.promotion_id ?? r.id),
    kind: (r.kind as CheckRow["kind"]) ?? "initial", previousCheckId: (r.previous_check_id as string) ?? null,
    promotion: {
      sourceKind: (r.source_kind as CheckRow["promotion"]["sourceKind"]) ?? "legacy_unclassified", visibility: (r.visibility as CheckRow["promotion"]["visibility"]) ?? "public",
      sourceUrl: (r.source_url as string) ?? null, platform: (r.platform as string) ?? null, publishedAt: iso(r.published_at), collectedAt: iso(r.collected_at),
    },
  };
}
function toReceipt(r: R): ReceiptRow {
  return {
    checkId: String(r.check_id), network: String(r.network), memo: String(r.memo), signature: (r.signature as string) ?? null, status: r.status as ReceiptRow["status"],
    attempts: Number(r.attempts ?? 0), confirmedAt: iso(r.confirmed_at), finalizedAt: iso(r.finalized_at), signer: (r.signer as string) ?? null,
    memoVersion: (r.memo_version as string) ?? "v1", leaseUntil: iso(r.lease_until), submittedAt: iso(r.submitted_at), lastError: (r.last_error as string) ?? null,
  };
}
const CHECK_SELECT = `SELECT c.*, p.source_kind, p.visibility, p.source_url, p.platform, p.published_at, p.collected_at
  FROM checks c LEFT JOIN promotions p ON p.id = c.promotion_id`;

export function sqlStore(db: Db): Store {
  return {
    async createCheck(checkId, p, rulesVersion) {
      const unlisted = p.visibility === "unlisted";
      const fp = unlisted ? privateFingerprint(checkId) : exactFingerprint(p.text, p.token);
      const nfp = unlisted ? fp : normFingerprint(p.text, p.token);
      const ins = await db.query<{ id: string }>(
        `INSERT INTO promotions (id, fingerprint, norm_fingerprint, text, token_address, source_kind, source_url, platform, external_id, published_at, collected_at, visibility)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) ON CONFLICT (fingerprint) DO NOTHING RETURNING id`,
        [checkId, fp, nfp, p.text, p.token, p.sourceKind, p.sourceUrl ?? null, p.platform ?? null, p.externalId ?? null, p.publishedAt ?? null, p.collectedAt ?? null, p.visibility]);
      const promotionId = ins[0]?.id ?? (await db.query<{ id: string }>(`SELECT id FROM promotions WHERE fingerprint = $1`, [fp]))[0].id;
      const prev = ins[0] ? [] : await db.query<{ id: string }>(`SELECT id FROM checks WHERE promotion_id = $1 ORDER BY created_at DESC LIMIT 1`, [promotionId]);
      const kind = prev[0] ? "recheck" : "initial";
      await db.query(`INSERT INTO checks (id, source, input_text, token_address, status, rules_version, promotion_id, kind, previous_check_id) VALUES ($1,$2,$3,$4,'pending',$5,$6,$7,$8)`,
        [checkId, p.source, p.text, p.token, rulesVersion, promotionId, kind, prev[0]?.id ?? null]);
      return { promotionId, kind, previousCheckId: prev[0]?.id ?? null };
    },
    async createRecheck(checkId, promotionId, rulesVersion) {
      const [pr] = await db.query<R>(`SELECT * FROM promotions WHERE id = $1`, [promotionId]);
      if (!pr) return null;
      const [prev] = await db.query<{ id: string; source: string }>(`SELECT id, source FROM checks WHERE promotion_id = $1 ORDER BY created_at DESC LIMIT 1`, [promotionId]);
      await db.query(`INSERT INTO checks (id, source, input_text, token_address, status, rules_version, promotion_id, kind, previous_check_id) VALUES ($1,$2,$3,$4,'pending',$5,$6,'recheck',$7)`,
        [checkId, prev?.source ?? "web", pr.text, pr.token_address, rulesVersion, promotionId, prev?.id ?? null]);
      return { previousCheckId: prev?.id ?? null };
    },
    async patchCheck(id, p) {
      const sets: string[] = []; const vals: unknown[] = [id];
      const map: Record<string, string> = { status: "status", poolAddress: "pool_address", poolDex: "pool_dex", errorCode: "error_code" };
      for (const [k, v] of Object.entries(p)) { vals.push(v); sets.push(`${map[k]} = $${vals.length}`); }
      if (!sets.length) return;
      // A sealed check (card written) can only move to 'complete'; nothing else may touch it.
      const guard = p.status === "complete" ? "" : " AND card IS NULL";
      await db.query(`UPDATE checks SET ${sets.join(", ")}, updated_at = now() WHERE id = $1${guard}`, vals);
    },
    async saveEvidence(id, rows) {
      if (!rows.length) return;
      await db.tx(rows.map((r) => ({ text: `INSERT INTO evidence (id, check_id, key, path, http_status, fetched_at, extract, ok) VALUES ($1,$2,$3,$4,$5,$6,$7,$8) ON CONFLICT (id) DO NOTHING`,
        params: [`${id}:${r.key}`, id, r.key, r.path, r.httpStatus, r.fetchedAt, JSON.stringify(r.extract ?? null), r.ok] })));
    },
    async saveRuled(id, claims, results, card, hash) {
      await db.tx([
        ...claims.map((c, i) => ({ text: `INSERT INTO claims (id, check_id, idx, type, operator, value, unit, authority, span, span_start) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) ON CONFLICT (id) DO NOTHING`,
          params: [`${id}:${i}`, id, i, c.type, c.operator, c.value, c.unit, c.authority, c.span, c.start ?? null] })),
        ...results.map((r, i) => ({ text: `INSERT INTO verdicts (claim_id, verdict, actual, rule_id, reason, explanation) VALUES ($1,$2,$3,$4,$5,$6) ON CONFLICT (claim_id) DO NOTHING`,
          params: [`${id}:${i}`, r.verdict, JSON.stringify(r.actual), r.ruleId, r.reason, r.explanation] })),
        { text: `UPDATE checks SET card = $2, card_hash = $3, status = 'ruled', updated_at = now() WHERE id = $1 AND card IS NULL`, params: [id, JSON.stringify(card), hash] },
      ]);
    },
    async getCheck(id) {
      const [c] = await db.query<R>(`${CHECK_SELECT} WHERE c.id = $1`, [id]);
      if (!c) return null;
      const ev = await db.query<R>(`SELECT * FROM evidence WHERE check_id = $1`, [id]);
      return { ...toCheck(c), evidence: ev.map((e) => ({ key: String(e.key), path: String(e.path), httpStatus: (e.http_status as number) ?? null, fetchedAt: iso(e.fetched_at), extract: json(e.extract), ok: Boolean(e.ok) })) };
    },
    async promotionChecks(promotionId) {
      return (await db.query<R>(`${CHECK_SELECT} WHERE c.promotion_id = $1 ORDER BY c.created_at ASC`, [promotionId])).map(toCheck);
    },
    async getReceipt(checkId) {
      const [r] = await db.query<R>(`SELECT * FROM receipts WHERE check_id = $1`, [checkId]);
      return r ? toReceipt(r) : null;
    },
    async claimReceipt(checkId, init, leaseSec, maxAttempts) {
      const rows = await db.query<R>(
        `INSERT INTO receipts (check_id, network, memo, signer, memo_version, status, attempts, lease_until)
         VALUES ($1,$2,$3,$4,$5,'sending',0, now() + make_interval(secs => $6))
         ON CONFLICT (check_id) DO UPDATE SET status = 'sending', lease_until = now() + make_interval(secs => $6)
         WHERE receipts.status IN ('pending','sending','submitted','failed')
           AND (receipts.lease_until IS NULL OR receipts.lease_until < now())
           AND receipts.attempts < $7
         RETURNING *`, [checkId, init.network, init.memo, init.signer, init.memoVersion, leaseSec, maxAttempts]);
      return rows[0] ? toReceipt(rows[0]) : null;
    },
    async markSubmitted(checkId, signature) {
      await db.query(`UPDATE receipts SET signature = $2, status = 'submitted', submitted_at = now(), attempts = attempts + 1, last_error = NULL WHERE check_id = $1`, [checkId, signature]);
    },
    async markConfirmed(checkId, finalized) {
      await db.tx([
        { text: `UPDATE receipts SET status = $2, confirmed_at = COALESCE(confirmed_at, now()), finalized_at = CASE WHEN $2 = 'finalized' THEN COALESCE(finalized_at, now()) ELSE finalized_at END, lease_until = NULL, last_error = NULL WHERE check_id = $1`, params: [checkId, finalized ? "finalized" : "confirmed"] },
        { text: `UPDATE checks SET status = 'complete', updated_at = now() WHERE id = $1 AND status IN ('ruled','complete')`, params: [checkId] },
      ]);
    },
    async markFailed(checkId, error, backoffSec, terminal, clearSignature = false) {
      await db.query(`UPDATE receipts SET status = CASE WHEN $3 THEN 'failed' WHEN signature IS NOT NULL AND NOT $5 THEN 'submitted' ELSE 'pending' END,
          last_error = $2, signature = CASE WHEN $5 THEN NULL ELSE signature END, lease_until = now() + make_interval(secs => $4) WHERE check_id = $1`,
        [checkId, error.slice(0, 200), terminal, backoffSec, clearSignature]);
    },
    async releaseReceipt(checkId, waitSec) {
      await db.query(`UPDATE receipts SET status = CASE WHEN signature IS NULL THEN 'pending' ELSE 'submitted' END, lease_until = now() + make_interval(secs => $2) WHERE check_id = $1 AND status IN ('sending','submitted','pending')`, [checkId, waitSec]);
    },
    async stats() {
      const rows = await db.query<{ card: unknown }>(`SELECT c.card FROM checks c JOIN promotions p ON p.id = c.promotion_id WHERE c.card IS NOT NULL AND p.visibility = 'public'`);
      const s: Stats = { checks: rows.length, claims: 0, supported: 0, contradicted: 0, cant_verify: 0, receipts: 0, lastReceipt: null };
      for (const r of rows) { const n = countVerdicts(json<Card>(r.card)); s.supported += n.supported; s.contradicted += n.contradicted; s.cant_verify += n.cant_verify; }
      s.claims = s.supported + s.contradicted + s.cant_verify;
      const [rc] = await db.query<{ n: string }>(`SELECT count(*) AS n FROM receipts WHERE status IN ('confirmed','finalized')`);
      const [last] = await db.query<R>(`SELECT check_id, signature, network FROM receipts WHERE status IN ('confirmed','finalized') AND signature IS NOT NULL ORDER BY confirmed_at DESC NULLS LAST LIMIT 1`);
      s.receipts = Number(rc?.n ?? 0);
      s.lastReceipt = last ? { checkId: String(last.check_id), signature: String(last.signature), network: String(last.network) } : null;
      return s;
    },
    async ledgerRows(limit) {
      const rows = await db.query<R>(`SELECT c.id, c.card, c.kind, c.created_at, c.promotion_id, p.source_kind, p.norm_fingerprint
        FROM checks c JOIN promotions p ON p.id = c.promotion_id WHERE c.card IS NOT NULL AND p.visibility = 'public' ORDER BY c.created_at DESC LIMIT $1`, [limit]);
      return rows.map((r): LedgerRow => ({ card: json<Card>(r.card), checkId: String(r.id), promotionId: String(r.promotion_id), kind: r.kind as LedgerRow["kind"], sourceKind: r.source_kind as LedgerRow["sourceKind"], normFingerprint: String(r.norm_fingerprint), createdAt: iso(r.created_at)! }));
    },
    async listRecent(limit) {
      const rows = await db.query<R>(`SELECT c.id, c.input_text, c.token_address, c.created_at, c.card, p.source_kind, r.status AS r_status, r.signature AS r_sig, r.network AS r_net
        FROM checks c JOIN promotions p ON p.id = c.promotion_id LEFT JOIN receipts r ON r.check_id = c.id
        WHERE c.card IS NOT NULL AND p.visibility = 'public' ORDER BY c.created_at DESC LIMIT $1`, [limit]);
      return rows.map((r): RecentCheck => ({ id: String(r.id), inputText: String(r.input_text), tokenAddress: String(r.token_address), createdAt: iso(r.created_at)!,
        counts: countVerdicts(json<Card>(r.card)), sourceKind: r.source_kind as RecentCheck["sourceKind"],
        receipt: r.r_status ? { status: String(r.r_status), signature: (r.r_sig as string) ?? null, network: String(r.r_net) } : null }));
    },
    async hit(bucket, ttlSec) {
      const [r] = await db.query<{ count: number }>(
        `INSERT INTO rate_limits (bucket, count, expires_at) VALUES ($1, 1, now() + make_interval(secs => $2))
         ON CONFLICT (bucket) DO UPDATE SET
           count = CASE WHEN rate_limits.expires_at < now() THEN 1 ELSE rate_limits.count + 1 END,
           expires_at = CASE WHEN rate_limits.expires_at < now() THEN now() + make_interval(secs => $2) ELSE rate_limits.expires_at END
         RETURNING count`, [bucket, ttlSec]);
      return Number(r.count);
    },
    async firstSeen(updateId) {
      const r = await db.query(`INSERT INTO telegram_updates (update_id) VALUES ($1) ON CONFLICT DO NOTHING RETURNING update_id`, [updateId]);
      return r.length === 1;
    },
  };
}
