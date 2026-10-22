#!/usr/bin/env -S uv run --script
# /// script
# requires-python = ">=3.10"
# dependencies = ["fonttools==4.60.1", "brotli==1.1.0"]
# ///
"""Makes the two font files Rahat serves itself, in fonts/ at the repository root.

Rahat's typefaces are Lexend and Newsreader (docs/product-look.md). Until
October 2026 `app/fonts.ts` fetched them from Google Fonts while the app was
being built, and that fetch failed at random, breaking builds that changed
nothing about fonts (issue #174). The files this script writes are committed,
and `app/fonts.ts` loads them with `next/font/local`, so a build never asks
Google.

What it does, and why each step matches what Google served before:

* Takes the variable TrueType files from Google's own font repository
  (github.com/google/fonts, directory `ofl/`) at one pinned commit, and checks
  their SHA-256 before using them. They are the same versions Google's font
  service serves (Lexend 1.007, Newsreader 1.003 on 16 October 2026).
* Keeps the characters of Google's "latin" and "latin-ext" sets in one file
  per typeface: English, accented names, the rupee sign. Google served these as
  two files per typeface and the browser fetched the second only when a page
  needed it; one file is simpler and `next/font/local` can declare only one.
  Vietnamese, the third set Google offers, is left out.
* Fixes Newsreader's optical size at 16, which is what Google's service
  serves (its file carries no `opsz` axis and its glyph widths match the
  16-point instance). Left variable, browsers would pick the optical size
  from the text size and large headlines would look different from today.
* Keeps the weights from regular (400) up and drops the lighter ones.
  `app/fonts.ts` declares Lexend 400-600 and Newsreader 500-600, so a browser
  never draws anything lighter, yet every page downloaded it: on 23 October
  2026 the cut took Lexend from 54,692 to 33,360 bytes and Newsreader from
  87,000 to 65,288. The heavy end stays, although Rahat uses nothing past 600:
  cutting it would move the weights Rahat uses by a fraction of a font unit,
  while dropping the light end leaves them exactly as they were. That was
  checked by comparing every glyph's outline and width at 400, 500, 600 and
  700 with the files built before the cut: all identical.
* Keeps exactly the OpenType features Google's served files carry (kerning,
  ligatures, fractions; tabular and proportional figures for Newsreader), no
  more: a feature Google's files lacked, such as Lexend's ordinals, had no
  effect on today's pages, so keeping it would change how they look.
* Drops the `prep` table, as Google does: the fonts are unhinted, so it is an
  empty hinting prologue.
* Copies each typeface's SIL Open Font License text beside its file, as the
  licence asks. Lexend's reserved font name is "RevReading Lexend", not
  "Lexend", and Newsreader reserves none, so the subset files may keep their
  names.

Run it with `uv run scripts/fonts/build-fonts.py` from the repository root.
It needs the network once, to fetch the inputs; the outputs are deterministic
(timestamps are not rewritten), so a re-run on the same commit changes nothing.
To move to a newer font release, change COMMIT and the input checksums below,
run the script, and look at the pages in a browser before committing.
"""

from __future__ import annotations

import hashlib
import io
import sys
import tempfile
import urllib.request
from pathlib import Path

from fontTools.subset import Options, Subsetter, parse_unicodes
from fontTools.ttLib import TTFont
from fontTools.varLib import instancer

REPO_ROOT = Path(__file__).resolve().parents[2]
# Not under app/: every folder there counts as a page name that schools' web
# addresses must keep clear of (lib/school/reserved-slugs.test.ts).
OUT_DIR = REPO_ROOT / "fonts"

# google/fonts main on 16 October 2026.
COMMIT = "bf7c667ae010c0ffb39944ae85097021478cb91d"
RAW = f"https://raw.githubusercontent.com/google/fonts/{COMMIT}/ofl"

# Google Fonts' own unicode ranges for the "latin" and "latin-ext" sets, copied
# from the CSS its service returns for these families.
LATIN = (
    "U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+0304,"
    "U+0308,U+0329,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,"
    "U+FEFF,U+FFFD"
)
LATIN_EXT = (
    "U+0100-02BA,U+02BD-02C5,U+02C7-02CC,U+02CE-02D7,U+02DD-02FF,U+0304,U+0308,"
    "U+0329,U+1D00-1DBF,U+1E00-1E9F,U+1EF2-1EFF,U+2020,U+20A0-20AB,U+20AD-20C4,"
    "U+2113,U+2C60-2C7F,U+A720-A7FF"
)

# The lightest weight either file keeps: regular. app/fonts.ts asks for nothing lighter.
LIGHTEST_WEIGHT = 400

