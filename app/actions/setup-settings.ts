"use server";

/**
 * School set-up: the school's settings (docs/school-architecture.md, part 10,
 * "Settings"). The admin chooses the school's word for Class (Class, Grade or
 * Standard), its word for Section (Section or Division), its pass mark, and
 * Messages' two settings (capability 3, R14): whom parents may start a message
 * to, and how many hours a teacher's typed answer may be given again to the
 * other parents of that Section or subject.
 *
 * Every value is checked against lib/settings/registry.ts first, then written
 * as one row of school_settings per setting (upserted on school and key), as
 * the admin: row-level security admits only the admin, and the table's CHECK
 * refuses a value outside the registry's (migration 20260922180000). A
 * setting with no row reads as its default; the pass mark has none, so
 * removing it removes the row, and an empty box for the standing-answer hours
 * removes its row too, so the school is back on Rahat's 36.
 *
 * Changing the word for Class can also rename the Classes named with the old
 * word ("Class IV" to "Grade IV"). Clashes are found before anything is
 * written, the Classes are renamed before the word is saved, and if any write
 * fails the renames already made are put back, so a save never leaves a
 * school half renamed.
 *
 * How many school days late work waits at each step before it moves up the
 * line is one more (docs/communication.md, "Late work moves up the line"): an
 * empty box is Rahat's 1, and removes the row.
 *
 * The cover suggestions (docs/timetable.md, "The Substitution page") are three more:
 * the most covers Rahat suggests for one teacher in a day (an empty box is
 * Rahat's 2, and removes the row), whether it suggests the principal, and
 * whom it puts first among the free.
 *
 * Private visits to the medical room (Harsh, 22 December 2026) are one more:
 * from which age a child may keep a visit from the family. An empty box
 * removes the row, and the family is told of every visit.
 * The times families come to a parent-teacher meeting by roll number (audit
 * F-286) are one more, saved as one row of three numbers; all three boxes
 * empty removes it, so families are given no time.
 *
 * The school's details (its name, board and UDISE code) are not settings:
 * they are columns of the school's own row in `schools`, written as the admin
 * (the row's update policy admits the admin, migration 20260627120001:148).
 */

import { revalidatePath } from "next/cache";
import { gateAdmin } from "@/app/[school]/admin/action-gate";
import { ADMIN_COPY } from "@/app/[school]/admin/copy";
import { settingsCopy, type SettingsCopy } from "@/app/[school]/admin/settings/copy";
import { checkSchoolDetails, type DetailsCheck, type DetailsInput } from "@/app/[school]/admin/settings/details";
import { classRenames, renameProblem, type ClassRename } from "@/app/[school]/admin/settings/rename";
import { lastRollWithTime } from "@/lib/calendar/ptm-times";
import { recordEvent } from "@/lib/events";
import type { AdminActor } from "@/lib/school/admin-action";
import { setupErrorKind } from "@/lib/school/setup-errors";
import type { SetupResult } from "@/lib/school/setup-result";
import { readSchoolSettings } from "@/lib/settings/read";
import {
  DEFAULT_SETTINGS,
  EARLY_COLLECTION,
  parsePtmTimesInput,
  parseSettingInput,
  type ClassWord,
  type EarlyCollection,
  type PtmTimes,
  type SchoolSettings,
  type SettingInput,
  type SettingKey,
  LONG_LEAVE_PLAN_DAYS_RANGE,
} from "@/lib/settings/registry";
import { DEFAULT_TERMS, termsFor } from "@/lib/terms";
import { coverCopy } from "@/app/[school]/cover/copy";
import { leaveSetupCopy } from "@/app/[school]/admin/leave/copy";
import { FIELD_LIMITS } from "@/lib/text-input";

type Refusal = Extract<SetupResult, { ok: false }>;

/** What saveClassWord returns: SetupResult, plus how many Classes it renamed. */
export type ClassWordResult = { ok: true; id?: string; renamed: number } | Refusal;

type DbError = { code?: string; message?: string; hint?: string };

const copy = settingsCopy(DEFAULT_TERMS);
const timetableCover = coverCopy(DEFAULT_TERMS).rules;
const leaveWords = leaveSetupCopy(DEFAULT_TERMS).year;

