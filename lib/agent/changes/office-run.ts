/**
 * The server's half of the office's cards (./office.ts holds the pure half):
 * each carried out by the application's or the child's record's own action,
 * under the person's own sign-in in the school of the address, so the
 * database decides exactly as for the page (only whoever holds "admit
 * children" decides, the admin among them since #1025).
 *
 * - A move goes through decideApplication(), from the status the card was
 *   proposed at, so an application someone moved since is refused, not moved
 *   twice. Undo, where the card offers it, takes the office's own step back,
 *   from the status Rahat left it at; an application moved again since is
 *   left as it is. The history keeps both steps.
 * - A test result goes through saveTestResult(); Undo puts back the result
 *   that stood, unless it was changed since.
 * - An acceptance goes through acceptApplication(), from the status the card
 *   was proposed at, with the children the person said this one is not: it
 *   admits the child, gives the family's sign-in with a welcome email and
 *   tells the Class teacher. Undo takes the admission back as entered in
 *   error through enterAdmissionInError() (#575), as "Admitted by mistake?"
 *   on the child's record does: the emails that went stay sent, which the
 *   card says. A child who has left or moved Section since is left as they
 *   are; one a register or a mark holds is refused in the action's words.
 * - A sign-in goes through changeParentSignIn(), which emails the parent: it
 *   cannot be called back, so Undo answers that it can't, and points to the
 *   child's record.
 *
 * The actions are handed in, so the tests run without a database.
 */

import type { decideApplication, saveTestResult } from "@/app/actions/admission-decisions";
import type { acceptApplication } from "@/app/actions/accept-application";
import type { enterAdmissionInError } from "@/app/actions/entered-in-error";
import type { changeParentSignIn } from "@/app/actions/parent-sign-in";
import { ERROR_COPY } from "@/app/[school]/students/[studentId]/copy";
import { applicationCopy } from "@/app/[school]/admissions/[applicationId]/copy";
import { STATUSES, type Status } from "@/lib/admissions/applications";
import { readData } from "@/lib/supabase/read-guard";
import { DEFAULT_TERMS } from "@/lib/terms";
import type { ServerSupabase } from "../tools/context";
import type { ChangeRuntime } from "./carry-out";
import { ACCEPT_WORDS, Acceptance, acceptSummary, ApplicationMove, moveSummary, moveUndoes, ParentSignIn, signInSummary, TestResult, testResultSummary } from "./office";

export type OfficeActions = {
  accept: typeof acceptApplication;
  takeBack: typeof enterAdmissionInError;
  decide: typeof decideApplication;
  saveTestResult: typeof saveTestResult;
  changeSignIn: typeof changeParentSignIn;
  /** An application's test result as it is now; undefined when the application is gone. */
  testResult(db: ServerSupabase, applicationId: string): Promise<string | null | undefined>;
};

// The actions are loaded when a card is carried out: giving a sign-in uses the
// secret key, in a server-only module that the tests of every other card never
// load.
const REAL: OfficeActions = {
  accept: async (...args) => (await import("@/app/actions/accept-application")).acceptApplication(...args),
  takeBack: async (...args) => (await import("@/app/actions/entered-in-error")).enterAdmissionInError(...args),
  decide: async (...args) => (await import("@/app/actions/admission-decisions")).decideApplication(...args),
  saveTestResult: async (...args) => (await import("@/app/actions/admission-decisions")).saveTestResult(...args),
  changeSignIn: async (...args) => (await import("@/app/actions/parent-sign-in")).changeParentSignIn(...args),
  async testResult(db, applicationId) {
    const row = readData(await db.from("admission_applications").select("test_result").eq("id", applicationId).maybeSingle());
    return row ? row.test_result : undefined;
  },
};

/** The action's word for an application someone moved since: the card's undo leaves it as it is. */
const MOVED = applicationCopy(DEFAULT_TERMS).errors.moved;
/** The action's words for a child who has left, was taken back already, or has moved Section since: the accept card's undo leaves them as they are. */
const CHILD_CHANGED: readonly string[] = [ERROR_COPY.errors.notAdmitted, ERROR_COPY.errors.hasHistory];

export const OFFICE_WORDS = {
  refused: (why: string) => `Rahat couldn't do it: ${why}`,
  noUndo: "This can't be undone from here: the family was emailed. Open the application to take the next step.",
  noSignInUndo: "A sign-in that was given can't be called back: the welcome email went. To take it away, use the child's record.",
  lost: "Rahat can't find what it changed.",
  /** The note the admission keeps when the card's Undo took it back. */
  undoNote: "Undone in the Rahat bar",
  sameChild: (names: string) => `Another child with the same name and date of birth is on the register (${names}). Ask Rahat again, so it can check with you first.`,
} as const;

const str = (v: unknown) => (typeof v === "string" ? v : null);
const isStatus = (v: string | null): v is Status => v !== null && (STATUSES as readonly string[]).includes(v);

