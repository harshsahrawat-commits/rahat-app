// @vitest-environment happy-dom
// House points after a save whose answer was lost on the way: whatever the admin changes before she saves
// again, no house gets its points twice (review of #1953). And a pasted reason that is too long. The stand-in
// keeps a save by its key as give_house_points() does, which supabase/rls.integration.test.ts checks on a real
// database.

import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { HOUSE_POINTS_REASON_MAX } from "@/lib/school/house-points";
import { DEFAULT_TERMS } from "@/lib/terms";

type Given = { house: string; points: number; reason: string; key: string; takenBack?: boolean };
type Asked = { points: readonly { house: string; points: number }[]; key: string; reason: string; on: string };

const { school, give } = vi.hoisted(() => ({
  school: { kept: [] as Given[], loseNext: false, unreadable: false },
  give: { calls: 0 },
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }) }));
vi.mock("@/app/actions/setup-clubs", async () => {
  const { clubsCopy } = await import("../copy");
  const E = clubsCopy().errors;
  return {
    takeBackHousePoints: vi.fn(),
    giveHousePoints: async (_slug: string, { points, key, reason }: Asked) => {
      give.calls += 1;
      if ([...reason].length > HOUSE_POINTS_REASON_MAX) return { ok: false, error: E.pointsReason, field: "description" };
      const before = school.kept.filter((g) => g.key === key);
      const same = before.length === points.length && points.every((p) => before.some((g) => g.house === p.house && g.points === p.points && g.reason === reason && !g.takenBack));
      if (before.length > 0 && !same) {
        if (school.unreadable) return { ok: false, error: "Couldn't reach" };
        const kept = before.filter((g) => !g.takenBack).map((g) => g.house);
        return { ok: false, error: kept.length > 0 ? E.pointsSaved : E.pointsTakenBack, kept };
      }
      if (before.length === 0) school.kept.push(...points.map((p) => ({ ...p, reason, key })));
      if (school.loseNext) {
        school.loseNext = false;
        throw new Error("the connection dropped");
      }
      return { ok: true };
    },
  };
});

import { clubsCopy } from "../copy";
import PointsManager from "./PointsManager";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const E = clubsCopy().errors;
let root: Root;
let page: HTMLDivElement;

beforeEach(() => {
  Object.assign(school, { kept: [], loseNext: false, unreadable: false });
  give.calls = 0;
  page = document.createElement("div");
  document.body.append(page);
  root = createRoot(page);
  act(() =>
    root.render(
      createElement(PointsManager, {
        school: "dev-school",
        terms: DEFAULT_TERMS,
        session: { name: "2026-27", from: "2026-04-01", to: "2026-12-22" },
        houses: ["Aravali", "Shivalik"].map((name) => ({ id: name, name, colour: null, points: 0 })),
        entries: [],
        more: false,
      }),
    ),
  );
});
afterEach(() => {
  act(() => root.unmount());
  page.remove();
});

const box = (label: string) => {
  const id = [...page.querySelectorAll("label")].find((l) => l.textContent!.startsWith(label))!.htmlFor;
  return document.getElementById(id) as HTMLInputElement;
};
const write = (label: string, value: string) =>
  act(() => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(box(label), value);
    box(label).dispatchEvent(new Event("input", { bubbles: true }));
  });
const save = () =>
  act(async () => {
    page.querySelector<HTMLButtonElement>("button[type=submit]")!.click();
    await new Promise((done) => setTimeout(done, 20));
  });
/** What each house has: the points kept and not taken back. */
const totals = () => {
  const all: Record<string, number> = {};
  for (const g of school.kept) if (!g.takenBack) all[g.house] = (all[g.house] ?? 0) + g.points;
  return all;
};

describe("House points when the answer to a save is lost", () => {
  it("Shivalik's 20 is kept and the answer lost; she adds 5 for Aravali and saves, and saves again as the page asks: Shivalik stays at 20 and Aravali has 5", async () => {
    write("Shivalik", "20");
    school.loseNext = true;
    await save();
    expect(box("Shivalik").value).toBe("20");
    write("Aravali", "5");
    await save();
    expect(page.textContent).toContain(E.pointsSaved);
    expect([box("Shivalik").value, box("Aravali").value]).toEqual(["", "5"]);
    await save();
    expect(totals()).toEqual({ Shivalik: 20, Aravali: 5 });
  });

  it("she puts Shivalik's 20 right to 25 in place of adding a house: the box is empty again, and Save gives nothing more", async () => {
    write("Shivalik", "20");
    school.loseNext = true;
    await save();
    write("Shivalik", "25");
    await save();
    expect(box("Shivalik").value).toBe("");
    await save();
    expect(totals()).toEqual({ Shivalik: 20 });
    expect(page.textContent).toContain(clubsCopy().points.nothing);
  });

  it("saved again with nothing changed, the points count once", async () => {
    write("Shivalik", "20");
    school.loseNext = true;
    await save();
    await save();
    expect(give.calls).toBe(2);
    expect(totals()).toEqual({ Shivalik: 20 });
    expect(box("Shivalik").value).toBe("");
  });

  it("what was kept has been taken back since: the box keeps its 20, and one more Save gives it", async () => {
    write("Shivalik", "20");
    school.loseNext = true;
    await save();
    school.kept[0]!.takenBack = true;
    await save();
    expect(page.textContent).toContain(E.pointsTakenBack);
    expect(box("Shivalik").value).toBe("20");
    await save();
    expect(totals()).toEqual({ Shivalik: 20 });
  });

  it("when Rahat can't tell what was kept, the boxes stay as they are and every further Save is refused until it can", async () => {
    write("Shivalik", "20");
    school.loseNext = true;
    await save();
    write("Aravali", "5");
    school.unreadable = true;
    await save();
    await save();
    expect([box("Shivalik").value, box("Aravali").value]).toEqual(["20", "5"]);
    expect(totals()).toEqual({ Shivalik: 20 });
    school.unreadable = false;
    await save();
    await save();
    expect(totals()).toEqual({ Shivalik: 20, Aravali: 5 });
  });
});

describe("What the points are for, when the reason is too long", () => {
  it("a pasted reason of 130 characters stays whole in its box and is refused beside it; shortened, it is saved", async () => {
    const pasted = `${"Inter-house quiz, senior round. ".repeat(4)}Shield.`.slice(0, 130).padEnd(130, "!");
    write("Shivalik", "20");
    write(clubsCopy().points.reason, pasted);
    // The box sets no limit of its own: a browser would cut the end off what is pasted.
    expect(box(clubsCopy().points.reason).maxLength).toBe(-1);
    await save();
    expect(box(clubsCopy().points.reason).value).toBe(pasted);
    expect(box(clubsCopy().points.reason).getAttribute("aria-invalid")).toBe("true");
    expect(page.textContent).toContain(E.pointsReason);
    expect([box("Shivalik").value, totals()]).toEqual(["20", {}]);
    write(clubsCopy().points.reason, "Inter-house quiz");
    await save();
    expect(school.kept).toMatchObject([{ house: "Shivalik", points: 20, reason: "Inter-house quiz" }]);
  });
});
