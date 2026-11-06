import { describe, expect, it, vi } from "vitest";
import { RAHAT_BAR_EFFORT, RAHAT_BAR_LIGHT_MODEL, RAHAT_BAR_MODEL } from "@/lib/ai-models";
import { isPriced } from "./cost";
import { JevError, type Asker, type Reply } from "@/lib/jev/system-one";
import { ROUTER_BANK } from "./router-bank";
import { CHANGES_FLOOR, firstPick, fixedPick, jevRouter, kindFrom, laterPick, ROUTE_KINDS, ROUTE_TABLE, ROUTER_QUESTIONS, routerState } from "./router";

const choice = (pick: string): Reply => ({ type: "choice", choice: pick, probabilities: { [pick]: 0.8 }, confidence: 0.6 });
const noul = (p: number): Reply => ({ type: "noul", noul: p });

/** A stand-in for JEV's request of several questions, answering what a test names. */
function asker(answer: (state: string | Record<string, unknown>) => Record<string, Reply> | Error) {
  const states: (string | Record<string, unknown>)[] = [];
  const a: Asker = {
    async ask(state, questions) {
      states.push(state);
      expect(Object.keys(questions)).toEqual(["kind", "changes"]);
      const out = answer(state);
      if (out instanceof Error) throw out;
      return { model: "jev-test", answers: out, requestId: null };
    },
  };
  return { asker: a, states };
}

describe("the router's rule", () => {
  it("takes the kind JEV reads when the question does not draft or change", () => {
    for (const k of ["go", "fact", "count", "long"]) expect(kindFrom({ kind: choice(k), changes: noul(0.05) })).toBe(k);
  });

  it("makes anything that may draft or change a job, from 0.3 up, and keeps a long one long", () => {
    expect(kindFrom({ kind: choice("fact"), changes: noul(CHANGES_FLOOR) })).toBe("job");
    expect(kindFrom({ kind: choice("count"), changes: noul(0.5) })).toBe("job");
    expect(kindFrom({ kind: choice("go"), changes: noul(0.95) })).toBe("job");
    expect(kindFrom({ kind: choice("long"), changes: noul(0.9) })).toBe("long");
    expect(kindFrom({ kind: choice("fact"), changes: noul(0.29) })).toBe("fact");
  });

  it("refuses answers that are missing", () => {
    expect(() => kindFrom({ kind: choice("fact") })).toThrow();
    expect(() => kindFrom({ kind: noul(0.5), changes: noul(0.1) })).toThrow();
  });

  it("asks JEV only about the kinds its rule reads, a job being the Noul's", () => {
    expect(Object.keys(ROUTER_QUESTIONS.kind.criteria).sort()).toEqual(["count", "fact", "go", "long"]);
    expect(ROUTER_QUESTIONS.changes.type).toBe("noul");
  });
});

describe("the router's table", () => {
  it("follows the plan: one fact on Haiku at low; counting, jobs and long questions on Sonnet at low, medium and high", () => {
    expect(ROUTE_TABLE).toEqual({
      go: { model: RAHAT_BAR_LIGHT_MODEL, effort: "low" },
      fact: { model: RAHAT_BAR_LIGHT_MODEL, effort: "low" },
      count: { model: RAHAT_BAR_MODEL, effort: "low" },
      job: { model: RAHAT_BAR_MODEL, effort: "medium" },
      long: { model: RAHAT_BAR_MODEL, effort: "high" },
    });
    for (const k of ROUTE_KINDS) expect(isPriced(ROUTE_TABLE[k].model)).toBe(true);
  });

  it("starts a new chat from the table, or on Sonnet at medium when JEV did not answer", () => {
    expect(firstPick("fact")).toEqual({ model: RAHAT_BAR_LIGHT_MODEL, effort: "low", routedBy: "router" });
    expect(firstPick("long")).toEqual({ model: RAHAT_BAR_MODEL, effort: "high", routedBy: "router" });
    expect(firstPick(null)).toEqual({ model: RAHAT_BAR_MODEL, effort: RAHAT_BAR_EFFORT, routedBy: "fallback" });
  });

  it("keeps a chat's model for a later question and takes only its effort, or moves a Haiku chat up to Sonnet when Haiku is not enough (#620)", () => {
    expect(laterPick(RAHAT_BAR_MODEL, "fact")).toEqual({ model: RAHAT_BAR_MODEL, effort: "low" });
    expect(laterPick(RAHAT_BAR_MODEL, "long")).toEqual({ model: RAHAT_BAR_MODEL, effort: "high" });
    expect(laterPick(RAHAT_BAR_MODEL, null)).toEqual({ model: RAHAT_BAR_MODEL, effort: "medium" });
    expect(laterPick(RAHAT_BAR_LIGHT_MODEL, "go")).toEqual({ model: RAHAT_BAR_LIGHT_MODEL, effort: "low" });
    expect(laterPick(RAHAT_BAR_LIGHT_MODEL, null)).toEqual({ model: RAHAT_BAR_LIGHT_MODEL, effort: "medium" });
    for (const k of ["count", "job", "long"] as const) expect(laterPick(RAHAT_BAR_LIGHT_MODEL, k)).toEqual({ model: RAHAT_BAR_MODEL, effort: ROUTE_TABLE[k].effort });
  });

  it("with no router, starts every chat on Sonnet at medium and moves a Haiku chat up to it, never down (the owner, 6 November 2026)", () => {
    expect(fixedPick(null)).toEqual({ model: RAHAT_BAR_MODEL, effort: RAHAT_BAR_EFFORT });
    expect(fixedPick(RAHAT_BAR_MODEL)).toEqual({ model: RAHAT_BAR_MODEL, effort: "medium" });
    expect(fixedPick(RAHAT_BAR_LIGHT_MODEL)).toEqual({ model: RAHAT_BAR_MODEL, effort: "medium" });
  });

  it("sends every job in the labelled bank to Sonnet when JEV reads it as one", () => {
    const jobs = ROUTER_BANK.filter((q) => q.expected === "job");
    expect(jobs.length).toBeGreaterThanOrEqual(8);
    for (const q of jobs) expect(firstPick(q.expected).model).toBe(RAHAT_BAR_MODEL);
    expect(ROUTER_BANK).toHaveLength(33);
    expect(new Set(ROUTER_BANK.map((q) => q.id)).size).toBe(33);
  });
});

describe("the router on JEV", () => {
  it("sends the question, and on a later one the question before it", async () => {
    const jev = asker(() => ({ kind: choice("count"), changes: noul(0.1) }));
    const router = jevRouter(jev.asker);
    expect(await router.read("Who was absent in 3-A?", null)).toBe("count");
    expect(await router.read("And for 3-B?", "Who was absent in 3-A?")).toBe("count");
    expect(jev.states).toEqual([{ message: "Who was absent in 3-A?" }, { message: "And for 3-B?", earlier_message: "Who was absent in 3-A?" }]);
    expect(routerState("x", null)).toEqual({ message: "x" });
  });

  it("does not answer when JEV has no key, fails or answers something unreadable, and logs no words", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    expect(await jevRouter(null).read("Is Aarav here?", null)).toBeNull();
    expect(await jevRouter(asker(() => new JevError("JEV answered 529", 529, "req-1")).asker).read("Is Aarav here?", null)).toBeNull();
    expect(await jevRouter(asker(() => ({ kind: choice("fact") })).asker).read("Is Aarav here?", null)).toBeNull();
    expect(log.mock.calls.map((c) => c.join(" "))).toEqual(["rahat router: JEV 529", "rahat router: unreadable answer"]);
    log.mockRestore();
  });
});
