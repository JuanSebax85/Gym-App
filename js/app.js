import { DAYS, EXERCISES, MUSCLES, GUIDE, WARMUP, WMOVES, videoUrl } from './data.js';
import { getAnim } from './poses.js';
import * as sync from './sync.js';

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

const ICON = {
  chev: '<svg viewBox="0 0 24 24"><path d="M9 5l7 7-7 7"/></svg>',
  chevL: '<svg viewBox="0 0 24 24"><path d="M15 5l-7 7 7 7"/></svg>',
  check: '<svg viewBox="0 0 24 24"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>',
  play: '<svg viewBox="0 0 24 24"><path d="M8 5l11 7-11 7z"/></svg>',
};

/* ================= Almacenamiento ================= */
const KEY = 'forma.v1';
const blank = () => ({ v: 1, logs: {}, walk: {}, warm: {} });
let db = (() => { try { return { ...blank(), ...JSON.parse(localStorage.getItem(KEY) || '{}') }; } catch { return blank(); } })();
const save = (bump = true) => {
  if (bump) db.t = Date.now();
  try { localStorage.setItem(KEY, JSON.stringify(db)); } catch { toast('No se pudo guardar (almacenamiento lleno)'); }
  if (bump) schedulePush();
};

/* ================= Sincronización (Supabase) ================= */
const syncUi = { mode: 'in', msg: '', last: null, step: 'email', mail: '', busy: false };
let pushTimer = null;
function schedulePush() {
  if (!sync.signedIn()) return;
  clearTimeout(pushTimer);
  pushTimer = setTimeout(() => syncNow(), 1800);
}
// Un "día" = series + marcas de ese día. Se compara contra la última versión enviada (db.sig) para saber qué falta subir.
const dayDoc = (d) => JSON.stringify([db.logs[d] || {}, db.walk[d] || false, db.warm[d] || {}]);
const allDates = () => [...new Set([...Object.keys(db.logs), ...Object.keys(db.walk), ...Object.keys(db.warm)])];
const exName = (id) => (EXERCISES[id] || WMOVES[id] || {}).name || id;

async function syncNow({ first = false, quiet = true } = {}) {
  if (!sync.signedIn() || syncUi.busy || !navigator.onLine) return;
  syncUi.busy = true;
  try {
    // 1) bajar lo que hay en la nube
    const [rs, rc] = await Promise.all([sync.fetchAll('sets', 'performed_on,exercise_id,set_no,weight_kg,reps,done'), sync.fetchAll('checks', 'day,kind,item,done')]);
    const rLogs = {}, rWalk = {}, rWarm = {};
    for (const r of rs) { ((rLogs[r.performed_on] ||= {})[r.exercise_id] ||= [])[r.set_no - 1] = { kg: r.weight_kg == null ? '' : +r.weight_kg, reps: r.reps ?? '', done: !!r.done }; }
    for (const r of rc) { if (r.kind === 'walk') rWalk[r.day] = !!r.done; else if (r.kind === 'warmup') (rWarm[r.day] ||= {})[r.item] = !!r.done; }
    const sig = db.sig || {};
    const local = new Set(allDates());
    const remote = new Set([...Object.keys(rLogs), ...Object.keys(rWalk), ...Object.keys(rWarm)]);
    // 2) fechas con cambios locales sin subir (o primera vez)
    const dirty = new Set([...local].filter((d) => sig[d] !== dayDoc(d)));
    for (const d of Object.keys(sig)) if (!local.has(d)) dirty.add(d); // borradas aquí
    // 3) las fechas limpias se actualizan con la nube
    for (const d of new Set([...remote, ...local])) {
      if (dirty.has(d)) continue;
      if (remote.has(d)) {
        if (rLogs[d]) db.logs[d] = Object.fromEntries(Object.entries(rLogs[d]).map(([k, v]) => [k, v.filter(Boolean)])); else delete db.logs[d];
        if (d in rWalk) db.walk[d] = rWalk[d]; else delete db.walk[d];
        if (rWarm[d]) db.warm[d] = rWarm[d]; else delete db.warm[d];
      } else { delete db.logs[d]; delete db.walk[d]; delete db.warm[d]; } // la nube ya no la tiene
    }
    // 4) subir las fechas con cambios locales
    const dates = [...dirty];
    if (dates.length) {
      const sets = [], checks = [], ex = new Map();
      for (const d of dates) {
        for (const [id, arr] of Object.entries(db.logs[d] || {})) {
          arr.forEach((s, i) => { sets.push({ performed_on: d, exercise_id: id, set_no: i + 1, weight_kg: s.kg === '' || s.kg == null ? null : Number(s.kg), reps: s.reps === '' || s.reps == null ? null : parseInt(s.reps, 10), done: !!s.done }); });
          ex.set(id, { id, name: exName(id) });
        }
        if (d in db.walk) checks.push({ day: d, kind: 'walk', item: 'walk', done: !!db.walk[d] });
        for (const [i, v] of Object.entries(db.warm[d] || {})) checks.push({ day: d, kind: 'warmup', item: String(i), done: !!v });
      }
      await sync.ensureExercises([...ex.values()]);
      await sync.replaceDates(dates, sets, checks);
    }
    // 5) recordar lo enviado
    db.sig = Object.fromEntries(allDates().map((d) => [d, dayDoc(d)]));
    save(false);
    syncUi.last = new Date(); syncUi.msg = '';
    if (!quiet) toast('Sincronizado');
    if (!location.hash.startsWith('#/e/')) route();
  } catch (e) {
    syncUi.msg = e.status === 404 || /relation|schema cache|sets|checks/i.test(e.message) ? 'Falta crear las tablas en Supabase (supabase.sql)' : 'No se pudo sincronizar';
    if (!quiet) toast(syncUi.msg);
  } finally { syncUi.busy = false; if (location.hash === '#/p') renderProgress(); }
}
window.addEventListener('online', () => syncNow());
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') syncNow(); });


