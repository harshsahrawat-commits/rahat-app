/**
 * When a row is removed, a screen moves the keyboard to its heading so it is not thrown to the top of the page
 * (KEEPING THE KEYBOARD'S PLACE, app/[school]/admin/ui/buttons.tsx). The box that asked before deleting is often
 * still open at that moment, and nothing behind an open box can take the focus, so the move waits for the box to
 * close. With no box open it moves at once. When a screen asks twice for one box (its heading, then a question
 * that appears), the last place asked for wins.
 */
export const DELETE_BOX = "data-delete-box";

/** Where the keyboard goes when each box closes. */
const waiting = new WeakMap<HTMLDialogElement, HTMLElement>();
let waitedOn: HTMLDialogElement | null = null;

export function focusAfterDelete(target: HTMLElement | null | undefined): void {
  if (!target) return;
  const open = target.ownerDocument.querySelector<HTMLDialogElement>(`dialog[${DELETE_BOX}][open]`);
  // A box that has just closed may not have been heard from yet: the move waiting on it is replaced, not raced.
  const box = open ?? waitedOn;
  if (box && waiting.has(box)) {
    waiting.set(box, target);
    return;
  }
  if (!open) {
    target.focus();
    return;
  }
  waiting.set(open, target);
  waitedOn = open;
  // A second Escape closes the box while it is still saving, and the box opens itself again: only a close it
  // stays closed after counts.
  const settle = () => {
    setTimeout(() => {
      if (open.open) return;
      open.removeEventListener("close", settle);
      const last = waiting.get(open);
      waiting.delete(open);
      last?.focus();
    }, 0);
  };
  open.addEventListener("close", settle);
}
