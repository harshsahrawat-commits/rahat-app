#!/usr/bin/env python3
"""Fetch, pin and verify the official reference sources behind the NextGen package.

docs/nextgen-reference-sources.json is the registry. This script adds the
sources the generation session uses that were not pinned on 29 September 2026
(NEW_SOURCES below), re-fetches the 49 already-pinned files to check they have
not changed, and stores every original under the package's reference-sources/
folder, artifacts/nextgen/<version>/ from the plan's output_location (ignored by
Git, shipped in the archive). Version 2 (the 2026-27 session) starts from a copy
of version 1's folder and adds the 2027 holiday list.

A pinned hash is never replaced: if an official file has changed since it was
pinned, the entry gets a `refetch_status` and the new bytes are not used. A
source that cannot be fetched from its URL or an official alternative is
recorded with `fetch_status: "unavailable"`. `--check` verifies the local
copies against the registry without touching the network.
"""

import argparse
import hashlib
import json
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
REGISTRY = ROOT / "docs/nextgen-reference-sources.json"
PLAN = json.loads((ROOT / "docs/nextgen-plan.json").read_text(encoding="utf-8"))
STORE = ROOT / PLAN["output_location"] / "reference-sources"
CHECKED_ON = "2026-10-15"
CBSE_ACADEMIC = "https://cbseacademic.nic.in/web_material"
SEC1 = f"{CBSE_ACADEMIC}/CurriculumMain27/SecPart1"
SEC2 = f"{CBSE_ACADEMIC}/CurriculumMain27/SecPart2"
HPC = "https://parakh.ncert.gov.in/themes/parakh/hpc-files/cards-pdf"
ARCHIVE = "https://web.archive.org/web/2026id_/"


def source(id, url, filename, note, kind="official", alternates=(), page=False):
    return {"id": id, "url": url, "reference_filename": filename, "kind": kind,
            "note": note, "alternates": list(alternates), "page": page}


def course(stem, folder, note):
    return source(stem, f"{folder}/{stem}.pdf", f"{stem}.pdf", note)


