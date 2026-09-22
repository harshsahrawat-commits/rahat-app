import { describe, it, expect } from "vitest";
import type { ExtractedField, FieldKey } from "./fields";
import { FIELD_KEYS } from "./fields";
import type { ResolutionPayload } from "./resolution";
import {
  DOUBT_REASONS,
  LOW_CONFIDENCE_KEY_THRESHOLD,
  NON_KEY_FIELDS,
  PRIVILEGED_COMMIT_ROLES,
  nameMatchStrength,
  namesAgree,
  triageDocument,
  type TriageCandidate,
  type TriageInput,
} from "./triage";

// ---------------------------------------------------------------------------
// Fixture helpers — synthetic values only (never real students from the gold
// corpus photos).
// ---------------------------------------------------------------------------

function field(value: string | null, over: Partial<ExtractedField> = {}): ExtractedField {
  return {
    value,
    confidence: value === null ? 0 : 0.95,
    grounded: value !== null,
    source_region: value === null ? null : { page: 1, box: { x: 0.1, y: 0.1, w: 0.2, h: 0.05 } },
    ...over,
  };
}

/** A fully clean extraction: every identity field readable and grounded. */
function cleanFields(): Record<FieldKey, ExtractedField> {
  const base: Partial<Record<FieldKey, ExtractedField>> = {};
  for (const key of FIELD_KEYS) base[key] = field(null);
  return {
    ...(base as Record<FieldKey, ExtractedField>),
    full_name: field("AARAV VERMA"),
    date_of_birth: field("2017-04-12"),
    admission_no: field("501234"),
    father_name: field("RAKESH VERMA"),
    mother_name: field("SUNITA VERMA"),
  };
}

function resolution(
  outcome: ResolutionPayload["outcome"],
  candidateIds: string[] = [],
  key: Partial<NonNullable<ResolutionPayload["key"]>> | null = {},
): ResolutionPayload {
  return {
    schema: "resolution.v1",
    resolved_at: "2026-07-06T09:00:00.000Z",
    tier: "admission_no_exact",
    key:
      key === null
        ? null
        : { value: "501234", normalized: "501234", grounded: true, confidence: 0.95, ...key },
    outcome,
    candidates: candidateIds.map((id) => ({
      student_id: id,
      match_type: "admission_no_exact" as const,
    })),
  };
}

function candidate(over: Partial<TriageCandidate> = {}): TriageCandidate {
  return {
    student_id: "cand-1",
    full_name: "AARAV VERMA",
    date_of_birth: "2017-04-12",
    admission_no: "501234",
    father_name: "RAKESH VERMA",
    mother_name: "SUNITA VERMA",
    division: "primary",
    ...over,
  };
}

function input(over: Partial<TriageInput> = {}): TriageInput {
  return {
    fields: cleanFields(),
    resolution: resolution("no_match"),
    candidates: [],
    capturer: { role: "office", divisions: ["primary"] },
    ...over,
  };
}

function reasons(decision: ReturnType<typeof triageDocument>): string[] {
  return decision.action === "exception" ? decision.doubts.map((d) => d.reason) : [];
}

// ---------------------------------------------------------------------------
// The clean paths — zero clicks for clean cases.
// ---------------------------------------------------------------------------

describe("triageDocument — auto-commit of a clean new student", () => {
  it("office capturer, one derivable division → auto_commit_new as the capturer", () => {
    const d = triageDocument(input());
    expect(d).toEqual({ action: "auto_commit_new", division: "primary", doubts: [] });
  });

  it("every privileged role auto-commits when the division is unambiguous", () => {
    for (const role of PRIVILEGED_COMMIT_ROLES) {
      const d = triageDocument(input({ capturer: { role, divisions: ["secondary"] } }));
      expect(d.action, role).toBe("auto_commit_new");
    }
  });

  it("an admin is privileged like a principal, as under RLS", () => {
    const d = triageDocument(input({ capturer: { role: "admin", divisions: ["secondary"] } }));
    expect(d.action).toBe("auto_commit_new");
  });

  it("a teacher auto-commits into her own single division", () => {
    const d = triageDocument(input({ capturer: { role: "teacher", divisions: ["primary"] } }));
    expect(d).toEqual({ action: "auto_commit_new", division: "primary", doubts: [] });
  });
});

