/**
 * The school's look in its documents (the documents' core, pull request 7;
 * the owner's choices of 2 November 2026): the letterhead, set by the admin
 * in School set-up › Documents and kept in document_settings.letterhead, and
 * the issue number's prefix. Shared by the settings page, the editor's page,
 * the PDF and the Word and text downloads, so the letterhead is drawn the
 * same everywhere. No server or browser code here.
 *
 * Three letterhead layouts, each taken from real school paper:
 *   - centred: the logo above the school's name and its lines, all centred,
 *     the way NCERT's Holistic Progress Cards open (parakh.ncert.gov.in/hpc);
 *   - two logos: the board's logo on the left, the school's on the right and
 *     the name between them, as CBSE circular Acad-14/2017 asked of report
 *     cards for Classes 6 to 9 (the school uploads the board's logo itself;
 *     Rahat ships none);
 *   - logo on the left, the name and lines beside it, as many Indian
 *     schools' letterheads are.
 * The presets need not match those documents exactly (the owner, 11:51 UTC):
 * nothing legal hangs on them, and pull request 8 reads a school's own
 * letterhead from an upload.
 *
 * Until the admin saves one, a school's letterhead is its name, centred, so
 * every document can carry a letterhead from the first day.
 */

/**
 * A logo as a page holds it: a PNG, JPEG or WebP picture inside the page. The
 * editor's own PICTURE_PREFIX (editor/schema.ts), copied so this file keeps
 * Tiptap out of the settings page; look.test.ts holds the two together.
 */
export const LOGO_PREFIX = /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/]+=*$/;

export const LETTERHEAD_PRESETS = ["centred", "two_logos", "logo_left"] as const;
export type LetterheadPreset = (typeof LETTERHEAD_PRESETS)[number];

export const LETTERHEAD_LIMITS = { name: 120, line: 150, lines: 3 } as const;

/** The letterhead as document_settings.letterhead keeps it (version 1). */
export type LetterheadSettings = {
  preset: LetterheadPreset;
  /** The name as the letterhead prints it; null prints the school's name as Rahat has it. */
  name: string | null;
  /** Up to three lines under the name: the address, the affiliation number, the phone and email. */
  lines: string[];
  /** The board's logo for the two-logo layout: a picture the admin uploaded (files, the logos folder). */
  boardLogoFileId: string | null;
};

export const DEFAULT_LETTERHEAD: LetterheadSettings = { preset: "centred", name: null, lines: [], boardLogoFileId: null };

