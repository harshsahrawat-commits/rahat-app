/**
 * Houses, clubs and teams in the Rahat bar (docs/school-architecture.md,
 * "Houses, clubs and teams"; docs/rahat-bar.md, section 4), for every member
 * of staff: "Who runs the Chess Club?", "Who from 8-A is in Udaigiri?",
 * "Which clubs is Rohan in?".
 *
 * Every read is a page's own, under the person's own sign-in: School set-up's
 * list (readClubsPage), the page of one house, club or team (readGroupPage)
 * and a child's page (readChildGroups), which every member of staff may read,
 * as they may see who is in which Section. A house's points are the
 * exception (the owner, 22 December 2026): house_points_totals() gives the
 * admin and the principal every house's, whoever is in charge of a house
 * their own house's, and everyone else none. A house whose points it did not
 * give is never said to have none. How the families' choice of clubs stands
 * is School set-up's, so only the admin is told it.
 *
 * The reads are handed in, so the tests run without a database.
 */

import { z } from "zod";
import { readGoingRound, type GoingRound } from "@/app/[school]/admin/clubs/choices/round-read";
import { readClubsPage, type StudentGroupView } from "@/app/[school]/admin/clubs/read";
import { readGroupPage, type GroupChild, type GroupPage } from "@/app/[school]/clubs/[studentGroupId]/read";
import { readChildGroups, type ChildGroup } from "@/app/[school]/students/[studentId]/groups-read";
import { searchChildren, searchChildrenBySound, type ChildWithPlace, type Reader } from "@/app/[school]/students/read";
import { ADMIN_ROLE, CUSTOM_ROLE } from "@/lib/roles";
import { countRound } from "@/lib/school/club-round";
import { dayInWords } from "@/lib/school/dates";
import { HOUSE_COLOURS, STUDENT_GROUP_KINDS, studentGroupCalled, type HouseColour, type StudentGroupKind, type StudentGroupPost } from "@/lib/school/student-groups";
import { readData } from "@/lib/supabase/read-guard";
import { whereInWords } from "./children";
import { pickGroup } from "./club-names";
import { findSection, noSuchSection, type StaffToolContext } from "./context";
import type { AnyRahatTool, PageLink, RahatTool, ToolOutcome } from "./shape";

export const CLUBS_TOOL = "houses_clubs_teams";

export type ClubReads = {
  /** Every house, club and team, running or closed, with how many children are in it today and who is in charge of it today or from a later day. */
  groups(ctx: StaffToolContext): Promise<StudentGroupView[]>;
  /** The points this year of each house the person may read them of. */
  points(ctx: StaffToolContext): Promise<ReadonlyMap<string, number>>;
  /** One of them with its children, Class by Class. */
  one(ctx: StaffToolContext, groupId: string): Promise<GroupPage | null>;
  /** The children a name fits. */
  search(ctx: StaffToolContext, asked: string): Promise<{ children: ChildWithPlace[]; more: boolean }>;
  /** What one child is in today. */
  childGroups(ctx: StaffToolContext, studentId: string): Promise<ChildGroup[]>;
  /** The families' choice of clubs while it is going on, which the database shows the admin alone. */
  round(ctx: StaffToolContext): Promise<GoingRound | null>;
};

export const REAL_CLUB_READS: ClubReads = {
  groups: async (ctx) => (await readClubsPage(ctx.db, ctx.schoolId, ctx.today)).groups,
  points: async (ctx) => new Map((readData(await ctx.db.rpc("house_points_totals", { p_school: ctx.schoolId })) ?? []).map((t) => [t.group_id, t.points] as const)),
  one: (ctx, groupId) => readGroupPage({ supabase: ctx.db, schoolId: ctx.schoolId, role: ctx.who.admin ? ADMIN_ROLE : CUSTOM_ROLE }, groupId, ctx.today),
  async search(ctx, asked) {
    const reader: Reader = { supabase: ctx.db, schoolId: ctx.schoolId };
    const found = await searchChildren(reader, asked, ctx.today);
    // A name said to the bar may be spelt as the speech service heard it (#1536), so
    // a Kabeer is asked about beside a Kabir, as find_child does.
    if (found.more) return found;
    const heard = await searchChildrenBySound(reader, asked, ctx.today);
    return { children: [...found.children, ...heard.children.filter((c) => !found.children.some((f) => f.id === c.id))], more: heard.more };
  },
  childGroups: (ctx, studentId) => readChildGroups(ctx.db, ctx.schoolId, studentId, ctx.today),
  round: (ctx) => readGoingRound(ctx.db, ctx.schoolId, ctx.today),
};

/** With more children than this a house is counted Class by Class, unless one Section of it is asked about. */
const NAMED_UP_TO = 60;

const KINDS_MANY = { house: "houses", club: "clubs", team: "teams" } as const satisfies Record<StudentGroupKind, string>;
const POSTS = { captain: "captain", vice_captain: "vice-captain" } as const satisfies Record<StudentGroupPost, string>;