/* ================= Fechas ================= */
const pad = (n) => String(n).padStart(2, '0');
const iso = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const today = () => new Date();
function weekDates(ref = today()) {
  const d = new Date(ref.getFullYear(), ref.getMonth(), ref.getDate());
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  return DAYS.map((_, i) => { const x = new Date(d); x.setDate(d.getDate() + i); return x; });
}
const dayIndexToday = () => (today().getDay() + 6) % 7;
const dateFor = (dayKey) => iso(weekDates()[DAYS.findIndex((d) => d.key === dayKey)]);
const fmtDate = (s) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d).toLocaleDateString('es-CO', { day: 'numeric', month: 'short' }).replace('.', ''); };

/* ================= Utilidades de rutina ================= */
const repRange = (r) => { const m = String(r).split(/[–-]/).map(Number); return [m[0], m[1] ?? m[0]]; };
const fmtRest = (s) => (s >= 60 ? `${Math.floor(s / 60)}:${pad(s % 60)} min` : `${s} s`);
const fmtKg = (n) => (n === '' || n == null || isNaN(n) ? '' : String(Math.round(n * 100) / 100).replace('.', ','));
const parseNum = (v) => { const n = parseFloat(String(v).replace(',', '.')); return isFinite(n) ? Math.max(0, n) : ''; };
const dayEx = (day) => day.exercises;
const dayOf = (exId) => DAYS.find((d) => d.key === EXERCISES[exId].day);

function lastSession(exId, before) {
  const dates = Object.keys(db.logs).filter((d) => d < before && db.logs[d][exId]?.some((s) => s.done)).sort();
  if (!dates.length) return null;
  const date = dates[dates.length - 1];
  return { date, sets: db.logs[date][exId].filter((s) => s.done) };
}
function ensureLog(date, ex) {
  db.logs[date] ||= {};
  let log = db.logs[date][ex.id];
  if (!log) {
    const last = lastSession(ex.id, date);
    const [lo] = repRange(ex.reps);
    log = Array.from({ length: ex.sets }, (_, i) => {
      const ref = last?.sets[i] ?? last?.sets[last.sets.length - 1];
      return { kg: ref?.kg ?? '', reps: ref?.reps ?? lo, done: false };
    });
    db.logs[date][ex.id] = log;
  }
  return log;
}
function suggestion(ex, date) {
  const last = lastSession(ex.id, date);
  if (!last) return null;
  const [, hi] = repRange(ex.reps);
  const ok = last.sets.length >= ex.sets && last.sets.every((s) => s.reps >= hi && s.kg !== '');
  if (!ok) return null;
  const w = Math.max(...last.sets.map((s) => s.kg));
  const nw = Math.max(w + 0.5, Math.round((w * 1.03) / 0.5) * 0.5);
  return { w: nw, pct: Math.round((nw / w - 1) * 100) };
}
const setsDone = (date, ex) => (db.logs[date]?.[ex.id] || []).filter((s) => s.done).length;
const daySets = (day, date) => day.exercises.reduce((a, e) => a + setsDone(date, e), 0);
const dayTotal = (day) => day.exercises.reduce((a, e) => a + e.sets, 0);
const dayVolume = (day, date) => day.exercises.reduce((a, e) => a + (db.logs[date]?.[e.id] || []).filter((s) => s.done).reduce((v, s) => v + (s.kg || 0) * (s.reps || 0), 0), 0);
const estMinutes = (day) => Math.round(day.exercises.reduce((a, e) => a + e.sets * (45 + e.rest), 0) / 60);

/* ================= Toast / audio / vibración ================= */
function toast(msg) {
  const t = document.createElement('div'); t.className = 'toast'; t.textContent = msg; document.body.appendChild(t);
  setTimeout(() => t.remove(), 2200);
}

/* ================= Estado de UI ================= */
const ui = { day: DAYS[dayIndexToday()].key, openProg: null };

/* ================= Vistas principales ================= */
const view = $('#view');

function ring(pct, size = 84) {
  const r = 34, c = 2 * Math.PI * r;
  return `<svg viewBox="0 0 84 84"><circle cx="42" cy="42" r="${r}" fill="none"/><circle cx="42" cy="42" r="${r}" fill="none" stroke-dasharray="${c}" stroke-dashoffset="${c * (1 - pct)}"/></svg>`;
}

