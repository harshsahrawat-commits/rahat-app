#!/usr/bin/env -S uv run --script
# /// script
# requires-python = ">=3.10"
# dependencies = ["fonttools==4.60.1", "brotli==1.1.0"]
# ///
"""Makes the fonts a school's documents are printed in, in fonts/documents/.

Rahat never forces its own typefaces on a school's documents (docs/documents-plan.md,
decision 12). A document is typed in the free metric twin of a font Indian schools
use: Tinos (the Times New Roman look, the default), Carlito (Calibri), Arimo (Arial)
or Caladea (Cambria), with Noto Sans Devanagari for Hindi inside a document. Each
twin has the same widths as the font it resembles, so a line breaks in the same
place on a school's Windows PC (which draws the real font with its own licence),
on any other computer (which draws the twin from these files) and in Rahat's PDFs
(which embed the twin, because Microsoft's licence forbids its fonts on a server).

Why fixed weights, and why this script (#334): Chrome prints a variable font as
drawn shapes (Type 3), which a print shop's software and some readers render badly
and which carry no real text. Every file here holds one weight and one style, so
Chrome embeds each as a proper TrueType subset. Tinos, Carlito and Caladea are
fixed-weight already; Arimo and Noto Sans Devanagari are variable and are cut here
at 400 and 700 with the fontTools instancer.

What it does to each file:

* Takes it from Google's own font repository (github.com/google/fonts, `ofl/`) at
  one pinned commit, the one build-fonts.py uses, and checks its SHA-256.
* Cuts a variable font at regular (400) and bold (700), width 100.
* Keeps the characters a school document needs: Google's "latin" and "latin-ext"
  sets (English, accented names), Greek letters and the mathematical signs used in
  question papers, the rupee sign, ticks and ballot boxes; Noto Sans Devanagari
  keeps its whole Devanagari repertoire. All OpenType layout features are kept,
  because Hindi needs its conjuncts and English its kerning.
* Drops the hinting: it only helps Windows draw the twin, and a Windows PC draws
  the real font instead.
* Renames each cut ("Rahat Doc Tinos", ...), because a cut is a modified version
  under the SIL Open Font License, and Carlito's licence reserves the name
  "Carlito", so its cut is "Rahat Doc Sans C". The licence texts are copied
  beside the files, as the licence asks.
* Writes WOFF2: browsers fetch it for the page on screen, and the PDF printer reads
  the same files (lib/documents/print/print-fonts.ts).

Run it with `uv run scripts/fonts/build-document-fonts.py` from the repository root.
It needs the network once; the outputs are deterministic, so a re-run on the same
commit changes nothing.
"""

from __future__ import annotations

import hashlib
import io
import sys
import urllib.request
from pathlib import Path

from fontTools.subset import Options, Subsetter, parse_unicodes
from fontTools.ttLib import TTFont
from fontTools.varLib import instancer

REPO_ROOT = Path(__file__).resolve().parents[2]
OUT_DIR = REPO_ROOT / "fonts" / "documents"

# google/fonts main on 16 October 2026, as in build-fonts.py.
COMMIT = "bf7c667ae010c0ffb39944ae85097021478cb91d"
RAW = f"https://raw.githubusercontent.com/google/fonts/{COMMIT}/ofl"
# Tinos's directory in google/fonts carries no licence file at that commit; its
# own repository's, at its main on 2 November 2026, is the same SIL licence.
TINOS_LICENCE = "https://raw.githubusercontent.com/googlefonts/tinos/3b4482a99b80ea5fc75f187b1be3120a3f5905b3/OFL.txt"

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
# Greek letters (π, θ), letterlike symbols (№, ℃), number forms (½, ⅓), arrows,
# mathematical operators (≤, ≠, √, ∞), geometric shapes (■, ●), ballot boxes and
# ticks (☐, ☑, ✓), and the rupee sign.
SCHOOL = "U+0370-03FF,U+2100-214F,U+2150-218F,U+2190-21FF,U+2200-22FF,U+25A0-25FF,U+2610-2612,U+2713-2714,U+20B9"
# Noto Sans Devanagari's own ranges: Devanagari, Vedic extensions, Devanagari
# extended, the joiners, the dotted circle that shows a lone vowel sign, the rupee.
DEVANAGARI = "U+0900-097F,U+1CD0-1CFF,U+A8E0-A8FF,U+200C-200D,U+25CC,U+20A8,U+20B9,U+0020-007E,U+00A0"

