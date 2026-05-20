# Team Task Manager (Full-Stack)
- Authentication (Signup/Login)
- Role-based access (`admin` / `member`)
- Project and team management
- Task creation, assignment, status tracking
- Dashboard summary including overdue tasks

## Tech Stack
- Node.js + Express
- SQLite (`better-sqlite3`)
- JWT auth
- Vanilla HTML/CSS/JS frontend

## Quick Start
1. Install dependencies:
   ```bash
   npm install
   ```
2. Set env (optional but recommended):
   ```bash
   # Windows PowerShell
   $env:JWT_SECRET="your-strong-secret"
   $env:PORT=3000
   ```
3. Run:
   ```bash
   npm run dev
   ```
4. Open:
   `http://localhost:3000`

## API Overview

### Auth
- `POST /api/auth/signup` `{name,email,password,role}`
- `POST /api/auth/login` `{email,password}`
- `GET /api/me`

### Users (Admin only)
- `GET /api/users`

### Projects
- `POST /api/projects` `{name,description}`
- `GET /api/projects`
- `POST /api/projects/:id/members` `{userId}`

### Tasks
- `POST /api/tasks` `{projectId,title,description,assignedTo,status,dueDate}`
- `GET /api/tasks?projectId=1`
- `PATCH /api/tasks/:id` partial update

### Dashboard
- `GET /api/dashboard`

## Role Rules
- `admin`: can see all projects/tasks and list users.
- `member`: can access only projects where they are added as member.
- Task assignment validates that `assignedTo` belongs to the same project.
