// @vitest-environment happy-dom
// One piece of homework's page while its day is still to come (docs/
// homework.md): Aarav's family has handed his photo in, Dev and Riya have
// not. Nobody is ever called missing, so only Aarav is listed; and a teacher
// about to delete the piece is told what goes with it.

import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const { readHomeworkChildren } = vi.hoisted(() => ({ readHomeworkChildren: vi.fn() }));
vi.mock("next/navigation", async (original) => ({ ...(await original<object>()), useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock("@/lib/school/staff-actor", async (original) => ({ ...(await original<object>()), staffForPage: async () => ({ schoolId: "sunrise", staffId: "staff-rao" }) }));
vi.mock("../../calendar-reads", () => ({ schoolCalendars: async () => [] }));
vi.mock("../read", () => ({
  readHomeworkToChange: async () => ({
    of: { id: "hindi-4a", label: "Hindi, 4-A", days: { first: "2027-01-07", yearAhead: false, last: "2027-03-31", closed: {} } },
    piece: { id: "90000000-0000-4000-8000-000000000001", body: "Write page 12 again", dueOn: "2027-01-07", changedAt: null, files: [] },
  }),
  readHomeworkChildren,
}));
vi.mock("@/app/actions/homework", () => ({ setHomework: vi.fn(), changeHomework: vi.fn(), deleteHomework: vi.fn() }));

import OneHomeworkPage from "./page";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const handedIn = { at: "2027-01-05T14:00:00Z", changedAt: "2027-01-06T02:00:00Z", files: [{ id: "g1", name: "Page 12.jpg" }] };
let page: HTMLElement;
let root: ReturnType<typeof createRoot>;
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: Date.UTC(2027, 0, 6, 3, 30) });
  page = document.createElement("div");
  document.body.append(page);
  root = createRoot(page);
});
afterEach(() => {
  act(() => root.unmount());
  page.remove();
  vi.useRealTimers();
});

it("the day before it is due Mrs Rao sees Aarav's photo and no other child's name, and Delete tells her one family's work goes too", async () => {
  readHomeworkChildren.mockResolvedValue([
    { id: "aarav", name: "Aarav Mehta", rollNo: "1", notDone: false, handedIn },
    { id: "dev", name: "Dev Nair", rollNo: "4", notDone: false, handedIn: null },
    { id: "riya", name: "Riya Sharma", rollNo: "9", notDone: false, handedIn: null },
  ]);
  const drawn = await OneHomeworkPage({
    params: Promise.resolve({ school: "sunrise", homeworkId: "90000000-0000-4000-8000-000000000001" }),
    searchParams: Promise.resolve({}),
  });
  await act(async () => root.render(drawn));
  expect(page.textContent).toContain("Aarav Mehta");
  expect(page.textContent).toContain("Handed in on 5 January · Changed on 6 January");
  expect(page.textContent).not.toMatch(/Dev Nair|Riya Sharma/);
  await act(async () => [...page.querySelectorAll("button")].find((b) => b.getAttribute("aria-label") === "Delete this homework")!.click());
  expect(document.body.textContent).toContain("with what one family handed in, and it can't be brought back.");
});