function renderHome() {
  const wd = weekDates();
  const day = DAYS.find((d) => d.key === ui.day);
  const date = dateFor(day.key);
  const tIdx = dayIndexToday();
  const total = dayTotal(day), done = daySets(day, date);
  const pct = total ? done / total : 0;

  const weekHtml = DAYS.map((d, i) => {
    const dt = iso(wd[i]);
    const p = d.rest ? 0 : daySets(d, dt) / dayTotal(d);
    return `<button class="day${d.rest ? ' off' : ''}${i === tIdx ? ' today' : ''}${d.key === ui.day ? ' on' : ''}" data-day="${d.key}">
      <span>${d.name.slice(0, 3)}</span><b>${wd[i].getDate()}</b><div class="pip"><em style="width:${Math.round(p * 100)}%"></em></div></button>`;
  }).join('');

  let body;
  if (day.rest) {
    const walked = !!db.walk[date];
    body = `<div class="card restday page"><div class="moon">☾</div><h3>Día de descanso</h3><p>${esc(day.note)}</p>
      ${day.key === 'mie' ? `<button class="btn ${walked ? '' : 'pri'}" data-walk="${date}">${walked ? '✓ Caminata registrada' : 'Registrar caminata'}</button>` : ''}</div>`;
  } else {
    const vol = dayVolume(day, date);
    body = `<div class="bento page">
        <div class="card ring-card"><div class="ring">${ring(pct)}<div class="num">${Math.round(pct * 100)}%</div></div>
          <div><div class="stat">Series</div><div class="stat-v num">${done}<small>/ ${total}</small></div></div></div>
        <div class="card stack"><div><div class="stat">Duración est.</div><div class="stat-v num">${estMinutes(day)}<small>min</small></div></div>
          <div><div class="stat">Volumen</div><div class="stat-v num">${Math.round(vol).toLocaleString('es-CO')}<small>kg</small></div></div></div>
      </div>
      ${warmHtml(day, date)}
      <div class="sec"><h2>Ejercicios</h2><span>${day.exercises.length} en total</span></div>
      <div class="exlist page">${day.exercises.map((e, i) => exRow(e, i, date)).join('')}</div>`;
  }

  view.innerHTML = `<div class="page"><div class="eyebrow"><i></i>${wd[0].getDate()}–${wd[6].getDate()} ${wd[6].toLocaleDateString('es-CO', { month: 'long' })}</div>
    <h1>${day.name}<small>${esc(day.title)}</small></h1>
    ${day.rest ? '' : `<p class="note">${esc(day.note)}</p>`}
    <div class="week">${weekHtml}</div></div>${body}`;
}

function warmHtml(day, date) {
  const w = WARMUP[day.key]; if (!w) return '';
  const st = db.warm[date] || {};
  const n = w.items.filter((_, i) => st[i]).length;
  return `<details class="card warm page"><summary><span class="wt">Calentamiento<small>${esc(w.focus)} · ≈10 min</small></span><b class="num wc" data-wcount>${n}/${w.items.length}</b></summary>
    <ol>${w.items.map((it, i) => `<li><div class="wi${st[i] ? ' on' : ''}"><button class="wchk" data-warm="${date}|${i}" aria-label="Marcar ${esc(it.n)}" aria-pressed="${!!st[i]}"><i>${ICON.check}</i></button>
      <button class="wtxt" data-ex="${it.x}"><span><b>${esc(it.n)}</b><em>${esc(it.t)}</em><small>${esc(it.d)}</small></span><s>${ICON.chev}</s></button></div></li>`).join('')}</ol>
    <p class="note">Movilidad articular y activación muscular. El cardio y las series de aproximación van aparte. Si algo duele, omítelo.</p></details>`;
}

function exRow(e, i, date) {
  const n = setsDone(date, e);
  const segs = Array.from({ length: e.sets }, (_, k) => `<i class="${k < n ? 'd' : ''}"></i>`).join('');
  const chips = [...e.p.map((m) => `<span class="chip"><i></i>${MUSCLES[m]}</span>`), ...e.s.slice(0, 1).map((m) => `<span class="chip s"><i></i>${MUSCLES[m]}</span>`)].join('');
  return `<button class="exrow${n >= e.sets ? ' done' : ''}" data-ex="${e.id}">
    <span class="idx">${pad(i + 1)}</span>
    <div><h3>${esc(e.name)}</h3>
      <div class="meta"><b class="num">${e.sets} × ${e.reps}</b>${e.per ? ' ' + e.per : ''} · ${fmtRest(e.rest)}</div>
      <div class="chips">${chips}</div><div class="segs">${segs}</div></div>${ICON.chev}</button>`;
}

