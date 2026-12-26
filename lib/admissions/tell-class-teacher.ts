/**
 * Telling a child's Class teacher (docs/admissions.md, step 12). When the
 * office admits a child straight into a Section ("Admit a child", or accepting
 * an application), the Section's Class teacher on the child's first day gets a
 * short email (lib/email/new-child.ts).
 *
 * Best effort, like the parent's welcome: the child is admitted whatever
 * happens here, and the teacher's home page shows the child under "New in
 * your classes" anyway. Nothing here throws. A Section with no Class teacher,
 * one who has left, or one whose own joining day is still ahead (#1760: they
 * read no child before it, #1580), means no email. The address is the one the teacher
 * signs in with, read from the sign-in itself because a person may change it
 * (as for parents, parent-sign-in-state.ts); a teacher without a sign-in is
 * written to at the email the school recorded, without the line about their
 * Rahat home.
 *
 * Every read is the office's own: the school's staff read places, Sections,
 * sessions, responsibilities and the staff list.
 *
 * How it went is answered to the office, not thrown away (#324; requests,
 * R9): the ledger gets it (student.class_teacher_told, ids and the outcome,
 * never an address), and the page the office lands on after admitting says it
 * (./teacher-told.ts), so a failed email is told another way.
 *
 * When the office takes an admission back as entered in error (#575), the
 * Section's Class teacher gets one short correction
 * (lib/email/child-not-joining.ts; the owner, 20 November 2026), found the
 * same way and answered to the office the same way
 * (student.class_teacher_corrected). If the Section got another Class teacher
 * in between, the correction goes to the one who holds it now: the child is
 * on their lists. The family is not written to: the office tells them.
 */

import { todayInIndia } from "@/lib/attendance/register";
import { formatDate } from "@/lib/dates";
import { sendChildNotJoiningEmail } from "@/lib/email/child-not-joining";
import { sendNewChildEmail } from "@/lib/email/new-child";
import { recordEvent } from "@/lib/events";
import { sectionLabel } from "@/lib/school/labels";
import type { StaffActor } from "@/lib/school/staff-actor";
import { signInAddress } from "./parent-sign-in-state";

import type { TeacherTold } from "./teacher-told";

export type { TeacherTold } from "./teacher-told";

type Child = { studentId: string; sectionId: string; childName: string };

/** Tells the Class teacher, and writes how it went in the ledger. */
export async function tellClassTeacher(actor: Pick<StaffActor, "supabase" | "schoolId" | "staffId">, child: Child): Promise<TeacherTold> {
  const told = await emailClassTeacher(actor, child);
  await recordEvent(actor.supabase, {
    schoolId: actor.schoolId,
    actorId: actor.staffId,
    entityType: "student",
    entityId: child.studentId,
    action: "student.class_teacher_told",
    payload: { section_id: child.sectionId, told },
  });
  return told;
}

async function emailClassTeacher(
  actor: Pick<StaffActor, "supabase" | "schoolId">,
  { studentId, sectionId, childName }: Child,
): Promise<TeacherTold> {
  const { supabase, schoolId } = actor;
  try {
    const [place, section, school] = await Promise.all([
      supabase
        .from("enrollments")
        .select("valid_from, session_id")
        .eq("school_id", schoolId)
        .eq("student_id", studentId)
        .eq("section_id", sectionId)
        .is("valid_to", null)
        .maybeSingle(),
      supabase.from("sections").select("name, class_levels(name, short_name)").eq("id", sectionId).eq("school_id", schoolId).maybeSingle(),
      supabase.from("schools").select("name").eq("id", schoolId).maybeSingle(),
    ]);
    if (place.error || section.error || school.error) throw place.error ?? section.error ?? school.error;
    if (!place.data || !section.data?.class_levels) return "not_sent";
    const firstDay = place.data.valid_from;

    // The Class teacher on the child's first day, or today when that has passed.
    const today = todayInIndia();
    const [teacher, session] = await Promise.all([
      classTeacherToWrite(actor, sectionId, firstDay > today ? firstDay : today),
      supabase.from("academic_sessions").select("starts_on").eq("id", place.data.session_id).eq("school_id", schoolId).maybeSingle(),
    ]);
    if (session.error) throw session.error;
    if (typeof teacher === "string") return teacher;

    const sent = await sendNewChildEmail({
      to: teacher.to,
      teacherName: teacher.fullName,
      childName,
      section: sectionLabel({ name: section.data.class_levels.name, shortName: section.data.class_levels.short_name }, section.data.name),
      school: school.data?.name ?? "",
      firstDay: formatDate(firstDay),
      later: firstDay > today,
      midSession: session.data?.starts_on !== undefined && firstDay > session.data.starts_on,
      signsIn: teacher.signsIn,
    });
    return sent.ok ? "sent" : "not_sent";
  } catch (e) {
    console.error("[tell-class-teacher] couldn't tell the Class teacher:", e);
    return "not_sent";
  }
}

