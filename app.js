/* ═══════════════════════════════════════════
   LifeOS — app.js
   Daily Life Tracker — Full Featured PWA
   ═══════════════════════════════════════════ */

'use strict';

// ── REGISTER SERVICE WORKER ──────────────────
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('service-worker.js')
      .then(reg => console.log('SW registered:', reg.scope))
      .catch(err => console.warn('SW failed:', err));
  });
}

// ── HELPERS ──────────────────────────────────
const $ = id => document.getElementById(id);
const today = () => new Date().toISOString().split('T')[0];
const todayLabel = () => new Date().toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' });
const dayName = d => new Date(d).toLocaleDateString('en-US', { weekday: 'short' });
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
const clamp = (v, mn, mx) => Math.min(mx, Math.max(mn, v));
const pct = (done, total) => total > 0 ? Math.round((done / total) * 100) : 0;
const circ = p => `${Math.round((p / 100) * 94)} 94`; // stroke-dasharray for SVG ring

// ── DATA LAYER ───────────────────────────────
const DB = {
  key: 'lifeos_v2',
  habitKey: 'lifeos_habits_def',

  load() {
    try { return JSON.parse(localStorage.getItem(this.key)) || {}; } catch { return {}; }
  },
  save(data) {
    try { localStorage.setItem(this.key, JSON.stringify(data)); } catch (e) { console.warn(e); }
  },
  loadHabits() {
    try {
      return JSON.parse(localStorage.getItem(this.habitKey)) || [
        { id: 'h1', name: 'Exercise', emoji: '🏃' },
        { id: 'h2', name: 'Study',    emoji: '📚' },
        { id: 'h3', name: 'Yoga',     emoji: '🧘' },
        { id: 'h4', name: 'Sleep 8h', emoji: '😴' },
      ];
    } catch { return []; }
  },
  saveHabits(habits) {
    try { localStorage.setItem(this.habitKey, JSON.stringify(habits)); } catch {}
  },

  getDay(date = today()) {
    const all = this.load();
    if (!all[date]) {
      all[date] = { tasks: [], habits: {}, water: 0, waterGoal: 8, progress: 0 };
      this.save(all);
    }
    return all[date];
  },
  setDay(date, data) {
    const all = this.load();
    all[date] = data;
    this.save(all);
    this.recalcProgress(date);
  },
  recalcProgress(date = today()) {
    const all = this.load();
    const d = all[date];
    if (!d) return;
    const habits = DB.loadHabits();
    const taskDone = d.tasks.filter(t => t.done).length;
    const taskTotal = d.tasks.length;
    const habitDone = habits.filter(h => d.habits[h.id]).length;
    const habitTotal = habits.length;
    const waterPct = Math.min(1, d.water / (d.waterGoal || 8));
    const parts = [];
    if (taskTotal) parts.push(pct(taskDone, taskTotal));
    if (habitTotal) parts.push(pct(habitDone, habitTotal));
    parts.push(Math.round(waterPct * 100));
    d.progress = parts.length ? Math.round(parts.reduce((a, b) => a + b, 0) / parts.length) : 0;
    all[date] = d;
    DB.save(all);
    return d.progress;
  },
  nukeAll() {
    localStorage.removeItem(this.key);
    localStorage.removeItem(this.habitKey);
    localStorage.removeItem('lifeos_theme');
    localStorage.removeItem('lifeos_watergoal');
  }
};

// ── STATE ─────────────────────────────────────
const State = {
  tab: 'dashboard',
  taskFilter: 'all',
  dayData: null,
  habits: [],
  weeklyChart: null,
  swipeStartX: 0,
  swipeItem: null,

  load() {
    this.dayData = DB.getDay();
    this.habits = DB.loadHabits();
  },
  save() {
    DB.setDay(today(), this.dayData);
  }
};

// ── SPLASH ───────────────────────────────────
function initSplash() {
  setTimeout(() => {
    $('splash').classList.add('fade-out');
    setTimeout(() => {
      $('splash').style.display = 'none';
      $('app').classList.remove('hidden');
      init();
    }, 500);
  }, 1800);
}