/* ---- Progreso ---- */
function sessionsOf(exId) {
  return Object.keys(db.logs).sort().map((d) => {
    const sets = (db.logs[d][exId] || []).filter((s) => s.done && s.kg !== '');
    if (!sets.length) return null;
    const top = sets.reduce((a, b) => (b.kg > a.kg || (b.kg === a.kg && b.reps > a.reps) ? b : a));
    return { date: d, sets, top: top.kg, reps: top.reps };
  }).filter(Boolean);
}
function spark(vals, w = 64, h = 26) {
  if (vals.length < 2) return '';
  const mn = Math.min(...vals), mx = Math.max(...vals), rg = mx - mn || 1;
  const pts = vals.map((v, i) => `${(i / (vals.length - 1)) * (w - 4) + 2},${h - 3 - ((v - mn) / rg) * (h - 6)}`);
  return `<svg class="spark" viewBox="0 0 ${w} ${h}"><path d="M${pts.join('L')}"/></svg>`;
}
function bigChart(ss) {
  const W = 320, H = 150, px = 30, py = 16;
  const vals = ss.map((s) => s.top);
  let mn = Math.min(...vals), mx = Math.max(...vals);
  if (mn === mx) { mn -= 2.5; mx += 2.5; }
  const x = (i) => px + (ss.length === 1 ? (W - px - 10) / 2 : (i / (ss.length - 1)) * (W - px - 10));
  const y = (v) => H - py - ((v - mn) / (mx - mn)) * (H - 2 * py);
  const line = ss.map((s, i) => `${i ? 'L' : 'M'}${x(i)},${y(s.top)}`).join('');
  const area = `${line}L${x(ss.length - 1)},${H - py}L${x(0)},${H - py}Z`;
  return `<svg class="chart" viewBox="0 0 ${W} ${H}"><defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#c8ff4d" stop-opacity=".28"/><stop offset="1" stop-color="#c8ff4d" stop-opacity="0"/></linearGradient></defs>
    <line class="ax" x1="${px}" x2="${W - 6}" y1="${H - py}" y2="${H - py}"/><line class="ax" x1="${px}" x2="${W - 6}" y1="${py}" y2="${py}"/>
    <text x="2" y="${py + 3}">${fmtKg(mx)}</text><text x="2" y="${H - py + 3}">${fmtKg(mn)}</text>
    <path class="ar" d="${area}"/><path class="ln" d="${line}"/>${ss.map((s, i) => `<circle cx="${x(i)}" cy="${y(s.top)}" r="3.5"/>`).join('')}</svg>`;
}
function accountHtml() {
  if (sync.signedIn()) {
    const t = syncUi.last ? syncUi.last.toLocaleTimeString('es-CO', { hour: '2-digit', minute: '2-digit' }) : '—';
    return `<p class="note" style="margin:0 0 4px">Conectado como <b>${esc(sync.email() || '')}</b></p>
      <p class="note" style="margin:0 0 12px">Tus registros se guardan en la nube y se sincronizan solos. Última sincronización: ${t}.${syncUi.msg ? ` <span style="color:#ff8a9c">${esc(syncUi.msg)}</span>` : ''}</p>
      <div class="tools"><button class="btn sm" data-act="sync-now">${syncUi.busy ? 'Sincronizando…' : 'Sincronizar ahora'}</button><button class="btn sm" data-act="sync-out">Cerrar sesión</button></div>`;
  }
  return `<p class="note" style="margin:0 0 10px">Inicia sesión para guardar tus registros en la nube y verlos en cualquier dispositivo. Si es tu primera vez, toca “Crear cuenta”.</p>
    <input class="inp" id="syncMail" type="email" inputmode="email" autocomplete="email" placeholder="tu@correo.com" value="${esc(syncUi.mail)}">
    <input class="inp" id="syncPass" type="password" autocomplete="current-password" placeholder="Contraseña (mínimo 6 caracteres)" style="margin-top:8px">
    <div class="tools"><button class="btn sm pri" data-act="sync-in">Entrar</button><button class="btn sm" data-act="sync-up">Crear cuenta</button></div>
    ${syncUi.msg ? `<p class="note" style="margin:10px 0 0;color:#ff8a9c">${esc(syncUi.msg)}</p>` : ''}`;
}

function renderLogin() {
  document.body.classList.add('auth');
  const up = syncUi.mode === 'up';
  view.innerHTML = `<div class="login">
    <div class="brand">FORMA</div>
    <h1>${up ? 'Crea tu cuenta' : 'Bienvenido'}<small>${up ? 'Tus registros quedarán guardados en la nube' : 'Inicia sesión para ver tu rutina y tu progreso'}</small></h1>
    <input class="inp" id="syncMail" type="email" inputmode="email" autocomplete="email" placeholder="tu@correo.com" value="${esc(syncUi.mail)}">
    <input class="inp" id="syncPass" type="password" autocomplete="${up ? 'new-password' : 'current-password'}" placeholder="Contraseña (mínimo 6 caracteres)">
    <button class="btn pri go" data-act="${up ? 'sync-up' : 'sync-in'}">${up ? 'Crear cuenta' : 'Entrar'}</button>
    ${syncUi.msg ? `<p class="err">${esc(syncUi.msg)}</p>` : ''}
    <div class="alt">${up ? '¿Ya tienes cuenta?' : '¿Primera vez?'} <button data-act="sync-mode">${up ? 'Iniciar sesión' : 'Crear cuenta'}</button></div>
  </div>`;
  sheet.hidden = true; view.scrollTop = 0;
}

