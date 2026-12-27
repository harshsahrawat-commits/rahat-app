/**
 * The server's half of each change Rahat can propose (./index.ts holds the
 * pure half the card draws from): carrying out exactly the version the
 * person approved, and undoing it. Each calls the same server action the
 * screen calls, under the person's own sign-in in the school of the
 * address, so the database decides exactly as it does for the screen
 * (docs/ai-execution-rules.md, "Give agents documented tools"); Rahat holds
 * no authority of its own.
 *
 * A carried-out change answers its line for "What Rahat did for you", the
 * record's state before and after, and how to undo it, which the change
 * step keeps (`rahat_steps`). Undo first looks at the record as it is now:
 * if the person, or a colleague, changed it since Rahat did, it is left as
 * it is and the person is told so.
 *
 * The actions are handed in, so the tests run without a database. The
 * register's half is in ./register-run.ts, the mark sheet's in ./marks-run.ts,
 * a notice's in ./notices-run.ts, the office's in ./office-run.ts, its
 * entry-level cards' in ./entry-level-run.ts, School set-up's in
 * ./setup-run.ts, ./setup-lists-run.ts and ./setup-staff-run.ts, a kept
 * skill's in ./skills-run.ts, a scheduled task's in ./scheduled-run.ts, a
 * reminder's in ./reminders-run.ts, a meeting's in ./meetings-run.ts, a
 * document Rahat makes or changes in ./documents-run.ts, a message or a
 * reply in ./requests-run.ts, "I can't come" in ./cover-run.ts, and
 * "Arrange cover" in ./arrange-cover-run.ts.
 */

import { forgetMemoryEntry, saveMemoryEntry } from "@/app/actions/memory";
import { readData } from "@/lib/supabase/read-guard";
import type { ServerSupabase } from "../tools/context";
import { clubChildrenRuntimes } from "./club-children-run";
import { DIARY_TOOL, DiaryEntry, diarySummary } from "./diary";
import { ANSWER_TOOL, BUILD_LIST_TOOL, CHECK_CLAIMS_TOOL, DECIDE_CLAIM_TOOL, END_OFFER_TOOL } from "./entry-level";
import { answerRuntime, buildListRuntime, checkClaimsRuntime, decideClaimRuntime, endOfferRuntime } from "./entry-level-run";
import { MARKS_TOOL } from "./marks";
import { marksRuntime } from "./marks-run";
import { NOTICE_TOOL } from "./notices";
import { noticeRuntime } from "./notices-run";
import { ACCEPT_TOOL, MOVE_TOOL, SIGN_IN_TOOL, TEST_RESULT_TOOL } from "./office";
import { acceptRuntime, moveRuntime, signInRuntime, testResultRuntime } from "./office-run";
import { REGISTER_TOOL } from "./register";
import { registerRuntime } from "./register-run";
import { setupListRuntimes } from "./setup-lists-run";
import { setupKindRuntimes } from "./setup-kinds-run";
import { setupCalendarRuntimes } from "./setup-calendar-run";
import { setupClubRuntimes } from "./setup-clubs-run";
import { setupDepartmentRuntimes } from "./setup-departments-run";
import { setupSettingsRuntimes } from "./setup-settings-run";
import { setupDutyRuntimes } from "./setup-responsibilities-run";
import { setupTeachingRuntimes } from "./setup-teaching-run";
import { setupRuntimes } from "./setup-run";
import { setupStaffRuntimes } from "./setup-staff-run";
import { ANSWER_SKILL_TOOL, CHANGE_SKILL_TOOL, KEEP_SKILL_TOOL, STOP_SKILL_TOOL, USE_VERSION_TOOL } from "./skills";
import { answerSkillRuntime, changeSkillRuntime, keepSkillRuntime, stopSkillRuntime, goBackRuntime } from "./skills-run";
import { scheduledRuntimes } from "./scheduled-run";
import { SET_REMINDER_TOOL } from "./reminders";
import { reminderRuntime } from "./reminders-run";
import { meetingRuntimes } from "./meetings-run";
import { CREATE_FILE_TOOL, EDIT_TEXT_TOOL } from "./documents";
import { createFileRuntime, editTextRuntime } from "./documents-run";
import { CHANGE_LAYOUT_TOOL } from "./layouts";
import { changeLayoutRuntime } from "./layouts-run";
import { ADD_CHART_TOOL, EDIT_CELLS_TOOL } from "./sheets";
import { addChartRuntime, editCellsRuntime } from "./sheets-run";
import { EDIT_SLIDES_TOOL } from "./slides";
import { editSlidesRuntime } from "./slides-run";
import { MESSAGE_TOOL, REPLY_TOOL } from "./requests";
import { messageRuntime, replyRuntime } from "./requests-run";
import { TELL_PARENT_TOOL } from "./tell-parent";
import { tellParentRuntime } from "./tell-parent-run";
import { TELL_PARENTS_PATTERN_TOOL } from "./tell-parents-pattern";
import { tellParentsPatternRuntime } from "./tell-parents-pattern-run";
import { REPORT_ABSENCE_TOOL } from "./cover";
import { reportAbsenceRuntime } from "./cover-run";
import { ARRANGE_COVER_TOOL } from "./arrange-cover";
import { arrangeCoverRuntime } from "./arrange-cover-run";
import { APPLY_LEAVE_TOOL } from "./leave";
import { applyLeaveRuntime } from "./leave-run";

