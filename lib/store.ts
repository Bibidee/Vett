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
  /** Atomically increments and returns the new count for a bucket, creating it with a TTL. */
  hit(bucket: string, ttlSec: number): Promise<number>;
}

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
  async hit(bucket: string, ttlSec: number) {
    const now = Date.now(); const b = this.buckets.get(bucket);
    if (!b || b.exp < now) { this.buckets.set(bucket, { count: 1, exp: now + ttlSec * 1000 }); return 1; }
    b.count++; return b.count;
  }
}
export type { EvidenceRef };
