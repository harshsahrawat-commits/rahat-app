import { describe, expect, it } from "vitest";
import {
  afterSave,
  boxHref,
  clearLetGo,
  dropDraft,
  forgetClosed,
  hasDraft,
  keepAsNew,
  keepDraft,
  letGoCopied,
  keptKey,
  letGoWords,
  readDraft,
  setAsideForDelete,
  stillOpenAfter,
  waitingBox,
  wordsWaiting,
  writerKey,
  type DraftBox,
  type Drafts,
  type LetGo,
} from "./draft";

/**
 * Words Mrs Sharma (teacher; Class teacher of 3-A, and Aarav's English
 * teacher) typed in a remark box and has not saved: they wait with their box
 * when she presses Change or New remark, and only for her (review of #1614,
 * 22 December 2026).
 */

const SHARMA = "staff-sharma";
const RAO = "staff-rao";
const AARAV = "child-aarav";
const DIYA = "child-diya";
const ENGLISH = "subject-english";
const SCIENCE = "subject-science";

const newEnglish: DraftBox = { staffId: SHARMA, studentId: AARAV, subjectId: ENGLISH, remarkId: null };
const tenDecember: DraftBox = { staffId: SHARMA, studentId: AARAV, subjectId: ENGLISH, remarkId: "remark-10-dec" };
// When each page of Aarav's remarks was drawn, as the server's clock reads it.
const MORNING = Date.parse("2026-12-15T04:00:00Z");
const BEFORE_MEETING = Date.parse("2026-12-15T09:00:00Z");
const AFTER_MEETING = Date.parse("2026-12-15T12:00:00Z");
const FOUR_LINES = "Aarav reads aloud with confidence now.\nHe still rushes his written work.\nShort daily reading at home helps.\nHe enjoys poems.";

