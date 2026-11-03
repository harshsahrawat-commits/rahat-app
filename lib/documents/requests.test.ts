import { describe, expect, it } from "vitest";
import { createMockSupabase, type MockResponses } from "@/lib/test-utils/supabase-mock";
import { NO_REQUEST, readRequestState } from "./requests";

/**
 * Where a Workspace document stands, as its page reads it, with Supabase
 * mocked: waiting to be issued, sent back, or neither. Who may read each
 * request is row-level security's answer, proven in the tenant-isolation
 * suite; here: only the newest request counts, the names, who may take it
 * back, and a failed read thrown rather than shown as never sent. The
 * writes are app/actions/issue-requests.test.ts's.
 */

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const SCHOOL = id(1);
const ME = id(2);
const ANITA = id(3);
const DOC = id(4);
const CHILD = id(5);

const staff = [
  { user_id: ME, full_name: "Priya Sharma", email: "priya@x.test" },
  { user_id: ANITA, full_name: "Anita Rao", email: "anita@x.test" },
];

const request = (extra: Record<string, unknown> = {}) => ({
  id: id(100),
  kind: "certificate",
  student_id: CHILD,
  title: "Bonafide certificate, Aarav Test",
  note: "For the bank",
  sent_by: ME,
  sent_at: "2026-11-03T05:00:00Z",
  closed_at: null,
  closed_by: null,
  outcome: null,
  reply: null,
  ...extra,
});

const db = (responses: MockResponses) => createMockSupabase({ user: { id: ME }, responses: { "staff.select": { data: staff }, ...responses } });
const where = { schoolId: SCHOOL, documentId: DOC, userId: ME, isOwner: false };

describe("readRequestState", () => {
  it("says a document waits, with its child, who sent it and their note, and that the sender may take it back", async () => {
    const supabase = db({
      "document_issue_requests.select": { data: [request()] },
      "students.select": { data: { id: CHILD, full_name: "Aarav Test" } },
    });
    expect(await readRequestState(supabase as never, where)).toEqual({
      open: {
        id: id(100),
        kind: "certificate",
        child: { id: CHILD, name: "Aarav Test" },
        title: "Bonafide certificate, Aarav Test",
        note: "For the bank",
        sentByName: "Priya Sharma",
        sentByMe: true,
        sentAt: "2026-11-03T05:00:00Z",
      },
      sentBack: null,
      mayTakeBack: true,
    });
    const asked = supabase.callsFor("document_issue_requests");
    expect(asked).toContainEqual(expect.objectContaining({ method: "eq", args: ["document_id", DOC] }));
    expect(asked).toContainEqual(expect.objectContaining({ method: "order", args: ["sent_at", { ascending: false }] }));
    expect(asked).toContainEqual(expect.objectContaining({ method: "limit", args: [1] }));
  });

  it("lets the owner take back what a colleague sent, and no one else", async () => {
    const sentByAnita = { "document_issue_requests.select": { data: [request({ sent_by: ANITA, student_id: null, kind: "circular" })] } };
    const asOwner = await readRequestState(db(sentByAnita) as never, { ...where, isOwner: true });
    expect(asOwner.open).toMatchObject({ sentByName: "Anita Rao", sentByMe: false, child: null, kind: "circular" });
    expect(asOwner.mayTakeBack).toBe(true);
    expect((await readRequestState(db(sentByAnita) as never, where)).mayTakeBack).toBe(false);
  });

  it("says who sent it back and with what note, when that is the newest", async () => {
    const supabase = db({
      "document_issue_requests.select": {
        data: [request({ closed_at: "2026-11-03T06:00:00Z", closed_by: ANITA, outcome: "sent_back", reply: "Add the date of birth" })],
      },
    });
    expect(await readRequestState(supabase as never, where)).toEqual({
      open: null,
      sentBack: { reply: "Add the date of birth", byName: "Anita Rao", byMe: false, at: "2026-11-03T06:00:00Z" },
      mayTakeBack: false,
    });
  });

  it("says nothing once the newest was issued or taken back, or when none was sent", async () => {
    for (const outcome of ["issued", "taken_back"]) {
      const supabase = db({ "document_issue_requests.select": { data: [request({ closed_at: "2026-11-03T06:00:00Z", closed_by: ANITA, outcome })] } });
      expect(await readRequestState(supabase as never, where)).toEqual(NO_REQUEST);
    }
    expect(await readRequestState(db({ "document_issue_requests.select": { data: [] } }) as never, where)).toEqual(NO_REQUEST);
  });

  it("throws a failed read rather than showing a document as never sent", async () => {
    const supabase = db({ "document_issue_requests.select": { data: null, error: { code: "42501", message: "permission denied" } } });
    await expect(readRequestState(supabase as never, where)).rejects.toThrow();
  });
});
