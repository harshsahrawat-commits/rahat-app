import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * The circulars as the home page's lists read them (./circulars-read.ts):
 * a failed read of the CBSE circulars leaves them out and says it failed,
 * so "Waiting for you", "For your information" and the rest of the home page
 * still open (#1133). Which circulars each person reads is the database's,
 * tested in the RLS suite.
 */

const { mockActor, mockRead } = vi.hoisted(() => ({ mockActor: vi.fn(), mockRead: vi.fn() }));
vi.mock("@/lib/school/staff-actor", () => ({ staffForPage: mockActor }));
vi.mock("@/lib/board-circulars/read", () => ({ readSchoolBoardCirculars: mockRead }));

import { staffBoardCircularsForLists } from "./circulars-read";

beforeEach(() => {
  vi.clearAllMocks();
  mockActor.mockResolvedValue({ supabase: {}, schoolId: "s1", codes: ["circulars.receive"] });
});

describe("the CBSE circulars on the home page's lists", () => {
  it("keeps the home page open when Mrs Mehta's circulars can't be read: no circulars, and a note that the read failed", async () => {
    mockRead.mockRejectedValue(new Error("board_circulars refused (42501)"));
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    await expect(staffBoardCircularsForLists("fail-school")).resolves.toEqual({ circulars: [], failed: true });
    spy.mockRestore();
  });

  it("gives the circulars as they were read when the read works", async () => {
    mockRead.mockResolvedValue([{ id: "a" }]);
    await expect(staffBoardCircularsForLists("ok-school")).resolves.toEqual({ circulars: [{ id: "a" }], failed: false });
  });
});