function failed(where: string, error: unknown): Refusal {
  console.error(`[setup-settings] ${where} failed:`, error);
  return { ok: false, error: ADMIN_COPY.refusals.tryAgain };
}

const notAdmin: Refusal = { ok: false, error: ADMIN_COPY.refusals.notAdmin };

/** The registry's reason for refusing a value, in words, against the field. */
function inputRefusal(reason: Extract<SettingInput, { ok: false }>["reason"], key?: SettingKey): Refusal {
  const own =
    key === "standing_answer_hours"
      ? copy.standingAnswers.errors
      : key === "late_work_step_days"
        ? copy.lateWork.errors
        : key === "private_visits_from_age"
          ? copy.privateVisits.errors
          : copy.errors;
  const error = reason === "not_an_option" ? copy.errors.notAnOption : reason === "not_a_whole_number" ? own.notWholeNumber : own.outOfRange;
  return { ok: false, error, field: "value" };
}

/** The database's refusal of a setting, in words. A CHECK refusal means a value outside the registry. */
function settingRefusal(error: DbError, key: SettingKey): Refusal {
  switch (setupErrorKind(error)) {
    case "invalid":
      return {
        ok: false,
        error:
          key === "pass_mark_percent"
            ? copy.errors.outOfRange
            : key === "standing_answer_hours"
              ? copy.standingAnswers.errors.outOfRange
              : key === "late_work_step_days"
                ? copy.lateWork.errors.outOfRange
                : key === "private_visits_from_age"
                ? copy.privateVisits.errors.outOfRange
                : key === "cover_max_a_day"
                ? timetableCover.maxADayWrong
                : copy.errors.notAnOption,
        field: "value",
      };
    case "not_admin":
      return notAdmin;
    default:
      return failed(`${key} write`, error);
  }
}

/** Saves one setting's value as the admin. Returns the setting's row id. */
async function writeSetting(
  actor: AdminActor,
  key: SettingKey,
  value: string | number | PtmTimes,
): Promise<{ ok: true; id: string } | Refusal> {
  const { data, error } = await actor.supabase
    .from("school_settings")
    .upsert({ school_id: actor.schoolId, key, value }, { onConflict: "school_id,key" })
    .select("id");
  if (error) return settingRefusal(error, key);
  const id = data?.[0]?.id;
  // An upsert the policies refuse raises an error, so no row back is a fault.
  if (!id) return failed(`${key} write`, "no row returned");
  return { ok: true, id };
}

async function recordSetting(
  actor: AdminActor,
  id: string | null,
  action: "school_setting.updated" | "school_setting.removed",
  key: SettingKey,
  value: string | number | PtmTimes | null,
) {
  await recordEvent(actor.supabase, {
    schoolId: actor.schoolId,
    actorId: actor.staffId,
    entityType: "school_setting",
    entityId: id,
    action,
    payload: { key, value },
  });
}

// ─── the word for Class, and renaming the Classes ─────────────────────────────

/**
 * Puts back renames already made, newest first, each only if the Class still
 * has the name it was given. Best effort: a failure is logged, as nothing more
 * can be done from here.
 */
async function undoRenames(actor: AdminActor, done: readonly ClassRename[]) {
  for (const r of [...done].reverse()) {
    const { error } = await actor.supabase
      .from("class_levels")
      .update({ name: r.from })
      .eq("id", r.id)
      .eq("school_id", actor.schoolId)
      .eq("name", r.to);
    if (error) console.error("[setup-settings] could not put back a Class's name:", r, error);
  }
}

/**
 * Renames the Classes one by one. Each update also requires the Class to still
 * have its old name, so one renamed or removed a moment ago is left alone and
 * not counted. On a failure, the renames already made are put back.
 */
async function renameAll(
  actor: AdminActor,
  renames: readonly ClassRename[],
): Promise<{ ok: true; done: ClassRename[] } | { ok: false; error: DbError; at: ClassRename }> {
  const done: ClassRename[] = [];
  for (const r of renames) {
    const { data, error } = await actor.supabase
      .from("class_levels")
      .update({ name: r.to })
      .eq("id", r.id)
      .eq("school_id", actor.schoolId)
      .eq("name", r.from)
      .select("id");
    if (error) {
      await undoRenames(actor, done);
      return { ok: false, error, at: r };
    }
    if (data && data.length > 0) done.push(r);
  }
  return { ok: true, done };
}

