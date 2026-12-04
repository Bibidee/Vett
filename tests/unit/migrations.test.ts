import { describe, expect, it } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { MIGRATIONS, runMigrations } from "@/lib/db/migrations";
import { pgliteDb } from "@/lib/db/sql";

describe("migrations on a disposable Postgres (PGlite)", () => {
  it("apply from empty, then are a no-op on re-run", async () => {
    const db = pgliteDb(new PGlite() as never);
    expect(await runMigrations(db)).toEqual(MIGRATIONS.map((m) => m.id));
    expect(await runMigrations(db)).toEqual([]);
    const t = await db.query<{ table_name: string }>(`SELECT table_name FROM information_schema.tables WHERE table_schema = 'public' ORDER BY 1`);
    expect(t.map((r) => r.table_name)).toEqual(expect.arrayContaining(["checks", "claims", "evidence", "promotions", "rate_limits", "receipts", "schema_migrations", "telegram_updates", "verdicts"]));
  });
  it("upgrade from the v1 schema with live-like rows: backfills promotions, keeps data, telegram rows unlisted", async () => {
    const db = pgliteDb(new PGlite() as never);
    for (const s of MIGRATIONS[0].statements) await db.query(s);
    await db.query(`INSERT INTO checks (id, source, input_text, token_address, status, rules_version, created_at) VALUES ('01AAAAAAAAAAAAAAAAAAAAAAAA','web','LP burned 5k holders','Tok','ruled','1.0.0', now()), ('01BBBBBBBBBBBBBBBBBBBBBBBB','telegram','dev 0%','Tok','ruled','1.0.0', now())`);
    await db.query(`INSERT INTO receipts (check_id, network, memo, signature, status, attempts) VALUES ('01AAAAAAAAAAAAAAAAAAAAAAAA','devnet','vett:v1:x:y','SIG','confirmed',1)`);
    // record v1 as applied, as production would have no schema_migrations table yet: the runner re-applies 1 idempotently
    expect(await runMigrations(db)).toEqual([1, 2]);
    const p = await db.query<{ id: string; source_kind: string; visibility: string }>(`SELECT id, source_kind, visibility FROM promotions ORDER BY id`);
    expect(p).toEqual([{ id: "01AAAAAAAAAAAAAAAAAAAAAAAA", source_kind: "legacy_unclassified", visibility: "public" }, { id: "01BBBBBBBBBBBBBBBBBBBBBBBB", source_kind: "legacy_unclassified", visibility: "unlisted" }]);
    const c = await db.query<{ promotion_id: string; kind: string }>(`SELECT promotion_id, kind FROM checks ORDER BY id`);
    expect(c.every((r) => r.kind === "initial" && r.promotion_id)).toBe(true);
    expect((await db.query(`SELECT * FROM receipts`)).length).toBe(1);
  });
  it("constraints bind new rows", async () => {
    const db = pgliteDb(new PGlite() as never);
    await runMigrations(db);
    await expect(db.query(`INSERT INTO claims (id, check_id, idx, type, span) VALUES ('x:0','NOPE',0,'other','s')`)).rejects.toThrow();
    await expect(db.query(`INSERT INTO promotions (id, fingerprint, norm_fingerprint, text, token_address, source_kind) VALUES ('p','f','n','t','k','made_up')`)).rejects.toThrow();
  });
});
