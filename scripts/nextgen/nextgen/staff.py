"""NextGen's staff: 286 funded posts, the 326 people who hold them, and their qualifications.

Post counts come from docs/nextgen-plan.json (brief section 5). The 160
qualifying teachers split into the agreed pools (24 early years, 40 primary,
45 middle/secondary, 31 senior, 20 cross-stage), and each teacher's subject
qualifications are sized to the weekly demand of the curriculum allocations.
Eight teachers and two operational staff are replaced at the start of each
later session (40 replacements); a replacement takes the same post and
qualifications, with a new person ID. Responsibilities (Class teacher,
coordinator, head of department and so on) are dated per session and never
create extra employees.
"""

import datetime as dt

from . import names
from .ids import uid
from .plan import SESSION_YEARS, plan
from .rng import stream

# (post key, count, category, qualification keys, degree text)
TEACHER_POOLS = [
    ("early_years", [(24, ["early_years"], "B.A., Diploma in Early Childhood Care and Education (NTT)")]),
    ("primary", [(22, ["primary"], "B.A. or B.Sc., D.El.Ed or B.Ed"),
                 (10, ["primary", "early_years"], "B.A., D.El.Ed, Diploma in Early Childhood Care and Education"),
                 (8, ["primary", "primary_hindi"], "B.A. (Hindi), D.El.Ed or B.Ed")]),
    ("middle_secondary", [(8, ["tgt_english"], "B.A. (English), B.Ed"), (6, ["tgt_hindi"], "B.A. (Hindi), B.Ed"),
                          (3, ["tgt_sanskrit"], "B.A. (Sanskrit), B.Ed"), (9, ["tgt_maths"], "B.Sc. (Mathematics), B.Ed"),
                          (10, ["tgt_science", "skills"], "B.Sc. (Science), B.Ed"),
                          (9, ["tgt_social", "skills"], "B.A. (History/Geography/Political Science), B.Ed")]),
    ("senior", [(4, ["pgt_english", "gs"], "M.A. (English), B.Ed"), (2, ["pgt_physics"], "M.Sc. (Physics), B.Ed"),
                (2, ["pgt_chemistry"], "M.Sc. (Chemistry), B.Ed"), (4, ["pgt_biology"], "M.Sc. (Botany/Zoology), B.Ed"),
                (4, ["pgt_maths"], "M.Sc. (Mathematics), B.Ed"), (2, ["pgt_cs"], "M.C.A. or M.Sc. (Computer Science), B.Ed"),
                (2, ["pgt_accountancy", "pgt_business"], "M.Com, B.Ed"), (2, ["pgt_business", "pgt_accountancy"], "M.Com or MBA, B.Ed"),
                (3, ["pgt_economics", "gs"], "M.A. (Economics), B.Ed"), (2, ["pgt_history", "gs"], "M.A. (History), B.Ed"),
                (2, ["pgt_polsci", "gs"], "M.A. (Political Science), B.Ed"),
                (2, ["pgt_psychology", "gs"], "M.A. (Psychology), B.Ed")]),
    ("cross_stage", [(4, ["art"], "BFA (Painting), B.Ed"), (1, ["art", "early_years"], "BFA, Diploma in Early Childhood Care and Education"),
                     (4, ["music"], "M.A. (Music), Sangeet Visharad"),
                     (6, ["computing"], "B.C.A. or B.Tech, B.Ed"), (2, ["skills"], "B.Voc or Diploma in Engineering, B.Ed"),
                     (1, ["tgt_hindi", "tgt_sanskrit", "primary_hindi"], "M.A. (Hindi and Sanskrit), B.Ed"),
                     (1, ["tgt_hindi", "primary_hindi"], "M.A. (Hindi), B.Ed"),
                     (1, ["gs", "enrichment_lead"], "M.A. (Education), B.Ed, library science certificate")]),
    ("physical_education", [(6, ["pe"], "B.P.Ed"), (4, ["pe", "pgt_pe"], "M.P.Ed")]),
]

