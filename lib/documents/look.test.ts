// The school's look (look.ts): the letterhead as saved, as the admin types
// it and as a page draws it, in each of the three layouts, and the issue
// number's prefix.

import { describe, expect, it } from "vitest";
import { PICTURE_PREFIX } from "./editor/schema";
import { CREST } from "./print/fixtures";
import {
  checkLetterhead,
  DEFAULT_LETTERHEAD,
  LETTERHEAD_CSS,
  letterheadHtml,
  letterheadJson,
  letterheadText,
  letterheadView,
  LOGO_PREFIX,
  normalisePrefix,
  PREFIX_PATTERN,
  readLetterheadSettings,
  sampleNumber,
  type LetterheadView,
} from "./look";

const BOARD = "bbbbbbbb-0000-4000-8000-000000000001";
const view = (over: Partial<LetterheadView> = {}): LetterheadView => ({
  preset: "centred",
  name: "Dev Public School",
  lines: ["Sector 4, Rohini, Delhi 110085", "Affiliated to CBSE, No. 2730123"],
  logo: CREST,
  boardLogo: null,
  ...over,
});

describe("the saved letterhead", () => {
  it("reads leniently, falling back to the school's name centred", () => {
    expect(readLetterheadSettings(null)).toEqual(DEFAULT_LETTERHEAD);
    expect(readLetterheadSettings({})).toEqual(DEFAULT_LETTERHEAD);
    expect(readLetterheadSettings([1])).toEqual(DEFAULT_LETTERHEAD);
    expect(readLetterheadSettings({ preset: "fancy", name: 7, lines: "no", boardLogoFileId: "x" })).toEqual(DEFAULT_LETTERHEAD);
    expect(
      readLetterheadSettings({ v: 1, preset: "two_logos", name: "  Dev   Public\tSchool ", lines: ["a", "", " b ", "c", "d"], boardLogoFileId: BOARD.toUpperCase() }),
    ).toEqual({ preset: "two_logos", name: "Dev Public School", lines: ["a", "b", "c"], boardLogoFileId: BOARD });
  });

  it("is kept as it was read", () => {
    const s = { preset: "logo_left" as const, name: null, lines: ["x"], boardLogoFileId: null };
    expect(readLetterheadSettings(letterheadJson(s))).toEqual(s);
    expect(letterheadJson(s).v).toBe(1);
  });
});

describe("what the admin types", () => {
  const good = { preset: "centred", name: " Dev Public School ", lines: ["Line one", "", "  "], boardLogoFileId: null };

  it("keeps the words, trimmed, and leaves empty lines out", () => {
    expect(checkLetterhead(good)).toEqual({ ok: true, value: { preset: "centred", name: "Dev Public School", lines: ["Line one"], boardLogoFileId: null } });
    expect(checkLetterhead({ ...good, name: "" })).toMatchObject({ ok: true, value: { name: null } });
    expect(checkLetterhead({ ...good, boardLogoFileId: BOARD })).toMatchObject({ ok: true, value: { boardLogoFileId: BOARD } });
  });

  it("refuses, naming the field, a layout it does not know, words too long, a fourth line or a logo that is not a file", () => {
    expect(checkLetterhead({ ...good, preset: "fancy" })).toEqual({ ok: false, field: "preset", reason: "not_an_option" });
    expect(checkLetterhead({ ...good, name: "x".repeat(121) })).toEqual({ ok: false, field: "name", reason: "too_long" });
    expect(checkLetterhead({ ...good, lines: ["a", "b", "c", "d"] })).toEqual({ ok: false, field: "lines", reason: "too_many" });
    expect(checkLetterhead({ ...good, lines: ["x".repeat(151)] })).toEqual({ ok: false, field: "lines", reason: "too_long" });
    expect(checkLetterhead({ ...good, lines: "a" })).toEqual({ ok: false, field: "lines", reason: "not_an_option" });
    expect(checkLetterhead({ ...good, boardLogoFileId: "../logo.png" })).toEqual({ ok: false, field: "boardLogo", reason: "not_a_file" });
  });
});

