/**
 * Marks, for the teachers who keep them (the Rahat bar, pull request 10;
 * step 1's marks flow, docs/school-architecture.md, part 9): the tests of the
 * person's classes, one test's mark sheet, and marks typed into the bar
 * proposed as a card.
 *
 * "Which tests of 4-A still have marks missing?" reads the person's tests;
 * "How did 4-A do in Unit Test 1?" reads its sheet; "Unit Test 2 maths 4-A:
 * Aarav 18, Diya 15, Kabir absent" proposes a card, "Save these marks",
 * which writes nothing until the person presses Approve
 * (lib/agent/changes/marks.ts and ./marks-run.ts in that folder). Publish
 * and Share stay the teacher's own presses on the mark sheet (the owner's
 * decision 1a, 4 November 2026), so no tool here publishes or shares.
 *
 * Every read is Marks' own read (app/[school]/marks/read.ts), under the
 * person's own sign-in, so they read exactly the tests and marks their
 * screens show them: the groups are groups_i_mark()'s, and a test they may
 * not read is not found. A card is proposed only for a test the person
 * keeps and that is not published.
 *
 * The reads are handed in, so the tests run without a database.
 */

import { z } from "zod";
import { MARKS_COPY } from "@/app/[school]/marks/copy";
import { readGroupChildren, readGroupTests, readMarkGroups, readTestPage, type GroupChild, type MarkGroup, type TestPage, type TestRow } from "@/app/[school]/marks/read";
import { formatMarks, parseMark, testState, type MarkValue } from "@/lib/marks/sheet";
import { MARKS_ITEM_COPY } from "@/lib/waiting/marks-items";
import { CARD_WAITING } from "../cards";
import { MARKS_MAX, MARKS_TOOL, SheetMarks, marksTitle } from "../changes/marks";
import { onPageOf, type StaffToolContext } from "./context";
import { answerTo, lastMessage, matchChild, nameInChat, namedByNobody, offeredBy, type HowNamed, type PickedChild, type RosterChild } from "./register";
import type { AnyRahatTool, RahatTool } from "./shape";

/** The newest tests of a group one read lists. */
export const TESTS_SHOWN = 20;

export type MarksReads = {
  /** The groups whose tests the person keeps, in the school's order. */
  groups(ctx: StaffToolContext): Promise<MarkGroup[]>;
  /** A group's tests, newest first. */
  tests(ctx: StaffToolContext, groupId: string): Promise<TestRow[]>;
  /** One test's mark sheet, or null when the person may not read it. */
  page(ctx: StaffToolContext, testId: string): Promise<TestPage | null>;
  /** The children of these groups on a day, for a name weighed over every group the person keeps (#1550). */
  children(ctx: StaffToolContext, groupIds: readonly string[], day: string): Promise<GroupChild[]>;
};

const reader = (ctx: StaffToolContext) => ({ supabase: ctx.db, schoolId: ctx.schoolId });

export const REAL_MARKS_READS: MarksReads = {
  groups: (ctx) => readMarkGroups(reader(ctx)),
  tests: (ctx, groupId) => readGroupTests(reader(ctx), groupId),
  page: (ctx, testId) => readTestPage(reader(ctx), testId),
  children: (ctx, groupIds, day) => readGroupChildren(reader(ctx), groupIds, day),
};

const squash = (s: string) => s.normalize("NFC").toLowerCase().replace(/[^\p{L}\p{M}\p{N}]/gu, "");
const words = (s: string) => s.split(/[\s,]+/).map(squash).filter((w) => w.length > 0);

/**
 * The person's groups that fit what they named ("maths 4-A", "4A",
 * "Mathematics"): each word is in the group's label, or begins like one of
 * its words ("maths" and "Mathematics").
 */
export function pickGroups(groups: readonly MarkGroup[], asked: string): MarkGroup[] {
  const want = words(asked);
  if (want.length === 0) return [];
  return groups.filter((g) => {
    const whole = squash(g.label);
    const own = words(g.label);
    return want.every((w) => whole.includes(w) || own.some((o) => o.slice(0, 4) === w.slice(0, 4) && w.length >= 4));
  });
}

