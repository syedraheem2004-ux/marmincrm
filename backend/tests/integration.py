"""Run from backend with PostgreSQL binaries on PATH. Uses only disposable data."""

import json
import os
import secrets
import socket
import subprocess
import sys
import tempfile
import time
from pathlib import Path
from urllib.error import HTTPError
from urllib.request import Request, urlopen


def port():
    with socket.socket() as sock:
        sock.bind(("127.0.0.1", 0))
        return sock.getsockname()[1]


def run(*args, **kwargs):
    subprocess.run(args, check=True, **kwargs)


def check(base, password):
    def call(path, data=None, method=None, expected=200, token=None, learner=None):
        headers = {
            "Content-Type": "application/json",
            "Origin": "http://localhost:5173",
        }
        if learner:
            headers["X-Learner"] = learner
        if token:
            headers["Authorization"] = "Bearer " + token
        req = Request(
            base + path,
            json.dumps(data).encode() if data is not None else None,
            headers,
            method=method,
        )
        try:
            response = urlopen(req, timeout=10)
        except HTTPError as error:
            response = error
        with response:
            body = response.read()
            if response.status != expected:
                raise AssertionError((path, response.status, body[:400]))
            assert response.headers["Access-Control-Allow-Origin"] == headers["Origin"]
            if path.startswith("/ops/"):
                assert response.headers["Cache-Control"] == "no-store"
            return json.loads(body)

    call("/health/database")
    base += "/api/v1"
    call("/work/support", expected=401)

    def login(name):
        return call(
            "/auth/login", {"email": name + "@example.com", "password": password}
        )["access_token"]

    admin = login("admin")
    if "--solo" not in sys.argv:
        agent = login("agent")

    def api(path, *args, **kwargs):
        return call(path, *args, token=admin, **kwargs)

    api("/auth/me")
    call(
        "/auth/login", {"email": "admin@example.com", "password": "wrong"}, expected=401
    )
    call("/accounts", token="invalid", expected=401)
    if "--solo" not in sys.argv:
        call("/automation/run", {}, token=agent, expected=403)
    assert api("/automation/run", {})["delivered"] == 0
    api("/leads", expected=404)
    api("/opportunities", expected=404)
    api("/projects")
    account = api(
        "/accounts", {"company_name": "Test Systems", "country": "UAE"}, expected=201
    )
    key = account["id"]
    entity = dict(
        name="Entity one",
        tin="0123456789",
        trn="012345678900001",
        emirate="Dubai",
        registered_email="test@example.com",
        state="COMPLETED",
    )
    change = dict(
        account_id=key,
        code="P001",
        fields=dict(
            name="Gulf Services",
            scope=2,
            entities=[entity],
            renewal="2030-01-01",
            volume=240000,
        ),
    )
    if "--solo" in sys.argv:
        call(
            "/auth/login",
            {"email": "agent@example.com", "password": password},
            expected=401,
        )
        assert api("/auth/me")["single_admin"]
        api("/employees", expected=403)
        api("/projects", [change])
        linked = api(
            "/work/onboarding",
            dict(account_id=key, title="Existing implementation", project_code="P001"),
            expected=201,
        )
        update = dict(code="P001", account_id=key, version=1)
        api("/projects", [dict(update, fields=dict(phase="Go-live"))], expected=422)
        api("/projects", [dict(update, fields=dict(phase="Requirements", consumed=20))])
        p = api("/projects")["records"][0]
        assert p["consumed"] == 20 and p["entities"][0]["tin"] == entity["tin"]
        second = dict(entity, name="Second", tin="0123456788", trn="012345678800001")
        ready = dict(
            customer=True,
            requirements=True,
            testing=True,
            acceptance=True,
            erp="Done",
            integration="N/A",
            training_na=True,
        )
        api(
            "/projects",
            [
                dict(
                    update,
                    version=2,
                    fields=dict(
                        phase="Go-live",
                        entities=[entity, second],
                        sandbox="Yes",
                        production="Yes",
                        live="2025-01-01",
                        checklist=ready,
                    ),
                )
            ],
        )
        assert any(
            w["id"] == linked["id"] and w["status"] == "Live"
            for w in api("/work/onboarding")["items"]
        )
        assert api("/projects")["records"][0]["onboarded"] == 2
        api(
            "/projects",
            [
                dict(
                    update,
                    version=3,
                    fields=dict(contract_start="2027-01-01", contract_end="2025-01-01"),
                )
            ],
            expected=422,
        )
        task = dict(
            account_id=key, title="Check", due="2030-01-01", repeat=2, project="P001"
        )
        tid = api("/personal/tasks", task)["id"]
        path = f"/personal/tasks/{tid}"
        api(path, dict(version=1, task=dict(task, waiting=True)), method="PATCH")
        api(path, dict(version=1, done=True), method="PATCH", expected=409)
        api(path, dict(version=2, done=True), method="PATCH")
        assert any(t["due"] == "2030-01-03" for t in api("/personal/tasks"))
        api("/personal/history")
        from io import BytesIO
        from openpyxl import load_workbook

        req = Request(
            base + "/projects/export", headers={"Authorization": "Bearer " + admin}
        )
        with urlopen(req) as response:
            report = load_workbook(BytesIO(response.read()))
            assert report.sheetnames == ["Projects", "Billing", "Onboarding"]
            assert report["Billing"]["D2"].value == 20
            assert report["Onboarding"]["E2"].value == 2
            report.close()
        from app.services.project_sheet import export_sheet

        def preview(items, suffix=""):
            boundary = secrets.token_hex(16)
            raw = export_sheet(items)
            body = (
                f'--{boundary}\r\nContent-Disposition: form-data; name="file"; filename="check.xlsx"\r\n\r\n'.encode()
                + raw
                + f"\r\n--{boundary}--\r\n".encode()
            )
            req = Request(
                base + "/projects/preview" + suffix,
                data=body,
                headers={
                    "Authorization": "Bearer " + admin,
                    "Content-Type": "multipart/form-data; boundary=" + boundary,
                },
            )
            with urlopen(req) as res:
                return json.load(res)

        other = api(
            "/accounts",
            dict(company_name="ZZ Test account", country="India"),
            expected=201,
        )["id"]
        batch = [
            dict(code="P001", status="Tracking"),
            dict(
                code="00022",
                name="New test",
                scope=1,
                onboarded=0,
                phone="001234",
                volume=0,
            ),
        ]
        assert all("error" in r for r in preview([batch[0], batch[0]]))
        assert "error" in preview([batch[0]], "?account_id=" + str(other))[0]
        assert "error" in preview([dict(name="Missing ID")])[0]
        assert "error" in preview([dict(batch[1], phase="Completed")])[0]
        first, new = [r["change"] for r in preview(batch)]
        assert first["account_id"] == key and first["fields"] == {"status": "Tracking"}
        assert new["account_id"] is None
        new["account_id"] = other
        api("/projects", [first, dict(new, version=99)], expected=409)
        assert preview(batch)[0]["change"] == first
        api("/projects", [first, new])
        replay = preview(batch)
        assert [r["change"]["account_id"] for r in replay] == [key, other]
        assert not any(r["change"]["fields"] for r in replay)
        data = {p["code"]: p for p in api("/projects")["records"]}
        assert data["P001"]["consumed"] == 20 and len(data["P001"]["entities"]) == 2
        assert (
            data["P001"]["renewal"] == "2030-01-01"
            and data["00022"]["phone"] == "001234"
        )
        assert data["00022"]["volume"] == 0
        api("/projects",[dict(code="00022",account_id=other,version=1,fields=dict(entities=[entity]))],expected=422)
        print("PASS country guard")
        print(
            "PASS mixed account sync, no-op, rollback, duplicates, leading zeros, preservation and go-live guard"
        )
        replacement = secrets.token_hex(25)
        api("/personal/password", dict(current=password, password=replacement))
        api("/auth/me", expected=401)
        admin = call(
            "/auth/login", dict(email="admin@example.com", password=replacement)
        )["access_token"]
        api("/personal/password", dict(current=replacement, password=password))
        print(
            "PASS restricted login, project progression, entity preservation and versioned recurring tasks"
        )
        return
    call("/projects", [change], token=agent, expected=403)
    api("/projects", [change])
    api("/projects", [change], expected=409)
    assert api("/projects")["records"][0]["onboarded"] == 1
    limited = call("/projects", token=agent)["records"][0]
    assert "entities" not in limited and "volume" not in limited
    change.update(version=1, fields={"onboarded": 211})
    api("/projects", [change], expected=422)
    change.update(fields={"training": True}, task="Review")
    api("/projects", [change])
    assert api("/projects")["records"][0]["training"]
    api("/employees")
    api("/ops/directory")
    for kind in ("support", "onboarding"):
        api("/work/" + kind)
    print("PASS projects, role filtering, version conflicts, training and work queues")

    api(
        f"/projects/accounts/{key}/contacts",
        {"name": "Example contact", "email": "contact@example.com"},
    )
    assert api(f"/projects/accounts/{key}")["contacts"]
    assert not call(f"/projects/accounts/{key}", token=agent)["contacts"]
    api(
        "/projects",
        [
            dict(
                code="P001",
                version=2,
                account_id=key,
                fields=dict(org_id="org-test", manager_id=api("/auth/me")["id"]),
            )
        ],
    )
    api(
        "/projects",
        [dict(code="P001", version=3, account_id=key, fields=dict(org_id="changed"))],
        expected=409,
    )
    api(
        "/projects",
        [dict(code="P001", version=3, account_id=key, fields=dict(phase="Completed"))],
        expected=422,
    )
    api(
        "/projects",
        [
            dict(code="BATCH", account_id=key, fields=dict(name="Rollback")),
            dict(
                code="Z",
                account_id=key,
                fields=dict(name="Invalid", scope=1, onboarded=5),
            ),
        ],
        expected=422,
    )
    assert len(api("/projects")["records"]) == 1
    seller = login("seller")
    manager = login("manager")
    tech = login("tech")
    account = key
    payload = {
        "project_code": "P001",
        "account_id": account,
        "title": "ERP import",
        "details": "Check mapping",
    }
    call("/work/onboarding", payload, token=agent, expected=403)
    for kind in ("onboarding", "support"):
        url = "/work/" + kind
        token = admin if kind == "onboarding" else agent
        item = call(url, payload, expected=201, token=token)
        if kind == "onboarding":
            api(url, payload, expected=409)
        queue = api(url)
        steps = queue["steps"]
        call(url, token=seller, expected=403)
        endpoint = url + "/" + str(item["id"])
        api(endpoint, {"status": steps[-1]}, "PATCH", 409)

        def log(action, **fields):
            return api(endpoint + "/events", {"kind": action, **fields})

        log("Assignment", assignee=queue["engineers"][0]["id"])
        assert call("/alerts", token=tech if kind == "onboarding" else agent)["notices"]
        if kind == "onboarding":
            tester = login("tester")
            task = {
                "kind": "ERP",
                "label": "Connection",
                "note": "Not yet assigned",
                "result": "Done",
            }
            call(endpoint + "/events", task, token=tester, expected=403)
            log(
                "Requirement",
                label="Check handover",
                note="Waiting",
                result="Started",
                assignee=call("/auth/me", token=tester)["id"],
                deadline="2024-05-01T12:00:00Z",
            )
            assert any(
                "handover" in n["summary"]
                for n in call("/alerts", token=tester)["notices"]
            )
            call(
                endpoint + "/events",
                {**task, "kind": "Requirement", "label": "Check handover"},
                token=tester,
            )
        if kind == "support":
            log("Escalation", note="Escalate to product")
            assert next(r for r in api(url)["items"] if r["id"] == item["id"])[
                "escalated"
            ]
        for current, step in zip(steps, steps[1:]):
            if kind == "onboarding":
                api(endpoint, {"status": step}, "PATCH", 409)
                for action, labels in queue["checks"][current].items():
                    for label in labels:
                        log(
                            action,
                            label=label,
                            result="Pass" if action == "Test" else "Done",
                            note="Verified",
                            expected="As specified" if action == "Test" else None,
                        )
                if current == "Testing":
                    log("Schedule", deadline="2025-01-01T10:00:00Z")
                    log(
                        "Test",
                        label="Authentication",
                        result="Fail",
                        expected="Accepted",
                        note="Rejected",
                    )
                    api(
                        endpoint + "/events",
                        {"kind": "Approval", "label": "QA review", "note": "ok"},
                        expected=409,
                    )
                    assert any(
                        "Fail" in n["category"]
                        for n in call("/alerts", token=tech)["notices"]
                    )
                    log(
                        "Test",
                        label="Authentication",
                        result="Pass",
                        expected="Accepted",
                        note="Accepted",
                    )
                    for label in queue["approvals"]:
                        log("Approval", label=label, note="Recorded acceptance")
                    assert not api(endpoint)["pending"]
            if step == "Resolved":
                api(endpoint, {"status": step}, "PATCH", 422)
            call(
                endpoint,
                {"status": step, "note": "Verified completion"},
                "PATCH",
                token=token,
            )
        assert api(endpoint)["events"][-1]["result"] == steps[-1]
        print("PASS 14/15:", kind)
        assert (
            next(r for r in api(url)["items"] if r["id"] == item["id"])["status"]
            == steps[-1]
        )
    assert api("/accounts/" + str(account))["status"] == "active"
    other = api(
        "/accounts", {"company_name": "Other", "country": "India"}, expected=201
    )
    other_url = "/accounts/" + str(other["id"])
    api(other_url, {"industry": "Education"}, "PATCH")
    api(other_url + "/archive", {}, "PATCH")
    api("/work/support", {**payload, "account_id": other["id"]}, expected=409)
    api("/work/support", {**payload, "status": "Resolved"}, expected=422)

    call("/employees", token=manager, expected=403)
    admin_data = api("/employees")
    assert any(
        row["resource"] == "work_events" and row["actor"] for row in admin_data["audit"]
    )
    role_id = next(r["id"] for r in admin_data["roles"] if r["name"] == "Management")
    change = {"is_active": True, "role_id": role_id}
    new = api(
        "/employees",
        {
            **change,
            "email": "trial@example.com",
            "full_name": "Trial User",
            "password": password,
        },
        expected=201,
    )
    credentials = dict(email="trial@example.com", password=password)
    call("/auth/login", credentials, expected=403)
    call("/auth/first", dict(**credentials, initial=password), expected=422)
    credentials["password"] += "changed"
    call("/auth/first", dict(**credentials, initial=password))
    trial = call("/auth/login", credentials)["access_token"]
    api("/employees/" + str(new["id"]), {**change, "is_active": False}, "PATCH")
    call("/auth/me", token=trial, expected=401)
    api("/employees/" + str(api("/auth/me")["id"]), change, "PATCH", 409)
    api("/employees/" + str(new["id"]), change, "PATCH")
    call("/auth/me", token=trial, expected=401)
    assert call("/auth/login", credentials)["access_token"]
    from app.database.connection import engine
    from sqlalchemy import text

    staff = api("/employees")["people"]
    tech_id = next(p["id"] for p in staff if p["full_name"] == "tech")
    tester_id = next(p["id"] for p in staff if p["full_name"] == "tester")
    version = next(
        p["version"] for p in api("/projects")["records"] if p["code"] == "P001"
    )
    for manager_id in (tester_id, tech_id):
        api(
            "/projects",
            [
                dict(
                    account_id=key,
                    code="P001",
                    version=version,
                    fields={"manager_id": manager_id},
                )
            ],
        )
        version += 1
    assert call("/team/work", token=tech)["projects"][0]["code"] == "P001"
    assert "tester #" in api("/projects")["records"][0]["history"][0]["action"]
    assert any("P001" in n["message"] for n in call("/team/inbox", token=tech))
    assert not call("/team/work", token=agent)["workload"]
    case = api(
        "/work/support",
        dict(account_id=key, title="Overdue fixture", auto_assign=True),
        expected=201,
    )["id"]
    with engine.begin() as conn:
        conn.execute(
            text("UPDATE work_items SET deadline=now()-interval '1 hour' WHERE id=:id"),
            dict(id=case),
        )
    for _ in range(2):
        api("/automation/run", {})
    assert (
        sum(n["message"] == f"SLA overdue · Case #{case}" for n in api("/team/inbox"))
        == 1
    )
    assert any(w["overdue"] for w in api("/team/work")["workload"])
    alert = call("/team/inbox", token=agent)[0]
    api("/team/read/" + str(alert["id"]), {})
    assert not call("/team/inbox", token=agent)[0]["seen"]
    for i in range(2):
        customer = api(
            "/accounts",
            dict(company_name=f"Auto customer {i}", country="UAE"),
            expected=201,
        )
        api(
            "/work/onboarding",
            dict(
                account_id=customer["id"], title="Auto implementation", auto_assign=True
            ),
            expected=201,
        )
    owners = {
        w["assignee"]
        for w in api("/work/onboarding")["items"]
        if w["title"] == "Auto implementation"
    }
    assert owners == {tech_id, tester_id}
    customer = api(
        "/accounts", dict(company_name="Role change", country="UAE"), expected=201
    )
    record = api(
        "/work/onboarding",
        dict(account_id=customer["id"], title="Handoff regression"),
        expected=201,
    )
    path = "/work/onboarding/" + str(record["id"])
    move = {"status": "Integration"}
    assert "Details & history" in api(path, move, "PATCH", 409)["detail"]
    api(path + "/events", dict(kind="Assignment", assignee=tester_id))
    api("/employees/" + str(tester_id), change, "PATCH")
    assert "no longer" in api(path, move, "PATCH", 409)["detail"]
    for label in api("/work/onboarding")["checks"]["Requirements"]["Requirement"]:
        api(
            path + "/events",
            dict(
                kind="Requirement",
                label=label,
                result="Done",
                assignee=tech_id,
                note="Checked",
            ),
        )
    assert "no longer" in api(path, move, "PATCH", 409)["detail"]
    print("PASS unassigned, role change and separate task assignment checks")
    print(
        "PASS automatic distribution, project handoff, notification privacy, workload and SLA deduplication"
    )
    print(
        "PASS 20: employee provisioning, audit history, self-protection and session revocation"
    )