describe("the letterhead a page draws", () => {
  it("prints the school's name until the admin names it, and the board's logo only in the two-logo layout", () => {
    const base = { ...DEFAULT_LETTERHEAD, lines: ["x"] };
    expect(letterheadView(base, { schoolName: "Dev Public School", logo: null, boardLogo: CREST })).toEqual({
      preset: "centred",
      name: "Dev Public School",
      lines: ["x"],
      logo: null,
      boardLogo: null,
    });
    expect(letterheadView({ ...base, preset: "two_logos", name: "DPS Rohini" }, { schoolName: "Dev", logo: CREST, boardLogo: CREST })).toMatchObject({
      name: "DPS Rohini",
      logo: CREST,
      boardLogo: CREST,
    });
  });

  it("draws only a picture held inside the page, never one from the network", () => {
    expect(letterheadView(DEFAULT_LETTERHEAD, { schoolName: "Dev", logo: "https://example.com/logo.png", boardLogo: null }).logo).toBeNull();
    expect(letterheadHtml(view({ logo: "javascript:alert(1)" }))).not.toContain("<img");
    expect(LOGO_PREFIX.source).toBe(PICTURE_PREFIX.source);
  });

  it("lays out each of the three layouts: centred, two logos, logo on the left", () => {
    const centred = letterheadHtml(view());
    expect(centred.startsWith('<div class="rahat-lh rahat-lh-centred"><img class="rahat-lh-logo"')).toBe(true);
    expect(centred).toContain('<div class="rahat-lh-name">Dev Public School</div><div class="rahat-lh-line">Sector 4, Rohini, Delhi 110085</div>');

    const two = letterheadHtml(view({ preset: "two_logos", boardLogo: CREST }));
    expect(two).toMatch(/^<div class="rahat-lh rahat-lh-two"><img [^>]*alt="The board&#39;s logo"><div class="rahat-lh-words">.*<\/div><img [^>]*alt="The school&#39;s logo"><\/div>$/);
    // A missing logo keeps its place, so the name stays in the middle.
    expect(letterheadHtml(view({ preset: "two_logos", boardLogo: null }))).toMatch(/^<div class="rahat-lh rahat-lh-two"><span class="rahat-lh-gap"><\/span>/);

    expect(letterheadHtml(view({ preset: "logo_left" }))).toMatch(/^<div class="rahat-lh rahat-lh-left"><img /);
    expect(letterheadHtml(view({ preset: "logo_left", logo: null }))).toBe(
      '<div class="rahat-lh rahat-lh-left rahat-lh-bare"><div class="rahat-lh-words"><div class="rahat-lh-name">Dev Public School</div><div class="rahat-lh-line">Sector 4, Rohini, Delhi 110085</div><div class="rahat-lh-line">Affiliated to CBSE, No. 2730123</div></div></div>',
    );
    expect(letterheadHtml(view({ logo: null }))).not.toContain("rahat-lh-gap");
  });

  it("escapes every word", () => {
    const html = letterheadHtml(view({ name: '<script>alert("x")</script>', lines: ["A & B <b>"] }));
    expect(html).not.toContain("<script>");
    expect(html).toContain("&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt;");
    expect(html).toContain("A &amp; B &lt;b&gt;");
  });

  it("is styled in points and millimetres, the same on screen and on paper", () => {
    expect(LETTERHEAD_CSS).toContain(".rahat-lh-name { font-size: 18pt; font-weight: 700; }");
    expect(LETTERHEAD_CSS).toContain("max-height: 22mm");
    expect(LETTERHEAD_CSS).not.toMatch(/\d(px|rem|em)\b/);
  });

  it("is its name and lines in a plain-text download", () => {
    expect(letterheadText(view())).toBe("Dev Public School\nSector 4, Rohini, Delhi 110085\nAffiliated to CBSE, No. 2730123");
  });
});

describe("the issue number's prefix", () => {
  it("is what the admin typed in capitals without spaces, two to ten letters or digits", () => {
    expect(normalisePrefix(" dps r ")).toBe("DPSR");
    expect(normalisePrefix(null)).toBe("");
    expect(PREFIX_PATTERN.test("DPSR")).toBe(true);
    expect(PREFIX_PATTERN.test("D")).toBe(false);
    expect(PREFIX_PATTERN.test("DPS-R")).toBe(false);
    expect(PREFIX_PATTERN.test("ABCDEFGHIJK")).toBe(false);
  });

  it("starts each kind's numbers the way start_issue() writes them", () => {
    expect(sampleNumber("DPSR", "RC", "2026-27")).toBe("DPSR/RC/2026-27/0001");
  });
});
