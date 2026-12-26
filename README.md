# Marmin Connect

Internal CRM built with FastAPI, SQLAlchemy, Alembic, PostgreSQL, React, TypeScript and Vite.

## Staging on Render and Neon

See [the staging guide](STAGING.md) for free-plan deployment, synthetic data, the administrator automation control, verification and rollback. The root Dockerfile serves the UI and API together. Local Compose remains separate.

## Customer Operations

See [Phases 23 through 47](OPERATIONS.md) for UAE onboarding, shared mail, learner access, production readiness, subscription monitoring and worker setup. These workflows run locally with simulated providers.

## Local setup on Windows

Tested with Python 3.13, PostgreSQL 15 and Node 26. Use PowerShell from the repository root. The backend has its own virtual environment. On a fresh checkout create it and install dependencies.

```powershell
Set-Location backend
python -m venv .venv
.venv\Scripts\python -m pip install -r requirements.txt
if (!(Test-Path .env)) { Copy-Item .env.example .env }
```

Create a local PostgreSQL database named marmin_crm with a dedicated application role that owns the schema. Set DB_USER and DB_PASSWORD in backend/.env to match. Set JWT_SECRET_KEY to a unique random secret, for example the output of `python -c "import secrets; print(secrets.token_urlsafe(48))"`. Keep .env private. The backend loads backend/.env and environment variables take precedence.

For a new database, run these commands from backend. On an existing installation verify the target before upgrading and skip admin creation if already provisioned.

```powershell
.venv\Scripts\python -m alembic upgrade head
.venv\Scripts\python -m app.scripts.seed_roles
.venv\Scripts\python -m app.scripts.create_admin
```

Start the API from backend.

```powershell
.venv\Scripts\python -m uvicorn app.main:app --host 127.0.0.1 --port 8000 --reload
```

In a second terminal from the repository root, install the locked frontend dependencies on a fresh checkout and start Vite.

```powershell
Set-Location frontend
npm.cmd ci
npm.cmd run dev -- --host 127.0.0.1 --port 5173 --strictPort
```


