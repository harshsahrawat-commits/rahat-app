import { describe, expect, it } from "vitest";
import { createMockSupabase, type MockResponses } from "@/lib/test-utils/supabase-mock";
import { readCertificateRequests } from "./certificate-request-reads";

/**
 * Someone in the office who is also a parent: their own family's request is
 * the admin's or a colleague's to answer, as their own family's questions
 * are (#934, #1595; the coordinator's choice of 26 December 2026). The admin
 * can do anything inside the school, so an admin who is the parent reads it
 * too, and no request is left with nobody to answer it.
 */

const AARAV = "00000000-0000-4000-8000-000000000001";
const RIYA = "00000000-0000-4000-8000-000000000002";
const SCHOOL = "00000000-0000-4000-8000-000000000003";
const ASKED = { data: [{ id: "aarav-bonafide", student_id: AARAV }, { id: "riya-bonafide", student_id: RIYA }] };

const listed = async (responses: MockResponses, studentId: string | null = null, role = "office") => {
  const supabase = createMockSupabase({ user: { id: "mrs-iyer" }, responses: { "rpc.certificate_requests_for_office": ASKED, ...responses } });
  return (await readCertificateRequests({ supabase, schoolId: SCHOOL, role } as never, studentId)).map((r) => r.id);
};

describe("the certificate requests a person in the office reads", () => {
  it("leave out what Mrs Iyer (office), Aarav's mother, asked for as his parent, and keep Riya's", async () => {
    expect(await listed({ "rpc.parent_children_display": { data: [{ student_id: AARAV }] } })).toEqual(["riya-bonafide"]);
  });

  it("leave Aarav's out on his own page too", async () => {
    const aaravs = { data: [ASKED.data[0]] };
    expect(await listed({ "rpc.certificate_requests_for_office": aaravs, "rpc.parent_children_display": { data: [{ student_id: AARAV }] } }, AARAV)).toEqual([]);
  });

  it("are all there for a colleague with no child at the school", async () => {
    expect(await listed({ "rpc.parent_children_display": { data: [] } })).toEqual(["aarav-bonafide", "riya-bonafide"]);
  });

  it("are all there for the admin, a request of their own family included, on Aarav's page as well", async () => {
    const mother = { "rpc.parent_children_display": { data: [{ student_id: AARAV }] } };
    expect(await listed(mother, null, "admin")).toEqual(["aarav-bonafide", "riya-bonafide"]);
    expect(await listed({ ...mother, "rpc.certificate_requests_for_office": { data: [ASKED.data[0]] } }, AARAV, "admin")).toEqual(["aarav-bonafide"]);
  });

  it("fail, rather than show Aarav's to his mother, when her own children can't be read", async () => {
    await expect(listed({ "rpc.parent_children_display": { data: null, error: { message: "down" } } })).rejects.toThrow();
  });
});