// ── THEME ─────────────────────────────────────
function initTheme() {
  const saved = localStorage.getItem('lifeos_theme') || 'dark';
  applyTheme(saved);
  [$('themeToggle'), $('themeToggleTop')].forEach(btn => {
    if (btn) btn.addEventListener('click', () => {
      const cur = document.documentElement.getAttribute('data-theme') || 'dark';
      const next = cur === 'dark' ? 'light' : 'dark';
      applyTheme(next);
      localStorage.setItem('lifeos_theme', next);
    });
  });
}
function applyTheme(t) {
  document.documentElement.setAttribute('data-theme', t);
  // color-scheme makes native UI elements (selects, scrollbars) match the theme
  document.documentElement.style.colorScheme = t;
  const icon = t === 'dark' ? '🌙' : '☀️';
  [$('themeToggle'), $('themeToggleTop')].forEach(b => { if (b) b.textContent = icon; });
}

// ── GREETING ──────────────────────────────────
function updateGreeting() {
  const h = new Date().getHours();
  const msg = h < 12 ? 'Good Morning ☀️' : h < 17 ? 'Good Afternoon 🌤' : h < 21 ? 'Good Evening 🌇' : 'Good Night 🌙';
  $('greeting').textContent = msg;
  $('topDate').textContent = todayLabel();
  $('sidebarDate').textContent = todayLabel();
}

// ── TOAST ──────────────────────────────────────
let toastTimer;
function toast(msg, dur = 2200) {
  const el = $('toast');
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), dur);
}

// ── CONFIRM MODAL ─────────────────────────────
function confirm(title, body, icon = '⚠️') {
  return new Promise(res => {
    $('modalIcon').textContent = icon;
    $('modalTitle').textContent = title;
    $('modalBody').textContent = body;
    $('confirmModal').classList.remove('hidden');
    const yes = () => { close(); res(true); };
    const no  = () => { close(); res(false); };
    function close() {
      $('confirmModal').classList.add('hidden');
      $('modalConfirm').removeEventListener('click', yes);
      $('modalCancel').removeEventListener('click', no);
    }
    $('modalConfirm').addEventListener('click', yes);
    $('modalCancel').addEventListener('click', no);
  });
}

// ── TABS ──────────────────────────────────────
function switchTab(tab) {
  State.tab = tab;
  document.querySelectorAll('.tab-content').forEach(el => el.classList.remove('active'));
  document.querySelectorAll('.nav-item').forEach(el => el.classList.remove('active'));
  document.querySelectorAll('.bn-item').forEach(el => el.classList.remove('active'));

  const content = $(`tab-${tab}`);
  if (content) content.classList.add('active');

  document.querySelectorAll(`[data-tab="${tab}"]`).forEach(el => el.classList.add('active'));

  // Lazy render analytics chart
  if (tab === 'analytics') renderAnalytics();
}

function initTabs() {
  document.querySelectorAll('[data-tab]').forEach(el => {
    el.addEventListener('click', () => switchTab(el.dataset.tab));
  });
}

// ── TASKS ──────────────────────────────────────
function renderTasks(target = 'taskList', limit = null) {
  const list = $(target);
  if (!list) return;

  let tasks = [...State.dayData.tasks];
  if (target === 'taskList') {
    if (State.taskFilter === 'active') tasks = tasks.filter(t => !t.done);
    if (State.taskFilter === 'done')   tasks = tasks.filter(t => t.done);
  }
  if (limit !== null) tasks = tasks.slice(0, limit);

  list.innerHTML = '';

  if (tasks.length === 0 && target === 'taskList') {
    $('taskEmpty') && $('taskEmpty').classList.remove('hidden');
    return;
  }
  $('taskEmpty') && $('taskEmpty').classList.add('hidden');

  tasks.forEach(task => {
    const item = document.createElement('div');
    item.className = `task-item ${task.done ? 'done' : ''}`;
    item.dataset.id = task.id;
    item.innerHTML = `
      <div class="task-checkbox ${task.done ? 'checked' : ''}" data-action="toggle" title="Mark complete">
        ${task.done ? '✓' : ''}
      </div>
      <div class="task-content">
        <div class="task-text">${escHtml(task.text)}</div>
        <div class="task-meta">
          <span class="task-cat cat-${task.cat}">${catEmoji(task.cat)} ${task.cat}</span>
          <span class="task-time">${task.time}</span>
        </div>
      </div>
      <button class="task-delete" data-action="delete" title="Delete">✕</button>
    `;

    // Checkbox
    item.querySelector('[data-action="toggle"]').addEventListener('click', () => toggleTask(task.id));
    // Delete
    item.querySelector('[data-action="delete"]').addEventListener('click', () => deleteTask(task.id, item));

    // Swipe to delete (mobile)
    setupSwipe(item, task.id);
    list.appendChild(item);
  });
}

