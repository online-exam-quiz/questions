'use strict';
/* Student portal */
const root = $('#root');
const CRED_KEY = 'mcq.cred', PEND_KEY = 'mcq.pending', OPEN_KEY = 'mcq.liveopen';
let ME = null, INDEX = null, INFO = {}, LEVEL = {};
fixesLoader = async () => { try { const r = await api({ action: 'fixes', roll: ME.roll, pw: ME.pw }); if (r && r.ok) { try { localStorage.setItem('mcq.fixes', JSON.stringify(r.fixes)); } catch (e) { /* ok */ } return r.fixes; } } catch (e) { /* offline */ } try { return JSON.parse(localStorage.getItem('mcq.fixes') || '{}'); } catch (e) { return {}; } };
let EXAMS = [], NOTICES = [], listTimer = null, noticeTimer = null;
let exam = null; // running exam state
let reportFlash = '';
let previousSel = { subj: 'all', ch: 'all', n: 10 };

const store = {
  get(k, def) { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : def; } catch (e) { return def; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* storage blocked */ } },
  del(k) { try { localStorage.removeItem(k); } catch (e) { /* ok */ } }
};
const sessKey = (roll, id) => 'mcq.sess.' + roll + '.' + id;
const seenKey = () => 'mcq.seen.' + (ME ? ME.roll : '');
const chName = p => (INFO[p] ? INFO[p].name : p);
const pctOf = (m, f) => (f > 0 ? Math.round((m / f) * 100) : 0);

function applyIndex(ix) {
  INDEX = ix; INFO = chapterInfo(ix); SUBJ_EN = {};
  ix.levels.forEach(l => { LEVEL[l.id] = l.name; l.subjects.forEach(s => { SUBJ_EN[s.id] = s.en || s.name; }); });
}

/* ---------- login ---------- */
function showLogin(msg) {
  clearInterval(listTimer); clearInterval(noticeTimer);
  document.body.classList.add('login-page');
  root.innerHTML = '<div class="login"><div class="lbox"><h1>STUDENT LOGIN</h1>' +
    '<form id="lf" autocomplete="on"><input class="input" id="roll" placeholder="Roll" inputmode="numeric" autocomplete="username" aria-label="Roll" required>' +
    '<input class="input" id="pw" type="password" placeholder="Password" autocomplete="current-password" aria-label="Password" required>' +
    '<p class="msg" id="lmsg" role="alert">' + esc(msg || '') + '</p>' +
    '<button class="pill" id="lbtn" type="submit">Login</button></form></div></div>';
  $('#lf').onsubmit = async e => {
    e.preventDefault();
    const roll = $('#roll').value.trim(), pw = $('#pw').value.trim();
    $('#lbtn').disabled = true; $('#lmsg').textContent = 'Checking...';
    const ok = await login(roll, pw);
    if (ok !== true) { $('#lbtn').disabled = false; $('#lmsg').textContent = ok; }
  };
}

async function login(roll, pw) {
  let r;
  try { r = await api({ action: 'login', roll: roll, pw: pw }); } catch (e) { return 'Please check your internet connection and try again.'; }
  if (!r.ok) return r.error || 'Could not log in.';
  ME = { roll: roll, pw: pw, name: r.name, levels: r.levels };
  store.set(CRED_KEY, { roll: roll, pw: pw }); store.set('mcq.me', ME);
  try { applyIndex(await bankIndex()); } catch (e) { /* names may be missing */ }
  trySend();
  document.body.classList.remove('login-page');
  startApp();
  return true;
}
function logout() {
  store.del(CRED_KEY); store.del('mcq.me'); ME = null; exam = null; EXAMS = []; NOTICES = [];
  history.replaceState(null, '', location.pathname); showLogin();
}

/* ---------- shell (top bar + menu) ---------- */
let titleNow = '';
const MENU = [['#/dashboard', 'Dashboard', 'home'], ['#/live', 'Live Exam', 'live'], ['#/previous', 'Previous Exams', 'prev'], ['#/performance', 'Performance', 'perf'], ['#/notes', 'Notes', 'list'], ['#/notices', 'Notifications', 'bell'], ['#/profile', 'My Profile', 'user']];
function hasNew() { const seen = store.get(seenKey(), 0); return NOTICES.some(n => n.at > seen); }
function page(title, body, cur, opt) {
  opt = opt || {};
  titleNow = title;
  document.title = title;
  const dot = hasNew();
  root.innerHTML = '<aside class="side" id="side" aria-label="Menu"><div class="side-head"><span>Menu</span><button class="ibtn" id="closeMenu" aria-label="Close menu">' + IC.close + '</button></div>' +
    MENU.map(m => '<button class="mi" data-h="' + m[0] + '"' + (m[0] === cur ? ' aria-current="page"' : '') + '><span class="ico">' + IC[m[2]] + '</span>' + m[1] + (m[2] === 'bell' && dot ? '<span class="rdot"></span>' : '') + '</button>').join('') +
    '<button class="mi" id="modeBtn"><span class="ico">' + IC.mode + '</span>Mode<span class="val">' + (themeCurrent() === 'dark' ? 'Dark' : 'Light') + '</span></button>' +
    '<button class="mi" id="outBtn"><span class="ico">' + IC.out + '</span>Logout</button></aside><div class="scrim" id="scrim" hidden></div>' +
    '<div class="content"><header class="topbar">' + (opt.bare ? '' : '<button class="ibtn" id="menuBtn" aria-label="Open menu">' + IC.menu + '</button>') +
    '<div class="ptitle">' + esc(title) + '</div>' + (opt.bare ? '' : '<button class="ibtn" id="bellBtn" aria-label="Notifications">' + IC.bell + (dot ? '<span class="dot"></span>' : '') + '</button>' +
    '<button class="ibtn circle" id="profBtn" aria-label="Profile">' + IC.user + '</button>') + '</header><main class="main" id="main">' + body + '</main></div>';
  if (opt.bare) { $('#side').remove(); $('#scrim').remove(); }
  else {
    const sd = $('#side'), sc = $('#scrim');
    const open = v => { sd.classList.toggle('open', v); sc.hidden = !v; };
    $('#menuBtn').onclick = () => open(true); $('#closeMenu').onclick = () => open(false); sc.onclick = () => open(false);
    $$('.mi[data-h]').forEach(b => { b.onclick = () => { open(false); go(b.dataset.h); }; });
    $('#modeBtn').onclick = () => { themeToggle(); $('#modeBtn .val').textContent = themeCurrent() === 'dark' ? 'Dark' : 'Light'; };
    $('#outBtn').onclick = () => { open(false); logout(); };
    $('#bellBtn').onclick = () => go('#/notices'); $('#profBtn').onclick = () => go('#/profile');
  }
  window.scrollTo(0, 0);
}
function go(h) { if (location.hash === h) route(); else location.hash = h; }
function replaceHash(h) { history.replaceState(null, '', h); route(); }

