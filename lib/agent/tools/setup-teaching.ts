/**
 * The admin's School set-up for who teaches what (the Rahat bar, pull request
 * 14, School set-up part 2; docs/school-architecture.md, parts 6 and 7): a
 * read of who teaches each subject to each whole Section and each group the
 * admin made (with, for one such group, the children in it), and cards for
 * the "Who teaches what" page's own steps: a group made, given another
 * Section, given its children (ticked in or out, the My calendar plan, pull
 * request 7) or closed; a teacher given a group from a day, or their teaching
 * of it ended on their last day.
 *
 * "Give Sunita Mathematics for 8-A from Monday" proposes the card "Sunita
 * Teacher Test teaches Mathematics for 8-A", which changes nothing until the
 * admin presses Approve (lib/agent/changes/setup-teaching.ts and
 * ./setup-teaching-run.ts there).
 *
 * School set-up is the admin's, as its pages are: anyone else is told so
 * plainly. Every read and every change runs under the admin's own sign-in.
 *
 * The reads are handed in, so the tests run without a database.
 */

import { z } from "zod";
import { readSectionsWithLabels } from "@/app/[school]/admin/structure-reads";
import { readAssignments, readGroupMembers, readGroupSections, readGroups, readPlacedChildren } from "@/app/[school]/admin/teaching/read";
import { formatDate } from "@/lib/dates";
import { endsAfter, firstToStart } from "@/lib/school/still-running";
import { readData } from "@/lib/supabase/read-guard";
import {
  ADD_GROUP_SECTION_TOOL,
  andWords,
  ASSIGN_TEACHER_TOOL,
  CLOSE_GROUP_TOOL,
  END_TEACHING_TOOL,
  GROUP_CHILDREN_TOOL,
  GroupChildren,
  GroupClose,
  GroupMake,
  GroupSectionAdd,
  MAKE_GROUP_TOOL,
  MOST_GROUP_CHILDREN,
  SETUP_TEACHING_TITLES,
  TeacherAssign,
  TeachingEnd,
} from "../changes/setup-teaching";
import { findSection, type StaffToolContext } from "./context";
import { card, not, notTheAdmin, REAL_SETUP_READS, SESSION, sessionNamed, squash, type SetupReads } from "./setup";
import type { AnyRahatTool, RahatTool, ToolOutcome } from "./shape";

export type TeachSection = { id: string; label: string; classId: string; className: string };
export type TeachGroup = { id: string; kind: "whole_section" | "custom"; name: string | null; subjectId: string; closedOn: string | null; sectionIds: string[] };
export type TeachAssignment = { id: string; staffId: string; groupId: string; from: string; to: string | null };
export type TeachSubject = { id: string; name: string; shortName: string | null; archived: boolean };
/** A child placed in one of a group's Sections on a day. */
export type TeachChild = { id: string; name: string; sectionId: string };
/** A member of staff; teachable when they can sign in and have not left, as the page's choice of teacher holds. */
export type TeachPerson = { id: string; name: string; teachable: boolean };

export type SetupTeachingReads = Pick<SetupReads, "sessions"> & {
  sections(ctx: StaffToolContext, sessionId: string): Promise<TeachSection[]>;
  /** One session's teaching groups, open and closed, with the Sections each draws from. */
  groups(ctx: StaffToolContext, sessionId: string): Promise<TeachGroup[]>;
  /** Every teaching assignment of the school, newest first. */
  assignments(ctx: StaffToolContext): Promise<TeachAssignment[]>;
  subjects(ctx: StaffToolContext): Promise<TeachSubject[]>;
  staff(ctx: StaffToolContext): Promise<TeachPerson[]>;
  /** The children placed on a day in a group's Sections, and the ones in the group then or from a later day. */
  children(ctx: StaffToolContext, sessionId: string, group: TeachGroup, day: string): Promise<{ placed: TeachChild[]; members: string[] }>;
};

