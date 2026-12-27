/**
 * How the parts of Your bus look: large type and buttons a thumb finds without
 * a second look, because this page is used standing in a moving bus.
 */

const BUTTON = "inline-flex min-h-[52px] items-center justify-center rounded-md border px-4 text-[18px] font-medium disabled:cursor-not-allowed disabled:opacity-60";
export const FILLED = `${BUTTON} border-primary bg-primary text-on-primary hover:bg-primary-hover`;
export const OUTLINED = `${BUTTON} border-edge bg-bg text-text hover:border-muted`;
/** The two journeys, and All or To come: one of them is always pressed. */
export const choice = (pressed: boolean) => (pressed ? FILLED : OUTLINED);
export const BOX = "min-h-[52px] w-full rounded-md border border-edge bg-bg px-4 py-2 text-[18px] text-text focus:outline-none focus-visible:outline-2 focus-visible:outline-primary focus-visible:outline-offset-2";
export const LABEL = "text-[16px] font-medium text-text";
export const NOTE = "text-[16px] text-muted";
export const CARD = "min-w-0 rounded-xl border border-border bg-surface p-4";
export const TITLE = "break-words font-heading font-semibold text-text text-[22px]";
