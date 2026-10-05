import { describe, expect, it } from "vitest";
import { pickKnownParents, type GuardianRow } from "./known-parents";

const guardian = (id: string, email: string | null, phone: string | null, created_at = "2026-04-01T00:00:00Z"): GuardianRow => ({
  id,
  full_name: `Guardian ${id}`,
  email,
  phone,
  created_at,
});

describe("parents the school already has", () => {
  it("offers the guardian with the same email, ignoring case, or the same phone", () => {
    const people = [
      { id: "mother", email: "Pooja@Example.test", phone: null },
      { id: "father", email: null, phone: "9800000002" },
      { id: "guardian", email: "new@example.test", phone: "9811111111" },
    ];
    const known = [guardian("g1", "pooja@example.test", null), guardian("g2", null, "9800000002")];
    expect(pickKnownParents(people, known)).toEqual([
      { personId: "mother", guardianId: "g1", by: "email" },
      { personId: "father", guardianId: "g2", by: "phone" },
    ]);
  });

  it("prefers the same email and phone, then the email, then the phone, and the earliest recorded", () => {
    const person = [{ id: "mother", email: "pooja@example.test", phone: "9800000001" }];
    expect(
      pickKnownParents(person, [
        guardian("phone-only", null, "9800000001", "2026-01-01T00:00:00Z"),
        guardian("email-later", "pooja@example.test", null, "2026-06-01T00:00:00Z"),
        guardian("email-earlier", "pooja@example.test", null, "2026-05-01T00:00:00Z"),
      ]),
    ).toEqual([{ personId: "mother", guardianId: "email-earlier", by: "email" }]);
    expect(pickKnownParents(person, [guardian("email", "pooja@example.test", null), guardian("both", "pooja@example.test", "9800000001")])).toEqual([
      { personId: "mother", guardianId: "both", by: "both" },
    ]);
  });

  it("offers a guardian for one person only, and nothing when nothing matches", () => {
    const family = [
      { id: "father", email: "family@example.test", phone: null },
      { id: "mother", email: "family@example.test", phone: null },
    ];
    expect(pickKnownParents(family, [guardian("g1", "family@example.test", null)])).toEqual([{ personId: "father", guardianId: "g1", by: "email" }]);
    expect(pickKnownParents([{ id: "mother", email: null, phone: null }], [guardian("g1", null, null)])).toEqual([]);
  });
});