export const REAL_SETUP_TEACHING_READS: SetupTeachingReads = {
  sessions: REAL_SETUP_READS.sessions,
  async sections(ctx, sessionId) {
    return (await readSectionsWithLabels(ctx.db, ctx.schoolId, sessionId)).map((s) => ({ id: s.id, label: s.label, classId: s.classLevelId, className: s.className }));
  },
  async groups(ctx, sessionId) {
    // As the page reads them, page by page.
    const [groups, links] = await Promise.all([readGroups(ctx.db, ctx.schoolId, sessionId), readGroupSections(ctx.db, ctx.schoolId, sessionId)]);
    return groups.map((g) => ({
      id: g.id,
      kind: g.kind === "custom" ? ("custom" as const) : ("whole_section" as const),
      name: g.name,
      subjectId: g.subject_id,
      closedOn: g.closed_on,
      sectionIds: links.filter((l) => l.teaching_group_id === g.id).map((l) => l.section_id),
    }));
  },
  async assignments(ctx) {
    return (await readAssignments(ctx.db, ctx.schoolId)).map((a) => ({ id: a.id, staffId: a.staff_id, groupId: a.teaching_group_id, from: a.valid_from, to: a.valid_to }));
  },
  async subjects(ctx) {
    const rows = readData(await ctx.db.from("subjects").select("id, name, short_name, archived_at").eq("school_id", ctx.schoolId).order("name")) ?? [];
    return rows.map((s) => ({ id: s.id, name: s.name, shortName: s.short_name, archived: s.archived_at !== null }));
  },
  async staff(ctx) {
    const [staff, kinds] = await Promise.all([
      ctx.db.from("staff").select("id, full_name, email, kind_id, left_on").eq("school_id", ctx.schoolId),
      ctx.db.from("staff_kinds").select("id, no_sign_in").eq("school_id", ctx.schoolId),
    ]);
    const signsIn = new Set((readData(kinds) ?? []).filter((k) => !k.no_sign_in).map((k) => k.id));
    return (readData(staff) ?? [])
      .map((s) => ({ id: s.id, name: s.full_name ?? s.email ?? "", teachable: s.left_on === null && s.kind_id !== null && signsIn.has(s.kind_id) }))
      .sort((a, b) => a.name.localeCompare(b.name));
  },
  async children(ctx, sessionId, group, day) {
    // As the page reads them for its ticks.
    const [placed, members] = await Promise.all([readPlacedChildren(ctx.db, ctx.schoolId, sessionId, group.sectionIds, day), readGroupMembers(ctx.db, ctx.schoolId, [group.id], day)]);
    return { placed: placed.map((c) => ({ id: c.student_id, name: c.full_name, sectionId: c.section_id })), members: [...new Set(members.map((m) => m.student_id))] };
  },
};

/** Past this many rows the read asks for a Section or a teacher rather than list them all. */
const MOST_ROWS = 400;
const DATE = z.iso.date().nullable();
const PERSON = z.string().trim().min(1).max(80);
const TITLES = new Set(["mr", "mrs", "ms", "miss", "dr", "sir", "madam", "maam"]);

