// Checks the keyboard's place after a button leaves the page with its row (#861).
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { keepPlace } from "./keep-place";

function page() {
  const body = { name: "body" };
  const state = { active: body as unknown, focused: 0, frames: [] as (() => void)[] };
  const line = { focus: () => { state.focused += 1; state.active = line; } };
  const run = (n = 1000) => { for (let i = 0; i < n && state.frames.length > 0; i++) state.frames.shift()!(); };
  return { body, state, line, run, frame: (next: () => void) => { state.frames.push(next); } };
}

describe("the keyboard's place after Call off, Back after all or I can come after all", () => {
  it("moves to the voice's line once Mrs Sharma's Call off button has gone with its row", () => {
    const p = page();
    const pressed = { isConnected: true };
    keepPlace({ pressed, line: () => p.line, active: () => p.state.active, body: p.body, frame: p.frame });
    p.run(3);
    expect(p.state.focused).toBe(0);
    pressed.isConnected = false;
    p.run();
    expect(p.state.focused).toBe(1);
  });

  it("leaves the focus alone when she has already moved it somewhere else", () => {
    const p = page();
    const pressed = { isConnected: false };
    p.state.active = { name: "the next row's Call off" };
    keepPlace({ pressed, line: () => p.line, active: () => p.state.active, body: p.body, frame: p.frame });
    p.run();
    expect(p.state.focused).toBe(0);
  });

  it("stops waiting when the row stays, as after a refusal", () => {
    const p = page();
    keepPlace({ pressed: { isConnected: true }, line: () => p.line, active: () => p.state.active, body: p.body, frame: p.frame, limit: 5 });
    p.run();
    expect(p.state.frames).toHaveLength(0);
    expect(p.state.focused).toBe(0);
  });
});

describe("the keyboard's place while Call off or Cancel absence asks to confirm", () => {
  const source = readFileSync(new URL("./CoverDay.tsx", import.meta.url), "utf8");

  it("puts the focus on Mark back or the confirm when the question opens, and back on the button after Cancel", () => {
    for (const run of ["cancelCover", "withdrawAbsence"]) {
      expect(source).toMatch(new RegExp(`<SecondaryButton\\s+type="button"\\s+autoFocus\\s+busy=\\{action\\.pending\\}\\s+onClick=\\{\\(\\) => action\\.run\\(\\(\\) => ${run}\\(`));
    }
    expect(source.match(/<TextButton\s+type="button"\s+autoFocus=\{cameBack\}/g)).toHaveLength(2);
    expect(source.match(/setAsking\(false\);\s+setCameBack\(true\);/g)).toHaveLength(2);
    // Opening again forgets it, or the row would pull the focus back onto a button about to go after Mark back.
    expect(source.match(/setAsking\(true\);\s+setCameBack\(false\);/g)).toHaveLength(2);
  });
});
