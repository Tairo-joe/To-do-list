/*
  Task Management App - Vanilla JavaScript

  Features:
  - Add tasks with a category (Work/Personal)
  - Priority (High/Medium/Low) and Due Date
  - Mark tasks done/undone
  - Delete tasks
  - Persist tasks in localStorage (including order)
  - Filter by status and category, search by text
  - Drag-and-drop to reorder tasks

  The code is organized into small, readable functions and
  contains comments so beginners can follow along easily.
*/

// ---------- Utilities ----------

/**
 * Generate a simple unique id for a task.
 */
function generateId() {
  return 't_' + Math.random().toString(36).slice(2) + Date.now().toString(36);
}

/**
 * Read tasks from localStorage. Returns an array.
 */
function loadTasks() {
  try {
    const raw = localStorage.getItem('tasks:v1');
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed;
  } catch (e) {
    console.warn('Failed to parse tasks from storage, starting fresh');
    return [];
  }
}

/**
 * Save tasks array to localStorage.
 */
function saveTasks(tasks) {
  localStorage.setItem('tasks:v1', JSON.stringify(tasks));
}

/**
 * Clamp a value between min and max (used for drag insert positions).
 */
function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

// ---------- Application State ----------

// The in-memory list of tasks. We load it once, modify it, and save changes.
let tasks = loadTasks();

// Current filter settings
const filters = {
  status: 'all',
  category: 'all',
  priority: 'all',
  search: ''
};

// Cache references to DOM elements for efficiency
const elements = {
  taskInput: document.getElementById('task-input'),
  categorySelect: document.getElementById('category-select'),
  prioritySelect: document.getElementById('priority-select'),
  dueDateInput: document.getElementById('due-date-input'),
  addBtn: document.getElementById('add-btn'),
  statusFilter: document.getElementById('status-filter'),
  categoryFilter: document.getElementById('category-filter'),
  priorityFilter: document.getElementById('priority-filter'),
  searchInput: document.getElementById('search-input'),
  sortSelect: document.getElementById('sort-select'),
  exportJsonBtn: document.getElementById('export-json-btn'),
  exportCsvBtn: document.getElementById('export-csv-btn'),
  importFile: document.getElementById('import-file'),
  taskList: document.getElementById('task-list'),
  emptyState: document.getElementById('empty-state'),
  clearCompletedBtn: document.getElementById('clear-completed-btn')
};

// ---------- Rendering ----------

/**
 * Compute the visible list of tasks after applying filters and search.
 */
function getVisibleTasks() {
  return tasks.filter(task => {
    const matchesStatus =
      filters.status === 'all' ||
      (filters.status === 'active' && !task.done) ||
      (filters.status === 'completed' && task.done);

    const matchesCategory = filters.category === 'all' || task.category === filters.category;
    const matchesPriority = filters.priority === 'all' || task.priority === filters.priority;

    const matchesSearch = task.text.toLowerCase().includes(filters.search.toLowerCase());

    return matchesStatus && matchesCategory && matchesPriority && matchesSearch;
  });
}

/**
 * Render the list of tasks to the page.
 * This function clears the current list and rebuilds it.
 */
function render() {
  const list = elements.taskList;
  list.innerHTML = '';

  // Sort according to current selection
  const visible = sortTasks(getVisibleTasks().slice());

  // Show or hide the empty-state message
  elements.emptyState.hidden = visible.length !== 0 || tasks.length === 0 ? !(tasks.length === 0) : true;
  if (tasks.length === 0) elements.emptyState.textContent = 'No tasks yet. Add your first task above!';
  if (tasks.length > 0 && visible.length === 0) elements.emptyState.textContent = 'No tasks match your filters.';

  // Create list items
  for (const task of visible) {
    list.appendChild(createTaskListItem(task));
  }

  // Update stats/progress bar
  updateStats();
}

/**
 * Create a single task list item element (<li>) with all controls.
 */
