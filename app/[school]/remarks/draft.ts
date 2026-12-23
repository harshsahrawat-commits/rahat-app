/**
 * Words a teacher typed in a remark box and has not saved yet. Change and New
 * remark, and the subjects at the top, each open a fresh box, so without this
 * Mrs Sharma's four unsaved lines about Aarav's English were gone the moment
 * she pressed Change on her remark of 10 December (review of #1614,
 * 22 December 2026). Now they wait under the box they belong to and are back
 * in it when she returns to it; a save or a delete of that remark clears them,
 * and a save or a delete elsewhere takes her to the box where words still
 * wait, not away from them (RemarkWriter.tsx).
 *
 * They are kept only in the page's memory, never in the browser's storage, so
 * reloading the page or signing out lets them go, and nothing about a child
 * stays on a shared school computer. The key names the teacher too, so a
 * colleague signed in later in the same tab never gets them. On the server
 * (the first drawing of a page) there are never any: the memory there is
 * shared by every school's requests.
 *
 * Words waiting for a box the teacher can no longer write in (a remark shared
 * at the meeting since, or deleted elsewhere, or a subject she no longer
 * teaches the child) leave their box each time the child's page is drawn
 * (forgetClosed), so Save never leads her to such a box; and a box opened at
 * such an address starts fresh, with its own save key (writerKey). Before
 * that, Save could lead Tarun to a remark of his already shared, and his next
 * edit there was dropped while Rahat said it was saved (review of #1614,
 * 22 December 2026).
 *
 * Such words are never let go without a word (#1647): they move to what she
 * is shown above the box, with the words to copy, until she presses Done or
 * leaves the child's page (letGoWords). Save and Delete ask Rahat again which of her remarks are
 * still open (afterSave), so a share from another computer in the meantime is
 * caught too, and when that lets words go she stays on the child's page to
 * see them. Each waiting word keeps when it was last seen in an open box
 * (seen), and a page drawn before that, which the browser's Back button can
 * show, never lets it go.
 *
 * While any of her words still wait, about any child, Save and Delete go back
 * to the list by a move inside the page, which keeps this memory; a full page
 * load would empty it for every child (wordsWaiting, #1637). And the save key
 * of a new remark waits with its words (keptKey), so a Save whose answer was
 * lost on the way back, saved again from the words the box brought back,
 * finds the remark already written instead of writing it twice (#1638). The
 * key stays with the box while it is open, emptied or not, so words cut and
 * pasted back still find that remark. If her words differ from the saved
 * remark's by then, Rahat can't tell whether she typed on, pasted in another
 * remark or improved that one with Change since, so nothing is carried into
 * it: the words stay in the new box with a key of their own, and she chooses
 * (keepAsNew, part 56's review of #1763); once she copies them into that
 * remark with Change, they go (letGoCopied).
 */

export type DraftBox = {
  /** The teacher writing. */
  staffId: string;
  studentId: string;
  /** null for a remark about the child as a whole. */
  subjectId: string | null;
  /** The remark open with Change; null for a new one. */
  remarkId: string | null;
};

/**
 * seen: when the newest page that showed this box open was drawn (the server's
 * clock, in milliseconds). key: a new remark's save key, kept with its words
 * (#1638). savedAs: the remark an earlier Save of the new box had already
 * written, from other words, as Rahat answered (keepAsNew).
 */
export type Drafts = Map<string, { box: DraftBox; words: string; seen: number; key?: string; savedAs?: string }>;

/** Words that had to leave their box, kept to be shown to her until she presses Done or leaves the child's page (#1647). */
export type LetGo = Map<string, { box: DraftBox; words: string }>;

export function draftKey(box: DraftBox): string {
  return [box.staffId, box.studentId, box.subjectId ?? "whole", box.remarkId ?? "new"].join(":");
}

const PAGE_MEMORY: Drafts = new Map();
const PAGE_LET_GO: LetGo = new Map();

/** The page's own memory, shared by every remark box it opens; none on the server. */
export function remarkDrafts(): Drafts | null {
  return typeof window === "undefined" ? null : PAGE_MEMORY;
}

/** The words she is shown above the box, in the page's memory too; none on the server. */
export function remarkLetGo(): LetGo | null {
  return typeof window === "undefined" ? null : PAGE_LET_GO;
}

/** The unsaved words for this box, or null when there are none or they are only what is saved. */
export function readDraft(drafts: Drafts | null, box: DraftBox, saved: string): string | null {
  const words = drafts?.get(draftKey(box))?.words;
  return words === undefined || words === saved ? null : words;
}

/**
 * Keeps the box's words while they differ from what is saved. Words that match
 * the saved ones again, or a box left blank, are forgotten: a blank box only
 * ever goes back to what is saved. `seen` is when the page showing the box was
 * drawn; the newest is kept, so a page the browser's Back button shows does
 * not make the words look older than they are (#1647).
 */
