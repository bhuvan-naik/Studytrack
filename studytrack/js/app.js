// StudyTrack - all logic in one file. Data lives in localStorage.
const $ = s => document.querySelector(s);
const $$ = s => [...document.querySelectorAll(s)];
const K = { s: 'st_sessions', t: 'st_timer', g: 'st_goal', q: 'st_tasks' };
const load = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
const put = (k, v) => localStorage.setItem(k, JSON.stringify(v));

let sessions = load(K.s, []);
let timer = load(K.t, null);
let goal = load(K.g, 4);
let tasks = load(K.q, []);
let view = 'dashboard';
let year = new Date().getFullYear();
let goalHit = false;
let charts = {};

const pad = n => String(n).padStart(2, '0');
const dkey = d => { d = new Date(d); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
const hms = s => `${pad(s / 3600 | 0)}:${pad(s % 3600 / 60 | 0)}:${pad(s % 60 | 0)}`;
const hh = s => (s / 3600).toFixed(1) + 'h';
const tm = t => new Date(t).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

const PALETTE = ['#34d399', '#60a5fa', '#fbbf24', '#a78bfa', '#f472b6', '#fb7185', '#38bdf8', '#2dd4bf'];
function subjColor(name) {
  const s = String(name || 'General');
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0;
  return PALETTE[h % PALETTE.length];
}

function toast(m) {
  const t = $('#toast');
  t.textContent = m;
  t.classList.add('show');
  clearTimeout(t._h);
  t._h = setTimeout(() => t.classList.remove('show'), 2200);
}

const saveSessions = () => { put(K.s, sessions); renderAll(); };
const saveTasks = () => { put(K.q, tasks); renderTasks(); };

// ---- Timer: stores timestamps of each running segment, so refresh/close never loses time ----
const elapsed = () => timer ? timer.segs.reduce((a, [s, e]) => a + ((e ?? Date.now()) - s), 0) / 1000 : 0;
const running = () => timer && timer.segs.at(-1)[1] === null;
const persistTimer = () => { timer ? put(K.t, timer) : localStorage.removeItem(K.t); updateButtons(); tick(); };

function start() {
  if (timer) return;
  timer = { segs: [[Date.now(), null]], subject: $('#subject').value.trim(), topic: $('#topic').value.trim() };
  goalHit = false;
  persistTimer();
}

function pause() {
  if (running()) {
    timer.segs.at(-1)[1] = Date.now();
    persistTimer();
  }
}

function resume() {
  if (timer && !running()) {
    timer.segs.push([Date.now(), null]);
    persistTimer();
  }
}

function stop() {
  if (!timer) return;
  pause();
  const t = timer;
  timer = null;
  persistTimer(); // clear first = no duplicate saves
  t.subject = $('#subject').value.trim() || t.subject || 'General';
  t.topic = $('#topic').value.trim() || t.topic;
  const days = {}; // split every segment at midnight
  for (let [s, e] of t.segs) {
    while (s < e) {
      const d = new Date(s);
      const next = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1).getTime();
      const end = Math.min(e, next);
      const k = dkey(s);
      days[k] ??= { a: s, b: end, sec: 0 };
      days[k].b = end;
      days[k].sec += (end - s) / 1000;
      s = end;
    }
  }
  Object.entries(days).forEach(([k, v]) => {
    if (v.sec >= 1) {
      sessions.push({ id: uid(), date: k, subject: t.subject, topic: t.topic || '', start: v.a, end: v.b, seconds: Math.round(v.sec) });
    }
  });
  $('#subject').value = '';
  $('#topic').value = '';
  saveSessions();
  toast('Session saved');
}

function updateButtons() {
  const r = running();
  $('#bStart').hidden = !!timer;
  $('#bPause').hidden = !r;
  $('#bResume').hidden = !timer || r;
  $('#bStop').hidden = !timer;
  document.querySelector('.ringwrap').classList.toggle('run', r);
  const s = $('#state');
  s.textContent = !timer ? 'Idle' : r ? 'Running' : 'Paused';
  s.className = 'pill ' + (!timer ? '' : r ? 'run' : 'pause');

  const mini = $('#miniTimer');
  if (mini) {
    mini.hidden = !timer;
    mini.classList.toggle('paused', !!timer && !r);
  }
  if (timer) {
    $('#subject').value = $('#subject').value || timer.subject;
    $('#topic').value = $('#topic').value || timer.topic;
  }
}

