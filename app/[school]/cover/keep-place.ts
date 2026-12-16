// Where the keyboard goes when the button just pressed leaves the page (#861).
// Call off, Cancel absence and "I can come after all" remove their own button,
// and often their row, once done, and the browser then dropped the focus to the
// top of the page, so a keyboard user had to tab through the whole page again.
// Once the pressed button is gone, and only if nothing else took the focus, it
// goes to the nearest button left beside it: in the same row, else in the row
// after it or before it, else in the next or earlier block, else to the voice's
// line, which says what happened;
// and again if that row goes too on the next redraw.

type Focusable = { focus: (options?: { preventScroll?: boolean }) => void };

export type KeepPlace = {
  /** The button pressed, read when the action started. */
  pressed: { isConnected: boolean } | null;
  /** Where the focus may go, nearest first, read once the button has gone: its own row, the rows beside it, the blocks beside those. */
  places: () => (Focusable | null)[];
  /** The voice's line, the last place to go. */
  line: () => Focusable | null;
  /** What has the focus now, and the page's body, which has it when nothing does. */
  active: () => unknown;
  body: unknown;
  /** The next frame (requestAnimationFrame in the browser), and the time in milliseconds. */
  frame: (next: () => void) => void;
  now: () => number;
  /** How long to wait for the button to go: as long as a stuck page redraw is nudged (useRedrawNudge). */
  waitMs?: number;
};

export function keepPlace({ pressed, places, line, active, body, frame, now, waitMs = 30_000 }: KeepPlace): void {
  if (!pressed) return;
  const until = now() + waitMs;
  // What this moved the focus to. Its row can still go on the next redraw, so
  // it keeps watching until the time is up, or the person moves the focus.
  let placed: unknown = null;
  const check = () => {
    if (!pressed.isConnected) {
      const was = active();
      if (was === null || was === undefined || was === body) {
        placed = places().find((p) => p !== null) ?? line();
        (placed as Focusable | null)?.focus({ preventScroll: true });
      } else if (was !== placed) return;
    }
    if (now() < until) frame(check);
  };
  frame(check);
}