export function keepDraft(drafts: Drafts | null, box: DraftBox, words: string, saved: string, seen = 0, saveKey?: string): void {
  if (!drafts) return;
  const key = draftKey(box);
  const before = drafts.get(key);
  if (words === saved || words.trim() === "") {
    drafts.delete(key);
    return;
  }
  const kept = saveKey ?? before?.key;
  drafts.set(key, {
    box,
    words,
    seen: Math.max(seen, before?.seen ?? 0),
    ...(kept === undefined ? {} : { key: kept }),
    ...(before?.savedAs === undefined ? {} : { savedAs: before.savedAs }),
  });
}

/**
 * The save key kept with a new remark's waiting words, for the box that
 * brings them back: Save then sends the key the lost Save sent, and Rahat
 * answers with the remark already written rather than writing it twice
 * (#1638). Null when no words wait there.
 */
export function keptKey(drafts: Drafts | null, box: DraftBox): string | null {
  return drafts?.get(draftKey(box))?.key ?? null;
}

/**
 * Save on a new remark answered "already saved" (#1638): its key had written a
 * remark from her earlier words, and these differ. She may have typed on,
 * pasted in a different remark, or improved that remark with Change since;
 * Rahat can't tell which, so it writes nothing and nothing is carried into
 * that remark's box, where it could replace the remark or her improvements
 * (part 56's review of #1763). The words stay in the new box with a fresh key,
 * so Save again keeps them as a new remark, or she copies them in with Change.
 * The remark Rahat named waits with them (savedAs), so copying them in lets
 * them go (letGoCopied). Answers the new key.
 */
export function keepAsNew(drafts: Drafts | null, box: DraftBox, words: string, savedAs: string, fresh: () => string): string {
  const key = fresh();
  keepDraft(drafts, box, words, "", 0, key);
  const kept = drafts?.get(draftKey(box));
  if (kept) kept.savedAs = savedAs;
  return key;
}

/**
 * Save with Change on the remark Rahat named when it kept her words in the new
 * box (keepAsNew): once the remark's words hold those words whole, she has
 * copied them in, so they leave the new box, and Save never leads her back to
 * them to write the remark twice (part 56's second reading of #1763). Words it
 * doesn't hold, and words she simply left in the new box, stay.
 */
export function letGoCopied(drafts: Drafts | null, saved: DraftBox, words: string): void {
  if (!drafts || saved.remarkId === null) return;
  const fresh = draftKey({ ...saved, remarkId: null });
  const waiting = drafts.get(fresh);
  if (waiting?.savedAs === saved.remarkId && words.includes(waiting.words.trim())) drafts.delete(fresh);
}

/**
 * Whether any of this teacher's words still wait, about any child: Save and
 * Delete then go back to the list by a move inside the page, which keeps
 * them, as a full page load would not (#1637). Another teacher's words, left
 * in the same tab, never hold her to it.
 */
export function wordsWaiting(drafts: Drafts | null, staffId: string): boolean {
  if (!drafts) return false;
  for (const { box } of drafts.values()) if (box.staffId === staffId) return true;
  return false;
}

/** After a save or a delete of this box's remark: those words are no longer waiting. */
export function dropDraft(drafts: Drafts | null, box: DraftBox): void {
  drafts?.delete(draftKey(box));
}

/**
 * Delete on the remark whose box this is: her unsaved words for it go before
 * Rahat is asked, so a page drawn again by the delete, which no longer lists
 * the remark, never shows them to her as words not saved (self-check of
 * #1647). Answers how to put them back when the delete is refused.
 */
export function setAsideForDelete(drafts: Drafts | null, box: DraftBox): () => void {
  const key = draftKey(box);
  const waiting = drafts?.get(key);
  drafts?.delete(key);
  return () => {
    if (waiting && drafts && !drafts.has(key)) drafts.set(key, waiting);
  };
}

/** Whether a box holds words this teacher has not saved (the marks beside Change and New remark). */
export function hasDraft(drafts: Drafts | null, box: DraftBox): boolean {
  return drafts?.has(draftKey(box)) ?? false;
}

/**
 * A box about the same child where this teacher's unsaved words still wait,
 * other than the one just saved or deleted: the one she left first, so she
 * meets them in the order she left them. Null when none wait.
 */
export function waitingBox(drafts: Drafts | null, from: DraftBox): DraftBox | null {
  if (!drafts) return null;
  const here = draftKey(from);
  for (const [key, { box }] of drafts) {
    if (key !== here && box.staffId === from.staffId && box.studentId === from.studentId) return box;
  }
  return null;
}