function tick() {
  const e = elapsed();
  const clockStr = hms(e);
  $('#clock').textContent = clockStr;
  if ($('#miniClock')) $('#miniClock').textContent = clockStr;
  document.title = timer ? `${clockStr} · StudyTrack` : 'StudyTrack';
  const day = (byDay()[dkey(Date.now())] || 0) + e;
  const p = goal ? day / (goal * 3600) : 0;
  const pct = Math.round(p * 100);
  $('#ring').style.strokeDashoffset = 553 * (1 - Math.min(1, p));
  $('#goalTxt').textContent = `${hh(day)} of ${goal}h`;
  $('#goalBar').style.width = Math.min(100, p * 100) + '%';
  if ($('#goalBadge')) $('#goalBadge').textContent = `${pct}%`;
  $('#goalPct').textContent = p >= 1
    ? 'Target reached. Great work!'
    : `${pct}% done · ${hh(Math.max(0, goal * 3600 - day))} remaining`;
  if (p >= 1 && timer && !goalHit) {
    goalHit = true;
    toast('Daily target reached!');
  }
}

// ---- Stats ----
const byDay = () => {
  const m = {};
  sessions.forEach(s => m[s.date] = (m[s.date] || 0) + s.seconds);
  return m;
};
const sumP = (m, p) => Object.entries(m).reduce((a, [k, v]) => a + (k.startsWith(p) ? v : 0), 0);

function streaks(m) {
  const ks = Object.keys(m).filter(k => m[k] > 0).sort();
  let best = 0, run = 0, prev = null;
  for (const k of ks) {
    const d = new Date(k + 'T00:00');
    run = prev && dkey(new Date(prev.getFullYear(), prev.getMonth(), prev.getDate() + 1)) === k ? run + 1 : 1;
    best = Math.max(best, run);
    prev = d;
  }
  let cur = 0, d = new Date();
  if (!m[dkey(d)]) d.setDate(d.getDate() - 1);
  while (m[dkey(d)] > 0) {
    cur++;
    d.setDate(d.getDate() - 1);
  }
  return { cur, best };
}

function countTo(el, to, fmt) {
  const from = el._v || 0;
  el._v = to;
  const t0 = performance.now();
  (function f(t) {
    const p = Math.min(1, (t - t0) / 700);
    const e = 1 - Math.pow(1 - p, 3);
    el.textContent = fmt(from + (to - from) * e);
    if (p < 1) requestAnimationFrame(f);
  })(t0);
}

function renderStats() {
  const m = byDay(), n = new Date();
  const ws = new Date(n.getFullYear(), n.getMonth(), n.getDate() - ((n.getDay() + 6) % 7));
  const total = sessions.reduce((a, s) => a + s.seconds, 0);
  const keys = Object.keys(m).sort();
  const first = keys[0] ? new Date(keys[0] + 'T00:00') : n;
  const days = Math.max(1, Math.round((new Date(dkey(n) + 'T00:00') - first) / 864e5) + 1);
  const st = streaks(m);
  const best = keys.reduce((b, k) => m[k] > (m[b] || 0) ? k : b, null);
  const week = Object.entries(m).reduce((a, [k, v]) => a + (k >= dkey(ws) ? v : 0), 0);

  const L = [
    ['Today', m[dkey(n)] || 0, v => hh(v * 3600)],
    ['Total', total, v => hh(v * 3600)],
    ['This week', week, v => hh(v * 3600)],
    ['This month', sumP(m, dkey(n).slice(0, 7)), v => hh(v * 3600)],
    ['Daily average', total / days, v => hh(v * 3600)],
    ['Current streak', st.cur, v => Math.round(v) + ' days'],
    ['Longest streak', st.best, v => Math.round(v) + ' days']
  ];

  if (!$('#stats').children.length) {
    $('#stats').innerHTML = [...L, ['Best day']].map((_, i) => `<div class="stat${i === 0 || i === 5 ? ' hi' : ''}"><span></span><b></b></div>`).join('');
  }
  [...$('#stats').children].forEach((c, i) => {
    c.querySelector('span').textContent = i < 7 ? L[i][0] : 'Best day';
    const b = c.querySelector('b');
    if (i < 7) countTo(b, i < 5 ? L[i][1] / 3600 : L[i][1], i < 5 ? v => v.toFixed(1) + 'h' : L[i][2]);
    else b.textContent = best ? `${hh(m[best])} · ${new Date(best + 'T00:00').toLocaleDateString('en', { day: 'numeric', month: 'short' })}` : '–';
  });
}

