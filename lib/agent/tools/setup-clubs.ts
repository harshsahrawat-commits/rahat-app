/**
 * The admin's cards for houses, clubs and teams in the Rahat bar
 * (docs/school-architecture.md, "Houses, clubs and teams"; docs/rahat-bar.md,
 * section 4): "Add a Robotics Club", "Close the Drama Club", "Give Udaigiri
 * 20 points for the quiz". Who is in charge of one is a responsibility
 * (./setup-responsibilities.ts); reading them is ./clubs.ts.
 *
 * Each proposes one card, carried out by School set-up's own action once the
 * admin presses Approve (../changes/setup-clubs-run.ts). What the page would
 * refuse is said here instead of on a card that could only fail.
 *
 * What each club is, what children learn there, asking the families to
 * choose and giving the places stay on the Club choices pages, where the
 * admin reads the whole list first.
 *
 * The reads are handed in, so the tests run without a database.
 */

import { z } from "zod";
import { clubsCopy, eachOnce } from "@/app/[school]/admin/clubs/copy";
import { readPointsPage, type PointsPage } from "@/app/[school]/admin/clubs/points/read";
import { readClubsPage, type StudentGroupView } from "@/app/[school]/admin/clubs/read";
import { formatDate } from "@/lib/dates";
import { HOUSE_POINTS_MAX, HOUSE_POINTS_REASON_MAX, pointsInWords } from "@/lib/school/house-points";
import { HOUSE_COLOURS, STUDENT_GROUP_KINDS, STUDENT_GROUP_NAME_MAX, STUDENT_GROUP_NOTE_MAX, studentGroupCalled, type HouseColour, type StudentGroupKind } from "@/lib/school/student-groups";
import { cleanName } from "@/lib/school/validate";
import { CARD_WAITING } from "../cards";
import {
  ADD_STUDENT_GROUP_TOOL,
  CLOSE_STUDENT_GROUP_TOOL,
  EDIT_STUDENT_GROUP_TOOL,
  GIVE_HOUSE_POINTS_TOOL,
  GroupAdd,
  GroupClose,
  GroupEdit,
  GroupReopen,
  HousePoints,
  REOPEN_STUDENT_GROUP_TOOL,
  SETUP_CLUB_TITLES,
} from "../changes/setup-clubs";
import { andWords } from "../changes/setup-teaching";
import { groupNamed, pickGroup } from "./club-names";
import type { StaffToolContext } from "./context";
import { card, not, notTheAdmin } from "./setup";
import type { AnyRahatTool, RahatTool } from "./shape";

const COPY = clubsCopy();
const E = COPY.errors;

export type SetupClubReads = {
  /** Every house, club and team, running or closed. */
  groups(ctx: StaffToolContext): Promise<StudentGroupView[]>;
  /** The running houses and the days points may be given for. */
  points(ctx: StaffToolContext): Promise<Pick<PointsPage, "session" | "houses">>;
};

export const REAL_SETUP_CLUB_READS: SetupClubReads = {
  groups: async (ctx) => (await readClubsPage(ctx.db, ctx.schoolId, ctx.today)).groups,
  points: (ctx) => readPointsPage(ctx.db, ctx.schoolId, false, ctx.today),
};

const COLOURS = Object.keys(HOUSE_COLOURS) as [HouseColour, ...HouseColour[]];
/** Two names the database holds to be one (its unique index reads them in lower case). */
const sameName = (a: string, b: string) => cleanName(a).toLowerCase() === cleanName(b).toLowerCase();

