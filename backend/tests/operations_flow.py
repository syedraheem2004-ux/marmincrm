"""Black-box HTTP acceptance checks against the disposable database."""

import subprocess
import sys
from datetime import datetime, timedelta, timezone


def exercise(call, api, login, key, tech, owner, seller, director):
    prefix = f"/ops/{key}"

    def post(path, data=None, status=200):
        return api(prefix + path, data or {}, expected=status)

    def read(area):
        return api(prefix + "/view/" + area)

    def worker():
        subprocess.run(
            [sys.executable, "-m", "app.scripts.operations_worker", "--once"],
            check=True,
        )

    now = datetime.now(timezone.utc)

    def day(n):
        return (now.date() + timedelta(days=n)).isoformat()

    assert api("/ops/directory")["accounts"]
    call(prefix + "/view/tax", token=seller, expected=403)
    post("/activation", {"target": "Requested", "evidence": "Not ready"}, 409)
    profile = dict(
        tin_suffix="1234",
        trn_suffix="0001",
        emirate="Dubai",
        licence_reference="Masked licence 42",
        consent_ref="Demo consent",
        registered_email="billing@example.com",
    )
    post("/tax", {**profile, "tin_suffix": "123456789"}, 422)
    post("/tax", profile)
    post("/tax/verify", {"target": "COMPLETED", "evidence": "skip"}, 409)
    for target in read("tax")["steps"][1:]:
        post("/tax/verify", dict(target=target, evidence="Simulated evidence"))
    assert read("tax")["profile"]["profile_ref"].startswith("SIM-")
    print("PASS 23: suffix-only UAE data and ordered simulated linking")
    api(
        "/ops/mailboxes",
        dict(
            address="demo@example.com",
            display_name="Demo",
            signature="Customer team",
            roles=["Account Manager"],
        ),
    )
    box = next(
        b["id"] for b in read("mail")["boxes"] if b["address"] == "demo@example.com"
    )
    template = dict(mailbox_id=box, subject="Welcome", body="Hello {{company}}")
    api("/ops/templates", {**template, "name": "Welcome"})
    message = {**template, "peer": "billing@example.com"}
    call(prefix + "/mail", message, token=seller, expected=403)
    mid = post("/mail", message)["id"]
    post(
        f"/mail/{mid}",
        dict(action="approve", scheduled_at=(now + timedelta(seconds=1)).isoformat()),
    )
    post(f"/mail/{mid}", dict(action="approve"), 409)
    import time

    time.sleep(1.1)
    worker()
    sent = next(m for m in read("mail")["messages"] if m["id"] == mid)
    assert sent["state"] == "Local sent" and "Test Systems" in sent["body"]
    reply = {**message, "reply_to": mid, "inbound": True, "reference": "REPLY-1"}
    post("/mail", reply)
    post("/mail", reply, 409)
    assert read("mail")["messages"][0]["thread_key"] == sent["thread_key"]
    print(
        "PASS 24-27: mailbox permissions, template, scheduled delivery, reply threading and replay prevention"
    )
    trainer = login("trainer")
    call("/accounts", token=trainer, expected=403)
    assert not call("/ops/directory", token=trainer)["accounts"]
    program = api(
        "/ops/programs",
        dict(
            name="Invoice basics",
            material="Review before submitting.",
            topics=["Review"],
            questions=[
                dict(prompt="First action?", choices=["Review", "Ignore"], answer=0)
            ],
        ),
    )["id"]
    tid = call("/auth/me", token=trainer)["id"]
    schedule = dict(
        starts_at=(now + timedelta(days=2)).isoformat(),
        duration=60,
        location="Training room",
    )
    data = dict(**schedule, trainer_id=tid, program_id=program)
    sid = post("/sessions", data)["id"]
    post("/sessions", data, 409)
    contact = next(r for r in read("training")["contacts"] if r["email"])
    path = f"/sessions/{sid}"
    eid = post(path + "/enrol", {"contact_id": contact["id"]})["id"]
    assert any(m["subject"] == "Training in 24 hours" for m in read("mail")["messages"])
    api(
        prefix + path,
        {**schedule, "starts_at": (now - timedelta(hours=1)).isoformat()},
        "PATCH",
    )
    record = {"attendance": {str(eid): "Present"}, "topics": [], "complete": True}
    post(path + "/progress", record, 409)
    call(prefix + path + "/progress", {**record, "topics": ["Review"]}, token=trainer)
    access = f"/participants/{eid}/access"
    from app.database.connection import engine
    from sqlalchemy import text

    expired = post(access)["token"]
    with engine.begin() as conn:
        assert conn.scalar(text("select current_database()")) == "postgres"
        conn.execute(
            text(
                "update enrolments set expires=now()-interval '1 minute' where id=:eid"
            ),
            {"eid": eid},
        )
    call("/ops/portal", expected=401, learner=expired)
    old = post(access)["token"]
    token = post(access)["token"]

    def portal(data=None, status=200, secret=token):
        return call("/ops/portal", data, expected=status, learner=secret)

    portal(status=401, secret=old)
    assert portal()["material"] and not portal()["questions"]
    portal({"action": "start"})
    assert "answer" not in portal()["questions"][0]
    portal({"action": "submit", "answers": [1]})
    assert portal()["scores"] == [0]
    portal({"action": "start"})
    portal({"action": "submit", "answers": [0]})
    assert portal()["certificate"]
    portal({"action": "feedback", "rating": 5, "feedback": "Useful"})
    portal({"action": "feedback", "rating": 3}, 409)
    post(access + "?revoke=true")
    portal(status=401)
    print(
        "PASS 28-34: trainer scope, calendar collision, attendance, materials, grading, certificate, feedback and revoked portal"
    )
    plan = api("/ops/plans", dict(name="Plus", allowance=100, billing="Prepaid"))["id"]
    post(
        "/contract",
        dict(
            plan_id=plan,
            period_start=day(-10),
            renewal=day(15),
            amount="100",
            currency="AED",
        ),
    )
    assert read("production")["ready"]
    bill = post("/bills", dict(amount="100", reference="A-1", due=day(-1)))["id"]
    assert not read("production")["ready"]
    pay = f"/bills/{bill}/payments"
    receipt = dict(reference="R-1", amount="60", method="Bank confirmation")
    post(pay, receipt)
    post(pay, {**receipt, "amount": "40"}, 409)
    post(pay, {**receipt, "amount": "41", "reference": "R-2"}, 409)
    post(pay, {**receipt, "amount": "40", "reference": "R-2"})
    assert read("billing")["bills"][0]["balance"] in (0, "0.00")
    print(
        "PASS 35,39,40: dynamic readiness, plan, overdue invoice, split payments and balance checks"
    )

    def move(target, token=tech, status=200):
        call(
            prefix + "/activation",
            {"target": target, "evidence": "Test proof"},
            token=token,
            expected=status,
        )

    move("Live", status=409)
    move("Requested")
    move("Approved", status=403)
    move("Approved", owner)
    for target in ["Provisioned", "Verified", "Live"]:
        move(target)
    batch = dict(
        reference="B1", accepted=93, failed=4, pending=1, connectivity="Failed"
    )
    post("/metrics", batch)
    post("/metrics", batch, 409)
    assert read("production")["production"]["first_invoice_at"]
    print(
        "PASS 36-38: independent reviewer, provision, verification, activation and idempotent batches"
    )
    post("/evaluate")
    assert any(n["category"] == "Signal / Usage" for n in api("/alerts")["notices"])
    board = read("signals")
    signals = {s["code"]: s for s in board["signals"] if not s["cleared_at"]}
    assert (
        signals["Technical"]["ticket_id"]
        and board["score"] is not None
        and board["usage"] == 93
    )
    signal = "/signals/" + str(signals["Expansion"]["id"])
    post(signal, dict(action="Acknowledge", note="Under review"))
    post(signal, dict(action="Opportunity", note="Consider a larger plan"))
    post(signal, dict(action="Opportunity", note="Duplicate"), 409)
    post(signal, dict(action="Resolve", note="Deal assigned"))
    assert post("/insights")["source"] == "Local rules"
    post("/insights", {"external": True}, 503)
    assert call(prefix + "/view/reports", token=director)["rollup"]
    call(prefix + "/contract", {}, token=seller, expected=422)
    call(prefix + "/evaluate", {}, token=seller, expected=403)
    if "--browser" in sys.argv:
        # Only pre-seed prerequisites outside the five workflows in disposable PG.
        with engine.begin() as conn:
            assert conn.scalar(text("select current_database()")) == "postgres"
            fresh = conn.scalar(
                text("""
                INSERT INTO accounts(company_name,country,status,owner_id)
                SELECT 'Zenith Browser','UAE','active',id FROM users
                WHERE email='owner@example.com' RETURNING id""")
            )
            conn.execute(
                text("""
                INSERT INTO work_items(kind,account_id,title,details,status,created_by,completed_at)
                SELECT 'onboarding',:id,'Accepted integration','','Live',id,now()
                FROM users WHERE email='admin@example.com'"""),
                {"id": fresh},
            )
        api(
            f"/portfolio/{fresh}/contacts",
            dict(name="Student", email="student@example.com"),
        )
        api(
            f"/ops/{fresh}/contract",
            dict(
                plan_id=plan,
                period_start=day(-1),
                renewal=day(60),
                amount="200",
                currency="AED",
            ),
        )
    print(
        "PASS 41-46: health signals, linked incident and opportunity, insights, reports and access checks"
    )