// ---- Heatmap ----
let heatAnim = true;
function renderHeat() {
  const m = byDay(), h = $('#heat'), hm = $('#heatMonths');
  $('#yLbl').textContent = year;
  let out = '', j = new Date(year, 0, 1).getDay();
  for (let i = 0; i < j; i++) out += '<i class="sp"></i>';

  let lastMonth = -1;
  const monthCols = [];
  for (let d = new Date(year, 0, 1), i = 0; d.getFullYear() === year; d.setDate(d.getDate() + 1), i++) {
    const col = (i + j) / 7 | 0;
    if (d.getMonth() !== lastMonth && d.getDate() <= 7) {
      lastMonth = d.getMonth();
      monthCols[col] = d.toLocaleString('en', { month: 'short' });
    }
    const k = dkey(d), r = (m[k] || 0) / 3600 / (goal || 4);
    const l = !r ? 0 : r < .25 ? 1 : r < .5 ? 2 : r < 1 ? 3 : 4;
    out += `<i class="l${l}" data-d="${k}" style="${heatAnim ? `animation-delay:${col * 12}ms` : 'animation:none'}"></i>`;
  }
  h.innerHTML = out;
  if (hm) {
    const totalCols = Math.ceil((j + (new Date(year, 11, 31) - new Date(year, 0, 1)) / 864e5 + 1) / 7);
    let mHtml = '';
    for (let c = 0; c < totalCols; c++) mHtml += `<span>${monthCols[c] || ''}</span>`;
    hm.innerHTML = mHtml;
  }
  heatAnim = false;
}

const showDay = e => {
  const k = e.target.dataset?.d;
  if (k) {
    $('#heatInfo').textContent = `${new Date(k + 'T00:00').toLocaleDateString('en', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })}: ${hh(byDay()[k] || 0)} studied`;
  }
};
$('#heat').addEventListener('mouseover', showDay);
$('#heat').addEventListener('click', showDay);
$('#yPrev').onclick = () => { year--; heatAnim = true; renderHeat(); };
$('#yNext').onclick = () => { year++; heatAnim = true; renderHeat(); };

// ---- Charts ----
Chart.defaults.color = '#94a3b8';
Chart.defaults.borderColor = 'rgba(255, 255, 255, 0.06)';
Chart.defaults.font.family = '"Inter", "Segoe UI", system-ui, sans-serif';
Chart.defaults.animation.duration = 750;

function buckets(r) {
  const n = new Date(), o = [];
  if (r === 'year') {
    for (let m = 0; m < 12; m++) o.push({ l: new Date(n.getFullYear(), m).toLocaleString('en', { month: 'short' }), p: `${n.getFullYear()}-${pad(m + 1)}` });
  } else if (r === 'month') {
    const dim = new Date(n.getFullYear(), n.getMonth() + 1, 0).getDate();
    for (let d = 1; d <= dim; d++) o.push({ l: d, p: dkey(new Date(n.getFullYear(), n.getMonth(), d)) });
  } else {
    const ws = new Date(n.getFullYear(), n.getMonth(), n.getDate() - ((n.getDay() + 6) % 7));
    for (let i = 0; i < 7; i++) {
      const d = new Date(ws.getFullYear(), ws.getMonth(), ws.getDate() + i);
      o.push({ l: d.toLocaleString('en', { weekday: 'short' }), p: dkey(d) });
    }
  }
  return o;
}

function mk(id, type, labels, data, extra = {}) {
  charts[id]?.destroy();
  charts[id] = new Chart($('#' + id), {
    type,
    data: {
      labels,
      datasets: [{
        data,
        backgroundColor: '#10b981',
        hoverBackgroundColor: '#34d399',
        borderColor: '#34d399',
        borderRadius: 8,
        borderSkipped: false,
        tension: 0.35,
        ...extra
      }]
    },
    options: {
      maintainAspectRatio: false,
      plugins: {
        legend: { display: false },
        tooltip: {
          backgroundColor: '#0f172a',
          borderColor: 'rgba(255,255,255,0.12)',
          borderWidth: 1,
          padding: 10,
          cornerRadius: 8,
          callbacks: { label: c => ` ${c.parsed.y.toFixed(2)} hrs` }
        }
      },
      scales: {
        x: { grid: { display: false } },
        y: { beginAtZero: true, ticks: { callback: v => v + 'h' } }
      }
    }
  });
}

