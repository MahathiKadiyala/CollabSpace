# CollabSpace

CollabSpace is a React and FastAPI app for teams to manage projects, track tasks, chat, and share files.

## Repository structure

```text
CollabSpace/
├── backend/
│   ├── app/             FastAPI routes, models, and services
│   ├── alembic/         Database migrations
│   ├── tests/           Backend tests
│   └── start-local.ps1  Local API launcher with SQLite
├── frontend/
│   └── src/             React pages, components, and API client
├── docs/                Project documentation
└── compose.yaml         Docker Compose configuration
```

## Local setup

Install Git, Python 3.11, and Node.js 22.12+ with npm. Use two PowerShell terminals.

**1. Clone the repository and start the backend**

```powershell
git clone https://github.com/MahathiKadiyala/CollabSpace.git
Set-Location CollabSpace
python -m venv backend/.venv311
.\backend\.venv311\Scripts\python.exe -m pip install -r backend/requirements.txt
.\backend\start-local.ps1
```

The launcher sets up SQLite automatically. Leave this terminal running.

**2. Start the frontend**

Open the second terminal in the `CollabSpace` folder.

```powershell
Set-Location frontend
npm.cmd ci
npm.cmd run dev -- --port 5173 --strictPort
```

Open [http://localhost:5173](http://localhost:5173) and create an account.
