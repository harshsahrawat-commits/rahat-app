/**
 * SHA-256 of file bytes, as lowercase hex.
 *
 * One implementation for both the browser (where we hash a captured photo
 * BEFORE uploading, so a re-capture can be deduped without moving any bytes) and
 * the server. Uses Web Crypto (`crypto.subtle`), available in modern mobile
 * browsers and Node 18+ — so there's no `node:crypto` import that would split the
 * bundle or leak server-only code into the client.
 */
export async function sha256Hex(bytes: ArrayBuffer | Uint8Array): Promise<string> {
  // Normalize to a plain ArrayBuffer-backed view so the argument is a BufferSource
  // regardless of the input's backing buffer (the typed-array generics otherwise
  // admit SharedArrayBuffer, which crypto.subtle.digest rejects at the type level).
  const view =
    bytes instanceof Uint8Array ? Uint8Array.from(bytes) : new Uint8Array(bytes);
  const digest = await crypto.subtle.digest("SHA-256", view);
  return [...new Uint8Array(digest)]
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}
