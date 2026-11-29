import { apiProposal, fakeApi } from "@/api/__tests__/fakeApi";

import { loadInbox } from "../inbox";

const session = {
  token: "t",
  signer: "GCFA5GKYNJDLCLHLGJMYKBASQ2JNN43T67MS6GALL6CGKEPMSELOORJ7",
  expiresAt: 9e9,
};
const VAULT_A = "GDDTBEBLVLD32OEMRUEXH7KEHYK5VRVN6ZXAJF7NIWMUG3ATUGTCNLOL";
const VAULT_B = "GCTABDKBN34FA5WTRB5IMUUW3YNQHFT6KXESTA2PPQJRU5WIC2V2ESZ2";

it("lists open proposals across vaults, newest first", async () => {
  const api = fakeApi();
  api.proposalsByVault[VAULT_A] = [
    apiProposal({ hash: "a1".repeat(32), vaultId: VAULT_A, createdAt: 100 }),
    apiProposal({ hash: "a2".repeat(32), vaultId: VAULT_A, status: "executed", createdAt: 50 }),
  ];
  api.proposalsByVault[VAULT_B] = [
    apiProposal({ hash: "b1".repeat(32), vaultId: VAULT_B, status: "submitted", createdAt: 200 }),
  ];

  const inbox = await loadInbox(session, [VAULT_A, VAULT_B]);
  expect(inbox.map((p) => p.hash)).toEqual(["b1".repeat(32), "a1".repeat(32)]);
  expect(api.calls.every((c) => c.token === "t")).toBe(true);
});

it("skips a vault it can't read, but fails when none can be read", async () => {
  const api = fakeApi();
  api.proposalsByVault[VAULT_A] = "forbidden";
  api.proposalsByVault[VAULT_B] = [apiProposal({ vaultId: VAULT_B })];
  expect(await loadInbox(session, [VAULT_A, VAULT_B])).toHaveLength(1);

  api.down = true;
  await expect(loadInbox(session, [VAULT_A, VAULT_B])).rejects.toThrow();
  expect(await loadInbox(session, [])).toEqual([]);
});
