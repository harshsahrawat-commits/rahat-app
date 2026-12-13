/**
 * What every page under Staff shares: the admin's school and its words, and
 * the tab title, "Your staff — School set-up — Rahat" for the admin and the
 * refusal for anyone else, as the Staff page names its own tab.
 */
import type { Metadata } from "next";
import { ADMIN_COPY } from "../copy";
import { isAdminOf } from "../guard";
import { schoolWords } from "../school-words";
import { staffCopy } from "./copy";

export async function partMetadata(params: Promise<{ school: string }>, heading: string): Promise<Metadata> {
  const { school } = await params;
  return { title: (await isAdminOf(school)) ? ADMIN_COPY.titles.forArea(heading) : ADMIN_COPY.titles.refused };
}

/** The admin's school's words and settings, and the Staff page's copy. Each page first guards itself with requireAdminSchool. */
export async function partWords(found: { id: string; slug: string }) {
  const { terms, settings } = await schoolWords(found.id);
  return { terms, settings, copy: staffCopy(terms) };
}
