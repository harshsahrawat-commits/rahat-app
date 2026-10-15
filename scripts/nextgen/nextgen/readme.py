"""Writes the package README (artifacts/nextgen/<version>/README.md) from the generated files.

The README is generated, not hand-edited, so its counts always match the
package: it reads canonical/schema.json, the source_artifacts family and the
two fixture inventories. The choices table records every interpretation the
generator made where the approved plan left room (the plan asks for them to be
recorded here), including the owner's English-only decision of 12 October 2026.
"""

import hashlib
import json
from collections import Counter

from .plan import FORMAT_VERSION, PACKAGE_VERSION, ROOT, SEED

# Version 2's plan as the founder approved it on 15 October 2026
# (version 1's, approved 29 September 2026, was 543a2849...).
APPROVED_PLAN_SHA = "1f0da7cab76a2faa2ff28c3aeebec0d8fcfce1266979c2f7ad08ee6e27c6108a"

CHOICES = [
    ("Version 2", "The founder added the sixth session, 2026-27, on 15 October 2026. Records stop on 31 March 2027: the 2027 Board papers "
                  "are sat but their results, the May second Class X examination, the summer supplementaries and the April 2027 "
                  "re-examinations and compartments are not generated, so those promotions, XII completions and facts stay pending. "
                  "The new Class IX scheme runs in its real year, 2026-27, from 1 April 2026 for everything; 2025-26 IX follows the "
                  "continuing course. The seed and the ID namespace keep their v1 names, so the 2021-26 pupils, families, guardians, "
                  "links, admissions and identity corrections are the same as in v1; whole-population draws keep v1's population and "
                  "the 2026 intake gets its own draws at the same rates. Two generator faults found on the way were fixed: two small "
                  "laboratory groups in one block now take turns in the one laboratory, and report corrections exclude each session's own "
                  "missing-mark cases (v1 used the last session's), which moved two or three earlier corrections a session."),
    ("Language", "English only (owner, 12 October 2026): every generated document and all 240 representative fixtures are in English, "
                 "30 per format; no Hindi or mixed-language fixtures and no Devanagari fonts or name forms. Hindi and Sanskrit remain as subjects."),
    ("Renderer", "Python 3.14.7 with fpdf2 2.8.9, python-docx 1.2.0, openpyxl 3.1.5, pypdfium2 5.14.0, Pillow 12.3.0 and fontTools 4.66.1, "
                 "pinned by version and hash in scripts/nextgen/requirements.txt. No text-shaping engine is needed for English."),
    ("Fonts", "Noto Sans Regular and Bold for every document; Patrick Hand only for handwritten-looking entries in synthetic scans and photos. "
              "Pinned by URL and SHA-256 in scripts/nextgen/pins.json; every string is checked against the font's character map before drawing."),
    ("Randomness and IDs", "SplitMix64, one stream per entity and purpose, seeded from blake2b(seed + ':' + stream name); ids are "
                           "uuid5(uuid5(NAMESPACE_URL, 'https://userahat.com/nextgen/v1'), '<entity>:<stable key>'). No clock, no global random state."),
    ("Dates and money", "Asia/Kolkata; ISO dates; timestamps with +05:30; effective and recorded dates kept apart; money in integer paise, "
                        "printed in registers as exact rupee strings; marks as decimal strings."),
    ("Document metadata", "A PDF's creation date is its fictional issue date at 09:00 IST; DOCX and XLSX properties and their ZIP entry "
                          "times are pinned to the issue date; so a second run gives the same bytes."),
    ("Identity corrections", "The register first held a misspelling (a known variant or a keying slip) and the correction restores the real "
                             "name; earlier documents print the name as it stood on their date."),
    ("Exception counts", "Twins 20 pairs at opening plus later intakes; 40 non-parent guardian families; 60 different-surname families plus those of staff mothers who keep their own surname; 45 "
                         "staff children; 35 identity corrections; 25 hardship concessions a session; V and VIII re-examinations 3 each a "
                         "session; IX and XI compartments 2 each; 1 attendance condonation a session; 6 report corrections a session (34: the 2026-27 annual ones after 31 March 2027 are not generated); "
                         "1 council vacancy per council a year; 2 cancelled events a session; 20 need-based meetings a session."),
    ("Calendar", "PTMs on a 2nd or 4th Saturday; a PTM falling on a holiday moves to the nearest earlier such Saturday that is not, with a "
                 "new calendar version and circular (12 October 2024 to 28 September 2024; 28 March 2026 to 14 March 2026). 2027 January-March "
                 "closures come from the central government's 2027 list for its offices in Delhi. X and XII Board "
                 "study-leave dates are not attendance days for those pupils."),
    ("Timetable", "A Saturday cap of 5 periods per teacher; art, music and library fall back to the classroom when their room is taken; IT 402 "
                  "practical doubles on weekdays only; the Saturday Computing period may be unplugged in class; club period is Saturday period 8, "
                  "not held on whole-day event Saturdays."),
    ("Staffing", "PE: 6 TGT and 4 PGT; senior Physics 2 and Biology 4 posts; primary 10 with ECCE; leave capped per team of at most 12 inside "
                 "the 64-strong early-years and primary department; CPD 25 external + 25 in-house hours (12/24/14 by theme); the two unplaced "
                 "Special Educators are a foundational-stage specialist and a cross-stage lead for accommodations."),
    ("Assessment", "XI internal marks use the full-year official rubric (the mid-year checkpoint is shown, not added), except English (listening "
                   "and speaking mid-year, project annual) and practical subjects (mid-year 10 + annual 20 on the official 30 rubric). Basic "
                   "Mathematics pupils may take 041 in XI with the Principal's aptitude record (16 cases). X and XII internal-assessment parts "
                   "stay off the school report (confidential Board submission). Senior co-scholastic term grades are capped at D2. The synthetic "
                   "Board reference distribution (kept under expected/) uses a mean of 0.95 of the school's internal standard."),
    ("Promotion", "X pupils join XI provisionally until the Board result; V and VIII pupils with a re-examination are not declared failed on the "
                  "annual report; every canonical X pupil passes under both readings of the pass sentence. In 2026-27, whose Board "
                  "results and April papers fall after the cutoff, those promotions are recorded as pending."),
    ("Transport", "I-XII runs reach school by 7:20 and leave at 1:50; Balvatika runs reach school by 8:20 and leave at 12:35, serving distance bands 1 and 2 "
                  "only so the three shared buses finish in time (slack 22/37 minutes, minimum 10). Opt-in 20% of new Balvatika-I pupils and "
                  "3% of others a year, opt-out 4%; 19 requests waitlisted over six years. Single-trip cancellations do not change fees."),
    ("Fees", "Payment profiles monthly 82%, quarterly 15%, annual 3%; late 12%, partial 8%; methods UPI 45%, bank 20%, cash 15%, cheque 20%. A "
             "payment settles only its own month and earlier ones; the corrected-allocation cases were paid onto a newer month and moved to the "
             "oldest; one double payment a session is refunded; 2 returned cheques, 3 duplicate bank notifications and 3 corrected allocations "
             "a session; about 3% of 2026-27 pupils owe February and March at the cutoff, and March fees a family would pay in April "
             "stay unpaid on 31 March 2027."),
    ("Report corrections", "Mid-year corrections are names, attendance and narratives; annual ones are marks (twice) and a narrative; a name "
                           "correction prints a known spelling variant. The corrected version names the one it replaces and keeps the "
                           "original's as-of date (the same snapshot with one field put right); the original stays."),
    ("Missed papers", "A periodic test missed with approval at the test and its re-test is left out and the others carry the component "
                      "(redistribution); an unexcused absence counts 0. A mid-year paper missed with approval moves its weight to the "
                      "annual paper: 70 in III-VIII (Delhi s10.2), 80 in IX (rule 17(c)), the whole theory weight in XI. VIII's paper "
                      "minimum is 13 of 50, or 18 of 70 when the annual paper carries 70."),
    ("Exam timetable", "One timetable per kind of sitting for XI and XII, the same in every school series and for the Board: seven theory "
                       "days, five XI practical days in the week before each theory series, and six XII Board practical and project days; "
                       "Class X Board papers on fixed days, Hindi B and Sanskrit together. No pupil sits two papers on a day, and a Board "
                       "paper has one date. A periodic-test re-test is a week later on the next open school day; internal-assessment "
                       "entries and April papers fall on open school days. A sitting follows that day's register; evidence a teacher "
                       "records (internal components, projects) does not."),
    ("Staff parents", "A staff father gives the family his surname; a staff mother keeps hers and the family is marked as having different "
                      "surnames. A staff parent's occupation is their NextGen post."),
    ("Clubs", "Club groups hold at most 35, like every teaching group. A club mixes its band's Classes (III-V, VI-VIII, IX-XII), so "
              "it does not meet on a Saturday when any of those Classes is at a school event; club records, cover and delivered "
              "hours all follow that rule."),
    ("Unfetchable sources", "Five sources could not be fetched on 12 October 2026 (RTE Act on India Code, the 2022 RTE gazette, "
                            "ss_implementation.pdf, CTAI_SecP1 and InterdisAreas_SecP1); their figures are kept as the approved documents state "
                            "them and flagged in the registry; retried on 15 October 2026, still unavailable. Four CAG holiday PDFs were recovered "
                            "byte-identical from web.archive.org."),
    ("Documents", "Documents are drawn only from canonical/, with each value as it stood on the document's date. Report cards use four "
                  "HPC-shaped templates; stage-end summaries are appendix pages of the annual card. The structured version of every report is "
                  "its canonical/reports.jsonl record (joined by id and artifact_path). Appointment letters dated before April 2021 are signed "
                  "for the Society without naming a Manager. Board statements are labelled SIMULATED RESULT and carry no seal."),
    ("Provenance links", "canonical_links ties each rendered document to the records it shows: one record_id, or for large families a "
                         "selector (field equality, 'part' for the per-session file, 'via:<field>' for a referenced family) with the number of "
                         "records it matches."),
    ("Fixtures", "Representative files are drawn from canonical records; 10 matched pairs (superseded policy, mistaken interviewees, a "
                 "mistaken parent, repeated content). Negative fixtures have neutral names (case-NN/nextgen-demo-NNx) so an input does not reveal "
                 "its defect; unsupported formats are .odt, .rtf and .heic."),
    ("Labels", "PDF, DOCX, XLSX, PNG and JPEG carry the visible label on the page; CSV and JSONL stay parseable, so their label is the "
               "nextgen-demo- file-name prefix, the data dictionary and the manifest; EML has an X-NextGen-Demo header and a first body line; "
               "TXT a first line."),
]


