/**
 * Structured logs, one JSON object per line, readable in `wrangler tail` and Workers Logs.
 * Only public data is logged (public keys, hashes, counts). Never tokens, signatures or push tokens.
 */
export function log(event: string, fields: Record<string, unknown> = {}): void {
  // eslint-disable-next-line no-console -- the one place the Worker writes logs
  console.log(JSON.stringify({ event, ...fields }));
}

/** Shortened address for logs: `GABC…WXYZ`. */
export function short(address: string): string {
  return address.length > 12 ? `${address.slice(0, 4)}…${address.slice(-4)}` : address;
}
