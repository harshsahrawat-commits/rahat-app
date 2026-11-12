/**
 * How a deck looks (the slides plan, section 9 of docs/documents-plan.md,
 * pull request 2; Harsh's answer to Q2 of 11 November 2026): each theme's
 * colours, and where a text box's words sit in it. The school's own theme
 * draws its headings in the one colour the admin picks in the documents'
 * settings (document_settings.heading_colour, migration 20261112200000), or
 * in Rahat's navy until one is picked; the four plain themes are the same in
 * every school. The slide editor, a show and the downloads all read these,
 * so a deck looks the same everywhere. Pure.
 */

import type { LayoutId } from "./layouts";
import type { TextRole, Theme } from "./model";

export type ThemeLook = {
  /** The slide's background. */
  background: string;
  /** Titles and subtitles. */
  heading: string;
  /** Every other word. */
  text: string;
  /** A table's heading row and lines, and a quiet mark on the slide. */
  accent: string;
  /** A place still waiting for its words or picture, on the editor's slide only. */
  hint: string;
};

/** The school theme's heading colour until the admin picks one. */
export const SCHOOL_HEADING = "#1F3A5F";

/** A heading colour as the documents' settings keep it: a hash and six capital hexadecimal digits. */
export const HEADING_COLOUR = /^#[0-9A-F]{6}$/;

const PLAIN: Record<Exclude<Theme, "school">, ThemeLook> = {
  white: { background: "#FFFFFF", heading: "#111827", text: "#374151", accent: "#6B7280", hint: "#9CA3AF" },
  paper: { background: "#FBF7EF", heading: "#5B3A1A", text: "#3F3A33", accent: "#A16207", hint: "#A8A29E" },
  slate: { background: "#E8EDF2", heading: "#1E293B", text: "#334155", accent: "#475569", hint: "#94A3B8" },
  night: { background: "#111827", heading: "#F9FAFB", text: "#D1D5DB", accent: "#60A5FA", hint: "#6B7280" },
};

/** A theme's colours; the school's theme takes the school's heading colour when it is a good one. */
export function themeLook(theme: Theme, headingColour: string | null = null): ThemeLook {
  if (theme !== "school") return PLAIN[theme];
  const heading = headingColour && HEADING_COLOUR.test(headingColour) ? headingColour : SCHOOL_HEADING;
  return { background: "#FFFFFF", heading, text: "#1F2937", accent: heading, hint: "#9CA3AF" };
}

/** The themes as the slide editor names them, in the order it offers them. */
export const THEME_NAMES: Record<Theme, string> = {
  school: "The school's own",
  white: "White",
  paper: "Paper",
  slate: "Slate",
  night: "Night",
};

/** Where a box's words sit, up and down: a title in the middle of its box, as PowerPoint's title places do, the rest from the top. */
export function anchorOf(role: TextRole): "middle" | "top" {
  return role === "title" ? "middle" : "top";
}

/** Whether a box's words are a heading's colour: titles and subtitles. */
export function isHeading(role: TextRole): boolean {
  return role === "title" || role === "subtitle";
}

/** Whether a box's words are bold by default: a title. */
export function isBoldRole(role: TextRole): boolean {
  return role === "title";
}

/** What an empty place says on the editor's slide, as PowerPoint's "Click to add title" does. */
export const PLACE_HINTS: Record<TextRole, string> = {
  title: "Click to add a title",
  subtitle: "Click to add a subtitle",
  body: "Click to add words",
};

/** The school's own theme's marks, from the letterhead the admin set up for documents: the school's name and its logo (a picture's address), if it has one. */
export type SchoolBrand = { name: string; logo: string | null };

type Place = { x: number; y: number; w: number; h: number };

/** The size, in points, of the school's name on a title slide. */
export const BRAND_NAME_SIZE = 20;

/**
 * Where the school's own theme draws the school's marks on a slide, in
 * hundredths of the slide (the owner's answer to Q2 of 11 November 2026: on
 * the title slide, and small in a corner of the others): on a slide that
 * started as a title slide, the logo above the title and the school's name
 * near the foot; on every other slide, the logo small in the bottom right
 * corner the layouts leave clear (./layouts.ts). They sit under the slide's
 * boxes and are not boxes themselves, so nobody moves or deletes them on one
 * slide: a deck in a plain theme has none. A school with no logo gets only
 * its name, on the title slide. Pure: the editor, a show and the downloads
 * place them alike.
 */
export function brandPlaces(layout: LayoutId, brand: SchoolBrand): { logo: (Place & { corner: boolean }) | null; name: Place | null } {
  if (layout === "title") {
    return {
      logo: brand.logo ? { x: 40, y: 7, w: 20, h: 22, corner: false } : null,
      name: brand.name.trim() ? { x: 8, y: 80, w: 84, h: 8 } : null,
    };
  }
  return { logo: brand.logo ? { x: 91, y: 90.5, w: 7, h: 7.5, corner: true } : null, name: null };
}
