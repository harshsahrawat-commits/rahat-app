import { beforeEach, describe, expect, it, vi } from "vitest";
import type { LeftOut, TestPage } from "@/app/[school]/marks/read";

// What the server tells the model about the page, and who may ask. The page's own reads (readTestPage, readRemarkNames)
// stand in here: that they give only what the person may see is the database's rule, tested with them.
const { mockTestPage, mockRemarkNames } = vi.hoisted(() => ({ mockTestPage: vi.fn(), mockRemarkNames: vi.fn() }));
vi.mock("@/app/[school]/marks/read", () => ({ readTestPage: mockTestPage }));
vi.mock("@/app/[school]/remarks/read", () => ({ readRemarkNames: mockRemarkNames }));

import type { StaffActor } from "@/lib/school/staff-actor";
import type { MeantClaude } from "./meant";
import { readAsked, whoWasMeant } from "./meant-page";

const TEST = "aaaaaaaa-0000-4000-8000-00000000000a";
const PRAJWAL = "aaaaaaaa-0000-4000-8000-00000000000b";
const SCHOOL = "aaaaaaaa-0000-4000-8000-000000000001";
const MRS_RAO = { fullName: "Meera Rao", staffId: "staff-rao", userId: "user-rao", schoolId: SCHOOL } as unknown as StaffActor;

const row = (studentId: string, name: string, value: number | null, note: string | null = null) => ({
  studentId, name, rollNo: "1", note, mark: value === null ? { kind: "none" as const } : { kind: "marks" as const, value },
});
const sheet = (change: Partial<{ mine: boolean; publishedAt: string | null; leftOut: LeftOut[] }> = {}) =>
  ({
    group: { label: "Mathematics, 3-A" },
    mine: change.mine ?? true,
    test: { id: TEST, name: "Unit Test 2", publishedAt: change.publishedAt ?? null, sharedAt: null },
    rows: [row("id-aarav", "Aarav Sharma", 47.5, "Copied from his neighbour"), row("id-souvik", "Souvik Das", null), row("id-divya", "Divya Nambiar", null)],
    leftOut: change.leftOut ?? [],
  }) as unknown as TestPage;

/** A model that points at these places of the list. */
function claude(...children: number[]) {
  const sent: string[] = [];
  const client: MeantClaude = {
    messages: {
      parse: async (body) => {
        sent.push(JSON.stringify(body));
        return { parsed_output: { meant: [{ word: 1, children }] } };
      },
    },
  };
  return { sent, client };
}
const marks = { page: { kind: "marks" as const, testId: TEST }, said: "swavik", doubtful: ["swavik"] };
const remark = { page: { kind: "remark" as const, studentId: PRAJWAL }, said: "Prabhbar's attention drifts after lunch.", doubtful: ["Prabhbar"] };

beforeEach(() => {
  mockTestPage.mockReset().mockResolvedValue(sheet());
  mockRemarkNames.mockReset().mockResolvedValue({ name: "Prajwal Gowda", section: "3-A", classTeacher: true, known: ["Prajwal Gowda", "Prajwal Gowda", "Souvik Das"] });
});

describe("who may ask who was meant on a page", () => {
  it("Mrs Rao, about the test she keeps the marks of", async () => {
    expect(await whoWasMeant(MRS_RAO, marks, claude(2).client)).toEqual([[{ id: "id-souvik", name: "Souvik Das" }]]);
    expect(mockTestPage).toHaveBeenCalledWith(MRS_RAO, TEST);
  });

  it.each([
    ["a teacher who does not keep that test's marks", () => mockTestPage.mockResolvedValue(sheet({ mine: false }))],
    ["about a test the person cannot see", () => mockTestPage.mockResolvedValue(null)],
    ["about a test that is published, whose marks are closed", () => mockTestPage.mockResolvedValue(sheet({ publishedAt: "2026-12-20" }))],
  ])("not %s: nothing is sent to the model", async (_, given) => {
    given();
    const { sent, client } = claude(2);
    expect(await whoWasMeant(MRS_RAO, marks, client)).toBeNull();
    expect(sent).toEqual([]);
  });

  it("not a teacher who may not write about that child, nor about a note on a child who is not on the sheet", async () => {
    mockRemarkNames.mockResolvedValue(null);
    const { sent, client } = claude(1);
    expect(await whoWasMeant(MRS_RAO, remark, client)).toBeNull();
    expect(await whoWasMeant(MRS_RAO, { ...remark, page: { kind: "note", testId: TEST, studentId: PRAJWAL } }, client)).toBeNull();
    expect(sent).toEqual([]);
  });
});