function renderCharts() {
  const m = byDay(), val = b => b.map(x => +(sumP(m, x.p) / 3600).toFixed(2));
  if (view === 'dashboard') {
    const b = buckets('week');
    mk('cWeek', 'bar', b.map(x => x.l), val(b));
  }
  if (view === 'analytics') {
    const r = $('#range').value, b = buckets(r), ps = b.map(x => x.p), bm = buckets('year');
    mk('cRange', 'bar', b.map(x => x.l), val(b));
    mk('cMonth', 'bar', bm.map(x => x.l), val(bm), { backgroundColor: '#6366f1', hoverBackgroundColor: '#818cf8', borderColor: '#818cf8' });
    const t = [...Array(30)].map((_, i) => { const d = new Date(); d.setDate(d.getDate() - 29 + i); return d; });
    const ctx = $('#cTrend').getContext('2d');
    const grad = ctx.createLinearGradient(0, 0, 0, 260);
    grad.addColorStop(0, 'rgba(16, 185, 129, 0.32)');
    grad.addColorStop(1, 'rgba(16, 185, 129, 0.0)');
    mk('cTrend', 'line', t.map(d => d.getDate()), t.map(d => +((m[dkey(d)] || 0) / 3600).toFixed(2)), {
      fill: true,
      backgroundColor: grad,
      borderWidth: 2.5,
      pointRadius: 0,
      pointHoverRadius: 5
    });

    const sub = {};
    sessions.filter(s => ps.some(p => s.date.startsWith(p))).forEach(s => sub[s.subject] = (sub[s.subject] || 0) + s.seconds / 3600);
    charts.cSubj?.destroy();
    const labels = Object.keys(sub);
    charts.cSubj = new Chart($('#cSubj'), {
      type: 'doughnut',
      data: {
        labels,
        datasets: [{
          data: Object.values(sub).map(v => +v.toFixed(2)),
          backgroundColor: labels.map(subjColor),
          borderColor: '#111827',
          borderWidth: 3,
          hoverOffset: 6
        }]
      },
      options: {
        maintainAspectRatio: false,
        cutout: '66%',
        plugins: {
          legend: { position: 'bottom', labels: { usePointStyle: true, boxWidth: 8, padding: 14 } },
          tooltip: {
            backgroundColor: '#0f172a',
            borderColor: 'rgba(255,255,255,0.12)',
            borderWidth: 1,
            padding: 10,
            cornerRadius: 8,
            callbacks: { label: c => ` ${c.label}: ${c.parsed} hrs` }
          }
        }
      }
    });
  }
}

// ---- Lists, history, edit dialog ----
function renderLists() {
  const sorted = [...sessions].sort((a, b) => b.start - a.start);
  const subjects = [...new Set(sorted.map(x => x.subject).filter(Boolean))];

  $('#recent').innerHTML = sorted.slice(0, 5).map(x => `
    <div class="rec">
      <div class="rec-meta">
        <span class="subj-badge"><i class="subj-dot" style="background:${subjColor(x.subject)}"></i>${esc(x.subject)}</span>
        <span class="rec-topic">${esc(x.topic) || 'No topic'} · ${x.date}</span>
      </div>
      <span class="dur-pill">${hms(x.seconds)}</span>
    </div>`).join('') || '<p class="empty">No sessions yet. Press Start Focus to begin.</p>';

  // Quick-select subject chips
  if ($('#subjChips')) {
    $('#subjChips').innerHTML = subjects.slice(0, 6).map(s =>
      `<button type="button" class="chip" data-chip="${esc(s)}"><i style="background:${subjColor(s)}"></i>${esc(s)}</button>`
    ).join('');
  }

  // History subject filter dropdown (preserve selection)
  const fSubjEl = $('#histSubj');
  const prevSubj = fSubjEl ? fSubjEl.value : '';
  if (fSubjEl) {
    fSubjEl.innerHTML = '<option value="">All subjects</option>' + subjects.map(v => `<option value="${esc(v)}">${esc(v)}</option>`).join('');
    fSubjEl.value = subjects.includes(prevSubj) ? prevSubj : '';
  }

  const q = ($('#histSearch')?.value || '').trim().toLowerCase();
  const sf = fSubjEl ? fSubjEl.value : '';
  const filtered = sorted.filter(x => {
    const matchSubj = !sf || x.subject === sf;
    const matchQ = !q || x.subject.toLowerCase().includes(q) || (x.topic || '').toLowerCase().includes(q);
    return matchSubj && matchQ;
  });

  $('#rows').innerHTML = filtered.map(x => `
    <tr>
      <td>${x.date}</td>
      <td><span class="subj-badge"><i class="subj-dot" style="background:${subjColor(x.subject)}"></i>${esc(x.subject)}</span></td>
      <td>${esc(x.topic) || '<span class="muted">–</span>'}</td>
      <td>${tm(x.start)}</td>
      <td>${tm(x.end)}</td>
      <td><span class="dur-pill">${hms(x.seconds)}</span></td>
      <td><button data-e="${x.id}">Edit</button><button class="d" data-x="${x.id}">Delete</button></td>
    </tr>`).join('') || `<tr><td colspan="7" class="empty">${sessions.length ? 'No matching sessions.' : 'No sessions yet.'}</td></tr>`;

  $('#subjects').innerHTML = subjects.map(v => `<option value="${esc(v)}">`).join('');
}

