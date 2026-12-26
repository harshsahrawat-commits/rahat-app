import { beforeEach, describe, expect, it, vi } from "vitest";
import type { OfficeCertificateRequest } from "@/lib/documents/certificate-requests";
import type { StaffActor } from "@/lib/school/staff-actor";
import { createMockSupabase } from "@/lib/test-utils/supabase-mock";

/**
 * The certificates families asked for in "The office today" (should-have b50):
 * read for whoever admits children, and only those the office has still to
 * make (part 60's review of #1822). The box says what waits for the office, so
 * an admin in it reads the same as the clerk, although "Waiting for you" asks
 * them for none of it while the clerk can act (#1867).
 */

const { readCertificateRequests } = vi.hoisted(() => ({ readCertificateRequests: vi.fn() }));
vi.mock("@/lib/documents/certificate-request-reads", () => ({ readCertificateRequests }));
vi.mock("@/lib/requests/read", async (original) => ({ ...(await original<object>()), staffMe: vi.fn(async () => ({})), readRequests: vi.fn(async () => []) }));

import { readOfficeToday } from "./office-today-read";

const request = (id: string, documentState: OfficeCertificateRequest["documentState"]) =>
  ({ id, documentState, closedAt: null, takenBackAt: null }) as OfficeCertificateRequest;
/**
 * Someone in the Office department today, with two applications to decide, what
 * the person holds (my_codes), and what is their own to do (my_own_codes): an
 * admin is asked for none of the office's work while a clerk can act (#1025).
 */
const inOffice = (codes: string[], role = "office", ownCodes = role === "admin" ? [] : codes) =>
  ({
    supabase: createMockSupabase({
      responses: {
        "department_members.select": { data: [{ department_id: "office", departments: { built_in_key: "office", is_on: true }, staff: { joined_on: null, left_on: null } }] },
        "admission_applications.select": { count: 2 },
        "enrollments.select": { data: [] },
        "rpc.my_own_codes": { data: ownCodes },
      },
    }),
    schoolId: "s",
    staffId: "me",
    role,
    codes,
  }) as unknown as StaffActor;

beforeEach(() => {
  vi.clearAllMocks();
  readCertificateRequests.mockResolvedValue([request("asked", "none"), request("started", "making"), request("to-issue", "waiting"), request("to-sign", "signing")]);
});

describe("Certificates families asked for in The office today", () => {
  it("shows Mrs Iyer the ones still to make, and leaves out those already waiting to be issued or signed", async () => {
    const box = await readOfficeToday(inOffice(["pupils.admit"]), "2026-12-07");
    expect((box as { certificates: OfficeCertificateRequest[] }).certificates.map((r) => r.id)).toEqual(["asked", "started"]);
  });

  it("shows Anita, the admin, who is in the Office beside Mrs Iyer, the same applications and certificates as Mrs Iyer, not that nothing is waiting (#1867)", async () => {
    const [clerk, admin] = await Promise.all([readOfficeToday(inOffice(["pupils.admit"]), "2026-12-07"), readOfficeToday(inOffice(["pupils.admit"], "admin"), "2026-12-07")]);
    expect(admin).toMatchObject({ applications: 2, certificates: [{ id: "asked" }, { id: "started" }] });
    // Beside the clerk, the admin's own waiting list holds none of them, so the box lists every one instead of leading there.
    expect(clerk).toMatchObject({ everyCertificate: false });
    expect(admin).toEqual({ ...clerk, everyCertificate: true });
  });

  it("keeps the short list for Anita, the admin, when she is the only one in the Office, because \"Waiting for you\" already holds every certificate (#1867)", async () => {
    const box = await readOfficeToday(inOffice(["pupils.admit"], "admin", ["pupils.admit"]), "2026-12-07");
    expect(box).toMatchObject({ applications: 2, certificates: [{ id: "asked" }, { id: "started" }], everyCertificate: false });
  });

  it("asks for none for a colleague in the office who doesn't admit children", async () => {
    expect(await readOfficeToday(inOffice([]), "2026-12-07")).toMatchObject({ applications: null, certificates: [] });
    expect(readCertificateRequests).not.toHaveBeenCalled();
  });
});
