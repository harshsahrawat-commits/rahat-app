"""The school itself: identity, sessions, terms, Class levels, rooms, policies and rule sources.

Facilities follow brief section 3 ("Agreed facilities"): 75 home classrooms,
separate Physics, Chemistry, Biology and Psychology labs, four computer labs
of 36 workstations, two skill workshops, art and music rooms, a library with
junior and senior halls, sports areas, counselling and support rooms and an
infirmary. Policies are dated, and a new version names the one it supersedes.
"""

from .ids import uid
from .plan import CLASSES, SECTIONS, SESSION_YEARS, STAGE_OF, session_label

SCHOOL = {
    "key": "nextgen-public-school",
    "name": "NextGen Public School",
    "label": "Fictional demo data: NextGen Public School",
    "board": "CBSE (fictional affiliation; no real affiliation number)",
    "affiliation_no": "FICTIONAL-NG-0000",
    "school_code": "FICTIONAL-00000",
    "type": "Private, unaided, co-educational day school",
    "management": "NextGen Education Society (fictional, non-proprietary, non-minority)",
    "address": {"line": "Plot 7, Sector 9", "locality": "Rohini", "city": "Delhi", "pin": "110085",
                "note": "fictional campus; own site, not a DDA-allotted-land case"},
    "email": "office@nextgen-school.example",
    "phone": "+91 5011 000000",
    "medium_of_instruction": "English",
    "rulebook_as_of": "2026-09-28",
}

FACILITIES = [
    ("physics_lab", "Physics Laboratory", 1, 36), ("chemistry_lab", "Chemistry Laboratory", 1, 36),
    ("biology_lab", "Biology Laboratory", 1, 36), ("psychology_lab", "Psychology Laboratory", 1, 36),
    ("computer_lab", "Computer Laboratory", 4, 36), ("skill", "Skill Workshop (composite skill lab)", 2, 36),
    ("art", "Art Room", 2, 36), ("music", "Music Room", 2, 36), ("library", "Library", 2, 40),
    ("sports", "Sports Area", 8, 40), ("counselling", "Counselling Room", 2, 6),
    ("resource", "Learning Support Room", 2, 10), ("infirmary", "Infirmary", 1, 6),
]
SPORTS_NAMES = ["Main field (north)", "Main field (south)", "Basketball court", "Volleyball court",
                "Indoor hall", "Yoga hall", "Athletics track", "Kabaddi and kho-kho court"]
LIBRARY_NAMES = ["Library (junior hall)", "Library (senior hall)"]


def home_room_number(class_name, section):
    index = CLASSES.index(class_name)
    floor = 0 if index < 3 else (1 if index < 8 else (2 if index < 13 else 3))
    position = index * len(SECTIONS) + SECTIONS.index(section) + 1
    return f"{floor}{position:02d}"


def build_rooms():
    rooms = []
    for class_name in CLASSES:
        for section in SECTIONS:
            number = home_room_number(class_name, section)
            rooms.append({"key": f"home:{class_name}:{section}", "id": uid("room", f"home:{class_name}:{section}"),
                          "type": "home", "name": f"Room {number} (home room of {class_name}-{section})",
                          "capacity": 40, "accessible": True})
    for key, title, count, capacity in FACILITIES:
        for number in range(1, count + 1):
            name = title if count == 1 else f"{title} {number}"
            if key == "sports":
                name = SPORTS_NAMES[number - 1]
            if key == "library":
                name = LIBRARY_NAMES[number - 1]
            rooms.append({"key": f"{key}:{number}", "id": uid("room", f"{key}:{number}"), "type": key,
                          "name": name, "capacity": capacity, "accessible": True})
    return rooms


