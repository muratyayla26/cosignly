import { Keypair } from "@stellar/stellar-sdk/base";
import { describe, expect, it } from "vitest";

import { authChallengeBytes, authChallengeMessage } from "./auth";

describe("authChallengeMessage", () => {
  const signer = "GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5";

  it("is a fixed, readable format", () => {
    expect(authChallengeMessage({ signer, nonce: "ab12", network: "testnet" })).toBe(
      ["Cosignly sign-in v1", "Network: testnet", `Signer: ${signer}`, "Nonce: ab12"].join("\n"),
    );
  });

  it("produces bytes a signer key can sign and verify", () => {
    const keypair = Keypair.random();
    const bytes = authChallengeBytes({
      signer: keypair.publicKey(),
      nonce: "00ff",
      network: "testnet",
    });
    expect(keypair.verify(bytes, keypair.sign(bytes))).toBe(true);
  });
});
