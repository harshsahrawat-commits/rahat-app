/**
 * Words spoken into a box (voice V5, docs/voice.md "Speak into a box"): a
 * remark, a notice's words, the note beside a mark. What the speech service
 * wrote down is added at the end of what the box holds, as the teacher would
 * carry on typing: after a space, or straight on a new line she has started.
 * Nothing is read or changed in what was there. A box that cannot take all
 * the words takes the whole words that fit, never half a word, and says it is
 * full, so the page stops listening rather than drop words she goes on saying.
 */

export type BoxAdd = {
  /** What the box holds now. */
  text: string;
  /** Whether any spoken words went in. */
  added: boolean;
  /** Whether the box has no room for more, or the words did not all fit. */
  full: boolean;
};

export function addToBox(text: string, words: string, max: number): BoxAdd {
  const said = words.replace(/\s+/g, " ").trim();
  // Spaces at the end are tidied to one; a line she started stays as it is.
  const kept = text.replace(/[ \t]+$/, "");
  const joiner = kept === "" || kept.endsWith("\n") ? "" : " ";
  const room = max - kept.length - joiner.length;
  if (said === "") return { text, added: false, full: text.length >= max };
  if (said.length <= room) return { text: kept + joiner + said, added: true, full: false };
  // Only whole words: the last space within the room ends what goes in.
  const cut = room > 0 ? said.slice(0, room + 1).lastIndexOf(" ") : -1;
  if (cut <= 0) return { text, added: false, full: true };
  return { text: kept + joiner + said.slice(0, cut), added: true, full: true };
}
