import ParentHome from "./ParentHome";

/**
 * The parent's home.
 *
 * A thin server shell around one client island, and that split is the whole
 * client/server decision for this slice. The alternative — a server component
 * fetching its own route handlers with forwarded cookies — needs an absolute
 * origin this deployment has no server-side source for, and would still hand
 * the interactive half (confirm, deny, switch child) to a client component that
 * re-fetches anyway. One data path, in one place, in the browser.
 *
 * Consequence worth stating: the family's details arrive after the first paint,
 * so the island owns a loading state. That is the honest trade for keeping the
 * five endpoints the single contract that Android will reuse unchanged.
 */
export default function ParentPage() {
  return <ParentHome />;
}
