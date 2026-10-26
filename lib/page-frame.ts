/**
 * The frame for Rahat's pages on a wide screen: the parent pages, the staff
 * pages beside the side menu, and the admin's set-up area.
 *
 * THE WEB VERSION USES THE WHOLE SCREEN (owner's rule, 2026-09-21). A family
 * page runs edge to edge inside these gutters instead of sitting in a centred
 * column with empty margins either side, and the width is spent on COLUMNS —
 * more months of the register in a row, sections side by side — never on
 * bigger or extra elements. What keeps a wide page from feeling cluttered is
 * held elsewhere and on purpose: sentences stay capped at a readable measure
 * (`PROSE`), and the space between sections stays generous.
 *
 * One definition, because a header and every page beneath it must line up on
 * the same left and right edge; two copies of these classes would drift. It
 * began as the parent pages' frame (app/parent) and moved here when the staff
 * header (since replaced by the side menu) and the admin area started using
 * it (step 2 of the school rebuild).
 *
 * The screens that ask ONE question (confirm your school, nothing linked yet,
 * couldn't load) are not pages in this sense and keep their narrow centred
 * column: a single sentence stretched across a monitor is harder to read, not
 * easier.
 *
 * Plain strings, written out in full, so Tailwind's source scan sees every class.
 */

/** Left and right gutters, growing with the screen. No max-width, by design. */
export const PAGE_GUTTER = "px-5 sm:px-8 lg:px-12 2xl:px-16";

/** The measure for running text inside a wide page. */
export const PROSE = "max-w-[60ch]";
