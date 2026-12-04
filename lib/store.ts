import type { Card } from "./card";
import type { Claim, EvidenceRef, RuleResult } from "./types";

export type CheckStatus = "pending" | "extracting" | "fetching" | "ruled" | "complete" | "failed";
export interface CheckRow {
  id: string; source: "web" | "telegram"; inputText: string; tokenAddress: string; poolAddress: string | null; poolDex: string | null;
  status: CheckStatus; rulesVersion: string; cardHash: string | null; card: Card | null; errorCode: string | null; createdAt: string;
}
export interface EvidenceRow { key: string; path: string; httpStatus: number | null; fetchedAt: string | null; extract: unknown; ok: boolean }
export interface ReceiptRow { checkId: string; network: string; memo: string; signature: string | null; status: "pending" | "confirmed" | "failed"; attempts: number; confirmedAt: string | null }

export interface Store {
  createCheck(c: Pick<CheckRow, "id" | "source" | "inputText" | "tokenAddress" | "rulesVersion">): Promise<void>;
  patchCheck(id: string, p: Partial<Pick<CheckRow, "status" | "poolAddress" | "poolDex" | "errorCode">>): Promise<void>;
  saveEvidence(id: string, rows: EvidenceRow[]): Promise<void>;
  /** Verdicts + card + hash + status=ruled are written together (hash is fixed once verdicts exist). */
  saveRuled(id: string, claims: Claim[], results: RuleResult[], card: Card, hash: string): Promise<void>;
  getCheck(id: string): Promise<(CheckRow & { evidence: EvidenceRow[] }) | null>;
  upsertReceipt(r: ReceiptRow): Promise<void>;
  getReceipt(checkId: string): Promise<ReceiptRow | null>;
  /** Public totals for the home page (real, from stored cards and receipts). */
  stats(): Promise<Stats>;
  /** Hashed cards for the Shill Ledger, newest first. */
  cards(limit: number): Promise<Card[]>;
  /** Most recent checks that have verdicts (for the public feed). */
  listRecent(limit: number): Promise<RecentCheck[]>;
  /** Atomically increments and returns the new count for a bucket, creating it with a TTL. */
  hit(bucket: string, ttlSec: number): Promise<number>;
}

export interface Stats { checks: number; claims: number; supported: number; contradicted: number; cant_verify: number; receipts: number; lastReceipt: { checkId: string; signature: string; network: string } | null }
export interface RecentCheck { id: string; inputText: string; tokenAddress: string; createdAt: string; receipt: { status: string; signature: string | null; network: string } | null; counts: { supported: number; contradicted: number; cant_verify: number } }
export const countVerdicts = (card: Card | null) => {
  const c = { supported: 0, contradicted: 0, cant_verify: 0 };
  for (const x of card?.claims ?? []) c[x.verdict]++;
  return c;
};

export class MemoryStore implements Store {
  checks = new Map<string, CheckRow & { evidence: EvidenceRow[] }>();
  receipts = new Map<string, ReceiptRow>();
  buckets = new Map<string, { count: number; exp: number }>();
  async createCheck(c: Pick<CheckRow, "id" | "source" | "inputText" | "tokenAddress" | "rulesVersion">) {
    this.checks.set(c.id, { ...c, poolAddress: null, poolDex: null, status: "pending", cardHash: null, card: null, errorCode: null, createdAt: new Date().toISOString(), evidence: [] });
  }
  async patchCheck(id: string, p: Partial<CheckRow>) { Object.assign(this.checks.get(id)!, p); }
  async saveEvidence(id: string, rows: EvidenceRow[]) { this.checks.get(id)!.evidence = rows; }
  async saveRuled(id: string, _c: Claim[], _r: RuleResult[], card: Card, hash: string) { Object.assign(this.checks.get(id)!, { card, cardHash: hash, status: "ruled" }); }
  async getCheck(id: string) { return this.checks.get(id) ?? null; }
  async upsertReceipt(r: ReceiptRow) { this.receipts.set(r.checkId, r); }
  async getReceipt(id: string) { return this.receipts.get(id) ?? null; }
  async listRecent(limit: number) {
    return [...this.checks.values()].filter((c) => c.card).sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, limit)
      .map((c) => { const r = this.receipts.get(c.id); return { id: c.id, inputText: c.inputText, tokenAddress: c.tokenAddress, createdAt: c.createdAt, counts: countVerdicts(c.card), receipt: r ? { status: r.status, signature: r.signature, network: r.network } : null }; });
  }
  async cards(limit: number) { return [...this.checks.values()].filter((c) => c.card).sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, limit).map((c) => c.card!); }
  async stats() {
    const s: Stats = { checks: 0, claims: 0, supported: 0, contradicted: 0, cant_verify: 0, receipts: 0, lastReceipt: null };
    for (const c of this.checks.values()) { if (!c.card) continue; s.checks++; const n = countVerdicts(c.card); s.supported += n.supported; s.contradicted += n.contradicted; s.cant_verify += n.cant_verify; }
    s.claims = s.supported + s.contradicted + s.cant_verify;
    for (const r of this.receipts.values()) if (r.status === "confirmed" && r.signature) { s.receipts++; s.lastReceipt = { checkId: r.checkId, signature: r.signature, network: r.network }; }
    return s;
  }
  async hit(bucket: string, ttlSec: number) {
    const now = Date.now(); const b = this.buckets.get(bucket);
    if (!b || b.exp < now) { this.buckets.set(bucket, { count: 1, exp: now + ttlSec * 1000 }); return 1; }
    b.count++; return b.count;
  }
}
export type { EvidenceRef };
