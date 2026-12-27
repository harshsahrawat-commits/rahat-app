// @vitest-environment happy-dom
// Which names a note beside a mark is heard with (docs/voice.md, the note beside a mark). A name the speech service
// wrote that belongs to another child of the class is left as it is, so the note knows the whole class: the children
// left off the sheet too, whose marks someone else enters (#1672). Without Sweta Rao, "Sweta helped her" in Mrs
// Sharma's note would become Shweta.

import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { speak } = vi.hoisted(() => ({ speak: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }) }));
vi.mock("@/app/actions/marks", () => ({ deleteTest: vi.fn(), releaseTest: vi.fn(), saveMark: vi.fn(), saveMarkNote: vi.fn() }));
vi.mock("./SpeakMarks", () => ({ default: () => null }));
vi.mock("@/components/speech/SpeakIntoBox", async (real) => ({
  ...(await real<typeof import("@/components/speech/SpeakIntoBox")>()),
  default: () => null,
  useSpeakIntoBox: speak,
}));

import TestSheet from "./TestSheet";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root;
let page: HTMLDivElement;

beforeEach(() => {
  page = document.createElement("div");
  document.body.append(page);
  root = createRoot(page);
  speak.mockReturnValue({ stillHearing: () => false });
});

afterEach(() => {
  act(() => root.unmount());
  page.remove();
  vi.resetAllMocks();
});

describe("the names a note beside a mark is heard with", () => {
  it("are the whole class's: Shweta Mehta's, whose note it is, and Sweta Rao's, whose marks someone else enters", () => {
    act(() =>
      root.render(
        createElement(TestSheet, {
          slug: "sunrise", schoolId: "s1", voiceOn: true, asksNames: false, testId: "t1", maxMarks: 20, state: "working", mine: true, sharedBefore: false,
          everPublished: false, testName: "Unit Test 2", afterDelete: "/sunrise/marks",
          rows: [{ studentId: "shweta", name: "Shweta Mehta", rollNo: "1", mark: { kind: "marks", value: 14 }, note: null, blank: false }],
          elsewhere: 1,
          leftOut: [{ studentId: "sweta", name: "Sweta Rao", rollNo: "2" }],
        }),
      ),
    );
    act(() => [...page.querySelectorAll("button")].find((b) => b.textContent === "Add note")!.click());
    expect(speak.mock.lastCall![0]).toMatchObject({ names: ["Shweta Mehta"], known: ["Shweta Mehta", "Sweta Rao"] });
  });
});
