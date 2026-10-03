import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * recordWhatTheyDo with the two actions it uses mocked: it hands each piece
 * to assignTeacher or assignResponsibility (the same checked actions as Who
 * teaches what and the Class teachers list), counts what was recorded, and
 * names what was not, without undoing the rest.
 */

const { mockAssignTeacher, mockAssignResponsibility } = vi.hoisted(() => ({
  mockAssignTeacher: vi.fn(),
  mockAssignResponsibility: vi.fn(),
}));
vi.mock("./setup-teaching", () => ({ assignTeacher: mockAssignTeacher }));
vi.mock("./setup-responsibilities", () => ({ assignResponsibility: mockAssignResponsibility }));

import { recordWhatTheyDo } from "./setup-staff-roles";

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const PERSON = id(1);

beforeEach(() => vi.clearAllMocks());

describe("recordWhatTheyDo", () => {
  it("records each piece through the shared actions, from one day, and names what was refused", async () => {
    mockAssignTeacher.mockResolvedValueOnce({ ok: true }).mockResolvedValueOnce({ ok: false, error: "They already teach this group." });
    mockAssignResponsibility
      .mockResolvedValueOnce({ ok: false, error: "This Section already has a Class teacher, Ritu Verma." })
      .mockResolvedValueOnce({ ok: true });
    const result = await recordWhatTheyDo("sunrise", PERSON, {
      from: "2026-10-03",
      teaching: [
        { groupId: id(10), label: "Mathematics, 8-A" },
        { groupId: id(11), label: "Mathematics, 8-B" },
      ],
      classTeacherOf: { sectionId: id(20), label: "8-B" },
      responsibilities: [{ code: "in_charge", label: "In charge: Class I", classLevelIds: [id(30)] }],
    });
    expect(result).toEqual({
      ok: true,
      id: PERSON,
      recorded: 2,
      missed: [
        { label: "Mathematics, 8-B", error: "They already teach this group." },
        { label: "Class teacher of 8-B", error: "This Section already has a Class teacher, Ritu Verma." },
      ],
    });
    expect(mockAssignTeacher).toHaveBeenCalledWith("sunrise", { groupId: id(10), staffId: PERSON, from: "2026-10-03" });
    expect(mockAssignResponsibility).toHaveBeenCalledWith("sunrise", {
      staffId: PERSON,
      code: "class_teacher",
      sectionId: id(20),
      from: "2026-10-03",
    });
    expect(mockAssignResponsibility).toHaveBeenCalledWith("sunrise", {
      staffId: PERSON,
      code: "in_charge",
      classLevelIds: [id(30)],
      subjectId: null,
      from: "2026-10-03",
    });
  });

  it("checks the person and the day before recording anything", async () => {
    expect(await recordWhatTheyDo("sunrise", "nope", { from: "2026-10-03", teaching: [], classTeacherOf: null, responsibilities: [] })).toMatchObject({ ok: false });
    expect(await recordWhatTheyDo("sunrise", PERSON, { from: "", teaching: [], classTeacherOf: null, responsibilities: [] })).toMatchObject({ ok: false });
    expect(mockAssignTeacher).not.toHaveBeenCalled();
  });
});
