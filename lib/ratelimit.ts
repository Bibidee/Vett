import "server-only";
import { createHash } from "node:crypto";
import { env } from "./env";
import type { Store } from "./store";

export const WEB_LIMIT = 20, TG_LIMIT = 10, SCAN_LIMIT = 80, WINDOW_SEC = 3600;

/** Salted, daily-rotated IP hash: raw IPs are never stored (privacy NFR). */
export const hashIp = (ip: string, day = new Date().toISOString().slice(0, 10)) =>
  createHash("sha256").update(`${env.ipSalt}|${day}|${ip}`).digest("hex").slice(0, 32);

export async function limited(store: Store, bucket: string, limit: number): Promise<boolean> {
  const hourBucket = `${bucket}:${new Date().toISOString().slice(0, 13)}`;
  return (await store.hit(hourBucket, WINDOW_SEC + 60)) > limit;
}