describe("triageDocument — corroborated attach (corroboration merges)", () => {
  it("admission match + name agreement + DOB agreement → auto_attach", () => {
    const d = triageDocument(
      input({ resolution: resolution("matched", ["cand-1"]), candidates: [candidate()] }),
    );
    expect(d).toEqual({ action: "auto_attach", studentId: "cand-1", doubts: [] });
  });

  it("DOB missing on the form neither strengthens nor blocks the attach", () => {
    const fields = cleanFields();
    fields.date_of_birth = field(null);
    const d = triageDocument(
      input({ fields, resolution: resolution("matched", ["cand-1"]), candidates: [candidate()] }),
    );
    expect(d.action).toBe("auto_attach");
  });

  it("attach needs no division derivation — a divisionless principal still attaches", () => {
    const d = triageDocument(
      input({
        resolution: resolution("matched", ["cand-1"]),
        candidates: [candidate()],
        capturer: { role: "principal", divisions: [] },
      }),
    );
    expect(d.action).toBe("auto_attach");
  });

  it("a two-division teacher attaches when the student is in one of her divisions", () => {
    const d = triageDocument(
      input({
        resolution: resolution("matched", ["cand-1"]),
        candidates: [candidate({ division: "secondary" })],
        capturer: { role: "teacher", divisions: ["primary", "secondary"] },
      }),
    );
    expect(d.action).toBe("auto_attach");
  });
});

// ---------------------------------------------------------------------------
// Doubt classes — each one routes, none can be bypassed.
// ---------------------------------------------------------------------------

