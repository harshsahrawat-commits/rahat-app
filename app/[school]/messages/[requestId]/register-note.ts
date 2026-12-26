/**
 * The attendance register offer on a family's absence note, for the
 * conversation's page (./page.tsx): "Add note" on a reason, "Mark present" on
 * a correction, to whoever takes the child's attendance register that day and
 * to nobody else. Its own file so that the one database question deciding who
 * has it, may_take_register(), is tested (./register-note.test.ts): without it
 * every office clerk who opens a family's reason would be offered a button the
 * register then refuses (#934).
 */

import { todayInIndia } from "@/lib/attendance/register";
import { dayName, isAbsenceNote, registerOffer, type RegisterOffer } from "@/lib/requests/absence";
import type { RequestMessage, RequestSummary } from "@/lib/requests/read";
import type { StaffActor } from "@/lib/school/staff-actor";
import { readData } from "@/lib/supabase/read-guard";

/**
 * What a family's absence note offers about the day's register, from the
 * mark as it stands, to whoever takes the child's register on that day
 * (may_take_register(); audit F-046), whomever the note was sent to, their
 * own family's note included (#934); null for any other conversation and
 * for anyone else. A failed read throws, as every page read does.
 */
export async function registerFor(
  actor: Pick<StaffActor, "supabase" | "schoolId" | "staffId">,
  r: RequestSummary,
  child: string | null,
  messages: readonly RequestMessage[],
): Promise<{ offer: RegisterOffer; where: { sectionId: string; studentId: string; day: string } | null; dayLabel: string } | null> {
  // Whoever takes the child's register that day has the offer, below, whomever the note was sent to: a Class
  // teacher keeps it on a note their own family sent, which Rahat sends to the office (#934; no co-Class teacher, #1567).
  if (!isAbsenceNote(r) || !child) return null;
  const today = todayInIndia();
  const mark = readData(
    await actor.supabase
      .from("attendance")
      .select("section_id, status, notes")
      .eq("school_id", actor.schoolId)
      .eq("student_id", child)
      .eq("day", r.aboutOn)
      .maybeSingle(),
  );
  // The buttons follow the child's own register on that day: the Section of
  // the mark, or of the child's place that day while nobody has marked them.
  const sectionId =
    mark?.section_id ??
    readData(
      await actor.supabase
        .from("enrollments")
        .select("section_id")
        .eq("school_id", actor.schoolId)
        .eq("student_id", child)
        .lte("valid_from", r.aboutOn)
        .or(`valid_to.is.null,valid_to.gte.${r.aboutOn}`)
        .limit(1)
        .maybeSingle(),
    )?.section_id;
  if (!sectionId || !readData(await actor.supabase.rpc("may_take_register", { p_section: sectionId, p_day: r.aboutOn }))) return null;
  const reason = messages.find((m) => m.side === "asker")?.body ?? null;
  return {
    offer: registerOffer(r, mark, reason, today, actor.staffId),
    where: mark ? { sectionId: mark.section_id, studentId: child, day: r.aboutOn } : null,
    dayLabel: dayName(r.aboutOn, today),
  };
}
