// Runs the real readRegisterAccess() (register-download-access.ts) with the
// database's answers typed in, then the same rule the route and the pages ask
// (mayDownloadRegister), so the line that keeps teachers out is itself under
// test (audit F-169; Harsh, 5 December 2026). The database test
// (supabase/rls.integration.test.ts, "3-A's month attendance register
// downloads …") proves what those answers are on a real Postgres: every
// teacher's sign-in reads every Section's marks, so only this rule stops
// Mr Dev.

import { describe, expect, it } from "vitest";
import { createMockSupabase } from "@/lib/test-utils/supabase-mock";
import { mayDownloadRegister } from "@/lib/attendance/register-download";
import { readRegisterAccess } from "./register-download-access";

const SCHOOL = "school-1";
const SEC_3A = "section-3a";
const SEC_4A = "section-4a";

/** The database's answers: what the person keeps, what attendance.see and attendance.mark reach, and the schools they administer. */
function signIn(role: string, db: { keeps?: string[]; sees?: string[]; marks?: string[]; admins?: string[] }) {
  const supabase = createMockSupabase({
    user: { id: "u1" },
    responses: {
      "rpc.registers_i_keep": { data: db.keeps ?? [] },
      "rpc.schools_i_admin": { data: db.admins ?? [] },
      "rpc.sections_in_scope_list": (chain) => {
        const code = (chain[0]!.args[0] as { p_code: string }).p_code;
        return { data: code === "attendance.see" ? (db.sees ?? []) : (db.marks ?? []) };
      },
    },
  });
  return { supabase: supabase as never, schoolId: SCHOOL, role };
}

describe("who may download a Section's month attendance register, as the real access read answers", () => {
  it("Mr Dev (teacher; Maths, Class 6), whose sign-in reads every Section's marks, may not download 3-A's register", async () => {
    const access = await readRegisterAccess(signIn("teacher", { sees: [SEC_3A, SEC_4A] }));
    expect(mayDownloadRegister(access, SEC_3A)).toBe(false);
  });

  it("Mrs Sharma (teacher; Class teacher of 3-A) downloads 3-A's register, and not 4-A's", async () => {
    const access = await readRegisterAccess(signIn("teacher", { keeps: [SEC_3A], sees: [SEC_3A, SEC_4A] }));
    expect(mayDownloadRegister(access, SEC_3A)).toBe(true);
    expect(mayDownloadRegister(access, SEC_4A)).toBe(false);
  });

  it("the principal downloads the registers of the Sections she reads, and only those", async () => {
    const access = await readRegisterAccess(signIn("principal", { sees: [SEC_3A] }));
    expect(mayDownloadRegister(access, SEC_3A)).toBe(true);
    expect(mayDownloadRegister(access, SEC_4A)).toBe(false);
  });

  it("the admin downloads every Section's register", async () => {
    const access = await readRegisterAccess(signIn("admin", {}));
    expect(mayDownloadRegister(access, SEC_3A)).toBe(true);
    expect(mayDownloadRegister(access, SEC_4A)).toBe(true);
  });

  it("Mrs Das (office) downloads 4-A's register, which her sign-in reads", async () => {
    const access = await readRegisterAccess(signIn("office", { sees: [SEC_4A] }));
    expect(mayDownloadRegister(access, SEC_4A)).toBe(true);
  });

  it("a counsellor, whose kind of account does not open the read-only page, may not download a register she reads", async () => {
    const access = await readRegisterAccess(signIn("counsellor", { sees: [SEC_3A] }));
    expect(mayDownloadRegister(access, SEC_3A)).toBe(false);
  });
});
