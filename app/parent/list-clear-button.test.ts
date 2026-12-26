// The words on the two quiet buttons of a family's lists: a parent just clears
// notifications, one or all (Harsh, 22 December 2026). Two buttons that both
// said Clear would leave a parent guessing which one empties the list, and a
// screen reader's name for them would not show it, so the words are read here.

import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import ListClearButton, { ListClearAllButton } from "./ListClearButton";

const words = (html: string) => [...html.matchAll(/<button[^>]*>([^<]*)<\/button>/g)].map((m) => m[1]);
const piece = (key: string) => ({ schoolId: "s-dev", key });

describe("the clear buttons on Waiting for you and For your information", () => {
  it("one beside a single item says Clear", () => {
    expect(words(renderToStaticMarkup(createElement(ListClearButton, { item: { ...piece("homework:a:1"), what: "Mathematics homework" } })))).toEqual(["Clear"]);
  });

  it("the one beside the heading says Clear all, and is not there for a single item", () => {
    const all = (keys: string[]) => words(renderToStaticMarkup(createElement(ListClearAllButton, { items: keys.map(piece), heading: "Waiting for you" })));
    expect(all(["homework:a:1", "homework:a:2"])).toEqual(["Clear all"]);
    expect(all(["homework:a:1"])).toEqual([]);
  });
});
