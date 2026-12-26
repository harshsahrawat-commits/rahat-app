import { describe, expect, it } from "vitest";
import { FIT_STATES, FIT_WORDS } from "@/lib/fit/words";
import { FIT_TEAM_COPY, REST_SHOWN, teamAnswerOf, teamFitList, teamFitView, type TeamFitRow } from "./fit-view";

/**
 * The Rahat team's list of Fit my school requests (docs/fit-my-school.md; the
 * plan, section 5 and check 4): what waits for the team comes first, the
 * soonest due first, with "Answer by 8 AM" India time; the team answers only
 * what is with it; Rahat's reading and everything said so far are shown in
 * the team's words. Mrs Rao (admin; runs Dev School's admin account) asks for
 * Mr Amit Kumar (teacher; teaches Science to Class 8).
 */

const IST = (s: string) => new Date(`${s}+05:30`);
const row = (o: Partial<TeamFitRow> = {}): TeamFitRow => ({
  id: "00000000-0000-4000-8000-000000000001",
  school_id: "00000000-0000-4000-8000-0000000000a1",
  school_name: "Dev School",
  school_slug: "dev-school",
  asker_name: "Mrs Rao",
  words: "Mr Amit Kumar should take 5-A's attendance register every morning",
  sent_at: IST("2026-12-09T14:00").toISOString(),
  state: "sent",
  updated_at: IST("2026-12-09T14:00").toISOString(),
  readings: 1,
  not_possible: null,
  rahat_words: null,
  cards: [],
  answers: [],
  ...o,
});

