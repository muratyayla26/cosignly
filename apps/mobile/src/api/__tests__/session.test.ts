import { authChallengeBytes, generateSignerKeypair, type Keypair } from "@cosignly/shared";

import { clearSession, loadSession, unlockWithSession } from "../session";
import { fakeApi } from "./fakeApi";

// In-memory SecureStore (no biometrics for the session item).
const mockItems = new Map<string, string>();
jest.mock("expo-secure-store", () => ({
  AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY: 1,
  setItemAsync: jest.fn(async (k: string, v: string) => void mockItems.set(k, v)),
  getItemAsync: jest.fn(async (k: string) => mockItems.get(k) ?? null),
  deleteItemAsync: jest.fn(async (k: string) => void mockItems.delete(k)),
}));

let alex: Keypair;
let api: ReturnType<typeof fakeApi>;
const unlockSpy = jest.fn();
/** Stands in for SignerProvider's unlock: no prompt, lends Alex's key. */
async function unlock<R>(prompt: string, withKey: (k: Keypair) => R | Promise<R>): Promise<R> {
  unlockSpy(prompt);
  return withKey(alex);
}

beforeEach(async () => {
  mockItems.clear();
  unlockSpy.mockClear();
  alex = generateSignerKeypair();
  api = fakeApi();
  await clearSession();
});

describe("unlockWithSession", () => {
  it("signs the transaction and the sign-in challenge in one unlock", async () => {
    const { result, session } = await unlockWithSession(
      alex.publicKey(),
      unlock,
      "Approve",
      () => "signed-xdr",
    );

    expect(result).toBe("signed-xdr");
    expect(unlockSpy).toHaveBeenCalledTimes(1);
    expect(session).toMatchObject({ token: "session-token", signer: alex.publicKey() });

    const sent = api.calls.find((c) => c.path === "/auth/session")?.body as { signature: string };
    const signature = Uint8Array.from(atob(sent.signature), (c) => c.charCodeAt(0));
    const message = authChallengeBytes({
      signer: alex.publicKey(),
      nonce: "ab".repeat(32),
      network: "testnet",
    });
    expect(alex.verify(message, signature)).toBe(true);
    // Only public data went to the API.
    expect(JSON.stringify(api.calls)).not.toContain(alex.secret());
  });

  it("reuses a stored session without asking the API again", async () => {
    await unlockWithSession(alex.publicKey(), unlock, "First", () => 1);
    api.calls.length = 0;
    const { session } = await unlockWithSession(alex.publicKey(), unlock, "Second", () => 2);
    expect(session?.token).toBe("session-token");
    expect(api.calls).toEqual([]);
  });

  it("still signs when the API can't be reached", async () => {
    api.down = true;
    const { result, session } = await unlockWithSession(
      alex.publicKey(),
      unlock,
      "Approve",
      () => "signed-xdr",
    );
    expect(result).toBe("signed-xdr");
    expect(session).toBeNull();
  });
});

describe("loadSession", () => {
  it("ignores a session for another key or one about to expire", async () => {
    await unlockWithSession(alex.publicKey(), unlock, "Sign in", () => null);
    expect(await loadSession(alex.publicKey())).not.toBeNull();
    expect(await loadSession(generateSignerKeypair().publicKey())).toBeNull();

    const stored = JSON.parse(mockItems.get("cosignly.api.session") ?? "{}") as {
      expiresAt: number;
    };
    mockItems.set(
      "cosignly.api.session",
      JSON.stringify({ ...stored, expiresAt: Date.now() / 1000 + 3600 }),
    );
    expect(await loadSession(alex.publicKey())).toBeNull();
  });
});
