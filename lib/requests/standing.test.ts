import { describe, expect, it } from "vitest";
import { keptLine, standingAudience, standingUntil, standingWords, type StandingMessage } from "./standing";

/**
 * Which typed answer Rahat keeps for other parents, for whom and until when,
 * and the line its author reads (R13). Writing the row is
 * lib/requests/standing-keep.test.ts's.
 */

const Q: StandingMessage = { id: "q", side: "asker", body: " Which chapters are in Friday's Hindi test? ", choice: null, drafted: false, sentAt: "2026-11-10T04:00:00Z" };
const A: StandingMessage = { id: "a", side: "recipient", body: "Chapters 4 to 7.", choice: null, drafted: false, sentAt: "2026-11-10T05:00:00Z" };
const family = { askerKind: "family", kind: "question" };

describe("whom a kept answer is for", () => {
  it("is the Section the question reached its Class teacher through, or the group it reached its subject teacher through", () => {
    expect(standingAudience({ kind: "staff", via: "class_teacher", viaSectionId: "sec", viaGroupId: null })).toEqual({ audience: "section", sectionId: "sec" });
    expect(standingAudience({ kind: "staff", via: "subject_teacher", viaSectionId: null, viaGroupId: "grp" })).toEqual({ audience: "group", groupId: "grp" });
  });

  it("is nobody for a question to one named person, the office or a family, or when the Section or group is gone", () => {
    expect(standingAudience({ kind: "staff", via: "person", viaSectionId: null, viaGroupId: null })).toBeNull();
    expect(standingAudience({ kind: "office", via: "office", viaSectionId: null, viaGroupId: null })).toBeNull();
    expect(standingAudience({ kind: "family", via: "family", viaSectionId: null, viaGroupId: null })).toBeNull();
    expect(standingAudience({ kind: "staff", via: "class_teacher", viaSectionId: null, viaGroupId: null })).toBeNull();
  });
});

describe("which answer is kept", () => {
  it("keeps the first typed answer to a family's question, with the parent's question, both trimmed", () => {
    expect(standingWords(family, [Q, A], "a")).toEqual({ question: "Which chapters are in Friday's Hindi test?", answer: "Chapters 4 to 7.", answeredAt: A.sentAt });
  });

  it("passes over Rahat's own lines, so a question moved to the new Class teacher and answered by her is kept", () => {
    const moved: StandingMessage = { id: "m", side: "rahat", body: "Moved to Neha Gupta.", choice: null, drafted: false, sentAt: "2026-11-10T04:30:00Z" };
    expect(standingWords(family, [Q, moved, A], "a")?.answer).toBe("Chapters 4 to 7.");
  });

  it("keeps no button, no draft of Rahat's, no follow-up and no other message than the one just written", () => {
    expect(standingWords(family, [Q, { ...A, choice: "yes" }], "a")).toBeNull();
    expect(standingWords(family, [Q, { ...A, drafted: true }], "a")).toBeNull();
    const again: StandingMessage = { ...Q, id: "q2", body: "And the syllabus?" };
    expect(standingWords(family, [Q, A, again, { ...A, id: "a2" }], "a2")).toBeNull();
    expect(standingWords(family, [Q, A], "q")).toBeNull();
  });

  it("keeps nothing from a member of staff's question or from something to do", () => {
    expect(standingWords({ askerKind: "staff", kind: "question" }, [Q, A], "a")).toBeNull();
    expect(standingWords({ askerKind: "family", kind: "task" }, [Q, A], "a")).toBeNull();
  });
});

describe("until when", () => {
  it("is the school's hours after the answer, and nothing when the school keeps none", () => {
    expect(standingUntil("2026-11-10T05:00:00Z", 36)).toBe("2026-11-11T17:00:00.000Z");
    expect(standingUntil("2026-11-10T05:00:00Z", 0)).toBeNull();
  });
});

describe("the line under the author's answer", () => {
  const kept = { messageId: "a", untilAt: "2026-11-11T17:00:00.000Z", reuseCount: 0, notWhatAskedCount: 0 };
  const before = new Date("2026-11-10T06:00:00Z").getTime();
  const after = new Date("2026-11-12T06:00:00Z").getTime();

  it("tells them while it's kept that other parents may get it with their name, and until when", () => {
    expect(keptLine(kept, "the parents of 4-A", before)).toMatch(
      /^Rahat may give this answer, with your name, to the parents of 4-A who ask the same, until .+ at 10:30 pm\.$/,
    );
  });

  it("counts how often it was given again and how often a parent said it wasn't what they asked", () => {
    const line = keptLine({ ...kept, reuseCount: 2, notWhatAskedCount: 1 }, "the parents of Hindi 4-A", after);
    expect(line).toMatch(/^Rahat gave this answer, with your name, to the parents of Hindi 4-A who asked the same, until .+\. Given again to 2 parents\. 1 said it wasn't what they asked, and asked you\.$/);
    expect(keptLine({ ...kept, reuseCount: 1 }, "the parents of 4-A", before)).toMatch(/Given again to 1 parent\.$/);
  });
});
