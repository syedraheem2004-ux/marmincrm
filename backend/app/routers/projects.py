"""Internal tracking only. No credentials or provider calls."""

from urllib.parse import quote
from app.core.config import settings
from app.routers.team import notify
from collections import Counter
from datetime import date, datetime, timezone
from typing import Literal
from fastapi import APIRouter, HTTPException, UploadFile, Response, Body
from pydantic import EmailStr, Field, ValidationError, model_validator
from sqlalchemy import select, text
from sqlalchemy.exc import IntegrityError

from app.models import User, WorkItem
from app.models.lifecycle import contacts
from app.routers.success import Contact, contact, owns
from app.models.projects import projects as table
from app.routers.operations import directory
from app.routers.success import DB, Employee, Input, require, role
from app.services.operations import AREAS, ADMIN, scope
from app.services.project_sheet import HEADERS, KEYS, read_sheet, export_sheet

router = APIRouter(prefix="/api/v1/projects", tags=["Projects"])
STEPS = [
    "Created",
    "Requirements",
    "Gap Analysis",
    "Sandbox",
    "Integration",
    "UAT",
    "Production readiness",
    "Go-live",
    "Completed",
]
TAX = ["Registered", "Awaiting taxpayer", "ASP selected", "LINKED", "COMPLETED"]
BILL = {"onboarded", "scope", "volume", "service", "renewal"}
PRIVATE = {"entities", "org_id"}
CORE = {ADMIN, "Account Manager", "Implementation Engineer", "Sales Manager"}


class Entity(Input):
    name: str = Field(min_length=1, max_length=160)
    tin: str = Field(pattern=r"^[0-9]{10}$")
    trn: str | None = Field(None, pattern=r"^[0-9]{15}$")
    emirate: str = Field(min_length=1, max_length=60)
    registered_email: EmailStr
    tax_email: EmailStr | None = None
    peppol: str = Field(default="", max_length=100)
    bp_id: str = Field(default="", max_length=100)
    state: Literal[
        "Registered", "Awaiting taxpayer", "ASP selected", "LINKED", "COMPLETED"
    ] = "Registered"

    @model_validator(mode="after")
    def numbers(self):
        if self.trn and not self.trn.startswith(self.tin):
            raise ValueError("VAT TRN must start with the TIN")
        return self


class Checklist(Input):
    customer: bool = False
    requirements: bool = False
    erp: Literal["Pending", "Done", "N/A"] = "Pending"
    integration: Literal["Pending", "Done", "N/A"] = "Pending"
    testing: bool = False
    acceptance: bool = False
    training_na: bool = False


class Project(Input):
    model_config = {"str_max_length": 500}
    code: str = Field(pattern=r"^[A-Za-z0-9_.-]{1,80}$")
    name: str = Field(min_length=1)
    scope: int = Field(ge=0, default=0)
    onboarded: int = Field(ge=0, default=0)
    volume: int | None = Field(None, ge=0)
    integration: str = ""
    channel: str = ""
    bd: str = ""
    size: str = ""
    industry: str = ""
    contact: str = ""
    phone: str = ""
    service: str = ""
    status: str = "On Track"
    team: str = ""
    functional: str = ""
    erp: str = ""
    handler: str = ""
    phase: str = "Created"
    sandbox: Literal["Yes", "No", ""] = ""
    estimated: date | None = None
    production: Literal["Yes", "No", ""] = ""
    live: date | None = None
    renewal: date | None = None
    project_type: str = ""
    checklist: Checklist = Field(default_factory=Checklist)
    contract_start: date | None = None
    contract_end: date | None = None
    consumed: int | None = Field(None, ge=0)
    invoice: str = ""
    payment: Literal["", "Pending", "Paid", "Overdue"] = ""
    subscription: Literal["", "Active", "Pending", "Paused", "Expired", "Cancelled"] = (
        ""
    )
    manager_id: int | None = Field(None, gt=0)
    org_id: str = ""
    training: bool = False
    unmatched: int = Field(0, ge=0)
    entities: list[Entity] = Field(default_factory=list, max_length=1000)

    @model_validator(mode="after")
    def counts(self):
        if (
            self.contract_start
            and self.contract_end
            and self.contract_start > self.contract_end
        ):
            raise ValueError("Contract end must follow its start")
        if len({e.tin for e in self.entities}) != len(self.entities):
            raise ValueError("Duplicate entity TIN")
        if self.entities:
            actual = sum(e.state == "COMPLETED" for e in self.entities)
            if (
                self.onboarded != actual + self.unmatched
                or len(self.entities) + self.unmatched > self.scope
            ):
                raise ValueError("Reconcile imported count with completed entities")
        if max(len(self.entities), self.onboarded) > self.scope:
            raise ValueError(
                f"Entity count exceeds contracted scope. "
                f"{self.onboarded} onboarded, {self.scope} in scope."
            )
        return self


