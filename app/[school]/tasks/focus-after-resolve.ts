/**
 * Where the keyboard's focus goes when a task is done (issue #121).
 *
 * A resolved task leaves the list at the next refresh, and the control that had
 * the focus leaves with it, which drops the focus to the top of the page: a
 * keyboard or screen-reader user would have to tab back through everything
 * after each form. So the focus moves on first: to the same kind of control in
 * the next row, else in the row before (the task was the last one), else to the
 * page's heading (it was the only one). Browser only; called from a click.
 */

/** The Tasks page's heading, the last place the focus can go. */
export const TASKS_HEADING_ID = "tasks-heading";

/** What the focus looks for in a neighbouring row. */
export const NEXT_TASK = {
  /** A document's card: its heading. */
  group: "[data-task-heading]",
  /** A committed form to double-check: its "Mark reviewed" button. */
  review: "[data-task-review]",
  /** An unfinished check: its "Run the check" button. */
  rerun: "[data-task-rerun]",
  /** A document Rahat couldn't read: its "Try again" button. */
  unread: "[data-task-unread]",
} as const;

export function focusAfterResolve(from: Element | null, selector: string): void {
  const row = from?.closest("li");
  const target =
    row?.nextElementSibling?.querySelector<HTMLElement>(selector) ??
    row?.previousElementSibling?.querySelector<HTMLElement>(selector) ??
    document.getElementById(TASKS_HEADING_ID);
  target?.focus();
}
