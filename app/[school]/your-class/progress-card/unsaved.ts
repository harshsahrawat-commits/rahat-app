/**
 * Whose progress card, open on the page, holds changes not saved yet (review
 * of #2023). Share sends the cards as they were last saved, and a shared card
 * is never changed again, so while the open card holds unsaved levels or
 * remarks, Share asks the Class teacher to save it first (ShareCards), as the
 * houses screen does. CardForm says what it holds; one card is open at a time.
 *
 * Leaving the page with such changes asks first (loadInstead below).
 *
 * Kept only in the page's memory, so a page drawn afresh starts with nothing
 * unsaved, and on the server (the first drawing of a page) there is never any.
 */

import { useSyncExternalStore } from "react";

let unsaved: string | null = null;
const heard = new Set<() => void>();

/** The child whose open card holds unsaved changes, or null once none does. */
export function setUnsavedCard(childName: string | null) {
  if (unsaved === childName) return;
  unsaved = childName;
  for (const tell of heard) tell();
}

function listen(tell: () => void) {
  heard.add(tell);
  return () => heard.delete(tell);
}

/** The child's name while the open card holds unsaved changes, else null. */
export function useUnsavedCard(): string | null {
  return useSyncExternalStore(
    listen,
    () => unsaved,
    () => null,
  );
}

/** The same, read once outside drawing (Share's press). */
export function unsavedCard(): string | null {
  return unsaved;
}

/**
 * Where a press on a link would take the page without loading it (the side
 * menu's links move inside Rahat), when a load should go there instead so the
 * browser asks first: an ordinary press of a link to another page of Rahat in
 * this tab. Null for anything else (a new tab, a download, another site, this
 * same page).
 */
export function loadInstead(e: MouseEvent, here: Location): string | null {
  if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return null;
  const link = e.target instanceof Element ? e.target.closest("a[href]") : null;
  if (!(link instanceof HTMLAnchorElement) || (link.target && link.target !== "_self") || link.hasAttribute("download")) return null;
  const to = new URL(link.href, here.href);
  if (to.origin !== here.origin || (to.pathname === here.pathname && to.search === here.search)) return null;
  return to.href;
}
