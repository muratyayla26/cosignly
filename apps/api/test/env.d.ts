import type { D1Migration } from "cloudflare:test";

import type * as worker from "../src/index";

declare global {
  namespace Cloudflare {
    interface Env {
      /** Set by vitest.config.ts from the migrations folder. */
      TEST_MIGRATIONS: D1Migration[];
    }
    interface GlobalProps {
      /** Types `exports.default` from `cloudflare:workers` in tests. */
      mainModule: typeof worker;
    }
  }
}
