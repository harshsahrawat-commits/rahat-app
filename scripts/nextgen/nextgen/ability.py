"""Each pupil's latent learning profile, so marks form coherent histories.

A pupil has a general level, subject-area offsets, a yearly drift and a
consistency, all drawn from that pupil's own stream. Marks come from this
profile plus event noise, so a pupil can improve, struggle in one subject or
have an off day without being redrawn each year. Nothing here reads surname,
gender, home language or support needs (contract, "Generate coherent score
histories").
"""

import math
from functools import lru_cache

from .rng import stream

AREAS = ("language", "hindi", "sanskrit", "maths", "science", "social", "commerce", "arts", "sport", "computing")

AREA_OF_COURSE = {
    "ENG": "language", "HIN": "hindi", "SAN": "sanskrit", "MAT": "maths", "MATH": "maths", "SCI": "science",
    "TWAU": "science", "SST": "social", "PHY": "science", "CHE": "science", "BIO": "science", "CS": "computing",
    "COMP": "computing", "IT": "computing", "CTAI": "computing", "ACC": "commerce", "BST": "commerce",
    "ECO": "commerce", "HIS": "social", "POL": "social", "PSY": "social", "IIS": "social", "PE": "sport",
    "HPE": "sport", "PEWB": "sport", "ART": "arts", "ARTED": "arts", "MUS": "arts", "VOC": "computing",
    "KB": "science", "WE": "social", "GS": "social", "BAL": "language", "ENV": "science", "READ": "language",
}


def area_of(course_key):
    prefix = course_key.split("-")[0]
    for length in (5, 4, 3):
        head = prefix[:length].rstrip("0123456789")
        if head in AREA_OF_COURSE:
            return AREA_OF_COURSE[head]
    return "language"


@lru_cache(maxsize=None)
def profile(pupil_key):
    rng = stream(f"ability:{pupil_key}")
    level = rng.gauss(0.0, 1.0)
    offsets = {area: rng.gauss(0.0, 0.55) for area in AREAS}
    return {"level": level, "offsets": offsets, "drift": rng.gauss(0.0, 0.10),
            "consistency": 0.25 + 0.30 * rng.random(), "support_response": 0.05 + 0.15 * rng.random()}


def strength(pupil_key, area, year, supported=False):
    """The pupil's expected standing (z-like) in an area in a session."""
    p = profile(pupil_key)
    value = p["level"] + p["offsets"][area] + p["drift"] * (year - 2021)
    if supported:
        value += p["support_response"] * (year - 2021)
    return value


def proportion(pupil_key, area, year, event_key, supported=False, difficulty=0.0):
    """Share of a paper's maximum the pupil earns on one event, in (0, 1]."""
    p = profile(pupil_key)
    noise = stream(f"marks:{pupil_key}:{event_key}").gauss(0.0, p["consistency"])
    z = 1.05 + 0.85 * strength(pupil_key, area, year, supported) + noise - difficulty
    return min(1.0, max(0.04, 1.0 / (1.0 + math.exp(-z))))
