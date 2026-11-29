import {
  createHorizonClient,
  getNetworkConfig,
  toVault,
  type AccountInfo,
  type HorizonClient,
  type Vault,
} from "@cosignly/shared";

import { nowSeconds } from "./auth";
import { ApiError } from "./http";
import { log } from "./log";

/**
 * Vault checks against Horizon, the source of truth for who signs a vault.
 * The `vaults` table keeps the last copy read (used for push fan-out in W3.3).
 */

export function horizonFor(env: Env): HorizonClient {
  return createHorizonClient({ network: getNetworkConfig(env.STELLAR_NETWORK) });
}

export interface LoadedVault {
  vault: Vault;
  account: AccountInfo;
}

/** Reads the account from Horizon. `null` if it doesn't exist; 502 if Horizon fails. */
export async function readAccount(
  horizon: HorizonClient,
  accountId: string,
): Promise<AccountInfo | null> {
  try {
    return await horizon.getAccount(accountId);
  } catch (error) {
    log("horizon.error", { message: error instanceof Error ? error.message : String(error) });
    throw new ApiError(502, "bad_gateway", "Couldn't reach Stellar. Try again in a moment.");
  }
}

/**
 * Loads a vault from Horizon and checks that `signer` is one of its signers
 * (weight > 0). Updates the stored copy. Throws 404 / 403 otherwise.
 */
export async function requireVaultSigner(
  env: Env,
  horizon: HorizonClient,
  accountId: string,
  signer: string,
): Promise<LoadedVault> {
  const account = await readAccount(horizon, accountId);
  if (account === null || account.signers.length === 0) {
    throw new ApiError(404, "not_found", "This account isn't a vault on Stellar.", {
      reason: "not_a_vault",
    });
  }
  const vault = toVault(account);
  await saveVault(env, vault);
  if (!vault.signers.some((s) => s.key === signer && s.weight > 0)) {
    throw new ApiError(403, "forbidden", "Your key isn't a signer of this vault.", {
      reason: "not_a_signer",
    });
  }
  return { vault, account };
}

export async function saveVault(env: Env, vault: Vault): Promise<void> {
  await env.DB.prepare(
    `INSERT INTO vaults (account_id, kind, signers_json, thresholds_json, synced_at)
     VALUES (?, ?, ?, ?, ?)
     ON CONFLICT (account_id) DO UPDATE SET
       kind = excluded.kind,
       signers_json = excluded.signers_json,
       thresholds_json = excluded.thresholds_json,
       synced_at = excluded.synced_at`,
  )
    .bind(
      vault.accountId,
      vault.kind,
      JSON.stringify(vault.signers),
      JSON.stringify(vault.thresholds),
      nowSeconds(),
    )
    .run();
}
