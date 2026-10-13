"""Read-only access to the canonical record families for the document renderers.

Documents are drawn only from canonical/, never from the generator's working
objects, so a page shows exactly what the structured records say and the
documents stage can run again on its own against an existing package. Small
families are loaded once and indexed; the large per-session families are
streamed one session at a time.
"""

import json
from collections import defaultdict
from pathlib import Path


class Canon:
    def __init__(self, out):
        self.root = Path(out) / "canonical"
        self._lists = {}
        self._index = {}

    def path(self, family, part=None):
        return self.root / (f"{family}/{part}.jsonl" if part else f"{family}.jsonl")

    def stream(self, family, part=None):
        """Records of a family in file order; a split family is read part by part in sorted order."""
        single = self.root / f"{family}.jsonl"
        paths = [self.path(family, part)] if part else ([single] if single.exists() else sorted((self.root / family).glob("*.jsonl")))
        for path in paths:
            with path.open(encoding="utf-8") as handle:
                for line in handle:
                    yield json.loads(line)

    def all(self, family):
        if family not in self._lists:
            self._lists[family] = list(self.stream(family))
        return self._lists[family]

    def by_id(self, family):
        if family not in self._index:
            self._index[family] = {r["id"]: r for r in self.all(family)}
        return self._index[family]

    def group(self, family, *keys):
        """{key value(s): [records]} keeping file order inside each group."""
        groups = defaultdict(list)
        for record in self.all(family):
            groups[tuple(record[k] for k in keys) if len(keys) > 1 else record[keys[0]]].append(record)
        return groups

    def schema(self):
        return json.loads((self.root / "schema.json").read_text(encoding="utf-8"))

    def drop(self, family):
        """Free a large family's cached list once its documents are done."""
        self._lists.pop(family, None)
        self._index.pop(family, None)

    # -- names used on almost every page ---------------------------------------------------------------
    def staff_name(self, person_id):
        person = self.by_id("staff_members").get(person_id)
        return person["full_name"] if person else ""

    def pupil(self, pupil_id):
        return self.by_id("pupils")[pupil_id]
