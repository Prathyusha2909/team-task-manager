let token = localStorage.getItem("ttm_token") || "";
let user = JSON.parse(localStorage.getItem("ttm_user") || "null");
let projects = [];

function setPageMode(isAuthenticated) {
  const hero = document.getElementById("hero");
  if (!hero) return;
  hero.classList.toggle("hero-auth", !isAuthenticated);
  hero.classList.toggle("hero-app", isAuthenticated);
}

function setAuthView(mode) {
  const isLogin = mode === "login";
  document.getElementById("panelLogin")?.classList.toggle("active", isLogin);
  document.getElementById("panelSignup")?.classList.toggle("active", !isLogin);
  document.getElementById("tabLogin")?.classList.toggle("active", isLogin);
  document.getElementById("tabSignup")?.classList.toggle("active", !isLogin);
}

function setMsg(text, isErr = false) {
  const el = document.getElementById("msg");
  el.textContent = text;
  el.className = isErr ? "danger" : "muted";
}

async function api(path, method = "GET", body) {
  const res = await fetch(path, {
    method,
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {})
    },
    body: body ? JSON.stringify(body) : undefined
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || "Request failed");
  return data;
}

function setAuth(authData) {
  token = authData.token;
  user = authData.user;
  localStorage.setItem("ttm_token", token);
  localStorage.setItem("ttm_user", JSON.stringify(user));
}

function logout() {
  token = "";
  user = null;
  localStorage.removeItem("ttm_token");
  localStorage.removeItem("ttm_user");
  render();
}

async function signup() {
  try {
    const data = await api("/api/auth/signup", "POST", {
      name: document.getElementById("suName").value,
      email: document.getElementById("suEmail").value,
      password: document.getElementById("suPassword").value,
      role: document.getElementById("suRole").value
    });
    setAuth(data);
    await renderApp();
    setMsg("Signup successful");
  } catch (e) {
    setMsg(e.message, true);
  }
}

async function login() {
  try {
    const data = await api("/api/auth/login", "POST", {
      email: document.getElementById("liEmail").value,
      password: document.getElementById("liPassword").value
    });
    setAuth(data);
    await renderApp();
    setMsg("Login successful");
  } catch (e) {
    setMsg(e.message, true);
  }
}

function fillProjectSelect(id) {
  const sel = document.getElementById(id);
  sel.innerHTML = "";
  for (const p of projects) {
    const opt = document.createElement("option");
    opt.value = p.id;
    opt.textContent = `${p.id} - ${p.name}`;
    sel.appendChild(opt);
  }
}

async function createProject() {
  try {
    await api("/api/projects", "POST", {
      name: document.getElementById("pName").value,
      description: document.getElementById("pDesc").value
    });
    await renderApp();
    setMsg("Project created");
  } catch (e) {
    setMsg(e.message, true);
  }
}

async function addMember() {
  try {
    await api(`/api/projects/${document.getElementById("mProject").value}/members`, "POST", {
      userId: Number(document.getElementById("mUserId").value)
    });
    setMsg("Member added to project");
  } catch (e) {
    setMsg(e.message, true);
  }
}

async function createTask() {
  try {
    await api("/api/tasks", "POST", {
      projectId: Number(document.getElementById("tProject").value),
      title: document.getElementById("tTitle").value,
      description: document.getElementById("tDesc").value,
      assignedTo: Number(document.getElementById("tAssignedTo").value) || null,
      dueDate: document.getElementById("tDueDate").value || null,
      status: document.getElementById("tStatus").value
    });
    await loadTasks();
    setMsg("Task created");
  } catch (e) {
    setMsg(e.message, true);
  }
}

async function updateTaskStatus(taskId, status) {
  try {
    await api(`/api/tasks/${taskId}`, "PATCH", { status });
    await loadTasks();
  } catch (e) {
    setMsg(e.message, true);
  }
}

async function loadTasks() {
  const pid = document.getElementById("fProject").value;
  if (!pid) return;
  try {
    const { tasks } = await api(`/api/tasks?projectId=${pid}`);
    const list = document.getElementById("taskList");
    list.innerHTML = tasks.length ? "" : "<p class='muted'>No tasks yet</p>";
    for (const t of tasks) {
      const div = document.createElement("div");
      div.className = "task";
      div.innerHTML = `
        <strong>${t.title}</strong>
        <div class="muted">${t.description || ""}</div>
        <div>
          <span class="pill">${t.status}</span>
          <span class="pill">Assigned: ${t.assigned_to_name || "Unassigned"}</span>
          <span class="pill">Due: ${t.due_date || "-"}</span>
        </div>
        <select data-id="${t.id}">
          <option value="todo">todo</option>
          <option value="in_progress">in_progress</option>
          <option value="done">done</option>
        </select>
      `;
      const s = div.querySelector("select");
      s.value = t.status;
      s.onchange = (e) => updateTaskStatus(t.id, e.target.value);
      list.appendChild(div);
    }
  } catch (e) {
    setMsg(e.message, true);
  }
}

async function renderApp() {
  setPageMode(true);
  document.getElementById("authSection").classList.add("hidden");
  document.getElementById("appSection").classList.remove("hidden");

  const me = await api("/api/me");
  document.getElementById("who").textContent = `${me.user.name} (${me.user.role})`;

  const p = await api("/api/projects");
  projects = p.projects;
  fillProjectSelect("mProject");
  fillProjectSelect("tProject");
  fillProjectSelect("fProject");

  const d = await api("/api/dashboard");
  document.getElementById("summary").innerHTML = `
    <span class="pill">Todo: ${d.summary.todo}</span>
    <span class="pill">In Progress: ${d.summary.in_progress}</span>
    <span class="pill">Done: ${d.summary.done}</span>
    <span class="pill">Overdue: ${d.summary.overdue}</span>
  `;

  await loadTasks();
}

function render() {
  if (!token || !user) {
    setPageMode(false);
    document.getElementById("authSection").classList.remove("hidden");
    document.getElementById("appSection").classList.add("hidden");
    return;
  }
  renderApp().catch((e) => {
    setMsg(e.message, true);
    logout();
  });
}

render();
