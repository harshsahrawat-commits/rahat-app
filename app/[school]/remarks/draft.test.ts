import { describe, expect, it } from "vitest";
import { boxHref, dropDraft, hasDraft, keepDraft, readDraft, waitingBox, type DraftBox, type Drafts } from "./draft";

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

  it("the box for her remark about Aarav as a whole has an address of its own", () => {
    expect(boxHref("sunrise", { staffId: SHARMA, studentId: AARAV, subjectId: null, remarkId: "remark-12-dec" }, "/sunrise/remarks")).toBe(
      `/sunrise/remarks/children/${AARAV}?subject=whole&remark=remark-12-dec&back=%2Fsunrise%2Fremarks`,
    );
  });
});
