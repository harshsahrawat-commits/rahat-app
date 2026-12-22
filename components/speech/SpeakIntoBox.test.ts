// The line under Speak that tells the teacher which names Rahat wrote as the
// school writes them (#1586): a remark goes to parents, so a name Rahat changed
// is never changed out of sight. Rendered on the server, because vitest in this
// repository has no DOM.

import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import SpeakIntoBox, { SPEAK_BOX_WORDS, type useSpeakIntoBox } from "./SpeakIntoBox";

type Box = ReturnType<typeof useSpeakIntoBox>;

const box = (respelt: Box["respelt"], more: Partial<Box> = {}): Box =>
  ({
    on: true,
    speak: { state: "off", problem: null, writing: false, start: () => {}, stop: () => {}, cancel: () => {}, finish: () => {}, clearProblem: () => {} },
    full: false,
    waiting: false,
    respelt,
    asking: false,
    offers: [],
    choose: () => {},
    stillHearing: () => false,
    ...more,
  }) as unknown as Box;

const shown = (respelt: Box["respelt"]) => renderToStaticMarkup(createElement(SpeakIntoBox, { box: box(respelt) }));

describe("the names Rahat wrote as the school writes them, under Speak", () => {
  it("names each one, as written and as heard", () => {
    const html = shown([{ heard: "Aadya", written: "Aadhya" }, { heard: "Savik", written: "Souvik" }]);
    expect(html).toContain("Names written as the school writes them: Aadhya (heard &quot;Aadya&quot;), Souvik (heard &quot;Savik&quot;).");
  });

  it("shows no such line when Rahat changed no name", () => {
    expect(shown([])).not.toContain("Names written as the school writes them");
    expect(SPEAK_BOX_WORDS.respelt([{ heard: "Aadya", written: "Aadhya" }])).toBe('Names written as the school writes them: Aadhya (heard "Aadya").');
  });
});

describe("the child a model thinks was meant, under Speak", () => {
  const offers = [{ heard: "Prabhbar", changes: [{ heard: "Prabhbar", written: "Prajwal", word: "Prabhbar", child: "Prajwal Gowda" }] }];
  const html = (more: Partial<Box>) => renderToStaticMarkup(createElement(SpeakIntoBox, { box: box([], more) }));

  it("asks \"Did you mean Prajwal?\" with what was heard, and a button for the name", () => {
    expect(html({ asking: true, offers })).toMatch(/Did you mean Prajwal\? Rahat heard &quot;Prabhbar&quot;\..*<button[^>]*>Prajwal<\/button>/);
  });

  it("asks once with a button each when either of two children fits", () => {
    const two = [{ heard: "Shaan", changes: [{ heard: "Shaan", written: "Eshaan", word: "Shaan", child: "Eshaan Khanna" }, { heard: "Shaan", written: "Ishaan", word: "Shaan", child: "Ishaan Das" }] }];
    expect(html({ asking: true, offers: two })).toMatch(/Did you mean Eshaan or Ishaan\?.*>Eshaan<\/button>.*>Ishaan<\/button>/);
  });

  it("adds nothing to the page while the switch is off", () => {
    expect(html({})).toBe(shown([]));
    expect(html({})).not.toContain("aria-live=\"polite\"></div>");
  });
});

describe("the pages that never ask a model who was meant", () => {
  const source = (file: string) => readFileSync(file, "utf8");

  it("are the class attendance page, which saves at once, and a notice", () => {
    const attendance = execFileSync("git", ["grep", "-lE", "speak-register|spoken-register", "--", "app", "components", "lib"], { encoding: "utf8" }).trim().split("\n");
    expect(attendance.length).toBeGreaterThan(2);
    for (const file of attendance) if (!file.includes(".test.")) expect(source(file), file).not.toMatch(/ask-meant|speech\/meant|\.\/meant/);
    const notice = source("app/[school]/notices/new/NoticeForm.tsx");
    const options = /useSpeakIntoBox\(\{([\s\S]*?)\}\);/.exec(notice)?.[1];
    expect(options).toContain("onChange");
    expect(options).not.toMatch(/\basks\b/);
  });
});
