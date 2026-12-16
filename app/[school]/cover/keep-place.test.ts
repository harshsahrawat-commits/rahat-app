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
  it("moves to the next row's button once Mrs Sharma's Call off has gone with its row", () => {
    const p = page();
    const pressed = { isConnected: true };
    keepPlace({ ...p.base, pressed, places: () => [null, p.button("row 9's Call off"), p.button("row 7's Call off")] });
    p.run(3);
    expect(p.state.focused).toEqual([]);
    pressed.isConnected = false;
    p.run();
    expect(p.state.focused).toEqual(["row 9's Call off"]);
  });

  it("moves to the row before when the last row went, and to the voice's line when no row is left", () => {
    const p = page();
    keepPlace({ ...p.base, pressed: { isConnected: false }, places: () => [null, null, p.button("row 7's Call off")] });
    p.run();
    const q = page();
    keepPlace({ ...q.base, pressed: { isConnected: false }, places: () => [null, null, null] });
    q.run();
    expect([...p.state.focused, ...q.state.focused]).toEqual(["row 7's Call off", "the voice's line"]);
  });

  it("leaves the focus alone when she has already moved it somewhere else", () => {
    const p = page();
    p.state.active = { name: "the next row's Call off" };
    keepPlace({ ...p.base, pressed: { isConnected: false }, places: () => [p.button("row 9's Call off")] });
    p.run();
    expect(p.state.focused).toEqual([]);
  });

  it("waits through a slow redraw of four seconds, whatever the screen's frame rate, and stops after thirty", () => {
    const p = page();
    const pressed = { isConnected: true };
    keepPlace({ ...p.base, pressed, places: () => [p.button("row 9's Call off")] });
    p.run(250); // four seconds at 16 ms a frame
    pressed.isConnected = false;
    p.run();
    expect(p.state.focused).toEqual(["row 9's Call off"]);
    const q = page();
    keepPlace({ ...q.base, pressed: { isConnected: true }, places: () => [q.button("row 9's Call off")] });
    q.run();
    expect(q.state.frames).toHaveLength(0);
    expect(q.state.focused).toEqual([]);
  });

  it("moves on again when the row it chose goes on the next redraw, as Cancel absence's own row does", () => {
    const p = page();
    const own = { isConnected: true };
    keepPlace({ ...p.base, pressed: { isConnected: false }, places: () => [own.isConnected ? p.button("Cancel absence, Sunita's row") : null, p.button("Cancel absence, Tarun's row")] });
    p.run(2);
    own.isConnected = false;
    p.state.active = p.base.body; // the row went, and the browser dropped the focus
    p.run();
    expect(p.state.focused).toEqual(["Cancel absence, Sunita's row", "Cancel absence, Tarun's row"]);
  });

  it("stops watching once the person moves the focus herself", () => {
    const p = page();
    keepPlace({ ...p.base, pressed: { isConnected: false }, places: () => [p.button("row 9's Call off")] });
    p.run(2);
    p.state.active = { name: "the side menu" };
    p.run(2);
    expect(p.state.frames).toHaveLength(0);
  });
});

describe("the keyboard's place while Call off or Cancel absence asks to confirm", () => {
  const source = readFileSync(new URL("./CoverDay.tsx", import.meta.url), "utf8");

  it("puts the focus on Cancel when the question opens, and back on the button after Cancel, which waits while a save runs", () => {
    // Cancel, not the confirm, as ConfirmRemove does (admin/ui/buttons.tsx): a second Enter must not call a substitution off.
    expect(source.match(/<TextButton\s+type="button"\s+autoFocus\s+busy=\{action\.pending\}\s+onClick=\{\(\) => \{\s+setAsking\(false\);\s+setCameBack\(true\);/g)).toHaveLength(2);
    expect(source).not.toMatch(/<SecondaryButton\s+type="button"\s+autoFocus/);
    expect(source.match(/<TextButton\s+type="button"\s+autoFocus=\{cameBack\}/g)).toHaveLength(2);
    // Opening again forgets it, or the row would pull the focus back onto a button about to go.
    expect(source.match(/setAsking\(true\);\s+setCameBack\(false\);/g)).toHaveLength(2);
  });

  it("keeps the place only for the three actions whose button goes, not for the Leave pages", () => {
    const all = ["./CoverDay.tsx", "./MyAbsences.tsx"].map((f) => readFileSync(new URL(f, import.meta.url), "utf8")).join("\n");
    expect(all.match(/keepPlace: true/g)).toHaveLength(3);
  });
});
