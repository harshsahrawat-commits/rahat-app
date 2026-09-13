/**
 * Sanitize a `next` redirect target so we never honor an off-origin or
 * protocol-relative URL after auth — that's the open-redirect class of bug.
 *
 * Returns a safe path (always starting with a single "/"), or the fallback.
 *
 * Defense layers, in order:
 *   1. Must start with "/"  (rejects absolute URLs like https://evil.com,
 *      bare hostnames, and inputs prefixed by whitespace since those don't
 *      start with "/")
 *   2. Must not start with "//"  (protocol-relative → off-origin)
 *   3. Must not start with "/\"  (some browsers normalize this to "//")
 *   4. Must not contain whitespace anywhere. The actual attack vector here
 *      is CR/LF in the path: a downstream caller that naively concatenates
 *      this into a Location header would enable response-splitting. \s
 *      catches CR/LF/tab/space/FF/VT plus a few Unicode space marks —
 *      sufficient for the threat model. None of those characters appear
 *      in legitimate redirect targets anyway.
 */
export function safeNext(raw: string | null | undefined, fallback = "/app"): string {
  if (!raw) return fallback;
  if (!raw.startsWith("/") || raw.startsWith("//")) return fallback;
  if (raw.startsWith("/\\")) return fallback;
  if (/\s/.test(raw)) return fallback;
  return raw;
}
