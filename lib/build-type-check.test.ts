// The production build type-checks the app without its tests (#1773): both
// together no longer fit in the memory the checks give the build. These cases
// hold the two halves together: the build leaves the tests out and nothing
// else, and npm run typecheck still reads them.
import path from "node:path";
import ts from "typescript";
import { afterEach, describe, expect, it, vi } from "vitest";

const root = path.resolve(__dirname, "..");

function filesOf(name: string): string[] {
  const { config } = ts.readConfigFile(path.join(root, name), ts.sys.readFile);
  return ts.parseJsonConfigFileContent(config, ts.sys, root).fileNames.map((file) => path.relative(root, file));
}

const onlyForTests = (file: string) => /\.test\.tsx?$/.test(file) || /^(journeys|scripts|lib\/test-utils)\//.test(file);

async function buildTsconfig(mode: string) {
  vi.stubEnv("NODE_ENV", mode);
  vi.resetModules();
  const { default: config } = await import("../next.config");
  return config.typescript?.tsconfigPath;
}

describe("the production build's type check", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("uses the list without tests for a production build only", async () => {
    expect(await buildTsconfig("production")).toBe("tsconfig.build.json");
    expect(await buildTsconfig("development")).toBe("tsconfig.json");
  });

  it("leaves out test files and nothing the app is made of", () => {
    const whole = filesOf("tsconfig.json");
    const build = new Set(filesOf("tsconfig.build.json"));
    expect(whole).toContain("lib/build-type-check.test.ts");
    expect([...build].filter(onlyForTests)).toEqual([]);
    expect(whole.filter((file) => !build.has(file) && !onlyForTests(file))).toEqual([]);
  });
});
