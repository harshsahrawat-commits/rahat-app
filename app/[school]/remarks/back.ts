/**
 * Where a remark page's "←" link, and Save, lead: back to the list the
 * teacher came from, named in the address as ?back= (a group's list, her
 * Class's list, the child's page or Your Class). Only those places, in the
 * same school, are followed; anything else, or nothing, leads to Remarks, so
 * an address someone else wrote can never send a teacher off Rahat.
 */

export type BackKind = "list" | "child" | "yourClass" | "remarks";

const UUID = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";
const PLACES: [RegExp, BackKind][] = [
  [new RegExp(`^/remarks/(groups|sections)/${UUID}$`), "list"],
  [new RegExp(`^/students/${UUID}$`), "child"],
  [new RegExp(`^/your-class(\\?section=${UUID})?$`), "yourClass"],
];

export function backTo(school: string, raw: string | string[] | undefined): { href: string; kind: BackKind } {
  const remarks = { href: `/${school}/remarks`, kind: "remarks" as const };
  if (typeof raw !== "string" || !raw.startsWith(`/${school}/`)) return remarks;
  const rest = raw.slice(school.length + 1);
  const found = PLACES.find(([pattern]) => pattern.test(rest));
  return found ? { href: raw, kind: found[1] } : remarks;
}
