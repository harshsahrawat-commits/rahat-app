/**
 * The progress card page's small decisions (view.ts; review of #2023): how
 * many cards Share would send, what the open card's form is given, and where
 * Your Class and Report cards lead to the page. The page and both ways in use
 * these very functions.
 */
import { describe, expect, it } from "vitest";
import { PROGRESS_AREAS, type ProgressAreas } from "@/lib/progress-card/areas";
import type { ChildCard } from "./read";
import { cardPageView, progressCardWayIn } from "./view";

const ALL = Object.fromEntries(PROGRESS_AREAS.map(({ key }) => [key, { level: "progressing" as const }]));
const THREE = { physical: { level: "beginner" as const }, language: { level: "proficient" as const }, cognitive: { level: "progressing" as const } };

const child = (studentId: string, card: ChildCard["card"]): ChildCard => ({ studentId, name: studentId, rollNo: null, placedToday: true, card });
const saved = (areas: ProgressAreas, sharedAt: string | null = null) => ({
  areas,
  sharedAt,
  writerName: "Meena Das",
  savedAt: "2026-12-20T06:30:00.654321+00:00",
});

describe("what Share would send on the progress card page", () => {
  it("UKG-A has 4 finished cards, 2 of them shared already, 1 card with three areas and 1 child with none: Share sends 2, and 2 stay unfinished", () => {
    const view = cardPageView(
      [
        child("aarav", saved(ALL, "2026-12-01T05:00:00+00:00")),
        child("bhavna", saved(ALL, "2026-12-01T05:00:00+00:00")),
        child("dev", saved(ALL)),
        child("kabir", saved(ALL)),
        child("meera", saved(THREE)),
        child("riya", null),
      ],
      undefined,
    );
    expect([view.finished, view.shared, view.ready, view.unfinished]).toEqual([4, 2, 2, 2]);
  });
});

describe("the card open on the right", () => {
  const rows = [child("aarav", saved(THREE)), child("bhavna", saved(ALL, "2026-12-01T05:00:00+00:00")), child("riya", null)];

  it("Mrs Das opens Aarav's card: its form is given his three areas and the moment it was last saved, which its next save sends back, and it can be changed", () => {
    const { open, form } = cardPageView(rows, "aarav");
    expect(open.studentId).toBe("aarav");
    expect(form).toEqual({ studentId: "aarav", childName: "aarav", areas: THREE, seen: "2026-12-20T06:30:00.654321+00:00", shared: null });
  });

  it("Bhavna's card was shared on 1 December: it opens as shared, to be shown and never changed, saying who wrote it, Meena Das, not that she shared it", () => {
    expect(cardPageView(rows, "bhavna").form.shared).toBe("Shared with the family on 1 December 2026. Written by Meena Das. A shared card is kept as it is.");
  });

  it("Riya has no card yet: an empty form, with nothing saved before", () => {
    expect(cardPageView(rows, "riya").form).toEqual({ studentId: "riya", childName: "riya", areas: {}, seen: null, shared: null });
  });

  it("an address naming no child of the term opens the first child's card", () => {
    expect(cardPageView(rows, "someone-else").open.studentId).toBe("aarav");
    expect(cardPageView(rows, undefined).open.studentId).toBe("aarav");
  });
});

describe("the way in to the progress card page", () => {
  it("in UKG-A, which keeps a progress card, Your Class leads to UKG-A's page by name, so a teacher who also keeps last year's UKG-A is not asked which one", () => {
    expect(progressCardWayIn("sunrise", "ukg-a", true)).toBe("/sunrise/your-class/progress-card?section=ukg-a");
  });

  it("Report cards leads to the same term's cards", () => {
    expect(progressCardWayIn("sunrise", "ukg-a", true, "t2")).toBe("/sunrise/your-class/progress-card?section=ukg-a&term=t2");
  });

  it("in 1-A, which keeps marks, there is no way in", () => {
    expect(progressCardWayIn("sunrise", "one-a", false)).toBeNull();
    expect(progressCardWayIn("sunrise", "one-a", false, "t2")).toBeNull();
  });
});
