// Checks the two buttons on a promise Rahat picked up sit in one order on every screen (#488).
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

describe("the buttons on a promise Rahat picked up", () => {
  it("show Not a promise before Done on My memory, as the home page and the bell do", () => {
    const memory = readFileSync(new URL("./PromiseDone.tsx", import.meta.url), "utf8");
    const home = readFileSync(new URL("../app/PromiseDoneButton.tsx", import.meta.url), "utf8");
    expect(memory.indexOf("COPY.notAPromise}")).toBeGreaterThan(-1);
    expect(memory.indexOf("COPY.notAPromise}")).toBeLessThan(memory.indexOf("COPY.done}"));
    expect(home.indexOf("PROMISE_ITEM_COPY.notAPromise}")).toBeLessThan(home.indexOf("{done}"));
  });
});