function renameRefusal(error: DbError, at: ClassRename, words: SettingsCopy): Refusal {
  switch (setupErrorKind(error)) {
    // Another Class took the new name after saveClassWord checked for clashes.
    case "duplicate":
      return { ok: false, error: words.classWord.errors.taken(at) };
    case "invalid":
      return { ok: false, error: words.classWord.errors.tooLong(at) };
    case "not_admin":
      return notAdmin;
    default:
      return failed("class rename", error);
  }
}

/**
 * Saves the school's word for Class. With `renameClasses`, also renames every
 * Class whose name is exactly the old word and the rest ("Class IV" becomes
 * "Grade IV"), and reports how many it renamed.
 */
export async function saveClassWord(
  slug: string,
  word: string,
  options: { renameClasses: boolean },
): Promise<ClassWordResult> {
  const parsed = parseSettingInput("term_for_class", String(word ?? ""));
  if (!parsed.ok) return inputRefusal(parsed.reason);
  const next = parsed.value as ClassWord;
  const gate = await gateAdmin(slug);
  if (!gate.ok) return gate;
  const { actor } = gate;

  // The old word: which Classes to rename, and the words for a refusal.
  let current: SchoolSettings;
  try {
    current = await readSchoolSettings(actor.supabase, actor.schoolId);
  } catch (error) {
    return failed("settings read", error);
  }
  const words = settingsCopy(termsFor(current));

  let renames: ClassRename[] = [];
  if (options?.renameClasses === true && current.termForClass !== next) {
    const classes = await actor.supabase
      .from("class_levels")
      .select("id, name")
      .eq("school_id", actor.schoolId)
      .order("sort_order");
    if (classes.error) return failed("class read", classes.error);
    const all = classes.data ?? [];
    renames = classRenames(all, current.termForClass, next);
    const problem = renameProblem(all, renames, FIELD_LIMITS.classLevelName);
    if (problem) {
      return {
        ok: false,
        error:
          problem.kind === "taken"
            ? words.classWord.errors.taken(problem.rename)
            : words.classWord.errors.tooLong(problem.rename),
      };
    }
  }

  const renamed = await renameAll(actor, renames);
  if (!renamed.ok) return renameRefusal(renamed.error, renamed.at, words);

  const saved = await writeSetting(actor, "term_for_class", next);
  if (!saved.ok) {
    await undoRenames(actor, renamed.done);
    return saved;
  }

  for (const r of renamed.done) {
    await recordEvent(actor.supabase, {
      schoolId: actor.schoolId,
      actorId: actor.staffId,
      entityType: "class_level",
      entityId: r.id,
      action: "class_level.updated",
      payload: { name: r.to, previous_name: r.from },
    });
  }
  await recordSetting(actor, saved.id, "school_setting.updated", "term_for_class", next);
  revalidatePath("/[school]", "layout");
  return { ok: true, id: saved.id, renamed: renamed.done.length };
}

// ─── the word for Section ─────────────────────────────────────────────────────

/** Saves the school's word for Section. Section labels (IV-A) do not change. */
export async function saveSectionWord(slug: string, word: string): Promise<SetupResult> {
  const parsed = parseSettingInput("term_for_section", String(word ?? ""));
  if (!parsed.ok) return inputRefusal(parsed.reason);
  const value = parsed.value as string;
  const gate = await gateAdmin(slug);
  if (!gate.ok) return gate;
  const { actor } = gate;

  const saved = await writeSetting(actor, "term_for_section", value);
  if (!saved.ok) return saved;

  await recordSetting(actor, saved.id, "school_setting.updated", "term_for_section", value);
  revalidatePath("/[school]", "layout");
  return { ok: true, id: saved.id };
}

// ─── the pass mark ────────────────────────────────────────────────────────────

