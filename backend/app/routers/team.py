"""Personal queues and role-scoped workload."""

from app.core.config import settings
from fastapi import APIRouter
from sqlalchemy import text
from app.models.team import notifications
from app.routers.success import DB, Employee, role, rows

router = APIRouter(prefix="/api/v1/team")


def notify(db, recipient, message, link):
    db.execute(
        notifications.insert().values(recipient=recipient, message=message, link=link)
    )


def choose(db, department):
    # Serialize automatic decisions so the next transaction sees the last assignment.
    db.execute(text("SELECT pg_advisory_xact_lock(620012)"))
    people = rows(
        db,
        """
        SELECT u.id FROM users u JOIN roles r ON r.id=u.role_id
        LEFT JOIN work_items w ON w.assignee=u.id
        WHERE u.is_active AND r.name=:department
        GROUP BY u.id ORDER BY count(w.id) FILTER (WHERE w.status NOT IN ('Live','Resolved','Closed')),
        max(w.id) NULLS FIRST,u.id LIMIT 1""",
        department=department,
    )
    return people[0].id if people else None


def escalate(db):
    if settings.SINGLE_ADMIN:
        # The personal dashboard calculates overdue tickets directly.
        return 0
    overdue = rows(
        db,
        """
        UPDATE work_items SET escalated=true,sla_notified=true,updated_at=now()
        WHERE kind='support' AND deadline<now() AND NOT sla_notified
        AND status NOT IN ('Resolved','Closed') RETURNING id,account_id""",
    )
    for item in overdue:
        for manager in rows(
            db,
            """
            SELECT u.id FROM users u JOIN roles r ON r.id=u.role_id
            JOIN accounts a ON a.id=:account
            WHERE u.is_active AND (r.name IN ('Super Admin','Management') OR
            (r.name='Account Manager' AND a.owner_id=u.id))""",
            account=item.account_id,
        ):
            notify(
                db,
                manager.id,
                f"SLA overdue · Case #{item.id}",
                f"/support?item={item.id}",
            )
    return len(overdue)


@router.get("/inbox")
def inbox(db: DB, user: Employee):
    return rows(
        db,
        """SELECT id,message,link,created,seen FROM employee_notifications
        WHERE recipient=:uid ORDER BY seen,id DESC LIMIT 100""",
        uid=user.id,
    )


@router.post("/read/{key}")
def read(key: int, db: DB, user: Employee):
    db.execute(
        notifications.update()
        .where(notifications.c.recipient == user.id, notifications.c.id == key)
        .values(seen=True)
    )
    db.commit()
    return {"ok": True}


@router.get("/work")
def personal(db: DB, user: Employee):
    from app.routers.projects import visible
    from app.routers.work import ENGINEERS

    name = role(db, user)
    _, projects = visible(db, user)
    items = rows(
        db,
        """SELECT w.id,w.title,w.kind,w.status,w.deadline,w.project_code
        FROM work_items w JOIN accounts a ON a.id=w.account_id WHERE w.assignee=:uid
        AND w.status NOT IN ('Closed','Live') AND (:unrestricted OR a.owner_id=:uid)
        ORDER BY w.deadline NULLS LAST,w.id""",
        uid=user.id,
        unrestricted=name != "Account Manager",
    )
    if name == "Implementation Engineer":
        delegated = rows(
            db,
            """
            WITH latest AS (
              SELECT DISTINCT ON (w.id,e.kind,e.label) w.id, w.title, w.kind, w.status, w.deadline,
                w.project_code,e.responsible,e.result,e.kind category
              FROM work_items w JOIN work_events e ON w.id=e.item_id
              WHERE w.kind='onboarding' AND w.status!='Live' AND w.assignee IS DISTINCT FROM :uid
              ORDER BY w.id,e.kind,e.label,e.id DESC
            )
            SELECT DISTINCT id,title,kind,status,deadline,project_code FROM latest
            WHERE responsible=:uid AND result NOT IN ('Done','Pass')
              AND category IN ('Requirement','ERP','API','Test','Readiness')""",
            uid=user.id,
        )
        items.extend(delegated)
    workload = []
    if name in ("Super Admin", "Management"):
        workload = rows(
            db,
            """
            SELECT u.id,u.full_name,r.name department,count(w.id) active,
            count(w.id) FILTER (WHERE w.deadline<now()) overdue
            FROM users u JOIN roles r ON r.id=u.role_id
            LEFT JOIN work_items w ON w.assignee=u.id AND w.status NOT IN ('Resolved','Closed','Live')
            WHERE u.is_active AND r.name IN ('Implementation Engineer','Support Engineer')
            GROUP BY u.id,r.name ORDER BY r.name,active DESC,u.full_name""",
        )
    return dict(
        projects=[
            dict(code=p.code, name=p.payload["name"], phase=p.payload["phase"])
            for p in projects
            if p.payload.get("manager_id") == user.id
        ],
        items=[
            w
            for w in items
            if name
            in ("Super Admin", "Management", "Account Manager", ENGINEERS[w.kind])
        ],
        workload=workload,
    )
