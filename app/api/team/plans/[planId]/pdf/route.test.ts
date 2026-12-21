// GET /api/team/plans/[planId]/pdf: a version of a school's week-two plan as
// the PDF the school keeps, for a member of the Rahat team only, and only
// once the owner has checked that version. Anyone else is told the page
// doesn't exist, and nothing is printed for them. The case is read through
// the team's functions, never from a table.

import { beforeEach, describe, expect, it, vi } from "vitest";
import { createMockSupabase } from "@/lib/test-utils/supabase-mock";

const { mockResolveApiSession, mockPrintPdf } = vi.hoisted(() => ({ mockResolveApiSession: vi.fn(), mockPrintPdf: vi.fn() }));
vi.mock("@/lib/supabase/api-session", () => ({ resolveApiSession: mockResolveApiSession }));
vi.mock("@/lib/documents/print/pdf", () => ({ printPdf: mockPrintPdf }));

import { CASE_COPY } from "@/app/team/[school]/case-view";
import { PLAN_COPY, planBody, planNow, planPdfHref, type PlanCase } from "@/app/team/[school]/plan/plan-view";
import { GET } from "./route";

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const CASE = id(3);
const PLAN = id(61);
const w = PLAN_COPY.pdf;

const c: PlanCase = {
  schoolName: "Sunrise School",
  people: [],
  sources: [{ id: id(20), person_id: null, removed_at: null }],
  findings: [
    { id: id(30), source_id: id(20), sentence: "Payslips are checked by the principal.", outcome: "written_down", place: null, gap_why: null, owner_answer: null, library_mark: null, library_found: null, same_as: null, struck_at: null },
  ],
  contradictions: [],
  links: [],
  proposals: [],
};
const version = (over: Record<string, unknown> = {}) => ({
  id: PLAN,
  case_id: CASE,
  version_no: 2,
  body: planBody(planNow(c, "2026-11-27", { finance: ["Mr Gupta"], access: [] })),
  checked_at: "2026-11-27T06:00:00Z",
  go_ahead_at: null,
  go_ahead_from: null,
  ...over,
});

type Answer = { data?: unknown; error?: unknown };

function signedIn(answers: { onTeam?: Answer; plans?: Answer; aal?: "aal1" | "aal2" } = {}, userId = `u-${Math.random()}`) {
  const supabase = createMockSupabase({
    user: { id: userId },
    aal: answers.aal,
    responses: { "rpc.is_rahat_team": answers.onTeam ?? { data: true }, "rpc.case_rows": answers.plans ?? { data: [version()] } },
  });
  mockResolveApiSession.mockResolvedValue({ supabase, user: { id: userId }, via: "cookie" });
  return { supabase, userId };
}

const get = (plan = PLAN, query = `?case=${CASE}`) => GET(new Request(`http://localhost/api/team/plans/${plan}/pdf${query}`), { params: Promise.resolve({ planId: plan }) });
/** What the member reads in the tab the link opened: plain words, never JSON. */
const body = async (res: Response) => {
  expect(res.headers.get("Content-Type")).toBe("text/plain; charset=utf-8");
  expect(res.headers.get("Cache-Control")).toBe("private, no-store");
  return res.text();
};

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
  mockPrintPdf.mockResolvedValue(new Uint8Array([37, 80, 68, 70]));
});

