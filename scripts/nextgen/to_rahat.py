"""Turn NextGen's records into a package in Rahat's school import format.

Usage:
    python3 scripts/nextgen/to_rahat.py <nextgen-v2.zip or folder> <out folder>

Reads the canonical records of NextGen's offline package v2 straight out of
its zip, never unpacking it, or from a folder that holds `canonical/`, and
writes the package `docs/school-import-format.md` describes: `package.json`
and one JSON Lines file per kind, for `npm run school:check`, `school:create`
and `school:import`. Step 2 of `docs/build-plan.md`, the loader's first half:
only the families Rahat has rooms for are converted (staff, Classes and
Sections, subjects and teaching groups, children and their places, families,
the register, tests and marks, the calendar, remarks and notices); clubs,
houses, fees, transport and the rest wait for their flows. The loader's
second half adds the timetable (the bell, rooms and each Section's week).

What becomes what is in docs/school-import-format.md, "NextGen in this
format". As the owner chose on 30 October 2026:
  - each term's report summary is the Class teacher's remark about the child
    as a whole, shared after the parent-teacher meeting that follows it;
  - the PTM circulars and the Class IX orientation notice are notices from the
    Principal to the parents they went to;
  - the register: NextGen's "exempt" (away on school duty) is present with the
    reason in the note, an approved medical absence is medical leave.
NextGen's School Administrator is the school's admin, named in package.json
for school:create, and is not loaded again as staff.

The package holds everything NextGen has, to 31 March 2027; the loader stops
at the loading day. Names and contacts are as NextGen's records hold them
last. Every record keeps its NextGen id, so a load can be traced back.

Standard library only, Python 3.9 or later (the Mac's own python3 will do).
"""

import argparse
import datetime as dt
import io
import json
import os
import re
import sys
import time
import zipfile
from collections import Counter, defaultdict

FORMAT = "rahat-school-import/1"
SOURCE = "nextgen-v2"
SCHOOL = {"name": "NextGen Public School", "slug": "nextgen", "board": "CBSE"}

# The order the loader writes them (scripts/school-import/package.mjs, KINDS).
KINDS = [
    "sessions", "classes", "sections", "subjects", "class_subjects", "staff", "responsibilities", "department_members", "groups",
    "teaching", "periods", "rooms", "lessons", "children", "places", "subject_choices", "guardians", "guardian_links", "calendar_weeks",
    "calendar_days", "attendance", "tests", "marks", "mark_corrections", "remarks", "notices", "staff_leaves",
    "substitutions", "payslips",
]

IST = dt.timezone(dt.timedelta(hours=5, minutes=30))

# ── Classes ──────────────────────────────────────────────────────────────────
# NextGen's name: Rahat's name, the short name that starts a Section label,
# and the hidden level (docs/school-architecture.md, part 5).
CLASSES = {
    "Balvatika-I": ("Balvatika I", "BV1", -2),
    "Balvatika-II": ("Balvatika II", "BV2", -1),
    "Balvatika-III": ("Balvatika III", "BV3", 0),
}
for _n, _roman in enumerate(["I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X", "XI", "XII"], start=1):
    CLASSES[_roman] = (f"Class {_roman}", str(_n), _n)
BALVATIKA = ["Balvatika-I", "Balvatika-II", "Balvatika-III"]
MAIN = [c for c in CLASSES if c not in BALVATIKA]

# ── The timetable ────────────────────────────────────────────────────────────
# NextGen's bell for Classes I to XII, in minutes from midnight, as its
# generator places every lesson (scripts/nextgen/nextgen/timetable.py,
# MAIN_PERIODS; NextGen's records name a lesson's first period and length,
# not its times). The same in every session.
PERIODS = {1: (465, 505), 2: (505, 545), 3: (545, 585), 4: (585, 625),
           5: (655, 695), 6: (695, 735), 7: (735, 775), 8: (775, 815)}
# NextGen's three kinds of staff leave are three of Rahat's own.
LEAVE_TYPES = {"casual": "casual", "medical": "medical", "earned": "earned"}
WEEKDAYS = {"Mon": 1, "Tue": 2, "Wed": 3, "Thu": 4, "Fri": 5, "Sat": 6}


def class_span(text):
    """The NextGen Classes a scope like 'III-V', 'Balvatika-I to II' or 'Junior (Balvatika-V)' covers."""
    inner = re.search(r"\(([^)]*)\)", text)
    ends = re.findall(r"Balvatika-[IVX]+|[IVX]+", (inner.group(1) if inner else text).replace(" to ", "-"))
    if len(ends) == 1 and ends[0] not in CLASSES and ends[0].startswith("Balvatika-"):
        ends = ["Balvatika-I", ends[0].split("-")[1]]  # 'Balvatika-V': Balvatika I to Class V
    order = list(CLASSES)
    first, last = (ends[0], ends[-1]) if ends else ("", "")
    if first not in CLASSES or last not in CLASSES:
        raise SystemExit(f"to_rahat: cannot read the Classes in {text!r}")
    return order[order.index(first): order.index(last) + 1]


# ── Subjects ─────────────────────────────────────────────────────────────────
# A Rahat subject is one name across the years, so a child's English in
# Class VIII and in Class IX is one subject on their page; NextGen's courses
# differ by stage and Board code. Clubs (CLUB) wait for the clubs flow.
SUBJECTS = {
    "BAL-LANG": "Language development", "BAL-NUM": "Early numeracy", "BAL-ENV": "Our surroundings",
    "BAL-PHY": "Physical development and play", "BAL-ART": "Art, music and movement", "BAL-MUS": "Music and movement",
    "ENG-EARLY": "English", "ENG-PREP": "English", "ENG-MID": "English", "ENG184": "English", "ENG-R1-IX26": "English",
    "ENG301": "English",
    "HIN-EARLY": "Hindi", "HIN-PREP": "Hindi", "HIN-MID": "Hindi", "HINB085": "Hindi", "HIN-IX26": "Hindi",
    "SAN-MID": "Sanskrit", "SAN122": "Sanskrit", "SAN-IX26": "Sanskrit",
    "MAT-EARLY": "Mathematics", "MAT-PREP": "Mathematics", "MAT-MID": "Mathematics", "MATH-IXX": "Mathematics",
    "MATH-IX26": "Mathematics", "MAT041": "Mathematics",
    "ENV-EARLY": "Environmental awareness", "TWAU-PREP": "The World Around Us", "READ-EARLY": "Reading and storytelling",
    "ACT-EARLY": "Integrated activities", "ART-EARLY": "Art", "ART-PREP": "Art", "ART-MID": "Art",
    "MUS-EARLY": "Music", "MUS-PREP": "Music", "MUS-MID": "Music",
    "PE-EARLY": "Physical Education", "PE-PREP": "Physical Education", "PE-MID": "Physical Education",
    "PE048": "Physical Education",
    "COMP-PREP": "Computing", "COMP-MID": "Computing", "LIB-PREP": "Library and reading", "LIB-MID": "Library and reading",
    "SUPPORT-PREP": "Learning support and revision",
    "SCI-MID": "Science", "SCI086": "Science", "SCI-IX26": "Science",
    "SST-MID": "Social Science", "SST087": "Social Science", "SST-IX26": "Social Science",
    "CTAI-PROJ-MID": "CT and AI project", "KB-MID": "Kaushal Bodh", "IT402": "Information Technology",
    "ARTED-IXX": "Art Education", "ARTED-IX26": "Art Education",
    "HPE-IXX": "Health and Physical Education", "HPE-XIXII": "Health and Physical Education",
    "WE-IXX": "Work Experience", "WE-XIXII": "Work Experience",
    "ENRICH-IXX": "Enrichment", "ENRICH-IX26": "Enrichment", "ENRICH-XIXII": "Enrichment",
    "VOC-IX26": "Vocational Education", "IIS-IX26": "Individuals in Society",
    "PEWB-IX26": "Physical Education and Well-being", "CTAI-IX26": "Computational Thinking and AI",
    "PHY042": "Physics", "CHE043": "Chemistry", "BIO044": "Biology", "CS083": "Computer Science",
    "ACC055": "Accountancy", "BST054": "Business Studies", "ECO030": "Economics", "HIS027": "History",
    "POL028": "Political Science", "PSY037": "Psychology", "GS-XIXII": "General Studies",
}
SHORT_NAMES = {
    "Mathematics": "Maths", "Social Science": "SST", "Physical Education": "PE", "Health and Physical Education": "HPE",
    "Computer Science": "CS", "Information Technology": "IT", "Business Studies": "BST", "Political Science": "Pol Sci",
}
# The choice a subject taught by choice belongs to.
CHOICE_BLOCKS = {
    "HINB085": "Second language", "SAN122": "Second language",
    "HIN-IX26": "Second and third languages", "SAN-IX26": "Second and third languages",
    "IT402": "Optional subject", "ENRICH-IXX": "Optional subject", "ENRICH-IX26": "Optional subject",
}
# A head of department's area, and the one subject Rahat scopes the role to.
DEPARTMENT_SUBJECTS = {
    "English": "English", "Hindi and Sanskrit": "Hindi", "Mathematics": "Mathematics", "Science": "Science",
    "Social Science and Humanities": "Social Science", "Physical Education": "Physical Education",
    "Computer Science and IT": "Computer Science", "Commerce and Economics": "Accountancy", "Art and Music": "Art",
}

