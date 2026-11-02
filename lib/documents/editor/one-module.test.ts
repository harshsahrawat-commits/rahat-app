import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * All of Rahat's editor engine sits behind one module (docs/documents-plan.md,
 * decision 3): Tiptap and ProseMirror are imported only in
 * lib/documents/editor/ and components/documents/editor/, so a later move to
 * another engine changes those two folders and nothing else.
 */

const HOMES = ["lib/documents/editor/", "components/documents/editor/"];
const SKIP = new Set(["node_modules", ".next", ".git", ".claude", "artifacts", "public", "fonts", "supabase", "docs"]);

function sources(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    if (SKIP.has(name)) continue;
    const path = join(dir, name);
    if (statSync(path).isDirectory()) sources(path, out);
    else if (/\.(ts|tsx|mjs|js)$/.test(name)) out.push(path);
  }
  return out;
}

describe("the editor engine", () => {
  it("is imported only in the editor's two folders", () => {
    const outside = sources(".")
      .filter((f) => !HOMES.some((h) => f.startsWith(h)))
      .filter((f) => /from\s+["'](@tiptap\/|prosemirror-)/.test(readFileSync(f, "utf8")));
    expect(outside).toEqual([]);
  });
});
