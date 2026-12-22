/**
 * One time the school asks its families to choose clubs, as the admin reads it
 * on School set-up › Club choices (docs/school-architecture.md, "Families
 * choose the clubs"): how many families have answered, how often each club is
 * a first, a second and a third choice, and who has not answered yet.
 *
 * The rows are those of club_round_children() (migration 20261223230000),
 * which alone decides which clubs a child is offered, what his family chose
 * last and whether that still is an answer.
 *
 * Pure: no Supabase, no React.
 */

export type RoundChild = {
  id: string;
  name: string;
  admissionNo: string | null;
  /** "8-A" today; null for a child in no Section. */
  section: string | null;
  /** A parent of the child signs in to Rahat. */
  onRahat: boolean;
  offered: string[];
  /** As the family gave them, first choice first, a closed club still in its place; empty for no club this time, null before any answer. */
  clubs: string[] | null;
  /** The answer still stands: every club in it is on offer. */
  answered: boolean;
  /** The round's clubs the child is in today. */
  nowIn: string[];
  /** The child's place in the order full clubs give their places by, 1 for the first; null while families may still choose, for one with no club to choose, and where the school gives every place itself. */
  turn: number | null;
};

/** How many families have a club first, second and third. */
export type ClubCount = { choices: [number, number, number] };

export type RoundCounts = {
  asked: number;
  answered: number;
  /** Of those who have not answered: no parent of the child signs in yet. */
  notOnRahat: number;
  clubs: Map<string, ClubCount>;
};

export function countRound(children: readonly RoundChild[]): RoundCounts {
  const clubs = new Map<string, ClubCount>();
  const of = (id: string) => {
    const had = clubs.get(id);
    if (had) return had;
    const count: ClubCount = { choices: [0, 0, 0] };
    clubs.set(id, count);
    return count;
  };
  for (const c of children) {
    (c.clubs ?? []).forEach((id, i) => {
      // A club that has closed, or is no longer for his Class, is nobody's choice.
      if (i < 3 && c.offered.includes(id)) of(id).choices[i]! += 1;
    });
  }
  return {
    asked: children.length,
    answered: children.filter((c) => c.answered).length,
    notOnRahat: children.filter((c) => !c.answered && !c.onRahat).length,
    clubs,
  };
}

export type NotAnswered = { section: string | null; children: { id: string; name: string; onRahat: boolean }[] };

/** The children whose families have not answered, Section by Section, in the order of the Classes the rows come in. */
export function notAnsweredBySection(children: readonly RoundChild[]): NotAnswered[] {
  const sections = new Map<string | null, NotAnswered>();
  for (const c of children) {
    if (c.answered) continue;
    const at = sections.get(c.section) ?? { section: c.section, children: [] };
    at.children.push({ id: c.id, name: c.name, onRahat: c.onRahat });
    sections.set(c.section, at);
  }
  const none = sections.get(null);
  sections.delete(null);
  return [...sections.values(), ...(none ? [none] : [])];
}
