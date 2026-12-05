import { expect, test } from "@playwright/test";

const TOKEN = "As3rxG4S3zAfWiKfxdJmZNP2YERkif94yio9MZ7Jpump";
const OTHER = "DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263";

test("home: attribution, Telegram link, no horizontal overflow", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByText("On-chain data powered by Coingecko API").first()).toBeVisible();
  await expect(page.locator('a[href="https://t.me/VettCheckBot"]').first()).toBeVisible();
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow).toBeLessThanOrEqual(1);
});

test("T-08: submit a promo with an XSS payload; card renders it as text", async ({ page }) => {
  const xss = `<img src=x onerror="window.__pwned=1"> LP locked, 5k holders, dev holds 0%`;
  let dialog = false; page.on("dialog", () => { dialog = true; });
  await page.goto("/");
  await page.getByLabel("Promotion text").fill(xss);
  await page.getByLabel(/Token address/).fill(TOKEN);
  await page.getByRole("button", { name: /Check the claims/ }).click();
  await page.waitForURL(/\/c\/[0-9A-Z]{26}$/, { timeout: 30_000 });
  await expect(page.locator(".doc")).toContainText("<img src=x onerror=", { timeout: 60_000 });
  expect(await page.evaluate(() => (window as unknown as { __pwned?: number }).__pwned)).toBeUndefined();
  expect(dialog).toBe(false);
  await expect(page.locator(".claim").first()).toBeVisible({ timeout: 60_000 });
  await expect(page.getByText("On-chain data powered by Coingecko API").first()).toBeVisible();
});

test("two addresses in the text → user must pick the token", async ({ page }) => {
  await page.goto("/");
  await page.getByLabel("Promotion text").fill(`Two gems ${TOKEN} and ${OTHER} both LP locked`);
  await page.getByRole("button", { name: /Check the claims/ }).click();
  await expect(page.getByText("Which token should be checked?")).toBeVisible();
  await expect(page.getByRole("button", { name: new RegExp(TOKEN.slice(0, 6)) })).toBeVisible();
});

test("API: input errors (T-01) and size cap", async ({ request }) => {
  expect((await request.post("/api/checks", { data: { text: "short", tokenAddress: TOKEN } })).status()).toBe(400);
  expect((await request.post("/api/checks", { data: { text: "LP burned and dev 0% and more", tokenAddress: "0xabc" } })).status()).toBe(400);
  const big = await request.post("/api/checks", { data: { text: "x".repeat(20_000), tokenAddress: TOKEN } });
  expect(big.status()).toBe(413);
  expect((await request.get("/api/checks/NOTANID")).status()).toBe(404);
});

test("recheck creates a linked check and the history page shows both", async ({ page, request }, info) => {
  // Unique text: identical text would (correctly) dedupe into an existing promotion.
  const text = `E2E ${info.project.name} ${Date.now()}: LP locked, 5k holders, dev holds 0%`;
  const r = await request.post("/api/checks", { headers: { "x-vett-admin": "e2e-admin" }, data: { text, tokenAddress: TOKEN, sourceKind: "founder_test" } });
  expect(r.status()).toBe(201);
  const { id, promotionId } = await r.json();
  await expect.poll(async () => (await (await request.get(`/api/checks/${id}`)).json()).status, { timeout: 60_000 }).toMatch(/ruled|complete|failed/);
  const re = await request.post(`/api/promotions/${promotionId}/recheck`);
  expect(re.status()).toBe(201);
  await page.goto(`/p/${promotionId}`);
  await expect(page.getByRole("link", { name: /^First check ·/ })).toBeVisible();
  await expect(page.getByRole("link", { name: /^Recheck ·/ })).toBeVisible();
});

test("ledger and method pages render with denominators and rules", async ({ page }) => {
  await page.goto("/ledger?cohort=research");
  await expect(page.getByRole("heading", { name: /What promos claim/ })).toBeVisible();
  await expect(page.getByText(/Method for this page/)).toBeVisible();
  await page.goto("/method");
  await expect(page.getByText("R-LIQ-BURN")).toBeVisible();
});

