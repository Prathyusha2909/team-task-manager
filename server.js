const express = require("express");
const jwt = require("jsonwebtoken");
const bcrypt = require("bcryptjs");
const Database = require("better-sqlite3");
const path = require("path");

const app = express();
const PORT = process.env.PORT || 3000;
const JWT_SECRET = process.env.JWT_SECRET || "change-me-in-production";
const db = new Database(path.join(__dirname, "data.db"));

app.use(express.json());
app.use(express.static(path.join(__dirname, "public")));

db.exec(`
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  email TEXT UNIQUE NOT NULL,
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('admin', 'member')),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS projects (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  description TEXT,
  owner_id INTEGER NOT NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (owner_id) REFERENCES users(id)
);

CREATE TABLE IF NOT EXISTS project_members (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  project_id INTEGER NOT NULL,
  user_id INTEGER NOT NULL,
  UNIQUE(project_id, user_id),
  FOREIGN KEY (project_id) REFERENCES projects(id),
  FOREIGN KEY (user_id) REFERENCES users(id)
);

CREATE TABLE IF NOT EXISTS tasks (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  project_id INTEGER NOT NULL,
  title TEXT NOT NULL,
  description TEXT,
  assigned_to INTEGER,
  status TEXT NOT NULL CHECK (status IN ('todo', 'in_progress', 'done')) DEFAULT 'todo',
  due_date TEXT,
  created_by INTEGER NOT NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (project_id) REFERENCES projects(id),
  FOREIGN KEY (assigned_to) REFERENCES users(id),
  FOREIGN KEY (created_by) REFERENCES users(id)
);
`);

function signToken(user) {
  return jwt.sign(
    { id: user.id, email: user.email, role: user.role, name: user.name },
    JWT_SECRET,
    { expiresIn: "7d" }
  );
}

function auth(req, res, next) {
  const h = req.headers.authorization || "";
  const token = h.startsWith("Bearer ") ? h.slice(7) : null;
  if (!token) return res.status(401).json({ error: "Missing token" });
  try {
    req.user = jwt.verify(token, JWT_SECRET);
    next();
  } catch {
    return res.status(401).json({ error: "Invalid token" });
  }
}

function requireAdmin(req, res, next) {
  if (req.user.role !== "admin") {
    return res.status(403).json({ error: "Admin only" });
  }
  next();
}

function validateEmail(email) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(email || "").trim());
}

function canAccessProject(userId, role, projectId) {
  if (role === "admin") return true;
  const row = db
    .prepare(
      "SELECT 1 FROM project_members WHERE project_id = ? AND user_id = ? LIMIT 1"
    )
    .get(projectId, userId);
  return !!row;
}

app.post("/api/auth/signup", (req, res) => {
  const { name, email, password, role } = req.body || {};
  if (!name || !email || !password || !role) {
    return res.status(400).json({ error: "name, email, password, role required" });
  }
  if (!validateEmail(email)) return res.status(400).json({ error: "Invalid email" });
  if (String(password).length < 6) {
    return res.status(400).json({ error: "Password must be at least 6 chars" });
  }
  if (!["admin", "member"].includes(role)) {
    return res.status(400).json({ error: "role must be admin or member" });
  }

  const exists = db.prepare("SELECT id FROM users WHERE email = ?").get(email.trim());
  if (exists) return res.status(409).json({ error: "Email already in use" });

  const hash = bcrypt.hashSync(password, 10);
  const info = db
    .prepare("INSERT INTO users (name, email, password_hash, role) VALUES (?, ?, ?, ?)")
    .run(name.trim(), email.trim().toLowerCase(), hash, role);
  const user = db
    .prepare("SELECT id, name, email, role FROM users WHERE id = ?")
    .get(info.lastInsertRowid);
  return res.status(201).json({ user, token: signToken(user) });
});

app.post("/api/auth/login", (req, res) => {
  const { email, password } = req.body || {};
  if (!email || !password) return res.status(400).json({ error: "email and password required" });
  const user = db.prepare("SELECT * FROM users WHERE email = ?").get(String(email).trim().toLowerCase());
  if (!user) return res.status(401).json({ error: "Invalid credentials" });
  if (!bcrypt.compareSync(password, user.password_hash)) {
    return res.status(401).json({ error: "Invalid credentials" });
  }
  const safeUser = { id: user.id, name: user.name, email: user.email, role: user.role };
  return res.json({ user: safeUser, token: signToken(safeUser) });
});

app.get("/api/me", auth, (req, res) => {
  const user = db.prepare("SELECT id, name, email, role FROM users WHERE id = ?").get(req.user.id);
  return res.json({ user });
});

app.get("/api/users", auth, requireAdmin, (_req, res) => {
  const users = db
    .prepare("SELECT id, name, email, role, created_at FROM users ORDER BY created_at DESC")
    .all();
  res.json({ users });
});

app.post("/api/projects", auth, (req, res) => {
  const { name, description } = req.body || {};
  if (!name) return res.status(400).json({ error: "name required" });
  const info = db
    .prepare("INSERT INTO projects (name, description, owner_id) VALUES (?, ?, ?)")
    .run(name.trim(), description || null, req.user.id);
  db.prepare("INSERT OR IGNORE INTO project_members (project_id, user_id) VALUES (?, ?)")
    .run(info.lastInsertRowid, req.user.id);
  const project = db.prepare("SELECT * FROM projects WHERE id = ?").get(info.lastInsertRowid);
  return res.status(201).json({ project });
});