function createTaskListItem(task) {
  const li = document.createElement('li');
  li.className = 'task-item';
  li.setAttribute('data-id', task.id);
  li.draggable = true; // Enable drag-and-drop

  // Mark overdue rows (only for tasks with dueDate and not done)
  const dueInfo = computeDueInfo(task.dueDate);
  if (dueInfo && dueInfo.overdue && !task.done) {
    li.classList.add('overdue-row');
  }

  // Drag handle icon (purely visual)
  const handle = document.createElement('span');
  handle.className = 'drag-handle';
  handle.title = 'Drag to reorder';
  handle.innerHTML = '≡';

  // Checkbox to toggle completion
  const checkbox = document.createElement('input');
  checkbox.type = 'checkbox';
  checkbox.checked = !!task.done;
  checkbox.setAttribute('aria-label', 'Mark task as done');
  checkbox.addEventListener('change', () => toggleTaskDone(task.id));

  // Task title
  const title = document.createElement('p');
  title.className = 'task-title' + (task.done ? ' done' : '');
  title.innerHTML = getHighlightedText(task.text, filters.search);

  // Category badge
  const badge = document.createElement('span');
  badge.className = 'badge';
  badge.textContent = task.category;

  // Priority badge
  const priority = document.createElement('span');
  priority.className = 'badge ' + priorityClass(task.priority);
  priority.textContent = task.priority || 'Medium';

  // Due date badge (with countdown)
  const dueBadge = document.createElement('span');
  const dueData = computeDueInfo(task.dueDate);
  if (dueData) {
    dueBadge.className = 'badge ' + (dueData.overdue ? 'overdue' : 'due');
    dueBadge.title = dueData.overdue ? 'Overdue' : 'Due';
    dueBadge.textContent = dueData.label;
  }

  // Delete button
  const delBtn = document.createElement('button');
  delBtn.className = 'icon-btn danger';
  delBtn.setAttribute('aria-label', 'Delete task');
  delBtn.title = 'Delete';
  delBtn.innerHTML = '✕';
  delBtn.addEventListener('click', () => deleteTask(task.id));

  // Assemble the item
  li.appendChild(handle);
  li.appendChild(checkbox);
  li.appendChild(title);
  li.appendChild(badge);
  li.appendChild(priority);
  if (dueData) li.appendChild(dueBadge);
  li.appendChild(delBtn);

  // Subtasks container
  const subtasksWrap = document.createElement('div');
  subtasksWrap.className = 'subtasks';
  const subtasks = Array.isArray(task.subtasks) ? task.subtasks : [];

  // Existing subtasks
  for (const st of subtasks) {
    subtasksWrap.appendChild(createSubtaskRow(task.id, st));
  }

  // Add subtask row
  const addRow = document.createElement('div');
  addRow.className = 'add-subtask';
  const stInput = document.createElement('input');
  stInput.type = 'text';
  stInput.placeholder = 'Add a subtask…';
  const stBtn = document.createElement('button');
  stBtn.className = 'btn';
  stBtn.textContent = 'Add';
  stBtn.addEventListener('click', () => addSubtask(task.id, stInput.value.trim()));
  stInput.addEventListener('keydown', (e) => { if (e.key === 'Enter') stBtn.click(); });
  addRow.appendChild(stInput);
  addRow.appendChild(stBtn);
  subtasksWrap.appendChild(addRow);

  li.appendChild(subtasksWrap);

  // Drag & drop behavior
  li.addEventListener('dragstart', onDragStart);
  li.addEventListener('dragover', onDragOver);
  li.addEventListener('drop', onDrop);
  li.addEventListener('dragend', onDragEnd);

  return li;
}

function createSubtaskRow(parentId, subtask) {
  const row = document.createElement('div');
  row.className = 'subtask-row';
  row.setAttribute('data-subid', subtask.id);

  const cb = document.createElement('input');
  cb.type = 'checkbox';
  cb.checked = !!subtask.done;
  cb.addEventListener('change', () => toggleSubtask(parentId, subtask.id));

  const title = document.createElement('div');
  title.className = 'subtask-title' + (subtask.done ? ' done' : '');
  title.textContent = subtask.text;

  const del = document.createElement('button');
  del.className = 'icon-btn danger';
  del.title = 'Delete subtask';
  del.textContent = '✕';
  del.addEventListener('click', () => deleteSubtask(parentId, subtask.id));

  row.appendChild(cb);
  row.appendChild(title);
  row.appendChild(del);
  return row;
}

