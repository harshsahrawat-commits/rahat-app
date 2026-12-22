/**
 * The browser's side of a name Rahat could not place (docs/voice.md): asks
 * POST /api/speech/meant who the teacher meant, and gives back the one or two
 * children to offer her for each word. Whatever goes wrong (no answer, a slow
 * one, a refusal, an answer that cannot be read) is null, so the page keeps
 * what it already shows: this only ever adds an offer. What it sends is her
 * words and which page she is on; the server reads the page's children itself.
 */

/** The page she is speaking on. The class attendance page is not one of them: it saves at once, so it never asks. */
export type MeantPage =
  | { kind: "marks"; testId: string }
  /** The note beside a child's mark. */
  | { kind: "note"; testId: string; studentId: string }
  | { kind: "remark"; studentId: string };

/** A child to offer: by name, with the id on a mark sheet, where a tap saves the mark. */
export type MeantChild = { id: string | null; name: string };

/** Longer than the server gives the model (MEANT_WAIT_MS), with room for its reads. */
export const ASK_WAIT_MS = 12_000;

type Ask = { schoolId: string; page: MeantPage; said: string; doubtful: readonly string[] };

/** The children to offer for each doubtful word, in order (none for "nobody"); null when there is no answer to use. */
export async function askMeant({ schoolId, page, said, doubtful }: Ask, send: typeof fetch = fetch): Promise<MeantChild[][] | null> {
  try {
    const res = await send("/api/speech/meant", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ school: schoolId, page, said, doubtful }),
      signal: AbortSignal.timeout(ASK_WAIT_MS),
    });
    if (!res.ok) return null;
    const { children } = (await res.json()) as { children?: unknown };
    return isOffer(children) && children.length === doubtful.length ? children : null;
  } catch {
    return null;
  }
}

function isOffer(x: unknown): x is MeantChild[][] {
  return Array.isArray(x) && x.every((w) => Array.isArray(w) && w.every((c) => typeof c?.name === "string" && (c.id === null || typeof c.id === "string")));
}
