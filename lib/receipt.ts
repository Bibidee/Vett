import { Connection, Keypair, PublicKey, Transaction, TransactionInstruction, sendAndConfirmTransaction } from "@solana/web3.js";
import bs58 from "bs58";

export const MEMO_PROGRAM_ID = new PublicKey("MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr");

export function loadKeypair(secret: string): Keypair {
  const t = secret.trim();
  if (!t) throw new Error("RECEIPT_KEY_MISSING");
  return Keypair.fromSecretKey(t.startsWith("[") ? Uint8Array.from(JSON.parse(t)) : bs58.decode(t));
}

/** Sends the memo. Returns the signature once confirmed. Never logs the key. */
export async function sendMemo(memo: string, o: { rpcUrl: string; secret: string }): Promise<string> {
  const payer = loadKeypair(o.secret);
  const conn = new Connection(o.rpcUrl, "confirmed");
  const ix = new TransactionInstruction({ programId: MEMO_PROGRAM_ID, keys: [{ pubkey: payer.publicKey, isSigner: true, isWritable: false }], data: Buffer.from(memo, "utf8") });
  return sendAndConfirmTransaction(conn, new Transaction().add(ix), [payer], { commitment: "confirmed" });
}

/** Reads the memo text back from chain for a signature (used by Verify). */
export async function readMemo(signature: string, rpcUrl: string): Promise<{ memo: string | null; signer: string | null }> {
  const conn = new Connection(rpcUrl, "confirmed");
  const tx = await conn.getParsedTransaction(signature, { commitment: "confirmed", maxSupportedTransactionVersion: 0 });
  if (!tx) return { memo: null, signer: null };
  for (const ix of tx.transaction.message.instructions) {
    if ("programId" in ix && ix.programId.equals(MEMO_PROGRAM_ID) && "parsed" in ix && typeof ix.parsed === "string") {
      return { memo: ix.parsed, signer: tx.transaction.message.accountKeys[0]?.pubkey.toBase58() ?? null };
    }
  }
  return { memo: null, signer: null };
}
