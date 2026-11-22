/**
 * A note, in the tab's session storage, that the person has just put a
 * department's message back for the others ("Back to the others",
 * HandingControls). The conversation page makes whoever in the department
 * opens a message nobody is handling the one handling it (ClaimOnOpen), so
 * the page must not do that again in the moment between letting it go and
 * leaving for Messages. The note lasts a few seconds and is not used up by
 * reading it, since React may draw the page's effects twice; a tab that
 * cannot store it simply goes without, as the page leaves at once.
 */

/** How long the note holds: long enough for the page to leave, and short enough that opening it again soon after claims as usual. */
export const RELEASED_FOR_MS = 5_000;

const key = (requestId: string) => `rahat:released:${requestId}`;

type Store = Pick<Storage, "getItem" | "setItem" | "removeItem">;

function store(): Store | null {
  try {
    return typeof window === "undefined" ? null : window.sessionStorage;
  } catch {
    return null;
  }
}

/** Notes that the person is letting this message go. */
export function markReleased(requestId: string, now = Date.now(), s: Store | null = store()): void {
  try {
    s?.setItem(key(requestId), String(now));
  } catch {
    // Storage refused: the page leaves at once anyway.
  }
}

/** Takes the note back, when letting it go failed. */
export function clearReleased(requestId: string, s: Store | null = store()): void {
  try {
    s?.removeItem(key(requestId));
  } catch {
    // Nothing to undo.
  }
}

/** Whether the person let this message go a moment ago; a lapsed note is cleared. */
export function justReleased(requestId: string, now = Date.now(), s: Store | null = store()): boolean {
  try {
    const at = Number(s?.getItem(key(requestId)) ?? NaN);
    const recent = Number.isFinite(at) && now - at >= 0 && now - at < RELEASED_FOR_MS;
    if (!recent) s?.removeItem(key(requestId));
    return recent;
  } catch {
    return false;
  }
}