export type ChangeContext = {
  /** The school in the address, for the screen's own action. */
  slug: string;
  /** The person's own sign-in. */
  db: ServerSupabase;
  /** The card being carried out: its id keys the write, so a repeated Approve writes once. */
  cardId: string;
};

export type JsonObject = Record<string, unknown>;

export type Carried =
  | {
      ok: true;
      summary: string;
      before: JsonObject | null;
      after: JsonObject;
      undoWith: JsonObject;
      /**
       * What the model is told of it when it was carried out at once
       * (CardProposal.setAtOnce), beside "it is done": a new document's id
       * and name, so Rahat can name it and read it next (../socket.ts).
       */
      told?: JsonObject;
      /** A button under Rahat's answer to what was made, when carried out at once ("Open PTM circular"). */
      link?: { href: string; title: string };
    }
  /** `reason` is a short code for the card's record; `words` what the person reads. */
  | { ok: false; reason: string; words: string };

/**
 * `words`, when an undo did something beside putting the record back whose
 * outcome the person needs to know at once (a correction email that went, or
 * could not go, #575): said under the card for this tap only. What the card
 * says for good is the change's own `undone` words.
 */
export type Undone = { ok: true; outcome: "undone" | "changed_since"; words?: string } | { ok: false; words: string };

export type ChangeRuntime = {
  carryOut(final: JsonObject, ctx: ChangeContext): Promise<Carried>;
  undo(change: { after: JsonObject | null; undoWith: JsonObject | null }, ctx: ChangeContext): Promise<Undone>;
};

export type DiaryActions = {
  save: typeof saveMemoryEntry;
  forget: typeof forgetMemoryEntry;
  /** The entry as it is now, or null when it is gone. */
  read(db: ServerSupabase, entryId: string): Promise<{ body: string; due_on: string | null; done_at: string | null; replaced_at: string | null; until_on: string | null } | null>;
};

const REAL_DIARY: DiaryActions = {
  save: saveMemoryEntry,
  forget: forgetMemoryEntry,
  read: async (db, entryId) =>
    readData(await db.from("personal_memory").select("body, due_on, done_at, replaced_at, until_on").eq("id", entryId).maybeSingle()),
};

const str = (v: unknown) => (typeof v === "string" ? v : null);

