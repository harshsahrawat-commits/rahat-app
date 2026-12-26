// A page sends a person on with <MoveOn href="..." /> in place of redirect()
// (MoveOnNow.tsx says why). This part runs on the server and gives each answer
// a key of its own. Without one, a second press on the same menu item while
// "One moment…" showed left the person there for good: the press dropped the
// move under way, the server's new answer updated the same component, and that
// one thought it had already sent them (#1674).

import MoveOnNow from "@/components/app/MoveOnNow";

export default function MoveOn(props: { href: string }) {
  return <MoveOnNow key={crypto.randomUUID()} {...props} />;
}
