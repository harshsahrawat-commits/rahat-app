import { describe, expect, it } from "vitest";
import {
  checkEntry,
  chosenGroup,
  claimedPoints,
  claimsAsked,
  emptyEntryDraft,
  entryLocality,
  groupChoices,
  proofsFor,
  proofsOfClaims,
  restoreEntryDraft,
  schemeMax,
  toEntry,
  TYPED,
  type EntryDraft,
  type PublicEntryClass,
  type PublicEntryScheme,
} from "./entry-claims";

const NEAR = "00000000-0000-4000-8000-0000000000b1";
const FAR = "00000000-0000-4000-8000-0000000000b2";
const PITAMPURA = "00000000-0000-4000-8000-0000000000c1";
const ROHINI = "00000000-0000-4000-8000-0000000000c2";

// A scheme like those Delhi schools published for 2026-27: distance in bands,
// a sibling, a parent who studied here, first or second child, girl child.
const scheme: PublicEntryScheme = {
  stage: "open",
  forms_open: "2026-12-04",
  forms_close: "2026-12-27",
  first_list: "2027-01-23",
  closing: "2027-03-19",
  steps: [],
  criteria: [
    {
      kind: "distance",
      label: "Distance from home",
      answer: "bands",
      community: null,
      options: [
        { id: NEAR, label: "Up to 2 km", choice: null, points: 60 },
        { id: FAR, label: "2 to 5 km", choice: null, points: 50 },
      ],
    },
    { kind: "sibling", label: "A brother or sister studies here", answer: "yes", community: null, options: [{ id: "o-sib", label: "Yes", choice: null, points: 20 }] },
    { kind: "girl_child", label: "Girl child", answer: "yes", community: null, options: [{ id: "o-girl", label: "Yes", choice: null, points: 5 }] },
    {
      kind: "birth_order",
      label: "First or second child",
      answer: "choice",
      community: null,
      options: [
        { id: "o-first", label: "First child", choice: "first", points: 10 },
        { id: "o-second", label: "Second child", choice: "second", points: 5 },
      ],
    },
  ],
  localities: [
    { id: PITAMPURA, name: "Pitampura", option_id: NEAR },
    { id: ROHINI, name: "Rohini", option_id: FAR },
  ],
};

// Modern School's way: sibling and alumni seats by lottery; alumni earns no points here.
const nursery: PublicEntryClass = {
  seats: 150,
  lottery: 38,
  general: { seats: 33, fill: "points" },
  groups: [
    { kind: "sibling", seats: 22, fill: "lottery" },
    { kind: "alumni", seats: 22, fill: "lottery" },
  ],
};

const draft = (over: Partial<EntryDraft> = {}): EntryDraft => ({ ...emptyEntryDraft(), ...over });

describe("what the scheme asks", () => {
  it("asks every criterion but distance and girl child, then the groups no criterion covers", () => {
    expect(claimsAsked(scheme, nursery).map((c) => [c.kind, c.criterion?.kind ?? null])).toEqual([
      ["sibling", "sibling"],
      ["birth_order", "birth_order"],
      ["alumni", null],
    ]);
  });

  it("gives the most a child can get", () => {
    expect(schemeMax(scheme)).toBe(95);
  });
});

describe("the points the answers would earn", () => {
  it("counts the locality's band, each claim made, the choice and a girl's points", () => {
    const d = draft({ localityId: PITAMPURA, claims: { sibling: { on: true, choice: "", details: {} }, birth_order: { on: false, choice: "second", details: {} } } });
    expect(claimedPoints(scheme, d, "girl")).toEqual({
      lines: [
        { kind: "distance", label: "Up to 2 km", points: 60 },
        { kind: "sibling", label: "Yes", points: 20 },
        { kind: "girl_child", label: "Yes", points: 5 },
        { kind: "birth_order", label: "Second child", points: 5 },
      ],
      total: 90,
    });
    expect(claimedPoints(scheme, d, "boy").total).toBe(85);
  });

  it("gives a typed locality nothing until the office places it, and a 'neither' choice nothing", () => {
    const d = draft({ localityId: TYPED, localityTyped: " Model Town ", claims: { birth_order: { on: false, choice: "none", details: {} } } });
    expect(claimedPoints(scheme, d, "boy")).toEqual({ lines: [{ kind: "distance", label: "Model Town", points: 0, placedLater: true }], total: 0 });
  });
});

