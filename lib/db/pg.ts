import { neon } from "@neondatabase/serverless";
import { drizzle } from "drizzle-orm/neon-http";
import { desc, eq, isNotNull, sql } from "drizzle-orm";
import * as t from "./schema";
import { countVerdicts, type CheckRow, type EvidenceRow, type ReceiptRow, type Store } from "../store";
import type { Card } from "../card";

export function pgStore(url: string): Store {
  const db = drizzle(neon(url));
  const iso = (d: Date | null) => (d ? d.toISOString() : null);
  return {
    async createCheck(c) { await db.insert(t.checks).values({ id: c.id, source: c.source, inputText: c.inputText, tokenAddress: c.tokenAddress, rulesVersion: c.rulesVersion, status: "pending" }); },
    async patchCheck(id, p) { await db.update(t.checks).set(p).where(eq(t.checks.id, id)); },
    async saveEvidence(id, rows) {
      if (!rows.length) return;
      await db.insert(t.evidence).values(rows.map((r) => ({ id: `${id}:${r.key}`, checkId: id, key: r.key, path: r.path, httpStatus: r.httpStatus, fetchedAt: r.fetchedAt ? new Date(r.fetchedAt) : null, extract: r.extract ?? null, ok: r.ok })));
    },
    async saveRuled(id, claims, results, card, hash) {
      await db.batch([
        ...(claims.length ? [db.insert(t.claims).values(claims.map((c, i) => ({ id: `${id}:${i}`, checkId: id, idx: i, type: c.type, operator: c.operator, value: c.value === null ? null : String(c.value), unit: c.unit, authority: c.authority, span: c.span, spanStart: null })))] : []),
        ...(results.length ? [db.insert(t.verdicts).values(results.map((r, i) => ({ claimId: `${id}:${i}`, verdict: r.verdict, actual: r.actual, ruleId: r.ruleId, reason: r.reason, explanation: r.explanation })))] : []),
        db.update(t.checks).set({ card, cardHash: hash, status: "ruled" }).where(eq(t.checks.id, id)),
      ] as unknown as [never, ...never[]]);
    },
    async getCheck(id) {
      const [c] = await db.select().from(t.checks).where(eq(t.checks.id, id));
      if (!c) return null;
      const ev = await db.select().from(t.evidence).where(eq(t.evidence.checkId, id));
      return {
        id: c.id, source: c.source as CheckRow["source"], inputText: c.inputText, tokenAddress: c.tokenAddress, poolAddress: c.poolAddress, poolDex: c.poolDex,
        status: c.status as CheckRow["status"], rulesVersion: c.rulesVersion, cardHash: c.cardHash, card: (c.card as Card | null) ?? null, errorCode: c.errorCode, createdAt: c.createdAt.toISOString(),
        evidence: ev.map((e): EvidenceRow => ({ key: e.key, path: e.path, httpStatus: e.httpStatus, fetchedAt: iso(e.fetchedAt), extract: e.extract, ok: e.ok })),
      };
    },
    async upsertReceipt(r) {
      await db.insert(t.receipts).values({ checkId: r.checkId, network: r.network, memo: r.memo, signature: r.signature, status: r.status, attempts: r.attempts, confirmedAt: r.confirmedAt ? new Date(r.confirmedAt) : null })
        .onConflictDoUpdate({ target: t.receipts.checkId, set: { signature: r.signature, status: r.status, attempts: r.attempts, confirmedAt: r.confirmedAt ? new Date(r.confirmedAt) : null } });
    },
    async getReceipt(checkId) {
      const [r] = await db.select().from(t.receipts).where(eq(t.receipts.checkId, checkId));
      return r ? ({ checkId: r.checkId, network: r.network, memo: r.memo, signature: r.signature, status: r.status as ReceiptRow["status"], attempts: r.attempts, confirmedAt: iso(r.confirmedAt) }) : null;
    },
    async listRecent(limit) {
      const rows = await db.select({ id: t.checks.id, inputText: t.checks.inputText, tokenAddress: t.checks.tokenAddress, createdAt: t.checks.createdAt, card: t.checks.card,
        rStatus: t.receipts.status, rSig: t.receipts.signature, rNet: t.receipts.network })
        .from(t.checks).leftJoin(t.receipts, eq(t.receipts.checkId, t.checks.id))
        .where(isNotNull(t.checks.card)).orderBy(desc(t.checks.createdAt)).limit(limit);
      return rows.map((r) => ({ id: r.id, inputText: r.inputText, tokenAddress: r.tokenAddress, createdAt: r.createdAt.toISOString(), counts: countVerdicts(r.card as Card | null),
        receipt: r.rStatus ? { status: r.rStatus, signature: r.rSig, network: r.rNet ?? "" } : null }));
    },
    async cards(limit) {
      const rows = await db.select({ card: t.checks.card }).from(t.checks).where(isNotNull(t.checks.card)).orderBy(desc(t.checks.createdAt)).limit(limit);
      return rows.map((r) => r.card as Card);
    },
    async stats() {
      const [v] = await db.execute<{ checks: string; supported: string; contradicted: string; cant_verify: string }>(sql`
        SELECT count(DISTINCT c.id) AS checks,
               count(*) FILTER (WHERE x->>'verdict' = 'supported') AS supported,
               count(*) FILTER (WHERE x->>'verdict' = 'contradicted') AS contradicted,
               count(*) FILTER (WHERE x->>'verdict' = 'cant_verify') AS cant_verify
        FROM checks c LEFT JOIN LATERAL jsonb_array_elements(COALESCE(c.card->'claims', '[]'::jsonb)) x ON true
        WHERE c.card IS NOT NULL`).then((r) => r.rows);
      const [rc] = await db.execute<{ n: string }>(sql`SELECT count(*) AS n FROM receipts WHERE status = 'confirmed'`).then((r) => r.rows);
      const [last] = await db.select({ checkId: t.receipts.checkId, signature: t.receipts.signature, network: t.receipts.network }).from(t.receipts)
        .where(eq(t.receipts.status, "confirmed")).orderBy(desc(t.receipts.confirmedAt)).limit(1);
      const n = (x?: string) => Number(x ?? 0);
      const s = { checks: n(v?.checks), supported: n(v?.supported), contradicted: n(v?.contradicted), cant_verify: n(v?.cant_verify) };
      return { ...s, claims: s.supported + s.contradicted + s.cant_verify, receipts: n(rc?.n), lastReceipt: last?.signature ? { checkId: last.checkId, signature: last.signature, network: last.network } : null };
    },
    async hit(bucket, ttlSec) {
      const exp = new Date(Date.now() + ttlSec * 1000);
      const rows = await db.insert(t.rateLimits).values({ bucket, count: 1, expiresAt: exp })
        .onConflictDoUpdate({ target: t.rateLimits.bucket, set: {
          count: sql`CASE WHEN ${t.rateLimits.expiresAt} < now() THEN 1 ELSE ${t.rateLimits.count} + 1 END`,
          expiresAt: sql`CASE WHEN ${t.rateLimits.expiresAt} < now() THEN ${exp.toISOString()}::timestamptz ELSE ${t.rateLimits.expiresAt} END`,
        } }).returning({ count: t.rateLimits.count });
      return rows[0].count;
    },
  };
}
