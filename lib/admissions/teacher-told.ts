/**
 * How the new-child email to the Class teacher went (docs/admissions.md, step
 * 12; #324; requests, R9), for the page the office lands on after admitting a
 * child or accepting an application. It rides in the address as one word
 * (?teacher=), as the parent's sign-in does (./parent-sign-in-arrival.ts),
 * because nothing stored on the page can tell it. Pure, for the forms and the
 * pages.
 */

/** `no_class_teacher` also stands for one who has left or has not joined the school yet (#1760), so its words say "at work". */
export type TeacherTold = "sent" | "no_class_teacher" | "not_sent";

export const TEACHER_TOLD_WORDS: Record<TeacherTold, string> = {
  sent: "Their Class teacher was emailed about the new child.",
  no_class_teacher: "Their Section has no Class teacher at work yet, so nobody was emailed about the new child.",
  not_sent: "Couldn't email their Class teacher about the new child. Tell them another way.",
};

/**
 * How the correction went when an admission was taken back as entered in
 * error (#575): the same three outcomes, said on the page the office lands on
 * (?corrected=).
 */
export const TEACHER_CORRECTED_WORDS: Record<TeacherTold, string> = {
  sent: "The Class teacher was emailed that the child is not joining after all. Please tell the family yourself.",
  no_class_teacher: "The Section has no Class teacher at work yet, so nobody was emailed a correction. Please tell the family yourself.",
  not_sent: "Couldn't email the Class teacher that the child is not joining. Tell them another way, and tell the family.",
};

/** The word read back from the address, or null for anything that isn't one. */
export function teacherToldFrom(value: string | string[] | undefined): TeacherTold | null {
  return value === "sent" || value === "no_class_teacher" || value === "not_sent" ? value : null;
}
