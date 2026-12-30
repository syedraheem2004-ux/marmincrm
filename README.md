# Marmin Connect

Internal CRM built with FastAPI, SQLAlchemy, Alembic, PostgreSQL, React, TypeScript and Vite.

## Single administrator workflow, phases 63–80

The default is SINGLE_ADMIN=true. Use the existing active Super Admin. With multiple active admins set SINGLE_ADMIN_ID in backend/.env to the intended numeric user ID for that database before restarting the API. Without a pin, exactly one active Super Admin must exist. A wrong pin blocks access. Never copy a local ID to a different database without verifying it there. The original employee workflow is available with SINGLE_ADMIN=false after restarting and signing in again. This re-enables eligible employee logins. No records are removed by switching modes. Existing team assignments remain historical and may need review when switching back.

1. Open Dashboard for the daily summary and items needing attention. Search for a company, project, TIN, TRN or Peppol ID.
2. In Customers, open a company name to see its contacts, projects, tickets and next follow-up. Create projects from Projects or use Dashboard → Import Excel to match your tracker by Project ID. Review row errors before applying.
3. Open a project and choose Onboarding. Confirm the milestones and record actual progress. ERP, API integration and training can be marked N/A. EmaraTax tracks entities and reconciles prior imported totals. For go-live confirm a nonzero completed scope, sandbox and production access, checklist, acceptance and a go-live date no later than today. Review prior standalone onboarding records from Dashboard.
4. Use Tasks & follow-ups to schedule, edit, defer or complete work. A repeating task creates its next occurrence on completion. Calendar and Timeline combine deadlines and reminders. Existing undated tasks remain on projects.
5. In Support tickets, open a ticket and record resolution notes to resolve it directly. Close it or reopen it with a fresh SLA. No engineer assignment is required.
6. In Billing open a project to record volume, usage, contract dates, invoice reference, payment and subscription status. Communications retains the existing shared email simulation. No external provision, payment or government submission occurs.
7. Reports exports the original A–Y tracker on sheet one and read-only summaries for billing and onboarding on separate sheets. Import reads only sheet one. The agenda is also available as CSV. Protect exported customer information.
8. Settings controls per-browser reminders and password changes. Reminders appear in the app. No background email scheduler is installed. Password changes revoke prior sessions.

The existing e062team schema supports this workflow without a new migration. From backend, with matching PostgreSQL client utilities on PATH, run `.venv\Scripts\python -m app.scripts.backup_local` to save a private PostgreSQL archive under MarminBackups in your home folder. It is unencrypted and excludes configuration and external files. Keep it outside Git and protect it separately. Test recovery with pg_restore --exit-on-error against a fresh, empty database. Never restore over live data.

For regression testing from backend run `.venv\Scripts\python tests/integration.py --solo --uat --browser` and repeat without --solo for team mode. Here --uat serves a local build using disposable PostgreSQL and synthetic users. It does not connect to cloud UAT.

## Staging on Render and Neon

See [the staging guide](STAGING.md) for free-plan deployment, synthetic data, the administrator automation control, verification and rollback. The root Dockerfile serves the UI and API together. Local Compose remains separate.

## Team mode project workspace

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

## Team mode employee access and My Work

Revision `e062team` follows `d061projects`. Existing employees retain their sign-in flow.

In Administration → Provision employee, choose Email invitation or Initial password. A manually issued password requires a different 12–128 character password before sign-in. Activation and Forgot password links expire after 30 minutes. Only the latest link works. A password change invalidates existing sessions. Wait a minute before requesting a replacement link.

Set mail options as process environment variables before starting the API. For local testing, run a loopback SMTP catcher such as Mailpit, set `CRM_LOCAL_SMTP_PORT` to its SMTP port and set `CRM_WEB_ORIGIN` to the frontend origin. Use synthetic addresses. The automated browser suite provides its own temporary loopback SMTP inbox. Without mail configuration, use Initial password. For an approved external provider set `CRM_WEB_ORIGIN` to the public HTTPS origin and supply `CRM_MAIL_FROM`, `CRM_SMTP_HOST`, `CRM_SMTP_PORT` (default 587), `CRM_SMTP_USER` and `CRM_SMTP_PASSWORD` privately. SMTP uses STARTTLS. Verify provider connectivity before enabling delivery.

