import ConsentChange from "../ConsentChange";

export const metadata = { title: "Consent — Rahat" };

/**
 * The consent page again, to change the answer for one child (?child=). Not
 * under the family gate: a parent whose "Don't agree" closed the family's
 * pages changes it here (docs/parents-consent.md). The first time, the page
 * opens by itself on the parent's home (ParentHome.tsx).
 */
export default async function ConsentChangePage({ searchParams }: { searchParams: Promise<{ child?: string | string[] }> }) {
  const { child } = await searchParams;
  return <ConsentChange studentId={typeof child === "string" ? child : null} />;
}
