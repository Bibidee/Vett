import "server-only";
import { env } from "./env";
import { store } from "./services";
import { publicCheck, type PublicCheck } from "./view";

/**
 * Real, sealed checks used as worked examples on the home page (RESEARCH.md Finding 3). The promo text of the
 * example was written by the builder and is labelled as such wherever it is shown; the token, the pool, the removal
 * and the verdicts are real. Missing rows (e.g. a fresh local database) simply hide the example.
 */
export const EXAMPLE_CHECK = "01M92DTT2EBVP62N596RZW485N"; // drained-pool recheck, rules 2.1.0, receipt finalized on mainnet
export const LAB_CHECK = "01M92DTT2EBVP62N596RZW485N"; // same card: the tamper lab verifies its mainnet receipt
export const OTHER_RECEIPT_CHECK = "01M92DSYSMDRQCRKKHA0HKJ0MY"; // a different real mainnet receipt, for the "borrow a receipt" tamper

async function pub(id: string): Promise<PublicCheck | null> {
  const c = await store().getCheck(id);
  return c?.card ? publicCheck(c, await store().getReceipt(id), env.network) : null;
}
export function services() {
  return {
    stats: () => store().stats(),
    recent: (n: number) => store().listRecent(n),
    example: () => pub(EXAMPLE_CHECK).catch(() => null),
    lab: async () => {
      const [r, o] = await Promise.all([store().getReceipt(LAB_CHECK), store().getReceipt(OTHER_RECEIPT_CHECK)]);
      if (!r?.signature || !["confirmed", "finalized"].includes(r.status)) return null;
      return { id: LAB_CHECK, signature: r.signature, network: r.network, other: o?.signature && o.network === r.network ? o.signature : null };
    },
  };
}
