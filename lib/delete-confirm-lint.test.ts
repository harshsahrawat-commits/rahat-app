// The owner's rule as a check: nothing in Rahat is deleted on one press
// (22 December 2026; lib/delete-confirm-lint.ts says how a screen is read).
// The first part tries the reader on made-up screens; the last part reads
// every screen of Rahat and every change Rahat's cards can carry out.

import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";
import { describe, expect, it } from "vitest";
import { CHANGES } from "./agent/changes";
import { findBareDeleteButtons, findUnaskedDeletes, type DeleteHit } from "./delete-confirm-lint";
import { testLimit } from "./test-time";

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

const bare = (src: string) => findBareDeleteButtons("app/x/Screen.tsx", src).map((h) => h.text);
const unasked = (src: string) => findUnaskedDeletes("app/x/Screen.tsx", `import { removeClass } from "@/app/actions/setup";\n${src}`).map((h) => h.text);

describe("A button that deletes opens the box first", () => {
  it("a new one-press Delete button fails, whatever kind of button it is", () => {
    expect(bare(`<button type="button" onClick={go}>Delete</button>`)).toEqual(["Delete"]);
    expect(bare(`<SecondaryButton onClick={go}>Remove sign-in</SecondaryButton>`)).toEqual(["Remove sign-in"]);
    expect(bare(`<ToolButton label="Delete row" onClick={go} />`)).toEqual(["Delete row"]);
    expect(bare(`<button aria-label="Delete the chart" onClick={go}><Trash2 /></button>`)).toEqual(["Delete the chart"]);
    expect(bare(`<ConfirmRemove label="Remove" onConfirm={go} />`)).toEqual(["Remove"]);
  });

  it("a button whose words come from a copy object named remove or delete fails too", () => {
    expect(bare(`<button onClick={go}>{copy.list.remove}</button>`)).toEqual(["remove"]);
    expect(bare(`<SecondaryButton onClick={go}>{busy ? words.removing : words.remove}</SecondaryButton>`)).toEqual(["remove"]);
    expect(bare(`<button onClick={go}>{c.delete.label}</button>`)).toEqual(["delete"]);
    expect(bare(`<ToolButton label={w.discard} onClick={go} />`)).toEqual(["discard"]);
    expect(bare(`<button onClick={() => set.delete(x)}>{words.done}</button>`)).toEqual([]);
  });

  it("the shared box passes, and so does a button that opens it", () => {
    expect(bare(`<ConfirmDelete label="Delete" what="this note" onConfirm={go} />`)).toEqual([]);
    expect(bare(`<button onClick={() => askDelete({ what: "this note", onConfirm: go })}>Delete</button>`)).toEqual([]);
    expect(
      bare(`function T() { const ask = (what, go) => askDelete({ what, onConfirm: go }); return <ToolButton label="Delete row" onClick={() => ask("this row", go)} />; }`),
    ).toEqual([]);
  });

  it("a button that deletes nothing passes only with a marker that gives its reason", () => {
    expect(bare(`{/* delete-confirm-allow: only hides the link, which comes back on the next visit. */}\n<button onClick={go}>Remove</button>`)).toEqual([]);
    expect(bare(`{/* delete-confirm-allow: */}\n<button onClick={go}>Remove</button>`)).toEqual(["Remove"]);
  });

  it("'Deleted', 'Removed' and 'All clear' are not deletes", () => {
    expect(bare(`<><button>Deleted</button><button>Removed</button><button>All clear</button></>`)).toEqual([]);
  });
});

describe("An action that deletes runs only from the box", () => {
  it("a new one-press call fails, though its button shows only an icon", () => {
    expect(unasked(`export function S() { return <button onClick={() => removeClass(a)}><X /></button>; }`)).toEqual(["removeClass"]);
    expect(unasked(`export function S() { function go() { void removeClass(a); } return <button onClick={go} />; }`)).toEqual(["removeClass"]);
  });

  it("passes behind the box, directly or through a function of the screen's own", () => {
    expect(unasked(`export const S = () => <ConfirmDelete what="x" label="Remove" onConfirm={() => run(() => removeClass(a))} />;`)).toEqual([]);
    expect(unasked(`export const S = () => <ConfirmDeleteSave what="x" label="Remove" action={removeClass.bind(null, s)} fields={{}} />;`)).toEqual([]);
    expect(unasked(`export function S() { function go() { void removeClass(a); } return <X onClick={() => askDelete({ what: "x", onConfirm: go })} />; }`)).toEqual([]);
    expect(unasked(`export function S() { const go = () => removeClass(a); return <DeleteDialog what="x" onConfirm={go} onCancel={c} />; }`)).toEqual([]);
  });

  it("fails when the same function is also reached without the box", () => {
    expect(
      unasked(`export function S() { function go() { void removeClass(a); } return <><DeleteDialog what="x" onConfirm={go} onCancel={c} /><button onClick={go} /></>; }`),
    ).toEqual(["removeClass"]);
  });
});

