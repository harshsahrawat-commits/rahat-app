"use server";

/**
 * School set-up: recording what a person does when the admin adds them
 * (#225, docs/staff-kinds.md section 8): the subjects and Sections a teacher
 * teaches, the Section they are Class teacher of, and their responsibilities,
 * such as the Classes an in-charge leads.
 *
 * Each piece goes through the same checked action the rest of School set-up
 * uses, so a teacher added here is taught exactly as one assigned on Who
 * teaches what (assignTeacher), and a Class teacher exactly as one named on
 * the Class teachers list (assignResponsibility). Each of those re-checks the
 * admin and writes through the admin's own session. The pieces are separate
 * writes: if one is refused (a Section that already has a Class teacher), the
 * others still stand, and the answer names what was not recorded, so the
 * admin can finish it on the person's page. Nothing is undone silently.
 */

import { staffCopy } from "@/app/[school]/admin/staff/copy";
import { isUuid } from "@/lib/school/sessions";
import type { SetupResult } from "@/lib/school/setup-result";
import { checkDay } from "@/lib/school/validate";
import { DEFAULT_TERMS } from "@/lib/terms";
import { assignResponsibility } from "./setup-responsibilities";
import { assignTeacher } from "./setup-teaching";

const copy = staffCopy(DEFAULT_TERMS);

/** What a person does, as the add form collects it; each piece carries the words to name it by. */
export type WhatTheyDo = {
  /** The day it all starts, "2026-10-03". */
  from: string;
  /** Rahat's groups for the subjects and Sections they teach: "Mathematics, 8-A". */
  teaching: { groupId: string; label: string }[];
  /** The Section they are Class teacher of, if any. */
  classTeacherOf: { sectionId: string; label: string } | null;
  /** Responsibilities, with the Classes or the subject they apply to. */
  responsibilities: { code: string; label: string; classLevelIds?: string[] | null; subjectId?: string | null }[];
};

export type RecordResult =
  | { ok: true; id: string; recorded: number; missed: { label: string; error: string }[] }
  | { ok: false; error: string };

/** The most a form can ask for at once: a teacher of every Section of a big school, and then some. */
const MOST = 120;

export async function recordWhatTheyDo(slug: string, staffId: string, plan: WhatTheyDo): Promise<RecordResult> {
  if (!isUuid(staffId)) return { ok: false, error: copy.errors.gone };
  const from = checkDay(plan?.from);
  if (!from.ok) return { ok: false, error: copy.errors.fromRequired };
  const teaching = Array.isArray(plan?.teaching) ? plan.teaching : [];
  const responsibilities = Array.isArray(plan?.responsibilities) ? plan.responsibilities : [];
  if (teaching.length + responsibilities.length > MOST) return { ok: false, error: copy.errors.tooMuchAtOnce };

  let recorded = 0;
  const missed: { label: string; error: string }[] = [];
  const note = (label: string, result: SetupResult) => {
    if (result.ok) recorded += 1;
    else missed.push({ label, error: result.error });
  };

  for (const t of teaching) {
    note(String(t?.label ?? ""), await assignTeacher(slug, { groupId: String(t?.groupId ?? ""), staffId, from: from.day }));
  }
  if (plan?.classTeacherOf) {
    note(
      copy.add.classTeacherOf(String(plan.classTeacherOf.label ?? "")),
      await assignResponsibility(slug, {
        staffId,
        code: "class_teacher",
        sectionId: String(plan.classTeacherOf.sectionId ?? ""),
        from: from.day,
      }),
    );
  }
  for (const r of responsibilities) {
    note(
      String(r?.label ?? ""),
      await assignResponsibility(slug, {
        staffId,
        code: String(r?.code ?? ""),
        classLevelIds: Array.isArray(r?.classLevelIds) ? r.classLevelIds : null,
        subjectId: r?.subjectId ?? null,
        from: from.day,
      }),
    );
  }
  return { ok: true, id: staffId, recorded, missed };
}