// ---------- Event Handlers ----------

/** Add a new task from inputs */
function onAddTask() {
  const text = elements.taskInput.value.trim();
  const category = elements.categorySelect.value || 'Work';
  const priority = elements.prioritySelect.value || 'Medium';
  const dueDate = (elements.dueDateInput.value || '').trim();
  if (!text) return;

  const order = tasks.length ? Math.max(...tasks.map(t => t.order ?? 0)) + 1 : 0;

  const newTask = { id: generateId(), text, category, priority, dueDate: dueDate || null, done: false, order, addedAt: Date.now(), subtasks: [] };
  tasks.push(newTask);
  saveTasks(tasks);
  elements.taskInput.value = '';
  elements.dueDateInput.value = '';
  render();
}

function addSubtask(parentId, text) {
  if (!text) return;
  const parent = tasks.find(t => t.id === parentId);
  if (!parent) return;
  parent.subtasks = Array.isArray(parent.subtasks) ? parent.subtasks : [];
  parent.subtasks.push({ id: generateId(), text, done: false });
  saveTasks(tasks);
  render();
}

function toggleSubtask(parentId, subId) {
  const parent = tasks.find(t => t.id === parentId);
  if (!parent || !Array.isArray(parent.subtasks)) return;
  const st = parent.subtasks.find(s => s.id === subId);
  if (!st) return;
  st.done = !st.done;
  saveTasks(tasks);
  render();
}

function deleteSubtask(parentId, subId) {
  const parent = tasks.find(t => t.id === parentId);
  if (!parent || !Array.isArray(parent.subtasks)) return;
  parent.subtasks = parent.subtasks.filter(s => s.id !== subId);
  saveTasks(tasks);
  render();
}

/** Toggle done/undone for a task */
function toggleTaskDone(id) {
  const task = tasks.find(t => t.id === id);
  if (!task) return;
  task.done = !task.done;
  saveTasks(tasks);
  render();
}

/** Delete a task */
function deleteTask(id) {
  tasks = tasks.filter(t => t.id !== id);
  // Re-normalize order so numbers are compact and increasing
  tasks.forEach((t, i) => (t.order = i));
  saveTasks(tasks);
  render();
}

/** Clear all completed tasks */
function clearCompleted() {
  tasks = tasks.filter(t => !t.done);
  tasks.forEach((t, i) => (t.order = i));
  saveTasks(tasks);
  render();
}

/** Update filters and re-render */
function onFilterChange() {
  filters.status = elements.statusFilter.value;
  filters.category = elements.categoryFilter.value;
  filters.priority = elements.priorityFilter.value;
  filters.search = elements.searchInput.value.trim();
  render();
}

// ---------- Drag-and-Drop Logic ----------

let draggingId = null;

function onDragStart(e) {
  const li = e.currentTarget;
  draggingId = li.getAttribute('data-id');
  e.dataTransfer.effectAllowed = 'move';
  // Some browsers require data to be set
  e.dataTransfer.setData('text/plain', draggingId);
  li.style.opacity = '0.6';
}

function onDragOver(e) {
  e.preventDefault(); // Allow drop
  e.dataTransfer.dropEffect = 'move';
}

function onDrop(e) {
  e.preventDefault();
  const targetLi = e.currentTarget;
  const targetId = targetLi.getAttribute('data-id');
  if (!draggingId || draggingId === targetId) return;

  // Compute new index positions within the visible (filtered) list
  const visible = getVisibleTasks().slice().sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
  const fromIndex = visible.findIndex(t => t.id === draggingId);
  const toIndex = visible.findIndex(t => t.id === targetId);
  if (fromIndex === -1 || toIndex === -1) return;

  const clampedTo = clamp(toIndex, 0, visible.length - 1);

  // Reorder within the full tasks array by order numbers
  reorderTasksByVisibleMove(visible, fromIndex, clampedTo);

  saveTasks(tasks);
  render();
}