describe("what is sent to the model", () => {
  it("on a mark sheet: her work, the test, the sheet's children and who has no mark yet; no id, no mark, no note and not her name", async () => {
    const { sent, client } = claude(2);
    await whoWasMeant(MRS_RAO, marks, client);
    const { content } = JSON.parse(sent[0]!).messages[0];
    expect(content).toContain("a teacher of Mathematics, 3-A");
    expect(content).toContain("entering marks for Unit Test 2, Mathematics, 3-A");
    expect(content).toContain("1. Aarav Sharma\n2. Souvik Das\n3. Divya Nambiar");
    expect(content).toContain("<without_a_mark_yet>\n2, 3\n");
    for (const kept of ["id-", TEST, SCHOOL, "47.5", "Copied", "Meera", "Rao", "staff-rao", "user-rao"]) expect(sent[0], kept).not.toContain(kept);
  });

  it("in a remark: whose Class teacher she is, the child it is about and the children she can open, each once", async () => {
    const { sent, client } = claude(1);
    expect(await whoWasMeant(MRS_RAO, remark, client)).toEqual([[{ id: null, name: "Prajwal Gowda" }]]);
    const { content } = JSON.parse(sent[0]!).messages[0];
    expect(content).toContain("the Class teacher of 3-A");
    expect(content).toContain("writing a remark about Prajwal Gowda");
    expect(content).toContain("<children>\n1. Prajwal Gowda\n2. Souvik Das\n</children>");
    for (const kept of [PRAJWAL, SCHOOL, "Meera", "Rao"]) expect(sent[0], kept).not.toContain(kept);
  });

  it.each([
    ["the note beside a mark", { kind: "note", testId: TEST, studentId: "id-souvik" } as const],
    ["a remark", { kind: "remark", studentId: PRAJWAL } as const],
  ])("holds no mark when she says one in %s: \"Rohaan got 36 in the test.\"", async (_, page) => {
    const { sent, client } = claude();
    await whoWasMeant(MRS_RAO, { page, said: "Rohaan got 36 in the test.", doubtful: ["Rohaan"] }, client);
    const { content } = JSON.parse(sent[0]!).messages[0];
    expect(content).toContain("Rohaan got … in the test.");
    expect(content).not.toContain("36");
  });

  it("holds only this sheet's children, so \"Zoya, forty\" (Zoya Khan is in 4-B) offers nobody", async () => {
    const { sent, client } = claude();
    expect(await whoWasMeant(MRS_RAO, { ...marks, said: "zoya", doubtful: ["zoya"] }, client)).toEqual([[]]);
    expect(sent[0]).not.toContain("Khan");
  });

  // The school has someone else enter Sauvik Dey's marks, so he isn't on her sheet (#1672).
  it("holds the class's children who aren't on her sheet too, after the listed ones and as children without a mark she can see, so the model may answer with Sauvik Dey as well as Souvik Das", async () => {
    mockTestPage.mockResolvedValue(sheet({ leftOut: [{ studentId: "id-sauvik", name: "Sauvik Dey", rollNo: "9" }] }));
    const { sent, client } = claude(2, 4);
    expect(await whoWasMeant(MRS_RAO, marks, client)).toEqual([[{ id: "id-souvik", name: "Souvik Das" }, { id: "id-sauvik", name: "Sauvik Dey" }]]);
    const { content } = JSON.parse(sent[0]!).messages[0];
    expect(content).toContain("3. Divya Nambiar\n4. Sauvik Dey");
    expect(content).toContain("<without_a_mark_yet>\n2, 3, 4\n");
    const note = { page: { kind: "note" as const, testId: TEST, studentId: "id-souvik" }, said: "Swavik helped him", doubtful: ["Swavik"] };
    expect(await whoWasMeant(MRS_RAO, note, claude(4).client)).toEqual([[{ id: null, name: "Sauvik Dey" }]]);
  });

  it("is nothing when a read fails: the page keeps its line", async () => {
    mockTestPage.mockRejectedValue(new Error("the database did not answer"));
    await expect(whoWasMeant(MRS_RAO, marks, claude(2).client)).rejects.toThrow();
  });
});

describe("the browser's question", () => {
  const asked = { school: SCHOOL, page: { kind: "marks", testId: TEST }, said: "swavik", doubtful: ["swavik"] };

  it("is read when it names a page and one to four words", () => {
    expect(readAsked(asked)).toEqual(asked);
    expect(readAsked({ ...asked, page: { kind: "remark", studentId: PRAJWAL } })).not.toBeNull();
    expect(readAsked({ ...asked, page: { kind: "note", testId: TEST, studentId: PRAJWAL } })).not.toBeNull();
  });

  it.each([
    ["nothing", null],
    ["the class attendance page, which never asks", { ...asked, page: { kind: "register", sectionId: TEST } }],
    ["a page that is not Rahat's id", { ...asked, page: { kind: "marks", testId: "1 or 1=1" } }],
    ["no words", { ...asked, doubtful: [] }],
    ["five words", { ...asked, doubtful: ["a", "b", "c", "d", "e"] }],
    ["more words than a remark's sentences around a name", { ...asked, said: "a".repeat(601) }],
  ])("is refused when it is %s", (_, body) => expect(readAsked(body)).toBeNull());

  it("cannot bring its own children: a list it sends is left out", () => {
    expect(readAsked({ ...asked, children: ["Zoya Khan"] })).toEqual(asked);
  });
});
