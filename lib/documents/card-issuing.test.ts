// Issuing one child's report card for a term (card-issuing.ts, pull request
// 11, part b), with the reads, the layout and the printing mocked: what the
// card is filled with (the typed places, a blank line for an empty one),
// which card it replaces, what is refused before a number is spent, and the
// term and title it is printed under. Who may issue is the database's
// (start_issue()), proven in the tenant-isolation suite; numbering, printing
// and filing in issuing.test.ts.

import { beforeEach, describe, expect, it, vi } from "vitest";
import { createMockSupabase, type MockResponses } from "@/lib/test-utils/supabase-mock";

const { mockPrint, mockLook, mockRecords, mockLayout } = vi.hoisted(() => ({
  mockPrint: vi.fn(),
  mockLook: vi.fn(),
  mockRecords: vi.fn(),
  mockLayout: vi.fn(),
}));
vi.mock("./issuing", () => ({ numberPrintAndFile: mockPrint }));
vi.mock("./look-read", () => ({ readDocumentLook: mockLook }));
vi.mock("./card-records", () => ({ readCardRecords: mockRecords }));
vi.mock("./card-layout", () => ({ readCardLayout: mockLayout }));

import { CARD_ISSUE_WORDS, issueReportCard } from "./card-issuing";
import { standingCard } from "./card-journey";
import { BLANK_LINE, type CardRecords } from "./fill";
import { ISSUE_WORDS } from "./words";

type Db = Parameters<typeof issueReportCard>[0];

const SCHOOL = "aaaaaaaa-0000-4000-8000-000000000001";
const USER = "aaaaaaaa-0000-4000-8000-0000000000a1";
const SECTION = "bbbbbbbb-0000-4000-8000-000000000001";
const TERM = "11111111-0000-4000-8000-000000000001";
const CHILD = "22222222-0000-4000-8000-000000000001";
const LAYOUT = "eeeeeeee-0000-4000-8000-000000000001";
const COULDNT = "Couldn't reach Rahat.";
const e = ISSUE_WORDS.errors;

const RECORDS: CardRecords = {
  values: { "child.name": "Aarav Test", "words.child": null, "words.parent": null, "words.result": null },
  lists: { subjects: [], assessments: [], areas: [] },
};
const chip = (key: string) => ({ type: "field", attrs: { key, label: key } });
const BODY = { type: "doc", content: [{ type: "paragraph", content: [chip("child.name"), chip("words.child"), chip("words.parent"), chip("card.number")] }] };
const LOOK = { font: "Inter", letterhead: null, prefix: "DPS", logo: null };

function db(responses: MockResponses = {}) {
  return createMockSupabase({
    user: { id: USER },
    responses: {
      "sections.select": { data: { id: SECTION, class_levels: { standard_level: 4 } } },
      "session_terms.select": { data: { id: TERM, name: "Term II" } },
      "report_card_entries.select": { data: [{ id: "e1", student_id: CHILD, field: "words.child", body: "I like reading." }] },
      "report_card_requests.select": { data: [] },
      "issued_documents.select": { data: [] },
      ...responses,
    },
  });
}

const input = { schoolId: SCHOOL, userId: USER, sectionId: SECTION, studentId: CHILD, termId: TERM, today: "2026-11-03" };

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
  mockLook.mockResolvedValue(LOOK);
  mockRecords.mockResolvedValue(RECORDS);
  mockLayout.mockResolvedValue({ stage: "preparatory", layoutId: LAYOUT, body: BODY });
  mockPrint.mockResolvedValue({ ok: true, issue: { id: "i1", number: "DPS/RC/2026-27/0001", issuedOn: "2026-11-03" } });
});

describe("standingCard", () => {
  it("is the printed card no printed card replaces", () => {
    expect(standingCard([])).toBeNull();
    const first = { id: "c1", number: "1", replaces_id: null };
    const second = { id: "c2", number: "2", replaces_id: "c1" };
    expect(standingCard([first])).toBe(first);
    expect(standingCard([second, first])).toBe(second);
  });
});