# (output stem, repository directory, font file, its SHA-256, licence SHA-256,
#  axes to fix at one value, OpenType features to keep: the set in the files
#  Google's service serves for the family, read from them on 16 October 2026)
FONTS = [
    (
        "lexend",
        "lexend",
        "Lexend[wght].ttf",
        "3add53e641fbc81da64da4bb254285e2831b52b029527bc0714e2b9610832ee6",
        "5da8505887d0fa7fe963445fd58852707fda34adfeb65af25c99d152bab285bd",
        {},
        ["ccmp", "dnom", "frac", "liga", "locl", "numr", "kern", "mark", "mkmk"],
    ),
    (
        "newsreader",
        "newsreader",
        "Newsreader[opsz,wght].ttf",
        "8a08d13f8a6c0d51be379a60af84f945f65369a67e509ee3c3bdcc421254d7c1",
        "fdfad38143ec470553cae82a1e45320bdd1b9ec70415d37bd0171051d8a4ded8",
        {"opsz": 16},
        ["liga", "pnum", "rvrn", "tnum", "kern", "mark", "mkmk"],
    ),
]


def sha256(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def fetch(url: str, expected: str) -> bytes:
    with urllib.request.urlopen(url, timeout=60) as response:
        data = response.read()
    digest = sha256(data)
    if digest != expected:
        sys.exit(f"{url}\n  expected SHA-256 {expected}\n  got               {digest}")
    return data


def reload(font: TTFont) -> TTFont:
    # The instancer leaves lazily loaded tables behind that the subsetter trips
    # on; a round trip through bytes gives it a plain font.
    buffer = io.BytesIO()
    font.save(buffer)
    buffer.seek(0)
    return TTFont(buffer, recalcTimestamp=False)


def build(stem: str, data: bytes, fixed_axes: dict[str, float], features: list[str]) -> Path:
    font = TTFont(io.BytesIO(data), recalcTimestamp=False)
    # The weights lighter than regular go (see the module comment), in the same instancer call that fixes
    # any other axis. Its optimisation, which re-encodes how the outlines vary, rounds them by up to a fifth
    # of a font unit, so it runs only where it always has: on Newsreader, whose optical size was fixed by
    # this call before the cut, and not on Lexend, which had never been through the instancer. Either other
    # way round, some outlines moved.
    heaviest = next(axis.maxValue for axis in font["fvar"].axes if axis.axisTag == "wght")
    limits = {**fixed_axes, "wght": (LIGHTEST_WEIGHT, heaviest)}
    font = reload(instancer.instantiateVariableFont(font, limits, inplace=False, updateFontNames=False, optimize=bool(fixed_axes)))

    options = Options()
    options.flavor = "woff2"
    options.layout_features = features
    options.name_IDs = ["*"]  # keep the full name table, licence entries included
    options.notdef_outline = True
    options.drop_tables.append("prep")  # see the module comment
    subsetter = Subsetter(options=options)
    subsetter.populate(unicodes=parse_unicodes(f"{LATIN},{LATIN_EXT}"))
    subsetter.subset(font)
    font.flavor = "woff2"

    out = OUT_DIR / f"{stem}.woff2"
    font.save(out)
    return out


def describe(path: Path) -> str:
    font = TTFont(path)
    axes = ", ".join(f"{a.axisTag} {a.minValue:g}-{a.maxValue:g}" for a in font["fvar"].axes) if "fvar" in font else "static"
    cmap = font.getBestCmap()
    rupee = "₹ yes" if 0x20B9 in cmap else "₹ NO"
    gsub = sorted({r.FeatureTag for r in font["GSUB"].table.FeatureList.FeatureRecord}) if "GSUB" in font else []
    return f"{path.relative_to(REPO_ROOT)}: {path.stat().st_size:,} bytes, {len(font.getGlyphOrder())} glyphs, axes {axes}, {rupee}, GSUB {gsub}, sha256 {sha256(path.read_bytes())}"


def main() -> None:
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory() as _:
        for stem, directory, filename, font_sha, licence_sha, fixed_axes, features in FONTS:
            font_bytes = fetch(f"{RAW}/{directory}/{filename}", font_sha)
            licence = fetch(f"{RAW}/{directory}/OFL.txt", licence_sha)
            (OUT_DIR / f"{stem}-OFL.txt").write_bytes(licence)
            out = build(stem, font_bytes, fixed_axes, features)
            print(describe(out))
    print(f"inputs: google/fonts {COMMIT}, ofl/<family>/ files above, checksums verified")


if __name__ == "__main__":
    main()
