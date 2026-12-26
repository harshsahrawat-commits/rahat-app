/**
 * A child's house, clubs and teams in a parent's own Rahat
 * (docs/school-architecture.md, "Houses, clubs and teams" and "Families
 * choose the clubs"; docs/rahat-bar.md, section 4): "Which house is Aarav
 * in?", "When does the Chess Club meet?", and, while the school asks its
 * families to choose clubs, "Which clubs can Aarav join?" and "What did we
 * choose?".
 *
 * The reads are the parent's own, the ones the page's endpoints make
 * (app/api/parent/children/[studentId]/groups and …/club-choices), each gated
 * by is_guardian_of(). A house's points are the child's own house's alone:
 * no family is told another house's (the owner, 22 December 2026).
 *
 * Read only: choosing the clubs stays the parent's own press on the child's
 * page, which the answer's button opens. The reads are handed in, so the
 * tests run without a database.
 */

import { z } from "zod";
import { PARENT_COPY } from "@/app/parent/copy";
import { childPath } from "@/app/parent/parent-view";
import { howManyChoices, saidNoClub, toFamilyClubRound, whenClubsFill, type FamilyClubRound } from "@/lib/parent/club-choices";
import { toFamilyGroups, type FamilyGroup } from "@/lib/parent/groups";
import { dayInWords } from "@/lib/school/dates";
import type { StudentGroupPost } from "@/lib/school/student-groups";
import { readData } from "@/lib/supabase/read-guard";
import { CLUB_ITEM_COPY, clubChoiceHref } from "@/lib/waiting/club-items";
import { findChild } from "./parent-child";
import type { ParentToolContext } from "./parents";
import type { AnyRahatTool, PageLink, RahatTool } from "./shape";

export const CHILD_CLUBS_TOOL = "child_house_clubs_teams";

export type ParentClubReads = {
  /** What the child is in today, their own house with its points this year. */
  groups(ctx: ParentToolContext, studentId: string): Promise<FamilyGroup[]>;
  /** The clubs the school asks this family to choose from; null while it asks nothing. */
  round(ctx: ParentToolContext, studentId: string): Promise<FamilyClubRound | null>;
};

export const REAL_PARENT_CLUB_READS: ParentClubReads = {
  async groups(ctx, studentId) {
    const [rows, points] = await Promise.all([ctx.db.rpc("parent_child_groups", { stu: studentId }), ctx.db.rpc("parent_child_house_points", { stu: studentId })]);
    return toFamilyGroups(readData(rows) ?? [], readData(points) ?? null);
  },
  round: async (ctx, studentId) => toFamilyClubRound(readData(await ctx.db.rpc("parent_club_choices", { stu: studentId })) ?? []),
};

const WORDS = {
  otherHouses: "The school does not show families another house's points.",
  notYet: "Not chosen yet",
  noClub: "No club this time",
  gone: "a club that is no longer on offer",
  noneLeft: "None of the clubs they chose is on offer now",
  chooseAgain: "A club this family chose is no longer on offer, so the parent needs to choose again.",
  how: "Only the parent chooses, on the page the button opens; Rahat can't choose for them.",
  onPage: (first: string) => `${first}'s page, under ${PARENT_COPY.groups.heading}`,
};
const POSTS = { captain: "captain", vice_captain: "vice-captain" } as const satisfies Record<StudentGroupPost, string>;

/** "Aarav" from "Aarav Test", as his page names him. */
const first = (name: string) => name.trim().split(/\s+/)[0] || name;

const groupOut = (g: FamilyGroup) => ({
  name: g.name,
  ...(g.note ? { about: g.note } : {}),
  ...(g.inCharge.length > 0 ? { inCharge: g.inCharge } : {}),
  ...(g.post ? { post: POSTS[g.post] } : {}),
  // A house nobody has given points yet says nothing, as on the child's page: many schools keep none.
  ...(g.points ? { pointsThisYear: g.points } : {}),
});

