// What Fit my school's page shows the admin (lib/fit/read.ts; docs/fit-my-school.md).

import { describe, expect, it } from "vitest";
import { createMockSupabase } from "@/lib/test-utils/supabase-mock";
import { readFitRequests, REQUESTS_SHOWN } from "./read";

const SCHOOL = "00000000-0000-0000-0000-0000000000aa";
const NOW = new Date("2026-12-09T16:00:00+05:30");

const card = (id: string) => ({
  id,
  run_id: null,
  tool: "give_ability",
  title: "Let Mr Amit Kumar see 5-A's published marks",
  proposal: {},
  final: null,
  edited: false,
  cannot_undo: false,
  status: "waiting",
  outcome: null,
  outcome_reason: null,
  expires_at: "2026-12-17T10:00:00+05:30",
});

const request = (over: Record<string, unknown>) => ({
  id: "r1",
  words: "Mr Amit Kumar (teacher) should see 5-A's marks",
  state: "sent",
  sent_at: "2026-12-09T14:00:00+05:30",
  updated_at: "2026-12-09T14:00:00+05:30",
  card_ids: [],
  not_possible: null,
  rahat_words: null,
  ...over,
});

describe("Fit my school's page", () => {
  it("shows Mrs Rao (admin) her request sent at 2 PM on 9 December as Sent, with the Rahat team, answered by 8 AM on 10 December, and lets her withdraw it (the plan's check 4)", async () => {
    const db = createMockSupabase({ responses: { "fit_requests.select": { data: [request({})], error: null }, "fit_request_answers.select": { data: [], error: null } } });
    const [shown] = await readFitRequests(db as never, SCHOOL, NOW);
    expect(shown).toMatchObject({
      shown: "sent",
      sentOn: "9 December 2026",
      due: "With the Rahat team. You'll have an answer by 8 AM on 10 December.",
      canWithdraw: true,
      canAnswer: false,
      cards: [],
      rule: null,
    });
    // Her own school's requests only, the newest first, and at most a hundred.
    const chain = db.callsFor("fit_requests");
    expect(chain).toContainEqual(expect.objectContaining({ method: "eq", args: ["school_id", SCHOOL] }));
    expect(chain).toContainEqual(expect.objectContaining({ method: "order", args: ["sent_at", { ascending: false }] }));
    expect(chain).toContainEqual(expect.objectContaining({ method: "limit", args: [REQUESTS_SHOWN] }));
  });

  it("shows a request the Rahat team asked Rahat to prepare as Sent, and has Rahat prepare it when she opens the page", async () => {
    const db = createMockSupabase({ responses: { "fit_requests.select": { data: [request({ state: "to_prepare" }), request({ id: "r2" })], error: null }, "fit_request_answers.select": { data: [], error: null } } });
    const [preparing, sent] = await readFitRequests(db as never, SCHOOL, NOW);
    expect(preparing).toMatchObject({ state: "to_prepare", shown: "sent", canWithdraw: true, preparing: true });
    expect(sent.preparing).toBe(false);
  });

  it("names when a request to prepare last changed, as the database wrote it, so the page reads it again after the Rahat team corrects its words (#1709)", async () => {
    const db = createMockSupabase({
      responses: { "fit_requests.select": { data: [request({ state: "to_prepare", updated_at: "2026-12-10T06:00:00.123456+05:30" })], error: null }, "fit_request_answers.select": { data: [], error: null } },
    });
    const [preparing] = await readFitRequests(db as never, SCHOOL, NOW);
    expect(preparing.updatedAt).toBe("2026-12-10T06:00:00.123456+05:30");
  });

  it("promises no time while Rahat prepares the Rahat team's answer, which the team already gave: no due line, and never \"taking longer than usual\"", async () => {
    const db = createMockSupabase({
      responses: { "fit_requests.select": { data: [request({ state: "to_prepare", updated_at: "2026-12-10T06:00:00+05:30" })], error: null }, "fit_request_answers.select": { data: [], error: null } },
    });
    const [preparing] = await readFitRequests(db as never, SCHOOL, new Date("2026-12-10T09:00:00+05:30"));
    expect(preparing.due).toBeNull();
  });

  it("a request back with the Rahat team at 9 AM on 10 December, after Rahat's preparing broke off, is due by 8 AM on 11 December", async () => {
    const db = createMockSupabase({
      responses: {
        "fit_requests.select": { data: [request({ updated_at: "2026-12-10T09:00:00+05:30" })], error: null },
        "fit_request_answers.select": {
          data: [{ id: "a1", request_id: "r1", side: "team", kind: "prepare", words: "Give him marks.see_published for 5-A.", written_at: "2026-12-10T06:00:00+05:30" }],
          error: null,
        },
      },
    });
    const [back] = await readFitRequests(db as never, SCHOOL, new Date("2026-12-10T09:05:00+05:30"));
    expect(back.due).toBe("With the Rahat team. You'll have an answer by 8 AM on 11 December.");
  });

  it("once 8 AM on 10 December has passed with no answer, her request sent at 2 PM on 9 December no longer promises that time", async () => {
    const db = createMockSupabase({ responses: { "fit_requests.select": { data: [request({})], error: null }, "fit_request_answers.select": { data: [], error: null } } });
    const [late] = await readFitRequests(db as never, SCHOOL, new Date("2026-12-15T09:00:00+05:30"));
    expect(late.due).toBe("With the Rahat team. Your answer is taking longer than usual.");
    const [onTime] = await readFitRequests(db as never, SCHOOL, new Date("2026-12-10T07:59:00+05:30"));
    expect(onTime.due).toBe("With the Rahat team. You'll have an answer by 8 AM on 10 December.");
  });

  it("once she answers the Rahat team's question at 3 PM on 10 December, the answer is due by 8 AM on 11 December, not the morning after she first sent it", async () => {
    const db = createMockSupabase({
      responses: {
        // Her answer sent it back to the team, which the database records as the time its state changed.
        "fit_requests.select": { data: [request({ updated_at: "2026-12-10T15:00:00+05:30" })], error: null },
        "fit_request_answers.select": {
          data: [
            { id: "a1", request_id: "r1", side: "team", kind: "question", words: "Which tests: every test, or only the ones already published?", written_at: "2026-12-10T07:30:00+05:30" },
            { id: "a2", request_id: "r1", side: "school", kind: "answer", words: "Only the published ones.", written_at: "2026-12-10T15:00:00+05:30" },
          ],
          error: null,
        },
      },
    });
    const [shown] = await readFitRequests(db as never, SCHOOL, new Date("2026-12-10T16:00:00+05:30"));
    expect(shown.due).toBe("With the Rahat team. You'll have an answer by 8 AM on 11 December.");
    expect(shown.answers.map((a) => [a.side, a.kind])).toEqual([
      ["team", "question"],
      ["school", "answer"],
    ]);
  });

  it("lets her answer only while the Rahat team's question waits for her, and withdraw nothing once Rahat has understood it", async () => {
    const db = createMockSupabase({
      responses: {
        "fit_requests.select": { data: [request({ id: "q", state: "question" }), request({ id: "rd", state: "ready", rahat_words: "Mr Amit Kumar will see 5-A's published marks." })], error: null },
        "fit_request_answers.select": { data: [], error: null },
      },
    });
    const [question, ready] = await readFitRequests(db as never, SCHOOL, NOW);
    expect(question).toMatchObject({ canAnswer: true, canWithdraw: false, due: null });
    expect(ready).toMatchObject({ canAnswer: false, canWithdraw: false, due: null, rahatWords: "Mr Amit Kumar will see 5-A's published marks." });
  });

  it("names the rule that makes a request Not possible, such as unpublished marks (the plan's check 5), and nothing for a value it does not know", async () => {
    const db = createMockSupabase({
      responses: {
        "fit_requests.select": { data: [request({ id: "n", state: "not_possible", not_possible: "unpublished_marks" }), request({ id: "x", state: "not_possible", not_possible: "made_up" })], error: null },
        "fit_request_answers.select": { data: [], error: null },
      },
    });
    const [named, unknown] = await readFitRequests(db as never, SCHOOL, NOW);
    expect(named.rule).toBe("unpublished_marks");
    expect(unknown.rule).toBeNull();
  });

  it("shows the cards Rahat proposed in the order Rahat made them, and leaves out a card she cannot read, such as one an earlier admin was shown", async () => {
    const db = createMockSupabase({
      responses: {
        "fit_requests.select": { data: [request({ state: "ready", card_ids: ["c2", "c1", "c-earlier-admin"] })], error: null },
        "fit_request_answers.select": { data: [], error: null },
        "rahat_cards.select": { data: [card("c1"), card("c2")], error: null },
      },
    });
    const [shown] = await readFitRequests(db as never, SCHOOL, NOW);
    expect(shown.cards.map((c) => c.id)).toEqual(["c2", "c1"]);
  });

  it("shows Rahat's words on how it understood a Ready or Done request even when its cards cannot be read, such as by a second admin or after a decided card is removed, and the Not now line only beside a card still waiting", async () => {
    const understood = "Mr Amit Kumar (teacher) will see 5-A's published marks from today.";
    const db = createMockSupabase({
      responses: {
        "fit_requests.select": {
          data: [
            request({ id: "other-admin", state: "ready", card_ids: ["c-hidden"], rahat_words: understood }),
            request({ id: "done", state: "done", card_ids: ["c-removed"], rahat_words: understood }),
            request({ id: "mine", state: "ready", card_ids: ["c1"], rahat_words: understood }),
            request({ id: "sent", state: "sent", rahat_words: "This goes to the Rahat team, who answer by the next morning." }),
            request({ id: "team-said-no", state: "not_possible", rahat_words: "This goes to the Rahat team, who answer by the next morning." }),
            request({ id: "rule", state: "not_possible", not_possible: "unpublished_marks", rahat_words: "You asked for 5-A's unpublished marks." }),
          ],
          error: null,
        },
        "fit_request_answers.select": { data: [], error: null },
        "rahat_cards.select": { data: [card("c1")], error: null },
      },
    });
    const [otherAdmin, done, mine, sent, teamSaidNo, rule] = await readFitRequests(db as never, SCHOOL, NOW);
    expect(otherAdmin).toMatchObject({ rahatWords: understood, cards: [], offersNotNow: false });
    expect(done).toMatchObject({ rahatWords: understood, cards: [], offersNotNow: false });
    expect(mine).toMatchObject({ rahatWords: understood, offersNotNow: true });
    // A request with the Rahat team shows the team's due line, not Rahat's words about passing it on.
    expect(sent).toMatchObject({ rahatWords: null, offersNotNow: false });
    // The Rahat team answered Not possible: Rahat's earlier words about passing it on are not shown under it.
    expect(teamSaidNo).toMatchObject({ rule: null, rahatWords: null });
    // Rahat itself answered Not possible with a rule that protects people: its words stay.
    expect(rule).toMatchObject({ rule: "unpublished_marks", rahatWords: "You asked for 5-A's unpublished marks." });
  });

  it("reads the cards, their changes and the answers of a hundred requests fifty ids at a time, so a school whose requests hold 210 approved cards still opens the page", async () => {
    const rows = Array.from({ length: 100 }, (_, i) =>
      request({ id: `r${i}`, state: "done", card_ids: Array.from({ length: i < 10 ? 3 : 2 }, (_, j) => `c${i}-${j}`) }),
    );
    // Every card she asked for, approved, so each one's change is read too.
    const approvedCards = (chain: { method: string; args: unknown[] }[]) => {
      const ids = (chain.find((c) => c.method === "in")?.args[1] ?? []) as string[];
      return { data: ids.map((id) => ({ ...card(id), status: "approved", outcome: "done" })), error: null };
    };
    const db = createMockSupabase({
      responses: {
        "fit_requests.select": { data: rows, error: null },
        "fit_request_answers.select": { data: [], error: null },
        "rahat_cards.select": approvedCards,
        "rahat_steps.select": { data: [], error: null },
      },
    });
    const shown = await readFitRequests(db as never, SCHOOL, NOW);
    expect(shown).toHaveLength(100);
    const ins = (table: string) => db.callsFor(table).filter((c) => c.method === "in").map((c) => (c.args[1] as string[]).length);
    expect(ins("rahat_cards")).toEqual([50, 50, 50, 50, 10]);
    expect(ins("rahat_steps")).toEqual([50, 50, 50, 50, 10]);
    expect(ins("fit_request_answers")).toEqual([50, 50]);
    expect(shown[0].cards.map((c) => c.id)).toEqual(["c0-0", "c0-1", "c0-2"]);
  });

  it("reads no answers or cards when she has sent nothing, and shows an empty list", async () => {
    const db = createMockSupabase({ responses: { "fit_requests.select": { data: [], error: null } } });
    expect(await readFitRequests(db as never, SCHOOL, NOW)).toEqual([]);
    expect(db.callsFor("fit_request_answers")).toEqual([]);
    expect(db.callsFor("rahat_cards")).toEqual([]);
  });

  it("throws when her requests cannot be read, so the page says it couldn't load rather than showing no requests", async () => {
    const db = createMockSupabase({ responses: { "fit_requests.select": { data: null, error: { message: "permission denied", code: "42501" } } } });
    await expect(readFitRequests(db as never, SCHOOL, NOW)).rejects.toThrow();
  });
});
