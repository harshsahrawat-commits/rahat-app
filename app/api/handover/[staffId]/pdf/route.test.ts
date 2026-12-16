import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * A leaver's handover as one PDF (check 9), with the session, the person's staff row, the handover read and the
 * printer mocked: that the handover is read as the caller, through their own client, so the database decides which
 * parts they see; that someone shown nothing gets a 404; and what the printed page holds for a colleague, the admin
 * and the leaver herself. Which parts the database shows whom is proven in the tenant-isolation suite
 * (supabase/rls.integration.test.ts, "the staff handover package"), and the printing in lib/documents/print/pdf.test.ts.
 */

const { mockResolveApiSession, mockPrintPdf, mockStaffActorAt, mockReadHandover } = vi.hoisted(() => ({
  mockResolveApiSession: vi.fn(),
  mockPrintPdf: vi.fn(),
  mockStaffActorAt: vi.fn(),
  mockReadHandover: vi.fn(),
}));
vi.mock("@/lib/supabase/api-session", () => ({ resolveApiSession: mockResolveApiSession }));
vi.mock("@/lib/documents/print/pdf", () => ({ printPdf: mockPrintPdf }));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => ({}) }));
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => ({}) }));
vi.mock("@/lib/school/staff-actor", () => ({ staffActorAt: mockStaffActorAt }));
vi.mock("@/app/[school]/handover/[staffId]/read", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/app/[school]/handover/[staffId]/read")>()),
  readHandover: mockReadHandover,
}));

import { GET } from "./route";

const SCHOOL = "aaaaaaaa-0000-4000-8000-000000000001";
const GUPTA = "aaaaaaaa-0000-4000-8000-0000000000c1";

const part = (title: string) => ({
  key: title,
  part: "group",
  ref: title,
  deptId: null,
  title,
  takers: ["Taken by Rohit Verma from Friday, 1 January 2027"],
  note: `Note on ${title}`,
  contents: [{ key: "periods", heading: "Periods", lines: [{ text: `${title} on Monday, period 2` }], empty: "None." }],
});
const page = (o: Partial<Record<string, unknown>> = {}) => ({
  leaverName: "Sunita Gupta",
  leftOn: "2026-12-31",
  isLeaver: false,
  parts: [part("Hindi, 6-A"), part("Hindi, 7-B")],
  files: [{ id: "f1", title: "6-A seating plan" }],
  filesWith: [],
  filesPassing: false,
  ...o,
});

let n = 0;
/** Signed in as a member of staff with this role; the client answers the school's name. */
function signedIn(role: string, staffId = "aaaaaaaa-0000-4000-8000-0000000000d1") {
  const supabase = {
    from: () => {
      const chain = { select: () => chain, eq: () => chain, maybeSingle: async () => ({ data: { name: "Dev Public School" }, error: null }) };
      return chain;
    },
  };
  mockResolveApiSession.mockResolvedValue({ supabase, user: { id: `user-${++n}` }, via: "cookie" });
  const actor = { supabase, schoolId: SCHOOL, slug: "dps", staffId, role };
  mockStaffActorAt.mockResolvedValue({ ok: true, actor });
  return actor;
}

const get = (id: string, school: string | null = SCHOOL) =>
  GET(new Request(`http://localhost/api/handover/${id}/pdf${school ? `?school=${school}` : ""}`), { params: Promise.resolve({ staffId: id }) });
const printed = () => mockPrintPdf.mock.calls[0]![0] as string;

beforeEach(() => {
  mockResolveApiSession.mockReset();
  mockStaffActorAt.mockReset();
  mockReadHandover.mockReset();
  mockPrintPdf.mockReset();
  mockPrintPdf.mockResolvedValue(new Uint8Array([37, 80, 68, 70]));
});

describe("GET /api/handover/<staff id>/pdf", () => {
  it("asks a signed-out caller to sign in, and prints nothing", async () => {
    mockResolveApiSession.mockResolvedValue(null);
    const res = await get(GUPTA);
    expect(res.status).toBe(401);
    expect(mockPrintPdf).not.toHaveBeenCalled();
  });

  it("answers an address that is not a handover's, or one with no school, as not there, without reading it", async () => {
    signedIn("teacher");
    expect((await get("not-a-uuid")).status).toBe(404);
    expect((await get(GUPTA, null)).status).toBe(404);
    expect(mockReadHandover).not.toHaveBeenCalled();
  });

  it("answers someone the package shows nothing to, as the page does, with nothing printed", async () => {
    signedIn("teacher");
    mockReadHandover.mockResolvedValue(null);
    const res = await get(GUPTA);
    expect(res.status).toBe(404);
    expect(res.headers.get("Cache-Control")).toBe("private, no-store");
    expect(mockPrintPdf).not.toHaveBeenCalled();
  });

  it("prints Mr Verma's two parts, read as him through his own client, with her notes, what each holds and the file passed to him", async () => {
    const verma = signedIn("teacher");
    mockReadHandover.mockResolvedValue(page());
    const res = await get(GUPTA);
    expect(res.status).toBe(200);
    expect(res.headers.get("Content-Type")).toBe("application/pdf");
    expect(res.headers.get("Cache-Control")).toBe("private, no-store");
    expect(mockReadHandover).toHaveBeenCalledWith(verma, "dps", GUPTA);
    expect(mockStaffActorAt.mock.calls[0]![0]).toBe(verma.supabase);
    for (const text of ["Dev Public School", "Hindi, 6-A", "Hindi, 7-B", "Note on Hindi, 6-A", "Hindi, 7-B on Monday, period 2", "<li>6-A seating plan</li>"])
      expect(printed()).toContain(text);
  });

  it("prints for Mrs Rao, the admin, whom her working files are with now, as the page's line says", async () => {
    signedIn("admin");
    mockReadHandover.mockResolvedValue(page({ files: [], filesWith: [{ name: "Rohit Verma", count: 2 }] }));
    expect((await get(GUPTA)).status).toBe(200);
    expect(printed()).toContain("2 working files passed to Rohit Verma. Only they open them.");
  });

  it("prints no working files section for Mrs Gupta herself", async () => {
    signedIn("teacher", GUPTA);
    mockReadHandover.mockResolvedValue(page({ isLeaver: true }));
    expect((await get(GUPTA)).status).toBe(200);
    expect(printed()).not.toContain("Working files");
  });

  it("says it couldn't make the PDF when the read fails, and when the printer fails", async () => {
    signedIn("teacher");
    mockReadHandover.mockRejectedValueOnce(new Error("boom"));
    expect((await get(GUPTA)).status).toBe(502);
    mockReadHandover.mockResolvedValue(page());
    mockPrintPdf.mockRejectedValueOnce(new Error("no chromium"));
    expect((await get(GUPTA)).status).toBe(502);
  });
});