export function moveRuntime(actions: OfficeActions = REAL): ChangeRuntime {
  return {
    async carryOut(final, ctx) {
      const parsed = ApplicationMove.safeParse(final);
      if (!parsed.success) return { ok: false, reason: "not_valid", words: "That is not a step the office takes from there." };
      const m = parsed.data;
      const done = await actions.decide(ctx.slug, m.applicationId, m.from, m.to, m.note ?? "");
      if (!done.ok) return { ok: false, reason: "refused", words: OFFICE_WORDS.refused(done.error) };
      return {
        ok: true,
        summary: moveSummary(m, done),
        before: { status: m.from },
        after: { applicationId: m.applicationId, status: m.to, emailedTo: done.emailedTo, emailFailed: done.emailFailed },
        undoWith: { applicationId: m.applicationId, from: m.to, to: m.from },
      };
    },

    async undo(change, ctx) {
      const applicationId = str(change.undoWith?.applicationId);
      const from = str(change.undoWith?.from);
      const to = str(change.undoWith?.to);
      if (!applicationId || !isStatus(from) || !isStatus(to)) return { ok: false, words: OFFICE_WORDS.lost };
      // A card that cannot be undone never reaches here (card-decide.ts); this is the second check.
      if (!moveUndoes(to, from)) return { ok: false, words: OFFICE_WORDS.noUndo };
      const back = await actions.decide(ctx.slug, applicationId, from, to, "");
      if (back.ok) return { ok: true, outcome: "undone" };
      // Moved on since: left as it is.
      if (back.error === MOVED) return { ok: true, outcome: "changed_since" };
      return { ok: false, words: back.error };
    },
  };
}

export function testResultRuntime(actions: OfficeActions = REAL): ChangeRuntime {
  return {
    async carryOut(final, ctx) {
      const parsed = TestResult.safeParse(final);
      if (!parsed.success) return { ok: false, reason: "not_valid", words: "The test result was not right." };
      const t = parsed.data;
      const done = await actions.saveTestResult(ctx.slug, t.applicationId, t.result ?? "");
      if (!done.ok) return { ok: false, reason: "refused", words: OFFICE_WORDS.refused(done.error) };
      return {
        ok: true,
        summary: testResultSummary(t),
        before: { testResult: t.before },
        after: { applicationId: t.applicationId, testResult: t.result },
        undoWith: { applicationId: t.applicationId, testResult: t.before },
      };
    },

    async undo(change, ctx) {
      const applicationId = str(change.undoWith?.applicationId);
      if (!applicationId || !change.after) return { ok: false, words: OFFICE_WORDS.lost };
      const now = await actions.testResult(ctx.db, applicationId);
      // Gone, or changed since: left as it is.
      if (now === undefined || (now ?? null) !== (str(change.after.testResult) ?? null)) return { ok: true, outcome: "changed_since" };
      const back = await actions.saveTestResult(ctx.slug, applicationId, str(change.undoWith?.testResult) ?? "");
      return back.ok ? { ok: true, outcome: "undone" } : { ok: false, words: back.error };
    },
  };
}

export function signInRuntime(actions: OfficeActions = REAL): ChangeRuntime {
  return {
    async carryOut(final, ctx) {
      const parsed = ParentSignIn.safeParse(final);
      if (!parsed.success) return { ok: false, reason: "not_valid", words: "That email address doesn't look right." };
      const p = parsed.data;
      const done = await actions.changeSignIn(ctx.slug, { studentId: p.studentId, guardianId: p.guardianId, email: p.email });
      if (!done.ok) return { ok: false, reason: "refused", words: OFFICE_WORDS.refused(done.error) };
      return {
        ok: true,
        summary: signInSummary(p, done),
        before: { signsInWith: p.signsInWith, movesFrom: p.movesFrom },
        after: { guardianId: p.guardianId, email: done.email, emailed: done.emailed, movedFrom: done.movedFrom },
        undoWith: { guardianId: p.guardianId },
      };
    },

    async undo() {
      return { ok: false, words: OFFICE_WORDS.noSignInUndo };
    },
  };
}

export function acceptRuntime(actions: OfficeActions = REAL): ChangeRuntime {
  return {
    async carryOut(final, ctx) {
      const parsed = Acceptance.safeParse(final);
      if (!parsed.success) return { ok: false, reason: "not_valid", words: "The child's details or the Section were not right." };
      const a = parsed.data;
      const done = await actions.accept(ctx.slug, a.applicationId, {
        from: a.from,
        fullName: a.fullName,
        dateOfBirth: a.dateOfBirth,
        admissionNo: a.admissionNo,
        classLevelId: a.classLevelId,
        sectionId: a.sectionId,
        rollNo: a.rollNo ?? "",
        admittedOn: a.admittedOn,
        links: a.links.map((l) => ({ personId: l.personId, guardianId: l.guardianId })),
        differentFrom: a.differentFrom.map((c) => c.id),
      });
      if (!done.ok) {
        if (done.sameChildren && done.sameChildren.length > 0) return { ok: false, reason: "same_child", words: OFFICE_WORDS.sameChild(done.sameChildren.map((c) => c.name).join(", ")) };
        return { ok: false, reason: "refused", words: OFFICE_WORDS.refused(done.error) };
      }
      return {
        ok: true,
        summary: acceptSummary(a, done.signIn, done.teacher),
        before: { status: a.from },
        after: { applicationId: a.applicationId, studentId: done.id, sectionId: a.sectionId, admissionNo: a.admissionNo },
        undoWith: { studentId: done.id },
      };
    },

    async undo(change, ctx) {
      const studentId = str(change.undoWith?.studentId);
      if (!studentId) return { ok: false, words: OFFICE_WORDS.lost };
      const back = await actions.takeBack(ctx.slug, { studentId, note: OFFICE_WORDS.undoNote });
      // What became of the Class teacher's correction is said at this tap; null: the child was in no Section.
      if (back.ok) return { ok: true, outcome: "undone", ...(back.teacher ? { words: ACCEPT_WORDS.corrected[back.teacher] } : {}) };
      return CHILD_CHANGED.includes(back.error) ? { ok: true, outcome: "changed_since" } : { ok: false, words: back.error };
    },
  };
}
