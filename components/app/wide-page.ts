"use client";

/**
 * A page that needs the whole screen for a while (the documents' core, pull
 * request 9, the owner's answer 1a of 3 November 2026): while a draft Rahat
 * rebuilt from the school's own document is open beside that document, the
 * side menu folds to its icons and School set-up's own list steps aside, so
 * both pages fit side by side on a 1440-pixel laptop.
 *
 * The page marks the root element (data-wide-page) while it is open; the
 * admin layout's list and its column hide by that mark in CSS, and the menu
 * (MenuFrame.tsx) folds when it sees the mark or hears WIDE_PAGE_EVENT. The
 * fold is the page's, not the person's: their own choice in the menu's cookie
 * is left as it was and returns when they leave the page, and the menu's
 * button still opens it meanwhile.
 */

import { useEffect } from "react";

export const WIDE_PAGE_ATTR = "data-wide-page";
export const WIDE_PAGE_EVENT = "rahat:wide-page";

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
