# CollabSpace workflow report

## Scope

Phase 3 and 4 were pushed to main in 97fcaea. Phase 5 and 6 work is local. Deployment is deferred.

## Verification

| Check | Result |
| --- | --- |
| Backend suite | 52 passed |
| Frontend suite | 34 passed |
| ESLint and Vite production compilation | Passed using an example HTTPS API origin |
| Migration and owner/member workflow | Passed on temporary PostgreSQL 17 and SQLite databases |
| Browser review | Analytics and Settings rendered in the sample workspace. CSV download started successfully. |
| Email codes | Simulated delivery tested. No external email was sent. |
| Compose and Actions | YAML parsed. No local Docker runtime or hosted CI execution was available. |

The integration check uses two separate FastAPI test clients. It migrates the test database, creates accounts, checks private project access, accepts an invitation, assigns an overdue task, posts a comment, and moves the task through In progress, Review and Completed. It checks the dashboard and analytics, then connects two chat clients and a notification subscriber. Presence, typing, message updates, mention alerts and disconnects are checked. The remaining steps cover notes, announcements, upload and download, activity, marking notifications read, owner-only deletion and logout.

The integration check exercises the API and WebSocket layer. Browser interactions were checked separately. Print-to-PDF was not exercised. No changes were applied to the existing PostgreSQL installation or its application database.

## Account features

Run Alembic through revision 20261226_07 before using this version. Settings shows session start times, password change and sign-out of other sessions. A password reset invalidates all sessions. The current session is retained on an authenticated password change.

Verification, password recovery and optional two-step login require an implicit TLS SMTP service. Set SMTP_HOST, SMTP_PORT, SMTP_FROM and credentials if required in the backend environment. Never commit credentials. The delivery test uses a simulated mailbox. Confirm mail delivery before enabling email codes on a real account. Codes expire after ten minutes. Google sign-in is outside this implementation.

## Reports

Analytics includes current project progress, workload and overdue counts for accessible projects. The six-week chart counts recorded task completion transitions. A task reopened and completed twice contributes two events. A task initially created as completed may have no transition event. CSV exports the report tables. Print / PDF opens the browser's print dialog.

## Repeat the workflow

Run from the backend folder with the development dependencies installed. The check creates test accounts and runs migrations, so use a disposable database. Example for PowerShell:

~~~powershell
$env:WORKFLOW_DATABASE_URL = "sqlite:///$($env:TEMP.Replace('\','/'))/collabspace_test_$([Guid]::NewGuid().ToString('N')).db"
.\.venv311\Scripts\python.exe check_workflow.py
Remove-Item Env:WORKFLOW_DATABASE_URL
~~~

For PostgreSQL, use a dedicated database with a name starting with collabspace_test. The check leaves the test accounts in that database.

## Local containers and CI

Compose is optional. It starts a local development stack with PostgreSQL, FastAPI and Vite. Set COLLAB_DB_PASSWORD to a private alphanumeric value in the shell and retain that value for the persistent volume. Run docker compose up --build from the repository root and open http://localhost:5173. Run docker compose down to stop it while preserving volumes. The host ports are bound to loopback.

The GitHub Actions workflow runs tests, lint, compilation, a PostgreSQL integration check and container startup checks on pushes and pull requests once it is committed and pushed. It includes no publishing or deployment job.
