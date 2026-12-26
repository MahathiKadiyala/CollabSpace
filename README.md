# CollabSpace
A project collaboration platform for student teams and hackathons.

Project workspaces support owner-controlled project details, email-based member
invitations with member/viewer roles, task assignment to project participants,
and a Kanban board with persisted To Do, In Progress, Review, and Completed
states. Workspaces also persist member chat, notes, files, announcements, and
project activity. Chat refreshes while open, and collaboration events create
account-scoped notifications with unread state. Project progress and dashboard
counts are derived from authorized database records. Project activity is
recorded by the backend and displayed in chronological order for workspace
members.

## Run locally

The backend uses FastAPI, SQLAlchemy, and PostgreSQL. Configure `DATABASE_URL` in
`backend/.env` and set `FRONTEND_URL=http://localhost:5173`.
`backend/.env.example` documents the supported backend variables. Copy it only
if `backend/.env` does not already exist, then replace the database URL
placeholder; never overwrite an existing environment file. From PowerShell:

```powershell
Set-Location C:\Projects\CollabSpace\backend
if (-not (Test-Path .env)) { Copy-Item .env.example .env }
python -m venv .venv311
.\.venv311\Scripts\Activate.ps1
python -m pip install -r requirements.txt
python -m alembic upgrade head
python -m uvicorn app.main:app --reload
```

In another PowerShell terminal:

```powershell
Set-Location C:\Projects\CollabSpace\frontend
npm install
npm run dev
```

Open `http://localhost:5173`. The API is at `http://localhost:8000`; its
interactive docs are at `http://localhost:8000/docs`.

The frontend's optional `VITE_API_URL` defaults to `http://localhost:8000` only
during development. Production builds require it to be an HTTPS API origin and
reject localhost URLs. Set it in the frontend build environment before building.
Vite embeds `VITE_*` values in public browser assets, so they must not contain
secrets. `frontend/.env.example` shows the local development value.

The API uses an HttpOnly session cookie. Keep `SESSION_COOKIE_SECURE=false` for
local HTTP development; set it to `true` behind HTTPS in production and configure
`CORS_ORIGINS` with the exact trusted frontend origin. For cookie compatibility,
use HTTPS frontend and API hostnames under the same registrable domain (for
example, `app.example.com` and `api.example.com`). Existing user and project
records are preserved. Legacy credentials that are not valid Argon2 hashes are
not accepted; verify account ownership before arranging an out-of-band password
reset for those accounts.

## Production readiness

The API does not modify the schema during startup. Apply reviewed schema changes
as an explicit release step with `python -m alembic upgrade head` on a fresh,
empty database. The initial schema is represented by a frozen Alembic baseline,
and later changes use additive revisions. Do not use Alembic downgrades as a
production rollback; restore a verified database and file backup instead.

Before upgrading an existing deployment, take a complete backup and inspect
`python -m alembic current`. If it reports `20261127_04`, rehearse the upgrade
to `20261127_05` on a restored copy first. If a populated database has no
Alembic revision recorded, do **not** run `upgrade head`: the frozen baseline
creates tables and is intended for an empty database. Rehearse schema
comparison and migration adoption on an isolated restored copy. Only if that
copy is confirmed to match all prior revisions should an operator use
`python -m alembic stamp 20261127_04` to record the existing state, followed by
`python -m alembic upgrade head`. `stamp` changes the revision record, not the
schema; it is unsafe to use without that verification. No configured database
was accessed for this project hardening work.

### Health checks

- `GET /api/health` is a liveness check. It confirms the API process is
  responding and does not depend on PostgreSQL.
- `GET /api/health/ready` is a readiness check. It runs `SELECT 1` and returns
  HTTP 503 with a generic response if PostgreSQL is unavailable or unconfigured.

### Production configuration