/**
 * What the teacher may still write in about the child: her remarks about the
 * child not shared yet and, from the child's page, the subjects she may write
 * about the child (Save's answer leaves them out); `at` is when that was read
 * (the server's clock, in milliseconds).
 */
export type StillOpen = { subjects?: readonly (string | null)[]; remarks: readonly string[]; at: number };

/**
 * Takes out of their boxes this teacher's words about this child that wait
 * for a box she can no longer write in: a remark not among those still open,
 * or a subject she may no longer write about. They go to `letGo`, to be shown
 * to her (#1647). Words last seen in an open box after `open` was read stay:
 * that list is older than they are, as on a page the browser's Back button
 * shows. Another teacher's words, and words about another child, are left as
 * they are. Answers how many left their box.
 */
export function forgetClosed(drafts: Drafts | null, staffId: string, studentId: string, open: StillOpen, letGo: LetGo | null = null): number {
  if (!drafts) return 0;
  let moved = 0;
  for (const [key, { box, words, seen }] of drafts) {
    if (box.staffId !== staffId || box.studentId !== studentId || seen > open.at) continue;
    const closed =
      (open.subjects !== undefined && !open.subjects.includes(box.subjectId)) || (box.remarkId !== null && !open.remarks.includes(box.remarkId));
    if (!closed) continue;
    drafts.delete(key);
    letGo?.set(key, { box, words });
    moved += 1;
  }
  return moved;
}

/** The words this teacher is shown about this child, in the order they left their boxes. */
export function letGoWords(letGo: LetGo | null, staffId: string, studentId: string): { key: string; words: string }[] {
  if (!letGo) return [];
  return [...letGo].filter(([, { box }]) => box.staffId === staffId && box.studentId === studentId).map(([key, { words }]) => ({ key, words }));
}

/** Done: she has seen them, so they go. Another teacher's, and another child's, stay. */
export function clearLetGo(letGo: LetGo | null, staffId: string, studentId: string): void {
  for (const { key } of letGoWords(letGo, staffId, studentId)) letGo?.delete(key);
}

/**
 * Rahat's answer to which of her remarks are still open, asked once her save
 * or delete is done: null when it can't be read, the line dropped included, so
 * the box goes by what its page knew rather than failing a save that worked
 * (self-check of #1647).
 */
export async function stillOpenAfter(
  ask: () => Promise<{ ok: true; open: string[]; at: number } | { ok: false }>,
): Promise<{ remarks: string[]; at: number } | null> {
  try {
    const answer = await ask();
    return answer.ok ? { remarks: answer.open, at: answer.at } : null;
  } catch {
    return null;
  }
}

/**
 * Where Save or Delete leads once Rahat has answered: to a box where her
 * unsaved words about the child still wait (one Rahat's fresh answer still
 * counts open, never a remark shared from another computer in the meantime);
 * else, when that answer took words out of their boxes she has not been shown
 * yet, she stays on the child's page to see them (#1647); else back to the
 * list. `told`: the words she was already being shown when she pressed it.
 * `open`: Rahat's answer, or null when it couldn't be read, and then the page's
 * own knowledge stands.
 */
export type AfterSave = { to: "box"; box: DraftBox } | { to: "here" } | { to: "list" };

export function afterSave(
  drafts: Drafts | null,
  letGo: LetGo | null,
  from: DraftBox,
  told: readonly string[],
  open: { remarks: readonly string[]; at: number } | null,
): AfterSave {
  dropDraft(drafts, from);
  if (open) forgetClosed(drafts, from.staffId, from.studentId, open, letGo);
  const next = waitingBox(drafts, from);
  if (next) return { to: "box", box: next };
  if (letGoWords(letGo, from.staffId, from.studentId).some((w) => !told.includes(w.key))) return { to: "here" };
  return { to: "list" };
}

/**
 * The key the child's page gives its box: the address asked for as well as
 * the box shown. An address naming a remark shared since shows the box for a
 * new one; with the address in the key that box is drawn afresh, with its own
 * save key, rather than kept as the new box she has just saved, whose next
 * Save would only find the remark already written.
 */
export function writerKey(asked: { subject?: string; remark?: string }, shown: { subjectId: string | null; remarkId: string | null }): string {
  return [asked.subject ?? "", asked.remark ?? "", shown.subjectId ?? "whole", shown.remarkId ?? "new"].join(":");
}

/** The address of a box on the child's remark page, keeping where Save leads back to. */
export function boxHref(slug: string, box: DraftBox, back: string): string {
  return `/${slug}/remarks/children/${box.studentId}?subject=${box.subjectId ?? "whole"}${box.remarkId ? `&remark=${box.remarkId}` : ""}&back=${encodeURIComponent(back)}`;
}
