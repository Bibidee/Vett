import { describe, expect, it } from "vitest";
import { parseCsv, prepareCorpus, redact, scoreExtraction, scoreVerdicts } from "@/lib/research";

// SYNTHETIC rows for testing the pipeline only. Never imported into research data.
const MINT = "DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263";
const csv = `# comment line
platform,source_url,published_at,token_address,text,collector,notes
telegram,https://t.me/s/example/1,2026-12-01T10:00:00Z,${MINT},"LP burned, dev holds 0%, 5k holders. Ping @someuser",me,
x,https://x.com/a/status/1,2026-12-01T11:00:00Z,${MINT},"LP burned, dev holds 0%, 5k holders. Ping @other",me,
x,https://x.com/a/status/2,,${MINT},"Great memes only, nothing else here at all",me,
x,https://x.com/a/status/1,,${MINT},"duplicate url, LP locked",me,
web,http://insecure.example/1,,${MINT},"LP locked and 5k holders here",me,
x,https://x.com/a/status/3,2099-01-01T00:00:00Z,${MINT},"LP locked and 5k holders here",me,
x,https://x.com/a/status/4,,0xabc,"LP locked and 5k holders here",me,
`;

describe("corpus import (synthetic rows)", () => {
  const { items, rejected } = prepareCorpus(parseCsv(csv));
  it("validates rows and reports why rejected", () => {
    expect(rejected.map((r) => r.reason)).toEqual(["duplicate source_url", "source_url must be https", "published_at is not a valid past ISO date", "token_address is not a Solana public key"]);
  });
  it("redacts handles; marks reposts and claim-free rows ineligible", () => {
    expect(items[0].text).toContain("@[user]"); expect(items[0].text).not.toContain("someuser");
    expect(items.map((i) => i.reason)).toEqual(["eligible", "repost_of_earlier_row", "no_claim_candidate"]);
    expect(items[0].split).toMatch(/heldout|dev/);
  });
  it("redact() covers t.me usernames but keeps public channel post links", () => {
    expect(redact("join t.me/someguy or see https://t.me/s/chan/1")).toBe("join t.me/[user] or see https://t.me/s/chan/1");
  });
});

describe("scoring", () => {
  const gold = [
    { checkId: "a", span: "dev holds 0%", type: "dev_holding", operator: "~", value: 0, negated: false, modality: "asserted", humanVerdict: "contradicted" },
    { checkId: "a", span: "5k holders", type: "holder_count", operator: ">=", value: 5000, negated: false, modality: "asserted", humanVerdict: "supported" },
  ];
  it("precision / recall / attribute accuracy", () => {
    const s = scoreExtraction([{ gold, pred: [
      { span: "dev holds 0%", type: "dev_holding", operator: "~", value: 0, negated: false, modality: "asserted" },
      { span: "LP burned", type: "liquidity_burned", operator: "is", value: null },
    ] }]);
    expect([s.tp, s.fp, s.fn, s.precision, s.recall, s.operatorAcc]).toEqual([1, 1, 1, 0.5, 0.5, 1]);
  });
  it("verdict agreement separates false Supported and false Contradicted", () => {
    expect(scoreVerdicts([{ human: "supported", vett: "supported" }, { human: "cant_verify", vett: "contradicted" }, { human: "contradicted", vett: "cant_verify" }]))
      .toEqual({ n: 3, agree: 1, agreement: 1 / 3, falseSupported: 0, falseContradicted: 1, abstainedOnHumanDecided: 1 });
  });
});