LATIN_SET = f"{LATIN},{LATIN_EXT},{SCHOOL}"

# (output stem, family name inside the cut, licence directory, the cuts:
#  (input file, its SHA-256, weight, italic))
FAMILIES = [
    ("tinos", "Rahat Doc Tinos", "tinos", LATIN_SET, [
        ("Tinos-Regular.ttf", "60a0e8ef0c04dd5dd69ffe91025fa2ae5836cbd35600a82ba031977557e2cb61", 400, False),
        ("Tinos-Italic.ttf", "5942266ed398b155d7dc23e36833e7ec6be988f2439bdbeb8ef1bede808eaa91", 400, True),
        ("Tinos-Bold.ttf", "393269dbab8899f938db19783eca5eac92eb431f7ae0ab45b8349ca895f1a06b", 700, False),
        ("Tinos-BoldItalic.ttf", "a5de79f0fe863ea0954757acb3d47b3ccd0a930ce3dd5b97230cd3866790a06e", 700, True),
    ]),
    ("carlito", "Rahat Doc Sans C", "carlito", LATIN_SET, [
        ("Carlito-Regular.ttf", "f6418f708baede9789daef5d458c0f53d2a888af9820e8062934e504fedc6595", 400, False),
        ("Carlito-Italic.ttf", "0b019225e58d702bfedcbd35c21696769f8ee115cb6343f84c2f240312450d1c", 400, True),
        ("Carlito-Bold.ttf", "bb5d20f79b82599ec72983597437373a80f2d2085fa91fc144fd74e876a594db", 700, False),
        ("Carlito-BoldItalic.ttf", "b32928186c119599e03ca6a1ffc680fdcb7fac95772f4b95d989cf6cd3861517", 700, True),
    ]),
    ("arimo", "Rahat Doc Arimo", "arimo", LATIN_SET, [
        ("Arimo[wght].ttf", "e43898b143ec826ac8cb4034816458a7047fbe0836558de2a1f8c6223ae3e0ca", 400, False),
        ("Arimo-Italic[wght].ttf", "a80fc54fd0233c1dfe298577c4d00f5ae81d5bb83510975e473c47e699b7f4ed", 400, True),
        ("Arimo[wght].ttf", "e43898b143ec826ac8cb4034816458a7047fbe0836558de2a1f8c6223ae3e0ca", 700, False),
        ("Arimo-Italic[wght].ttf", "a80fc54fd0233c1dfe298577c4d00f5ae81d5bb83510975e473c47e699b7f4ed", 700, True),
    ]),
    ("caladea", "Rahat Doc Caladea", "caladea", LATIN_SET, [
        ("Caladea-Regular.ttf", "f1e899278b7b4491aba5b6a8253c4b04c050cc59b21865be5c37559a775153cd", 400, False),
        ("Caladea-Italic.ttf", "4359a8e24f748b6447b1ff6d7a174febe70961d29f8bb8634b56dacd740a3deb", 400, True),
        ("Caladea-Bold.ttf", "ae3cb2dcbc925809dd29d2a44e9802211cab66be541bacbfc9c08c74b27c3742", 700, False),
        ("Caladea-BoldItalic.ttf", "ccabaa7b7e2fdf253d2b1a5fa699dd8a3df8d835a9eb285ad82631a677eb76c0", 700, True),
    ]),
    ("devanagari", "Rahat Doc Devanagari", "notosansdevanagari", DEVANAGARI, [
        ("NotoSansDevanagari[wdth,wght].ttf", "14ec4af41f27482216d1c2229f417ff9b1425e1babb014e57d1d40d03229853e", 400, False),
        ("NotoSansDevanagari[wdth,wght].ttf", "14ec4af41f27482216d1c2229f417ff9b1425e1babb014e57d1d40d03229853e", 700, False),
    ]),
]

LICENCES = {
    "tinos": (TINOS_LICENCE, "cb3382d4643e8b02c12e322c220a3c76a5020d667e4fd4e7c75e744cca6caa6b"),
    "carlito": (f"{RAW}/carlito/OFL.txt", "58402f82a7c332a700294988fe7554fbb0a63a8d27ccc1ee3bbc640311990a00"),
    "arimo": (f"{RAW}/arimo/OFL.txt", "11cce536cd2f3864d767003af5dcd739e2e15818cf2279b6175edeadd3960992"),
    "caladea": (f"{RAW}/caladea/OFL.txt", "ccdab61d371d8c8683a128a92cd7d498dbdb1d37689f7cb21f1bf6b16658d213"),
    "notosansdevanagari": (f"{RAW}/notosansdevanagari/OFL.txt", "a216f6f8d85c7228093e0ee5e258d9d377e6671f68acb4db1930b29583d0f331"),
}