function catEmoji(cat) {
  const map = { work: '💼', study: '📚', health: '💪', personal: '🌟', other: '📌' };
  return map[cat] || '📌';
}

function addTask(text, cat = 'other') {
  text = text.trim();
  if (!text) { toast('⚠️ Enter a task!'); return; }
  const task = {
    id: uid(), text, cat, done: false,
    time: new Date().toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' })
  };
  State.dayData.tasks.unshift(task);
  State.save();
  renderAll();
  toast('✅ Task added!');
  vibrate(20);
}

function toggleTask(id) {
  const t = State.dayData.tasks.find(x => x.id === id);
  if (!t) return;
  t.done = !t.done;
  State.save();
  renderAll();
  if (t.done) { toast('🎉 Task completed!'); vibrate([20, 10, 20]); }
}

function deleteTask(id, el) {
  el.classList.add('removing');
  setTimeout(() => {
    State.dayData.tasks = State.dayData.tasks.filter(t => t.id !== id);
    State.save();
    renderAll();
  }, 280);
  toast('🗑 Task deleted');
  vibrate(30);
}

function setupSwipe(el, id) {
  let startX = 0, startY = 0, isSwiping = false;
  el.addEventListener('touchstart', e => {
    startX = e.touches[0].clientX;
    startY = e.touches[0].clientY;
    isSwiping = false;
  }, { passive: true });
  el.addEventListener('touchmove', e => {
    const dx = e.touches[0].clientX - startX;
    const dy = e.touches[0].clientY - startY;
    // Only treat as horizontal swipe if clearly more horizontal than vertical
    if (Math.abs(dx) > Math.abs(dy) + 10 && dx < -20) {
      isSwiping = true;
      el.classList.add('swipe-active');
    } else if (!isSwiping) {
      el.classList.remove('swipe-active');
    }
  }, { passive: true });
  el.addEventListener('touchend', e => {
    const dx = e.changedTouches[0].clientX - startX;
    if (isSwiping && dx < -80) {
      deleteTask(id, el);
    } else {
      el.classList.remove('swipe-active');
    }
    isSwiping = false;
  });
}

// ── HABITS ──────────────────────────────────
function renderHabits() {
  const list = $('habitList');
  if (!list) return;
  list.innerHTML = '';
  const habits = State.habits;

  if (habits.length === 0) {
    $('habitEmpty') && $('habitEmpty').classList.remove('hidden');
    return;
  }
  $('habitEmpty') && $('habitEmpty').classList.add('hidden');

  habits.forEach(habit => {
    const done = !!State.dayData.habits[habit.id];
    const card = document.createElement('div');
    card.className = `habit-card ${done ? 'done' : ''}`;
    card.innerHTML = `
      <button class="habit-delete" data-id="${habit.id}" title="Remove habit">✕</button>
      <div class="habit-emoji">${habit.emoji}</div>
      <div class="habit-name">${escHtml(habit.name)}</div>
      <div class="habit-status">${done ? '✅ Done!' : 'Tap to mark'}</div>
      <div class="habit-check">${done ? '✓' : ''}</div>
    `;
    card.addEventListener('click', e => {
      if (e.target.classList.contains('habit-delete')) return;
      toggleHabit(habit.id);
    });
    card.querySelector('.habit-delete').addEventListener('click', e => {
      e.stopPropagation();
      removeHabit(habit.id);
    });
    list.appendChild(card);
  });
}

function toggleHabit(id) {
  State.dayData.habits[id] = !State.dayData.habits[id];
  State.save();
  renderAll();
  if (State.dayData.habits[id]) { toast('🔥 Habit done!'); vibrate([20, 10, 20]); }
}

function addHabit(name, emoji) {
  name = name.trim();
  if (!name) { toast('⚠️ Enter a habit name!'); return; }
  const habit = { id: uid(), name, emoji };
  State.habits.push(habit);
  DB.saveHabits(State.habits);
  renderHabits();
  toast('🔥 Habit added!');
  vibrate(20);
}