describe("the Rahat team's list of Fit my school requests", () => {
  it("a request Mrs Rao sends at 2 PM on 9 December is due by 8 AM on 10 December, and late once that has passed (check 4)", () => {
    const before = teamFitView(row(), IST("2026-12-10T07:59"));
    expect(before).toMatchObject({ from: "Mrs Rao, Dev School", sentOn: "Sent on 9 December 2026", stateWords: "With the team", due: "Answer by 8 AM on 10 December", late: false, mayAnswer: true });
    const after = teamFitView(row(), IST("2026-12-10T08:00"));
    expect(after).toMatchObject({ due: "Late: the answer was due by 8 AM on 10 December", late: true });
  });

  it("after Mrs Rao answers the team's question at 10 PM on 10 December, the answer is due by 8 AM on 11 December", () => {
    const answers = [
      { side: "team", kind: "question", words: "From which day?", at: IST("2026-12-10T07:30").toISOString() },
      { side: "school", kind: "answer", words: "From 1 January.", at: IST("2026-12-10T22:00").toISOString() },
    ];
    // The database moves updated_at when her answer sends the request back to the team.
    const v = teamFitView(row({ answers, updated_at: answers[1]!.at }), IST("2026-12-10T23:00"));
    expect(v?.due).toBe("Answer by 8 AM on 11 December");
    expect(v?.said).toEqual([
      { side: "team", who: "The Rahat team", kind: "Question", words: "From which day?", at: answers[0]!.at },
      { side: "school", who: "The admin", kind: "Answer", words: "From 1 January.", at: answers[1]!.at },
    ]);
  });

  it("a request Mrs Rao sends at 1 AM on 10 December is due by 8 AM on 11 December, the morning after her India day, as on her own page (the coordinator's choice of 22 December)", () => {
    const sent = IST("2026-12-10T01:00").toISOString();
    const v = teamFitView(row({ sent_at: sent, updated_at: sent }), IST("2026-12-10T09:00"));
    expect(v).toMatchObject({ due: "Answer by 8 AM on 11 December", late: false });
  });

  it("a request the team asked Rahat to prepare comes back to the team at 9 AM on 11 December when the reading fails, and is due by 8 AM on 12 December, counted from then and not from when she sent it", () => {
    const answers = [{ side: "team", kind: "prepare", words: "Give him marks.see_published for 5-A.", at: IST("2026-12-10T07:00").toISOString() }];
    const v = teamFitView(row({ answers, updated_at: IST("2026-12-11T09:00").toISOString() }), IST("2026-12-11T10:00"));
    expect(v).toMatchObject({ stateWords: "With the team", due: "Answer by 8 AM on 12 December", late: false });
  });

  it("the team answers only a request with it, one it asked Rahat to prepare, or one it planned; nothing else shows a due time", () => {
    for (const state of FIT_STATES) {
      const v = teamFitView(row({ state }), IST("2026-12-09T15:00"));
      expect(v?.mayAnswer, state).toBe(state === "sent" || state === "to_prepare" || state === "planned");
      expect(v?.due === null, state).toBe(state !== "sent");
      expect(v?.stateWords, state).toBe(FIT_TEAM_COPY.states[state]);
    }
  });

  it("shows Rahat's reading: its words, the protective rule in the admin's own line, and its cards with where each stands", () => {
    const v = teamFitView(
      row({
        state: "ready",
        rahat_words: "You want Mr Amit Kumar to see 5-A's published marks.",
        cards: [
          { title: "Mr Amit Kumar sees 5-A's published marks", status: "waiting", outcome: null },
          { title: "Mr Amit Kumar sees 5-B's published marks", status: "approved", outcome: "failed" },
          { title: "An old card", status: "cancelled", outcome: null },
        ],
      }),
    );
    expect(v?.rahatWords).toBe("You want Mr Amit Kumar to see 5-A's published marks.");
    expect(v?.cards).toEqual(["Mr Amit Kumar sees 5-A's published marks (waiting)", "Mr Amit Kumar sees 5-B's published marks (failed)", "An old card (let go)"]);
    const refused = teamFitView(row({ state: "not_possible", not_possible: "unpublished_marks" }));
    expect(refused).toMatchObject({ rule: "unpublished_marks", ruleWords: FIT_WORDS.rules.unpublished_marks, mayAnswer: false });
  });

  it("the team's Ready answer reads as Ready in what was said, as the plan names it", () => {
    const v = teamFitView(row({ state: "to_prepare", answers: [{ side: "team", kind: "prepare", words: "Give him marks.see_published for 5-A.", at: IST("2026-12-10T07:00").toISOString() }] }));
    expect(v?.said.map((a) => a.kind)).toEqual(["Ready"]);
    expect(v?.stateWords).toBe("Rahat prepares it on the admin's next visit");
  });

  it("puts what waits for the team first, the soonest due first; then what the team still holds, newest first; then the rest, newest first", () => {
    const id = (n: number) => `00000000-0000-4000-8000-00000000000${n}`;
    const rows = [
      row({ id: id(1), sent_at: IST("2026-12-09T14:00").toISOString(), updated_at: IST("2026-12-09T14:00").toISOString() }),
      row({ id: id(2), sent_at: IST("2026-12-08T09:00").toISOString(), updated_at: IST("2026-12-08T09:00").toISOString() }),
      row({ id: id(3), state: "planned", updated_at: IST("2026-12-09T07:00").toISOString() }),
      row({ id: id(4), state: "to_prepare", updated_at: IST("2026-12-10T07:00").toISOString() }),
      row({ id: id(5), state: "done", updated_at: IST("2026-12-08T10:00").toISOString() }),
      row({ id: id(6), state: "withdrawn", updated_at: IST("2026-12-09T10:00").toISOString() }),
      row({ id: id(7), state: "not_a_state" }),
    ];
    const list = teamFitList(rows, IST("2026-12-10T09:00"));
    expect(list.open.map((r) => r.id)).toEqual([id(2), id(1), id(4), id(3)]);
    expect(list.rest.map((r) => r.id)).toEqual([id(6), id(5)]);
    expect(list.waiting).toBe(2);
    expect(teamFitList(null)).toEqual({ open: [], rest: [], waiting: 0 });
  });

  it(`shows at most ${REST_SHOWN} answered requests`, () => {
    const rows = Array.from({ length: REST_SHOWN + 5 }, (_, i) => row({ id: `00000000-0000-4000-8000-${String(i).padStart(12, "0")}`, state: "done" }));
    expect(teamFitList(rows).rest).toHaveLength(REST_SHOWN);
  });

  it("takes only the database's four answers", () => {
    expect(["question", "planned", "not_possible", "prepare"].map(teamAnswerOf)).toEqual(["question", "planned", "not_possible", "prepare"]);
    expect(teamAnswerOf("done")).toBeNull();
    expect(teamAnswerOf(undefined)).toBeNull();
  });
});
