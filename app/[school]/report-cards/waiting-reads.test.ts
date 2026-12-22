import { beforeEach, describe, expect, it, vi } from "vitest";
import { createMockSupabase, type CallRecord } from "@/lib/test-utils/supabase-mock";
import type { StaffActor } from "@/lib/school/staff-actor";

/**
 * Report cards in "Waiting for you" (./waiting-reads.ts) for a child who
 * moved Section after his card was sent (#1541's review): the card is filed
 * under the Section he is in today, the one whose cards page lists him, so
 * the new Class teacher is told of a card that came back and the principal's
 * item opens the page he is on. The signed-in person, her Sections and the
 * issuer's Sections are mocked; which rows each person may read is the
 * database's, proven in the tenant-isolation suite.
 */

const { mockActor, mockMySections, mockIssuerSections } = vi.hoisted(() => ({
  mockActor: vi.fn(),
  mockMySections: vi.fn(),
  mockIssuerSections: vi.fn(),
}));
vi.mock("@/lib/school/staff-actor", () => ({ staffForPage: mockActor }));
vi.mock("../your-class/read", () => ({ readMyClassSections: mockMySections }));
vi.mock("@/lib/documents/issuer-cards", async (original) => ({
  ...(await original<typeof import("@/lib/documents/issuer-cards")>()),
  readIssuerSections: mockIssuerSections,
}));

import { cardsSentBack, cardsToIssue } from "./waiting-reads";

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const SCHOOL = id(1);
const SIX_A = id(2);
const SIX_B = id(3);
const TERM = id(4);
const ROHAN = id(5);
const ISHAAN = id(6);
const MR_SINGH = id(7);
const PRINCIPAL = id(8);

/** Rohan's card for Term 1, sent from 6-B by Mr Singh; Ishaan's likewise. */
const card = (student: string, n: number, status: "waiting" | "sent_back") => ({
  id: id(100 + n),
  section_id: SIX_B,
  term_id: TERM,
  student_id: student,
  note: null,
  sent_by: MR_SINGH,
  sent_at: `2026-12-0${n}T10:00:00Z`,
  reply: status === "sent_back" ? "Correct the attendance line." : null,
  replied_by: status === "sent_back" ? PRINCIPAL : null,
  replied_at: status === "sent_back" ? `2026-12-1${n}T10:00:00Z` : null,
});

const placedToday = (chain: CallRecord[]) => chain.some((c) => c.method === "lte" && c.args[0] === "valid_from");

/**
 * Rohan moved from 6-B to 6-A; Ishaan left the school, so he has no place
 * today. The second enrollments read is the roll numbers in the person's
 * Sections, with no day.
 */
function actor(cards: ReturnType<typeof card>[], staffId = "t") {
  const supabase = createMockSupabase({
    user: { id: "u" },
    responses: {
      "report_card_requests.select": (chain) =>
        chain.some((c) => c.method === "range" && c.args[0] === 0) ? { data: cards, error: null } : { data: [], error: null },
      "enrollments.select": (chain) =>
        placedToday(chain)
          ? chain.some((c) => c.method === "range" && c.args[0] === 0)
            ? { data: [{ student_id: ROHAN, section_id: SIX_A }], error: null }
            : { data: [], error: null }
          : chain.some((c) => c.method === "range" && c.args[0] === 0)
            ? {
                data: [
                  { student_id: ROHAN, section_id: SIX_B, roll_no: "12", students: { full_name: "Rohan Verma" } },
                  { student_id: ROHAN, section_id: SIX_A, roll_no: "31", students: { full_name: "Rohan Verma" } },
                ],
                error: null,
              }
            : { data: [], error: null },
      "session_terms.select": { data: [{ id: TERM, name: "Term 1" }], error: null },
      "staff.select": { data: [{ user_id: PRINCIPAL, full_name: "Mrs Kapoor", email: null }, { user_id: MR_SINGH, full_name: "Mr Singh", email: null }], error: null },
    },
  });
  return { supabase, schoolId: SCHOOL, slug: "dev-school", staffId, role: "teacher", fullName: "", codes: [] } as unknown as StaffActor;
}

beforeEach(() => vi.clearAllMocks());

describe("a report card when the child has moved Section since it was sent", () => {
  it("Rohan's card that came back before he moved from 6-B to 6-A is for Mrs Rao of 6-A to correct, opening at Rohan", async () => {
    mockActor.mockResolvedValue(actor([card(ROHAN, 1, "sent_back")]));
    mockMySections.mockResolvedValue([{ id: SIX_A, label: "6-A" }]);
    const items = await cardsSentBack("dev-school");
    expect(items.map((i) => [i.sectionId, i.label, i.count, i.firstChildId])).toEqual([[SIX_A, "6-A", 1, ROHAN]]);
  });

  it("is no longer Mr Singh's in 6-B, though he sent it", async () => {
    mockActor.mockResolvedValue(actor([card(ROHAN, 1, "sent_back")]));
    mockMySections.mockResolvedValue([{ id: SIX_B, label: "6-B" }]);
    expect(await cardsSentBack("dev-school")).toEqual([]);
  });

  it("a card still waiting for the principal opens 6-A's cards page, where Rohan is now", async () => {
    mockActor.mockResolvedValue({ ...actor([card(ROHAN, 1, "waiting")]), role: "principal", codes: ["reports.issue"] });
    mockIssuerSections.mockResolvedValue([
      { id: SIX_A, label: "6-A" },
      { id: SIX_B, label: "6-B" },
    ]);
    const items = await cardsToIssue("dev-school");
    expect(items.map((i) => [i.sectionId, i.label, i.count])).toEqual([[SIX_A, "6-A", 1]]);
  });

  it("a child who has left keeps his card under the Section it was sent from", async () => {
    mockActor.mockResolvedValue({ ...actor([card(ISHAAN, 2, "waiting")]), role: "principal", codes: ["reports.issue"] });
    mockIssuerSections.mockResolvedValue([
      { id: SIX_A, label: "6-A" },
      { id: SIX_B, label: "6-B" },
    ]);
    const items = await cardsToIssue("dev-school");
    expect(items.map((i) => [i.sectionId, i.label, i.count])).toEqual([[SIX_B, "6-B", 1]]);
  });
});
