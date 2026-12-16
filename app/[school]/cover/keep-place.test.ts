// Checks the keyboard's place after a button leaves the page with its row (#861).
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { keepPlace } from "./keep-place";

function page(time = { ms: 0 }) {
  const body = { name: "body" };
  const state = { active: body as unknown, focused: [] as string[], frames: [] as (() => void)[] };
  const button = (name: string) => {
    const b = { focus: () => { state.focused.push(name); state.active = b; } };
    return b;
  };
  const run = (n = 100_000) => {
    for (let i = 0; i < n && state.frames.length > 0; i++) {
      time.ms += 16;
      state.frames.shift()!();
    }
  };
  const base = { line: () => button("the voice's line"), active: () => state.active, body, frame: (next: () => void) => { state.frames.push(next); }, now: () => time.ms };
  return { state, button, run, base };
}

describe("the keyboard's place after Call off, Cancel absence or I can come after all", () => {
  it("moves to the voice's line once Mrs Sharma's Call off has gone with its row", () => {
    const p = page();
    const pressed = { isConnected: true };
    keepPlace({ ...p.base, pressed });
    p.run(3);
    expect(p.state.focused).toEqual([]);
    pressed.isConnected = false;
    p.run();
    expect(p.state.focused).toEqual(["the voice's line"]);
  });

  it("leaves the focus alone when she has already moved it somewhere else", () => {
    const p = page();
    p.state.active = { name: "the next row's Call off" };
    keepPlace({ ...p.base, pressed: { isConnected: false } });
    p.run();
    expect(p.state.focused).toEqual([]);
  });

  it("does nothing for a press that did not come from the keyboard", () => {
    const p = page();
    keepPlace({ ...p.base, pressed: null });
    p.run();
    expect(p.state.frames).toHaveLength(0);
    expect(p.state.focused).toEqual([]);
  });

  it("waits through a slow redraw of four seconds, whatever the screen's frame rate, stops after thirty, and moves the focus once", () => {
    const p = page();
    const pressed = { isConnected: true };
    keepPlace({ ...p.base, pressed });
    p.run(250); // four seconds at 16 ms a frame
    pressed.isConnected = false;
    p.run();
    p.state.active = p.base.body; // she clicks on empty page later: left alone
    p.run();
    expect(p.state.focused).toEqual(["the voice's line"]);
    const q = page();
    keepPlace({ ...q.base, pressed: { isConnected: true } });
    q.run();
    expect(q.state.frames).toHaveLength(0);
    expect(q.state.focused).toEqual([]);
  });
});

describe("the keyboard's place while Call off or Cancel absence asks to confirm", () => {
  const source = readFileSync(new URL("./CoverDay.tsx", import.meta.url), "utf8");

  it("puts the focus on Cancel when the question opens, and back on the button after Cancel, which waits while a save runs", () => {
    // Cancel, not the confirm, as ConfirmRemove does (admin/ui/buttons.tsx): a second Enter must not call a substitution off.
    expect(source.match(/<TextButton\s+type="button"\s+autoFocus\s+aria-describedby=\{questionId\}\s+busy=\{action\.pending\}\s+onClick=\{\(\) => \{\s+setAsking\(false\);\s+setCameBack\(true\);/g)).toHaveLength(2);
    expect(source).not.toMatch(/<SecondaryButton\s+type="button"\s+autoFocus/);
    expect(source.match(/<TextButton\s+type="button"\s+autoFocus=\{cameBack\}/g)).toHaveLength(2);
    // Opening again forgets it, or the row would pull the focus back onto a button about to go.
    expect(source.match(/setAsking\(true\);\s+setCameBack\(false\);/g)).toHaveLength(2);
  });

  it("keeps the place only for the three actions whose button goes, not for the Leave pages", () => {
    const all = ["./CoverDay.tsx", "./MyAbsences.tsx"].map((f) => readFileSync(new URL(f, import.meta.url), "utf8")).join("\n");
    expect(all.match(/keepPlace: true/g)).toHaveLength(3);
  });

  it("reads the question with Cancel and the confirm, since the focus skips it", () => {
    expect(source.match(/<span id=\{questionId\}/g)).toHaveLength(2);
    expect(source.match(/aria-describedby=\{questionId\}/g)).toHaveLength(4);
  });

  it("puts the home page's voice line above the absences, so the next Tab reaches those left", () => {
    const home = readFileSync(new URL("../page.tsx", import.meta.url), "utf8");
    expect(home.indexOf('<VoiceLine className="mt-3" />')).toBeLessThan(home.indexOf("<MyAbsences"));
  });
});
