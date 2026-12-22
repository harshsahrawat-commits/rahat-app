import { beforeEach, describe, expect, it, vi } from "vitest";
import { createMockSupabase, type MockResponses } from "@/lib/test-utils/supabase-mock";

/**
 * The fee certificate for income tax for the family (docs/fees.md, part 9),
 * with the session, the printer and the file store mocked: a stranger's child
 * is a 404, a school with fees off has no years, and a family that asks for a
 * certificate gets it numbered, printed and shown, or is told why not. Who
 * may make one, and what it counts, is the database's, proven in the
 * tenant-isolation suite.
 */

const { mockResolveApiSession, mockAdmin, mockPrint, mockFile } = vi.hoisted(() => ({
  mockResolveApiSession: vi.fn(),
  mockAdmin: vi.fn(),
  mockPrint: vi.fn(),
  mockFile: vi.fn(),
}));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/api-session", () => ({ resolveApiSession: mockResolveApiSession }));
vi.mock("@/lib/fees/print-deps", () => ({
  feePrintDeps: () => ({ admin: mockAdmin(), look: async () => ({ schoolName: "NextGen Public School" }), print: mockPrint, file: mockFile }),
}));

import { GET, POST } from "./route";

const KABIR = "11111111-2222-3333-4444-555555555555";
const SCHOOL = "aaaaaaaa-2222-3333-4444-555555555555";
const OWN: MockResponses = {
  "rpc.parent_children_display": { data: [{ student_id: KABIR, school_id: SCHOOL, school_name: "NextGen Public School", class_label: "5-B" }] },
  "students.select": { data: { id: KABIR, school_id: SCHOOL } },
};
const YEAR = {
  tax_year: 2026, state: "due", counted: "60000.00", unsaid: [], issue_id: null, number: null, issued_on: null, paid_to: null, total: null, stands: null,
};
const PAGE = {
  number: "NGPS/FT/2026-27/0001", issued_on: "2027-04-03", school: "NextGen Public School", name: "Kabir Mehta", admission_no: "NG-0731", class_label: "5-B",
  session: "2026-27", tax_year: 2026, paid_to: "2027-03-31", total: 60000, left_out: [], replaces: null,
  receipts: [{ number: "NGPS/FR/2026-27/0001", received_on: "2026-04-08", payer: "Sunita Mehta", amount: 60000 }], heads: [{ head: "Tuition", amount: 60000 }],
};

function signedIn(responses: MockResponses = {}, userId = `p-${Math.random()}`) {
  const supabase = createMockSupabase({ user: { id: userId }, responses: { ...OWN, ...responses } });
  mockResolveApiSession.mockResolvedValue({ supabase, user: { id: userId }, via: "cookie" });
  return supabase;
}
function server(responses: MockResponses = {}) {
  const admin = createMockSupabase({ user: null, responses: { "rpc.fees_tax_certificate_data": { data: PAGE }, ...responses } });
  mockAdmin.mockReturnValue(admin);
  return admin;
}
const url = `http://localhost/api/parent/children/${KABIR}/fees/tax`;
const params = (studentId = KABIR) => ({ params: Promise.resolve({ studentId }) });
const get = (studentId = KABIR) => GET(new Request(url), params(studentId));
const post = (body: unknown = { year: 2026 }, studentId = KABIR) => POST(new Request(url, { method: "POST", body: JSON.stringify(body) }), params(studentId));
const MADE = { data: [{ id: "iss-1", number: "NGPS/FT/2026-27/0001", issued_on: "2027-04-03", is_new: true }] };

