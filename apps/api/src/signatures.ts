import type { NetworkConfig } from "@cosignly/shared";
import { FeeBumpTransaction, StrKey, TransactionBuilder } from "@stellar/stellar-sdk/base";

import { verifyEd25519 } from "./crypto";

/**
 * Which of `candidates` (`G...`) have a valid signature on the envelope.
 * Each signature's 4-byte hint is matched to a key first, then checked with
 * Ed25519 against the transaction hash. Returns `[]` for anything unparsable.
 */
export async function signedBy(
  xdr: string,
  network: NetworkConfig,
  candidates: readonly string[],
): Promise<string[]> {
  let tx;
  try {
    tx = TransactionBuilder.fromXDR(xdr, network.passphrase);
  } catch {
    return [];
  }
  if (tx instanceof FeeBumpTransaction) return [];

  const hash = tx.hash();
  const found: string[] = [];
  for (const key of candidates) {
    const publicKey = StrKey.decodeEd25519PublicKey(key);
    const hint = publicKey.slice(-4);
    for (const decorated of tx.signatures) {
      if (!sameBytes(decorated.hint.value, hint)) continue;
      if (await verifyEd25519(publicKey, hash, decorated.signature.value)) {
        found.push(key);
        break;
      }
    }
  }
  return found;
}

function sameBytes(a: Uint8Array, b: Uint8Array): boolean {
  return a.byteLength === b.byteLength && a.every((byte, i) => byte === b[i]);
}