if ($('#subjChips')) {
  $('#subjChips').onclick = e => {
    const btn = e.target.closest('[data-chip]');
    if (!btn) return;
    $('#subject').value = btn.dataset.chip;
    $('#topic').focus();
  };
}
if ($('#histSearch')) $('#histSearch').oninput = renderLists;
if ($('#histSubj')) $('#histSubj').onchange = renderLists;

$('#rows').onclick = e => {
  const b = e.target;
  if (b.dataset.x && confirm('Delete this session?')) {
    sessions = sessions.filter(x => x.id !== b.dataset.x);
    saveSessions();
    toast('Session deleted');
  }
  if (b.dataset.e) openDlg(sessions.find(x => x.id === b.dataset.e));
};

function openDlg(s) {
  $('#dTitle').textContent = s ? 'Edit session' : 'Add session';
  const d = new Date(s ? s.start : Date.now());
  $('#fId').value = s?.id || '';
  $('#fDate').value = s?.date || dkey(d);
  $('#fSub').value = s?.subject || '';
  $('#fTop').value = s?.topic || '';
  $('#fStart').value = `${pad(d.getHours())}:${pad(d.getMinutes())}`;
  $('#fMin').value = s ? Math.round(s.seconds / 60) || 1 : 30;
  $('#dlg').showModal();
}

$('#bAdd').onclick = () => openDlg();
$('#fCancel').onclick = () => $('#dlg').close();
$('#f').onsubmit = e => {
  e.preventDefault();
  const start = new Date(`${$('#fDate').value}T${$('#fStart').value}`).getTime();
  const sec = $('#fMin').value * 60;
  const id = $('#fId').value;
  const rec = { id: id || uid(), date: $('#fDate').value, subject: $('#fSub').value.trim(), topic: $('#fTop').value.trim(), start, end: start + sec * 1000, seconds: sec };
  if (!id && sessions.some(x => x.start === start && x.seconds === sec && x.subject === rec.subject)) {
    return toast('That session already exists');
  }
  sessions = id ? sessions.map(x => x.id === id ? rec : x) : [...sessions, rec];
  $('#dlg').close();
  saveSessions();
  toast('Session saved');
};

// ---- Study Queue / Tasks ----
function renderTasks() {
  const list = $('#taskList');
  if (!list) return;
  const pending = tasks.filter(t => !t.done).length;
  if ($('#taskCount')) $('#taskCount').textContent = `${pending} pending`;
  const ordered = [...tasks].sort((a, b) => Number(a.done) - Number(b.done));
  list.innerHTML = ordered.map(t => `
    <div class="task-item${t.done ? ' done' : ''}" data-tid="${t.id}">
      <label class="task-left">
        <input type="checkbox" ${t.done ? 'checked' : ''} data-toggle="${t.id}">
        <span class="task-text">
          ${t.subject ? `<span class="subj-badge"><i class="subj-dot" style="background:${subjColor(t.subject)}"></i>${esc(t.subject)}</span>` : ''}
          <span class="task-title">${esc(t.title)}</span>
        </span>
      </label>
      <div class="task-actions">
        ${!t.done ? `<button type="button" class="btn btn-xs g" data-focus="${t.id}">Focus</button>` : ''}
        <button type="button" class="btn btn-xs r" data-del-task="${t.id}">Remove</button>
      </div>
    </div>`).join('') || '<p class="empty">No tasks in your study queue yet. Add one above to plan your next focus block.</p>';
}

