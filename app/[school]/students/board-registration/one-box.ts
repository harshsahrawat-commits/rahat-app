/**
 * Which box is open on Board registration (Fixes.tsx): one at a time. A save
 * loads the page afresh, which would drop the words in every other box, such
 * as the note Mrs Iyer (office; admits children) is writing to Rohan's family
 * while she adds Dev's APAAR ID. So a box that holds words of the person's own
 * is never closed by opening another: it stays, and says to finish it first.
 * Pure: no React.
 */

export type OneBox = {
  /** The box that is open, by its field's id. */
  open: string | null;
  /** Whether it holds words of the person's own. */
  typed: boolean;
  /** Whether its save is on its way. */
  saving: boolean;
  /** How many times another box was pressed meanwhile, so that each press can bring the person back to this one. */
  finishFirst: number;
};

export const NO_BOX: OneBox = { open: null, typed: false, saving: false, finishFirst: 0 };

/** The person pressed the button that opens `box`. */
export function opened(now: OneBox, box: string): OneBox {
  if (now.saving) return now;
  if (now.open !== null && now.typed) return { ...now, finishFirst: now.finishFirst + 1 };
  return { ...NO_BOX, open: box };
}

/** The words in the open box changed: `own` is false once they are again what Rahat put there. */
export function wrote(now: OneBox, own: boolean): OneBox {
  return { ...now, typed: own, finishFirst: 0 };
}

/** The open box's save was sent, or was refused, here or by the school's records: the box says why, no longer to finish it first. */
export function saving(now: OneBox, busy: boolean): OneBox {
  return { ...now, saving: busy, finishFirst: 0 };
}