function renderProgress() {
  const wd = weekDates();
  let sets = 0, vol = 0, days = 0;
  DAYS.forEach((d, i) => { const dt = iso(wd[i]); const n = daySets(d, dt); if (n) { days++; sets += n; vol += dayVolume(d, dt); } });
  const rows = DAYS.filter((d) => !d.rest).map((d) => {
    const items = d.exercises.map((e) => {
      const ss = sessionsOf(e.id);
      const lastS = ss[ss.length - 1], prev = ss[ss.length - 2];
      const delta = lastS && prev ? lastS.top - prev.top : null;
      const open = ui.openProg === e.id;
      return `<div class="prow" data-prog="${e.id}">
        <div class="prow-h"><h3>${esc(e.name)}</h3>${spark(ss.map((s) => s.top))}
          <div class="v num">${lastS ? `${fmtKg(lastS.top)} kg` : '—'}${delta != null ? `<small class="${delta > 0 ? 'up' : delta < 0 ? 'down' : 'flat'}">${delta > 0 ? '▲ +' : delta < 0 ? '▼ ' : '= '}${fmtKg(delta)}</small>` : ''}</div></div>
        ${open ? `<div class="pdetail">${ss.length ? bigChart(ss) + `<div class="hist">${ss.slice(-6).reverse().map((s) => `<div><b>${fmtDate(s.date)}</b><span class="num">${s.sets.map((x) => `${fmtKg(x.kg)}×${x.reps}`).join(' · ')}</span></div>`).join('')}</div>` : '<div class="empty">Aún no hay series registradas.</div>'}</div>` : ''}
      </div>`;
    }).join('');
    return `<div class="sec"><h2>${d.name} · ${esc(d.title)}</h2></div>${items}`;
  }).join('');
  view.innerHTML = `<div class="page"><div class="eyebrow"><i></i>Esta semana</div><h1>Progreso</h1>
    <div class="tiles"><div class="tile"><small>Días</small><b>${days}</b></div><div class="tile"><small>Series</small><b>${sets}</b></div>
    <div class="tile"><small>Vol. (kg)</small><b>${Math.round(vol).toLocaleString('es-CO')}</b></div></div>${rows}
    <div class="sec" style="margin-top:22px"><h2>Cuenta y sincronización</h2></div>
    <div class="card">${accountHtml()}</div>
    <div class="sec" style="margin-top:22px"><h2>Tus datos</h2></div>
    <div class="card"><p class="note" style="margin:0 0 12px">Siempre se guarda primero en este teléfono. Exporta una copia de vez en cuando como respaldo extra.</p>
    <div class="tools"><button class="btn sm" data-act="export">Exportar</button><button class="btn sm" data-act="import">Importar</button><button class="btn sm" data-act="reset">Borrar todo</button></div></div></div>`;
}

function renderGuide() {
  view.innerHTML = `<div class="page"><div class="eyebrow"><i></i>Nivel intermedio · déficit</div><h1>Guía<small>Cómo progresar</small></h1>
    <div class="guide">${GUIDE.map((g) => `<div class="g"><i>${g.i}</i><div><h3>${g.t}</h3><p>${esc(g.d)}</p></div></div>`).join('')}</div>
    <p class="foot">Las animaciones son esquemas de referencia. Toca «Ver técnica en video» en cada ejercicio para ver la ejecución real.<br>Para instalar: menú del navegador → «Añadir a pantalla de inicio».</p></div>`;
}

/* ================= Hoja de ejercicio ================= */
const sheet = $('#ex'), exBody = $('#exBody');
let viewer = null, viewerLoading = null, curEx = null, wakeLock = null;

async function getViewer() {
  if (viewer) return viewer;
  viewerLoading ||= import('./viewer.js').then((m) => { viewer = new m.Viewer($('#stage3d')); window.__v = viewer; return viewer; });
  return viewerLoading;
}

async function showStage(ex) {
  const msg = $('#stageMsg');
  try {
    const v = await getViewer();
    if (!curEx || curEx.id !== ex.id) return;
    const anim = getAnim(ex.anim || ex.id);
    msg.hidden = true;
    v.load(anim, ex.p, ex.s, MUSCLES);
    $$('#views button').forEach((b) => b.classList.toggle('on', b.dataset.v === 'three'));
    $('#btnPlay').classList.toggle('paused', !v.playing);
    $('#btnSpeed').textContent = v.speed === 1 ? '1×' : '0.5×';
  } catch (err) {
    console.error(err);
    msg.hidden = false; msg.textContent = 'No se pudo iniciar el visor 3D en este dispositivo.';
  }
}

const syncBody = () => document.body.classList.toggle('in-ex', !sheet.hidden);
const warmDay = (id) => Object.keys(WARMUP).find((k) => WARMUP[k].items.some((i) => i.x === id));
function lookupEx(id) {
  if (EXERCISES[id]) return EXERCISES[id];
  const w = WMOVES[id], day = w && warmDay(id);
  return w && day ? { ...w, day } : null;
}
function openEx(id) {
  const ex = lookupEx(id);
  if (!ex) return;
  curEx = ex; ui.day = ex.day;
  sheet.hidden = false; syncBody();
  renderEx();
  showStage(ex);
  reqWake();
}
function closeEx() {
  if (sheet.hidden) return;
  sheet.hidden = true; curEx = null; syncBody();
  viewer?.stop();
  releaseWake();
  route();
}