/**
 * Removes a setting's row: no pass mark, or the standing-answer hours back to
 * Rahat's default. Already having none is not a refusal: the school ends up as
 * the admin asked, and the page redraws to show it.
 */
async function clearSetting(
  actor: AdminActor,
  key:
    | "pass_mark_percent"
    | "standing_answer_hours"
    | "cover_max_a_day"
    | "late_work_step_days"
    | "staff_notice_days"
    | "family_notice_days"
    | "leaver_access_days"
    | "family_leaver_access_days"
    | "long_leave_plan_days"
    | "early_collection"
    | "private_visits_from_age"
    | "ptm_times",
): Promise<SetupResult> {
  const { data, error } = await actor.supabase
    .from("school_settings")
    .delete()
    .eq("school_id", actor.schoolId)
    .eq("key", key)
    .select("id");
  if (error) return setupErrorKind(error) === "not_admin" ? notAdmin : failed(`${key} delete`, error);

  const id = data?.[0]?.id ?? null;
  if (id) await recordSetting(actor, id, "school_setting.removed", key, null);
  revalidatePath("/[school]", "layout");
  return { ok: true };
}

/**
 * Saves the pass mark as typed: a whole percentage from 1 to 100 ("33" or
 * "33%"). An empty box removes it, so Rahat draws no pass line.
 */
export async function savePassMark(slug: string, raw: string): Promise<SetupResult> {
  const parsed = parseSettingInput("pass_mark_percent", String(raw ?? ""));
  if (!parsed.ok) return inputRefusal(parsed.reason);
  const gate = await gateAdmin(slug);
  if (!gate.ok) return gate;
  const { actor } = gate;

  if (parsed.value === null) return clearSetting(actor, "pass_mark_percent");
  const value = parsed.value as number;

  const saved = await writeSetting(actor, "pass_mark_percent", value);
  if (!saved.ok) return saved;

  await recordSetting(actor, saved.id, "school_setting.updated", "pass_mark_percent", value);
  revalidatePath("/[school]", "layout");
  return { ok: true, id: saved.id };
}

/** Removes the pass mark: until one is set again, Rahat draws no pass line. */
export async function removePassMark(slug: string): Promise<SetupResult> {
  const gate = await gateAdmin(slug);
  if (!gate.ok) return gate;
  return clearSetting(gate.actor, "pass_mark_percent");
}

// ─── Messages: whom parents may write to, and answers given again ─────────────

/**
 * Saves whom parents may start a message to: "all_staff" (any member of staff
 * on Rahat) or "child_staff" (the child's Class teacher and subject teachers
 * and the principal). The office is open to parents either way; the database's
 * address book reads the setting (request_people(), migration 20261110150000).
 */
export async function saveParentsMayMessage(slug: string, choice: string): Promise<SetupResult> {
  const parsed = parseSettingInput("parents_may_message", String(choice ?? ""));
  if (!parsed.ok) return inputRefusal(parsed.reason, "parents_may_message");
  const value = parsed.value as string;
  const gate = await gateAdmin(slug);
  if (!gate.ok) return gate;
  const { actor } = gate;

  const saved = await writeSetting(actor, "parents_may_message", value);
  if (!saved.ok) return saved;

  await recordSetting(actor, saved.id, "school_setting.updated", "parents_may_message", value);
  revalidatePath("/[school]", "layout");
  return { ok: true, id: saved.id };
}

// ─── Early collection: who may collect a child at reception ──────────────────

/** What saveEarlyCollection returns: SetupResult, or nothing saved because the school's choice is another by now. */
export type EarlyCollectionSave = SetupResult | { ok: false; error: string; present: EarlyCollection | null };

/**
 * Saves who may collect a child early at reception (docs/early-collection.md;
 * audit F-012 c, F-100 c): "parents_only", "family_list" (the parents and
 * the people each family lists) or "office_list" (the parents and the people
 * the office lists). Nothing chosen removes the row, and early collection is
 * off again: nobody can be recorded as collecting a child. Collections and
 * lists already saved stay on record either way. The database reads the
 * setting itself (early_collection_rule(), migration 20261222210000).
 */
