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
    agent = login("agent")

    def api(path, *args, **kwargs):
        return call(path, *args, token=admin, **kwargs)

    api("/auth/me")
    call("/automation/run", {}, token=agent, expected=403)
    call("/automation/run", {}, expected=401)
    assert api("/automation/run", {})["delivered"] == 0
    call(
        "/auth/login", {"email": "admin@example.com", "password": "wrong"}, expected=401
    )
    call("/accounts", token="invalid", expected=401)
    api(
        "/accounts",
        {
            "company_name": "Invalid",
            "country": "India",
            "website": "javascript:invalid",
        },
        expected=422,
    )
    api("/sales-owners")
    call("/sales-owners", token=agent, expected=403)
    lead = api(
        "/leads",
        {
            "company_name": "Test Systems",
            "country": "India",
            "email": "sales@example.com",
        },
        expected=201,
    )
    path = "/leads/" + str(lead["id"])
    api(path + "/status", {"status": "converted"}, "PATCH", 422)
    for status in ("contacted", "qualified"):
        api(path + "/status", {"status": status}, "PATCH")
    deal = {"lead_id": lead["id"], "title": "Annual plan", "estimated_value": "99.95"}
    opportunity = api("/opportunities", deal, expected=201)
    api("/opportunities", deal, expected=409)
    api(path + "/status", {"status": "contacted"}, "PATCH", 409)
    api("/opportunities/stats")
    api("/opportunities?page_size=20")
    seller = login("seller")
    manager = login("manager")
    tech, owner, director = login("tech"), login("owner"), login("director")

    def sales(url, *args, **kwargs):
        return call(url, *args, token=seller, **kwargs)

    me = sales("/auth/me")
    assert me["role"] == "Sales Executive"
    sales("/opportunities")
    sales("/opportunities/stats")
    sales("/admin/dashboard", expected=403)
    own = sales(
        "/leads",
        {
            "company_name": "East Branch",
            "country": "India",
            "email": "east@example.com",
        },
        expected=201,
    )
    own_path = "/leads/" + str(own["id"])
    for status in ("contacted", "qualified"):
        sales(own_path + "/status", {"status": status}, "PATCH")
    own_deal = sales(
        "/opportunities",
        {**deal, "lead_id": own["id"], "title": "East sale"},
        expected=201,
    )
    mine = "/opportunities/" + str(own_deal["id"])
    assert sales(mine)["owner_id"] == me["id"]
    sales(mine, {"notes": "Follow up"}, "PATCH")
    sales(mine, {"notes": own_deal["notes"]}, "PATCH")
    sales(mine, {"owner_id": opportunity["owner_id"]}, "PATCH", 403)
    foreign = "/opportunities/" + str(opportunity["id"])
    sales(foreign, {"notes": "Blocked"}, "PATCH", 403)
    sales(foreign + "/stage", {"stage": "proposal"}, "PATCH", 403)
    sales("/opportunities", deal, expected=403)
    call(mine, {"notes": "Reviewed"}, "PATCH", token=manager)
    for staff in (agent, tech, owner, director):
        call(mine, token=staff)
        call(mine, {"notes": "Blocked"}, "PATCH", 403, staff)
        call(mine + "/stage", {"stage": "proposal"}, "PATCH", 403, staff)
        call("/opportunities", deal, expected=403, token=staff)
        call("/admin/dashboard", token=staff, expected=403)
    print("PASS 12.7.8.7: seven roles, own and cross-owner permissions")
    stage = "/opportunities/" + str(opportunity["id"]) + "/stage"
    api(stage, {"stage": "closed_won"}, "PATCH", 409)
    for value in ("proposal", "negotiation", "closed_won"):
        api(stage, {"stage": value}, "PATCH")
    api(stage, {"stage": "closed_won"}, "PATCH", 409)
    conversion = foreign + "/convert"
    assert api(path)["status"] == "qualified"
    assert api("/portfolio")["wins"][0]["id"] == opportunity["id"]
    sales(conversion, {}, expected=403)
    api(conversion, {})
    api(conversion, {}, expected=409)
    converted = api(path)
    assert converted["status"] == "converted"
    assert api("/accounts")["total"] == 2
    account = converted["converted_account_id"]
    for value in ("proposal", "negotiation", "closed_won"):
        sales(mine + "/stage", {"stage": value}, "PATCH")
    sales(mine + "/convert", {"account_id": account}, expected=403)
    api(mine + "/convert", {"account_id": account})
    assert api("/accounts")["total"] == 2
    print("PASS 12.8-12.9: explicit creation, linking, duplicate and ownership checks")
    portfolio = "/portfolio/" + str(account)
    history = "/history/account/" + str(account)
    api(portfolio + "/contacts", {"name": "Customer", "phone": "12345678"})
    call(history, token=agent, expected=403)
    event = api(
        history,
        {
            "kind": "Meeting",
            "note": "Review ERP",
            "scheduled_at": "2030-05-01T12:00:00Z",
        },
    )
    api("/activities/" + str(event["id"]) + "/complete", {})
    assert len(api(history)["contacts"]) == 3 and api(history)["events"][0]["done"]
    print("PASS 13: contacts, meetings, completion and access")
    api(
        portfolio + "/subscription",
        {
            "plan": "Enterprise",
            "renewal": "2026-01-01",
            "amount": "350.25",
            "currency": "AED",
            "health": "Watch",
        },
        "PUT",
    )
    assert api("/portfolio")["accounts"][0]["plan"] == "Enterprise"
    print("PASS 17: subscription and renewal")
    payload = {"account_id": account, "title": "ERP import", "details": "Check mapping"}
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
    assert len(api(history)["deals"]) == 2 and len(api(history)["work"]) == 2
    account_manager = call("/auth/me", token=owner)["id"]
    api("/accounts/" + str(account), {"owner_id": account_manager}, "PATCH")
    assert call(history, token=owner)["contacts"]
    assert api("/overview")["metrics"]["accounts"] == 1
    assert call("/overview", token=director)["revenue"]
    assert "staff" not in sales("/overview")
    assert api("/alerts")["notices"]
    assert call("/alerts", token=owner)["notices"]
    assert "Draft email" in api("/brief/" + str(account), {})["text"]
    api("/brief/" + str(account), {"external": True}, expected=503)
    print(
        "PASS 16-19: revenue, management reports, renewal alerts, local brief and AI opt-in"
    )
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
    trial = login("trial")
    api("/employees/" + str(new["id"]), {**change, "is_active": False}, "PATCH")
    call("/auth/me", token=trial, expected=401)
    api("/employees/" + str(api("/auth/me")["id"]), change, "PATCH", 409)
    api("/employees/" + str(new["id"]), change, "PATCH")
    call("/auth/me", token=trial, expected=401)
    assert login("trial")
    print(
        "PASS 20: employee provisioning, audit history, self-protection and session revocation"
    )
    from concurrent.futures import ThreadPoolExecutor

    with ThreadPoolExecutor(max_workers=6) as pool:
        assert all(
            x["metrics"]["accounts"] == 1 for x in pool.map(api, ["/overview"] * 24)
        )
    print("PASS 21: concurrent dashboard reads")
    candidate = api(
        "/leads",
        {
            "company_name": "Test Systems",
            "country": "India",
            "email": "next@example.com",
        },
        expected=201,
    )
    for value in ("contacted", "qualified"):
        api("/leads/" + str(candidate["id"]) + "/status", {"status": value}, "PATCH")
    win = api(
        "/opportunities",
        {**deal, "title": "Browser conversion", "lead_id": candidate["id"]},
        expected=201,
    )
    winner = "/opportunities/" + str(win["id"])
    for value in ("proposal", "negotiation", "closed_won"):
        api(winner + "/stage", {"stage": value}, "PATCH")
    api(winner + "/convert", {}, expected=409)
    fresh = api(
        "/leads",
        {
            "company_name": "Browser Ready",
            "country": "India",
            "email": "ready@example.com",
        },
        expected=201,
    )
    for value in ("contacted", "qualified"):
        api("/leads/" + str(fresh["id"]) + "/status", {"status": value}, "PATCH")
    from operations_flow import exercise

    api("/accounts/" + str(account), {"country": "UAE"}, "PATCH")
    exercise(call, api, login, account, tech, owner, seller, director)
    print("PASS: HTTP, CORS, roles, lead, pipeline, conversion, onboarding and support")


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
            "-h 127.0.0.1 -p " + dbport + (f" -k '{folder}'" if os.name=="posix" else ""),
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
                if "--uat" in sys.argv:
                    for path in ("/", "/operations", "/learn", "/login"):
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
                    run(
                        "node",
                        "../frontend/tests/browser.mjs",
                        base,
                        folder,
                        env={**os.environ, "TEST_LOGIN": password},
                    )
            finally:
                proc.terminate()
                proc.wait()
        finally:
            run("pg_ctl", "-D", db, "-m", "fast", "-w", "stop")


if __name__ == "__main__":
    main()
