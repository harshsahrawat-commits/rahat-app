// Whose contact email a family may change on their child's page (the review of
// #1560; the families plan, reading 5): it is kept on the parent whose
// sign-in is in use, so another parent's row offers no Add, Change or Remove.
// Otherwise Pooja would type Rajesh's address on his row and it would be saved
// as her own.

import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { FamilyParent } from "@/lib/parent/details";
import { Details, ParentBlock } from "./DetailsSection";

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

describe("the Confirmation box on the family's page", () => {
  const child = { fullName: "Arjun Test", admissionNo: "DEV-009" } as unknown as Parameters<typeof Details>[0]["child"];
  /** Arjun's page on 5 April, when a new session has begun and the office had a check open; or once Pooja has confirmed, with nothing asked. */
  function page(mayChange: boolean, confirmed = false): string {
    return renderToStaticMarkup(
      createElement(Details, {
        details: {
          fullName: "Arjun Test", dateOfBirth: null, fatherName: null, motherName: null, aadhaar: null, gender: "boy", socialCategory: null, address: null,
          parents: [pooja], emergencyContacts: [], changes: [],
          health: { blood_group: null, conditions: null, allergies: null, medicines: null },
        },
        today: "2027-04-05",
        confirmation: confirmed
          ? { neededSince: "2027-03-31T18:30:00Z", confirmedAt: "2027-04-02T05:00:00Z", byName: "Pooja Test", byRelation: "mother", reason: null }
          : { neededSince: "2027-03-31T18:30:00Z", confirmedAt: null, byName: null, byRelation: null, reason: null },
        checks: confirmed ? [] : [{ id: "k1", field: "address", note: null, askedBy: "Mrs Gupta", askedAt: "2027-03-20T05:00:00Z" }],
        child, schoolName: "Test School", mayChange, editing: null, setEditing: () => {}, who: null, showAll: false,
        onShowAll: () => {}, onSwitch: () => {},
        save: async () => ({ ok: false as const, error: "", field: null }) as never,
        contactEmail: async () => ({ ok: true as const, email: null }),
      }),
    );
  }

  it("while Arjun is at the school his mother reads Unconfirmed, the office's ask and Confirm", () => {
    const html = page(true);
    expect(html).toContain("Unconfirmed");
    expect(html).toContain("Mrs Gupta asked you to check: Address");
    expect(buttons(html)).toContain("Confirm");
    expect(html).toContain("Still empty: Birth date, Category");
  });

  it("once Pooja has confirmed with the category left empty and nothing is asked, it says who confirmed and no longer what is empty", () => {
    const html = page(true, true);
    expect(html).toContain("Confirmed by Pooja Test (mother), 2 April 2027");
    expect(html).not.toContain("Still empty");
    expect(buttons(html)).not.toContain("Confirm");
  });

  it("after Arjun's last day, 31 March, it is gone: she could not confirm, so nothing says she should", () => {
    const html = page(false);
    expect(html).toContain("Arjun Test");
    expect(html).not.toContain("Unconfirmed");
    expect(html).not.toContain("asked you to check");
    expect(html).not.toContain("Still empty");
  });
});
