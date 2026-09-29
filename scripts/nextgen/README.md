<!-- Explains the planning and review-document tools without implying that school-data generation exists. -->
# NextGen brief tools

These tools prepare and check the school brief. They do not generate pupil records,
load a database or approve the brief.

- `validate_brief.py` checks the planning inputs and writes the planning report.
- `render_review.py` builds an editable Word document from
  `docs/nextgen-review-copy.md`, the plain-language review edition of
  `docs/nextgen-school-brief.md`.

## Review documents

The delivered files are:

- `output/docx/nextgen-school-brief-review.docx`
- `output/pdf/nextgen-school-brief-review.pdf`

Both contain the same review text. The original school specification and package
contract remain unchanged and await whole-brief confirmation. The review copy's
supporting links are pinned to source commit `03957d72a025e540fc5a19a0a01a5847a5691e50`.

Use the selected Codex bundled Python and document skill renderer, with the
bundled LibreOffice and Poppler. Do not use an installed desktop office app.
The runtime used for this edition is bundle `26.915.20218` (Python 3.12.14,
LibreOffice 25.2-headless-codex.1). Set `RUNTIME_PYTHON` and `DOCX_RENDERER` to the
resolved absolute paths in that runtime/skill package, then run:

```sh
"$RUNTIME_PYTHON" scripts/nextgen/render_review.py
"$RUNTIME_PYTHON" "$DOCX_RENDERER" output/docx/nextgen-school-brief-review.docx --output_dir /private/tmp/nextgen-review-render --emit_pdf
```

Review every rendered page before copying the emitted PDF into `output/pdf/`.
Keep render images and scratch files outside the repository. Do not assume a
successful conversion proves that tables and text are readable.

## Verification of the delivered edition

The final Word-to-PDF render has 13 pages, 15 numbered sections and 15 tables.
All page images were visually checked, including repeated table headers,
wrapping, margins, footer numbering and source links. Pixel comparisons confirmed
that pages unchanged by the final pagination edit matched already inspected pages.
The Word document remains editable and the PDF has heading bookmarks.

Structural checks confirmed all 15 source tables, key pupil/staff/fee/transport
figures, the agreed/proposed distinction, five clickable source links and removal
of the default title border. The PDF is copied directly from the checked Word
render, rather than authored as a separate version.

Repository checks passed: typecheck, lint, 1,845 unit tests, migration checksums
and production build. Database and paid live suites were skipped locally. These
checks do not constitute validation of the future fake-data package.