Open [Marmin Connect](http://127.0.0.1:5173), [API documentation](http://127.0.0.1:8000/docs), [health](http://127.0.0.1:8000/health) and [database health](http://127.0.0.1:8000/health/database). Set VITE_API_URL in frontend/.env.local only to override the default API origin. CORS allows localhost and 127.0.0.1 on port 5173. The API uses /api/v1 and bearer sessions in browser sessionStorage. The default lifetime is 30 minutes.

## Upgrade

The current revision is c03147aa2026. It adds 18 operations tables, two training roles, seven local mailboxes and audit triggers after bab4e2f611a0. Stop older API processes before upgrading and verify your database target. Back up important data. From backend, run `.venv\Scripts\python -m alembic current`, `.venv\Scripts\python -m alembic upgrade head` and `.venv\Scripts\python -m alembic check`. The earlier lifecycle migration extends existing work items and adds contacts, interactions, subscriptions, task and ticket history, evidence and audit tables. For historical work items, last update is used as the approximate creation time and completion time for already closed records. Previously converted leads and their accounts remain linked. No historical contacts or past approvals are fabricated.

## Employee guide

1. **Sales.** Add a lead, progress from new through contacted to qualified, and use Sales Pipeline to create a deal. The sales executive must own the lead. One open deal is allowed per lead. Move it through discovery, proposal and negotiation. Closed deals cannot be edited. A loss needs a reason.
2. **Conversion.** Close a deal as won, then open Customer Success. Choose a new prospect or an existing non-archived account. A company name and country match after trimming and case normalization blocks automatic duplication. Ask a manager to link a customer outside your portfolio. The conversion locks the records, copies contact details where available and preserves the relationship history. A pending win blocks another deal for that lead. Existing wins on qualified, unconverted leads can be processed here.
3. **Customer Success.** Select a lead to record calls, notes, meetings or scheduled reminders. Select an account to review deals, add contacts and review interaction history. Managers can assign an account. Account owners with the Account Manager role and sales administrators can maintain plan, renewal, contract value, currency and health. The lead score is a transparent rule combining contact data, ERP information, priority and qualification. It is not a probability.
4. **Onboarding.** Start a project on a prospect. Select an implementation engineer, then use Details & history. Record handover, ERP and API requirements. Complete the outstanding checks before advancing. Record implementation tasks as started, blocked or done. Custom checks use their exact name as the task identifier. Assign individual checks to another engineer and record deadlines if needed. Test records retain tester, time, expectation, actual result and outcome. Attach sanitized evidence to a history entry, up to 2 MiB. Files are downloaded as attachments. Never enter passwords, tokens, private keys or unsanitized logs. Evidence is private to the department and authorized reviewers, stored in PostgreSQL and not malware-scanned.
5. **Go-live.** Record a schedule, complete readiness checks, and pass every test. An account manager or super admin records QA review, customer acceptance and go-live authorization in order, with the reviewer and reference. Retesting or rescheduling invalidates stale approvals. CRM activation requires the scheduled time to have arrived. It activates the account and supports monitoring notes. It neither deploys software nor independently authenticates external approvers. Do not archive an account mid-onboarding.
6. **Support.** Select a non-archived customer. Record category, priority and assigned engineer. Resolution targets are elapsed hours from creation, urgent 2, high 8, normal 24 and low 72. Use comments, evidence, escalation and progress actions. A resolution note is mandatory. These targets are configurable in the SLA mapping in backend/app/routers/work.py and are assumptions for this prototype.
7. **Dashboard.** View totals and due work. Authorized reports include employee activity, SLA breaches, acquisition and sales by month and currency. Revenue uses actual close dates, then expected close dates or creation dates. Forecast weights open amounts by probability. Currency totals stay separate. Reminders are computed from PostgreSQL and refresh every minute while Dashboard is open. They cover scheduled interactions, leads inactive for seven days, proposals with no update for three days, assignments, failures, overdue work and upcoming renewals within 30 days. No emails or messages are sent.
8. **Administration.** A super admin provisions employees and can change roles or disable access for other staff. Password, role and active-status changes invalidate old sessions, even after reactivation. The administration page lists the latest 200 audited changes with field names, record, actor and time. The database log records inserts and updates, not reads or complete before/after images. Admin password recovery uses the existing local administration scripts.

## Access model

The original internal directory policy allows signed-in employees to read basic accounts, leads and pipeline data. Managers and super admins can manage sales across owners. Executives manage assigned sales. Customer Success scopes private histories to assigned owners, managers and read-only Management. Implementation and support engineers see their respective department queues. They can work on unassigned or assigned items and delegated checks. Account managers and super admins coordinate both queues. Management has read-only reporting and queue access. Review these assumptions before using real customer data. The prototype is single-organization.

## Optional assistant

Customer Success → Prepare brief runs local rules by default, including churn indicators, support status, suggested actions and an unsent draft. To enable an optional provider, set CRM_OPENAI_KEY and CRM_OPENAI_MODEL in the backend process environment only, then restart the API. Do not put them in frontend variables. Each external brief requires selecting the provider checkbox. The [OpenAI Responses API](https://developers.openai.com/api/reference/resources/responses/methods/create) receives account stage, recent activity types and dates, ticket status, priority and escalation flags, and renewal and health information. Names, free-text notes, email addresses and attachments are omitted. Requests set store to false. External outputs are suggestions only. No ERP, email, calendar or production credentials are needed for the local workflow.

## Verification

Run `npm.cmd test`, `npm.cmd run lint` and `npm.cmd run build` from frontend. The test command compiles current TypeScript rather than the historical .permission-tests copy. From backend use the following with PostgreSQL tools on PATH.

```powershell
.venv\Scripts\python -m pip check
.venv\Scripts\python -m app.scripts.test_opportunity_schemas
.venv\Scripts\python -m app.scripts.test_opportunity_service
.venv\Scripts\python -m unittest discover -s tests -v
$env:Path = "C:\Program Files\PostgreSQL\15\bin;$env:Path"
.venv\Scripts\python tests/integration.py --browser
```

The integration suite creates a disposable local PostgreSQL cluster and synthetic users, upgrades populated legacy tables, checks the schema, starts Uvicorn, tests the API and shuts everything down. The Chrome test needs port 5189 free and local Google Chrome installed. Omit --browser to skip the browser pass. Automated provider tests substitute an offline response. Concurrent reads provide a smoke test only.

## Optional container environment

Compose uses a separate database volume. It does not use backend/.env. Supply fresh CRM_DB_PASSWORD and CRM_JWT_KEY environment variables, then run `docker compose config --quiet`, `docker compose up --build -d` and `docker compose exec api python -m app.scripts.create_admin` from the repository root. Open http://127.0.0.1:8080. Nginx proxies /gateway to the API. Stop with `docker compose stop`. The stack is intended for local testing. It requires a Linux container runtime. Validate image builds, backup/restore, TLS, secret management, file scanning, authentication throttling and retention policies before any production use.