My Work shows managed projects, assigned work, delegated onboarding work and personal notifications. Open a notification to view the record. Mark as read clears its unread status. Super Admin and Management can review workload. Totals count primary assignments and exclude resolved, closed and live records.

Onboarding and Cases each have their own engineer. Project manager, task owner and case engineer do not set the onboarding engineer. Under Details & history, choose an active employee from the correct department and click Assign engineer. Verify the saved name and ID in the record header. Reassign open work when employees change roles. Review the previous and new assignee in History & evidence. A stage change still requires the checklist and correct customer status.

On creation, Automatic selects the active departmental engineer with the fewest open assignments. Manual selection and leaving work unassigned remain available. To run SLA escalation continuously from backend, run `.venv\Scripts\python -m app.scripts.operations_worker`. This also processes approved local messages and customer signals. Administration → Run automation now triggers a single scan. Each overdue unresolved case generates one in-app alert per active administrator, Management user and applicable account manager. An always-on worker is not part of the free UAT deployment.

## Team mode employee guide

1. In Accounts, open a customer name to review related projects, contacts and work. Use an active UAE customer for EmaraTax. An employee with project creation rights can start a project or import a workbook.
2. Use Projects to sort, select columns, filter by team, save views in this browser, share a filtered URL or switch to Board. Drag changes the internal implementation phase. Inline team and status changes save on leaving the field. Selected records can be assigned to a team together. Project manager assignment does not grant account permissions.
3. Under EmaraTax, record a separate entity for each TIN. Preserve leading zeros. Enter 10 TIN digits and, if applicable, 15 VAT TRN digits starting with that TIN. Keep generic customer email separate from the registered taxpayer email. Partner onboarding uses an organization per customer and business profiles per TIN. Record confirmed identifiers and status only. Never store OTPs, access tokens or portal passwords. The CRM does not verify identifiers externally.
4. Record training with the single checkbox. Production tracks sandbox access, production access and go-live date. Final project phases require recorded training, production access, an effective date and completed entity counts. Work queue approvals are separate from the project phase.
5. Billing tracks contracted scope, volume, service and next renewal. No payment collection or usage inference. Home shows renewal windows of 90, 60 and 30 days and overdue records. Alerts are in-app. Use Tasks and Activity to record follow-ups without sensitive information.
6. Link support cases and onboarding work to the correct customer and project. Assign an engineer, document progress, enter resolution notes and close the case. Onboarding retains its requirements, integration, testing and approval checks.
7. Administration manages employees, roles and local message processing. Only authorized accounts can edit projects. Tax, contract and training edits use department permissions. Check the access model before hosting any real personal data.

## Workbook import

In single-admin mode use Dashboard → Import Excel. Keep Match by Project ID for a workbook spanning multiple customers. Preview resolves known IDs to their existing customers. Choose the customer beside each new row, or set one customer before preview for a single-customer file. Create any missing customers under Customers first. Project names do not identify companies reliably. Team mode requires one customer per workbook.

Review warnings and expand a row to see changes. Errors and missing assignments block Apply workbook. Apply writes changed rows together. An unchanged repeat upload creates no new history. Blank cells preserve previous values. The tracker does not certify missing onboarding steps for go-live. Search by customer or tracker value, use View beside a result for the full record, or choose All 25 columns. The last column derives from the next renewal date. Format identifiers and telephone numbers as text to preserve leading zeros.

The first worksheet must have the 25 tracker headers in A through Y in order. Export all projects supplies the header layout. The importer skips title rows, accepts quoted headers and Excel dates, and reads up to 1,000 records from a workbook of at most 4 MB.

| Columns | Destination |
| --- | --- |
| A–B | Project ID and name |
| C–E | Scoped entities, reported onboarded entities and contracted document volume |
| F–J | Integration, direct or partner, BD, size and industry |
| K–M | Client POC, phone and service |
| N–S | Status, team, functional handler, ERP, integration handler and current phase |
| T–W | Sandbox access, estimate, production access and go-live date |
| X–Y | Renewal date and calculated days remaining |

Use Yes or No for access and ISO dates for text dates. Store IDs and phone numbers as text. Formulas outside Y are rejected. Column Y is recalculated on read. Blank cells keep prior values. IDs match existing projects globally. Review every change before applying. Duplicate IDs, invalid dates, conflicting account mappings and totals above scope block the batch. For example, 211 onboarded against 29 scoped requires source correction. No customer data is bundled in the repository.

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