type Teacher = { to: string; fullName: string; signsIn: boolean };

/**
 * Who to write to as a Section's Class teacher on a day: the latest holder
 * that day who has not left by it and has joined by today, when the email
 * would reach them (#1760; the admin account works before its joining day), at
 * the address they sign in with, or the school's record of their email. Throws on a failed read; its callers catch.
 */
async function classTeacherToWrite(
  { supabase, schoolId }: Pick<StaffActor, "supabase" | "schoolId">,
  sectionId: string,
  on: string,
): Promise<Teacher | Exclude<TeacherTold, "sent">> {
  const held = await supabase
    .from("responsibility_assignments")
    .select("staff_id")
    .eq("school_id", schoolId)
    .eq("code", "class_teacher")
    .eq("section_id", sectionId)
    .lte("valid_from", on)
    .or(`valid_to.is.null,valid_to.gte.${on}`)
    .order("valid_from", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (held.error) throw held.error;
  if (!held.data) return "no_class_teacher";
  const teacher = await supabase
    .from("staff")
    .select("full_name, email, user_id, role, joined_on, left_on")
    .eq("id", held.data.staff_id)
    .eq("school_id", schoolId)
    .maybeSingle();
  if (teacher.error) throw teacher.error;
  if (!teacher.data || (teacher.data.left_on && teacher.data.left_on < on)) return "no_class_teacher";
  if (teacher.data.role !== "admin" && teacher.data.joined_on && teacher.data.joined_on > todayInIndia()) return "no_class_teacher";
  const signsIn = teacher.data.user_id !== null;
  const to = (signsIn ? await signInAddress(teacher.data.user_id!) : null) ?? teacher.data.email;
  if (!to) return "not_sent";
  return { to, fullName: teacher.data.full_name ?? "", signsIn };
}

type TakenBack = {
  studentId: string;
  /** The Section the child was placed in. */
  sectionId: string;
  childName: string;
  /** The first day the place was to begin, as the database answered it. */
  firstDay: string;
};

/**
 * Tells the Class teacher a child is not joining after all, once the
 * admission is taken back, and writes how it went in the ledger. Never
 * throws: the admission is already taken back.
 */
export async function tellClassTeacherTakenBack(actor: Pick<StaffActor, "supabase" | "schoolId" | "staffId">, child: TakenBack): Promise<TeacherTold> {
  const told = await emailCorrection(actor, child);
  await recordEvent(actor.supabase, {
    schoolId: actor.schoolId,
    actorId: actor.staffId,
    entityType: "student",
    entityId: child.studentId,
    action: "student.class_teacher_corrected",
    payload: { section_id: child.sectionId, told },
  });
  return told;
}

async function emailCorrection(actor: Pick<StaffActor, "supabase" | "schoolId">, { sectionId, childName, firstDay }: TakenBack): Promise<TeacherTold> {
  const { supabase, schoolId } = actor;
  try {
    const [section, school] = await Promise.all([
      supabase.from("sections").select("name, class_levels(name, short_name)").eq("id", sectionId).eq("school_id", schoolId).maybeSingle(),
      supabase.from("schools").select("name").eq("id", schoolId).maybeSingle(),
    ]);
    if (section.error || school.error) throw section.error ?? school.error;
    if (!section.data?.class_levels) return "not_sent";
    // The Section's Class teacher by the new-child email's rule: on the first day, or today when that has passed.
    // Whoever holds the Section then has the child on their lists, also when it was someone else who was first told.
    const today = todayInIndia();
    const teacher = await classTeacherToWrite(actor, sectionId, firstDay > today ? firstDay : today);
    if (typeof teacher === "string") return teacher;
    const sent = await sendChildNotJoiningEmail({
      to: teacher.to,
      teacherName: teacher.fullName,
      childName,
      section: sectionLabel({ name: section.data.class_levels.name, shortName: section.data.class_levels.short_name }, section.data.name),
      school: school.data?.name ?? "",
      signsIn: teacher.signsIn,
    });
    return sent.ok ? "sent" : "not_sent";
  } catch (e) {
    console.error("[tell-class-teacher] couldn't send the Class teacher the correction:", e);
    return "not_sent";
  }
}
