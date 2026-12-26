import { describe, expect, it } from "vitest";
import { DEFAULT_TERMS } from "@/lib/terms";
import { boardCopy } from "./copy";

// What the page says of the days Rahat asks for the board (the plan's checks 1
// and 5). The days themselves are the database's (board_form_window(),
// 20261225040000); here they only become words.

const copy = boardCopy(DEFAULT_TERMS);
const days = { from: "2027-09-01", until: "2027-10-31", over: false };

describe("the line that says when Rahat asks families for the board", () => {
  it("before 1 September 2027 says the day it will ask", () => {
    expect(copy.asks(days, "2027-08-31")).toBe("Rahat asks these families to check the details on 1 September 2027. A family that confirmed them in the 30 days before is not asked.");
  });

  it("from 1 September to 31 October 2027 says from when it asks, never that a family was asked: a school that began on Rahat on 20 September has asked nobody yet", () => {
    const line = "Rahat asks these families to check the details from 1 September 2027, and until 31 October 2027 a child who joins is asked too. A family that confirmed them in the 30 days before is not asked.";
    expect(copy.asks(days, "2027-09-01")).toBe(line);
    expect(copy.asks(days, "2027-09-20")).toBe(line);
    expect(copy.asks(days, "2027-10-31")).toBe(line);
  });

  it("on 10 January 2028, with this session's days over, promises Class 12 nothing: the next ask is for whoever is in these Classes then", () => {
    expect(copy.asks({ from: "2028-09-01", until: "2028-10-31", over: true }, "2028-01-10")).toBe("Rahat next asks families to check the details on 1 September 2028, for the children in Classes 9 to 12 then.");
  });

  it("says the school's own word for a Class", () => {
    const grades = boardCopy({ ...DEFAULT_TERMS, Classes: "Grades" });
    expect(grades.intro).toContain("Grades 9 to 12");
    expect(grades.asks({ from: "2028-09-01", until: "2028-10-31", over: true }, "2028-01-10")).toContain("in Grades 9 to 12 then");
  });
});

describe("the note Mrs Iyer (office; admits children) writes when she asks Rohan's family", () => {
  it("is said to be where Meera (parent; mother of Rohan) finds it: beside the detail on Rohan's page, not in her Waiting for you", () => {
    expect(copy.fix.noteHint).toBe("The family sees this beside the detail on their child's page.");
  });
});