/**
 * A test's state in Marks' own words: "Marks being entered: 12 of 40",
 * "Published"; and once every child has a mark, the words of its item on the
 * home page, "Every child has a mark: ready to publish", so Rahat never calls
 * one test two things (#616: "still being entered, and all 3 are in").
 */
function stands(t: TestRow): string {
  const state = testState(t);
  if (state !== "working") return MARKS_COPY.state[state];
  return t.counts.total > 0 && t.counts.missing === 0 && !t.counts.elsewhere ? MARKS_ITEM_COPY.ready : MARKS_COPY.state.working(t.counts);
}

/** The children of the class left out of a sheet, and why, in the sheet's own words (#1672); nothing when all are on it. */
function leftOut(t: TestRow, enters: boolean): { childrenNotListed?: string } {
  const n = t.counts.elsewhere ?? 0;
  return n > 0 ? { childrenNotListed: MARKS_COPY.test.notListed(n, { enters, publishes: testState(t) === "working" && t.counts.total > 0 }) } : {};
}

const markShown = (v: MarkValue) => (v.kind === "marks" ? formatMarks(v.value) : v.kind === "absent" ? MARKS_COPY.sheet.absent : "No mark yet");

/** A row's mark as a card keeps it: "18", "absent", or null for none. */
const cardMark = (v: MarkValue) => (v.kind === "marks" ? formatMarks(v.value) : v.kind === "absent" ? "absent" : null);

const named = (c: RosterChild) => (c.rollNo ? `${c.name} (roll ${c.rollNo})` : c.name);

/** "absent", "AB" or "abs" for absent. */
const ABSENT = /^(absent|ab|abs)$/i;

/** What is wrong with a typed mark, in the mark sheet's words; null when it is a mark. */
function markProblem(typed: string, max: number): string | null {
  if (ABSENT.test(typed.trim())) return null;
  const parsed = parseMark(typed, max);
  if (parsed.ok) return parsed.value === null ? MARKS_COPY.refusals.notANumber : null;
  const r = MARKS_COPY.refusals;
  return parsed.why === "over_max" ? r.overMax(formatMarks(max)) : parsed.why === "negative" ? r.negative : parsed.why === "too_precise" ? r.tooPrecise : r.notANumber;
}

/** A typed mark as the card keeps it: "absent", or the number as Marks writes it. */
const asCard = (typed: string) => (ABSENT.test(typed.trim()) ? "absent" : formatMarks(Number(typed.trim())));

