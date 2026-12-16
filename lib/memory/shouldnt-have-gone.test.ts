import { describe, expect, it } from "vitest";
import { mayMarkFromAnswer, showsShouldntHaveGone } from "./shouldnt-have-gone";

// Harsh, 16 December 2026 (answer a): only the child's Class teacher and the
// admin may press "Shouldn't have gone"; everyone else sees the line with no
// button. Who may is the database's answer (may_mark_telling_wrong()).

const SENT_BY_RAHAT = { byRahat: true, wrongAt: null };

describe("Who sees \"Shouldn't have gone\" under what Rahat told Aarav's family", () => {
  it("Mrs Sharma, Aarav's Class teacher, sees it under a line Rahat sent on its own", () => {
    expect(showsShouldntHaveGone(SENT_BY_RAHAT, true)).toBe(true);
  });

  it("Sunita, who teaches Aarav Hindi and reads the line, sees no button", () => {
    expect(showsShouldntHaveGone(SENT_BY_RAHAT, false)).toBe(false);
  });

  it("nobody sees it under a line a teacher sent herself, or one already marked", () => {
    expect(showsShouldntHaveGone({ byRahat: false, wrongAt: null }, true)).toBe(false);
    expect(showsShouldntHaveGone({ byRahat: true, wrongAt: "2026-12-16T07:00:00Z" }, true)).toBe(false);
    expect(showsShouldntHaveGone(undefined, true)).toBe(false);
  });

  it("only the database's plain yes lets the button show", () => {
    expect(mayMarkFromAnswer(true)).toBe(true);
    for (const answer of [false, null, undefined, "true", 1]) expect(mayMarkFromAnswer(answer)).toBe(false);
  });
});
