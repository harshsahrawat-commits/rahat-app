import { describe, expect, it } from "vitest";
import { arrivalFrom, signInArrival } from "./parent-sign-in-arrival";

describe("what accepting tells the application's page about the sign-in", () => {
  it("says a sign-in made or kept, a welcome email that didn't go, or a sign-in not given", () => {
    expect(signInArrival({ ok: true, kind: "created", emailed: true })).toBe("created");
    expect(signInArrival({ ok: true, kind: "existing", emailed: true })).toBe("existing");
    expect(signInArrival({ ok: true, kind: "created", emailed: false })).toBe("not-emailed");
    expect(signInArrival({ ok: false })).toBe("failed");
  });

  it("reads back only its own words", () => {
    for (const word of ["created", "existing", "not-emailed", "failed"]) expect(arrivalFrom(word)).toBe(word);
    for (const other of [undefined, "", "yes", ["created"]]) expect(arrivalFrom(other as never)).toBeNull();
  });
});
