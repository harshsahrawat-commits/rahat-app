import { beforeEach, describe, expect, it, vi } from "vitest";
import type { OfficeCertificateRequest } from "@/lib/documents/certificate-requests";
import type { StaffActor } from "@/lib/school/staff-actor";
import { createMockSupabase } from "@/lib/test-utils/supabase-mock";

/**
 * The certificates families asked for in "The office today" (should-have b50):
 * read for whoever admits children, and only those the office has still to
 * make (part 60's review of #1822).
 */

const { readCertificateRequests, ownCodes } = vi.hoisted(() => ({ readCertificateRequests: vi.fn(), ownCodes: vi.fn() }));
vi.mock("@/lib/documents/certificate-request-reads", () => ({ readCertificateRequests }));
vi.mock("@/lib/school/staff-actor", () => ({ ownCodes }));
vi.mock("@/lib/requests/read", async (original) => ({ ...(await original<object>()), staffMe: vi.fn(async () => ({})), readRequests: vi.fn(async () => []) }));

import { readOfficeToday } from "./office-today-read";

const request = (id: string, documentState: OfficeCertificateRequest["documentState"]) =>
  ({ id, documentState, closedAt: null, takenBackAt: null }) as OfficeCertificateRequest;
/** Mrs Iyer, of the Office department. */
const mrsIyer = () =>
  ({
    supabase: createMockSupabase({
      responses: {
        "department_members.select": { data: [{ department_id: "office", departments: { built_in_key: "office", is_on: true }, staff: { joined_on: null, left_on: null } }] },
        "admission_applications.select": { count: 0 },
        "enrollments.select": { data: [] },
      },
    }),
    schoolId: "s",
    staffId: "mrs-iyer",
  }) as unknown as StaffActor;

beforeEach(() => {
  vi.clearAllMocks();
  readCertificateRequests.mockResolvedValue([request("asked", "none"), request("started", "making"), request("to-issue", "waiting"), request("to-sign", "signing")]);
});

describe("Certificates families asked for in The office today", () => {
  it("shows Mrs Iyer the ones still to make, and leaves out those already waiting to be issued or signed", async () => {
    ownCodes.mockResolvedValue(["pupils.admit"]);
    const box = await readOfficeToday(mrsIyer(), "2026-12-07");
    expect((box as { certificates: OfficeCertificateRequest[] }).certificates.map((r) => r.id)).toEqual(["asked", "started"]);
  });

  it("asks for none for a colleague in the office who doesn't admit children", async () => {
    ownCodes.mockResolvedValue([]);
    expect(await readOfficeToday(mrsIyer(), "2026-12-07")).toMatchObject({ certificates: [] });
    expect(readCertificateRequests).not.toHaveBeenCalled();
  });
});