def write_readme(out):
    schema = json.loads((out / "canonical/schema.json").read_text(encoding="utf-8"))
    docs = Counter()
    pages = 0
    with (out / "canonical/source_artifacts.jsonl").open(encoding="utf-8") as handle:
        for line in handle:
            record = json.loads(line)
            docs[record["family"]] += 1
            pages += record.get("pages") or 0
    rep = json.loads((out / "sources/representative/inventory.json").read_text(encoding="utf-8"))
    neg = json.loads((out / "fixtures/negative/inventory.json").read_text(encoding="utf-8"))
    plan_sha = hashlib.sha256((ROOT / "docs/nextgen-plan.json").read_bytes()).hexdigest()
    records = sum(f["records"] for f in schema["families"].values())
    lines = [
        f"# NextGen Public School: offline package {PACKAGE_VERSION}",
        "",
        "**Fictional demo data: NextGen Public School.** No real pupil, parent, staff member, vehicle, certificate or Board result.",
        "",
        f"Format `{FORMAT_VERSION}`, seed `{SEED}`. Generated by `scripts/nextgen/generate.py` from the approved plan "
        "(`docs/nextgen-plan.json`) and the documents frozen in `approved-brief/`; checked by `scripts/nextgen/validate_package.py`. "
        "The contract is `docs/nextgen-generation-contract.md`.",
        "",
        "## What is here",
        "",
        "| Folder | Contents |",
        "| --- | --- |",
        f"| `canonical/` | {len(schema['families'])} record families, {records:,} records (JSON Lines), with `schema.json` and `dictionaries.json` |",
        f"| `sources/complete/` | {sum(docs.values()):,} school documents and register exports for all six sessions ({pages:,} PDF pages) |",
        f"| `sources/representative/` | {rep['total']} representative files, 30 per format, with `inventory.json` |",
        f"| `fixtures/negative/` | {neg['total']} invalid or ambiguous inputs (15 case families x 4), with `inventory.json` |",
        "| `expected/` | private answer keys and reference data: not for an importer |",
        "| `reference-sources/` | the pinned official and public originals and a copy of the registry; not NextGen documents |",
        "| `approved-brief/` | the approved planning documents, unchanged, with `SHA256SUMS` |",
        "| `validation/` | check results with expected and actual counts, the document review and the reproducibility result |",
        "| `manifest.json` | one entry per file (path, type, size, SHA-256, records, scope, category, provenance) and per-family counts |",
        "",
        "## Complete document families",
        "",
        "| Family | Files |",
        "| --- | ---: |",
    ]
    lines += [f"| {family.replace('_', ' ')} | {count:,} |" for family, count in sorted(docs.items())]
    lines += [
        "",
        "## Rebuild and check",
        "",
        "From `scripts/nextgen`, with the pinned environment (`uv venv .venv --python 3.14.7` then `uv pip sync requirements.txt`):",
        "",
        "```sh",
        ".venv/bin/python fetch_pins.py          # pinned fonts into artifacts/nextgen/cache/",
        ".venv/bin/python generate.py            # records, documents, fixtures, validation, manifest and archive",
        ".venv/bin/python reproduce.py           # a second generation, compared byte for byte",
        "```",
        "",
        "`generate.py --stage canonical|documents|fixtures|validate|package` rebuilds one part from what is already there; "
        "`validate_package.py` runs the independent checks alone.",
        "",
        "## Choices the generator made",
        "",
        "Where the approved plan leaves room, the generator decided as follows.",
        "",
        "| Topic | Choice |",
        "| --- | --- |",
    ]
    lines += [f"| {topic} | {text} |" for topic, text in CHOICES]
    lines += [
        "",
        "## Limits and exclusions",
        "",
        "Selected demo omissions, not fictional official exemptions: pupil withdrawals, transfers and returns; forced repeat years; artificial "
        "Section moves; reserved-admission quotas and statutory-entitlement fee cases; a Hindi-medium option; payroll, inventory, procurement, "
        "general accounts and library transactions; audio files.",
        "",
        "Source limits (also in `manifest.json`):",
        "",
        "1. Class X's pass wording is ambiguous; canonical outcomes agree under either reading, and the borderline case is a "
        "`require_rule_clarification` fixture (#157).",
        "2. The Delhi new-IX order's R3 Board-entry clause is not encoded; a reported 19 August 2026 correction was never retrieved.",
        "3. Individuals in Society and IX CT/AI have no retrieved official numeric scheme; their evidence is labelled school assessment.",
        "4. Nothing here certifies a building, vehicle permit, fee increase or CBSE affiliation.",
        "",
        "## Reproducibility",
        "",
        "Same pinned wheels, Python 3.14.7 and the same macOS/arm64 machine give byte-identical files, manifest and archive. The archive is "
        f"`../nextgen-{PACKAGE_VERSION}.zip` (sorted entries, 1980-01-01 timestamps); its checksum is in `../nextgen-{PACKAGE_VERSION}.zip.sha256`.",
        "",
        f"Plan SHA-256 as approved on 15 October 2026 (version 2): `{APPROVED_PLAN_SHA}`; as used for this package: `{plan_sha}`.",
        "",
    ]
    (out / "README.md").write_text("\n".join(lines), encoding="utf-8")