if ($('#taskForm')) {
  $('#taskForm').onsubmit = e => {
    e.preventDefault();
    const title = $('#taskTitle').value.trim();
    if (!title) return;
    const subject = $('#taskSubject').value.trim();
    tasks.unshift({ id: uid(), subject, title, done: false });
    $('#taskTitle').value = '';
    saveTasks();
    toast('Task added to queue');
  };
}

if ($('#taskList')) {
  $('#taskList').onclick = e => {
    const tog = e.target.dataset.toggle;
    if (tog) {
      tasks = tasks.map(t => t.id === tog ? { ...t, done: !t.done } : t);
      saveTasks();
      return;
    }
    const del = e.target.dataset.delTask;
    if (del) {
      tasks = tasks.filter(t => t.id !== del);
      saveTasks();
      toast('Task removed');
      return;
    }
    const foc = e.target.dataset.focus;
    if (foc) {
      const t = tasks.find(x => x.id === foc);
      if (!t) return;
      if (t.subject) $('#subject').value = t.subject;
      $('#topic').value = t.title;
      if (view !== 'dashboard' && view !== 'timer') go('timer');
      window.scrollTo({ top: 0, behavior: 'smooth' });
      toast('Loaded into timer');
    }
  };
}

// ---- Settings, export/import ----
$('#bGoal').onclick = () => {
  goal = Math.max(.5, +$('#goalIn').value || 4);
  put(K.g, goal);
  heatAnim = true;
  renderAll();
  toast('Target saved');
};

const dl = (n, t, type) => {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([t], { type }));
  a.download = n;
  a.click();
};

$('#bJson').onclick = () => dl('studytrack-backup.json', JSON.stringify({ goal, sessions, tasks }, null, 2), 'application/json');
$('#bCsv').onclick = () => dl('studytrack.csv', 'Date,Subject,Topic,Start,End,Seconds\n' + sessions.map(s => [s.date, s.subject, s.topic, new Date(s.start).toISOString(), new Date(s.end).toISOString(), s.seconds].map(v => `"${String(v).replace(/"/g, '""')}"`).join(',')).join('\n'), 'text/csv');
$('#bImp').onclick = () => $('#file').click();
$('#file').onchange = async e => {
  try {
    const d = JSON.parse(await e.target.files[0].text());
    const ids = new Set(sessions.map(s => s.id));
    const add = (d.sessions || []).filter(s => s.id && s.date && s.seconds >= 0 && !ids.has(s.id));
    sessions = [...sessions, ...add];
    if (Array.isArray(d.tasks)) {
      const tids = new Set(tasks.map(t => t.id));
      tasks = [...tasks, ...d.tasks.filter(t => t.id && t.title && !tids.has(t.id))];
      put(K.q, tasks);
    }
    if (d.goal) goal = d.goal;
    put(K.g, goal);
    saveSessions();
    toast(`Imported ${add.length} sessions`);
  } catch {
    toast('Not a valid StudyTrack backup');
  }
  e.target.value = '';
};

$('#bClear').onclick = () => {
  if (confirm('Delete ALL study data? Export a backup first.')) {
    sessions = [];
    tasks = [];
    timer = null;
    put(K.q, tasks);
    persistTimer();
    saveSessions();
  }
};

// ---- Navigation & start-up ----
function go(v) {
  view = v;
  document.body.dataset.view = v;
  heatAnim = v === 'dashboard';
  $$('nav [data-nav]').forEach(b => b.classList.toggle('on', b.dataset.nav === v));
  $$('[data-v]').forEach(e => e.hidden = !e.dataset.v.split(' ').includes(v));
  renderAll();
}

$$('[data-nav]').forEach(b => b.onclick = () => go(b.dataset.nav));
$('#range').onchange = renderCharts;

function renderAll() {
  renderStats();
  renderHeat();
  renderCharts();
  renderLists();
  renderTasks();
  $('#goalIn').value = goal;
  tick();
}

$('#bStart').onclick = start;
$('#bPause').onclick = pause;
$('#bResume').onclick = resume;
$('#bStop').onclick = stop;
$('#today').textContent = new Date().toLocaleDateString('en', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
go('dashboard');
updateButtons();
setInterval(tick, 250);
document.addEventListener('keydown', e => {
  if (e.code === 'Space' && !/INPUT|TEXTAREA|SELECT/.test(e.target.tagName)) {
    e.preventDefault();
    timer ? (running() ? pause() : resume()) : start();
  }
});