def main():
    with tempfile.TemporaryDirectory() as folder:
        db = str(Path(folder) / "pg")
        password = secrets.token_hex(24)
        os.environ.pop("CRM_OPENAI_KEY", None)
        os.environ.pop("CRM_OPENAI_MODEL", None)
        dbport = str(port())
        os.environ.update(
            DB_NAME="postgres",
            DB_HOST="127.0.0.1",
            DB_PORT=dbport,
            DB_USER="crmtest",
            DB_PASSWORD=password,
            APP_ENV="test",
            SINGLE_ADMIN="false",
            JWT_SECRET_KEY=secrets.token_hex(48),
        )
        pwfile = Path(folder) / "init.txt"
        pwfile.write_text(password)
        run(
            "initdb",
            "-D",
            db,
            "-U",
            "crmtest",
            "-A",
            "scram-sha-256",
            "--pwfile=" + str(pwfile),
            "-E",
            "UTF8",
            "--locale=C",
        )
        run(
            "pg_ctl",
            "-D",
            db,
            "-l",
            str(Path(folder) / "log"),
            "-o",
            "-h 127.0.0.1 -p "
            + dbport
            + (f" -k '{folder}'" if os.name == "posix" else ""),
            "-w",
            "start",
        )
        try:
            if "--uat" in sys.argv:
                run(
                    "createdb",
                    "-h",
                    "127.0.0.1",
                    "-p",
                    dbport,
                    "-U",
                    "crmtest",
                    "marmin_uat",
                    env={**os.environ, "PGPASSWORD": password},
                )
                uat_env = {**os.environ, "DB_NAME": "marmin_uat"}
                run(sys.executable, "-m", "alembic", "upgrade", "head", env=uat_env)
                run(
                    sys.executable,
                    "-c",
                    """
from app.scripts.staging import seed_demo,seed_roles,SessionLocal,User,Account,select
from app.core.security import verify_password
import secrets
seed_roles()
password=secrets.token_hex(25)
seed_demo(password)
seed_demo(secrets.token_hex(25))
with SessionLocal() as db:
    admin=db.scalars(select(User)).one()
    assert verify_password(password,admin.password_hash)
    assert len(db.scalars(select(Account)).all())==2
print("PASS 56: isolated demo boot twice without password reset")
""",
                    env=uat_env,
                )
            run(sys.executable, "-m", "alembic", "upgrade", "ab124de301ac")
            # Exercise the upgrade from a non-empty database, including a pre-existing ticket.
            import psycopg

            with psycopg.connect(
                host="127.0.0.1",
                port=dbport,
                dbname="postgres",
                user="crmtest",
                password=password,
            ) as conn:
                conn.execute("INSERT INTO roles(name) VALUES ('Management')")
                conn.execute("""INSERT INTO users(full_name,email,password_hash,role_id,is_active)
                                VALUES ('Legacy','legacy@example.com','disabled',1,false)""")
                conn.execute(
                    "INSERT INTO accounts(company_name,country,status) VALUES ('Legacy','India','inactive')"
                )
                conn.execute("""INSERT INTO work_items(kind,account_id,title,details,status,created_by)
                                VALUES ('support',1,'Legacy request','','Resolved',1)""")
            run(sys.executable, "-m", "alembic", "upgrade", "head")
            with psycopg.connect(
                host="127.0.0.1",
                port=dbport,
                dbname="postgres",
                user="crmtest",
                password=password,
            ) as conn:
                assert conn.execute(
                    "SELECT completed_at IS NOT NULL FROM work_items WHERE id=1"
                ).fetchone()[0]
                print("PASS 22: upgrade from populated legacy database")
            run(sys.executable, "-m", "alembic", "check")
            sys.path.insert(0, str(Path.cwd()))
            from app.core.security import hash_password
            from app.database.connection import SessionLocal, engine
            from app.models import Role, User
            from app.scripts.seed_roles import seed_roles

            seed_roles()
            with SessionLocal() as session:
                for name, role in [
                    ("admin", "Super Admin"),
                    ("agent", "Support Engineer"),
                    ("seller", "Sales Executive"),
                    ("manager", "Sales Manager"),
                    ("owner", "Account Manager"),
                    ("tech", "Implementation Engineer"),
                    ("tester", "Implementation Engineer"),
                    ("trainer", "Platform Trainer"),
                    ("director", "Management"),
                ]:
                    session.add(
                        User(
                            full_name=name,
                            email=name + "@example.com",
                            password_hash=hash_password(password),
                            role_id=session.query(Role).filter_by(name=role).one().id,
                        )
                    )
                session.commit()
                if "--solo" in sys.argv:
                    os.environ.update(
                        SINGLE_ADMIN="true",
                        SINGLE_ADMIN_ID=str(
                            session.query(User)
                            .filter_by(email="admin@example.com")
                            .one()
                            .id
                        ),
                    )
            engine.dispose()
            if "--uat" in sys.argv:
                target = str(Path(folder) / "browser-dist")
                os.environ["TEST_UI"] = target
                run(
                    "node",
                    "node_modules/vite/bin/vite.js",
                    "build",
                    "--outDir",
                    target,
                    cwd="../frontend",
                    env={**os.environ, "VITE_API_URL": "same-origin"},
                )
            http = port()
            import local_mail

            smtp = local_mail.start(folder)
            os.environ.update(
                CRM_LOCAL_SMTP_PORT=str(smtp.server_address[1]),
                CRM_WEB_ORIGIN="http://127.0.0.1:"
                + str(http if "--uat" in sys.argv else 5189),
            )
            proc = subprocess.Popen(
                [
                    sys.executable,
                    "-m",
                    "uvicorn",
                    "app.main:app",
                    "--port",
                    str(http),
                    "--no-access-log",
                ]
            )
            try:
                for _ in range(100):
                    if proc.poll() is not None:
                        raise RuntimeError("API startup failed")
                    try:
                        with socket.create_connection(("127.0.0.1", http), timeout=0.2):
                            break
                    except OSError:
                        time.sleep(0.15)
                base = "http://127.0.0.1:" + str(http)
                check(base, password)
                if "--solo" in sys.argv:
                    from app.scripts.backup_local import backup

                    archive = backup(folder)
                    conn_env = {
                        **os.environ,
                        "PGPASSWORD": password,
                        "PGHOST": "127.0.0.1",
                        "PGPORT": dbport,
                        "PGUSER": "crmtest",
                    }
                    run("createdb", "restore_check", env=conn_env)
                    run(
                        "pg_restore",
                        "--exit-on-error",
                        "-d",
                        "restore_check",
                        str(archive),
                        env=conn_env,
                    )
                    run(
                        "psql",
                        "-d",
                        "restore_check",
                        "-v",
                        "ON_ERROR_STOP=1",
                        "-c",
                        "SELECT 1/count(*) FROM users",
                        env=conn_env,
                    )
                    print("PASS local backup and disposable restore")
                if "--uat" in sys.argv:
                    for path in (
                        "/",
                        "/operations",
                        "/projects",
                        "/reports",
                        "/my-work",
                        "/billing",
                        "/login",
                    ):
                        with urlopen(base + path) as response:
                            assert b"Marmin Connect" in response.read()
                            assert (
                                "frame-ancestors"
                                in response.headers["Content-Security-Policy"]
                            )
                    for path in ("/openapi.json", "/api/v1/absent", "/.env"):
                        try:
                            urlopen(base + path)
                        except HTTPError as err:
                            assert err.code == 404
                        else:
                            raise AssertionError(path)
                    print(
                        "PASS 48-54: same origin deep links, security headers, hidden schema and API isolation"
                    )
                if "--browser" in sys.argv:
                    from app.services.project_sheet import export_sheet

                    if "--sample" in sys.argv and "--solo" in sys.argv:
                        from openpyxl import load_workbook

                        sample = Path(sys.argv[sys.argv.index("--sample") + 1]).resolve(
                            strict=True
                        )
                        book = load_workbook(sample, read_only=True)
                        from datetime import datetime

                        values = next(
                            book.worksheets[0].iter_rows(
                                min_row=4, max_row=4, max_col=24, values_only=True
                            )
                        )
                        os.environ["TRACKER_EXPECT"] = json.dumps(
                            [
                                v.date().isoformat()
                                if isinstance(v, datetime)
                                else str(v).strip()
                                if v is not None
                                else "—"
                                for v in values
                            ]
                        )
                        book.close()
                        os.environ["TRACKER_SAMPLE"] = str(sample)

                    for count in (2, 211):
                        Path(folder, f"sample{count}.xlsx").write_bytes(
                            export_sheet(
                                [
                                    dict(
                                        code="TEST02",
                                        name="Workbook project",
                                        scope=29,
                                        onboarded=count,
                                        volume=240000,
                                        phase="UAT",
                                        sandbox="Yes",
                                        renewal="2030-01-01",
                                    )
                                ]
                            )
                        )
                    run(
                        "node",
                        "../frontend/tests/solo.mjs"
                        if "--solo" in sys.argv
                        else "../frontend/tests/browser.mjs",
                        base,
                        folder,
                        env={**os.environ, "TEST_LOGIN": password},
                    )
            finally:
                proc.terminate()
                proc.wait()
                smtp.shutdown()
                smtp.server_close()
        finally:
            run("pg_ctl", "-D", db, "-m", "fast", "-w", "stop")


if __name__ == "__main__":
    main()
