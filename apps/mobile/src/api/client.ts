import type { ApiProposalRejection } from "@cosignly/shared";

/**
 * The Cosignly API (`apps/api`). It stores metadata only: public keys, push
 * tokens and the proposal index. It never receives the secret key.
 * Override the URL with `EXPO_PUBLIC_API_URL` in `apps/mobile/.env`.
 */
export const API_URL = (
  process.env.EXPO_PUBLIC_API_URL ?? "https://cosignly-api.murat-yayla-26.workers.dev"
).replace(/\/+$/, "");

const TIMEOUT_MS = 15_000;

export class ApiRequestError extends Error {
  constructor(
    /** HTTP status, or 0 when the API couldn't be reached. */
    readonly status: number,
    readonly code: string,
    /** Why a proposal was refused (`POST /proposals`). */
    readonly reason?: ApiProposalRejection,
    /** For `proposal_open`: the hash of the vault's open proposal. */
    readonly hash?: string,
  ) {
    super(`Cosignly API error ${status} ${code}${reason ? ` (${reason})` : ""}`);
    this.name = "ApiRequestError";
  }
}

export interface ApiRequest {
  method?: "GET" | "POST" | "PUT" | "DELETE";
  body?: unknown;
  /** Session token (`Authorization: Bearer`). */
  token?: string;
  signal?: AbortSignal;
}

/** Calls the API and returns the JSON body (or `null` for 204). Throws `ApiRequestError`. */
export async function apiFetch<T>(path: string, request: ApiRequest = {}): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  request.signal?.addEventListener("abort", () => controller.abort());
  let response: Response;
  try {
    response = await fetch(`${API_URL}${path}`, {
      method: request.method ?? "GET",
      headers: {
        accept: "application/json",
        ...(request.body === undefined ? {} : { "content-type": "application/json" }),
        ...(request.token ? { authorization: `Bearer ${request.token}` } : {}),
      },
      ...(request.body === undefined ? {} : { body: JSON.stringify(request.body) }),
      signal: controller.signal,
    });
  } catch {
    throw new ApiRequestError(0, "unreachable");
  } finally {
    clearTimeout(timer);
  }
  if (response.status === 204) return null as T;
  const body = (await response.json().catch(() => null)) as
    (T & { error?: { code?: string; reason?: ApiProposalRejection; hash?: string } }) | null;
  if (!response.ok) {
    const error = body?.error;
    throw new ApiRequestError(response.status, error?.code ?? "error", error?.reason, error?.hash);
  }
  return body as T;
}