Set `APP_ENV=production`, a PostgreSQL `DATABASE_URL`, `SESSION_COOKIE_SECURE=true`,
`FRONTEND_URL=https://app.<your-domain>`, and `CORS_ORIGINS` to the exact HTTPS
frontend origin. Configure the frontend build with
`VITE_API_URL=https://api.<your-domain>`. The API and frontend must use HTTPS
hostnames under the same registrable domain (for example
`app.example.com` and `api.example.com`). Session cookies remain host-only,
`SameSite=Lax`; CSRF cookies remain host-only, `SameSite=Strict`. The browser
sends credentials, CORS allows only configured origins, and mutating requests
must pass an exact-origin check plus a matching CSRF cookie/header token.
Do not set a broad cookie domain or change SameSite settings to work around
cross-site provider hostnames.

The database pool variables are:

- `DB_POOL_SIZE` (default 5)
- `DB_MAX_OVERFLOW` (default 5)
- `DB_POOL_TIMEOUT_SECONDS` (default 30)
- `DB_POOL_RECYCLE_SECONDS` (default 1800)
- `DB_CONNECT_TIMEOUT_SECONDS` (default 10; PostgreSQL driver connection timeout)
- `DB_POOL_PRE_PING` (default true)

Keep `replicas × (DB_POOL_SIZE + DB_MAX_OVERFLOW)` plus migration, admin, and
other clients below the provider's PostgreSQL connection limit. Defaults are
intentionally modest; use the provider's pooled connection URL if it requires
one, and tune the pool before adding replicas.

### Rate limiting

Login is limited to 10 attempts per client IP per rolling minute; signup is
limited to 5. The dependency-free limiter is in-process, resets on restart, and
does not coordinate across workers or replicas. It is an abuse deterrent, not a
distributed security boundary. Do not trust arbitrary forwarded-IP headers.
Configure a trusted proxy or provider edge rate limit before exposing multiple
instances publicly. Uploads retain the backend 25 MB and extension allowlists;
add edge quotas if the deployment needs stronger upload abuse controls.

Project uploads are stored outside public static directories in `backend/uploads`
by default. Set `COLLABSPACE_UPLOAD_DIR` to use another local directory. That
directory is not automatically persistent on free/ephemeral hosts. The current
storage protocol can support a future object-storage adapter, but no cloud
adapter is implemented or configured. Never expose the local upload directory
as a public static directory.

### Free-tier compatibility (reviewed 2026-11-27)

