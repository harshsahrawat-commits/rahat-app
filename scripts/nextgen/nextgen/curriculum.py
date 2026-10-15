"""The versioned course catalogue, weekly time allocations and assessment schemes.

Every course NextGen teaches, with its official code where one is published,
the stage and sessions it applies to (simulated applicability, kept separate
from the official effective date), the qualification a teacher needs, and its
assessment scheme. Schemes are transcribed from the pinned sources named in
each `sources` list (docs/nextgen-reference-sources.json) and the assessment
specification; NextGen's own selections are marked `basis: "school_choice"`.

Weekly allocations are 40-minute periods: 40 a week Monday to Friday and 8 on
each working Saturday (Balvatika has 20 activity blocks and no Saturdays).
"""

from .plan import new_ix_scheme

# -- Courses ------------------------------------------------------------------
# key: (title, external code or None, reason for a blank code, kind, qualification keys, special room)
COURSE_TABLE = {
    # Balvatika learning areas (brief s3), led by the Class teacher.
    "BAL-LANG": ("Language development (English and Hindi)", None, "foundational learning area", "learning_area", ["early_years"], None),
    "BAL-NUM": ("Early numeracy", None, "foundational learning area", "learning_area", ["early_years"], None),
    "BAL-ENV": ("Our surroundings", None, "foundational learning area", "learning_area", ["early_years"], None),
    "BAL-PHY": ("Physical development and play", None, "foundational learning area", "learning_area", ["early_years"], "sports"),
    "BAL-ART": ("Art, music and movement", None, "foundational learning area", "learning_area", ["early_years"], None),
    "BAL-MUS": ("Music and movement with a specialist", None, "foundational learning area", "learning_area", ["music"], "music"),
    # Classes I-II.
    "ENG-EARLY": ("English", None, "no Board code below Class IX", "core", ["early_years"], None),
    "HIN-EARLY": ("Hindi", None, "no Board code below Class IX", "core", ["primary_hindi"], None),
    "MAT-EARLY": ("Mathematics", None, "no Board code below Class IX", "core", ["early_years"], None),
    "ENV-EARLY": ("Environmental awareness (integrated)", None, "no Board code below Class IX", "integrated", ["early_years"], None),
    "READ-EARLY": ("Reading and storytelling", None, "school learning area", "learning_area", ["early_years", "primary"], None),
    "ACT-EARLY": ("Integrated activities", None, "school learning area", "learning_area", ["early_years"], None),
    "ART-EARLY": ("Art (integrated, led by the Class teacher)", None, "no Board code below Class IX", "learning_area", ["early_years", "art"], None),
    "MUS-EARLY": ("Music", None, "no Board code below Class IX", "learning_area", ["music"], "music"),
    "PE-EARLY": ("Physical Education", None, "no Board code below Class IX", "learning_area", ["pe"], "sports"),
    # Classes III-V.
    "ENG-PREP": ("English", None, "no Board code below Class IX", "core", ["primary"], None),
    "HIN-PREP": ("Hindi", None, "no Board code below Class IX", "core", ["primary_hindi"], None),
    "MAT-PREP": ("Mathematics", None, "no Board code below Class IX", "core", ["primary"], None),
    "TWAU-PREP": ("The World Around Us (Environmental Studies)", None, "no Board code below Class IX", "core", ["primary"], None),
    "COMP-PREP": ("Computing: Computational Thinking and AI", None, "school course under the CT/AI framework", "learning_area", ["computing"], "computer_lab"),
    "ART-PREP": ("Art", None, "no Board code below Class IX", "learning_area", ["art"], "art"),
    "MUS-PREP": ("Music", None, "no Board code below Class IX", "learning_area", ["music"], "music"),
    "PE-PREP": ("Physical Education", None, "no Board code below Class IX", "learning_area", ["pe"], "sports"),
    "LIB-PREP": ("Library and reading", None, "school learning area", "learning_area", ["primary"], "library"),
    "SUPPORT-PREP": ("Learning support and revision", None, "school support lesson", "support", ["primary"], None),
    # Classes VI-VIII.
    "ENG-MID": ("English", None, "no Board code below Class IX", "core", ["tgt_english", "pgt_english"], None),
    "HIN-MID": ("Hindi", None, "no Board code below Class IX", "core", ["tgt_hindi"], None),
    "SAN-MID": ("Sanskrit", None, "no Board code below Class IX", "core", ["tgt_sanskrit"], None),
    "MAT-MID": ("Mathematics", None, "no Board code below Class IX", "core", ["tgt_maths", "pgt_maths"], None),
    "SCI-MID": ("Science", None, "no Board code below Class IX", "core", ["tgt_science"], None),
    "SST-MID": ("Social Science", None, "no Board code below Class IX", "core", ["tgt_social"], None),
    "COMP-MID": ("Computing: Computational Thinking and AI", None, "school course under the CT/AI framework", "learning_area", ["computing"], "computer_lab"),
    "CTAI-PROJ-MID": ("CT/AI interdisciplinary project", None, "school course under the CT/AI framework", "learning_area", ["tgt_science", "tgt_maths", "computing"], None),
    "KB-MID": ("Skill Education: Kaushal Bodh", None, "pre-vocational subject with no Board code", "skill", ["skills", "tgt_science", "tgt_social"], "skill"),
    "ART-MID": ("Art", None, "no Board code below Class IX", "learning_area", ["art"], "art"),
    "MUS-MID": ("Music", None, "no Board code below Class IX", "learning_area", ["music"], "music"),
    "PE-MID": ("Physical Education", None, "no Board code below Class IX", "learning_area", ["pe"], "sports"),
    "LIB-MID": ("Library and reading", None, "school learning area", "learning_area", ["tgt_english", "tgt_hindi", "tgt_social", "gs"], "library"),
    # IX (2021-22 to 2024-25) and X (every session): the continuing course.
    "ENG184": ("English Language and Literature", "184", None, "major", ["tgt_english", "pgt_english"], None),
    "HINB085": ("Hindi Course-B", "085", None, "major", ["tgt_hindi"], None),
    "SAN122": ("Sanskrit", "122", None, "major", ["tgt_sanskrit"], None),
    "MATH-IXX": ("Mathematics (Standard 041 / Basic 241 Board paper)", "041/241", None, "major", ["tgt_maths", "pgt_maths"], None),
    "SCI086": ("Science", "086", None, "major", ["tgt_science", "pgt_physics", "pgt_chemistry", "pgt_biology"], None),
    "SST087": ("Social Science", "087", None, "major", ["tgt_social", "pgt_history", "pgt_polsci", "pgt_economics"], None),
    "IT402": ("Information Technology", "402", None, "optional", ["computing"], "computer_lab"),
    "ARTED-IXX": ("Art Education (internal)", None, "internally assessed compulsory area", "internal_area", ["art", "music"], "art"),
    "HPE-IXX": ("Health and Physical Education (internal)", None, "internally assessed compulsory area", "internal_area", ["pe"], "sports"),
    "WE-IXX": ("Work Experience (SEWA)", None, "internally assessed compulsory area", "internal_area", ["any_teacher"], None),
    "ENRICH-IXX": ("Enrichment: library, general studies and fitness", None, "school enrichment for pupils not taking IT 402", "enrichment", ["enrichment"], None),
    # New IX (simulated 2025-26 cohort).
    "ENG-R1-IX26": ("English (R1)", None, "new IX course: official code not reused (brief s3)", "major", ["tgt_english", "pgt_english"], None),
    "HIN-IX26": ("Hindi (R2 or R3)", None, "new IX course: the old Hindi B code is not assigned (brief s3)", "major", ["tgt_hindi"], None),
    "SAN-IX26": ("Sanskrit (R2 or R3)", None, "new IX course: official code not reused", "major", ["tgt_sanskrit"], None),
    "MATH-IX26": ("Mathematics", None, "new IX course version", "major", ["tgt_maths", "pgt_maths"], None),
    "SCI-IX26": ("Science", None, "new IX course version (standard level)", "major", ["tgt_science", "pgt_physics", "pgt_chemistry", "pgt_biology"], None),
    "SST-IX26": ("Social Science", None, "new IX course version", "major", ["tgt_social", "pgt_history", "pgt_polsci", "pgt_economics"], None),
    "VOC-IX26": ("Vocational Education (Kaushal Vikas)", None, "new IX compulsory course", "major", ["skills"], "skill"),
    "IIS-IX26": ("Individuals in Society", None, "no official numeric scheme retrieved (source limit 3)", "school_assessed", ["tgt_social", "pgt_psychology"], None),
    "ARTED-IX26": ("Art Education", None, "new IX compulsory course", "compulsory_area", ["art", "music"], "art"),
    "PEWB-IX26": ("Physical Education and Well-being", None, "new IX compulsory course", "compulsory_area", ["pe"], "sports"),
    "CTAI-IX26": ("Computational Thinking and AI module", None, "catalogue unavailable; school module (source limit 3)", "school_assessed", ["computing"], "computer_lab"),
    "ENRICH-IX26": ("Enrichment: library, general studies and fitness", None, "school enrichment for pupils not taking IT 402", "enrichment", ["enrichment"], None),
    # XI-XII.
    "ENG301": ("English Core", "301", None, "main", ["pgt_english"], None),
    "PHY042": ("Physics", "042", None, "main", ["pgt_physics"], "physics_lab"),
    "CHE043": ("Chemistry", "043", None, "main", ["pgt_chemistry"], "chemistry_lab"),
    "MAT041": ("Mathematics", "041", None, "main", ["pgt_maths"], None),
    "BIO044": ("Biology", "044", None, "main", ["pgt_biology"], "biology_lab"),
    "CS083": ("Computer Science", "083", None, "main", ["pgt_cs"], "computer_lab"),
    "PE048": ("Physical Education", "048", None, "main", ["pgt_pe"], "sports"),
    "ACC055": ("Accountancy", "055", None, "main", ["pgt_accountancy"], None),
    "BST054": ("Business Studies", "054", None, "main", ["pgt_business"], None),
    "ECO030": ("Economics", "030", None, "main", ["pgt_economics"], None),
    "HIS027": ("History", "027", None, "main", ["pgt_history"], None),
    "POL028": ("Political Science", "028", None, "main", ["pgt_polsci"], None),
    "PSY037": ("Psychology", "037", None, "main", ["pgt_psychology"], "psychology_lab"),
    "HPE-XIXII": ("Health and Physical Education (internal)", None, "internally assessed compulsory area", "internal_area", ["pe"], "sports"),
    "WE-XIXII": ("Work Experience (SEWA)", None, "internally assessed compulsory area", "internal_area", ["any_teacher"], None),
    "GS-XIXII": ("General Studies", None, "internally assessed compulsory area", "internal_area", ["gs"], None),
    "ENRICH-XIXII": ("Enrichment: library and study skills", None, "school enrichment for pupils without a sixth subject", "enrichment", ["enrichment"], None),
    # Every III-XII pupil's main club (brief s6), on working Saturdays.
    "CLUB": ("Club", None, "school activity", "activity", ["any_teacher"], None),
}

