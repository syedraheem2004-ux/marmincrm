# Marmin Connect frontend

See the [project setup and verification guide](../README.md) for backend setup, environment variables, role permissions and the Chrome integration test.

See [Customer Operations](../OPERATIONS.md) for roles, workflow setup and simulation limits.

Run `npm.cmd ci` on first setup, then `npm.cmd run dev -- --port 5173 --strictPort`. Set VITE_API_URL in frontend/.env.local only if the backend origin differs from http://127.0.0.1:8000.

Use `npm.cmd test` for opportunity permissions, `npm.cmd run lint` for static analysis and `npm.cmd run build` for type checking and production assets.