function onDragEnd(e) {
  const li = e.currentTarget;
  li.style.opacity = '';
  draggingId = null;
}

/**
 * Reorder tasks by simulating a move within the visible array and then
 * mapping that back to "order" values in the full tasks list.
 */
function reorderTasksByVisibleMove(visible, fromIndex, toIndex) {
  const moved = visible.splice(fromIndex, 1)[0];
  visible.splice(toIndex, 0, moved);

  // Assign incremental order values to maintain the new order for visible tasks
  visible.forEach((task, i) => {
    const globalTask = tasks.find(t => t.id === task.id);
    if (globalTask) globalTask.order = i;
  });

  // Ensure hidden tasks retain their relative order but follow after
  const hidden = tasks.filter(t => !visible.some(v => v.id === t.id)).sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
  let offset = visible.length;
  for (const task of hidden) {
    task.order = offset++;
  }
}

// ---------- Wire up events ----------

elements.addBtn.addEventListener('click', onAddTask);
elements.taskInput.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') onAddTask();
});

elements.statusFilter.addEventListener('change', onFilterChange);
elements.categoryFilter.addEventListener('change', onFilterChange);
elements.priorityFilter.addEventListener('change', onFilterChange);
elements.searchInput.addEventListener('input', onFilterChange);
elements.clearCompletedBtn.addEventListener('click', clearCompleted);
elements.sortSelect && elements.sortSelect.addEventListener('change', () => render());

// Export / Import
elements.exportJsonBtn && elements.exportJsonBtn.addEventListener('click', exportJSON);
elements.exportCsvBtn && elements.exportCsvBtn.addEventListener('click', exportCSV);
elements.importFile && elements.importFile.addEventListener('change', importFromFile);

// Initial render on page load
render();

// ---------- Helpers for Priority & Due Date ----------

function priorityClass(priority) {
  switch ((priority || 'Medium')) {
    case 'High': return 'priority-high';
    case 'Low': return 'priority-low';
    default: return 'priority-medium';
  }
}

/**
 * Compute due information for a date string (yyyy-mm-dd).
 * Returns null if no valid date provided.
 */
function computeDueInfo(dueDateStr) {
  if (!dueDateStr) return null;
  const due = new Date(dueDateStr + 'T23:59:59'); // end of the day
  if (isNaN(due.getTime())) return null;
  const now = new Date();
  const diffMs = due.getTime() - now.getTime();

  const dayMs = 24 * 60 * 60 * 1000;
  const hourMs = 60 * 60 * 1000;
  const minuteMs = 60 * 1000;

  const overdue = diffMs < 0;
  const abs = Math.abs(diffMs);
  const days = Math.floor(abs / dayMs);
  const hours = Math.floor((abs % dayMs) / hourMs);
  const minutes = Math.floor((abs % hourMs) / minuteMs);

  const prefix = overdue ? 'Overdue by ' : 'Due in ';
  const parts = [];
  if (days) parts.push(days + 'd');
  if (hours) parts.push(hours + 'h');
  if (!days && !hours) parts.push(Math.max(1, minutes) + 'm');

  return { overdue, label: prefix + parts.join(' ') };
}

// ---------- Sorting & Highlighting & Stats ----------

function sortTasks(items) {
  const mode = (elements.sortSelect && elements.sortSelect.value) || 'order';
  switch (mode) {
    case 'addedAsc':
      return items.sort((a, b) => (a.addedAt || 0) - (b.addedAt || 0));
    case 'addedDesc':
      return items.sort((a, b) => (b.addedAt || 0) - (a.addedAt || 0));
    case 'dueAsc':
      return items.sort((a, b) => (dateOrMax(a.dueDate) - dateOrMax(b.dueDate)));
    case 'dueDesc':
      return items.sort((a, b) => (dateOrMax(b.dueDate) - dateOrMax(a.dueDate)));
    case 'priorityDesc':
      return items.sort((a, b) => priorityScore(b.priority) - priorityScore(a.priority));
    default:
      // manual order
      return items.sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
  }
}