test("wallet: picker validates a pasted address and opens the case files page (read-only)", async ({ page, request }) => {
  await page.goto("/");
  const panel = page.locator(".open-case");
  await expect(panel.getByText("Read-only.")).toBeVisible();
  await panel.getByLabel("Or paste any wallet address").fill("not-an-address");
  await panel.getByRole("button", { name: "Open" }).click();
  await expect(panel.getByRole("alert")).toContainText("not a Solana address");
  await panel.getByLabel("Or paste any wallet address").fill(OTHER);
  await panel.getByRole("button", { name: "Open" }).click();
  await page.waitForURL(new RegExp(`/w/${OTHER}$`));
  await expect(page.getByRole("heading", { name: "Case files" })).toBeVisible();
  expect((await request.get("/api/wallet/xyz")).status()).toBe(400);
  expect((await request.get("/api/case/xyz")).status()).toBe(400);
  expect((await request.get("/api/case/So11111111111111111111111111111111111111112")).status()).toBe(400);
});

test("header connect button opens the wallet dialog", async ({ page }) => {
  await page.goto("/method");
  await page.getByRole("button", { name: "Connect wallet" }).click();
  await expect(page.getByRole("dialog", { name: "Connect a Solana wallet" })).toBeVisible();
  await page.getByRole("button", { name: "Close" }).click();
  await expect(page.getByRole("dialog")).toBeHidden();
});

test("read-only RPC relay: only verifier read methods pass", async ({ request }) => {
  const call = (method: string, params: unknown[] = []) => request.post("/api/rpc/mainnet-beta", { data: { jsonrpc: "2.0", id: 1, method, params } });
  expect((await call("sendTransaction", ["AAAA"])).status()).toBe(400);
  expect((await call("requestAirdrop", ["x", 1])).status()).toBe(400);
  expect((await request.post("/api/rpc/testnet", { data: { jsonrpc: "2.0", id: 1, method: "getGenesisHash", params: [] } })).status()).toBe(404);
  const g = await call("getGenesisHash");
  expect(g.status()).toBe(200);
  expect((await g.json()).result).toBe("5eykt4UsFv8P8NJdTREpY1vzqKqZKvdpKuc147dw2N9d");
});

test("text with no onchain claims: no verdict stamps, no wide page, link to the case file", async ({ page }) => {
  const text = "Elon responded to quantum memes, decode it yourself lol. So I'm bidding this.";
  await page.goto("/");
  await page.getByLabel("Promotion text").fill(text);
  await page.getByLabel(/Token address/).fill(OTHER);
  await page.getByRole("button", { name: /Check the claims/ }).click();
  await page.waitForURL(/\/c\/[0-9A-Z]{26}$/, { timeout: 30_000 });
  await expect(page.locator(".nocheck")).toBeVisible({ timeout: 60_000 });
  await expect(page.locator(".claim")).toHaveCount(0);
  await expect(page.locator(".nocheck").getByRole("link", { name: /case file/ })).toHaveAttribute("href", `/t/${OTHER}`);
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow).toBeLessThanOrEqual(1);
});

test("a pasted link in the address field is accepted and a non-address link is refused", async ({ page }) => {
  await page.goto("/");
  await page.getByLabel("Promotion text").fill("LP burned, dev holds 0%, 5k holders, renounced. Bidding this one.");
  await page.getByLabel(/Token address or link/).fill("https://example.com/nothing-here");
  await expect(page.getByText("doesn’t look like a Solana address or a link")).toBeVisible();
  await expect(page.getByRole("button", { name: /Check the claims/ })).toBeDisabled();
  await page.getByLabel(/Token address or link/).fill(`https://gmgn.ai/sol/token/${OTHER}?ref=x`);
  await expect(page.getByText("only the address in it is used")).toBeVisible();
  await expect(page.getByRole("button", { name: /Check the claims/ })).toBeEnabled();
});
