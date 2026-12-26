// @vitest-environment happy-dom
// One row of the scheduled tasks view (rahat-scheduled.tsx), drawn and pressed: what it says of a task that waits for
// its rule, and that a task just stopped waits for nothing.

import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SCHEDULED_WORDS, type ShownTask } from "@/lib/agent/scheduled-view";
import { TaskRow } from "./rahat-scheduled";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: () => {} }), usePathname: () => "/dev-school/chats", useSearchParams: () => new URLSearchParams() }));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root;
let page: HTMLUListElement;

beforeEach(() => {
  page = document.createElement("ul");
  document.body.append(page);
  root = createRoot(page);
});

afterEach(() => {
  act(() => root.unmount());
  page.remove();
  vi.unstubAllGlobals();
});

const WAITS: ShownTask = {
  id: "dddddddd-0000-4000-8000-000000000001",
  title: "Late bus",
  words: "Do the late bus",
  when: "Every Friday at 3 pm",
  nextRun: null,
  lastRun: null,
  lastChatId: null,
  stoppedOn: null,
  skill: null,
  skillGone: false,
  skillWaits: true,
  oneDate: false,
};

const draw = (task: ShownTask) => act(() => root.render(createElement(TaskRow, { task, school: "dev-school", chatHref: (id: string) => `/dev-school/chats?chat=${id}` })));
const button = (words: string) => [...page.querySelectorAll("button")].find((b) => b.textContent === words)!;

describe("a scheduled task's row while its rule is out of School rules", () => {
  it("says that the task waits, and shows no next run beside it", () => {
    draw(WAITS);
    expect(page.textContent).toContain(SCHEDULED_WORDS.skillWaits);
    expect(page.textContent).not.toContain(SCHEDULED_WORDS.next);
    expect(page.textContent).not.toContain(SCHEDULED_WORDS.skillGone);
  });

  it("says of a task for one date that it runs only if the rule is back by then", () => {
    draw({ ...WAITS, when: "On Friday, 6 November 2026 at 3 pm", oneDate: true });
    expect(page.textContent).toContain(SCHEDULED_WORDS.skillWaitsOnce);
    expect(page.textContent).not.toContain(SCHEDULED_WORDS.skillWaits);
  });

  it("says only that the task is stopped once Mrs Sharma presses Stop", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ ok: true }), { status: 200 })));
    draw(WAITS);
    act(() => button(SCHEDULED_WORDS.stop).click());
    await act(async () => button(SCHEDULED_WORDS.stopIt).click());
    expect(page.textContent).toContain("Stopped on");
    expect(page.textContent).not.toContain(SCHEDULED_WORDS.skillWaits);
  });

  it("shows the next run of a task that waits for nothing", () => {
    draw({ ...WAITS, skillWaits: false, skill: "Late bus", nextRun: "Friday, 6 November 2026 at 3 pm" });
    expect(page.textContent).toContain(`${SCHEDULED_WORDS.next} Friday, 6 November 2026 at 3 pm`);
  });
});