# ── Staff ────────────────────────────────────────────────────────────────────
# A post's title is the person's designation; its kind of account is one of
# Rahat's built-in kinds (docs/staff-kinds.md). The early-years assistants,
# premises staff and the like are on the staff list and see little.
STAFF_KINDS = {
    "Principal": "principal", "Vice Principal": "principal",
    "Early Years Teacher": "teacher", "Primary Teacher (PRT)": "teacher", "Trained Graduate Teacher (TGT)": "teacher",
    "Post Graduate Teacher (PGT)": "teacher", "Cross-stage Teacher": "teacher", "Physical Education Teacher": "teacher",
    "Special Educator": "counselor", "Wellness Counsellor": "counselor", "Career Counsellor": "counselor",
    "Admissions Officer": "office", "Records Officer": "office", "Receptionist": "office",
    "Accounts Officer": "accounts", "School Nurse": "medical",
    "Librarian": "library_lab", "Laboratory Assistant": "library_lab", "IT Technician": "library_lab",
    "Early Years Assistant": "support", "Housekeeping Staff": "support", "Security Guard": "support",
    "Premises Technician": "support",
    # On record with no sign-in: Rahat's Driver and Bus Attendant titles are
    # the Support kind's (the owner, 5 December 2026, audit F-043; 20261223090000).
    "Bus Driver": "support", "Bus Attendant": "support", "Transport Manager": "transport",
    "Transport Dispatcher": "transport",
}
# Rahat's own post titles where NextGen names the same post, so a school's
# list of titles holds one PGT, not two (supabase/migrations/
# 20261003120000_staff_presets_and_abilities.sql, §2). A post title belongs
# to one kind of account: Rahat keeps Special Educator with the counsellors.
RAHAT_TITLES = {
    "Early Years Teacher": "NTT", "Primary Teacher (PRT)": "PRT", "Trained Graduate Teacher (TGT)": "TGT",
    "Post Graduate Teacher (PGT)": "PGT", "Physical Education Teacher": "PET",
    "Wellness Counsellor": "Counsellor & Wellness Teacher", "School Nurse": "Nurse", "Bus Driver": "Driver",
    "Housekeeping Staff": "Housekeeping",
}
# NextGen's School Administrator is the post Rahat's admin holds (the same
# title, kept for the admin alone): school:create makes that account, named
# from the package, and the person is not loaded a second time as staff.
ADMIN_TITLE = "School Administrator"

# The department each post works in (migration 20261120220000), and the posts
# that head theirs. The Office's clerks are named too: Rahat puts nobody in
# it by itself (20261222050000, audit F-167).
DEPARTMENT_OF_POST = {
    "Admissions Officer": "office", "Records Officer": "office", "Receptionist": "office",
    "Accounts Officer": "finance", "Nurse": "medical", "Librarian": "library", "IT Technician": "it",
    "PET": "sports", "Transport Manager": "transport", "Transport Dispatcher": "transport",
}
DEPARTMENT_HEADS = {"Transport Manager"}
# Each post's fixed monthly pay in rupees for the session 2026-27 (gross),
# made up for NextGen, which keeps none: the owner's choice of 21 December 2026.
PAY = {
    "Principal": 120000, "Vice Principal": 90000, "PGT": 55000, "TGT": 45000, "PRT": 38000, "NTT": 28000,
    "Cross-stage Teacher": 42000, "PET": 40000, "Counsellor & Wellness Teacher": 40000, "Special Educator": 38000,
    "Career Counsellor": 40000, "Librarian": 35000, "IT Technician": 30000, "Laboratory Assistant": 22000,
    "Accounts Officer": 40000, "Admissions Officer": 30000, "Records Officer": 30000, "Receptionist": 22000,
    "Nurse": 28000, "Transport Manager": 35000, "Transport Dispatcher": 25000, "Driver": 20000,
    "Bus Attendant": 14000, "Housekeeping": 13000, "Security Guard": 15000, "Early Years Assistant": 16000,
    "Premises Technician": 18000,
}

# ── Tests ────────────────────────────────────────────────────────────────────
# A NextGen assessment purpose: the test's name (with {n} for its number) and
# its part of assessment.
TESTS = {
    "periodic_test": ("Periodic test {n}", "theory"),
    "periodic_test_retest": ("Periodic test {n} (retest)", "theory"),
    "mid_year": ("Half-yearly examination", "theory"),
    "mid_year_theory": ("Half-yearly examination (theory)", "theory"),
    "mid_year_practical": ("Half-yearly examination (practical)", "practical"),
    "annual": ("Annual examination", "theory"),
    "annual_theory": ("Annual examination (theory)", "theory"),
    "annual_practical": ("Annual examination (practical)", "practical"),
    "pre_board": ("Pre-board examination {n}", "theory"),
    "internal:subject_enrichment": ("Subject enrichment", "internal_assessment"),
    "internal:portfolio": ("Portfolio", "internal_assessment"),
    "internal:multiple_assessment": ("Multiple assessment", "internal_assessment"),
    "internal:project": ("Project", "project"),
    "internal_full_year": ("Internal assessment", "internal_assessment"),
    "internal_checkpoint": ("Internal checkpoint", "internal_assessment"),
    "retest": ("Re-examination", "theory"),
    "compartment": ("Compartment examination", "theory"),
    "r3:listening_speaking": ("Third language: listening and speaking", "oral"),
    "r3:creative_writing": ("Third language: creative writing", "theory"),
    "r3:reading": ("Third language: reading", "theory"),
    "r3:writing": ("Third language: writing", "theory"),
    "r3:project": ("Third language: project", "project"),
    "written_check": ("Written check {n}", "theory"),
    "project": ("Project {n}", "project"),
    "component:theory": ("Theory", "theory"),
    "component:visual_arts": ("Visual arts", "practical"),
    "component:music": ("Music", "practical"),
    "component:theatre": ("Theatre", "practical"),
    "component:dance": ("Dance", "practical"),
    "component:theory_viva": ("Theory and viva", "oral"),
    "component:project_sports_file": ("Project and sports file", "project"),
    "component:practical_skills": ("Practical skills", "practical"),
}
TERM_EXAMS = ("mid_year", "annual")  # shared with parents on the day the report card is issued