/* ---------- router ---------- */
async function route() {
  if (!ME) return;
  clearInterval(listTimer);
  const h = location.hash || '#/dashboard';
  const m = h.match(/^#\/([a-z]+)(?:\/(.+))?$/) || [];
  const name = m[1] || 'dashboard', arg = m[2] ? decodeURIComponent(m[2]) : '';
  if (name !== 'exam' && exam && !exam.done) { exam = null; }
  if (name === 'dashboard' || name === 'live') { if (name === 'live') store.set(OPEN_KEY, true); return showDashboard(); }
  if (name === 'previous') return showPrevious();
  if (name === 'performance') return showPerformance();
  if (name === 'notes') return showNotes();
  if (name === 'note') return showNote(arg);
  if (name === 'notices') return showNotices();
  if (name === 'profile') return showProfile();
  if (name === 'instructions') return showInstructions(arg);
  if (name === 'exam') return resumeExam(arg);
  if (name === 'report') return showReport(arg);
  if (name === 'questions') return showQuestions(arg);
  return showDashboard();
}
window.addEventListener('hashchange', () => {
  if (!ME) return;
  // leaving a running exam by Back or any link
  if (exam && !exam.done && !/^#\/exam\//.test(location.hash)) {
    const target = location.hash;
    history.pushState(null, '', '#/exam/' + exam.s.id); // stay on exam until the student decides
    yesNo('Leave the exam?', 'Your timer keeps running. You can come back from the Live Exam card with "Resume Exam".', 'Stay', 'Leave').then(res => {
      if (res !== 'second') return;
      clearInterval(exam.timer); window.onbeforeunload = null; exam = null;
      history.replaceState(null, '', target); route();
    });
    return;
  }
  route();
});
function yesNo(title, body, first, second) { // resolves 'first' | 'second' | null
  return new Promise(res => {
    const d = dialog('<h3>' + esc(title) + '</h3><p>' + body + '</p><div class="row"><button class="btn primary" data-v="first">' + esc(first) + '</button><button class="btn no" data-v="second">' + esc(second) + '</button></div>');
    let r = null;
    d.addEventListener('click', e => { const b = e.target.closest('button[data-v]'); if (b) { r = b.dataset.v; d.close(); } });
    d.addEventListener('close', () => res(r));
  });
}

/* ---------- exam states ---------- */
function exState(e) {
  const now = nowMs();
  if (e.my && e.my.status === 'submitted') return 'done';
  if (e.my && e.my.status === 'started') return store.get(sessKey(ME.roll, e.id), null) ? 'resume' : 'lost';
  if (now < e.from) return 'soon';
  if (now < e.to || (e.grantUntil && now < e.grantUntil)) return 'open';
  return 'missed';
}
function chaptersHtml(e) { return e.chapters.map(p => '<div>' + esc(chName(p)) + '</div>').join(''); }
function examCard(e, mode) {
  const st = exState(e);
  let stTxt = '', stCls = '', info = '', btn = '';
  if (mode === 'live') {
    if (st === 'open' || st === 'resume' || st === 'lost') { stTxt = 'Live Now'; }
    else if (st === 'soon') { stTxt = 'Upcoming'; stCls = ' soon'; }
    else { stTxt = 'Taken'; stCls = ' done'; }
  } else { stTxt = st === 'done' ? 'Completed' : 'Missed'; stCls = st === 'done' ? ' done' : ' bad'; }
  const my = e.my || {};
  if (st === 'open') { info = '<div class="info">You haven\'t taken the exam yet</div>'; btn = '<button class="pill" data-take="' + e.id + '">Take Exam</button>'; }
  else if (st === 'resume') { info = '<div class="info">You have started this exam</div>'; btn = '<button class="pill" data-resume="' + e.id + '">Resume Exam</button>'; }
  else if (st === 'lost') { info = '<div class="info warn">This exam was started but cannot be resumed on this device. Please contact your teacher.</div>'; }
  else if (st === 'soon') { info = '<div class="info">Starts in ' + fmtLeft(e.from - nowMs()) + '</div>'; btn = '<button class="pill" disabled>Take Exam</button>'; }
  else if (st === 'done') {
    info = mode === 'live' ? '<div class="info good">You have taken this exam</div>' :
      '<div class="info good">Marks: <b>' + fmtMarks(my.marks) + ' / ' + fmtMarks(e.full) + '</b> · Correct ' + my.correct + ' · Wrong ' + my.wrong + ' · Skipped ' + my.skipped + '</div>';
    btn = '<button class="pill" data-report="' + e.id + '">' + (mode === 'live' ? 'View Result' : 'Review') + '</button>';
  } else {
    if (e.reviewOpen) { info = '<div class="info warn">You missed this exam</div>'; btn = '<button class="pill" data-qs="' + e.id + '">View Questions</button>'; }
    else { info = '<div class="info warn">You missed this exam. Questions will be shown when your teacher opens them.</div>'; }
  }
  return '<div class="ex"><div class="row1"><div><div class="lab">' + (mode === 'live' ? 'Live Exam' : 'Previous Exam') + '</div><h3>' + esc(e.title) + '</h3></div><span class="st' + stCls + '"><i></i>' + stTxt + '</span></div>' +
    '<dl><dt>Date &amp; Time</dt><dd>' + fmtRange(e.from, e.to) + '</dd><dt>Duration</dt><dd>' + e.minutes + ' min</dd><dt>Full Marks</dt><dd>' + fmtMarks(e.full) + (e.neg > 0 ? ' <span class="muted small">(−' + fmtMarks(e.neg) + ' per wrong answer)</span>' : '') + '</dd>' +
    '<dt>Subject</dt><dd>' + esc(subjName(e.subject)) + '</dd><dt>Chapter</dt><dd>' + chaptersHtml(e) + '</dd></dl>' + info + '<div class="act">' + btn + '</div></div>';
}
function wireCards(host) {
  host.onclick = ev => {
    const b = ev.target.closest('button[data-take],button[data-resume],button[data-report],button[data-qs]');
    if (!b) return;
    if (b.dataset.take) go('#/instructions/' + b.dataset.take);
    else if (b.dataset.resume) go('#/exam/' + b.dataset.resume);
    else if (b.dataset.report) go('#/report/' + b.dataset.report);
    else go('#/questions/' + b.dataset.qs);
  };
}

/* ---------- data ---------- */
async function loadExams() {
  const ck = 'mcq.exl.' + ME.roll;
  if (!EXAMS.length) { const c = store.get(ck, null); if (c) EXAMS = c; }
  let r;
  try { r = await api({ action: 'exams', roll: ME.roll, pw: ME.pw }); } catch (e) { return EXAMS.length ? 'cached' : 'offline'; }
  if (!r.ok) return r.error || 'error';
  EXAMS = r.exams; store.set(ck, EXAMS);
  prefetchBank();
  for (const e of EXAMS) { // auto-submit exams whose time ran out
    if (e.my && e.my.status === 'started') { const s = store.get(sessKey(ME.roll, e.id), null); if (s && s.deadline <= nowMs()) await finishStored(s); }
  }
  return 'ok';
}
function prefetchBank() { EXAMS.forEach(e => { const st = exState(e); if (st === 'open' || st === 'resume') (e.chapters || []).forEach(p => { chapterFile(p).catch(() => {}); }); }); }
async function loadNotices() {
  try { const r = await api({ action: 'notices', roll: ME.roll, pw: ME.pw }); if (r.ok) { NOTICES = r.notices; store.set('mcq.nt.' + ME.roll, NOTICES); } } catch (e) { /* offline */ }
  const dot = hasNew();
  const bell = $('#bellBtn'); if (bell) { const d = $('.dot', bell); if (dot && !d) bell.insertAdjacentHTML('beforeend', '<span class="dot"></span>'); if (!dot && d) d.remove(); }
  const mi = $('.mi[data-h="#/notices"]'); if (mi) { const d = $('.rdot', mi); if (dot && !d) mi.insertAdjacentHTML('beforeend', '<span class="rdot"></span>'); if (!dot && d) d.remove(); }
}

/* ---------- dashboard ---------- */
function liveList() { return EXAMS.filter(e => { const s = exState(e); return s === 'open' || s === 'resume' || s === 'lost' || s === 'soon' || (s === 'done' && nowMs() < e.to); }).sort((a, b) => a.to - b.to); }
async function showDashboard() {
  const open = !!store.get(OPEN_KEY, false);
  page('Dashboard', '<div id="dash"></div>', '#/dashboard');
  const paint = () => {
    const live = liveList(), isOpen = !!store.get(OPEN_KEY, false);
    const liveN = live.filter(e => { const s = exState(e); return s === 'open' || s === 'resume'; }).length;
    $('#dash').innerHTML =
      '<section class="dcard' + (isOpen ? ' open' : '') + '"><button class="dh" id="liveH" aria-expanded="' + isOpen + '"><span class="ico">' + IC.live + '</span>Live Exam' + (liveN ? '<span class="badge">' + liveN + '</span>' : '') + IC.chev + '</button>' +
      (isOpen ? '<div class="db"><h3>LIVE EXAM</h3>' + (live.length ? '<div class="exgrid">' + live.map(e => examCard(e, 'live')).join('') + '</div>' : '<div class="noexam">No live exam found.</div>') + '</div>' : '') + '</section>' +
      '<section class="dcard"><button class="dh" data-h="#/previous"><span class="ico">' + IC.prev + '</span>Previous Exams' + IC.chevr + '</button></section>' +
      '<section class="dcard"><button class="dh" data-h="#/performance"><span class="ico">' + IC.perf + '</span>Performance' + IC.chevr + '</button></section>';
    $('#liveH').onclick = () => { store.set(OPEN_KEY, !store.get(OPEN_KEY, false)); paint(); };
    $$('#dash [data-h]').forEach(b => { b.onclick = () => go(b.dataset.h); });
    wireCards($('#dash'));
  };
  if (EXAMS.length || store.get('mcq.exl.' + ME.roll, null)) { if (!EXAMS.length) EXAMS = store.get('mcq.exl.' + ME.roll, []); paint(); }
  const r = await loadExams();
  if (!/^#\/(dashboard|live)?$/.test(location.hash || '#/dashboard')) return;
  if (!$('#dash')) return;
  if (r === 'offline') { if (!EXAMS.length) $('#dash').innerHTML = '<p class="empty">No internet connection. Please try again.</p>'; }
  else if (r !== 'ok' && r !== 'cached') { $('#dash').innerHTML = '<p class="empty">' + esc(r) + '</p>'; }
  else paint();
  listTimer = setInterval(async () => { if ($('#liveH')) { await loadExams(); if ($('#liveH')) paint(); } }, 20000);
}

/* ---------- previous exams ---------- */
async function showPrevious() {
  page('Previous Exams', '<div class="pagehead"><h2>Previous Exams</h2></div><div class="filters"><select class="input" id="fs" aria-label="Subject"></select><select class="input" id="fc" aria-label="Chapter"></select><button class="btn" id="fx">Clear</button></div><div id="pl"><p class="empty">Loading...</p></div>', '#/previous');
  if (!EXAMS.length) EXAMS = store.get('mcq.exl.' + ME.roll, []);
  const draw = () => {
    const all = EXAMS.filter(e => { const s = exState(e); return s === 'done' || s === 'missed'; }).sort((a, b) => b.from - a.from);
    const subs = all.map(e => e.subject).filter((v, i, a) => a.indexOf(v) === i);
    if (previousSel.subj !== 'all' && subs.indexOf(previousSel.subj) < 0) previousSel.subj = 'all';
    const inSubj = all.filter(e => previousSel.subj === 'all' || e.subject === previousSel.subj);
    const chs = []; inSubj.forEach(e => e.chapters.forEach(p => { if (chs.indexOf(p) < 0) chs.push(p); }));
    chs.sort();
    if (previousSel.ch !== 'all' && chs.indexOf(previousSel.ch) < 0) previousSel.ch = 'all';
    $('#fs').innerHTML = '<option value="all">All Subjects</option>' + subs.map(s => '<option value="' + esc(s) + '"' + (s === previousSel.subj ? ' selected' : '') + '>' + esc(subjName(s)) + '</option>').join('');
    $('#fc').innerHTML = '<option value="all">All Chapters</option>' + chs.map(p => '<option value="' + esc(p) + '"' + (p === previousSel.ch ? ' selected' : '') + '>' + esc(chName(p)) + '</option>').join('');
    const rows = inSubj.filter(e => previousSel.ch === 'all' || e.chapters.indexOf(previousSel.ch) >= 0);
    const show = rows.slice(0, previousSel.n);
    $('#pl').innerHTML = rows.length ? '<div class="exgrid">' + show.map(e => examCard(e, 'prev')).join('') + '</div>' +
      (rows.length > show.length ? '<p style="text-align:center;margin-top:16px"><button class="btn" id="more">Load more (' + (rows.length - show.length) + ')</button></p>' : '') : '<div class="empty">No previous exams found.</div>';
    const mb = $('#more'); if (mb) mb.onclick = () => { previousSel.n += 10; draw(); };
    wireCards($('#pl'));
  };
  $('#fs').onchange = e => { previousSel.subj = e.target.value; previousSel.ch = 'all'; previousSel.n = 10; draw(); };
  $('#fc').onchange = e => { previousSel.ch = e.target.value; previousSel.n = 10; draw(); };
  $('#fx').onclick = () => { previousSel = { subj: 'all', ch: 'all', n: 10 }; draw(); };
  draw();
  const r = await loadExams();
  if (location.hash === '#/previous' && $('#pl')) { if (r === 'ok') draw(); else if (r === 'offline' && !EXAMS.length) $('#pl').innerHTML = '<p class="empty">No internet connection.</p>'; }
}

/* ---------- performance ---------- */
async function showPerformance() {
  page('Performance', '<div class="pagehead"><h2>Performance</h2></div><div id="pf"><p class="empty">Loading...</p></div>', '#/performance');
  let r;
  try { r = await api({ action: 'results', roll: ME.roll, pw: ME.pw }); } catch (e) { $('#pf').innerHTML = '<p class="empty">No internet connection.</p>'; return; }
  if (!r.ok) { $('#pf').innerHTML = '<p class="empty">' + esc(r.error) + '</p>'; return; }
  const rows = r.results.map(x => Object.assign({ pct: pctOf(x.marks, x.exam.full) }, x)).sort((a, b) => b.submittedAt - a.submittedAt);
  if (!rows.length) { $('#pf').innerHTML = '<div class="empty">You have not taken any exam yet.<br>Your performance will appear here after your first exam.</div>'; return; }
  const avg = rows.reduce((n, x) => n + x.pct, 0) / rows.length, best = Math.max.apply(null, rows.map(x => x.pct));
  const missed = EXAMS.filter(e => exState(e) === 'missed').length;
  const group = keyFn => { const m = {}; rows.forEach(x => keyFn(x).forEach(k => { (m[k] = m[k] || []).push(x.pct); })); return Object.keys(m).map(k => ({ k: k, n: m[k].length, avg: m[k].reduce((a, b) => a + b, 0) / m[k].length })).sort((a, b) => b.avg - a.avg); };
  const bySubj = group(x => [x.exam.subject]);
  const byCh = group(x => x.exam.chapters).sort((a, b) => (a.k < b.k ? -1 : 1));
  const bar = (label, pct, right) => '<div class="brow"><div class="lab"><span>' + esc(label) + '</span><b class="num">' + right + '</b></div><div class="bar"><i style="width:' + Math.max(0, Math.min(100, pct)) + '%"></i></div></div>';
  $('#pf').innerHTML = '<div class="tiles"><div class="tile"><b class="num">' + rows.length + '</b><span>Exams taken</span></div><div class="tile"><b class="num">' + Math.round(avg) + '%</b><span>Average score</span></div>' +
    '<div class="tile"><b class="num">' + best + '%</b><span>Best score</span></div><div class="tile"><b class="num">' + missed + '</b><span>Missed</span></div></div>' +
    '<div class="panel"><h3>Subject-wise average</h3>' + bySubj.map(s => bar(subjName(s.k), s.avg, Math.round(s.avg) + '% · ' + s.n + ' exam' + (s.n > 1 ? 's' : ''))).join('') + '</div>' +
    '<div class="panel"><h3>Chapter-wise average</h3>' + byCh.map(c => bar(chName(c.k), c.avg, Math.round(c.avg) + '% · ' + c.n)).join('') + '</div>' +
    '<div class="panel"><h3>Recent exams</h3>' + rows.slice(0, 8).map(x => bar(x.exam.title, x.pct, fmtMarks(x.marks) + ' / ' + fmtMarks(x.exam.full))).join('') + '</div>';
}

/* ---------- class notes: Level > Subject > Chapter > Notes ---------- */
let NOTES_S = [];
const NK = v => encodeURIComponent(v || '_');
const nat = (a, b) => String(a).localeCompare(String(b), 'bn', { numeric: true });
const notePath = (...p) => '#/notes' + p.filter(x => x !== undefined).map(x => '/' + NK(x)).join('');
async function loadNotesS() {
  const k = 'mcq.notes.' + ME.roll;
  if (!NOTES_S.length) NOTES_S = store.get(k, []);
  try { const r = await api({ action: 'notes', roll: ME.roll, pw: ME.pw }); if (r.ok) { NOTES_S = r.notes; store.set(k, NOTES_S); return true; } } catch (e) { /* offline */ }
  return false;
}
function noteRow(n, seen) {
  return '<button class="noteitem" data-id="' + esc(n.id) + '"><span class="nico">PDF</span><span class="ntx"><b>' + esc(n.title) + (n.at > seen ? ' <span class="tag open">New</span>' : '') + '</b>' +
    (n.chapter || n.subject ? '<span class="small muted">' + esc([n.subject, n.chapter].filter(Boolean).join(' · ')) + '</span>' : '') + '</span>' + IC.chevr + '</button>';
}
let NOTES_TOK = 0;
async function showNotes() {
  const tok = ++NOTES_TOK;
  page('Notes', '<div id="nh"></div><input class="input" id="nq" type="search" placeholder="Search notes" style="margin-bottom:12px"><div id="nl"><p class="empty">Loading...</p></div>', '#/notes');
  const draw = () => {
    if (tok !== NOTES_TOK || !/^#\/notes(\/|$)/.test(location.hash) || !$('#nl')) return; // an older call must not redraw a newer page
    const parts = location.hash.split('/').slice(2).map(x => { try { return decodeURIComponent(x); } catch (e) { return x; } });
    const seen = store.get('mcq.notesSeen.' + ME.roll, 0);
    const q = ($('#nq').value || '').trim().toLowerCase();
    const bind = () => {
      $$('#nl .noteitem').forEach(b => { b.onclick = () => go('#/note/' + encodeURIComponent(b.dataset.id)); });
      $$('#nl [data-go]').forEach(b => { b.onclick = () => go(b.dataset.go); });
    };
    if (q) {
      const list = NOTES_S.filter(n => (n.title + ' ' + n.subject + ' ' + n.chapter).toLowerCase().indexOf(q) >= 0);
      $('#nh').innerHTML = ''; $('#nl').innerHTML = list.length ? '<div class="panel">' + list.map(n => noteRow(n, seen)).join('') + '</div>' : '<div class="empty">No notes match your search.</div>'; bind(); return;
    }
    if (!NOTES_S.length) { $('#nh').innerHTML = ''; $('#nl').innerHTML = '<div class="empty">No notes yet. Your teacher will open notes here.</div>'; return; }
    const levels = Array.from(new Set(NOTES_S.map(n => n.level)));
    const single = levels.length === 1;
    let [lv, sj, ch] = parts;
    if (single && !lv) lv = NK(levels[0]) === '_' ? '_' : levels[0];
    if (lv && levels.indexOf(lv) < 0) { lv = undefined; sj = undefined; ch = undefined; }
    const inLv = lv ? NOTES_S.filter(n => n.level === lv) : [];
    const card = (label, sub, href) => '<button class="ncard" data-go="' + esc(href) + '"><b>' + esc(label) + '</b>' + (sub ? '<span class="small muted">' + esc(sub) + '</span>' : '') + '</button>';
    const crumb = (items, up) => '<div class="ncrumb">' + '<span>' + items.map(esc).join(' &rsaquo; ') + '</span></div>';
    const cnt = k => k + (k === 1 ? ' note' : ' notes');
    const lvName = x => LEVEL[x] || x.toUpperCase();
    if (!lv) {
      $('#nh').innerHTML = ''; $('#nl').innerHTML = '<div class="ngrid">' + levels.sort(nat).map(x => card(lvName(x), cnt(NOTES_S.filter(n => n.level === x).length), notePath(x))).join('') + '</div>';
    } else if (sj === undefined) {
      const subs = {}; inLv.forEach(n => { const k = n.subject || '_'; subs[k] = (subs[k] || 0) + 1; });
      $('#nh').innerHTML = crumb([lvName(lv)], single ? '' : '#/notes');
      $('#nl').innerHTML = '<div class="ngrid">' + Object.keys(subs).sort(nat).map(k => card(k === '_' ? 'General' : k, cnt(subs[k]), notePath(lv, k))).join('') + '</div>';
    } else if (ch === undefined) {
      const inSj = inLv.filter(n => (n.subject || '_') === sj), chs = {};
      inSj.forEach(n => { const k = n.chapter || '_'; chs[k] = (chs[k] || 0) + 1; });
      const keys = Object.keys(chs).sort(nat);
      const back = notePath(lv);
      if (keys.length === 1 && keys[0] === '_') { replaceHash(notePath(lv, sj, '_')); return; }
      $('#nh').innerHTML = crumb([lvName(lv), sj === '_' ? 'General' : sj], back);
      $('#nl').innerHTML = '<div class="ngrid">' + keys.map(k => card(k === '_' ? 'Other notes' : k, cnt(chs[k]), notePath(lv, sj, k))).join('') + '</div>';
    } else {
      const list = inLv.filter(n => (n.subject || '_') === sj && (n.chapter || '_') === ch).sort((a, b) => nat(a.title, b.title));
      $('#nh').innerHTML = crumb([lvName(lv), sj === '_' ? 'General' : sj, ch === '_' ? 'Other notes' : ch], notePath(lv, sj));
      $('#nl').innerHTML = list.length ? '<div class="panel">' + list.map(n => noteRow(n, seen)).join('') + '</div>' : '<div class="empty">No notes here.</div>';
    }
    bind();
  };
  draw(); $('#nq').oninput = draw;
  await loadNotesS(); draw();
}
async function showNote(id) {
  page('Note', '<div id="nv"><p class="empty">Loading...</p></div>', '#/notes');
  let n = NOTES_S.find(x => x.id === id);
  if (!n) { await loadNotesS(); n = NOTES_S.find(x => x.id === id); }
  if (!n) { $('#nv').innerHTML = '<div class="empty">This note is not available.</div><p style="text-align:center"><button class="btn" id="nb">Back to Notes</button></p>'; $('#nb').onclick = () => go('#/notes'); return; }
  titleNow = n.title; document.title = n.title;
  const seenK = 'mcq.notesSeen.' + ME.roll; const mx = Math.max.apply(null, NOTES_S.map(x => x.at)); store.set(seenK, Math.max(store.get(seenK, 0), mx));
  const wm = esc(ME.name + ' · ' + ME.roll), cells = []; for (let i = 0; i < 40; i++) cells.push('<span>' + wm + '</span>');
  $('#nv').innerHTML = '<div class="nvhead"><button class="btn sm" id="nb">&larr; Back</button><div class="nvt"><b>' + esc(n.title) + '</b>' + (n.chapter ? '<div class="small muted">' + esc(n.chapter) + '</div>' : '') + '</div>' +
    (n.download ? '<a class="btn sm primary" href="https://drive.google.com/uc?export=download&id=' + encodeURIComponent(n.file) + '" target="_blank" rel="noopener">Download</a>' : '') + '</div>' +
    '<div class="viewer" oncontextmenu="return false"><iframe src="https://drive.google.com/file/d/' + encodeURIComponent(n.file) + '/preview" title="' + esc(n.title) + '" allow="autoplay" referrerpolicy="no-referrer"></iframe>' +
    '<div class="vblock"></div><div class="vwm" aria-hidden="true">' + cells.join('') + '</div></div>' +
    '<p class="small muted" style="margin-top:8px">If the note does not load, check your internet and open it again.</p>';
  $('#nb').onclick = () => { if (history.length > 1) history.back(); else go(notePath(n.level, n.subject || '_', n.chapter || '_')); };
}

/* ---------- notices ---------- */
async function showNotices() {
  if (!NOTICES.length) NOTICES = store.get('mcq.nt.' + ME.roll, []);
  page('Notifications', '<div class="pagehead"><h2>Notifications</h2></div><div id="nl"><p class="empty">Loading...</p></div>', '#/notices');
  const prevSeen = store.get(seenKey(), 0);
  const draw = () => {
    $('#nl').innerHTML = NOTICES.length ? NOTICES.map(n => '<div class="notice' + (n.at > prevSeen ? ' new' : '') + '"><h3>' + esc(n.title) + '</h3><div class="when">' + fmtDT(n.at) + '</div><p>' + esc(n.message) + '</p></div>').join('') : '<div class="empty">No notices from your teacher yet.</div>';
  };
  draw();
  await loadNotices(); draw();
  if (NOTICES.length) { store.set(seenKey(), Math.max.apply(null, NOTICES.map(n => n.at))); loadNotices(); }
}

/* ---------- profile ---------- */
function showProfile() {
  const lv = (ME.levels ? ME.levels.split(',') : []).map(x => LEVEL[x.trim()] || x.trim()).join(', ') || 'All levels';
  page('My Profile', '<div class="panel"><div class="kv"><span>Roll</span><b class="num">' + esc(ME.roll) + '</b></div><div class="kv"><span>Name</span><b id="nm">' + esc(ME.name) + '</b></div><div class="kv"><span>Level</span><b>' + esc(lv) + '</b></div><div class="kv"><span>Password</span><b>••••••</b></div>' +
    '<p style="margin-top:14px;text-align:center"><button class="pill sm" id="editBtn">Edit Profile</button></p></div>' +
    '<div id="edit" hidden><div class="panel"><h3>Change name</h3><form id="nf"><label class="field"><span>Name</span><input class="input" id="nn" value="' + esc(ME.name) + '" required minlength="2" maxlength="80"></label><p class="msg" id="nmsg" role="alert"></p><button class="btn primary" type="submit">Save name</button></form></div>' +
    '<div class="panel"><h3>Change password</h3><form id="pf"><label class="field"><span>Current password</span><input class="input" id="op" type="password" autocomplete="current-password" required></label>' +
    '<label class="field"><span>New password (at least 4 characters)</span><input class="input" id="np" type="password" autocomplete="new-password" required minlength="4"></label>' +
    '<label class="field"><span>Confirm new password</span><input class="input" id="np2" type="password" autocomplete="new-password" required></label><p class="msg" id="pmsg" role="alert"></p><button class="btn primary" type="submit">Save password</button></form></div></div>', '#/profile');
  $('#editBtn').onclick = () => { const e = $('#edit'); e.hidden = !e.hidden; if (!e.hidden) e.scrollIntoView({ behavior: 'smooth' }); };
  $('#nf').onsubmit = async ev => {
    ev.preventDefault(); const m = $('#nmsg'); m.className = 'msg';
    let r; try { r = await api({ action: 'setname', roll: ME.roll, pw: ME.pw, name: $('#nn').value.trim() }); } catch (e) { m.textContent = 'No internet connection.'; return; }
    if (!r.ok) { m.textContent = r.error; return; }
    ME.name = r.name; store.set('mcq.me', ME); $('#nm').textContent = ME.name; m.className = 'msg ok'; m.textContent = 'Name saved.';
  };
  $('#pf').onsubmit = async ev => {
    ev.preventDefault(); const m = $('#pmsg'); m.className = 'msg';
    const op = $('#op').value.trim(), a = $('#np').value.trim(), b = $('#np2').value.trim();
    if (a !== b) { m.textContent = 'The new passwords do not match.'; return; }
    let r; try { r = await api({ action: 'changepw', roll: ME.roll, pw: op, newpw: a }); } catch (e) { m.textContent = 'No internet connection.'; return; }
    if (!r.ok) { m.textContent = /Wrong roll or password/.test(r.error) ? 'Current password is wrong.' : r.error; return; }
    ME.pw = a; store.set(CRED_KEY, { roll: ME.roll, pw: a }); store.set('mcq.me', ME);
    m.className = 'msg ok'; m.textContent = 'Password changed.'; $('#pf').reset();
  };
}

/* ---------- instructions ---------- */
async function showInstructions(id) {
  if (!EXAMS.length) EXAMS = store.get('mcq.exl.' + ME.roll, []);
  let e = EXAMS.find(x => x.id === id);
  if (!e) { await loadExams(); e = EXAMS.find(x => x.id === id); }
  if (!e || exState(e) !== 'open') { toast('This exam is not open right now.'); replaceHash('#/dashboard'); return; }
  e.chapters.forEach(p => chapterFile(p).catch(() => {}));
  page('Instructions', '<div class="inst"><h2>' + esc(e.title) + '</h2><div class="meta">Total Question: ' + e.count + ' | Full Marks: ' + fmtMarks(e.full) + ' | Duration: ' + e.minutes + ' min</div>' +
    '<h3 class="bn">পরীক্ষার্থীদের জন্য নির্দেশাবলি</h3><ol>' + instructionsBn(e).map(t => '<li>' + esc(t) + '</li>').join('') + '</ol><div class="go"><button class="pill" id="startBtn">Start Exam</button></div></div>', '#/live');
  $('#startBtn').onclick = () => doStart(e);
}

async function doStart(e) {
  const btn = $('#startBtn'); if (btn) btn.disabled = true;
  toast('Loading questions...');
  try { await Promise.all(e.chapters.map(chapterFile)); } catch (err) { toast('Could not load the questions. Check your internet and try again.'); if (btn) btn.disabled = false; return; }
  let r;
  try { r = await api({ action: 'start', roll: ME.roll, pw: ME.pw, exam: e.id }); } catch (err) { toast('No internet connection. Try again.'); if (btn) btn.disabled = false; return; }
  if (!r.ok) {
    if (r.code === 'started') { const s = store.get(sessKey(ME.roll, e.id), null); if (s && s.token === r.token) { replaceHash('#/exam/' + e.id); return; } }
    toast(r.error || 'Could not start the exam.'); await loadExams(); replaceHash('#/dashboard'); return;
  }
  const ex = r.exam;
  const items = (await resolveQuestions(ex.chapters, ex.qids)).filter(x => x.q);
  const perm = {}; items.forEach(x => { perm[x.key] = optPerm(x.q); });
  const s = { roll: ME.roll, id: e.id, title: ex.title, token: r.token, startedAt: r.startedAt || nowMs(), deadline: r.deadline, chapters: ex.chapters, qids: ex.qids,
    mpq: ex.mpq, neg: ex.neg, lock: !!ex.lock, full: ex.full, count: ex.count, minutes: ex.minutes, to: ex.to, subject: ex.subject,
    order: groupedOrder(items), perm: perm, answers: {} };
  store.set(sessKey(ME.roll, e.id), s);
  const tt = $('.toast'); if (tt) tt.hidden = true;
  replaceHash('#/exam/' + e.id);
}

/* ---------- running exam ---------- */
async function resumeExam(id) {
  const s = store.get(sessKey(ME.roll, id), null);
  if (!s) { toast('This exam cannot be resumed here.'); replaceHash('#/dashboard'); return; }
  if (s.deadline <= nowMs()) { await finishStored(s); toast('Time is up. Your answers were submitted.'); replaceHash('#/report/' + id); return; }
  let items;
  try { items = (await resolveQuestions(s.chapters, s.qids)).filter(x => x.q); } catch (e) { toast('Could not load the questions. Check your internet and try again.'); replaceHash('#/dashboard'); return; }
  runExam(s, items);
}
function runExam(s, items) {
  const byKey = {}; items.forEach(x => { byKey[x.key] = x; });
  const order = s.order.filter(k => byKey[k]);
  exam = { s: s, items: items, byKey: byKey, order: order, done: false, timer: null };
  const st = s.startedAt || (s.deadline - (s.minutes || 0) * 60000);
  page('Exam', '<div class="examcard"><h2>' + esc(s.title) + '</h2><div class="muted small">Total Question: ' + order.length + ' | Full Marks: ' + fmtMarks(s.full != null ? s.full : order.length) + ' | Time: ' + (s.minutes >= 60 ? Math.floor(s.minutes / 60) + ' h ' + (s.minutes % 60 ? (s.minutes % 60) + ' min' : '') : s.minutes + ' min') + '</div></div>' +
    '<div class="timerbar" id="tb" role="timer"><div class="t1">Remaining: <b class="num" id="tm">--:--</b></div><div class="t2">Start: ' + fmtTime(st) + ' - End: ' + fmtTime(s.deadline) + ' · Answered <span id="ans">0</span>/' + order.length + '</div></div>' +
    '<div id="qs">' + order.map((k, i) => {
      const x = byKey[k], chosen = s.answers[k];
      return '<div class="qblock" id="q' + i + '" data-k="' + k + '"><div class="qhead"><div class="qno num">' + (i + 1) + '.</div><div class="qtext">' + x.q.q + '</div></div>' +
        '<div class="opts" role="radiogroup">' + s.perm[k].map(o => '<button class="opt' + (s.lock && chosen != null ? ' locked' : '') + '" role="radio" aria-checked="' + (chosen === o) + '" data-o="' + o + '"><span>' + x.q.o[o] + '</span></button>').join('') + '</div></div>';
    }).join('') + '</div><div class="submitrow"><button class="pill" id="submitBtn">Submit</button></div><button class="totop" id="totop" aria-label="Back to top">' + IC.up + '</button>', '#/live', { bare: true });
  $('#qs').onclick = ev => {
    const b = ev.target.closest('.opt');
    if (!b || exam.done) return;
    const blk = b.closest('.qblock'), k = blk.dataset.k;
    if (s.lock && s.answers[k] != null) { toast('Answers cannot be changed in this exam.'); return; }
    s.answers[k] = Number(b.dataset.o);
    $$('.opt', blk).forEach(x => { x.setAttribute('aria-checked', String(x === b)); if (s.lock) x.classList.add('locked'); });
    store.set(sessKey(s.roll, s.id), s);
    updAnswered();
  };
  $('#submitBtn').onclick = askSubmit;
  $('#totop').onclick = () => window.scrollTo({ top: 0, behavior: 'smooth' });
  window.onbeforeunload = ev => { if (exam && !exam.done) { ev.preventDefault(); ev.returnValue = ''; } };
  updAnswered(); tick();
  exam.timer = setInterval(tick, 500);
  // make Back ask for confirmation instead of leaving at once
  window.scrollTo(0, 0);
}
function answeredCount() { return exam.order.filter(k => exam.s.answers[k] != null).length; }
function updAnswered() { const a = $('#ans'); if (a) a.textContent = answeredCount(); }
function tick() {
  if (!exam || exam.done) return;
  const left = Math.max(0, Math.ceil((exam.s.deadline - nowMs()) / 1000));
  const h = Math.floor(left / 3600), m = Math.floor((left % 3600) / 60), sec = left % 60, p = n => String(n).padStart(2, '0');
  const tm = $('#tm'); if (tm) tm.textContent = (h ? h + ':' : '') + p(m) + ':' + p(sec);
  const tb = $('#tb'); if (tb) tb.classList.toggle('low', left <= 60);
  if (left <= 0) finishExam('Time is up. Your answers were submitted.');
}
async function askSubmit() {
  const left = exam.order.length - answeredCount();
  const ok = (await yesNo('Submit exam', 'You can submit only once. Are you sure you want to submit?' + (left ? '<br><b>' + left + ' question' + (left > 1 ? 's' : '') + ' not answered.</b>' : ''), 'Yes', 'No')) === 'first';
  if (ok && exam && !exam.done) finishExam('');
}

/* ---------- submit ---------- */
function scoreOf(items, answers) {
  let c = 0, w = 0;
  items.forEach(x => { if (answers[x.key] != null) { if (answers[x.key] === x.q.a) c++; else w++; } });
  return { correct: c, wrong: w, skipped: items.length - c - w, total: items.length };
}
function queue(s, items) {
  const sc = scoreOf(items, s.answers);
  const list = store.get(PEND_KEY, []).filter(p => !(p.roll === s.roll && p.exam === s.id));
  list.push({ roll: s.roll, pw: ME ? ME.pw : '', exam: s.id, token: s.token, correct: sc.correct, wrong: sc.wrong, skipped: sc.skipped, total: sc.total, answers: JSON.stringify(s.answers),
    title: s.title, chapters: s.chapters, qids: s.qids, mpq: s.mpq || 1, neg: s.neg || 0, lock: !!s.lock, full: s.full, count: s.count, minutes: s.minutes, to: s.to, subject: s.subject, at: nowMs() });
  store.set(PEND_KEY, list);
  store.del(sessKey(s.roll, s.id));
}
async function finishStored(s) {
  try { const items = (await resolveQuestions(s.chapters, s.qids)).filter(x => x.q); queue(s, items); await trySend(); } catch (e) { /* retried later */ }
}
function finishExam(reason) {
  if (!exam || exam.done) return;
  exam.done = true; clearInterval(exam.timer); window.onbeforeunload = null;
  const e = exam; exam = null;
  queue(e.s, e.items);
  reportFlash = reason || '';
  trySend();
  replaceHash('#/report/' + e.s.id);
}

let sending = false;
async function trySend() {
  if (sending) return;
  sending = true;
  try {
    for (;;) {
      const list = store.get(PEND_KEY, []);
      if (!list.length) break;
      const p = list[0];
      let ok = false;
      for (let a = 1; a <= 4 && !ok; a++) {
        try {
          const r = await api({ action: 'submit', roll: p.roll, pw: p.pw, exam: p.exam, token: p.token, correct: p.correct, wrong: p.wrong, skipped: p.skipped, total: p.total, answers: p.answers });
          ok = true;
          if (!r.ok) setSend('bad', r.error || 'Your result was not saved.');
        } catch (e) { setSend('', 'Could not send your result. Trying again...'); await new Promise(res => setTimeout(res, 1500 * a)); }
      }
      if (!ok) { setSend('', 'No internet. Keep this page open or open the site later. Your result will be sent automatically when the connection is back.'); break; }
      store.set(PEND_KEY, store.get(PEND_KEY, []).filter(x => !(x.roll === p.roll && x.exam === p.exam)));
      setSend('ok', 'Your result has been saved.');
      loadExams();
    }
  } finally { sending = false; }
}
function setSend(kind, text) { const b = $('#sendstat'); if (b) { b.className = 'banner' + (kind ? ' ' + kind : ''); b.textContent = text; } }
window.addEventListener('offline', () => { if (exam && !exam.done) finishExam('Your internet connection was lost. Your answers were submitted.'); });
window.addEventListener('online', () => { trySend(); });
document.addEventListener('visibilitychange', () => { if (!document.hidden) tick(); });

/* ---------- analysis report ---------- */
function reportFromPending(id) {
  const p = store.get(PEND_KEY, []).find(x => x.roll === ME.roll && x.exam === id);
  if (!p) return null;
  const ex = { id: id, title: p.title, chapters: p.chapters, subject: p.subject, mpq: p.mpq, neg: p.neg, lock: p.lock, full: p.full, count: p.count, to: p.to };
  const ended = nowMs() >= p.to;
  return { exam: ex, correct: p.correct, wrong: p.wrong, skipped: p.skipped, total: p.total, marks: calcMarks(ex, p.correct, p.wrong), ended: ended, pending: true,
    qids: ended ? p.qids : null, answers: ended ? JSON.parse(p.answers || '{}') : null };
}
async function showReport(id) {
  page('Analysis Report', '<div id="rp"><p class="empty">Loading...</p></div>', '#/previous');
  let v = reportFromPending(id);
  if (!v) {
    let r;
    try { r = await api({ action: 'review', roll: ME.roll, pw: ME.pw, exam: id }); } catch (e) { $('#rp').innerHTML = '<p class="empty">No internet connection.</p>'; return; }
    if (!r.ok) { $('#rp').innerHTML = '<p class="empty">' + esc(r.error || 'Result not found.') + '</p>'; return; }
    v = r.review;
  }
  const ex = v.exam, full = ex.full != null ? ex.full : v.total * (ex.mpq || 1);
  const when = 'after ' + fmtTime(ex.to) + ' on ' + fmtDate(ex.to);
  const acc = v.total ? Math.round((v.correct / v.total) * 100) : 0;
  let html = (reportFlash ? '<div class="banner">' + esc(reportFlash) + '</div>' : '') + '<div class="banner" id="sendstat"' + (v.pending ? '' : ' hidden') + '>Saving your result...</div>' +
    '<div class="report"><h2>Analysis Report</h2><div class="name">' + esc(ex.title) + '</div>' +
    '<div class="big">Obtained Marks: <b class="num">' + fmtMarks(v.marks) + ' / ' + fmtMarks(full) + '</b></div>' +
    '<div class="mini">Correct: <b>' + v.correct + '</b> &nbsp; Incorrect: <b>' + v.wrong + '</b> &nbsp; Skipped: <b>' + v.skipped + '</b></div>' +
    '<div class="mini">Accuracy: <b>' + acc + '%</b>' + (ex.neg > 0 ? ' &nbsp; Marks deducted: <b>' + fmtMarks(v.wrong * ex.neg) + '</b>' : '') + '</div>' +
    '<div class="pub">Highest Marks: ' + (v.ended && v.highest != null ? '<b>' + fmtMarks(v.highest) + '</b>' : 'Will be published ' + when) + '<br>Merit Position: ' +
    (v.ended && v.rank != null ? '<b>' + v.rank + ' out of ' + v.participants + '</b>' : 'Will be published ' + when) + '</div></div>' +
    (v.ended ? '<p style="text-align:center"><button class="pill" id="rvBtn">Review Answers</button></p>' : '<p style="text-align:center"><button class="pill" disabled>Review Answers</button></p><p class="muted small" style="text-align:center;margin-top:8px">Answers and review will be available ' + when + '.</p>') +
    '<div id="rv"></div>';
  reportFlash = '';
  $('#rp').innerHTML = html;
  if (v.pending) { reportSendWatch(id); trySend(); }
  const rb = $('#rvBtn');
  if (rb) rb.onclick = async () => {
    rb.disabled = true;
    let q = v.qids, ans = v.answers;
    if (!q) { try { const r = await api({ action: 'review', roll: ME.roll, pw: ME.pw, exam: id }); if (r.ok && r.review.qids) { q = r.review.qids; ans = r.review.answers; } } catch (e) { /* below */ } }
    if (!q) { toast('Could not load the review. Try again.'); rb.disabled = false; return; }
    let items; try { items = await resolveQuestions(ex.chapters, q); } catch (e) { toast('Could not load the questions.'); rb.disabled = false; return; }
    rb.parentNode.hidden = true;
    renderReview($('#rv'), { chapters: ex.chapters.map(chName), items: items, answers: ans || {} });
    $('#rv').scrollIntoView({ behavior: 'smooth' });
  };
}
function reportSendWatch(id) {
  const t = setInterval(() => {
    if (!$('#sendstat') || !/^#\/report\//.test(location.hash)) { clearInterval(t); return; }
    if (!store.get(PEND_KEY, []).some(x => x.exam === id)) { clearInterval(t); setSend('ok', 'Your result has been saved.'); }
  }, 1000);
}

/* ---------- questions of a missed exam ---------- */
async function showQuestions(id) {
  page('Questions', '<div id="rp"><p class="empty">Loading...</p></div>', '#/previous');
  let r;
  try { r = await api({ action: 'questions', roll: ME.roll, pw: ME.pw, exam: id }); } catch (e) { $('#rp').innerHTML = '<p class="empty">No internet connection.</p>'; return; }
  if (!r.ok) { $('#rp').innerHTML = '<p class="empty">' + esc(r.error) + (r.until ? '<br>Available after ' + fmtTime(r.until) + ' on ' + fmtDate(r.until) : '') + '</p>'; return; }
  let items; try { items = await resolveQuestions(r.exam.chapters, r.qids); } catch (e) { $('#rp').innerHTML = '<p class="empty">Could not load the questions.</p>'; return; }
  $('#rp').innerHTML = '<div class="report"><h2 style="color:var(--bad-text)">You missed this exam</h2><div class="name">' + esc(r.exam.title) + '</div><div class="mini">Correct answers are marked in green.</div></div><div id="rv"></div>';
  renderReview($('#rv'), { chapters: [], items: items, answers: {} });
  $$('#rv .review-buttons,#rv .legend,#rv .omr').forEach(x => x.remove());
}

/* ---------- start ---------- */
function startApp() {
  NOTICES = store.get('mcq.nt.' + ME.roll, []);
  if (!location.hash || location.hash === '#/') history.replaceState(null, '', '#/dashboard');
  if (location.hash === '#/dashboard') history.pushState(null, '', '#/dashboard'); // Back on the dashboard stays on the site
  route();
  loadNotices();
  clearInterval(noticeTimer); noticeTimer = setInterval(loadNotices, 60000);
}
(async function init() {
  const c = store.get(CRED_KEY, null), me = store.get('mcq.me', null);
  if (c && me && me.roll === c.roll) {
    ME = me;
    bankIndex().then(ix => { applyIndex(ix); if (ME) route(); }).catch(() => {});
    startApp(); trySend();
    api({ action: 'login', roll: c.roll, pw: c.pw }).then(r => { if (r && r.ok === false && r.error) logout(); else if (r && r.ok) { ME.name = r.name; store.set('mcq.me', ME); } }).catch(() => {});
  } else if (c) {
    root.innerHTML = '<div class="login"><p class="muted">Loading...</p></div>';
    const r = await login(c.roll, c.pw);
    if (r !== true) showLogin(r);
  } else showLogin();
})();
try { fetch(CFG.API_URL + '?action=ping', { mode: 'no-cors' }); } catch (e) { /* ok */ }
