import { describe, expect, it } from "vitest";
import { createMockSupabase } from "@/lib/test-utils/supabase-mock";
import { teamFitList, type TeamFitRow } from "./fit-view";
import { FIT_READ_PAGE, readTeamFitRows } from "./fit-read";

/**
 * Reading every school's Fit my school requests for the Rahat team's list
 * (docs/fit-my-school.md). A read of team_fit_requests() stops at 1,000 rows
 * without an error (max_rows in supabase/config.toml), and the function
 * answers the most recently changed first, settled requests included, so the
 * list reads it a page at a time. Mrs Rao (admin; runs Dev School's admin
 * account) has waited longest; 1,000 requests from other schools changed
 * since.
 */

const row = (n: number, o: Partial<TeamFitRow> = {}): TeamFitRow => ({
  id: `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`,
  school_id: "00000000-0000-4000-8000-0000000000a1",
  school_name: "Dev School",
  school_slug: "dev-school",
  asker_name: "Mrs Rao",
  words: "Mr Amit Kumar should take 5-A's attendance register every morning",
  sent_at: "2026-12-01T08:30:00Z",
  state: "done",
  updated_at: new Date(Date.UTC(2026, 11, 20) - n * 60_000).toISOString(),
  readings: 1,
  not_possible: null,
  rahat_words: null,
  cards: [],
  answers: [],
  ...o,
});

/**
 * Answers team_fit_requests() as the database does: at most 1,000 rows a
 * request, without an error, and a ranged request's window (the stand-in
 * cuts the window out of the rows it is given).
 */
const asTheDatabaseAnswers = (rows: TeamFitRow[]) => (chain: { method: string }[]) => ({
  data: chain.some((c) => c.method === "range") ? rows : rows.slice(0, 1000),
  error: null,
});

describe("reading the Rahat team's Fit my school requests", () => {
  it("a request waiting for the team that is row 1,001 of all the schools' requests is still read, shown first and counted", async () => {
    const waitingLongest = row(1001, { state: "sent", sent_at: "2026-12-01T08:30:00Z", updated_at: "2026-12-01T08:30:00Z" });
    const rows = [...Array.from({ length: 1000 }, (_, i) => row(i + 1)), waitingLongest];
    const supabase = createMockSupabase({ responses: { "rpc.team_fit_requests": asTheDatabaseAnswers(rows) } });

    const read = await readTeamFitRows(supabase as never);

    expect(read).toHaveLength(1001);
    const list = teamFitList(read, new Date("2026-12-22T10:00:00Z"));
    expect(list.waiting).toBe(1);
    expect(list.open[0].id).toBe(waitingLongest.id);
    expect(list.open[0].late).toBe(true);
  });

  it("reads page after page of 1,000 and stops at the first page that comes back short", async () => {
    const rows = Array.from({ length: 2 * FIT_READ_PAGE + 5 }, (_, i) => row(i + 1));
    const supabase = createMockSupabase({ responses: { "rpc.team_fit_requests": asTheDatabaseAnswers(rows) } });

    expect(await readTeamFitRows(supabase as never)).toHaveLength(2 * FIT_READ_PAGE + 5);
    expect(supabase.callsFor("rpc.team_fit_requests")).toHaveLength(3);
    expect(FIT_READ_PAGE).toBe(1000);
  });

  it("a read the database refuses fails the list, so the team sees that it couldn't load, never an empty list", async () => {
    const supabase = createMockSupabase({
      responses: { "rpc.team_fit_requests": { data: null, error: { code: "42501", message: "permission denied" } } },
    });

    await expect(readTeamFitRows(supabase as never)).rejects.toThrow();
  });
});