export function setupClubTools(ctx: StaffToolContext, reads: SetupClubReads = REAL_SETUP_CLUB_READS): AnyRahatTool[] {
  type Ask = {
    do: "add" | "change" | "close" | "reopen";
    kind: StudentGroupKind | null;
    group: string | null;
    name: string | null;
    colour: HouseColour | "none" | null;
    note: string | null;
  };

  const changeGroup: RahatTool<Ask> = {
    name: "change_house_club_team",
    does: "draft",
    description: [
      "Proposes, as a card, one of School set-up's steps on a house, a club or a team: add a new one (kind and name, with a colour for a house and a short note such as when it meets, when the admin gives them); change its name, colour or note; close one that no longer runs, which its children leave the same day; or reopen a closed one, which starts empty.",
      "Only a change of name, colour or note can be undone. Who is in charge of one goes through change_responsibility. What families read about a club, asking them to choose clubs and giving the places are done on the Club choices page, not here. It changes nothing until the admin presses Approve. Only for the school's admin.",
    ].join(" "),
    input: z.object({
      do: z.enum(["add", "change", "close", "reopen"]),
      kind: z.enum(STUDENT_GROUP_KINDS).nullable().describe("What it is; needed for add, and otherwise only when a club and a team share the name"),
      group: z.string().trim().min(1).max(80).nullable().describe("The one to change, close or reopen, by the name it has now"),
      name: z.string().trim().min(1).max(STUDENT_GROUP_NAME_MAX).nullable().describe("The new one's name, or its new name; null to keep it"),
      colour: z.enum([...COLOURS, "none"]).nullable().describe('A house\'s colour; "none" takes it off, null leaves it'),
      note: z.string().trim().max(STUDENT_GROUP_NOTE_MAX).nullable().describe('A line all staff and its children\'s families read; "" takes it off, null leaves it'),
    }),
    async run(a) {
      const no = notTheAdmin(ctx);
      if (no) return no;
      const all = await reads.groups(ctx);
      const taken = (kind: StudentGroupKind, name: string, but: string | null) => all.some((g) => g.kind === kind && g.closedOn === null && g.id !== but && sameName(g.name, name));

      if (a.do === "add") {
        if (!a.kind) return not("Ask the admin whether it is a house, a club or a team.", "Which kind?");
        if (!a.name) return not(`Ask the admin what the ${a.kind} is called.`, "Which name?");
        const colour = a.colour === "none" ? null : a.colour;
        if (colour !== null && a.kind !== "house") return not("Only a house has a colour. Propose it again without one.", "No colour");
        if (taken(a.kind, a.name, null)) return not(E.nameTaken(COPY.kinds[a.kind].one), "Already there");
        const c = GroupAdd.safeParse({ schoolId: ctx.schoolId, kind: a.kind, name: a.name, colour, note: a.note });
        if (!c.success) return not("This could not be put on a card.", "Nothing to propose");
        const title = SETUP_CLUB_TITLES.add(c.data.name, a.kind);
        const proposed = card(ADD_STUDENT_GROUP_TOOL, title, c.data, true, `add ${c.data.name}`);
        const before = all.find((g) => g.kind === a.kind && g.closedOn !== null && sameName(g.name, c.data.name));
        return before
          ? { ...proposed, output: { waiting: CARD_WAITING, card: title, note: `A ${a.kind} of that name closed on ${formatDate(before.closedOn!)}. If the admin means that one, reopen it instead of approving this card.` } }
          : proposed;
      }

      const calledOf = (g: StudentGroupView) => studentGroupCalled(all, g);
      /** What the card calls it, held beside its name only when a club, a team or a house shares it. */
      const apart = (g: StudentGroupView) => (calledOf(g) === g.name ? {} : { called: calledOf(g) });
      const ofKind = a.kind ? all.filter((g) => g.kind === a.kind) : all;
      if (!a.group) return not("Ask the admin which house, club or team.", "Which one?");

      if (a.do === "reopen") {
        // A closed one first: a running one that shares its name is not the one meant.
        const closed = ofKind.filter((x) => x.closedOn !== null);
        const fits = groupNamed(closed, a.group);
        // Nothing closed is the one said, but one that runs is: it is open already.
        const runs = Array.isArray(fits) && (fits.length === 0 || !Array.isArray(groupNamed(ofKind, a.group)));
        const g = pickGroup(runs ? ofKind : closed, a.group);
        if ("output" in g) return g;
        if (g.closedOn === null) return not(`${calledOf(g)} is open already.`, "Open already");
        if (taken(g.kind, g.name, g.id)) return not(`${E.nameTaken(COPY.kinds[g.kind].one)} Rename that one first.`, "Name taken");
        const c = GroupReopen.safeParse({ schoolId: ctx.schoolId, groupId: g.id, kind: g.kind, name: g.name, ...apart(g), closedOn: g.closedOn });
        if (!c.success) return not("This could not be put on a card.", "Nothing to propose");
        return card(REOPEN_STUDENT_GROUP_TOOL, SETUP_CLUB_TITLES.reopen(c.data), c.data, true, `open ${calledOf(g)} again`);
      }

      const g = pickGroup(ofKind, a.group);
      if ("output" in g) return g;
      if (g.closedOn !== null) return not(`${calledOf(g)} closed on ${formatDate(g.closedOn)}.${a.do === "change" ? " It has to be opened again before it can change." : ""}`, "Closed already");

      if (a.do === "close") {
        const c = GroupClose.safeParse({ schoolId: ctx.schoolId, groupId: g.id, kind: g.kind, name: g.name, ...apart(g), children: g.children, inCharge: eachOnce(g.inCharge) });
        if (!c.success) return not("This could not be put on a card.", "Nothing to propose");
        return card(CLOSE_STUDENT_GROUP_TOOL, SETUP_CLUB_TITLES.close(c.data), c.data, true, `close ${calledOf(g)}`);
      }

      const colour = a.colour === null ? g.colour : a.colour === "none" ? null : a.colour;
      if (colour !== null && g.kind !== "house") return not(`Only a house has a colour, and ${g.name} is a ${g.kind}.`, "No colour");
      const before = { name: g.name, colour: g.colour, note: g.note };
      const c = GroupEdit.safeParse({ schoolId: ctx.schoolId, groupId: g.id, kind: g.kind, ...apart(g), name: a.name ?? g.name, colour, note: a.note === null ? g.note : a.note, before });
      if (!c.success) return not("This could not be put on a card.", "Nothing to propose");
      if (c.data.name === g.name && c.data.colour === g.colour && c.data.note === g.note) return not("Nothing would change. Ask the admin for the new name, colour or note.", "Nothing to change");
      if (taken(g.kind, c.data.name, g.id)) return not(E.nameTaken(COPY.kinds[g.kind].one), "Name taken");
      return card(EDIT_STUDENT_GROUP_TOOL, SETUP_CLUB_TITLES.edit(c.data), c.data, false, `change ${calledOf(g)}`);
    },
  };

  return [changeGroup];
}

