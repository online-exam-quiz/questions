'use strict';
/* Teacher (admin) page */
const root = $('#root');
const APW_KEY = 'mcq.apw';
let APW = '', INDEX = null, INFO = {}, LEVEL = {}, ME = { role: 'master', name: 'Admin', levels: null };
let EXAMS = [], STUDENTS = [];
let createSel = { level: '', subject: '', paths: [] };
let resultsSel = null;

const A = (action, p) => api(Object.assign({ action: action, apw: APW }, p || {}));
fixesLoader = async () => { const r = await A('a_fixes'); return r && r.ok ? r.fixes : {}; };
const levelsOf = s => (s.levels ? s.levels.split(',').map(x => x.trim()).filter(Boolean) : []);
const levelText = s => levelsOf(s).map(x => LEVEL[x] || x).join(', ') || 'All levels';
const defLevel = () => (INDEX.levels.some(l => l.id === 'hsc') ? 'hsc' : INDEX.levels[0].id);
const pctOf = (m, f) => (f > 0 ? Math.round((m / f) * 100) : 0);
const chName = p => (INFO[p] ? INFO[p].name : p);

function applyIndex(ix) {
  INDEX = ix; INFO = chapterInfo(ix); SUBJ_EN = {};
  ix.levels.forEach(l => { LEVEL[l.id] = l.name; l.subjects.forEach(s => { SUBJ_EN[s.id] = s.en || s.name; }); });
}

/* ---------- login ---------- */
function showLogin(msg) {
  document.body.classList.add('login-page');
  root.innerHTML = '<div class="login"><div class="lbox"><h1>TEACHER LOGIN</h1><form id="lf"><input class="input" id="apw" type="password" placeholder="Password" autocomplete="current-password" required>' +
    '<p class="msg" id="lmsg" role="alert">' + esc(msg || '') + '</p><button class="pill" type="submit">Login</button></form></div></div>';
  $('#lf').onsubmit = async e => {
    e.preventDefault();
    $('#lmsg').textContent = 'Checking...';
    const r = await enter($('#apw').value.trim());
    if (r !== true) $('#lmsg').textContent = r;
  };
}
async function enter(pw) {
  APW = pw;
  let r;
  try { r = await A('a_ping'); } catch (e) { return 'Please check your internet connection and try again.'; }
  if (!r.ok) { APW = ''; try { sessionStorage.removeItem(APW_KEY); } catch (e) { /* ok */ } return r.error || 'Could not log in.'; }
  try { sessionStorage.setItem(APW_KEY, pw); } catch (e) { /* ok */ }
  ME = { role: r.role || 'master', name: r.name || 'Admin', levels: r.levels || null };
  try { applyIndex(await bankIndex()); } catch (e) { return 'The question bank list (bank-index.json) was not found.'; }
  if (ME.levels) INDEX.levels = INDEX.levels.filter(l => ME.levels.indexOf(l.id) >= 0);
  if (!INDEX.levels.length) { APW = ''; return 'No level is assigned to this login. Please ask the main admin.'; }
  document.body.classList.remove('login-page');
  if (!location.hash) history.replaceState(null, '', '#/dashboard');
  route();
  return true;
}

