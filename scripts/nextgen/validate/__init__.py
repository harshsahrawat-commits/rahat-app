"""Independent validators for the NextGen package (contract, "Validation and delivery gate").

Nothing in this package imports scripts/nextgen/nextgen: every rule is
re-derived from docs/nextgen-plan.json, the approved documents and the files
in the package itself, so a generator mistake cannot hide behind shared code.
Third-party readers (pypdfium2, openpyxl, fontTools) are used only to open
the rendered files.
"""
