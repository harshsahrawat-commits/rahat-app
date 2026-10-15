"""The approved NextGen plan (docs/nextgen-plan.json) and the constants derived from it.

Every module reads school facts from here, so a value is defined once: the
Classes and their stages, the sessions, the seed, the record cutoff and the
output location. Choices the generator makes that the plan leaves open are
named constants below and recorded in the package README.
"""

import datetime as dt
import json
from functools import lru_cache
from pathlib import Path

ROOT = Path(__file__).resolve().parents[3]
PLAN_PATH = ROOT / "docs/nextgen-plan.json"
REGISTRY_PATH = ROOT / "docs/nextgen-reference-sources.json"
# Version 2 adds the 2026-27 session (the founder, 15 October 2026); the file layout is unchanged.
FORMAT_VERSION = "nextgen.offline.v2"
PRODUCER = "NextGen generator v2"
IST = dt.timezone(dt.timedelta(hours=5, minutes=30))


@lru_cache(maxsize=1)
def plan():
    return json.loads(PLAN_PATH.read_text(encoding="utf-8"))


SEED = plan()["generation_seed"]
CLASSES = tuple(plan()["classes"])
SECTIONS = tuple(plan()["sections"])
SESSION_YEARS = tuple(plan()["session_start_years"])
SECTION_SIZE = plan()["opening_pupils_per_section"]
CLASS_SIZE = SECTION_SIZE * len(SECTIONS)
LAST_SESSION_END = dt.date.fromisoformat(plan()["record_dates"]["last_session_end"])
RECORD_CUTOFF = dt.date.fromisoformat(plan()["record_dates"]["related_record_cutoff"])
# The package version is the output folder's name (v1, v2): it names the archive and its top folder.
PACKAGE_VERSION = Path(plan()["output_location"]).name

# Stage of each Class: decides the timetable, assessment scheme, fee and report card.
STAGE_OF = {
    "Balvatika-I": "balvatika", "Balvatika-II": "balvatika", "Balvatika-III": "balvatika",
    "I": "early", "II": "early",
    "III": "preparatory", "IV": "preparatory", "V": "preparatory",
    "VI": "middle", "VII": "middle", "VIII": "middle",
    "IX": "secondary", "X": "secondary",
    "XI": "senior", "XII": "senior",
}
# The five coordinator scopes (docs/nextgen-staff-and-authority.md).
COORDINATOR_SCOPE = {
    "balvatika": "Balvatika-I to II", "early": "Balvatika-I to II",
    "preparatory": "III-V", "middle": "VI-VIII", "secondary": "IX-X", "senior": "XI-XII",
}
FEE_BAND = {"balvatika": "Balvatika", "early": "I-V", "preparatory": "I-V",
            "middle": "VI-VIII", "secondary": "IX-X", "senior": "XI-XII"}
# HPC card used for each Class's reports (assessment specification, "Reporting").
HPC_CARD = {"balvatika": "foundational", "early": "foundational", "preparatory": "preparatory",
            "middle": "middle", "secondary": "secondary", "senior": "secondary"}


def class_index(name):
    return CLASSES.index(name)


def session_label(year):
    return f"{year}-{str(year + 1)[2:]}"


def session_start(year):
    return dt.date(year, 4, 1)


def session_end(year):
    return dt.date(year + 1, 3, 31)


def after_cutoff(date):
    """True for a date after the record cutoff: such an event is not generated, its outcome stays pending."""
    return date > RECORD_CUTOFF


def is_balvatika(class_name):
    return STAGE_OF[class_name] == "balvatika"


def new_ix_scheme(year):
    """The new IX scheme (R3 included) applies to the 2026-27 IX cohort from 1 April 2026 (brief s9).

    2026-27 is the scheme's real year; version 1 ran it a year early, in 2025-26, because the
    package then stopped there (the founder moved it on 15 October 2026).
    """
    return year == 2026


def monthly_fee_paise(class_name):
    return plan()["fees_monthly_inr"][FEE_BAND[STAGE_OF[class_name]]] * 100


TRANSPORT_BAND_PAISE = {1: 150000, 2: 200000, 3: 250000}