describe("issueReportCard", () => {
  it("fills the card with what was typed and a blank line for an empty place, and prints it under the term", async () => {
    const mock = db();
    expect(await issueReportCard(mock as unknown as Db, input, COULDNT)).toEqual({ ok: true, issueId: "i1", number: "DPS/RC/2026-27/0001", replaced: null, shown: false });
    expect(mockLayout).toHaveBeenCalledWith(mock, SCHOOL, 4);
    // The grades are those of the stage the Section's Class prints (Class 4: Preparatory), as the layout is.
    expect(mockRecords).toHaveBeenCalledWith(mock, SCHOOL, { studentId: CHILD, termId: TERM, today: "2026-11-03", stage: "preparatory" });
    const [, printed, couldnt] = mockPrint.mock.calls[0]!;
    expect(couldnt).toBe(COULDNT);
    expect(printed).toMatchObject({
      schoolId: SCHOOL,
      userId: USER,
      kind: "report_card",
      title: CARD_ISSUE_WORDS.title("Term II"),
      studentId: CHILD,
      layoutId: LAYOUT,
      sourceDocumentId: null,
      replaces: null,
      termId: TERM,
      look: LOOK,
    });
    const [paragraph] = (printed.body as typeof BODY).content;
    expect(paragraph!.content[0]).toEqual({ type: "text", text: "Aarav Test" });
    expect(paragraph!.content[1]).toEqual({ type: "text", text: "I like reading." });
    expect(paragraph!.content[2]).toEqual({ type: "text", text: BLANK_LINE });
    // The number waits for the issue, a chip.
    expect(paragraph!.content[3]).toMatchObject({ type: "field", attrs: { key: "card.number" } });
  });

  it("says whether the family sees the card already, and nothing about it when that can't be read", async () => {
    // The issue's own row, read after printing, by the column it asks for; the term's cards otherwise.
    const after = (own: { data?: unknown; error?: unknown }) => (chain: { method: string; args: unknown[] }[]) =>
      chain.some((c) => c.method === "select" && c.args[0] === "family_visible_from") ? own : { data: [] };
    const sees = db({ "issued_documents.select": after({ data: { family_visible_from: "2026-11-03T10:00:00Z" } }) });
    expect(await issueReportCard(sees as unknown as Db, input, COULDNT)).toMatchObject({ ok: true, shown: true });
    const hidden = db({ "issued_documents.select": after({ data: { family_visible_from: null } }) });
    expect(await issueReportCard(hidden as unknown as Db, input, COULDNT)).toMatchObject({ ok: true, shown: false });
    const unread = db({ "issued_documents.select": after({ data: null, error: { message: "boom" } }) });
    expect(await issueReportCard(unread as unknown as Db, input, COULDNT)).toMatchObject({ ok: true, shown: null });
  });

  it("replaces the card standing for the term", async () => {
    const mock = db({
      "issued_documents.select": {
        data: [
          { id: "c2", number: "DPS/RC/2026-27/0004", replaces_id: "c1" },
          { id: "c1", number: "DPS/RC/2026-27/0001", replaces_id: null },
        ],
      },
    });
    expect(await issueReportCard(mock as unknown as Db, input, COULDNT)).toMatchObject({ ok: true, replaced: "DPS/RC/2026-27/0004" });
    expect(mockPrint.mock.calls[0]![1].replaces).toEqual({ id: "c2", number: "DPS/RC/2026-27/0004" });
    const reads = mock.callsFor("issued_documents");
    for (const [column, value] of [["kind", "report_card"], ["student_id", CHILD], ["term_id", TERM]]) {
      expect(reads.some((c) => c.method === "eq" && c.args[0] === column && c.args[1] === value), column).toBe(true);
    }
  });

  it("refuses before a number is spent: a child with no place in the term, no prefix, a Class off the list, a term not the school's", async () => {
    mockRecords.mockResolvedValueOnce(null);
    expect(await issueReportCard(db() as unknown as Db, input, COULDNT)).toEqual({ ok: false, error: CARD_ISSUE_WORDS.notThen });
    mockLook.mockResolvedValueOnce({ ...LOOK, prefix: null });
    expect(await issueReportCard(db() as unknown as Db, input, COULDNT)).toEqual({ ok: false, error: e.noPrefix });
    mockLayout.mockResolvedValueOnce(null);
    expect(await issueReportCard(db() as unknown as Db, input, COULDNT)).toEqual({ ok: false, error: CARD_ISSUE_WORDS.noStage });
    expect(await issueReportCard(db({ "session_terms.select": { data: null } }) as unknown as Db, input, COULDNT)).toEqual({ ok: false, error: e.cardTerm });
    expect(mockPrint).not.toHaveBeenCalled();
  });

  it("says it couldn't reach Rahat when a read fails, and passes on the printer's refusal", async () => {
    expect(await issueReportCard(db({ "issued_documents.select": { data: null, error: { message: "boom" } } }) as unknown as Db, input, COULDNT)).toEqual({
      ok: false,
      error: COULDNT,
    });
    mockPrint.mockResolvedValueOnce({ ok: false, error: e.cardStanding });
    expect(await issueReportCard(db() as unknown as Db, input, COULDNT)).toEqual({ ok: false, error: e.cardStanding });
  });
});
