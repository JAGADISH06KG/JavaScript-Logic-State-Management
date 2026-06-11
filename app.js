/**
 * TaskFlow — app.js
 * A state-driven To-Do List with localStorage persistence.
 *
 * Architecture:
 *  - State object is the single source of truth
 *  - All mutations go through state helpers → re-render or patch DOM
 *  - Event delegation on #taskList for performance
 */

"use strict";

/* ==========================================
   1. STATE
   ========================================== */

const STORAGE_KEY = "taskflow_tasks";

/**
 * @typedef {Object} Task
 * @property {string}  id        - Unique identifier (timestamp-based)
 * @property {string}  text      - Task description
 * @property {boolean} completed - Completion status
 * @property {number}  createdAt - Unix timestamp (ms)
 */

/** @type {{ tasks: Task[], filter: 'all'|'active'|'completed' }} */
const state = {
  tasks: loadFromStorage(),
  filter: "all",
};

/* ==========================================
   2. STORAGE
   ========================================== */

/** Load tasks array from localStorage, or return empty array. */
function loadFromStorage() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

/** Persist current tasks array to localStorage. */
function saveToStorage() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state.tasks));
  } catch (err) {
    console.warn("TaskFlow: could not save to localStorage.", err);
  }
}

/* ==========================================
   3. TASK CRUD
   ========================================== */

/**
 * Create and add a new task.
 * @param {string} text
 */