# Exam weeks on the calendar: NextGen's assessment windows, by kind. Board
# papers, the April re-examinations and report days are not the school's
# exam weeks.
EXAM_WINDOWS = {
    "periodic_test": "Periodic test {n}",
    "mid_year": "Half-yearly examination",
    "annual": "Annual examination",
    "pre_board": "Pre-board examination {n}",
    "board_practical": "Board practical examinations",
}
EXAM_SUBJECT_PREFIX = {"XI-XII-maths": "Mathematics periodic test {n}"}

ATTENDANCE = {"present": "present", "absent_unexcused": "absent", "absent_approved": "approved_leave", "exempt": "present"}


# ── reading NextGen ──────────────────────────────────────────────────────────

class NextGen:
    """NextGen's canonical records, from its zip or from a folder holding canonical/."""

    def __init__(self, path):
        self.zip = None
        if os.path.isdir(path):
            folder = path if os.path.exists(os.path.join(path, "sessions.jsonl")) else os.path.join(path, "canonical")
            if not os.path.exists(os.path.join(folder, "sessions.jsonl")):
                raise SystemExit(f"to_rahat: {path} holds no canonical/sessions.jsonl")
            self.folder = folder
        else:
            self.zip = zipfile.ZipFile(path)
            names = [n for n in self.zip.namelist() if n.endswith("canonical/sessions.jsonl")]
            if len(names) != 1:
                raise SystemExit(f"to_rahat: {path} is not NextGen's package: no single canonical/sessions.jsonl in it")
            self.prefix = names[0][: -len("sessions.jsonl")]
            self.names = set(self.zip.namelist())

    def _parts(self, family):
        """The file, or the files one per session, a family is kept in."""
        if self.zip:
            one = self.prefix + family + ".jsonl"
            if one in self.names:
                return [one]
            return sorted(n for n in self.names if n.startswith(self.prefix + family + "/") and n.endswith(".jsonl"))
        one = os.path.join(self.folder, family + ".jsonl")
        if os.path.exists(one):
            return [one]
        sub = os.path.join(self.folder, family)
        return sorted(os.path.join(sub, n) for n in os.listdir(sub) if n.endswith(".jsonl")) if os.path.isdir(sub) else []

    def rows(self, family):
        parts = self._parts(family)
        if not parts:
            raise SystemExit(f"to_rahat: NextGen has no family {family}")
        for part in parts:
            raw = self.zip.open(part) if self.zip else open(part, "rb")
            with io.TextIOWrapper(raw, encoding="utf-8") as fh:
                for line in fh:
                    if line.strip():
                        yield json.loads(line)

    def all(self, family):
        return list(self.rows(family))


# ── writing the package ──────────────────────────────────────────────────────

class Package:
    def __init__(self, folder):
        self.folder = folder
        self.school = SCHOOL
        self.counts = Counter()
        self.files = {}

    def add(self, kind, record):
        if kind not in self.files:
            self.files[kind] = open(os.path.join(self.folder, kind + ".jsonl"), "w", encoding="utf-8")
        clean = {k: v for k, v in record.items() if v is not None}
        self.files[kind].write(json.dumps(clean, ensure_ascii=False, separators=(",", ":")) + "\n")
        self.counts[kind] += 1

    def close(self):
        for fh in self.files.values():
            fh.close()
        manifest = {
            "format": FORMAT,
            "source": SOURCE,
            "school": self.school,
            "files": {k: self.counts[k] for k in KINDS if k in self.files},
        }
        with open(os.path.join(self.folder, "package.json"), "w", encoding="utf-8") as fh:
            json.dump(manifest, fh, indent=2)
            fh.write("\n")


def prepare(folder):
    """An empty folder, or one holding an earlier NextGen package, which is replaced."""
    if os.path.isdir(folder) and os.listdir(folder):
        manifest = os.path.join(folder, "package.json")
        try:
            with open(manifest, encoding="utf-8") as fh:
                earlier = json.load(fh).get("source")
        except (OSError, ValueError):
            earlier = None
        if earlier != SOURCE:
            raise SystemExit(f"to_rahat: {folder} is not empty and holds no earlier NextGen package; give an empty folder")
        for name in os.listdir(folder):
            if name == "package.json" or (name.endswith(".jsonl") and name[:-6] in KINDS):
                os.remove(os.path.join(folder, name))
    os.makedirs(folder, exist_ok=True)


# ── small helpers ────────────────────────────────────────────────────────────

def day(text):
    return dt.date.fromisoformat(text)


def moment(d, hh, mm=0):
    """A day at a time in India, written with its offset."""
    return dt.datetime(d.year, d.month, d.day, hh, mm, tzinfo=IST).isoformat()


def when(text):
    return dt.datetime.fromisoformat(text)


def long_date(text):
    d = day(text)
    return f"{d.strftime('%A')} {d.day} {d.strftime('%B %Y')}"


def clock(hhmm):
    h, m = (int(x) for x in hhmm.split(":"))
    if h == 12 and m == 0:
        return "12 noon"
    return f"{h if h <= 12 else h - 12}:{m:02d} {'am' if h < 12 else 'pm'}"


def digits(phone):
    """A phone as Rahat keeps it: ten digits, without +91 (lib/contact.ts)."""
    if not phone:
        return None
    d = re.sub(r"\D", "", phone)
    return d[-10:] if len(d) >= 10 else None


# ── the conversion ───────────────────────────────────────────────────────────

