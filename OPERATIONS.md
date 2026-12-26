# Customer Operations

Follow [local setup](README.md) and upgrade to c03147aa2026 before starting the new API. Restart an older API to load the new routes. If Vite reports another process for this project, use its existing URL. Avoid starting two copies. Create a customer and contacts first, then open Customer Operations and select the customer. The API routes are under /api/v1/ops.

## Scheduled jobs

For native Windows development, start one worker from the repository root in a separate PowerShell terminal with the same backend configuration.

```powershell
Set-Location backend
.venv\Scripts\python -m app.scripts.operations_worker
```

Append --once for one pass. This changes records in the configured database. The worker processes approved scheduled messages every 30 seconds and evaluates customer signals roughly every five minutes. Keep it running for automatic updates. Compose includes this worker after API health succeeds. Run tests on disposable data as described in the README.

## Walkthrough

1. **EmaraTax (23)**. For a UAE account record the last four digits only, registered email, emirate, licence and consent references. Record evidence at each checkpoint through taxpayer action, provider selection, linking and completion. SIM references represent staff-entered progress. There is no government connection. Never enter passwords, OTPs or full tax identifiers.
2. **Shared email (24–27)**. Administrators manage role access to seven initial @marmin.example mailboxes. Choose a sender, contact and template, review the signature and draft, then approve or schedule. Record incoming messages and threaded replies. Local sent records delivery inside the CRM only. This does not create a real mailbox, verify email ownership or contact customers.
3. **Training (28–34)**. Create a program with learning resources, topics, questions, pass mark and attempt limit. Schedule a trainer and time zone, enrol contacts and record attendance and progress. Share each participant link privately. Anyone holding it can act as that learner for seven days. Reissue or revoke to invalidate access. Learners can review materials, take assessments, view results, print a certificate after passing and give feedback. Use synthetic data for testing.
4. **Billing (39–40)**. Define a plan, allowance and warning thresholds. Assign the entitlement and term and check the linked subscription. Record invoice references and partial or full payments. No payment gateway or money movement is involved.
5. **Production (35–38)**. Complete the existing Customer Onboarding workflow through Live. Check the production panel for remaining prerequisites including email, UAE profile where applicable, training, current subscription and overdue balances. Request activation. A different authorized account manager or super admin must review. Record provisioning and verification before marking Live. Monitor simulated invoice batches with distinct references. Restriction and suspension require fresh approval to return. Closed is terminal. No infrastructure or invoice exchange is provisioned.
6. **Signals (41–43)**. Recalculate after changes or use the worker. Review usage, renewals within 90 days, overdue payments, training, adoption and support risks. Inspect score coverage because missing data can limit comparisons. Acknowledge or resolve issues with a note. Check linked support tickets and create a sales opportunity for an eligible expansion or renewal. Open signals appear in dashboard alerts.
7. **Insights and reports (44–45)**. Review local recommendations and cross-account summaries where authorized. The optional external summary uses the provider configuration in the README and transmits operational metrics on request. Obtain authorization before enabling it.

## Access and release checks (46–47)

Super Admin manages users. Account managers and sales executives are limited to their own customers. Implementation engineers handle onboarding, training and production. Training Managers organize training and Platform Trainers work with assigned customers. Sales managers and account managers handle billing and signals. Management has read access without shared mail. Mailbox permissions also apply. Audit entries track field names and actors. Limit access to attachments and never upload credentials.

Run the regression suite including --browser before release. Check API and PostgreSQL health and run alembic check. External tax, mail, provisioning, metering and payment providers require separate authorized integrations and acceptance testing. Container runtime verification, secure transport, backups, monitoring and a retention policy remain release prerequisites.
