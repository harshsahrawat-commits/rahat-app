/**
 * The editor's JSON as plain objects, ready to hand to a server action.
 *
 * ProseMirror builds every block's and mark's attributes (a heading's level,
 * a block's id, a table cell's span) as an object with no prototype
 * (Object.create(null)). React's server action packing sends such an object
 * as a placeholder ("$T") instead of its values, so the server received
 * headings without levels and refused every save as unreadable (found in
 * the browser check of pull request 4, 2 November 2026). A JSON round trip
 * gives ordinary objects with the same values; Rahat's JSON holds only
 * strings, numbers, booleans, null, arrays and objects, so nothing is lost.
 */
export function plainBody<T>(body: T): T {
  return JSON.parse(JSON.stringify(body)) as T;
}
