// @vitest-environment happy-dom
// One piece of homework's page and the "Not done" marks (../marks.ts): the
// page says from which moment it knows of a mark, and that is the moment
// before it was read. A mark Rahat keeps while the page is being read may not
// be in it, so the page must not claim to know better.

import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const { readHomeworkToChange, readHomeworkChildren } = vi.hoisted(() => ({ readHomeworkToChange: vi.fn(), readHomeworkChildren: vi.fn() }));
vi.mock("next/navigation", async (original) => ({ ...(await original<object>()), useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock("@/lib/school/staff-actor", async (original) => ({ ...(await original<object>()), staffForPage: async () => ({ schoolId: "sunrise", staffId: "staff-rao" }) }));
vi.mock("@/lib/attendance/register", async (original) => ({ ...(await original<object>()), todayInIndia: () => "2027-01-07" }));
vi.mock("../../calendar-reads", () => ({ schoolCalendars: async () => [] }));
vi.mock("../read", () => ({ readHomeworkToChange, readHomeworkChildren }));
vi.mock("@/app/actions/homework", () => ({ setHomework: vi.fn(), changeHomework: vi.fn(), deleteHomework: vi.fn() }));

import OneHomeworkPage from "./page";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const PIECE = "90000000-0000-4000-8000-000000000001";
const NINE = Date.UTC(2027, 0, 7, 3, 30);
const FOUND = {
  of: { id: "hindi-4a", label: "Hindi, 4-A", days: { first: "2027-01-08", yearAhead: false, last: "2027-03-31", closed: {} } },
  piece: { id: PIECE, body: "Write page 12 again", dueOn: "2027-01-07", changedAt: null, files: [] },
};

let page: HTMLElement;
let root: ReturnType<typeof createRoot>;
/** The page, asked for at a moment and read in ten seconds, with Dev unmarked. */
const openAt = async (moment: number) => {
  vi.setSystemTime(moment);
  const drawn = await OneHomeworkPage({ params: Promise.resolve({ school: "sunrise", homeworkId: PIECE }), searchParams: Promise.resolve({}) });
  await act(async () => root.render(drawn));
};
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  readHomeworkToChange.mockImplementation(async () => {
    vi.setSystemTime(Date.now() + 5_000);
    return FOUND;
  });
  readHomeworkChildren.mockImplementation(async () => {
    vi.setSystemTime(Date.now() + 5_000);
    return [{ id: "dev", name: "Dev Nair", rollNo: "4", notDone: false }];
  });
  page = document.createElement("div");
  document.body.append(page);
  root = createRoot(page);
});
afterEach(() => {
  act(() => root.unmount());
  page.remove();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it("Rahat keeps Mrs Rao's mark beside Dev while it is still reading the page she opened again: his box stays ticked, as his family sees it", async () => {
  await openAt(NINE);
  const box = () => page.querySelector<HTMLInputElement>('li input[type="checkbox"]')!;
  // Kept a minute later, three seconds into the next reading of the page.
  vi.stubGlobal("fetch", async () => Response.json({ ok: true, at: NINE + 63_000 }));
  await act(async () => box().click());
  expect(box().checked).toBe(true);
  await openAt(NINE + 60_000);
  expect(box().checked).toBe(true);
  // One she opens after that knows of every mark, so a colleague who took it off shows.
  await openAt(NINE + 120_000);
  expect(box().checked).toBe(false);
});