export async function saveEarlyCollection(slug: string, choice: string, believed: string): Promise<EarlyCollectionSave> {
  const parsed = parseSettingInput("early_collection", String(choice ?? ""));
  if (!parsed.ok) return inputRefusal(parsed.reason, "early_collection");
  const was = parseSettingInput("early_collection", String(believed ?? ""));
  if (!was.ok) return inputRefusal(was.reason, "early_collection");
  const gate = await gateAdmin(slug);
  if (!gate.ok) return gate;
  const { actor } = gate;

  // The page asked first, or did not, by the choice it believed saved (emptiesTheLists): a choice changed since it
  // opened (another admin, another tab) would let the database take everyone off the lists unasked. So nothing is
  // saved, and the page is told the present choice, so the next Save asks as it should.
  const now = await actor.supabase.from("school_settings").select("value").eq("school_id", actor.schoolId).eq("key", "early_collection").maybeSingle();
  if (now.error) return failed("early_collection read", now.error);
  const present = (EARLY_COLLECTION as readonly unknown[]).includes(now.data?.value) ? (now.data!.value as EarlyCollection) : null;
  if (present !== was.value) {
    const words = copy.earlyCollection;
    return { ok: false, error: words.changedElsewhere(words.options[present ?? "off"].label), present };
  }

  if (parsed.value === null) return clearSetting(actor, "early_collection");
  const value = parsed.value as string;

  const saved = await writeSetting(actor, "early_collection", value);
  if (!saved.ok) return saved;

  await recordSetting(actor, saved.id, "school_setting.updated", "early_collection", value);
  revalidatePath("/[school]", "layout");
  return { ok: true, id: saved.id };
}

/**
 * Saves how many hours a teacher's typed answer may be given again to the
 * other parents of that Section or subject, as typed: a whole number from 0
 * (never) to 168. An empty box removes the row, so the school is back on
 * Rahat's 36. Answers already kept keep the window they were kept with
 * (lib/requests/standing-keep.ts reads the setting as each answer is kept).
 */
export async function saveStandingAnswerHours(slug: string, raw: string): Promise<SetupResult> {
  const parsed = parseSettingInput("standing_answer_hours", String(raw ?? ""));
  if (!parsed.ok) return inputRefusal(parsed.reason, "standing_answer_hours");
  const gate = await gateAdmin(slug);
  if (!gate.ok) return gate;
  const { actor } = gate;

  if (parsed.value === null) return clearSetting(actor, "standing_answer_hours");
  const value = parsed.value as number;

  const saved = await writeSetting(actor, "standing_answer_hours", value);
  if (!saved.ok) return saved;

  await recordSetting(actor, saved.id, "school_setting.updated", "standing_answer_hours", value);
  revalidatePath("/[school]", "layout");
  return { ok: true, id: saved.id };
}

/**
 * Saves how many school days late work waits at each step before it moves up
 * the line (docs/communication.md, "Late work moves up the line"), as typed:
 * a whole number from 1 to 5. An empty box removes the row, so the school is
 * back on Rahat's 1. Rahat's clock reads it at each run, so work already late
 * takes its next step by the new number.
 */
export async function saveLateWorkStepDays(slug: string, raw: string): Promise<SetupResult> {
  const parsed = parseSettingInput("late_work_step_days", String(raw ?? ""));
  if (!parsed.ok) return inputRefusal(parsed.reason, "late_work_step_days");
  const gate = await gateAdmin(slug);
  if (!gate.ok) return gate;
  const { actor } = gate;

  if (parsed.value === null) return clearSetting(actor, "late_work_step_days");
  const value = parsed.value as number;

  const saved = await writeSetting(actor, "late_work_step_days", value);
  if (!saved.ok) return saved;

  await recordSetting(actor, saved.id, "school_setting.updated", "late_work_step_days", value);
  revalidatePath("/[school]", "layout");
  return { ok: true, id: saved.id };
}

/**
 * School set-up › Settings, "Private visits" (Harsh, 22 December 2026): the
 * age, as typed, from which a child may keep a visit between them and the
 * medical room, a whole number from 10 to 18. An empty box removes the row,
 * so the family is told of every visit. medical_visit_may_be_private() reads
 * it as each visit is written; visits already written stay as they are.
 */
