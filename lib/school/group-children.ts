/**
 * Choosing who is in a club or a team (app/[school]/clubs/[studentGroupId]/children/):
 * what is ticked and not saved yet. Nothing here saves;
 * change_student_group_children() does, and it decides who may (migration
 * 20261223080000). Pure, so it is tested in the file beside this one.
 */

/** A tick changed on the page, by child. A child not here keeps what is saved. */
export type Ticks = Readonly<Record<string, boolean>>;

/** Whether the page shows a child as in the group: the tick, or else what is saved. */
export function isTicked(child: { id: string; inIt: boolean }, ticks: Ticks): boolean {
  return Object.hasOwn(ticks, child.id) ? ticks[child.id]! : child.inIt;
}

export type GroupChange = { student: string; joins: boolean };

/** The ticks that differ from what is saved, in the children's order. */
export function unsavedChildren(children: readonly { id: string; inIt: boolean }[], ticks: Ticks): GroupChange[] {
  return children.flatMap((c) => (isTicked(c, ticks) === c.inIt ? [] : [{ student: c.id, joins: !c.inIt }]));
}