describe("triageDocument — doubt classes route to the clerk", () => {
  it("no usable student name → no_name", () => {
    const fields = cleanFields();
    fields.full_name = field(null);
    const d = triageDocument(input({ fields }));
    expect(reasons(d)).toContain("no_name");
  });

  it("an ungrounded value on any field raises an ungrounded_field doubt naming the field", () => {
    for (const key of FIELD_KEYS) {
      const fields = cleanFields();
      fields[key] = field("SOMETHING", { grounded: false, confidence: 0 });
      const d = triageDocument(input({ fields }));
      // Phase B: the doubt is always COLLECTED and names its field — a key field
      // routes (exception), a non-key value commits carrying it as a residual;
      // either way the doubt is present on the decision.
      expect(
        d.doubts.some((x) => x.reason === "ungrounded_field" && x.field === key),
        key,
      ).toBe(true);
    }
  });

  it("an implausible value routes — over-length text or a malformed DOB", () => {
    const longName = "A".repeat(81);
    const fields = cleanFields();
    fields.full_name = field(longName);
    const d = triageDocument(input({ fields }));
    expect(d.action).toBe("exception");
    if (d.action === "exception") {
      expect(
        d.doubts.some((x) => x.reason === "implausible_value" && x.field === "full_name"),
      ).toBe(true);
    }

    const fields2 = cleanFields();
    fields2.date_of_birth = field("31-10-2017"); // not ISO — would break the record
    const d2 = triageDocument(input({ fields: fields2 }));
    expect(reasons(d2)).toContain("implausible_value");

    const fields3 = cleanFields();
    fields3.date_of_birth = field("2017-02-30"); // ISO-shaped but not a real date
    const d3 = triageDocument(input({ fields: fields3 }));
    expect(reasons(d3)).toContain("implausible_value");

    // Year bounds: '0000-01-01' round-trips in JS but Postgres refuses the
    // cast — it must route as a doubt, not loop on a failed commit.
    for (const dob of ["0000-01-01", "2099-01-01"]) {
      const f = cleanFields();
      f.date_of_birth = field(dob);
      expect(reasons(triageDocument(input({ fields: f }))), dob).toContain("implausible_value");
    }
  });

  it("an older payload missing newer field keys triages as null reads, not a crash", () => {
    const fields = cleanFields();
    delete (fields as Partial<typeof fields>).father_mobile;
    delete (fields as Partial<typeof fields>).mother_mobile;
    const d = triageDocument(input({ fields }));
    expect(d.action).toBe("auto_commit_new");
  });

  it("an older payload missing newer field keys triages as null reads, not a crash", () => {
    const fields = cleanFields();
    delete (fields as Partial<typeof fields>).father_mobile;
    delete (fields as Partial<typeof fields>).mother_mobile;
    const d = triageDocument(input({ fields }));
    expect(d.action).toBe("auto_commit_new");
  });

  it("no admission number → no_key", () => {
    const fields = cleanFields();
    fields.admission_no = field(null);
    const d = triageDocument(input({ fields, resolution: resolution("no_key", [], null) }));
    expect(reasons(d)).toContain("no_key");
  });

  it("a shakily-read key blocks a new-student commit → low_confidence_key", () => {
    const fields = cleanFields();
    fields.admission_no = field("501234", { confidence: 0.3 });
    const d = triageDocument(
      input({ fields, resolution: resolution("no_match", [], { confidence: 0.3 }) }),
    );
    expect(reasons(d)).toContain("low_confidence_key");
  });

  it("a shakily-read key blocks an attach too", () => {
    const fields = cleanFields();
    fields.admission_no = field("501234", { confidence: 0.3 });
    const d = triageDocument(
      input({
        fields,
        resolution: resolution("matched", ["cand-1"], { confidence: 0.3 }),
        candidates: [candidate()],
      }),
    );
    expect(reasons(d)).toContain("low_confidence_key");
  });

  it("a solidly-read key at the threshold commits", () => {
    const fields = cleanFields();
    fields.admission_no = field("501234", { confidence: LOW_CONFIDENCE_KEY_THRESHOLD });
    const d = triageDocument(
      input({
        fields,
        resolution: resolution("no_match", [], { confidence: LOW_CONFIDENCE_KEY_THRESHOLD }),
      }),
    );
    expect(d.action).toBe("auto_commit_new");
  });

  it("several students share the number → multiple_match carrying every id", () => {
    const d = triageDocument(
      input({
        resolution: resolution("multiple", ["cand-1", "cand-2"]),
        candidates: [candidate(), candidate({ student_id: "cand-2" })],
      }),
    );
    expect(d.action).toBe("exception");
    if (d.action === "exception") {
      const alarm = d.doubts.find((x) => x.reason === "multiple_match");
      expect(alarm?.candidateStudentIds).toEqual(["cand-1", "cand-2"]);
    }
  });

  it("number matches but the name disagrees → name_contradiction, never a merge", () => {
    const d = triageDocument(
      input({
        resolution: resolution("matched", ["cand-1"]),
        candidates: [candidate({ full_name: "KIARA SINGH" })],
      }),
    );
    expect(reasons(d)).toContain("name_contradiction");
    expect(d.action).toBe("exception");
  });

  it("number and name match but DOB contradicts → dob_contradiction", () => {
    const d = triageDocument(
      input({
        resolution: resolution("matched", ["cand-1"]),
        candidates: [candidate({ date_of_birth: "2016-11-30" })],
      }),
    );
    expect(reasons(d)).toContain("dob_contradiction");
  });

  it("a parent-name conflict against the matched record → value_conflict naming the field", () => {
    const d = triageDocument(
      input({
        resolution: resolution("matched", ["cand-1"]),
        candidates: [candidate({ father_name: "MOHIT TANEJA" })],
      }),
    );
    expect(d.action).toBe("exception");
    if (d.action === "exception") {
      expect(
        d.doubts.some((x) => x.reason === "value_conflict" && x.field === "father_name"),
      ).toBe(true);
    }
  });

  it("a parent name missing on either side is neutral, not a conflict", () => {
    const fields = cleanFields();
    fields.mother_name = field(null);
    const d = triageDocument(
      input({
        fields,
        resolution: resolution("matched", ["cand-1"]),
        candidates: [candidate({ father_name: null })],
      }),
    );
    expect(d.action).toBe("auto_attach");
  });

  it("a teacher outside the matched student's division → out_of_authority", () => {
    const d = triageDocument(
      input({
        resolution: resolution("matched", ["cand-1"]),
        candidates: [candidate({ division: "secondary" })],
        capturer: { role: "teacher", divisions: ["primary"] },
      }),
    );
    expect(reasons(d)).toContain("out_of_authority");
  });

  it("a new student with no derivable division → division_ambiguous (clerk picks)", () => {
    for (const divisions of [[], ["primary", "secondary"]]) {
      for (const role of ["principal", "office", "counselor", "teacher"]) {
        const d = triageDocument(input({ capturer: { role, divisions } }));
        expect(reasons(d), `${role} ${divisions.join(",")}`).toContain("division_ambiguous");
      }
    }
  });

  it("an unknown role never auto-commits → out_of_authority", () => {
    const d = triageDocument(input({ capturer: { role: "parent", divisions: ["primary"] } }));
    expect(reasons(d)).toContain("out_of_authority");
  });

  it("a matched outcome whose candidate rows are missing → stale_resolution", () => {
    const d = triageDocument(
      input({ resolution: resolution("matched", ["cand-1"]), candidates: [] }),
    );
    expect(reasons(d)).toContain("stale_resolution");
  });

  it("doubts accumulate — every one is written down, not just the first", () => {
    const fields = cleanFields();
    fields.mother_name = field("SOMEONE", { grounded: false, confidence: 0 });
    const d = triageDocument(
      input({
        fields,
        resolution: resolution("matched", ["cand-1"]),
        candidates: [candidate({ date_of_birth: "2015-01-01" })],
      }),
    );
    expect(reasons(d)).toEqual(
      expect.arrayContaining(["ungrounded_field", "dob_contradiction"]),
    );
  });
});