export async function savePrivateVisitsFromAge(slug: string, raw: string): Promise<SetupResult> {
  const parsed = parseSettingInput("private_visits_from_age", String(raw ?? ""));
  if (!parsed.ok) return inputRefusal(parsed.reason, "private_visits_from_age");
  const gate = await gateAdmin(slug);
  if (!gate.ok) return gate;
  const { actor } = gate;

  if (parsed.value === null) return clearSetting(actor, "private_visits_from_age");
  const value = parsed.value as number;

  const saved = await writeSetting(actor, "private_visits_from_age", value);
  if (!saved.ok) return saved;

  await recordSetting(actor, saved.id, "school_setting.updated", "private_visits_from_age", value);
  revalidatePath("/[school]", "layout");
  return { ok: true, id: saved.id };
}

/**
 * School set-up › Leave, "Long leave" (audit F-278): a leave of this many
 * days or more gets a plan for her classes, as typed, a whole number from 2
 * to 90. An empty box removes the row, so the school is back on Rahat's 15.
 * It holds at once: the Leave pages and apply_long_leave_plan() read it each
 * time.
 */
export async function saveLongLeavePlanDays(slug: string, raw: string): Promise<SetupResult> {
  const parsed = parseSettingInput("long_leave_plan_days", String(raw ?? ""));
  if (!parsed.ok) {
    return { ok: false, error: leaveWords.errors.days(LONG_LEAVE_PLAN_DAYS_RANGE.min, LONG_LEAVE_PLAN_DAYS_RANGE.max), field: "value" };
  }
  const gate = await gateAdmin(slug);
  if (!gate.ok) return gate;
  const { actor } = gate;

  if (parsed.value === null) return clearSetting(actor, "long_leave_plan_days");
  const value = parsed.value as number;

  const saved = await writeSetting(actor, "long_leave_plan_days", value);
  if (!saved.ok) return saved;

  await recordSetting(actor, saved.id, "school_setting.updated", "long_leave_plan_days", value);
  revalidatePath("/[school]", "layout");
  return { ok: true, id: saved.id };
}

/**
 * School set-up › Settings, "Notice period" (docs/leaving-plan.md, Parts 1,
 * 8 and 9; the owner, 29 November 2026; #1187): how many days' notice a
 * member of staff gives, how many a family gives, how many days after their
 * last day a member of staff keeps Your time at the school, and how many days
 * after their child's last day a family still reads him, saved together.
 * Every box is checked before anything is written; an empty box removes the
 * row, so the school is back on Rahat's own number (30, 30, 2 and 90 days).
 * Neither notice refuses a last day: the screens only say when one comes with
 * less notice.
 */
