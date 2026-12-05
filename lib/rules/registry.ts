/**
 * Rule registry. Versions are code constants, bound at build time: an environment variable can no longer relabel
 * changed logic as an older version (A-16). Any change to a rule's behaviour must bump its version here AND update
 * tests/unit/golden.test.ts, which pins expected verdicts per version. Old cards keep the versions they were sealed with.
 */
export const RULESET_VERSION = "2.2.0";

export const RULE_VERSIONS = {
  "R-LIQ-LOCK": "2.1.0",
  "R-LIQ-BURN": "2.0.0",
  "R-LIQ-PERM": "2.0.0",
  "R-LIQ-DUR": "2.0.0",
  "R-LIQ-REM": "2.0.0",
  "R-DEV": "2.0.0",
  "R-AUTH": "2.0.0",
  "R-HOLD": "2.0.0",
  "R-TOP10": "2.0.0",
  "R-MCAP": "2.2.0",
  "R-AGE": "2.2.0",
  "R-GRAD": "2.2.0",
  "R-SCOPE": "2.0.0",
  "R-OFF": "2.0.0",
  "R-ERR": "2.0.0",
} as const;
export type RuleId = keyof typeof RULE_VERSIONS;

/** History, for the method page and old cards. */
export const RULESET_HISTORY = [
  { version: "1.0.0", from: "2026-12-03", summary: "Five rules (LIQ, DEV, AUTH, HOLD, TOP10) with fixed thresholds; superseded after the 4 Dec audit (AUDIT.md A-01…A-11)." },
  { version: "2.0.0", from: "2026-12-04", summary: "Claim-specific bounds and operators, liquidity split into lock/burn/permanent/duration/no-removal, symmetric freshness, ownership scope, strict authority parsing, non-asserted claims never decided." },
  { version: "2.1.0", from: "2026-12-04", summary: "R-LIQ-LOCK 2.1.0: no main-pool-share threshold. Token-wide locked liquidity is bounded exactly over the listed pools (other pools' locks unknown); a verdict needs the whole interval on one side; incomplete pool lists abstain." },
  { version: "2.2.0", from: "2026-12-05", summary: "New rules R-MCAP (market cap / FDV claims, judged against the 7-day price range so a claim that was true earlier is never Contradicted), R-AGE (token age, from the earliest listed pool) and R-GRAD (launchpad graduation, any launchpad Coingecko indexes). All existing rules are unchanged." },
] as const;
