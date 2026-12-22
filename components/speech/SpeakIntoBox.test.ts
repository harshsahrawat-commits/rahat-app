// The line under Speak that tells the teacher which names Rahat wrote as the
// school writes them (#1586): a remark goes to parents, so a name Rahat changed
// is never changed out of sight. Rendered on the server, because vitest in this
// repository has no DOM.

import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import SpeakIntoBox, { SPEAK_BOX_WORDS, type useSpeakIntoBox } from "./SpeakIntoBox";

type Box = ReturnType<typeof useSpeakIntoBox>;

const box = (respelt: Box["respelt"]): Box =>
  ({
    on: true,
    speak: { state: "off", problem: null, writing: false, start: () => {}, stop: () => {}, cancel: () => {}, finish: () => {}, clearProblem: () => {} },
    full: false,
    waiting: false,
    respelt,
    stillHearing: () => false,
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
