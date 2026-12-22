/**
 * When a row is removed, a screen moves the keyboard to its heading so it is not thrown to the top of the page
 * (KEEPING THE KEYBOARD'S PLACE, app/[school]/admin/ui/buttons.tsx). The box that asked before deleting is often
 * still open at that moment, and nothing behind an open box can take the focus, so the move waits for the box to
 * close. With no box open it moves at once.
 */
export const DELETE_BOX = "data-delete-box";

export function focusAfterDelete(target: HTMLElement | null | undefined): void {
  if (!target) return;
  const box = target.ownerDocument.querySelector<HTMLDialogElement>(`dialog[${DELETE_BOX}][open]`);
  if (box) box.addEventListener("close", () => target.focus(), { once: true });
  else target.focus();
}
