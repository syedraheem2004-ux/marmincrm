# Marmin Connect

Internal CRM built with FastAPI, SQLAlchemy, Alembic, PostgreSQL, React, TypeScript and Vite.

## Staging on Render and Neon

See [the staging guide](STAGING.md) for free-plan deployment, synthetic data, the administrator automation control, verification and rollback. The root Dockerfile serves the UI and API together. Local Compose remains separate.

## Project workspace

Use Home for assignments, readiness and deadlines. Search across visible projects and accounts from the top navigation. The workbook tracker is an internal implementation tool. The [Marmin API documentation](https://docs.ae.marmin.ai/docs) distinguishes businesses, partners and SFTP. A tracker import does not submit invoices, authenticate to Marmin, set up Peppol or grant production access. Use synthetic data in test environments. OPERATIONS.md describes the previous release.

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

After installing backend requirements, verify the target, back up important data and run `.venv\Scripts\python -m alembic upgrade head` from backend. Check with `.venv\Scripts\python -m alembic check`. Revision d061projects adds crm_projects and an optional project_code link on work_items after c03147aa2026. Historical sales, subscriptions, tax suffixes and course records remain in the database. There is no automatic inference of complete identifiers or training completion from old records.

## Employee guide

1. In Accounts, open a customer name to review related projects, contacts and work. Use an active UAE customer for EmaraTax. An employee with project creation rights can start a project or import a workbook.
2. Use Projects to sort, select columns, filter by team, save views in this browser, share a filtered URL or switch to Board. Drag changes the internal implementation phase. Inline team and status changes save on leaving the field. Selected records can be assigned to a team together. Project manager assignment does not grant account permissions.
3. Under EmaraTax, record a separate entity for each TIN. Preserve leading zeros. Enter 10 TIN digits and, if applicable, 15 VAT TRN digits starting with that TIN. Keep generic customer email separate from the registered taxpayer email. Partner onboarding uses an organization per customer and business profiles per TIN. Record confirmed identifiers and status only. Never store OTPs, access tokens or portal passwords. The CRM does not verify identifiers externally.
4. Record training with the single checkbox. Production tracks sandbox access, production access and go-live date. Final project phases require recorded training, production access, an effective date and completed entity counts. Work queue approvals are separate from the project phase.
5. Billing tracks contracted scope, volume, service and next renewal. No payment collection or usage inference. Home shows renewal windows of 90, 60 and 30 days and overdue records. Alerts are in-app. Use Tasks and Activity to record follow-ups without sensitive information.
6. Link support cases and onboarding work to the correct customer and project. Assign an engineer, document progress, enter resolution notes and close the case. Onboarding retains its requirements, integration, testing and approval checks.
7. Administration manages employees, roles and local message processing. Only authorized accounts can edit projects. Tax, contract and training edits use department permissions. Check the access model before hosting any real personal data.

## Workbook import

Select Projects → Import Excel → customer → Preview. Each file applies to one customer. Split mixed-customer workbooks before import. The first worksheet must have the 25 tracker headers in A through Y in order. Export all projects supplies the header layout. The importer skips title rows, accepts quoted headers and Excel dates, and reads up to 1,000 records from a workbook of at most 4 MB.

| Columns | Destination |
| --- | --- |
| A–B | Project ID and name |
| C–E | Scoped entities, reported onboarded entities and contracted document volume |
| F–J | Integration, direct or partner, BD, size and industry |
| K–M | Client POC, phone and service |
| N–S | Status, team, functional handler, ERP, integration handler and current phase |
| T–W | Sandbox access, estimate, production access and go-live date |
| X–Y | Renewal date and calculated days remaining |

Use Yes or No for access and ISO dates for text dates. Store IDs and phone numbers as text. Formulas outside Y are rejected. Column Y is recalculated on read. Blank cells keep prior values. IDs match existing projects globally. Review every change before applying. Duplicate IDs, invalid dates, conflicting account mappings and totals above scope block the batch. The sample with 211 onboarded against 29 scoped requires source correction. No customer data is bundled in the repository.

## Verification

Run `npm.cmd test`, `npm.cmd run lint` and `npm.cmd run build` from frontend. The test command compiles current TypeScript rather than the historical .permission-tests copy. From backend use the following with PostgreSQL tools on PATH.

```powershell
.venv\Scripts\python -m pip check
.venv\Scripts\python -m app.scripts.test_opportunity_schemas
.venv\Scripts\python -m app.scripts.test_opportunity_service
.venv\Scripts\python -m unittest discover -s tests -v
$env:Path = "C:\Program Files\PostgreSQL\15\bin;$env:Path"
.venv\Scripts\python tests/integration.py --browser --uat
```

The integration suite creates a disposable local PostgreSQL cluster and synthetic users, upgrades populated legacy tables, checks the schema, starts Uvicorn, tests the API and shuts everything down. The Chrome test needs port 5189 free and local Google Chrome installed. Omit --browser to skip the browser pass. Automated provider tests substitute an offline response. Use --browser without --uat to exercise the separate Vite preview server.

## Optional container environment

Compose uses a separate database volume. It does not use backend/.env. Supply fresh CRM_DB_PASSWORD and CRM_JWT_KEY environment variables, then run `docker compose config --quiet`, `docker compose up --build -d` and `docker compose exec api python -m app.scripts.create_admin` from the repository root. Open http://127.0.0.1:8080. Nginx proxies /gateway to the API. Stop with `docker compose stop`. The stack is intended for local testing. It requires a Linux container runtime. Validate image builds, backup/restore, TLS, secret management, file scanning, authentication throttling and retention policies before any production use.
