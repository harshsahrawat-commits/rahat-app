import { describe, expect, it } from "vitest";
import { quietWarning } from "./quiet";

/** The line a sender sees after sending inside the school's quiet hours; the request is sent either way. */

const NIGHT = { from: "21:00", to: "06:00" };
const at = (iso: string) => new Date(`${iso}+05:30`);

describe("the sender's line in quiet hours", () => {
  it("says nothing outside the quiet hours, or with none", () => {
    expect(quietWarning(at("2026-11-09T15:00:00"), NIGHT, "Meera Iyer")).toBeNull();
    expect(quietWarning(at("2026-11-09T06:00:00"), NIGHT, "Meera Iyer")).toBeNull();
    expect(quietWarning(at("2026-11-09T23:00:00"), null, "Meera Iyer")).toBeNull();
  });

  it("in the evening, names the morning after", () => {
    expect(quietWarning(at("2026-11-09T21:30:00"), NIGHT, "Meera Iyer")).toBe(
      "It's after 9 pm, so Meera Iyer will most likely see this after 6 am tomorrow. It's sent.",
    );
  });

  it("after midnight, names this morning", () => {
    expect(quietWarning(at("2026-11-10T02:15:00"), NIGHT, "The office")).toBe(
      "It's before 6 am, so the office will most likely see this after 6 am. It's sent.",
    );
  });

  it("keeps the school's own hours", () => {
    expect(quietWarning(at("2026-11-09T20:10:00"), { from: "20:00", to: "07:30" }, "Ritu Sharma")).toBe(
      "It's after 8 pm, so Ritu Sharma will most likely see this after 7:30 am tomorrow. It's sent.",
    );
  });
});
