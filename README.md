CollabSpace
===========

CollabSpace gives student teams and hackathon groups one place to plan a project, share work, and follow decisions from the first idea to the final submission.

## What we built

We built a shared workspace for each project using **React** for the interface and **FastAPI** for the backend. Teams can see who owns each task, when it is due, and what still needs review. Discussions and files stay with the project, so someone joining midway can catch up without searching through separate chats and folders.

For example, a teammate can upload a prototype, move its task to **Review**, and ask for feedback in the task comments. When the team marks the task **Completed**, the project progress updates automatically.

## What's included

| Area | What you can do |
| --- | --- |
| Dashboard and My Tasks | Find recent projects, upcoming deadlines, and work assigned to you across projects. |
| Project workspace | Invite registered teammates and manage owner, member, and viewer permissions. |
| Task planning | Assign tasks, set priorities, add checklists, and switch between board, list, and calendar views. |
| Collaboration | Chat in real time, mention teammates, comment on tasks, and share notes, files, and announcements. |
| Activity and notifications | Follow project changes, respond to invitations, and track unread updates. |
| Analytics | Review weekly completions, overdue work, and team workload. Export a CSV or print a report. |
| Account security | Change passwords and manage sessions. Email verification, recovery, and two-step sign-in require a mail server. |

## Repository structure

```text
CollabSpace/
├── frontend/                 React web app
│   ├── public/               Static icons and favicon
│   ├── src/                  Pages, components, and API clients
│   ├── index.html            HTML entry point
│   ├── package.json          Dependencies and npm commands
│   ├── package-lock.json     Exact dependency versions
│   ├── vite.config.js        Development, build, and test settings
│   └── eslint.config.js      Code quality rules
├── backend/                  FastAPI server
│   ├── app/                  API routes, data models, and business logic
│   ├── alembic/              Database migration scripts
│   ├── alembic.ini           Migration configuration
│   ├── tests/                Automated backend tests
│   ├── check_workflow.py     Two-account integration check
│   ├── requirements.txt      Application dependencies
│   ├── requirements-dev.txt  Additional testing dependencies
│   └── start-local.ps1       Starts the API with SQLite
├── docs/                     Engineering reports and UI concepts
├── .github/workflows/
│   └── checks.yml            Frontend, backend, and container checks
├── compose.yaml              Runs the web app, API, and PostgreSQL together
└── README.md                 Project overview and run commands
```

Both [frontend](frontend) and [backend](backend) include a `.env.example` for configuration and a `Dockerfile` for building the service.

<details>
<summary><strong>Frontend file guide · frontend/src</strong></summary>

```text
frontend/src/
├── main.jsx                  Mounts React in the browser
├── App.jsx                   Defines routes and the shared page layout
├── index.css                 Global styles, colors, and typography
├── App.css                   Page layouts and component styles
├── workspace.css             Dashboard, task views, analytics, and settings styles
├── auth/
│   ├── AuthContext.js        Defines the shared authentication context
│   ├── AuthContext.jsx       Manages sign-in, sign-out, and session refresh
│   ├── RouteGuards.jsx       Controls access to public and protected pages
│   └── useAuth.js            Gives components access to the current session
├── components/
│   ├── Navbar.jsx            Page title, profile, and unread notifications
│   ├── Sidebar.jsx           Workspace navigation and sign-out
│   ├── Projectcard.jsx       Project summary, members, and progress
│   ├── ConfirmDialog.jsx     Confirmation before actions such as deletion
│   ├── PageStates.jsx        Page headings, loading, empty, and error states
│   ├── Icon.jsx              Shared interface icons
│   ├── ToastContext.js       Exposes the notification function
│   └── ToastProvider.jsx     Displays temporary success and error messages
├── pages/
│   ├── AuthPreview.jsx       Sign-in and registration forms
│   ├── Recover.jsx           Password recovery using an email code
│   ├── Dashboard.jsx         Workspace summary and upcoming deadlines
│   ├── Projects.jsx          Project search, filtering, and creation
│   ├── ProjectWorkspace.jsx  Loads a project and selects its active tab
│   ├── MyTasks.jsx           Tasks assigned to the signed-in user
│   ├── Analytics.jsx         Workload charts and report exports
│   ├── Notifications.jsx     Invitations, updates, and read status
│   ├── Profile.jsx           Account details
│   ├── Settings.jsx          Password, email verification, and sessions
│   └── workspace/            Individual project tabs and task tools
├── data/projects.js          Sample project data
└── utils/
    ├── api.js                HTTP requests, CSRF tokens, and session retries
    ├── live.js               WebSocket subscriptions and reconnection
    ├── datetime.js           Date parsing and local time formatting
    └── storage.js            Browser storage helpers
```

