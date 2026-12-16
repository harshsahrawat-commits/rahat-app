/**
 * Whether "Shouldn't have gone" shows under something Rahat told a family
 * (a note's line or a pattern line). Harsh decided on 16 December 2026
 * (answer a) that only the child's Class teacher and the admin may press it;
 * everyone else sees what was told with no button. The database decides who
 * may (may_mark_telling_wrong(), migration 20261216130000, which the child's
 * page asks once); this only puts that answer beside the telling's own state,
 * so NoteItem and RahatLines show the button by one rule.
 */

/** The parts of a telling that decide the button: Rahat sent it on its own, and nobody has marked it yet. */
export type TellingForButton = { byRahat: boolean; wrongAt: string | null };

export function showsShouldntHaveGone(told: TellingForButton | null | undefined, mayMark: boolean): boolean {
  return Boolean(told && told.byRahat && !told.wrongAt && mayMark);
}

/** The database's answer as the page receives it: only a plain yes lets the button show. */
export function mayMarkFromAnswer(answer: unknown): boolean {
  return answer === true;
}
