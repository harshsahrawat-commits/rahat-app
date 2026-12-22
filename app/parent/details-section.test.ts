// Whose contact email a family may change on their child's page (the review of
// #1560; the families plan, reading 5): it is kept on the parent whose
// sign-in is in use, so another parent's row offers no Add, Change or Remove.
// Otherwise Pooja would type Rajesh's address on his row and it would be saved
// as her own.

import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { FamilyParent } from "@/lib/parent/details";
import { ParentBlock } from "./DetailsSection";

const pooja: FamilyParent = { id: "g-pooja", name: "Pooja Test", relation: "mother", phone: null, pan: null, bloodGroup: null, speaksFor: true, you: true, contactEmail: "pooja.work@mail.test" };
/** Aarav's father, with no sign-in of his own, whose other details Pooja's sign-in may change. */
const rajesh: FamilyParent = { id: "g-rajesh", name: "Rajesh Test", relation: "father", phone: null, pan: null, bloodGroup: null, speaksFor: true, you: false, contactEmail: null };

/** The "Contact email" row of a parent as Pooja's sign-in sees it; null when there is none. */
function contactRow(parent: FamilyParent): string | null {
  const html = renderToStaticMarkup(
    createElement(ParentBlock, {
      parent,
      mayChange: true,
      editing: null,
      setEditing: () => {},
      form: { speakers: [pooja, rajesh], speaker: pooja, onCancel: () => {} },
      save: async () => ({ ok: false as const, error: "", field: null }) as never,
      contactEmail: async () => ({ ok: true as const, email: null }),
    }),
  );
  return html.match(/<div role="group" aria-labelledby="contact-email-[^"]*">.*?<\/div>/s)?.[0] ?? null;
}
const buttons = (html: string) => [...html.matchAll(/<button[^>]*>([^<]*)<\/button>/g)].map((m) => m[1]);

describe("the contact email on the family's page", () => {
  it("Pooja may change or remove her own", () => {
    expect(buttons(contactRow(pooja)!)).toEqual(["Change", "Remove"]);
  });

  it("on Rajesh's row she is offered nothing: with no contact email it has no such row, and with one it only shows", () => {
    expect(contactRow(rajesh)).toBeNull();
    const shown = contactRow({ ...rajesh, contactEmail: "rajesh@mail.test" })!;
    expect(shown).toContain("rajesh@mail.test");
    expect(buttons(shown)).toEqual([]);
  });
});
