/**
 * The way back from a child's page to the Classes page it was opened from
 * (#540). A Section's pages in Classes link to the child with `?from=` and
 * their own address; the child's page reads it back here and offers "← 4-A"
 * in place of "← Students". Only an address inside this school's Classes is
 * ever followed, so the parameter cannot send anyone elsewhere.
 */

/** The child's page, with the Classes page it was opened from as its way back. */
export function childPageFrom(school: string, studentId: string, fromPath: string, backLabel?: string): string {
  const back = backLabel ? `&back=${encodeURIComponent(backLabel)}` : "";
  return `/${school}/students/${studentId}?from=${encodeURIComponent(fromPath)}${back}`;
}

/**
 * The name of the page to go back to, when the page that linked to the child
 * gave one ("Class 8", "Attendance rules"); null otherwise. It is only shown as
 * text, never followed, so length is the only limit.
 */
export function classesBackLabel(back: string | string[] | undefined): string | null {
  if (typeof back !== "string") return null;
  const name = back.trim();
  return name.length > 0 && name.length <= 40 ? name : null;
}

/** The address to go back to, or null unless it is a page of this school's Classes. */
export function classesBackPath(school: string, from: string | string[] | undefined): string | null {
  if (typeof from !== "string") return null;
  const prefix = `/${school}/classes/`;
  if (!from.startsWith(prefix)) return null;
  // Letters, digits, dashes, underscores and single slashes only: no "..", "//", query, scheme or backslash.
  return /^[A-Za-z0-9_/-]+$/.test(from) && !from.includes("//") ? from : null;
}
