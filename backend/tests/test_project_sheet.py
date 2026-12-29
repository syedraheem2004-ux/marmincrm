from io import BytesIO
from unittest import TestCase
from openpyxl import load_workbook
from app.services.project_sheet import export_sheet, read_sheet, HEADERS, KEYS


class Tracker(TestCase):
    def test_tracker_header_offset_and_dates(self):
        self.assertEqual(len(HEADERS), 25)
        book = load_workbook(
            BytesIO(
                export_sheet(
                    [dict(code="0003", estimated=46746, live=46065, remaining=21)]
                )
            )
        )
        sheet = book.active
        sheet.insert_rows(1, 2)
        sheet["C3"] = '"No. of entities (As per Scope)"'
        sheet["Y4"] = "=X4-TODAY()"
        out = BytesIO()
        book.save(out)
        self.assertEqual(
            list(read_sheet(out.getvalue())),
            [(4, dict(code="0003", estimated="2027-12-25", live="2026-02-12"))],
        )

    def test_formulas_are_not_executed(self):
        raw = export_sheet([dict(name="=1+1")])
        self.assertEqual(load_workbook(BytesIO(raw)).active["B2"].data_type, "s")
        self.assertEqual(list(read_sheet(raw))[0][1]["name"], "=1+1")

    def test_every_field_round_trip(self):
        row = {k: "example" for k in KEYS[:-1]}
        self.assertEqual(list(read_sheet(export_sheet([row])))[0][1], row)
