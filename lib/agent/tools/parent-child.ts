/**
 * Which of a parent's children at this school they mean, from the name the
 * model passed on: shared by the parent's own reads and diary
 * (./parents.ts) and their Messages (./parent-messages.ts), which is why it
 * sits in a file of its own that neither needs the other to load.
 */

import type { ParentChild } from "../briefing";

/** A name without case, punctuation or a trailing "'s": "Aarav's" and "aarav" are one. */
const words = (name: string) =>
  name
    .normalize("NFC")
    .toLowerCase()
    .replace(/['’]s\b/gu, "")
    .replace(/[^\p{L}\p{M}\p{N}]+/gu, " ")
    .trim()
    .split(" ")
    .filter((w) => w.length > 0);

export type Found = { child: ParentChild } | { output: unknown; line: string };

/**
 * The child the model named among the parent's children here: by full name,
 * or by the words of it the parent used ("Aarav", "Aarav Mehta"). With no
 * name, the one child when they have one; otherwise Rahat is told to ask
 * which, as it is when two children fit.
 */
export function findChild(children: readonly ParentChild[], asked: string | null): Found {
  const names = children.map((c) => c.section ? `${c.name} (${c.section})` : c.name);
  if (children.length === 0) return { output: { notFound: "This parent has no child at this school." }, line: "No child here" };
  const said = asked === null ? [] : words(asked);
  if (said.length === 0) {
    if (children.length === 1) return { child: children[0] };
    return { output: { whichChild: "Ask the parent which child they mean.", children: names }, line: "Which child?" };
  }
  const whole = said.join(" ");
  const exact = children.filter((c) => words(c.name).join(" ") === whole);
  if (exact.length === 1) return { child: exact[0] };
  const fits = children.filter((c) => {
    const own = words(c.name);
    return said.every((w) => own.includes(w));
  });
  if (fits.length === 1) return { child: fits[0] };
  if (fits.length > 1) return { output: { whichChild: `More than one of their children is called "${asked}". Ask which.`, children: names }, line: "Which child?" };
  return { output: { notFound: `None of the parent's children at this school is called "${asked}".`, children: names }, line: "No such child" };
}
