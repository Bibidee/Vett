import { boolean, integer, jsonb, numeric, pgTable, primaryKey, text, timestamp, varchar } from "drizzle-orm/pg-core";

export const checks = pgTable("checks", {
  id: varchar("id", { length: 26 }).primaryKey(),
  source: text("source").notNull(), // web | telegram
  inputText: text("input_text").notNull(),
  tokenAddress: varchar("token_address", { length: 44 }).notNull(),
  poolAddress: varchar("pool_address", { length: 44 }),
  poolDex: text("pool_dex"),
  status: text("status").notNull(), // pending|extracting|fetching|ruled|complete|failed
  rulesVersion: text("rules_version").notNull(),
  cardHash: varchar("card_hash", { length: 64 }),
  card: jsonb("card"), // canonical card JSON exactly as hashed
  errorCode: text("error_code"),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});
export const claims = pgTable("claims", {
  id: text("id").primaryKey(), // `${checkId}:${n}`
  checkId: varchar("check_id", { length: 26 }).notNull(),
  idx: integer("idx").notNull(),
  type: text("type").notNull(), operator: text("operator"), value: numeric("value"), unit: text("unit"), authority: text("authority"),
  span: text("span").notNull(), spanStart: integer("span_start"),
});
export const evidence = pgTable("evidence", {
  id: text("id").primaryKey(),
  checkId: varchar("check_id", { length: 26 }).notNull(),
  key: text("key").notNull(), path: text("path").notNull(), httpStatus: integer("http_status"),
  fetchedAt: timestamp("fetched_at", { withTimezone: true }), extract: jsonb("extract"), ok: boolean("ok").notNull(),
});
export const verdicts = pgTable("verdicts", {
  claimId: text("claim_id").primaryKey(),
  verdict: text("verdict").notNull(), actual: jsonb("actual"), ruleId: text("rule_id").notNull(), reason: text("reason").notNull(), explanation: text("explanation").notNull(),
});
export const receipts = pgTable("receipts", {
  checkId: varchar("check_id", { length: 26 }).primaryKey(),
  network: text("network").notNull(), memo: text("memo").notNull(), signature: text("signature"),
  status: text("status").notNull(), // pending|confirmed|failed
  attempts: integer("attempts").notNull().default(0), confirmedAt: timestamp("confirmed_at", { withTimezone: true }),
});
export const rateLimits = pgTable("rate_limits", {
  bucket: text("bucket").notNull(), count: integer("count").notNull(), expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
}, (t) => [primaryKey({ columns: [t.bucket] })]);
