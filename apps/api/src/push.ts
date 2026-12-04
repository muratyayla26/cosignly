import { proposalDeepLink } from "@cosignly/shared";

import { nowSeconds } from "./auth";
import { log } from "./log";

/**
 * Push notifications through the Expo Push Service (APNs / FCM behind it).
 * - Payloads carry only what the notification shows plus the proposal hash for
 *   the deep link. No XDR, no full addresses.
 * - A ticket with `DeviceNotRegistered` removes the token at once. Other tickets
 *   are kept and their receipts checked after 15 minutes (`checkReceipts`), the
 *   delay Expo recommends. Receipts are cleared by Expo after 24 hours.
 * - Push tokens are never logged.
 */

export const EXPO_PUSH_URL = "https://exp.host/--/api/v2/push/send";
export const EXPO_RECEIPTS_URL = "https://exp.host/--/api/v2/push/getReceipts";

const MAX_MESSAGES_PER_REQUEST = 100;
const MAX_RECEIPTS_PER_REQUEST = 1000;
const RECEIPT_DELAY_SECONDS = 15 * 60;
const RECEIPT_MAX_AGE_SECONDS = 24 * 60 * 60;

/** What happened; the app opens the proposal for every kind. */
export type NotificationKind = "approval_needed" | "executed" | "failed" | "expired" | "stale";

export interface Notification {
  kind: NotificationKind;
  title: string;
  body: string;
  /** Proposal hash; the app opens `cosignly://proposal/<hash>`. */
  hash: string;
}

interface ExpoMessage {
  to: string;
  title: string;
  body: string;
  data: { kind: NotificationKind; hash: string; url: string };
  sound: "default";
  priority: "high";
}

type ExpoTicket =
  | { status: "ok"; id: string }
  | { status: "error"; message?: string; details?: { error?: string } };

type ExpoReceipt =
  { status: "ok" } | { status: "error"; message?: string; details?: { error?: string } };

/** Sends one notification to every device of the given signers. Never throws. */
export async function notifySigners(
  env: Env,
  signers: readonly string[],
  notification: Notification,
): Promise<void> {
  try {
    if (signers.length === 0) return;
    const placeholders = signers.map(() => "?").join(", ");
    const devices = await env.DB.prepare(
      `SELECT expo_push_token FROM devices WHERE signer_pubkey IN (${placeholders})`,
    )
      .bind(...signers)
      .all<{ expo_push_token: string }>();
    const tokens = [...new Set(devices.results.map((d) => d.expo_push_token))];
    if (tokens.length === 0) {
      log("push.skipped", {
        kind: notification.kind,
        reason: "no_devices",
        signers: signers.length,
      });
      return;
    }
    await sendPush(
      env,
      tokens.map((to) => ({
        to,
        title: notification.title,
        body: notification.body,
        data: {
          kind: notification.kind,
          hash: notification.hash,
          url: proposalDeepLink(notification.hash),
        },
        sound: "default",
        priority: "high",
      })),
      notification.kind,
    );
  } catch (error) {
    log("push.error", { kind: notification.kind, message: String(error) });
  }
}

async function sendPush(env: Env, messages: ExpoMessage[], kind: NotificationKind): Promise<void> {
  for (let i = 0; i < messages.length; i += MAX_MESSAGES_PER_REQUEST) {
    const chunk = messages.slice(i, i + MAX_MESSAGES_PER_REQUEST);
    const response = await postExpo(EXPO_PUSH_URL, chunk);
    if (response === null) {
      log("push.error", { kind, message: "Expo push request failed", count: chunk.length });
      continue;
    }
    const tickets = ((response as { data?: ExpoTicket[] }).data ?? []) as ExpoTicket[];
    const now = nowSeconds();
    let ok = 0;
    const errors: string[] = [];
    const statements: D1PreparedStatement[] = [];
    tickets.forEach((ticket, index) => {
      const token = chunk[index]?.to;
      if (token === undefined) return;
      if (ticket.status === "ok") {
        ok++;
        statements.push(
          env.DB.prepare(
            "INSERT OR IGNORE INTO push_tickets (id, expo_push_token, created_at) VALUES (?, ?, ?)",
          ).bind(ticket.id, token, now),
        );
      } else {
        const code = ticket.details?.error ?? "unknown";
        errors.push(code);
        if (code === "DeviceNotRegistered") statements.push(deleteToken(env, token));
      }
    });
    if (statements.length > 0) await env.DB.batch(statements);
    log("push.sent", { kind, count: chunk.length, ok, errors });
  }
}

/**
 * Checks receipts of tickets older than 15 minutes. `DeviceNotRegistered`
 * removes the token. Checked tickets, and tickets older than 24 hours, are deleted.
 */
export async function checkReceipts(env: Env, now = nowSeconds()): Promise<void> {
  const due = await env.DB.prepare(
    "SELECT id, expo_push_token FROM push_tickets WHERE created_at <= ? ORDER BY created_at LIMIT ?",
  )
    .bind(now - RECEIPT_DELAY_SECONDS, MAX_RECEIPTS_PER_REQUEST)
    .all<{ id: string; expo_push_token: string }>();

  const statements: D1PreparedStatement[] = [
    env.DB.prepare("DELETE FROM push_tickets WHERE created_at < ?").bind(
      now - RECEIPT_MAX_AGE_SECONDS,
    ),
  ];
  if (due.results.length > 0) {
    const response = await postExpo(EXPO_RECEIPTS_URL, { ids: due.results.map((t) => t.id) });
    if (response === null) {
      log("push.error", { message: "Expo receipts request failed", count: due.results.length });
    } else {
      const receipts = ((response as { data?: Record<string, ExpoReceipt> }).data ?? {}) as Record<
        string,
        ExpoReceipt
      >;
      let ok = 0;
      const errors: string[] = [];
      for (const ticket of due.results) {
        const receipt = receipts[ticket.id];
        if (receipt === undefined) continue; // not ready yet; retried until 24 hours old
        statements.push(env.DB.prepare("DELETE FROM push_tickets WHERE id = ?").bind(ticket.id));
        if (receipt.status === "ok") {
          ok++;
          continue;
        }
        const code = receipt.details?.error ?? "unknown";
        errors.push(code);
        if (code === "DeviceNotRegistered")
          statements.push(deleteToken(env, ticket.expo_push_token));
      }
      log("push.receipts", { checked: due.results.length, ok, errors });
    }
  }
  await env.DB.batch(statements);
}

function deleteToken(env: Env, token: string): D1PreparedStatement {
  log("push.token_removed", { reason: "DeviceNotRegistered" });
  return env.DB.prepare("DELETE FROM devices WHERE expo_push_token = ?").bind(token);
}

/** POSTs JSON to Expo. Retries once on 429 / 5xx / network errors. `null` if it still fails. */
async function postExpo(url: string, body: unknown): Promise<unknown> {
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const response = await fetch(url, {
        method: "POST",
        headers: { "content-type": "application/json", accept: "application/json" },
        body: JSON.stringify(body),
      });
      if (response.ok) return await response.json();
      // The body isn't logged: Expo's error messages can quote push tokens.
      log("push.http_error", { status: response.status });
      if (response.status !== 429 && response.status < 500) return null;
    } catch (error) {
      log("push.http_error", { message: String(error) });
    }
    await new Promise((resolve) => setTimeout(resolve, 1000));
  }
  return null;
}