- Render offers free static sites and web services, but its free web services
  sleep after 15 minutes and can take about a minute to wake; their files are
  ephemeral. Free Render Postgres is limited to 1 GB, expires after 30 days,
  and does not include backups. Render explicitly says free instances are not
  for production. See [Render free-instance limits](https://render.com/docs/free).
- Neon Free is $0, with 1 GB per project and 100 compute-unit hours per project;
  compute scales to zero after five minutes, with a six-hour history window
  and one manual snapshot. This may suit a demo, but is not a replacement for
  independently retained, tested production backups. See
  [Neon pricing](https://neon.com/pricing).
- Vercel Hobby includes free static hosting, but a Vercel frontend and a
  separate provider's default API hostname are cross-site for the current
  cookie policy. Use compatible custom same-site domains or a deliberately
  tested same-origin proxy/rewrite; none is configured here. See
  [Vercel pricing](https://vercel.com/pricing).
- Cloudflare R2 currently includes 10 GB-month of Standard storage, 1 million
  Class A operations, 10 million Class B operations, and free egress. It is a
  candidate for a future adapter, not a working storage backend in this
  application. See [R2 pricing](https://developers.cloudflare.com/r2/pricing/).
- Railway Free includes $1/month of usage credit and services sleep after
  roughly 5-10 minutes without outbound traffic. Database templates use the
  limited service resources/credit; managed database plans start on Hobby. It
  is not a dependable always-on free production backend. See
  [Railway pricing](https://railway.com/pricing).

**Conclusion:** a durable, backed-up, always-on deployment is not available
from the reviewed free plans as a complete drop-in stack. Free tiers may be
used for manual previews with the limits above, but do not use expiring or
ephemeral services for user records or uploaded files.

### Backup and recovery

Back up PostgreSQL and the corresponding upload objects together. A database
backup alone contains file metadata, not file contents. For a consistent
snapshot, pause uploads/writes, capture the database, and copy the complete
`COLLABSPACE_UPLOAD_DIR` (or future object-store bucket snapshot/version) before
resuming writes. Store backups away from the application host and test restores
regularly.

PowerShell examples below use placeholders and prompt for the database
password; do not put credentials in the command line or commit them:

```powershell
$DbHost = '<db-host>'
$DbUser = '<db-user>'
$DbName = '<db-name>'
New-Item -ItemType Directory -Force .\backups | Out-Null
pg_dump --host $DbHost --username $DbUser --dbname $DbName --format custom --file .\backups\collabspace.dump
```

Restore into a new, empty recovery database first; do not use `--clean` against
an existing database:

```powershell
$RestoreDb = 'collabspace_restore_test'
createdb --host $DbHost --username $DbUser $RestoreDb
pg_restore --exit-on-error --no-owner --host $DbHost --username $DbUser --dbname $RestoreDb .\backups\collabspace.dump
```

Restore the matching upload-directory snapshot to the configured path, then
verify that file metadata keys resolve to objects and that authorized downloads
work. For a failed migration, stop application writes, preserve logs, and
restore the database and matching file snapshot into an isolated recovery
environment. Validate it before switching service configuration. Do not
automatically downgrade: existing migration downgrades can remove columns or
tables, and may discard data.

### Manual review checklist

- [ ] Sign up, log in, refresh, and log out.
- [ ] Review dashboard counts, recent projects, tasks, deadlines, and activity.
- [ ] Create, edit, open, and delete a project.
- [ ] Invite a member; accept/reject invitations; check owner/member/viewer permissions.
- [ ] Create, assign, edit, move, and delete tasks; verify progress.
- [ ] Send chat messages and refresh the workspace.
- [ ] Create, edit, and delete project notes.
- [ ] Upload, download, and delete an allowed file; test a rejected file type.
- [ ] Create/edit announcements and review the activity feed.
- [ ] Read and mark notifications; follow their project/task links.
- [ ] Review profile and settings.
- [ ] Verify protected routes after logout and session persistence after login.
- [ ] Check layout and navigation at mobile, tablet, and desktop widths.

For backend tests, install `requirements-dev.txt` and run `python -m pytest`
from `backend`. Frontend tests and checks are `npm test`, `npm run lint`, and
`npm run build` from `frontend`. Check migration state with
`python -m alembic current` and metadata drift with `python -m alembic check`
from `backend`.

## Task planning and live collaboration

The project Tasks tab includes Board, List and Calendar views. Select a date's plus button to prefill a deadline. Add up to 50 checklist items in the task editor. Open Details & comments to discuss a task. Project viewers can read discussions but cannot post. In Chat, type @ and choose a teammate to insert an @email mention. Separate the mention from other text with spaces.

### Local development without PostgreSQL

After installing the backend requirements in .venv311, run this from the project root in PowerShell.

~~~powershell
.\backend\start-local.ps1
~~~

In a second terminal run the frontend.

~~~powershell
Set-Location frontend
$env:VITE_API_URL = 'http://localhost:8000'
npm.cmd run dev -- --port 5173 --strictPort
~~~

Use http://localhost:5173 and create a local account. This mode stores a separate SQLite database at backend/collabspace-local.db and files in backend/uploads/local. Both paths are ignored by Git. It does not import or overwrite PostgreSQL records.

### Existing installations

Install updated requirements and run alembic upgrade head against the intended database before starting the new backend. Revision 20261226_06 adds a JSON checklist column and a task_comments table. Back up data before downgrading because downgrade removes both.

For immediate updates run one API worker with WebSocket upgrades enabled on /api/live. The in-memory event registry is per process. Multiple workers would need shared event delivery for consistent presence and live updates. The socket uses the existing session cookie and allowed origin. Message and comment content is fetched through authenticated HTTP requests. Notifications and comment threads periodically refresh, and project chat polls during socket outages.

## Account settings, analytics and workflow checks

See the [Phase 5 and 6 report](docs/phase-5-6.md) for the account migration, optional SMTP setup, local containers, test results and repeatable two-account checks. Run Alembic through 20261226_07 before starting this version.
