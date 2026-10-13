"""Synthetic scans (PNG) and photographs (JPEG) made from a rendered PDF page, with no image-generation service.

The page is rasterised with pypdfium2 and given paper tone, grain, faintness,
blur, a small rotation, or (for a photo) a perspective tilt, a table-top
background and uneven light. Every effect is deterministic: the grain comes
from the package's SplitMix64 streams, angles and strengths are passed in, and
Pillow's encoders run with fixed settings and no metadata, so the same inputs
give the same bytes. Each image carries the words "Synthetic scan" or
"Synthetic photo" with the fictional-data label, so it is never mistaken for a
real capture.
"""

import io

import pypdfium2 as pdfium
from PIL import Image, ImageDraw, ImageEnhance, ImageFilter, ImageFont

from ..rng import stream
from . import fonts
from .pdf import LABEL


def pages(pdf_bytes, scale=1.6):
    document = pdfium.PdfDocument(pdf_bytes)
    images = [document[i].render(scale=scale).to_pil().convert("RGB") for i in range(len(document))]
    document.close()
    return images


def _grain(size, name, amount):
    """A grey grain layer from a seeded stream: a 96x96 tile repeated over the image."""
    rng = stream(f"scan-grain:{name}")
    tile = Image.new("L", (96, 96))
    data = bytearray()
    while len(data) < 96 * 96:
        value = rng.next_u64()
        for _ in range(8):
            data.append(128 + ((value & 0xFF) - 128) * amount // 128)
            value >>= 8
    tile.putdata(bytes(data[:96 * 96]))
    layer = Image.new("L", size)
    for x in range(0, size[0], 96):
        for y in range(0, size[1], 96):
            layer.paste(tile, (x, y))
    return layer


def _stamp(image, text, fill=(110, 110, 110)):
    font = ImageFont.truetype(str(fonts.font_paths()[(fonts.LATIN, "")]), 15)
    draw = ImageDraw.Draw(image)
    draw.text((18, image.size[1] - 26), text, font=font, fill=fill)
    return image


def _stack(images, gap=24, background=(255, 255, 255)):
    width = max(i.size[0] for i in images)
    height = sum(i.size[1] for i in images) + gap * (len(images) - 1)
    sheet = Image.new("RGB", (width, height), background)
    y = 0
    for image in images:
        sheet.paste(image, (0, y))
        y += image.size[1] + gap
    return sheet


def scan(pdf_bytes, name, angle=0.0, faint=False, blur=0.5, grain=26, page_numbers=None):
    """PNG bytes of a synthetic scan; several pages are stacked top to bottom on one long image."""
    images = pages(pdf_bytes)
    if page_numbers:
        images = [images[n - 1] for n in page_numbers]
    out = []
    for index, image in enumerate(images):
        grey = image.convert("L")
        if faint:
            grey = ImageEnhance.Contrast(grey).enhance(0.5)
            grey = ImageEnhance.Brightness(grey).enhance(1.12)
        grey = Image.blend(grey, _grain(grey.size, f"{name}:{index}", grain), 0.12)
        if blur:
            grey = grey.filter(ImageFilter.GaussianBlur(blur))
        tone = Image.merge("RGB", (grey.point(lambda v: min(255, v + 4)), grey.point(lambda v: min(255, v + 2)), grey))
        if angle:
            tone = tone.rotate(angle, resample=Image.Resampling.BICUBIC, expand=True, fillcolor=(236, 234, 228))
        out.append(tone)
    sheet = _stack(out, background=(236, 234, 228)) if len(out) > 1 else out[0]
    canvas = Image.new("RGB", (sheet.size[0], sheet.size[1] + 34), (236, 234, 228))
    canvas.paste(sheet, (0, 0))
    _stamp(canvas, f"Synthetic scan  |  {LABEL}")
    buffer = io.BytesIO()
    canvas.save(buffer, format="PNG", optimize=False, compress_level=6)
    return buffer.getvalue(), {"pages": len(out)}


def _solve(matrix, vector):
    """Gaussian elimination for the 8x8 perspective system (pure Python, deterministic)."""
    n = len(vector)
    rows = [list(map(float, matrix[i])) + [float(vector[i])] for i in range(n)]
    for col in range(n):
        pivot = max(range(col, n), key=lambda r: abs(rows[r][col]))
        rows[col], rows[pivot] = rows[pivot], rows[col]
        for r in range(n):
            if r != col:
                factor = rows[r][col] / rows[col][col]
                rows[r] = [a - factor * b for a, b in zip(rows[r], rows[col])]
    return [rows[i][n] / rows[i][i] for i in range(n)]


def _perspective(source, target):
    """Coefficients mapping output points (target) back to input points (source), for Image.transform."""
    matrix, vector = [], []
    for (x, y), (u, v) in zip(target, source):
        matrix.append([x, y, 1, 0, 0, 0, -u * x, -u * y])
        matrix.append([0, 0, 0, x, y, 1, -v * x, -v * y])
        vector += [u, v]
    return _solve(matrix, vector)


def photo(pdf_bytes, name, tilt=0.04, light=0.18, page_number=1, background=(118, 92, 70)):
    """JPEG bytes of a synthetic phone photo of one page lying on a table."""
    page = pages(pdf_bytes, scale=1.4)[page_number - 1]
    w, h = page.size
    margin_x, margin_y = int(w * 0.08), int(h * 0.06)
    out_w, out_h = w + 2 * margin_x, h + 2 * margin_y
    rng = stream(f"photo:{name}")
    jitter = lambda span: int(span * (0.5 + rng.random()))  # noqa: E731
    target = [(margin_x + jitter(w * tilt), margin_y + jitter(h * tilt * 0.5)),
              (margin_x + w - jitter(w * tilt * 0.6), margin_y + jitter(h * tilt * 0.3)),
              (margin_x + w - jitter(w * tilt * 0.2), margin_y + h - jitter(h * tilt * 0.4)),
              (margin_x + jitter(w * tilt * 0.3), margin_y + h - jitter(h * tilt * 0.2))]
    source = [(0, 0), (w, 0), (w, h), (0, h)]
    coefficients = _perspective(source, target)
    paper = Image.new("RGB", (out_w, out_h), background)
    mask = Image.new("L", (w, h), 255).transform((out_w, out_h), Image.Transform.PERSPECTIVE, coefficients, Image.Resampling.BICUBIC)
    warped = page.transform((out_w, out_h), Image.Transform.PERSPECTIVE, coefficients, Image.Resampling.BICUBIC)
    paper.paste(warped, (0, 0), mask)
    # uneven light: a horizontal gradient darkening one side
    gradient = Image.linear_gradient("L").rotate(90).resize((out_w, out_h))
    shade = Image.new("RGB", (out_w, out_h), (0, 0, 0))
    paper = Image.composite(shade, paper, gradient.point(lambda v: int(v * light)))
    grain = _grain((out_w, out_h), name, 30)
    paper = Image.blend(paper, Image.merge("RGB", (grain, grain, grain)), 0.08).filter(ImageFilter.GaussianBlur(0.7))
    _stamp(paper, f"Synthetic photo  |  {LABEL}", fill=(235, 235, 235))
    buffer = io.BytesIO()
    paper.save(buffer, format="JPEG", quality=82, optimize=False, progressive=False, subsampling=2)
    return buffer.getvalue(), {"pages": 1}