export async function saveNoticePeriod(
  slug: string,
  input: { staff: string; family: string; leaver?: string; familyLeaver?: string },
): Promise<SetupResult> {
  const words = copy.noticePeriod.errors;
  const staff = parseSettingInput("staff_notice_days", String(input?.staff ?? ""));
  if (!staff.ok) return { ok: false, error: staff.reason === "out_of_range" ? words.staffOutOfRange : words.notWholeNumber, field: "staff" };
  const family = parseSettingInput("family_notice_days", String(input?.family ?? ""));
  if (!family.ok) return { ok: false, error: family.reason === "out_of_range" ? words.familyOutOfRange : words.notWholeNumber, field: "family" };
  // A page open from before the third box existed sends no leaver days: those are left as they are.
  const leaverSent = typeof input?.leaver === "string";
  const leaver = parseSettingInput("leaver_access_days", leaverSent ? input.leaver! : "");
  if (!leaver.ok) return { ok: false, error: leaver.reason === "out_of_range" ? words.leaverOutOfRange : words.notWholeNumber, field: "leaver" };
  // Nor before the fourth (#1187): a family's days are then left as they are.
  const familyLeaverSent = typeof input?.familyLeaver === "string";
  const familyLeaver = parseSettingInput("family_leaver_access_days", familyLeaverSent ? input.familyLeaver! : "");
  if (!familyLeaver.ok) {
    return { ok: false, error: familyLeaver.reason === "out_of_range" ? words.familyLeaverOutOfRange : words.notWholeNumber, field: "familyLeaver" };
  }
  const gate = await gateAdmin(slug);
  if (!gate.ok) return gate;
  const { actor } = gate;

  // An empty "Family access" box writes Rahat's 90 rather than removing the
  // row, but only over another number: the row's updated_at is the day the
  // number changed, and a family's diary is never erased within seven days of
  // a change (family_leaver_due(), migration 20261223140000), so going back to
  // 90 must be dated too. A school that never chose a number, or already has
  // 90, gets no row and no change in its history, so no erasure waits on a
  // change nobody made (#1572 review).
  let familyLeaverWrite = familyLeaverSent;
  let familyLeaverValue: typeof familyLeaver = familyLeaver;
  if (familyLeaverSent && familyLeaver.value === null) {
    const { data: row, error } = await actor.supabase
      .from("school_settings")
      .select("value")
      .eq("school_id", actor.schoolId)
      .eq("key", "family_leaver_access_days")
      .maybeSingle();
    if (error) return failed("family_leaver_access_days read", error);
    const standing = row ? Number(row.value) : null;
    familyLeaverWrite = standing !== null && standing !== DEFAULT_SETTINGS.familyLeaverAccessDays;
    familyLeaverValue = { ok: true as const, value: DEFAULT_SETTINGS.familyLeaverAccessDays };
  }
  for (const [key, parsed] of [
    ["staff_notice_days", staff],
    ["family_notice_days", family],
    ...(leaverSent ? ([["leaver_access_days", leaver]] as const) : []),
    ...(familyLeaverWrite ? ([["family_leaver_access_days", familyLeaverValue]] as const) : []),
  ] as const) {
    if (parsed.value === null) {
      const cleared = await clearSetting(actor, key);
      if (!cleared.ok) return cleared;
      continue;
    }
    const saved = await writeSetting(actor, key, parsed.value);
    if (!saved.ok) return saved;
    await recordSetting(actor, saved.id, "school_setting.updated", key, parsed.value);
  }
  revalidatePath("/[school]", "layout");
  return { ok: true };
}

/**
 * Parent-teacher meeting times by roll number (audit F-286): when the first
 * slot starts, how many roll numbers a slot holds and how long it lasts,
 * saved together as one row (lib/calendar/ptm-times.ts works out each
 * child's slot). All three boxes empty removes the row, so families are
 * given no time.
 */
export async function savePtmTimes(slug: string, input: { from: string; perSlot: string; minutes: string }): Promise<SetupResult> {
  const words = copy.ptmTimes.errors;
  const parsed = parsePtmTimesInput({ from: String(input?.from ?? ""), perSlot: String(input?.perSlot ?? ""), minutes: String(input?.minutes ?? "") });
  if (!parsed.ok) {
    const error =
      parsed.field === "from"
        ? parsed.reason === "missing"
          ? words.fromMissing
          : words.notATime
        : parsed.reason === "missing"
          ? parsed.field === "perSlot"
            ? words.perSlotMissing
            : words.minutesMissing
          : parsed.reason === "out_of_range"
            ? parsed.field === "perSlot"
              ? words.perSlotOutOfRange
              : words.minutesOutOfRange
            : words.notWholeNumber;
    return { ok: false, error, field: parsed.field };
  }
  // Times where not even the first slot ends before midnight give no family a time (#1891).
  if (parsed.value !== null && lastRollWithTime(parsed.value) === 0) return { ok: false, error: words.noSlotBeforeMidnight, field: "from" };
  const gate = await gateAdmin(slug);
  if (!gate.ok) return gate;
  const { actor } = gate;

  if (parsed.value === null) return clearSetting(actor, "ptm_times");
  const saved = await writeSetting(actor, "ptm_times", parsed.value);
  if (!saved.ok) return saved;
  await recordSetting(actor, saved.id, "school_setting.updated", "ptm_times", parsed.value);
  revalidatePath("/[school]", "layout");
  return { ok: true };
}

// ─── the school's details ─────────────────────────────────────────────────────

export type CoverRulesInput = { maxADay: string; principal: string; order: string };

