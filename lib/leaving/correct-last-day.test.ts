import { describe, expect, it } from "vitest";
import { alreadyDone, changeLines, correctionLine, familySees, type LastDayChange } from "./correct-last-day";
import type { PackageRow } from "./transfer-package";

// The words of "Correct" beside a child's last day (#1871): what moves with
// the day, what could not come back, what was already printed or sent with
// the old day, and the line each correction leaves on the page. Which rows
// move is the database's (correct_last_day(), 20261226210000).

const none: LastDayChange = { changes: [], missing: [] };

describe("what a corrected last day changes, before Save", () => {
  it("Meera's last day goes from the 10th to the 20th: everything that moves together is one line, and what was to begin in between comes back", () => {
    const [was, now] = ["2027-01-10", "2027-01-20"];
    expect(
      changeLines({
        ...none,
        changes: [
          { item: "place", name: "3-B", was, now },
          { item: "group", name: "Hindi", was, now },
          { item: "group", name: "Art", was: null, now },
          { item: "student_group", name: "Nilgiri", was, now },
          { item: "student_group", name: "Football", was, now },
          { item: "post", name: "Football", was, now },
          { item: "bus", name: "to_home", was, now },
          { item: "bus", name: "to_school", was, now },
        ],
      }),
    ).toEqual([
      {
        what: "Their place in 3-B, Hindi, Football, Nilgiri, their post in Football, the bus to school and the bus home",
        then: "Until Wednesday, 20 January 2027, not Sunday, 10 January 2027.",
      },
      { what: "Art", then: "Comes back, until Wednesday, 20 January 2027." },
    ]);
  });

  it("an earlier day: what was to begin after it is taken out, and what had no end gets one", () => {
    expect(
      changeLines({
        ...none,
        changes: [
          { item: "group", name: "English", was: "infinity", now: "2027-01-05" },
          { item: "student_group", name: "Carrom", was: "2027-01-10", now: null },
        ],
      }),
    ).toEqual([
      { what: "English", then: "Until Tuesday, 5 January 2027." },
      { what: "Carrom", then: "Taken out: it was to begin after the new last day." },
    ]);
  });

  it("names what can't come back, each once, together where the why is the same, with what to do about it", () => {
    expect(
      changeLines({
        ...none,
        missing: [
          { item: "bus", name: "to_home", on: null, why: "full" },
          { item: "bus", name: "to_school", on: null, why: "full" },
          { item: "bus", name: "to_school", on: null, why: "full" },
          { item: "group", name: "Chess", on: null, why: "closed" },
          { item: "group", name: "Hindi", on: null, why: "changed" },
          { item: "student_group", name: "Art", on: null, why: "closed" },
          { item: "move", name: "3-C", on: "2027-01-15", why: "called_off" },
        ],
      }),
    ).toEqual([
      { what: "Chess and Art", then: "Not given back: closed since." },
      { what: "Hindi", then: "Not given back: their groups were changed since." },
      { what: "The bus to school and the bus home", then: "Not given back: no seat is free now. Ask Transport to place them again." },
      { what: "The move to 3-C on 15 January 2027", then: "Stays called off. Plan it again if it is still to happen." },
    ]);
    expect(changeLines({ ...none, missing: [{ item: "bus", name: "to_home", on: null, why: "gone" }] })).toEqual([
      { what: "The bus home", then: "Not given back: the bus no longer stops there. Ask Transport to place them again." },
    ]);
  });

  it("says until when the family sees her after the new day, or that their days are over", () => {
    expect(familySees("Meera", "2027-01-20", 90, "2027-01-12")).toBe("Meera's family sees Meera on Rahat until Tuesday, 20 April 2027. Any fees owed follow the new day too.");
    expect(familySees("Meera", "2026-09-01", 90, "2027-01-12")).toBe("The family's days on Rahat ended on Monday, 30 November 2026. Any fees owed follow the new day too.");
  });
});

