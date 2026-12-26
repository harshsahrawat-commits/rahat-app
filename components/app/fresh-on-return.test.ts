// @vitest-environment happy-dom
//
// Kavita (marshal of Bus 4) opens her phone at 6:30 in the morning on the list
// it kept open since yesterday (FreshOnReturn). Drawn here with the clock and
// the signal in the test's hands, and the page's own read held back until the
// test lets it arrive (#1886's review).

import { act, createElement, use, useState, type ReactElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { YOUR_BUS_WORDS as words } from "@/lib/transport/your-bus-words";

const { refresh } = vi.hoisted(() => ({ refresh: vi.fn() }));
const router = vi.hoisted(() => ({ refresh: () => {} }));
vi.mock("next/navigation", () => ({ useRouter: () => router }));
vi.mock("@/app/[school]/admin/ui/useRedrawNudge", () => ({ useRedrawNudge: () => {} }));

import FreshOnReturn from "./FreshOnReturn";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const MONDAY = "2026-12-21";
const TUESDAY = "2026-12-22";
const at = (day: string, clock: string) => vi.setSystemTime(new Date(`${day}T${clock}:00+05:30`));

let root: Root;
let page: HTMLElement;
let signal: ReturnType<typeof vi.fn>;
/** The list of this day arrives. */
let arrives: (day: string) => Promise<void>;

/** The page as the server drew it on Monday. Read again, it stays as it is until the new list arrives, as in Next.js. */
function Page(): ReactElement {
  const [read, setRead] = useState<Promise<string> | null>(null);
  router.refresh = () => {
    refresh();
    setRead(
      new Promise((resolve) => {
        arrives = (day) => act(async () => resolve(day));
      }),
    );
  };
  const day = read === null ? MONDAY : use(read);
  return createElement(FreshOnReturn, { day, old: words.old(day) });
}

beforeEach(async () => {
  vi.clearAllMocks();
  vi.useFakeTimers({ toFake: ["Date", "setTimeout", "clearTimeout"] });
  at(MONDAY, "14:00");
  signal = vi.fn(async () => ({ ok: true }));
  vi.stubGlobal("fetch", signal);
  page = document.body.appendChild(document.createElement("div"));
  root = createRoot(page);
  await act(async () => root.render(createElement(Page)));
});
afterEach(async () => {
  await act(async () => root.unmount());
  page.remove();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

const comesBack = () => act(async () => void document.dispatchEvent(new Event("visibilitychange")));
const wait = (seconds: number) => act(async () => void (await vi.advanceTimersByTimeAsync(seconds * 1000)));
const said = () => page.querySelector('[role="alert"]')!.textContent;

describe("the list Kavita's phone kept open", () => {
  it("from yesterday says so at once, before the signal has answered, is read again, and says nothing more once today's is here", async () => {
    let answer!: (a: unknown) => void;
    signal.mockReturnValue(new Promise((resolve) => (answer = resolve)));
    expect(said()).toBe("");
    at(TUESDAY, "06:30");
    await comesBack();
    expect(said()).toBe("This is the list for Monday, 21 December 2026, not today's. Getting today's list…");
    expect(refresh).not.toHaveBeenCalled();
    await act(async () => answer({ ok: true }));
    expect(refresh).toHaveBeenCalledOnce();
    expect(said()).toBe(words.old(MONDAY));
    await arrives(TUESDAY);
    expect(said()).toBe("");
  });

  it("with no signal stays in her hand: nothing is read again, the line stays, and the phone tries by itself until the signal is back", async () => {
    signal.mockRejectedValue(new Error("no signal"));
    at(TUESDAY, "06:30");
    await comesBack();
    await wait(14);
    expect(signal).toHaveBeenCalledTimes(1);
    await wait(2);
    expect(signal).toHaveBeenCalledTimes(2);
    expect(refresh).not.toHaveBeenCalled();
    expect(said()).toBe(words.old(MONDAY));
    signal.mockResolvedValue({ ok: true });
    await wait(15);
    expect(refresh).toHaveBeenCalledOnce();
  });

  it("from this morning is read again when she comes back after a while, with no word about the day, and not for a glance away", async () => {
    await comesBack();
    expect(signal).not.toHaveBeenCalled();
    at(MONDAY, "15:00");
    await comesBack();
    expect(refresh).toHaveBeenCalledOnce();
    expect(said()).toBe("");
  });
});
