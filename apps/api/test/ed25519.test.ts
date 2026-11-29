import { Keypair, StrKey } from "@stellar/stellar-sdk/base";
import { describe, expect, it } from "vitest";

import { verifyEd25519 } from "../src/crypto";

// Evidence for ADR 0004: signatures made by the Stellar SDK (what the app uses) verify with the
// Workers-native Web Crypto Ed25519 implementation, inside workerd.
describe("Ed25519 on Workers", () => {
  const keypair = Keypair.random();
  const message = new TextEncoder().encode("Cosignly sign-in v1\nNonce: 00");
  const signature = keypair.sign(message);
  const publicKey = StrKey.decodeEd25519PublicKey(keypair.publicKey());

  it("Web Crypto verifies a Stellar SDK signature", async () => {
    expect(await verifyEd25519(publicKey, message, signature)).toBe(true);
  });

  it("Web Crypto rejects a changed message, a changed signature and another key", async () => {
    const otherMessage = new TextEncoder().encode("Cosignly sign-in v1\nNonce: 01");
    const flipped = signature.slice();
    flipped[0] = (flipped[0] ?? 0) ^ 1;
    const otherKey = StrKey.decodeEd25519PublicKey(Keypair.random().publicKey());

    expect(await verifyEd25519(publicKey, otherMessage, signature)).toBe(false);
    expect(await verifyEd25519(publicKey, message, flipped)).toBe(false);
    expect(await verifyEd25519(otherKey, message, signature)).toBe(false);
  });

  it("rejects wrong lengths and keys that are not curve points without throwing", async () => {
    expect(await verifyEd25519(publicKey.slice(0, 31), message, signature)).toBe(false);
    expect(await verifyEd25519(publicKey, message, signature.slice(0, 63))).toBe(false);
    expect(await verifyEd25519(new Uint8Array(32).fill(0xff), message, signature)).toBe(false);
  });

  it("the Stellar SDK's own verify also runs in workerd (the alternative path)", () => {
    expect(keypair.verify(message, signature)).toBe(true);
  });
});