describe("what was already done with the old day", () => {
  const row = (part: string, number: string | null, ready = true, applies = true): PackageRow => ({
    part, applies, ready, issue_id: null, number, issued_on: number ? "2027-01-12" : null, last_day: "2027-01-10", recorded: true,
  });

  it("names each printed paper that says the last day, the UDISE+ mark and each time the papers were emailed; report cards carry no last day", () => {
    expect(
      alreadyDone({
        rows: [row("transfer_certificate", "SS/C/12"), row("report_cards", null), row("progress_record", "SS/P/3"), row("cover_page", "SS/P/4", true, false)],
        characters: [],
        udise: { on: "2027-01-13" },
        sends: [{ toEmail: "office@newschool.in", sentAt: "2027-01-13T20:00:00Z" }],
        signings: [],
      }),
    ).toEqual({
      lines: [
        "Transfer certificate SS/C/12 of 12 January 2027",
        "Progress record for this session SS/P/3 of 12 January 2027",
        "Marked in UDISE+ on 13 January 2027",
        "Papers emailed to office@newschool.in on 14 January 2027",
      ],
      certificate: true,
      signing: false,
    });
  });

  it("names a printed character certificate too, though it is given separately and is no part of the package (audit F-097): it says from when to when the child studied here (#749)", () => {
    expect(
      alreadyDone({
        rows: [row("transfer_certificate", "SS/C/12"), row("cover_page", "SS/P/4")],
        characters: [{ title: "Character certificate", number: "SS/C/13", issuedOn: "2027-01-13" }],
        udise: null,
        sends: [],
        signings: [],
      }),
    ).toEqual({
      lines: ["Transfer certificate SS/C/12 of 12 January 2027", "Character certificate SS/C/13 of 13 January 2027", "Cover page SS/P/4 of 12 January 2027"],
      certificate: true,
      signing: false,
    });
  });

  it("names a transfer certificate still being signed: its words were fixed when it was sent, so it would be issued with the old day", () => {
    expect(alreadyDone({ rows: [row("transfer_certificate", null, false)], characters: [], udise: null, sends: [], signings: [{ title: "Transfer certificate", sentAt: "2027-01-11T20:00:00Z" }] })).toEqual({
      lines: ["Transfer certificate, being signed since 12 January 2027"],
      certificate: false,
      signing: true,
    });
  });

  it("says a certificate can be printed again only when one was printed", () => {
    expect(alreadyDone({ rows: [row("transfer_certificate", null, false), row("progress_record", "SS/P/3")], characters: [], udise: { on: "2027-01-13" }, sends: [], signings: [] }).certificate).toBe(false);
    expect(alreadyDone({ rows: [], characters: [{ title: "Character certificate", number: "SS/C/13", issuedOn: "2027-01-13" }], udise: null, sends: [], signings: [] }).certificate).toBe(true);
  });

  it("is empty when nothing was printed, marked or sent", () => {
    expect(alreadyDone({ rows: [row("transfer_certificate", null, false)], characters: [], udise: "waiting", sends: [], signings: [] })).toEqual({ lines: [], certificate: false, signing: false });
    expect(alreadyDone({ rows: [], characters: [], udise: null, sends: [], signings: [] })).toEqual({ lines: [], certificate: false, signing: false });
  });
});

describe("the line a correction leaves on the page", () => {
  it("says both days, who changed it, when and why", () => {
    expect(correctionLine({ was: "2027-01-10", lastDay: "2027-01-20", why: "The family's letter says the 20th", byName: "Mr Das", on: "2027-01-12" })).toBe(
      "Changed from 10 January 2027 to 20 January 2027 by Mr Das on 12 January 2027: The family's letter says the 20th",
    );
    expect(correctionLine({ was: "2027-01-10", lastDay: "2027-01-20", why: "Typed wrong", byName: null, on: "2027-01-12" })).toBe("Changed from 10 January 2027 to 20 January 2027 on 12 January 2027: Typed wrong");
  });
});
