import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * A payslip's PDF, with the session and the PDF printer mocked: what is
 * checked first, that the payslip is read through the caller's own client
 * (so the database decides who may download it), and the file that comes
 * back. Who may read a payslip is proven in the tenant-isolation suite
 * (supabase/rls.integration.test.ts, "salaries"), and the printing in
 * lib/documents/print/pdf.test.ts.
 */

const { mockResolveApiSession, mockPrintPdf, mockAdminSchool } = vi.hoisted(() => ({
  mockResolveApiSession: vi.fn(),
  mockPrintPdf: vi.fn(),
  mockAdminSchool: vi.fn(),
}));
vi.mock("@/lib/supabase/api-session", () => ({ resolveApiSession: mockResolveApiSession }));
// The server's key reads only a school's name, and only for a leaver in their last days there.
vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: () => ({
    from: (table: string) => {
      const chain = { select: () => chain, eq: (column: string, value: unknown) => (mockAdminSchool(table, column, value), chain), maybeSingle: async () => ({ data: { name: "Greenfield School" }, error: null }) };
      return chain;
    },
  }),
}));
vi.mock("@/lib/documents/print/pdf", () => ({ printPdf: mockPrintPdf }));

import { GET } from "./route";

const SCHOOL = "aaaaaaaa-0000-4000-8000-000000000001";
const STAFF = "aaaaaaaa-0000-4000-8000-0000000000b1";
const SLIP = "aaaaaaaa-0000-4000-8000-0000000000a1";
const ROW = {
  id: SLIP,
  school_id: SCHOOL,
  staff_id: STAFF,
  month: "2026-10-01",
  version: 1,
  paid_on: "2026-11-01",
  net: 42000,
  gross: 50000,
  deductions: 8000,
  lines: [
    { label: "Basic pay", amount: 50000, side: "earning" },
    { label: "PF", amount: 8000, side: "deduction" },
  ],
  adds_up: true,
  sheet_code: null,
  created_at: "2026-11-01T06:00:00Z",
};

type Answer = { data: unknown; error: unknown };

/**
 * A client whose reads answer as given, and which records every filter it was
 * asked for. The read of payslips asked for a later version (by "gt") answers
 * as "later": no correction unless a test gives one.
 */
function client(answers: { payslips?: Answer; later?: Answer; staff?: Answer; schools?: Answer; leaving?: Answer; names?: Answer }) {
  const asked: { table: string; filters: [string, unknown][] }[] = [];
  const rpcs: { fn: string; args: unknown }[] = [];
  return {
    asked,
    rpcs,
    rpc: async (fn: string, args?: unknown) => {
      rpcs.push({ fn, args });
      if (fn === "my_leaving_days") return answers.leaving ?? { data: [], error: null };
      if (fn === "pay_names_in_month") return answers.names ?? { data: [], error: null };
      return { data: null, error: null };
    },
    from(table: "payslips" | "staff" | "schools") {
      const entry = { table, filters: [] as [string, unknown][] };
      asked.push(entry);
      let key: keyof typeof answers = table;
      const chain = {
        select: () => chain,
        eq: (column: string, value: unknown) => {
          entry.filters.push([column, value]);
          return chain;
        },
        gt: (column: string, value: unknown) => {
          entry.filters.push([`${column} >`, value]);
          key = "later";
          return chain;
        },
        order: (column: string, how: unknown) => {
          entry.filters.push([`order ${column}`, how]);
          return chain;
        },
        limit: (count: number) => {
          entry.filters.push(["limit", count]);
          return chain;
        },
        maybeSingle: async () => answers[key] ?? { data: null, error: null },
      };
      return chain;
    },
  };
}

const OK = {
  payslips: { data: ROW, error: null },
  staff: { data: { full_name: "Asha Verma" }, error: null },
  schools: { data: { name: "Dev Public School" }, error: null },
};

let n = 0;
function signedIn(answers: Parameters<typeof client>[0]) {
  const supabase = client(answers);
  // A fresh user each time, so the download limit never carries over between tests.
  mockResolveApiSession.mockResolvedValue({ supabase, user: { id: `user-${++n}` }, via: "cookie" });
  return supabase;
}

const get = (id: string) => GET(new Request(`http://localhost/api/pay/${id}/pdf`), { params: Promise.resolve({ payslipId: id }) });

beforeEach(() => {
  mockAdminSchool.mockReset();
  mockResolveApiSession.mockReset();
  mockPrintPdf.mockReset();
  mockPrintPdf.mockResolvedValue(new Uint8Array([37, 80, 68, 70]));
});

