import { Connection, Keypair, PublicKey, Transaction, TransactionInstruction } from "@solana/web3.js";
import bs58 from "bs58";
import { MEMO_PROGRAM } from "./signers.ts";

export const MEMO_PROGRAM_ID = new PublicKey(MEMO_PROGRAM);

export function loadKeypair(secret: string): Keypair {
  const t = secret.trim();
  if (!t) throw new Error("RECEIPT_KEY_MISSING");
  return Keypair.fromSecretKey(t.startsWith("[") ? Uint8Array.from(JSON.parse(t)) : bs58.decode(t));
}

export interface Prepared { signature: string; raw: Buffer; lastValidBlockHeight: number }
export type ChainStatus = "finalized" | "confirmed" | "processed" | "failed" | "unknown";

/** Memo sender split into steps so the signature can be stored BEFORE broadcasting (A-17). Never logs the key. */
export interface MemoSender {
  signer: string;
  prepare(memo: string): Promise<Prepared>;
  send(p: Prepared): Promise<void>;
  status(signature: string): Promise<ChainStatus>;
  blockHeight(): Promise<number>;
}

export function memoSender(o: { rpcUrl: string; secret: string }): MemoSender {
  const payer = loadKeypair(o.secret);
  const conn = new Connection(o.rpcUrl, "confirmed");
  return {
    signer: payer.publicKey.toBase58(),
    async prepare(memo) {
      const { blockhash, lastValidBlockHeight } = await conn.getLatestBlockhash("confirmed");
      const tx = new Transaction({ feePayer: payer.publicKey, blockhash, lastValidBlockHeight })
        .add(new TransactionInstruction({ programId: MEMO_PROGRAM_ID, keys: [{ pubkey: payer.publicKey, isSigner: true, isWritable: false }], data: Buffer.from(memo, "utf8") }));
      tx.sign(payer);
      return { signature: bs58.encode(tx.signature!), raw: tx.serialize(), lastValidBlockHeight };
    },
    async send(p) { await conn.sendRawTransaction(p.raw, { skipPreflight: false, maxRetries: 3 }); },
    async status(sig) {
      const r = await conn.getSignatureStatuses([sig], { searchTransactionHistory: true });
      const s = r.value[0];
      if (!s) return "unknown";
      if (s.err) return "failed";
      return (s.confirmationStatus ?? "processed") as ChainStatus;
    },
    blockHeight: () => conn.getBlockHeight("confirmed"),
  };
}