function removeHabit(id) {
  State.habits = State.habits.filter(h => h.id !== id);
  DB.saveHabits(State.habits);
  delete State.dayData.habits[id];
  State.save();
  renderHabits();
  toast('🗑 Habit removed');
}

// ── WATER ──────────────────────────────────
function renderWater() {
  const w = State.dayData.water;
  const goal = State.dayData.waterGoal || 8;
  const p = clamp(Math.round((w / goal) * 100), 0, 100);

  // Main display
  $('waterCount').textContent = w;
  $('waterDisplay').textContent = w;
  $('goalDisplay').textContent = goal;
  $('waterGoalDisplay').textContent = goal;
  $('goalValue').textContent = goal;
  $('waterBottleLabel').textContent = `${w} / ${goal}`;

  // Bottle fill
  const fill = $('waterFill');
  if (fill) fill.style.height = p + '%';

  // Progress text
  const msgs = ['Keep hydrating! 💪', 'Good start! 🌊', 'Halfway there! 🎯', 'Almost done! ⭐', 'Fully hydrated! 🏆'];
  const idx = p >= 100 ? 4 : p >= 75 ? 3 : p >= 50 ? 2 : p >= 25 ? 1 : 0;
  $('waterProgressText').textContent = msgs[idx];

  // Glass icons
  const glassGrid = $('waterGlasses');
  if (glassGrid) {
    glassGrid.innerHTML = '';
    for (let i = 0; i < goal; i++) {
      const g = document.createElement('div');
      g.className = `water-glass${i < w ? ' filled' : ''}`;
      g.textContent = '🥤';
      g.title = `Glass ${i + 1}`;
      g.addEventListener('click', () => {
        State.dayData.water = i < w ? i : i + 1;
        State.save(); renderWater(); updateStats();
      });
      glassGrid.appendChild(g);
    }
  }
  $('statWaterNum').textContent = `${w}/${goal}`;
  $('waterRing').setAttribute('stroke-dasharray', circ(p));
}

function changeWater(delta) {
  const goal = State.dayData.waterGoal || 8;
  State.dayData.water = clamp(State.dayData.water + delta, 0, goal);
  State.save();
  renderWater();
  updateStats();
  if (delta > 0) { toast('💧 Drank a glass!'); vibrate(15); }
}

function changeGoal(delta) {
  State.dayData.waterGoal = clamp((State.dayData.waterGoal || 8) + delta, 1, 20);
  State.save();
  renderWater();
}

// ── STATS & PROGRESS ─────────────────────────
function updateStats() {
  const d = State.dayData;
  const h = State.habits;

  const taskDone  = d.tasks.filter(t => t.done).length;
  const taskTotal = d.tasks.length;
  const habitDone  = h.filter(hb => d.habits[hb.id]).length;
  const habitTotal = h.length;
  const waterGoal = d.waterGoal || 8;
  const waterPct  = pct(Math.min(d.water, waterGoal), waterGoal);
  const taskPct   = pct(taskDone, taskTotal);
  const habitPct  = pct(habitDone, habitTotal);

  // Stat cards
  $('statTaskNum').textContent  = `${taskDone}/${taskTotal}`;
  $('statHabitNum').textContent = `${habitDone}/${habitTotal}`;
  $('taskRing').setAttribute('stroke-dasharray', circ(taskPct));
  $('habitRing').setAttribute('stroke-dasharray', circ(habitPct));

  // Overall progress
  const parts = [];
  if (taskTotal)  parts.push(taskPct);
  if (habitTotal) parts.push(habitPct);
  parts.push(waterPct);
  const overall = parts.length ? Math.round(parts.reduce((a, b) => a + b, 0) / parts.length) : 0;

  $('overallPct').textContent  = overall + '%';
  $('overallBar').style.width  = overall + '%';

  const msgs = ['Start your day!', 'Great start! 🚀', 'Making progress! 💪', 'Almost there! ⭐', 'Crushing it! 🏆', 'Perfect day! 🎉'];
  const mi = overall >= 100 ? 5 : overall >= 80 ? 4 : overall >= 60 ? 3 : overall >= 40 ? 2 : overall >= 20 ? 1 : 0;
  $('progressSub').textContent = msgs[mi];

  // Streak
  const streak = calcStreak();
  $('streakCount').textContent = streak;
  $('statStreakNum').textContent = streak;

  // Save progress
  d.progress = overall;
  DB.setDay(today(), d);
}

