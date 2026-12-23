// What a notice carries for a family, child by child (family-items.ts): the
// document, the signature asked and how far it is, the file asked; and where
// a family's signature stands.

import { describe, expect, it } from "vitest";
import { familyCarries, signState, type FamilyNoticeItemRow } from "./family-items";

const NOTICE = "dddddddd-0000-4000-8000-0000000000e1";

const row = (over: Partial<FamilyNoticeItemRow> = {}): FamilyNoticeItemRow => ({
  notice_id: NOTICE,
  school_id: "s",
  student_id: "aarav",
  title: "Trip",
  due_on: "2026-11-18",
  withdrawn: false,
  issue_id: "i1",
  issue_number: "DEV/CR/2026-27/0007",
  issue_title: "Trip consent",
  issue_path: "secret/path.pdf",
  families_sign: 2,
  copy_id: null,
  signatures_done: 0,
  copy_path: "secret/copy.pdf",
  copy_completed_at: null,
  asks_file: null,
  file_given_at: null,
  done_at: null,
  paper_at: null,
  paper_answer: null,
  ...over,
});

describe("familyCarries", () => {
  it("names the document, the signature and the file for each child of this notice, and never where a file is kept", () => {
    const carries = familyCarries(
      [row(), row({ student_id: "riya", families_sign: null, issue_id: null, issue_number: null, issue_title: null, asks_file: "A photo of the Aadhaar card" }), row({ notice_id: "other" })],
      NOTICE.toUpperCase(),
    );
    expect(carries).toEqual([
      {
        studentId: "aarav",
        document: { issueId: "i1", number: "DEV/CR/2026-27/0007", title: "Trip consent" },
        sign: { needed: 2, done: 0, copyId: null, completedAt: null, paper: null },
        asksFile: null,
        fileGivenAt: null,
      },
      { studentId: "riya", document: null, sign: null, asksFile: "A photo of the Aadhaar card", fileGivenAt: null },
    ]);
    expect(JSON.stringify(carries)).not.toContain("secret");
  });
});

describe("signState", () => {
  const sign = (done: number, completedAt: string | null = null) => ({ sign: { needed: 2 as const, done, copyId: "c", completedAt, paper: null } });
  it("is open, finishing, complete or closed", () => {
    expect(signState(sign(1), false)).toBe("open");
    expect(signState(sign(2), false)).toBe("finishing");
    expect(signState(sign(2, "2026-11-12T05:00:00Z"), true)).toBe("complete");
    expect(signState(sign(0), true)).toBe("closed");
    expect(signState({ sign: null }, false)).toBeNull();
  });

  it("on a notice its sender closed after its deadline, a family still short of a signature is closed, and one whose signatures are all in still gets its copy finished (should-have a46)", () => {
    expect(signState(sign(1), false, true)).toBe("closed");
    expect(signState(sign(0), false, true)).toBe("closed");
    expect(signState(sign(2), false, true)).toBe("finishing");
    expect(signState(sign(2, "2026-12-16T05:00:00Z"), false, true)).toBe("complete");
    // Withdrawn wins: a withdrawn notice takes nothing, even a finished signature.
    expect(signState(sign(2), true, true)).toBe("closed");
  });
});

describe("a form the family signed on paper (a80)", () => {
  it("carries the slip the school recorded, when and with which answer", () => {
    const [carry] = familyCarries([row({ paper_at: "2026-12-22T06:00:00Z", paper_answer: "no_consent" })], NOTICE);
    expect(carry!.sign).toEqual({ needed: 2, done: 0, copyId: null, completedAt: null, paper: { at: "2026-12-22T06:00:00Z", answer: "no_consent" } });
  });

  it("is signed on paper, even with a copy begun on Rahat or the notice withdrawn since, so the family is asked to sign nothing", () => {
    const paper = { at: "2026-12-22T06:00:00Z", answer: "consent" };
    expect(signState({ sign: { needed: 2, done: 1, copyId: "c", completedAt: null, paper } }, false)).toBe("paper");
    expect(signState({ sign: { needed: 1, done: 0, copyId: null, completedAt: null, paper } }, true)).toBe("paper");
    // Pooja gave the one signature on Rahat, Rahat failed to finish her copy, and the school then
    // recorded her slip signed in ink (record_signed_on_paper() refuses only a finished copy):
    // her notice says signed on paper, never Finish, which the database would refuse.
    expect(signState({ sign: { needed: 1, done: 1, copyId: "c", completedAt: null, paper } }, false)).toBe("paper");
    expect(signState({ sign: { needed: 1, done: 1, copyId: "c", completedAt: null, paper } }, false, true)).toBe("paper");
  });
});
