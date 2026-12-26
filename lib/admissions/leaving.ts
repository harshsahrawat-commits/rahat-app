/**
 * A child leaving the school (the documents' signing tail, S3): the office
 * records the last day and the reason on the child's page, which ends the
 * child's place and admission (withdraw_student(), migration
 * 20261001120000; nothing is deleted and the family still sees the child),
 * and then the transfer certificate is made from the school's own format
 * and sent for signing by the Class teacher, the person who checked it and
 * the principal (docs/documents-plan.md, the transfer certificate row).
 *
 * The rules here are plain enough for the browser and the server alike, and
 * the reads go through the signed-in person's own client, so row-level
 * security decides what comes back: a person who may not read the child's
 * admission gets nothing, and the page leaves the part out.
 */

import type { SupabaseClient } from "@supabase/supabase-js";
import { addDays } from "@/lib/calendar/days";
import { isValidISODate } from "@/lib/dates";
import type { SchoolFormat } from "@/lib/documents/layouts";
import type { Database } from "@/lib/supabase/database.types";
import { readData } from "@/lib/supabase/read-guard";

type Db = SupabaseClient<Database>;

/** The reason, as the database keeps it (student_admissions_reason_text_check). */
export const LEAVING_REASON_MAX = 200;

/** How far ahead a last day may be recorded: a family that has given notice, not a guess at next year. */
export const LEAVING_DAYS_AHEAD = 60;

/** The roles a transfer certificate is signed in, in order (CBSE's Annexure-I: the Class teacher, "Checked by", the principal). */
export const TRANSFER_CERTIFICATE_ROLES = { classTeacher: "Class teacher", checkedBy: "Checked by", principal: "Principal" } as const;

export type LeavingProblem = "day" | "ahead" | "reason";

