// The Rahat team's way to a case from the app: each helper calls one of the
// team's functions with the table and the case named, hands a refusal back
// as an error (never as an empty answer), and never asks for a table.

import { describe, expect, it } from "vitest";
import { createMockSupabase, type MockResponses } from "@/lib/test-utils/supabase-mock";
import type { Database } from "@/lib/supabase/database.types";
import type { SupabaseClient } from "@supabase/supabase-js";
import { caseAdd, caseChange, caseRows, caseUnlink } from "./case-db";

const CASE = "00000000-0000-4000-8000-000000000003";
const ROW = "00000000-0000-4000-8000-000000000004";
const FINDING = "00000000-0000-4000-8000-000000000005";
const REFUSED = { code: "42501", hint: "case_team_only", message: "the case file is the Rahat team's" };

function db(responses: MockResponses = {}) {
  const mock = createMockSupabase({ user: { id: "u" }, responses });
  return { mock, client: mock as unknown as Pick<SupabaseClient<Database>, "rpc"> };
}

describe("lib/adapting/case-db: a case is reached through the team's functions", () => {
  it("reads one table's rows of one case, and an empty case as an empty list", async () => {
    const people = [{ id: ROW, full_name: "Mrs Kapoor" }];
    const { mock, client } = db({ "rpc.case_rows": { data: people } });
    expect(await caseRows(client, "case_people", CASE)).toEqual({ data: people, error: null });
    expect(mock.calls).toEqual([{ table: "rpc.case_rows", method: "rpc", args: [{ p_table: "case_people", p_case: CASE }] }]);
    expect(await caseRows(db({ "rpc.case_rows": { data: [] } }).client, "case_sources", CASE)).toEqual({ data: [], error: null });
    expect(await caseRows(db().client, "case_sources", CASE)).toEqual({ data: [], error: null });
  });

  it("adds a row as given, with no who, and hands it back as saved", async () => {
    const saved = { id: ROW, case_id: CASE, school_id: "s", full_name: "Asha Rao", role: "Teacher", added_by: "u" };
    const { mock, client } = db({ "rpc.case_add": { data: saved } });
    const row = { case_id: CASE, school_id: "s", full_name: "Asha Rao", role: "Teacher" };
    expect(await caseAdd(client, "case_people", row)).toEqual({ data: saved, error: null });
    expect(mock.calls).toEqual([{ table: "rpc.case_add", method: "rpc", args: [{ p_table: "case_people", p_row: row }] }]);
  });

  it("changes one row of one case, and says when that case holds no such row", async () => {
    const { mock, client } = db({ "rpc.case_change": { data: { id: ROW, removed_at: null } } });
    expect(await caseChange(client, "case_people", CASE, ROW, { removed_at: null })).toEqual({ data: { id: ROW, removed_at: null }, error: null });
    expect(mock.calls[0]!.args).toEqual([{ p_table: "case_people", p_case: CASE, p_id: ROW, p_change: { removed_at: null } }]);
    expect(await caseChange(db({ "rpc.case_change": { data: null } }).client, "case_sources", CASE, ROW, { title: "x" })).toEqual({ data: null, error: null });
  });

  it("takes a link off, answering whether it was linked", async () => {
    const { mock, client } = db({ "rpc.case_unlink": { data: true } });
    expect(await caseUnlink(client, "case_question_findings", CASE, ROW, FINDING)).toEqual({ data: true, error: null });
    expect(mock.calls[0]!.args).toEqual([{ p_table: "case_question_findings", p_case: CASE, p_from: ROW, p_finding: FINDING }]);
    expect(await caseUnlink(db({ "rpc.case_unlink": { data: false } }).client, "case_contradiction_findings", CASE, ROW, FINDING)).toEqual({ data: false, error: null });
  });

  it("hands a refusal back as an error with its code and hint, never as an empty answer", async () => {
    const refused = (fn: string) => db({ [`rpc.${fn}`]: { error: REFUSED } }).client;
    expect(await caseRows(refused("case_rows"), "case_people", CASE)).toEqual({ data: null, error: REFUSED });
    expect(await caseAdd(refused("case_add"), "onboarding_cases", { school_id: "s" })).toEqual({ data: null, error: REFUSED });
    expect(await caseChange(refused("case_change"), "case_people", CASE, ROW, { full_name: "x" })).toEqual({ data: null, error: REFUSED });
    expect(await caseUnlink(refused("case_unlink"), "case_question_findings", CASE, ROW, FINDING)).toEqual({ data: null, error: REFUSED });
  });
});