function calcStreak() {
  const all = DB.load();
  let streak = 0, date = new Date();
  for (let i = 0; i < 365; i++) {
    const key = date.toISOString().split('T')[0];
    const d = all[key];
    if (d && d.progress >= 30) streak++;
    else if (i > 0) break;
    date.setDate(date.getDate() - 1);
  }
  return streak;
}

// ── ANALYTICS ─────────────────────────────────
function renderAnalytics() {
  const all = DB.load();
  const days = [];
  const d = new Date();
  for (let i = 6; i >= 0; i--) {
    const dt = new Date(d); dt.setDate(d.getDate() - i);
    const key = dt.toISOString().split('T')[0];
    days.push({ key, label: dayName(key), data: all[key] || null });
  }

  // Weekly chart
  renderWeeklyChart(days);

  // Summary cards
  const valid = days.filter(x => x.data);
  const avgComp = valid.length ? Math.round(valid.reduce((a, x) => a + (x.data.progress || 0), 0) / valid.length) : 0;
  const best    = valid.sort((a, b) => (b.data.progress || 0) - (a.data.progress || 0))[0];
  const totalDone = valid.reduce((a, x) => a + (x.data.tasks || []).filter(t => t.done).length, 0);
  const waterAvg  = valid.length ? Math.round(valid.reduce((a, x) => a + (x.data.water || 0), 0) / valid.length * 10) / 10 : 0;

  $('avgCompletion').textContent = avgComp + '%';
  $('bestDay').textContent = best ? dayName(best.key) : '—';
  $('bestDayScore').textContent = best ? `${best.data.progress || 0}% done` : '';
  $('totalTasksDone').textContent = totalDone;
  $('waterAvg').textContent = waterAvg;

  // Trend
  const thisWeekAvg = avgComp;
  const lastWeekDays = [];
  for (let i = 13; i >= 7; i--) {
    const dt2 = new Date(d); dt2.setDate(d.getDate() - i);
    const key2 = dt2.toISOString().split('T')[0];
    if (all[key2]) lastWeekDays.push(all[key2].progress || 0);
  }
  const lastAvg = lastWeekDays.length ? Math.round(lastWeekDays.reduce((a, b) => a + b, 0) / lastWeekDays.length) : 0;
  const diff = thisWeekAvg - lastAvg;
  $('avgTrend').textContent = diff >= 0 ? `↑ ${diff}% vs last week` : `↓ ${Math.abs(diff)}% vs last week`;
  $('avgTrend').style.color = diff >= 0 ? 'var(--success)' : 'var(--danger)';

  // Streak calendar (last 21 days)
  renderStreakCalendar();

  // Habit stats
  renderHabitStats(days);

  // Streak display
  $('streakDisplay').textContent = calcStreak() + ' days';
}

function renderWeeklyChart(days) {
  const canvas = $('weeklyChart');
  if (!canvas) return;
  if (!window.Chart) return;

  const labels = days.map(d => d.label);
  const taskData  = days.map(d => {
    if (!d.data) return 0;
    const tasks = d.data.tasks || [];
    return pct(tasks.filter(t => t.done).length, tasks.length);
  });
  const habitData = days.map(d => {
    if (!d.data) return 0;
    const habs = State.habits;
    const done = habs.filter(h => d.data.habits && d.data.habits[h.id]).length;
    return pct(done, habs.length);
  });

  if (State.weeklyChart) { State.weeklyChart.destroy(); }

  State.weeklyChart = new Chart(canvas, {
    type: 'bar',
    data: {
      labels,
      datasets: [
        {
          label: 'Tasks %',
          data: taskData,
          backgroundColor: 'rgba(124,107,255,0.6)',
          borderColor: '#7c6bff',
          borderWidth: 2,
          borderRadius: 8,
        },
        {
          label: 'Habits %',
          data: habitData,
          backgroundColor: 'rgba(107,255,212,0.4)',
          borderColor: '#6bffd4',
          borderWidth: 2,
          borderRadius: 8,
        }
      ]
    },
    options: {
      responsive: true, maintainAspectRatio: true,
      animation: { duration: 800, easing: 'easeInOutQuart' },
      plugins: { legend: { display: false }, tooltip: {
        backgroundColor: 'rgba(20,20,40,0.9)',
        titleColor: '#e8e8f4', bodyColor: '#9898b8',
        borderColor: 'rgba(255,255,255,0.1)', borderWidth: 1,
        callbacks: { label: ctx => `${ctx.dataset.label}: ${ctx.parsed.y}%` }
      }},
      scales: {
        x: { grid: { color: 'rgba(255,255,255,0.05)' }, ticks: { color: '#9898b8', font: { size: 11 } } },
        y: { min: 0, max: 100, grid: { color: 'rgba(255,255,255,0.05)' }, ticks: { color: '#9898b8', callback: v => v + '%', font: { size: 11 } } }
      }
    }
  });
}

