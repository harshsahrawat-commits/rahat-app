"""Writes the canonical record families: JSONL files, dictionaries.json and schema.json.

Every record passes through clean(): internal working keys (a pupil's or
family's generator key, a session's start year, Python dates) become stable
IDs, session labels and ISO strings, and fields starting with "_" are dropped.
A family is one file, or one file per session for the large ones
(canonical/<family>/<session>.jsonl). Records keep their generator order,
which is deterministic. While writing, the sink notes every field's JSON
types and every status-like field's values, which become schema.json and the
allowed values in dictionaries.json.
"""

import datetime as dt
import json
from contextlib import contextmanager
from pathlib import Path

from .dictionary import CONVENTIONS, FAMILIES, RULES, VALUE_FIELDS
from .ids import uid
from .plan import FORMAT_VERSION, SEED, session_label
from .writers import dumps, write_json

JSON_TYPE = {str: "string", int: "integer", float: "number", bool: "boolean", type(None): "null", list: "array", tuple: "array", dict: "object"}


class CanonicalSink:
    def __init__(self, out, world_ref):
        self.out = Path(out)
        self.canonical = self.out / "canonical"
        self.world_ref = world_ref          # a callable returning the pipeline's World once it exists
        self.families = {}                  # family -> {"files": {path: count}, "fields": {field: set(types)}, "values": {...}}

    @classmethod
    def resume(cls, out, drop=()):
        """A sink that already knows the families written under out/canonical (read back from schema.json and
        dictionaries.json), so the documents stage can add its provenance families and rewrite both files.
        Families named in `drop` are forgotten and their files removed, to be written again."""
        sink = cls(out, lambda: None)
        schema = json.loads((sink.canonical / "schema.json").read_text(encoding="utf-8"))
        dictionary = json.loads((sink.canonical / "dictionaries.json").read_text(encoding="utf-8"))
        for family, info in schema["families"].items():
            if family in drop:
                for path in info["files"]:
                    (sink.out / path).unlink(missing_ok=True)
                continue
            sink.families[family] = {"files": dict(info["files"]),
                                     "fields": {f: set(types) for f, types in info["fields"].items()},
                                     "values": {f: set(values) for f, values in dictionary["families"][family]["allowed_values"].items()}}
        return sink

    # -- cleaning -----------------------------------------------------------------------------------
    def clean(self, record, id_from=None):
        world = self.world_ref()
        out = {}
        if id_from and "id" not in record:
            # Records built without an ID get one from their stable key fields (id_from = (entity, fields)).
            parts = []
            for field in id_from[1]:
                value = record[field]
                parts.append(value.isoformat() if isinstance(value, dt.date) else "-".join(value) if isinstance(value, list) else str(value))
            out["id"] = uid(id_from[0], ":".join(parts))
        for key, value in record.items():
            if key.startswith("_"):
                continue
            if isinstance(value, dt.date):
                value = value.isoformat()
            out[key] = value
        if "pupil_key" in out:
            out.setdefault("pupil_id", world.population.pupils[out.pop("pupil_key")]["id"])
        if "family_key" in out:
            out.setdefault("family_id", world.population.families[out.pop("family_key")]["id"])
        if "session_year" in out:
            out.setdefault("session", session_label(out.pop("session_year")))
        return {k: out[k] for k in sorted(out)}

    def _note(self, family, record):
        info = self.families[family]
        for field, value in record.items():
            info["fields"].setdefault(field, set()).add(JSON_TYPE[type(value)])
            if field in VALUE_FIELDS and isinstance(value, (str, int, bool)):
                values = info["values"].setdefault(field, set())
                if len(values) <= 60:
                    values.add(value)

    def _family(self, family):
        return self.families.setdefault(family, {"files": {}, "fields": {}, "values": {}})

    # -- writing ------------------------------------------------------------------------------------
    def records(self, family, rows, part=None, id_from=None):
        path = self.canonical / (f"{family}/{part}.jsonl" if part else f"{family}.jsonl")
        path.parent.mkdir(parents=True, exist_ok=True)
        info = self._family(family)
        count = 0
        with path.open("w", encoding="utf-8", newline="\n") as handle:
            for row in rows:
                record = self.clean(row, id_from)
                self._note(family, record)
                handle.write(dumps(record))
                handle.write("\n")
                count += 1
        info["files"][str(path.relative_to(self.out))] = count

    @contextmanager
    def stream(self, family, part):
        path = self.canonical / family / f"{part}.jsonl"
        path.parent.mkdir(parents=True, exist_ok=True)
        info = self._family(family)
        counter = {"n": 0}
        with path.open("w", encoding="utf-8", newline="\n") as handle:
            def emit(row):
                record = self.clean(row)
                self._note(family, record)
                handle.write(dumps(record))
                handle.write("\n")
                counter["n"] += 1
            yield emit
        info["files"][str(path.relative_to(self.out))] = counter["n"]

    def expected(self, name, rows):
        """Private validation reference data: written under expected/, never into canonical/."""
        path = self.out / "expected" / f"{name}.jsonl"
        path.parent.mkdir(parents=True, exist_ok=True)
        with path.open("w", encoding="utf-8", newline="\n") as handle:
            for row in rows:
                handle.write(dumps(self.clean(row)))
                handle.write("\n")

    # -- documentation ------------------------------------------------------------------------------
    def finish(self):
        missing = sorted(set(self.families) - set(FAMILIES))
        assert not missing, f"families without a dictionary entry: {missing}"
        schema = {"format": FORMAT_VERSION, "seed": SEED, "families": {}}
        dictionary = {"format": FORMAT_VERSION, "seed": SEED, "conventions": CONVENTIONS, "rules": RULES, "families": {}}
        for family in sorted(self.families):
            info = self.families[family]
            fields = {f: sorted(t) for f, t in sorted(info["fields"].items())}
            schema["families"][family] = {
                "files": dict(sorted(info["files"].items())), "records": sum(info["files"].values()),
                "primary_key": "id", "fields": fields,
                "references": {f: FAMILIES[family].get("references", {}).get(f, "see conventions.reference_fields")
                               for f in fields if f.endswith("_id") or f.endswith("_ids")}}
            entry = dict(FAMILIES[family])
            entry["allowed_values"] = {f: sorted(v, key=lambda x: (str(type(x)), x)) for f, v in sorted(info["values"].items())}
            dictionary["families"][family] = entry
        write_json(self.canonical / "schema.json", schema)
        write_json(self.canonical / "dictionaries.json", dictionary)
        return schema
