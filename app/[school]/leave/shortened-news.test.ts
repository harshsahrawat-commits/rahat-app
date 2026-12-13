import { describe, expect, it } from "vitest";
import { shortenedNews, type ShortenedRow } from "./shortened-news";

// Mrs Sharma's maternity leave was to run until 31 March; she brought its last day forward to Friday 12 February.
const row = (over: Partial<ShortenedRow> = {}): ShortenedRow => ({
  absenceId: "a1",
  staffId: "sharma",
  name: "Mrs Sharma",
  endsOn: "2027-02-12",
  endsOnWas: "2027-03-31",
  shortenedAt: "2027-01-20T10:00:00+05:30",
  byName: null,
  ...over,
});

describe("a leave's last day brought forward, for whoever arranges her substitutions", () => {
  it("says her new last day of leave, the day it was to run until, and that later substitutions are called off", () => {
    expect(shortenedNews("dps", [row()])).toEqual([
      {
        key: "leave-shortened:a1:2027-02-12",
        // Never "back on Saturday 13 February": the school may be closed the day after her last day.
        what: "Mrs Sharma's leave now ends early, on Friday 12 February",
        detail: "It was to run until Wednesday 31 March · substitutions after its new last day are called off",
        arrivedAt: "2027-01-20T10:00:00+05:30",
        href: "/dps/cover",
        action: "Open Substitution",
      },
    ]);
  });

  it("names whoever changed it when it was not she, and is news again when the day changes again", () => {
    const again = shortenedNews("dps", [row({ endsOn: "2027-02-05", byName: "Mr Verma" })])[0]!;
    expect(again.key).toBe("leave-shortened:a1:2027-02-05");
    expect(again.detail).toBe("It was to run until Wednesday 31 March · substitutions after its new last day are called off · changed by Mr Verma");
  });

  it("is not said twice to someone who also approves her leave, when she changed it herself", () => {
    // The principal of a school with no Substitution in Charge approves her leave and arranges every Section.
    const hers = { staffId: "sharma", backOn: "2027-02-13", endedBy: "sharma" };
    expect(shortenedNews("dps", [row()], [hers])).toEqual([]);
    // Another approver changed it: the leave news says nothing to this one, so this line stays.
    expect(shortenedNews("dps", [row({ byName: "Mr Verma" })], [{ ...hers, endedBy: "verma" }])).toHaveLength(1);
    // And a later change to another day is its own news.
    expect(shortenedNews("dps", [row({ endsOn: "2027-02-05" })], [hers])).toHaveLength(1);
  });
});