function renderStreakCalendar() {
  const cal = $('streakCalendar');
  if (!cal) return;
  cal.innerHTML = '';
  const all = DB.load();
  const d = new Date();

  for (let i = 20; i >= 0; i--) {
    const dt = new Date(d); dt.setDate(d.getDate() - i);
    const key = dt.toISOString().split('T')[0];
    const data = all[key];
    const prog = data ? (data.progress || 0) : 0;
    const isToday = key === today();

    const el = document.createElement('div');
    el.className = `streak-day${prog >= 80 ? ' full' : prog > 0 ? ' has-data' : ''}${isToday ? ' today' : ''}`;
    el.innerHTML = `<span>${dt.getDate()}</span>`;
    el.title = `${key}: ${prog}%`;
    cal.appendChild(el);
  }
}

function renderHabitStats(days) {
  const list = $('habitStats');
  if (!list) return;
  list.innerHTML = '';

  State.habits.forEach(habit => {
    const count = days.filter(d => d.data && d.data.habits && d.data.habits[habit.id]).length;
    const p = pct(count, 7);
    const item = document.createElement('div');
    item.className = 'habit-stat-item';
    item.innerHTML = `
      <span class="hs-emoji">${habit.emoji}</span>
      <span class="hs-name">${escHtml(habit.name)}</span>
      <div class="hs-bar-wrap"><div class="hs-bar" style="width:0%" data-pct="${p}"></div></div>
      <span class="hs-pct">${p}%</span>
    `;
    list.appendChild(item);
    // Animate bar
    setTimeout(() => item.querySelector('.hs-bar').style.width = p + '%', 100);
  });
}

// ── DASHBOARD ─────────────────────────────────
function renderDashboard() {
  renderTasks('dashTaskList', 5);
  updateStats();
}

// ── RENDER ALL ────────────────────────────────
function renderAll() {
  renderDashboard();
  renderTasks('taskList');
  renderHabits();
  renderWater();
  if (State.tab === 'analytics') renderAnalytics();
}

