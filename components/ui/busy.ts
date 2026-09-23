/**
 * The press guard behind a busy button (issue #121), kept out of Button.tsx so
 * a test can run it: vitest here cannot load a .tsx file.
 *
 * A busy button stays focusable (aria-disabled, not disabled), so it must
 * ignore presses itself. preventDefault also stops a busy submit button from
 * sending its form a second time.
 */
export function guardBusy<E extends { preventDefault: () => void }>(
  busy: boolean,
  onClick: ((e: E) => void) | undefined,
): (e: E) => void {
  return (e) => {
    if (busy) {
      e.preventDefault();
      return;
    }
    onClick?.(e);
  };
}
