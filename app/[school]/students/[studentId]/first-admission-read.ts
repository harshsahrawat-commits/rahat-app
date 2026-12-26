/**
 * The reads behind "First admission" on a child's page and its "Correct"
 * (#1895, option B): the child's first real admission as certificates print
 * it (firstAdmission(), lib/admissions/first-admission.ts) with its Class's
 * name and what the list import filled in, the school's Classes to choose
 * from, the corrections already made (first_admission_corrections, newest
 * first) and the child's certificates a correction leaves as they are: those
 * printed and still standing, and those still being signed. Everything is
 * read through the person's own sign-in, so someone who may not read the
 * child's admissions gets none. A failed read throws.
 */

import { firstAdmission, type FirstAdmission } from "@/lib/admissions/first-admission";
import { FIRST_ADMISSION_WORDS as W } from "@/lib/admissions/first-admission-words";
import { istDayOf } from "@/lib/admissions/status-view";
import type { createClient } from "@/lib/supabase/server";
import { readData } from "@/lib/supabase/read-guard";

type ServerSupabase = Awaited<ReturnType<typeof createClient>>;

export type FirstAdmissionView = FirstAdmission & { className: string | null };
export type FirstAdmissionCorrection = { line: string };
export type CertificateLeftAsIs = { printed: string[]; signing: string[] };
export type ClassChoice = { id: string; name: string };

/** The child's first real admission with its Class's name, or null when there is none the person may read. */
export async function readFirstAdmission(supabase: ServerSupabase, r: { schoolId: string; studentId: string }): Promise<FirstAdmissionView | null> {
  const rows =
    readData(
      await supabase
        .from("student_admissions")
        .select("admitted_on, class_level_id, entered_in_error_at, admitted_on_filled_in, class_level_filled_in")
        .eq("school_id", r.schoolId)
        .eq("student_id", r.studentId),
    ) ?? [];
  const first = firstAdmission(rows);
  if (!first) return null;
  const level = first.classLevelId
    ? readData(await supabase.from("class_levels").select("name").eq("school_id", r.schoolId).eq("id", first.classLevelId).maybeSingle())
    : null;
  return { ...first, className: level?.name ?? null };
}

/** The school's Classes in its own order, for "Class joined". */
export async function readClassChoices(supabase: ServerSupabase, schoolId: string): Promise<ClassChoice[]> {
  const rows = readData(await supabase.from("class_levels").select("id, name").eq("school_id", schoolId).order("sort_order")) ?? [];
  return rows.map((c) => ({ id: c.id, name: c.name }));
}

/** The corrections made to the child's first admission, newest first, each as one line with who made it, when and why. */
export async function readFirstAdmissionCorrections(supabase: ServerSupabase, r: { schoolId: string; studentId: string }): Promise<FirstAdmissionCorrection[]> {
  const rows =
    readData(
      await supabase
        .from("first_admission_corrections")
        .select("was_admitted_on, was_class_level_id, was_admitted_on_filled_in, was_class_level_filled_in, why, recorded_by, recorded_at")
        .eq("school_id", r.schoolId)
        .eq("student_id", r.studentId)
        .order("recorded_at", { ascending: false }),
    ) ?? [];
  if (rows.length === 0) return [];
  const people = [...new Set(rows.flatMap((x) => (x.recorded_by ? [x.recorded_by] : [])))];
  // A Class Rahat had filled in was never the school's word, and certificates never printed it, so the line leaves it out.
  const levels = [...new Set(rows.flatMap((x) => (x.was_class_level_id && !x.was_class_level_filled_in ? [x.was_class_level_id] : [])))];
  const [staff, classes] = await Promise.all([
    people.length > 0 ? supabase.from("staff").select("id, full_name").eq("school_id", r.schoolId).in("id", people).then(readData) : [],
    levels.length > 0 ? supabase.from("class_levels").select("id, name").eq("school_id", r.schoolId).in("id", levels).then(readData) : [],
  ]);
  const nameOf = new Map((staff ?? []).map((p) => [p.id, p.full_name] as const));
  const classOf = new Map((classes ?? []).map((c) => [c.id, c.name] as const));
  return rows.map((x) => ({
    line: W.corrected(
      (x.recorded_by && nameOf.get(x.recorded_by)) || null,
      istDayOf(x.recorded_at),
      W.wasValue(
        x.was_admitted_on,
        (!x.was_class_level_filled_in && x.was_class_level_id && classOf.get(x.was_class_level_id)) || null,
        x.was_admitted_on_filled_in,
      ),
      x.why,
    ),
  }));
}

/**
 * The child's certificates a correction leaves as they are, those the person
 * may read: each printed and still standing (not replaced by a later printed one),
 * and each still being signed, which is issued as it was sent.
 */
export async function readCertificatesLeftAsIs(supabase: ServerSupabase, r: { schoolId: string; studentId: string }): Promise<CertificateLeftAsIs> {
  const issues =
    readData(
      await supabase
        .from("issued_documents")
        .select("id, title, number, issued_on, pdf_file_id, replaces_id")
        .eq("school_id", r.schoolId)
        .eq("student_id", r.studentId)
        .eq("kind", "certificate")
        .order("issued_at"),
    ) ?? [];
  // Only a printed certificate replaces another: one still being signed, or never finished, leaves the old one standing.
  const replaced = new Set(issues.flatMap((i) => (i.pdf_file_id && i.replaces_id ? [i.replaces_id] : [])));
  const printed = issues.filter((i) => i.pdf_file_id && !replaced.has(i.id)).map((i) => W.certificate(i.title, i.number, i.issued_on));
  const unprinted = issues.filter((i) => !i.pdf_file_id);
  if (unprinted.length === 0) return { printed, signing: [] };
  const open =
    readData(
      await supabase
        .from("document_signings")
        .select("issue_id, sent_at")
        .eq("school_id", r.schoolId)
        .in("issue_id", unprinted.map((i) => i.id))
        .is("completed_at", null)
        .is("withdrawn_at", null)
        .order("sent_at"),
    ) ?? [];
  const title = new Map(unprinted.map((i) => [i.id, i.title] as const));
  return { printed, signing: open.map((g) => W.sentOn(title.get(g.issue_id) ?? "Certificate", istDayOf(g.sent_at))) };
}
