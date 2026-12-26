import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * After a save Rahat redraws the page, and Next.js 15.5 can leave that redraw
 * stuck until something on the page moves (#252). useSetupAction moves it, but
 * only while the component that called it is still there: a form that closes
 * itself once saved must take its save from what stays on the page. SOURCE
 * SCANS, as app/[school]/sections/[sectionId]/attendance/page.test.ts does,
 * because the stall needs a real browser and comes only now and then.
 */
const FORMS: [file: string, forms: string[]][] = [
  ["app/[school]/admin/clubs/ClubsManager.tsx", ["InChargeForm", "DetailsForm"]],
  ["app/[school]/admin/clubs/choices/ChoicesManager.tsx", ["ClubForm"]],
  ["app/[school]/admin/clubs/choices/RoundPanel.tsx", ["Ask", "Going", "Move"]],
  ["app/[school]/clubs/[studentGroupId]/Captains.tsx", ["AddForm"]],
];

/** The source of one component, up to the next one. */
const component = (src: string, name: string) => src.slice(src.indexOf(`\nfunction ${name}(`) + 1).split(/\n(?:export default )?function /)[0]!;

describe("what was just saved shows on the page without a reload, past the Next.js 15.5 stall (#252)", () => {
  it.each(FORMS.flatMap(([file, forms]) => forms.map((form) => [form, file] as const)))("%s closes once saved, so what stays on the page runs its save", (form, file) => {
    const src = readFileSync(join(process.cwd(), file), "utf8");
    const own = component(src, form);
    expect(own).toMatch(/^function /);
    expect(own).toMatch(/action\.run\(/);
    expect(own).not.toMatch(/useSetupAction\(\)/);
    expect(src).toMatch(new RegExp(`<${form}\\b[^<]*\\baction=\\{`));
  });
});
