/**
 * Who is in a house, a club or a team, and who its captains are, from the
 * Rahat bar (docs/school-architecture.md, "Houses, clubs and teams";
 * docs/rahat-bar.md, section 4): "Put Rohan in the Chess Club", "Aarav has
 * left the Drama Club", "Make Meera captain of Udaigiri".
 *
 * Each proposes one card, carried out by the page's own action once the
 * person presses Approve (../changes/club-children-run.ts). Who may is the
 * page's rule: whoever is in charge of a club or a team, and the admin,
 * choose its children; which house a child is in is the admin's alone; and
 * whoever is in charge of any of the three, and the admin, name its
 * captains. Anyone else is told so instead of being shown a card that could
 * only fail. Reading them is ./clubs.ts.
 *
 * The reads are handed in, so the tests run without a database.
 */

import { z } from "zod";
import { readHousesOf, type HouseHeld } from "@/app/[school]/admin/clubs/houses/read";
import { readPlacedChildren } from "@/app/[school]/admin/teaching/read";
import { groupCopy } from "@/app/[school]/clubs/copy";
import type { GroupChild, GroupPage } from "@/app/[school]/clubs/[studentGroupId]/read";
import { formatDate } from "@/lib/dates";
import { firstDayInGroup, studentGroupCalled, type ChildAdmission, type StudentGroupPost } from "@/lib/school/student-groups";
import { readData } from "@/lib/supabase/read-guard";
import { CARD_WAITING } from "../cards";
import { CLUB_CHILDREN_TITLES, GROUP_CAPTAIN_TOOL, GROUP_CHILDREN_TOOL, GroupCaptain, GroupChildrenChange, MOST_CHILDREN, type Starts } from "../changes/club-children";
import { andWords } from "../changes/setup-teaching";
import { pickGroup } from "./club-names";
import { pickChild, REAL_CLUB_READS, type ClubReads } from "./clubs";
import { findSection, type SectionRef, type StaffToolContext } from "./context";
import { card, not } from "./setup";
import { personNamed } from "./setup-teaching";
import type { AnyRahatTool, RahatTool, ToolOutcome } from "./shape";

const COPY = groupCopy();
const POSTS = COPY.captains.inWords;
const HOUSE_IS_THE_ADMINS = "Only the school's admin chooses which house a child is in.";

export type ClubChildrenReads = Pick<ClubReads, "groups" | "one" | "search"> & {
  /** The children of one of this session's Sections today. */
  section(ctx: StaffToolContext, sectionId: string): Promise<{ id: string; name: string; rollNo: string | null }[]>;
  /** The admissions of these children this person may read, but for those entered in error: the admin reads every one, a teacher only those of the children whose details are theirs. */
  admissions(ctx: StaffToolContext, childIds: readonly string[]): Promise<ChildAdmission[]>;
  /** The house each of these children is in, or is to join. */
  houses(ctx: StaffToolContext, childIds: readonly string[]): Promise<ReadonlyMap<string, HouseHeld>>;
};

export const REAL_CLUB_CHILDREN_READS: ClubChildrenReads = {
  groups: REAL_CLUB_READS.groups,
  one: REAL_CLUB_READS.one,
  search: REAL_CLUB_READS.search,
  async section(ctx, sectionId) {
    const school = readData(await ctx.db.from("schools").select("current_session_id").eq("id", ctx.schoolId).maybeSingle());
    if (!school?.current_session_id) return [];
    return (await readPlacedChildren(ctx.db, ctx.schoolId, school.current_session_id, [sectionId], ctx.today)).map((c) => ({ id: c.student_id, name: c.full_name, rollNo: c.roll_no }));
  },
  async admissions(ctx, childIds) {
    const rows = readData(await ctx.db.from("student_admissions").select("student_id, admitted_on, left_on").eq("school_id", ctx.schoolId).in("student_id", [...childIds]).is("entered_in_error_at", null)) ?? [];
    return rows.map((a) => ({ studentId: a.student_id, admittedOn: a.admitted_on, leftOn: a.left_on }));
  },
  houses: (ctx, childIds) => readHousesOf(ctx.db, ctx.schoolId, childIds, ctx.today),
};

/** `label`: their Section today, so at the school; `joins`: the later day their Section begins; `starts`: the later day they are in the group from. */
type Child = { id: string; name: string; label: string | null; joins?: string; starts?: Starts };
/** `called`: its name, with its kind when one of another kind shares it ("Football team"). */
type Group = GroupPage & { called: string };

