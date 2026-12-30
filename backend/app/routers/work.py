from datetime import datetime, timedelta, timezone
from typing import Literal

from app.routers.team import choose, notify
from app.core.config import settings
from app.models.projects import projects
from app.models import Account, Role, User, WorkItem
from app.routers.success import DB, Employee, Input, require, role, rows

from fastapi import APIRouter, HTTPException, Response, UploadFile
from pydantic import AwareDatetime, BaseModel, ConfigDict, Field
from sqlalchemy import func, select
from sqlalchemy.orm import Session

router = APIRouter(prefix="/api/v1", tags=["Customer operations"])
Kind = Literal["onboarding", "support"]
STEPS = {
    "onboarding": ["Requirements", "Integration", "Testing", "Live"],
    "support": [
        "New",
        "Assigned",
        "In progress",
        "Awaiting customer",
        "Resolved",
        "Closed",
    ],
}
ENGINEERS = {"onboarding": "Implementation Engineer", "support": "Support Engineer"}


class Request(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    auto_assign: bool = False
    account_id: int = Field(gt=0)
    project_code: str | None = Field(None, max_length=80)
    title: str = Field(min_length=2, max_length=200)
    details: str = Field(max_length=5000, default="")
    priority: Literal["low", "normal", "high", "urgent"] = "normal"
    category: str = Field("General", min_length=1, max_length=100)
    assignee: int | None = Field(None, gt=0)
    deadline: AwareDatetime | None = None


class Progress(BaseModel):
    model_config = ConfigDict(extra="forbid")
    status: str
    note: str = Field("", max_length=3000)


def authorize(kind: Kind, user: User, db: Session):
    role = db.get(Role, user.role_id)
    if not role or role.name not in ("Super Admin", "Account Manager", ENGINEERS[kind]):
        raise HTTPException(403, "Insufficient permissions")


SLA = {"urgent": 2, "high": 8, "normal": 24, "low": 72}
CHECKS = {
    "Requirements": {
        "Requirement": [
            "Customer handover",
            "ERP systems",
            "API method and invoice format",
        ]
    },
    "Integration": {
        "ERP": ["Access", "Master data and VAT mapping", "Invoice mapping"],
        "API": [
            "Authentication configured",
            "Connectivity",
            "Invoice endpoint",
            "Webhook and error handling",
        ],
    },
    "Testing": {
        "Test": [
            "Valid invoice",
            "Invalid invoice",
            "Incorrect VAT",
            "Credit note",
            "Duplicate invoice",
            "Authentication",
            "Webhook delivery",
            "Error recovery",
        ],
        "Readiness": [
            "Production configuration",
            "Connectivity and final invoice",
            "Monitoring enabled",
        ],
    },
}
APPROVALS = ["QA review", "Customer acceptance", "Go-live authorization"]


def visible(db, user, kind):
    name = role(db, user)
    return name in ("Super Admin", "Management", "Account Manager", ENGINEERS[kind])


def get_item(db, user, kind, key, change=True):
    require(visible(db, user, kind))
    item = db.get(WorkItem, key, with_for_update=change)
    require(item and item.kind == kind, "Record not found", 404)
    if role(db, user) == "Account Manager":
        require(db.get(Account, item.account_id).owner_id == user.id)
    if change:
        authorize(kind, user, db)
        if role(db, user) == ENGINEERS[kind]:
            require(item.assignee in (None, user.id), "Assigned to another engineer")
    return item


def record(
    db,
    item,
    user,
    kind,
    label,
    result,
    note="",
    responsible=None,
    due=None,
    expected=None,
):
    item.updated_at = func.now()
    return rows(
        db,
        """INSERT INTO work_events(item_id,actor,kind,label,result,note,responsible,due_at,expected)
        VALUES(:i,:a,:k,:l,:r,:n,:responsible,:due,:expected) RETURNING id""",
        i=item.id,
        a=user.id,
        k=kind,
        l=label,
        r=result,
        n=note,
        responsible=responsible,
        due=due,
        expected=expected,
    )[0]["id"]


def timeline(db, key):
    return rows(
        db,
        """SELECT e.*,u.full_name,d.id document_id,d.filename FROM work_events e
        JOIN users u ON u.id=e.actor LEFT JOIN documents d ON d.event_id=e.id
        WHERE e.item_id=:i ORDER BY e.id""",
        i=key,
    )


def pending(stage, events):
    latest = {(e.kind, e.label): e for e in events}
    required = {
        (kind, name)
        for kind, labels in CHECKS.get(stage, {}).items()
        for name in labels
    }
    required.update(k for k in latest if k[0] in CHECKS.get(stage, {}))
    missing = [
        label
        for kind, label in sorted(required)
        if (kind, label) not in latest
        or latest[kind, label].result not in ("Done", "Pass")
    ]
    if stage == "Testing":
        last_change = max(
            (e.id for e in events if e.kind in ("Test", "Readiness", "Schedule")),
            default=0,
        )
        missing += [
            label
            for label in APPROVALS
            if ("Approval", label) not in latest
            or latest["Approval", label].id <= last_change
        ]
    return missing


def assign(db, item, target, user):
    owner = db.get(User, target)
    require(
        owner and owner.is_active and role(db, owner) == ENGINEERS[item.kind],
        "Select an active engineer in this department",
        422,
    )
    previous = db.get(User, item.assignee) if item.assignee else None
    if previous and previous.id == target:
        return
    item.assignee = target
    prior = f"{previous.full_name} #{previous.id}" if previous else "Unassigned"
    label = "Case" if item.kind == "support" else "Onboarding"
    record(
        db,
        item,
        user,
        "Assignment",
        "Engineer",
        str(target),
        f"{prior} → {owner.full_name} #{target}",
    )
    notify(
        db,
        target,
        f"{label} #{item.id} assigned by {user.full_name}",
        f"/{item.kind}?item={item.id}",
    )


@router.get("/work/{kind}")
def listing(kind: Kind, db: DB, user: Employee):
    require(visible(db, user, kind))
    items = rows(
        db,
        """SELECT w.*,a.company_name,a.status account_status,u.full_name engineer,
        coalesce(w.completed_at, now())>w.deadline overdue FROM work_items w
        JOIN accounts a ON a.id=w.account_id LEFT JOIN users u ON u.id=w.assignee
        WHERE w.kind=:kind AND (:unrestricted OR a.owner_id=:owner) ORDER BY w.updated_at DESC,w.id DESC""",
        kind=kind,
        unrestricted=role(db, user) != "Account Manager",
        owner=user.id,
    )
    staff = rows(
        db,
        """SELECT u.id,u.full_name FROM users u JOIN roles r ON r.id=u.role_id
        WHERE u.is_active AND r.name=:name ORDER BY u.full_name""",
        name=ENGINEERS[kind],
    )
    return dict(
        steps=STEPS[kind],
        items=[
            {**i, "status": "New" if i.status == "Open" else i.status} for i in items
        ],
        engineers=[] if settings.SINGLE_ADMIN else staff,
        checks=CHECKS,
        approvals=APPROVALS,
    )


@router.post("/work/{kind}", status_code=201)
def create(kind: Kind, data: Request, db: DB, user: Employee):
    authorize(kind, user, db)
    account = db.get(Account, data.account_id, with_for_update=True)
    require(
        account and account.status != "inactive", "Select a non-archived account", 409
    )
    if data.project_code:
        require(
            db.scalar(
                select(projects.c.code).filter_by(
                    code=data.project_code, account_id=account.id
                )
            ),
            "Select a project belonging to this account",
            422,
        )
    if role(db, user) == "Account Manager":
        require(account.owner_id == user.id)
    if kind == "onboarding":
        require(
            account.status == "prospect", "Only prospects can start onboarding", 409
        )
        account.status = "onboarding"
    if settings.SINGLE_ADMIN:
        require(
            not data.assignee and not data.auto_assign, "Ownership is automatic", 422
        )
    if data.auto_assign:
        require(not data.assignee, "Choose automatic or manual assignment", 422)
        data.assignee = choose(db, ENGINEERS[kind])
        require(data.assignee, "No active engineer available for this department", 409)
    item = WorkItem(
        **data.model_dump(exclude={"auto_assign", "assignee"}),
        kind=kind,
        created_by=user.id,
        status=STEPS[kind][0],
    )
    if settings.SINGLE_ADMIN:
        item.assignee = user.id
    if kind == "support":
        item.deadline = datetime.now(timezone.utc) + timedelta(hours=SLA[item.priority])
    db.add(item)
    db.flush()
    record(db, item, user, "Status", "Created", item.status)
    if data.assignee:
        assign(db, item, data.assignee, user)
    db.commit()
    return {"id": item.id, "status": item.status}


@router.get("/work/{kind}/{key}")
def detail(kind: Kind, key: int, db: DB, user: Employee):
    item = get_item(db, user, kind, key, False)
    events = timeline(db, key)
    return dict(events=events, pending=pending(item.status, events))


class Event(Input):
    expected: str | None = Field(None, max_length=1000)
    kind: Literal[
        "Comment",
        "Assignment",
        "Requirement",
        "ERP",
        "API",
        "Test",
        "Readiness",
        "Approval",
        "Schedule",
        "Escalation",
        "Monitoring",
    ]
    label: str = Field("Update", min_length=1, max_length=200)
    result: str = Field("Recorded", min_length=1, max_length=80)
    note: str = Field("", max_length=3000)
    assignee: int | None = Field(None, gt=0)
    deadline: AwareDatetime | None = None


@router.post("/work/{kind}/{key}/events")
def update(kind: Kind, key: int, data: Event, db: DB, user: Employee):
    action = data.kind
    if settings.SINGLE_ADMIN:
        require(
            action != "Assignment" and not data.assignee, "Ownership is automatic", 422
        )
    item = get_item(db, user, kind, key, False)
    if (
        action in CHECKS.get(item.status, {})
        and role(db, user) == ENGINEERS[kind]
        and item.assignee != user.id
    ):
        db.refresh(item, with_for_update=True)
        previous = next(
            (
                e
                for e in reversed(timeline(db, key))
                if e.kind == action and e.label == data.label
            ),
            None,
        )
        require(
            previous and previous.responsible == user.id,
            "Task assigned to another engineer",
        )
        data.assignee = user.id
    else:
        db.refresh(item, with_for_update=True)
        item = get_item(db, user, kind, key)
    require(
        item.status not in ("Resolved", "Live", "Closed")
        or action in ("Comment", "Monitoring"),
        "Work already complete",
        409,
    )
    if action == "Assignment":
        require(data.assignee, "Engineer required", 422)
        assign(db, item, data.assignee, user)
    else:
        if action == "Comment":
            require(data.note, "Comment required", 422)
        elif action == "Escalation":
            require(
                kind == "support" and data.note, "Provide an escalation reason", 422
            )
            item.escalated = True
        elif action == "Monitoring":
            require(
                item.status == "Live" and data.note,
                "Record results after activation",
                409,
            )
        elif action == "Schedule":
            require(
                kind == "onboarding" and data.deadline, "Activation time required", 422
            )
            item.deadline = data.deadline
            data.note = data.deadline.isoformat()
        elif action == "Approval":
            require(role(db, user) in ("Super Admin", "Account Manager"))
            todo = pending(item.status, timeline(db, key))
            require(
                item.status == "Testing"
                and item.deadline
                and todo
                and todo[0] == data.label
                and data.label in APPROVALS
                and data.note
                and all(label in APPROVALS for label in todo),
                "Complete tests, schedule activation and record approvals in order",
                409,
            )
            data.result = "Approved"
        else:
            require(data.label not in APPROVALS, "Reserved approval name", 422)
            require(action in CHECKS.get(item.status, {}), "Wrong project stage", 409)
            choices = (
                ("Pass", "Fail") if action == "Test" else ("Started", "Blocked", "Done")
            )
            require(
                data.result in choices and data.note,
                "Provide outcome and supporting details",
                422,
            )
        responsible = None
        if action in CHECKS.get(item.status, {}):
            responsible = (
                user.id if settings.SINGLE_ADMIN else data.assignee or item.assignee
            )
            engineer = db.get(User, responsible) if responsible else None
            require(
                engineer
                and engineer.is_active
                and (settings.SINGLE_ADMIN or role(db, engineer) == ENGINEERS[kind]),
                "Assign an active implementation engineer",
                422,
            )
            prior = next(
                (
                    e.responsible
                    for e in reversed(timeline(db, key))
                    if e.kind == action and e.label == data.label
                ),
                None,
            )
            if (
                not settings.SINGLE_ADMIN
                and responsible != prior
                and responsible != item.assignee
            ):
                notify(
                    db,
                    responsible,
                    f"Onboarding task #{key} · {data.label} assigned by {user.full_name}",
                    f"/onboarding?item={key}",
                )
            if action == "Test":
                require(data.expected, "Record the expected outcome", 422)
        record(
            db,
            item,
            user,
            action,
            data.label,
            data.result,
            data.note,
            responsible,
            data.deadline,
            data.expected,
        )
    db.commit()
    return {"status": item.status}


@router.post("/work/{kind}/{key}/evidence/{event_id}")
def upload(
    kind: Kind, key: int, event_id: int, file: UploadFile, db: DB, user: Employee
):
    get_item(db, user, kind, key)
    content = file.file.read(2_097_153)
    require(0 < len(content) <= 2_097_152, "Evidence limit is 2 MiB", 413)
    name = (file.filename or "evidence")[:180]
    result = rows(
        db,
        """INSERT INTO documents(event_id,filename,content)
        SELECT id,:name,:data FROM work_events WHERE item_id=:i AND id=:e AND NOT EXISTS
        (SELECT 1 FROM documents WHERE event_id=:e) RETURNING id""",
        name=name,
        data=content,
        i=key,
        e=event_id,
    )
    require(result, "Unknown event or evidence already attached", 409)
    db.commit()
    return result[0]


@router.get("/work/{kind}/{key}/evidence/{document}")
def download(kind: Kind, key: int, document: int, db: DB, user: Employee):
    get_item(db, user, kind, key, False)
    files = rows(
        db,
        """SELECT content FROM documents d JOIN work_events e ON e.id=d.event_id
        WHERE e.item_id=:i AND d.id=:d""",
        i=key,
        d=document,
    )
    require(files, "Evidence not found", 404)
    return Response(
        bytes(files[0].content),
        media_type="application/octet-stream",
        headers={
            "Content-Disposition": "attachment",
            "X-Content-Type-Options": "nosniff",
        },
    )


@router.patch("/work/{kind}/{key}")
def advance(kind: Kind, key: int, data: Progress, db: DB, user: Employee):
    item = get_item(db, user, kind, key)
    if settings.SINGLE_ADMIN:
        if kind == "support":
            transitions = {
                "New": ["In progress", "Resolved"],
                "Open": ["In progress", "Resolved"],
                "Assigned": ["In progress", "Resolved"],
                "In progress": ["Awaiting customer", "Resolved"],
                "Awaiting customer": ["In progress", "Resolved"],
                "Resolved": ["Closed", "In progress"],
                "Closed": ["In progress"],
            }
            require(
                data.status in transitions.get(item.status, []),
                "Refresh the ticket before updating",
                409,
            )
            if data.status == "Resolved":
                require(data.note.strip(), "Resolution notes required", 422)
            if item.status in ("Resolved", "Closed") and data.status == "In progress":
                item.completed_at = None
                item.escalated = False
                item.sla_notified = False
                item.deadline = datetime.now(timezone.utc) + timedelta(
                    hours=SLA[item.priority]
                )
            if data.status in ("Resolved", "Closed") and not item.completed_at:
                item.completed_at = datetime.now(timezone.utc)
        else:
            require(
                item.status in STEPS[kind]
                and data.status in STEPS[kind]
                and STEPS[kind].index(data.status)
                == STEPS[kind].index(item.status) + 1,
                "Invalid stage",
                409,
            )
            require(
                not item.project_code,
                "Use the project checklist to advance linked work",
                409,
            )
            if data.status == "Live":
                require(
                    data.note.strip(),
                    "Record customer acceptance and activation confirmation",
                    422,
                )
                account = db.get(Account, item.account_id, with_for_update=True)
                require(account.status != "inactive", "Customer is archived", 409)
                account.status = "active"
                item.completed_at = datetime.now(timezone.utc)
        item.status = data.status
        record(db, item, user, "Status", "Stage", item.status, data.note)
        db.commit()
        return {"id": item.id, "status": item.status}
    steps = STEPS[kind]
    current = "New" if item.status == "Open" else item.status
    require(
        data.status in steps
        and current in steps
        and (
            steps.index(data.status) == steps.index(current) + 1
            or (
                kind == "support"
                and current == "In progress"
                and data.status == "Resolved"
            )
        ),
        "Invalid or outdated status change",
        409,
    )
    if kind == "onboarding" or data.status == "Assigned":
        department = ENGINEERS[kind]
        engineer = db.get(User, item.assignee) if item.assignee else None
        require(
            engineer,
            f"Open Details & history and assign a {department} to this record.",
            409,
        )
        require(
            engineer.is_active,
            f"Assigned employee is disabled. Select an active {department}.",
            409,
        )
        require(
            role(db, engineer) == department,
            f"Assigned employee no longer has the {department} role. Reassign this record.",
            409,
        )
    if kind == "onboarding":
        account = db.get(Account, item.account_id, with_for_update=True)
        require(
            account.status == "onboarding",
            f"Customer status is {account.status}. Review the account before continuing onboarding.",
            409,
        )
        todo = pending(item.status, timeline(db, key))
        require(not todo, "Outstanding: " + ", ".join(todo), 409)
        if data.status == "Live":
            require(
                item.deadline and item.deadline <= datetime.now(timezone.utc),
                "Activation must be scheduled and due",
                409,
            )
            account.status = "active"
    elif data.status == "Resolved":
        require(data.note.strip(), "Resolution notes required", 422)
    if data.status == steps[-1]:
        item.completed_at = datetime.now(timezone.utc)
    item.status = data.status
    record(db, item, user, "Status", "Stage", data.status, data.note)
    db.commit()
    return {"id": item.id, "status": item.status}