Frontend tests live beside the code they cover in `*.test.jsx` and `*.test.js` files.

</details>

<details>
<summary><strong>Project workspace file guide · frontend/src/pages/workspace</strong></summary>

```text
workspace/
├── OverviewSection.jsx       Project summary and progress
├── TasksSection.jsx          Task editor, board, list, and filters
├── TaskCalendar.jsx          Monthly view and scheduling by date
├── TaskThread.jsx            Task details, checklist, and comments
├── DiscussionSection.jsx     Chat, mentions, presence, and typing indicators
├── MembersSection.jsx        Invitations, roles, and membership
├── NotesSection.jsx          Shared project notes
├── FilesSection.jsx          File uploads, downloads, and removal
├── AnnouncementsSection.jsx  Team announcements
├── ActivitySection.jsx       Project history
├── SettingsSection.jsx       Project details and deletion
└── progress.js               Status labels and task completion calculations
```

</details>

<details>
<summary><strong>Backend file guide · backend/app</strong></summary>

```text
backend/app/
├── main.py                   Creates the API, registers routes, and serves health checks
├── database.py               Reads configuration and manages database connections
├── storage.py                Stores uploads and handles file deletion and recovery
├── core/security.py          Hashes and verifies passwords
├── dependencies/
│   ├── auth.py               Checks sessions, CSRF tokens, and project permissions
│   └── rate_limit.py         Limits repeated authentication requests
├── routers/
│   ├── auth.py               Registration, login, refresh, and logout
│   ├── account.py            Password changes, recovery codes, and session management
│   ├── users.py              Access to the signed-in user's profile
│   ├── projects.py           Project creation, listing, editing, and deletion
│   ├── tasks.py              Tasks, assignments, comments, and project progress
│   ├── collaboration.py      Chat, notes, files, announcements, and invitations
│   ├── dashboard.py          Summary counts, deadlines, and analytics
│   ├── activity.py           Paginated project history
│   ├── notifications.py      Notification lists, unread counts, and read status
│   └── live.py               WebSocket updates, presence, and typing signals
├── models/                   SQLAlchemy database tables
├── schemas/                  Pydantic request validation and response formats
└── services/
    ├── activity.py           Records project events
    └── notifications.py      Creates notifications for affected users
```

| Database model files | Records stored |
| --- | --- |
| `user.py`, `auth_session.py`, `account_code.py` | Accounts, active sessions, and single-use email codes |
| `project.py`, `project_member.py`, `project_invitation.py` | Project details, membership roles, and invitations |
| `task.py`, `task_comment.py` | Assignments, deadlines, status, checklists, and task discussions |
| `message.py`, `note.py`, `announcement.py`, `file.py` | Chat messages, shared notes, announcements, and file metadata |
| `project_activity.py`, `notification.py` | Project history and personal notifications |

For example, when you move a task on the board, `TasksSection.jsx` calls `api.js`. The backend checks permissions in `dependencies/auth.py`, updates the task in `routers/tasks.py`, and records the change through `services/activity.py`.

</details>

## How to run

With dependencies installed and the Python environment in `backend/.venv311`, open two PowerShell terminals in the repository root.

**Terminal 1 · Backend**

```powershell
.\backend\start-local.ps1
```

**Terminal 2 · Frontend**

```powershell
Set-Location frontend
npm.cmd run dev -- --port 5173 --strictPort
```

Open [CollabSpace](http://localhost:5173). The backend launcher uses SQLite and applies database migrations automatically.