# Which qualification keys may teach a course key beyond its own list:
# a PGT may teach the same subject at TGT level.
QUALIFICATION_ALSO = {
    "pgt_english": ["tgt_english"], "pgt_maths": ["tgt_maths"], "pgt_physics": ["tgt_science"],
    "pgt_chemistry": ["tgt_science"], "pgt_biology": ["tgt_science"], "pgt_history": ["tgt_social"],
    "pgt_polsci": ["tgt_social"], "pgt_economics": ["tgt_social"], "pgt_pe": ["pe"], "pgt_cs": ["computing"],
}


def course(key):
    title, code, reason, kind, quals, room = COURSE_TABLE[key]
    return {"key": key, "title": title, "external_code": code, "external_code_reason": reason,
            "kind": kind, "qualifications": quals, "room": room}


# -- Weekly allocations ---------------------------------------------------------
# A line is (form, course or block, singles, doubles, teacher role).
#   form "section": the whole Section with one teacher.
#   form "pair": two practical subjects; the Section splits into two batches that
#        swap labs, so each line of two doubles gives every pupil one double of each.
#   form "band": a cross-Section block; every pupil of the band's Sections is in
#        exactly one of the block's groups at once (groups come from subject choices).
# role "class_teacher" prefers the Section's Class teacher.
TRACKS = {
    "balvatika": {
        "weekday": [("section", "BAL-LANG", 5, 0, "class_teacher"), ("section", "BAL-NUM", 5, 0, "class_teacher"),
                    ("section", "BAL-ENV", 3, 0, "class_teacher"), ("section", "BAL-PHY", 3, 0, "class_teacher"),
                    ("section", "BAL-ART", 3, 0, "class_teacher"), ("section", "BAL-MUS", 1, 0, "specialist")],
        "saturday": [],
    },
    "early": {
        "weekday": [("section", "ENG-EARLY", 9, 0, "class_teacher"), ("section", "MAT-EARLY", 9, 0, "class_teacher"),
                    ("section", "ENV-EARLY", 3, 0, "class_teacher"), ("section", "READ-EARLY", 6, 0, "specialist"),
                    ("section", "HIN-EARLY", 7, 0, "specialist"), ("section", "ART-EARLY", 2, 0, "class_teacher"),
                    ("section", "MUS-EARLY", 2, 0, "specialist"), ("section", "PE-EARLY", 2, 0, "specialist")],
        "saturday": [("section", "ART-EARLY", 1, 0, "class_teacher"), ("section", "READ-EARLY", 3, 0, "specialist"),
                     ("section", "ACT-EARLY", 4, 0, "class_teacher")],
    },
    "preparatory": {
        "weekday": [("section", "ENG-PREP", 9, 0, "class_teacher"), ("section", "MAT-PREP", 8, 0, "specialist"),
                    ("section", "TWAU-PREP", 6, 0, "class_teacher"), ("section", "HIN-PREP", 6, 0, "specialist"),
                    ("section", "COMP-PREP", 2, 0, "specialist"), ("section", "ART-PREP", 2, 0, "specialist"),
                    ("section", "MUS-PREP", 2, 0, "specialist"), ("section", "PE-PREP", 3, 0, "specialist"),
                    ("section", "LIB-PREP", 2, 0, "specialist")],
        "saturday": [("section", "COMP-PREP", 1, 0, "specialist"), ("section", "MUS-PREP", 1, 0, "specialist"),
                     ("section", "PE-PREP", 1, 0, "specialist"), ("section", "LIB-PREP", 1, 0, "specialist"),
                     ("section", "SUPPORT-PREP", 3, 0, "class_teacher"), ("club", "CLUB", 1, 0, "adviser")],
    },
    "middle": {
        "weekday": [("section", "ENG-MID", 6, 0, "specialist"), ("section", "HIN-MID", 4, 0, "specialist"),
                    ("section", "SAN-MID", 3, 0, "specialist"), ("section", "MAT-MID", 6, 0, "specialist"),
                    ("section", "SCI-MID", 6, 0, "specialist"), ("section", "SST-MID", 5, 0, "specialist"),
                    ("section", "COMP-MID", 3, 0, "specialist"), ("section", "KB-MID", 0, 2, "specialist"),
                    ("section", "MUS-MID", 1, 0, "specialist"), ("section", "PE-MID", 2, 0, "specialist")],
        "saturday": [("section", "ART-MID", 1, 0, "specialist"), ("section", "LIB-MID", 2, 0, "specialist"),
                     ("section", "KB-MID", 0, 1, "specialist"),
                     ("section", "CTAI-PROJ-MID", 0, 1, "specialist"), ("club", "CLUB", 1, 0, "adviser")],
    },
    "secondary_legacy": {
        "weekday": [("section", "ENG184", 6, 0, "specialist"), ("section", "MATH-IXX", 4, 0, "specialist"),
                    ("section", "SCI086", 5, 0, "specialist"), ("pair", ("SCI086", "MATH-IXX"), 0, 2, "specialist"),
                    ("section", "SST087", 6, 0, "specialist"), ("section", "HPE-IXX", 3, 0, "specialist"),
                    ("band", "LANG", 5, 0, "specialist"), ("band", "IT", 5, 1, "specialist")],
        "saturday": [("band", "IT", 3, 0, "specialist"), ("section", "WE-IXX", 0, 1, "specialist"),
                     ("section", "ARTED-IXX", 1, 0, "specialist"), ("section", "HPE-IXX", 1, 0, "specialist"),
                     ("club", "CLUB", 1, 0, "adviser")],
    },
    "secondary_new_ix": {
        "weekday": [("section", "ENG-R1-IX26", 5, 0, "specialist"), ("section", "MATH-IX26", 3, 0, "specialist"),
                    ("section", "SCI-IX26", 4, 0, "specialist"), ("pair", ("SCI-IX26", "MATH-IX26"), 0, 2, "specialist"),
                    ("section", "SST-IX26", 5, 0, "specialist"), ("section", "VOC-IX26", 1, 1, "specialist"),
                    ("section", "PEWB-IX26", 2, 0, "specialist"), ("section", "IIS-IX26", 1, 0, "specialist"),
                    ("section", "CTAI-IX26", 1, 0, "specialist"), ("section", "ARTED-IX26", 1, 0, "specialist"),
                    ("band", "LANG-R2", 4, 0, "specialist"), ("band", "LANG-R3", 2, 0, "specialist"),
                    ("band", "IT", 3, 1, "specialist")],
        "saturday": [("section", "VOC-IX26", 0, 1, "specialist"), ("section", "ARTED-IX26", 1, 0, "specialist"),
                     ("section", "PEWB-IX26", 1, 0, "specialist"), ("section", "CTAI-IX26", 1, 0, "specialist"),
                     ("section", "IIS-IX26", 2, 0, "specialist"), ("club", "CLUB", 1, 0, "adviser")],
    },
    "senior": {
        # Section-level lines are filtered per Section by its stream (see section_lines()).
        "weekday": [("section", "ENG301", 6, 0, "specialist"),
                    ("section@science", "PHY042", 5, 0, "specialist"), ("section@science", "CHE043", 5, 0, "specialist"),
                    ("pair@science", ("PHY042", "CHE043"), 0, 2, "specialist"),
                    ("section@commerce", "ACC055", 7, 0, "specialist"), ("section@commerce", "BST054", 7, 0, "specialist"),
                    ("section@commerce", "ECO030", 7, 0, "specialist"),
                    ("section@humanities", "HIS027", 5, 0, "specialist"), ("section@humanities", "POL028", 7, 0, "specialist"),
                    ("section@humanities", "ECO030", 7, 0, "specialist"), ("section@humanities", "PSY037", 5, 0, "specialist"),
                    ("pair@humanities", ("PSY037", "HIS027"), 0, 2, "specialist"),
                    ("band", "SCI-X", 5, 1, "specialist"), ("band", "SCI-Y", 5, 1, "specialist"),
                    ("band", "COM-Z", 5, 1, "specialist"), ("band", "SIXTH", 3, 0, "specialist"),
                    ("section", "HPE-XIXII", 2, 0, "specialist"), ("section", "GS-XIXII", 1, 0, "specialist")],
        "saturday": [("band", "SIXTH", 0, 1, "specialist"), ("section", "HPE-XIXII", 1, 0, "specialist"),
                     ("section", "WE-XIXII", 0, 1, "specialist"), ("section", "GS-XIXII", 2, 0, "specialist"),
                     ("club", "CLUB", 1, 0, "adviser")],
    },
}

