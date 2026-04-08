// ---- Config check ----

const configured = !!(TURSO_URL && TURSO_AUTH_TOKEN);

let todos         = [];
let currentFilter = 'all';

const form          = document.getElementById('todo-form');
const input         = document.getElementById('todo-input');
const list          = document.getElementById('todo-list');
const itemsLeft     = document.getElementById('items-left');
const clearBtn      = document.getElementById('clear-completed');
const syncIndicator = document.getElementById('sync-indicator');
const setupBanner   = document.getElementById('setup-banner');

// ---- Turso HTTP client ----

async function sql(query, args = []) {
  const response = await fetch(`${TURSO_URL}/v2/pipeline`, {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${TURSO_AUTH_TOKEN}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      requests: [
        { type: 'execute', stmt: { sql: query, args } },
        { type: 'close' },
      ],
    }),
  });

  if (!response.ok) {
    const text = await response.text();
    throw new Error(`Turso error ${response.status}: ${text}`);
  }

  const { results } = await response.json();
  const result = results[0];

  if (result.type === 'error') throw new Error(result.error.message);

  return result.response.result;
}

// Convert a Turso result set into an array of plain objects.
function toRows(result) {
  const cols = result.cols.map(c => c.name);
  return result.rows.map(row =>
    Object.fromEntries(cols.map((col, i) => [col, row[i].value]))
  );
}

// Wrap a value for Turso parameterized queries.
function val(v) {
  if (v === null || v === undefined) return { type: 'null' };
  if (typeof v === 'number')         return { type: 'integer', value: String(v) };
  return                                    { type: 'text',    value: String(v) };
}

// ---- Local-storage fallback ----

const STORAGE_KEY = 'todos_local';

function loadLocal() {
  try { return JSON.parse(localStorage.getItem(STORAGE_KEY)) || []; }
  catch { return []; }
}

function saveLocal() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(todos));
}

// ---- Boot ----

async function init() {
  if (!configured) {
    setupBanner.classList.remove('hidden');
    syncIndicator.classList.add('hidden');
    todos = loadLocal();
    render();
    return;
  }

  syncIndicator.title = 'Connecting…';
  syncIndicator.classList.add('syncing');

  try {
    // Auto-create table if it doesn't exist yet
    await sql(`
      CREATE TABLE IF NOT EXISTS todos (
        id         INTEGER PRIMARY KEY AUTOINCREMENT,
        text       TEXT    NOT NULL,
        completed  INTEGER NOT NULL DEFAULT 0,
        created_at TEXT    NOT NULL DEFAULT (datetime('now'))
      )
    `);

    await fetchTodos();
    syncIndicator.title = 'Synced across devices';
    syncIndicator.classList.remove('syncing');
  } catch (err) {
    console.error('DB init failed:', err.message);
    setupBanner.textContent = 'Could not reach database — showing local data.';
    setupBanner.classList.remove('hidden');
    syncIndicator.classList.add('hidden');
    todos = loadLocal();
    render();
  }
}

async function fetchTodos() {
  const result = await sql('SELECT * FROM todos ORDER BY created_at ASC');
  todos = toRows(result).map(row => ({
    ...row,
    id:        Number(row.id),
    completed: row.completed === '1' || row.completed === 1,
  }));
  render();
}

// Re-sync when the tab becomes visible (e.g. switching devices)
document.addEventListener('visibilitychange', () => {
  if (configured && document.visibilityState === 'visible') fetchTodos();
});

// ---- CRUD ----

async function addTodo(text) {
  if (!configured) {
    todos.push({ id: Date.now(), text, completed: false, created_at: new Date().toISOString() });
    saveLocal();
    render();
    return;
  }

  const result = await sql(
    'INSERT INTO todos (text) VALUES (?) RETURNING *',
    [val(text)]
  );
  const row = toRows(result)[0];
  todos.push({ ...row, id: Number(row.id), completed: false });
  render();
}

async function toggleTodo(id) {
  const todo = todos.find(t => t.id === id);
  if (!todo) return;

  const newVal = !todo.completed;

  if (!configured) {
    todo.completed = newVal;
    saveLocal();
    render();
    return;
  }

  // Optimistic update
  todo.completed = newVal;
  render();

  try {
    await sql(
      'UPDATE todos SET completed = ? WHERE id = ?',
      [val(newVal ? 1 : 0), val(id)]
    );
  } catch (err) {
    todo.completed = !newVal; // roll back
    render();
    console.error(err.message);
  }
}

async function deleteTodo(id) {
  if (!configured) {
    todos = todos.filter(t => t.id !== id);
    saveLocal();
    render();
    return;
  }

  const removed = todos.find(t => t.id === id);
  todos = todos.filter(t => t.id !== id); // optimistic
  render();

  try {
    await sql('DELETE FROM todos WHERE id = ?', [val(id)]);
  } catch (err) {
    todos.push(removed); // roll back
    todos.sort((a, b) => a.created_at.localeCompare(b.created_at));
    render();
    console.error(err.message);
  }
}

async function clearCompleted() {
  const completedIds = todos.filter(t => t.completed).map(t => t.id);
  if (!completedIds.length) return;

  if (!configured) {
    todos = todos.filter(t => !t.completed);
    saveLocal();
    render();
    return;
  }

  const removed = todos.filter(t => t.completed);
  todos = todos.filter(t => !t.completed); // optimistic
  render();

  try {
    const placeholders = completedIds.map(() => '?').join(', ');
    await sql(
      `DELETE FROM todos WHERE id IN (${placeholders})`,
      completedIds.map(val)
    );
  } catch (err) {
    todos = [...todos, ...removed]; // roll back
    todos.sort((a, b) => a.created_at.localeCompare(b.created_at));
    render();
    console.error(err.message);
  }
}

// ---- Render ----

function getFiltered() {
  if (currentFilter === 'active')    return todos.filter(t => !t.completed);
  if (currentFilter === 'completed') return todos.filter(t =>  t.completed);
  return todos;
}

function render() {
  const filtered = getFiltered();
  list.innerHTML = '';

  if (filtered.length === 0) {
    list.innerHTML = '<li class="empty-state">No tasks here yet.</li>';
  } else {
    filtered.forEach(todo => {
      const li = document.createElement('li');
      li.className = 'todo-item' + (todo.completed ? ' completed' : '');

      const checkbox = document.createElement('input');
      checkbox.type    = 'checkbox';
      checkbox.checked = todo.completed;
      checkbox.addEventListener('change', () => toggleTodo(todo.id));

      const span = document.createElement('span');
      span.className   = 'todo-text';
      span.textContent = todo.text;

      const del = document.createElement('button');
      del.className = 'delete-btn';
      del.innerHTML = '&times;';
      del.setAttribute('aria-label', 'Delete task');
      del.addEventListener('click', () => deleteTodo(todo.id));

      li.append(checkbox, span, del);
      list.appendChild(li);
    });
  }

  const activeCount = todos.filter(t => !t.completed).length;
  itemsLeft.textContent = `${activeCount} item${activeCount !== 1 ? 's' : ''} left`;
}

// ---- Events ----

form.addEventListener('submit', e => {
  e.preventDefault();
  const text = input.value.trim();
  if (text) { addTodo(text); input.value = ''; }
});

clearBtn.addEventListener('click', clearCompleted);

document.querySelectorAll('.filter-btn').forEach(btn => {
  btn.addEventListener('click', () => {
    currentFilter = btn.dataset.filter;
    document.querySelectorAll('.filter-btn').forEach(b => b.classList.remove('active'));
    btn.classList.add('active');
    render();
  });
});

init();