describe("one group per child", () => {
  it("offers the general seats, and a group only once its claim is made", () => {
    expect(groupChoices(scheme, nursery, draft())).toEqual(["general"]);
    const sibling = draft({ claims: { sibling: { on: true, choice: "", details: {} }, alumni: { on: true, choice: "", details: {} } } });
    expect(groupChoices(scheme, nursery, sibling)).toEqual(["general", "sibling", "alumni"]);
  });

  it("falls back to the general seats when the claim behind the chosen group is taken back", () => {
    const d = draft({ group: "sibling", claims: { sibling: { on: true, choice: "", details: {} } } });
    expect(chosenGroup(scheme, nursery, d)).toBe("sibling");
    expect(chosenGroup(scheme, nursery, { ...d, claims: { sibling: { on: false, choice: "", details: {} } } })).toBe("general");
  });
});

describe("what is sent", () => {
  it("sends the locality, each claim made with its details tidied, and the group", () => {
    const d = draft({
      localityId: ROHINI,
      group: "alumni",
      claims: {
        sibling: { on: false, choice: "", details: { name: "Left over" } },
        alumni: { on: true, choice: "", details: { parent: "mother", year: " 1998 " } },
        birth_order: { on: false, choice: "first", details: {} },
      },
    });
    const sent = toEntry(scheme, nursery, d);
    expect(sent).toEqual({
      group: "alumni",
      claims: [
        { kind: "distance", locality_id: ROHINI },
        { kind: "birth_order", choice: "first" },
        { kind: "alumni", details: { parent: "mother", year: "1998" } },
      ],
    });
    expect(checkEntry(sent)).toBe(true);
    expect(entryLocality(scheme, d)).toBe("Rohini");
  });

  it("sends a typed locality as typed, and asks for its proof of address", () => {
    const d = draft({ localityId: TYPED, localityTyped: "Model  Town" });
    expect(toEntry(scheme, nursery, d).claims).toEqual([{ kind: "distance", locality_typed: "Model Town" }]);
    expect(entryLocality(scheme, d)).toBe("Model Town");
    expect(proofsFor(scheme, nursery, d)).toEqual(["address_proof"]);
  });

  it("asks for the papers the claims need: none for a sibling (the school's records), one for first or second child", () => {
    const d = draft({ localityId: PITAMPURA, claims: { sibling: { on: true, choice: "", details: {} }, birth_order: { on: false, choice: "first", details: {} } } });
    expect(proofsFor(scheme, nursery, d)).toEqual(["address_proof", "birth_order_proof"]);
    expect(proofsOfClaims(toEntry(scheme, nursery, d))).toEqual(["address_proof", "birth_order_proof"]);
    expect(proofsOfClaims(null)).toEqual([]);
  });
});

describe("the server's check of the entry part's shape", () => {
  it("takes a group and a short list of claims, and refuses anything else", () => {
    expect(checkEntry({ group: "general", claims: [] })).toBe(true);
    expect(checkEntry({ group: "management", claims: [] })).toBe(false);
    expect(checkEntry({ group: "general", claims: [{ kind: "sibling" }, { kind: "sibling" }] })).toBe(false);
    expect(checkEntry({ group: "general", claims: [{ kind: "distance", locality_id: "not-a-uuid" }] })).toBe(false);
    expect(checkEntry({ group: "general", claims: [{ kind: "distance", locality_typed: " Rohini" }] })).toBe(false);
    expect(checkEntry({ group: "general", claims: [{ kind: "sibling", details: { name: 7 } }] })).toBe(false);
    expect(checkEntry({ group: "general", claims: [{ kind: "sibling", details: { name: "x".repeat(121) } }] })).toBe(false);
    expect(checkEntry({ group: "general", claims: Array.from({ length: 13 }, (_, i) => ({ kind: `kind_${"a".repeat(i + 1)}` })) })).toBe(false);
    expect(checkEntry(null)).toBe(false);
  });
});

describe("a draft kept on the phone", () => {
  it("comes back where its shape is right", () => {
    const back = restoreEntryDraft(JSON.parse(JSON.stringify(draft({ localityId: PITAMPURA, group: "sibling", claims: { sibling: { on: true, choice: "", details: { name: "Anika" } } } }))));
    expect(back).toEqual({ localityId: PITAMPURA, localityTyped: "", group: "sibling", claims: { sibling: { on: true, choice: "", details: { name: "Anika" } } } });
    expect(restoreEntryDraft({ group: "management", claims: { "Bad Kind": { on: true } }, localityId: 4 })).toEqual(emptyEntryDraft());
    expect(restoreEntryDraft(undefined)).toEqual(emptyEntryDraft());
  });
});
