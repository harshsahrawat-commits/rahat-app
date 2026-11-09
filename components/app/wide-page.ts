"use client";

/**
 * A page that needs the whole screen for a while (the documents' core, pull
 * request 9, the owner's answer 1a of 3 November 2026): while a draft Rahat
 * rebuilt from the school's own document is open beside that document, the
 * side menu folds to its icons and School set-up's own list steps aside, so
 * both pages fit side by side on a 1440-pixel laptop. The report card and
 * school document editor asks for it too while Rahat's side panel is open,
 * so its A4 page keeps a readable size beside the panel (#674).
 *
 * The page marks the root element (data-wide-page) while it is open; the
 * admin layout's list and its column hide by that mark in CSS, and the menu
 * (MenuFrame.tsx) folds when it sees the mark or hears WIDE_PAGE_EVENT. The
 * fold is the page's, not the person's: their own choice in the menu's cookie
 * is left as it was and returns when they leave the page, and the menu's
 * button still opens it meanwhile.
 */

import { useEffect, useSyncExternalStore } from "react";

export const WIDE_PAGE_ATTR = "data-wide-page";
export const WIDE_PAGE_EVENT = "rahat:wide-page";

/**
 * The mark Rahat's side panel puts on the root element while it is open
 * (components/app/AskRahat.tsx); app/globals.css narrows the page beside it.
 */
export const RAHAT_PANEL_ATTR = "data-rahat-panel";

function watchPanel(onChange: () => void) {
  const watch = new MutationObserver(onChange);
  watch.observe(document.documentElement, { attributes: true, attributeFilter: [RAHAT_PANEL_ATTR] });
  return () => watch.disconnect();
}

/**
 * Whether Rahat's side panel is open beside the page, followed as it opens
 * and closes. A page whose A4 sheet needs the room asks for the whole screen
 * while it is (#674).
 */
export function useRahatPanelOpen(): boolean {
  return useSyncExternalStore(
    watchPanel,
    () => document.documentElement.hasAttribute(RAHAT_PANEL_ATTR),
    () => false,
  );
}

/** Whether a page asking for the whole screen is open now. */
export function widePageOpen(): boolean {
  return typeof document !== "undefined" && document.documentElement.hasAttribute(WIDE_PAGE_ATTR);
}

/** Asks for the whole screen while `on` holds, and gives it back when the page closes. */
export function useWidePage(on: boolean) {
  useEffect(() => {
    if (!on) return;
    const root = document.documentElement;
    root.setAttribute(WIDE_PAGE_ATTR, "");
    window.dispatchEvent(new CustomEvent(WIDE_PAGE_EVENT, { detail: true }));
    return () => {
      root.removeAttribute(WIDE_PAGE_ATTR);
      window.dispatchEvent(new CustomEvent(WIDE_PAGE_EVENT, { detail: false }));
    };
  }, [on]);
}
