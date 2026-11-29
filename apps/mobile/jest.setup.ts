// Official in-memory mock for AsyncStorage.
jest.mock("@react-native-async-storage/async-storage", () =>
  require("@react-native-async-storage/async-storage/jest/async-storage-mock"),
);

// Lucide ships ESM-only (.mjs); icons carry no logic worth testing, so render nothing.
jest.mock(
  "lucide-react-native",
  () => new Proxy({}, { get: (_target, name) => (name === "__esModule" ? true : () => null) }),
);

// No real network in tests: code that reaches the Cosignly API without a test double fails fast.
// Tests that need it stub `global.fetch` themselves.
global.fetch = jest.fn(() => Promise.reject(new TypeError("No network in tests"))) as typeof fetch;
