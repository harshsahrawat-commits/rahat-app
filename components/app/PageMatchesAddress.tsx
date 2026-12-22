"use client";

/**
 * Keeps the page on screen to the page of the address (#1657). Next.js 15.5
 * applies a page that was still loading even after the person has gone back,
 * so Calendar, say, is drawn under the Workspace's address. When that shows,
 * the address's own page is read again.
 *
 * It sits in a layout one part below the site's root ("/dev-school",
 * "/parent"), so the parts of the address after the first are those of the
 * page under that layout. Not for a layout whose addresses are shown a page
 * from elsewhere (middleware.ts rewrites the public website's).
 */

import { usePathname, useRouter, useSelectedLayoutSegments } from "next/navigation";
import { useEffect } from "react";

// A page written "%20" in the address may be named with a space in the router, or the other way about.
function plain(path: string): string {
  try {
    return decodeURIComponent(path);
  } catch {
    return path;
  }
}

export default function PageMatchesAddress() {
  const router = useRouter();
  const address = plain(usePathname().split("/").slice(2).join("/"));
  // A route group, "(family)", is a folder that names no part of the address.
  const drawn = plain(useSelectedLayoutSegments().filter((part) => !part.startsWith("(")).join("/"));
  useEffect(() => {
    if (address !== drawn) router.refresh();
  }, [address, drawn, router]);
  return null;
}