def validate(values):
    try:
        return Project.model_validate(values).model_dump(mode="json")
    except ValidationError as exc:
        raise HTTPException(
            422,
            ". ".join(
                (" · ".join(map(str, e["loc"])) + " — " if e["loc"] else "")
                + e["msg"].removeprefix("Value error, ")
                for e in exc.errors()
            ),
        )


def permissions(name):
    read = set(Project.model_fields)
    write = (
        {"name", "project_type", "phase", "status", "team", "estimated"}
        if name in CORE
        else set()
    )
    if name in (ADMIN, "Account Manager"):
        write.add("manager_id")
    if name in CORE:
        write |= set(KEYS[5:18]) - BILL
    for area, fields in [
        ("tax", PRIVATE),
        ("billing", BILL),
        ("training", {"training"}),
        ("production", {"sandbox", "production", "live"}),
    ]:
        if name == ADMIN or name in AREAS[area]:
            write |= fields
        elif area == "tax" or area == "billing" and name != "Management":
            read -= fields - {"scope", "onboarded"}
    if name not in CORE and name != "Management":
        read -= {"contact", "phone"}
    extra = {
        "checklist",
        "contract_start",
        "contract_end",
        "consumed",
        "invoice",
        "payment",
        "subscription",
    }
    if settings.SINGLE_ADMIN:
        write.discard("manager_id")
        write |= extra
    elif name != ADMIN:
        read -= extra
    return read, write


def visible(db, user):
    customers = directory(db, user)["accounts"]
    records = db.execute(
        select(table)
        .where(table.c.account_id.in_([a.id for a in customers]))
        .order_by(table.c.code)
    ).all()
    return customers, records


def present(record, read):
    values = record.payload
    result = {k: v for k, v in values.items() if k in read}
    if not result.get("entities"):
        result["unmatched"] = values.get("onboarded", 0)
    if result.get("renewal"):
        result["remaining"] = (
            date.fromisoformat(result["renewal"]) - date.today()
        ).days
    return dict(
        **result,
        account_id=record.account_id,
        version=record.version,
        history=values["history"],
        tasks=values.get("tasks", []),
    )


def uae_account(country: str | None) -> bool:
    normalized = " ".join((country or "").lower().replace(".", "").split())
    return normalized in {"ae", "uae", "u a e", "united arab emirates", "united arab emirates (uae)", "الإمارات العربية المتحدة"}


@router.get("")
def listing(db: DB, user: Employee):
    customers, records = visible(db, user)
    name = role(db, user)
    read, write = permissions(name)
    employees = (
        db.execute(
            select(User.id, User.full_name)
            .where(User.is_active)
            .order_by(User.full_name)
        )
        .mappings()
        .all()
        if "manager_id" in write
        else []
    )
    return dict(
        employees=employees,
        me=user.id,
        accounts=[dict(a, uae=uae_account(a["country"])) for a in customers],
        records=[present(r, read) for r in records],
        fields=dict(zip(KEYS, HEADERS)),
        editable=sorted(write),
        manage=name in (ADMIN, "Account Manager"),
        phases=STEPS,
        states=TAX,
    )


def check_release(p):
    steps = p["checklist"]
    require(
        p["production"] == "Yes"
        and p["sandbox"] == "Yes"
        and p["live"]
        and date.fromisoformat(p["live"]) <= date.today()
        and p["scope"] > 0
        and p["onboarded"] == p["scope"]
        and (p["training"] or steps["training_na"])
        and all(steps[k] for k in ("customer", "requirements", "testing", "acceptance"))
        and all(steps[k] != "Pending" for k in ("integration", "erp")),
        "Go-live requires verified milestones. Complete the project onboarding checklist, entity count, access and date first.",
        422,
    )


