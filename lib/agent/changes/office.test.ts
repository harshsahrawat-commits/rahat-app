import { describe, expect, it, vi } from "vitest";
import { applicationCopy } from "@/app/[school]/admissions/[applicationId]/copy";
import { DEFAULT_TERMS } from "@/lib/terms";
import { changeRuntime } from "./carry-out";
import { changeSpec, draftFrom, editedVersion, fieldsOf } from "./index";
import type { EnteredInErrorResult } from "@/app/actions/entered-in-error";
import { ERROR_COPY } from "@/app/[school]/students/[studentId]/copy";
import type { TeacherTold } from "@/lib/admissions/teacher-told";
import { ACCEPT_WORDS, acceptChange, acceptSummary, moveChange, moveSummary, moveUndoes, signInChange, signInSummary, testResultChange } from "./office";
import { acceptRuntime, moveRuntime, OFFICE_WORDS, signInRuntime, testResultRuntime, type OfficeActions } from "./office-run";

const uid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const CTX = { slug: "dev-school", db: {} as never, cardId: uid(900) };

const WHICH = { applicationId: uid(102), reference: "ADM-5EED-0002", child: "Vihaan Mehta", className: "Class IV", session: "2026-27" };
const MOVE = { ...WHICH, from: "waiting_list" as const, to: "under_review" as const, note: null };
const RESULT = { ...WHICH, applicationId: uid(104), child: "Kabir Rao", className: "Class IX", before: null, result: "Passed, 72%" };
const SEC_8A = uid(81);
const SEC_8B = uid(82);
const ACCEPT = {
  applicationId: uid(101),
  reference: "ADM-5EED-0001",
  from: "submitted" as const,
  fullName: "Anaya Kapoor",
  dateOfBirth: "2013-04-11",
  classLevelId: uid(8),
  className: "Class VIII",
  session: "2026-27",
  sectionId: SEC_8A,
  sections: [
    { id: SEC_8A, label: "8-A", seats: "31 of 35" },
    { id: SEC_8B, label: "8-B", seats: "34 of 35" },
  ],
  admissionNo: "2026/015",
  rollNo: "32",
  admittedOn: "2026-11-05",
  links: [],
  differentFrom: [],
  signIn: { name: "Ritika Kapoor", email: "ritika.kapoor@example.test", joins: false },
};
const SIGN_IN = { studentId: uid(1), child: "Aarav Test", guardianId: uid(201), parent: "Neha Test", relation: "mother", email: "neha@example.test", signsInWith: null, movesFrom: ["Vikram Test"] };

function actions(over: Partial<OfficeActions> = {}) {
  return {
    accept: vi.fn(async () => ({
      ok: true as const,
      id: uid(500),
      signIn: { ok: true as const, kind: "created" as const, email: "ritika.kapoor@example.test", emailed: true },
      teacher: "sent" as TeacherTold | null,
    })),
    takeBack: vi.fn(async (): Promise<EnteredInErrorResult> => ({ ok: true, applicationId: uid(101), teacher: "sent" })),
    decide: vi.fn(async () => ({ ok: true as const, emailedTo: null, emailFailed: false })),
    saveTestResult: vi.fn(async () => ({ ok: true as const, emailedTo: null, emailFailed: false })),
    changeSignIn: vi.fn(async () => ({ ok: true as const, kind: "created" as const, email: "neha@example.test", emailed: true, movedFrom: ["Vikram Test"] })),
    testResult: vi.fn(async () => "Passed, 72%" as string | null | undefined),
    ...over,
  } satisfies OfficeActions;
}

