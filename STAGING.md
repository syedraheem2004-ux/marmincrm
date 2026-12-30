# Marmin Connect staging

This deployment is for synthetic testing only. It uses one Render Free web service for the React bundle and FastAPI, plus a dedicated Neon Free project. The staging branch contains the blueprint and a read-only GitHub Actions workflow. Main and development are independent. No real email, government, payment, AI or production integrations are necessary.

## Verify before deploying

1. Review the staging branch change list and confirm that no .env files, real contacts, exports or credentials are included. A public repository exposes source code.
2. In backend with Python 3.13 dependencies installed and PostgreSQL tools and Chrome on PATH, run `python tests/integration.py --browser --uat` after `npm ci` in frontend. This starts disposable databases and exercises a same-origin build at mobile and desktop sizes. The normal --browser test still targets the split local servers. Staging-only TLS and actual provider access need separate checks.
3. GitHub Actions on the public staging branch runs tests and builds the root Dockerfile without publishing an image. Inspect the Actions result before a deployment. It skips private repositories to avoid metered private runner use.

## Free-plan setup

- Use a separate Neon Free project with an empty database named marmin_uat. Use the direct, non-pooler endpoint and a dedicated database owner. Do not copy the local database or reuse its password.
- Create a Render Blueprint from the staging branch and render.yaml. Confirm the preview lists one Free web service only. For a manual Docker service use the repository root as build context and the root Dockerfile. Select staging, set APP_ENV=staging, DB_NAME=marmin_uat, use /health as the health path and disable automatic deployment.
- In Render environment settings provide DB_HOST (host only), DB_USER, DB_PASSWORD and a unique random UAT_ADMIN_PASSWORD of at least 20 characters. The blueprint generates JWT_SECRET_KEY. For manual setup generate an independent random secret of at least 32 characters. Never put secrets into VITE variables, Git or support tickets.
- Do not add a card, enable paid resources or approve overages. Check existing account billing and quotas before creating resources. Free capacity can sleep, throttle or suspend. A cold start may take time. See [Render Free](https://render.com/docs/free) and [Neon pricing](https://neon.com/pricing).

## Smoke test and acceptance

- Check /health, /health/database and /login on the assigned HTTPS URL. Check that /docs, /.env and /openapi.json are unavailable and /api/v1/ops/directory rejects anonymous access. The API uses same-origin paths. Cookies and cross-site CORS are unnecessary.
- Startup requires a Neon host and marmin_uat, verifies the server certificate, serializes migrations, seeds roles and initializes only an empty user table. First login uses admin@marmin.example.com with the privately supplied password. Changing the bootstrap variable does not reset an existing login. Remove the bootstrap secret after verifying access. Keep the credential in an approved password manager.
- Two synthetic accounts and learner contacts are seeded. Create separate test employees under Administration for the independent reviewer and trainer. Follow [Operations](OPERATIONS.md) to confirm UAE registration, simulated mailbox delivery, training and learner portal, controlled activation and subscription alerts. Confirm a reload preserves every change. Use a separate browser session for the reviewer.
- Administration > Run automation now processes due approved local mail and refreshes signals. No always-on worker is deployed. The UAT authentication ceiling is 40 POST requests per minute shared by the instance. Run automation now also scans for overdue unresolved cases. Before using email activation or recovery, verify SMTP availability and supply the private environment settings described in README.md. Initial passwords work without mail. No automated public stress testing.
- Check service logs without exporting secrets. Verify elapsed response time, mobile layout, account scope, unauthorized operations and disabled sessions. Record the deployed revision and test results before inviting testers.

## Recovery

Suspend the service if data or authentication checks fail. Redeploy the last known compatible commit only after verifying schema compatibility. Use a separately verified backup before schema changes to a populated database. Never downgrade a populated database or reset it automatically. Revoke exposed secrets and rotate the signing key if needed. Do not promote staging credentials or data to production.