app.get("/api/projects", auth, (req, res) => {
  const projects =
    req.user.role === "admin"
      ? db.prepare("SELECT * FROM projects ORDER BY created_at DESC").all()
      : db
          .prepare(
            `SELECT p.* FROM projects p
             INNER JOIN project_members pm ON pm.project_id = p.id
             WHERE pm.user_id = ?
             ORDER BY p.created_at DESC`
          )
          .all(req.user.id);
  return res.json({ projects });
});

app.post("/api/projects/:id/members", auth, (req, res) => {
  const projectId = Number(req.params.id);
  const { userId } = req.body || {};
  if (!Number.isInteger(projectId)) return res.status(400).json({ error: "Invalid project id" });

  const project = db.prepare("SELECT * FROM projects WHERE id = ?").get(projectId);
  if (!project) return res.status(404).json({ error: "Project not found" });

  if (req.user.role !== "admin" && project.owner_id !== req.user.id) {
    return res.status(403).json({ error: "Only admin or project owner can add members" });
  }

  const user = db.prepare("SELECT id FROM users WHERE id = ?").get(userId);
  if (!user) return res.status(404).json({ error: "User not found" });

  db.prepare("INSERT OR IGNORE INTO project_members (project_id, user_id) VALUES (?, ?)")
    .run(projectId, userId);
  return res.status(201).json({ success: true });
});

app.post("/api/tasks", auth, (req, res) => {
  const { projectId, title, description, assignedTo, status, dueDate } = req.body || {};
  if (!projectId || !title) return res.status(400).json({ error: "projectId and title required" });
  if (!canAccessProject(req.user.id, req.user.role, Number(projectId))) {
    return res.status(403).json({ error: "No access to project" });
  }
  if (status && !["todo", "in_progress", "done"].includes(status)) {
    return res.status(400).json({ error: "Invalid status" });
  }
  if (assignedTo) {
    const member = db
      .prepare("SELECT 1 FROM project_members WHERE project_id = ? AND user_id = ?")
      .get(projectId, assignedTo);
    if (!member) return res.status(400).json({ error: "assignedTo must be project member" });
  }
  const info = db
    .prepare(
      `INSERT INTO tasks (project_id, title, description, assigned_to, status, due_date, created_by)
       VALUES (?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      projectId,
      title.trim(),
      description || null,
      assignedTo || null,
      status || "todo",
      dueDate || null,
      req.user.id
    );
  const task = db.prepare("SELECT * FROM tasks WHERE id = ?").get(info.lastInsertRowid);
  return res.status(201).json({ task });
});

app.get("/api/tasks", auth, (req, res) => {
  const projectId = Number(req.query.projectId);
  if (!projectId) return res.status(400).json({ error: "projectId query required" });
  if (!canAccessProject(req.user.id, req.user.role, projectId)) {
    return res.status(403).json({ error: "No access to project" });
  }
  const tasks = db
    .prepare(
      `SELECT t.*, u.name as assigned_to_name
       FROM tasks t
       LEFT JOIN users u ON u.id = t.assigned_to
       WHERE t.project_id = ?
       ORDER BY t.created_at DESC`
    )
    .all(projectId);
  return res.json({ tasks });
});

app.patch("/api/tasks/:id", auth, (req, res) => {
  const taskId = Number(req.params.id);
  const task = db.prepare("SELECT * FROM tasks WHERE id = ?").get(taskId);
  if (!task) return res.status(404).json({ error: "Task not found" });
  if (!canAccessProject(req.user.id, req.user.role, task.project_id)) {
    return res.status(403).json({ error: "No access to project" });
  }

  const next = {
    title: req.body.title ?? task.title,
    description: req.body.description ?? task.description,
    assigned_to: req.body.assignedTo ?? task.assigned_to,
    status: req.body.status ?? task.status,
    due_date: req.body.dueDate ?? task.due_date
  };

  if (!["todo", "in_progress", "done"].includes(next.status)) {
    return res.status(400).json({ error: "Invalid status" });
  }

  db.prepare(
    "UPDATE tasks SET title = ?, description = ?, assigned_to = ?, status = ?, due_date = ? WHERE id = ?"
  ).run(next.title, next.description, next.assigned_to, next.status, next.due_date, taskId);

  const updated = db.prepare("SELECT * FROM tasks WHERE id = ?").get(taskId);
  return res.json({ task: updated });
});

app.get("/api/dashboard", auth, (req, res) => {
  const scope = req.user.role === "admin"
    ? ""
    : "WHERE t.project_id IN (SELECT project_id FROM project_members WHERE user_id = ?)";
  const args = req.user.role === "admin" ? [] : [req.user.id];

  const rows = db
    .prepare(`SELECT status, COUNT(*) as count FROM tasks t ${scope} GROUP BY status`)
    .all(...args);
  const overdue = db
    .prepare(
      `SELECT COUNT(*) as count FROM tasks t
       ${scope ? `${scope} AND` : "WHERE"} due_date IS NOT NULL
       AND date(due_date) < date('now') AND status != 'done'`
    )
    .get(...args);

  const summary = { todo: 0, in_progress: 0, done: 0, overdue: overdue.count };
  for (const r of rows) summary[r.status] = r.count;
  return res.json({ summary });
});

app.get("*", (_req, res) => {
  res.sendFile(path.join(__dirname, "public", "index.html"));
});

app.listen(PORT, () => {
  console.log(`Server running on http://localhost:${PORT}`);
});