# The sources the generation reads that the 29 September registry did not pin
# (rulebook "not pinned" markers and lines 59-62, assessment specification
# lines 172, 181 and 405-406, staff document's citations, brief section 9).
NEW_SOURCES = [
    source("cbse-secondary-2025", f"{CBSE_ACADEMIC}/CurriculumMain26/Sec/Curriculum_Sec_2025-26.pdf", "cbse-secondary-2025.pdf",
           "Secondary curriculum 2025-26, 41 pages, read 12 Oct 2026: the last legacy IX-X edition, followed by the simulated 2021-22 to 2024-25 IX cohorts. PDF pp.15-16 s3.1 scheme of studies (5 compulsory subjects, optional skill subject 6th, Art Education and HPE with Work Experience as compulsory internal areas; Basic Mathematics pupils may not take 041 at senior level, later relaxed, see cbse-basic-maths-xi-2025; only one of 165/402/417). PDF p.23 s4: 80 + 20 with 33% in total in each component, relaxed by the 11 Oct 2018 notification (the #157 ambiguity). PDF p.24: IX absolute grades 91-100 A1 ... 33-40 D. PDF pp.25-26 s4.2: internal 20 = periodic tests (best two of three) 5, multiple assessment 5, portfolio 5, subject enrichment 5. PDF pp.27-29 s4.3-4.5: Art Education and HPE graded A-E (Exemplary, Proficient, Developing, Emerging, Beginner), Work Experience subsumed in HPE through SEWA, no up-scaling."),
    source("cbse-skill-81-2025", f"{CBSE_ACADEMIC}/Circulars/2025/81_Circular_2025.pdf", "cbse-skill-81-2025.pdf",
           "CBSE Skill-81/2025, 28 October 2025, read 12 Oct 2026: p.1 mandates Kaushal Bodh in VI-VIII from 2025-26; the p.3 annexure says rollout 2026-27. Annexure: 110 hours (about 160 periods) a year as two consecutive periods twice a week; three projects a year, one each on work with life forms, materials and machines, and human services; suggested assessment written 10%, viva 30%, activity book 30%, portfolio 10%, teacher observation 20%; a Kaushal Mela at year end. NextGen adopts the suggested weights as a school choice."),
    source("cbse-skill-13-2026", f"{CBSE_ACADEMIC}/Circulars/2026/13_Circular_2026.pdf", "cbse-skill-13-2026.pdf",
           "CBSE Skill-13/2026, 20 March 2026, p.1, read 12 Oct 2026: composite skill lab of 600 sq ft (or two of 400 sq ft); existing schools by 22 August 2027. NextGen's two skill workshops are a fictional ready lab; no inspection or compliance record is generated."),
    source("cbse-enrichment-27-2026", f"{CBSE_ACADEMIC}/Circulars/2026/27_Circular_2026.pdf", "cbse-enrichment-27-2026.pdf",
           "CBSE Acad-27/2026, 6 May 2026, p.1, read 12 Oct 2026: calendar of student enrichment activities (reading, science, writing, yoga and others). Mandates no houses or point system; NextGen's houses, councils, clubs and events are school choices."),
    source("cbse-acad-14-2026", f"{CBSE_ACADEMIC}/Circulars/2026/14_Circular_2026.pdf", "cbse-acad-14-2026.pdf",
           "CBSE Acad-14/2026, 1 April 2026, p.1, read 12 Oct 2026: releases the 2026-27 IX-XII curriculum, NCF-2023 scheme in IX from that year; directs adherence to the initial pages and subject curricula and advises special PTMs on the changes (NextGen's new-IX orientation meeting)."),
    source("cbse-acad-15-2026", f"{CBSE_ACADEMIC}/Circulars/2026/15_Circular_2026.pdf", "cbse-acad-15-2026.pdf",
           "CBSE Acad-15/2026, 1 April 2026, p.1, read 12 Oct 2026: launches the CT/AI framework for III-VIII from 2026-27 (ctai-iii-viii-2026)."),
    source("language-notification-40-2026", f"{CBSE_ACADEMIC}/Notifications/2026/40_Notification_2026.pdf", "language-notification-40-2026.pdf",
           "CBSE language clarification, 9 April 2026, pp.1-2, read 12 Oct 2026: X 2026-27 continues the IX languages; R3 'not applicable till 2029-30' at IX. Superseded in part by Acad-33/2026 and Acad-49/2026; kept as source history, not used as the current R3 rule."),
    source("rte-act-2009", "https://www.indiacode.nic.in/bitstream/123456789/15938/1/the_right_of_children_to_free_and_compulsory_education_act%2C_2009.pdf",
           "rte-act-2009.pdf", "RTE Act 2009 with its Schedule. Unavailable on 12 Oct 2026: India Code timed out or returned 504 on two of its URLs, and the Ministry of Education copy failed. The rulebook's working-day and instructional-hour floors (200/800 for I-V, 220/1,000 for VI-VIII) are kept, flagged as not re-verified from the primary on this date. The Schedule's teacher working and preparation time is not encoded as a statutory figure: NextGen records its own contracted working week as a school choice.",
           alternates=["https://www.education.gov.in/sites/upload_files/mhrd/files/upload_document/rte.pdf"]),
    source("rte-gazette-2022", "https://dsel.education.gov.in/sites/default/files/rte/Gazette_rte.pdf", "rte-gazette-2022.pdf",
           "2022 RTE gazette with the Special Educator ratios: S.O. 4586(E), 21 September 2022 (identified by pib-special-educators-2026). The dsel copy returned 404 on 12 Oct 2026. The ratios 1:10 primary and 1:15 upper primary are taken from the pinned parliamentary answer that quotes this notification."),
    source("inclusive-norms-ss", "https://dsel.education.gov.in/sites/default/files/guidelines/ss_implementation.pdf", "inclusive-norms-ss.pdf",
           "Samagra Shiksha implementation framework, Annexure V. Both URLs returned errors on 12 Oct 2026; the Special Educator ratios come from pib-special-educators-2026.",
           alternates=["https://samagra.education.gov.in/docs/ss_implementation.pdf"]),
    source("pib-special-educators-2026", "https://www.pib.gov.in/PressReleasePage.aspx?PRID=2298337&lang=1&reg=1", "pib-special-educators-2026.html",
           "Ministry of Education answer to Unstarred Question 2770, 12 August 2026, live page as fetched 12 Oct 2026: Special Educator PTR notified by S.O. 4586(E) of 21.09.2022 (published 29.09.2022): one Special Educator for every 10 CwSN at primary and one for every 15 at upper primary. NextGen's caseloads are checked against these.", page=True),
    source("pib-school-safety-2024", "https://www.pib.gov.in/Pressreleaseshare.aspx?PRID=2048042&lang=2&reg=48", "pib-school-safety-2024.html",
           "Ministry of Education statement, 23 August 2024, live page as fetched 12 Oct 2026: States/UTs to implement the Guidelines on School Safety and Security, with accountability on school management including while children are transported. Sets no route count, bus size or fare.", page=True),
    source("pib-fees-2026", "https://www.pib.gov.in/PressReleasePage.aspx?PRID=2298339&lang=2&reg=48", "pib-fees-2026.html",
           "Ministry of Education answer, 12 August 2026, live page as fetched 12 Oct 2026: fees of private schools fall under the respective State/UT rules. CBSE sets no tariff; NextGen's flat fee schedule is fictional.", page=True),
    source("delhi-fee-act-2025", "https://egazette.gov.in/WriteReadData/2025/265204.pdf", "delhi-fee-act-2025.pdf",
           "Delhi school fee Act 2025 (gazette 265204): fee-fixation procedure, context only. NextGen generates no fee-approval proceeding and makes no claim about the litigation (delhi-fee-court-2026)."),
    source("delhi-fee-rules-2025", "https://edudel.nic.in/act_and_rules/finalrules_2025.pdf", "delhi-fee-rules-2025.pdf",
           "Delhi school fee Rules 2025: context only, as for delhi-fee-act-2025."),
    source("hpc-foundational", f"{HPC}/Holistic-Progress-Card-%28Foundational-Stage%29.pdf", "hpc-foundational.pdf",
           "PARAKH Holistic Progress Card, Foundational stage, August 2025 edition (ISBN 978-93-5292-894-1), 28 PDF pages, read 12 Oct 2026: Part A(1) profile (PDF p.7); Part B formative assessment per domain (physical; socio-emotional and ethical; cognitive; language and literacy; aesthetic and cultural; positive learning habits) with teacher feedback levels and the child's picture self-assessment (PDF pp.9-20); Part C year summary of key performance descriptors (PDF p.21); credits (PDF pp.22-24). NextGen's Balvatika-II report template follows this structure."),
    source("hpc-preparatory", f"{HPC}/Holistic-Progress-Card-%28Preparatory-Stage%29.pdf", "hpc-preparatory.pdf",
           "PARAKH Holistic Progress Card, Preparatory stage, August 2025 (ISBN 978-93-5292-783-8), 40 PDF pages, read 12 Oct 2026: Part A profile, how-I-feel self-assessment, peer feedback and parent input (PDF pp.7-13); Part B per subject (R1, R2, Mathematics, The World Around Us, Art Education, PE and Well-being) with curricular goals, teacher feedback (Beginner/Proficient/Advanced) and self-assessment (PDF pp.14-31); Part C summary with performance level descriptors (PDF pp.32-34); credits. NextGen's III-V template."),
    source("hpc-middle", f"{HPC}/Holistic-Progress-Card-%28Middle-Stage%29.pdf", "hpc-middle.pdf",
           "PARAKH Holistic Progress Card, Middle stage, August 2025 (ISBN 978-93-5292-586-5), 56 PDF pages, read 12 Oct 2026: Part A profile, all-about-me, ambition card, parent-teacher partnership (PDF pp.7-10); Part B per subject (R1, R2, R3, Mathematics, Science, Social Science, Art, PE and Well-being, Skill Education) with self-reflection, peer feedback and the teacher's progress wheel (PDF pp.11-46); Part C summary (PDF pp.47-50); credits. NextGen's VI-VIII template."),
    source("hpc-secondary", f"{HPC}/Holistic-Progress-Card-%28Secondary-Stage%29.pdf", "hpc-secondary.pdf",
           "PARAKH Holistic Progress Card, Secondary stage, August 2025 (ISBN 978-93-5292-545-2), 56 PDF pages, read 12 Oct 2026: Part A profile, self-assessment, goals, time management, plans after school, accomplishments, life skills (PDF pp.7-16); Part B group project in three stages (PDF pp.17-24); Part C problem-based inquiry (PDF pp.25-36); Part D classroom interactions (PDF pp.37-43); Parts E-F online courses and hours; credits (PDF pp.47-50); competency profile Grade 9-12 with Beginner/Proficient/Advanced (PDF pp.51-52). NextGen's IX-XII template, with separate IX-X and XI-XII numerical annexures."),
    source("it402-x-2026", f"{CBSE_ACADEMIC}/Curriculum27/sec/402-IT-X.pdf", "it402-x-2026.pdf",
           "Class X Information Technology 402, 2026-27, PDF pp.2-3, read 12 Oct 2026: 100 = theory 50 (employability skills 10, subject skills 40) + practical 50 (practical examination 20: Writer 5, Calc 5, Base 10; viva voce 10; project work 10; portfolio/practical file 10 with at least five problems each in Writer, Calc and Base); 200 hours. Differs from IX (it402-ix-2026: practical examination 15, written test 10, viva 10, practical file 10, project viva 5)."),
    source("cbse-acad-03-2019", "https://www.cbse.gov.in/cbsenew/Examination_Circular/2019/03_Circular_2019.pdf", "cbse-acad-03-2019.pdf",
           "CBSE Acad-03/2019, 10 January 2019, p.1, read 12 Oct 2026: two levels of Class X Board Mathematics, Standard and Basic, from the session ending March 2020; not applicable to internal assessment; no two levels in IX. NextGen records the level as the pupil's X Board-paper choice and keeps one school Mathematics group."),
    source("cbse-basic-maths-xi-2025", "https://www.cbse.gov.in/cbsenew/documents/Circular27052025_041.pdf", "cbse-basic-maths-xi-2025.pdf",
           "CBSE/Coord/Maths-041-241/2025, 27 May 2025, scanned, pp.1-2 read visually 12 Oct 2026: from 2025-26 onward, pupils who offered Mathematics Basic (241) in X may offer Mathematics (041) in XI, provided the Head of the school is satisfied they have the aptitude and ability; no change once the subject is in the LOC; ceases when the NCF-SE scheme of studies is implemented. NextGen applies this rule in every simulated session, with a dated Principal's aptitude record for each Basic pupil placed in an 041 combination."),
    source("cbse-cpd-2025", "https://www.cbse.gov.in/cbsenew/documents/PRESS_RELEASE_STEM_17042025.pdf", "cbse-cpd-2025.pdf",
           "CBSE press release, 17 April 2025 (TRG-2/2025 and TRG-3/2025 of 1 April 2025), p.1, read 12 Oct 2026: at least 50 CPD hours a year per teacher, 25 through CBSE or government regional institutes and 25 in-house or school-complex; by NPST standard Core Values and Ethics 12, Knowledge and Practice 24, Professional Growth and Development 14."),
    source("cbse-cwsn-2024", "https://saras.cbse.gov.in/SARAS/Circulars/Circular11_2024638588111217016767.pdf", "cbse-cwsn-2024.pdf",
           "CBSE Affiliation Circular 11/2024, 9 August 2024, pp.1-2, read 12 Oct 2026: inclusion under the RPwD Act 2016 s16 (admission without discrimination, accessible facilities, reasonable accommodation, individual support, early detection, monitoring). Support is based on need; a generic counsellor is not a Special Educator."),
    source("cbse-affiliation-byelaws", "https://www.cbse.gov.in/cbsenew/aff-bye-laws.html", "cbse-affiliation-byelaws.html",
           "CBSE affiliation bye-laws page, live page as fetched 12 Oct 2026: clause 2.4.10 PE teachers at 1:500 at each stage (primary, secondary, senior secondary); 2.4.11 a full-time Special Educator in every secondary and senior-secondary school, qualified per RCI; 2.4.12 counsellor and wellness teacher (superseded by counsellor-ratios-2026); 9.1-9.2 society and head of school.", page=True),
    source("cbse-curriculum-index-2027", "https://cbseacademic.nic.in/curriculum_2027.html", "cbse-curriculum-index-2027.html",
           "CBSE 2026-27 curriculum index, live page as fetched 12 Oct 2026: separates new IX from continuing X. It links 'Computational Thinking & AI' (CTAI_SecP1_2026-27.pdf) and 'Interdisciplinary Area' (InterdisAreas_SecP1_2026-27.pdf), but both files returned 404 that day.", page=True),
    # Continuing X (2025-26 X and the simulated earlier X cohorts).
    course("English_LL_SecP1_2026-27", SEC1, "Continuing X English Language and Literature 184, 2026-27 (the IX 2025-26 scheme continues into X)."),
    course("Hindi_B_SecP1_2026-27", SEC1, "Continuing X Hindi Course-B 085, 2026-27."),
    course("Sanskrit_SecP1_2026-27", SEC1, "Continuing X Sanskrit 122, 2026-27."),
    course("Maths_SecP1X_2026-27", SEC1, "Continuing X Mathematics, Standard 041 and Basic 241 (one syllabus and internal assessment; two Board-paper levels)."),
    course("Science_SecP1_2026-27", SEC1, "Continuing X Science 086, 2026-27."),
    course("SocialScience_SecP1X_2026-27", SEC1, "Continuing X Social Science 087, 2026-27."),
    course("Work_Experience_SecP1_2026-27", SEC1, "Continuing IX-X Work Experience through SEWA projects (50 periods), assessed internally; grade reported against Work Experience."),
    course("Art_Education_SecP1_2026-27", SEC1, "Continuing IX-X Art Education, internally assessed and graded A-E (cbse-secondary-2025 s4.5)."),
    course("HPE_SecP1_2026-27", SEC1, "Continuing IX-X Health and Physical Education, PDF pp.5 and 7, read 12 Oct 2026: strands Games/Sports 90 periods 50 marks, Health and Fitness 50 periods 25, SEWA 50 periods 25, Health and Activity Card 10; 200 periods, 100 marks; reported as A-E grades, with SEWA graded separately against Work Experience; no up-scaling."),
    # New IX (simulated 2025-26 IX cohort).
    course("Maths_SecP1IX_2026-27", SEC1, "New IX Mathematics, 2026-27 (common curriculum; NextGen offers no advanced-level option)."),
    course("ScienceSt_SecP1_2026-27", SEC1, "New IX Science at the standard level, 2026-27 (NextGen offers no advanced-level option)."),
    course("SocialScience_SecP1IX_2026-27", SEC1, "New IX Social Science, 2026-27."),
    course("InterdisAreas_SecP1_2026-27", SEC1, "New IX interdisciplinary areas, linked from the 2026-27 index but 404 on 12 Oct 2026. Individuals in Society keeps the approved basis: ongoing project, reflection and participation evidence, labelled school assessment (source limit 3)."),
    course("CTAI_SecP1_2026-27", SEC1, "New IX Computational Thinking and AI catalogue, linked from the 2026-27 index but 404 on 12 Oct 2026 (also 404 on 29 Sep). NextGen keeps the approved selection: a school module with activity and project evidence and a completion status; no Board paper, code or pass threshold is invented."),
    # XI-XII compulsory internal areas.
    course("HPE_SecP2_2026-27", SEC2, "XI-XII Health and Physical Education, PDF pp.5 and 7, read 12 Oct 2026: same four strands as IX-X; graded on the 9-point scale A1-E; SEWA grade entered against Work Experience. A PE 048 elective does not replace it."),
    course("WorkExperience_SecP2_2026-27", SEC2, "XI-XII Work Experience (SEWA), PDF pp.2 and 16, read 12 Oct 2026: 50 periods; subsumed in HPE strand 3 but graded separately; project internal assessment 25 = self 5, peer 5, mentor 15."),
    course("GeneralStudies_SecP2_2026-27", SEC2, "XI-XII General Studies, PDF p.7, read 12 Oct 2026: internally assessed through multiple assessment techniques with rubrics; teachers assign grades; no Board paper."),
    # Version 2 (the 2026-27 session, the founder's decision of 15 October 2026).
    source("holiday-dates-2027", "https://utilities.cept.gov.in/dop/pdfbind.ashx?id=15435", "holiday-dates-2027.pdf",
           "Holidays for Central Government offices in 2027: DoPT O.M. F.No.12/2/2023-JCA of 16 July 2026, forwarded by the Department of Posts (Y-21/2/2026-PE-II-DOP, 8 September 2026), 7 pages, read 15 Oct 2026. Annexure-I (PDF p.5) lists the gazetted holidays for offices in Delhi/New Delhi; only January-March 2027 is used: Republic Day 26 January, Id-ul-Fitr 10 March, Holi 23 March, Good Friday 26 March. Government-office calendar dates borrowed as school closures; not a private-school mandate. Delhi's own 2027 list was not notified by 15 October 2026."),
]