STREAM_OF_SECTION = {"A": "science", "B": "science", "C": "commerce", "D": "commerce", "E": "humanities"}
BAND_SECTIONS = {"SCI-X": ("A", "B"), "SCI-Y": ("A", "B"), "COM-Z": ("C", "D"),
                 "SIXTH": ("A", "B", "C", "D", "E"), "LANG": ("A", "B", "C", "D", "E"),
                 "LANG-R2": ("A", "B", "C", "D", "E"), "LANG-R3": ("A", "B", "C", "D", "E"),
                 "IT": ("A", "B", "C", "D", "E")}


def track(class_name, year):
    from .plan import STAGE_OF
    stage = STAGE_OF[class_name]
    if stage == "secondary":
        return "secondary_new_ix" if class_name == "IX" and new_ix_scheme(year) else "secondary_legacy"
    return stage


def section_lines(class_name, section, year, grid):
    """The allocation lines that apply to one Section, with stream-specific lines resolved."""
    lines = []
    for form, what, singles, doubles, role in TRACKS[track(class_name, year)][grid]:
        base, _, stream = form.partition("@")
        if stream and STREAM_OF_SECTION[section] != stream:
            continue
        lines.append((base, what, singles, doubles, role))
    return lines


# -- Time requirements ---------------------------------------------------------
# Hard gates for the timetable validator (named requirements in the brief and
# rulebook) and syllabus design hours that are reported, not gated.
TIME_REQUIREMENTS = [
    {"key": "rte-days-i-v", "classes": ["I", "II", "III", "IV", "V"], "measure": "school_days", "minimum": 200,
     "gate": True, "source": "rte-act-2009", "note": "RTE Schedule floor as stated in the rulebook; the Act could not be re-fetched on 12 Oct 2026"},
    {"key": "rte-days-vi-viii", "classes": ["VI", "VII", "VIII"], "measure": "school_days", "minimum": 220,
     "gate": True, "source": "rte-act-2009", "note": "as above"},
    {"key": "rte-hours-i-v", "classes": ["I", "II", "III", "IV", "V"], "measure": "instructional_hours", "minimum": 800,
     "gate": True, "source": "rte-act-2009", "note": "as above"},
    {"key": "rte-hours-vi-viii", "classes": ["VI", "VII", "VIII"], "measure": "instructional_hours", "minimum": 1000,
     "gate": True, "source": "rte-act-2009", "note": "as above"},
    {"key": "ctai-iii-v", "classes": ["III", "IV", "V"], "measure": "course_hours", "courses": ["COMP-PREP"], "minimum": 50,
     "gate": True, "source": "ctai-iii-viii-2026", "note": "50 hours integrated with subjects; counted once"},
    {"key": "ctai-ct-ai-vi-viii", "classes": ["VI", "VII", "VIII"], "measure": "course_hours", "courses": ["COMP-MID"], "minimum": 60,
     "gate": True, "source": "ctai-iii-viii-2026", "note": "computational thinking 40 + introductory AI 20"},
    {"key": "ctai-projects-vi-viii", "classes": ["VI", "VII", "VIII"], "measure": "course_hours",
     "courses": ["CTAI-PROJ-MID", "integrated:CTAI"], "minimum": 40, "gate": True, "source": "ctai-iii-viii-2026",
     "note": "interdisciplinary projects 40, partly integrated into Science and Mathematics periods tagged CT/AI"},
    {"key": "kaushal-bodh", "classes": ["VI", "VII", "VIII"], "measure": "course_hours", "courses": ["KB-MID"], "minimum": 110,
     "gate": True, "source": "cbse-skill-81-2025", "note": "110 hours, about 160 periods, as two doubles a week"},
    {"key": "it402-syllabus", "classes": ["IX", "X"], "measure": "course_hours", "courses": ["IT402"], "minimum": 200,
     "gate": False, "source": "it402-x-2026", "note": "syllabus design hours; X loses February and March to Board study leave"},
    {"key": "hpe-syllabus-ix-x", "classes": ["IX", "X"], "measure": "course_periods", "courses": ["HPE-IXX", "WE-IXX"],
     "minimum": 200, "gate": False, "source": "HPE_SecP1_2026-27", "note": "syllabus design periods (strands 1-4)"},
]

