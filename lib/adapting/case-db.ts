/**
 * The Rahat team's one way to a school's case file from the app
 * (docs/adapting-plan.md, section 5.1; migration 20261124010000).
 *
 * Nobody holds a right on a case table, a member of the team included, so
 * there is no `.from("case_…")` for one: a table a person may read at all
 * gives them the database's estimate of a count, and that estimate would
 * tell a school that a case exists. These four call the team's functions
 * instead, as whoever is signed in. Each function asks the database whether
 * that person is on the Rahat team before it looks at anything, and refuses
 * anyone else (error 42501, hint case_team_only).
 *
 * Each hands back the same { data, error } pair a table read would, so
 * readData() treats a failed read as failed, never as empty. A row goes in
 * and comes back with its table's own columns. Who added a row, and who
 * made a mark on it, is stamped by the database: never pass a "who".
 */

import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database, Json, Tables, TablesInsert, TablesUpdate } from "@/lib/supabase/database.types";
import { whoForOf, type WhoFor } from "./who-for";

/** The tables a case's rows are read from; the case itself is listed by team_schools(). */
export type CaseReadTable =
  | "case_people"
  | "case_nights"
  | "case_questions"
  | "case_sources"
  | "case_source_replies"
  | "case_proposals"
  | "case_files"
  | "case_readings"
  | "case_findings"
  | "case_contradictions"
  | "case_contradiction_findings"
  | "case_question_findings"
  | "case_plans"
  | "case_emails"
  | "case_email_questions"
  | "case_applications"
  | "case_applied_changes";
/** Every case table but the record of applying a plan takes a new row; adding to onboarding_cases opens a case. */
export type CaseAddTable = Exclude<CaseReadTable, "case_applications" | "case_applied_changes"> | "onboarding_cases";
/** The tables whose rows take a change. A case, a file, a reading and a link never change. */
export type CaseChangeTable =
  | "case_people"
  | "case_nights"
  | "case_questions"
  | "case_sources"
  | "case_proposals"
  | "case_findings"
  | "case_contradictions"
  | "case_plans"
  | "case_emails";
/** The two tables of links, the only rows of a case that are ever taken out. */
export type CaseLinkTable = "case_contradiction_findings" | "case_question_findings";

// Any client with rpc(): the server's signed-in client and the stand-ins the
// tests use. Asking TypeScript whether a client's rpc() matches
// SupabaseClient<Database>'s made it compare the whole list of database
// functions for every call, which grew too deep (TS2589) once the schema
// passed a certain size; each call below goes through the typed client.
type Db = { rpc: (...args: never[]) => unknown };
const typed = (db: Db) => db as unknown as Pick<SupabaseClient<Database>, "rpc">;
export type CaseError = { message: string; code?: string; hint?: string | null };
export type CaseAnswer<T> = { data: T; error: null } | { data: null; error: CaseError };

const answer = <T>(got: { data: unknown; error: CaseError | null }): CaseAnswer<T> =>
  got.error ? { data: null, error: got.error } : { data: got.data as T, error: null };

/** Every row of one case table for one case, oldest first. An empty list when the case holds none. */
export async function caseRows<T extends CaseReadTable>(db: Db, table: T, caseId: string): Promise<CaseAnswer<Tables<T>[]>> {
  const got = await typed(db).rpc("case_rows", { p_table: table, p_case: caseId });
  return answer<Tables<T>[]>({ data: got.data ?? [], error: got.error });
}

/** Adds one row and hands it back as saved. Columns the row does not name take their defaults. */
export async function caseAdd<T extends CaseAddTable>(db: Db, table: T, row: TablesInsert<T>): Promise<CaseAnswer<Tables<T>>> {
  return answer<Tables<T>>(await typed(db).rpc("case_add", { p_table: table, p_row: row as Json }));
}

/**
 * Changes the columns named on one row of one case and hands the row back
 * as saved; null when that case holds no such row. An empty value empties a
 * column, which is how a mark is taken back.
 */
export async function caseChange<T extends CaseChangeTable>(
  db: Db,
  table: T,
  caseId: string,
  id: string,
  change: TablesUpdate<T>,
): Promise<CaseAnswer<Tables<T> | null>> {
  return answer<Tables<T> | null>(await typed(db).rpc("case_change", { p_table: table, p_case: caseId, p_id: id, p_change: change as Json }));
}

/** Takes a finding off a contradiction or a question of one case. True when it was linked. */
export async function caseUnlink(db: Db, table: CaseLinkTable, caseId: string, from: string, finding: string): Promise<CaseAnswer<boolean>> {
  const got = await typed(db).rpc("case_unlink", { p_table: table, p_case: caseId, p_from: from, p_finding: finding });
  return answer<boolean>({ data: got.data === true, error: got.error });
}

/**
 * The kinds of staff account in use at the case's school and the
 * responsibilities, by name, that a rulebook line can be for (audit F-045);
 * the same list the applying reads.
 */
export async function caseWhoFor(db: Db, caseId: string): Promise<CaseAnswer<WhoFor>> {
  const got = await typed(db).rpc("case_who_for", { p_case: caseId });
  return answer<WhoFor>({ data: got.error ? null : whoForOf(got.data), error: got.error });
}