describe("the office's cards", () => {
  it("are the changes Rahat knows, each with its own server half", () => {
    expect(changeSpec("move_application")).toBe(moveChange);
    expect(changeSpec("record_test_result")).toBe(testResultChange);
    expect(changeSpec("give_parent_sign_in")).toBe(signInChange);
    expect(changeSpec("accept_application")).toBe(acceptChange);
    for (const tool of ["move_application", "record_test_result", "give_parent_sign_in", "accept_application"]) expect(changeRuntime(tool), tool).not.toBeNull();
  });

  it("read which application, the step, and what the family is told", () => {
    expect(moveChange.lines(MOVE)).toEqual(["Vihaan Mehta, Class IV, 2026-27 (ADM-5EED-0002)", "From Waiting list to Under review"]);
    expect(moveChange.lines({ ...MOVE, from: "submitted", to: "declined", note: "No seats left." })).toEqual([
      "Vihaan Mehta, Class IV, 2026-27 (ADM-5EED-0002)",
      "From New to Declined",
      "Note for the family: No seats left.",
      "The family gets a plain email at once saying the school can't offer a place, with the note if there is one.",
    ]);
    expect(moveChange.lines({ ...MOVE, to: "offered" })[2]).toMatch(/^The family gets an email at once that a seat has opened/);
    expect(testResultChange.lines({ ...RESULT, before: "Absent" })).toEqual(["Kabir Rao, Class IX, 2026-27 (ADM-5EED-0002)", "Test result: Passed, 72%", "It was: Absent"]);
    expect(testResultChange.lines({ ...RESULT, result: null })[1]).toBe("Clears the test result");
    expect(signInChange.lines(SIGN_IN)).toEqual([
      "Neha Test (mother), parent of Aarav Test",
      "Gets a Rahat sign-in for neha@example.test",
      "Vikram Test will no longer sign in for Aarav Test: one parent signs in for a child",
      "A welcome email goes to that address at once.",
    ]);
    expect(signInChange.lines({ ...SIGN_IN, signsInWith: "neha.old@example.test", movesFrom: [] })[1]).toBe("Signs in with neha@example.test from now on, in place of neha.old@example.test");
  });

  it("open Edit on the note, the result or the email, and check the edit as the server does", () => {
    expect(fieldsOf(moveChange, MOVE).map((f) => [f.key, f.label])).toEqual([["note", "Note"]]);
    expect(fieldsOf(moveChange, { ...MOVE, from: "submitted", to: "declined" }).map((f) => f.label)).toEqual(["Family note"]);
    expect(editedVersion(moveChange, MOVE, { note: "Family called" })).toEqual({ ...MOVE, note: "Family called" });
    expect(editedVersion(moveChange, MOVE, { note: "" })).toEqual(MOVE);
    expect(editedVersion(moveChange, MOVE, { note: "x".repeat(501) })).toBeNull();
    expect(moveChange.schema.safeParse({ ...MOVE, from: "submitted", to: "offered" }).success).toBe(false);
    expect(draftFrom(testResultChange, RESULT)).toEqual({ result: "Passed, 72%" });
    expect(editedVersion(testResultChange, RESULT, { result: "" })).toEqual({ ...RESULT, result: null });
    expect(editedVersion(signInChange, SIGN_IN, { email: " Neha.M@Example.test " })).toEqual({ ...SIGN_IN, email: "neha.m@example.test" });
    expect(editedVersion(signInChange, SIGN_IN, { email: "neha at example" })).toBeNull();
  });

  it("undo a move only where the office's steps lead straight back and nobody was emailed", () => {
    expect(moveUndoes("waiting_list", "under_review")).toBe(true);
    expect(moveUndoes("under_review", "waiting_list")).toBe(true);
    expect(moveUndoes("withdrawn", "under_review")).toBe(true);
    expect(moveUndoes("submitted", "under_review")).toBe(false);
    expect(moveUndoes("submitted", "declined")).toBe(false);
    expect(moveUndoes("waiting_list", "offered")).toBe(false);
    expect(moveUndoes("offered", "waiting_list")).toBe(false);
    expect(moveUndoes("declined", "under_review")).toBe(false);
  });

  it("keep a line for What Rahat did for you, with whether the email went", () => {
    expect(moveSummary(MOVE, { emailedTo: null, emailFailed: false })).toBe("Moved Vihaan Mehta's application to Under review");
    expect(moveSummary({ ...MOVE, from: "submitted", to: "declined" }, { emailedTo: "karan@example.test", emailFailed: false })).toBe("Declined Vihaan Mehta's application, and emailed karan@example.test");
    expect(moveSummary({ ...MOVE, to: "offered" }, { emailedTo: null, emailFailed: true })).toBe("Offered Vihaan Mehta a seat, but the email couldn't be sent: tell the family yourself");
    expect(signInSummary(SIGN_IN, { email: "neha@example.test", emailed: true, movedFrom: ["Vikram Test"] })).toBe("Gave Neha Test the sign-in for Aarav Test with neha@example.test, moved from Vikram Test, and emailed them");
  });
});