# Non-teaching posts (count from plan.json, title, category, degree text).
OTHER_POSTS = [
    ("principal", "Principal", "leadership", "M.A., M.Ed, Ph.D (Education)"),
    ("vice_principal", "Vice Principal", "leadership", "M.Sc., M.Ed"),
    ("wellness_counsellor", "Wellness Counsellor", "specialist", "M.A. (Psychology), counselling certificate"),
    ("career_counsellor", "Career Counsellor", "specialist", "M.A. (Psychology), career counselling certificate"),
    ("special_educator", "Special Educator", "specialist", "B.Ed (Special Education), fictional RCI registration"),
    ("early_years_assistant", "Early Years Assistant", "academic_support", "Senior secondary, ECCE certificate"),
    ("librarian", "Librarian", "academic_support", "B.Lib.I.Sc."),
    ("lab_assistant", "Laboratory Assistant", "academic_support", "B.Sc."),
    ("it_technician", "IT Technician", "academic_support", "Diploma in Computer Hardware"),
    ("school_administrator", "School Administrator", "office", "MBA"),
    ("accounts", "Accounts Officer", "office", "B.Com"),
    ("admissions", "Admissions Officer", "office", "B.A."),
    ("records", "Records Officer", "office", "B.A."),
    ("reception", "Receptionist", "office", "B.A."),
    ("nurse", "School Nurse", "health", "B.Sc. Nursing"),
    ("transport_manager", "Transport Manager", "transport", "B.A., transport management certificate"),
    ("transport_dispatcher", "Transport Dispatcher", "transport", "Senior secondary"),
    ("driver", "Bus Driver", "transport", "Heavy passenger vehicle licence (fictional)"),
    ("bus_attendant", "Bus Attendant", "transport", "Senior secondary, first-aid certificate"),
    ("security", "Security Guard", "premises", "Security training certificate"),
    ("housekeeping", "Housekeeping Staff", "premises", "Secondary"),
    ("premises", "Premises Technician", "premises", "ITI (Electrical/Plumbing)"),
]
TEACHER_TITLE = {"early_years": "Early Years Teacher", "primary": "Primary Teacher (PRT)",
                 "middle_secondary": "Trained Graduate Teacher (TGT)", "senior": "Post Graduate Teacher (PGT)",
                 "cross_stage": "Cross-stage Teacher", "physical_education": "Physical Education Teacher"}
SPECIAL_EDUCATOR_FOCUS = ["foundational (Balvatika-I to II)", "primary", "primary", "older stages", "older stages",
                          "cross-stage lead: accommodations and plan coordination"]
# Departments led by the ten heads (each a responsibility of an existing teacher).
DEPARTMENTS = [
    ("english", "English", ["tgt_english", "pgt_english"]),
    ("hindi_sanskrit", "Hindi and Sanskrit", ["tgt_hindi", "tgt_sanskrit"]),
    ("mathematics", "Mathematics", ["tgt_maths", "pgt_maths"]),
    ("science", "Science", ["tgt_science", "pgt_physics", "pgt_chemistry", "pgt_biology"]),
    ("social_humanities", "Social Science and Humanities", ["tgt_social", "pgt_history", "pgt_polsci", "pgt_psychology"]),
    ("commerce", "Commerce and Economics", ["pgt_accountancy", "pgt_business", "pgt_economics"]),
    ("computing", "Computer Science and IT", ["computing", "pgt_cs"]),
    ("arts", "Art and Music", ["art", "music"]),
    ("physical_education", "Physical Education", ["pe"]),
    ("early_primary", "Early Years and Primary", ["early_years", "primary"]),
]
TEACHER_REPLACEMENTS_PER_YEAR = 8
OPERATIONAL_REPLACEMENTS_PER_YEAR = 2
OPERATIONAL_REPLACEABLE = ["driver", "bus_attendant", "housekeeping", "security", "reception"]


def department_of(quals):
    for key, _, dept_quals in DEPARTMENTS:
        if quals[0] in dept_quals:
            return key
    if quals[0] in ("skills", "gs"):
        return "social_humanities"
    return "early_primary"


def build_posts():
    """The 286 funded posts in a fixed order; each post's key is stable."""
    counts = plan()["staff_posts"]
    posts = []
    for pool, groups in TEACHER_POOLS:
        number = 0
        for count, quals, degree in groups:
            for _ in range(count):
                number += 1
                posts.append({"post_key": f"teacher:{pool}:{number:02d}", "category": "teacher", "pool": pool,
                              "title": TEACHER_TITLE[pool], "qualification_keys": list(quals), "degree": degree,
                              "department": department_of(quals),
                              "qualifying_teacher": pool != "physical_education"})
    for key, title, category, degree in OTHER_POSTS:
        for number in range(1, counts[key] + 1):
            extra = {}
            if key == "vice_principal":
                extra["wing"] = ["Junior (Balvatika-V)", "Senior (VI-XII)"][number - 1]
            if key == "special_educator":
                extra["focus"] = SPECIAL_EDUCATOR_FOCUS[number - 1]
            posts.append({"post_key": f"{key}:{number:02d}", "category": category, "pool": key, "title": title,
                          "qualification_keys": [], "degree": degree, "department": None,
                          "qualifying_teacher": False, **extra})
    qualifying = sum(p["qualifying_teacher"] for p in posts)
    assert qualifying == counts["qualifying_teachers"], qualifying
    assert len(posts) == sum(counts.values()) == 286, len(posts)
    for post in posts:
        post["id"] = uid("post", post["post_key"])
    return posts


def _person(key, gender, birth_year_range, rng, language=None):
    language = language or rng.weighted([l for l, _ in names.HOME_LANGUAGES], [w for _, w in names.HOME_LANGUAGES])
    first = rng.choice(names.adult_pool(gender, language))
    surname = rng.choice(names.SURNAMES[language])
    year = rng.randint(*birth_year_range)
    dob = dt.date(year, 1, 1) + dt.timedelta(days=rng.below(365))
    return {"person_key": key, "id": uid("person", key), "given_name": first, "family_name": surname,
            "full_name": f"{first} {surname}", "gender": gender, "date_of_birth": dob.isoformat(),
            "home_language": language}