describe("Mrs Sharma's unsaved remark words", () => {
  it("her four unsaved lines about Aarav's English are back in the new box after she pressed Change on her remark of 10 December and returned", () => {
    const drafts: Drafts = new Map();
    keepDraft(drafts, newEnglish, FOUR_LINES, "");
    // Change opens 10 December's remark: its own box starts from its saved words.
    expect(readDraft(drafts, tenDecember, "Aarav still mixes up his tenses.")).toBeNull();
    // New remark: the four lines are back.
    expect(readDraft(drafts, newEnglish, "")).toBe(FOUR_LINES);
  });

  it("the remark of 10 December she was changing opens with her unsaved change, not the saved words", () => {
    const drafts: Drafts = new Map();
    keepDraft(drafts, tenDecember, "Aarav's tenses are getting better.", "Aarav still mixes up his tenses.");
    expect(readDraft(drafts, tenDecember, "Aarav still mixes up his tenses.")).toBe("Aarav's tenses are getting better.");
  });

  it("words put back to what is saved, or a box left blank, are not kept", () => {
    const drafts: Drafts = new Map();
    keepDraft(drafts, tenDecember, "Aarav's tenses are getting better.", "Aarav still mixes up his tenses.");
    keepDraft(drafts, tenDecember, "Aarav still mixes up his tenses.", "Aarav still mixes up his tenses.");
    expect(hasDraft(drafts, tenDecember)).toBe(false);
    keepDraft(drafts, newEnglish, "   \n", "");
    expect(hasDraft(drafts, newEnglish)).toBe(false);
  });

  it("Mrs Rao signed in later in the same tab never gets Mrs Sharma's words about Aarav", () => {
    const drafts: Drafts = new Map();
    keepDraft(drafts, newEnglish, FOUR_LINES, "");
    expect(readDraft(drafts, { ...newEnglish, staffId: RAO }, "")).toBeNull();
    expect(waitingBox(drafts, { ...tenDecember, staffId: RAO })).toBeNull();
  });

  it("after she saves her remark of 10 December, Save takes her to the new box where the four lines wait, not back to the list", () => {
    const drafts: Drafts = new Map();
    keepDraft(drafts, newEnglish, FOUR_LINES, "");
    keepDraft(drafts, tenDecember, "Aarav's tenses are getting better.", "Aarav still mixes up his tenses.");
    dropDraft(drafts, tenDecember);
    expect(waitingBox(drafts, tenDecember)).toEqual(newEnglish);
    expect(boxHref("sunrise", newEnglish, "/sunrise/remarks?group=g1")).toBe(
      `/sunrise/remarks/children/${AARAV}?subject=${ENGLISH}&back=%2Fsunrise%2Fremarks%3Fgroup%3Dg1`,
    );
  });

  it("words left about Diya do not hold Save on Aarav's page: it goes back to the list", () => {
    const drafts: Drafts = new Map();
    keepDraft(drafts, { ...newEnglish, studentId: DIYA }, "Diya leads her group well.", "");
    expect(waitingBox(drafts, newEnglish)).toBeNull();
  });

  it("her four unsaved lines about Aarav's English never come up in Diya's English box", () => {
    const drafts: Drafts = new Map();
    keepDraft(drafts, newEnglish, FOUR_LINES, "");
    expect(readDraft(drafts, { ...newEnglish, studentId: DIYA }, "")).toBeNull();
    expect(hasDraft(drafts, { ...newEnglish, studentId: DIYA })).toBe(false);
  });

  it("words she left on her remark of 10 December are let go once it is shared at the meeting, so Save on a new remark about Aarav goes back to the list (review of #1614)", () => {
    const drafts: Drafts = new Map();
    keepDraft(drafts, tenDecember, "Aarav's tenses are getting better.", "Aarav still mixes up his tenses.");
    keepDraft(drafts, newEnglish, FOUR_LINES, "");
    keepDraft(drafts, { ...tenDecember, studentId: DIYA, remarkId: "remark-diya" }, "Diya leads her group well.", "Diya helps others.");
    // Aarav's page drawn after the meeting: 10 December's remark is shared, so no longer open.
    forgetClosed(drafts, SHARMA, AARAV, { subjects: [null, ENGLISH], remarks: [], at: AFTER_MEETING });
    expect(hasDraft(drafts, tenDecember)).toBe(false);
    expect(readDraft(drafts, newEnglish, "")).toBe(FOUR_LINES);
    // She saves the new remark: nothing waits about Aarav, so Save goes back to the list.
    dropDraft(drafts, newEnglish);
    expect(waitingBox(drafts, newEnglish)).toBeNull();
    // Her words about Diya are Diya's page's business.
    expect(hasDraft(drafts, { ...tenDecember, studentId: DIYA, remarkId: "remark-diya" })).toBe(true);
  });

  it("words she left on a remark still open stay, and words for Science, which she no longer teaches Aarav, are let go", () => {
    const drafts: Drafts = new Map();
    keepDraft(drafts, tenDecember, "Aarav's tenses are getting better.", "Aarav still mixes up his tenses.");
    keepDraft(drafts, { ...newEnglish, subjectId: SCIENCE }, "Aarav asks good questions in the lab.", "");
    forgetClosed(drafts, SHARMA, AARAV, { subjects: [null, ENGLISH], remarks: ["remark-10-dec"], at: AFTER_MEETING });
    expect(hasDraft(drafts, tenDecember)).toBe(true);
    expect(hasDraft(drafts, { ...newEnglish, subjectId: SCIENCE })).toBe(false);
  });

  it("Mrs Rao's page about Aarav never lets go of Mrs Sharma's words about him", () => {
    const drafts: Drafts = new Map();
    keepDraft(drafts, tenDecember, "Aarav's tenses are getting better.", "Aarav still mixes up his tenses.");
    forgetClosed(drafts, RAO, AARAV, { subjects: [ENGLISH], remarks: [], at: AFTER_MEETING });
    expect(hasDraft(drafts, tenDecember)).toBe(true);
  });

  it("the address of her remark of 10 December, shared since, opens a fresh box, not the new box she has just saved (review of #1614)", () => {
    const justSaved = writerKey({ subject: ENGLISH }, { subjectId: ENGLISH, remarkId: null });
    const sharedSince = writerKey({ subject: ENGLISH, remark: "remark-10-dec" }, { subjectId: ENGLISH, remarkId: null });
    expect(sharedSince).not.toBe(justSaved);
    // While it is open, Change opens it as itself.
    expect(writerKey({ subject: ENGLISH, remark: "remark-10-dec" }, { subjectId: ENGLISH, remarkId: "remark-10-dec" })).not.toBe(justSaved);
  });

  it("the box for her remark about Aarav as a whole has an address of its own", () => {
    expect(boxHref("sunrise", { staffId: SHARMA, studentId: AARAV, subjectId: null, remarkId: "remark-12-dec" }, "/sunrise/remarks")).toBe(
      `/sunrise/remarks/children/${AARAV}?subject=whole&remark=remark-12-dec&back=%2Fsunrise%2Fremarks`,
    );
  });
});