class Convert:
    def __init__(self, ng, out):
        self.ng = ng
        self.out = out
        self.left_out = Counter()  # what NextGen has and the package leaves out, by reason

    def leave(self, reason, n=1):
        self.left_out[reason] += n

    # The school's shape: sessions, Classes, Sections, subjects and who teaches what.

    def shape(self):
        ng, out = self.ng, self.out
        self.sessions = {s["label"]: s for s in ng.rows("sessions")}
        terms = defaultdict(list)
        for t in ng.rows("terms"):
            terms[t["session"]].append(t)
        self.terms = {k: sorted(v, key=lambda t: t["number"]) for k, v in terms.items()}
        for label, s in sorted(self.sessions.items()):
            out.add("sessions", {
                "id": s["id"], "name": label, "starts_on": s["starts_on"], "ends_on": s["ends_on"],
                "terms": [{"name": t["name"], "starts_on": t["starts_on"], "ends_on": t["ends_on"]} for t in self.terms[label]],
            })
        self.session_of = {s["id"]: label for label, s in self.sessions.items()}

        self.classes = {}
        for c in sorted(ng.rows("class_levels"), key=lambda c: c["order"]):
            name, short, level = CLASSES[c["name"]]
            self.classes[c["name"]] = c["id"]
            out.add("classes", {"id": c["id"], "name": name, "short_name": short, "level": level, "order": c["order"] + 1})

        self.sections = {}  # (session, class, letter) -> id
        for s in ng.rows("section_sessions"):
            self.sections[(s["session"], s["class"], s["section"])] = s["id"]
            out.add("sections", {
                "id": s["id"], "session": self.sessions[s["session"]]["id"], "class": self.classes[s["class"]],
                "name": s["section"], "capacity": s["capacity"],
            })

        for name in sorted(set(SUBJECTS.values())):
            out.add("subjects", {"id": f"subject:{name}", "name": name, "short_name": SHORT_NAMES.get(name)})

        # Each child's Class, Section and place, by session.
        self.enrolments = {}
        self.place_of = {}  # (pupil, session) -> enrolment
        for e in ng.rows("enrolments"):
            self.enrolments[e["id"]] = e
            self.place_of[(e["pupil_id"], e["session"])] = e
        class_size = Counter((e["session"], e["class"]) for e in self.enrolments.values())

        # Which subjects a Class studies, and how: a subject every child of the
        # Class takes, in one group per Section, is the whole Section's, and
        # Rahat makes its groups; any other is taken by choice.
        self.groups = {g["id"]: g for g in ng.rows("teaching_groups")}
        self.subject_enrolments = ng.all("subject_enrolments")
        takers = defaultdict(set)
        group_kinds = defaultdict(set)
        for r in self.subject_enrolments:
            if r["course"] == "CLUB":
                continue
            klass = self.place_of[(r["pupil_id"], r["session"])]["class"]
            takers[(r["session"], klass, r["course"])].add(r["pupil_id"])
            for g in r["group_ids"]:
                group_kinds[(r["session"], klass, r["course"])].add(self.groups[g]["kind"])
        self.taught = {}  # (session, class, course) -> 'whole_section' | 'by_choice'
        subject_in_class = {}
        for key in sorted(takers):
            session, klass, course = key
            whole = len(takers[key]) == class_size[(session, klass)] and group_kinds[key] == {"section"}
            self.taught[key] = "whole_section" if whole else "by_choice"
            subject = SUBJECTS[course]
            if (session, klass, subject) in subject_in_class:
                raise SystemExit(f"to_rahat: {course} and {subject_in_class[(session, klass, subject)]} are both {subject} in {klass}, {session}")
            subject_in_class[(session, klass, subject)] = course
            default_block = "Stream subjects" if klass in ("XI", "XII") else "Chosen subjects"
            out.add("class_subjects", {
                "id": f"cs:{session}:{klass}:{subject}", "session": self.sessions[session]["id"],
                "class": self.classes[klass], "subject": f"subject:{subject}", "taught_to": self.taught[key],
                "choice_block": None if whole else CHOICE_BLOCKS.get(course, default_block),
            })

    def staff(self):
        ng, out = self.ng, self.out
        posts = {p["id"]: p for p in ng.rows("posts")}
        appointment = {a["person_id"]: a for a in ng.rows("appointments")}
        self.staff_ids = set()
        self.staff_rows = []
        admins = []
        for p in ng.rows("staff_members"):
            a = appointment[p["id"]]
            title = posts[a["post_id"]]["title"]
            if title == ADMIN_TITLE:
                admins.append(p)
                continue
            self.staff_ids.add(p["id"])
            record = {
                "id": p["id"], "full_name": p["full_name"], "kind": STAFF_KINDS[title],
                "designation": RAHAT_TITLES.get(title, title),
                "joined_on": p["joined_on"], "left_on": p.get("left_on") or a.get("ends_on"),
            }
            out.add("staff", record)
            self.staff_rows.append(record)
        if len(admins) != 1 or admins[0].get("left_on"):
            sys.exit(f"Expected one School Administrator in post, found {len(admins)}")
        out.school = {**SCHOOL, "admin_name": admins[0]["full_name"]}
        self.leave("staff loaded as the school's admin by school:create (the School Administrator)")

        self.coordinators = defaultdict(list)  # (session, class) -> stage coordinator responsibilities
        # Responsibilities: Class teachers by Section, heads of department by
        # their main subject, stage coordinators and the Vice Principals as
        # in charge of their Classes, house masters and council advisers.
        for r in ng.rows("responsibilities"):
            base = {"id": r["id"], "staff": r["person_id"], "from": r["starts_on"], "to": r["ends_on"]}
            role, scope = r["role"], r["scope"]
            if role == "class_teacher":
                klass, letter = scope.rsplit("-", 1)
                out.add("responsibilities", {**base, "code": "class_teacher", "section": self.sections[(r["session"], klass, letter)]})
            elif role == "head_of_department":
                subject = DEPARTMENT_SUBJECTS.get(scope)
                if subject:
                    out.add("responsibilities", {**base, "code": "head_of_department", "subject": f"subject:{subject}",
                                                 "note": None if scope == subject else f"Head of department: {scope}"})
                else:
                    out.add("responsibilities", {**base, "code": "in_charge", "classes": [self.classes[c] for c in class_span("Balvatika-I to V")],
                                                 "note": f"Head of department: {scope}"})
            elif role == "stage_coordinator":
                classes = [self.classes[c] for c in class_span(scope)]
                out.add("responsibilities", {**base, "code": "in_charge", "classes": classes, "note": f"Stage coordinator, {scope}"})
                # NextGen's stage coordinators arrange every substitution for
                # their Classes: in Rahat that is the Substitution in Charge.
                out.add("responsibilities", {**base, "id": f"substitutions:{r['id']}", "code": "arrangement_in_charge", "classes": classes})
                for c in class_span(scope):
                    self.coordinators[(r["session"], c)].append(r)
            elif role == "house_master":
                out.add("responsibilities", {**base, "code": "house_master", "note": f"{scope} house"})
            elif role == "council_adviser":
                out.add("responsibilities", {**base, "code": "club_in_charge", "note": f"Adviser to the {scope}"})
            else:
                self.leave(f"responsibility {role}")
        self.principal_of = {}
        for a in ng.rows("authority_assignments"):
            if a["role"] == "vice_principal":
                out.add("responsibilities", {
                    "id": a["id"], "staff": a["person_id"], "code": "in_charge", "from": a["valid_from"], "to": a["valid_to"],
                    "classes": [self.classes[c] for c in class_span(a["scope"])], "note": f"Vice Principal, {a['scope']}",
                })
            elif a["role"] == "principal":
                self.principal_of[a["session"]] = a["person_id"]
            elif a["role"] == "subject_teacher":
                self.teaching.append(a)

    def groups_and_teaching(self):
        out = self.out
        # Bands of one subject in one Class are numbered, so their names differ.
        siblings = Counter()
        for g in self.groups.values():
            if g["kind"] == "band":
                siblings[(g["session"], g["class"], SUBJECTS[g["course"]])] += 1
        self.package_groups = set()
        for g in sorted(self.groups.values(), key=lambda g: g["key"]):
            if g["kind"] == "club":
                self.leave("club groups (the clubs flow)")
                continue
            subject = SUBJECTS[g["course"]]
            sections = [self.sections[(g["session"], g["class"], s)] for s in g["sections"]]
            record = {"id": g["id"], "session": self.sessions[g["session"]]["id"], "subject": f"subject:{subject}", "sections": sections}
            if g["kind"] == "section" and self.taught[(g["session"], g["class"], g["course"])] == "whole_section":
                record["kind"] = "whole_section"
            else:
                record["kind"] = "custom"
                # Named as School set-up names a group ("Physics practical, batch 2"):
                # the screens add its Sections after the name themselves.
                n = g["key"].rsplit(":", 1)[-1]
                if g["kind"] == "practical_batch":
                    name = f"{subject} practical, batch {n.replace('batch', '')}"
                elif g["kind"] == "band" and siblings[(g["session"], g["class"], subject)] > 1:
                    name = f"{subject}, group {n}"
                else:
                    name = subject
                if len(name) > 60:
                    name = name.replace(subject, SHORT_NAMES.get(subject, subject), 1)[:60].rstrip()
                record["name"] = name
            out.add("groups", record)
            self.package_groups.add(g["id"])
        for a in self.teaching:
            if a["group_id"] not in self.package_groups:
                self.leave("teachers of club groups")
                continue
            out.add("teaching", {"id": a["id"], "staff": a["person_id"], "group": a["group_id"], "from": a["valid_from"], "to": a["valid_to"]})

    # The timetable: the bell, the rooms and each Section's week.

    def timetable(self):
        ng, out = self.ng, self.out
        for label, s in sorted(self.sessions.items()):
            for n, (start, end) in sorted(PERIODS.items()):
                out.add("periods", {"id": f"period:{label}:{n}", "session": s["id"], "name": f"Period {n}",
                                    "starts_at": f"{start // 60:02d}:{start % 60:02d}", "ends_at": f"{end // 60:02d}:{end % 60:02d}"})
        for r in ng.rows("rooms"):
            # A home room is named by its number ("Room 121"); the Section it
            # belongs to changes nothing on a lesson, which names its Section.
            name = r["name"].split(" (home room", 1)[0] if r["type"] == "home" else r["name"]
            out.add("rooms", {"id": r["id"], "name": name[:40]})
        # One lesson a period: a double lesson is two. A NextGen slot names a
        # session-long week from its first day to its last.
        self.lesson_of = {}  # (session, unit, group, period) -> lesson id, for the substitutions
        for r in ng.rows("timetable_slots"):
            if r["grid"] != "periods":
                # Rahat holds one bell for the whole school in a session, and
                # Balvatika's blocks overlap the main periods.
                self.leave("Balvatika's lessons (Balvatika keeps its own bell times; Rahat has one bell per session)", r["periods"])
                continue
            if r["form"] == "club" or r["group_id"] not in self.package_groups:
                self.leave("club periods (the clubs flow)", r["periods"])
                continue
            for k in range(r["periods"]):
                period = r["start_period"] + k
                lesson = f"{r['id']}:{k}"
                self.lesson_of[(r["session"], r["unit_key"], r["group_id"], period)] = lesson
                out.add("lessons", {
                    "id": lesson, "session": self.sessions[r["session"]]["id"], "period": f"period:{r['session']}:{period}",
                    "weekday": WEEKDAYS[r["day"]], "group": r["group_id"], "staff": r["teacher_person_id"],
                    "room": r["room_id"], "from": r["effective_from"], "to": r["effective_to"],
                })

    # Children, their places and subjects, and their families.

    def children(self):
        ng, out = self.ng, self.out
        admissions = {a["pupil_id"]: a for a in ng.rows("admissions")}
        completions = {c["pupil_id"]: c for c in ng.rows("xii_completions")}
        self.guardians = {g["id"]: g for g in ng.rows("guardians")}
        links = ng.all("guardian_links")
        parent_name = {}
        for link in links:
            if link["relationship"] in ("father", "mother"):
                parent_name[(link["pupil_id"], link["relationship"])] = self.guardians[link["guardian_id"]]["full_name"]
        self.pupils = {}
        for p in ng.rows("pupils"):
            a = admissions[p["id"]]
            done = completions.get(p["id"])
            self.pupils[p["id"]] = p
            out.add("children", {
                "id": p["id"], "full_name": p["full_name"], "admission_no": p["admission_no"], "date_of_birth": p["date_of_birth"],
                "father_name": parent_name.get((p["id"], "father")), "mother_name": parent_name.get((p["id"], "mother")),
                "admitted_on": a["admitted_on"], "class_on_admission": self.classes[a["class_on_entry"]],
                "left_on": done["school_course_completed_on"] if done else None,
                "leaving_reason": "Completed Class XII" if done else None,
            })

        # A place a session; it ends as promoted (or repeated) when the child
        # has a place the next session, completed after Class XII.
        sessions = sorted(self.sessions)
        for e in sorted(self.enrolments.values(), key=lambda e: (e["pupil_id"], e["starts_on"])):
            nxt = sessions.index(e["session"]) + 1
            after = self.place_of.get((e["pupil_id"], sessions[nxt])) if nxt < len(sessions) else None
            if e["class"] == "XII":
                ended = "completed"
            elif after:
                ended = "repeated" if after["class"] == e["class"] else "promoted"
            elif nxt == len(sessions):
                ended = "promoted"  # the last session: its promotions are still provisional
            else:
                ended = "withdrawn"
            out.add("places", {
                "id": e["id"], "child": e["pupil_id"], "section": e["section_session_id"], "from": e["starts_on"],
                "to": e["ends_on"], "ended_as": ended, "roll_no": e["roll_no"],
            })

        # Subjects beyond the Section's own: those taken by choice, and every
        # practical batch (beside the subject's theory group).
        for r in self.subject_enrolments:
            if r["course"] == "CLUB":
                self.leave("club memberships (the clubs flow)")
                continue
            klass = self.place_of[(r["pupil_id"], r["session"])]["class"]
            base = {"child": r["pupil_id"], "session": self.sessions[r["session"]]["id"], "subject": f"subject:{SUBJECTS[r['course']]}",
                    "from": r["starts_on"], "to": r["ends_on"]}
            if self.taught[(r["session"], klass, r["course"])] == "by_choice":
                for g in r["group_ids"]:
                    out.add("subject_choices", {"id": f"{r['id']}:{g}", **base, "group": g})
            for g in r["batch_group_ids"]:
                out.add("subject_choices", {"id": f"{r['id']}:{g}", **base, "group": g})

        for g in self.guardians.values():
            out.add("guardians", {"id": g["id"], "full_name": g["full_name"], "phone": digits(g.get("phone")), "email": g.get("email")})
        for link in links:
            out.add("guardian_links", {
                "id": link["id"], "child": link["pupil_id"], "guardian": link["guardian_id"],
                "relation": link["relationship"].replace("_", " "), "primary_contact": link["primary_contact"], "confirmed": True,
            })

    # The calendar: each session's week, and the days that break it.

    def calendar(self):
        ng, out = self.ng, self.out
        versions = defaultdict(list)
        for v in ng.rows("calendar_versions"):
            versions[v["session"]].append(v)
        self.planned_at = {s: min(v, key=lambda v: v["version"])["recorded_at"] for s, v in versions.items()}
        moved_at = {}
        for s, vs in versions.items():
            for v in vs:
                if v.get("change") and v["change"].get("kind") == "ptm_moved":
                    moved_at[(s, v["change"]["ptm_number"])] = v
        days = defaultdict(list)
        for d in ng.rows("calendar_days"):
            days[d["session"]].append(d)
        windows = defaultdict(list)
        for w in ng.rows("assessment_windows"):
            windows[w["session"]].append(w)
        everyone = set(CLASSES)

        def scope(classes):
            return [] if set(classes) >= everyone else [self.classes[c] for c in sorted(classes, key=list(CLASSES).index)]

        self.exam_due = {}  # (session, class, date) -> marks due
        self.report_days = {}
        for session in sorted(self.sessions):
            sid = self.sessions[session]["id"]
            planned = self.planned_at[session]
            # NextGen's week: Classes I to XII have every Saturday but the 2nd
            # and 4th; Balvatika has no Saturdays.
            out.add("calendar_weeks", {"id": f"week:{session}", "session": sid, "saturdays": "second_fourth_off"})
            for c in BALVATIKA:
                out.add("calendar_weeks", {"id": f"week:{session}:{c}", "session": sid, "class": self.classes[c], "saturdays": "none"})

            # Closures: a day the week makes a school day that NextGen keeps
            # closed, run together while nothing between them is open.
            rows = sorted(days[session], key=lambda d: d["date"])
            closures = []
            for d in rows:
                if d["weekday"] == "Sun":
                    continue
                expected = {"main"} if d["weekday"] != "Sat" or d["saturday_occurrence"] in (1, 3, 5) else set()
                if d["weekday"] != "Sat":
                    expected.add("balvatika")
                is_open = {"main": d["classes_i_xii_open"], "balvatika": d["balvatika_open"]}
                if any(is_open[g] and g not in expected for g in is_open):
                    self.leave("NextGen days open outside the week (none expected)")
                closed = {g for g in expected if not is_open[g]}
                if not closed:
                    continue
                reasons = d["closure_reasons"] or ["School closed"]
                name = next((r for r in reasons if "break" in r or "vacation" in r), reasons[0])
                groups = "all" if closed == expected else frozenset(closed)
                closures.append((d["date"], name, groups))
            open_on = {d["date"] for d in rows if d["classes_i_xii_open"] or d["balvatika_open"]}
            runs = []
            for date, name, groups in closures:
                if runs and runs[-1][2] == name and runs[-1][3] == groups and not any(
                        runs[-1][1] < o < date for o in open_on):
                    runs[-1][1] = date
                else:
                    runs.append([date, date, name, groups])
            for n, (start, end, name, groups) in enumerate(runs, start=1):
                classes = [] if groups == "all" else scope(
                    [c for g in groups for c in (MAIN if g == "main" else BALVATIKA)])
                out.add("calendar_days", {
                    "id": f"closed:{session}:{n}", "session": sid, "kind": "closed", "name": name, "starts_on": start,
                    "ends_on": end, "classes": classes, "recorded_at": planned,
                })

            # Exam weeks, with the day their marks are due: a week before the
            # report card for the term exams, a week after the last paper for
            # the rest.
            reports = sorted(next((w["dates"] for w in windows[session] if w["kind"] == "report_issue"), []))
            self.report_days[session] = reports
            start, end = self.sessions[session]["starts_on"], self.sessions[session]["ends_on"]
            for w in sorted(windows[session], key=lambda w: (w["dates"][0], w["kind"])):
                head, _, rest = w["kind"].partition(":")
                if head not in EXAM_WINDOWS:
                    self.leave(f"assessment windows that are not exam weeks ({head})")
                    continue
                if w["dates"][0] < start or w["dates"][-1] > end:
                    self.leave("assessment windows outside their session")
                    continue
                parts = rest.split(":")
                number = parts[-1] if parts and parts[-1].isdigit() else ""
                name = EXAM_SUBJECT_PREFIX.get(parts[0], EXAM_WINDOWS[head]) if rest else EXAM_WINDOWS[head]
                name = name.format(n=number).strip()
                last = day(w["dates"][-1])
                due = last + dt.timedelta(days=7)
                if head in TERM_EXAMS:
                    issue = next((day(r) for r in reports if r > w["dates"][-1]), None)
                    if issue:
                        due = max(last, min(due, issue - dt.timedelta(days=7)))
                out.add("calendar_days", {
                    "id": f"exam:{w['id']}", "session": sid, "kind": "exam", "name": name, "starts_on": w["dates"][0],
                    "ends_on": w["dates"][-1], "classes": scope(w["classes"]), "marks_due_on": due.isoformat(), "recorded_at": planned,
                })
                for c in w["classes"]:
                    d = day(w["dates"][0])
                    while d <= last:
                        self.exam_due[(session, c, d.isoformat())] = due.isoformat()
                        d += dt.timedelta(days=1)

        # Study leave before the Board examinations: no register for X and XII.
        for e in ng.rows("calendar_eligibility"):
            out.add("calendar_days", {
                "id": f"leave:{e['id']}", "session": self.sessions[e["session"]]["id"], "kind": "closed",
                "name": f"Study leave for the Board examinations", "starts_on": e["starts_on"], "ends_on": e["ends_on"],
                "classes": [self.classes[e["class"]]], "recorded_at": self.planned_at[e["session"]],
            })

        # PTMs: a moved one is first planned on its ordinary day, then moved
        # when the calendar's next version says so.
        self.ptms = sorted(ng.rows("ptms"), key=lambda p: p["date"])
        for p in self.ptms:
            sid = self.sessions[p["session"]]["id"]
            base = {"session": sid, "kind": "ptm", "name": f"Parent-teacher meeting {p['number']}", "classes": scope(p["classes"])}
            if p["moved"]:
                out.add("calendar_days", {**base, "id": f"ptm:{p['id']}:planned", "starts_on": p["ordinary_date"],
                                          "ends_on": p["ordinary_date"], "recorded_at": self.planned_at[p["session"]]})
                version = moved_at[(p["session"], p["number"])]
                out.add("calendar_days", {**base, "id": f"ptm:{p['id']}", "starts_on": p["date"], "ends_on": p["date"],
                                          "replaces": f"ptm:{p['id']}:planned", "recorded_at": version["recorded_at"]})
            else:
                out.add("calendar_days", {**base, "id": f"ptm:{p['id']}", "starts_on": p["date"], "ends_on": p["date"],
                                          "recorded_at": self.planned_at[p["session"]]})

        # Events, a cancelled one taken off the calendar when it was called off.
        for e in ng.rows("school_events"):
            out.add("calendar_days", {
                "id": f"event:{e['id']}", "session": self.sessions[e["session"]]["id"], "kind": "event", "name": e["title"],
                "starts_on": e["date"], "ends_on": e["date"], "classes": scope(e["classes"]),
                "recorded_at": self.planned_at[e["session"]],
                "removed_at": e["recorded_at"] if e["status"] == "cancelled" else None,
            })

    # What happened: the register, tests and marks, remarks and notices.

    def attendance(self):
        for r in self.ng.rows("pupil_attendance"):
            status = ATTENDANCE[r["status"]]
            note = r.get("reason")
            if r["status"] == "absent_approved" and note == "medical":
                status, note = "medical_leave", None
            elif r["status"] == "exempt":
                note = f"On school duty: {note}" if note else "On school duty"
            self.out.add("attendance", {
                "child": r["pupil_id"], "day": r["date"], "status": status, "note": note,
                "marked_by": r["recorded_by_person_id"], "marked_at": r["recorded_at"],
            })

    def tests_and_marks(self):
        ng, out = self.ng, self.out
        # First pass over the marks: when each test's marks were all in, and
        # the corrections made afterwards (a second version of a mark).
        last_mark = {}
        second = {}
        for o in ng.rows("assessment_outcomes"):
            if o["version"] == 1:
                if o["event_id"] not in last_mark or when(o["recorded_at"]) > when(last_mark[o["event_id"]]):
                    last_mark[o["event_id"]] = o["recorded_at"]
            else:
                second[o["supersedes_id"]] = o

        self.tests = {}
        for e in ng.rows("assessment_events"):
            session = e["session"]
            s = self.sessions[session]
            if not (s["starts_on"] <= e["date"] <= s["ends_on"]):
                self.leave("tests held after their session ended (April re-examinations and compartments)")
                continue
            if e["group_id"] not in self.package_groups:
                self.leave("tests of club groups")
                continue
            title, part = TESTS[e["purpose"]]
            term = next(t["name"] for t in self.terms[session] if t["starts_on"] <= e["date"] <= t["ends_on"])
            due = self.exam_due.get((session, e["class"], e["date"])) or (day(e["date"]) + dt.timedelta(days=7)).isoformat()
            published = last_mark.get(e["id"])
            shared = None
            if published:
                pub = when(published)
                shared = moment(pub.date() + dt.timedelta(days=1), 16)
                if e["purpose"].split("_")[0] in ("mid", "annual"):
                    issue = next((r for r in self.report_days[session] if r >= e["date"]), None)
                    if issue and moment(day(issue), 9) > published:
                        shared = moment(day(issue), 9)
            self.tests[e["id"]] = shared
            out.add("tests", {
                "id": e["id"], "group": e["group_id"], "term": term,
                "name": title.format(n=e["number"] or "").strip(), "part": part, "max_marks": e["raw_max"],
                "held_on": e["date"], "marks_due_on": due,
                "published_at": published, "published_by": e["assessor_person_id"] if published else None,
                "shared_at": shared, "shared_by": e["assessor_person_id"] if shared else None,
            })

        # Second pass: each child's mark. A mark changed after its test was
        # shared is a correction parents see; one changed before is the mark.
        def mark_of(o):
            if o["state"] == "present":
                return {"marks": float(o["raw"]) if "." in str(o["raw"]) else int(o["raw"])}
            if o["state"] in ("absent_approved", "absent_unexcused"):
                return {"absent": True}
            return None

        for o in ng.rows("assessment_outcomes"):
            if o["version"] != 1:
                continue
            if o["event_id"] not in self.tests:
                self.leave("marks in tests left out")
                continue
            given = mark_of(o)
            if given is None:
                self.leave(f"marks NextGen could not record ({o['state']})")
                continue
            later = second.get(o["id"])
            shared = self.tests[o["event_id"]]
            at = o["recorded_at"]
            if later and mark_of(later) and not (shared and when(later["recorded_at"]) > when(shared)):
                given, at, later = mark_of(later), later["recorded_at"], None
            out.add("marks", {"test": o["event_id"], "child": o["pupil_id"], **given, "note": o.get("note"), "given_at": at})
            if later and mark_of(later):
                out.add("mark_corrections", {"test": o["event_id"], "child": o["pupil_id"], **mark_of(later), "at": later["recorded_at"]})

    def remarks(self):
        # Each term's report summary, as its latest version has it, is the Class
        # teacher's remark about the child as a whole, shared when the PTM
        # after the report ends.
        reports = {}
        replaced = {}
        for r in self.ng.rows("reports"):
            reports[r["id"]] = {k: r[k] for k in ("id", "pupil_id", "session", "class_teacher_person_id", "recorded_at", "issue_date",
                                                  "supersedes_id", "version")}
            reports[r["id"]]["text"] = r["hpc_summary"]["text"]
            if r.get("supersedes_id"):
                replaced[r["supersedes_id"]] = r["id"]
        for r in reports.values():
            if r["version"] != 1:
                continue
            body = reports[replaced[r["id"]]]["text"] if r["id"] in replaced else r["text"]
            ptm = next((p for p in self.ptms if p["date"] >= r["issue_date"]), None)
            self.out.add("remarks", {
                "id": r["id"], "child": r["pupil_id"], "writer": r["class_teacher_person_id"], "subject": None, "body": body,
                "written_at": r["recorded_at"],
                "shared_at": moment(day(ptm["date"]), *(int(x) for x in ptm["end_time"].split(":"))) if ptm else None,
            })

    def notices(self):
        ng, out = self.ng, self.out
        versions = {}
        for v in ng.rows("calendar_versions"):
            if v.get("change") and v["change"].get("kind") == "ptm_moved":
                versions[(v["session"], v["change"]["ptm_number"])] = v
        on_roll = defaultdict(list)
        for e in self.enrolments.values():
            on_roll[(e["session"], e["class"])].append(e["pupil_id"])
        for p in self.ptms:
            version = versions.get((p["session"], p["number"]))
            issue = version["published_on"] if p["moved"] and version else (day(p["date"]) - dt.timedelta(days=10)).isoformat()
            lines = []
            if p["moved"]:
                lines.append(f"Change of date. The session calendar showed this meeting on {long_date(p['ordinary_date'])}, which falls on "
                             f"{p['moved_because']}. Under the school's rule (the nearest earlier 2nd or 4th Saturday that is not a "
                             f"holiday) it moves to {long_date(p['date'])}.")
            lines.append(f"Dear parents and guardians, parent-teacher meeting {p['number']} of the session will be held on "
                         f"{long_date(p['date'])}, from {clock(p['start_time'])} to {clock(p['end_time'])}, in your child's classroom. "
                         "The Class teacher and subject teachers will be available. Pupils do not attend lessons that day.")
            lines.append("What we will discuss:\n" + "\n".join(f"- {t[:1].upper()}{t[1:]}" for t in p["topics"]))
            lines.append("Each family receives a time slot from the Class teacher. If you cannot come at your slot, please tell the "
                         "Class teacher in advance; a later appointment can be arranged.")
            classes = set(p["classes"])
            out.add("notices", {
                "id": f"ptm-circular:{p['id']}", "sender": self.principal_of[p["session"]],
                "title": f"Parent-teacher meeting {p['number']} on {long_date(p['date'])}", "body": "\n\n".join(lines),
                "audience": "school" if classes >= set(CLASSES) else "classes",
                "classes": None if classes >= set(CLASSES) else [self.classes[c] for c in sorted(classes, key=list(CLASSES).index)],
                "recipients": sorted(x for c in classes for x in on_roll[(p["session"], c)]), "sent_at": moment(day(issue), 9),
            })
        invited = defaultdict(set)
        for i in ng.rows("orientation_invitations"):
            invited[i["orientation_id"]].add(i["pupil_id"])
        for o in ng.rows("orientations"):
            body = (f"Dear parents and guardians, Class IX follows the new scheme from this session. To explain it, the school is "
                    f"holding an orientation on {long_date(o['date'])} from {clock(o['start_time'])} to {clock(o['end_time'])} in the "
                    "school hall.\n\nAgenda:\n" + "\n".join(f"- {a[:1].upper()}{a[1:]}" for a in o["agenda"]))
            out.add("notices", {
                "id": f"orientation:{o['id']}", "sender": self.principal_of[o["session"]], "title": o["title"], "body": body,
                "audience": "classes", "classes": [self.classes[c] for c in o["classes"]],
                "recipients": sorted(invited[o["id"]]), "sent_at": moment(day(o["date"]) - dt.timedelta(days=7), 9),
            })

    # Departments and pay.

    def departments_and_pay(self):
        out = self.out
        # Who works in which of Rahat's departments, by their post, from the
        # day they joined to their last day, the Office's clerks included,
        # since Rahat puts nobody there by itself (20261222050000). NextGen
        # has no HR or exam cell posts.
        for r in self.staff_rows:
            department = DEPARTMENT_OF_POST.get(r["designation"])
            if not department:
                continue
            out.add("department_members", {
                "id": f"department:{department}:{r['id']}", "department": department, "staff": r["id"],
                "from": r["joined_on"], "to": r.get("left_on"),
                "head": r["designation"] in DEPARTMENT_HEADS or None,
            })
        # NextGen keeps no salaries. The owner chose on 21 December 2026 that
        # the loader makes them: each post a fixed monthly pay (PAY, for the
        # session 2026-27, 5% less for each session before), on the sheet an
        # Accounts Officer uploads on the 1st of the next month, paid that day.
        accounts = [r for r in self.staff_rows if r["designation"] == "Accounts Officer"]
        first = dt.date.fromisoformat(min(s["starts_on"] for s in self.sessions.values()))
        last = dt.date.fromisoformat(max(s["ends_on"] for s in self.sessions.values()))
        for r in self.staff_rows:
            joined = dt.date.fromisoformat(r["joined_on"])
            left = dt.date.fromisoformat(r["left_on"]) if r.get("left_on") else None
            month = max(first, joined.replace(day=1))
            while month <= last and (left is None or month <= left):
                after = (month.replace(day=28) + dt.timedelta(days=4)).replace(day=1)
                on = after.isoformat()
                recorder = next((a["id"] for a in accounts if a["joined_on"] <= on and (not a.get("left_on") or on <= a["left_on"])), None)
                if recorder is None:
                    self.leave("pay with nobody in Accounts to record it")
                else:
                    session_start = month.year if month.month >= 4 else month.year - 1
                    gross = round(PAY[r["designation"]] / 1.05 ** (2026 - session_start))
                    basic = round(gross * 0.5)
                    lines = [
                        {"label": "Basic", "amount": basic, "side": "earning"},
                        {"label": "Dearness allowance", "amount": round(gross * 0.2), "side": "earning"},
                        {"label": "HRA", "amount": round(gross * 0.2), "side": "earning"},
                    ]
                    lines.append({"label": "Other allowances", "amount": gross - sum(l["amount"] for l in lines), "side": "earning"})
                    pf = round(min(basic, 15000) * 0.12)
                    lines.append({"label": "Provident fund", "amount": pf, "side": "deduction"})
                    out.add("payslips", {
                        "id": f"pay:{r['id']}:{month.isoformat()[:7]}", "staff": r["id"], "month": month.isoformat(),
                        "lines": lines, "gross": gross, "deductions": pf, "net": gross - pf, "paid_on": on,
                        "recorded_by": recorder, "recorded_at": f"{on}T11:00:00+05:30",
                    })
                month = after

    # Staff leave and the substitutions arranged for it.

    def leave_and_substitutions(self):
        ng, out = self.ng, self.out
        leaves = set()
        for r in ng.rows("staff_leave"):
            if r["person_id"] not in self.staff_ids:
                self.leave("leave of staff not loaded")
                continue
            # Applied for in the afternoon and approved at once, by the
            # Principal or the School Administrator (Rahat's admin).
            applied = r["recorded_at"]
            record = {"id": r["id"], "staff": r["person_id"], "type": LEAVE_TYPES[r["leave_type"]],
                      "starts_on": r["starts_on"], "ends_on": r["ends_on"], "applied_at": applied, "decided_at": applied}
            if r["approved_by_role"] == "principal":
                record["decided_by"] = self.principal_of[r["session"]]
            elif r["approved_by_role"] == "school_administrator":
                record["decided_by_admin"] = True
            else:
                raise SystemExit(f"to_rahat: leave approved by {r['approved_by_role']}")
            out.add("staff_leaves", record)
            leaves.add(r["id"])
        for r in ng.rows("substitutions"):
            if r["leave_id"] not in leaves or r["substitute_person_id"] not in self.staff_ids:
                self.leave("substitutions for leave or by staff not loaded", r["periods"])
                continue
            coordinator = next((c["person_id"] for c in self.coordinators[(r["session"], r["class"])]
                                if c["starts_on"] <= r["date"] and (not c["ends_on"] or r["date"] <= c["ends_on"])), None)
            for k in range(r["periods"]):
                lesson = self.lesson_of.get((r["session"], r["unit_key"], r["group_id"], r["start_period"] + k))
                if lesson is None:
                    self.leave("substitutions for lessons left out (Balvatika and club periods)")
                    continue
                if coordinator is None:
                    self.leave("substitutions with no stage coordinator to confirm them")
                    continue
                out.add("substitutions", {
                    "id": f"{r['id']}:{k}", "lesson": lesson, "on_date": r["date"], "leave": r["leave_id"],
                    "staff": r["substitute_person_id"], "confirmed_by": coordinator, "confirmed_at": r["recorded_at"],
                })

    def run(self):
        self.teaching = []
        steps = [("the school's shape", self.shape), ("staff", self.staff), ("groups and teaching", self.groups_and_teaching),
                 ("the timetable", self.timetable),
                 ("children and families", self.children), ("the calendar", self.calendar), ("the register", self.attendance),
                 ("tests and marks", self.tests_and_marks), ("remarks", self.remarks), ("notices", self.notices),
                 ("leave and substitutions", self.leave_and_substitutions),
                 ("departments and pay", self.departments_and_pay)]
        for name, step in steps:
            started = time.time()
            step()
            print(f"  {name}: {time.time() - started:.0f} s", file=sys.stderr)


def main():
    parser = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    parser.add_argument("nextgen", help="NextGen's zip (nextgen-v2.zip), or a folder holding canonical/")
    parser.add_argument("out", help="the package folder to write: empty, or holding an earlier NextGen package")
    args = parser.parse_args()
    started = time.time()
    prepare(args.out)
    out = Package(args.out)
    convert = Convert(NextGen(args.nextgen), out)
    convert.run()
    out.close()
    print(f"Wrote a {FORMAT} package for {SCHOOL['name']} to {args.out} in {time.time() - started:.0f} s.")
    for kind in KINDS:
        if out.counts[kind]:
            print(f"  {kind:<18} {out.counts[kind]:>9,}")
    if convert.left_out:
        print("Left out, waiting for their flows or outside what Rahat keeps:")
        for reason, n in sorted(convert.left_out.items()):
            print(f"  {n:>9,}  {reason}")
    print(f"Check it with: npm run school:check -- {args.out}")


if __name__ == "__main__":
    main()