class Change(Input):
    code: str
    account_id: int
    version: int = 0
    fields: dict = Field(default_factory=dict)
    note: str = Field(default="", max_length=300)
    task: str = Field(default="", max_length=200)
    done: int | None = Field(None, ge=0)


@router.post("")
def save(
    db: DB, user: Employee, changes: list[Change] = Body(min_length=1, max_length=1000)
):
    name = role(db, user)
    _, write = permissions(name)
    require(write)
    require(len({c.code for c in changes}) == len(changes), "Duplicate project", 422)
    try:
        if any("org_id" in c.fields for c in changes):
            db.execute(text("SELECT pg_advisory_xact_lock(610035)"))
        for change in sorted(changes, key=lambda c: (c.account_id, c.code)):
            account = scope(db, user, change.account_id, "reports", False)
            old = db.execute(
                select(table).filter_by(code=change.code).with_for_update()
            ).first()
            require(
                (old.version if old else 0) == change.version
                and (not old or old.account_id == account.id),
                "Project ID taken or stale. Refresh and retry.",
                409,
            )
            require(old or name in (ADMIN, "Account Manager"))
            require(set(change.fields) <= write)
            before = old.payload.copy() if old else {}
            history = before.pop("history", [])
            tasks = before.pop("tasks", [])
            fields = change.fields.copy()
            if "entities" in fields:
                require(
                    uae_account(account.country),
                    "EmaraTax requires a UAE customer. Check Country in Customers, then reload the project.",
                    422,
                )
                require(
                    isinstance(fields["entities"], list)
                    and all(isinstance(e, dict) for e in fields["entities"]),
                    "Invalid entities",
                    422,
                )
                require(
                    len(fields["entities"]) >= len(before.get("entities", [])),
                    "Existing entities must be retained",
                    422,
                )
                count = sum(e.get("state") == "COMPLETED" for e in fields["entities"])
                # Reconcile previously reported totals as named records arrive.
                previous = sum(
                    e["state"] == "COMPLETED" for e in before.get("entities", [])
                )
                unmatched = max(0, before.get("onboarded", 0) - max(count, previous))
                fields["unmatched"] = unmatched
                fields["onboarded"] = count + unmatched
            if settings.SINGLE_ADMIN and not old:
                fields["manager_id"] = user.id
            if (
                settings.SINGLE_ADMIN
                and fields.get("training")
                and fields.get("checklist", before.get("checklist", {})).get(
                    "training_na"
                )
            ):
                fields["checklist"] = {
                    **fields.get("checklist", before.get("checklist", {})),
                    "training_na": False,
                }
            payload = validate({**before, **fields, "code": change.code})
            if "manager_id" in fields and payload["manager_id"]:
                person = db.get(User, payload["manager_id"])
                require(person and person.is_active, "Choose an active employee", 422)
            if "org_id" in fields:
                org = payload["org_id"]
                require(
                    not before.get("org_id") or org == before["org_id"],
                    "Existing organization IDs cannot be reassigned",
                    409,
                )
                if org:
                    registered = table.c.payload["org_id"].astext
                    conflict = db.scalar(
                        select(table.c.code)
                        .where(
                            ((registered == org) & (table.c.account_id != account.id))
                            | (
                                (registered != "")
                                & (registered != org)
                                & (table.c.account_id == account.id)
                            )
                        )
                        .limit(1)
                    )
                    require(
                        not conflict,
                        "Organization ID conflicts with account mapping",
                        409,
                    )
            if (
                settings.SINGLE_ADMIN
                and payload["phase"].lower() in ("go-live", "completed", "live")
                and fields.keys()
                & {
                    "phase",
                    "scope",
                    "onboarded",
                    "live",
                    "production",
                    "sandbox",
                    "training",
                    "checklist",
                    "entities",
                }
            ):
                check_release(payload)
            if (
                not settings.SINGLE_ADMIN
                and payload["phase"].lower() in ("go-live", "completed", "live")
                and (
                    {
                        "phase",
                        "live",
                        "training",
                        "production",
                        "onboarded",
                        "scope",
                        "checklist",
                    }
                    & fields.keys()
                )
            ):
                require(
                    payload["production"] == "Yes"
                    and payload["live"]
                    and date.fromisoformat(payload["live"]) <= date.today()
                    and (
                        payload["training"]
                        or (
                            settings.SINGLE_ADMIN
                            and payload["checklist"]["training_na"]
                        )
                    )
                    and payload["onboarded"] == payload["scope"]
                    and payload["scope"] > 0,
                    "Confirm training, entity completion, production access and go-live date first",
                    422,
                )
            if settings.SINGLE_ADMIN and "phase" in fields:
                from app.routers.work import record

                phase = {
                    "go-live": "Go-live",
                    "completed": "Completed",
                    "live": "Live",
                }.get(payload["phase"].lower(), payload["phase"])
                stage = {
                    "Requirements": "Requirements",
                    "Gap Analysis": "Requirements",
                    "Sandbox": "Integration",
                    "Integration": "Integration",
                    "UAT": "Testing",
                    "Production readiness": "Testing",
                    "Go-live": "Live",
                    "Completed": "Live",
                    "Live": "Live",
                }.get(phase)
                if stage == "Live":
                    require(account.status != "inactive", "Customer is archived", 409)
                    steps = payload["checklist"]
                    require(
                        all(
                            steps[k]
                            for k in (
                                "customer",
                                "requirements",
                                "testing",
                                "acceptance",
                            )
                        )
                        and all(steps[k] != "Pending" for k in ("integration", "erp"))
                        and payload["sandbox"] == "Yes",
                        "Finish the onboarding checklist and record customer acceptance before go-live",
                        422,
                    )
                    account.status = "active"
                elif stage and account.status == "prospect":
                    account.status = "onboarding"
                if stage:
                    for work in db.scalars(
                        select(WorkItem)
                        .filter_by(project_code=change.code, kind="onboarding")
                        .where(WorkItem.status != "Live")
                        .with_for_update()
                    ):
                        if work.status != stage:
                            work.status = stage
                            if stage == "Live":
                                work.completed_at = datetime.now(timezone.utc)
                            record(
                                db, work, user, "Status", "Project phase", stage, phase
                            )
            if change.task:
                tasks.append(dict(title=change.task, done=False))
            if change.done is not None:
                require(change.done < len(tasks), "Unknown task", 422)
                tasks[change.done]["done"] = True
            assignment = ""
            if not settings.SINGLE_ADMIN and before.get("manager_id") != payload.get(
                "manager_id"
            ):
                prior = (
                    db.get(User, before["manager_id"])
                    if before.get("manager_id")
                    else None
                )
                target = (
                    db.get(User, payload["manager_id"])
                    if payload.get("manager_id")
                    else None
                )
                source = f"{prior.full_name} #{prior.id}" if prior else "Unassigned"
                dest = f"{target.full_name} #{target.id}" if target else "Unassigned"
                assignment = f"Project manager · {source} → {dest}"
                if target:
                    notify(
                        db,
                        target.id,
                        f"Project {change.code} assigned by {user.full_name}",
                        "/projects?id=" + quote(change.code, safe=""),
                    )
            history.insert(
                0,
                dict(
                    at=datetime.now(timezone.utc).isoformat(),
                    by=user.full_name,
                    action=assignment
                    or (
                        ", ".join(k for k in fields if before.get(k) != payload[k])
                        if old
                        else "Created"
                    ),
                    note=(
                        f"Renewal {before.get('renewal') or '—'} → {payload.get('renewal') or '—'} "
                        if "renewal" in fields
                        else ""
                    )
                    + (
                        change.note
                        or change.task
                        or ("Task completed" if change.done is not None else "")
                    ),
                ),
            )
            payload.update(history=history, tasks=tasks)
            values = dict(payload=payload, version=change.version + 1)
            if old:
                db.execute(table.update().filter_by(code=change.code).values(**values))
            else:
                db.execute(
                    table.insert().values(
                        code=change.code, account_id=account.id, **values
                    )
                )
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(409, "Project conflict")
    return {"saved": len(changes)}


