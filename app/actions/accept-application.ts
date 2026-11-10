"use server";

/**
 * The office accepts an application (docs/admissions.md, step 8): Rahat
 * admits the child into the Class and Section the office chooses, records the
 * family from the application (linking a parent the school already has, when
 * the office says so), and marks the application accepted, in one database
 * step (accept_admission_application, migration 20261005220000). Only
 * whoever holds "admit children" (pupils.admit) may; the database holds the
 * same rule, and the checks here come first so a refusal arrives in plain
 * words.
 *
 * As on the "Admit a child" page (app/actions/admit.ts), Rahat first looks
 * for the child among the school's children: an admission number another
 * child has is refused with their name, and a child with the same name and
 * date of birth needs the office's word that this one is different.
 *
 * Once the child is admitted, the parent the family chose gets their Rahat
 * sign-in and a plain welcome email (step 9, lib/admissions/parent-sign-in.ts).
 * That step is best effort: if it fails, the child stays admitted, the answer
 * says why, and the office can try again.
 *
 * The school comes from the address (#34).
 */

import { revalidatePath } from "next/cache";
import { acceptCopy } from "@/app/[school]/admissions/[applicationId]/accept/copy";
import type { SameChild } from "@/app/actions/admit";
import { todayInIndia } from "@/lib/attendance/register";
import { ACCEPTS_FROM, type Status } from "@/lib/admissions/applications";
import { giveParentSignIn, type SignInOutcome } from "@/lib/admissions/parent-sign-in";
import { tellClassTeacher, type TeacherTold } from "@/lib/admissions/tell-class-teacher";
import { isValidISODate } from "@/lib/dates";
import { can } from "@/lib/permissions/check";
import { isUuid } from "@/lib/school/sessions";
import { staffForAction } from "@/lib/school/staff-actor";
import { DEFAULT_TERMS } from "@/lib/terms";
import { FIELD_LIMITS, tooLong } from "@/lib/text-input";

const words = acceptCopy(DEFAULT_TERMS).errors;

export type AcceptInput = {
  /** The status the page showed, so two people can't accept at once. */
  from: string;
  fullName: string;
  dateOfBirth: string;
  admissionNo: string;
  classLevelId: string;
  /** Null: admitted into the Class, not placed in a Section yet. */
  sectionId: string | null;
  rollNo: string;
  admittedOn: string;
  /** The application's people to link to a guardian the school already has. */
  links: { personId: string; guardianId: string }[];
  /** The children the office has confirmed this one is not. */
  differentFrom: string[];
  /** For an entry Class (step 21a): the claims whose originals the office has seen and found matching. */
  originals?: string[];
};

export type AcceptField = "fullName" | "dateOfBirth" | "admissionNo" | "classLevel" | "section" | "rollNo" | "admittedOn";

export type AcceptResult =
  | { ok: true; id: string; signIn: SignInOutcome; teacher: TeacherTold | null }
  | { ok: false; error: string; field?: AcceptField; sameChildren?: SameChild[] };

const tidy = (value: string | null | undefined) => (value ?? "").trim().replace(/\s+/g, " ");

/** The form's values, checked and cleaned, or the first problem with its field. */
function check(input: AcceptInput):
  | { ok: true; name: string; admissionNo: string; rollNo: string }
  | { ok: false; error: string; field?: AcceptField } {
  if (!(ACCEPTS_FROM as readonly string[]).includes(input.from)) return { ok: false, error: words.invalid };
  const name = tidy(input.fullName);
  if (!name) return { ok: false, error: words.fullName, field: "fullName" };
  if (tooLong(name, FIELD_LIMITS.fullName)) return { ok: false, error: words.nameTooLong, field: "fullName" };
  if (!isValidISODate(input.dateOfBirth)) return { ok: false, error: words.dateOfBirth, field: "dateOfBirth" };
  if (input.dateOfBirth > todayInIndia()) return { ok: false, error: words.dateOfBirthFuture, field: "dateOfBirth" };
  const admissionNo = tidy(input.admissionNo);
  if (!admissionNo) return { ok: false, error: words.admissionNo, field: "admissionNo" };
  if (tooLong(admissionNo, FIELD_LIMITS.admissionNo)) return { ok: false, error: words.admissionNoTooLong, field: "admissionNo" };
  if (!isUuid(input.classLevelId)) return { ok: false, error: words.classLevel, field: "classLevel" };
  if (input.sectionId !== null && !isUuid(input.sectionId)) return { ok: false, error: words.gone, field: "section" };
  const rollNo = tidy(input.rollNo);
  if (tooLong(rollNo, FIELD_LIMITS.rollNo)) return { ok: false, error: words.rollNoTooLong, field: "rollNo" };
  if (!isValidISODate(input.admittedOn)) return { ok: false, error: words.admittedOn, field: "admittedOn" };
  if (input.links.length > 3 || input.links.some((l) => !isUuid(l.personId) || !isUuid(l.guardianId))) return { ok: false, error: words.links };
  if (input.originals && (input.originals.length > 12 || input.originals.some((k) => !/^[a-z_]{1,40}$/.test(k)))) return { ok: false, error: words.originals };
  return { ok: true, name, admissionNo, rollNo };
}