function renderWarmEx() {
  const ex = curEx, list = WARMUP[ex.day].items, idx = list.findIndex((i) => i.x === ex.id), it = list[idx];
  const day = DAYS.find((d) => d.key === ex.day), date = dateFor(ex.day);
  const done = !!(db.warm[date] || {})[idx], next = list[idx + 1];
  $('#exCount').textContent = `${day.name} · Calent. ${idx + 1} / ${list.length}`;
  exBody.innerHTML = `
    <div class="ex-title"><h2>${esc(it.n)}</h2>
      <div class="pn"><button data-nav="-1" ${idx === 0 ? 'disabled' : ''} aria-label="Anterior">${ICON.chevL}</button><button data-nav="1" ${!next ? 'disabled' : ''} aria-label="Siguiente">${ICON.chev}</button></div></div>
    <p class="target"><b class="num">${esc(it.t)}</b> · calentamiento</p>
    <div class="legend">
      <div><label>Principal</label><span>${ex.p.map((m) => `<span style="white-space:nowrap"><i class="dot p"></i>${MUSCLES[m]}</span>`).join('&nbsp;&nbsp; ')}</span></div>
      ${ex.s.length ? `<div><label>Secundario</label><span>${ex.s.map((m) => `<span style="white-space:nowrap"><i class="dot s"></i>${MUSCLES[m]}</span>`).join('&nbsp;&nbsp; ')}</span></div>` : ''}
    </div>
    <div class="card tech"><h3>Cómo hacerlo</h3><p>${esc(it.d)}</p>
      <div class="tempo"><span>Ritmo <b>controlado</b></span><span>Esfuerzo <b>suave</b></span></div>
      <a class="btn block" href="${videoUrl(it.n)}" target="_blank" rel="noopener">${ICON.play} Ver técnica en video</a></div>
    <div class="nextbar" style="flex-direction:column"><button class="btn ${done ? '' : 'pri'} block" data-wdone>${done ? '✓ Hecho' : 'Marcar como hecho'}</button>
      ${next ? `<button class="btn block" data-nav="1" style="margin-top:8px">Siguiente ${ICON.chev}</button>` : `<button class="btn pri block" data-finish style="margin-top:8px">Terminar calentamiento</button>`}</div>`;
}

function renderEx() {
  const ex = curEx; if (!ex) return;
  if (ex.warm) return renderWarmEx();
  const day = dayOf(ex.id), list = day.exercises, idx = list.findIndex((e) => e.id === ex.id);
  const date = dateFor(ex.day);
  const log = ensureLog(date, ex);
  const last = lastSession(ex.id, date);
  const sug = suggestion(ex, date);
  const allDone = log.every((s) => s.done);
  const next = list[idx + 1];

  $('#exCount').textContent = `${day.name} · ${idx + 1} / ${list.length}`;

  const rows = log.map((s, i) => `<div class="set${s.done ? ' done' : ''}" data-i="${i}">
      <div class="n">${i + 1}</div>
      <div class="stepper"><button data-step="kg" data-d="-2.5" aria-label="Menos peso">−</button><input class="num" data-f="kg" inputmode="decimal" placeholder="kg" value="${fmtKg(s.kg)}" aria-label="Peso en kg"><button data-step="kg" data-d="2.5" aria-label="Más peso">+</button></div>
      <div class="stepper"><button data-step="reps" data-d="-1" aria-label="Menos repeticiones">−</button><input class="num" data-f="reps" inputmode="numeric" placeholder="reps" value="${s.reps ?? ''}" aria-label="Repeticiones"><button data-step="reps" data-d="1" aria-label="Más repeticiones">+</button></div>
      <button class="chk" data-chk aria-label="Marcar serie">${ICON.check}</button></div>`).join('');

  const lastTxt = last ? `Última · ${fmtDate(last.date)}: <b class="num">${last.sets.map((x) => `${fmtKg(x.kg)}×${x.reps}`).join(' · ')}</b>` : 'Primera vez: registra tu peso de partida';

  exBody.innerHTML = `
    <div class="ex-title"><h2>${esc(ex.name)}</h2>
      <div class="pn"><button data-nav="-1" ${idx === 0 ? 'disabled' : ''} aria-label="Anterior">${ICON.chevL}</button><button data-nav="1" ${!next ? 'disabled' : ''} aria-label="Siguiente">${ICON.chev}</button></div></div>
    <p class="target"><b class="num">${ex.sets} × ${ex.reps}</b>${ex.per ? ' ' + ex.per : ''}</p>
    <div class="legend">
      <div><label>Principal</label><span>${ex.p.map((m) => `<span style="white-space:nowrap"><i class="dot p"></i>${MUSCLES[m]}</span>`).join('&nbsp;&nbsp; ')}</span></div>
      ${ex.s.length ? `<div><label>Secundario</label><span>${ex.s.map((m) => `<span style="white-space:nowrap"><i class="dot s"></i>${MUSCLES[m]}</span>`).join('&nbsp;&nbsp; ')}</span></div>` : ''}
    </div>
    <div class="card track">
      <div class="track-h"><h3>Tus series</h3><span class="stat num">${log.filter((s) => s.done).length}/${log.length}</span></div>
      <div class="hint"><span>${lastTxt}</span></div>
      ${sug ? `<div class="hint"><span>Completaste todo el rango: <b>sube el peso</b></span><button class="suggest" data-sug="${sug.w}">↗ ${fmtKg(sug.w)} kg</button></div>` : ''}
      <div class="cols"><span>#</span><span>Peso (kg)</span><span>Reps</span><span></span></div>
      ${rows}
      <div class="track-f"><button class="btn sm" data-addset>+ Serie extra</button>${log.length > 1 ? '<button class="btn sm" data-delset>− Quitar</button>' : ''}</div>
    </div>
    <div class="card tech"><h3>Técnica</h3><p>${esc(ex.tip)}</p>
      <div class="tempo"><span>Sube <b>controlado</b></span><span>Baja en <b>2–3 s</b></span><span>RIR <b>1–2</b></span></div>
      <a class="btn block" href="${videoUrl(ex.name)}" target="_blank" rel="noopener">${ICON.play} Ver técnica en video</a></div>
    <div class="nextbar">${next ? `<button class="btn pri block" data-nav="1">${allDone ? 'Siguiente ejercicio' : 'Saltar al siguiente'} ${ICON.chev}</button>` : `<button class="btn ${allDone ? 'pri' : ''} block" data-finish>${allDone ? '¡Rutina terminada! Volver' : 'Volver a la rutina'}</button>`}</div>`;
}

