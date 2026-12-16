// Where the keyboard goes when the button just pressed leaves the page with
// its row (#861). Call off, Back after all and "I can come after all" remove
// their own row once done, and the browser then drops the focus to the top
// of the page, so a keyboard user had to tab through the whole page again.
// Once the pressed button is gone, and only if nothing else took the focus,
// it goes to the voice's line, which says what happened and sits where the
// rows were.

type Focusable = { focus: (options?: { preventScroll?: boolean }) => void };

export type KeepPlace = {
  /** The button pressed, read when the action started. */
  pressed: { isConnected: boolean } | null;
  /** The voice's line, read when the button has gone. */
  line: () => Focusable | null;
  /** What has the focus now, and the page's body, which has it when nothing does. */
  active: () => unknown;
  body: unknown;
  /** The next frame: requestAnimationFrame in the browser. */
  frame: (next: () => void) => void;
  /** How many frames to wait for the row to go, about five seconds. */
  limit?: number;
};

export function keepPlace({ pressed, line, active, body, frame, limit = 300 }: KeepPlace): void {
  if (!pressed) return;
  let waited = 0;
  const check = () => {
    if (pressed.isConnected) {
      waited += 1;
      if (waited < limit) frame(check);
      return;
    }
    const now = active();
    if (now !== null && now !== undefined && now !== body) return;
    line()?.focus({ preventScroll: true });
  };
  frame(check);
}
