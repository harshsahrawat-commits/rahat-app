/**
 * What an editor sends as the person types: each save, and letting go of the
 * document, to an address of its own (app/api/documents), never as a server
 * action (#1633). Next.js sends a server action to whatever page the browser
 * is on by then, so one sent while leaving by the side menu or the back
 * button reached the next page and was dropped; and one still on its way when
 * the person left never answered, so the last words waited behind it for
 * good. A plain request goes where it says and always answers.
 */

/**
 * A browser finishes a `keepalive` request even if the tab is closed, but
 * takes only 64 KiB of them at once, shared with anything else sent that way.
 */
const KEEPALIVE_MAX_BYTES = 48_000;

/** A request with no answer by now is given up, so that leaving and coming back never wait on it for good. Long enough for a 2 MB page on a slow connection. */
export const ANSWER_WITHIN_MS = 60_000;

/** POSTs to one of Rahat's own addresses and gives its answer. Throws when there is none, so the caller treats it as not saved. */
export async function sendFromEditor<T extends { ok: boolean }>(url: string, payload: unknown): Promise<T> {
  const body = JSON.stringify(payload);
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body,
    signal: AbortSignal.timeout(ANSWER_WITHIN_MS),
    keepalive: new TextEncoder().encode(body).length <= KEEPALIVE_MAX_BYTES,
  });
  const answer = (await res.json()) as T | null;
  if (!res.ok || typeof answer?.ok !== "boolean") throw new Error(`No answer from ${url} (${res.status}).`);
  return answer;
}