describe("GET /api/pay/<id>/pdf", () => {
  it("asks a signed-out caller to sign in, and prints nothing", async () => {
    mockResolveApiSession.mockResolvedValue(null);
    const res = await get(SLIP);
    expect(res.status).toBe(401);
    expect(await res.json()).toEqual({ ok: false, error: "Sign in to download your payslip." });
    expect(mockPrintPdf).not.toHaveBeenCalled();
  });

  it("answers an address that is not a payslip's as not there, without reading anything", async () => {
    const supabase = signedIn(OK);
    const res = await get("not-a-uuid");
    expect(res.status).toBe(404);
    expect(supabase.asked).toEqual([]);
  });

  it("answers a payslip the database will not show the caller exactly as one that is not there", async () => {
    signedIn({ ...OK, payslips: { data: null, error: null } });
    const res = await get(SLIP);
    expect(res.status).toBe(404);
    expect(res.headers.get("Cache-Control")).toBe("private, no-store");
    expect(await res.json()).toEqual({ ok: false, error: "This payslip isn't there, or isn't yours to download." });
    expect(mockPrintPdf).not.toHaveBeenCalled();
  });

  it("prints the payslip read through the caller's own client, named by the month and the person, and never cached", async () => {
    const supabase = signedIn(OK);
    const res = await get(SLIP);
    expect(res.status).toBe(200);
    expect(res.headers.get("Content-Type")).toBe("application/pdf");
    expect(res.headers.get("Cache-Control")).toBe("private, no-store");
    expect(res.headers.get("Content-Disposition")).toContain("Payslip, October 2026, Asha Verma.pdf");
    expect(new Uint8Array(await res.arrayBuffer())).toEqual(new Uint8Array([37, 80, 68, 70]));
    // The payslip by its id alone, so the row rule decides; the name, the
    // school and any later correction by the payslip's own.
    expect(supabase.asked).toEqual([
      { table: "payslips", filters: [["id", SLIP]] },
      { table: "staff", filters: [["id", STAFF], ["school_id", SCHOOL]] },
      { table: "schools", filters: [["id", SCHOOL]] },
      {
        table: "payslips",
        filters: [
          ["school_id", SCHOOL],
          ["staff_id", STAFF],
          ["month", "2026-10-01"],
          ["version >", 1],
          ["order version", { ascending: true }],
          ["limit", 1],
        ],
      },
    ]);
    const html = mockPrintPdf.mock.calls[0]![0] as string;
    expect(html).toContain("Dev Public School");
    expect(html).toContain("Payslip for October 2026");
    expect(html).toContain("₹42,000");
    expect(html).not.toContain("Not the payslip in force");
  });

  it("prints Anita Rao's name on her own October payslip after the admin account she looked after was handed on to Kavita Rao, whose name the staff row now carries", async () => {
    const supabase = signedIn({
      ...OK,
      staff: { data: { full_name: "Kavita Rao" }, error: null },
      names: { data: [{ staff_id: STAFF, name: "Anita Rao" }], error: null },
    });
    const res = await get(SLIP);
    expect(res.status).toBe(200);
    expect(res.headers.get("Content-Disposition")).toContain("Payslip, October 2026, Anita Rao.pdf");
    expect(mockPrintPdf.mock.calls[0]![0] as string).not.toContain("Kavita Rao");
    expect(supabase.rpcs).toContainEqual({ fn: "pay_names_in_month", args: { p_school: SCHOOL, p_month: "2026-10-01" } });
  });

  it("prints a version a later correction replaced with a note naming the day of the correction, in India", async () => {
    // Recorded at 7 pm on 2 November UTC: 12:30 am on 3 November in India.
    signedIn({ ...OK, later: { data: { created_at: "2026-11-02T19:00:00Z" }, error: null } });
    const res = await get(SLIP);
    expect(res.status).toBe(200);
    const html = mockPrintPdf.mock.calls[0]![0] as string;
    expect(html).toContain("Not the payslip in force: the accounts office recorded a correction to this month on 3 November 2026.");
  });

  it("says it couldn't make the PDF when a read fails, and when the printer fails", async () => {
    signedIn({ ...OK, payslips: { data: null, error: { message: "boom" } } });
    const failedRead = await get(SLIP);
    expect(failedRead.status).toBe(502);
    expect(await failedRead.json()).toEqual({ ok: false, error: "Couldn't make the PDF just now. Try again." });

    signedIn({ ...OK, staff: { data: null, error: { message: "boom" } } });
    expect((await get(SLIP)).status).toBe(502);

    signedIn({ ...OK, later: { data: null, error: { message: "boom" } } });
    expect((await get(SLIP)).status).toBe(502);

    signedIn(OK);
    mockPrintPdf.mockRejectedValueOnce(new Error("no chromium"));
    const failedPrint = await get(SLIP);
    expect(failedPrint.status).toBe(502);
  });

  it("keeps one person's downloads to a steady pace", async () => {
    signedIn(OK);
    for (let i = 0; i < 30; i++) expect((await get(SLIP)).status).toBe(200);
    const res = await get(SLIP);
    expect(res.status).toBe(429);
    expect(Number(res.headers.get("Retry-After"))).toBeGreaterThan(0);
  });

  it("names Greenfield School on Mr Khan's October payslip on 17 November, the day after his last day, though the school's row is closed to him then", async () => {
    signedIn({ ...OK, schools: { data: null, error: null }, leaving: { data: [{ school_id: SCHOOL, staff_id: STAFF, last_day: "2026-11-16", until_on: "2026-11-18" }], error: null } });
    const res = await get(SLIP);
    expect(res.status).toBe(200);
    expect(mockPrintPdf.mock.calls[0]![0]).toContain("Greenfield School");
    expect(mockAdminSchool).toHaveBeenCalledWith("schools", "id", SCHOOL);
  });

  it("reads no school with the server's key for someone who is not in their last days there", async () => {
    signedIn({ ...OK, schools: { data: null, error: null } });
    const res = await get(SLIP);
    expect(res.status).toBe(200);
    expect(mockAdminSchool).not.toHaveBeenCalled();
  });
});