function yourChoices(round: FamilyClubRound): string | string[] {
  if (round.answer === null) return WORDS.notYet;
  if (saidNoClub(round)) return WORDS.noClub;
  if (round.answer.clubs.length === 0) return WORDS.noneLeft;
  return round.answer.clubs.map((id, i) => `${PARENT_COPY.clubs.ranks[i]}: ${round.clubs.find((c) => c.id === id)?.name ?? WORDS.gone}`);
}

/** What the school asks and what this family chose so far. */
function roundOut(round: FamilyClubRound) {
  const fills = whenClubsFill(round);
  return {
    chooseUntil: `the end of ${dayInWords(round.lastDay) ?? round.lastDay}`,
    choicesToGive: howManyChoices(round),
    clubs: round.clubs.map((c) => ({
      name: c.name,
      ...(c.note ? { about: c.note } : {}),
      whatItIs: c.about,
      whatChildrenLearn: c.learns,
      ...(c.places !== null ? { places: c.places } : {}),
      ...(c.inCharge.length > 0 ? { inCharge: c.inCharge } : {}),
      ...(c.isNew ? { new: true } : {}),
    })),
    ...(fills ? { whenAClubFills: PARENT_COPY.clubs.whenFull[fills] } : {}),
    ...(fills === "first_come" ? { ifTheyChooseAgain: round.askAgain ? PARENT_COPY.clubs.keepsTurn : PARENT_COPY.clubs.losesTurn } : {}),
    // One no longer on offer (closed, or not for the child's Class any more) may leave no gap in the list, so it is said apart.
    ...(round.askAgain ? { chooseAgain: WORDS.chooseAgain } : {}),
    yourChoices: yourChoices(round),
    how: WORDS.how,
  };
}

const CHILD = z.string().max(120).nullable().describe("The child's name as the parent said it; null when they have one child here");

export function parentClubTools(ctx: ParentToolContext, reads: ParentClubReads = REAL_PARENT_CLUB_READS): AnyRahatTool[] {
  const read: RahatTool<{ child: string | null }> = {
    name: CHILD_CLUBS_TOOL,
    does: "read",
    description:
      "The house, the clubs and the teams one of the parent's children is in, as the child's page shows them: who is in charge of each, when a club meets where the school wrote it, the child's post, and their own house's points this year, never another house's. While the school asks families to choose clubs, also until when, what each club is and what children learn there, how places are given when a club fills up, and what this family chose so far.",
    input: z.object({ child: CHILD }),
    async run({ child }) {
      const found = findChild(await ctx.children(), child);
      if (!("child" in found)) return found;
      const c = found.child;
      const [groups, round] = await Promise.all([reads.groups(ctx, c.id), reads.round(ctx, c.id)]);
      const of = (kind: FamilyGroup["kind"]) => groups.filter((g) => g.kind === kind).map(groupOut);
      const [house, clubs, teams] = [of("house"), of("club"), of("team")];
      const links: PageLink[] = [
        ...(round ? [{ href: clubChoiceHref(c.id), title: CLUB_ITEM_COPY.chooseAction, first: true as const }] : []),
        ...(groups.length > 0 ? [{ href: `${childPath(c.id)}#groups`, title: `${first(c.name)}'s clubs` }] : []),
      ];
      return {
        output: {
          child: c.name,
          house: house[0] ?? "None",
          clubs: clubs.length > 0 ? clubs : "None",
          teams: teams.length > 0 ? teams : "None",
          ...(house.length > 0 ? { otherHouses: WORDS.otherHouses } : {}),
          ...(round ? { clubChoices: roundOut(round) } : {}),
          ...(groups.length > 0 ? { onTheirPage: WORDS.onPage(first(c.name)) } : {}),
        },
        line: `${c.name}'s house, clubs and teams`,
        ...(links.length > 0 ? { links } : {}),
      };
    },
  };
  return [read];
}
