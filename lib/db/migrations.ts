/**
 * Versioned, append-only migrations (A-21). Never edit a shipped migration; add a new one.
 * Every statement is idempotent so a migration interrupted mid-way can be re-run. Constraints on existing tables are
 * added NOT VALID: they bind new rows immediately without failing on legacy rows (validate later, deliberately).
 * Imported by scripts/migrate.mjs (Node type stripping), so this file uses no path aliases and no runtime imports.
 */
export interface Migration { id: number; name: string; statements: string[] }

export const MIGRATIONS: Migration[] = [
  {
    id: 1,
    name: "v1 baseline (matches the schema created on 3-4 Dec 2026)",
    statements: [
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
    ],
  },
  {
    id: 2,
    name: "promotions + provenance + visibility, receipt leases, telegram dedupe, integrity constraints",
    statements: [
      `CREATE TABLE IF NOT EXISTS promotions (
        id varchar(26) PRIMARY KEY,
        fingerprint char(64) NOT NULL,
        norm_fingerprint char(64) NOT NULL,
        text text NOT NULL,
        token_address varchar(44) NOT NULL,
        source_kind text NOT NULL CHECK (source_kind IN ('user_web','user_telegram','collected_public','founder_test','synthetic','demo','legacy_unclassified')),
        source_url text, platform text, external_id text,
        published_at timestamptz, collected_at timestamptz,
        visibility text NOT NULL DEFAULT 'public' CHECK (visibility IN ('public','unlisted')),
        created_at timestamptz NOT NULL DEFAULT now())`,
      `CREATE UNIQUE INDEX IF NOT EXISTS promotions_fingerprint_uq ON promotions (fingerprint)`,
      `CREATE INDEX IF NOT EXISTS promotions_norm_idx ON promotions (norm_fingerprint)`,
      `CREATE INDEX IF NOT EXISTS promotions_token_idx ON promotions (token_address)`,
      `ALTER TABLE checks ADD COLUMN IF NOT EXISTS promotion_id varchar(26)`,
      `ALTER TABLE checks ADD COLUMN IF NOT EXISTS kind text NOT NULL DEFAULT 'initial'`,
      `ALTER TABLE checks ADD COLUMN IF NOT EXISTS previous_check_id varchar(26)`,
      `ALTER TABLE checks ADD COLUMN IF NOT EXISTS updated_at timestamptz NOT NULL DEFAULT now()`,
      `CREATE INDEX IF NOT EXISTS checks_promotion_idx ON checks (promotion_id, created_at)`,
      `CREATE INDEX IF NOT EXISTS checks_created_idx ON checks (created_at DESC)`,
      // Backfill: every legacy check becomes its own legacy promotion. Telegram-origin rows become unlisted (privacy).
      `INSERT INTO promotions (id, fingerprint, norm_fingerprint, text, token_address, source_kind, visibility, created_at)
        SELECT c.id, md5('legacy:' || c.id) || md5('legacy2:' || c.id), md5('legacy:' || c.id) || md5('legacy2:' || c.id), c.input_text, c.token_address,
               'legacy_unclassified', CASE WHEN c.source = 'telegram' THEN 'unlisted' ELSE 'public' END, c.created_at
        FROM checks c WHERE c.promotion_id IS NULL ON CONFLICT (id) DO NOTHING`,
      `UPDATE checks SET promotion_id = id WHERE promotion_id IS NULL`,
      `ALTER TABLE receipts ADD COLUMN IF NOT EXISTS lease_until timestamptz`,
      `ALTER TABLE receipts ADD COLUMN IF NOT EXISTS last_error text`,
      `ALTER TABLE receipts ADD COLUMN IF NOT EXISTS signer varchar(44)`,
      `ALTER TABLE receipts ADD COLUMN IF NOT EXISTS memo_version text NOT NULL DEFAULT 'v1'`,
      `ALTER TABLE receipts ADD COLUMN IF NOT EXISTS submitted_at timestamptz`,
      `ALTER TABLE receipts ADD COLUMN IF NOT EXISTS finalized_at timestamptz`,
      `CREATE UNIQUE INDEX IF NOT EXISTS receipts_signature_uq ON receipts (signature) WHERE signature IS NOT NULL`,
      `CREATE TABLE IF NOT EXISTS telegram_updates (update_id bigint PRIMARY KEY, received_at timestamptz NOT NULL DEFAULT now())`,
      `CREATE UNIQUE INDEX IF NOT EXISTS claims_check_idx_uq ON claims (check_id, idx)`,
      `DO $$ BEGIN
         IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'checks_promotion_fk') THEN
           ALTER TABLE checks ADD CONSTRAINT checks_promotion_fk FOREIGN KEY (promotion_id) REFERENCES promotions(id) NOT VALID; END IF;
         IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'claims_check_fk') THEN
           ALTER TABLE claims ADD CONSTRAINT claims_check_fk FOREIGN KEY (check_id) REFERENCES checks(id) NOT VALID; END IF;
         IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'evidence_check_fk') THEN
           ALTER TABLE evidence ADD CONSTRAINT evidence_check_fk FOREIGN KEY (check_id) REFERENCES checks(id) NOT VALID; END IF;
         IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'verdicts_claim_fk') THEN
           ALTER TABLE verdicts ADD CONSTRAINT verdicts_claim_fk FOREIGN KEY (claim_id) REFERENCES claims(id) NOT VALID; END IF;
         IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'receipts_check_fk') THEN
           ALTER TABLE receipts ADD CONSTRAINT receipts_check_fk FOREIGN KEY (check_id) REFERENCES checks(id) NOT VALID; END IF;
         IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'checks_status_ck') THEN
           ALTER TABLE checks ADD CONSTRAINT checks_status_ck CHECK (status IN ('pending','extracting','fetching','ruled','complete','failed')) NOT VALID; END IF;
         IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'checks_kind_ck') THEN
           ALTER TABLE checks ADD CONSTRAINT checks_kind_ck CHECK (kind IN ('initial','recheck')) NOT VALID; END IF;
         IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'receipts_status_ck') THEN
           ALTER TABLE receipts ADD CONSTRAINT receipts_status_ck CHECK (status IN ('pending','sending','submitted','confirmed','finalized','failed')) NOT VALID; END IF;
       END $$`,
    ],
  },
];

/** Minimal database surface shared by Neon (production) and PGlite (tests). */
export interface Db {
  query<T = Record<string, unknown>>(text: string, params?: unknown[]): Promise<T[]>;
  /** Runs statements atomically (one transaction). */
  tx(stmts: { text: string; params?: unknown[] }[]): Promise<void>;
}

/** Applies pending migrations in order, each in its own transaction, recording them in schema_migrations. */
export async function runMigrations(db: Db, log: (s: string) => void = () => {}): Promise<number[]> {
  await db.query(`CREATE TABLE IF NOT EXISTS schema_migrations (id integer PRIMARY KEY, name text NOT NULL, applied_at timestamptz NOT NULL DEFAULT now())`);
  const done = new Set((await db.query<{ id: number }>(`SELECT id FROM schema_migrations`)).map((r) => Number(r.id)));
  const applied: number[] = [];
  for (const m of [...MIGRATIONS].sort((a, b) => a.id - b.id)) {
    if (done.has(m.id)) continue;
    await db.tx([...m.statements.map((text) => ({ text })), { text: `INSERT INTO schema_migrations (id, name) VALUES ($1, $2)`, params: [m.id, m.name] }]);
    log(`migration ${m.id} applied: ${m.name}`);
    applied.push(m.id);
  }
  return applied;
}