// ---------------------------------------------------------------------------
// Un-bypassable: any doubt forces the exception path — no parameter, role, or
// combination of clean signals can skip routing.
// ---------------------------------------------------------------------------

describe("triageDocument — invariant 7b: a doubt always routes", () => {
  it("a BLOCKING doubt forces exception even when everything else is a clean attach", () => {
    const fields = cleanFields();
    // An ungrounded KEY field stays blocking under Phase B (identity anchors are
    // strict). Its value is still present, so the attach itself corroborates —
    // only the ungrounded anchor forces the route. (A non-key ungrounded value
    // would instead ride along as a residual; that path is covered above.)
    fields.full_name = field("AARAV VERMA", { grounded: false, confidence: 0 });
    const d = triageDocument(
      input({
        resolution: resolution("matched", ["cand-1"]),
        candidates: [candidate()],
        fields,
        capturer: { role: "principal", divisions: ["primary"] },
      }),
    );
    expect(d.action).toBe("exception");
  });

  it("every exception routes to the clerk in Phase 1", () => {
    const d = triageDocument(input({ resolution: resolution("no_key", [], null) }));
    expect(d.action).toBe("exception");
    if (d.action === "exception") expect(d.routeTarget).toBe("clerk");
  });

  it("every doubt reason is part of the enumerated vocabulary", () => {
    const fields = cleanFields();
    fields.full_name = field("X", { grounded: false, confidence: 0 });
    const d = triageDocument(
      input({
        fields,
        resolution: resolution("multiple", ["a", "b"]),
        candidates: [],
        capturer: { role: "teacher", divisions: [] },
      }),
    );
    expect(d.action).toBe("exception");
    if (d.action === "exception") {
      for (const doubt of d.doubts) {
        expect(DOUBT_REASONS).toContain(doubt.reason);
      }
    }
  });
});

// ---------------------------------------------------------------------------
// namesAgree — tolerant of case, spacing, and initials; nothing looser.
// ---------------------------------------------------------------------------

