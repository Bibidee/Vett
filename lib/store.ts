import type { Card } from "./card";
import type { Claim, EvidenceRef, RuleResult } from "./types";

export type CheckStatus = "pending" | "extracting" | "fetching" | "ruled" | "complete" | "failed";
export type SourceKind = "user_web" | "user_telegram" | "collected_public" | "founder_test" | "synthetic" | "demo" | "legacy_unclassified";
export type Visibility = "public" | "unlisted";
export type ReceiptStatus = "pending" | "sending" | "submitted" | "confirmed" | "finalized" | "failed";

export interface CheckRow {
  id: string; source: "web" | "telegram"; inputText: string; tokenAddress: string; poolAddress: string | null; poolDex: string | null;
  status: CheckStatus; rulesVersion: string; cardHash: string | null; card: Card | null; errorCode: string | null; createdAt: string;
  promotionId: string; kind: "initial" | "recheck"; previousCheckId: string | null;
  promotion: { sourceKind: SourceKind; visibility: Visibility; sourceUrl: string | null; platform: string | null; publishedAt: string | null; collectedAt: string | null };
}
export interface EvidenceRow { key: string; path: string; httpStatus: number | null; fetchedAt: string | null; extract: unknown; ok: boolean }
export interface ReceiptRow {
  checkId: string; network: string; memo: string; signature: string | null; status: ReceiptStatus; attempts: number;
  confirmedAt: string | null; finalizedAt?: string | null; signer?: string | null; memoVersion?: string; leaseUntil?: string | null; submittedAt?: string | null; lastError?: string | null;
}
export interface NewPromotion {
  text: string; token: string; sourceKind: SourceKind; visibility: Visibility; source: "web" | "telegram";
  sourceUrl?: string | null; platform?: string | null; externalId?: string | null; publishedAt?: string | null; collectedAt?: string | null;
}

export interface Store {
  /** Creates (or reuses, for identical public text + token) a promotion and a new check under it. */
  createCheck(checkId: string, p: NewPromotion, rulesVersion: string): Promise<{ promotionId: string; kind: "initial" | "recheck"; previousCheckId: string | null }>;
  /** New immutable check under an existing promotion (Claim History). */
  createRecheck(checkId: string, promotionId: string, rulesVersion: string): Promise<{ previousCheckId: string | null } | null>;
  patchCheck(id: string, p: Partial<Pick<CheckRow, "status" | "poolAddress" | "poolDex" | "errorCode">>): Promise<void>;
  saveEvidence(id: string, rows: EvidenceRow[]): Promise<void>;
  /** Verdicts + card + hash + status=ruled are written together; refuses to overwrite a sealed card. */
  saveRuled(id: string, claims: Claim[], results: RuleResult[], card: Card, hash: string): Promise<void>;
  getCheck(id: string): Promise<(CheckRow & { evidence: EvidenceRow[] }) | null>;
  /** All checks of one promotion, oldest first (cards included). */
  promotionChecks(promotionId: string): Promise<CheckRow[]>;
  getReceipt(checkId: string): Promise<ReceiptRow | null>;
  /**
   * Atomically takes the right to send a receipt (A-17). Returns the row if this caller now holds the lease, or null if
   * another caller holds it, the receipt is already confirmed, or the attempt budget is spent.
   */
  claimReceipt(checkId: string, init: { network: string; memo: string; signer: string; memoVersion: string }, leaseSec: number, maxAttempts: number): Promise<ReceiptRow | null>;
  /** Persist the signature before broadcasting, so a retry can find the transaction instead of sending a second one. */
  markSubmitted(checkId: string, signature: string): Promise<void>;
  markConfirmed(checkId: string, finalized: boolean): Promise<void>;
  /** Records a failure and holds the lease for `backoffSec` before another attempt may start. */
  markFailed(checkId: string, error: string, backoffSec: number, terminal: boolean, clearSignature?: boolean): Promise<void>;
  /** Releases the lease without counting a failure (e.g. still waiting for a submitted signature). */
  releaseReceipt(checkId: string, waitSec: number): Promise<void>;
  stats(): Promise<Stats>;
  /** Cards for the Shill Ledger with cohort metadata (public only), newest first. */
  ledgerRows(limit: number): Promise<LedgerRow[]>;
  listRecent(limit: number): Promise<RecentCheck[]>;
  /** Atomically increments and returns the new count for a bucket, creating it with a TTL. */
  hit(bucket: string, ttlSec: number): Promise<number>;
  /** True the first time an update id is seen (Telegram dedupe, A-19). */
  firstSeen(updateId: number): Promise<boolean>;
}

export interface Stats { checks: number; claims: number; supported: number; contradicted: number; cant_verify: number; receipts: number; lastReceipt: { checkId: string; signature: string; network: string } | null }
export interface RecentCheck { id: string; inputText: string; tokenAddress: string; createdAt: string; receipt: { status: string; signature: string | null; network: string } | null; counts: { supported: number; contradicted: number; cant_verify: number }; sourceKind: SourceKind }
export interface LedgerRow { card: Card; checkId: string; promotionId: string; kind: "initial" | "recheck"; sourceKind: SourceKind; normFingerprint: string; createdAt: string }
export const countVerdicts = (card: Card | null) => {
  const c = { supported: 0, contradicted: 0, cant_verify: 0 };
  for (const x of card?.claims ?? []) if (x.type !== "other") c[x.verdict]++; // off-chain statements are not claims tested
  return c;
};
export type { EvidenceRef };
