// Which of the Rahat bar's questions were spoken (#1550). The speech service, not the person, chose how a spoken
// name is spelled, so with a Mohammad and a Mohammed in a Section Rahat asks about a name only when it was spoken.
// A question counts as spoken when one of its words came back from listening and is still in the box: one sent
// again after a busy moment stays spoken, and one typed over the words heard counts as typed.

/** The words of something heard or typed, as the bar compares them. */
function wordsOf(s: string): string[] {
  return s.normalize("NFC").toLowerCase().split(/[^\p{L}\p{M}\p{N}]+/u).filter(Boolean);
}

/** The words heard so far, with these new ones from listening. */
export function hearWords(heard: ReadonlySet<string>, words: string): Set<string> {
  return new Set([...heard, ...wordsOf(words)]);
}

/** The words heard, kept while one of the boxes still holds one of them and forgotten once none does. */
export function keepHeard(heard: ReadonlySet<string>, boxes: readonly string[]): Set<string> {
  const held = new Set(boxes.flatMap(wordsOf));
  return [...heard].some((w) => held.has(w)) ? new Set(heard) : new Set();
}

/** Whether a question was spoken: one of its words came back from listening. */
export function spokenQuestion(heard: ReadonlySet<string>, question: string): boolean {
  return wordsOf(question).some((w) => heard.has(w));
}
