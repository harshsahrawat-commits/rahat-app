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
