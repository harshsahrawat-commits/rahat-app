"""Stable identifiers: UUIDv5 from a fixed namespace and a stable entity key.

An entity's ID depends only on its kind and a key the generator assigns once
(for a pupil, the cohort and position it entered with), never on names,
roll numbers or how many other records exist. Human numbers (admission,
employee, receipt and document numbers) are separate fields.
"""

import uuid

NEXTGEN_NAMESPACE = uuid.uuid5(uuid.NAMESPACE_URL, "https://userahat.com/nextgen/v1")


def uid(entity, key):
    return str(uuid.uuid5(NEXTGEN_NAMESPACE, f"{entity}:{key}"))
