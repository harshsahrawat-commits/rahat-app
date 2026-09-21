import FamilyGate from "../FamilyGate";

/**
 * Every page under the parent's home stands behind the family gate.
 *
 * A route group, so the address stays /parent/children/… and the home at
 * /parent stays outside: the home is where a pending confirmation is answered,
 * and the gate is what sends an unanswered one back there.
 *
 * This layout holds no Supabase client and must never gain one — the session is
 * checked once, in app/parent/layout.tsx, and `parent-view.test.ts` names that
 * file as the only one allowed to.
 */
export default function FamilyLayout({ children }: { children: React.ReactNode }) {
  return <FamilyGate>{children}</FamilyGate>;
}