function curLog() { return ensureLog(dateFor(curEx.day), curEx); }

exBody.addEventListener('click', (e) => {
  const t = e.target.closest('button'); if (!t || !curEx) return;
  if (curEx.warm) {
    const list = WARMUP[curEx.day].items, idx = list.findIndex((i) => i.x === curEx.id), date = dateFor(curEx.day);
    if (t.hasAttribute('data-wdone')) { const s = (db.warm[date] ||= {}); s[idx] = !s[idx]; save(); renderEx(); return; }
    if (t.dataset.nav) { const n = list[idx + +t.dataset.nav]; if (n) { history.replaceState(null, '', '#/e/' + n.x); openEx(n.x); exBody.scrollTop = 0; } return; }
    if (t.hasAttribute('data-finish')) goHome();
    return;
  }
  const row = t.closest('.set'); const i = row ? +row.dataset.i : null;
  const log = curLog();
  if (t.dataset.step) {
    const f = t.dataset.step, d = +t.dataset.d, s = log[i];
    const base = s[f] === '' ? (f === 'kg' ? (log[i - 1]?.kg || 0) : 0) : s[f];
    s[f] = f === 'kg' ? Math.max(0, Math.round((base + d) * 100) / 100) : Math.max(0, base + d);
    save(); renderEx(); return;
  }
  if (t.hasAttribute('data-chk')) {
    const s = log[i]; s.done = !s.done;
    if (s.done) {
      if (s.kg === '' ) s.kg = log[i - 1]?.kg ?? '';
      // la siguiente serie hereda el peso si está vacía
      const nx = log[i + 1]; if (nx && !nx.done && nx.kg === '' && s.kg !== '') nx.kg = s.kg;
      save(); renderEx();
      if (log.every((x) => x.done)) toast('Ejercicio completado 💪');
    } else { save(); renderEx(); }
    return;
  }
  if (t.dataset.sug) { const w = +t.dataset.sug; const [lo] = repRange(curEx.reps); log.forEach((s) => { if (!s.done) { s.kg = w; s.reps = lo; } }); save(); renderEx(); toast(`Peso sugerido: ${fmtKg(w)} kg`); return; }
  if (t.hasAttribute('data-addset')) { const l = log[log.length - 1]; log.push({ kg: l?.kg ?? '', reps: l?.reps ?? repRange(curEx.reps)[0], done: false }); save(); renderEx(); return; }
  if (t.hasAttribute('data-delset')) { if (log.length > 1) { log.pop(); save(); renderEx(); } return; }
  if (t.dataset.nav) { const day = dayOf(curEx.id), idx = day.exercises.findIndex((x) => x.id === curEx.id) + +t.dataset.nav; const n = day.exercises[idx]; if (n) { history.replaceState(null, '', '#/e/' + n.id); openEx(n.id); exBody.scrollTop = 0; } return; }
  if (t.hasAttribute('data-finish')) { goHome(); }
});
exBody.addEventListener('change', (e) => {
  const inp = e.target.closest('input[data-f]'); if (!inp || !curEx) return;
  const i = +inp.closest('.set').dataset.i, f = inp.dataset.f, log = curLog();
  const v = parseNum(inp.value);
  log[i][f] = f === 'reps' && v !== '' ? Math.round(v) : v;
  save(); renderEx();
});
exBody.addEventListener('focusin', (e) => { if (e.target.matches('input')) setTimeout(() => e.target.select?.(), 0); });

$('#exBack').addEventListener('click', goHome);
function goHome() { if (location.hash.startsWith('#/e/')) { history.length > 1 ? history.back() : (location.hash = '#/'); } else closeEx(); }
$('#btnPlay').addEventListener('click', (e) => { if (!viewer) return; viewer.playing = !viewer.playing; e.currentTarget.classList.toggle('paused', !viewer.playing); });
$('#btnSpeed').addEventListener('click', (e) => { if (!viewer) return; viewer.speed = viewer.speed === 1 ? 0.5 : 1; e.currentTarget.textContent = viewer.speed === 1 ? '1×' : '0.5×'; });
$('#views').addEventListener('click', (e) => { const b = e.target.closest('button'); if (!b || !viewer) return; viewer.setView(b.dataset.v); $$('#views button').forEach((x) => x.classList.toggle('on', x === b)); });

/* ---- Pantalla siempre encendida ---- */
async function reqWake() { try { if ('wakeLock' in navigator && !wakeLock) { wakeLock = await navigator.wakeLock.request('screen'); wakeLock.addEventListener('release', () => { wakeLock = null; }); } } catch {} }
function releaseWake() { try { wakeLock?.release(); } catch {} wakeLock = null; }
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') { if (curEx) reqWake(); viewer && curEx && viewer.start(); }
  else viewer?.stop();
});

