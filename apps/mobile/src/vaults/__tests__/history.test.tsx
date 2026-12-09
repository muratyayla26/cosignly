import { fireEvent, render, screen } from "@testing-library/react-native";
import type { ReactElement } from "react";

import HistoryScreen from "@/app/history/[vaultId]";
import { useSigner } from "@/signer";
import { ThemeProvider } from "@/theme";

// Real testnet history (packages/shared fixture) for the CLI-created 2-of-3 vault.
import vaultOperations from "../../../../../packages/shared/src/horizon/__fixtures__/vault-operations.json";

const VAULT = "GDDTBEBLVLD32OEMRUEXH7KEHYK5VRVN6ZXAJF7NIWMUG3ATUGTCNLOL";
const ALEX = "GCFA5GKYNJDLCLHLGJMYKBASQ2JNN43T67MS6GALL6CGKEPMSELOORJ7";
const records = vaultOperations._embedded.records;

/** A full first page (25 operations): the fixture's newest payment repeated. */
const fullPage = {
  ...vaultOperations,
  _embedded: {
    records: Array.from({ length: 25 }, (_, i) => ({
      ...records[0],
      id: `p${i}`,
      paging_token: `token-${i}`,
    })),
  },
};

// Horizon URL prefix → response body (or a failure); the first matching prefix wins.
let mockRoutes: [string, () => unknown][] = [];
const mockFetch = jest.fn(async (url: string) => {
  const path = new URL(url).pathname + new URL(url).search;
  const route = mockRoutes.find(([prefix]) => path.startsWith(prefix));
  const body = route?.[1]();
  if (!route || body === "fail") throw new TypeError("Network request failed");
  return new Response(JSON.stringify(body), { status: 200 });
});

jest.mock("@/lib/stellar", () => {
  const shared = jest.requireActual("@cosignly/shared");
  const network = shared.getNetworkConfig();
  return {
    network,
    horizon: shared.createHorizonClient({ network, fetch: (url: string) => mockFetch(url) }),
  };
});
jest.mock("expo-router", () => ({
  Stack: { Screen: () => null },
  useLocalSearchParams: () => ({
    vaultId: "GDDTBEBLVLD32OEMRUEXH7KEHYK5VRVN6ZXAJF7NIWMUG3ATUGTCNLOL",
  }),
}));
jest.mock("expo-linking", () => ({ openURL: jest.fn() }));
jest.mock("@/signer", () => ({ useSigner: jest.fn() }));

const ops = `/accounts/${VAULT}/operations?order=desc&limit=25`;

async function renderScreen(ui: ReactElement) {
  return await render(<ThemeProvider initialPreference="light">{ui}</ThemeProvider>);
}

beforeEach(() => {
  jest.clearAllMocks();
  jest.mocked(useSigner).mockReturnValue({
    state: { status: "ready", publicKey: ALEX },
  } as ReturnType<typeof useSigner>);
});

describe("Vault history", () => {
  it("shows the whole history and says when there is nothing older", async () => {
    mockRoutes = [[ops, () => vaultOperations]];
    await renderScreen(<HistoryScreen />);
    expect(await screen.findByText("Received 25 XLM")).toBeTruthy();
    expect(screen.getByText("Vault opened with 10,000 XLM")).toBeTruthy();
    expect(screen.getByText(/everything since this vault was created/)).toBeTruthy();
    expect(screen.queryByText("Load older activity")).toBeNull();
  });

  it("loads older pages from where the last one ended", async () => {
    mockRoutes = [
      [`${ops}&cursor=token-24`, () => vaultOperations],
      [ops, () => fullPage],
    ];
    await renderScreen(<HistoryScreen />);
    await screen.findAllByText("Received 25 XLM");
    await fireEvent.press(screen.getByText("Load older activity"));
    expect(await screen.findByText(/everything since this vault was created/)).toBeTruthy();
    expect(mockFetch).toHaveBeenLastCalledWith(
      expect.stringContaining("/operations?order=desc&limit=25&cursor=token-24"),
    );
  });

  it("keeps what's loaded when an older page fails, and can try again", async () => {
    let older: unknown = "fail";
    mockRoutes = [
      [`${ops}&cursor=token-24`, () => older],
      [ops, () => fullPage],
    ];
    await renderScreen(<HistoryScreen />);
    await screen.findAllByText("Received 25 XLM");
    await fireEvent.press(screen.getByText("Load older activity"));
    expect(await screen.findByText("Couldn't load older activity")).toBeTruthy();
    expect(screen.getAllByText("Received 25 XLM").length).toBeGreaterThan(0);
    older = vaultOperations;
    await fireEvent.press(screen.getByText("Try again"));
    expect(await screen.findByText(/everything since this vault was created/)).toBeTruthy();
    expect(screen.queryByText("Couldn't load older activity")).toBeNull();
  });

  it("offers to try again when the first page can't be loaded", async () => {
    mockRoutes = [];
    await renderScreen(<HistoryScreen />);
    expect(await screen.findByText("Couldn't load the activity")).toBeTruthy();
    mockRoutes = [[ops, () => vaultOperations]];
    await fireEvent.press(screen.getByText("Try again"));
    expect(await screen.findByText("Received 25 XLM")).toBeTruthy();
  });

  it("explains an empty history", async () => {
    mockRoutes = [[ops, () => ({ ...vaultOperations, _embedded: { records: [] } })]];
    await renderScreen(<HistoryScreen />);
    expect(await screen.findByText(/No activity yet/)).toBeTruthy();
  });
});