def build_static():
    school_id = uid("school", SCHOOL["key"])
    sessions, terms, levels, section_sessions = [], [], [], []
    for year in SESSION_YEARS:
        label = session_label(year)
        sessions.append({"id": uid("session", label), "label": label, "starts_on": f"{year}-04-01",
                         "ends_on": f"{year + 1}-03-31", "school_id": school_id})
        for number, (start, end) in enumerate(((f"{year}-04-01", f"{year}-09-30"), (f"{year}-10-01", f"{year + 1}-03-31")), 1):
            terms.append({"id": uid("term", f"{label}:{number}"), "session": label, "number": number,
                          "name": f"Term {'I' if number == 1 else 'II'}", "starts_on": start, "ends_on": end})
        for class_name in CLASSES:
            for section in SECTIONS:
                section_sessions.append({"id": uid("section_session", f"{year}:{class_name}:{section}"),
                                         "session": label, "class": class_name, "section": section,
                                         "name": f"{class_name}-{section}", "capacity": 35,
                                         "home_room_id": uid("room", f"home:{class_name}:{section}")})
    for order, class_name in enumerate(CLASSES):
        levels.append({"id": uid("class_level", class_name), "name": class_name, "order": order,
                       "stage": STAGE_OF[class_name], "school_id": school_id})
    return {"school": [{"id": school_id, **SCHOOL}], "sessions": sessions, "terms": terms,
            "class_levels": levels, "section_sessions": section_sessions, "rooms": build_rooms()}


# Policies: (key, version, effective from, title, summary, supersedes version, sources)
POLICIES = [
    ("language", 1, "2021-04-01", "Language and medium of instruction policy",
     "English is the medium of teaching and the textbook language for non-language subjects; teachers may explain "
     "in Hindi; Hindi and Sanskrit are taught as languages; IX-X pupils study English plus Hindi or Sanskrit.", None,
     ["language-r3-49-2026"]),
    ("language", 2, "2026-04-01", "Language and medium of instruction policy (three languages in IX)",
     "Adds the new IX scheme: English (R1), the chosen Hindi or Sanskrit (R2) and the other as a school-assessed R3, "
     "applied to the 2026-27 IX cohort from 1 April 2026, R3 included (the founder's single start date; officially "
     "R3 is compulsory from 1 July 2026).", 1,
     ["language-r3-33-2026", "language-r3-46-2026", "language-r3-49-2026"]),
    ("assessment", 1, "2021-04-01", "Assessment, reporting and promotion policy",
     "III-VIII: Delhi weights 20 mid-year + 50 annual + 30 internal; IX and XI: Delhi 2022 school-year weights; "
     "X and XII: Board theory plus prescribed internal/practical/project; two formal reports a year.", None,
     ["delhi-elementary-2022", "delhi-assessment-2022", "delhi-promotion-2022"]),
    ("assessment", 2, "2026-04-01", "Assessment, reporting and promotion policy (new IX scheme)",
     "Adds the new IX scheme and its promotion rule (Delhi order 619-629) for the 2026-27 IX cohort.", 1,
     ["delhi-new-ix-2026", "cbse-secondary-2026"]),
    ("fees", 1, "2021-04-01", "Fee and concession policy",
     "Flat monthly tuition by stage, due on the 10th; transport by distance band excluding June; school concessions "
     "(10% younger sibling, 50% staff child, 50% dated hardship), the largest applicable, never stacked.", None, []),
    ("transport", 1, "2021-04-01", "Transport handbook",
     "School-managed contracted CNG buses with an attendant on every trip; handover only to an authorised adult; "
     "temporary pickups need a dated written authorisation.", None, ["school-safety-2024", "pib-school-safety-2024"]),
    ("inclusion", 1, "2021-04-01", "Inclusion and learning-support policy",
     "Support follows assessed need; Special Educators plan and review support with families; accommodations are "
     "recorded with scope and dates and are not exemptions.", None, ["cbse-cwsn-2024"]),
    ("attendance", 1, "2021-04-01", "Attendance and leave policy",
     "Attendance is marked daily by the Class teacher; 75% is required for annual and Board examinations; shortages "
     "up to 10% may be condoned by the Head of School on the guardian's application by 31 January.", None,
     ["delhi-elementary-2022", "delhi-promotion-2022"]),
    ("cpd", 1, "2021-04-01", "Staff continuous professional development",
     "At least 50 hours a year per teacher: 25 external and 25 in-house (Core Values and Ethics 12, Knowledge and "
     "Practice 24, Professional Growth 14).", None, ["cbse-cpd-2025"]),
]


