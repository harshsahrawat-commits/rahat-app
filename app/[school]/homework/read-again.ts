/**
 * Reads the pages of Rahat again after a "Not done" mark is kept (marks.ts),
 * but never under a homework form that holds something not saved. When such a
 * read fails, Next.js loads the page afresh, or "Couldn't load this" takes
 * the form's place, and either loses what the teacher wrote. The read waits
 * until no form holds anything unsaved: she put it back as it was, or left
 * the page. A Save opens the next page by a full load, which reads all afresh;
 * kept after she had opened another page, it asks for this read too (#1959).
 */

let holding = 0;
let owed: (() => void) | null = null;

/** A form holds something unsaved, until the function this gives back is called. */
export function holdUnsaved(): () => void {
  holding += 1;
  return () => {
    holding -= 1;
    if (holding > 0) return;
    const read = owed;
    owed = null;
    read?.();
  };
}

/** Reads the pages again, now or once nothing is unsaved. */
export function readAgain(read: () => void) {
  if (holding > 0) owed = read;
  else read();
}
