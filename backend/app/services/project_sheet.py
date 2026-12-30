"""Read the customer tracker without executing spreadsheet formulas."""

from datetime import datetime
from io import BytesIO
from zipfile import ZipFile
from openpyxl import Workbook, load_workbook
from openpyxl.utils.datetime import from_excel

HEADERS = "Project ID|Project Name|No. of entities (As per Scope)|No. of entities onboarded on Emaratax portal|Number of Document (As per Scope)|Type of Integration (As per Scope)|Direct / Partner|Marmin BD|Project Size|Industry|Client POC|Phone Number|Service Opted|Status|Team Allocated|Functional Gap Analysis Handler|Source Systems (ERP)|Integration Handler|Current Phase|Sandbox Access|Estimated Project Completion Date|Production Access|Go-live Date|Next Renewal Date|Days Remaining".split(
    "|"
)
KEYS = "code name scope onboarded volume integration channel bd size industry contact phone service status team functional erp handler phase sandbox estimated production live renewal remaining".split()
DATES = {"estimated", "live", "renewal"}


def clean(v):
    return " ".join(str(v).replace('"', "").split()).lower()


def read_sheet(raw):
    with ZipFile(BytesIO(raw)) as z:
        if len(z.infolist()) > 500 or sum(f.file_size for f in z.infolist()) > 16000000:
            raise ValueError("Workbook too large")
    book = load_workbook(BytesIO(raw), read_only=True, keep_links=False)
    try:
        found = False
        for n, cells in enumerate(book.worksheets[0].iter_rows(max_col=25), 1):
            if n > 1010:
                raise ValueError("Limit workbook to 1000 records")
            if not found:
                found = [clean(c.value) for c in cells] == list(map(clean, HEADERS))
                continue
            row = {}
            for key, c in zip(KEYS[:-1], cells):
                v = c.value
                if v is None or not str(v).strip():
                    continue
                if c.data_type in ("f", "e"):
                    raise ValueError(f"Review formula or error at {c.coordinate}")
                if key in DATES and isinstance(v, (int, float)):
                    v = from_excel(v, book.epoch)
                if isinstance(v, datetime):
                    v = v.date()
                row[key] = str(v).strip()
            if row:
                yield n, row
        if not found:
            raise ValueError("Expected all 25 tracker headers in columns A–Y")
    finally:
        book.close()


def export_sheet(records, *, include_reports=False):
    book = Workbook()
    sheet = book.active
    sheet.append(HEADERS)
    sheet.freeze_panes = "C2"
    for record in records:
        sheet.append([record.get(k) for k in KEYS])
        for cell in sheet[sheet.max_row]:
            if cell.data_type == "f":
                cell.data_type = "s"
    if include_reports:
        sheet.title = "Projects"
        reports = {
            "Billing": "code name volume consumed service contract_start contract_end renewal remaining subscription invoice payment",
            "Onboarding": "code name phase scope onboarded sandbox production training live customer requirements erp_confirmed integration_confirmed testing acceptance training_na",
        }
        for title, columns in reports.items():
            tab = book.create_sheet(title)
            tab.freeze_panes = "C2"
            keys = columns.split()
            tab.append([key.replace("_", " ").title() for key in keys])
            for record in records:
                checks = record.get("checklist", {})
                values = {
                    **record,
                    **checks,
                    "erp_confirmed": checks.get("erp"),
                    "integration_confirmed": checks.get("integration"),
                }
                tab.append([values.get(k) for k in keys])
                for cell in tab[tab.max_row]:
                    if cell.data_type == "f":
                        cell.data_type = "s"
    out = BytesIO()
    book.save(out)
    return out.getvalue()