const everyChild = (g: GroupPage) => g.classes.flatMap((c) => c.children);
const shown = (c: { name: string; section: string | null }) => (c.section ? `${c.name} (${c.section})` : c.name);
/** What the card calls it, held beside its name only when it needs telling apart. */
const apart = (g: Group) => (g.called === g.name ? {} : { called: g.called });
const isAre = (names: readonly string[]) => `${andWords(names)} ${names.length === 1 ? "is" : "are"}`;

/** "Aarav Sharma (4-A)" names the one in 4-A; the Section is null when none is said, or what is in brackets is no Section. */
function nameAndSection(words: string, sections: readonly SectionRef[]): { name: string; section: SectionRef | null } {
  const m = /^(.+?)\s*\(([^()]+)\)\s*$/.exec(words);
  const section = m ? findSection(sections, m[2]!) : null;
  return section ? { name: m![1]!, section } : { name: words, section: null };
}

export function clubChildrenTools(ctx: StaffToolContext, reads: ClubChildrenReads = REAL_CLUB_CHILDREN_READS): AnyRahatTool[] {
  /** The house, club or team asked for, with its children, while it runs. */
  async function theGroup(asked: string): Promise<Group | ToolOutcome> {
    const all = await reads.groups(ctx);
    const found = pickGroup(all, asked);
    if ("output" in found) return found;
    const called = studentGroupCalled(all, found);
    if (found.closedOn !== null) return not(`${called} closed on ${formatDate(found.closedOn)}.`, "Closed already");
    const page = await reads.one(ctx, found.id);
    return page ? { ...page, called } : { output: { notFound: `${called} could not be read.` }, line: "Not found" };
  }

  /** A child on the school's register, by name, name and Section, or admission number. */
  async function onTheRegister(words: string, sections: readonly SectionRef[]): Promise<Child | ToolOutcome> {
    const { name, section } = nameAndSection(words, sections);
    if (section) {
      // The Section's own children first: the search stops at so many of the whole school, and a common surname passes that.
      const named = personNamed(await reads.section(ctx, section.id), name);
      if (!Array.isArray(named)) return { id: named.id, name: named.name, label: section.label };
      if (named.length > 0)
        return { output: { whichChild: `More than one child of ${section.label} fits "${name}". Ask the person which one.`, children: named.map((c) => (c.rollNo ? `${c.name}, roll number ${c.rollNo}` : c.name)) }, line: "Which child?" };
    }
    // An admission number, a name as the speech service spells it, or no Section said.
    const found = await reads.search(ctx, name);
    const children = section ? found.children.filter((c) => c.place.kind === "in" && c.place.label === section.label) : found.children;
    if (section && children.length === 0) return { output: { notFound: `No child of ${section.label} fits "${name}".` }, line: "No such child" };
    const child = pickChild({ children, more: found.more }, name);
    if ("output" in child) return child;
    const { id, place } = child;
    return { id, name: child.name, label: place.kind === "in" ? place.label : null, ...(place.kind === "joins" ? { joins: place.on } : {}) };
  }

  /** One of these children, by name or name and Section; null when none of them fits. */
  function amongThem<T extends { name: string; section: string | null }>(them: readonly T[], words: string, sections: readonly SectionRef[]): T | ToolOutcome | null {
    const { name, section } = nameAndSection(words, sections);
    const found = personNamed(section ? them.filter((c) => c.section === section.label) : them, name);
    if (!Array.isArray(found)) return found;
    if (found.length === 0) return null;
    return { output: { whichChild: `More than one child fits "${words}". Ask the person which one.`, children: found.slice(0, 10).map(shown) }, line: "Which child?" };
  }

  /**
   * Takes out of those to join each child the database would refuse, and says
   * why: one who has left the school, and, for someone who may not read a
   * child's admission, one in no Section today or later, who may have. One who
   * starts at the school on a later day gets that day; for someone who may not
   * read it, the day their Section begins, which is never before it.
   */
  async function notAtSchool(g: Group, join: Map<string, Child>): Promise<string[]> {
    const unplaced = [...join.values()].filter((c) => c.label === null);
    if (unplaced.length === 0) return [];
    const admissions = await reads.admissions(ctx, unplaced.map((c) => c.id));
    const [left, unread]: [string[], string[]] = [[], []];
    for (const c of unplaced) {
      const own = admissions.filter((a) => a.studentId === c.id);
      const from = firstDayInGroup(own, ctx.today);
      if (from !== null) {
        if (from > ctx.today) c.starts = { on: from, latest: false };
        continue;
      }
      if (own.length === 0 && !ctx.who.admin && c.joins) {
        c.starts = { on: c.joins, latest: true };
        continue;
      }
      join.delete(c.id);
      (own.length > 0 || ctx.who.admin ? left : unread).push(c.name);
    }
    return [...(left.length > 0 ? [`${isAre(left)} not at the school any more`] : []), ...(unread.length > 0 ? [`${isAre(unread)} in no Section today and may have left the school, so only the school's admin can put them in ${g.called}`] : [])];
  }

  type ChildrenAsk = { group: string; add: string[] | null; remove: string[] | null };
  const Names = z.array(z.string().trim().min(1).max(120)).max(40).nullable();

  const changeChildren: RahatTool<ChildrenAsk> = {
    name: "change_house_club_team_children",
    does: "draft",
    description: [
      'Proposes, as one card, which children join a house, a club or a team today and which leave it: each by name, or a whole Section ("8-A") for all of its children. A child is in one house at a time, so joining one is leaving the other, and a captain who leaves is captain no longer.',
      "The admin may change any of them, whoever is in charge of a club or a team may change its children, and nobody else may. Who is in it now is in houses_clubs_teams. After families chose clubs the admin gives the places on the Club choices page, not here. It changes nothing until the person presses Approve, and Undo puts the children back.",
    ].join(" "),
    input: z.object({
      group: z.string().trim().min(1).max(80).describe('The house, club or team by name ("Chess Club")'),
      add: Names.describe('Who joins: "Aarav Sharma", "Aarav Sharma (8-A)", an admission number, or a Section ("8-A"); null when nobody does'),
      remove: Names.describe("Who leaves, named the same way; null when nobody does"),
    }),
    async run({ group, add, remove }) {
      const g = await theGroup(group);
      if ("output" in g) return g;
      if (g.kind === "house" && !ctx.who.admin) return not(HOUSE_IS_THE_ADMINS, "Not this person's work");
      if (!g.mayChange) return not(COPY.errors.childrenNotYours, "Not this person's work");
      if ((add ?? []).length + (remove ?? []).length === 0) return not(`Ask which children join ${g.called}, or leave it.`, "Which children?");

      const sections = await ctx.sections();
      const inIt = new Map(everyChild(g).map((c) => [c.studentId, c] as const));
      const [join, leave] = [new Map<string, Child>(), new Map<string, GroupChild>()];
      /** Named, though nothing changes for them; and asked to do both. */
      const [already, both, notInIt] = [new Set<string>(), new Set<string>(), new Set<string>()];
      /** The children and the Sections named to join: a child named on their own goes before their whole Section ("8-A, but not Kabir"). */
      const [byName, wholes] = [new Set<string>(), new Set<string>()];
      /** Whom a name to leave may mean: a child in it, or one of a whole Section that joins it. */
      const meant = new Map(everyChild(g).map((c) => [c.studentId, { id: c.studentId, name: c.name, section: c.section }] as const));

      for (const words of add ?? []) {
        const whole = findSection(sections, words);
        if (whole) {
          const all = await reads.section(ctx, whole.id);
          if (all.length === 0) return not(`${whole.label} has no children yet.`, "Nobody there");
          wholes.add(whole.id);
          for (const c of all) {
            if (inIt.has(c.id)) continue;
            join.set(c.id, { id: c.id, name: c.name, label: whole.label });
            meant.set(c.id, { id: c.id, name: c.name, section: whole.label });
          }
          continue;
        }
        const child = await onTheRegister(words, sections);
        if ("output" in child) return child;
        byName.add(child.id);
        if (inIt.has(child.id)) already.add(child.name);
        else join.set(child.id, child);
      }
      for (const words of remove ?? []) {
        const whole = findSection(sections, words);
        if (whole) {
          const them = everyChild(g).filter((c) => c.section === whole.label);
          if (wholes.has(whole.id)) both.add(whole.label);
          else if (them.length === 0) notInIt.add(`Nobody of ${whole.label} is in ${g.called}`);
          for (const c of them) if (!byName.has(c.studentId)) leave.set(c.studentId, c);
          continue;
        }
        // Not by a name among them: an admission number, a name as the speech service spells it, or a child who isn't in it.
        const child = amongThem([...meant.values()], words, sections) ?? (await onTheRegister(words, sections));
        if ("output" in child) return child;
        const there = inIt.get(child.id);
        if (byName.has(child.id)) both.add(child.name);
        else if (there) leave.set(child.id, there);
        else if (!join.delete(child.id)) notInIt.add(`${child.name} is not in ${g.called}`);
      }

      if (both.size > 0) return not(`${andWords([...both])} cannot both join ${g.called} and leave it. Ask which is meant.`, "Join or leave?");
      const known = [...(already.size > 0 ? [`${isAre([...already])} in ${g.called} already`] : []), ...notInIt, ...(await notAtSchool(g, join))];
      if (join.size + leave.size === 0) return not(known.length > 0 ? `${known.join(". ")}: nothing to change.` : `Nobody else joins ${g.called} or leaves it: nothing to change.`, "Nothing to change");
      if (join.size + leave.size > MOST_CHILDREN) return not(`One card takes at most ${MOST_CHILDREN} children. Propose a Section at a time.`, "Too many children");

      const houses = g.kind === "house" && join.size > 0 ? await reads.houses(ctx, [...join.keys()]) : new Map<string, HouseHeld>();
      const c = GroupChildrenChange.safeParse({
        schoolId: ctx.schoolId,
        groupId: g.id,
        kind: g.kind,
        group: g.name,
        ...apart(g),
        join: [...join.values()].map(({ id, name, label, starts }) => ({ id, name, label, from: houses.get(id) ?? null, ...(starts ? { starts } : {}) })),
        leave: [...leave.values()].map((x) => ({ id: x.studentId, name: x.name, label: x.section, post: x.post })),
      });
      if (!c.success) return not("This could not be put on a card.", "Nothing to propose");
      const title = CLUB_CHILDREN_TITLES.children(c.data);
      const proposed = card(GROUP_CHILDREN_TOOL, title, c.data, false, `change the children of ${g.called}`);
      return known.length > 0 ? { ...proposed, output: { waiting: CARD_WAITING, card: title, note: `${known.join(". ")}.` } } : proposed;
    },
  };

  type CaptainAsk = { group: string; child: string; post: StudentGroupPost | "none" };

  const nameCaptain: RahatTool<CaptainAsk> = {
    name: "change_house_club_team_captain",
    does: "draft",
    description:
      "Proposes, as one card, that a child of a house, a club or a team becomes its captain or vice-captain, or is neither any more. It may have several captains, so putting one child in another's place takes a second card with post none for the other. For the admin and whoever is in charge of that house, club or team. It changes nothing until the person presses Approve, and Undo puts the post back.",
    input: z.object({
      group: z.string().trim().min(1).max(80).describe('The house, club or team by name ("Udaigiri")'),
      child: z.string().trim().min(1).max(120).describe('One of its children: "Aarav Sharma", or "Aarav Sharma (8-A)" when two share the name'),
      post: z.enum(["captain", "vice_captain", "none"]).describe("none takes the child's post away"),
    }),
    async run({ group, child: asked, post: wanted }) {
      const g = await theGroup(group);
      if ("output" in g) return g;
      if (!g.mayChange) return not(COPY.errors.notYours, "Not this person's work");
      const sections = await ctx.sections();
      let child = amongThem(everyChild(g), asked, sections);
      if (child === null) {
        const found = await onTheRegister(asked, sections);
        if ("output" in found) return found;
        child = everyChild(g).find((c) => c.studentId === found.id) ?? not(`${found.name} is not in ${g.called}. Put the child in it first.`, "Not in it");
      }
      if ("output" in child) return child;
      const { studentId, name, section, post: before, from: joins } = child;

      const post = wanted === "none" ? null : wanted;
      if (post === before) return not(post ? `${name} is ${POSTS[post]} of ${g.called} already.` : `${name} is neither captain nor vice-captain of ${g.called}.`, "Nothing to change");
      const also = post ? everyChild(g).filter((c) => c.post === post).map((c) => c.name) : [];
      const c = GroupCaptain.safeParse({ schoolId: ctx.schoolId, groupId: g.id, kind: g.kind, group: g.name, ...apart(g), childId: studentId, child: name, label: section, post, before, joins, also });
      if (!c.success) return not("This could not be put on a card.", "Nothing to propose");
      return card(GROUP_CAPTAIN_TOOL, CLUB_CHILDREN_TITLES.captain(c.data), c.data, false, post ? `make ${name} ${POSTS[post]} of ${g.called}` : `take ${name}'s post in ${g.called} away`);
    },
  };

  return [changeChildren, nameCaptain];
}
