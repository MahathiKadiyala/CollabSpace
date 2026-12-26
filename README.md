# CollabSpace

CollabSpace helps student teams and hackathon groups plan projects, divide work, and discuss decisions in one shared workspace. Each project has its own tasks, chat, files, notes, announcements, and activity history.

[Quick start](#quick-start) · [First project](#first-project) · [Database options](#database-options) · [Configuration](#configuration) · [Tests](#tests) · [Troubleshooting](#troubleshooting)

## What you can do

| Area | Features |
| --- | --- |
| Dashboard | See recent projects, personal priorities, upcoming deadlines, and team activity. |
| Task planning | Switch between a Kanban board, grouped list, and monthly calendar. Assign work, set priorities, add checklist items, and discuss each task. |
| Collaboration | Chat with teammates, see who is online or typing, mention a member, and share notes, files, and announcements. |
| Notifications | Respond to invitations, follow links to updates, and mark notifications as read. |
| Analytics | Review six weeks of task completions, team workload, overdue tasks, and project progress. Export CSV or use the browser's print dialog to save a PDF. |
| Account security | Change your password, review sessions, and sign out other devices. Email verification, recovery, and two-step sign-in require SMTP. |

<details>
<summary>View dashboard and task list design concepts</summary>

These mockups illustrate the design direction. The current interface differs in some details.

![Dashboard concept showing project progress and upcoming work](docs/ui/dashboard.png)

![Task list concept showing priorities, assignees, and deadlines](docs/ui/tasks.png)

</details>

## Quick start

The simplest setup uses **SQLite and two PowerShell terminals**. You can try the core workflow without Docker, PostgreSQL, or a mail server.

Install Git, Python 3.11, and Node.js 22.12 or later with npm. Clone the repository once, or open your existing checkout.

~~~powershell
git clone https://github.com/MahathiKadiyala/CollabSpace.git
Set-Location CollabSpace
~~~

### 1. Start the API

Run from the repository root. The launcher expects a virtual environment named `backend/.venv311`. Skip the first command if that environment already works.

~~~powershell
python -m venv backend/.venv311
.\backend\.venv311\Scripts\python.exe -m pip install -r backend/requirements-dev.txt
.\backend\start-local.ps1
~~~

The [launcher](backend/start-local.ps1) applies migrations and starts FastAPI. It keeps the SQLite database in `backend/collabspace-local.db` and uploads in `backend/uploads/local/`. Your PostgreSQL records stay separate.

### 2. Start the web app

Open a second PowerShell terminal at the repository root.

~~~powershell
Set-Location frontend
npm.cmd ci
$env:VITE_API_URL = 'http://localhost:8000'
npm.cmd run dev -- --port 5173 --strictPort
~~~

Open **[CollabSpace](http://localhost:5173)** and create an account. Use `localhost` consistently in both URLs so the browser sends the session cookies correctly. Press Ctrl+C in each terminal to stop the app.

| Local endpoint | Purpose |
| --- | --- |
| [Web app](http://localhost:5173) | Sign in and open your workspace |
| [API documentation](http://localhost:8000/docs) | Explore FastAPI routes and request schemas |
| [Liveness](http://localhost:8000/api/health) | Check whether the API process responds |
| [Readiness](http://localhost:8000/api/health/ready) | Check whether the API can query its database |

## First project

1. Open **Projects** and select **New project**. Give the project a name and deadline.
2. Ask a teammate to register. In **Members**, invite their registered email address and choose a role. They can accept in **Notifications** without email delivery.
3. In **Tasks**, create a task, assign it, and set a deadline. In **Calendar**, select the plus button on a date to prefill the deadline.
4. Move the task through **To do → In progress → Review → Completed**. Open **Details & comments** to discuss it. Project progress updates as tasks are completed.
5. In **Chat**, type `@` and choose a teammate. Leave a space after the inserted mention. Check **Analytics** to see workload and completion activity.

To try both sides of an invitation on one computer, open the second account in a private browser window.

| Role | Access |
| --- | --- |
| Owner | Manage project settings, invitations, roles, and deletion. Participate in all project work. |
| Member | Create and update tasks, comment, chat, and contribute shared content. |
| Viewer | Read project content and discussions with read-only access. |

## Database options

Choose **one** setup. SQLite, standalone PostgreSQL, and Docker Compose each have their own data.

### PostgreSQL

Use an empty PostgreSQL database and a user with permission to create tables. After installing the Python dependencies in the quick start, run these commands from the repository root.

~~~powershell
Set-Location backend
if (-not (Test-Path .env)) { Copy-Item .env.example .env }
~~~

Edit `DATABASE_URL` in `backend/.env` to point to your database. Replace the example credentials before continuing. For an existing database, read [Migration and backup safety](#migration-and-backup-safety) first.

~~~powershell
.\.venv311\Scripts\python.exe -m alembic upgrade head
.\.venv311\Scripts\python.exe -m uvicorn app.main:app --reload
~~~

Start the web app as described in the quick start. Running Uvicorn directly leaves schema changes to Alembic.

### Docker Compose

The [Compose file](compose.yaml) defines a local development stack with PostgreSQL 17, FastAPI, and Vite. Stop any other processes using ports 5173 and 8000. Set `COLLAB_DB_PASSWORD` in your shell to a private alphanumeric value and keep it for future starts with the same database volume.

~~~powershell
docker compose config --quiet
docker compose up --build
~~~

Open [the web app](http://localhost:5173). Use `docker compose down` to stop the stack and retain its database and upload volumes.

## Configuration

Use the [backend example](backend/.env.example) and [frontend example](frontend/.env.example) as templates. Keep credentials out of Git. Vite embeds `VITE_*` values in public browser assets.

| Variable | Purpose |
| --- | --- |
| `DATABASE_URL` | SQLAlchemy connection URL. PostgreSQL uses the `postgresql+psycopg2` driver. |
| `FRONTEND_URL`, `CORS_ORIGINS` | Frontend URL and comma-separated list of exact trusted origins. Use `http://localhost:5173` locally. |
| `VITE_API_URL` | API origin used by the browser. Development defaults to `http://localhost:8000`. |
| `SESSION_COOKIE_SECURE`, `SESSION_TTL_SECONDS` | Use `false` for local HTTP. Sessions default to seven days. |
| `COLLABSPACE_UPLOAD_DIR` | Private file storage directory. The default is `backend/uploads/`. Uploads have a 25 MiB limit and an extension allowlist. |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_FROM` | Optional email delivery using implicit TLS, normally on port 465. |
| `SMTP_USER`, `SMTP_PASSWORD` | Mail server credentials when authentication is required. |

Verify delivery before enabling two-step sign-in. Email codes expire after ten minutes.

<details>
<summary>Runtime and security notes</summary>

- FastAPI uses Argon2 password hashes and HttpOnly session cookies. State-changing requests must pass origin and CSRF checks.
- Run a single API worker for live updates through `/api/live`. WebSocket subscriptions and rate limits are held in process memory. Multiple workers would need shared event delivery and coordinated rate limiting.
- Sign-in allows 10 attempts per client IP per rolling minute. Registration allows five. The counters reset on process restart.
- Production mode requires PostgreSQL, secure cookies, and trusted HTTPS origins. Use compatible same-site frontend and API hostnames. The frontend build requires a non-local HTTPS API origin.
- PostgreSQL pool defaults are five connections plus five overflow connections per worker. Allow room for migrations and administrative connections. See [database configuration](backend/app/database.py) for timeout and pool settings.

</details>

## Tests

Run each block from the repository root with the quick-start dependencies installed.

**Backend**

~~~powershell
Set-Location backend
.\.venv311\Scripts\python.exe -m pytest -q
.\.venv311\Scripts\python.exe -m pip check
~~~

**Frontend**

~~~powershell
Set-Location frontend
npm.cmd run lint
npm.cmd test
$env:VITE_API_URL = 'https://api.example.com'
npm.cmd run build
~~~

The example HTTPS origin is for compilation checks only. Use the actual API origin for a working build. Set the variable back to the local API URL before starting development in that terminal.

**Two-account integration check**

[check_workflow.py](backend/check_workflow.py) runs migrations and creates accounts. Use a disposable database named `collabspace_test*`. It checks invitations, permissions, task transitions, analytics, live chat, notifications, file transfers, deletion, and logout. The [workflow report](docs/phase-5-6.md) includes a repeatable SQLite example.

[GitHub Actions](.github/workflows/checks.yml) defines checks for the backend, PostgreSQL workflow, frontend, and container startup. It has no deployment job.

## Migration and backup safety

- Before upgrading an existing database, pause writes and back up both the database and its matching upload directory. File contents are stored separately from database metadata.
- From `backend/`, use `python -m alembic current` and `python -m alembic heads` with the project environment active. Rehearse upgrades on a restored copy.
- **If a populated database has no Alembic revision, stop before upgrading.** The initial migration creates tables. Compare the schema with the [migration history](backend/alembic/versions) on an isolated copy before adopting a revision. Stamping only changes the revision record.
- Restore into a new database and verify authorized file downloads before switching over. Downgrades can discard data.

<details>
<summary>PostgreSQL backup and restore example</summary>

Use PostgreSQL client tools and a private backup location outside the repository. Replace the placeholders and enter credentials when prompted. Copy the matching upload directory while writes are paused.

~~~powershell
$DbHost = '<db-host>'
$DbUser = '<db-user>'
$DbName = '<db-name>'
$Dump = Join-Path $HOME 'collabspace-backup.dump'
pg_dump --host $DbHost --username $DbUser --dbname $DbName --format custom --file $Dump
~~~

Restore into a new, empty recovery database.

~~~powershell
$RestoreDb = 'collabspace_restore_test'
createdb --host $DbHost --username $DbUser $RestoreDb
pg_restore --exit-on-error --no-owner --host $DbHost --username $DbUser --dbname $RestoreDb $Dump
~~~

</details>

## Troubleshooting

| Symptom | What to check |
| --- | --- |
| Sign-in fails or the browser reports an invalid origin | Use `localhost` for both services. Match the web app's scheme, hostname, and port to `CORS_ORIGINS`. |
| API readiness returns 503 | Check the database service and connection URL. The SQLite launcher can run independently of PostgreSQL. |
| The app reports missing tables or columns | Confirm which database the API uses and inspect its migration revision before upgrading. |
| An invitation cannot find a teammate | Confirm the teammate has registered with that email in the same environment. |
| Email codes are unavailable | Check SMTP settings and mail delivery. In-app project invitations work independently. |

## Repository guide

| Path | Contents |
| --- | --- |
| [frontend/src](frontend/src) | React pages, components, routing, authentication, and API client |
| [frontend/src/pages/workspace](frontend/src/pages/workspace) | Project board, calendar, chat, files, and other workspace sections |
| [backend/app](backend/app) | FastAPI routes, SQLAlchemy models, Pydantic schemas, and services |
| [backend/alembic](backend/alembic) | Database migration scripts |
| [backend/tests](backend/tests) | Pytest coverage for authentication, permissions, collaboration, and storage |
| [docs](docs) | Engineering reports and UI concepts |
