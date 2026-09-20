import type { Metadata } from "next";
import { notFound } from "next/navigation";

export const metadata: Metadata = { title: "Page not found — Rahat" };

// A mistyped address inside a school (`/sunrise/clases`) matches no route of its
// own. Without this catch-all Next sends it to the global /_not-found route,
// which knows nothing of the school: the app header with Students, Tasks and
// Sign out disappears. Matching it here puts it under the school layout, and the
// notFound() below is caught by app/[school]/not-found.tsx, inside that layout,
// exactly like a class that was removed (issue #38).
//
// A catch-all is the least specific route there is, so it shadows nothing:
// every real page beneath [school] still wins. It does reach beyond schools,
// because [school] matches any first segment: see app/api/[...rest]/route.ts,
// which keeps unknown API addresses answering 404 instead of landing here.
export default function UnknownPageInSchool() {
  notFound();
}
