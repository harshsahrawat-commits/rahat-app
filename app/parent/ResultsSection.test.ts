// The session choice on a child's results (parent side). Its label sits beside
// the choice, joined to it by id, so the label's own name is the one word
// "Session" (Harsh's rule of 8 December 2026) and a press on it still opens the
// choice. Read from the source, because vitest in this repository has no DOM.

import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { PARENT_COPY } from "./copy";

const src = readFileSync(new URL("./ResultsSection.tsx", import.meta.url), "utf8");

describe("the session choice on a child's results", () => {
  it("is labelled Session, joined to its choice by id, with Every session among the sessions", () => {
    expect(PARENT_COPY.results.session).toBe("Session");
    expect(PARENT_COPY.results.everySession).toBe("Every session");
    expect(src).toMatch(/<label htmlFor=\{sessionId\}>\{COPY\.session\}<\/label>\s*<select\s+id=\{sessionId\}/);
  });
});