/* ---------- shell ---------- */
const MENU0 = [['#/dashboard', 'Dashboard', 'home'], ['#/create', 'Create Exam', 'plus'], ['#/exams', 'Exams', 'list'], ['#/students', 'Students', 'people'], ['#/results', 'Results', 'perf'], ['#/notes', 'Notes', 'list'], ['#/notice', 'Send Notice', 'send']];
const menuItems = () => (ME.role === 'master' ? MENU0.concat([['#/teachers', 'Teachers', 'people']]) : MENU0);
function page(title, body, cur) {
  document.title = 'Teacher - ' + title;
  root.innerHTML = '<aside class="side" id="side"><div class="side-head"><span>' + (ME.role === 'master' ? 'Teacher' : esc(ME.name)) + '</span><button class="ibtn" id="closeMenu" aria-label="Close menu">' + IC.close + '</button></div>' +
    menuItems().map(m => '<button class="mi" data-h="' + m[0] + '"' + (m[0] === cur ? ' aria-current="page"' : '') + '><span class="ico">' + IC[m[2]] + '</span>' + m[1] + '</button>').join('') +
    '<button class="mi" id="modeBtn"><span class="ico">' + IC.mode + '</span>Mode<span class="val">' + (themeCurrent() === 'dark' ? 'Dark' : 'Light') + '</span></button>' +
    '<button class="mi" id="outBtn"><span class="ico">' + IC.out + '</span>Logout</button></aside><div class="scrim" id="scrim" hidden></div>' +
    '<div class="content"><header class="topbar"><button class="ibtn" id="menuBtn" aria-label="Open menu">' + IC.menu + '</button><div class="ptitle">' + esc(title) + '</div></header><main class="main wide" id="main">' + body + '</main></div>';
  const sd = $('#side'), sc = $('#scrim');
  const open = v => { sd.classList.toggle('open', v); sc.hidden = !v; };
  $('#menuBtn').onclick = () => open(true); $('#closeMenu').onclick = () => open(false); sc.onclick = () => open(false);
  $$('.mi[data-h]').forEach(b => { b.onclick = () => { open(false); go(b.dataset.h); }; });
  $('#modeBtn').onclick = () => { themeToggle(); $('#modeBtn .val').textContent = themeCurrent() === 'dark' ? 'Dark' : 'Light'; };
  $('#outBtn').onclick = () => { try { sessionStorage.removeItem(APW_KEY); } catch (e) { /* ok */ } APW = ''; history.replaceState(null, '', location.pathname); showLogin(); };
  window.scrollTo(0, 0);
}
function go(h) { if (location.hash === h) route(); else location.hash = h; }
function route() {
  if (!APW) return;
  const n = (location.hash.match(/^#\/([a-z]+)/) || [])[1] || 'dashboard';
  ({ dashboard: pageDashboard, create: pageCreate, exams: pageExams, students: pageStudents, results: pageResults, notes: pageNotes, notice: pageNotice, teachers: ME.role === 'master' ? pageTeachers : pageDashboard }[n] || pageDashboard)();
}
window.addEventListener('hashchange', route);

async function loadExams() { const r = await A('a_exams'); if (r.ok) EXAMS = r.exams; return r; }
async function loadStudentsData() { const r = await A('a_students'); if (r.ok) STUDENTS = r.students; return r; }
function stateOf(e) {
  const now = nowMs();
  if (e.status === 'cancelled') return ['bad', 'Cancelled'];
  if (now < e.from) return ['soon', 'Upcoming'];
  if (now < e.to) return ['open', 'Live'];
  return ['done', 'Ended'];
}
const settingsText = e => 'Marks ' + fmtMarks(e.mpq) + '/q · ' + (e.neg > 0 ? 'Negative −' + fmtMarks(e.neg) : 'No negative') + ' · ' + (e.lock ? 'Answers locked' : 'Answers changeable');

/* =========================================================
   Dashboard
   ========================================================= */
async function pageDashboard() {
  page('Dashboard', '<div id="db"><p class="empty">Loading...</p></div>', '#/dashboard');
  try { await Promise.all([loadExams(), loadStudentsData()]); } catch (e) { $('#db').innerHTML = '<p class="empty">No internet connection.</p>'; return; }
  const live = EXAMS.filter(e => stateOf(e)[1] === 'Live'), soon = EXAMS.filter(e => stateOf(e)[1] === 'Upcoming');
  const recent = EXAMS.slice().sort((a, b) => b.from - a.from).slice(0, 6);
  $('#db').innerHTML = '<div class="tiles"><div class="tile"><b class="num">' + STUDENTS.length + '</b><span>Students</span></div><div class="tile"><b class="num">' + live.length + '</b><span>Live exams</span></div>' +
    '<div class="tile"><b class="num">' + soon.length + '</b><span>Upcoming</span></div><div class="tile"><b class="num">' + EXAMS.length + '</b><span>Total exams</span></div></div>' +
    '<p style="margin-bottom:16px"><button class="pill sm" id="c1">Create Exam</button> &nbsp; <button class="btn" id="c2">Send Notice</button></p>' +
    '<div class="panel"><h3>Recent exams</h3>' + (recent.length ? '<div class="table-wrap"><table><tbody>' + recent.map(e => { const st = stateOf(e); return '<tr><td><b>' + esc(e.title) + '</b><div class="small muted">' + fmtRange(e.from, e.to) + '</div></td><td><span class="tag ' + st[0] + '">' + st[1] + '</span></td><td class="num">' + e.counts.submitted + ' submitted</td></tr>'; }).join('') + '</tbody></table></div>' : '<p class="muted">No exams yet.</p>') + '</div>';
  $('#c1').onclick = () => go('#/create'); $('#c2').onclick = () => go('#/notice');
}

/* =========================================================
   Create exam
   ========================================================= */
const GLYPH = { math2: 'Σ', ict: '</>' };
function subjIcon(s) {
  const g = GLYPH[s.id] || (s.en || s.name).trim().charAt(0).toUpperCase();
  const hues = [140, 165, 105, 45, 200, 25]; let h = 0; for (const c of s.id) h += c.charCodeAt(0);
  const hue = hues[h % hues.length];
  return '<span class="sico" style="background:hsl(' + hue + ' 55% 88%);color:hsl(' + hue + ' 60% 26%)">' + esc(g) + '</span>';
}
function usedSet() {
  const used = new Set();
  EXAMS.filter(e => e.status !== 'cancelled').forEach(e => e.qids.forEach(k => { const [ci, n] = k.split('.'); if (e.chapters[ci]) used.add(e.chapters[ci] + '#' + n); }));
  return used;
}
async function pageCreate() {
  page('Create Exam', '<div id="cx"><p class="empty">Loading...</p></div>', '#/create');
  try { await loadExams(); } catch (e) { $('#cx').innerHTML = '<p class="empty">No internet connection.</p>'; return; }
  stepSubjects();
}
function stepSubjects() {
  if (!createSel.level) createSel.level = (INDEX.levels.find(l => l.subjects.length) || INDEX.levels[0]).id;
  const lv = INDEX.levels.find(l => l.id === createSel.level);
  const sel = new Set(createSel.paths);
  $('#cx').innerHTML = '<div class="lvtabs">' + INDEX.levels.map(l => '<button class="chip" data-l="' + l.id + '" aria-pressed="' + (l.id === createSel.level) + '">' + esc(l.name) + '</button>').join('') + '</div>' +
    (lv.subjects.length ? '<div class="sgrid">' + lv.subjects.map(s => {
      const open = createSel.subject === s.id;
      const qn = s.chapters.reduce((n, c) => n + c.count, 0);
      return '<div class="scard' + (open ? ' open' : '') + '" data-s="' + s.id + '"><button class="sh" data-t="' + s.id + '">' + subjIcon(s) + '<span>' + esc(s.en || s.name) + '<span class="sub">' + s.chapters.length + ' chapter' + (s.chapters.length > 1 ? 's' : '') + ' · ' + qn + ' questions</span></span>' + IC.chev + '</button>' +
        (open ? '<div class="chl">' + s.chapters.map(c => '<label><input type="checkbox" value="' + c.path + '"' + (sel.has(c.path) ? ' checked' : '') + '><span>' + esc(c.name) + ' <span class="muted small">(' + c.count + ')</span></span></label>').join('') + '</div>' : '') + '</div>';
    }).join('') + '</div>' : '<div class="empty">No subjects added for ' + esc(lv.name) + ' yet.</div>') +
    '<div class="nextbar"><span id="selInfo" class="muted"></span><button class="pill sm" id="nextBtn" disabled>Next</button></div>';
  const info = () => {
    const n = createSel.paths.length, q = createSel.paths.reduce((a, p) => a + (INFO[p] ? INFO[p].count : 0), 0);
    $('#selInfo').textContent = n ? n + ' chapter' + (n > 1 ? 's' : '') + ' selected · ' + q + ' questions' : 'Open a subject and tick the chapters';
    $('#nextBtn').disabled = !n;
  };
  info();
  $('#cx').onclick = ev => {
    const lt = ev.target.closest('[data-l]');
    if (lt) { createSel = { level: lt.dataset.l, subject: '', paths: [] }; stepSubjects(); return; }
    const t = ev.target.closest('[data-t]');
    if (t) { createSel.subject = createSel.subject === t.dataset.t ? '' : t.dataset.t; stepSubjects(); return; }
    if (ev.target.closest('#nextBtn')) stepForm();
  };
  $('#cx').onchange = ev => {
    if (!ev.target.matches('.chl input')) return;
    createSel.paths = $$('.chl input:checked').map(i => i.value);
    info();
  };
}

/* pick questions one by one */
function pickDialog(paths, current, used) {
  return new Promise(async res => {
    const d = dialog('<h3>Pick questions</h3>' +
      '<div class="toolbar" style="margin-bottom:8px"><input class="input" id="pq" placeholder="Search questions…" style="flex:1;min-width:140px">' +
      '<button class="btn sm" type="button" id="pAll">Select all</button><button class="btn sm" type="button" id="pNone">None</button>' +
      '<button class="btn sm" type="button" id="pNew">Only new</button></div>' +
      '<p class="small muted" id="pc" style="margin-bottom:6px"></p>' +
      '<div id="pl" style="max-height:58vh;overflow:auto"><p class="empty">Loading questions…</p></div>' +
      '<div class="row"><button class="btn" type="button" id="pX">Cancel</button><button class="btn primary" type="button" id="pOk">Use these questions</button></div>');
    d.style.maxWidth = 'min(96vw, 760px)';
    let done = false;
    d.addEventListener('close', () => { if (!done) res(undefined); });
    $('#pX', d).onclick = () => d.close();
    let maps;
    try { maps = await Promise.all(paths.map(chapterFile)); }
    catch (e) { $('#pl', d).innerHTML = '<p class="empty">Could not load the questions.</p>'; return; }
    const keys = [], cur = new Set(current || []), qmap = {};
    let html = '';
    paths.forEach((p, ci) => {
      const total = INFO[p].count;
      for (let n = 1; n <= total; n++) {
        const q = maps[ci] && maps[ci][n]; if (!q) continue;
        const k = ci + '.' + n; keys.push(k); qmap[k] = { p: p, q: q };
        const isUsed = used.has(p + '#' + n);
        html += '<label class="qblock pk" data-k="' + k + '" data-new="' + (isUsed ? 0 : 1) + '" style="display:block;cursor:pointer">' +
          '<div class="qhead"><input type="checkbox" value="' + k + '"' + (cur.has(k) ? ' checked' : '') + ' style="width:20px;height:20px;margin-right:6px;flex:none">' +
          '<span class="qno">' + esc(INFO[p].name.split(':')[0]) + ' · Q' + n + '</span>' + (isUsed ? ' <span class="tag">used before</span>' : '') + ' <span class="tag soon fxt"' + (q.fixed ? '' : ' hidden') + '>answer edited</span>' +
          '<button type="button" class="btn sm" data-fix="' + k + '" style="margin-left:auto">Edit answer</button></div>' +
          '<div class="qtext" style="margin:6px 0">' + q.q + '</div>' + q.o.map((o, i) => '<div class="opt' + (i === q.a ? ' right' : '') + '">' + o + '</div>').join('') + '</label>';
      }
    });
    $('#pl', d).innerHTML = html || '<p class="empty">No questions.</p>';
    const boxes = () => $$('#pl input', d);
    const upd = () => { $('#pc', d).textContent = boxes().filter(b => b.checked).length + ' selected (of ' + keys.length + ')'; };
    $('#pl', d).onchange = upd; upd();
    $('#pl', d).addEventListener('click', ev => {
      const fb = ev.target.closest('[data-fix]');
      if (!fb) return;
      ev.preventDefault(); ev.stopPropagation();
      const it = qmap[fb.dataset.fix], lbl = fb.closest('label');
      fixDialog(it.p, it.q, () => { $$('.opt', lbl).forEach((o, i) => o.classList.toggle('right', i === it.q.a)); $('.fxt', lbl).hidden = !it.q.fixed; });
    });
    $('#pAll', d).onclick = () => { boxes().forEach(b => { if (!b.closest('label').hidden) b.checked = true; }); upd(); };
    $('#pNone', d).onclick = () => { boxes().forEach(b => { b.checked = false; }); upd(); };
    $('#pNew', d).onclick = () => { boxes().forEach(b => { b.checked = b.closest('label').dataset.new === '1'; }); upd(); };
    $('#pq', d).oninput = ev => { const t = ev.target.value.trim().toLowerCase(); $$('#pl label', d).forEach(l => { l.hidden = !!t && !l.textContent.toLowerCase().includes(t); }); };
    $('#pOk', d).onclick = () => { done = true; res(boxes().filter(b => b.checked).map(b => b.value)); d.close(); };
  });
}


/* teacher corrects a wrong answer key; stored in the Fixes sheet and applied to every exam, result and review */
function fixDialog(path, q, done) {
  const L = ['A', 'B', 'C', 'D'];
  const d = dialog('<h3>Edit the correct answer</h3><p class="small muted" style="margin-bottom:8px">' + esc(chName(path)) + ' · Q' + q.n + '</p>' +
    '<div class="qtext" style="max-height:26vh;overflow:auto;margin-bottom:8px">' + q.q + '</div>' +
    '<div id="fxo">' + q.o.map((o, i) => '<label class="opt" style="display:flex;gap:8px;align-items:flex-start;cursor:pointer"><input type="radio" name="fxa" value="' + i + '"' + (i === q.a ? ' checked' : '') + ' style="margin-top:4px"><b>' + L[i] + '.</b><span>' + o + '</span></label>').join('') + '</div>' +
    (q.fixed ? '<p class="small muted" style="margin-top:8px">Original answer in the question bank: <b>' + L[q.a0] + '</b></p>' : '') +
    '<p class="small muted" style="margin-top:8px">New exams, the review and the "wrong answers" report use the new answer. Marks already given to students are not changed.</p>' +
    '<p class="msg" id="fxm" role="alert"></p><div class="row">' + (q.fixed ? '<button class="btn danger" data-r="1" style="margin-right:auto">Restore original</button>' : '') + '<button class="btn" data-x="1">Cancel</button><button class="btn primary" data-ok="1">Save</button></div>');
  d.style.maxWidth = 'min(94vw, 620px)'; d.style.maxHeight = '92vh'; d.style.overflow = 'auto';
  d.onclick = async ev => {
    if (ev.target.closest('[data-x]')) { d.close(); return; }
    const save = ev.target.closest('[data-ok]'), rst = ev.target.closest('[data-r]');
    if (!save && !rst) return;
    const picked = $('input[name=fxa]:checked', d);
    if (save && !picked) { $('#fxm', d).textContent = 'Pick the correct option.'; return; }
    const r = await A('a_setfix', { path: path, n: q.n, ans: rst ? 'reset' : picked.value });
    if (!r.ok) { $('#fxm', d).textContent = r.error || 'Could not save.'; return; }
    FIXES = r.fixes; applyFix(path, q);
    d.close(); toast(rst ? 'Original answer restored.' : 'Answer updated.'); if (done) done();
  };
}

function stepForm() {
  const paths = createSel.paths.slice();
  const lv = INDEX.levels.find(l => l.id === createSel.level), sj = lv.subjects.find(s => s.id === createSel.subject);
  const start = Math.ceil(nowMs() / 3600000) * 3600000;
  const total = paths.reduce((n, p) => n + INFO[p].count, 0);
  $('#cx').innerHTML = '<button class="back" id="bk">‹ Back to subjects</button><form class="card-form" id="ef"><h3 style="margin-bottom:6px">' + esc(sj.en || sj.name) + '</h3>' +
    '<p class="small muted" style="margin-bottom:12px">' + paths.map(p => esc(chName(p))).join('<br>') + '</p>' +
    '<label class="field"><span>Exam title</span><input class="input" id="ttl" required value="' + esc((sj.en || sj.name) + ' — ' + paths.map(p => chName(p).split(':')[0]).join(', ')) + '"></label>' +
    '<div class="grid2"><label class="field"><span>Number of questions</span><input class="input num" id="cnt" type="number" min="1" value="' + Math.min(30, total) + '"></label>' +
    '<div class="field"><span>&nbsp;</span><label class="check"><input type="checkbox" id="all"> All questions (' + total + ')</label></div>' +
    '<label class="field"><span>Duration (minutes)</span><input class="input num" id="min" type="number" min="1" value="30"></label>' +
    '<label class="field"><span>Marks per question</span><input class="input num" id="mpq" type="number" min="0.25" step="0.25" value="1"></label></div>' +
    '<div class="field"><button class="btn" type="button" id="pickBtn">Pick questions manually</button> <span class="small muted" id="pickSt"></span></div>' +
    '<fieldset class="setbox"><legend>Marking</legend><div class="field"><span>Negative marking</span><div class="opt2"><label><input type="radio" name="neg" value="0" checked> Off</label><label><input type="radio" name="neg" value="1"> On</label>' +
    '<label class="check" id="negAmt" style="display:none">Marks cut per wrong answer <input class="input num" id="negv" type="number" min="0.05" step="0.05" value="0.25" style="width:90px;margin-left:6px"></label></div></div>' +
    '<div class="field" style="margin-bottom:0"><span>Answers</span><div class="opt2"><label><input type="radio" name="lock" value="0" checked> Students can change an answer</label><label><input type="radio" name="lock" value="1"> Locked once chosen</label></div></div></fieldset>' +
    '<div class="grid2"><label class="field"><span>Students can enter — from</span><input class="input" id="from" type="datetime-local" value="' + msToLocal(start) + '" required></label>' +
    '<label class="field"><span>Students can enter — until</span><input class="input" id="to" type="datetime-local" value="' + msToLocal(start + 3600000) + '" required></label></div>' +
    '<p class="small muted" style="margin-bottom:10px">A student who enters before the end time gets the full duration.</p>' +
    '<p class="msg" id="emsg" role="alert"></p><button class="pill sm" type="submit">Create &amp; Publish</button></form>';
  let manual = null;
  const pickStatus = () => { $('#pickSt').textContent = manual ? '✓ ' + manual.length + ' questions picked by you.' : 'If not picked, random questions are chosen (new ones first).'; $('#cnt').disabled = !!manual || $('#all').checked; $('#all').disabled = !!manual; };
  pickStatus();
  $('#bk').onclick = () => stepSubjects();
  $('#all').onchange = () => { if ($('#all').checked) $('#cnt').value = total; pickStatus(); };
  $$('input[name=neg]').forEach(r => { r.onchange = () => { $('#negAmt').style.display = $('input[name=neg]:checked').value === '1' ? 'inline-flex' : 'none'; }; });
  $('#pickBtn').onclick = async () => { const r = await pickDialog(paths, manual, usedSet()); if (r) { manual = r.length ? r : null; pickStatus(); } };
  $('#ef').onsubmit = async ev => {
    ev.preventDefault();
    const msg = $('#emsg'); msg.className = 'msg';
    const from = localToMs($('#from').value), to = localToMs($('#to').value), minutes = Number($('#min').value);
    const mpq = Number($('#mpq').value) || 1, negOn = $('input[name=neg]:checked').value === '1', neg = negOn ? Number($('#negv').value) || 0 : 0, lock = $('input[name=lock]:checked').value === '1';
    if (!(to > from)) { msg.textContent = 'The end time must be after the start time.'; return; }
    if (!(minutes > 0)) { msg.textContent = 'Enter the duration.'; return; }
    if (negOn && !(neg > 0)) { msg.textContent = 'Enter how many marks to cut per wrong answer.'; return; }
    const pool = [];
    paths.forEach((p, ci) => { for (let n = 1; n <= INFO[p].count; n++) pool.push({ ci: ci, n: n, p: p }); });
    const used = usedSet();
    let chosen;
    if (manual) chosen = manual.map(k => { const [ci, n] = k.split('.').map(Number); return { ci: ci, n: n, p: paths[ci] }; });
    else {
      const want0 = $('#all').checked ? pool.length : Math.min(Number($('#cnt').value) || 0, pool.length);
      if (want0 < 1) { msg.textContent = 'Enter the number of questions.'; return; }
      const fresh = shuffle(pool.filter(x => !used.has(x.p + '#' + x.n))), old = shuffle(pool.filter(x => used.has(x.p + '#' + x.n)));
      chosen = fresh.concat(old).slice(0, want0);
    }
    const want = chosen.length, freshN = chosen.filter(x => !used.has(x.p + '#' + x.n)).length;
    const ok = await confirmBox('Publish this exam?', '<p><b>' + esc($('#ttl').value) + '</b></p><p class="muted">' + want + ' questions (' + freshN + ' new, ' + (want - freshN) + ' used before) · ' + minutes + ' min · Full marks ' + fmtMarks(want * mpq) + '</p>' +
      '<p class="muted">' + (negOn ? 'Negative marking: −' + fmtMarks(neg) + ' per wrong answer' : 'No negative marking') + ' · ' + (lock ? 'Answers locked once chosen' : 'Answers can be changed') + '</p><p class="muted">' + fmtRange(from, to) + '</p>', 'Publish', 'Cancel');
    if (!ok) return;
    const r = await A('a_create', { title: $('#ttl').value.trim(), level: createSel.level, subject: createSel.subject, chapters: JSON.stringify(paths), qids: JSON.stringify(chosen.map(x => x.ci + '.' + x.n)), minutes: minutes, from: from, to: to, mpq: mpq, neg: neg, lock: lock ? '1' : '0' });
    if (!r.ok) { msg.textContent = r.error; return; }
    createSel = { level: createSel.level, subject: '', paths: [] };
    toast('Exam published.'); go('#/exams');
  };
}

/* =========================================================
   Exams
   ========================================================= */
async function pageExams() {
  page('Exams', '<div class="toolbar"><h2 style="flex:1">All exams</h2><button class="pill sm" id="newBtn">Create Exam</button></div><input class="input" id="esq" type="search" placeholder="Search exams" style="margin-bottom:10px"><div id="el"><p class="empty">Loading...</p></div>', '#/exams');
  $('#newBtn').onclick = () => go('#/create');
  let r;
  try { r = await loadExams(); } catch (e) { $('#el').innerHTML = '<p class="empty">No internet connection.</p>'; return; }
  if (!r.ok) { $('#el').innerHTML = '<p class="empty">' + esc(r.error) + '</p>'; return; }
  $('#esq').oninput = drawExamList;
  drawExamList();
}
function drawExamList() {
  const all = EXAMS.slice().sort((a, b) => b.from - a.from);
  if (!all.length) { $('#el').innerHTML = '<p class="empty">No exams yet. Tap "Create Exam".</p>'; return; }
  const q = (($('#esq') || {}).value || '').trim().toLowerCase();
  let list, head = '';
  if (q) { NAVN.exams = []; list = all.filter(e => (e.title + ' ' + subjName(e.subject)).toLowerCase().indexOf(q) >= 0); }
  else {
    const f = folderHtml('exams', all, [e => e.level || '_', e => e.subject || '_'], (i, k) => i === 0 ? lvLabel(k) : subjName(k),
      g => { const live = g.filter(e => stateOf(e)[1] === 'Live').length; return live ? ' · ' + live + ' live' : ''; }, NAVN.exams, 'No exams.');
    head = f.html; list = f.leaf;
  }
  if (!list) { $('#el').innerHTML = head; wireNav('exams', drawExamList); return; }
  $('#el').innerHTML = head + (list.length ? '<div class="table-wrap"><table><thead><tr><th>Exam</th><th>Schedule</th><th>Status</th><th>Submitted / Running</th><th></th></tr></thead><tbody>' + list.map(e => {
    const st = stateOf(e);
    return '<tr><td><b>' + esc(e.title) + '</b><div class="small muted">' + esc(subjName(e.subject)) + ' · ' + e.count + ' questions · ' + e.minutes + ' min</div><div class="small muted">' + settingsText(e) + '</div></td>' +
      '<td class="small">' + fmtDT(e.from) + '<br>to ' + fmtDT(e.to) + '</td><td><span class="tag ' + st[0] + '">' + st[1] + '</span>' + (e.reviewOpen ? '<div class="small muted" style="margin-top:4px">Questions open to all</div>' : '') + '</td>' +
      '<td class="num">' + e.counts.submitted + ' / ' + e.counts.started + '</td><td class="actions">' +
      '<button class="btn sm" data-a="res" data-id="' + e.id + '">Results</button><button class="btn sm" data-a="q" data-id="' + e.id + '">Questions</button><button class="btn sm" data-a="pp" data-id="' + e.id + '">Question Paper</button>' +
      (st[1] === 'Ended' ? '<button class="btn sm" data-a="rv" data-id="' + e.id + '">' + (e.reviewOpen ? 'Close questions' : 'Open questions for all') + '</button>' : '') +
      '<button class="btn sm" data-a="edit" data-id="' + e.id + '">Edit time</button>' +
      '<button class="btn sm ' + (e.status === 'cancelled' ? '' : 'danger') + '" data-a="cancel" data-id="' + e.id + '">' + (e.status === 'cancelled' ? 'Restore' : 'Cancel') + '</button></td></tr>';
  }).join('') + '</tbody></table></div>' : '<p class="empty">No exams found.</p>');
  wireNav('exams', drawExamList);
  $('#el').onclick = async ev => {
    const b = ev.target.closest('button[data-a]');
    if (!b) return;
    const e = EXAMS.find(x => x.id === b.dataset.id);
    if (b.dataset.a === 'res') { resultsSel = { mode: 'exam', id: e.id }; go('#/results'); }
    else if (b.dataset.a === 'q') showQuestions(e);
    else if (b.dataset.a === 'pp') paperDialog(e);
    else if (b.dataset.a === 'edit') editExam(e);
    else if (b.dataset.a === 'rv') {
      const open = !e.reviewOpen;
      if (open && !(await confirmBox('Open the questions for all?', '<p>Students who did not take this exam will also be able to see the questions and correct answers.</p>', 'Open', 'Cancel'))) return;
      const r = await A('a_openreview', { id: e.id, open: open ? '1' : '0' });
      if (r.ok) { e.reviewOpen = open; toast(open ? 'Questions are open to all students.' : 'Questions are closed again.'); drawExamList(); } else toast(r.error);
    } else cancelExam(e);
  };
}
async function showQuestions(e) {
  const d = dialog('<h3>' + esc(e.title) + '</h3><p class="muted small">' + e.count + ' questions. Correct answers are green.</p><div id="qv" style="max-height:60vh;overflow:auto"><p class="empty">Loading...</p></div><div class="row"><button class="btn" data-x="1">Close</button></div>');
  d.style.maxWidth = 'min(94vw, 680px)';
  d.onclick = ev => { if (ev.target.closest('[data-x]')) d.close(); };
  try {
    const items = await resolveQuestions(e.chapters, e.qids);
    renderReview($('#qv', d), { chapters: [], items: items, answers: {} });
    $$('.legend,.omr,.review-buttons', d).forEach(x => x.remove());
  } catch (err) { $('#qv', d).innerHTML = '<p class="empty">Could not load the questions.</p>'; }
}
/* ---- printable question paper (PDF through the browser's Print → Save as PDF) ---- */
function paperDialog(e) {
  const d = dialog('<h3>Question Paper</h3><p class="muted small">' + esc(e.title) + ' · ' + e.count + ' questions</p>' +
    '<p style="margin:12px 0"><button class="pill sm" data-m="q" style="width:100%">Questions only (for students)</button></p>' +
    '<p style="margin:12px 0"><button class="btn block" data-m="a" style="min-height:46px">Questions with answers (correct answer in red)</button></p>' +
    '<p class="small muted">A page will open. Tap "Print / Save as PDF" and choose "Save as PDF" as the printer.</p><div class="row"><button class="btn" data-x="1">Close</button></div>');
  d.onclick = ev => {
    if (ev.target.closest('[data-x]')) d.close();
    const b = ev.target.closest('[data-m]');
    if (b) { d.close(); openPaper(e, b.dataset.m === 'a'); }
  };
}
async function openPaper(e, withAns) {
  toast('Preparing the paper...');
  let items;
  try { items = (await resolveQuestions(e.chapters, e.qids)).filter(x => x.q); } catch (err) { toast('Could not load the questions.'); return; }
  const L = ['ⓐ', 'ⓑ', 'ⓒ', 'ⓓ'];
  const chs = e.chapters.map(chName).join(' · ');
  const hrs = e.minutes >= 60 ? bnDigits(Math.floor(e.minutes / 60)) + ' ঘণ্টা' + (e.minutes % 60 ? ' ' + bnDigits(e.minutes % 60) + ' মিনিট' : '') : bnDigits(e.minutes) + ' মিনিট';
  const full = bnDigits(fmtMarks(e.full != null ? e.full : items.length * e.mpq));
  const notes = ['প্রতিটি প্রশ্নের মান ' + bnDigits(fmtMarks(e.mpq))];
  if (e.neg > 0) notes.push('প্রতিটি ভুল উত্তরের জন্য ' + bnDigits(fmtMarks(e.neg)) + ' নম্বর কাটা যাবে');
  const body = items.map((x, i) => '<div class="pq"><div class="pt"><span>' + bnDigits(i + 1) + '.</span><span>' + x.q.q + '</span></div>' +
    x.q.o.map((o, k) => '<div class="po' + (withAns && k === x.q.a ? ' ans' : '') + '"><span>' + L[k] + '</span><span>' + o + '</span></div>').join('') + '</div>').join('');
  const old = $('#paper'); if (old) old.remove();
  const el = document.createElement('div'); el.id = 'paper';
  el.innerHTML = '<div class="ptool"><span>' + (withAns ? 'Question paper with answers' : 'Question paper') + '</span><button class="btn sm" id="pPrint">Print / Save as PDF</button><button class="btn sm" id="pClose">Close</button></div>' +
    '<div class="sheet"><div class="phead"><div class="t">' + esc(e.title) + '</div><div class="s">' + esc(chs) + '</div></div>' +
    '<div class="pbar"><span>সময়: ' + hrs + '</span><span>পূর্ণমান: ' + full + '</span></div>' +
    '<div class="pnote">' + esc(notes.join(' · ')) + (withAns ? ' · (উত্তরসহ)' : '') + '</div><div class="cols">' + body + '</div></div>';
  document.body.appendChild(el);
  document.title = e.title + (withAns ? ' (Answers)' : '');
  $('#pClose', el).onclick = () => { el.remove(); document.title = 'Teacher - Exams'; };
  $('#pPrint', el).onclick = () => window.print();
}

function editExam(e) {
  const d = dialog('<h3>Edit exam</h3><form id="xf"><label class="field"><span>Title</span><input class="input" id="t" value="' + esc(e.title) + '"></label>' +
    '<label class="field"><span>Students can enter — from</span><input class="input" id="f" type="datetime-local" value="' + msToLocal(e.from) + '"></label>' +
    '<label class="field"><span>Students can enter — until</span><input class="input" id="o" type="datetime-local" value="' + msToLocal(e.to) + '"></label>' +
    '<label class="field"><span>Duration (minutes)</span><input class="input" id="m" type="number" min="1" value="' + e.minutes + '"></label><p class="msg" id="xm"></p>' +
    '<div class="row"><button class="btn" type="button" data-x="1">Cancel</button><button class="btn primary" type="submit">Save</button></div></form>');
  d.onclick = ev => { if (ev.target.closest('[data-x]')) d.close(); };
  $('#xf', d).onsubmit = async ev => {
    ev.preventDefault();
    const r = await A('a_update', { id: e.id, title: $('#t', d).value.trim(), from: localToMs($('#f', d).value), to: localToMs($('#o', d).value), minutes: $('#m', d).value });
    if (!r.ok) { $('#xm', d).textContent = r.error; return; }
    d.close(); toast('Saved.'); pageExams();
  };
}
async function cancelExam(e) {
  const undo = e.status === 'cancelled';
  const ok = await confirmBox(undo ? 'Restore this exam?' : 'Cancel this exam?', '<p>' + esc(e.title) + '</p>' + (undo ? '' : '<p class="muted">It will disappear from students\' lists. Results are kept.</p>'), undo ? 'Restore' : 'Cancel exam', 'Back');
  if (!ok) return;
  const r = await A('a_cancel', { id: e.id, undo: undo ? '1' : '0' });
  if (r.ok) { toast('Done.'); pageExams(); } else toast(r.error);
}

/* =========================================================
   Students
   ========================================================= */
async function pageStudents() {
  page('Students', '<div class="card-form"><h3 style="margin-bottom:10px">Add a student</h3><form id="af"><div class="grid2">' +
    '<label class="field"><span>Roll</span><input class="input" id="r" required></label><label class="field"><span>Name</span><input class="input" id="n" required></label></div>' +
    '<div class="field"><span>Level</span><div id="lv" style="display:flex;gap:16px;flex-wrap:wrap">' + INDEX.levels.map(l => '<label class="check"><input type="checkbox" value="' + l.id + '"' + (l.id === defLevel() ? ' checked' : '') + '> ' + esc(l.name) + '</label>').join('') + '</div></div>' +
    '<p class="msg" id="am" role="alert"></p><button class="btn primary" type="submit">Add</button> <button class="btn" type="button" id="bulkBtn">Add many at once</button></form></div>' +
    '<div class="toolbar"><input class="input" id="srch" placeholder="Search name or roll"></div><div id="sl"><p class="empty">Loading...</p></div>', '#/students');
  const lvls = () => $$('#lv input:checked').map(i => i.value).join(',');
  $('#af').onsubmit = async e => {
    e.preventDefault();
    if (!lvls()) { $('#am').textContent = 'Pick at least one level.'; return; }
    const r = await A('a_addstudent', { roll: $('#r').value.trim(), name: $('#n').value.trim(), levels: lvls() });
    if (!r.ok) { $('#am').textContent = r.error; return; }
    if (!r.added.length) { $('#am').textContent = 'This roll already exists.'; return; }
    $('#am').textContent = ''; $('#af').reset(); $$('#lv input').forEach(i => { i.checked = i.value === defLevel(); });
    showCodes(r.added, r.skipped); loadStudents();
  };
  $('#bulkBtn').onclick = () => bulkAdd(lvls);
  $('#srch').oninput = drawStudents;
  loadStudents();
}
async function loadStudents() {
  let r;
  try { r = await loadStudentsData(); } catch (e) { $('#sl').innerHTML = '<p class="empty">No internet connection.</p>'; return; }
  if (!r.ok) { $('#sl').innerHTML = '<p class="empty">' + esc(r.error) + '</p>'; return; }
  drawStudents();
}
function drawStudents() {
  const host = $('#sl'); if (!host) return;
  const q = ($('#srch') ? $('#srch').value : '').trim().toLowerCase();
  const rows = STUDENTS.filter(s => !q || s.roll.toLowerCase().indexOf(q) >= 0 || s.name.toLowerCase().indexOf(q) >= 0);
  if (!rows.length) { host.innerHTML = '<p class="empty">' + (STUDENTS.length ? 'No match.' : 'No students yet. Add one above.') + '</p>'; return; }
  host.innerHTML = '<p class="small muted" style="margin-bottom:8px">' + STUDENTS.length + ' students</p><div class="table-wrap"><table><thead><tr><th>Roll</th><th>Name</th><th>Level</th><th>Password</th><th></th></tr></thead><tbody>' + rows.map(s =>
    '<tr><td class="num">' + esc(s.roll) + '</td><td>' + esc(s.name) + (s.active ? '' : ' <span class="tag bad">blocked</span>') + '</td><td class="small">' + esc(levelText(s)) + '</td>' +
    '<td><span class="code" data-code="' + esc(s.code) + '">••••••</span> <button class="btn sm" data-a="show" data-r="' + esc(s.roll) + '">Show</button></td><td class="actions">' +
    '<button class="btn sm" data-a="reset" data-r="' + esc(s.roll) + '">New password</button><button class="btn sm" data-a="lv" data-r="' + esc(s.roll) + '">Level</button>' +
    '<button class="btn sm" data-a="res" data-r="' + esc(s.roll) + '">Results</button><button class="btn sm" data-a="act" data-r="' + esc(s.roll) + '">' + (s.active ? 'Block' : 'Unblock') + '</button>' +
    '<button class="btn sm danger" data-a="del" data-r="' + esc(s.roll) + '">Delete</button></td></tr>').join('') + '</tbody></table></div>';
  host.onclick = async ev => {
    const b = ev.target.closest('button[data-a]');
    if (!b) return;
    const s = STUDENTS.find(x => x.roll === b.dataset.r), a = b.dataset.a;
    if (a === 'show') { const c = b.previousElementSibling; c.textContent = c.textContent.indexOf('•') === 0 ? c.dataset.code : '••••••'; return; }
    if (a === 'res') { resultsSel = { mode: 'student', roll: s.roll }; go('#/results'); return; }
    if (a === 'reset') {
      if (!(await confirmBox('Make a new password?', '<p>' + esc(s.name) + ' (roll ' + esc(s.roll) + ') will no longer be able to use the old password.</p>', 'Make new', 'Cancel'))) return;
      const r = await A('a_resetcode', { roll: s.roll });
      if (r.ok) { showCodes([{ roll: s.roll, name: s.name, code: r.code }], []); loadStudents(); } else toast(r.error);
    } else if (a === 'lv') levelsDialog(s);
    else if (a === 'act') { const r = await A('a_setactive', { roll: s.roll, active: s.active ? 'no' : 'yes' }); if (r.ok) loadStudents(); }
    else if (a === 'del') {
      if (!(await confirmBox('Delete this student?', '<p>' + esc(s.name) + ' (roll ' + esc(s.roll) + ') will be removed from the list. Old results stay in the sheet.</p>', 'Delete', 'Cancel'))) return;
      const r = await A('a_delstudent', { roll: s.roll }); if (r.ok) { toast('Deleted.'); loadStudents(); } else toast(r.error);
    }
  };
}
function showCodes(added, skipped) {
  const d = dialog('<h3>Password ready</h3><p class="small muted">Share these with the students. They can change it after login.</p><div class="table-wrap" style="margin-top:10px"><table><thead><tr><th>Roll</th><th>Name</th><th>Password</th></tr></thead><tbody>' +
    added.map(a => '<tr><td class="num">' + esc(a.roll) + '</td><td>' + esc(a.name) + '</td><td class="code"><b>' + esc(a.code) + '</b></td></tr>').join('') + '</tbody></table></div>' +
    (skipped.length ? '<p class="small muted" style="margin-top:8px">Already existed (skipped): ' + esc(skipped.join(', ')) + '</p>' : '') +
    '<div class="row"><button class="btn" data-c="1">Copy all</button><button class="btn primary" data-x="1">OK</button></div>');
  d.onclick = async ev => {
    if (ev.target.closest('[data-x]')) d.close();
    if (ev.target.closest('[data-c]')) { try { await navigator.clipboard.writeText(added.map(a => a.roll + '\t' + a.name + '\t' + a.code).join('\n')); toast('Copied.'); } catch (e) { toast('Could not copy.'); } }
  };
}
function bulkAdd(lvls) {
  const d = dialog('<h3>Add many students</h3><p class="small muted">One student per line: roll, name (separated by comma or tab). You can paste from Excel.</p>' +
    '<textarea class="input" id="bt" placeholder="101, Rafi Ahmed&#10;102, Mim Akter"></textarea><p class="small muted" style="margin-top:6px">Level: ' + esc(lvls().split(',').map(x => LEVEL[x] || x).join(', ') || 'none selected') + '</p><p class="msg" id="bm"></p>' +
    '<div class="row"><button class="btn" data-x="1">Cancel</button><button class="btn primary" data-ok="1">Add</button></div>');
  d.onclick = async ev => {
    if (ev.target.closest('[data-x]')) d.close();
    if (!ev.target.closest('[data-ok]')) return;
    if (!lvls()) { $('#bm', d).textContent = 'Pick a level in the form first.'; return; }
    const rows = $('#bt', d).value.split('\n').map(l => l.trim()).filter(Boolean).map(l => { const m = l.split(/[\t,]/); return { roll: (m[0] || '').trim(), name: m.slice(1).join(',').trim(), levels: lvls() }; }).filter(x => x.roll && x.name);
    if (!rows.length) { $('#bm', d).textContent = 'No valid lines found.'; return; }
    const r = await A('a_addbulk', { rows: JSON.stringify(rows) });
    if (!r.ok) { $('#bm', d).textContent = r.error; return; }
    d.close(); showCodes(r.added, r.skipped); loadStudents();
  };
}
function levelsDialog(s) {
  const cur = levelsOf(s);
  const d = dialog('<h3>Change level</h3><p class="muted small">' + esc(s.name) + '</p><div style="display:grid;gap:4px;margin-top:8px">' + INDEX.levels.map(l => '<label class="check"><input type="checkbox" value="' + l.id + '"' + (!cur.length || cur.indexOf(l.id) >= 0 ? ' checked' : '') + '> ' + esc(l.name) + '</label>').join('') +
    '</div><div class="row"><button class="btn" data-x="1">Cancel</button><button class="btn primary" data-ok="1">Save</button></div>');
  d.onclick = async ev => {
    if (ev.target.closest('[data-x]')) d.close();
    if (ev.target.closest('[data-ok]')) {
      const v = $$('input:checked', d).map(i => i.value).join(',');
      if (!v) return;
      const r = await A('a_setlevels', { roll: s.roll, levels: v });
      if (r.ok) { d.close(); loadStudents(); } else toast(r.error);
    }
  };
}

/* =========================================================
   Results
   ========================================================= */
let RF = { lv: '', sub: '', ch: '', q: '' };
function rfExamOk(e) {
  if (RF.lv && e.level !== RF.lv) return false;
  if (RF.sub && e.subject !== RF.sub) return false;
  if (RF.ch && (e.chapters || []).indexOf(RF.ch) < 0) return false;
  return true;
}
function rfOptions() {
  const lvs = INDEX.levels.filter(l => !RF.lv || l.id === RF.lv);
  const subs = [], seen = {};
  lvs.forEach(l => l.subjects.forEach(s => { if (!seen[s.id]) { seen[s.id] = 1; subs.push(s); } }));
  const chs = [];
  lvs.forEach(l => l.subjects.filter(s => !RF.sub || s.id === RF.sub).forEach(s => s.chapters.forEach(c => chs.push(c))));
  return { lvs: lvs, subs: subs, chs: chs };
}
async function pageResults() {
  page('Results', '<div class="toolbar"><select class="input" id="mode"><option value="exam">By exam</option><option value="student">By student</option></select><select class="input" id="pick" style="min-width:260px"></select></div>' +
    '<div class="toolbar" id="rf" style="margin-top:6px"><select class="input" id="fl"></select><select class="input" id="fs"></select><select class="input" id="fc" style="max-width:260px"></select><input class="input" id="fq" placeholder="Search…" style="min-width:140px;flex:1"></div><div id="rb"><p class="empty">Loading...</p></div>', '#/results');
  try { await Promise.all([loadExams(), loadStudentsData()]); } catch (e) { $('#rb').innerHTML = '<p class="empty">No internet connection.</p>'; return; }
  const sel = resultsSel || { mode: 'exam', id: (EXAMS.slice().sort((a, b) => b.from - a.from)[0] || {}).id };
  if (resultsSel) RF = { lv: '', sub: '', ch: '', q: '' };
  resultsSel = null;
  const drawFilters = () => {
    const o = rfOptions();
    if (RF.sub && !o.subs.some(s => s.id === RF.sub)) RF.sub = '';
    const o2 = rfOptions();
    if (RF.ch && !o2.chs.some(c => c.path === RF.ch)) RF.ch = '';
    const opt = (v, t, cur) => '<option value="' + esc(v) + '"' + (v === cur ? ' selected' : '') + '>' + esc(t) + '</option>';
    $('#fl').innerHTML = opt('', 'All levels', RF.lv) + INDEX.levels.map(l => opt(l.id, lvLabel(l.id), RF.lv)).join('');
    $('#fs').innerHTML = opt('', 'All subjects', RF.sub) + o2.subs.map(s => opt(s.id, subjName(s.id), RF.sub)).join('');
    $('#fc').innerHTML = opt('', 'All chapters', RF.ch) + o2.chs.map(c => opt(c.path, c.name, RF.ch)).join('');
    $('#fq').value = RF.q;
  };
  const fillPick = mode => {
    const q = RF.q.trim().toLowerCase();
    if (mode === 'exam') {
      const list = EXAMS.slice().sort((a, b) => b.from - a.from).filter(e => rfExamOk(e) && (!q || e.title.toLowerCase().indexOf(q) >= 0));
      $('#pick').innerHTML = list.map(e => '<option value="' + e.id + '">' + esc(e.title) + ' — ' + fmtDT(e.from) + '</option>').join('') || '<option value="">No exams match</option>';
    } else {
      const list = STUDENTS.filter(s => !q || s.roll.toLowerCase().indexOf(q) >= 0 || s.name.toLowerCase().indexOf(q) >= 0);
      $('#pick').innerHTML = list.map(s => '<option value="' + esc(s.roll) + '">' + esc(s.roll) + ' — ' + esc(s.name) + '</option>').join('') || '<option value="">No students match</option>';
    }
  };
  drawFilters();
  $('#mode').value = sel.mode; fillPick(sel.mode);
  const want = sel.mode === 'exam' ? (sel.id || '') : (sel.roll || '');
  if ($$('#pick option').some(o => o.value === want)) $('#pick').value = want;
  const goR = () => ($('#mode').value === 'exam' ? examResults($('#pick').value) : studentResults($('#pick').value));
  const refill = () => { fillPick($('#mode').value); goR(); };
  $('#mode').onchange = refill;
  $('#pick').onchange = goR;
  $('#fl').onchange = () => { RF.lv = $('#fl').value; RF.sub = ''; RF.ch = ''; drawFilters(); refill(); };
  $('#fs').onchange = () => { RF.sub = $('#fs').value; RF.ch = ''; drawFilters(); refill(); };
  $('#fc').onchange = () => { RF.ch = $('#fc').value; refill(); };
  let tm = null;
  $('#fq').oninput = () => { RF.q = $('#fq').value; clearTimeout(tm); tm = setTimeout(refill, 250); };
  goR();
}
async function examResults(id) {
  const host = $('#rb');
  const e = EXAMS.find(x => x.id === id);
  if (!e) { host.innerHTML = '<p class="empty">No exam to show. Change the filters above.</p>'; return; }
  host.innerHTML = '<p class="empty">Loading...</p>';
  let r;
  try { r = await A('a_results', { exam: id }); } catch (err) { host.innerHTML = '<p class="empty">No internet connection.</p>'; return; }
  if (!r.ok) { host.innerHTML = '<p class="empty">' + esc(r.error) + '</p>'; return; }
  const done = r.results.filter(x => x.status === 'submitted').sort((a, b) => b.marks - a.marks || (a.submittedAt - a.startedAt) - (b.submittedAt - b.startedAt));
  const open = r.results.filter(x => x.status !== 'submitted');
  const have = new Set(r.results.map(x => x.roll));
  const eligible = STUDENTS.filter(s => s.active && (!levelsOf(s).length || levelsOf(s).indexOf(e.level) >= 0));
  const absent = eligible.filter(s => !have.has(s.roll));
  const avg = done.length ? Math.round(done.reduce((n, x) => n + pctOf(x.marks, x.full), 0) / done.length) : 0;
  let html = '<div class="summary"><div><b class="num">' + done.length + '</b><span class="small muted">Submitted</span></div><div><b class="num">' + open.length + '</b><span class="small muted">Started, not submitted</span></div><div><b class="num">' + absent.length + '</b><span class="small muted">Did not take</span></div><div><b class="num">' + avg + '%</b><span class="small muted">Average score</span></div></div>' +
    '<p class="small muted">' + settingsText(e) + '</p>';
  if (done.length) {
    let rank = 0, prev = null;
    html += '<h3 style="margin:18px 0 8px">Merit list</h3><div class="table-wrap"><table><thead><tr><th>#</th><th>Roll</th><th>Name</th><th>Marks</th><th>%</th><th>Correct</th><th>Incorrect</th><th>Skip</th><th>Time taken</th><th></th></tr></thead><tbody>' + done.map((x, i) => {
      if (prev === null || x.marks !== prev) rank = i + 1; prev = x.marks;
      return '<tr><td class="num">' + rank + '</td><td class="num">' + esc(x.roll) + '</td><td>' + esc(x.name) + (x.submittedAt > x.deadline + 120000 ? ' <span class="tag soon">late submit</span>' : '') + '</td><td class="num"><b>' + fmtMarks(x.marks) + '/' + fmtMarks(x.full) + '</b></td><td class="num">' + pctOf(x.marks, x.full) + '%</td><td class="num">' + x.correct + '</td><td class="num">' + x.wrong + '</td><td class="num">' + x.skipped + '</td><td class="num">' + Math.max(1, Math.round((x.submittedAt - x.startedAt) / 60000)) + ' min</td><td class="actions"><button class="btn sm" data-a="rv" data-r="' + esc(x.roll) + '">Review</button><button class="btn sm" data-a="ro" data-r="' + esc(x.roll) + '">Reopen</button></td></tr>';
    }).join('') + '</tbody></table></div>';
  }
  if (open.length) {
    html += '<h3 style="margin:18px 0 8px">Started but not submitted</h3><div class="table-wrap"><table><tbody>' + open.map(x => '<tr><td class="num">' + esc(x.roll) + '</td><td>' + esc(x.name) + '</td><td class="small">Started ' + fmtDT(x.startedAt) + '</td><td class="actions"><button class="btn sm" data-a="ro" data-r="' + esc(x.roll) + '">Reopen</button></td></tr>').join('') + '</tbody></table></div>' +
      '<p class="small muted" style="margin-top:6px">If the internet was down, the result is sent automatically once the student\'s phone is online. If it stays here for long, tap "Reopen".</p>';
  }
  if (absent.length) html += '<h3 style="margin:18px 0 8px">Did not take (' + absent.length + ')</h3><p class="small">' + absent.map(s => esc(s.name) + ' (' + esc(s.roll) + ')').join(' · ') + '</p>';
  html += '<h3 style="margin:22px 0 8px">Questions most students got wrong</h3><div id="qa"><p class="muted small">Calculating...</p></div>';
  host.innerHTML = html;
  host.onclick = ev => {
    const b = ev.target.closest('button[data-a]');
    if (!b) return;
    const x = r.results.find(y => y.roll === b.dataset.r);
    if (b.dataset.a === 'rv') reviewDialog(e, x); else reopenDialog(e, x);
  };
  questionStats(e, done);
}
async function questionStats(e, done) {
  const host = $('#qa');
  if (!done.length) { host.innerHTML = '<p class="muted small">Nobody has submitted yet.</p>'; return; }
  let items;
  try { items = await resolveQuestions(e.chapters, e.qids); } catch (err) { host.innerHTML = '<p class="muted small">Could not load the questions.</p>'; return; }
  const rows = items.map((it, i) => {
    let w = 0, s = 0;
    done.forEach(x => { const a = x.answers[it.key]; if (a == null) s++; else if (it.q && a !== it.q.a) w++; });
    return { i: i, it: it, w: w, s: s };
  }).sort((a, b) => b.w - a.w || b.s - a.s);
  const n = done.length;
  const draw = all => {
    host.innerHTML = '<div class="table-wrap"><table><thead><tr><th>Question</th><th style="width:34%">Wrong</th><th>Skipped</th></tr></thead><tbody>' + (all ? rows : rows.slice(0, 10)).map(r =>
      '<tr><td><span class="small muted">' + esc(chName(e.chapters[r.it.ci]).split(':')[0]) + ' · Q' + r.it.n + '</span><div class="small clip">' + (r.it.q ? r.it.q.q : 'Question missing') + '</div></td>' +
      '<td><div class="bar-row"><div class="lab small"><b class="num">' + Math.round((r.w / n) * 100) + '%</b><span class="muted">' + r.w + ' students</span></div><div class="bar"><i style="width:' + (r.w / n) * 100 + '%"></i></div></div></td><td class="num">' + r.s + '</td></tr>').join('') + '</tbody></table></div>' +
      (rows.length > 10 ? '<p style="margin-top:8px"><button class="btn sm" id="more">' + (all ? 'Show less' : 'Show all (' + rows.length + ')') + '</button></p>' : '');
    const m = $('#more'); if (m) m.onclick = () => draw(!all);
  };
  draw(false);
}
async function reviewDialog(e, x) {
  const d = dialog('<h3>' + esc(x.name) + ' (roll ' + esc(x.roll) + ')</h3><p class="muted small">' + esc(e.title) + '</p><div id="rv" style="margin-top:6px"><p class="empty">Loading...</p></div><div class="row"><button class="btn" data-x="1">Close</button></div>');
  d.style.maxWidth = 'min(94vw, 700px)'; d.style.maxHeight = '90vh'; d.style.overflow = 'auto';
  d.onclick = ev => { if (ev.target.closest('[data-x]')) d.close(); };
  try {
    const items = await resolveQuestions(e.chapters, e.qids);
    renderReview($('#rv', d), { chapters: [], items: items, answers: x.answers });
  } catch (err) { $('#rv', d).innerHTML = '<p class="empty">Could not load the questions.</p>'; }
}
function reopenDialog(e, x) {
  const d = dialog('<h3>Reopen for this student?</h3><p>' + esc(x.name) + ' (roll ' + esc(x.roll) + ') — ' + esc(e.title) + '</p><p class="small muted" style="margin:6px 0 10px">The earlier attempt is deleted and the student can take the exam again. If the entry time is over, give extra time below.</p>' +
    '<label class="field"><span>Extra entry time for this student (minutes)</span><input class="input num" id="ex" type="number" min="0" value="30"></label>' +
    '<div class="row"><button class="btn" data-x="1">Cancel</button><button class="btn primary" data-ok="1">Reopen</button></div>');
  d.onclick = async ev => {
    if (ev.target.closest('[data-x]')) d.close();
    if (ev.target.closest('[data-ok]')) {
      const r = await A('a_reopen', { exam: e.id, roll: x.roll, extra: $('#ex', d).value || 0 });
      d.close();
      if (r.ok) { toast('The student can take the exam again.'); examResults(e.id); } else toast(r.error);
    }
  };
}
async function studentResults(roll) {
  const host = $('#rb');
  const s = STUDENTS.find(x => x.roll === roll);
  if (!s) { host.innerHTML = '<p class="empty">Pick a student.</p>'; return; }
  host.innerHTML = '<p class="empty">Loading...</p>';
  let r;
  try { r = await A('a_results', { roll: roll }); } catch (err) { host.innerHTML = '<p class="empty">No internet connection.</p>'; return; }
  if (!r.ok) { host.innerHTML = '<p class="empty">' + esc(r.error) + '</p>'; return; }
  const ex = {}; r.exams.forEach(e => { ex[e.id] = e; });
  const all = r.results.filter(x => x.status === 'submitted' && ex[x.examId]).sort((a, b) => b.submittedAt - a.submittedAt);
  const rows = all.filter(x => rfExamOk(ex[x.examId]));
  if (!all.length) { host.innerHTML = '<p class="empty">' + esc(s.name) + ' has not taken any exam yet.</p>'; return; }
  if (!rows.length) { host.innerHTML = '<p class="empty">' + esc(s.name) + ' has no exam for this level / subject / chapter.</p>'; return; }
  const draw = () => {
    const rs = rows;
    const pcts = rs.map(x => pctOf(x.marks, x.full));
    host.innerHTML = '<div class="summary"><div><b class="num">' + rs.length + '</b><span class="small muted">Exams</span></div><div><b class="num">' + Math.round(pcts.reduce((a, b) => a + b, 0) / (pcts.length || 1)) + '%</b><span class="small muted">Average</span></div><div><b class="num">' + Math.max.apply(null, pcts) + '%</b><span class="small muted">Best</span></div></div>' +
      '<div class="table-wrap" style="margin-top:12px"><table><thead><tr><th>Exam</th><th>Date</th><th>Marks</th><th>Correct</th><th>Incorrect</th><th>Skip</th><th></th></tr></thead><tbody>' + rs.map(x => '<tr><td>' + esc(ex[x.examId].title) + '<div class="small muted">' + esc(subjName(ex[x.examId].subject)) + '</div></td><td class="small">' + fmtDate(x.submittedAt) + '</td><td class="num"><b>' + fmtMarks(x.marks) + '/' + fmtMarks(x.full) + '</b> (' + pctOf(x.marks, x.full) + '%)</td><td class="num">' + x.correct + '</td><td class="num">' + x.wrong + '</td><td class="num">' + x.skipped + '</td><td class="actions"><button class="btn sm" data-rv="' + x.examId + '">Review</button></td></tr>').join('') + '</tbody></table></div>';
  };
  draw();
  host.onclick = ev => {
    const b = ev.target.closest('[data-rv]');
    if (b) { const x = rows.find(y => y.examId === b.dataset.rv); reviewDialog(ex[x.examId], { name: s.name, roll: s.roll, answers: x.answers }); }
  };
}

/* =========================================================
   Send notice
   ========================================================= */
async function pageNotice() {
  page('Send Notice', '<div class="card-form"><h3 style="margin-bottom:10px">New notice</h3><form id="nf"><label class="field"><span>Title</span><input class="input" id="nt" maxlength="150" required></label>' +
    '<label class="field"><span>Message</span><textarea class="input" id="nm" maxlength="3000" required></textarea></label>' +
    '<div class="field"><span>Send to</span><div class="opt2"><label><input type="radio" name="to" value="all" checked> All students</label><label><input type="radio" name="to" value="sel"> Selected students</label></div></div>' +
    '<div id="selbox" hidden><input class="input" id="ss" placeholder="Search name or roll" style="margin-bottom:6px"><div class="checklist" id="cl"></div><p class="small muted" id="sc" style="margin-top:4px"></p></div>' +
    '<p class="msg" id="nmsg" role="alert"></p><button class="pill sm" type="submit">Send Notice</button></form></div><h3 style="margin:18px 0 8px">Sent notices</h3><div id="nl"><p class="empty">Loading...</p></div>', '#/notice');
  try { await loadStudentsData(); } catch (e) { /* list will be empty */ }
  const drawCl = () => {
    const q = $('#ss').value.trim().toLowerCase(), keep = new Set($$('#cl input:checked').map(i => i.value));
    $('#cl').innerHTML = STUDENTS.filter(s => !q || s.roll.toLowerCase().indexOf(q) >= 0 || s.name.toLowerCase().indexOf(q) >= 0).map(s => '<label><input type="checkbox" value="' + esc(s.roll) + '"' + (keep.has(s.roll) || pickedRolls.has(s.roll) ? ' checked' : '') + '><span>' + esc(s.roll) + ' — ' + esc(s.name) + '</span></label>').join('') || '<p class="muted small">No students.</p>';
    cnt();
  };
  const pickedRolls = new Set();
  const cnt = () => { $$('#cl input').forEach(i => { if (i.checked) pickedRolls.add(i.value); else pickedRolls.delete(i.value); }); $('#sc').textContent = pickedRolls.size + ' selected'; };
  $('#cl').onchange = cnt;
  $('#ss').oninput = () => { cnt(); drawCl(); };
  $$('input[name=to]').forEach(r => { r.onchange = () => { $('#selbox').hidden = $('input[name=to]:checked').value !== 'sel'; if (!$('#selbox').hidden) drawCl(); }; });
  $('#nf').onsubmit = async ev => {
    ev.preventDefault();
    const m = $('#nmsg'); m.className = 'msg';
    const sel = $('input[name=to]:checked').value === 'sel';
    if (sel && !pickedRolls.size) { m.textContent = 'Pick at least one student.'; return; }
    const r = await A('a_notice_send', { title: $('#nt').value.trim(), message: $('#nm').value.trim(), to: sel ? Array.from(pickedRolls).join(',') : 'all' });
    if (!r.ok) { m.textContent = r.error; return; }
    toast('Notice sent.'); $('#nf').reset(); pickedRolls.clear(); $('#selbox').hidden = true; loadNotices();
  };
  loadNotices();
}
async function loadNotices() {
  let r;
  try { r = await A('a_notice_list'); } catch (e) { $('#nl').innerHTML = '<p class="empty">No internet connection.</p>'; return; }
  if (!r.ok) { $('#nl').innerHTML = '<p class="empty">' + esc(r.error) + '</p>'; return; }
  const nm = {}; STUDENTS.forEach(s => { nm[s.roll] = s.name; });
  $('#nl').innerHTML = r.notices.length ? r.notices.map(n => {
    const to = n.to === 'all' ? 'All students' : n.to.split(',').map(x => nm[x] ? nm[x] + ' (' + x + ')' : x).join(', ');
    return '<div class="notice"><div class="row1" style="display:flex;justify-content:space-between;gap:10px"><h3>' + esc(n.title) + '</h3><button class="btn sm danger" data-del="' + esc(n.id) + '">Delete</button></div><div class="when">' + fmtDT(n.at) + ' · To: ' + esc(to) + (ME.role === 'master' && n.by ? ' · By: ' + esc(n.by) : '') + '</div><p>' + esc(n.message) + '</p></div>';
  }).join('') : '<p class="empty">No notices sent yet.</p>';
  $('#nl').onclick = async ev => {
    const b = ev.target.closest('[data-del]'); if (!b) return;
    if (!(await confirmBox('Delete this notice?', '<p class="muted">Students will no longer see it.</p>', 'Delete', 'Cancel'))) return;
    const d = await A('a_notice_del', { id: b.dataset.del }); if (d.ok) { toast('Deleted.'); loadNotices(); } else toast(d.error);
  };
}

/* =========================================================
   Teachers (master only)
   ========================================================= */
let TEACHERS = [];
async function pageTeachers() {
  page('Teachers', '<div class="card-form"><h3 style="margin-bottom:6px">Add a teacher</h3><p class="small muted" style="margin-bottom:10px">The teacher logs in on this same page with the password below and can only use the levels you pick.</p><form id="tf"><div class="grid2">' +
    '<label class="field"><span>Name</span><input class="input" id="tn" required></label><label class="field"><span>Password (leave empty to make one)</span><input class="input" id="tp" autocomplete="off"></label></div>' +
    '<div class="field"><span>Levels this teacher can use</span><div id="tl" style="display:flex;gap:16px;flex-wrap:wrap">' + INDEX.levels.map(l => '<label class="check"><input type="checkbox" value="' + l.id + '"> ' + esc(l.name) + '</label>').join('') + '</div></div>' +
    '<p class="msg" id="tm" role="alert"></p><button class="btn primary" type="submit">Add teacher</button></form></div><h3 style="margin:18px 0 8px">Teachers</h3><div id="tlist"><p class="empty">Loading...</p></div>', '#/teachers');
  $('#tf').onsubmit = async e => {
    e.preventDefault();
    const lv = $$('#tl input:checked').map(i => i.value).join(',');
    if (!lv) { $('#tm').textContent = 'Pick at least one level.'; return; }
    const r = await A('a_addteacher', { name: $('#tn').value.trim(), pw: $('#tp').value.trim(), levels: lv });
    if (!r.ok) { $('#tm').textContent = r.error; return; }
    $('#tm').textContent = ''; $('#tf').reset(); teacherCode(r.name, r.password); loadTeachers();
  };
  loadTeachers();
}
function teacherCode(name, pw) {
  const d = dialog('<h3>Teacher password</h3><p class="small muted">Give this to ' + esc(name) + '. It works on this same teacher login page.</p><p style="font-size:1.6rem;margin:12px 0" class="code"><b>' + esc(pw) + '</b></p><div class="row"><button class="btn" data-c="1">Copy</button><button class="btn primary" data-x="1">OK</button></div>');
  d.onclick = async ev => {
    if (ev.target.closest('[data-x]')) d.close();
    if (ev.target.closest('[data-c]')) { try { await navigator.clipboard.writeText(pw); toast('Copied.'); } catch (x) { toast('Could not copy.'); } }
  };
}
async function loadTeachers() {
  let r;
  try { r = await A('a_teachers'); } catch (e) { $('#tlist').innerHTML = '<p class="empty">No internet connection.</p>'; return; }
  if (!r.ok) { $('#tlist').innerHTML = '<p class="empty">' + esc(r.error) + '</p>'; return; }
  TEACHERS = r.teachers;
  const host = $('#tlist');
  if (!TEACHERS.length) { host.innerHTML = '<p class="empty">No other teachers yet. You (main admin) can use every level.</p>'; return; }
  host.innerHTML = '<div class="table-wrap"><table><thead><tr><th>Name</th><th>Levels</th><th>Password</th><th></th></tr></thead><tbody>' + TEACHERS.map(t =>
    '<tr><td>' + esc(t.name) + (t.active ? '' : ' <span class="tag bad">blocked</span>') + '</td><td class="small">' + esc(levelText(t)) + '</td>' +
    '<td><span class="code" data-code="' + esc(t.password) + '">••••••</span> <button class="btn sm" data-a="show" data-p="' + esc(t.password) + '">Show</button></td><td class="actions">' +
    '<button class="btn sm" data-a="pw" data-p="' + esc(t.password) + '">New password</button><button class="btn sm" data-a="lv" data-p="' + esc(t.password) + '">Levels</button>' +
    '<button class="btn sm" data-a="act" data-p="' + esc(t.password) + '">' + (t.active ? 'Block' : 'Unblock') + '</button><button class="btn sm danger" data-a="del" data-p="' + esc(t.password) + '">Delete</button></td></tr>').join('') + '</tbody></table></div>';
  host.onclick = async ev => {
    const b = ev.target.closest('button[data-a]'); if (!b) return;
    const t = TEACHERS.find(x => x.password === b.dataset.p), a = b.dataset.a;
    if (a === 'show') { const c = b.previousElementSibling; c.textContent = c.textContent.indexOf('•') === 0 ? c.dataset.code : '••••••'; return; }
    if (a === 'pw') {
      if (!(await confirmBox('Make a new password?', '<p>' + esc(t.name) + ' will no longer be able to use the old password.</p>', 'Make new', 'Cancel'))) return;
      const r2 = await A('a_teacherpw', { pw0: t.password }); if (r2.ok) { teacherCode(t.name, r2.password); loadTeachers(); } else toast(r2.error);
    } else if (a === 'lv') {
      const cur = levelsOf(t);
      const d = dialog('<h3>Levels for ' + esc(t.name) + '</h3><div style="display:grid;gap:4px;margin-top:8px">' + INDEX.levels.map(l => '<label class="check"><input type="checkbox" value="' + l.id + '"' + (cur.indexOf(l.id) >= 0 ? ' checked' : '') + '> ' + esc(l.name) + '</label>').join('') +
        '</div><div class="row"><button class="btn" data-x="1">Cancel</button><button class="btn primary" data-ok="1">Save</button></div>');
      d.onclick = async e2 => {
        if (e2.target.closest('[data-x]')) d.close();
        if (e2.target.closest('[data-ok]')) {
          const v = $$('input:checked', d).map(i => i.value).join(','); if (!v) return;
          const r2 = await A('a_teacherlevels', { pw0: t.password, levels: v }); if (r2.ok) { d.close(); loadTeachers(); } else toast(r2.error);
        }
      };
    } else if (a === 'act') { const r2 = await A('a_teacheractive', { pw0: t.password, active: t.active ? 'no' : 'yes' }); if (r2.ok) loadTeachers(); }
    else if (a === 'del') {
      if (!(await confirmBox('Delete this teacher?', '<p>' + esc(t.name) + ' will not be able to log in. Exams and students they made stay.</p>', 'Delete', 'Cancel'))) return;
      const r2 = await A('a_delteacher', { pw0: t.password }); if (r2.ok) { toast('Deleted.'); loadTeachers(); } else toast(r2.error);
    }
  };
}

/* ---------- folder-style navigation (Level > Subject > Chapter), shared by Notes and Exams ---------- */
const NAVN = { notes: [], exams: [] };
const natA = (a, b) => String(a).localeCompare(String(b), 'bn', { numeric: true });
const lvLabel = x => (INDEX.levels.find(l => l.id === x) || { name: String(x).toUpperCase() }).name;
function folderHtml(kind, items, keyFns, labels, extraFn, path, empty) {
  /* returns { html, leaf } : leaf = items of the open folder (or null while still choosing a folder) */
  const crumbs = () => '<div class="ncrumb">' + (path.length > (path.auto || 0) ? '<button class="btn sm" data-nav="up">&larr; Back</button>' : '') +
    '<span>' + (path.length ? path.map((k, i) => esc(labels(i, k))).join(' &rsaquo; ') : 'All folders') + '</span></div>';
  let cur = items;
  for (let i = 0; i < path.length; i++) cur = cur.filter(x => keyFns[i](x) === path[i]);
  if (path.length >= keyFns.length) return { html: crumbs(), leaf: cur };
  const d = path.length, groups = {};
  cur.forEach(x => { const k = keyFns[d](x); (groups[k] = groups[k] || []).push(x); });
  const keys = Object.keys(groups).sort(natA);
  if (keys.length === 1 && (d === 0 || keys[0] === '_')) { path.push(keys[0]); if (d === 0) path.auto = 1; return folderHtml(kind, items, keyFns, labels, extraFn, path, empty); }
  if (!keys.length) return { html: crumbs() + '<p class="empty">' + empty + '</p>', leaf: null };
  return { html: crumbs() + '<div class="ngrid">' + keys.map(k => '<button class="ncard" data-nav="' + esc(k) + '"><b>' + esc(labels(d, k)) + '</b><span class="small muted">' + groups[k].length + (groups[k].length === 1 ? ' item' : ' items') + (extraFn ? extraFn(groups[k]) : '') + '</span></button>').join('') + '</div>', leaf: null };
}
function wireNav(kind, redraw) {
  $$('[data-nav]').forEach(b => {
    b.onclick = () => { if (b.dataset.nav === 'up') NAVN[kind].pop(); else NAVN[kind].push(b.dataset.nav); redraw(); };
  });
}

/* =========================================================
   Class notes (PDF files kept in a Drive folder)
   ========================================================= */
let NOTES = [], NOTE_SEL = new Set();
const lvName = id => { const l = INDEX.levels.find(x => x.id === id); return l ? l.name : id; };
function subjNames(level) {
  const l = INDEX.levels.find(x => x.id === level), out = [];
  (l ? l.subjects : []).forEach(s => out.push(s.name));
  NOTES.forEach(n => { if (n.level === level && n.subject && out.indexOf(n.subject) < 0) out.push(n.subject); });
  return out;
}
function chapNames(level, subj) {
  const l = INDEX.levels.find(x => x.id === level), s = l && l.subjects.find(x => x.name === subj), out = [];
  (s ? s.chapters : []).forEach(c => out.push(c.name));
  NOTES.forEach(n => { if (n.level === level && n.subject === subj && n.chapter && out.indexOf(n.chapter) < 0) out.push(n.chapter); });
  return out;
}
const dl = (id, arr) => '<datalist id="' + id + '">' + arr.map(x => '<option value="' + esc(x) + '"></option>').join('') + '</datalist>';
/* subject / chapter are free text with suggestions: write a new name any time */
function bindSubj(root, lvSel, sSel, cSel, dS, dC) {
  const L = () => $(lvSel, root).value;
  const upS = () => { $('#' + dS, root).innerHTML = subjNames(L()).map(x => '<option value="' + esc(x) + '"></option>').join(''); };
  const upC = () => { $('#' + dC, root).innerHTML = chapNames(L(), $(sSel, root).value.trim()).map(x => '<option value="' + esc(x) + '"></option>').join(''); };
  $(lvSel, root).onchange = () => { upS(); upC(); };
  $(sSel, root).oninput = upC; $(sSel, root).onchange = upC;
}
async function pageNotes() {
  const lv0 = INDEX.levels[0].id;
  page('Notes', '<div class="card-form"><h3 style="margin-bottom:6px">Add PDF notes from Google Drive</h3>' +
    '<p class="small muted" style="margin-bottom:10px">Put all your PDFs in one Drive folder, paste the folder link here and press Import. New PDFs added to the folder later are picked up the same way. Imported notes stay <b>closed</b> until you open them for students.</p>' +
    '<label class="field"><span>Drive folder link</span><input class="input" id="nfold" placeholder="https://drive.google.com/drive/folders/..." autocomplete="off"></label>' +
    '<div class="grid2"><label class="field"><span>Level</span><select class="input" id="nlv">' + INDEX.levels.map(l => '<option value="' + l.id + '">' + esc(l.name) + '</option>').join('') + '</select></label>' +
    '<label class="field"><span>Subject (pick or type a new one)</span><input class="input" id="nsb" list="dsb" autocomplete="off" placeholder="e.g. পদার্থবিজ্ঞান"></label></div>' +
    '<label class="field"><span>Chapter (pick or type a new one — you can also fill this later)</span><input class="input" id="nch" list="dch" autocomplete="off" placeholder="e.g. অধ্যায় ০৩: বল"></label>' + dl('dsb', subjNames(lv0)) + dl('dch', []) +
    '<p class="msg" id="nmsg2" role="alert"></p><button class="pill sm" id="nimp">Import PDFs</button></div>' +
    '<h3 style="margin:18px 0 8px">Notes</h3><input class="input" id="nsq" type="search" placeholder="Search notes" style="margin-bottom:10px"><div id="nbar"></div><div id="nlist"><p class="empty">Loading...</p></div>', '#/notes');
  bindSubj(document, '#nlv', '#nsb', '#nch', 'dsb', 'dch');
  $('#nimp').onclick = async () => {
    const b = $('#nimp'); b.disabled = true; $('#nmsg2').textContent = 'Importing... this can take a few seconds.';
    let r; try { r = await A('a_note_sync', { folder: $('#nfold').value.trim(), level: $('#nlv').value, subject: $('#nsb').value.trim(), chapter: $('#nch').value.trim() }); } catch (e) { r = { ok: false, error: 'No internet connection.' }; }
    b.disabled = false;
    if (!r.ok) { $('#nmsg2').textContent = r.error; return; }
    $('#nmsg2').textContent = ''; toast(r.added ? r.added + ' new PDF' + (r.added > 1 ? 's' : '') + ' added (closed).' : 'No new PDFs in the folder (' + r.total + ' found).');
    loadNotes();
  };
  $('#nsq').oninput = drawNotes;
  loadNotes(true);
}
async function loadNotes(first) {
  let r; try { r = await A('a_note_list'); } catch (e) { $('#nlist').innerHTML = '<p class="empty">No internet connection.</p>'; return; }
  if (!r.ok) { $('#nlist').innerHTML = '<p class="empty">' + esc(r.error) + '</p>'; return; }
  NOTES = r.notes; if (first && r.folder && !$('#nfold').value) $('#nfold').placeholder = 'Saved folder will be used if left empty';
  NOTE_SEL = new Set(Array.from(NOTE_SEL).filter(id => NOTES.some(n => n.id === id)));
  drawNotes();
}
function drawNotes() {
  const host = $('#nlist');
  if (!host) return;
  if (!NOTES.length) { $('#nbar').innerHTML = ''; host.innerHTML = '<p class="empty">No notes yet. Import PDFs from your Drive folder above.</p>'; return; }
  const q = (($('#nsq') || {}).value || '').trim().toLowerCase();
  let visible, head = '';
  if (q) {
    NAVN.notes = [];
    visible = NOTES.filter(n => (n.title + ' ' + n.subject + ' ' + n.chapter).toLowerCase().indexOf(q) >= 0);
  } else {
    const f = folderHtml('notes', NOTES, [n => n.level, n => n.subject || '_', n => n.chapter || '_'],
      (i, k) => i === 0 ? lvLabel(k) : (k === '_' ? (i === 1 ? 'General' : 'Other notes') : k),
      g => { const o = g.filter(n => n.open).length; return ' · ' + o + ' open'; }, NAVN.notes, 'No notes.');
    head = f.html; visible = f.leaf;
  }
  if (!visible) { $('#nbar').innerHTML = ''; host.innerHTML = head; wireNav('notes', drawNotes); return; }
  const k = NOTE_SEL.size, allSel = visible.length && visible.every(n => NOTE_SEL.has(n.id));
  $('#nbar').innerHTML = '';
  host.innerHTML = head + '<div class="row" style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:10px;align-items:center"><label class="check"><input type="checkbox" id="nall"' + (allSel ? ' checked' : '') + '> Select all here</label>' +
    '<span class="small muted">' + k + ' selected</span><button class="btn sm primary" data-b="open"' + (k ? '' : ' disabled') + '>Open for students</button><button class="btn sm" data-b="close"' + (k ? '' : ' disabled') + '>Close</button>' +
    '<button class="btn sm" data-b="edit"' + (k ? '' : ' disabled') + '>Edit details</button><button class="btn sm danger" data-b="del"' + (k ? '' : ' disabled') + '>Delete</button></div>' +
    (visible.length ? '<div class="table-wrap"><table><thead><tr><th></th><th>Note</th><th>Status</th><th></th></tr></thead><tbody>' + visible.map(n =>
    '<tr><td><input type="checkbox" data-s="' + esc(n.id) + '"' + (NOTE_SEL.has(n.id) ? ' checked' : '') + '></td><td><b>' + esc(n.title) + '</b><div class="small muted">' + esc(lvLabel(n.level)) + (n.subject ? ' · ' + esc(n.subject) : '') + (n.chapter ? ' · ' + esc(n.chapter) : '') + '</div></td>' +
    '<td><span class="tag ' + (n.open ? 'open' : 'soon') + '">' + (n.open ? 'Open' : 'Closed') + '</span>' + (n.download ? ' <span class="tag">Download</span>' : '') + '</td>' +
    '<td class="actions"><button class="btn sm" data-t="' + esc(n.id) + '">' + (n.open ? 'Close' : 'Open') + '</button><button class="btn sm" data-e="' + esc(n.id) + '">Edit</button></td></tr>').join('') + '</tbody></table></div>' : '<p class="empty">No notes found.</p>');
  wireNav('notes', drawNotes);
  const all = $('#nall'); if (all) all.onchange = e => { visible.forEach(n => { if (e.target.checked) NOTE_SEL.add(n.id); else NOTE_SEL.delete(n.id); }); drawNotes(); };
  $$('#nlist input[data-s]').forEach(c => { c.onchange = () => { if (c.checked) NOTE_SEL.add(c.dataset.s); else NOTE_SEL.delete(c.dataset.s); drawNotes(); }; });
  $$('#nlist button[data-t]').forEach(b => { b.onclick = async () => { const n = NOTES.find(x => x.id === b.dataset.t); await setNoteOpen([n.id], !n.open); }; });
  $$('#nlist button[data-e]').forEach(b => { b.onclick = () => noteDialog([b.dataset.e]); });
  $$('#nlist button[data-b]').forEach(b => {
    b.onclick = async () => {
      const ids = Array.from(NOTE_SEL), a = b.dataset.b;
      if (a === 'open') await setNoteOpen(ids, true);
      else if (a === 'close') await setNoteOpen(ids, false);
      else if (a === 'edit') noteDialog(ids);
      else if (a === 'del') {
        if (!(await confirmBox('Delete ' + ids.length + ' note' + (ids.length > 1 ? 's' : '') + '?', '<p class="muted">They are removed from the site. The PDF files stay in your Drive.</p>', 'Delete', 'Cancel'))) return;
        const r = await A('a_note_del', { ids: ids.join(',') }); if (r.ok) { NOTE_SEL.clear(); toast('Deleted.'); loadNotes(); } else toast(r.error);
      }
    };
  });
}
async function setNoteOpen(ids, open) {
  if (open && ids.length > 1 && !(await confirmBox('Open ' + ids.length + ' notes?', '<p class="muted">Students of the matching levels will see them now.</p>', 'Open', 'Cancel'))) return;
  const r = await A('a_note_open', { ids: ids.join(','), open: open ? '1' : '0' });
  if (r.ok) { toast(open ? 'Opened for students.' : 'Closed.'); loadNotes(); } else toast(r.error);
}
function noteDialog(ids) {
  const one = ids.length === 1 ? NOTES.find(n => n.id === ids[0]) : null;
  const lv = one ? one.level : (NOTES.find(n => n.id === ids[0]) || {}).level || INDEX.levels[0].id;
  const d = dialog('<h3>' + (one ? 'Edit note' : 'Edit ' + ids.length + ' notes') + '</h3>' +
    (one ? '<label class="field"><span>Title</span><input class="input" id="et" maxlength="150" value="' + esc(one.title) + '"></label>' : '<p class="small muted">Only the fields you change are applied to all selected notes.</p>') +
    '<label class="field"><span>Level</span><select class="input" id="el">' + (one ? '' : '<option value="">Don\'t change</option>') + INDEX.levels.map(l => '<option value="' + l.id + '"' + (one && l.id === lv ? ' selected' : '') + '>' + esc(l.name) + '</option>').join('') + '</select></label>' +
    '<label class="field"><span>Subject</span><input class="input" id="es" list="des" autocomplete="off" value="' + esc(one ? one.subject : '') + '"></label>' +
    '<label class="field"><span>Chapter</span><input class="input" id="ec" list="dec" autocomplete="off" value="' + esc(one ? one.chapter : '') + '"></label>' + dl('des', subjNames(one ? lv : '')) + dl('dec', chapNames(one ? lv : '', one ? one.subject : '')) +
    '<label class="field"><span>Download</span><select class="input" id="ed">' + (one ? '' : '<option value="">Don\'t change</option>') + '<option value="0"' + (one && !one.download ? ' selected' : '') + '>Not allowed (read on the site only)</option><option value="1"' + (one && one.download ? ' selected' : '') + '>Students can download</option></select></label>' +
    '<div class="row"><button class="btn" data-x="1">Cancel</button><button class="btn primary" data-ok="1">Save</button></div>');
  bindSubj(d, '#el', '#es', '#ec', 'des', 'dec');
  d.onclick = async ev => {
    if (ev.target.closest('[data-x]')) d.close();
    if (ev.target.closest('[data-ok]')) {
      const p = { ids: ids.join(','), level: $('#el', d).value, subject: $('#es', d).value.trim(), chapter: $('#ec', d).value.trim() };
      if (one) p.title = $('#et', d).value.trim();
      else { ['subject', 'chapter'].forEach(k => { if (!p[k]) delete p[k]; }); }
      if ($('#ed', d).value !== '') p.download = $('#ed', d).value;
      const r = await A('a_note_update', p); if (r.ok) { d.close(); toast('Saved.'); loadNotes(); } else toast(r.error);
    }
  };
}

/* ---------- start ---------- */
(async function init() {
  let pw = '';
  try { pw = sessionStorage.getItem(APW_KEY) || ''; } catch (e) { /* ok */ }
  if (pw) { const r = await enter(pw); if (r !== true) showLogin(r); } else showLogin();
})();