const WORDS = {
  nobody: "Nobody yet",
  none: "The school has no house, club or team running in Rahat. The admin adds them in School set-up, Clubs, houses and teams.",
  ownPoints: "Only the admin and the principal see every house's points. This person sees those of a house they are in charge of.",
  noPoints: "Not shown to this person: the admin, the principal and whoever is in charge of a house see its points.",
  closedPoints: "Rahat adds up the points of a house only while it runs.",
  nameThem: "Ask about one Section of it to name its children.",
  noSection: "Not in a Section today",
  noChildren: "No children yet.",
  sectionAlone: "Name the house, club or team as well as the Section.",
  choosing: "Families are choosing.",
  drawFirst: "The last day is over. The admin makes the draw next, on the Club choices page.",
  giveNext: "The last day is over. The admin gives the places next, on the Club choices page.",
};

const day = (iso: string) => dayInWords(iso) ?? iso;
const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
const colourOf = (colour: HouseColour | null) => (colour ? { colour: HOUSE_COLOURS[colour].label } : {});

/** The one child a name or an admission number fits, or what to hand back instead. */
export function pickChild(found: { children: ChildWithPlace[]; more: boolean }, asked: string): ChildWithPlace | ToolOutcome {
  const key = asked.normalize("NFC").trim().toLowerCase();
  const whole = found.children.filter((c) => c.name.normalize("NFC").trim().toLowerCase() === key || c.admissionNo?.trim().toLowerCase() === key);
  const fits = whole.length > 0 ? whole : found.children;
  if (fits.length === 1 && (whole.length === 1 || !found.more)) return fits[0]!;
  if (fits.length === 0) return { output: { notFound: `No child on the register fits "${asked}".` }, line: "No such child" };
  return {
    output: {
      whichChild: `More than one child fits "${asked}". Ask the person which one.`,
      children: fits.map((c) => ({ name: c.name, admissionNo: c.admissionNo, where: whereInWords(c.place) })),
      ...(found.more ? { more: "More children fit than these. Ask for more of the name." } : {}),
    },
    line: "Which child?",
  };
}

/** The families' choice of clubs as School set-up's Club choices page counts it, and what comes next. */
function choicesOut(round: GoingRound) {
  const c = countRound(round.children);
  return {
    lastDay: day(round.lastDay),
    stands: !round.over ? WORDS.choosing : round.placesBy === "draw" && round.drawnOn === null ? WORDS.drawFirst : WORDS.giveNext,
    familiesAsked: c.asked,
    answered: c.answered,
    notAnswered: c.asked - c.answered,
    noParentOnRahat: c.notOnRahat,
    clubs: round.clubs
      .filter((club) => !club.closed)
      .map((club) => {
        const [first, second, third] = c.clubs.get(club.id)?.choices ?? [0, 0, 0];
        return { name: club.name, places: club.places ?? "No limit", firstChoiceOf: first, secondChoiceOf: second, thirdChoiceOf: third };
      }),
  };
}