describe("namesAgree — the corroboration compare", () => {
  it("agrees across case and whitespace differences", () => {
    expect(namesAgree("aarav  verma", "AARAV VERMA")).toBe(true);
    expect(namesAgree(" Aarav Verma ", "aarav verma")).toBe(true);
  });

  it("agrees when one side abbreviates a token to its initial", () => {
    expect(namesAgree("R. Verma", "Rakesh Verma")).toBe(true);
    expect(namesAgree("Rakesh Verma", "R Verma")).toBe(true);
  });

  it("agrees on Devanagari names", () => {
    expect(namesAgree("आरव वर्मा", "आरव वर्मा")).toBe(true);
  });

  it("disagrees on genuinely different names", () => {
    expect(namesAgree("AARAV VERMA", "KIARA SINGH")).toBe(false);
    expect(namesAgree("AARAV VERMA", "AARAV SHARMA")).toBe(false);
  });

  it("disagrees when the token counts differ — conservative on identity", () => {
    expect(namesAgree("AARAV", "AARAV VERMA")).toBe(false);
  });

  it("an initial only matches a token that starts with it", () => {
    expect(namesAgree("K. Verma", "Rakesh Verma")).toBe(false);
  });

  it("never agrees on empty or missing input", () => {
    expect(namesAgree("", "AARAV")).toBe(false);
    expect(namesAgree(null, "AARAV")).toBe(false);
    expect(namesAgree("AARAV", null)).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// nameMatchStrength — full vs initials-only vs none (Fix 1).
// ---------------------------------------------------------------------------

describe("nameMatchStrength — how strong the agreement is", () => {
  it("full when every token pair is an exact match (case/spacing normalized)", () => {
    expect(nameMatchStrength("aarav  verma", "AARAV VERMA")).toBe("full");
    expect(nameMatchStrength(" Aarav Verma ", "aarav verma")).toBe("full");
    expect(nameMatchStrength("आरव वर्मा", "आरव वर्मा")).toBe("full");
  });

  it("initial when at least one pair matched only via a single-letter initial", () => {
    expect(nameMatchStrength("A. Verma", "Aarav Verma")).toBe("initial");
    expect(nameMatchStrength("Aarav Verma", "A Verma")).toBe("initial");
  });

  it("none on disagreement — different names or different token counts", () => {
    expect(nameMatchStrength("AARAV VERMA", "KIARA SINGH")).toBe("none");
    expect(nameMatchStrength("AARAV VERMA", "AARAV SHARMA")).toBe("none");
    expect(nameMatchStrength("AARAV", "AARAV VERMA")).toBe("none");
    expect(nameMatchStrength("K. Verma", "Rakesh Verma")).toBe("none");
    expect(nameMatchStrength(null, "AARAV")).toBe("none");
  });

  it("an exact single-letter token pair is 'initial', not 'full' — initials-only records must not silently merge", () => {
    expect(nameMatchStrength("A Verma", "A Verma")).toBe("initial");
    // a multi-letter exact token still carries full identifying signal
    expect(nameMatchStrength("Aditya Verma", "Aditya Verma")).toBe("full");
  });
});

// ---------------------------------------------------------------------------
// Matra fix — Devanagari vowel signs (matras, \p{M}) are the ONLY thing telling
// many real sibling names apart (masculine कमल vs feminine कमला). nameTokens
// must KEEP them, or two different children tokenize identically and match
// "full" → a silent auto-attach MERGE of two children. NFC first, so a
// decomposed and a precomposed encoding of the same name still compare equal.
// ---------------------------------------------------------------------------

describe("nameMatchStrength — Devanagari matras keep different names distinct", () => {
  it("names differing only by a trailing matra are NOT a match → none", () => {
    // Each pair is two different children (कमल Kamal / कमला Kamala, etc.). Before
    // the fix the matra was stripped as punctuation and every pair read "full".
    expect(nameMatchStrength("कमल", "कमला")).toBe("none");
    expect(nameMatchStrength("महेश", "महीश")).toBe("none");
    expect(nameMatchStrength("सुरेश", "सुरेशा")).toBe("none");
    expect(nameMatchStrength("विमल", "विमला")).toBe("none");
    // namesAgree is built on the same compare, so it disagrees too.
    expect(namesAgree("कमल", "कमला")).toBe(false);
  });

  it("identical Devanagari names still match fully", () => {
    expect(nameMatchStrength("राम", "राम")).toBe("full");
    expect(nameMatchStrength("कमला", "कमला")).toBe("full");
    expect(nameMatchStrength("वर्मा", "वर्मा")).toBe("full");
  });

  it("a conjunct name matches itself fully and differs from a near-name", () => {
    // A conjunct (वर्मा) is one whole token now, not fragmented single aksharas.
    expect(nameMatchStrength("वर्मा", "वर्मा")).toBe("full");
    expect(nameMatchStrength("वर्मा", "शर्मा")).toBe("none");
  });

  it("NFC-equivalent encodings of the same name compare equal (full)", () => {
    // Devanagari nukta: क़ as one precomposed code point (U+0958) vs क + nukta
    // (U+0915 U+093C). Byte-distinct in source; NFC folds them together.
    const nuktaPrecomposed = "क़";
    const nuktaDecomposed = "क़";
    expect(nuktaPrecomposed).not.toBe(nuktaDecomposed);
    expect(nameMatchStrength(nuktaPrecomposed, nuktaDecomposed)).toBe("full");

    // Latin: José with a precomposed é (U+00E9) vs Jose + combining acute
    // (U+0301). Without NFC the kept combining mark would keep them distinct.
    const accentPrecomposed = "José";
    const accentDecomposed = "José";
    expect(accentPrecomposed).not.toBe(accentDecomposed);
    expect(nameMatchStrength(accentPrecomposed, accentDecomposed)).toBe("full");
  });

  it("Latin behavior is unchanged by keeping marks", () => {
    expect(nameMatchStrength("R. Verma", "Rakesh Verma")).toBe("initial");
    expect(nameMatchStrength("A", "A")).toBe("initial");
    expect(nameMatchStrength("Rakesh Verma", "Rakesh Verma")).toBe("full");
    expect(nameMatchStrength("Rakesh", "Suresh")).toBe("none");
  });

  it("a zero-width joiner inside a conjunct does not split the token — same name still matches", () => {
    // "वर्‌मा" is वर्मा written with an explicit ZWNJ (U+200C) after the
    // virama (a half-form spelling of the same name). ZWNJ/ZWJ are format chars
    // (\p{Cf}), not marks, so they must be DELETED, not turned into a space —
    // otherwise the conjunct splits into two tokens and the name stops matching
    // itself (a fail-safe clerk look, but a needless false negative on identity).
    const withZwnj = "वर्‌मा";
    expect(withZwnj).not.toBe("वर्मा");
    expect(nameMatchStrength("वर्मा", withZwnj)).toBe("full");
    expect(namesAgree("वर्मा", withZwnj)).toBe(true);
  });
});

describe("triageDocument — a matra-only name difference on the attach path no longer merges", () => {
  it("matched admission number, form कमला vs candidate कमल, DOB null both → routes, never auto_attach", () => {
    // The exact merge the fix prevents: a misread admission digit collides with a
    // sibling's number, the two names differ only by a matra, and a null register
    // DOB disables the second-factor check. Before the fix this returned
    // auto_attach with zero doubts — a silent merge of two different children.
    const fields = cleanFields();
    fields.full_name = field("कमला");
    fields.date_of_birth = field(null);
    const d = triageDocument(
      input({
        fields,
        resolution: resolution("matched", ["cand-1"]),
        candidates: [candidate({ full_name: "कमल", date_of_birth: null })],
      }),
    );
    expect(d.action).toBe("exception");
    expect(reasons(d)).toContain("name_contradiction");
  });

  it("matched number, matra-DIFFERENT name but a MATCHING DOB still routes — a name_contradiction is not rescued by the DOB", () => {
    // strength "none" raises name_contradiction directly (the DOB second factor
    // only ever rescues an "initial" match, never a "none"). A colliding DOB must
    // not turn two different children into a silent attach.
    const fields = cleanFields();
    fields.full_name = field("कमला");
    fields.date_of_birth = field("2017-04-12");
    const d = triageDocument(
      input({
        fields,
        resolution: resolution("matched", ["cand-1"]),
        candidates: [candidate({ full_name: "कमल", date_of_birth: "2017-04-12" })],
      }),
    );
    expect(d.action).toBe("exception");
    expect(reasons(d)).toContain("name_contradiction");
  });

  it("identical Devanagari name + matched key + matching DOB → auto_attach (the fix does not over-block legitimate Devanagari attaches)", () => {
    const fields = cleanFields();
    fields.full_name = field("कमला वर्मा");
    fields.date_of_birth = field("2017-04-12");
    const d = triageDocument(
      input({
        fields,
        resolution: resolution("matched", ["cand-1"]),
        candidates: [candidate({ full_name: "कमला वर्मा", date_of_birth: "2017-04-12" })],
      }),
    );
    expect(d).toEqual({ action: "auto_attach", studentId: "cand-1", doubts: [] });
  });
});

// ---------------------------------------------------------------------------
// Fix 1 — an initials-only name match must not silently merge two children on
// the auto-attach path; it needs DOB corroboration or it routes to the clerk.
// ---------------------------------------------------------------------------

describe("triageDocument — attach requires more than an initials-only name match", () => {
  it("initials-only name match with no DOB on the form routes weak_name_match, never merges", () => {
    const fields = cleanFields();
    fields.full_name = field("A VERMA"); // an initial of the candidate's "AARAV VERMA"
    fields.date_of_birth = field(null); // no second factor to confirm the child
    const d = triageDocument(
      input({ fields, resolution: resolution("matched", ["cand-1"]), candidates: [candidate()] }),
    );
    expect(d.action).toBe("exception");
    expect(reasons(d)).toContain("weak_name_match");
    if (d.action === "exception") {
      const weak = d.doubts.find((x) => x.reason === "weak_name_match");
      expect(weak?.field).toBe("full_name");
      expect(weak?.candidateStudentIds).toEqual(["cand-1"]);
    }
  });

  it("initials-only name match whose candidate DOB is null also routes (no positive corroboration)", () => {
    const fields = cleanFields();
    fields.full_name = field("A VERMA");
    fields.date_of_birth = field("2017-04-12");
    const d = triageDocument(
      input({
        fields,
        resolution: resolution("matched", ["cand-1"]),
        candidates: [candidate({ date_of_birth: null })],
      }),
    );
    expect(reasons(d)).toContain("weak_name_match");
  });

  it("an initial match WITH a matching DOB proceeds — the DOB is the second factor", () => {
    const fields = cleanFields();
    fields.full_name = field("A VERMA");
    fields.date_of_birth = field("2017-04-12"); // equals the candidate's DOB
    const d = triageDocument(
      input({ fields, resolution: resolution("matched", ["cand-1"]), candidates: [candidate()] }),
    );
    expect(d).toEqual({ action: "auto_attach", studentId: "cand-1", doubts: [] });
  });

  it("a full-name match still auto-attaches without a DOB — full agreement needs no second factor", () => {
    const fields = cleanFields();
    fields.date_of_birth = field(null);
    const d = triageDocument(
      input({ fields, resolution: resolution("matched", ["cand-1"]), candidates: [candidate()] }),
    );
    expect(d.action).toBe("auto_attach");
  });

  it("an initial match with a CONTRADICTING DOB routes both dob_contradiction and weak_name_match", () => {
    const fields = cleanFields();
    fields.full_name = field("A VERMA");
    fields.date_of_birth = field("2015-01-01"); // differs from the candidate's DOB
    const d = triageDocument(
      input({ fields, resolution: resolution("matched", ["cand-1"]), candidates: [candidate()] }),
    );
    expect(reasons(d)).toEqual(
      expect.arrayContaining(["weak_name_match", "dob_contradiction"]),
    );
  });
});

// ---------------------------------------------------------------------------
// Fix 2 — a grounded value that fails its content-format sanity check must not
// auto-commit as a garbage identity record.
// ---------------------------------------------------------------------------

describe("triageDocument — content-format sanity gates auto-commit (Fix 2)", () => {
  it("a grounded full_name with no letters routes implausible_value", () => {
    const fields = cleanFields();
    fields.full_name = field("12");
    const d = triageDocument(input({ fields }));
    expect(d.action).toBe("exception");
    expect(
      reasons(d).filter((r) => r === "implausible_value").length,
    ).toBeGreaterThan(0);
    if (d.action === "exception") {
      expect(
        d.doubts.some((x) => x.reason === "implausible_value" && x.field === "full_name"),
      ).toBe(true);
    }
  });

  it("a grounded malformed mobile routes implausible_value", () => {
    const fields = cleanFields();
    fields.father_mobile = field("12345"); // not a 10-digit [6-9]-leading mobile
    const d = triageDocument(input({ fields }));
    expect(d.action).toBe("exception");
    if (d.action === "exception") {
      expect(
        d.doubts.some((x) => x.reason === "implausible_value" && x.field === "father_mobile"),
      ).toBe(true);
    }
  });

  it("a legitimate Devanagari name is not implausible — it still auto-commits", () => {
    const fields = cleanFields();
    fields.full_name = field("आरव वर्मा");
    const d = triageDocument(input({ fields }));
    expect(d.action).toBe("auto_commit_new");
  });
});

// ---------------------------------------------------------------------------
// Phase B — an ungrounded NON-KEY value (a parent name or mobile) is the one
// non-blocking doubt: the record commits (value unconfirmed) carrying the doubt
// as a residual, instead of routing the whole form. Key fields stay strict; any
// other doubt (implausible_value, an attach-path conflict) still routes.
// ---------------------------------------------------------------------------

describe("triageDocument — ungrounded non-key values commit with a residual (Phase B)", () => {
  it("the non-key set is exactly the parent names and mobiles", () => {
    expect([...NON_KEY_FIELDS]).toEqual([
      "father_name",
      "mother_name",
      "father_mobile",
      "mother_mobile",
    ]);
  });

  it("ungrounded father_mobile only → auto_commit_new carrying just that residual, division derived as today", () => {
    const fields = cleanFields();
    fields.father_mobile = field("9876543210", { grounded: false, confidence: 0 });
    const d = triageDocument(input({ fields }));
    expect(d).toEqual({
      action: "auto_commit_new",
      division: "primary",
      doubts: [{ reason: "ungrounded_field", field: "father_mobile", candidateStudentIds: [] }],
    });
  });

  it("ungrounded father_name only → auto_commit_new carrying the father_name residual", () => {
    const fields = cleanFields();
    fields.father_name = field("RAKESH VERMA", { grounded: false, confidence: 0 });
    const d = triageDocument(input({ fields }));
    expect(d.action).toBe("auto_commit_new");
    if (d.action === "auto_commit_new") {
      expect(d.doubts).toEqual([
        { reason: "ungrounded_field", field: "father_name", candidateStudentIds: [] },
      ]);
    }
  });

  it("ungrounded mother_name only on the ATTACH path (matched + full name agreement) → auto_attach with the residual", () => {
    const fields = cleanFields();
    // ungrounded value present; the candidate carries no mother_name, so there
    // is no value_conflict — the only doubt is the ungrounded non-key value.
    fields.mother_name = field("SUNITA VERMA", { grounded: false, confidence: 0 });
    const d = triageDocument(
      input({
        fields,
        resolution: resolution("matched", ["cand-1"]),
        candidates: [candidate({ mother_name: null })],
      }),
    );
    expect(d).toEqual({
      action: "auto_attach",
      studentId: "cand-1",
      doubts: [{ reason: "ungrounded_field", field: "mother_name", candidateStudentIds: [] }],
    });
  });

  it("ungrounded KEY fields still route — full_name / date_of_birth / admission_no are identity anchors", () => {
    for (const key of ["full_name", "date_of_birth", "admission_no"] as const) {
      const fields = cleanFields();
      fields[key] = field(fields[key].value, { grounded: false, confidence: 0 });
      const d = triageDocument(input({ fields }));
      expect(d.action, key).toBe("exception");
      if (d.action === "exception") {
        expect(
          d.doubts.some((x) => x.reason === "ungrounded_field" && x.field === key),
          key,
        ).toBe(true);
      }
    }
  });

  it("ungrounded father_mobile + implausible date_of_birth → exception carrying BOTH doubts", () => {
    const fields = cleanFields();
    fields.father_mobile = field("9876543210", { grounded: false, confidence: 0 });
    fields.date_of_birth = field("2017-02-30"); // ISO-shaped but not a real date
    const d = triageDocument(input({ fields }));
    expect(d.action).toBe("exception");
    if (d.action === "exception") {
      expect(
        d.doubts.some((x) => x.reason === "ungrounded_field" && x.field === "father_mobile"),
      ).toBe(true);
      expect(
        d.doubts.some((x) => x.reason === "implausible_value" && x.field === "date_of_birth"),
      ).toBe(true);
    }
  });

  it("ungrounded mother_name + a value_conflict on mother_name (attach) → exception (the conflict blocks) carrying both", () => {
    const fields = cleanFields();
    // ungrounded AND disagreeing with the matched record's mother_name.
    fields.mother_name = field("MEENA GUPTA", { grounded: false, confidence: 0 });
    const d = triageDocument(
      input({
        fields,
        resolution: resolution("matched", ["cand-1"]),
        candidates: [candidate({ mother_name: "SUNITA VERMA" })],
      }),
    );
    expect(d.action).toBe("exception");
    if (d.action === "exception") {
      expect(
        d.doubts.some((x) => x.reason === "ungrounded_field" && x.field === "mother_name"),
      ).toBe(true);
      expect(
        d.doubts.some((x) => x.reason === "value_conflict" && x.field === "mother_name"),
      ).toBe(true);
    }
  });

  it("an implausible non-key value (a malformed mobile) still routes — it never commits", () => {
    const fields = cleanFields();
    // present, grounded, but not a real mobile → implausible_value, which blocks
    // even though the field is non-key.
    fields.father_mobile = field("12345");
    const d = triageDocument(input({ fields }));
    expect(d.action).toBe("exception");
    if (d.action === "exception") {
      expect(
        d.doubts.some((x) => x.reason === "implausible_value" && x.field === "father_mobile"),
      ).toBe(true);
    }
  });
});
