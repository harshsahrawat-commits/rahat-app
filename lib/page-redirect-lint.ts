/**
 * Finds a page that sends a person on with Next.js's redirect() while it draws
 * under a loading screen (#1674).
 *
 * Why: app/[school]/loading.tsx puts every page of the school behind a loading
 * screen, so the page's own HTML arrives after the first part has been sent.
 * A redirect() at that point cannot answer with a plain "go there" any more:
 * Next.js moves the person in the browser and also writes a tag into the page
 * that loads the new address again about a second later. When the browser's
 * move wins, the new page is shown, the person starts typing, and the second
 * load wipes what they typed. A teacher with one group lost the test name she
 * had typed on Marks this way (journey 4, run 51124344245).
 *
 * Such a page sends the person on with components/app/MoveOn.tsx instead,
 * which moves them in the browser once. A redirect() that runs outside any
 * loading screen (a layout beside the loading.tsx, a page with no loading.tsx
 * above it, a route handler, a server action) is a real "go there" and stays.
 *
 * Reads each file with TypeScript's own parser, so a comment or a string is
 * never taken for code, nor code for a comment ("image/*" is not one).
 *
 * Pure and unit-tested; lib/page-redirect-lint.test.ts runs it over the
 * repository so `npm test` fails on a new one. A call that must stay carries
 * `page-redirect-allow: <reason>` on its line.
 */

import ts from "typescript";

export type PageRedirectHit = {
  /** 1-based line number. */
  line: number;
  /** the trimmed source line, for a readable failure message. */
  text: string;
};

export const PAGE_REDIRECT_ALLOW = "page-redirect-allow:";

/** The files of a folder that Next.js draws outside that folder's loading screen. */
const OUTSIDE_OWN_LOADING = /^(layout|template|loading|error|global-error)\.(tsx|ts|jsx|js)$/;

/**
 * Whether a file of the repository can be drawn under a loading screen.
 * `file` is repository-relative with forward slashes ("app/[school]/marks/page.tsx");
 * `loadingFolders` holds every folder under app/ that has a loading.tsx
 * ("app/[school]").
 *
 * Shared code (components/, lib/) can be drawn by any page, so it counts as
 * under one. A route handler answers a request itself and is never drawn.
 */
export function drawnUnderLoadingScreen(file: string, loadingFolders: ReadonlySet<string>): boolean {
  const parts = file.split("/");
  const name = parts.at(-1) ?? "";
  if (/^route\.(ts|js)$/.test(name)) return false;
  if (parts[0] === "components" || parts[0] === "lib") return true;
  if (parts[0] !== "app") return false;
  const folders: string[] = [];
  for (let i = parts.length - 1; i >= 1; i--) folders.push(parts.slice(0, i).join("/"));
  const [own, ...above] = folders;
  if (above.some((folder) => loadingFolders.has(folder))) return true;
  return own !== undefined && loadingFolders.has(own) && !OUTSIDE_OWN_LOADING.test(name);
}

/**
 * Every call of Next.js's redirect() or permanentRedirect() in a file, under
 * whatever name it was imported as, but for a line marked with the allow marker.
 * A file of server actions ("use server" at its top) has none: a redirect()
 * there answers the action, not a page.
 */
export function redirectCalls(src: string): PageRedirectHit[] {
  const file = ts.createSourceFile("page.tsx", src, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const first = file.statements[0];
  if (first && ts.isExpressionStatement(first) && ts.isStringLiteral(first.expression) && first.expression.text === "use server") {
    return [];
  }

  const names = new Set<string>();
  for (const statement of file.statements) {
    if (!ts.isImportDeclaration(statement) || !ts.isStringLiteral(statement.moduleSpecifier)) continue;
    const bindings = statement.importClause?.namedBindings;
    if (statement.moduleSpecifier.text !== "next/navigation" || !bindings || !ts.isNamedImports(bindings)) continue;
    for (const imported of bindings.elements) {
      const own = (imported.propertyName ?? imported.name).text;
      if (own === "redirect" || own === "permanentRedirect") names.add(imported.name.text);
    }
  }
  if (names.size === 0) return [];

  const lines = src.split("\n");
  const hits: PageRedirectHit[] = [];
  const visit = (node: ts.Node) => {
    if (ts.isCallExpression(node) && ts.isIdentifier(node.expression) && names.has(node.expression.text)) {
      const line = file.getLineAndCharacterOfPosition(node.getStart(file)).line;
      const text = lines[line]!;
      if (!text.includes(PAGE_REDIRECT_ALLOW)) hits.push({ line: line + 1, text: text.trim() });
    }
    ts.forEachChild(node, visit);
  };
  visit(file);
  return hits;
}
