"""Pupils, families and guardians: the opening population and the four later intakes.

Brief section 1: 2,625 opening pupils in 2,000 families (1,425 one-child, 525
two-child, 50 three-child), then 175 new Balvatika-I pupils at each later
opening (about 30% younger siblings of existing families). Pupils advance one
Class a year in the same Section, except that XI places pupils in the stream
Sections (choices.py). The exception cases from the plan's table are placed
here: twins, non-parent guardians, different surnames, staff children,
identity corrections and guardian contact changes. All names are English-script
and fictional; contact details use reserved, non-working forms.
"""

import datetime as dt

from . import names
from .ids import uid
from .plan import CLASSES, CLASS_SIZE, SECTIONS, SECTION_SIZE, SESSION_YEARS, plan
from .rng import stream

TWIN_PAIRS_OPENING = 20
NON_PARENT_FAMILIES = 40
DIFFERENT_SURNAME_FAMILIES = 60
STAFF_CHILDREN = 45
IDENTITY_CORRECTIONS = 35
CONTACT_CHANGES = 120
# Version 2 (the founder, 15 October 2026) adds the 2026-27 session. The draws below that run over the whole
# population keep version 1's population (pupils who entered by 2025-26), so the 2021-26 people are unchanged;
# the 2026 intake gets its own draws at the same rates.
V1_LAST_YEAR = 2025
INTAKE_SIBLING_SHARE = 0.30
SAME_SECTION_TWINS = 0.5
SCHOOL_PIN = "110085"
# Rohini sectors and their distance band from the (fictional) campus in Sector 9.
SECTOR_BAND = {s: (1 if s in (3, 4, 5, 6, 7, 8, 9, 10, 11) else 2 if s in (1, 2, 12, 13, 14, 15, 16, 17, 18) else 3)
               for s in range(1, 30)}


def dob_window(class_index, year):
    """Admission-age window: Balvatika-I is 3+ on 31 March before the session (brief s1)."""
    start = dt.date(year - 4 - class_index, 4, 1)
    end = dt.date(year - 3 - class_index, 3, 31)
    return start, end


def random_date(rng, start, end):
    return start + dt.timedelta(days=rng.below((end - start).days + 1))


def phone(rng):
    # Indian mobile numbers start with 6-9; a leading 5 keeps every number non-working.
    return f"+91 5{rng.randint(1000, 9999)} {rng.randint(10000, 99999)}"


def email(first, last, rng):
    handle = f"{first}.{last}".lower().replace(" ", "").replace("'", "")
    return f"{handle}{rng.randint(1, 99)}@nextgen-families.example"


def address(rng):
    sector = rng.randint(1, 29)
    return {"line": f"House {rng.randint(1, 450)}, Pocket {rng.randint(1, 12)}, Sector {sector}",
            "locality": "Rohini", "city": "Delhi", "pin": SCHOOL_PIN, "sector": sector,
            "transport_band": SECTOR_BAND[sector]}


