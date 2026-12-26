// @vitest-environment happy-dom
/**
 * The worksheets on homework already set (docs/homework.md): what the form
 * sends when Mrs Rao takes one off, puts another beside it, or saves while one
 * is still going up. The page is the real one over the rows the database
 * holds, so an id mixed up anywhere between the row and the save shows here: a
 * change names the upload (homework_files.file_id), never the row that ties
 * it to the piece.
 */

import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createMockSupabase } from "@/lib/test-utils/supabase-mock";

const { mockStaff, mockChange, mockKeep, store } = vi.hoisted(() => ({
  mockStaff: vi.fn(),
  mockChange: vi.fn(),
  mockKeep: vi.fn(),
  store: { wait: null as Promise<void> | null },
}));
vi.mock("@/lib/school/staff-actor", async (original) => ({ ...(await original<object>()), staffForPage: mockStaff }));
vi.mock("@/lib/attendance/register", async (original) => ({ ...(await original<object>()), todayInIndia: () => "2027-01-06" }));
vi.mock("../../calendar-reads", () => ({
  schoolCalendars: async () => [{ startsOn: "2026-04-01", endsOn: "2027-03-31", calendar: { saturdays: null, classSaturdays: new Map(), days: [] } }],
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock("@/app/actions/homework", () => ({
  setHomework: vi.fn(),
  changeHomework: mockChange,
  deleteHomework: vi.fn(),
  homeworkFileLink: vi.fn(async () => ({ ok: true, fileId: "upload-13", path: "p", token: "t" })),
  keepHomeworkFile: mockKeep,
}));
vi.mock("@/lib/supabase/client", () => ({
  createClient: () => ({
    storage: {
      from: () => ({
        uploadToSignedUrl: async () => {
          await store.wait;
          return { error: null };
        },
      }),
    },
  }),
}));

import { readAgain } from "../read-again";
import OneHomeworkPage from "./page";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const PIECE = "90000000-0000-4000-8000-000000000001";
const SUNRISE = "school-sunrise";
const responses = {
  "homework.select": {
    data: {
      id: PIECE,
      teaching_group_id: "hindi-4a",
      body: "Write page 12 again",
      due_on: "2027-01-07",
      set_by: "staff-rao",
      created_at: "2027-01-04T09:00:00Z",
      changed_at: null,
      setter: { full_name: "Mrs Rao" },
      files: [{ id: "row-12", file_id: "upload-12", name: "Page 12.pdf", position: 1 }],
    },
  },
  "rpc.groups_i_set_homework": { data: ["hindi-4a"] },
  "teaching_groups.select": { data: [{ id: "hindi-4a", name: null, kind: "section", subject_id: "hindi", session_id: "2026-27", closed_on: null }] },
  "teaching_group_sections.select": { data: [{ teaching_group_id: "hindi-4a", section_id: "4-a" }] },
  "class_levels.select": { data: [{ id: "class-4", name: "Class 4", short_name: "4", sort_order: 4 }] },
  "sections.select": { data: [{ id: "4-a", name: "A", class_level_id: "class-4" }] },
  "subjects.select": { data: [{ id: "hindi", name: "Hindi" }] },
  "academic_sessions.select": { data: [{ id: "2026-27", starts_on: "2026-04-01", ends_on: "2027-03-31" }] },
};

let page: HTMLElement;
let root: ReturnType<typeof createRoot>;
beforeEach(async () => {
  store.wait = null;
  mockChange.mockReset().mockResolvedValue({ ok: false, error: "Couldn't reach Rahat just now. Try again." });
  mockKeep.mockReset().mockImplementation(async (_slug: string, file: { fileId: string; name: string }) => ({ ok: true, fileId: file.fileId, name: file.name }));
  mockStaff.mockResolvedValue({ supabase: createMockSupabase({ responses }), schoolId: SUNRISE, slug: "sunrise", staffId: "staff-rao", role: "teacher", fullName: "Mrs Rao", codes: [] });
  page = document.createElement("div");
  document.body.append(page);
  root = createRoot(page);
  const drawn = await OneHomeworkPage({ params: Promise.resolve({ school: "sunrise", homeworkId: PIECE }), searchParams: Promise.resolve({}) });
  act(() => root.render(drawn));
});
afterEach(() => {
  act(() => root.unmount());
  page.remove();
});

const settle = () => new Promise((done) => setTimeout(done, 0));
const button = (name: string) => [...page.querySelectorAll("button")].find((b) => (b.getAttribute("aria-label") ?? b.textContent) === name)!;
const press = (name: string) =>
  act(async () => {
    button(name).click();
    await settle();
  });
/** She presses Save, or Enter in a box, which reaches the form even while the button is greyed. */
const save = () =>
  act(async () => {
    page.querySelector("form")!.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
    await settle();
  });
const add = (name: string) =>
  act(async () => {
    const input = page.querySelector<HTMLInputElement>('input[type="file"]')!;
    Object.defineProperty(input, "files", { configurable: true, value: [new File(["%PDF"], name, { type: "application/pdf" })] });
    input.dispatchEvent(new Event("change", { bubbles: true }));
    await settle();
  });
const sent = () => mockChange.mock.calls.map(([slug, input]) => [slug, input.homeworkId, input.fileIds]);

describe("Mrs Rao (teacher; Hindi, 4-A) changes homework that has one worksheet, Page 12.pdf", () => {
  it("she takes the worksheet off and saves: the homework is saved with none", async () => {
    await press("Remove Page 12.pdf");
    await save();
    expect(sent()).toEqual([["sunrise", PIECE, []]]);
  });

  it("she adds page 13 and saves: page 12 stays first and page 13 comes after it", async () => {
    await add("Page 13.pdf");
    await save();
    expect(sent()).toEqual([["sunrise", PIECE, ["upload-12", "upload-13"]]]);
  });

  it("she changes nothing about the worksheets: the save leaves them as they are", async () => {
    await save();
    expect(sent()).toEqual([["sunrise", PIECE, null]]);
  });

  it("while page 13 is still going up, Save sends nothing; once it is there, it goes with it", async () => {
    let arrives = () => {};
    store.wait = new Promise<void>((done) => (arrives = done));
    await add("Page 13.pdf");
    await save();
    expect(mockChange).not.toHaveBeenCalled();
    await act(async () => {
      arrives();
      await settle();
    });
    await save();
    expect(sent()).toEqual([["sunrise", PIECE, ["upload-12", "upload-13"]]]);
  });

  it("a mark is kept while page 13 is still going up: the page is not read again, which would lose it if that failed, until she has taken page 13 off", async () => {
    let arrives = () => {};
    store.wait = new Promise<void>((done) => (arrives = done));
    await add("Page 13.pdf");
    const read = vi.fn();
    readAgain(read);
    expect(read).not.toHaveBeenCalled();
    await act(async () => {
      arrives();
      await settle();
    });
    expect(read).not.toHaveBeenCalled();
    await press("Remove Page 13.pdf");
    expect(read).toHaveBeenCalledTimes(1);
  });
});