/**
 * Issue #1647 (the third reading of #1614, 22 December 2026): a teacher's
 * unsaved change to a remark never disappears without a word, whether the
 * remarks were shared in the meantime, here or from another computer, or
 * she used the browser's Back button.
 */
describe("Mrs Sharma's unsaved words are never let go without a word (#1647)", () => {
  const twelfth: DraftBox = { ...tenDecember, remarkId: "remark-12-dec" };
  const seventeenth: DraftBox = { ...tenDecember, remarkId: "remark-17-dec" };
  const CHANGE = "Aarav's tenses are getting better.";

  it("her unsaved change to her remark of 10 December, shared at the meeting since, is shown to her with its words when Aarav's page opens", () => {
    const drafts: Drafts = new Map();
    const letGo: LetGo = new Map();
    keepDraft(drafts, tenDecember, CHANGE, "Aarav still mixes up his tenses.", BEFORE_MEETING);
    keepDraft(drafts, newEnglish, FOUR_LINES, "", BEFORE_MEETING);
    expect(forgetClosed(drafts, SHARMA, AARAV, { subjects: [null, ENGLISH], remarks: [], at: AFTER_MEETING }, letGo)).toBe(1);
    expect(hasDraft(drafts, tenDecember)).toBe(false);
    expect(letGoWords(letGo, SHARMA, AARAV).map((w) => w.words)).toEqual([CHANGE]);
    // Her new remark's words are still waiting in their box.
    expect(readDraft(drafts, newEnglish, "")).toBe(FOUR_LINES);
  });

  it("what she is shown stays until she presses Done, and Done leaves Diya's and Mrs Rao's alone", () => {
    const letGo: LetGo = new Map([
      ["a", { box: tenDecember, words: CHANGE }],
      ["b", { box: { ...tenDecember, studentId: DIYA }, words: "Diya leads her group well." }],
      ["c", { box: { ...tenDecember, staffId: RAO }, words: "Aarav sings in tune." }],
    ]);
    expect(letGoWords(letGo, SHARMA, AARAV)).toEqual([{ key: "a", words: CHANGE }]);
    clearLetGo(letGo, SHARMA, AARAV);
    expect(letGoWords(letGo, SHARMA, AARAV)).toEqual([]);
    expect(letGoWords(letGo, SHARMA, DIYA)).toHaveLength(1);
    expect(letGoWords(letGo, RAO, AARAV)).toHaveLength(1);
  });

  it("the Class teacher shares from another computer while she writes: Save on her new remark keeps her on Aarav's page to show her the change it could not keep, not back to the list", () => {
    const drafts: Drafts = new Map();
    const letGo: LetGo = new Map();
    keepDraft(drafts, tenDecember, CHANGE, "Aarav still mixes up his tenses.", BEFORE_MEETING);
    keepDraft(drafts, newEnglish, FOUR_LINES, "", BEFORE_MEETING);
    // Rahat answers the save with her remarks still open: 10 December's is gone, shared; the new one is there.
    expect(afterSave(drafts, letGo, newEnglish, [], { remarks: ["remark-new"], at: AFTER_MEETING })).toEqual({ to: "here" });
    expect(letGoWords(letGo, SHARMA, AARAV).map((w) => w.words)).toEqual([CHANGE]);
    expect(hasDraft(drafts, newEnglish)).toBe(false);
  });

  it("Save never leads to the remark shared from another computer: it goes to the remark of 12 December where her other change still waits", () => {
    const drafts: Drafts = new Map();
    const letGo: LetGo = new Map();
    keepDraft(drafts, tenDecember, CHANGE, "Aarav still mixes up his tenses.", BEFORE_MEETING);
    keepDraft(drafts, twelfth, "Aarav reads every evening now.", "Aarav reads at home.", BEFORE_MEETING);
    keepDraft(drafts, newEnglish, FOUR_LINES, "", BEFORE_MEETING);
    expect(afterSave(drafts, letGo, newEnglish, [], { remarks: ["remark-12-dec", "remark-new"], at: AFTER_MEETING })).toEqual({ to: "box", box: twelfth });
    expect(letGoWords(letGo, SHARMA, AARAV).map((w) => w.words)).toEqual([CHANGE]);
  });

  it("words she has already been shown do not hold Save: it goes back to the list", () => {
    const drafts: Drafts = new Map();
    const letGo: LetGo = new Map([[`${SHARMA}:${AARAV}:${ENGLISH}:remark-10-dec`, { box: tenDecember, words: CHANGE }]]);
    keepDraft(drafts, newEnglish, FOUR_LINES, "", AFTER_MEETING);
    expect(afterSave(drafts, letGo, newEnglish, [`${SHARMA}:${AARAV}:${ENGLISH}:remark-10-dec`], { remarks: ["remark-new"], at: AFTER_MEETING })).toEqual({ to: "list" });
  });

  it("when Rahat's answer about her open remarks can't be read, Save goes where Aarav's page already knew, back to the list", () => {
    const drafts: Drafts = new Map();
    const letGo: LetGo = new Map();
    keepDraft(drafts, newEnglish, FOUR_LINES, "", BEFORE_MEETING);
    expect(afterSave(drafts, letGo, newEnglish, [], null)).toEqual({ to: "list" });
  });

  it("the browser's Back button to Aarav's page as it was drawn before her remark of 17 December was written keeps her unsaved change to it; a page drawn after it was shared lets it go", () => {
    const drafts: Drafts = new Map();
    const letGo: LetGo = new Map();
    // She typed the change on a page drawn before the meeting, which listed 17 December's remark.
    keepDraft(drafts, seventeenth, "Aarav now finishes his reading log.", "Aarav keeps a reading log.", BEFORE_MEETING);
    // Back shows the page drawn that morning, before 17 December's remark was written.
    expect(forgetClosed(drafts, SHARMA, AARAV, { subjects: [null, ENGLISH], remarks: ["remark-10-dec"], at: MORNING }, letGo)).toBe(0);
    expect(hasDraft(drafts, seventeenth)).toBe(true);
    // A page drawn after the meeting no longer lists it: shared, so she is shown the words.
    expect(forgetClosed(drafts, SHARMA, AARAV, { subjects: [null, ENGLISH], remarks: [], at: AFTER_MEETING }, letGo)).toBe(1);
    expect(letGoWords(letGo, SHARMA, AARAV)).toHaveLength(1);
  });

  it("opening her change on that morning's page with Back does not make her words look older than they are", () => {
    const drafts: Drafts = new Map();
    keepDraft(drafts, seventeenth, "Aarav now finishes his reading log.", "Aarav keeps a reading log.", AFTER_MEETING);
    keepDraft(drafts, seventeenth, "Aarav now finishes his reading log!", "Aarav keeps a reading log.", MORNING);
    expect(forgetClosed(drafts, SHARMA, AARAV, { remarks: [], at: BEFORE_MEETING })).toBe(0);
    expect(hasDraft(drafts, seventeenth)).toBe(true);
  });

  it("Save's answer, which knows nothing of subjects, never lets go of her words for Science", () => {
    const drafts: Drafts = new Map();
    const letGo: LetGo = new Map();
    const science: DraftBox = { ...newEnglish, subjectId: SCIENCE };
    keepDraft(drafts, science, "Aarav asks good questions in the lab.", "", BEFORE_MEETING);
    keepDraft(drafts, newEnglish, FOUR_LINES, "", BEFORE_MEETING);
    expect(afterSave(drafts, letGo, newEnglish, [], { remarks: ["remark-new"], at: AFTER_MEETING })).toEqual({ to: "box", box: science });
    expect(letGoWords(letGo, SHARMA, AARAV)).toEqual([]);
  });
});

