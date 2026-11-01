import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { inBell, standing, whenWords } from "./items";
import { PROMISE_ITEM_COPY, promiseItem, type OpenPromise } from "./promise-items";

// A Tuesday.
const TODAY = "2026-11-10";

function promise(over: Partial<OpenPromise> = {}): OpenPromise {
  return { id: "p1", body: "Send the PTM slips", due_on: "2026-11-13", noted_at: "2026-11-05T10:00:00Z", ...over };
}

describe("a person's own promise in Waiting for you", () => {
  it("is a job with the promise's words, its date and a Done button that marks the promise done", () => {
    const item = promiseItem("dev-school", promise());
    expect(item.key).toBe("promise:p1");
    expect(item.what).toBe("Send the PTM slips");
    expect(item.detail).toBe(PROMISE_ITEM_COPY.detail);
    expect(item.dueOn).toBe("2026-11-13");
    expect(item.action).toBe("Done");
    expect(item.promise).toBe("p1");
    expect(item.clears).toBeUndefined();
    expect(item.urgent).toBe(false);
  });

  it("opens My memory at the person's promises", () => {
    expect(promiseItem("dev-school", promise()).href).toBe("/dev-school/memory#promises");
  });

  it("counts the day it was written in India, not in UTC", () => {
    // 20:00 UTC on 4 November is 01:30 on 5 November in India.
    expect(promiseItem("dev-school", promise({ noted_at: "2026-11-04T20:00:00Z" })).arrivedOn).toBe("2026-11-05");
  });

  it("shows the first line only, cut at 120 characters", () => {
    expect(promiseItem("dev-school", promise({ body: "Call Priya's mother\nShe asked about the trip" })).what).toBe("Call Priya's mother");
    const long = "a".repeat(200);
    const what = promiseItem("dev-school", promise({ body: long })).what;
    expect(what).toHaveLength(120);
    expect(what.endsWith("…")).toBe(true);
  });

  it("enters the bell two days before its date and reads Overdue after it", () => {
    const item = promiseItem("dev-school", promise({ due_on: "2026-11-13" }));
    expect(inBell(item, "2026-11-10")).toBe(false);
    expect(standing(item, "2026-11-10")).toBe("later");
    expect(inBell(item, "2026-11-11")).toBe(true);
    expect(whenWords(item, "2026-11-11")).toBe("Due in 2 days");
    expect(whenWords(item, "2026-11-14")).toMatch(/^Overdue: due /);
    expect(inBell(item, "2026-11-14")).toBe(true);
  });

  it("says when Rahat picked it up from the person's note, and carries Not a promise; the person's own does not", () => {
    const rahats = promiseItem("dev-school", promise({ source: "rahat" }));
    expect(rahats.detail).toBe("Rahat picked this up from your note");
    expect(rahats.promiseByRahat).toBe(true);
    expect(rahats.action).toBe("Done");
    const own = promiseItem("dev-school", promise({ source: "page" }));
    expect(own.detail).toBe(PROMISE_ITEM_COPY.detail);
    expect(own.promiseByRahat).toBeUndefined();
  });

  it("is never something a person sent, so it says nothing about when it arrived", () => {
    const item = promiseItem("dev-school", promise());
    expect(item.arrived).toBeNull();
    expect(whenWords(item, TODAY)).toBe("Due 13 Nov 2026");
  });
});

// Which pages hand a promise its Done button is a property of their source,
// scanned here because vitest in this repository has no DOM
// (components/app/side-menu.test.ts does the same). A card for a promise has
// no link of its own, so a page that drew one without the button would leave
// the person a card they cannot act on.
describe("every staff list that draws Waiting for you gives a promise its Done, and Rahat's its Not a promise", () => {
  const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "../..");
  const source = (file: string) =>
    readFileSync(path.join(root, file), "utf8")
      .replace(/\/\*[\s\S]*?\*\//g, "")
      .replace(/\/\/[^\n]*/g, "");

  it.each(["app/[school]/page.tsx", "app/[school]/admin/page.tsx"])("%s", (file) => {
    expect(source(file)).toMatch(
      /clear=\{\s*item\.promise \? \(\s*<PromiseDoneButton school=\{school\} entryId=\{item\.promise\} what=\{item\.what\} byRahat=\{item\.promiseByRahat\}/,
    );
  });

  it("the bell's panel", () => {
    expect(source("components/app/Bell.tsx")).toMatch(
      /item\.promise \? \(\s*<PromiseDoneButton school=\{school\} entryId=\{item\.promise\} what=\{item\.what\} byRahat=\{item\.promiseByRahat\}/,
    );
  });
});
