import {
  RefractorError,
  toAccountInfo,
  type CoordinatorStatus,
  type HorizonAccount,
  type SignatureCoordinator,
} from "@cosignly/shared";
import AsyncStorage from "@react-native-async-storage/async-storage";

let mockLedgerTx: { successful: boolean } | null = null;
jest.mock("@/lib/stellar", () => ({
  network: { id: "testnet" },
  horizon: {
    getTransaction: async (hash: string) =>
      mockLedgerTx ? { hash, ledger: 1, ...mockLedgerTx } : null,
  },
}));

import setupAccount from "../../../../../packages/shared/src/vault/__fixtures__/setup-account.json";
import { apiProposal, fakeApi, noNetwork } from "@/api/__tests__/fakeApi";

import {
  dismissProposal,
  loadLocalProposal,
  loadVaultProposal,
  saveLocalProposal,
  type LocalProposal,
} from "../store";

// The real W2.2 vault (2-of-3).
const vault = toAccountInfo(setupAccount as HorizonAccount);
const next = (BigInt(vault.sequence) + 1n).toString();
const HASH = "ab".repeat(32);

const local: LocalProposal = {
  vaultId: vault.id,
  hash: HASH,
  title: "Send 25 XLM to Sam",
  sequence: next,
  createdAt: "2026-11-24T12:00:00.000Z",
};

const coordinatorReturning = (status: Partial<CoordinatorStatus> | Error) =>
  ({
    propose: jest.fn(),
    addSignature: jest.fn(),
    getStatus: jest.fn(async () => {
      if (status instanceof Error) throw status;
      return {
        network: "testnet",
        hash: HASH,
        state: "collecting",
        xdr: "",
        signedBy: [],
        ...status,
      };
    }),
  }) as unknown as SignatureCoordinator;

beforeEach(async () => {
  mockLedgerTx = null;
  noNetwork();
  await AsyncStorage.clear();
});

const ME = "GCFA5GKYNJDLCLHLGJMYKBASQ2JNN43T67MS6GALL6CGKEPMSELOORJ7";
const SAM = "GDGKPPMM5BORTIJLY2IC2OCU33OACYDRHMOUJAFRXHY4GTYOJD2QT4CY";
const session = { token: "t", signer: ME, expiresAt: 9e9 };

const latest = (c: SignatureCoordinator, account = vault, withSession = false) =>
  loadVaultProposal({ account, me: ME, session: withSession ? session : null, coordinator: c });

describe("the vault's latest proposal", () => {
  it("nothing stored or indexed → none, no coordinator call", async () => {
    fakeApi();
    const c = coordinatorReturning({});
    expect(await latest(c, vault, true)).toBeNull();
    expect(c.getStatus).not.toHaveBeenCalled();
  });

  it("this phone's own proposal, collecting → open with its progress", async () => {
    await saveLocalProposal(local);
    expect(await latest(coordinatorReturning({ state: "collecting", signedBy: [] }))).toMatchObject(
      { hash: HASH, title: local.title, proposer: ME, phase: "collecting" },
    );
  });

  it("another signer's proposal from the API index, newer than the phone's own", async () => {
    await saveLocalProposal(local);
    const theirs = "cd".repeat(32);
    const api = fakeApi();
    api.proposalsByVault[vault.id] = [
      apiProposal({
        hash: theirs,
        vaultId: vault.id,
        proposer: SAM,
        sequence: next,
        title: "Send 5 XLM to Alex",
        createdAt: Date.parse(local.createdAt) / 1000 + 60,
      }),
    ];
    const c = coordinatorReturning({ state: "collecting" });
    expect(await latest(c, vault, true)).toMatchObject({
      hash: theirs,
      proposer: SAM,
      title: "Send 5 XLM to Alex",
    });
    expect(c.getStatus).toHaveBeenCalledWith({ network: "testnet", hash: theirs });
  });

  it("falls back to the phone's own proposal when the API is down", async () => {
    await saveLocalProposal(local);
    fakeApi().down = true;
    expect(await latest(coordinatorReturning({}), vault, true)).toMatchObject({ hash: HASH });
  });

  it("the vault used its sequence for something else → stale", async () => {
    await saveLocalProposal(local);
    const moved = { ...vault, sequence: next };
    expect(await latest(coordinatorReturning({ state: "collecting" }), moved)).toMatchObject({
      phase: "stale",
    });
  });

  it("the sequence moved because this proposal itself executed → executed, not stale", async () => {
    await saveLocalProposal(local);
    mockLedgerTx = { successful: true };
    const moved = { ...vault, sequence: next };
    expect(await latest(coordinatorReturning({ state: "ready" }), moved)).toMatchObject({
      phase: "executed",
    });
  });

  it("maps failed and expired, with the coordinator's reason", async () => {
    await saveLocalProposal(local);
    expect(
      await latest(coordinatorReturning({ state: "failed", error: "Tx error: txBadSeq" })),
    ).toMatchObject({ phase: "failed", error: "Tx error: txBadSeq" });
    expect(await latest(coordinatorReturning({ state: "expired" }))).toMatchObject({
      phase: "expired",
    });
  });

  it("a dismissed proposal is hidden, and forgotten if it was this phone's", async () => {
    await saveLocalProposal(local);
    await dismissProposal(vault.id, HASH);
    expect(await loadLocalProposal(vault.id)).toBeNull();
    const api = fakeApi();
    api.proposalsByVault[vault.id] = [apiProposal({ hash: HASH, vaultId: vault.id })];
    expect(await latest(coordinatorReturning({}), vault, true)).toBeNull();
  });

  it("a proposal the coordinator no longer knows is forgotten", async () => {
    await saveLocalProposal(local);
    expect(await latest(coordinatorReturning(new RefractorError(404, "nope")))).toBeNull();
    expect(await loadLocalProposal(vault.id)).toBeNull();
  });

  it("other errors are not swallowed", async () => {
    await saveLocalProposal(local);
    await expect(latest(coordinatorReturning(new RefractorError(0, "offline")))).rejects.toThrow(
      "offline",
    );
    expect(await loadLocalProposal(vault.id)).toEqual(local);
  });
});
