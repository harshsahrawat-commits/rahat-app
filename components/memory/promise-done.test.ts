// Checks the two buttons on a promise Rahat picked up sit in one order on every screen (#488).
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { PROMISE_ITEM_COPY } from "@/lib/waiting/promise-items";
import { MY_MEMORY_COPY } from "./copy";

describe("the buttons on a promise Rahat picked up", () => {
  it("show Not promised before Done on My memory, as the home page and the bell do", () => {
    const memory = readFileSync(new URL("./PromiseDone.tsx", import.meta.url), "utf8");
    const home = readFileSync(new URL("../app/PromiseDoneButton.tsx", import.meta.url), "utf8");
    expect(memory.indexOf("COPY.notAPromise}")).toBeGreaterThan(-1);
    expect(memory.indexOf("COPY.notAPromise}")).toBeLessThan(memory.indexOf("COPY.done}"));
    expect(home.indexOf("PROMISE_ITEM_COPY.notAPromise}")).toBeLessThan(home.indexOf("{done}"));
  });

  // Harsh's rule of 8 December 2026: a button is one or two words, and a screen reader hears the same words first.
  it("read Not promised on My memory, the home page and the bell alike, and a screen reader hears that first, then the promise", () => {
    expect(MY_MEMORY_COPY.notAPromise).toBe("Not promised");
    expect(PROMISE_ITEM_COPY.notAPromise).toBe(MY_MEMORY_COPY.notAPromise);
    expect(MY_MEMORY_COPY.notAPromiseLabel("Send the PTM slips")).toBe("Not promised: Send the PTM slips");
    expect(PROMISE_ITEM_COPY.notAPromiseLabel("Send the PTM slips")).toBe("Not promised: Send the PTM slips");
  });
});
