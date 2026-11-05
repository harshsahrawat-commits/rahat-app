import { describe, expect, it } from "vitest";
import { awayOutcome, runAway, type AwayDeps, type AwayDue } from "./away";
import type { DueOutcome } from "./due";

const GUPTA = { userId: "user-gupta", schoolId: "school-dev" };
const SHARMA = { userId: "user-sharma", schoolId: "school-dev" };
const due = (who: { userId: string; schoolId: string }, n: number): AwayDue => ({ ...who, taskId: `task-${who.userId}-${n}`, nextRunAt: `2026-11-06T02:0${n}:00Z` });
const AT = new Date("2026-11-06T02:05:00Z");

function deps(over: { due?: AwayDue[]; runFor?: (who: { userId: string; schoolId: string }) => Promise<DueOutcome | "not_staff">; clock?: () => Date } = {}) {
  const visited: string[] = [];
  const d: AwayDeps = {
    due: async () => over.due ?? [due(GUPTA, 1)],
    runFor: async (who) => {
      visited.push(who.userId);
      return over.runFor ? over.runFor(who) : { ran: 1, skipped: 0, held: 0 };
    },
    now: over.clock ?? (() => AT),
  };
  return { d, visited };
}

describe("Rahat's clock while people are away", () => {
  it("runs each person's due tasks once, in the order of their earliest task, however many are due", async () => {
    const { d, visited } = deps({ due: [due(GUPTA, 1), due(SHARMA, 2), due(GUPTA, 3)] });
    const out = await runAway(d, { stopBy: AT.getTime() + 60_000 });
    expect(visited).toEqual(["user-gupta", "user-sharma"]);
    expect(out).toEqual({ people: 2, ran: 2, skipped: 0, held: 0, notStaff: 0, failed: 0, left: 0 });
    expect(awayOutcome(out)).toBe("ok");
  });

  it("keeps a person at two schools apart", async () => {
    const { d, visited } = deps({ due: [due(GUPTA, 1), due({ ...GUPTA, schoolId: "school-two" }, 2)] });
    expect((await runAway(d, { stopBy: AT.getTime() + 60_000 })).people).toBe(2);
    expect(visited).toEqual(["user-gupta", "user-gupta"]);
  });

  it("adds up what the rule did, and counts someone no longer on the staff apart", async () => {
    const { d } = deps({
      due: [due(GUPTA, 1), due(SHARMA, 2)],
      runFor: async (who) => (who.userId === "user-sharma" ? "not_staff" : { ran: 1, skipped: 1, held: 1 }),
    });
    expect(await runAway(d, { stopBy: AT.getTime() + 60_000 })).toEqual({ people: 2, ran: 1, skipped: 1, held: 1, notStaff: 1, failed: 0, left: 0 });
  });

  it("goes on to the next person when one fails, and says so", async () => {
    const { d, visited } = deps({
      due: [due(GUPTA, 1), due(SHARMA, 2)],
      runFor: async (who) => {
        if (who.userId === "user-gupta") throw new Error("model down");
        return { ran: 1, skipped: 0, held: 0 };
      },
    });
    const out = await runAway(d, { stopBy: AT.getTime() + 60_000 });
    expect(visited).toEqual(["user-gupta", "user-sharma"]);
    expect(out).toMatchObject({ people: 2, ran: 1, failed: 1 });
    expect(awayOutcome(out)).toBe("partial");
    expect(awayOutcome({ ...out, ran: 0, failed: 2 })).toBe("failed");
  });

  it("starts nobody new after its time is up, and leaves them for the next call", async () => {
    let t = AT.getTime();
    const { d, visited } = deps({ due: [due(GUPTA, 1), due(SHARMA, 2)], clock: () => new Date((t += 30_000)) });
    const out = await runAway(d, { stopBy: AT.getTime() + 75_000 });
    expect(visited).toEqual(["user-gupta"]);
    expect(out).toMatchObject({ people: 1, left: 1 });
    expect(awayOutcome(out)).toBe("partial");
  });

  it("does nothing when nothing is due", async () => {
    const { d, visited } = deps({ due: [] });
    expect(await runAway(d, { stopBy: AT.getTime() + 60_000 })).toEqual({ people: 0, ran: 0, skipped: 0, held: 0, notStaff: 0, failed: 0, left: 0 });
    expect(visited).toEqual([]);
  });
});