describe("Mrs Sharma's remark after Save or Delete has answered", () => {
  it("Delete on her remark of 10 December while she was changing it: her half-changed words are never shown as words not saved, even when Aarav's page is drawn again before Rahat answers", () => {
    const drafts: Drafts = new Map();
    const letGo: LetGo = new Map();
    keepDraft(drafts, tenDecember, "Aarav's tenses are getting bet", "Aarav still mixes up his tenses.", BEFORE_MEETING);
    setAsideForDelete(drafts, tenDecember);
    // The delete redraws Aarav's page, which no longer lists the remark of 10 December.
    expect(forgetClosed(drafts, SHARMA, AARAV, { subjects: [null, ENGLISH], remarks: [], at: AFTER_MEETING }, letGo)).toBe(0);
    expect(letGoWords(letGo, SHARMA, AARAV)).toEqual([]);
    expect(afterSave(drafts, letGo, tenDecember, [], { remarks: [], at: AFTER_MEETING })).toEqual({ to: "list" });
  });

  it("when Rahat refuses the delete, her half-changed words wait with the remark of 10 December again", () => {
    const drafts: Drafts = new Map();
    keepDraft(drafts, tenDecember, "Aarav's tenses are getting bet", "Aarav still mixes up his tenses.", BEFORE_MEETING);
    const putBack = setAsideForDelete(drafts, tenDecember);
    expect(hasDraft(drafts, tenDecember)).toBe(false);
    putBack();
    expect(readDraft(drafts, tenDecember, "Aarav still mixes up his tenses.")).toBe("Aarav's tenses are getting bet");
  });

  it("her remark is saved but the line drops before Rahat says which remarks are still open: the box goes by what Aarav's page knew instead of failing", async () => {
    await expect(
      stillOpenAfter(async () => {
        throw new Error("Failed to fetch");
      }),
    ).resolves.toBeNull();
    await expect(stillOpenAfter(async () => ({ ok: false as const }))).resolves.toBeNull();
    await expect(stillOpenAfter(async () => ({ ok: true as const, open: ["remark-new"], at: AFTER_MEETING }))).resolves.toEqual({ remarks: ["remark-new"], at: AFTER_MEETING });
  });
});

