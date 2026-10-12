"""The pinned fonts, verified before use and registered with fpdf2.

Rahat and the NextGen package are English only (owner, 12 October 2026), so
every document is set in Noto Sans; Patrick Hand is only for handwritten-looking
entries inside synthetic scans. Before rendering, text is checked against the
fonts' character maps so a missing glyph fails the run instead of printing a box.
"""

from functools import lru_cache

from fontTools.ttLib import TTFont

import fetch_pins

LATIN = "NotoSans"
HAND = "PatrickHand"

_FILES = {
    (LATIN, ""): "NotoSans-Regular.ttf",
    (LATIN, "B"): "NotoSans-Bold.ttf",
    (HAND, ""): "PatrickHand-Regular.ttf",
}


@lru_cache(maxsize=1)
def font_paths():
    """{(family, style): path}, after checking every pinned hash."""
    verified = fetch_pins.verify(fetch_missing=False)
    return {key: verified[name] for key, name in _FILES.items()}


def register(pdf):
    for (family, style), path in font_paths().items():
        pdf.add_font(family, style, str(path))


@lru_cache(maxsize=None)
def cmap(family, style=""):
    """The set of code points a pinned font can draw, for the missing-glyph check."""
    font = TTFont(str(font_paths()[(family, style)]), lazy=True)
    return frozenset(font.getBestCmap())


def missing_glyphs(text, family=LATIN):
    """Characters in text the font cannot draw (spaces and control characters ignored)."""
    covered = cmap(family)
    return sorted({ch for ch in text if not ch.isspace() and ord(ch) >= 0x20 and ord(ch) not in covered})