describe("carrying out a move", () => {
  it("moves it from the step the card was proposed at, by the page's own action, and keeps the way back", async () => {
    const a = actions();
    const done = await moveRuntime(a).carryOut(MOVE, CTX);
    expect(a.decide).toHaveBeenCalledWith("dev-school", uid(102), "waiting_list", "under_review", "");
    expect(done).toMatchObject({ ok: true, summary: "Moved Vihaan Mehta's application to Under review", undoWith: { applicationId: uid(102), from: "under_review", to: "waiting_list" } });
  });

  it("passes on the page's refusal", async () => {
    const words = applicationCopy(DEFAULT_TERMS).errors;
    const done = await moveRuntime(actions({ decide: vi.fn(async () => ({ ok: false as const, error: words.moved })) })).carryOut(MOVE, CTX);
    expect(done).toEqual({ ok: false, reason: "refused", words: OFFICE_WORDS.refused(words.moved) });
  });

  it("undoes it by the step back, and leaves an application moved since as it is", async () => {
    const a = actions();
    const undoWith = { applicationId: uid(102), from: "under_review", to: "waiting_list" };
    expect(await moveRuntime(a).undo({ after: null, undoWith }, CTX)).toEqual({ ok: true, outcome: "undone" });
    expect(a.decide).toHaveBeenCalledWith("dev-school", uid(102), "under_review", "waiting_list", "");
    const moved = actions({ decide: vi.fn(async () => ({ ok: false as const, error: applicationCopy(DEFAULT_TERMS).errors.moved })) });
    expect(await moveRuntime(moved).undo({ after: null, undoWith }, CTX)).toEqual({ ok: true, outcome: "changed_since" });
    const declined = actions();
    expect(await moveRuntime(declined).undo({ after: null, undoWith: { applicationId: uid(102), from: "declined", to: "submitted" } }, CTX)).toEqual({ ok: false, words: OFFICE_WORDS.noUndo });
    expect(declined.decide).not.toHaveBeenCalled();
  });
});

describe("carrying out a test result", () => {
  it("records it, and undo puts back what stood unless it was changed since", async () => {
    const a = actions();
    const done = await testResultRuntime(a).carryOut({ ...RESULT, before: "Absent" }, CTX);
    expect(a.saveTestResult).toHaveBeenCalledWith("dev-school", uid(104), "Passed, 72%");
    if (!done.ok) throw new Error("not done");
    expect(await testResultRuntime(a).undo({ after: done.after, undoWith: done.undoWith }, CTX)).toEqual({ ok: true, outcome: "undone" });
    expect(a.saveTestResult).toHaveBeenLastCalledWith("dev-school", uid(104), "Absent");
    const changed = actions({ testResult: vi.fn(async () => "Failed") });
    expect(await testResultRuntime(changed).undo({ after: done.after, undoWith: done.undoWith }, CTX)).toEqual({ ok: true, outcome: "changed_since" });
    expect(changed.saveTestResult).not.toHaveBeenCalled();
  });
});

describe("carrying out a sign-in", () => {
  it("gives it by the child's record's action, and cannot be undone", async () => {
    const a = actions();
    const done = await signInRuntime(a).carryOut(SIGN_IN, CTX);
    expect(a.changeSignIn).toHaveBeenCalledWith("dev-school", { studentId: uid(1), guardianId: uid(201), email: "neha@example.test" });
    expect(done).toMatchObject({ ok: true, summary: "Gave Neha Test the sign-in for Aarav Test with neha@example.test, moved from Vikram Test, and emailed them" });
    expect(await signInRuntime(a).undo({ after: null, undoWith: null }, CTX)).toEqual({ ok: false, words: OFFICE_WORDS.noSignInUndo });
  });
});