# Integrated CT/AI minutes (counted once, inside these course periods): one
# Science period a week and one Mathematics period every other week in VI-VIII.
INTEGRATED_CTAI = {"SCI-MID": 1.0, "MAT-MID": 0.5}

# -- Assessment schemes -----------------------------------------------------------
GRADES_IX = [(91, "A1"), (81, "A2"), (71, "B1"), (61, "B2"), (51, "C1"), (41, "C2"), (33, "D")]
ATTENDANCE_BANDS = [(96, 5), (91, 4), (86, 3), (81, 2), (76, 1), (0, 0)]
COSCHOLASTIC_3 = {"A": "Outstanding", "B": "Very Good", "C": "Good"}
GRADES_A_E = {"A": "Exemplary", "B": "Proficient", "C": "Developing", "D": "Emerging", "E": "Beginner"}
HPC_LEVELS = ["Beginner", "Proficient", "Advanced"]

ELEM_INTERNAL = [("attendance", 5), ("subject_enrichment", 5), ("project", 5), ("portfolio", 5),
                 ("multiple_assessment", 5), ("periodic_tests", 5)]
SEC_INTERNAL = [("periodic_tests", 5), ("multiple_assessment", 5), ("portfolio", 5), ("subject_enrichment", 5)]

SCHEMES = {
    "elem-iii-v": {
        "title": "Classes III-V core subject (Delhi order 717-727)", "paper_max": 50, "paper_minutes": 120,
        "paper_sections": [("competency_based", 20), ("objective", 10), ("short_long_answer", 20)],
        "weights": {"mid_year": 20, "annual": 50}, "internal": ELEM_INTERNAL, "pt_max": 20, "pt_count": 2,
        "pt_rule": "mean proportion of the two periodic tests x 5", "annual_scope": "Term II syllabus",
        "rounding": "half-up to a whole mark at each contribution and the final total (s1.12)",
        "calculation_version": "delhi-elem-2022-v1", "sources": [("delhi-elementary-2022", "s1.12, s1.13, s2, s4")],
    },
    "elem-vi-viii": {
        "title": "Classes VI-VIII core subject (Delhi order 717-727)", "paper_max": 60, "paper_minutes": 150,
        "paper_sections": [("competency_based", 24), ("objective", 12), ("short_long_answer", 24)],
        "weights": {"mid_year": 20, "annual": 50}, "internal": ELEM_INTERNAL, "pt_max": 20, "pt_count": 2,
        "pt_rule": "mean proportion of the two periodic tests x 5", "annual_scope": "whole year's syllabus",
        "rounding": "half-up to a whole mark at each contribution and the final total (s1.12)",
        "calculation_version": "delhi-elem-2022-v1", "sources": [("delhi-elementary-2022", "s1.12, s1.13, s3, s4")],
    },
    "sec-major": {
        "title": "IX-X major subject: 80 theory + 20 internal", "paper_max": 80, "paper_minutes": 180,
        "weights": {"mid_year": 30, "annual": 50}, "internal": SEC_INTERNAL, "pt_max": 25, "pt_count": 3,
        "pt_rule": "average of the best two of three periodic tests (proportion) x 5",
        "rounding": "half-up to a whole mark at each contribution and the final total",
        "calculation_version": "delhi-ix-2022-v1",
        "sources": [("delhi-assessment-2022", "pp.5, 8-11"), ("cbse-secondary-2025", "s4-4.2.4, PDF pp.23-27"),
                    ("cbse-secondary-2026", "assessment section, PDF pp.24-28")],
    },
    "it402-ix": {
        "title": "IX Information Technology 402", "theory_max": 50, "practical_max": 50,
        "weights": {"mid_year_theory": 20, "mid_year_practical": 20, "annual_theory": 30, "annual_practical": 30},
        "practical_components": [("practical_examination", 15), ("written_test", 10), ("viva_voce", 10),
                                 ("practical_file", 10), ("project_viva", 5)],
        "calculation_version": "it402-ix-2026-v1",
        "sources": [("it402-ix-2026", "p.3"), ("delhi-assessment-2022", "pp.5, 8-11 (50 + 50 subjects)")],
    },
    "it402-x": {
        "title": "X Information Technology 402", "theory_max": 50, "practical_max": 50,
        "practical_components": [("practical_writer", 5), ("practical_calc", 5), ("practical_base", 10),
                                 ("viva_voce", 10), ("project", 10), ("portfolio", 10)],
        "calculation_version": "it402-x-2026-v1", "sources": [("it402-x-2026", "pp.2-3")],
    },
    "r3-ix26": {
        "title": "IX R3 language, school-assessed out of 100", "components": [
            ("listening_speaking", 40), ("creative_writing", 15), ("reading", 20), ("writing", 10), ("project", 15)],
        "qualifying": 33, "calculation_version": "acad-46-2026-v1", "sources": [("language-r3-46-2026", "annexure, PDF pp.3-5")],
    },
    "voc-ix26": {
        "title": "IX Vocational Education (Kaushal Vikas): suggested 100-point rubric adopted by the school",
        "components": [("written", 25), ("demonstration_oral", 20), ("site_visit_notes", 5), ("portfolio", 30),
                       ("teacher_observation", 20)],
        "written_checks": {"mid_year": (25, 10), "annual": (25, 15)}, "projects": 3,
        "rule": "practical 75 = mean of the three projects' practical proportions x 75; written 25 from the two checks",
        "term_split_basis": "school_choice", "calculation_version": "kaushal-vikas-2026-v1",
        "sources": [("ncert-vocational-ix-draft", "printed p.xvi")],
    },
    "art-ix26": {
        "title": "IX Art Education", "theory_max": 40, "practical_max": 60,
        "forms": ["Visual Arts", "Music", "Theatre", "Dance"], "form_components": [("practical_performance", 40), ("internal", 20)],
        "rule": "practical 60 = mean of the four art forms' scores out of 60",
        "calculation_version": "art-ix-2026-v1", "sources": [("Art_Education_SecP1IX_2026-27", "pp.15-17")],
    },
    "pewb-ix26": {
        "title": "IX Physical Education and Well-being", "components": [
            ("theory_viva", 20), ("project_sports_file", 40), ("practical_skills", 40)],
        "calculation_version": "pewb-ix-2026-v1", "sources": [("PEWB_SecP1_2026-27", "p.10")],
    },
    "iis-ix26": {"title": "IX Individuals in Society: descriptors only", "levels": HPC_LEVELS,
                 "calculation_version": "school-iis-v1", "sources": [], "basis": "school_choice"},
    "ctai-ix26": {"title": "IX CT/AI module: completion status", "statuses": ["completed", "in_progress", "not_started"],
                  "calculation_version": "school-ctai-v1", "sources": [], "basis": "school_choice"},
    "legacy-areas-ix-x": {
        "title": "IX-X internal areas: Art Education, HPE, Work Experience", "grades": GRADES_A_E,
        "hpe_strands": [("games_sports", 90, 50), ("health_fitness", 50, 25), ("sewa", 50, 25), ("health_activity_card", 10, 0)],
        "calculation_version": "cbse-ix-x-areas-v1",
        "sources": [("cbse-secondary-2025", "s4.3-4.5, PDF pp.27-29"), ("HPE_SecP1_2026-27", "PDF pp.5, 7")],
    },
    "senior-areas": {
        "title": "XI-XII internal areas: HPE, Work Experience, General Studies",
        "grades": ["A1", "A2", "B1", "B2", "C1", "C2", "D1", "D2", "E"],
        "sewa_project": [("self", 5), ("peer", 5), ("mentor", 15)], "calculation_version": "cbse-xi-xii-areas-v1",
        "sources": [("HPE_SecP2_2026-27", "PDF pp.5, 7"), ("WorkExperience_SecP2_2026-27", "PDF pp.2, 16"),
                    ("GeneralStudies_SecP2_2026-27", "PDF p.7")],
    },
}

