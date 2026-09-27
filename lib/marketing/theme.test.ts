// A returning visitor's explicit choice takes precedence over a device change.
import { describe, expect, it } from "vitest";
import { runInNewContext } from "node:vm";
import { resolveTheme, themePreference, THEME_BOOTSTRAP } from "./theme";

describe("website theme", () => {
  for (const value of [null, "system", "unexpected", "light", "dark"]) {
    for (const systemDark of [false, true]) {
      it(`paints the same theme before and after hydration: ${value}, dark device ${systemDark}`, () => {
        const document = { documentElement: { dataset: {} as Record<string, string> } };
        runInNewContext(THEME_BOOTSTRAP, {
          document,
          localStorage: { getItem: () => value },
          matchMedia: () => ({ matches: systemDark }),
        });
        expect(document.documentElement.dataset.rahatTheme).toBe(resolveTheme(themePreference(value), systemDark));
      });
    }
  }
  it("follows the device when storage is unavailable", () => {
    const document = { documentElement: { dataset: {} as Record<string, string> } };
    runInNewContext(THEME_BOOTSTRAP, {
      document,
      localStorage: { getItem: () => { throw new Error("blocked"); } },
      matchMedia: () => ({ matches: true }),
    });
    expect(document.documentElement.dataset.rahatTheme).toBe("dark");
  });
});