describe("the accept card", () => {
  it("says nothing of a family's email when the family chose none for a sign-in (#907)", () => {
    const none = { ...ACCEPT, signIn: null };
    expect(acceptChange.lines(none).at(-1)).toBe(ACCEPT_WORDS.undoNoEmail);
    expect(acceptChange.lines({ ...none, sectionId: null, rollNo: null }).at(-1)).toBe(ACCEPT_WORDS.undoNotPlacedNoEmail);
    expect(ACCEPT_WORDS.undoNoEmail).not.toContain("family's email");
    expect(ACCEPT_WORDS.undoNotPlacedNoEmail).not.toContain("family's email");
  });

  it("reads the child, the Section, the numbers, the family and who is told", () => {
    expect(acceptChange.lines(ACCEPT)).toEqual([
      "Anaya Kapoor, born 11 Apr 2013, into Class VIII, 8-A, 2026-27 (ADM-5EED-0001)",
      "Admission number 2026/015, roll number 32, admitted on Thursday, 5 November 2026",
      "Ritika Kapoor gets a Rahat sign-in for ritika.kapoor@example.test, with a welcome email at once",
      "8-A's Class teacher is told of the new child.",
      ACCEPT_WORDS.undo,
    ]);
    expect(
      acceptChange.lines({
        ...ACCEPT,
        sectionId: null,
        rollNo: null,
        links: [{ personId: uid(301), guardianId: uid(302), name: "Pooja Parent Test" }],
        differentFrom: [{ id: uid(303), name: "Anaya Kapoor", place: "8-B" }],
        signIn: { name: "Pooja Parent Test", email: "parent@dev-school.test", joins: true },
      }),
    ).toEqual([
      "Anaya Kapoor, born 11 Apr 2013, into Class VIII, not placed in a Section yet, 2026-27 (ADM-5EED-0001)",
      "Admission number 2026/015, admitted on Thursday, 5 November 2026",
      "Pooja Parent Test: the record the school already has is used, so this parent isn't recorded twice",
      "Not the same child as Anaya Kapoor (8-B), as you said",
      "Pooja Parent Test already signs in to Rahat: Anaya Kapoor joins that sign-in, and an email goes to them at once",
      // In no Section there is no Class teacher to write to, so the card promises no correction.
      ACCEPT_WORDS.undoNotPlaced,
    ]);
  });

  it("opens Edit on the name, the numbers, the Section and the day, and checks the edit as the server does", () => {
    expect(fieldsOf(acceptChange, ACCEPT).map((f) => f.key)).toEqual(["fullName", "admissionNo", "sectionId", "rollNo", "admittedOn"]);
    expect(fieldsOf(acceptChange, ACCEPT)[2]!.options).toEqual([
      { value: SEC_8A, label: "8-A · 31 of 35" },
      { value: SEC_8B, label: "8-B · 34 of 35" },
      { value: "", label: "Not placed yet" },
    ]);
    const draft = draftFrom(acceptChange, ACCEPT);
    expect(editedVersion(acceptChange, ACCEPT, { ...draft, sectionId: SEC_8B, rollNo: "35" })).toEqual({ ...ACCEPT, sectionId: SEC_8B, rollNo: "35" });
    expect(editedVersion(acceptChange, ACCEPT, { ...draft, sectionId: "", rollNo: "" })).toEqual({ ...ACCEPT, sectionId: null, rollNo: null });
    // A roll number with no Section, a Section of another Class, or no admission number is refused.
    expect(editedVersion(acceptChange, ACCEPT, { ...draft, sectionId: "" })).toBeNull();
    expect(editedVersion(acceptChange, ACCEPT, { ...draft, sectionId: uid(99) })).toBeNull();
    expect(editedVersion(acceptChange, ACCEPT, { ...draft, admissionNo: "" })).toBeNull();
  });

  it("is carried out by the accept page's action, and Undo takes the admission back as entered in error (#575)", async () => {
    const a = actions();
    const done = await acceptRuntime(a).carryOut(ACCEPT, CTX);
    expect(a.accept).toHaveBeenCalledWith("dev-school", uid(101), {
      from: "submitted",
      fullName: "Anaya Kapoor",
      dateOfBirth: "2013-04-11",
      admissionNo: "2026/015",
      classLevelId: uid(8),
      sectionId: SEC_8A,
      rollNo: "32",
      admittedOn: "2026-11-05",
      links: [],
      differentFrom: [],
    });
    expect(done).toMatchObject({ ok: true, summary: "Admitted Anaya Kapoor into 8-A, admission number 2026/015, and emailed ritika.kapoor@example.test the sign-in" });
    // Undo goes through the child's record's own action, with a note that says where it came from.
    expect(done).toMatchObject({ undoWith: { studentId: uid(500) } });
    expect(await acceptRuntime(a).undo({ after: null, undoWith: { studentId: uid(500) } }, CTX)).toEqual({
      ok: true,
      outcome: "undone",
      words: ACCEPT_WORDS.corrected.sent,
    });
    expect(a.takeBack).toHaveBeenCalledWith("dev-school", { studentId: uid(500), note: OFFICE_WORDS.undoNote });
    // A change Rahat can't find is not guessed at.
    expect(await acceptRuntime(a).undo({ after: null, undoWith: null }, CTX)).toEqual({ ok: false, words: OFFICE_WORDS.lost });
    expect(a.takeBack).toHaveBeenCalledTimes(1);
  });

  it("leaves a child who has left, was taken back or has moved Section since as they are, and says why a register or a mark stops Undo", async () => {
    const w = ERROR_COPY.errors;
    const undo = (error: string) =>
      acceptRuntime(actions({ takeBack: vi.fn(async (): Promise<EnteredInErrorResult> => ({ ok: false, error })) })).undo({ after: null, undoWith: { studentId: uid(500) } }, CTX);
    expect(await undo(w.notAdmitted)).toEqual({ ok: true, outcome: "changed_since" });
    expect(await undo(w.hasHistory)).toEqual({ ok: true, outcome: "changed_since" });
    for (const words of [w.hasAttendance, w.hasMarks, w.tooLate, w.notAllowed, w.tryAgain]) {
      expect(await undo(words)).toEqual({ ok: false, words });
    }
  });

  it("says before the tap what Undo does and that the emails can't be called back, and after it that the admission was taken back", () => {
    expect(acceptChange.lines(ACCEPT).at(-1)).toBe(ACCEPT_WORDS.undo);
    expect(acceptChange.undone).toBe(ACCEPT_WORDS.undone);
    expect(ACCEPT_WORDS.undo).toContain("entered in error");
    expect(ACCEPT_WORDS.undo).toContain("Class teacher a short correction");
    expect(ACCEPT_WORDS.undoNotPlaced).not.toContain("Class teacher");
    expect(ACCEPT_WORDS.undone).toContain("can't be called back");
    // What the card keeps for good claims no email: whether the correction went is known only at the tap.
    expect(ACCEPT_WORDS.undone).not.toContain("Class teacher");
  });

  it("says at the Undo tap what became of the Class teacher's correction, and nothing of one for a child in no Section", async () => {
    const undo = (teacher: TeacherTold | null) =>
      acceptRuntime(actions({ takeBack: vi.fn(async (): Promise<EnteredInErrorResult> => ({ ok: true, applicationId: uid(101), teacher })) })).undo(
        { after: null, undoWith: { studentId: uid(500) } },
        CTX,
      );
    expect(await undo("sent")).toEqual({ ok: true, outcome: "undone", words: "The Class teacher was emailed a short correction." });
    expect(await undo("no_class_teacher")).toEqual({
      ok: true,
      outcome: "undone",
      words: "The Section has no Class teacher at work yet, so nobody was emailed a correction.",
    });
    // The email could not go: the card says so, where it used to say Rahat emails the Class teacher.
    expect(await undo("not_sent")).toEqual({ ok: true, outcome: "undone", words: "Couldn't email the Class teacher a correction. Tell them another way." });
    expect(await undo(null)).toEqual({ ok: true, outcome: "undone" });
  });

  it("says when another child with the same name has come onto the register since, and when the sign-in failed", async () => {
    const same = actions({ accept: vi.fn(async () => ({ ok: false as const, error: "Is this the same child?", sameChildren: [{ id: uid(303), name: "Anaya Kapoor", admissionNo: "2025/2", place: "8-B", leftOn: null }] })) });
    expect(await acceptRuntime(same).carryOut(ACCEPT, CTX)).toEqual({ ok: false, reason: "same_child", words: OFFICE_WORDS.sameChild("Anaya Kapoor") });
    expect(acceptSummary(ACCEPT, { ok: false, error: "Sign-ins can't be given just now. Try again later." })).toBe(
      "Admitted Anaya Kapoor into 8-A, admission number 2026/015; the parent's sign-in couldn't be given: Sign-ins can't be given just now. Try again later.",
    );
  });

  it("says when the Class teacher couldn't be emailed about the child, so the office tells them another way (#324)", () => {
    const signedIn = { ok: true as const, kind: "created" as const, email: "ritika.kapoor@example.test", emailed: true };
    expect(acceptSummary(ACCEPT, signedIn, "not_sent")).toBe(
      "Admitted Anaya Kapoor into 8-A, admission number 2026/015, and emailed ritika.kapoor@example.test the sign-in; the Class teacher couldn't be emailed: tell them another way",
    );
    expect(acceptSummary(ACCEPT, signedIn, "sent")).toBe("Admitted Anaya Kapoor into 8-A, admission number 2026/015, and emailed ritika.kapoor@example.test the sign-in");
  });
});