describe("GET /api/team/plans/[planId]/pdf", () => {
  it("prints a checked version for a member of the team, named for the school and the version, and stores nothing", async () => {
    const { supabase } = signedIn();
    const res = await get(PLAN.toUpperCase(), `?case=${CASE.toUpperCase()}`);
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("application/pdf");
    expect(res.headers.get("cache-control")).toBe("private, no-store");
    expect(res.headers.get("content-disposition")).toContain("Version 2 of the plan for Sunrise School.pdf");
    expect(new Uint8Array(await res.arrayBuffer())).toEqual(new Uint8Array([37, 80, 68, 70]));
    const html = mockPrintPdf.mock.calls[0]![0] as string;
    expect(html).toContain("Version 2, made on 27 November 2026.");
    expect(html).toContain("Payslips are checked by the principal.");
    expect(supabase.callsFor("rpc.case_rows").map((call) => call.args[0])).toEqual([{ p_table: "case_plans", p_case: CASE }]);
    expect(supabase.calls.map((call) => call.table)).toEqual(["rpc.is_rahat_team", "rpc.case_rows"]);
    expect(planPdfHref(CASE, PLAN)).toBe(`/api/team/plans/${PLAN}/pdf?case=${CASE}`);
  });

  it("tells a Rahat team member who has not typed the authenticator app's code after the password that the page doesn't exist, and prints nothing (#1003)", async () => {
    const { supabase } = signedIn({ aal: "aal1" });
    const res = await get();
    expect(res.status).toBe(404);
    expect(await body(res)).toBe(CASE_COPY.refusals.notFound);
    expect(supabase.callsFor("rpc.case_rows")).toEqual([]);
    expect(mockPrintPdf).not.toHaveBeenCalled();
  });

  it("prints for a Rahat team member who typed the code in and calls with their sign-in token, not a cookie (#1003)", async () => {
    const { supabase, userId } = signedIn();
    // A client made for a token holds no stored sign-in: its claims are read from the token it was given.
    supabase.auth.getClaims = vi.fn(async (jwt?: string) => (jwt === "the-token" ? { data: { claims: { aal: "aal2" } }, error: null } : { data: null, error: null })) as never;
    mockResolveApiSession.mockResolvedValue({ supabase, user: { id: userId }, via: "bearer", token: "the-token" });
    const res = await get();
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("application/pdf");
    expect(supabase.auth.getClaims).toHaveBeenCalledWith("the-token");
  });

  it("asks a signed-out person to sign in, and tells anyone not on the team the page doesn't exist", async () => {
    mockResolveApiSession.mockResolvedValue(null);
    const out = await get();
    expect(out.status).toBe(401);
    expect(await body(out)).toBe(CASE_COPY.refusals.signIn);

    const { supabase } = signedIn({ onTeam: { data: false } });
    const res = await get();
    expect(res.status).toBe(404);
    expect(await body(res)).toBe(CASE_COPY.refusals.notFound);
    expect(supabase.calls.map((call) => call.table)).toEqual(["rpc.is_rahat_team"]);
    expect(mockPrintPdf).not.toHaveBeenCalled();
  });

  it("answers an address that names no version or no case the same way, reading nothing", async () => {
    const { supabase } = signedIn();
    for (const [plan, query] of [
      ["not-an-id", `?case=${CASE}`],
      [PLAN, ""],
      [PLAN, "?case=../other"],
    ] as const) {
      const res = await get(plan, query);
      expect(res.status, `${plan}${query}`).toBe(404);
      expect(await body(res)).toBe(CASE_COPY.refusals.notFound);
    }
    expect(supabase.calls).toEqual([]);
  });

  it("prints only the newest version, once the owner checked it, of this case, that Rahat can read", async () => {
    signedIn({ plans: { data: [version({ checked_at: null })] } });
    const unchecked = await get();
    expect(unchecked.status).toBe(409);
    expect(await body(unchecked)).toBe(w.notChecked);

    signedIn({ plans: { data: [version({ id: id(62) })] } });
    const other = await get();
    expect(other.status).toBe(404);
    expect(await body(other)).toBe(w.gone);

    signedIn({ plans: { data: [version(), version({ id: id(63), version_no: 3, checked_at: null })] } });
    const replaced = await get();
    expect(replaced.status).toBe(409);
    expect(await body(replaced)).toBe(PLAN_COPY.refusals.notLatest);

    signedIn({ plans: { data: [version({ body: { nonsense: true } })] } });
    const unreadable = await get();
    expect(unreadable.status).toBe(409);
    expect(await body(unreadable)).toBe(PLAN_COPY.refusals.cannotRead);
    expect(mockPrintPdf).not.toHaveBeenCalled();
  });

  it("says so when the database or the printer cannot answer", async () => {
    signedIn({ plans: { error: { code: "42501", hint: "case_team_only", message: "the case file is the Rahat team's" } } });
    const read = await get();
    expect(read.status).toBe(502);
    expect(await body(read)).toBe(w.failed);

    signedIn();
    mockPrintPdf.mockRejectedValue(new Error("Chromium did not start"));
    const printed = await get();
    expect(printed.status).toBe(502);
    expect(await body(printed)).toBe(w.failed);
  });

  it("keeps one member to a steady pace, and does not count a print that failed against them", async () => {
    signedIn({}, "steady-member");
    for (let i = 0; i < 30; i++) expect((await get()).status).toBe(200);
    const over = await get();
    expect(over.status).toBe(429);
    expect(await body(over)).toBe(w.tooMany);

    signedIn({}, "unlucky-member");
    mockPrintPdf.mockRejectedValue(new Error("Chromium did not start"));
    for (let i = 0; i < 35; i++) expect((await get()).status).toBe(502);
  });
});