def build_staff():
    """Posts, persons (with appointments) and the replacement history."""
    posts = build_posts()
    persons = []
    appointments = []
    holder = {}
    rng_people = stream("staff:people")
    for post in posts:
        rng = stream(f"staff:person:{post['post_key']}")
        teacherish = post["category"] in ("teacher", "specialist", "leadership", "academic_support")
        women_share = 0.72 if teacherish else (0.15 if post["category"] in ("transport", "premises") else 0.5)
        if post["pool"] in ("driver", "security"):
            women_share = 0.0
        gender = "female" if rng.chance(women_share) else "male"
        birth = (1966, 1975) if post["category"] == "leadership" else (1964, 1996)
        person = _person(f"staff:{post['post_key']}:1", gender, birth, rng)
        joined_year = rng.randint(max(2004, int(person["date_of_birth"][:4]) + 23), 2020)
        person.update({"kind": "staff", "joined_on": dt.date(joined_year, 4, 1).isoformat()})
        persons.append(person)
        holder[post["post_key"]] = [person]
        appointments.append(_appointment(post, person, dt.date(joined_year, 4, 1), None, "opening"))
    # Replacements at each later session: the leaver's last day is 31 March.
    teacher_posts = [p for p in posts if p["category"] == "teacher"]
    operational = [p for p in posts if p["pool"] in OPERATIONAL_REPLACEABLE]
    replaced = set()
    for year in SESSION_YEARS[1:]:
        rng = stream(f"staff:replacements:{year}")
        candidates = [p for p in teacher_posts if p["post_key"] not in replaced]
        chosen = rng.sample(candidates, TEACHER_REPLACEMENTS_PER_YEAR)
        chosen += rng.sample([p for p in operational if p["post_key"] not in replaced], OPERATIONAL_REPLACEMENTS_PER_YEAR)
        for post in sorted(chosen, key=lambda p: p["post_key"]):
            replaced.add(post["post_key"])
            leaver = holder[post["post_key"]][-1]
            leave_date = dt.date(year, 3, 31)
            for appointment in appointments:
                if appointment["person_id"] == leaver["id"] and appointment["post_id"] == post["id"]:
                    appointment["ends_on"] = leave_date.isoformat()
                    appointment["end_reason"] = rng.choice(["resigned", "retired", "relocated", "moved to another school"])
            leaver["left_on"] = leave_date.isoformat()
            index = len(holder[post["post_key"]]) + 1
            prng = stream(f"staff:person:{post['post_key']}:{index}")
            gender = "female" if prng.chance(0.7 if post["category"] == "teacher" else 0.2) else "male"
            if post["pool"] in ("driver", "security"):
                gender = "male"
            person = _person(f"staff:{post['post_key']}:{index}", gender, (1980, 1998), prng)
            person.update({"kind": "staff", "joined_on": dt.date(year, 4, 1).isoformat()})
            persons.append(person)
            holder[post["post_key"]].append(person)
            appointments.append(_appointment(post, person, dt.date(year, 4, 1), None, "replacement",
                                             replaces=leaver["id"]))
    # Employee numbers in order of joining, then post: E-0001 onwards.
    order = sorted(persons, key=lambda p: (p["joined_on"], p["person_key"]))
    for number, person in enumerate(order, start=1):
        person["employee_no"] = f"E-{number:04d}"
    for appointment in appointments:
        appointment["letter_no"] = f"NGPS/APPT/{appointment['starts_on'][:4]}/{appointment['person_key'][-30:]}"
    by_person = {p["id"]: p for p in persons}
    for number, appointment in enumerate(sorted(appointments, key=lambda a: (a["starts_on"], by_person[a["person_id"]]["employee_no"])), 1):
        appointment["letter_no"] = f"NGPS/APPT/{appointment['starts_on'][:4]}/{number:04d}"
    assert len(persons) == len(posts) + (TEACHER_REPLACEMENTS_PER_YEAR + OPERATIONAL_REPLACEMENTS_PER_YEAR) * (len(SESSION_YEARS) - 1), len(persons)
    return {"posts": posts, "persons": persons, "appointments": appointments, "holders": holder}


def _appointment(post, person, start, end, reason, replaces=None):
    return {"id": uid("appointment", f"{post['post_key']}:{person['person_key']}"), "post_id": post["id"],
            "post_key": post["post_key"], "person_id": person["id"], "person_key": person["person_key"],
            "starts_on": start.isoformat(), "ends_on": end.isoformat() if end else None, "reason": reason,
            "replaces_person_id": replaces, "end_reason": None}


def holder_on(staff, post_key, date):
    """The person holding a post on a date (replacements change on 1 April)."""
    for person in reversed(staff["holders"][post_key]):
        if person["joined_on"] <= date.isoformat() and (person.get("left_on") is None or date.isoformat() <= person["left_on"]):
            return person
    return None


def teachers_in_session(staff, year):
    """[(post, person)] for every teaching post (incl. PE) held on 1 April of the session."""
    day = dt.date(year, 4, 1)
    result = []
    for post in staff["posts"]:
        if post["category"] == "teacher":
            person = holder_on(staff, post["post_key"], day)
            result.append((post, person))
    return result