/** Issue #1637: saving a remark about one child went back to the list by a full page load, which emptied the words waiting about another. */
describe("Mrs Sharma's unsaved words about Aarav while she writes about Diya (#1637)", () => {
  const diyaEnglish: DraftBox = { ...newEnglish, studentId: DIYA };

  it("she leaves four unsaved lines about Aarav and saves a remark about Diya: Save goes back to the list inside the page, so the lines are still there when she opens Aarav again", () => {
    const drafts: Drafts = new Map();
    const letGo: LetGo = new Map();
    keepDraft(drafts, newEnglish, FOUR_LINES, "", BEFORE_MEETING);
    keepDraft(drafts, diyaEnglish, "Diya leads her group well.", "", BEFORE_MEETING);
    expect(afterSave(drafts, letGo, diyaEnglish, [], { remarks: ["remark-diya"], at: AFTER_MEETING })).toEqual({ to: "list" });
    expect(wordsWaiting(drafts, SHARMA)).toBe(true);
    expect(readDraft(drafts, newEnglish, "")).toBe(FOUR_LINES);
  });

  it("with none of her words waiting about any child, Save goes back to the list by a full page load as before; Mrs Rao's words left in the same tab never hold her to it", () => {
    const drafts: Drafts = new Map();
    const letGo: LetGo = new Map();
    keepDraft(drafts, { ...newEnglish, staffId: RAO }, FOUR_LINES, "", BEFORE_MEETING);
    keepDraft(drafts, diyaEnglish, "Diya leads her group well.", "", BEFORE_MEETING);
    expect(afterSave(drafts, letGo, diyaEnglish, [], { remarks: ["remark-diya"], at: AFTER_MEETING })).toEqual({ to: "list" });
    expect(wordsWaiting(drafts, SHARMA)).toBe(false);
    expect(wordsWaiting(drafts, RAO)).toBe(true);
    expect(wordsWaiting(null, SHARMA)).toBe(false);
  });
});