/** The database's refusals, in words, with the field at fault. */
function refusal(error: { code?: string; hint?: string | null; message?: string }): AcceptResult {
  switch (error.hint) {
    case "application_moved":
      return { ok: false, error: words.moved };
    case "application_step_invalid":
      return { ok: false, error: words.invalid };
    case "application_unknown":
      return { ok: false, error: words.gone };
    case "application_decide_not_allowed":
      return { ok: false, error: words.notAllowed };
    case "application_session":
      return { ok: false, error: words.session, field: "section" };
    case "family_invalid":
      return { ok: false, error: words.links };
    case "record_moves":
      return { ok: false, error: words.fullName, field: "fullName" };
    case "class_unknown":
      return { ok: false, error: words.gone, field: "classLevel" };
    case "admission_no_taken":
      return { ok: false, error: words.admissionNoTakenNoName, field: "admissionNo" };
    case "admission_is_dated":
      return { ok: false, error: words.admittedOn, field: "admittedOn" };
    case "place_outside_session":
      return { ok: false, error: words.outsideSession, field: "admittedOn" };
    case "entry_admit_not_offered":
      return { ok: false, error: words.notOffered };
    case "entry_admit_originals":
      return { ok: false, error: words.originals };
    case "entry_offer_closed":
      return { ok: false, error: words.offerClosed };
  }
  if (error.code === "42501") return { ok: false, error: words.notAllowed };
  console.error("[accept-application] accept_admission_application failed:", error);
  return { ok: false, error: words.couldntSave };
}

export async function acceptApplication(slug: string, applicationId: string, input: AcceptInput): Promise<AcceptResult> {
  if (!isUuid(applicationId)) return { ok: false, error: words.gone };
  const checked = check(input);
  if (!checked.ok) return checked;

  const gate = await staffForAction(slug);
  if (!gate.ok) {
    return { ok: false, error: gate.refusal === "try_again" ? words.tryAgain : gate.refusal === "sign_in" ? words.signIn : words.notAllowed };
  }
  const { actor } = gate;
  if (!can(actor, "pupils.admit")) return { ok: false, error: words.notAllowed };

  // A child already on the list: the same admission number is refused by
  // name; the same name and date of birth needs the office's word first.
  const same = await actor.supabase.rpc("possible_same_child", {
    p_school_id: actor.schoolId,
    p_full_name: checked.name,
    p_date_of_birth: input.dateOfBirth,
    p_admission_no: checked.admissionNo,
  });
  if (same.error) return { ok: false, error: words.tryAgain };
  const matches = same.data ?? [];
  const byNumber = matches.find((m) => m.same_number);
  if (byNumber) return { ok: false, error: words.admissionNoTaken(byNumber.full_name), field: "admissionNo" };
  const unconfirmed = matches.filter((m) => !input.differentFrom.includes(m.student_id));
  if (unconfirmed.length > 0) {
    return {
      ok: false,
      error: acceptCopy(DEFAULT_TERMS).same.title,
      sameChildren: unconfirmed.map((m) => ({ id: m.student_id, name: m.full_name, admissionNo: m.admission_no, place: m.place, leftOn: m.left_on })),
    };
  }

  // The originals seen at the office (step 21a), kept before admitting: the database admits an
  // entry Class's child only once every claim that earned points has its original seen.
  if (input.originals && input.originals.length > 0) {
    const seen = await actor.supabase.rpc("record_entry_originals", { p_application_id: applicationId, p_kinds: input.originals });
    if (seen.error) return refusal(seen.error);
  }

  const { data, error } = await actor.supabase.rpc("accept_admission_application", {
    p_application_id: applicationId,
    p_from: input.from as Status,
    p_full_name: checked.name,
    p_date_of_birth: input.dateOfBirth,
    p_admission_no: checked.admissionNo,
    p_class_level_id: input.classLevelId,
    p_admitted_on: input.admittedOn,
    ...(input.sectionId ? { p_section_id: input.sectionId } : {}),
    ...(checked.rollNo && input.sectionId ? { p_roll_no: checked.rollNo } : {}),
    p_links: input.links.map((l) => ({ person_id: l.personId, guardian_id: l.guardianId })),
  });
  if (error) return refusal(error);
  const studentId = (data as { student_id?: string } | null)?.student_id;
  if (!studentId) return { ok: false, error: words.couldntSave };

  // The ledger lines (the child, the admission, the family, the application's
  // step) are written by the database step itself.
  const signIn = await giveParentSignIn(actor, applicationId);
  // The Section's Class teacher hears of the child (step 12): best effort, and
  // the page says how it went (#324).
  const teacher = input.sectionId ? await tellClassTeacher(actor, { studentId, sectionId: input.sectionId, childName: checked.name }) : null;
  revalidatePath("/[school]", "layout");
  return { ok: true, id: studentId, signIn, teacher };
}