/** Every screen file of the app and its components, tests left out. */
function screens(): string[] {
  const out = execFileSync("git", ["ls-files", "--cached", "--others", "--exclude-standard", "--", "app", "components"], { cwd: REPO_ROOT, encoding: "utf8" });
  return out
    .split("\n")
    .filter((f) => /\.tsx?$/.test(f) && !/\.test\.ts$/.test(f) && !f.startsWith("app/actions/") && !f.startsWith("app/api/"))
    .filter((f) => existsSync(path.join(REPO_ROOT, f)));
}

const read = (repoPath: string) => {
  const full = path.join(REPO_ROOT, repoPath);
  return existsSync(full) ? readFileSync(full, "utf8") : undefined;
};

/** The functions a screen runs once a row is gone, by the names Rahat gives them. */
const AFTER_REMOVAL = /^(onRemoved|onLeft|left|said)$/;

/** Where one of them moves the keyboard at once, while the box that asked may still be open. */
function movesBehindTheBox(file: string, source: string): string[] {
  const sf = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const found: string[] = [];
  const visit = (node: ts.Node) => {
    const fn =
      ts.isJsxAttribute(node) && AFTER_REMOVAL.test(node.name.getText(sf))
        ? node.initializer
        : (ts.isFunctionDeclaration(node) || ts.isVariableDeclaration(node)) && node.name && AFTER_REMOVAL.test(node.name.getText(sf))
          ? node
          : undefined;
    if (fn && /\.focus\(/.test(fn.getText(sf))) found.push(`${file}:${sf.getLineAndCharacterOfPosition(node.getStart(sf)).line + 1}`);
    ts.forEachChild(node, visit);
  };
  visit(sf);
  return found;
}

const HOW =
  "Use ConfirmDelete, or useDeleteConfirm, from components/app/ConfirmDelete.tsx. " +
  "A control that deletes nothing carries `delete-confirm-allow: <reason>` on the line above.";
const listed = (hits: DeleteHit[]) => hits.map((h) => `${h.file}:${h.line} "${h.text}"`);

describe("Every screen of Rahat", () => {
  const files = screens();

  it("opens the box from every button that deletes", () => {
    expect(listed(files.flatMap((f) => findBareDeleteButtons(f, read(f)!, read))), HOW).toEqual([]);
    // Reading every screen takes a few seconds.
  }, testLimit(30_000));

  it("runs every deleting action only from the box", () => {
    expect(listed(files.flatMap((f) => findUnaskedDeletes(f, read(f)!))), HOW).toEqual([]);
  }, testLimit(30_000));

  it("moves the keyboard after a removal only once the box has closed", () => {
    expect(movesBehindTheBox("app/x/Screen.tsx", `<Row onRemoved={() => heading.current?.focus()} />`)).toEqual(["app/x/Screen.tsx:1"]);
    // Only a screen with the box can be caught behind it.
    const hits = files.filter((f) => f.endsWith(".tsx") && read(f)!.includes("/ConfirmDelete\"")).flatMap((f) => movesBehindTheBox(f, read(f)!));
    expect(hits, "Use focusAfterDelete from components/app/focus-after-delete.ts.").toEqual([]);
  }, testLimit(30_000));

  it("asks before Approve on every Rahat card that removes something", () => {
    const removing = CHANGES.filter((c) => /^(remove|delete)_/.test(c.tool));
    expect(removing.length).toBeGreaterThan(0);
    expect(removing.filter((c) => !c.deletes).map((c) => c.tool)).toEqual([]);
    const card = read("components/app/rahat-card.tsx")!;
    expect(card).toContain("spec?.deletes?.(");
    expect(card).toContain("askDelete(");
  });
});
