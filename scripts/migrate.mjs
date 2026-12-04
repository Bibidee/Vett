// Creates Vett's tables if they don't exist. Runs before `next build` on Vercel, where DATABASE_URL is set.
// Idempotent; mirrors lib/db/schema.ts. Prints no connection details.
import { neon } from "@neondatabase/serverless";

const url = process.env.DATABASE_URL_UNPOOLED || process.env.DATABASE_URL;
if (!url) { console.log("migrate: no DATABASE_URL, skipping"); process.exit(0); }
const sql = neon(url);
const stmts = [
  `CREATE TABLE IF NOT EXISTS checks (id varchar(26) PRIMARY KEY, source text NOT NULL, input_text text NOT NULL, token_address varchar(44) NOT NULL,
    pool_address varchar(44), pool_dex text, status text NOT NULL, rules_version text NOT NULL, card_hash varchar(64), card jsonb, error_code text,
    created_at timestamptz NOT NULL DEFAULT now())`,
  `CREATE TABLE IF NOT EXISTS claims (id text PRIMARY KEY, check_id varchar(26) NOT NULL, idx integer NOT NULL, type text NOT NULL, operator text,
    value numeric, unit text, authority text, span text NOT NULL, span_start integer)`,
  `CREATE TABLE IF NOT EXISTS evidence (id text PRIMARY KEY, check_id varchar(26) NOT NULL, key text NOT NULL, path text NOT NULL, http_status integer,
    fetched_at timestamptz, extract jsonb, ok boolean NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS verdicts (claim_id text PRIMARY KEY, verdict text NOT NULL, actual jsonb, rule_id text NOT NULL, reason text NOT NULL, explanation text NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS receipts (check_id varchar(26) PRIMARY KEY, network text NOT NULL, memo text NOT NULL, signature text, status text NOT NULL,
    attempts integer NOT NULL DEFAULT 0, confirmed_at timestamptz)`,
  `CREATE TABLE IF NOT EXISTS rate_limits (bucket text PRIMARY KEY, count integer NOT NULL, expires_at timestamptz NOT NULL)`,
  `CREATE INDEX IF NOT EXISTS claims_check_idx ON claims (check_id)`,
  `CREATE INDEX IF NOT EXISTS evidence_check_idx ON evidence (check_id)`,
];
for (const s of stmts) await sql.query(s);
console.log(`migrate: ${stmts.length} statements applied`);
