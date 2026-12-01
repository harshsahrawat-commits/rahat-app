import { describe, expect, it } from "vitest";
import { signingToDos } from "./signing-reads";

/**
 * The person's signing items as Waiting for you lists them: theirs to sign or
 * complete from signings_waiting_for_me(), and, read apart, a place on their
 * own signing a leaver held that someone else signs now (signings_passed_for_me(), L7a).
 */

const row = (over: Partial<Parameters<typeof signingToDos>[0][number]>) => ({
  signing_id: "s1",
  issue_id: "i1",
  number: "TC/2026/12",
  title: "Transfer certificate, Aarav Mehta",
  waiting_for: "sign",
  role_label: "Class teacher",
  sent_by_name: "Asha Nair",
  sent_at: "2026-11-30T05:00:00Z",
  ...over,
});

describe("the person's signing items", () => {
  it("tells the principal that Mrs Sharma's place on Aarav's TC passed, without asking her to sign it, beside a signing that is hers to sign", () => {
    const items = signingToDos(
      [row({ signing_id: "s2", title: "Bonafide certificate, Riya", sent_at: "2026-11-29T05:00:00Z" })],
      [row({ waiting_for: "passed" })],
    );
    expect(items.map((i) => [i.signingId, i.waitingFor])).toEqual([
      ["s2", "sign"],
      ["s1", "passed"],
    ]);
  });

  it("when the admin who sent Aarav's TC now signs Mrs Sharma's place themselves, they see one item, Sign, not also a note that someone else signs it", () => {
    const items = signingToDos([row({})], [row({ waiting_for: "passed" })]);
    expect(items.map((i) => [i.signingId, i.waitingFor])).toEqual([["s1", "sign"]]);
  });

  it("keeps Complete for a signing everyone has signed, and names a colleague whose name is gone as A colleague", () => {
    const [item] = signingToDos([row({ waiting_for: "complete", role_label: null, sent_by_name: null })], []);
    expect(item).toMatchObject({ waitingFor: "complete", role: null, sentByName: "A colleague" });
  });
});