function dateOrMax(d) {
  if (!d) return Number.MAX_SAFE_INTEGER;
  const t = new Date(d).getTime();
  return isNaN(t) ? Number.MAX_SAFE_INTEGER : t;
}

function priorityScore(p) {
  const map = { 'High': 3, 'Medium': 2, 'Low': 1 };
  return map[p || 'Medium'] || 2;
}

function getHighlightedText(text, query) {
  if (!query) return escapeHtml(text);
  const q = query.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const regex = new RegExp(q, 'ig');
  return escapeHtml(text).replace(regex, (m) => `<mark>${m}</mark>`);
}

function escapeHtml(str) {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

function updateStats() {
  const total = tasks.length;
  const completed = tasks.filter(t => t.done).length;
  const percent = total ? Math.round((completed / total) * 100) : 0;
  const statsText = document.getElementById('stats-text');
  const fill = document.getElementById('progress-fill');
  if (statsText) statsText.textContent = `${completed} of ${total} completed (${percent}%)`;
  if (fill) fill.style.width = percent + '%';
}

// ---------- Export / Import helpers ----------

function exportJSON() {
  const blob = new Blob([JSON.stringify(tasks, null, 2)], { type: 'application/json' });
  downloadBlob(blob, 'tasks.json');
}

function exportCSV() {
  const headers = ['id','text','category','priority','dueDate','done','order','addedAt'];
  const rows = tasks.map(t => headers.map(h => csvEscape(t[h])));
  const csv = [headers.join(','), ...rows.map(r => r.join(','))].join('\n');
  const blob = new Blob([csv], { type: 'text/csv' });
  downloadBlob(blob, 'tasks.csv');
}

function importFromFile(e) {
  const file = e.target.files && e.target.files[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = (evt) => {
    try {
      const text = String(evt.target.result || '');
      if (file.name.endsWith('.json')) {
        const data = JSON.parse(text);
        if (Array.isArray(data)) {
          tasks = sanitizeImportedTasks(data);
          saveTasks(tasks);
          render();
        }
      } else if (file.name.endsWith('.csv')) {
        const data = parseCSV(text);
        tasks = sanitizeImportedTasks(data);
        saveTasks(tasks);
        render();
      }
    } catch (err) {
      console.warn('Import failed', err);
    } finally {
      e.target.value = '';
    }
  };
  reader.readAsText(file);
}

function sanitizeImportedTasks(arr) {
  let orderCounter = 0;
  return arr.map(raw => ({
    id: String(raw.id || generateId()),
    text: String(raw.text || ''),
    category: raw.category === 'Work' || raw.category === 'Personal' ? raw.category : 'Work',
    priority: ['High','Medium','Low'].includes(raw.priority) ? raw.priority : 'Medium',
    dueDate: raw.dueDate ? String(raw.dueDate) : null,
    done: !!raw.done,
    order: typeof raw.order === 'number' ? raw.order : orderCounter++,
    addedAt: typeof raw.addedAt === 'number' ? raw.addedAt : Date.now()
  }));
}

function parseCSV(csvText) {
  const [headerLine, ...lines] = csvText.split(/\r?\n/).filter(Boolean);
  const headers = headerLine.split(',');
  return lines.map(line => {
    const values = splitCsvLine(line);
    const obj = {};
    headers.forEach((h, i) => obj[h] = values[i]);
    // Convert types
    obj.done = obj.done === 'true';
    obj.order = Number(obj.order || 0);
    obj.addedAt = Number(obj.addedAt || Date.now());
    return obj;
  });
}

function splitCsvLine(line) {
  const out = [];
  let cur = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') { cur += '"'; i++; }
      else { inQuotes = !inQuotes; }
    } else if (ch === ',' && !inQuotes) {
      out.push(cur); cur = '';
    } else {
      cur += ch;
    }
  }
  out.push(cur);
  return out.map(v => v.replace(/^"|"$/g, ''));
}

function csvEscape(val) {
  const s = String(val ?? '');
  if (/[",\n]/.test(s)) return '"' + s.replace(/"/g, '""') + '"';
  return s;
}

function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = filename; a.click();
  URL.revokeObjectURL(url);
}