class Population:
    def __init__(self, staff):
        self.staff = staff
        self.families = {}
        self.pupils = {}
        self.guardians = {}
        self.links = []
        self.contact_changes = []
        self.identity_corrections = []

    # -- opening families -------------------------------------------------
    def build_opening(self):
        rng = stream("people:opening:structure")
        mix = plan()["population"]["baseline_families_by_children"]
        sizes = [3] * mix["3"] + [2] * mix["2"] + [1] * mix["1"]
        twin_families = set(rng.sample(range(mix["3"]), 4)) | {mix["3"] + i for i in rng.sample(range(mix["2"]), TWIN_PAIRS_OPENING - 4)}
        capacity = [CLASS_SIZE] * len(CLASSES)
        family_classes = []
        for index, size in enumerate(sizes):
            twins = index in twin_families
            classes = self._choose_classes(rng, size, twins, capacity)
            for c in classes:
                capacity[c] -= 1
            family_classes.append((size, twins, classes))
        assert all(c == 0 for c in capacity), capacity
        for index, (size, twins, classes) in enumerate(family_classes, start=1):
            self._make_family(f"open:{index:04d}", 2021, classes, twins)
        self._assign_opening_sections()

    def _choose_classes(self, rng, size, twins, capacity):
        if size == 1:
            open_classes = [c for c, left in enumerate(capacity) if left > 0]
            # One-child families are placed last, so every slot left is filled exactly.
            return [rng.weighted(open_classes, [capacity[c] for c in open_classes])]
        for _ in range(500):
            first = rng.weighted(list(range(len(CLASSES))), [max(left - 2, 0) for left in capacity])
            chosen = [first, first] if twins else [first]
            while len(chosen) < size:
                gap = rng.weighted([1, 2, 3, 4, 5], [15, 35, 30, 15, 5]) * (1 if rng.chance(0.5) else -1)
                candidate = chosen[-1] + gap
                if 0 <= candidate < len(CLASSES) and candidate not in chosen:
                    chosen.append(candidate)
            need = {c: chosen.count(c) for c in chosen}
            if all(capacity[c] >= n for c, n in need.items()):
                return sorted(chosen)
        raise RuntimeError("could not place a multi-child family")

    def _make_family(self, key, year, class_indices, twins, existing=None):
        rng = stream(f"people:family:{key}")
        family = existing or {
            "key": key, "id": uid("family", key), "formed_in": year, "children": [],
            "home_language": rng.weighted([l for l, _ in names.HOME_LANGUAGES], [w for _, w in names.HOME_LANGUAGES]),
            "address": address(rng), "address_history": [], "guardian_keys": [], "structure": "two_parents",
            "different_surnames": False, "surname": None,
        }
        if not existing:
            family["surname"] = rng.choice(names.SURNAMES[family["home_language"]])
            self.families[key] = family
        used_first = {self.pupils[p]["given_name"] for p in family["children"]}
        dobs = [dt.date.fromisoformat(self.pupils[p]["date_of_birth"]) for p in family["children"]]
        for position, class_index in enumerate(class_indices):
            pupil_key = f"{key}:{len(family['children']) + 1}"
            prng = stream(f"people:pupil:{pupil_key}")
            gender = "female" if prng.chance(0.49) else "male"
            start, end = dob_window(class_index, year)
            is_twin = twins and position > 0 and class_indices[position - 1] == class_index
            if is_twin:
                dob = dobs[-1]
            else:
                for _ in range(200):
                    dob = random_date(prng, start, end)
                    if all(abs((dob - other).days) >= 300 for other in dobs):
                        break
                else:
                    raise RuntimeError(f"no sibling-compatible birth date for {pupil_key}")
            dobs.append(dob)
            pool = names.first_name_pool(gender, family["home_language"])
            given = prng.choice([n for n in pool if n not in used_first] or pool)
            used_first.add(given)
            middle = None
            if family["home_language"] == "Punjabi" and stream(f"people:family:{family['key']}:sikh").chance(0.5):
                middle = "Kaur" if gender == "female" else "Singh"
            self.pupils[pupil_key] = {
                "key": pupil_key, "id": uid("pupil", pupil_key), "family_key": family["key"],
                "given_name": given, "middle_name": middle, "family_name": family["surname"], "gender": gender,
                "date_of_birth": dob.isoformat(), "entry_year": year, "entry_class_index": class_index,
                "home_language": family["home_language"], "twin_of": None, "section_at_entry": None,
                "aliases": [], "nationality": "Indian",
            }
            if is_twin:
                twin = family["children"][-1]
                self.pupils[pupil_key]["twin_of"] = twin
                self.pupils[twin]["twin_of"] = pupil_key
            family["children"].append(pupil_key)
        return family

    def _assign_opening_sections(self):
        for class_index in range(len(CLASSES)):
            members = sorted(k for k, p in self.pupils.items() if p["entry_year"] == 2021 and p["entry_class_index"] == class_index)
            self._fill_sections(members, f"open:{class_index}")

    def _fill_sections(self, members, label):
        rng = stream(f"people:sections:{label}")
        units, seen = [], set()
        for key in members:
            if key in seen:
                continue
            twin = self.pupils[key]["twin_of"]
            if twin and twin in members and twin not in seen and stream(f"people:twins:{key}").chance(SAME_SECTION_TWINS):
                units.append([key, twin])
                seen.update((key, twin))
            else:
                units.append([key])
                seen.add(key)
        rng.shuffle(units)
        units.sort(key=lambda u: -len(u))  # pairs first so every Section closes at exactly 35
        left = {s: SECTION_SIZE for s in SECTIONS}
        cursor = 0
        for unit in units:
            for _ in range(len(SECTIONS)):
                section = SECTIONS[cursor % len(SECTIONS)]
                cursor += 1
                if left[section] >= len(unit):
                    break
            else:
                raise RuntimeError(f"no Section with room in {label}")
            for key in unit:
                self.pupils[key]["section_at_entry"] = section
            left[section] -= len(unit)
        assert all(v == 0 for v in left.values()), (label, left)

    # -- later intakes -----------------------------------------------------
    def build_intakes(self):
        for year in SESSION_YEARS[1:]:
            rng = stream(f"people:intake:{year}")
            siblings = round(CLASS_SIZE * INTAKE_SIBLING_SHARE)
            window_start, window_end = dob_window(0, year)
            eligible = []
            for key in sorted(self.families):
                family = self.families[key]
                if not self._has_child_enrolled(family, year) or len(family["children"]) >= 4:
                    continue
                youngest = max(dt.date.fromisoformat(self.pupils[p]["date_of_birth"]) for p in family["children"])
                if (window_start - youngest).days >= 0:
                    eligible.append(key)
            chosen = rng.sample(eligible, siblings)
            new_members = []
            for key in sorted(chosen):
                family = self._make_family(key, year, [0], False, existing=self.families[key])
                new_members.append(family["children"][-1])
            new_count = CLASS_SIZE - siblings
            index = 0
            # One twin pair per intake, in a new family.
            twin_family = self._make_family(f"intake{year}:{index + 1:04d}", year, [0, 0], True)
            new_members.extend(twin_family["children"])
            index += 1
            while len(new_members) < CLASS_SIZE:
                family = self._make_family(f"intake{year}:{index + 1:04d}", year, [0], False)
                new_members.extend(family["children"])
                index += 1
            assert len(new_members) == CLASS_SIZE
            self._fill_sections(sorted(new_members), f"intake:{year}")

    def _has_child_enrolled(self, family, year):
        return any(0 <= self.class_index(p, year) < len(CLASSES) for p in family["children"])

    # -- enrolment helpers -------------------------------------------------
    def class_index(self, pupil_key, year):
        pupil = self.pupils[pupil_key]
        return pupil["entry_class_index"] + (year - pupil["entry_year"]) if year >= pupil["entry_year"] else -1

    def enrolled(self, year):
        """Pupil keys enrolled in a session, sorted."""
        return sorted(k for k in self.pupils if 0 <= self.class_index(k, year) < len(CLASSES))

    # -- guardians -----------------------------------------------------------
    def first_year(self, family_key):
        return min(self.pupils[p]["entry_year"] for p in self.families[family_key]["children"])

    def build_guardians(self):
        rng = stream("people:guardian-structure")
        opening = sorted(k for k in self.families if k.startswith("open:"))
        non_parent = set(rng.sample(opening, NON_PARENT_FAMILIES))
        v1 = [k for k in sorted(self.families) if self.first_year(k) <= V1_LAST_YEAR]
        others = [k for k in v1 if k not in non_parent]
        different = set(rng.sample(others, DIFFERENT_SURNAME_FAMILIES))
        staff_parent = self._pick_staff_parents(rng, [k for k in opening if k not in non_parent])
        for year in SESSION_YEARS:
            if year <= V1_LAST_YEAR:
                continue
            new = [k for k in sorted(self.families) if self.first_year(k) == year]
            share = round(DIFFERENT_SURNAME_FAMILIES * len(new) / len(v1))
            different |= set(stream(f"people:guardian-structure:{year}").sample(new, share))
        for key in sorted(self.families):
            family = self.families[key]
            frng = stream(f"people:guardians:{key}")
            if key in non_parent:
                family["structure"] = frng.weighted(["grandparents", "uncle_aunt", "legal_guardian"], [20, 12, 8])
            else:
                family["structure"] = frng.weighted(["two_parents", "single_mother", "single_father"], [92, 6, 2])
            family["different_surnames"] = key in different
            self._make_guardians(family, frng, staff_parent.get(key))

    def _pick_staff_parents(self, rng, families):
        """45 staff children: 40 families, five of them with two children at NextGen."""
        candidates = [(p, person) for p in self.staff["posts"] for person in self.staff["holders"][p["post_key"]][:1]]
        # children counted as in version 1: a younger sibling who joins in a later version does not change the draw
        count = lambda k: sum(self.pupils[p]["entry_year"] <= V1_LAST_YEAR for p in self.families[k]["children"])
        two_child = [k for k in families if count(k) == 2]
        one_child = [k for k in families if count(k) == 1]
        chosen = rng.sample(two_child, 5) + rng.sample(one_child, STAFF_CHILDREN - 10)
        pairs = {}
        used = set()
        for key in sorted(chosen):
            eldest = min(dt.date.fromisoformat(self.pupils[p]["date_of_birth"]) for p in self.families[key]["children"])
            fits = [(post, person) for post, person in candidates if person["id"] not in used
                    and 22 <= (eldest - dt.date.fromisoformat(person["date_of_birth"])).days // 365 <= 40]
            post, person = rng.choice(fits)
            used.add(person["id"])
            pairs[key] = dict(person, occupation=f"{post['title']}, NextGen Public School")
        assert sum(count(k) for k in pairs) == STAFF_CHILDREN
        return pairs

    def _make_guardians(self, family, rng, staff_person):
        children = family["children"]
        eldest = min(dt.date.fromisoformat(self.pupils[p]["date_of_birth"]) for p in children)
        if staff_person and staff_person["gender"] == "male":
            # A staff father gives the family his surname (his name is fixed by the staff record).
            family["surname"] = staff_person["family_name"]
            for pupil_key in children:
                self.pupils[pupil_key]["family_name"] = family["surname"]
        elif staff_person and staff_person["family_name"] != family["surname"]:
            # A staff mother keeps her own surname: a family with different surnames.
            family["different_surnames"] = True
        language = family["home_language"]
        roles = {"two_parents": ["father", "mother"], "single_mother": ["mother"], "single_father": ["father"],
                 "grandparents": ["grandfather", "grandmother"], "uncle_aunt": ["uncle", "aunt"],
                 "legal_guardian": ["legal_guardian"]}[family["structure"]]
        for index, role in enumerate(roles):
            gkey = f"{family['key']}:g{index + 1}"
            gender = "female" if role in ("mother", "grandmother", "aunt") else (
                "male" if role in ("father", "grandfather", "uncle") else rng.choice(["female", "male"]))
            person = None
            if staff_person and staff_person["gender"] == gender and role in ("father", "mother"):
                person = staff_person
                staff_person = None
            if person:
                first, last, pid, dob = person["given_name"], person["family_name"], person["id"], person["date_of_birth"]
                occupation = person["occupation"]
                is_staff = True
            else:
                elder = role in ("grandfather", "grandmother")
                pool = (names.ELDERS_MEN if gender == "male" else names.ELDERS_WOMEN) if elder else names.adult_pool(gender, language)
                first = rng.choice(pool)
                last = family["surname"]
                if family["different_surnames"] and role in ("mother", "aunt", "legal_guardian"):
                    last = rng.choice([s for s in names.SURNAMES[language] if s != family["surname"]] or ["Khanna"])
                age_gap = rng.randint(50, 66) if elder else rng.randint(24, 38)
                dob = (eldest - dt.timedelta(days=365 * age_gap + rng.below(300))).isoformat()
                pid = uid("person", f"guardian:{gkey}")
                occupation = rng.choice(OCCUPATIONS)
                is_staff = False
            guardian = {"key": gkey, "id": pid, "family_key": family["key"], "given_name": first, "family_name": last,
                        "full_name": f"{first} {last}", "gender": gender, "date_of_birth": dob,
                        "phone": phone(rng), "email": email(first, last, rng), "occupation": occupation,
                        "is_nextgen_staff": is_staff, "relationship_default": role}
            self.guardians[gkey] = guardian
            family["guardian_keys"].append(gkey)
        if staff_person:
            # The staff member's gender did not fit the parent roles drawn: they become the parent of that gender.
            self._replace_parent_with_staff(family, staff_person)
        for pupil_key in children:
            self._link_children(family, pupil_key)

    def _replace_parent_with_staff(self, family, staff_person):
        role = "mother" if staff_person["gender"] == "female" else "father"
        if family["structure"] in ("single_mother", "single_father"):
            family["structure"] = "single_mother" if role == "mother" else "single_father"
            target = family["guardian_keys"][0]
        else:
            target = next(g for g in family["guardian_keys"] if self.guardians[g]["relationship_default"] == role)
        guardian = self.guardians[target]
        guardian.update({"id": staff_person["id"], "given_name": staff_person["given_name"],
                         "family_name": staff_person["family_name"], "full_name": staff_person["full_name"],
                         "gender": staff_person["gender"], "date_of_birth": staff_person["date_of_birth"],
                         "occupation": staff_person["occupation"], "is_nextgen_staff": True, "relationship_default": role})

    def _link_children(self, family, pupil_key):
        pupil = self.pupils[pupil_key]
        start = dt.date(pupil["entry_year"], 4, 1) if pupil["entry_year"] > 2021 else dt.date(2021, 4, 1)
        for order, gkey in enumerate(family["guardian_keys"]):
            guardian = self.guardians[gkey]
            if family["different_surnames"] and guardian["relationship_default"] == "father" and stream(f"people:step:{family['key']}").chance(0.25):
                relationship = "stepfather"
                pupil["family_name"] = self.guardians[family["guardian_keys"][1]]["family_name"] if len(family["guardian_keys"]) > 1 else pupil["family_name"]
            else:
                relationship = guardian["relationship_default"]
            self.links.append({
                "id": uid("guardian_link", f"{pupil_key}:{gkey}"), "pupil_key": pupil_key, "guardian_key": gkey,
                "relationship": relationship, "primary_contact": order == 0, "lives_with_pupil": True,
                "authorised_pickup": True, "fee_payer": order == 0, "effective_from": start.isoformat(),
                "effective_to": None,
            })

    # -- dated changes -------------------------------------------------------
    def build_changes(self):
        rng = stream("people:contact-changes")
        v1 = [g for g in sorted(self.guardians) if self.first_year(self.guardians[g]["family_key"]) <= V1_LAST_YEAR]
        draws = [(g, V1_LAST_YEAR) for g in rng.sample(v1, CONTACT_CHANGES)]
        for later in (y for y in SESSION_YEARS if y > V1_LAST_YEAR):
            # each later session: version 1's yearly rate, among guardians of families with a child enrolled that year
            active = [g for g in sorted(self.guardians)
                      if any(0 <= self.class_index(p, later) < len(CLASSES) for p in self.families[self.guardians[g]["family_key"]]["children"])]
            draws += [(g, later) for g in stream(f"people:contact-changes:{later}").sample(active, CONTACT_CHANGES // (V1_LAST_YEAR - 2020))]
        for gkey, until in draws:
            guardian = self.guardians[gkey]
            crng = stream(f"people:contact-change:{gkey}" if until == V1_LAST_YEAR else f"people:contact-change:{gkey}:{until}")
            family = self.families[guardian["family_key"]]
            # only while the family has a child at NextGen (April-December of such a session, after any admission)
            years = [y for y in SESSION_YEARS if any(0 <= self.class_index(p, y) < len(CLASSES) for p in family["children"])
                     and (y <= V1_LAST_YEAR if until == V1_LAST_YEAR else y == until)]
            year = crng.choice(years)
            date = dt.date(year, crng.randint(4, 12), crng.randint(1, 28))
            field = crng.weighted(["phone", "email", "address"], [55, 25, 20])
            if field == "address":
                old = dict(family["address"])
                new = address(crng)
                family["address_history"].append({"until": date.isoformat(), **old})
                family["address"] = new
                old_value, new_value = old["line"], new["line"]
            else:
                old_value = guardian[field]
                new_value = phone(crng) if field == "phone" else email(guardian["given_name"], guardian["family_name"] + "x", crng)
                guardian.setdefault("contact_history", []).append({"field": field, "value": old_value, "until": date.isoformat()})
                guardian[field] = new_value
            self.contact_changes.append({
                "id": uid("contact_change", f"{gkey}:{date.isoformat()}:{field}"), "guardian_key": gkey,
                "family_key": guardian["family_key"], "field": field, "old_value": old_value, "new_value": new_value,
                "effective_date": date.isoformat(), "recorded_at": f"{date.isoformat()}T11:30:00+05:30",
                "recorded_by_role": "records_officer", "evidence": "written request from the guardian",
            })
        # Identity corrections: spelling or date-of-birth fixes, with the original kept.
        rng = stream("people:identity-corrections")
        pupils = [k for k in sorted(self.pupils) if self.pupils[k]["entry_year"] <= 2024]
        for key in rng.sample(pupils, IDENTITY_CORRECTIONS):
            pupil = self.pupils[key]
            crng = stream(f"people:identity:{key}")
            first_year = max(pupil["entry_year"], 2021)
            last_year = min(V1_LAST_YEAR, first_year + (len(CLASSES) - 1 - self.class_index(key, first_year)))
            year = crng.randint(first_year, last_year)
            date = dt.date(year, crng.choice([5, 7, 8, 10, 11]), crng.randint(2, 27))
            kind = crng.weighted(["given_name", "family_name", "date_of_birth"], [50, 25, 25])
            if kind == "date_of_birth" and pupil["twin_of"]:
                kind = "given_name"
            if kind == "date_of_birth":
                # The registered date was a keying slip of a day or two; the corrected date stays in the age window.
                lo, hi = dob_window(pupil["entry_class_index"], pupil["entry_year"])
                true_dob = dt.date.fromisoformat(pupil["date_of_birth"])
                slip = true_dob + dt.timedelta(days=crng.choice([-2, -1, 1, 2]))
                if not (lo <= slip <= hi):
                    slip = true_dob + dt.timedelta(days=1 if true_dob < hi else -1)
                old, new = slip.isoformat(), true_dob.isoformat()
            else:
                # The register first held a misspelling (a known transliteration variant, else a keying slip);
                # the correction restores the pupil's real name, which is what the pupil keeps.
                new = pupil[kind]
                old = names.variant_of(new, crng) or names.keying_slip(new)
            # The record held the wrong value until the correction: the original is what was registered.
            pupil.setdefault("identity_history", []).append({"field": kind, "value": old, "until": date.isoformat()})
            pupil[kind] = new
            self.identity_corrections.append({
                "id": uid("identity_correction", f"{key}:{kind}"), "pupil_key": key, "field": kind,
                "original_value": old, "corrected_value": new, "effective_date": date.isoformat(),
                "recorded_at": f"{date.isoformat()}T12:00:00+05:30", "recorded_by_role": "records_officer",
                "evidence": "birth certificate" if kind == "date_of_birth" else "guardian's written request with Aadhaar-style ID (fictional)",
                "reason": "spelling corrected" if kind != "date_of_birth" else "date of birth entry error corrected",
            })
        # Aliases: real-world spelling variants seen on older paperwork (not identity keys).
        rng = stream("people:aliases")
        # version 1's pupils first, in their old order, so later intakes do not shift the stream
        for key in sorted(self.pupils, key=lambda k: (self.pupils[k]["entry_year"] > V1_LAST_YEAR, k)):
            pupil = self.pupils[key]
            variant = names.variant_of(f"{pupil['given_name']} {pupil['family_name']}", stream(f"people:alias:{key}"))
            if variant and rng.chance(0.35):
                pupil["aliases"].append({"name": variant, "kind": "spelling_variant"})


OCCUPATIONS = ["Teacher", "Engineer", "Shopkeeper", "Accountant", "Doctor", "Nurse", "Government employee",
               "Business owner", "Software developer", "Bank officer", "Homemaker", "Lawyer", "Pharmacist",
               "Sales manager", "Civil contractor", "Electrician", "Retired", "Chartered accountant", "Professor",
               "Police officer", "Designer", "Driver", "Tailor", "Real-estate agent"]


def build_population(staff):
    population = Population(staff)
    population.build_opening()
    population.build_intakes()
    population.build_guardians()
    population.build_changes()
    return population