/** Issue #1638: the box brought her words back after a Save whose answer was lost, with a new save key, so saving again wrote the remark twice. */
describe("Mrs Sharma saves again after the answer to her Save was lost (#1638)", () => {
  it("the key of her new remark about Aarav's English waits with its words, so the box that brings them back sends the key the lost Save sent", () => {
    const drafts: Drafts = new Map();
    keepDraft(drafts, newEnglish, "Aarav reads aloud", "", BEFORE_MEETING, "key-1");
    keepDraft(drafts, newEnglish, FOUR_LINES, "", BEFORE_MEETING, "key-1");
    expect(keptKey(drafts, newEnglish)).toBe("key-1");
    expect(readDraft(drafts, newEnglish, "")).toBe(FOUR_LINES);
    // A later keep that names no key, as the box of a remark being changed does, leaves it as it was.
    keepDraft(drafts, newEnglish, `${FOUR_LINES}\nShe reads with him at home.`, "", AFTER_MEETING);
    expect(keptKey(drafts, newEnglish)).toBe("key-1");
  });

  it("the key goes with the words: once they are saved, or the box is left blank, the next new remark gets a key of its own", () => {
    const drafts: Drafts = new Map();
    keepDraft(drafts, newEnglish, FOUR_LINES, "", BEFORE_MEETING, "key-1");
    dropDraft(drafts, newEnglish);
    expect(keptKey(drafts, newEnglish)).toBeNull();
    keepDraft(drafts, newEnglish, FOUR_LINES, "", BEFORE_MEETING, "key-2");
    keepDraft(drafts, newEnglish, "", "", BEFORE_MEETING, "key-2");
    expect(keptKey(drafts, newEnglish)).toBeNull();
    // Diya's box, and Mrs Rao's for Aarav, never get it.
    keepDraft(drafts, newEnglish, FOUR_LINES, "", BEFORE_MEETING, "key-3");
    expect(keptKey(drafts, { ...newEnglish, studentId: DIYA })).toBeNull();
    expect(keptKey(drafts, { ...newEnglish, staffId: RAO })).toBeNull();
  });

  // Part 56's review of #1763: changed words were carried into the saved remark's box, so the box could write her old words
  // over the remark she had improved with Change since, or replace it with a different remark she had pasted in.
  it("Rahat had saved her first words as the remark of 17 December, and she has since pasted a different remark into the new box: it stays in the new box with a key of its own, so Save again keeps it as a second remark, and nothing goes into the remark of 17 December's box", () => {
    const drafts: Drafts = new Map();
    const seventeenthBox = { ...newEnglish, remarkId: "remark-17-dec" };
    const pasted = "Aarav asks good questions in the science corner.";
    keepDraft(drafts, newEnglish, pasted, "", AFTER_MEETING, "key-1");
    expect(keepAsNew(drafts, newEnglish, pasted, "remark-17-dec", () => "key-2")).toBe("key-2");
    expect(readDraft(drafts, newEnglish, "")).toBe(pasted);
    expect(keptKey(drafts, newEnglish)).toBe("key-2");
    expect(hasDraft(drafts, seventeenthBox)).toBe(false);
    expect(drafts.get(`${SHARMA}:${AARAV}:${ENGLISH}:new`)?.seen).toBe(AFTER_MEETING);
  });

  it("she improved the remark of 17 December with Change after the lost Save, and her first words still wait in the new box: they stay there with a key of their own, never as her last changes to that remark, and words waiting in its own box are left as they are", () => {
    const drafts: Drafts = new Map();
    const seventeenthBox = { ...newEnglish, remarkId: "remark-17-dec" };
    keepDraft(drafts, seventeenthBox, "Aarav reads aloud with care, and now with expression.", "Aarav reads aloud with care.", BEFORE_MEETING);
    keepDraft(drafts, newEnglish, "Aarav reads aloud", "", BEFORE_MEETING, "key-1");
    expect(keepAsNew(drafts, newEnglish, "Aarav reads aloud", "remark-17-dec", () => "key-2")).toBe("key-2");
    expect(readDraft(drafts, newEnglish, "")).toBe("Aarav reads aloud");
    expect(keptKey(drafts, newEnglish)).toBe("key-2");
    expect(readDraft(drafts, seventeenthBox, "Aarav reads aloud with care.")).toBe("Aarav reads aloud with care, and now with expression.");
    expect(keptKey(drafts, seventeenthBox)).toBeNull();
  });

  // Part 56's second reading of #1763: the words she had copied into the saved remark still waited in the new box, so Save led
  // her back to them and saving there wrote the remark twice.
  it("she copies the words Rahat said weren't saved into the remark of 17 December with Change and saves it: they leave the new box, because that remark now holds them, so Save goes back to the list rather than to words that would write it twice", () => {
    const drafts: Drafts = new Map();
    const letGo: LetGo = new Map();
    const seventeenthBox = { ...newEnglish, remarkId: "remark-17-dec" };
    keepDraft(drafts, newEnglish, "Aarav reads aloud with care.", "", BEFORE_MEETING, "key-1");
    keepAsNew(drafts, newEnglish, "Aarav reads aloud with care.", "remark-17-dec", () => "key-2");
    // The box keeps its words as it is drawn again with its new key.
    keepDraft(drafts, newEnglish, "Aarav reads aloud with care.", "", BEFORE_MEETING, "key-2");
    letGoCopied(drafts, seventeenthBox, "Aarav reads aloud. Aarav reads aloud with care.");
    expect(hasDraft(drafts, newEnglish)).toBe(false);
    expect(afterSave(drafts, letGo, seventeenthBox, [], { remarks: ["remark-17-dec"], at: AFTER_MEETING })).toEqual({ to: "list" });
  });

  it("words the saved remark doesn't hold whole stay in the new box, and so do words beside another remark, Mrs Rao's and Diya's", () => {
    const drafts: Drafts = new Map();
    const seventeenthBox = { ...newEnglish, remarkId: "remark-17-dec" };
    const raoNew = { ...newEnglish, staffId: RAO };
    const diyaNew = { ...newEnglish, studentId: DIYA };
    keepAsNew(drafts, newEnglish, "Aarav reads aloud with care.", "remark-17-dec", () => "key-2");
    keepAsNew(drafts, raoNew, "Aarav reads aloud with care.", "remark-17-dec", () => "key-3");
    keepAsNew(drafts, diyaNew, "Aarav reads aloud with care.", "remark-17-dec", () => "key-4");
    letGoCopied(drafts, seventeenthBox, "Aarav reads aloud with care and");
    expect(readDraft(drafts, newEnglish, "")).toBe("Aarav reads aloud with care.");
    letGoCopied(drafts, { ...seventeenthBox, remarkId: "remark-10-dec" }, "Aarav reads aloud with care.");
    expect(readDraft(drafts, newEnglish, "")).toBe("Aarav reads aloud with care.");
    // Words she simply left in the new box, with no answer from Rahat about a remark, stay whatever it holds.
    keepDraft(drafts, { ...newEnglish, subjectId: SCIENCE }, "Aarav reads aloud with care.", "", BEFORE_MEETING, "key-5");
    letGoCopied(drafts, { ...seventeenthBox, subjectId: SCIENCE }, "Aarav reads aloud with care.");
    expect(hasDraft(drafts, { ...newEnglish, subjectId: SCIENCE })).toBe(true);
    letGoCopied(drafts, seventeenthBox, "Aarav reads aloud with care.");
    expect(hasDraft(drafts, newEnglish)).toBe(false);
    expect(hasDraft(drafts, raoNew)).toBe(true);
    expect(hasDraft(drafts, diyaNew)).toBe(true);
  });

  it("she cuts her words from the new box and pastes them back: the box keeps the key the lost Save sent, so Rahat finds that remark rather than writing it twice", () => {
    const drafts: Drafts = new Map();
    keepDraft(drafts, newEnglish, FOUR_LINES, "", BEFORE_MEETING, "key-1");
    // Cut: a blank box keeps nothing in the page's memory, but the open box still holds its key and sends it with the words pasted back.
    keepDraft(drafts, newEnglish, "", "", BEFORE_MEETING, "key-1");
    expect(hasDraft(drafts, newEnglish)).toBe(false);
    keepDraft(drafts, newEnglish, FOUR_LINES, "", BEFORE_MEETING, "key-1");
    expect(keptKey(drafts, newEnglish)).toBe("key-1");
  });
});