# XI-XII subject components per Class: (theory max, internal/practical max, components).
SENIOR_SUBJECTS = {
    "ENG301": {"theory": 80, "internal": 20, "kind": "internal", "external_examiner": False,
               "XI": [("listening", 5), ("speaking", 5), ("project", 10)],
               "XII": [("listening", 5), ("speaking", 5), ("project", 10)],
               "source": ("English_core_SecP2_2026-27", "pp.8-9, 12-13")},
    "MAT041": {"theory": 80, "internal": 20, "kind": "internal", "external_examiner": False,
               "XI": [("periodic_tests_best_two", 10), ("mathematics_activities", 10)],
               "XII": [("periodic_tests_best_two", 10), ("mathematics_activities", 10)],
               "source": ("Maths_SecP2_2026-27", "pp.5, 10")},
    "PHY042": {"theory": 70, "internal": 30, "kind": "practical", "external_examiner": True,
               "XI": [("experiment_section_a", 7), ("experiment_section_b", 7), ("practical_record", 5),
                      ("activity", 3), ("investigatory_project", 3), ("viva", 5)],
               "XII": [("experiment_section_a", 7), ("experiment_section_b", 7), ("practical_record", 5),
                       ("activity", 3), ("investigatory_project", 3), ("viva", 5)],
               "minima": {"experiments": 12, "activities": 6},
               "source": ("Physics_SecP2_2026-27", "pp.7, 17")},
    "CHE043": {"theory": 70, "internal": 30, "kind": "practical", "external_examiner": True,
               "XI": [("volumetric_analysis", 8), ("salt_analysis", 8), ("content_based_experiment", 6),
                      ("project", 4), ("class_record_viva", 4)],
               "XII": [("volumetric_analysis", 8), ("salt_analysis", 8), ("content_based_experiment", 6),
                       ("project", 4), ("class_record_viva", 4)],
               "minima": {"experiments": 12, "activities": 0},
               "source": ("Chemistry_SecP2_2026-27", "pp.4, 10")},
    "BIO044": {"theory": 70, "internal": 30, "kind": "practical", "external_examiner": True,
               "XI": [("major_experiment", 5), ("minor_experiment", 4), ("slide_preparation", 5), ("spotting", 7),
                      ("practical_record_viva", 4), ("project_record_viva", 5)],
               "XII": [("major_experiment", 5), ("minor_experiment", 4), ("slide_preparation", 5), ("spotting", 7),
                       ("practical_record_viva", 4), ("investigatory_project_viva", 5)],
               "minima": {"experiments": 13, "activities": 0},
               "source": ("Biology_SecP2_2026-27", "pp.6, 12")},
    "CS083": {"theory": 70, "internal": 30, "kind": "practical", "external_examiner": True,
              "XI": [("lab_test_python", 12), ("report_file", 7), ("viva", 3), ("project", 8)],
              "XII": [("lab_test_python", 8), ("lab_test_sql", 4), ("report_file", 7), ("project", 8), ("viva", 3)],
              "minima": {"programs": 20},
              "source": ("Computer_Science_SecP2_2026-27", "pp.3, 7")},
    "PSY037": {"theory": 70, "internal": 30, "kind": "practical", "external_examiner": True,
               "XI": [("experiment_file", 5), ("project_file", 5), ("viva", 5), ("experiment_report", 15)],
               "XII": [("practical_file_case_profile", 10), ("viva", 5), ("two_tests_report", 15)],
               "source": ("Psychology_SecP2_2026-27", "pp.6, 11")},
    "PE048": {"theory": 70, "internal": 30, "kind": "practical", "external_examiner": True,
              "XI": [("fitness_test", 6), ("games_sports_skill", 7), ("yogic_practices", 7), ("record_file", 5), ("viva", 5)],
              "XII": [("fitness_test", 6), ("games_sports_skill", 7), ("yogic_practices", 7), ("record_file", 5), ("viva", 5)],
              "source": ("PhysicalEducation_SecP2_2026-27", "pp.12, 26")},
    "ACC055": {"theory": 80, "internal": 20, "kind": "project", "external_examiner": True,
               "XI": [("project_file", 12), ("viva", 8)], "XII": [("project_file", 12), ("viva", 8)],
               "xi_basis": "XI lists Project Work 20 without a split; the XII split (file 12, viva 8) is adopted",
               "xii_option": "financial statement analysis (computerised accounting not offered)",
               "source": ("Accountancy_SecP2_2026-27", "pp.2, 6, 9, 15")},
    "BST054": {"theory": 80, "internal": 20, "kind": "project", "external_examiner": True,
               "XI": [("participation", 2), ("presentation", 2), ("content_research", 4), ("analysis", 4), ("viva", 8)],
               "XII": [("participation", 2), ("presentation", 2), ("content_research", 4), ("analysis", 4), ("viva", 8)],
               "source": ("BusinessStudies_SecP2_2026-27", "p.23")},
    "ECO030": {"theory": 80, "internal": 20, "kind": "project", "external_examiner": True,
               "XI": [("relevance", 3), ("content_research", 6), ("presentation", 3), ("viva", 8)],
               "XII": [("relevance", 3), ("content_research", 6), ("presentation", 3), ("viva", 8)],
               "source": ("Economics_SecP2_2026-27", "p.11")},
    "HIS027": {"theory": 80, "internal": 20, "kind": "project", "external_examiner": True,
               "XI": [("synopsis_apr_jul", 6), ("planning_data_aug_oct", 5), ("analysis_conclusion_nov_jan", 5), ("final_viva", 4)],
               "XII": [("synopsis_apr_jul", 6), ("planning_data_aug_oct", 5), ("analysis_conclusion_nov_jan", 5), ("final_viva", 4)],
               "source": ("History_SecP2_2026-27", "p.18")},
    "POL028": {"theory": 80, "internal": 20, "kind": "project", "external_examiner": True,
               "XI": [("project", 10), ("viva", 10)], "XII": [("project", 10), ("viva", 10)],
               "source": ("PoliticalScience_SecP2_2026-27", "pp.18-19")},
}

