import { describe, expect, it } from "vitest";
import { boxHref, dropDraft, forgetClosed, hasDraft, keepDraft, readDraft, waitingBox, writerKey, type DraftBox, type Drafts } from "./draft";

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
    forgetClosed(drafts, SHARMA, AARAV, { subjects: [null, ENGLISH], remarks: [] });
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
    forgetClosed(drafts, SHARMA, AARAV, { subjects: [null, ENGLISH], remarks: ["remark-10-dec"] });
    expect(hasDraft(drafts, tenDecember)).toBe(true);
    expect(hasDraft(drafts, { ...newEnglish, subjectId: SCIENCE })).toBe(false);
  });

  it("Mrs Rao's page about Aarav never lets go of Mrs Sharma's words about him", () => {
    const drafts: Drafts = new Map();
    keepDraft(drafts, tenDecember, "Aarav's tenses are getting better.", "Aarav still mixes up his tenses.");
    forgetClosed(drafts, RAO, AARAV, { subjects: [ENGLISH], remarks: [] });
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