/** What a page draws: the letterhead's words, and its logos as data addresses. */
export type LetterheadView = {
  preset: LetterheadPreset;
  name: string;
  lines: string[];
  /** The school's logo. */
  logo: string | null;
  /** The board's logo, drawn only in the two-logo layout. */
  boardLogo: string | null;
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** One line of text as the letterhead keeps it: spaces folded, no control characters, trimmed. */
export function cleanLine(value: unknown): string {
  return typeof value === "string"
    ? value
        .replace(/[\u0000-\u001f\u007f]/g, " ")
        .replace(/\s+/g, " ")
        .trim()
    : "";
}

export function isLetterheadPreset(value: unknown): value is LetterheadPreset {
  return typeof value === "string" && (LETTERHEAD_PRESETS as readonly string[]).includes(value);
}

/**
 * The saved letterhead, read leniently: whatever is missing or not of its
 * kind falls back to the default, so a page always has a letterhead to draw.
 */
export function readLetterheadSettings(json: unknown): LetterheadSettings {
  if (typeof json !== "object" || json === null || Array.isArray(json)) return DEFAULT_LETTERHEAD;
  const j = json as Record<string, unknown>;
  const name = cleanLine(j.name).slice(0, LETTERHEAD_LIMITS.name);
  const lines = (Array.isArray(j.lines) ? j.lines : [])
    .map((l) => cleanLine(l).slice(0, LETTERHEAD_LIMITS.line))
    .filter(Boolean)
    .slice(0, LETTERHEAD_LIMITS.lines);
  const board = typeof j.boardLogoFileId === "string" && UUID.test(j.boardLogoFileId) ? j.boardLogoFileId.toLowerCase() : null;
  return { preset: isLetterheadPreset(j.preset) ? j.preset : "centred", name: name || null, lines, boardLogoFileId: board };
}

/** The letterhead as document_settings.letterhead keeps it. */
export function letterheadJson(s: LetterheadSettings): { v: 1; preset: LetterheadPreset; name: string | null; lines: string[]; boardLogoFileId: string | null } {
  return { v: 1, preset: s.preset, name: s.name, lines: s.lines, boardLogoFileId: s.boardLogoFileId };
}

export type LetterheadInput = { preset: unknown; name: unknown; lines: unknown; boardLogoFileId: unknown };
export type LetterheadCheck =
  | { ok: true; value: LetterheadSettings }
  | { ok: false; field: "preset" | "name" | "lines" | "boardLogo"; reason: "not_an_option" | "too_long" | "too_many" | "not_a_file" };

/** What the admin typed, checked strictly: a refusal names the field, so the page can point at it. */
export function checkLetterhead(input: LetterheadInput): LetterheadCheck {
  if (!isLetterheadPreset(input.preset)) return { ok: false, field: "preset", reason: "not_an_option" };
  const name = cleanLine(input.name);
  if (name.length > LETTERHEAD_LIMITS.name) return { ok: false, field: "name", reason: "too_long" };
  if (!Array.isArray(input.lines)) return { ok: false, field: "lines", reason: "not_an_option" };
  const lines = input.lines.map(cleanLine).filter(Boolean);
  if (lines.length > LETTERHEAD_LIMITS.lines) return { ok: false, field: "lines", reason: "too_many" };
  if (lines.some((l) => l.length > LETTERHEAD_LIMITS.line)) return { ok: false, field: "lines", reason: "too_long" };
  const board = input.boardLogoFileId;
  if (board !== null && board !== undefined && !(typeof board === "string" && UUID.test(board))) {
    return { ok: false, field: "boardLogo", reason: "not_a_file" };
  }
  return {
    ok: true,
    value: { preset: input.preset, name: name || null, lines, boardLogoFileId: typeof board === "string" ? board.toLowerCase() : null },
  };
}

/** The letterhead a page draws from the saved settings, the school's name and its logos. */
export function letterheadView(
  s: LetterheadSettings,
  d: { schoolName: string; logo: string | null; boardLogo: string | null },
): LetterheadView {
  const picture = (src: string | null) => (src && LOGO_PREFIX.test(src) ? src : null);
  return {
    preset: s.preset,
    name: s.name ?? (cleanLine(d.schoolName).slice(0, LETTERHEAD_LIMITS.name) || "Your school"),
    lines: s.lines,
    logo: picture(d.logo),
    boardLogo: s.preset === "two_logos" ? picture(d.boardLogo) : null,
  };
}

const escape = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c] as string);

function logoHtml(src: string | null, alt: string): string {
  // A data address checked against LOGO_PREFIX, so the page asks nothing of the network.
  return src && LOGO_PREFIX.test(src)
    ? `<img class="rahat-lh-logo" src="${src}" alt="${escape(alt)}">`
    : '<span class="rahat-lh-gap"></span>';
}

/**
 * The letterhead as HTML: the same markup on the settings page's preview,
 * the editor's page and the printed page, styled by LETTERHEAD_CSS. Every
 * word is escaped, and a logo is only ever a picture held inside the page.
 */