function addTask(text) {
  const trimmed = text.trim();
  if (!trimmed) return;

  /** @type {Task} */
  const task = {
    id:        `task_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    text:      trimmed,
    completed: false,
    createdAt: Date.now(),
  };

  state.tasks.unshift(task); // newest first
  saveToStorage();
  render();
  showToast("Task added");
}

/**
 * Toggle the completed status of a task by id.
 * @param {string} id
 */
function toggleTask(id) {
  const task = state.tasks.find(t => t.id === id);
  if (!task) return;
  task.completed = !task.completed;
  saveToStorage();
  render();
}

/**
 * Update a task's text by id.
 * @param {string} id
 * @param {string} newText
 */
function updateTask(id, newText) {
  const trimmed = newText.trim();
  if (!trimmed) return deleteTask(id);

  const task = state.tasks.find(t => t.id === id);
  if (!task || task.text === trimmed) return;

  task.text = trimmed;
  saveToStorage();
  render();
  showToast("Task updated");
}

/**
 * Remove a task by id (with brief exit animation).
 * @param {string} id
 */
function deleteTask(id) {
  const li = taskList.querySelector(`[data-id="${id}"]`);
  if (li) {
    li.classList.add("removing");
    li.addEventListener("animationend", () => {
      state.tasks = state.tasks.filter(t => t.id !== id);
      saveToStorage();
      render();
      showToast("Task deleted");
    }, { once: true });
  } else {
    state.tasks = state.tasks.filter(t => t.id !== id);
    saveToStorage();
    render();
  }
}

/** Remove all completed tasks. */
function clearCompleted() {
  const count = state.tasks.filter(t => t.completed).length;
  if (!count) return;
  state.tasks = state.tasks.filter(t => !t.completed);
  saveToStorage();
  render();
  showToast(`${count} completed task${count > 1 ? "s" : ""} cleared`);
}

/* ==========================================
   4. FILTERING
   ========================================== */

/** Return the tasks visible under the current filter. */
function getFilteredTasks() {
  switch (state.filter) {
    case "active":    return state.tasks.filter(t => !t.completed);
    case "completed": return state.tasks.filter(t =>  t.completed);
    default:          return state.tasks;
  }
}

/* ==========================================
   5. RENDER
   ========================================== */

const taskList          = document.getElementById("taskList");
const emptyState        = document.getElementById("emptyState");
const taskStats         = document.getElementById("taskStats");
const clearCompletedBtn = document.getElementById("clearCompletedBtn");

/** Full re-render of the task list and stats. */
function render() {
  const filtered    = getFilteredTasks();
  const totalCount  = state.tasks.length;
  const activeCount = state.tasks.filter(t => !t.completed).length;
  const doneCount   = totalCount - activeCount;

  // Stats text
  taskStats.textContent = `${activeCount} active · ${doneCount} done`;

  // Clear completed visibility
  clearCompletedBtn.style.visibility = doneCount > 0 ? "visible" : "hidden";

  // Empty state
  if (filtered.length === 0) {
    taskList.innerHTML = "";
    emptyState.style.display = "flex";

    const msgs = {
      all:       ["No tasks here", "Add something above to get started."],
      active:    ["All done!", "No active tasks right now."],
      completed: ["Nothing completed yet", "Finish a task and it'll show here."],
    };
    emptyState.querySelector(".empty-title").textContent = msgs[state.filter][0];
    emptyState.querySelector(".empty-sub").textContent   = msgs[state.filter][1];
  } else {
    emptyState.style.display = "none";
    taskList.innerHTML = filtered.map(renderTaskHTML).join("");
  }
}

/**
 * Produce the HTML string for a single task item.
 * @param {Task} task
 * @returns {string}
 */
function renderTaskHTML(task) {
  const date = new Date(task.createdAt).toLocaleDateString("en-IN", {
    month: "short", day: "numeric", hour: "2-digit", minute: "2-digit",
  });
  const escapedText = escapeHTML(task.text);

  return `
    <li class="task-item${task.completed ? " completed" : ""}" data-id="${task.id}" role="listitem">
      <input
        type="checkbox"
        class="task-checkbox"
        ${task.completed ? "checked" : ""}
        aria-label="Mark '${escapedText}' as ${task.completed ? "incomplete" : "complete"}"
      />
      <span class="task-text" title="Double-click to edit">${escapedText}</span>
      <span class="task-meta">${date}</span>
      <div class="task-actions">
        <button class="action-btn edit-btn"   aria-label="Edit task"   title="Edit">✎</button>
        <button class="action-btn delete-btn" aria-label="Delete task" title="Delete">✕</button>
      </div>
    </li>`;
}

/* ==========================================
   6. INLINE EDITING
   ========================================== */

/**
 * Switch a task-item <li> into edit mode.
 * @param {HTMLLIElement} li
 */
function startEdit(li) {
  if (li.classList.contains("editing")) return;
  li.classList.add("editing");

  const textEl = li.querySelector(".task-text");
  const id     = li.dataset.id;
  const current = textEl.textContent;

  const input = document.createElement("input");
  input.type      = "text";
  input.className = "edit-input";
  input.value     = current;
  input.maxLength = 200;
  input.setAttribute("aria-label", "Edit task text");

  textEl.replaceWith(input);
  input.focus();
  input.select();

  const commit = () => {
    updateTask(id, input.value);
  };

  input.addEventListener("blur",    commit,                   { once: true });
  input.addEventListener("keydown", e => {
    if (e.key === "Enter")  { input.blur(); }
    if (e.key === "Escape") { input.value = current; input.blur(); }
  });
}

/* ==========================================
   7. DOM — DELEGATED EVENT LISTENERS
   ========================================== */

/** Single delegated listener on the task list. */
taskList.addEventListener("click", e => {
  const li = e.target.closest(".task-item");
  if (!li) return;
  const id = li.dataset.id;

  if (e.target.matches(".task-checkbox"))   { toggleTask(id); return; }
  if (e.target.matches(".delete-btn"))      { deleteTask(id); return; }
  if (e.target.matches(".edit-btn"))        { startEdit(li);  return; }
});

/** Double-click on task text → inline edit. */
taskList.addEventListener("dblclick", e => {
  const li = e.target.closest(".task-item");
  if (li && e.target.matches(".task-text")) startEdit(li);
});

/* ==========================================
   8. INPUT BAR
   ========================================== */

const taskInput  = document.getElementById("taskInput");
const addBtn     = document.getElementById("addBtn");
const charCount  = document.getElementById("charCount");

/** Update character counter colour. */
taskInput.addEventListener("input", () => {
  const len = taskInput.value.length;
  charCount.textContent = `${len} / 200`;
  charCount.classList.toggle("warn", len > 180);
});

/** Add on button click. */
addBtn.addEventListener("click", () => {
  addTask(taskInput.value);
  taskInput.value = "";
  charCount.textContent = "0 / 200";
  charCount.classList.remove("warn");
  taskInput.focus();
});

/** Add on Enter key. */
taskInput.addEventListener("keydown", e => {
  if (e.key === "Enter") addBtn.click();
});

/* ==========================================
   9. FILTER BAR
   ========================================== */

document.querySelector(".filter-bar").addEventListener("click", e => {
  const btn = e.target.closest(".filter-btn");
  if (!btn) return;

  // Update ARIA + active class
  document.querySelectorAll(".filter-btn").forEach(b => {
    b.classList.remove("active");
    b.setAttribute("aria-selected", "false");
  });
  btn.classList.add("active");
  btn.setAttribute("aria-selected", "true");

  state.filter = btn.dataset.filter;
  render();
});

/* ==========================================
   10. CLEAR COMPLETED
   ========================================== */

clearCompletedBtn.addEventListener("click", clearCompleted);

/* ==========================================
   11. TOAST NOTIFICATIONS
   ========================================== */

let toastTimer = null;
const toastEl  = (() => {
  const el = document.createElement("div");
  el.className = "toast";
  el.setAttribute("role", "status");
  el.setAttribute("aria-live", "polite");
  document.body.appendChild(el);
  return el;
})();

/**
 * Show a brief toast message.
 * @param {string} message
 * @param {number} [duration=2000]
 */
function showToast(message, duration = 2000) {
  clearTimeout(toastTimer);
  toastEl.textContent = message;
  toastEl.classList.add("show");
  toastTimer = setTimeout(() => toastEl.classList.remove("show"), duration);
}

/* ==========================================
   12. UTILITY
   ========================================== */

/**
 * Escape user-supplied text for safe innerHTML insertion.
 * @param {string} str
 * @returns {string}
 */
function escapeHTML(str) {
  const map = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#039;" };
  return str.replace(/[&<>"']/g, ch => map[ch]);
}

/* ==========================================
   13. INIT
   ========================================== */

render();
taskInput.focus();