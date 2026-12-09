import { beforeEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

/**
 * A Section's month attendance register as a PDF or an Excel file (audit
 * F-169; Harsh, 5 December 2026), with the session, the person, the reads and
 * the PDF printer mocked: who is refused before anything is read, the file
 * that comes back, and what the answer says when a step fails. What the month's
 * table holds is proven in lib/attendance/month-register.test.ts, the files in
 * lib/attendance/month-register-files.test.ts, and that the database gives the
 * same rows to every kind of reader in supabase/rls.integration.test.ts.
 */

const { mockResolveApiSession, mockStaffActorAt, mockAccess, mockReadRegister, mockPrintPdf } = vi.hoisted(() => ({
  mockResolveApiSession: vi.fn(),
  mockStaffActorAt: vi.fn(),
  mockAccess: vi.fn(),
  mockReadRegister: vi.fn(),
  mockPrintPdf: vi.fn(),
}));
vi.mock("@/lib/supabase/api-session", () => ({ resolveApiSession: mockResolveApiSession }));
vi.mock("@/lib/school/staff-actor", () => ({ staffActorAt: mockStaffActorAt }));
vi.mock("@/lib/documents/print/pdf", () => ({ printPdf: mockPrintPdf }));
vi.mock("@/lib/attendance/month-register-read", () => ({ readMonthRegister: mockReadRegister }));
vi.mock("../../../../[school]/classes/register-download-access", () => ({ readRegisterAccess: mockAccess }));

import { GET } from "./route";
import type { PrintedRegister } from "@/lib/attendance/month-register-files";

const SCHOOL = "aaaaaaaa-0000-4000-8000-000000000001";
const THREE_A = "aaaaaaaa-0000-4000-8000-0000000000a3";
const FOUR_A = "aaaaaaaa-0000-4000-8000-0000000000a4";

const PRINTED: PrintedRegister = {
  school: "Dev Public School",
  label: "4-A",
  classTeachers: ["Tarun Teacher"],
  register: {
    month: { key: "2026-11", from: "2026-11-01", to: "2026-11-30" },
    days: ["2026-11-02", "2026-11-03"],
    rows: [
      { studentId: "s1", name: "Aarav Sharma", rollNo: "1", cells: ["present", "absent"], totals: { present: 1, absent: 1, leave: 0, medicalLeave: 0 } },
    ],
  },
};

let n = 0;
function signedIn(role: string, access: { readsPage: boolean; reads: "all" | Set<string> | null; keeps: Set<string> }) {
  // A fresh person each time, so the download limit never carries over between tests.
  mockResolveApiSession.mockResolvedValue({ supabase: { tag: "supabase" }, user: { id: `user-${++n}` }, via: "cookie" });
  mockStaffActorAt.mockResolvedValue({ ok: true, actor: { supabase: { tag: "supabase" }, schoolId: SCHOOL, role } });
  mockAccess.mockResolvedValue(access);
  mockReadRegister.mockResolvedValue({ ok: true, printed: PRINTED });
  mockPrintPdf.mockResolvedValue(new Uint8Array([37, 80, 68, 70]));
}

const OFFICE = { readsPage: true, reads: "all" as const, keeps: new Set<string>() };
const ASHA_CLASS_TEACHER_OF_3A = { readsPage: false, reads: null, keeps: new Set([THREE_A]) };
const DEV_TEACHER = { readsPage: false, reads: null, keeps: new Set<string>() };

const get = (sectionId: string, query: string) =>
  GET(new Request(`http://localhost/api/sections/${sectionId}/attendance-register?${query}`), { params: Promise.resolve({ sectionId }) });
const ask = (sectionId = FOUR_A, as = "pdf", month = "2026-11", school = SCHOOL) => get(sectionId, `school=${school}&month=${month}&as=${as}`);

beforeEach(() => {
  vi.clearAllMocks();
  mockResolveApiSession.mockResolvedValue(null);
});

describe("who is let in to the month attendance register download", () => {
  it("answers someone who is not signed in with a sign-in message and reads nothing", async () => {
    const res = await ask();
    expect(res.status).toBe(401);
    expect((await res.json()).error).toMatch(/Sign in/);
    expect(mockReadRegister).not.toHaveBeenCalled();
  });

  it("gives Mrs Das (office) 4-A's November register as a PDF named for the Section and the month", async () => {
    signedIn("office", OFFICE);
    const res = await ask(FOUR_A, "pdf", "2026-11");
    expect(res.status).toBe(200);
    expect(res.headers.get("Content-Type")).toBe("application/pdf");
    expect(res.headers.get("Content-Disposition")).toContain("Attendance register, 4-A, November 2026.pdf");
    expect(res.headers.get("Cache-Control")).toBe("private, no-store");
    expect(mockReadRegister).toHaveBeenCalledWith(expect.anything(), SCHOOL, FOUR_A, expect.objectContaining({ key: "2026-11" }));
    expect(mockPrintPdf).toHaveBeenCalledTimes(1);
    expect(Array.from(new Uint8Array(await res.arrayBuffer()))).toEqual([37, 80, 68, 70]);
  });

  it("gives Mrs Das the same register as an Excel file, which is not printed", async () => {
    signedIn("office", OFFICE);
    const res = await ask(FOUR_A, "xlsx");
    expect(res.status).toBe(200);
    expect(res.headers.get("Content-Type")).toBe("application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
    expect(res.headers.get("Content-Disposition")).toContain("Attendance register, 4-A, November 2026.xlsx");
    expect(mockPrintPdf).not.toHaveBeenCalled();
    // A workbook is a zip: it starts with "PK".
    const bytes = new Uint8Array(await res.arrayBuffer());
    expect([bytes[0], bytes[1]]).toEqual([0x50, 0x4b]);
  });

  it("gives Mrs Sharma (teacher; Class teacher of 3-A) 3-A's register, and refuses Mr Dev (teacher; Maths, Class 6) before reading it", async () => {
    signedIn("teacher", ASHA_CLASS_TEACHER_OF_3A);
    expect((await ask(THREE_A)).status).toBe(200);

    signedIn("teacher", DEV_TEACHER);
    const refused = await ask(THREE_A);
    expect(refused.status).toBe(403);
    expect((await refused.json()).error).toMatch(/Class teacher, the principal, the school's admin and the office/);
    expect(mockReadRegister).toHaveBeenCalledTimes(1); // only Mrs Sharma's
  });

  it("refuses Mrs Sharma for another Section than hers", async () => {
    signedIn("teacher", ASHA_CLASS_TEACHER_OF_3A);
    expect((await ask(FOUR_A)).status).toBe(403);
    expect(mockReadRegister).not.toHaveBeenCalled();
  });

  it("refuses someone who is not on this school's staff", async () => {
    signedIn("office", OFFICE);
    mockStaffActorAt.mockResolvedValue({ ok: false, refusal: "not_staff" });
    expect((await ask()).status).toBe(403);
    expect(mockReadRegister).not.toHaveBeenCalled();
  });
});

describe("what the download asks and says", () => {
  it("answers an address that is not a Section or school, a month that is not one, or a kind it does not make, with what is wrong and reads nothing", async () => {
    signedIn("office", OFFICE);
    expect((await ask("not-an-id")).status).toBe(404);
    expect((await ask(FOUR_A, "pdf", "2026-11", "nope")).status).toBe(404);
    const month = await ask(FOUR_A, "pdf", "November");
    expect(month.status).toBe(400);
    expect((await month.json()).error).toMatch(/Choose a month/);
    const kind = await ask(FOUR_A, "csv");
    expect(kind.status).toBe(400);
    expect((await kind.json()).error).toMatch(/PDF or an Excel file/);
    expect(mockReadRegister).not.toHaveBeenCalled();
  });

  it("answers a Section that is not this school's as not there, and a month outside its school year by asking for a month that has begun", async () => {
    signedIn("office", OFFICE);
    mockReadRegister.mockResolvedValue({ ok: false, why: "gone" });
    expect((await ask()).status).toBe(404);
    mockReadRegister.mockResolvedValue({ ok: false, why: "month" });
    const res = await ask();
    expect(res.status).toBe(400);
    expect((await res.json()).error).toMatch(/Choose a month/);
  });

  it("says it could not make the register, never an empty one, when a read or the printing fails", async () => {
    signedIn("office", OFFICE);
    mockReadRegister.mockRejectedValue(new Error("read failed"));
    const read = await ask();
    expect(read.status).toBe(502);
    expect((await read.json()).error).toMatch(/Couldn't make the register/);

    signedIn("office", OFFICE);
    mockPrintPdf.mockRejectedValue(new Error("no browser"));
    expect((await ask()).status).toBe(502);
  });

  it("keeps one person's downloads to a steady pace", async () => {
    signedIn("office", OFFICE);
    // The same person every time: the thirty-first within a minute waits.
    const person = { id: "user-steady" };
    mockResolveApiSession.mockResolvedValue({ supabase: { tag: "supabase" }, user: person, via: "cookie" });
    let last = 200;
    for (let i = 0; i < 31; i += 1) last = (await ask(FOUR_A, "xlsx")).status;
    expect(last).toBe(429);
  });
});

describe("the route as written", () => {
  const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../../..");
  const read = (file: string) =>
    readFileSync(path.join(ROOT, file), "utf8")
      .replace(/\/\*[\s\S]*?\*\//g, "")
      .replace(/\/\/[^\n]*/g, "");

  it("asks the access rule before reading the Section, and reads it through the person's own sign-in", () => {
    const src = read("app/api/sections/[sectionId]/attendance-register/route.ts");
    expect(src.indexOf("mayDownloadRegister(")).toBeGreaterThan(0);
    expect(src.indexOf("mayDownloadRegister(")).toBeLessThan(src.indexOf("readMonthRegister("));
    expect(src).toMatch(/readMonthRegister\(actor\.supabase, /);
    expect(src).not.toMatch(/createAdminClient|SUPABASE_SECRET_KEY|service_role/);
  });

  it("runs in Node with room to print, and is listed where the PDF's browser and fonts are packed into the build", () => {
    const src = read("app/api/sections/[sectionId]/attendance-register/route.ts");
    expect(src).toMatch(/export const runtime = "nodejs";/);
    expect(src).toMatch(/export const maxDuration = 300;/);
    expect(read("next.config.ts")).toContain('"/api/sections/\\\\[sectionId\\\\]/attendance-register": ["./node_modules/@sparticuz/chromium/bin/**", "./fonts/documents/**"]');
  });
});