beforeEach(() => {
  vi.clearAllMocks();
  mockPrint.mockResolvedValue(new Uint8Array([1]));
  mockFile.mockResolvedValue("file-1");
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("GET /api/parent/children/[studentId]/fees/tax", () => {
  it("401s when signed out", async () => {
    mockResolveApiSession.mockResolvedValue(null);
    expect((await get()).status).toBe(401);
    expect((await post()).status).toBe(401);
  });

  it("Sunita sees Kabir's year 2026-27 with the ₹60,000 that counts; private and never cached", async () => {
    const supabase = signedIn({ "rpc.fees_tax_years": { data: [YEAR] } });
    const res = await get();
    expect(res.headers.get("Cache-Control")).toBe("private, no-store");
    expect(await res.json()).toMatchObject({ ok: true, years: [{ year: 2026, state: "due", counted: 60000, unsaid: [], certificate: null }] });
    expect(supabase.callsFor("rpc.fees_tax_years")[0]?.args[0]).toEqual({ s: SCHOOL, stu: KABIR });
  });

  it("check 8: Mr Arun (Accounts), who can read Kabir through the school, is not his family: the stranger's 404, to see the years and to make one, before any fees are read", async () => {
    const supabase = signedIn({ "rpc.parent_children_display": { data: [] } });
    const seen = await get();
    const asked = await post();
    expect([seen.status, asked.status]).toEqual([404, 404]);
    expect((await get("not-an-id")).status).toBe(404);
    expect((await post({ year: 2026 }, "not-an-id")).status).toBe(404);
    expect(supabase.callsFor("rpc.fees_tax_years")).toHaveLength(0);
    expect(supabase.callsFor("rpc.fees_make_tax_certificate")).toHaveLength(0);
  });

  it("check 10: a school with fees off has no years, and a failed read is a 502, never an empty list", async () => {
    signedIn({ "rpc.fees_tax_years": { error: { message: "no", hint: "fees_not_yours" } } });
    expect(await (await get()).json()).toMatchObject({ ok: true, years: [] });
    signedIn({ "rpc.fees_tax_years": { error: { message: "boom" } } });
    expect((await get()).status).toBe(502);
  });
});

describe("POST /api/parent/children/[studentId]/fees/tax", () => {
  it("check 1: Sunita asks for 2026-27 and gets certificate NGPS/FT/2026-27/0001, printed and shown to the family", async () => {
    const supabase = signedIn({ "rpc.fees_make_tax_certificate": MADE });
    const admin = server();
    const res = await post();
    expect(await res.json()).toEqual({ ok: true, id: "iss-1", number: "NGPS/FT/2026-27/0001" });
    expect(supabase.callsFor("rpc.fees_make_tax_certificate")[0]?.args[0]).toMatchObject({ p_school: SCHOOL, p_student: KABIR, p_year: 2026 });
    expect(mockPrint.mock.calls[0][0]).toMatchObject({ title: "Fee certificate for income tax 2026-27 for Kabir Mehta", studentId: KABIR });
    expect(admin.callsFor("rpc.fees_issue_shown")).toHaveLength(1);
  });

  it("check 4: the school hasn't marked Transport yet: the family is told to ask its office, and nothing is printed", async () => {
    signedIn({ "rpc.fees_make_tax_certificate": { error: { code: "23514", message: "no", hint: "fees_tax_heads" } } });
    const res = await post();
    expect(res.status).toBe(409);
    expect((await res.json()).error).toBe("The school hasn't marked every fee you paid for income tax yet. Ask its office.");
    expect(mockPrint).not.toHaveBeenCalled();
  });

  it("one that couldn't be printed says to try again in two minutes, never that it is ready", async () => {
    signedIn({ "rpc.fees_make_tax_certificate": MADE });
    server();
    mockPrint.mockResolvedValue(null);
    const res = await post();
    expect(res.status).toBe(502);
    expect((await res.json()).error).toBe("Couldn't print it just now. Try again in two minutes.");
  });

  it("one that is numbered but couldn't be shown to the family says to try again in a moment, never that it is ready", async () => {
    signedIn({ "rpc.fees_make_tax_certificate": MADE });
    server({ "rpc.fees_issue_shown": { error: { message: "down" } } });
    const res = await post();
    expect(res.status).toBe(502);
    expect(await res.json()).toEqual({ ok: false, error: "It is made, but couldn't be shown just now. Try again in a moment." });
  });

  it("refuses anything that isn't a year before the database is asked", async () => {
    const supabase = signedIn();
    for (const body of [{}, { year: "2026-27" }, { year: 26 }]) expect((await post(body)).status).toBe(400);
    expect(supabase.callsFor("rpc.fees_make_tax_certificate")).toHaveLength(0);
  });

  it("asking over and over is stopped, as each may print", async () => {
    signedIn({ "rpc.fees_make_tax_certificate": MADE }, "same-parent");
    server();
    const statuses = [];
    for (let i = 0; i < 7; i++) statuses.push((await post()).status);
    expect(statuses).toEqual([200, 200, 200, 200, 200, 200, 429]);
  });
});