/** The reason on one line, tidied as the database wants it, or null when nothing is left or it is too long. */
export function cleanLeavingReason(reason: unknown): string | null {
  if (typeof reason !== "string") return null;
  const tidy = reason
    .replace(/[\u0000-\u001f\u007f]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  // Counted as withdraw_student()'s char_length counts: by character, so an emoji is one, not two.
  const length = [...tidy].length;
  return length > 0 && length <= LEAVING_REASON_MAX ? tidy : null;
}

/**
 * What is wrong with a last day and a reason before anything is sent: a day
 * that is not a real calendar day, one too far ahead, or no reason. The
 * database checks the rest (a day before the child's place began, a place
 * starting after it).
 */
export function leavingProblem(input: { lastDay: unknown; reason: unknown }, today: string): LeavingProblem | null {
  if (typeof input.lastDay !== "string" || !isValidISODate(input.lastDay)) return "day";
  if (input.lastDay > addDays(today, LEAVING_DAYS_AHEAD)) return "ahead";
  if (cleanLeavingReason(input.reason) === null) return "reason";
  return null;
}

/** Whether one of the school's documents is, by its name, its transfer certificate (or school leaving certificate). */
export function looksLikeTransferCertificate(name: string): boolean {
  return /\btransfer\b|\bleaving\b|\bT\.?\s?C\.?(?![a-z])/i.test(name);
}

/**
 * The school's documents a transfer certificate can be made from: its
 * certificates about one child, the ones named like a transfer certificate
 * first. A school calls it what it likes, so none is left out.
 */
export function transferCertificateFormats(formats: readonly SchoolFormat[]): SchoolFormat[] {
  const certificates = formats.filter((f) => f.kind === "certificate" && f.needs.child);
  return [...certificates.filter((f) => looksLikeTransferCertificate(f.name)), ...certificates.filter((f) => !looksLikeTransferCertificate(f.name))];
}

export type Leaving = {
  /** Whether the child is admitted today, so their leaving can still be recorded. */
  admitted: boolean;
  /** Their last day at school, once recorded. */
  leftOn: string | null;
  reason: string | null;
};

/**
 * The child's newest admission, as the person may read it (the admin,
 * whoever admits or places children, and staff who see the child's
 * details). Null when they may read none, or the child was never admitted.
 */
export async function readLeaving(db: Db, r: { schoolId: string; studentId: string }): Promise<Leaving | null> {
  const row = readData(
    await db
      .from("student_admissions")
      .select("left_on, leaving_reason")
      .eq("school_id", r.schoolId)
      .eq("student_id", r.studentId)
      .order("admitted_on", { ascending: false })
      .limit(1)
      .maybeSingle(),
  );
  if (!row) return null;
  return { admitted: row.left_on === null, leftOn: row.left_on, reason: row.leaving_reason };
}

/** One of a child's admissions, as the leaving it records is read from it. */
export type AdmissionLeaving = {
  admitted_on: string;
  left_on: string | null;
  leaving_reason: string | null;
  entered_in_error_at: string | null;
};

/**
 * The leaving the office recorded for a child, for a transfer certificate's
 * "Date on which the pupil's name was struck off" and "Reason for leaving"
 * (#749): the newest last day among the child's admissions while they hold
 * no open one (a child admitted again is at the school), never one entered
 * in error, as child_recorded_last_day() decides it (migration
 * 20261202200000; the database keeps that function for the family's pages,
 * so a screen works it out again, and supabase/rls.integration.test.ts
 * compares the two). The reason is the one recorded with that last day, as
 * remark_child_siblings() picks it (20261208200000). A family's own notice
 * of leaving does not count. Null when the child has not left.
 */
export function recordedLeaving(rows: readonly AdmissionLeaving[]): { leftOn: string; reason: string | null } | null {
  const real = rows.filter((r) => r.entered_in_error_at === null);
  if (real.some((r) => r.left_on === null)) return null;
  let last: AdmissionLeaving | null = null;
  for (const r of real) {
    if (last === null || r.left_on! > last.left_on! || (r.left_on === last.left_on && r.admitted_on > last.admitted_on)) last = r;
  }
  return last ? { leftOn: last.left_on!, reason: last.leaving_reason } : null;
}

export type LeaverSigners = {
  leftOn: string;
  /** The Class teacher of the child's last Section on their last day, by sign-in. */
  classTeacher: string | null;
  /** The school's principal, by sign-in. */
  principal: string | null;
};

/**
 * Who signs a leaver's transfer certificate, as the issuer may read them:
 * the Class teacher of the Section the child was last in, on their last day,
 * and the school's principal. Null when the child has not left (or the
 * person may not read their admission).
 */
export async function readLeaverSigners(db: Db, r: { schoolId: string; studentId: string }): Promise<LeaverSigners | null> {
  const leaving = await readLeaving(db, r);
  if (!leaving?.leftOn) return null;
  const leftOn = leaving.leftOn;
  const [place, principal] = await Promise.all([
    db
      .from("enrollments")
      .select("section_id")
      .eq("school_id", r.schoolId)
      .eq("student_id", r.studentId)
      .lte("valid_from", leftOn)
      .order("valid_from", { ascending: false })
      .limit(1)
      .maybeSingle(),
    db
      .from("staff")
      .select("user_id, staff_designations!inner(built_in_key)")
      .eq("school_id", r.schoolId)
      .eq("staff_designations.built_in_key", "principal")
      .is("left_on", null)
      .not("user_id", "is", null)
      .limit(1),
  ]);
  const sectionId = readData(place)?.section_id ?? null;
  const teacher = sectionId
    ? readData(
        await db
          .from("responsibility_assignments")
          .select("valid_from, staff(user_id)")
          .eq("school_id", r.schoolId)
          .eq("code", "class_teacher")
          .eq("section_id", sectionId)
          .lte("valid_from", leftOn)
          .or(`valid_to.is.null,valid_to.gte.${leftOn}`)
          .order("valid_from", { ascending: false })
          .limit(1),
      )
    : [];
  const teacherUser = ((teacher ?? [])[0]?.staff as { user_id: string | null } | null | undefined)?.user_id ?? null;
  return { leftOn, classTeacher: teacherUser, principal: (readData(principal) ?? [])[0]?.user_id ?? null };
}

export type SigningSuggestion = {
  rows: { userId: string; role: string }[];
  completes: "issuer_signs" | "issuer_taps";
  /** The issuer's own role when they sign last. */
  myRole: string;
  /** The line under "It needs signatures" on the Issue panel; a transfer certificate's when there is none. */
  hint?: string;
};

/**
 * The signers a leaver's transfer certificate starts with on the Issue
 * panel, for the issuer to check and change: the Class teacher first, the
 * person who prepared it as "Checked by", and the principal last, by their
 * own signature when the principal issues it, otherwise as the third signer,
 * with the issuer's tap completing it. A person the issuer cannot ask (not
 * on the school's current staff, or the issuer themselves) is left for the
 * issuer to choose, and nobody is asked twice.
 */
export function transferCertificateSigners(s: {
  me: string;
  iAmPrincipal: boolean;
  classTeacher: string | null;
  preparedBy: string | null;
  principal: string | null;
  staff: readonly { userId: string }[];
}): SigningSuggestion {
  const can = new Set(s.staff.map((x) => x.userId));
  const taken = new Set<string>([s.me]);
  const pick = (userId: string | null) => {
    if (!userId || !can.has(userId) || taken.has(userId)) return "";
    taken.add(userId);
    return userId;
  };
  const roles = TRANSFER_CERTIFICATE_ROLES;
  const rows = [
    { userId: pick(s.classTeacher), role: roles.classTeacher },
    { userId: pick(s.preparedBy), role: roles.checkedBy },
  ];
  if (s.iAmPrincipal) return { rows, completes: "issuer_signs", myRole: roles.principal };
  return { rows: [...rows, { userId: pick(s.principal), role: roles.principal }], completes: "issuer_taps", myRole: "" };
}
