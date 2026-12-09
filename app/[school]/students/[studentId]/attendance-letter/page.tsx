/**
 * The letter to a child's family about an attendance rule (the owner's answer
 * 2a of 22 November 2026; docs/attendance-rules.md): where the child stands,
 * the warnings the family already had, and the letter Rahat drafted from the
 * register, which the Class teacher, the principal or the admin edits and
 * sends with one press, kept as the school's record of the warning. The Class
 * teacher's "Waiting for you" item and Your Class open it.
 *
 * Anyone else of the staff who opens it is told who the page is for and who
 * they are signed in as (#228), and sees nothing of the child's days; the
 * database refuses them anyway (record_attendance_warning()). A rule or a
 * place that changed since the link was made says so instead of a letter. A
 * failed read reaches the "couldn't load" screen (#75).
 */

import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import RefusalView from "@/components/app/RefusalView";
import { todayInIndia } from "@/lib/attendance/register";
import { draftLetter, familyWarnedLine, STAFF_RULE_WORDS } from "@/lib/attendance-rules/staff";
import { firstName } from "@/lib/notices/waiting-families";
import { PAGE_GUTTER, PROSE } from "@/lib/page-frame";
import { isAdminRole } from "@/lib/roles";
import { dayInWords } from "@/lib/school/dates";
import { refusalWords } from "@/lib/school/refusal";
import { isUuid } from "@/lib/school/sessions";
import { signedInAs } from "@/lib/school/signed-in-as";
import { staffForPage } from "@/lib/school/staff-actor";
import { readData } from "@/lib/supabase/read-guard";
import { schoolCalendars } from "../../../calendar-reads";
import { readSectionRules } from "../../../your-class/attendance-rules-read";
import { readMyClassSections } from "../../../your-class/read";
import LetterForm from "./LetterForm";

export const metadata: Metadata = { title: "Attendance letter" };

const PAGE = {
  heading: (first: string) => `Write to ${first}'s family`,
  back: (name: string) => `← ${name}`,
  backAria: (name: string) => `Back to ${name}`,
  gone: "This rule, or the child's place in its Class, changed since the link was made. Open the child's page to see where things stand now.",
  meets: (first: string) => `${first} is not close to the line or under it: there is nothing to warn the family about.`,
  classTeacher: (label: string) => `Class teacher, ${label}`,
};
const W = STAFF_RULE_WORDS;

export default async function AttendanceLetterPage({
  params,
  searchParams,
}: {
  params: Promise<{ school: string; studentId: string }>;
  searchParams: Promise<{ rule?: string | string[] }>;
}) {
  const { school, studentId } = await params;
  const { rule: asked } = await searchParams;
  if (!isUuid(studentId)) notFound();
  const actor = await staffForPage(school);
  if (!actor) notFound();
  const ruleId = typeof asked === "string" && isUuid(asked) ? asked : null;
  const today = todayInIndia();

  const place = readData(
    await actor.supabase
      .from("enrollments")
      .select("section_id, sections(class_level_id), students(full_name)")
      .eq("school_id", actor.schoolId)
      .eq("student_id", studentId)
      .lte("valid_from", today)
      .or(`valid_to.is.null,valid_to.gte.${today}`)
      .limit(1)
      .maybeSingle(),
  );
  if (!place?.students || !place.sections) notFound();
  const classLevelId = place.sections.class_level_id;
  const name = place.students.full_name;
  const first = firstName(name);

  // Who may write it is who record_attendance_warning() lets keep the warning: the child's Class
  // teacher, the principal, a Principal-kind in-charge of the child's Class (as
  // children_i_read_leave_of() reads it) and the admin. The in-charge is asked about this one child's
  // Class, never by reading every child they lead: a read stops at 1,000 rows.
  const [calendars, mine, leads, inCharge] = await Promise.all([
    schoolCalendars(actor.schoolId),
    readMyClassSections(actor),
    actor.supabase.rpc("schools_i_principal").then(readData),
    actor.role === "principal"
      ? actor.supabase
          .from("responsibility_assignments")
          .select("id")
          .eq("school_id", actor.schoolId)
          .eq("staff_id", actor.staffId)
          .eq("code", "in_charge")
          .contains("class_level_ids", [classLevelId])
          .lte("valid_from", today)
          .or(`valid_to.is.null,valid_to.gte.${today}`)
          .limit(1)
          .then(readData)
      : Promise.resolve([]),
  ]);
  const classTeacher = mine.some((s) => s.id === place.section_id);
  const mayWrite = classTeacher || isAdminRole(actor.role) || (leads ?? []).includes(actor.schoolId) || (inCharge ?? []).length > 0;
  if (!mayWrite) {
    const {
      data: { user },
    } = await actor.supabase.auth.getUser();
    const who = user ? await signedInAs(actor.supabase, user.id, actor.schoolId) : ({ as: "unknown" } as const);
    return <RefusalView words={refusalWords({ why: "warning_writers_only" }, who)} />;
  }
  const section = await readSectionRules(actor, place.section_id, today, calendars);
  const rule = section?.rules.find((r) => r.id === ruleId) ?? null;
  const child = rule?.children.find((c) => c.studentId === studentId) ?? null;

  return (
    <section className={`${PAGE_GUTTER} py-10 md:py-14`}>
      <Link href={`/${school}/students/${studentId}`} aria-label={PAGE.backAria(name)} className="text-[15px] text-muted underline decoration-muted/40 underline-offset-4 hover:text-text">
        {PAGE.back(name)}
      </Link>
      <h1 className="mt-3 font-heading text-[32px] font-semibold leading-[1.15] tracking-tight text-text">{PAGE.heading(first)}</h1>
      {!section || !rule || !child ? (
        <p className={`mt-4 text-[18px] leading-[1.55] text-text ${PROSE}`}>{PAGE.gone}</p>
      ) : (
        <>
          <div className={`mt-4 space-y-1 ${PROSE}`}>
            <p className="text-[16px] font-semibold text-text">{W.rule(W.kinds[rule.setBy], rule.minPercent, dayInWords(rule.countedUntil) ?? rule.countedUntil)}</p>
            <p className="text-[18px] text-text">
              {name}, {section.label}: {W.child(child.standing, child.toldAhead)}
            </p>
            {familyWarnedLine(child) ? <p className="text-[15px] text-muted">{familyWarnedLine(child)}</p> : null}
          </div>
          {child.standing.band !== "close" && child.standing.band !== "below" ? (
            <p className={`mt-6 text-[18px] text-text ${PROSE}`}>{PAGE.meets(first)}</p>
          ) : (
            <LetterForm
              school={school}
              ruleId={rule.id}
              studentId={studentId}
              band={child.standing.band}
              first={first}
              draft={draftLetter({
                child,
                rule,
                boardExam: rule.setBy === "board" && section.boardExam,
                today,
                signOff: [actor.fullName ?? "", classTeacher ? PAGE.classTeacher(section.label) : ""].filter(Boolean),
              })}
            />
          )}
        </>
      )}
    </section>
  );
}
