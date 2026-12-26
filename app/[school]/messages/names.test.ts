import { describe, expect, it } from "vitest";
import { IDS_PER_READ, type RequestSummary } from "@/lib/requests/read";
import { createMockSupabase, type CallRecord } from "@/lib/test-utils/supabase-mock";
import { readNames } from "./names";

/**
 * The names beside a list of conversations. A busy school's Messages page lists up to 400 of them
 * (#949), and one read names each id in its address, so the children and the staff are read in
 * batches: an address of about 205 ids is refused ("URI too long", #456).
 */

const SCHOOL = "s1";
const ME = "staff-me";

function conversation(i: number): RequestSummary {
  return {
    id: `r${i}`,
    schoolId: SCHOOL,
    kind: "question",
    title: `Question ${i}`,
    state: i % 2 === 0 ? "open" : "done",
    side: "recipient",
    askerKind: "family",
    askerName: "A parent",
    askerStaffId: null,
    askerStudentId: `child-${i}`,
    recipient: { kind: "office", staffId: null, studentId: null, department: "d1", claimedBy: `staff-${i}`, handedAt: null, acceptedAt: null, acceptedBy: null } as never,
    aboutStudentId: null,
    aboutSectionId: null,
    aboutOn: null,
    neededBy: null,
    closesBy: null,
    sentAt: "2026-11-01T04:00:00Z",
    sentOn: "2026-11-01",
    lastMessageAt: "2026-11-01T04:00:00Z",
    lastMessageSide: "asker",
    expiresOn: "2026-11-30",
    closedAt: null,
    closedSide: null,
    closedBy: null,
    declineReason: null,
    declineWords: null,
    handedOnLine: null,
  };
}

const idsAsked = (chain: CallRecord[]) => (chain.find((c) => c.method === "in")?.args[1] as string[]) ?? [];

describe("readNames", () => {
  it("reads the children and the staff of 400 conversations in batches, never more than IDS_PER_READ ids in one address (#949)", async () => {
    const db = createMockSupabase({
      user: { id: "u" },
      responses: {
        "students.select": (chain) => ({ data: idsAsked(chain).map((id) => ({ id, full_name: `Name of ${id}` })) }),
        "staff.select": (chain) => ({ data: idsAsked(chain).map((id) => ({ id, full_name: `Name of ${id}` })) }),
      },
    });
    const conversations = Array.from({ length: 400 }, (_, i) => conversation(i));
    const names = await readNames({ supabase: db, schoolId: SCHOOL, staffId: ME } as never, conversations, new Map());

    for (const table of ["students", "staff"]) {
      const batches = db.callsFor(table).filter((c) => c.method === "in").map((c) => (c.args[1] as string[]).length);
      expect(batches).toHaveLength(8);
      expect(Math.max(...batches)).toBeLessThanOrEqual(IDS_PER_READ);
      expect(batches.reduce((a, b) => a + b, 0)).toBe(400);
    }
    expect(names.children.size).toBe(400);
    expect(names.children.get("child-399")).toBe("Name of child-399");
    expect(names.staff.size).toBe(400);
  });

  it("says whether the person is the school's admin, for whose turn a conversation is (#953)", async () => {
    const admin = async (role: string) => (await readNames({ supabase: createMockSupabase({ user: { id: "u" } }), schoolId: SCHOOL, staffId: ME, role } as never, [], new Map())).admin;
    expect(await admin("admin")).toBe(true);
    expect(await admin("office")).toBe(false);
  });

  it("reads nothing for conversations that name nobody", async () => {
    const db = createMockSupabase({ user: { id: "u" } });
    const names = await readNames({ supabase: db, schoolId: SCHOOL, staffId: ME } as never, [], new Map());
    expect(db.calls).toEqual([]);
    expect(names.children.size).toBe(0);
    expect(names.staff.size).toBe(0);
  });
});