export function marksTools(ctx: StaffToolContext, reads: MarksReads = REAL_MARKS_READS): AnyRahatTool[] {
  const noSuchTest = (testId: string) => ({
    output: { notFound: `No test ${testId} that this person can read. Read my_tests for the ids of their tests.` },
    line: "No such test",
  });

  const myTests: RahatTool<{ group: string | null }> = {
    name: "my_tests",
    does: "read",
    description:
      "The tests of the classes whose marks this person keeps (the groups they teach and enter marks for), newest first: each test's id, name, the day it was held, what it is out of, the day its marks are due when one was given, and where it stands (marks being entered, published, shared with parents), with how many children have a mark, are absent, or have none yet. Give a group (a subject, a Section, or both, such as \"Mathematics 4-A\") to read that group only. A test's id is what test_marks and save_marks take.",
    input: z.object({
      group: z.string().trim().min(1).max(120).nullable().describe('A subject, a Section or both, such as "Mathematics 4-A"; null for every group'),
    }),
    async run({ group }) {
      const groups = await reads.groups(ctx);
      if (groups.length === 0) return { output: { none: "This person keeps no class's marks: no tests are theirs to add or change." }, line: "No marks to keep" };
      const chosen = group ? pickGroups(groups, group) : groups;
      if (chosen.length === 0) {
        return { output: { notFound: `None of this person's classes matches "${group}".`, groups: groups.map((g) => g.label) }, line: "No such class" };
      }
      const lists = await Promise.all(chosen.map((g) => reads.tests(ctx, g.id)));
      const total = lists.reduce((n, l) => n + l.length, 0);
      return {
        output: {
          groups: chosen.map((g, i) => {
            const tests = lists[i]!;
            return {
              group: g.label,
              tests: tests.slice(0, TESTS_SHOWN).map((t) => ({
                id: t.id,
                name: t.name,
                heldOn: t.conductedOn,
                outOf: formatMarks(t.maxMarks),
                ...(t.marksDueOn ? { marksDueBy: t.marksDueOn } : {}),
                stands: stands(t),
                marked: t.counts.marked,
                absent: t.counts.absent,
                noMarkYet: t.counts.missing,
                children: t.counts.total,
                // These are groups whose marks the person keeps.
                ...leftOut(t, true),
              })),
              ...(tests.length > TESTS_SHOWN ? { olderTestsNotListed: tests.length - TESTS_SHOWN } : {}),
            };
          }),
        },
        line: `${total} ${total === 1 ? "test" : "tests"} in ${chosen.length} ${chosen.length === 1 ? "class" : "classes"}`,
      };
    },
  };

  const testMarks: RahatTool<{ testId: string }> = {
    name: "test_marks",
    does: "read",
    description:
      "One test's mark sheet, by its id from my_tests: the test, its group, the day it was held, what it is out of, where it stands, each child's mark (a number, Absent, or no mark yet) in roll order, the counts, and the class average once five marks are in.",
    input: z.object({ testId: z.guid().describe("The test's id, from my_tests") }),
    async run({ testId }) {
      const page = await reads.page(ctx, testId);
      if (!page) return noSuchTest(testId);
      const t = page.test;
      return {
        output: {
          test: t.name,
          group: page.group.label,
          heldOn: t.conductedOn,
          outOf: formatMarks(t.maxMarks),
          stands: stands(t),
          keptByThisPerson: page.mine,
          counts: { marked: t.counts.marked, absent: t.counts.absent, noMarkYet: t.counts.missing, children: t.counts.total },
          ...leftOut(t, page.mine),
          classAverage: page.average.value === null ? "Shown once 5 marks are in" : formatMarks(Number(page.average.value.toFixed(2))),
          children: page.rows.map((r) => ({ name: r.name, rollNo: r.rollNo, mark: markShown(r.mark) })),
        },
        line: `${t.name}, ${page.group.label}: ${t.counts.marked} marked, ${t.counts.missing} without`,
      };
    },
  };

  type SaveAsk = { testId: string; marks: { child: string; mark: string }[] };

  /**
   * Every child the person could mean by a name on a marks card (the
   * coordinator, 22 December 2026, for #1550): the test's own group's, and
   * those of each other group they keep on the test's day, so "Sweta" is not
   * taken for Shweta Mehta of Mathematics, 4-A while a Sweta Rao is in their
   * Science, 4-B. Null, the sheet's alone, when they asked from the test's,
   * the group's or a Section's page; a name said with one of the group's
   * Sections is judged over the sheet alone (nameInChat). `ofGroup` is every
   * child of the test's own group, those left out of the sheet too (#1672).
   */
  async function childrenTheyMayMean(
    page: TestPage,
    ofGroup: readonly RosterChild[],
  ): Promise<{ children: RosterChild[]; groupOf: Map<string, string> } | null> {
    const group = page.group;
    if (onPageOf(ctx, [page.test.id, group.id, ...group.sections.map((s) => s.id)])) return null;
    const others = (await reads.groups(ctx)).filter((g) => g.id !== group.id);
    if (others.length === 0) return null;
    const labelOf = new Map(others.map((g) => [g.id, g.label] as const));
    const rows = await reads.children(
      ctx,
      others.map((g) => g.id),
      page.test.conductedOn ?? ctx.today,
    );
    const groupOf = new Map(ofGroup.map((c) => [c.id, group.label] as const));
    const children = [...ofGroup];
    for (const r of rows) {
      if (groupOf.has(r.studentId) || !labelOf.has(r.groupId)) continue;
      groupOf.set(r.studentId, labelOf.get(r.groupId)!);
      children.push({ id: r.studentId, name: r.name, rollNo: r.rollNo, admissionNo: null });
    }
    return children.length === ofGroup.length ? null : { children, groupOf };
  }

  const saveMarks: RahatTool<SaveAsk> = {
    name: MARKS_TOOL,
    does: "draft",
    description:
      "Proposes marks for one test's mark sheet, as a card \"Save these marks\": each child the person named and their mark, a number up to the test's maximum (half and quarter marks allowed) or absent. Find the test's id with my_tests first. Name each child as the person did: name, first name or roll number. It writes nothing: the person sees the rows as they will look on the sheet and presses Approve, Edit or Decline. Only a test the person keeps and that is not published can take marks; publishing, unpublishing and sharing with parents stay the teacher's own presses on the mark sheet, so never offer them. When it answers that a name matches more than one child, or none, or that a mark is not right, ask the person.",
    input: z.object({
      testId: z.guid().describe("The test's id, from my_tests"),
      marks: z
        .array(
          z.object({
            child: z.string().trim().min(1).max(80).describe("The child as the person named them"),
            mark: z.string().trim().min(1).max(12).describe('The mark as a number, such as "18" or "18.5", or "absent"'),
          }),
        )
        .max(MARKS_MAX)
        .describe("Each child the person named and their mark"),
    }),
    async run({ testId, marks }, _signal, turn) {
      if (marks.length === 0) return { output: { notProposed: "Name each child and their mark." }, line: "Nothing to propose" };
      const page = await reads.page(ctx, testId);
      if (!page) return noSuchTest(testId);
      const t = page.test;
      if (!page.mine) {
        return {
          output: { notProposed: `This person does not keep the marks of ${page.group.label}: only its teachers who enter marks do, so ${t.name}'s marks can't be saved for them.` },
          line: "Not their test",
        };
      }
      if (t.publishedAt) {
        return {
          output: {
            notProposed: `${t.name} is published, so its marks are frozen. To correct a mark, the teacher unpublishes it on its mark sheet first: publishing, unpublishing and sharing stay their own presses.`,
          },
          line: "The test is published",
        };
      }

      const onRoster = (c: { studentId: string; name: string; rollNo: string | null }): RosterChild => ({ id: c.studentId, name: c.name, rollNo: c.rollNo, admissionNo: null });
      const roster = page.rows.map(onRoster);
      // A name may also mean a child of the class whose marks someone else enters (#1672): "Aarav", with one Aarav on
      // the sheet and one left out of it, is asked about. No card ever holds the one left out.
      const notTheirs = page.leftOut.map(onRoster);
      const ofGroup = [...roster, ...notTheirs];
      // In a chat, a name is judged over every child of the groups the person keeps (#1550), not this group's alone,
      // unless they named one of its Sections with it; and by the message it came in, typed or spoken (the review of #1636).
      const pool = turn ? await childrenTheyMayMean(page, ofGroup) : null;
      const offered = turn ? offeredBy(turn.rahatAsked, pool?.children ?? ofGroup) : null;
      const labels = turn ? (await ctx.sections()).map((s) => s.label) : [];
      const onSheet = new Set(roster.map((c) => c.id));
      const unclear: { asked: string; children?: string[] }[] = [];
      const wrong: { child: string; mark: string; why: string }[] = [];
      const asked = new Map<string, { child: RosterChild; mark: string; pick: PickedChild }>();
      for (const m of marks) {
        const inChat = turn ? nameInChat(turn, m.child, labels, (pool?.children ?? ofGroup).map((c) => c.name)) : null;
        const how: HowNamed = inChat?.how ?? { typed: null };
        const wide = pool !== null && inChat !== null && !page.group.sections.some((s) => inChat.sectionNamed(s.label)) ? pool : null;
        const among = wide?.children ?? ofGroup;
        const where = (c: RosterChild) =>
          `${named(c)}${wide ? ` in ${wide.groupOf.get(c.id)}` : ""}${notTheirs.some((n) => n.id === c.id) ? ", whose marks this person doesn't enter" : ""}`;
        const hit = matchChild(among, m.child, how);
        // The child the person's answer to Rahat's own offer picks ("yes", "roll 4"), when the name fits it.
        // Read over every child they could mean (`offered`), so a "yes" to two children, one in another group, picks neither.
        const answer = turn && offered ? answerTo(turn, m.child, offered) : null;
        let child: RosterChild;
        if ("found" in hit && onSheet.has(hit.found.id)) child = hit.found;
        else {
          // The child this sheet alone would give first, then the others the name fits.
          const here = among.length > roster.length ? matchChild(roster, m.child, how) : null;
          const fits = [
            ...(here && "found" in here ? [here.found] : here && "several" in here ? here.several : []),
            ...("found" in hit ? [hit.found] : "several" in hit ? hit.several : []),
          ].filter((c, i, all) => all.findIndex((o) => o.id === c.id) === i);
          if (!answer || !onSheet.has(answer.id) || !fits.some((c) => c.id === answer.id)) {
            unclear.push(fits.length > 0 ? { asked: m.child, children: fits.map(where) } : { asked: m.child });
            continue;
          }
          child = answer;
        }
        const why = markProblem(m.mark, t.maxMarks);
        if (why) wrong.push({ child: child.name, mark: m.mark, why });
        else asked.set(child.id, { child, mark: asCard(m.mark), pick: { asked: m.child, child, among, typed: how.typed ?? null, answered: answer?.id === child.id, mark: asCard(m.mark) } });
      }
      if (unclear.length > 0 || wrong.length > 0) {
        return {
          output: {
            notProposed: `Some marks for ${t.name}, ${page.group.label} can't go on a card yet. Ask the person.`,
            ...(unclear.length > 0 ? { namesNotClear: unclear } : {}),
            ...(wrong.length > 0 ? { marksNotRight: wrong } : {}),
            // A name not found may be a child whose marks someone else enters.
            ...(unclear.length > 0 ? leftOut(t, true) : {}),
            outOf: formatMarks(t.maxMarks),
          },
          line: unclear.length > 0 ? "Some names are not clear" : "Some marks are not right",
        };
      }
      // In a chat, only children the person named go on the card, as on the register card (#631): the model may pass a
      // child's whole name from the sheet though the person's own words name someone else too ("Mohammad" said, with a
      // Mohammed Khan in the group) or nobody at all.
      if (turn) {
        const notNamed = namedByNobody(turn.heard, [...asked.values()].map((a) => a.pick), roster, asked.size === roster.length, null, lastMessage(turn));
        if (notNamed.length > 0) {
          return {
            output: {
              notProposed: `Only children the person named in this chat go on a marks card. Ask the person to name each child with their mark.`,
              notNamedByThem: notNamed,
            },
            line: "Not named by the person",
          };
        }
      }

      const now = new Map(page.rows.map((r) => [r.studentId, cardMark(r.mark)] as const));
      const already = [...asked.values()].filter((a) => now.get(a.child.id) === a.mark);
      const proposal = {
        testId: t.id,
        test: t.name,
        group: page.group.label,
        outOf: t.maxMarks,
        marks: roster
          .filter((c) => asked.has(c.id) && now.get(c.id) !== asked.get(c.id)!.mark)
          .map((c) => ({ studentId: c.id, name: c.name, rollNo: c.rollNo, mark: asked.get(c.id)!.mark, was: now.get(c.id) ?? null })),
      };
      const alreadyWords = already.map((a) => `${a.child.name}: ${a.mark === "absent" ? MARKS_COPY.sheet.absent : a.mark}`);
      if (proposal.marks.length === 0) {
        return { output: { notProposed: "The mark sheet already shows these marks, so there is nothing to change.", already: alreadyWords }, line: "Already marked" };
      }
      const checked = SheetMarks.safeParse(proposal);
      if (!checked.success) return { output: { notProposed: "These marks could not be put on a card." }, line: "Nothing to propose" };
      return {
        output: {
          waiting: CARD_WAITING,
          marks: proposal.marks.length,
          ...(alreadyWords.length > 0 ? { alreadyMarkedSo: alreadyWords } : {}),
          stillWithoutMark: Math.max(0, t.counts.missing - proposal.marks.filter((m) => now.get(m.studentId) === null).length),
          ...leftOut(t, true),
        },
        line: `Card waiting: ${proposal.marks.length} ${proposal.marks.length === 1 ? "mark" : "marks"} for ${t.name}, ${page.group.label}`,
        card: { tool: MARKS_TOOL, title: marksTitle(t.name, page.group.label), proposal: checked.data, cannotUndo: false },
      };
    },
  };

  return [myTests, saveMarks, testMarks];
}