@router.get("/accounts/{key}")
def profile(key: int, db: DB, user: Employee):
    account = scope(db, user, key, "reports", False)
    name = role(db, user)
    editor = owns(db, user, account)
    person = db.get(User, account.owner_id) if account.owner_id else None
    work = select(
        WorkItem.id,
        WorkItem.title,
        WorkItem.status,
        WorkItem.kind,
        WorkItem.project_code,
    ).filter_by(account_id=key)
    if name not in (ADMIN, "Management", "Account Manager"):
        work = work.where(
            WorkItem.kind
            == {
                "Support Engineer": "support",
                "Implementation Engineer": "onboarding",
            }.get(name, "")
        )
    return dict(
        owner=person.full_name if person else "Unassigned",
        industry=account.industry,
        erp=account.erp_system,
        work=db.execute(work).mappings().all(),
        editor=editor,
        contacts=db.execute(select(contacts).filter_by(account_id=key)).mappings().all()
        if editor or name == "Management"
        else [],
    )


@router.post("/accounts/{key}/contacts")
def add_contact(key: int, data: Contact, db: DB, user: Employee):
    return contact(key, data, db, user)


@router.post("/preview")
def preview(db: DB, user: Employee, file: UploadFile, account_id: int | None = None):
    require(role(db, user) in (ADMIN, "Account Manager"))
    if account_id is None:
        require(
            settings.SINGLE_ADMIN and role(db, user) == ADMIN, "Choose a customer", 422
        )
    else:
        scope(db, user, account_id, "reports", False)
    raw = file.file.read(4000001)
    require(len(raw) <= 4000000, "File exceeds 4 MB", 413)
    try:
        rows = list(read_sheet(raw))
    except Exception as exc:
        raise HTTPException(
            422, str(exc) if isinstance(exc, ValueError) else "Invalid XLSX"
        )
    require(0 < len(rows) <= 1000, "Expected 1–1000 records", 422)
    counts = Counter(row.get("code") for _, row in rows)
    current = {
        r.code: r
        for r in db.execute(select(table).where(table.c.code.in_(counts.keys())))
    }
    result = []
    for n, row in rows:
        code = row.get("code")
        old = current.get(code)
        try:
            require(code and counts[code] == 1, "Missing or duplicate project ID", 422)
            require(
                not old or account_id is None or old.account_id == account_id,
                "ID belongs to another account",
                409,
            )
            prior = (
                {k: v for k, v in old.payload.items() if k in Project.model_fields}
                if old
                else {}
            )
            if old and account_id is None:
                scope(db, user, old.account_id, "reports", False)
            values = validate({**prior, **row})
            patch = {
                k: values[k]
                for k in row
                if k != "code" and (not old or prior.get(k) != values[k])
            }
            if (
                settings.SINGLE_ADMIN
                and values["phase"].lower() in ("go-live", "completed", "live")
                and patch.keys()
                & {"phase", "scope", "onboarded", "live", "production", "sandbox"}
            ):
                check_release(values)
            warnings = []
            if values["live"] and values["phase"].lower() not in (
                "go-live",
                "live",
                "completed",
            ):
                warnings.append(
                    "Go-live date supplied before completion. Review columns S and W. The recorded phase takes priority."
                )
            if "remaining" not in row and not values["renewal"]:
                warnings.append("No renewal date. Days remaining will be blank.")
            result.append(
                dict(
                    row=n,
                    warnings=warnings,
                    name=values["name"],
                    change=dict(
                        account_id=old.account_id if old else account_id,
                        code=code,
                        version=old.version if old else 0,
                        fields=patch,
                        note="Workbook import",
                    ),
                )
            )
        except HTTPException as exc:
            detail = exc.detail
            if "exceeds contracted scope" in detail:
                detail += (
                    f" Check C{n} (scope) and D{n} (onboarded), then preview again."
                )
            result.append(dict(row=n, error=detail))
    return result


@router.get("/export")
def export(db: DB, user: Employee):
    require(role(db, user) in (ADMIN, "Account Manager"))
    _, records = visible(db, user)
    read, _ = permissions(role(db, user))
    return Response(
        export_sheet(
            [present(r, read) for r in records], include_reports=settings.SINGLE_ADMIN
        ),
        media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    )
