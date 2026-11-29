/** JSON responses and errors. Every error body is `{ error: { code, message } }`. */

export type ErrorCode =
  | "bad_request"
  | "unauthorized"
  | "forbidden"
  | "not_found"
  | "conflict"
  | "method_not_allowed"
  | "payload_too_large"
  | "rate_limited"
  | "bad_gateway"
  | "internal";

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: ErrorCode,
    message: string,
    /** Machine-readable extras for the app, e.g. `{ reason: "stale" }`. */
    readonly details?: Record<string, unknown>,
  ) {
    super(message);
  }
}

export function json(body: unknown, status = 200, headers: HeadersInit = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", ...headers },
  });
}

export function errorResponse(error: ApiError): Response {
  const headers: HeadersInit = error.status === 429 ? { "retry-after": "60" } : {};
  const body = { code: error.code, message: error.message, ...error.details };
  return json({ error: body }, error.status, headers);
}

/** Largest JSON body the API accepts. Transaction XDR (W3.2) fits easily. */
export const MAX_BODY_BYTES = 64 * 1024;

/** Reads a JSON object body; rejects anything else with 400 / 413. */
export async function readJsonObject(request: Request): Promise<Record<string, unknown>> {
  const text = await request.text();
  if (new TextEncoder().encode(text).byteLength > MAX_BODY_BYTES) {
    throw new ApiError(413, "payload_too_large", "Request body is too large.");
  }
  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    throw new ApiError(400, "bad_request", "Request body must be JSON.");
  }
  if (typeof body !== "object" || body === null || Array.isArray(body)) {
    throw new ApiError(400, "bad_request", "Request body must be a JSON object.");
  }
  return body as Record<string, unknown>;
}

export function requireString(body: Record<string, unknown>, field: string): string {
  const value = body[field];
  if (typeof value !== "string" || value === "") {
    throw new ApiError(400, "bad_request", `"${field}" is required.`);
  }
  return value;
}
