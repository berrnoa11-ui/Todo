// ---- Setup ----

const STORAGE_KEY = 'todos_local';
const configured  = SUPABASE_URL && SUPABASE_ANON_KEY;

const db = configured
  ? window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY)
  : null;

let todos         = [];
let currentFilter = 'all';

const form           = document.getElementById('todo-form');
const input          = document.getElementById('todo-input');
const list           = document.getElementById('todo-list');
const itemsLeft      = document.getElementById('items-left');
const clearBtn       = document.getElementById('clear-completed');
const syncIndicator  = document.getElementById('sync-indicator');
const setupBanner    = document.getElementById('setup-banner');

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

  const { data, error } = await db
    .from('todos')
    .select('*')
    .order('created_at', { ascending: true });

  if (error) {
    console.error('Supabase fetch error:', error.message);
    setupBanner.textContent = 'Could not reach database — showing local data.';
    setupBanner.classList.remove('hidden');
    todos = loadLocal();
    render();
    return;
  }

  todos = data;
  render();
  subscribeToChanges();
  syncIndicator.title = 'Synced across devices';
  syncIndicator.classList.remove('syncing');
}

// ---- Real-time subscription ----

function subscribeToChanges() {
  db.channel('todos-changes')
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'todos' },
      payload => {
        if (payload.eventType === 'INSERT') {
          // Avoid duplicates from our own optimistic insert
          if (!todos.find(t => t.id === payload.new.id)) {
            todos.push(payload.new);
            todos.sort((a, b) => new Date(a.created_at) - new Date(b.created_at));
          }
        } else if (payload.eventType === 'UPDATE') {
          const idx = todos.findIndex(t => t.id === payload.new.id);
          if (idx !== -1) todos[idx] = payload.new;
        } else if (payload.eventType === 'DELETE') {
          todos = todos.filter(t => t.id !== payload.old.id);
        }
        render();
      }
    )
    .subscribe();
}

// ---- Local-storage fallback ----

function loadLocal() {
  try { return JSON.parse(localStorage.getItem(STORAGE_KEY)) || []; }
  catch { return []; }
}

function saveLocal() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(todos));
}

// ---- CRUD ----

async function addTodo(text) {
  if (!configured) {
    todos.push({ id: Date.now(), text, completed: false, created_at: new Date().toISOString() });
    saveLocal();
    render();
    return;
  }

  const { data, error } = await db
    .from('todos')
    .insert({ text, completed: false })
    .select()
    .single();

  if (error) { console.error(error.message); return; }
  todos.push(data);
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

  const { error } = await db
    .from('todos')
    .update({ completed: newVal })
    .eq('id', id);

  if (error) {
    // Roll back
    todo.completed = !newVal;
    render();
    console.error(error.message);
  }
}

async function deleteTodo(id) {
  if (!configured) {
    todos = todos.filter(t => t.id !== id);
    saveLocal();
    render();
    return;
  }

  // Optimistic remove
  const removed = todos.find(t => t.id === id);
  todos = todos.filter(t => t.id !== id);
  render();

  const { error } = await db.from('todos').delete().eq('id', id);
  if (error) {
    // Roll back
    todos.push(removed);
    todos.sort((a, b) => new Date(a.created_at) - new Date(b.created_at));
    render();
    console.error(error.message);
  }
}

async function clearCompleted() {
  if (!configured) {
    todos = todos.filter(t => !t.completed);
    saveLocal();
    render();
    return;
  }

  const ids = todos.filter(t => t.completed).map(t => t.id);
  if (!ids.length) return;

  // Optimistic
  todos = todos.filter(t => !t.completed);
  render();

  const { error } = await db.from('todos').delete().in('id', ids);
  if (error) {
    // Reload on failure
    const { data } = await db.from('todos').select('*').order('created_at');
    if (data) { todos = data; render(); }
    console.error(error.message);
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