def build_policies():
    records = []
    for key, version, start, title, summary, supersedes, sources in POLICIES:
        records.append({"id": uid("policy", f"{key}:{version}"), "policy_key": key, "version": version,
                        "title": title, "summary": summary, "effective_date": start,
                        "recorded_at": f"{start}T09:00:00+05:30",
                        "supersedes_id": uid("policy", f"{key}:{supersedes}") if supersedes else None,
                        "source_ids": sources, "approved_by_role": "principal"})
    return records


# Rule -> registry source, with the page or section the rule is read from.
RULE_SOURCES = [
    ("rounding-half-up", "delhi-elementary-2022", "s1.12"), ("elementary-weights", "delhi-elementary-2022", "s1.13"),
    ("elementary-papers", "delhi-elementary-2022", "s2-3"), ("attendance-bands", "delhi-elementary-2022", "s4.1"),
    ("coscholastic-a-c", "delhi-elementary-2022", "s6-7"), ("v-viii-pass-grace-retest", "delhi-elementary-2022", "s8"),
    ("essential-repeat", "delhi-elementary-2022", "s9"), ("exam-absence", "delhi-elementary-2022", "s10"),
    ("attendance-condonation", "delhi-elementary-2022", "s11"),
    ("private-school-application", "delhi-private-endorsement-2023", "pp.1-2"),
    ("ix-xi-weights", "delhi-assessment-2022", "pp.5, 8-11"), ("ix-xi-promotion", "delhi-promotion-2022", "rules 4-18"),
    ("new-ix-promotion", "delhi-new-ix-2026", "ss13-17"), ("sec-internal-20", "cbse-secondary-2025", "s4.2"),
    ("ix-grades", "cbse-secondary-2025", "PDF p.24"), ("x-positional-grades", "cbse-secondary-2025", "s4.1"),
    ("ix-x-areas", "cbse-secondary-2025", "s4.3-4.5"), ("hpe-strands", "HPE_SecP1_2026-27", "PDF pp.5, 7"),
    ("it402-ix", "it402-ix-2026", "p.3"), ("it402-x", "it402-x-2026", "pp.2-3"),
    ("r3-assessment", "language-r3-46-2026", "annexure"), ("new-ix-languages", "language-r3-49-2026", "pp.1-4"),
    ("vocational-rubric", "ncert-vocational-ix-draft", "printed p.xvi"),
    ("art-ix", "Art_Education_SecP1IX_2026-27", "pp.15-17"), ("pewb-ix", "PEWB_SecP1_2026-27", "p.10"),
    ("kaushal-bodh", "cbse-skill-81-2025", "annexure p.3"), ("ctai-hours", "ctai-iii-viii-2026", "pp.8, 17-18, 22"),
    ("x-two-opportunities", "board-x-two-opportunities-2026", "PDF pp.4-6"),
    ("examiners", "cbse-practical-sop-2026", "PDF pp.5-6"), ("xii-external-examiner", "cbse-marks-xii-2026", "pp.1-4"),
    ("basic-maths-xi", "cbse-basic-maths-xi-2025", "pp.1-2"), ("maths-levels-x", "cbse-acad-03-2019", "p.1"),
    ("teacher-ratio", "teacher-ratios-2026", "pp.1-2"), ("counsellor-ratio", "counsellor-ratios-2026", "pp.1-2"),
    ("pe-ratio", "cbse-affiliation-byelaws", "clause 2.4.10"), ("special-educator", "cbse-affiliation-byelaws", "clause 2.4.11"),
    ("special-educator-ratio", "pib-special-educators-2026", "S.O. 4586(E)"), ("cpd-50-hours", "cbse-cpd-2025", "p.1"),
    ("hpc-cards", "hpc-secondary", "Parts A-F"), ("ptm-calendar", "cbse-parenting-2026", "PDF pp.16-17, 58"),
    ("composite-skill-lab", "cbse-skill-13-2026", "p.1"), ("school-safety", "school-safety-2024", "p.1"),
    ("fee-regulation", "pib-fees-2026", "answer"), ("age-transition", "delhi-age-transition-2025", "pp.1, 3-5"),
]


def build_rule_sources():
    return [{"id": uid("rule_source", key), "rule_key": key, "source_id": source, "locator": locator}
            for key, source, locator in RULE_SOURCES]