// ── SIDEBAR TOGGLE ────────────────────────────
function initSidebar() {
  const sidebar  = $('sidebar');
  const overlay  = $('sidebarOverlay');
  const hamburger = $('hamburgerBtn');

  function openSidebar() {
    sidebar.classList.add('open');
    overlay.classList.add('visible');
    document.body.style.overflow = 'hidden';
  }
  function closeSidebar() {
    sidebar.classList.remove('open');
    overlay.classList.remove('visible');
    document.body.style.overflow = '';
  }

  if (hamburger) hamburger.addEventListener('click', openSidebar);
  if (overlay)   overlay.addEventListener('click', closeSidebar);

  // Close sidebar when a nav item is tapped on mobile
  document.querySelectorAll('.nav-item').forEach(item => {
    item.addEventListener('click', () => {
      if (window.innerWidth <= 720) closeSidebar();
    });
  });

  // Mobile nuke button (inside sidebar)
  const mobileNuke = $('mobileNukeBtn');
  if (mobileNuke) {
    mobileNuke.addEventListener('click', async () => {
      closeSidebar();
      setTimeout(async () => {
        const ok = await confirm('Clear ALL app data?', 'This permanently wipes all tasks, habits, water logs and streaks from this device. Cannot be undone!', '💣');
        if (ok) {
          DB.nukeAll();
          toast('🗑 All data cleared!');
          setTimeout(() => location.reload(), 800);
        }
      }, 300);
    });
  }
}
function initInputs() {
  // Quick add
  $('quickTaskInput').addEventListener('keydown', e => {
    if (e.key === 'Enter') { addTask($('quickTaskInput').value); $('quickTaskInput').value = ''; }
  });
  $('quickAddBtn').addEventListener('click', () => {
    addTask($('quickTaskInput').value); $('quickTaskInput').value = '';
  });

  // Main task
  $('taskInput').addEventListener('keydown', e => {
    if (e.key === 'Enter') {
      addTask($('taskInput').value, $('taskCategory').value);
      $('taskInput').value = '';
    }
  });
  $('addTaskBtn').addEventListener('click', () => {
    addTask($('taskInput').value, $('taskCategory').value);
    $('taskInput').value = '';
  });

  // Clear all tasks
  $('clearAllTasks').addEventListener('click', async () => {
    if (!State.dayData.tasks.length) { toast('⚠️ No tasks to clear!'); return; }
    const ok = await confirm('Clear all tasks?', 'This removes all tasks for today.', '🗑');
    if (ok) { State.dayData.tasks = []; State.save(); renderAll(); toast('🗑 All tasks cleared'); }
  });

  // Filter
  document.querySelectorAll('.filter-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.filter-btn').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      State.taskFilter = btn.dataset.filter;
      renderTasks('taskList');
    });
  });

  // Habit form toggle
  $('openAddHabit').addEventListener('click', () => {
    const form = $('addHabitForm');
    form.classList.toggle('hidden');
    if (!form.classList.contains('hidden')) $('habitInput').focus();
  });
  $('addHabitBtn').addEventListener('click', () => {
    addHabit($('habitInput').value, $('habitEmoji').value);
    $('habitInput').value = '';
    $('addHabitForm').classList.add('hidden');
  });
  $('habitInput').addEventListener('keydown', e => {
    if (e.key === 'Enter') {
      addHabit($('habitInput').value, $('habitEmoji').value);
      $('habitInput').value = '';
      $('addHabitForm').classList.add('hidden');
    }
  });

  // Water
  $('waterPlus').addEventListener('click',  () => changeWater(1));
  $('waterMinus').addEventListener('click', () => changeWater(-1));
  $('goalPlus').addEventListener('click',   () => changeGoal(1));
  $('goalMinus').addEventListener('click',  () => changeGoal(-1));

  // Nuke button (sidebar desktop)
  const nukeBtnSidebar = $('nukeBtn');
  if (nukeBtnSidebar) {
    nukeBtnSidebar.addEventListener('click', async () => {
      const ok = await confirm('Clear ALL data?', 'This permanently removes everything from this device.', '💣');
      if (ok) { DB.nukeAll(); location.reload(); }
    });
  }

  // ── DANGER ZONE (Analytics tab — works on phone & desktop) ──
  const clearTodayBtn = $('clearTodayBtn');
  if (clearTodayBtn) {
    clearTodayBtn.addEventListener('click', async () => {
      const ok = await confirm(
        "Clear today's data?",
        'Removes all tasks, habit completions and water logs for today only.',
        '🗓'
      );
      if (ok) {
        State.dayData = { tasks: [], habits: {}, water: 0, waterGoal: State.dayData.waterGoal || 8, progress: 0 };
        State.save();
        renderAll();
        toast("🗓 Today's data cleared!");
      }
    });
  }

  const nukeAllBtn = $('nukeAllBtn');
  if (nukeAllBtn) {
    nukeAllBtn.addEventListener('click', async () => {
      const ok = await confirm(
        'Delete ALL app data?',
        'Permanently wipes every task, habit, water log and streak from this device. Cannot be undone!',
        '💣'
      );
      if (ok) {
        DB.nukeAll();
        toast('💣 All data deleted!');
        setTimeout(() => location.reload(), 800);
      }
    });
  }
}

// ── UTILITY ───────────────────────────────────
function escHtml(str) {
  return String(str).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
}
function vibrate(pattern) {
  if ('vibrate' in navigator) navigator.vibrate(pattern);
}

// ── INIT ──────────────────────────────────────
function init() {
  State.load();
  initTheme();
  initSidebar();
  initTabs();
  initInputs();
  updateGreeting();
  renderAll();

  // Auto-update greeting
  setInterval(updateGreeting, 60000);

  console.log('⚡ LifeOS loaded!');
}

// ── BOOT ──────────────────────────────────────
document.addEventListener('DOMContentLoaded', initSplash);