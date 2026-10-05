"use server";

/**
 * The office admits a child (docs/admissions.md, step 1): the child, their
 * admission, their place in a Section (or "not placed yet") and the family's
 * contacts, saved together by one database step (admit_child_with_family,
 * migration 20261005120000). Only whoever holds "admit children"
 * (pupils.admit, the Office kind by default) may; the database holds the same
 * rule, and the checks here come first so a refusal arrives in plain words.
 *
 * Before anything is saved, Rahat looks for the child among the school's
 * children (possible_same_child): an admission number another child has is
 * refused with their name; a child with the same name and date of birth is
 * shown, and the office confirms that this one is different before admitting.
 *
 * The school comes from the address (#34). A read that fails while checking
 * answers "Couldn't reach Rahat just now" (#142).
 */

import { revalidatePath } from "next/cache";
import { admitCopy, type Relation } from "@/app/[school]/students/admit/copy";
import { todayInIndia } from "@/lib/attendance/register";
import { EMAIL_REGEX, PHONE_REGEX, canonicalizePhone } from "@/lib/contact";
import { isValidISODate } from "@/lib/dates";
import { can } from "@/lib/permissions/check";
import { isUuid } from "@/lib/school/sessions";
import { staffForAction } from "@/lib/school/staff-actor";
import { DEFAULT_TERMS } from "@/lib/terms";
import { FIELD_LIMITS, tooLong } from "@/lib/text-input";

const words = admitCopy(DEFAULT_TERMS).errors;
const RELATIONS: readonly Relation[] = ["father", "mother", "guardian"];

export type AdmitPerson = { relation: Relation; name: string; phone: string; email: string };

export type AdmitInput = {
  firstName: string;
  lastName: string;
  dateOfBirth: string;
  admissionNo: string;
  classLevelId: string;
  /** Null: admitted into the Class, not placed in a Section yet. */
  sectionId: string | null;
  rollNo: string;
  admittedOn: string;
  family: AdmitPerson[];
  mainContact: Relation | null;
  /** The children the office has confirmed this one is not. */
  differentFrom: string[];
};

export type AdmitField =
  | "firstName"
  | "dateOfBirth"
  | "admissionNo"
  | "classLevel"
  | "section"
  | "rollNo"
  | "admittedOn"
  | "mainContact"
  | `${Relation}Name`
  | `${Relation}Phone`
  | `${Relation}Email`;

export type SameChild = { id: string; name: string; admissionNo: string | null; place: string | null; leftOn: string | null };

export type AdmitResult =
  | { ok: true; id: string }
  | { ok: false; error: string; field?: AdmitField; sameChildren?: SameChild[] };

type Family = { relation: Relation; full_name: string; phone: string | null; email: string | null; is_primary_contact: boolean }[];

const tidy = (value: string | null | undefined) => (value ?? "").trim().replace(/\s+/g, " ");

/** The form's values, checked and cleaned, or the first problem with its field. */
function check(input: AdmitInput):
  | { ok: true; name: string; admissionNo: string; rollNo: string; family: Family; father: string; mother: string }
  | { ok: false; error: string; field: AdmitField } {
  const name = [tidy(input.firstName), tidy(input.lastName)].filter(Boolean).join(" ");
  if (!tidy(input.firstName)) return { ok: false, error: words.firstName, field: "firstName" };
  if (tooLong(name, FIELD_LIMITS.fullName)) return { ok: false, error: words.nameTooLong, field: "firstName" };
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

  const people = admitCopy(DEFAULT_TERMS).family.people;
  const family: Family = [];
  for (const relation of RELATIONS) {
    const person = input.family.find((p) => p.relation === relation);
    const fullName = tidy(person?.name);
    const phone = tidy(person?.phone);
    const email = tidy(person?.email);
    if (!fullName) {
      if (phone || email) return { ok: false, error: words.personName(people[relation]), field: `${relation}Name` };
      continue;
    }
    if (tooLong(fullName, FIELD_LIMITS.fullName)) {
      return { ok: false, error: words.personNameTooLong(people[relation]), field: `${relation}Name` };
    }
    if (phone && !PHONE_REGEX.test(phone)) return { ok: false, error: words.phone, field: `${relation}Phone` };
    if (email && (!EMAIL_REGEX.test(email) || email.length > 254)) return { ok: false, error: words.email, field: `${relation}Email` };
    family.push({
      relation,
      full_name: fullName,
      phone: phone ? canonicalizePhone(phone) : null,
      email: email || null,
      is_primary_contact: input.mainContact === relation,
    });
  }
  if (input.mainContact !== null && !family.some((p) => p.relation === input.mainContact)) {
    return { ok: false, error: words.main, field: "mainContact" };
  }
  const named = (r: Relation) => family.find((p) => p.relation === r)?.full_name ?? "";
  return { ok: true, name, admissionNo, rollNo, family, father: named("father"), mother: named("mother") };
}

/** The database's refusals, in words, with the field at fault. */
function refusal(error: { code?: string; hint?: string | null; message?: string }): AdmitResult {
  switch (error.hint) {
    case "record_moves":
      return { ok: false, error: words.firstName, field: "firstName" };
    case "class_unknown":
      return { ok: false, error: words.gone, field: "classLevel" };
    case "admission_no_taken":
      return { ok: false, error: words.admissionNoTakenNoName, field: "admissionNo" };
    case "admission_is_dated":
      return { ok: false, error: words.admittedOn, field: "admittedOn" };
    case "place_outside_session":
      return { ok: false, error: words.outsideSession, field: "admittedOn" };
    case "family_invalid":
      return { ok: false, error: words.family };
  }
  if (error.code === "42501") return { ok: false, error: words.notAllowed };
  console.error("[admit] admit_child_with_family failed:", error);
  return { ok: false, error: words.couldntSave };
}

export async function admitChild(slug: string, input: AdmitInput): Promise<AdmitResult> {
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
      error: admitCopy(DEFAULT_TERMS).same.title,
      sameChildren: unconfirmed.map((m) => ({
        id: m.student_id,
        name: m.full_name,
        admissionNo: m.admission_no,
        place: m.place,
        leftOn: m.left_on,
      })),
    };
  }

  const { data, error } = await actor.supabase.rpc("admit_child_with_family", {
    p_school_id: actor.schoolId,
    p_full_name: checked.name,
    p_date_of_birth: input.dateOfBirth,
    p_father_name: checked.father,
    p_mother_name: checked.mother,
    p_admission_no: checked.admissionNo,
    p_class_level_id: input.classLevelId,
    p_admitted_on: input.admittedOn,
    ...(input.sectionId ? { p_section_id: input.sectionId } : {}),
    ...(checked.rollNo && input.sectionId ? { p_roll_no: checked.rollNo } : {}),
    p_family: checked.family,
  });
  if (error) return refusal(error);
  const studentId = (data as { student_id?: string } | null)?.student_id;
  if (!studentId) return { ok: false, error: words.couldntSave };

  // The ledger lines (student.created, student.admitted, the family) are
  // written by the database step itself.
  revalidatePath("/[school]", "layout");
  return { ok: true, id: studentId };
}
