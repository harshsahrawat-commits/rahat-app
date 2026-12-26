import { beforeEach, describe, expect, it, vi } from "vitest";
import { FAMILY_CERTIFICATE_WORDS } from "@/lib/documents/family-certificates";
import { createMockSupabase, type MockResponses } from "@/lib/test-utils/supabase-mock";

const { mockResolveApiSession } = vi.hoisted(() => ({ mockResolveApiSession: vi.fn() }));
vi.mock("@/lib/supabase/api-session", () => ({ resolveApiSession: mockResolveApiSession }));

import { GET, POST } from "./route";

/**
 * A parent asking the school for a certificate, and reading what they asked
 * for (the office plan's A3), with the session and the database mocked: what
 * is checked first, what ask_for_certificate() is asked, and the refusals in
 * words. Who may ask and read is proven in the tenant-isolation suite.
 */

const SCHOOL = "00000000-0000-4000-8000-000000000001";
const CHILD = "11111111-2222-4333-8444-555555555555";
const KEY = "00000000-0000-4000-8000-0000000000aa";
const REQUEST = "00000000-0000-4000-8000-0000000000cc";
const w = FAMILY_CERTIFICATE_WORDS.errors;

const ROW = {
  id: REQUEST,
  certificate: "Bonafide certificate",
  purpose: "her passport",
  asked_by_name: "Imran Khan",
  asked_at: "2026-12-04T05:00:00Z",
  being_made: false,
  taken_back_at: null,
  closed_at: null,
  outcome: null,
  reply: null,
  issued_number: null,
  // A column the function might grow is never handed on.
  made_by_name: "Mrs Das",
};

function signedIn(over: MockResponses = {}) {
  const userId = `p-${Math.random()}`;
  const supabase = createMockSupabase({
    user: { id: userId },
    responses: {
      "students.select": { data: { id: CHILD, school_id: SCHOOL, full_name: "Zoya Khan" } },
      "rpc.certificates_a_family_may_ask_for": { data: [{ name: "Bonafide certificate" }, { name: "Character certificate" }] },
      "rpc.parent_child_certificate_requests": { data: [ROW] },
      "rpc.ask_for_certificate": { data: REQUEST },
      ...over,
    },
  });
  mockResolveApiSession.mockResolvedValue({ supabase, user: { id: userId }, via: "cookie" });
  return supabase;
}

const at = (studentId = CHILD) => ({ params: Promise.resolve({ studentId }) });
const get = () => new Request(`http://localhost/api/parent/children/${CHILD}/certificates`);
const post = (body: unknown) =>
  new Request(`http://localhost/api/parent/children/${CHILD}/certificates`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
const ask = { requestKey: KEY, certificate: " Bonafide  certificate ", purpose: "her passport" };
const asked = (db: ReturnType<typeof createMockSupabase>) => db.callsFor("rpc.ask_for_certificate").map((c) => c.args[0]);

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("Mr Khan asks for Zoya's bonafide certificate for her passport", () => {
  it("sends the certificate and the purpose, tidied, as the parent, with the press's key", async () => {
    const db = signedIn();
    const res = await POST(post(ask), at());
    expect(await res.json()).toEqual({ ok: true, id: REQUEST });
    expect(asked(db)).toEqual([{ p_school: SCHOOL, p_student: CHILD, p_certificate: "Bonafide certificate", p_purpose: "her passport", p_key: KEY }]);
  });

  it("reads the certificates the school gives and what the family asked for, and nothing about who in the office is making it", async () => {
    signedIn();
    const res = await GET(get(), at());
    expect(res.headers.get("Cache-Control")).toBe("private, no-store");
    expect(await res.json()).toEqual({
      ok: true,
      certificates: ["Bonafide certificate", "Character certificate"],
      requests: [
        { id: REQUEST, certificate: "Bonafide certificate", purpose: "her passport", askedByName: "Imran Khan", askedAt: "2026-12-04T05:00:00Z", beingMade: false, takenBackAt: null, closedAt: null, outcome: null, reply: null, issuedNumber: null },
      ],
    });
  });
});

describe("asking the school for a certificate", () => {
  it("checks the name, a transfer certificate and the purpose before anything is sent", async () => {
    const db = signedIn();
    const tries: [object, string, string][] = [
      [{ certificate: " " }, w.name, "certificate"],
      [{ certificate: "Transfer certificate" }, w.transfer, "certificate"],
      [{ purpose: "" }, w.purpose, "purpose"],
    ];
    for (const [over, error, field] of tries) {
      const res = await POST(post({ ...ask, ...over }), at());
      expect(res.status).toBe(400);
      expect(await res.json()).toEqual({ ok: false, error, field });
    }
    expect((await POST(post({ ...ask, requestKey: "x" }), at())).status).toBe(400);
    expect(asked(db)).toEqual([]);
  });

  it("answers a stranger's child, and a made-up one, with the same 404", async () => {
    const db = signedIn({ "students.select": { data: null } });
    expect((await POST(post(ask), at())).status).toBe(404);
    expect((await POST(post(ask), at("nope"))).status).toBe(404);
    expect((await GET(get(), at())).status).toBe(404);
    expect(asked(db)).toEqual([]);
  });

  it("puts the database's refusals into words, and has the page read again when the other parent asked first", async () => {
    const refusals: [string, number, object][] = [
      ["certificate_open", 409, { ok: false, error: w.open, field: null, stale: true }],
      ["certificate_too_many", 409, { ok: false, error: w.tooMany("Zoya"), field: null, stale: true }],
      ["certificate_transfer", 409, { ok: false, error: w.transfer, field: "certificate" }],
      ["certificate_not_yours", 404, { ok: false, error: w.notYours }],
    ];
    for (const [hint, status, body] of refusals) {
      signedIn({ "rpc.ask_for_certificate": { data: null, error: { code: "23514", hint } } });
      const res = await POST(post(ask), at());
      expect(res.status, hint).toBe(status);
      expect(await res.json()).toEqual(body);
    }
  });

  it("a failed read or write is said, never shown as no requests", async () => {
    for (const broken of ["students.select", "rpc.certificates_a_family_may_ask_for", "rpc.parent_child_certificate_requests"]) {
      signedIn({ [broken]: { data: null, error: { message: "down" } } });
      expect((await GET(get(), at())).status, broken).toBe(502);
    }
    signedIn({ "rpc.ask_for_certificate": { data: null, error: { message: "down" } } });
    expect((await POST(post(ask), at())).status).toBe(502);
  });

  it("asks to sign in again when signed out", async () => {
    mockResolveApiSession.mockResolvedValue(null);
    expect((await GET(get(), at())).status).toBe(401);
    expect((await POST(post(ask), at())).status).toBe(401);
  });
});
