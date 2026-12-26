// "Families who haven't done it" on a notice's page, drawn as the sender, the
// principal or the admin sees it (should-have a80): beside a family still to
// sign the notice's form, "Signed on paper"; beside one that signed already
// and owes only the file the notice also asks for, where it signed, in place
// of the button. Whose slip the person may record, and where each family
// signed, is paper_form_families()'s answer (lib/documents/signing/paper-forms.ts,
// proven on a real database in the tenant-isolation suite); this draws it.

import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { WAITING_FAMILIES_WORDS, type WaitingFamily } from "@/lib/notices/waiting-families";

// The slip's form calls Rahat's server and storage only when a person presses Save.
vi.mock("@/app/actions/paper-forms", () => ({ paperSlipLink: vi.fn(), recordPaperForm: vi.fn(), markPaperFormMistake: vi.fn() }));
vi.mock("@/lib/supabase/client", () => ({ createClient: vi.fn() }));

import WaitingFamilies from "./WaitingFamilies";

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const TRIP = id(1);
const AARAV = id(11);
const KABIR = id(12);
const DIYA = id(13);

const family = (studentId: string, name: string, sectionLabel: string): WaitingFamily => ({ studentId, name, sectionId: sectionLabel, sectionLabel, onRahat: true });
const families = [family(AARAV, "Aarav Test", "4-A"), family(KABIR, "Kabir Test", "4-A"), family(DIYA, "Diya Test", "4-B")];

/** Each family's line on the page, by the child's name. */
function lines(html: string): Map<string, string> {
  const out = new Map<string, string>();
  for (const m of html.matchAll(/<li[^>]*>(.*?)<\/li>/gs)) {
    const name = m[1].match(/(Aarav|Kabir|Diya) Test/)?.[0];
    if (name) out.set(name, m[1]);
  }
  return out;
}
const buttonsIn = (line: string) => [...line.matchAll(/<button[^>]*>([^<]*)<\/button>/g)].map((m) => m[1]);

describe("Families who haven't done it, on a trip notice whose form families sign and that also asks for a file", () => {
  const html = renderToStaticMarkup(
    createElement(WaitingFamilies, {
      school: "sunrise",
      families,
      grouped: true,
      canMessage: () => true,
      paper: { noticeId: TRIP, families: new Map([[AARAV, null], [KABIR, "rahat" as const], [DIYA, "paper" as const]]) },
    }),
  );
  const drawn = lines(html);

  it("shows Signed on paper beside Aarav alone, who has not signed", () => {
    expect(buttonsIn(drawn.get("Aarav Test")!)).toEqual(["Signed on paper"]);
    expect(buttonsIn(drawn.get("Kabir Test")!)).toEqual([]);
    expect(buttonsIn(drawn.get("Diya Test")!)).toEqual([]);
  });

  it("says Kabir signed on Rahat and Diya on paper, each with the file still to come", () => {
    expect(drawn.get("Kabir Test")).toContain("Signed on Rahat; file to come");
    expect(drawn.get("Kabir Test")).not.toContain("Signed on paper; file to come");
    expect(drawn.get("Diya Test")).toContain("Signed on paper; file to come");
    expect(drawn.get("Diya Test")).not.toContain("Signed on Rahat; file to come");
  });

  it("offers no Signed on paper to someone who follows none of these families' answers", () => {
    const none = renderToStaticMarkup(createElement(WaitingFamilies, { school: "sunrise", families, grouped: true, canMessage: () => true, paper: null }));
    expect(none).not.toContain("Signed on paper");
    expect(none).toContain("Aarav Test");
  });
});

describe("Families who haven't done it, on a notice to the Chess Club that Sunita (teacher in charge of it) sent", () => {
  const waiting = [...families, { ...family(id(14), "Rohan Test", "8-B"), onRahat: false }];
  const html = renderToStaticMarkup(
    createElement(WaitingFamilies, { school: "sunrise", families: waiting, grouped: false, canMessage: (f) => f.studentId === KABIR || f.studentId === id(14), paper: null }),
  );

  it("offers Message family beside Kabir, whom she teaches, and not beside Aarav or Diya, whom she only has in the club", () => {
    expect([...html.matchAll(/href="([^"]*)"/g)].map((m) => m[1])).toEqual([`/sunrise/messages/new?child=${KABIR}`]);
    expect(lines(html).get("Kabir Test")).toContain("Message family");
    expect(lines(html).get("Aarav Test")).not.toContain("Message family");
    expect(lines(html).get("Diya Test")).not.toContain("Message family");
  });

  it("offers no link to a family that is not on Rahat, though she may write to it, and says so in its place", () => {
    const rohan = [...html.matchAll(/<li[^>]*>(.*?)<\/li>/gs)].map((m) => m[1]!).find((l) => l.includes("Rohan Test"))!;
    expect(rohan).toContain(WAITING_FAMILIES_WORDS.offRahat);
    expect(rohan).not.toContain("Message family");
  });
});
