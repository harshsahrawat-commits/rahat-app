import { describe, expect, it } from "vitest";
import { createMockSupabase, type MockResponses } from "@/lib/test-utils/supabase-mock";
import { readCertificateRequestsWaiting } from "./certificate-request-reads";

// Whose "Waiting for you" holds a certificate a family asked for (#1844): the
// office's, and the admin's only when nobody in the Office can answer it.
// Which requests those are is the database's answer, tested there
// (supabase/rls.integration.test.ts, "a family asks the school for a certificate").

const SCHOOL = "00000000-0000-4000-8000-000000000003";
const ASKED = { data: [{ id: "aarav-bonafide" }, { id: "riya-bonafide" }] };

const waiting = async (role: string, own: string[], responses: MockResponses = {}) => {
  const supabase = createMockSupabase({
    user: { id: "someone" },
    responses: { "rpc.certificate_requests_for_office": ASKED, "rpc.certificate_requests_only_the_admin_can_answer": { data: ["aarav-bonafide"] }, ...responses },
  });
  return (await readCertificateRequestsWaiting({ supabase, schoolId: SCHOOL, role } as never, own)).map((r) => r.id);
};

describe("the certificate requests in a person's Waiting for you", () => {
  it("are every one the office reads, for whoever admits children by their own place", async () => {
    expect(await waiting("office", ["pupils.admit"])).toEqual(["aarav-bonafide", "riya-bonafide"]);
    expect(await waiting("admin", ["pupils.admit"])).toEqual(["aarav-bonafide", "riya-bonafide"]);
  });

  it("are Aarav's alone for Anita (admin), when the only person in the Office is his mother", async () => {
    expect(await waiting("admin", [])).toEqual(["aarav-bonafide"]);
  });

  it("are none for the admin while someone in the Office can answer each", async () => {
    expect(await waiting("admin", [], { "rpc.certificate_requests_only_the_admin_can_answer": { data: [] } })).toEqual([]);
  });

  it("are none for a teacher, who isn't asked", async () => {
    expect(await waiting("teacher", ["marks.enter"])).toEqual([]);
  });

  it("fail, rather than say nothing waits, when the admin's list can't be read", async () => {
    await expect(waiting("admin", [], { "rpc.certificate_requests_only_the_admin_can_answer": { data: null, error: { message: "down" } } })).rejects.toThrow();
  });
});