/* ================= Interacciones globales ================= */
view.addEventListener('click', (e) => {
  const t = e.target.closest('[data-day],[data-ex],[data-walk],[data-prog],[data-act],[data-warm]'); if (!t) return;
  if (t.dataset.warm) {
    const [dt, i] = t.dataset.warm.split('|'); const s = (db.warm[dt] ||= {}); s[i] = !s[i]; save();
    t.closest('.wi').classList.toggle('on', !!s[i]); t.setAttribute('aria-pressed', !!s[i]);
    const box = t.closest('.warm'); box.querySelector('[data-wcount]').textContent = `${box.querySelectorAll('.wi.on').length}/${box.querySelectorAll('.wi').length}`; return;
  }
  if (t.dataset.day) { ui.day = t.dataset.day; renderHome(); return; }
  if (t.dataset.ex) { location.hash = '#/e/' + t.dataset.ex; return; }
  if (t.dataset.walk) { db.walk[t.dataset.walk] = !db.walk[t.dataset.walk]; save(); renderHome(); return; }
  if (t.dataset.prog) { ui.openProg = ui.openProg === t.dataset.prog ? null : t.dataset.prog; const y = view.scrollTop; renderProgress(); view.scrollTop = y; return; }
  if (t.dataset.act === 'sync-in' || t.dataset.act === 'sync-up') {
    const mail = ($('#syncMail')?.value || '').trim(), pass = $('#syncPass')?.value || ''; syncUi.mail = mail;
    if (!/^\S+@\S+\.\S+$/.test(mail)) { syncUi.msg = 'Escribe un correo válido'; sync.signedIn() ? renderProgress() : renderLogin(); return; }
    if (pass.length < 6) { syncUi.msg = 'La contraseña debe tener al menos 6 caracteres'; sync.signedIn() ? renderProgress() : renderLogin(); return; }
    const up = t.dataset.act === 'sync-up'; t.disabled = true; t.textContent = 'Un momento…';
    (up ? sync.signUp(mail, pass) : sync.signIn(mail, pass))
      .then(async () => { syncUi.msg = ''; await syncNow({ first: true, quiet: false }); })
      .catch((e) => { syncUi.msg = e.confirm ? 'Falta desactivar “Confirm email” en Supabase' : up ? (/registered|exists/i.test(e.message) ? 'Ese correo ya tiene cuenta: toca “Entrar”' : 'No se pudo crear la cuenta: ' + e.message) : 'Correo o contraseña incorrectos'; })
      .finally(() => { lastHash = ''; route(); });
    return;
  }
  if (t.dataset.act === 'sync-now') { syncNow({ quiet: false }).then(renderProgress); return; }
  if (t.dataset.act === 'sync-out' && confirm('¿Cerrar sesión? Tus datos seguirán en este teléfono y en la nube.')) { sync.signOut(); syncUi.last = null; syncUi.msg = ''; syncUi.mode = 'in'; location.hash = '#/'; route(); return; }
  if (t.dataset.act === 'sync-mode') { syncUi.mode = syncUi.mode === 'up' ? 'in' : 'up'; syncUi.msg = ''; syncUi.mail = ($('#syncMail')?.value || '').trim(); renderLogin(); return; }
  if (t.dataset.act === 'export') {
    const blob = new Blob([JSON.stringify(db, null, 1)], { type: 'application/json' });
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `forma-respaldo-${iso(today())}.json`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  }
  if (t.dataset.act === 'import') {
    const inp = document.createElement('input'); inp.type = 'file'; inp.accept = 'application/json,.json';
    inp.onchange = async () => {
      try { const d = JSON.parse(await inp.files[0].text()); if (!d || typeof d.logs !== 'object') throw 0; db = { ...blank(), ...d }; save(); toast('Datos importados'); renderProgress(); } catch { toast('Archivo no válido'); }
    };
    inp.click();
  }
  if (t.dataset.act === 'reset' && confirm('¿Borrar todo tu historial? Esta acción no se puede deshacer.')) { db = blank(); save(); toast('Historial borrado'); renderProgress(); }
});

/* ================= Router ================= */
function setNav(tab) { $$('#nav a').forEach((a) => a.classList.toggle('on', a.dataset.tab === tab)); }
function route() {
  if (!sync.signedIn()) { renderLogin(); return; }
  document.body.classList.remove('auth');
  const h = location.hash || '#/';
  const m = h.match(/^#\/e\/(\w+)/);
  if (m && lookupEx(m[1])) {
    if (!curEx || curEx.id !== m[1]) { renderHome(); setNav('home'); openEx(m[1]); }
    return;
  }
  if (!sheet.hidden) { sheet.hidden = true; curEx = null; syncBody(); viewer?.stop(); releaseWake(); }
  const y = view.scrollTop;
  if (h.startsWith('#/p')) { renderProgress(); setNav('progress'); }
  else if (h.startsWith('#/g')) { renderGuide(); setNav('guide'); }
  else { renderHome(); setNav('home'); }
  view.scrollTop = h === lastHash ? y : 0;
  lastHash = h;
}
let lastHash = '';
view.addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target.id === 'syncPass') $('.login .go')?.click(); });
['gesturestart', 'gesturechange', 'gestureend'].forEach((n) => document.addEventListener(n, (e) => e.preventDefault()));
window.addEventListener('hashchange', route);
route();

if ('serviceWorker' in navigator && location.protocol !== 'file:') {
  window.addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => {}));
}

// sincroniza al abrir la app
syncNow();