# Delhi's XI school-year weights (assessment specification, "XI-XII subject components").
XI_WEIGHTS = {
    70: {"mid_year_theory": 20, "mid_year_practical": 10, "annual_theory": 50, "annual_practical": 20},
    80: {"mid_year_theory": 30, "annual_theory": 50, "internal": 20},
}

# One exam timetable per kind of sitting, the same for every school series and the Board, so a subject's paper falls on
# one day and no pupil sits two papers on a day. Each map gives subjects that are taken together different days for all
# fifteen agreed XI-XII combinations (three streams, the optional subject and the agreed extras); validate/marks.py
# checks every pupil's sittings, so a combination added later that breaks a map fails the package.
SENIOR_PAPER_DAY = {"ENG301": 0, "CS083": 1, "PE048": 2, "MAT041": 3, "HIS027": 3, "ECO030": 4, "PHY042": 4,
                    "CHE043": 5, "ACC055": 5, "POL028": 5, "BIO044": 6, "BST054": 6, "PSY037": 6}
SENIOR_PRACTICAL_DAY = {"CS083": 0, "PE048": 1, "BIO044": 2, "PSY037": 2, "CHE043": 3, "PHY042": 4}
# Board practical and project assessments with an external examiner (XII): six days.
SENIOR_EXTERNAL_DAY = {"CS083": 0, "PE048": 1, "BIO044": 2, "ECO030": 2, "ACC055": 3, "CHE043": 3, "HIS027": 3,
                       "BST054": 4, "PHY042": 4, "POL028": 4, "PSY037": 5}
