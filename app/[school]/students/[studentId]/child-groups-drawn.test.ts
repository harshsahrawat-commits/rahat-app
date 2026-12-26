// The house, clubs and teams beside a child's Class and Section, drawn as every member of staff sees them. What is read
// for them is tested in groups-read.test.ts.

import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { DEFAULT_TERMS } from "@/lib/terms";
import ChildGroups from "./ChildGroups";
import type { ChildGroup } from "./groups-read";

const drawn = (groups: ChildGroup[]) => renderToStaticMarkup(createElement("dl", null, createElement(ChildGroups, { school: "sunrise", groups, terms: DEFAULT_TERMS })));
/** Every line in the order it is read: "dt" is the word before the names, "dd" a name with its post, a house's colour before it. */
const lines = (html: string) => [...html.matchAll(/<(dt|dd)[^>]*>(.*?)<\/\1>/g)].map((m) => [m[1], m[2]!.replace("</span></span>", " ").replace(/<[^>]*>/g, "")]);

describe("a child's house, clubs and teams on their page", () => {
  it("Meera, captain of Udaigiri and in two clubs, has the line House with her post and the line Clubs with both, each opening its own page; no line for a team", () => {
    const html = drawn([
      { id: "g1", kind: "house", name: "Udaigiri", colour: "green", post: "captain" },
      { id: "g2", kind: "club", name: "Chess Club", colour: null, post: "vice_captain" },
      { id: "g3", kind: "club", name: "Robotics", colour: null, post: null },
    ]);
    expect(lines(html)).toEqual([
      ["dt", "House"],
      ["dd", "Green Udaigiri, captain"],
      ["dt", "Clubs"],
      ["dd", "Chess Club, vice-captain"],
      ["dd", "Robotics"],
    ]);
    expect([...html.matchAll(/href="([^"]*)"/g)].map((m) => m[1])).toEqual(["/sunrise/clubs/g1", "/sunrise/clubs/g2", "/sunrise/clubs/g3"]);
  });

  it("a child in none of them has no such line, not even the words House, Clubs or Teams", () => {
    expect(drawn([])).toBe("<dl></dl>");
  });
});