export function clubTools(ctx: StaffToolContext, reads: ClubReads = REAL_CLUB_READS): AnyRahatTool[] {
  async function everyOne(): Promise<ToolOutcome> {
    const [groups, points, round] = await Promise.all([reads.groups(ctx), reads.points(ctx), ctx.who.admin ? reads.round(ctx) : null]);
    const running = groups.filter((g) => g.closedOn === null);
    if (running.length === 0) return { output: { none: WORDS.none }, line: "None set up", ...(ctx.who.admin ? { links: [setUp] } : {}) };
    const of = (kind: StudentGroupKind) =>
      running
        .filter((g) => g.kind === kind)
        .map((g) => {
          const now = g.inCharge.filter((p) => p.from <= ctx.today).map((p) => p.name);
          const later = g.inCharge.filter((p) => p.from > ctx.today).map((p) => `${p.name} from ${day(p.from)}`);
          return {
            name: g.name,
            ...colourOf(g.colour),
            ...(g.note ? { about: g.note } : {}),
            children: g.children,
            inCharge: now.length > 0 ? now : WORDS.nobody,
            ...(later.length > 0 ? { fromLater: later } : {}),
            ...(points.has(g.id) ? { pointsThisYear: points.get(g.id) } : {}),
          };
        });
    const lists = STUDENT_GROUP_KINDS.map((kind) => [kind, of(kind)] as const);
    const unread = running.some((g) => g.kind === "house" && !points.has(g.id));
    return {
      output: {
        ...Object.fromEntries(lists.map(([kind, list]) => [KINDS_MANY[kind], list.length > 0 ? list : "None"])),
        ...(unread ? { points: WORDS.ownPoints } : {}),
        ...(round ? { clubChoices: choicesOut(round) } : {}),
      },
      line: lists.map(([kind, list]) => count(list.length, kind, KINDS_MANY[kind])).join(", "),
      ...(ctx.who.admin ? { links: round ? [setUp, choicesPage] : [setUp] } : {}),
    };
  }
  const setUp: PageLink = { href: `/${ctx.slug}/admin/clubs`, title: "Clubs, houses and teams" };
  const choicesPage: PageLink = { href: `/${ctx.slug}/admin/clubs/choices`, title: "Club choices" };

  async function one(asked: string, section: string | null): Promise<ToolOutcome> {
    const every = await reads.groups(ctx);
    const found = pickGroup(every, asked);
    if ("output" in found) return found;
    const called = studentGroupCalled(every, found);
    const sections = section === null ? [] : await ctx.sections();
    const only = section === null ? null : findSection(sections, section);
    if (section !== null && only === null) return noSuchSection(sections, section);
    const g = await reads.one(ctx, found.id);
    if (!g) return { output: { notFound: `${called} could not be read.` }, line: "Not found" };

    const all = g.classes.flatMap((c) => c.children);
    // The post of a child who joins on a later day begins that day.
    const holding = (post: StudentGroupPost) => all.filter((c) => c.post === post).map((c) => `${c.name}${c.section ? ` (${c.section})` : ""}${c.from ? `, from ${day(c.from)}` : ""}`);
    const [captains, viceCaptains] = [holding("captain"), holding("vice_captain")];
    const names = (list: readonly GroupChild[]) =>
      list.map((c) => ({
        name: c.name,
        section: c.section ?? WORDS.noSection,
        ...(c.rollNo ? { rollNo: c.rollNo } : {}),
        ...(c.post ? { post: POSTS[c.post] } : {}),
        ...(c.from ? { joins: day(c.from) } : {}),
      }));
    const inSection = only ? all.filter((c) => c.section === only.label) : [];
    // Counted as the total is: the children in it today, and those who join on a later day apart.
    const today = (list: readonly GroupChild[]) => list.filter((c) => c.from === null).length;
    const joining = (list: readonly GroupChild[]) => (today(list) < list.length ? { joinLater: list.length - today(list) } : {});
    // Closing ends every child's place, so a closed one has nobody to count or to name, as on its page.
    const children = g.closedOn
      ? {}
      : only
        ? { section: only.label, names: inSection.length > 0 ? names(inSection) : `No child of ${only.label} is in it.` }
        : all.length === 0
          ? { names: WORDS.noChildren }
          : all.length <= NAMED_UP_TO
            ? { names: names(all) }
            : { byClass: g.classes.map((c) => ({ class: c.name ?? WORDS.noSection, children: today(c.children), ...joining(c.children) })), toNameThem: WORDS.nameThem };
    return {
      output: {
        [g.kind]: g.name,
        ...colourOf(g.colour),
        ...(g.note ? { about: g.note } : {}),
        ...(g.closedOn ? { closed: `It closed on ${day(g.closedOn)}.` } : { inCharge: g.inCharge.length > 0 ? g.inCharge : WORDS.nobody }),
        ...(g.closedOn ? {} : { children: g.today }),
        ...(g.kind !== "house" ? {} : g.points !== null ? { pointsThisYear: g.points } : { points: g.closedOn ? WORDS.closedPoints : WORDS.noPoints }),
        ...(captains.length > 0 ? { captains } : {}),
        ...(viceCaptains.length > 0 ? { viceCaptains } : {}),
        ...children,
      },
      line: `${called}: ${g.closedOn ? "closed" : only ? `${count(today(inSection), "child", "children")} of ${only.label}` : count(g.today, "child", "children")}`,
      links: [{ href: `/${ctx.slug}/clubs/${g.id}`, title: called }],
    };
  }

  async function oneChild(asked: string): Promise<ToolOutcome> {
    const child = pickChild(await reads.search(ctx, asked), asked);
    if ("output" in child) return child;
    const groups = await reads.childGroups(ctx, child.id);
    const of = (kind: StudentGroupKind) => groups.filter((g) => g.kind === kind).map((g) => (g.post ? `${g.name} (${POSTS[g.post]})` : g.name));
    const [house, clubs, teams] = [of("house"), of("club"), of("team")];
    return {
      output: {
        child: child.name,
        where: whereInWords(child.place),
        house: house[0] ?? "None",
        clubs: clubs.length > 0 ? clubs : "None",
        teams: teams.length > 0 ? teams : "None",
      },
      line: `${child.name}'s house, clubs and teams`,
    };
  }

  const read: RahatTool<{ group: string | null; section: string | null; child: string | null }> = {
    name: CLUBS_TOOL,
    does: "read",
    description:
      "The school's houses, clubs and teams. With nothing named: every one with who is in charge of it and how many children are in it, a house's points this year where this person may see them, and, for the admin, how the families' choice of clubs stands. With one named: who is in charge, its captains and its children, or only those of one Section. With a child named: the house, clubs and teams that child is in.",
    input: z.object({
      group: z.string().trim().min(1).max(80).nullable().describe('A house, club or team by name ("Chess Club", "the football team"); null for all of them or for a child'),
      section: z.string().trim().min(1).max(40).nullable().describe('With group: only its children of this Section, such as "4-A"; null for all'),
      child: z.string().trim().min(1).max(80).nullable().describe("A child's name or admission number, to read what that child is in; null otherwise"),
    }),
    async run({ group, section, child }) {
      if (group !== null) return one(group, section);
      if (child !== null) return oneChild(child);
      if (section !== null) return { output: { notRead: WORDS.sectionAlone }, line: "Which one?" };
      return everyOne();
    },
  };

  return [read];
}