# Class X Board papers: Hindi B and Sanskrit share a day (a pupil takes one); IT 402 has its own.
X_BOARD_DAY = {"ENG184": 0, "HINB085": 1, "SAN122": 1, "MATH-IXX": 2, "SCI086": 3, "SST087": 4, "IT402": 5}


def scheme_for(course_key, class_name, year):
    """The scheme key that assesses a course in a Class and session."""
    if course_key in ("ENG-PREP", "HIN-PREP", "MAT-PREP", "TWAU-PREP"):
        return "elem-iii-v"
    if course_key in ("ENG-MID", "HIN-MID", "SAN-MID", "MAT-MID", "SCI-MID", "SST-MID"):
        return "elem-vi-viii"
    if course_key in ("ENG184", "HINB085", "SAN122", "MATH-IXX", "SCI086", "SST087",
                      "ENG-R1-IX26", "MATH-IX26", "SCI-IX26", "SST-IX26"):
        return "sec-major"
    if course_key in ("HIN-IX26", "SAN-IX26"):
        return "sec-major"  # as R2; R3 enrolments use r3-ix26 (see groups)
    if course_key == "IT402":
        return "it402-x" if class_name == "X" else "it402-ix"
    if course_key == "VOC-IX26":
        return "voc-ix26"
    if course_key == "ARTED-IX26":
        return "art-ix26"
    if course_key == "PEWB-IX26":
        return "pewb-ix26"
    if course_key == "IIS-IX26":
        return "iis-ix26"
    if course_key == "CTAI-IX26":
        return "ctai-ix26"
    if course_key in ("ARTED-IXX", "HPE-IXX", "WE-IXX"):
        return "legacy-areas-ix-x"
    if course_key in ("HPE-XIXII", "WE-XIXII", "GS-XIXII"):
        return "senior-areas"
    if course_key in SENIOR_SUBJECTS:
        return f"senior-{course_key}-{class_name}"
    return None
