# CollabSpace development report

Phases 1 and 2 | Local changes based on f80e671

## Phase 1 — reliability

- Project deletion now moves uploads to temporary storage before deleting database records. A failed commit restores staged files. A successful commit purges them. Failed purges are logged. A process crash can still require manual storage reconciliation.
- Local uploads and the new Python 3.11 environment are ignored by Git. Existing uploads and older environments were preserved. No historical orphan cleanup was run.
- Notifications display 25 records per page with Older and Newer controls. The global unread count keeps Mark all as read available when unread items fall outside the current page. Invitation updates match both kind and ID.
- Replaced deprecated HTTP 422 constants and added the test client dependency used by Starlette.

## Phase 2 — maintainability and performance

The 2,423-line project workspace now delegates to nine section modules and shared progress helpers. The existing task board already supports drag and drop. Keep that interaction when adding other views.

| Screen | Previous initial data requests | Current initial data requests |
| --- | --- | --- |
| Projects | One plus one per project | One, with up to four avatar names and a total per project |
| My tasks | Two plus one per relevant shared project | Two, including write permissions |

These counts describe page data loaders by code inspection. They exclude the application shell, polling and development-mode re-renders. Backend authorization still controls writes.

Project and task list APIs accept optional limit and offset. Projects support search and sorting by name or newest. Tasks support task_status and sorting by deadline or newest. Existing project and task screens still fetch full lists for local filtering. Notifications use server paging. Offset pages can shift as updates arrive.

## Verification

47 backend tests passed against isolated SQLite, including project deletion rollback, successful purge, member previews and paging. 30 frontend tests passed, including unread items beyond the first page. ESLint and Vite production compilation passed. The build used https://api.example.com as a temporary placeholder. No live PostgreSQL or authenticated browser session was tested. No schema migration was added.

From backend in PowerShell, run these commands to use the new environment.

~~~powershell
.\.venv311\Scripts\python.exe -m pytest -q
.\.venv311\Scripts\python.exe -m uvicorn app.main:app --reload
~~~

The server needs a configured database as described in the README. Local Python, FastAPI, PostgreSQL, React, Vite and local file storage require no paid cloud subscription. Hosted infrastructure and AI tool usage can have separate costs.

## UI concepts

These generated proposals use the React screen structure, DM Sans styling, purple accent and light surfaces from the project. They contain illustrative data. Search, filters and new views shown here are suggestions. They have not been added to the application.

### Dashboard

Reduce seven headline metrics to four. Put today's work beside project progress and move the remaining totals into detailed views. On phones, put today's tasks first and stack project rows underneath.

![Dashboard with four key metrics and a daily checklist](ui/dashboard.png)

### Workspace tasks

Offer this grouped list alongside the board. Preserve the existing Review status and all workspace tabs, including Notes, Announcements and Settings, even where the illustration simplifies them. Keep a keyboard-accessible status selector and text labels alongside priority colors. On narrow screens, move filters into a single panel.

![Project task list grouped by status](ui/tasks.png)