PUBLIC_FIELDS = ("id", "url", "reference_filename", "kind", "note")


def sha256_of(data):
    return hashlib.sha256(data).hexdigest()


def fetch(url):
    """Bytes at url, or None when the request fails."""
    result = subprocess.run(
        ["curl", "-L", "--fail", "-sS", "--max-time", "300", "--retry", "2", url],
        capture_output=True,
    )
    return result.stdout if result.returncode == 0 and result.stdout else None


def looks_right(data, filename):
    if filename.endswith(".pdf"):
        return data.startswith(b"%PDF")
    return b"<html" in data[:4096].lower() or b"<!doctype" in data[:4096].lower()


def load():
    return json.loads(REGISTRY.read_text(encoding="utf-8"))


def save(registry):
    REGISTRY.write_text(json.dumps(registry, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")


def refetch_existing(entry):
    """Fetch an entry pinned on 29 September; keep it if unchanged, flag it if not.

    When the official URL no longer answers, the Internet Archive's raw copy is
    accepted only if its SHA-256 equals the pin, which proves it is the same file.
    """
    path = STORE / entry["reference_filename"]
    if path.exists() and sha256_of(path.read_bytes()) == entry["sha256"]:
        return "unchanged"
    data = fetch(entry["url"])
    if data is None:
        archived_url = ARCHIVE + entry["url"]
        archived = fetch(archived_url)
        if archived is not None and sha256_of(archived) == entry["sha256"]:
            path.write_bytes(archived)
            entry["refetch_status"] = {"checked_on": CHECKED_ON, "status": "official_url_gone",
                                       "recovered_from": archived_url, "sha256_matches_pin": True}
            return "recovered"
        entry["refetch_status"] = {"checked_on": CHECKED_ON, "status": "unreachable"}
        return "unreachable"
    if sha256_of(data) == entry["sha256"]:
        path.write_bytes(data)
        entry.pop("refetch_status", None)
        return "unchanged"
    entry["refetch_status"] = {"checked_on": CHECKED_ON, "status": "changed_since_pinned",
                               "sha256": sha256_of(data), "bytes": len(data)}
    return "changed"


def pin_new(item, existing):
    """Pin one new source, or verify the copy pinned by an earlier run."""
    path = STORE / item["reference_filename"]
    public = {key: item[key] for key in PUBLIC_FIELDS}
    if item["page"]:
        public["format"] = "html"
    if existing and "sha256" in existing:
        if not path.exists() or sha256_of(path.read_bytes()) != existing["sha256"]:
            raise SystemExit(f"{item['id']}: local copy missing or changed; the pin is not replaced.")
        keep = {key: existing[key] for key in ("sha256", "bytes", "checked_on", "fetched_from") if key in existing}
        return {**public, **keep}, "verified"
    for url in [item["url"], *item["alternates"]]:
        data = fetch(url)
        if data is not None and looks_right(data, item["reference_filename"]):
            path.write_bytes(data)
            entry = {**public, "sha256": sha256_of(data), "bytes": len(data), "checked_on": CHECKED_ON}
            if url != item["url"]:
                entry["fetched_from"] = url
            return entry, "pinned"
    entry = {**public, "checked_on": CHECKED_ON, "fetch_status": "unavailable",
             "attempted": [item["url"], *item["alternates"]]}
    return entry, "unavailable"


def check(registry):
    failures = 0
    for entry in registry["sources"]:
        if "sha256" not in entry:
            print(f"  unavailable  {entry['id']}")
            continue
        path = STORE / entry["reference_filename"]
        if not path.exists():
            print(f"  MISSING      {entry['id']}")
            failures += 1
        elif sha256_of(path.read_bytes()) != entry["sha256"]:
            print(f"  MISMATCH     {entry['id']}")
            failures += 1
    total = len(registry["sources"])
    print(f"{total} registry entries; {failures} missing or mismatched local copies.")
    return failures


def main():
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--check", action="store_true", help="Verify local copies only; never fetch.")
    args = parser.parse_args()
    STORE.mkdir(parents=True, exist_ok=True)
    registry = load()
    if args.check:
        return 1 if check(registry) else 0
    new_ids = {item["id"] for item in NEW_SOURCES}
    by_id = {entry["id"]: entry for entry in registry["sources"]}
    original = [entry for entry in registry["sources"] if entry["id"] not in new_ids]
    for entry in original:
        print(f"  {refetch_existing(entry):<12} {entry['id']}")
    added = []
    for item in sorted(NEW_SOURCES, key=lambda item: item["id"]):
        entry, outcome = pin_new(item, by_id.get(item["id"]))
        print(f"  {outcome:<12} {item['id']}")
        added.append(entry)
    registry["sources"] = original + added
    registry["extended_on"] = CHECKED_ON
    save(registry)
    return 1 if check(registry) else 0


if __name__ == "__main__":
    sys.exit(main())
