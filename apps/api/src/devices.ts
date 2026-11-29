import type { ApiDevice, DevicePlatform } from "@cosignly/shared";

import { nowSeconds, type Session } from "./auth";
import { ApiError, readJsonObject, requireString } from "./http";
import { log, short } from "./log";

/**
 * Push token registry. A token identifies one app install; if another signer
 * registers the same token (the key on that phone changed), it moves to them.
 * Tokens are never logged.
 */

const PUSH_TOKEN = /^Expo(nent)?PushToken\[[A-Za-z0-9_-]{1,200}\]$/;

function parsePushToken(body: Record<string, unknown>): string {
  const token = requireString(body, "pushToken");
  if (!PUSH_TOKEN.test(token)) {
    throw new ApiError(400, "bad_request", '"pushToken" must be an Expo push token.');
  }
  return token;
}

function parsePlatform(body: Record<string, unknown>): DevicePlatform {
  const platform = body.platform;
  if (platform !== "ios" && platform !== "android") {
    throw new ApiError(400, "bad_request", '"platform" must be "ios" or "android".');
  }
  return platform;
}

/** `PUT /devices` — `{ pushToken, platform }`. */
export async function registerDevice(
  request: Request,
  env: Env,
  session: Session,
): Promise<ApiDevice> {
  const body = await readJsonObject(request);
  const token = parsePushToken(body);
  const platform = parsePlatform(body);
  const now = nowSeconds();

  const row = await env.DB.prepare(
    `INSERT INTO devices (id, signer_pubkey, expo_push_token, platform, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?)
     ON CONFLICT (expo_push_token) DO UPDATE SET
       signer_pubkey = excluded.signer_pubkey,
       platform = excluded.platform,
       updated_at = excluded.updated_at
     RETURNING id, platform, updated_at`,
  )
    .bind(crypto.randomUUID(), session.signer, token, platform, now, now)
    .first<{ id: string; platform: DevicePlatform; updated_at: number }>();
  if (row === null) throw new Error("Device upsert returned no row.");

  log("device.registered", { signer: short(session.signer), platform });
  return { id: row.id, platform: row.platform, updatedAt: row.updated_at };
}

/** `DELETE /devices` — `{ pushToken }`. Removes it only if it belongs to the caller. */
export async function unregisterDevice(
  request: Request,
  env: Env,
  session: Session,
): Promise<void> {
  const token = parsePushToken(await readJsonObject(request));
  const result = await env.DB.prepare(
    "DELETE FROM devices WHERE expo_push_token = ? AND signer_pubkey = ?",
  )
    .bind(token, session.signer)
    .run();
  if ((result.meta.changes ?? 0) > 0) log("device.removed", { signer: short(session.signer) });
}
