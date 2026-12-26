import { describe, expect, it } from "vitest";
import { ACCEPT, checkDocuments, documentPath, fileProblem, inFormOrder, kindsFor, MAX_BYTES, notRecorded } from "./documents";

describe("documents on the admission form", () => {
  it("asks a child starting school only for a photo and birth certificate", () => {
    expect(kindsFor(true)).toEqual(["photo", "birth_certificate"]);
    expect(kindsFor(false)).toEqual(["photo", "birth_certificate", "report_card", "transfer_certificate"]);
  });

  it("takes JPEG, PNG and PDF up to 10 MB, and nothing else", () => {
    expect(ACCEPT).toBe("image/jpeg,image/png,application/pdf");
    expect(fileProblem({ type: "image/jpeg", size: 2_000_000 })).toBeNull();
    expect(fileProblem({ type: "application/pdf", size: MAX_BYTES })).toBeNull();
    expect(fileProblem({ type: "application/pdf", size: MAX_BYTES + 1 })).toBe("size");
    expect(fileProblem({ type: "image/heic", size: 1000 })).toBe("type");
    expect(fileProblem({ type: "image/png", size: 0 })).toBe("empty");
  });

  it("accepts a list numbered from 1 within each kind's limit, for the kinds the form asks for", () => {
    const ok = [
      { kind: "photo", n: 1, type: "image/jpeg", size: 1000 },
      { kind: "report_card", n: 1, type: "image/jpeg", size: 1000 },
      { kind: "report_card", n: 2, type: "application/pdf", size: 1000 },
    ];
    expect(checkDocuments(ok, false)).toEqual(ok);
    expect(checkDocuments(undefined, false)).toEqual([]);
    expect(checkDocuments(ok, true)).toBeNull();
    expect(checkDocuments([{ kind: "photo", n: 2, type: "image/jpeg", size: 1000 }], false)).toBeNull();
    expect(checkDocuments([{ kind: "report_card", n: 2, type: "image/jpeg", size: 1000 }], false)).toBeNull();
    expect(checkDocuments([{ kind: "report_card", n: 4, type: "image/jpeg", size: 1000 }], false)).toBeNull();
    expect(checkDocuments([{ kind: "photo", n: 1, type: "image/gif", size: 1000 }], false)).toBeNull();
    expect(checkDocuments([{ kind: "passport", n: 1, type: "image/jpeg", size: 1000 }], false)).toBeNull();
    expect(checkDocuments("photo", false)).toBeNull();
  });

  it("stores each file in its school's and application's folder", () => {
    expect(documentPath("s1", "a1", { kind: "birth_certificate", n: 2, type: "application/pdf" })).toBe("s1/a1/birth_certificate-2.pdf");
    expect(documentPath("s1", "a1", { kind: "photo", n: 1, type: "image/jpeg" })).toBe("s1/a1/photo-1.jpg");
  });

  it("lists documents in the form's order, the photo first, each kind's pages in turn", () => {
    const stored = [
      { kind: "report_card", n: 2 },
      { kind: "birth_certificate", n: 1 },
      { kind: "transfer_certificate", n: 1 },
      { kind: "report_card", n: 1 },
      { kind: "photo", n: 1 },
    ];
    expect(inFormOrder(stored).map((d) => `${d.kind}-${d.n}`)).toEqual([
      "photo-1",
      "birth_certificate-1",
      "report_card-1",
      "report_card-2",
      "transfer_certificate-1",
    ]);
    expect(stored[0]).toEqual({ kind: "report_card", n: 2 });
  });

  it("asks for the proof of each entry-level claim made, up to two pages each, and takes no proof that wasn't asked for (step 14)", () => {
    expect(kindsFor(true, ["address_proof", "alumni_proof"])).toEqual(["photo", "birth_certificate", "address_proof", "alumni_proof"]);
    const proof = { kind: "address_proof", n: 2, type: "application/pdf", size: 1000 };
    expect(checkDocuments([{ ...proof, n: 1 }, proof], true, ["address_proof"])).toHaveLength(2);
    expect(checkDocuments([{ ...proof, n: 3 }], true, ["address_proof"])).toBeNull();
    expect(checkDocuments([{ ...proof, n: 1 }], true)).toBeNull();
    expect(documentPath("s1", "a1", { kind: "community_proof", n: 1, type: "image/png" })).toBe("s1/a1/community_proof-1.png");
  });
});


describe("the papers a family is told did not arrive", () => {
  const links = [{ kind: "photo" as const, n: 1 }, { kind: "report_card" as const, n: 1 }, { kind: "report_card" as const, n: 2 }];

  it("are every one Rahat did not record, such as a broken photo it left out, and all of them when it could not say", () => {
    expect(notRecorded(links, [{ kind: "photo", n: 1 }, { kind: "report_card", n: 2 }])).toEqual([links[1]]);
    expect(notRecorded(links, links)).toEqual([]);
    expect(notRecorded(links, null)).toEqual(links);
  });
});
