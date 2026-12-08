import { beforeEach, describe, expect, it, vi } from "vitest";
import { createMockSupabase } from "@/lib/test-utils/supabase-mock";

/**
 * The CBSE circulars in "Waiting for you" (./waiting.ts, circularsToActOn),
 * with the circulars' read mocked: the scene of #1133, where a failed read
 * of the circulars took the whole list, and the home page with it, down.
 */

const { mockLists } = vi.hoisted(() => ({ mockLists: vi.fn() }));
vi.mock("./circulars-read", () => ({ staffBoardCircularsForLists: mockLists, staffBoardCirculars: vi.fn() }));

import { circularsToActOn } from "./waiting";
import type { StaffActor } from "@/lib/school/staff-actor";

const TODAY = "2026-11-30";
const actor = () => ({ supabase: createMockSupabase({ user: { id: "u1" }, responses: { "cleared_items.select": { data: [], error: null } } }), schoolId: "s1" }) as unknown as StaffActor;

beforeEach(() => vi.clearAllMocks());

describe("the CBSE circulars in Mrs Mehta's Waiting for you", () => {
  // Harsh, 5 December 2026 (audit F-263, "Page line only"): the Board circulars page carries the line, Waiting for you and the bell carry nothing.
  it("still opens when her circulars can't be read, with no card in her Waiting for you and nothing for her bell", async () => {
    mockLists.mockResolvedValue({ circulars: [], failed: true });
    const items = await circularsToActOn(actor(), "dev-school", TODAY);
    expect(items).toEqual([]);
  });

  it("lists a circular to act on by 15 December when the read works", async () => {
    mockLists.mockResolvedValue({
      circulars: [
        {
          id: "exam",
          board: "cbse",
          title: "Practical exams",
          publishedOn: "2026-11-28",
          foundAt: "2026-11-29T00:10:00Z",
          hasCopy: true,
          reading: { summary: "CBSE sets the practical exam dates.\nSchools upload marks by 15 December.", action: "by_date", actBy: "2026-12-15", stages: [], everyClass: false, aboutAssessment: false, readAt: "2026-11-29T00:40:00Z" },
        },
      ],
      failed: false,
    });
    const items = await circularsToActOn(actor(), "dev-school", TODAY);
    expect(items.map((i) => [i.key, i.dueOn])).toEqual([["circular:exam:act-by", "2026-12-15"]]);
  });
});