/** A person as the admin names them: their full name, or words of it that fit one person only ("Sunita", "Mrs Sunita"). */
export function personNamed<T extends { name: string }>(all: readonly T[], asked: string): T | T[] {
  const key = squash(asked);
  const exact = all.filter((p) => squash(p.name) === key);
  if (exact.length === 1) return exact[0]!;
  // "ma'am" is one word, not "ma" and an "am" that fits nobody (#734).
  const words = asked.normalize("NFC").toLowerCase().replace(/\bma['’]am\b/gu, "maam").split(/[^\p{L}\p{M}\p{N}]+/u).filter((w) => w && !TITLES.has(w));
  if (words.length === 0) return [];
  const fits = all.filter((p) => {
    const own = p.name.normalize("NFC").toLowerCase().split(/[^\p{L}\p{M}\p{N}]+/u);
    return words.every((w) => own.includes(w));
  });
  return fits.length === 1 ? fits[0]! : fits;
}

export function setupTeachingTools(ctx: StaffToolContext, reads: SetupTeachingReads = REAL_SETUP_TEACHING_READS): AnyRahatTool[] {
  /** Everything one session's teaching is read from, with each group's words. */
  async function session(asked: string | null) {
    const s = sessionNamed(await reads.sessions(ctx), asked);
    if (!("id" in s)) return s;
    const [sections, groups, assignments, subjects, staff] = await Promise.all([reads.sections(ctx, s.id), reads.groups(ctx, s.id), reads.assignments(ctx), reads.subjects(ctx), reads.staff(ctx)]);
    const label = new Map(sections.map((x) => [x.id, x.label] as const));
    const subject = new Map(subjects.map((x) => [x.id, x.name] as const));
    const person = new Map(staff.map((p) => [p.id, p.name] as const));
    const groupIds = new Set(groups.map((g) => g.id));
    const mine = assignments.filter((a) => groupIds.has(a.groupId));
    /** "Mathematics for 4-A" for Rahat's group, the admin's own name for theirs. */
    const what = (g: TeachGroup) => (g.kind === "custom" ? (g.name ?? "") : `${subject.get(g.subjectId) ?? ""} for ${g.sectionIds.map((id) => label.get(id) ?? "").join(", ")}`);
    /** A teacher holds a group through their last day; every teacher of a closed group is earlier (the page, #400). */
    const teachesNow = (a: TeachAssignment, g: TeachGroup) => g.closedOn === null && (a.to === null || a.to >= ctx.today);
    const teachersOf = (g: TeachGroup) => mine.filter((a) => a.groupId === g.id && teachesNow(a, g));
    return { s, sections, groups, mine, subjects, staff, label, subject, person, what, teachesNow, teachersOf };
  }
  type Read = Exclude<Awaited<ReturnType<typeof session>>, ToolOutcome>;

  const since = (a: TeachAssignment) => (a.to === null ? `from ${formatDate(a.from)}` : `${formatDate(a.from)} to ${formatDate(a.to)}`);
  const noSection = (r: Read, asked: string | null): ToolOutcome => ({
    output: { notFound: asked ? `No Section called "${asked}" in ${r.s.name}.` : "Ask the admin which Section.", sections: r.sections.map((x) => x.label) },
    line: "Which Section?",
  });
  const subjectNamed = (all: readonly TeachSubject[], asked: string) => {
    const key = squash(asked);
    const found = all.filter((x) => squash(x.name) === key || (x.shortName !== null && squash(x.shortName) === key));
    return found.length === 1 ? found[0]! : null;
  };

  /** The group the admin names: one of their own by its name, or Rahat's for a subject and a Section. */
  function groupNamed(r: Read, a: { group: string | null; subject: string | null; section: string | null }): TeachGroup | ToolOutcome {
    const open = r.groups.filter((g) => g.closedOn === null);
    if (a.group) {
      const own = open.filter((g) => g.kind === "custom" && squash(g.name ?? "") === squash(a.group!));
      if (own.length === 1) return own[0]!;
      // "Mathematics for 4-A" names Rahat's group for a subject and a Section.
      const m = /^(.+?)\s+(?:for|of)\s+(.+)$/i.exec(a.group.trim());
      if (!m || a.subject || a.section) return { output: { notFound: `No open group called "${a.group}" in ${r.s.name}.`, groups: open.filter((g) => g.kind === "custom").map((g) => g.name) }, line: "Which group?" };
      return groupNamed(r, { group: null, subject: m[1]!, section: m[2]! });
    }
    if (!a.subject || !a.section) return not("Ask the admin which group: a subject and a Section (Mathematics for 4-A), or the name of a group they made.", "Which group?");
    const sj = subjectNamed(r.subjects, a.subject);
    if (!sj) return { output: { notFound: `No subject called "${a.subject}".`, subjects: r.subjects.filter((x) => !x.archived).map((x) => x.name) }, line: "Which subject?" };
    const x = findSection(r.sections, a.section);
    if (!x) return noSection(r, a.section);
    const g = open.find((y) => y.kind === "whole_section" && y.subjectId === sj.id && y.sectionIds.includes(x.id));
    if (g) return g;
    const own = open.filter((y) => y.kind === "custom" && y.subjectId === sj.id && y.sectionIds.includes(x.id)).map((y) => y.name);
    return {
      output: {
        notFound: `${sj.name} is not taught to the whole of ${x.label} in ${r.s.name}${own.length > 0 ? `: it is taught in the groups ${own.join(", ")}. Ask the admin which one.` : ". Set it under Subjects first, or make a group for it."}`,
      },
      line: "No such group",
    };
  }

  /** A member of staff who can be given a group, as the page's choice of teacher holds. */
  function teacherNamed(r: Read, asked: string | null): TeachPerson | ToolOutcome {
    if (!asked) return not("Ask the admin which teacher.", "Which teacher?");
    const found = personNamed(r.staff, asked);
    if (Array.isArray(found)) {
      return found.length > 1
        ? { output: { several: `More than one person on the staff fits "${asked}": ask the admin which.`, people: found.slice(0, 10).map((p) => p.name) }, line: "Which person?" }
        : { output: { notFound: `No one on the staff is called "${asked}".` }, line: "Who?" };
    }
    return found;
  }

  /** The day a group's children are ticked for: today, or the session's first day while it is to come; null once it is over. */
  const tickDay = (r: Read) => (ctx.today > r.s.endsOn ? null : ctx.today < r.s.startsOn ? r.s.startsOn : ctx.today);

  /** The children placed in a group's Sections on that day, as "Name (4-A)", and those in it. */
  async function childrenOf(r: Read, g: TeachGroup, day: string) {
    const got = await reads.children(ctx, r.s.id, g, day);
    const order = new Map(r.sections.map((x, i) => [x.id, i] as const));
    const placed = [...got.placed].sort((a, b) => (order.get(a.sectionId) ?? 0) - (order.get(b.sectionId) ?? 0) || a.name.localeCompare(b.name));
    const shown = (c: TeachChild) => `${c.name} (${r.label.get(c.sectionId) ?? ""})`;
    return { placed, members: new Set(got.members), shown };
  }

  /**
   * The children the admin names among those placed in a group's Sections: a
   * child's name ("Aarav Sharma", or "Aarav Sharma (4-A)" when two share it),
   * or one of the group's Sections for every child placed in it.
   */
  function childrenNamed(r: Read, g: TeachGroup, placed: readonly TeachChild[], asked: readonly string[], shown: (c: TeachChild) => string): TeachChild[] | ToolOutcome {
    const picked: TeachChild[] = [];
    const take = (c: TeachChild) => {
      if (!picked.includes(c)) picked.push(c);
    };
    const ownSections = r.sections.filter((x) => g.sectionIds.includes(x.id));
    for (const words of asked) {
      const whole = findSection(ownSections, words);
      if (whole) {
        placed.filter((c) => c.sectionId === whole.id).forEach(take);
        continue;
      }
      // "Aarav Sharma (4-A)" names the one in 4-A.
      const m = /^(.+?)\s*\(([^()]+)\)\s*$/.exec(words);
      const inSection = m ? findSection(ownSections, m[2]!) : null;
      const among = inSection ? placed.filter((c) => c.sectionId === inSection.id) : placed;
      const found = personNamed(among, inSection ? m![1]! : words);
      if (!Array.isArray(found)) {
        take(found);
        continue;
      }
      return found.length > 1
        ? { output: { several: `More than one child in ${g.name}'s Sections fits "${words}": ask the admin which.`, children: found.slice(0, 10).map(shown) }, line: "Which child?" }
        : { output: { notFound: `No child called "${words}" is placed in ${andWords(ownSections.map((x) => x.label))} today.` }, line: "Which child?" };
    }
    return picked;
  }

  const read: RahatTool<{ session: string | null; section: string | null; teacher: string | null; group: string | null }> = {
    name: "who_teaches_what",
    does: "read",
    description:
      "Who teaches what, as School set-up holds it, for a session (the current one by default): each Section's subjects taught to the whole Section with their teachers now, the groups the admin made (for a chosen subject, a practical batch or extra lessons) with the Sections their children come from and their teachers, and the groups with no teacher. With section, only that Section's; with teacher, what that person teaches now and taught earlier; with group, one group the admin made, with the children in it. Only for the school's admin.",
    input: z.object({
      session: SESSION.nullable().describe('The session as the school names it ("2026-27"), or null for the current one'),
      section: z.string().trim().min(1).max(40).nullable().describe('A Section\'s label ("4-A"), or null'),
      teacher: PERSON.nullable().describe("A teacher's name, or null"),
      group: z.string().trim().min(1).max(60).nullable().describe("The name of a group the admin made, for its children; or null"),
    }),
    async run(a) {
      const no = notTheAdmin(ctx);
      if (no) return no;
      const r = await session(a.session);
      if ("output" in r) return r;
      const byId = new Map(r.groups.map((g) => [g.id, g] as const));
      const names = (g: TeachGroup) => r.teachersOf(g).map((t) => `${r.person.get(t.staffId) ?? ""} (${since(t)})`);

      if (a.group) {
        const own = r.groups.filter((g) => g.kind === "custom");
        const g = own.find((x) => x.closedOn === null && squash(x.name ?? "") === squash(a.group!)) ?? own.find((x) => squash(x.name ?? "") === squash(a.group!));
        if (!g) return { output: { notFound: `No group the admin made is called "${a.group}" in ${r.s.name}.`, groups: own.filter((x) => x.closedOn === null).map((x) => x.name) }, line: "Which group?" };
        const about = { group: g.name, subject: r.subject.get(g.subjectId) ?? "", from: g.sectionIds.map((id) => r.label.get(id) ?? "").filter(Boolean) };
        if (g.closedOn) return { output: { ...about, closed: formatDate(g.closedOn) }, line: `${g.name}: closed` };
        const day = tickDay(r);
        if (!day) return { output: { ...about, teachers: names(g), children: `${r.s.name} is over: its groups' children are not chosen any more.` }, line: `${g.name}: session over` };
        const c = await childrenOf(r, g, day);
        const inIt = c.placed.filter((x) => c.members.has(x.id));
        const gone = [...c.members].filter((id) => !c.placed.some((x) => x.id === id)).length;
        return {
          output: {
            ...about,
            teachers: names(g),
            ...(day > ctx.today ? { childrenFrom: formatDate(day) } : {}),
            children: inIt.length === 0 ? "None ticked yet: its notices and meetings reach no family until the admin ticks its children." : inIt.slice(0, MOST_ROWS).map(c.shown),
            ...(inIt.length > MOST_ROWS ? { more: `and ${inIt.length - MOST_ROWS} more` } : {}),
            ...(gone > 0 ? { noLongerInItsSections: gone } : {}),
            couldBeTicked: c.placed.length,
          },
          line: `${g.name}: ${inIt.length} children`,
        };
      }

      if (a.teacher) {
        const t = teacherNamed(r, a.teacher);
        if ("output" in t) return t;
        const theirs = r.mine.filter((x) => x.staffId === t.id);
        const now = theirs.filter((x) => r.teachesNow(x, byId.get(x.groupId)!));
        const earlier = theirs.filter((x) => !now.includes(x));
        return {
          output: {
            teacher: t.name,
            session: r.s.name,
            teachesNow: now.map((x) => `${r.what(byId.get(x.groupId)!)} (${since(x)})`),
            ...(earlier.length > 0 ? { earlier: earlier.slice(0, 30).map((x) => `${r.what(byId.get(x.groupId)!)} (${since(x)})`) } : {}),
            ...(t.teachable ? {} : { cannotBeGivenAGroup: "They can't sign in, or have left, so School set-up can't give them a group." }),
          },
          line: `${t.name}: ${now.length} groups`,
        };
      }

      let sections = r.sections;
      if (a.section) {
        const x = findSection(r.sections, a.section);
        if (!x) return noSection(r, a.section);
        sections = r.sections.filter((y) => y.id === x.id);
      }
      const shown = new Set(sections.map((x) => x.id));
      const open = r.groups.filter((g) => g.closedOn === null);
      const whole = open.filter((g) => g.kind === "whole_section" && g.sectionIds.some((id) => shown.has(id)));
      const own = r.groups.filter((g) => g.kind === "custom" && (a.section ? g.sectionIds.some((id) => shown.has(id)) : true));
      const untaught = [...whole, ...own.filter((g) => g.closedOn === null)].filter((g) => r.teachersOf(g).length === 0).map(r.what);
      if (whole.length + own.length > MOST_ROWS) {
        return {
          output: { session: r.s.name, groups: whole.length + own.length, withoutATeacher: untaught.slice(0, 100), tooManyToList: "Ask about a Section or a teacher by name." },
          line: `${whole.length + own.length} groups`,
        };
      }
      return {
        output: {
          session: r.s.name,
          sections: sections.map((x) => ({
            section: x.label,
            subjects: whole
              .filter((g) => g.sectionIds.includes(x.id))
              .map((g) => ({ subject: r.subject.get(g.subjectId) ?? "", teachers: names(g) }))
              .sort((p, q) => p.subject.localeCompare(q.subject))
              .map((p) => `${p.subject}: ${p.teachers.length > 0 ? p.teachers.join(", ") : "no teacher yet"}`),
          })),
          groupsTheAdminMade: own.map((g) => ({
            name: g.name,
            subject: r.subject.get(g.subjectId) ?? "",
            from: g.sectionIds.map((id) => r.label.get(id) ?? "").filter(Boolean),
            ...(g.closedOn ? { closed: formatDate(g.closedOn) } : { teachers: names(g) }),
          })),
          withoutATeacher: untaught,
        },
        line: `${whole.length + own.length} groups, ${untaught.length} with no teacher`,
      };
    },
  };

  type GroupAsk = {
    do: "make" | "add_section" | "children" | "close";
    session: string | null;
    group: string | null;
    subject: string | null;
    name: string | null;
    sections: string[] | null;
    section: string | null;
    add: string[] | null;
    remove: string[] | null;
  };

  const changeGroup: RahatTool<GroupAsk> = {
    name: "change_teaching_group",
    does: "draft",
    description: [
      "Proposes, as a card, one of the \"Who teaches what\" page's steps on the teaching groups the admin makes for a chosen subject, a practical taught in batches or extra lessons (an Olympiad batch, a remedial class): make one (its subject, its name, such as \"Sanskrit for Class IX\" or \"Physics practical, batch 2\", and the Sections its children come from, all of one Class), add a Section of the same Class to one, choose its children (children: add and remove are the children who join and leave it from today, by name, or a Section of the group for all its children), or close one (its teachers' teaching of it ends today; it is kept under Earlier).",
      "A group's notices and meetings reach only the children ticked in it. Rahat makes the groups for subjects taught to the whole Section by itself, with every child of the Section: those are not made, given children or closed here. session is the session's name, or null for the current one; group is the existing group's name, for add_section, children and close; section is the Section to add. A group made can be undone; adding a Section, choosing children and closing a group cannot. It changes nothing until the admin presses Approve. Only for the school's admin.",
    ].join(" "),
    input: z.object({
      do: z.enum(["make", "add_section", "children", "close"]),
      session: SESSION.nullable(),
      group: z.string().trim().min(1).max(60).nullable(),
      subject: z.string().trim().min(1).max(60).nullable(),
      name: z.string().trim().min(1).max(60).nullable(),
      sections: z.array(z.string().trim().min(1).max(40)).max(40).nullable().describe('Section labels ("9-A"), for make'),
      section: z.string().trim().min(1).max(40).nullable().describe("A Section's label, for add_section"),
      add: z.array(z.string().trim().min(1).max(120)).max(200).nullable().describe('Children who join, for children: "Aarav Sharma", "Aarav Sharma (8-A)", or a Section of the group ("8-A") for all of its children'),
      remove: z.array(z.string().trim().min(1).max(120)).max(200).nullable().describe("Children who leave, for children, named the same way"),
    }),
    async run(a) {
      const no = notTheAdmin(ctx);
      if (no) return no;
      const r = await session(a.session);
      if ("output" in r) return r;
      const open = r.groups.filter((g) => g.closedOn === null && g.kind === "custom");

      if (a.do === "make") {
        if (!a.subject) return not("Ask the admin which subject the group is for.", "Which subject?");
        const sj = subjectNamed(r.subjects.filter((x) => !x.archived), a.subject);
        if (!sj) return { output: { notFound: `No subject offered called "${a.subject}".`, subjects: r.subjects.filter((x) => !x.archived).map((x) => x.name) }, line: "Which subject?" };
        if (!a.name) return not(`Ask the admin what to call the group, such as "${sj.name} for Class IX" or "${sj.name} practical, batch 2".`, "Which name?");
        if (open.some((g) => squash(g.name ?? "") === squash(a.name!))) return not(`${r.s.name} already has an open group called ${a.name}.`, "Already there");
        if (!a.sections || a.sections.length === 0) return not("Ask the admin which Sections the group's children come from, all of one Class.", "Which Sections?");
        const picked: typeof r.sections = [];
        for (const asked of a.sections) {
          const x = findSection(r.sections, asked);
          if (!x) return noSection(r, asked);
          const full = r.sections.find((y) => y.id === x.id)!;
          if (!picked.includes(full)) picked.push(full);
        }
        if (new Set(picked.map((x) => x.classId)).size > 1) return not("A group's Sections all come from one Class: teaching Classes together is not set up in Rahat yet.", "One Class only");
        const p = GroupMake.safeParse({ sessionId: r.s.id, session: r.s.name, subjectId: sj.id, subject: sj.name, name: a.name, sections: picked.map((x) => ({ id: x.id, label: x.label })), className: picked[0]!.className });
        if (!p.success) return not("This group could not be put on a card.", "Nothing to propose");
        return card(MAKE_GROUP_TOOL, SETUP_TEACHING_TITLES.makeGroup(p.data.name), p.data, false, `make ${p.data.name}`);
      }

      if (!a.group) return not("Ask the admin which of their groups.", "Which group?");
      const g = open.find((x) => squash(x.name ?? "") === squash(a.group!));
      if (!g) {
        const closed = r.groups.find((x) => x.kind === "custom" && x.closedOn !== null && squash(x.name ?? "") === squash(a.group!));
        if (closed) return not(`${closed.name} closed on ${formatDate(closed.closedOn)}: it takes no more Sections or teachers.`, "Closed already");
        return { output: { notFound: `No open group called "${a.group}" in ${r.s.name}. Rahat's own groups for whole-Section subjects are not changed here.`, groups: open.map((x) => x.name) }, line: "Which group?" };
      }
      const subject = r.subject.get(g.subjectId) ?? "";

      if (a.do === "children") {
        const day = tickDay(r);
        if (!day) return not(`${r.s.name} is over: its groups' children are not chosen any more.`, "Session over");
        if ((a.add ?? []).length + (a.remove ?? []).length === 0) return not(`Ask the admin which children join ${g.name}, or leave it.`, "Which children?");
        const c = await childrenOf(r, g, day);
        const add = childrenNamed(r, g, c.placed, a.add ?? [], c.shown);
        if ("output" in add) return add;
        const remove = childrenNamed(r, g, c.placed, a.remove ?? [], c.shown);
        if ("output" in remove) return remove;
        const both = add.filter((x) => remove.includes(x));
        if (both.length > 0) return not(`${andWords(both.map(c.shown))} cannot both join ${g.name} and leave it: ask the admin which.`, "Join or leave?");
        const placedIds = new Set(c.placed.map((x) => x.id));
        const join = add.filter((x) => !c.members.has(x.id));
        const leave = remove.filter((x) => c.members.has(x.id));
        const gone = [...c.members].filter((id) => !placedIds.has(id));
        const stay = [...c.members].filter((id) => placedIds.has(id) && !leave.some((x) => x.id === id));
        if (join.length === 0 && leave.length === 0 && gone.length === 0) {
          return not(`${g.name} already has those children${remove.length > 0 ? ", and not the ones to leave" : ""}: nothing to change.`, "Nothing to change");
        }
        if (stay.length + join.length > MOST_GROUP_CHILDREN) return not(`A group takes at most ${MOST_GROUP_CHILDREN} children at a time.`, "Too many children");
        const ref = (x: TeachChild) => ({ id: x.id, name: x.name, label: r.label.get(x.sectionId) ?? "" });
        const p = GroupChildren.safeParse({ groupId: g.id, group: g.name, subject, from: day, join: join.map(ref), leave: leave.map(ref), stay, gone: gone.length, before: [...c.members] });
        if (!p.success) return not("This could not be put on a card.", "Nothing to propose");
        return card(GROUP_CHILDREN_TOOL, SETUP_TEACHING_TITLES.children(g.name ?? ""), p.data, true, `choose the children of ${g.name}`);
      }

      if (a.do === "add_section") {
        if (!a.section) return not(`Ask the admin which Section to add to ${g.name}.`, "Which Section?");
        const x = findSection(r.sections, a.section);
        if (!x) return noSection(r, a.section);
        const full = r.sections.find((y) => y.id === x.id)!;
        if (g.sectionIds.includes(full.id)) return not(`${full.label} is already part of ${g.name}.`, "Already there");
        const theirs = r.sections.find((y) => g.sectionIds.includes(y.id));
        if (theirs && theirs.classId !== full.classId) return not(`${g.name}'s Sections all come from ${theirs.className}: teaching Classes together is not set up in Rahat yet.`, "One Class only");
        const p = GroupSectionAdd.safeParse({ groupId: g.id, group: g.name, subject, sectionId: full.id, label: full.label });
        if (!p.success) return not("This could not be put on a card.", "Nothing to propose");
        return card(ADD_GROUP_SECTION_TOOL, SETUP_TEACHING_TITLES.addSection(full.label, g.name ?? ""), p.data, true, `add ${full.label} to ${g.name}`);
      }

      const teachers = r.teachersOf(g);
      const p = GroupClose.safeParse({
        groupId: g.id,
        group: g.name,
        subject,
        sections: g.sectionIds.map((id) => r.label.get(id) ?? "").filter(Boolean),
        teacherIds: [...new Set(teachers.map((t) => t.staffId))],
        teachers: [...new Set(teachers.map((t) => r.person.get(t.staffId) ?? ""))].filter(Boolean),
      });
      if (!p.success) return not("This could not be put on a card.", "Nothing to propose");
      return card(CLOSE_GROUP_TOOL, SETUP_TEACHING_TITLES.closeGroup(g.name ?? ""), p.data, true, `close ${g.name}`);
    },
  };

  type TeacherAsk = { do: "assign" | "end"; session: string | null; teacher: string | null; group: string | null; subject: string | null; section: string | null; on: string | null };

  const changeTeacher: RahatTool<TeacherAsk> = {
    name: "change_teacher",
    does: "draft",
    description: [
      "Proposes, as a card, one of the \"Who teaches what\" page's steps on a teacher and a teaching group: assign gives a teacher a group from a day (a group can have several teachers, and a teacher many groups); end ends a teacher's teaching of a group, on their last day of it.",
      "Name the group by subject and section for a subject taught to the whole Section (Mathematics for 4-A), or by group for a group the admin made. on is the first day for assign and the last day for end, YYYY-MM-DD; null for today. session is the session's name, or null for the current one. Neither can be undone from the card. It changes nothing until the admin presses Approve. Only for the school's admin.",
    ].join(" "),
    input: z.object({
      do: z.enum(["assign", "end"]),
      session: SESSION.nullable(),
      teacher: PERSON.nullable(),
      group: z.string().trim().min(1).max(60).nullable(),
      subject: z.string().trim().min(1).max(60).nullable(),
      section: z.string().trim().min(1).max(40).nullable(),
      on: DATE.describe("YYYY-MM-DD, or null for today"),
    }),
    async run(a) {
      const no = notTheAdmin(ctx);
      if (no) return no;
      const r = await session(a.session);
      if ("output" in r) return r;
      const t = teacherNamed(r, a.teacher);
      if ("output" in t) return t;
      const g = groupNamed(r, a);
      if ("output" in g) return g;
      const what = r.what(g);
      const now = r.teachersOf(g);
      const day = a.on ?? ctx.today;

      if (a.do === "assign") {
        if (!t.teachable) return not(`${t.name} can't sign in, or has left, so School set-up can't give them a group.`, "Can't be given a group");
        if (now.some((x) => x.staffId === t.id)) return not(`${t.name} already teaches ${what}.`, "Already teaches it");
        const others = [...new Set(now.map((x) => r.person.get(x.staffId) ?? ""))].filter(Boolean);
        const p = TeacherAssign.safeParse({ groupId: g.id, what, staffId: t.id, teacher: t.name, from: day, others });
        if (!p.success) return not("This could not be put on a card.", "Nothing to propose");
        return card(ASSIGN_TEACHER_TOOL, SETUP_TEACHING_TITLES.assign(t.name, what), p.data, true, `${t.name} teaches ${what}`);
      }

      // The row an end on that day changes: no last day, or a later one, such
      // as the session's last day a school's own files give every row (#647).
      const theirs = firstToStart(r.mine.filter((x) => x.groupId === g.id && x.staffId === t.id && endsAfter(x.to, day)));
      if (!theirs) {
        const ending = now.find((x) => x.staffId === t.id);
        return ending?.to
          ? not(`${t.name}'s teaching of ${what} already ends on ${formatDate(ending.to)}.`, "Already ending")
          : not(`${t.name} does not teach ${what} now.`, "Doesn't teach it");
      }
      if (day < theirs.from) return not(`${t.name} started teaching ${what} on ${formatDate(theirs.from)}: their last day can't be before that.`, "Before it started");
      const p = TeachingEnd.safeParse({ assignmentId: theirs.id, what, teacher: t.name, from: theirs.from, on: day, until: theirs.to });
      if (!p.success) return not("This could not be put on a card.", "Nothing to propose");
      return card(END_TEACHING_TOOL, SETUP_TEACHING_TITLES.end(t.name, what), p.data, true, `end ${t.name}'s teaching of ${what}`);
    },
  };

  return [changeGroup, changeTeacher, read];
}
