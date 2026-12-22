"use client";

/**
 * Brings the part of a page that a link names into view once the page has
 * arrived, as a link to one child's part of the Students list does. The browser and Next.js jump to a link's #part
 * as soon as the page starts to show, but a set-up page streams in behind its
 * loading line (app/[school]/admin/loading.tsx), so at that moment the part is
 * not there yet and the page stays at the top. Drawn inside the page, this
 * runs only once the page's content is in.
 *
 * A part that arrives after the rest of its page holds one of its own, naming
 * itself in `only`: a link to another part has already landed by then, and the
 * person may have moved on.
 */

import { useEffect } from "react";

export default function ScrollToHash({ only }: { only?: string } = {}) {
  useEffect(() => {
    let id = window.location.hash.slice(1);
    try {
      id = decodeURIComponent(id);
    } catch {
      // A hand-typed # that is not valid encoding: look for it as it is.
    }
    // At once rather than the page's smooth scroll: the person asked for
    // this part, and a long glide down the page reads as the page moving.
    if (id && (only === undefined || id === only)) document.getElementById(id)?.scrollIntoView({ block: "start", behavior: "instant" });
  }, [only]);
  return null;
}
