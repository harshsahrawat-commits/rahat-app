// Where the keyboard goes when the button just pressed leaves the page (#861).
// Call off, Cancel absence and "I can come after all" remove their own button,
// and often their row, once done, and the browser then dropped the focus to the
// top of the page, so a keyboard user had to tab through the whole page again.
// Once the pressed button is gone, and only if nothing else took the focus, it
// goes to the voice's line, which says what happened and sits just above the
// rows that are left, so the next Tab reaches them. It never goes to another
// row's button, where one more key press could call off or cancel something.

type Focusable = { focus: (options?: { preventScroll?: boolean }) => void };

export type KeepPlace = {
  /** The button pressed, read when the action started; null when it was not pressed from the keyboard. */
  pressed: { isConnected: boolean } | null;
  /** The voice's line. */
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

export function keepPlace({ pressed, line, active, body, frame, now, waitMs = 30_000 }: KeepPlace): void {
  if (!pressed) return;
  const until = now() + waitMs;
  const check = () => {
    if (pressed.isConnected) {
      if (now() < until) frame(check);
      return;
    }
    const was = active();
    if (was === null || was === undefined || was === body) line()?.focus({ preventScroll: true });
  };
  frame(check);
}