/**
 * School set-up › Timetable, "Cover suggestions": the three settings saved
 * together. Every value is checked before anything is written; each is then
 * its own row, so a write that fails leaves the ones before it saved, and
 * pressing Save again finishes the rest.
 */
export async function saveCoverRules(slug: string, input: CoverRulesInput): Promise<SetupResult> {
  const max = parseSettingInput("cover_max_a_day", String(input.maxADay ?? ""));
  if (!max.ok) return { ok: false, error: timetableCover.maxADayWrong, field: "value" };
  const principal = parseSettingInput("cover_principal", String(input.principal ?? ""));
  const order = parseSettingInput("cover_order", String(input.order ?? ""));
  if (!principal.ok || !order.ok || principal.value === null || order.value === null) return inputRefusal("not_an_option");
  const gate = await gateAdmin(slug);
  if (!gate.ok) return gate;
  const { actor } = gate;

  if (max.value === null) {
    const cleared = await clearSetting(actor, "cover_max_a_day");
    if (!cleared.ok) return cleared;
  } else {
    const saved = await writeSetting(actor, "cover_max_a_day", max.value);
    if (!saved.ok) return saved;
    await recordSetting(actor, saved.id, "school_setting.updated", "cover_max_a_day", max.value);
  }
  for (const [key, value] of [
    ["cover_principal", principal.value],
    ["cover_order", order.value],
  ] as const) {
    const saved = await writeSetting(actor, key, value);
    if (!saved.ok) return saved;
    await recordSetting(actor, saved.id, "school_setting.updated", key, value);
  }
  revalidatePath("/[school]", "layout");
  return { ok: true };
}

function detailsRefusal(check: Extract<DetailsCheck, { ok: false }>): Refusal {
  const words = copy.details.errors;
  switch (check.field) {
    case "name":
      return { ok: false, error: check.reason === "missing" ? words.nameMissing : words.nameTooLong, field: "name" };
    case "board":
      return { ok: false, error: words.boardTooLong, field: "board" };
    case "udise":
      return { ok: false, error: words.notUdise, field: "udise" };
    case "affiliation":
      return { ok: false, error: words.affiliationTooLong, field: "affiliation" };
  }
}

/**
 * Saves the school's name, board and UDISE code as the admin, and its
 * affiliation number when the form sends one (left out, it stays as it is).
 * Only what changed is recorded in the ledger, with what it was before;
 * saving the details unchanged writes nothing.
 */
export async function saveSchoolDetails(slug: string, input: DetailsInput): Promise<SetupResult> {
  const checked = checkSchoolDetails(input);
  if (!checked.ok) return detailsRefusal(checked);
  const gate = await gateAdmin(slug);
  if (!gate.ok) return gate;
  const { actor } = gate;

  const current = await actor.supabase
    .from("schools")
    .select("name, board, udise_code, affiliation_no")
    .eq("id", actor.schoolId)
    .maybeSingle();
  const before = current.data;
  if (current.error || !before) return failed("school read", current.error ?? "no row");

  const next: { name: string; board: string | null; udise_code: string | null; affiliation_no?: string | null } = {
    name: checked.name,
    board: checked.board,
    udise_code: checked.udise,
  };
  if (checked.affiliation !== undefined) next.affiliation_no = checked.affiliation;
  const changes = Object.fromEntries(
    (Object.keys(next) as (keyof typeof next)[])
      .filter((key) => before[key] !== next[key])
      .map((key) => [key, { from: before[key], to: next[key] }]),
  );
  if (Object.keys(changes).length === 0) return { ok: true, id: actor.schoolId };

  const { data, error } = await actor.supabase.from("schools").update(next).eq("id", actor.schoolId).select("id");
  if (error) return setupErrorKind(error) === "not_admin" ? notAdmin : failed("school details write", error);
  // The update policy admits the admin; a row not returned means it was refused.
  if (!data || data.length === 0) return notAdmin;

  await recordEvent(actor.supabase, {
    schoolId: actor.schoolId,
    actorId: actor.staffId,
    entityType: "school",
    entityId: actor.schoolId,
    action: "school.details_updated",
    payload: changes,
  });
  revalidatePath("/[school]", "layout");
  return { ok: true, id: actor.schoolId };
}
