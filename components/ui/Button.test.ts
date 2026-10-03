// The shared Button's busy state (issue #121) and outlined style (issue #120).
// The press guard is run for real (busy.ts); the attributes and styles are
// read from the source, because vitest here cannot load a .tsx file (see
// app/sign-up/page.test.ts).

import { describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { guardBusy } from "./busy";

const here = path.dirname(fileURLToPath(import.meta.url));
const read = (file: string) =>
  readFileSync(path.join(here, file), "utf8").replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/[^\n]*/g, "");

describe("guardBusy", () => {
  it("passes a press on while the button is idle", () => {
    const onClick = vi.fn();
    const event = { preventDefault: vi.fn() };
    guardBusy(false, onClick)(event);
    expect(onClick).toHaveBeenCalledWith(event);
    expect(event.preventDefault).not.toHaveBeenCalled();
  });

  it("ignores a press while busy, and stops a submit button sending its form again", () => {
    const onClick = vi.fn();
    const event = { preventDefault: vi.fn() };
    guardBusy(true, onClick)(event);
    expect(onClick).not.toHaveBeenCalled();
    expect(event.preventDefault).toHaveBeenCalledOnce();
  });

  it("copes with a button that has no press handler of its own", () => {
    expect(() => guardBusy(false, undefined)({ preventDefault: () => {} })).not.toThrow();
  });
});

describe("Button", () => {
  const button = read("Button.tsx");

  it("while busy is aria-disabled, never disabled, so it keeps the keyboard's focus", () => {
    expect(button).toMatch(/aria-disabled=\{busy \|\| undefined\}/);
    expect(button).toMatch(/onClick=\{guardBusy\(busy, onClick\)\}/);
    expect(button).toMatch(/aria-disabled:opacity-70/);
    expect(button).not.toMatch(/(?<![-\w])disabled=\{busy/);
  });

  it("is filled by default, and outlined with an edge you can see when secondary", () => {
    expect(button).toMatch(/primary: "bg-primary text-on-primary/);
    expect(button).toMatch(/secondary: "bg-bg text-text border border-muted\/75/);
    expect(button).toMatch(/variant = "primary"/);
  });
});

describe("Input", () => {
  const input = read("Input.tsx");

  it("has the darker edge and the page colour as its fill (issue #120)", () => {
    expect(input).toMatch(/invalid \? "border-primary" : "border-muted\/75"/);
    expect(input).toMatch(/className=\{`w-full bg-bg /);
    expect(input).not.toMatch(/\bborder-border\b|\bbg-surface\b/);
  });
});
