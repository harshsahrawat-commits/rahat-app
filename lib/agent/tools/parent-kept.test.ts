import { describe, expect, it, vi } from "vitest";
import { childAudiences, type KeptAnswer } from "@/lib/requests/standing-find";
import type { ParentChild } from "../briefing";
import { KEPT_ANSWER_TOOL, notWhatAskedLink, parentKeptTools, type KeptReads } from "./parent-kept";
import type { ParentToolContext } from "./parents";
import { ownPath } from "./shape";

vi.mock("server-only", () => ({}));

const AARAV: ParentChild = { id: "00000000-0000-4000-8000-0000000000a1", name: "Aarav Mehta", section: "4-A" };
const RIYA: ParentChild = { id: "00000000-0000-4000-8000-0000000000a2", name: "Riya Mehta", section: "2-B" };
const NOW = new Date("2026-11-11T09:00:00Z");
const KEPT: KeptAnswer = {
  id: "00000000-0000-4000-8000-0000000000k1".replace("k1", "c1"),
  authorStaffId: "00000000-0000-4000-8000-0000000000s1",
  authorName: "Ritu Sharma",
  audience: "section",
  sectionId: "sec-4a",
  groupId: null,
  question: "What chapters are in next week's Hindi test?",
  answer: "Chapters 4 to 7.",
  answeredAt: "2026-11-11T04:00:00Z",
  untilAt: "2026-11-12T16:00:00Z",
  reuseCount: 0,
};

function context(children: ParentChild[] = [AARAV]): ParentToolContext {
  return { db: {} as never, schoolId: "school", today: "2026-11-11", children: async () => children };
}

function reads(rows: KeptAnswer[] = [KEPT], give = true): KeptReads & { audiences: ReturnType<typeof vi.fn> } {
  return {
    on: true,
    audiences: vi.fn(async () => childAudiences([{ via: "class_teacher", label: "Class teacher of 4-A", viaSectionId: "sec-4a", viaGroupId: null }], "4-A")),
    deps: async () => ({
      kept: async () => rows,
      countGiven: async () => {},
      checks: { id: "stand-in", judge: async () => ({ same: give, forEveryone: true, model: "stand-in" }) },
    }),
  };
}

const run = (r: KeptReads, input: { child: string | null; question: string }, ctx = context()) =>
  parentKeptTools(ctx, r, () => NOW).find((t) => t.name === KEPT_ANSWER_TOOL)!.run(input, undefined);

describe("kept_answer", () => {
  it("gives a teacher's kept answer in fixed words, with a button to ask the teacher instead", async () => {
    const r = reads();
    const out = await run(r, { child: null, question: "Which chapters will the Hindi unit test cover?" });
    expect(r.audiences).toHaveBeenCalledWith(expect.anything(), AARAV.id, "4-A");
    expect(out.output).toEqual({
      answer: "Ritu Sharma answered this for the parents of 4-A today: Chapters 4 to 7.",
      sayIt: "Give this answer in exactly these words, and add nothing to it.",
      notWhatTheyAsked: "The button below asks Ritu Sharma instead, if it isn't what they asked.",
    });
    expect(out.line).toBe("Ritu Sharma's answer, given again");
    expect(out.links).toEqual([
      {
        href: `/parent/messages/new?child=${AARAV.id}&to=staff:${KEPT.authorStaffId}&kept=${KEPT.id}&words=Which%20chapters%20will%20the%20Hindi%20unit%20test%20cover%3F`,
        title: "Not what you asked? Ask Ritu Sharma",
        first: true,
      },
    ]);
    expect(ownPath(out.links![0]!.href)).toBe(true);
  });

  it("says none was found, so Rahat looks further or proposes a message", async () => {
    const out = await run(reads([KEPT], false), { child: "Aarav", question: "When is the Hindi test?" });
    expect(out.output).toEqual({ none: "No teacher has answered this for the other parents of Aarav Mehta's Section or subjects in the last day and a half." });
    expect(out.links).toBeUndefined();
  });

  it("is not offered while no checker is switched on, and claims nothing when its key is missing", async () => {
    expect(parentKeptTools(context(), { ...reads(), on: false })).toEqual([]);
    const unkeyed: KeptReads = { ...reads(), deps: async () => ({ kept: async () => [KEPT], countGiven: async () => {}, checks: null }) };
    const out = await run(unkeyed, { child: null, question: "When is the Hindi test?" });
    expect(out.output).toEqual({ none: "Teachers' answers to other parents can't be looked at just now." });
  });

  it("asks which child when the parent has two and named neither", async () => {
    const out = await run(reads(), { child: null, question: "Which chapters?" }, context([AARAV, RIYA]));
    expect(out.output).toMatchObject({ whichChild: "Ask the parent which child they mean." });
  });

  it("leaves the question out of the button when it would make the address too long", () => {
    const long = notWhatAskedLink({ childId: AARAV.id, authorStaffId: KEPT.authorStaffId!, authorName: "Ritu Sharma", keptId: KEPT.id, question: "word ".repeat(80) });
    expect(long.href).not.toContain("words=");
    expect(ownPath(long.href)).toBe(true);
  });
});
