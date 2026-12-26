// The page address the Rahat bar sends with a question (#1550, the review of #1636): the path, and the Section a page
// names after "?section=" (Your Class, a test's or a group's marks page), so a child's name asked there is judged over
// that Section's children, as on the Section's own pages. Any other part of the address, such as a search, stays in
// the browser.
export function pageAddress(pathname: string, search: string): string {
  const section = new URLSearchParams(search).get("section");
  return section ? `${pathname}?section=${encodeURIComponent(section)}` : pathname;
}