_cache: dict[str, bytes] = {}


def sha256(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def fetch(url: str, expected: str) -> bytes:
    if url not in _cache:
        with urllib.request.urlopen(url, timeout=60) as response:
            _cache[url] = response.read()
    data = _cache[url]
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


def rename(font: TTFont, family: str, weight: int, italic: bool) -> None:
    """Gives the cut its own names, keeping the copyright and licence entries."""
    style = {(400, False): "Regular", (400, True): "Italic", (700, False): "Bold", (700, True): "Bold Italic"}[(weight, italic)]
    postscript = f"{family.replace(' ', '')}-{style.replace(' ', '')}"
    name = font["name"]
    # Typographic family and style, and any variation names, would carry the old name.
    for name_id in (16, 17, 21, 22, 25):
        name.removeNames(nameID=name_id)
    for name_id, value in ((1, family), (2, style), (3, f"Rahat;{postscript}"), (4, f"{family} {style}"), (6, postscript)):
        name.setName(value, name_id, 3, 1, 0x409)
        name.setName(value, name_id, 1, 0, 0)
    # Keep only the copyright (0), version (5), licence (13, 14) and the names
    # set above, so nothing in the cut names the original family.
    name.names = [n for n in name.names if n.nameID in (0, 1, 2, 3, 4, 5, 6, 13, 14)]
    os2 = font["OS/2"]
    os2.usWeightClass = weight
    os2.fsSelection = (os2.fsSelection & ~0b1100001) | (0b1 if italic else 0) | (0b100000 if weight == 700 else 0) | (0 if italic or weight == 700 else 0b1000000)
    font["head"].macStyle = (0b10 if italic else 0) | (0b1 if weight == 700 else 0)


def build(stem: str, family: str, unicodes: str, data: bytes, weight: int, italic: bool) -> Path:
    font = TTFont(io.BytesIO(data), recalcTimestamp=False)
    if "fvar" in font:
        limits = {axis.axisTag: (weight if axis.axisTag == "wght" else 100 if axis.axisTag == "wdth" else axis.defaultValue) for axis in font["fvar"].axes}
        font = reload(instancer.instantiateVariableFont(font, limits, inplace=False, updateFontNames=False))
    rename(font, family, weight, italic)

    options = Options()
    options.flavor = "woff2"
    options.layout_features = ["*"]
    options.name_IDs = ["*"]  # rename() already chose what stays
    options.notdef_outline = True
    options.hinting = False
    options.desubroutinize = True
    subsetter = Subsetter(options=options)
    subsetter.populate(unicodes=parse_unicodes(unicodes))
    subsetter.subset(font)
    font.flavor = "woff2"

    out = OUT_DIR / f"{stem}-{weight}{'-italic' if italic else ''}.woff2"
    font.save(out)
    return out


def describe(path: Path) -> str:
    font = TTFont(path)
    cmap = font.getBestCmap()
    rupee = "₹ yes" if 0x20B9 in cmap else "₹ no"
    return (
        f"{path.relative_to(REPO_ROOT)}: {path.stat().st_size:,} bytes, {len(font.getGlyphOrder())} glyphs, "
        f"{'variable' if 'fvar' in font else 'static'}, {font['name'].getDebugName(4)}, {rupee}, sha256 {sha256(path.read_bytes())}"
    )


def main() -> None:
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    for licence_dir, (url, digest) in LICENCES.items():
        (OUT_DIR / f"{licence_dir}-OFL.txt").write_bytes(fetch(url, digest))
    for stem, family, licence_dir, unicodes, cuts in FAMILIES:
        for filename, digest, weight, italic in cuts:
            data = fetch(f"{RAW}/{licence_dir}/{urllib.request.quote(filename)}", digest)
            print(describe(build(stem, family, unicodes, data, weight, italic)))
    print(f"inputs: google/fonts {COMMIT}, ofl/<family>/ files above, checksums verified")


if __name__ == "__main__":
    main()