export function diaryRuntime(actions: DiaryActions = REAL_DIARY): ChangeRuntime {
  return {
    async carryOut(final, ctx) {
      const entry = DiaryEntry.safeParse(final);
      if (!entry.success) return { ok: false, reason: "not_valid", words: "The words or the day were not right." };
      const { words, dueOn } = entry.data;
      const studentId = entry.data.studentId ?? null;
      const kind = dueOn ? "commitment" : "note";
      const saved = await actions.save(ctx.slug, {
        key: ctx.cardId,
        entryId: null,
        kind,
        body: words,
        aboutOn: null,
        dueOn,
        studentId,
        sectionId: null,
        applicationId: null,
        staffId: null,
        sourcePlace: "Ask Rahat",
      });
      if (!saved.ok) return { ok: false, reason: "refused", words: saved.error };
      return {
        ok: true,
        summary: diarySummary(entry.data),
        before: null,
        after: { entryId: saved.id, kind, words, dueOn, studentId },
        undoWith: { forget: saved.id },
      };
    },

    async undo(change, ctx) {
      const entryId = str(change.undoWith?.forget);
      if (!entryId || !change.after) return { ok: false, words: "Rahat can't find what it wrote." };
      const now = await actions.read(ctx.db, entryId);
      // Gone already, corrected, closed, ticked done or changed: left as it is.
      if (
        !now ||
        now.replaced_at !== null ||
        now.until_on !== null ||
        now.done_at !== null ||
        now.body !== str(change.after.words) ||
        (now.due_on ?? null) !== (str(change.after.dueOn) ?? null)
      ) {
        return { ok: true, outcome: "changed_since" };
      }
      const gone = await actions.forget(ctx.slug, entryId);
      return gone.ok ? { ok: true, outcome: "undone" } : { ok: false, words: gone.error };
    },
  };
}

/** Each change's server half, by the name its card keeps. */
export function changeRuntime(tool: string): ChangeRuntime | null {
  if (tool === DIARY_TOOL) return diaryRuntime();
  if (tool === REGISTER_TOOL) return registerRuntime();
  if (tool === MARKS_TOOL) return marksRuntime();
  if (tool === NOTICE_TOOL) return noticeRuntime();
  if (tool === MOVE_TOOL) return moveRuntime();
  if (tool === TEST_RESULT_TOOL) return testResultRuntime();
  if (tool === SIGN_IN_TOOL) return signInRuntime();
  if (tool === ACCEPT_TOOL) return acceptRuntime();
  if (tool === CHECK_CLAIMS_TOOL) return checkClaimsRuntime();
  if (tool === DECIDE_CLAIM_TOOL) return decideClaimRuntime();
  if (tool === BUILD_LIST_TOOL) return buildListRuntime();
  if (tool === END_OFFER_TOOL) return endOfferRuntime();
  if (tool === ANSWER_TOOL) return answerRuntime();
  if (tool === KEEP_SKILL_TOOL) return keepSkillRuntime();
  if (tool === CHANGE_SKILL_TOOL) return changeSkillRuntime();
  if (tool === USE_VERSION_TOOL) return goBackRuntime();
  if (tool === STOP_SKILL_TOOL) return stopSkillRuntime();
  if (tool === ANSWER_SKILL_TOOL) return answerSkillRuntime();
  if (tool === SET_REMINDER_TOOL) return reminderRuntime();
  if (tool === CREATE_FILE_TOOL) return createFileRuntime();
  if (tool === EDIT_TEXT_TOOL) return editTextRuntime();
  if (tool === EDIT_CELLS_TOOL) return editCellsRuntime();
  if (tool === ADD_CHART_TOOL) return addChartRuntime();
  if (tool === EDIT_SLIDES_TOOL) return editSlidesRuntime();
  if (tool === CHANGE_LAYOUT_TOOL) return changeLayoutRuntime();
  if (tool === MESSAGE_TOOL) return messageRuntime();
  if (tool === REPLY_TOOL) return replyRuntime();
  if (tool === TELL_PARENT_TOOL) return tellParentRuntime();
  if (tool === TELL_PARENTS_PATTERN_TOOL) return tellParentsPatternRuntime();
  if (tool === REPORT_ABSENCE_TOOL) return reportAbsenceRuntime();
  if (tool === ARRANGE_COVER_TOOL) return arrangeCoverRuntime();
  if (tool === APPLY_LEAVE_TOOL) return applyLeaveRuntime();
  return setupRuntimes()[tool] ?? setupListRuntimes()[tool] ?? setupStaffRuntimes()[tool] ?? setupTeachingRuntimes()[tool] ?? setupDutyRuntimes()[tool] ?? setupKindRuntimes()[tool] ?? setupSettingsRuntimes()[tool] ?? setupCalendarRuntimes()[tool] ?? setupDepartmentRuntimes()[tool] ?? setupClubRuntimes()[tool] ?? clubChildrenRuntimes()[tool] ?? scheduledRuntimes()[tool] ?? meetingRuntimes()[tool] ?? null;
}