export function letterheadHtml(view: LetterheadView): string {
  const words =
    `<div class="rahat-lh-words"><div class="rahat-lh-name">${escape(view.name)}</div>` +
    view.lines.map((l) => `<div class="rahat-lh-line">${escape(l)}</div>`).join("") +
    "</div>";
  const school = logoHtml(view.logo, "The school's logo");
  if (view.preset === "two_logos") {
    return `<div class="rahat-lh rahat-lh-two">${logoHtml(view.boardLogo, "The board's logo")}${words}${school}</div>`;
  }
  if (view.preset === "logo_left") {
    return view.logo ? `<div class="rahat-lh rahat-lh-left">${school}${words}</div>` : `<div class="rahat-lh rahat-lh-left rahat-lh-bare">${words}</div>`;
  }
  return `<div class="rahat-lh rahat-lh-centred">${view.logo ? school : ""}${words}</div>`;
}

/** The letterhead's measurements, shared with the Word download (word.ts). */
export const LETTERHEAD_SIZES = {
  name: "18pt",
  line: "10pt",
  /** The tallest a logo stands, and the widest a side logo is. */
  logoHeightMm: 22,
  sideLogoWidthMm: 24,
  centredLogoWidthMm: 40,
} as const;

/**
 * The letterhead's style, the same on screen and on paper. Sizes are in
 * points and millimetres, so the editor's A4 page and the printed page agree.
 */
export const LETTERHEAD_CSS = `
.rahat-lh { display: grid; align-items: center; column-gap: 4mm; margin: 0 0 6mm; padding: 0 0 3mm; border-bottom: 1.5pt solid currentColor; line-height: 1.25; white-space: normal; }
.rahat-lh-centred { grid-template-columns: minmax(0, 1fr); justify-items: center; row-gap: 2mm; text-align: center; }
.rahat-lh-two { grid-template-columns: ${LETTERHEAD_SIZES.sideLogoWidthMm}mm minmax(0, 1fr) ${LETTERHEAD_SIZES.sideLogoWidthMm}mm; text-align: center; }
.rahat-lh-left { grid-template-columns: ${LETTERHEAD_SIZES.sideLogoWidthMm}mm minmax(0, 1fr); text-align: left; }
.rahat-lh-left.rahat-lh-bare { grid-template-columns: minmax(0, 1fr); }
.rahat-lh-logo { display: block; justify-self: center; width: auto; height: auto; max-width: 100%; max-height: ${LETTERHEAD_SIZES.logoHeightMm}mm; object-fit: contain; }
.rahat-lh-centred .rahat-lh-logo { max-width: ${LETTERHEAD_SIZES.centredLogoWidthMm}mm; }
.rahat-lh-gap { display: block; }
.rahat-lh-name { font-size: ${LETTERHEAD_SIZES.name}; font-weight: 700; }
.rahat-lh-line { font-size: ${LETTERHEAD_SIZES.line}; margin-top: 1mm; }
`;

/** The letterhead in a plain-text download: its name and lines, then a blank line. */
export function letterheadText(view: LetterheadView): string {
  return [view.name, ...view.lines].join("\n");
}

// ─── the issue number ───────────────────────────────────────────────────────

/** The kinds a school issues, with the code each carries in its number (documents_kind_code()). */
export const ISSUE_KINDS = [
  { kind: "report_card", code: "RC", name: "Report card" },
  { kind: "certificate", code: "CT", name: "Certificate" },
  { kind: "circular", code: "CR", name: "Circular" },
  { kind: "letter", code: "LT", name: "Letter" },
] as const;

/** A prefix as document_settings keeps it: two to ten capital letters or digits. */
export const PREFIX_PATTERN = /^[A-Z0-9]{2,10}$/;

/** What the admin typed, as a prefix: capitals, without spaces. */
export function normalisePrefix(value: unknown): string {
  return typeof value === "string" ? value.replace(/\s+/g, "").toUpperCase() : "";
}

/** The first number of a kind this session: PREFIX/CODE/SESSION/0001, as start_issue() numbers it. */
export function sampleNumber(prefix: string, code: string, sessionName: string): string {
  return `${prefix}/${code}/${sessionName}/0001`;
}
