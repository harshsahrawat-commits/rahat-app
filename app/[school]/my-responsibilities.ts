/**
 * "Your responsibilities" on every staff home page (the owner, 26 October
 * 2026): everything the person holds today, so they know what is theirs and
 * can ask the admin to put right anything missing. The owner's example, for a
 * teacher:
 *   - Class teacher of 8-B
 *   - Subject teacher, Mathematics: 6-A, 6-C, 7-E and 8-B
 *   - In charge of the Robotics Club (a responsibility the school added)
 * The lines come from the same assignments School set-up shows on the
 * person's own page (admin/staff/work-read.ts), so the two never disagree.
 * The first line is the person's role in the school as the admin recorded
 * it: their post title (Principal, Vice Principal, TGT) when they have one,
 * else their kind of account (Office, Counsellor). So a Principal who teaches
 * nothing still sees what they are, not "Nothing is recorded for you yet"
 * (#447; the owner's choice (a), 31 October 2026).
 * After them, the departments the person is in (docs/departments.md): "Finance
 * department", or "Head of the Finance department", with the named jobs they
 * hold in it ("Payslips") beneath, for the switched-on departments only, since
 * one that is off does no work of its own.
 * Last, a bus the person is put on (busLines below).
 * Only what holds today is listed: the dates the admin gives decide it, so a
 * Class teacher of 8-B this year is Class teacher of 7-B next year with no
 * change here. A closed teaching group drops off at once, as it did before:
 * closing a group ends only its open assignments in the database, so one the
 * admin had already given a later end date would otherwise stay until then.
 *
 * Kept out of the page so a test can read it: vitest here cannot render a
 * component.
 */

import { isBuiltInResponsibility } from "@/lib/school/responsibilities";
import type { CrewJob } from "@/lib/transport/form";
import type { Turn } from "@/lib/transport/your-bus-read";
import { YOUR_BUS_WORDS } from "@/lib/transport/your-bus-words";
import { andList } from "./admin/subjects/copy";
import { isCurrent, type StaffWork } from "./admin/staff/work-read";

/**
 * One line of the list: what the person holds, and where, when it applies
 * somewhere in particular. In charge of a house, a club or a team, `group` is
 * the one whose page the line opens (./clubs/[studentGroupId]). `href` is the
 * page the line itself opens, when that is in no menu of theirs (Your bus).
 */
export type ResponsibilityLine = { key: string; what: string; where: string | null; group?: string; href?: string };

export type ResponsibilityWords = {
  classTeacherOf: (section: string) => string;
  subjectTeacher: (subject: string) => string;
  departmentMember: (department: string) => string;
  departmentHead: (department: string) => string;
};

/** A place in a switched-on department that holds today, and the named jobs in use the person holds in it. */
export type DepartmentPlace = {
  id: string;
  department: string;
  isHead: boolean;
  jobs: readonly string[];
  /** The department's place in the school's list (departments.sort_order). */
  order: number;
};

/**
 * The person's role in the school, for the first line: their post title when
 * the admin gave one, else the name of their kind of account; null when
 * neither is recorded.
 */
export function roleInSchool(staff: { designation: string | null; kind: string | null } | null): string | null {
  const title = staff?.designation?.trim();
  if (title) return title;
  return staff?.kind?.trim() || null;
}

/**
 * Whether a group's own name already ends with exactly its Sections in
 * brackets, as "Biology practical, batch 1 (11-A, 11-B)": then the card does
 * not add them a second time (#483).
 */
function nameEndsWithSections(name: string, sections: readonly { label: string }[]): boolean {
  const inside = /\(([^()]*)\)\s*$/.exec(name)?.[1];
  if (inside === undefined) return false;
  const named = inside.split(/\s*(?:,|\band\b)\s*/).filter(Boolean);
  return named.length === sections.length && sections.every((x) => named.includes(x.label));
}

/**
 * The person's responsibilities today, in the order the owner wrote them:
 * their role in the school (roleInSchool), then Class teacher, then each
 * subject they teach with its Sections, then their other responsibilities in
 * the school's own order (`order`, from the list in School set-up), then
 * their departments in the school's order of departments.
 */
export function responsibilityLines(
  work: StaffWork,
  words: ResponsibilityWords,
  order: ReadonlyMap<string, number>,
  today: string,
  role: string | null = null,
  departments: readonly DepartmentPlace[] = [],
): ResponsibilityLine[] {
  const duties = work.duties.filter((d) => isCurrent(d, today));
  const classTeacher = duties
    .filter((d) => isBuiltInResponsibility(d.code) && d.where)
    .sort((a, b) => a.where!.localeCompare(b.where!, "en", { numeric: true }))
    .map((d) => ({ key: d.id, what: words.classTeacherOf(d.where!), where: null }));

  // One line per subject, however many groups: a whole Section by its name,
  // a group of the school's own by its name and its Sections, all in the
  // school's order of Classes.
  const bySubject = new Map<string, { text: string; place: number }[]>();
  for (const t of work.teaching.filter((x) => isCurrent(x, today) && !x.closedOn)) {
    if (!t.subject) continue;
    const first = t.sectionList[0]?.place ?? Number.MAX_SAFE_INTEGER;
    const places = t.groupName
      ? [{ text: t.sectionList.length > 0 && !nameEndsWithSections(t.groupName, t.sectionList) ? `${t.groupName} (${t.sections})` : t.groupName, place: first }]
      : t.sectionList.map((x) => ({ text: x.label, place: x.place }));
    const list = bySubject.get(t.subject) ?? [];
    for (const p of places) if (!list.some((q) => q.text === p.text)) list.push(p);
    bySubject.set(t.subject, list);
  }
  const subjects = [...bySubject.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([subject, places]) => {
      const ordered = [...places].sort((a, b) => a.place - b.place || a.text.localeCompare(b.text));
      return {
        key: `subject:${subject}`,
        what: words.subjectTeacher(subject),
        where: ordered.length > 0 ? andList(ordered.map((p) => p.text)) : null,
      };
    });

  const rank = (code: string) => order.get(code) ?? Number.MAX_SAFE_INTEGER;
  const others = duties
    .filter((d) => !isBuiltInResponsibility(d.code))
    .sort((a, b) => rank(a.code) - rank(b.code) || a.label.localeCompare(b.label))
    .map((d) => ({ key: d.id, what: d.label, where: d.where, ...(d.studentGroupId ? { group: d.studentGroupId } : {}) }));

  const teams = [...departments]
    .sort((a, b) => a.order - b.order || a.department.localeCompare(b.department))
    .map((d) => ({
      key: `department:${d.id}`,
      what: d.isHead ? words.departmentHead(d.department) : words.departmentMember(d.department),
      where: d.jobs.length > 0 ? andList([...d.jobs].sort((a, b) => a.localeCompare(b))) : null,
    }));

  const roleLine = role ? [{ key: "role", what: role, where: null }] : [];
  return [...roleLine, ...classTeacher, ...subjects, ...others, ...teams];
}

/**
 * A teacher put on a bus: "Marshal of Bus 4", with the days, opening Your bus.
 * Today's turn, and one that begins within a week, so she knows before the
 * morning it starts (docs/transport.md, "Driver and Marshal").
 */
export function busLines(turns: readonly Turn[], words: { onBus: (job: CrewJob, bus: string) => string }, school: string): ResponsibilityLine[] {
  return turns.map((t) => ({ key: `bus:${t.busId}:${t.job}:${t.from}`, what: words.onBus(t.job, t.bus), where: YOUR_BUS_WORDS.days(t.from, t.to), href: `/${school}/your-bus` }));
}
