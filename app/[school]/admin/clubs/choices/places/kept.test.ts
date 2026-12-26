import { describe, expect, it } from "vitest";
import type { RoundChild } from "@/lib/school/club-round";
import { keepChanges, keptChanges } from "./kept";

/** Anita gives 400 of 600 children their clubs by hand, then leaves the page: nothing she chose may be lost. */

const store = (refuses = false) => {
  const kept = new Map<string, string>();
  const say = () => {
    if (refuses) throw new Error("storage is blocked");
  };
  return {
    kept,
    getItem: (k: string) => (say(), kept.get(k) ?? null),
    setItem: (k: string, v: string) => (say(), void kept.set(k, v)),
    removeItem: (k: string) => (say(), void kept.delete(k)),
  };
};
const child = (id: string, more: Partial<RoundChild> = {}): RoundChild => ({
  id, name: id, admissionNo: null, section: "8-A", onRahat: true, offered: ["music", "chess"], clubs: ["music", "chess"], answered: true, nowIn: [], turn: null, ...more,
});
const list = { round: "r1", lastDay: "2027-01-05", pupils: [child("aarav"), child("meera"), child("rohan", { nowIn: ["robotics"] })], clubs: ["chess", "music", "robotics"], proposed: { aarav: null, meera: null, rohan: null } };

describe("the clubs the admin chose by hand, before the places are given", () => {
  it("are still there when she comes back to the page", () => {
    const s = store();
    keepChanges(list, { aarav: "music", rohan: "robotics" }, s);
    expect(keptChanges(list, s)).toEqual({ aarav: "music", rohan: "robotics" });
  });

  it("leave out a child who has left the school, a club that has closed, one that is not for the child, and what the proposal says by now", () => {
    const s = store();
    keepChanges(list, { aarav: "music", meera: "robotics", rohan: "chess", kabir: "chess" }, s);
    expect(keptChanges(list, s)).toEqual({ aarav: "music", rohan: "chess" });
    expect(keptChanges({ ...list, clubs: ["music"] }, s)).toEqual({ aarav: "music" });
    expect(keptChanges({ ...list, proposed: { ...list.proposed, aarav: "music" } }, s)).toEqual({ rohan: "chess" });
  });

  it("belong to one choice of clubs and its last day: families given two more days start the list afresh", () => {
    const s = store();
    keepChanges(list, { aarav: "music" }, s);
    expect(keptChanges({ ...list, lastDay: "2027-01-07" }, s)).toEqual({});
    expect(keptChanges({ ...list, round: "r2" }, s)).toEqual({});
  });

  it("are gone once undone or given", () => {
    const s = store();
    keepChanges(list, { aarav: "music" }, s);
    keepChanges(list, {}, s);
    expect([...s.kept]).toEqual([]);
  });

  it("a browser that keeps nothing, or holds something else there, changes nothing on the page", () => {
    keepChanges(list, { aarav: "music" }, store(true));
    expect(keptChanges(list, store(true))).toEqual({});
    expect(keptChanges(list, null)).toEqual({});
    const s = store();
    keepChanges(list, { aarav: "music" }, s);
    for (const bad of ["{", "null", "[]", JSON.stringify({ lastDay: "2027-01-05", changes: [1] }), JSON.stringify({ lastDay: "2027-01-05", changes: { aarav: 7 } })]) {
      s.kept.set([...s.kept.keys()][0]!, bad);
      expect(keptChanges(list, s), bad).toEqual({});
    }
  });
});
