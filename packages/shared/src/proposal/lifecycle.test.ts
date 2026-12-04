import { describe, expect, it } from "vitest";

import { getUsdc } from "../assets";
import { toAccountInfo } from "../horizon/client";
import vaultAccountFixture from "../horizon/__fixtures__/vault-account.json";
import type { HorizonAccount } from "../horizon/types";
import { TESTNET } from "../network";
import { decodeTransaction, type DecodedTransaction } from "../tx/decode";
import setupAccount from "../vault/__fixtures__/setup-account.json";
import fixtures from "../tx/__fixtures__/transactions.json";
import { canProposeAgain, draftFromProposal, isOpenPhase, PHASE_OF_STATUS } from "./lifecycle";
import { buildPaymentProposal, type PaymentDraft } from "./payment";
import type { ProposalPhase } from "./review";

const USDC = getUsdc("testnet");
const setup = toAccountInfo(setupAccount as HorizonAccount);
// The fixture vault holds no USDC; give it some so a USDC payment can be built.
const vault = {
  ...setup,
  balances: setup.balances.map((b) =>
    b.asset.type === "native" ? b : { ...b, balance: "5000.0000000" },
  ),
};
const recipient = toAccountInfo(vaultAccountFixture as HorizonAccount);

function proposed(draft: PaymentDraft): DecodedTransaction {
  const tx = buildPaymentProposal({ vault, draft, usdc: USDC, network: TESTNET });
  const decoded = decodeTransaction(tx.toXDR(), { network: TESTNET, usdc: USDC });
  if (!decoded.ok) throw new Error(decoded.error);
  return decoded.tx;
}

describe("lifecycle", () => {
  it("maps every API status to one app phase", () => {
    expect(PHASE_OF_STATUS).toEqual({
      pending: "collecting",
      submitted: "sending",
      executed: "executed",
      failed: "failed",
      expired: "expired",
      stale: "stale",
    });
  });

  it("only collecting and sending are open; only closed-without-sending can be proposed again", () => {
    const phases: ProposalPhase[] = [
      "collecting",
      "sending",
      "executed",
      "failed",
      "expired",
      "stale",
    ];
    expect(phases.filter(isOpenPhase)).toEqual(["collecting", "sending"]);
    expect(phases.filter(canProposeAgain)).toEqual(["failed", "expired", "stale"]);
  });
});

describe("draftFromProposal", () => {
  it.each<PaymentDraft>([
    { asset: "XLM", destination: recipient.id, amount: "25", memo: "" },
    { asset: "XLM", destination: recipient.id, amount: "0.5", memo: "Invoice 42" },
    { asset: "USDC", destination: recipient.id, amount: "1250.1234567", memo: "" },
  ])("gives back the form values of a Cosignly payment ($amount $asset)", (draft) => {
    expect(draftFromProposal(proposed(draft))).toEqual(draft);
  });

  it("refuses anything that isn't a single XLM or USDC payment", () => {
    // Real testnet transaction: a payment plus a manage_data operation.
    const flagged = fixtures.transactions.find((t) => t.id === "mixed-unknown");
    if (!flagged) throw new Error("fixture missing");
    const decoded = decodeTransaction(flagged.envelope_xdr, { network: TESTNET, usdc: USDC });
    if (!decoded.ok) throw new Error(decoded.error);
    expect(draftFromProposal(decoded.tx)).toBeNull();

    const payment = proposed({ asset: "XLM", destination: recipient.id, amount: "1", memo: "" });
    const [op] = payment.operations;
    if (op?.kind !== "payment") throw new Error("not a payment");
    const other = { ...op, asset: { code: "EURC", issuer: recipient.id, known: false } };
    expect(draftFromProposal({ ...payment, operations: [other] })).toBeNull();
    expect(draftFromProposal({ ...payment, memo: { type: "id", value: "7" } })).toBeNull();
  });
});
