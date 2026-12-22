import { describe, expect, it } from "vitest";
import { iyerSchool, SCHOOL } from "@/lib/test-utils/staff-parent-school";
import type { ServerSupabase, StaffToolContext } from "./context";
import { REAL_REQUEST_READS, requestTools } from "./requests";
import type { AnyRahatTool } from "./shape";

/**
 * The Rahat bar's messages, read through the real reads (REAL_REQUEST_READS)
 * for a member of staff whose own child is at the school (#934): Mrs Iyer,
 * an office clerk and Aarav's mother, whose family asked the office about
 * Aarav. In the Rahat bar, as in Messages, her family's questions are hers to
 * read as their asker, on her parent side: never one she answers for the
 * office, and never on her staff list. Her school is
 * lib/test-utils/staff-parent-school.ts.
 */

const ctx = (children?: string[]): StaffToolContext => ({
  db: iyerSchool(children) as unknown as ServerSupabase,
  userId: "u-iyer",
  schoolId: SCHOOL,
  slug: "dev",
  today: "2026-11-10",
  sections: async () => [],
  who: { admin: false, codes: [] },
});

const tool = (c: StaffToolContext, name: string): AnyRahatTool => requestTools(c).find((t) => t.name === name)!;
const listed = async (c: StaffToolContext) => {
  const { output } = await tool(c, "my_messages").run({ open: false }, undefined);
  return ((output as { conversations?: { id: string }[] }).conversations ?? []).map((r) => r.id).sort();
};

describe("the Rahat bar's messages for a clerk whose own family wrote to the office (#934)", () => {
  it("reads Mrs Iyer, office clerk and Aarav's mother, as the asker of her family's questions about Aarav, and as the office on Riya's", async () => {
    const c = ctx();
    const sides = new Map((await REAL_REQUEST_READS.list(c, "staff-iyer")).map((r) => [r.id, r.side]));
    expect(Object.fromEntries(sides)).toEqual({ "r-own": "asker", "r-answered": "asker", "r-riya": "recipient" });
    expect((await REAL_REQUEST_READS.conversation(c, "r-own", "staff-iyer"))?.request.side).toBe("asker");
  });

  it("lists only Riya's family's question in her messages in the Rahat bar, leaving her own family's two on her parent side", async () => {
    expect(await listed(ctx())).toEqual(["r-riya"]);
  });

  it("offers her no Decline on her family's question opened by its id, as the conversation page offers none", async () => {
    const { output } = await tool(ctx(), "read_message").run({ id: "r-own" }, undefined);
    const mayStill = (output as { mayStill?: string[] }).mayStill ?? [];
    expect(mayStill.join(" ")).not.toMatch(/decline/i);
    expect((output as { yourTurn?: boolean }).yourTurn).toBe(false);
  });

  it("lists all three for another clerk, who is not Aarav's parent, as before", async () => {
    expect(await listed(ctx([]))).toEqual(["r-answered", "r-own", "r-riya"]);
  });
});