/** The points the houses earned, the admin's card too: no part of how the school is set up, so Fit my school's reading never proposes it. */
export function housePointTools(ctx: StaffToolContext, reads: SetupClubReads = REAL_SETUP_CLUB_READS): AnyRahatTool[] {
  type PointsAsk = { houses: { house: string; points: number }[]; reason: string | null; on: string | null };

  const givePoints: RahatTool<PointsAsk> = {
    name: GIVE_HOUSE_POINTS_TOOL,
    does: "draft",
    description:
      "Proposes, as one card, the points the school's houses earned at one event, or points taken off (a number below 0), with what they were for and the day. Read the totals with houses_clubs_teams. Undo takes the points back. It changes nothing until the admin presses Approve. Only for the school's admin.",
    input: z.object({
      houses: z
        .array(z.object({ house: z.string().trim().min(1).max(80).describe("A house by name or colour"), points: z.number().int().min(-HOUSE_POINTS_MAX).max(HOUSE_POINTS_MAX) }))
        .min(1)
        .max(20),
      reason: z.string().trim().min(1).max(HOUSE_POINTS_REASON_MAX).nullable().describe('What they were for, such as "Inter-house quiz"; null when the admin did not say'),
      on: z.iso.date().nullable().describe("YYYY-MM-DD, the day the houses earned them; null for today"),
    }),
    async run({ houses, reason, on }) {
      const no = notTheAdmin(ctx);
      if (no) return no;
      const page = await reads.points(ctx);
      if (page.houses.length === 0) return not(`${COPY.points.noHouses} Add them first.`, "No houses");
      if (!page.session) return not(COPY.points.noSession, "No session");
      if (page.session.to < page.session.from) return not(COPY.points.notStarted(page.session.name, formatDate(page.session.from)), "Not begun yet");
      const day = on ?? ctx.today;
      if (day < page.session.from || day > page.session.to) return not(`Points are for a day from ${formatDate(page.session.from)} to ${formatDate(page.session.to)}.`, "Another day");

      const running = page.houses.map((h) => ({ ...h, kind: "house" as const, closedOn: null }));
      const given = new Map<string, number>();
      for (const asked of houses) {
        const h = pickGroup(running, asked.house);
        if ("output" in h) return h;
        if (given.has(h.id)) return not(`${h.name} is named twice. Ask the admin how many points it gets.`, "Named twice");
        given.set(h.id, asked.points);
      }
      const c = HousePoints.safeParse({ schoolId: ctx.schoolId, houses: running.map((h) => ({ houseId: h.id, house: h.name, points: given.get(h.id) ?? null })), reason, on: day });
      if (!c.success) return not("Ask the admin how many points each house gets.", "How many?");
      const what = andWords(running.flatMap((h) => (given.get(h.id) ? [`${h.name} ${pointsInWords(given.get(h.id)!)}`] : [])));
      return card(GIVE_HOUSE_POINTS_TOOL, SETUP_CLUB_TITLES.points, c.data, false, `give ${what}`);
    },
  };

  return [givePoints];
}
