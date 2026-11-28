'use strict';
/* ছাত্রদের অ্যাপ */
const root = $('#root');
const CRED_KEY = 'mcq.cred', PEND_KEY = 'mcq.pending';
let ME = null, INDEX = null, INFO = {}, SUBJ = {}, LEVEL = {};
let EXAMS = [], tab = 'exam', listTimer = null;
let exam = null; // চলমান পরীক্ষার অবস্থা

const store = {
  get(k, def) { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : def; } catch (e) { return def; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* ব্লক থাকলে চলবে */ } },
  del(k) { try { localStorage.removeItem(k); } catch (e) { /* কিছু না */ } }
};
const sessKey = (roll, id) => 'mcq.sess.' + roll + '.' + id;

/* ---------- প্রবেশ ---------- */
function showLogin(msg) {
  clearInterval(listTimer);
  root.innerHTML = '<div class="login"><div class="login-box"><div class="brand">' + esc(CFG.SITE_NAME) + '</div><h1>লগইন করুন</h1>' +
    '<p class="muted">রোল ও পাসওয়ার্ড দিয়ে ঢুকুন।</p>' +
    '<form id="lf" autocomplete="on"><label class="field"><span>রোল</span><input class="input" id="roll" inputmode="numeric" autocomplete="username" required></label>' +
    '<label class="field"><span>পাসওয়ার্ড</span><input class="input" id="pw" type="password" autocomplete="current-password" required></label>' +
    '<label class="check"><input type="checkbox" id="rem" checked> এই ফোনে মনে রাখো</label>' +
    '<p class="msg" id="lmsg" role="alert">' + esc(msg || '') + '</p>' +
    '<button class="btn primary block" id="lbtn" type="submit">ঢুকুন</button></form></div></div>';
  $('#lf').onsubmit = async e => {
    e.preventDefault();
    const roll = $('#roll').value.trim(), pw = $('#pw').value.trim();
    $('#lbtn').disabled = true; $('#lmsg').textContent = 'যাচাই হচ্ছে...';
    const ok = await login(roll, pw, $('#rem').checked);
    if (ok !== true) { $('#lbtn').disabled = false; $('#lmsg').textContent = ok; }
  };
}

async function login(roll, pw, remember) {
  let r;
  try { r = await api({ action: 'login', roll: roll, pw: pw }); } catch (e) { return 'ইন্টারনেট সংযোগ পরীক্ষা করে আবার চেষ্টা করুন।'; }
  if (!r.ok) return r.error || 'ঢোকা যায়নি।';
  ME = { roll: roll, pw: pw, name: r.name, levels: r.levels };
  if (remember) { store.set(CRED_KEY, { roll: roll, pw: pw }); store.set('mcq.me', ME); } else { store.del(CRED_KEY); store.del('mcq.me'); }
  try { INDEX = await bankIndex(); INFO = chapterInfo(INDEX); INDEX.levels.forEach(l => { LEVEL[l.id] = l.name; l.subjects.forEach(s => { SUBJ[s.id] = s.name; }); }); } catch (e) { /* তালিকা না এলে নাম কম দেখাবে */ }
  trySend();
  shell('exam');
  return true;
}

function logout() {
  store.del(CRED_KEY); store.del('mcq.me'); ME = null; showLogin();
}

/* ---------- কাঠামো ---------- */
const ICON = {
  exam: '<svg viewBox="0 0 24 24"><rect x="5" y="3" width="14" height="18" rx="2"/><path d="M9 8h6M9 12h6M9 16h3"/></svg>',
  results: '<svg viewBox="0 0 24 24"><path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/></svg>',
  profile: '<svg viewBox="0 0 24 24"><circle cx="12" cy="8" r="4"/><path d="M4 21c1-4 4-6 8-6s7 2 8 6"/></svg>'
};
function shell(t) {
  tab = t || tab;
  clearInterval(listTimer);
  root.innerHTML = '<div class="app"><header class="topbar"><span class="brand">' + esc(CFG.SITE_NAME) + '</span><span class="who"><span>' + esc(ME.name) +
    '</span><span class="avatar" aria-hidden="true">' + esc(Array.from(ME.name)[0] || '?') + '</span></span></header>' +
    '<nav class="nav" aria-label="মূল মেনু"><div class="nav-inner">' +
    [['exam', 'My Exam'], ['results', 'My Results'], ['profile', 'প্রোফাইল']].map(x => '<button data-t="' + x[0] + '"' + (x[0] === tab ? ' aria-current="page"' : '') + '>' + x[1] + '</button>').join('') +
    '</div></nav><main class="screen" id="screen"></main></div>';
  $$('.nav button').forEach(b => { b.onclick = () => shell(b.dataset.t); });
  window.scrollTo(0, 0);
  if (tab === 'exam') showExams(); else if (tab === 'results') showResults(); else showProfile();
}

/* ---------- My Exam ---------- */
function examState(e) {
  const now = nowMs();
  if (e.my && e.my.status === 'submitted') return 'done';
  if (e.my && e.my.status === 'started') return store.get(sessKey(ME.roll, e.id), null) ? 'resume' : 'lost';
  if (now < e.from) return 'soon';
  if (now < e.to || (e.grantUntil && now < e.grantUntil)) return 'open';
  return 'missed';
}
function subjLine(e) {
  const s = SUBJ[e.subject] || e.subject;
  return esc(s) + ' · ' + e.count + ' প্রশ্ন · ' + e.minutes + ' মিনিট';
}
function examRow(e, st) {
  let tag = '', when = '', act = '';
  if (st === 'open') {
    tag = '<span class="tag open">চলছে</span>';
    when = 'ঢোকা যাবে ' + fmtDT(Math.max(e.to, e.grantUntil || 0)) + ' পর্যন্ত। শুরুর পর ' + e.minutes + ' মিনিট সময় পাবেন।';
    act = '<button class="btn primary" data-start="' + e.id + '">শুরু করো</button>';
  } else if (st === 'resume') {
    tag = '<span class="tag open">চলছে</span>';
    when = 'আপনি এই পরীক্ষা শুরু করেছেন।';
    act = '<button class="btn primary" data-resume="' + e.id + '">চালিয়ে যাও</button>';
  } else if (st === 'lost') {
    tag = '<span class="tag bad">শুরু হয়েছে</span>';
    when = 'এই পরীক্ষা শুরু হয়ে গেছে, কিন্তু এই ফোনে আর চালু করা যাচ্ছে না। শিক্ষকের সাথে যোগাযোগ করুন।';
  } else if (st === 'soon') {
    tag = '<span class="tag soon">আসছে</span>';
    when = 'শুরু: ' + fmtDT(e.from) + ' (' + fmtLeft(e.from - nowMs()) + ' পরে)';
    act = '<button class="btn" disabled>এখনো শুরু হয়নি</button>';
  } else if (st === 'done') {
    tag = '<span class="tag done">দেওয়া হয়েছে</span>';
    when = 'স্কোর: <b class="num">' + e.my.correct + '/' + e.my.total + '</b>';
    act = '<button class="btn sm" data-review="' + e.id + '">ফলাফল দেখো</button>';
  } else {
    tag = '<span class="tag bad">মিস</span>';
    when = 'পরীক্ষার সময় শেষ হয়ে গেছে, দেওয়া হয়নি।';
  }
  return '<div class="item' + (st === 'open' || st === 'resume' ? '' : '') + '"><div class="top"><div><h3>' + esc(e.title) + '</h3><div class="meta">' + subjLine(e) + '</div></div>' + tag +
    '</div><div class="when">' + when + '</div>' + (act ? '<div class="act">' + act + '</div>' : '') + '</div>';
}

async function showExams() {
  const sc = $('#screen');
  sc.innerHTML = '<h2>My Exam</h2><p class="lead muted">আপনার জন্য নির্ধারিত পরীক্ষাগুলো।</p><div id="exl"><p class="empty">লোড হচ্ছে...</p></div>';
  await loadExams();
  clearInterval(listTimer);
  listTimer = setInterval(() => { if (tab === 'exam' && !exam) loadExams(); }, 20000);
}

async function loadExams() {
  const host = $('#exl');
  if (!host) return;
  const ck = 'mcq.exl.' + ME.roll;
  if (!EXAMS.length) { const c = store.get(ck, null); if (c) { EXAMS = c; paintExams(host); } }
  let r;
  try { r = await api({ action: 'exams', roll: ME.roll, pw: ME.pw }); } catch (e) { if (!EXAMS.length) host.innerHTML = '<p class="empty">ইন্টারনেট সংযোগ নেই। সংযোগ ফিরলে আবার চেষ্টা করুন।</p>'; return; }
  if (!r.ok) { host.innerHTML = '<p class="empty">' + esc(r.error) + '</p>'; return; }
  EXAMS = r.exams;
  store.set(ck, EXAMS);
  prefetchBank();
  // সময় পেরিয়ে যাওয়া অসমাপ্ত পরীক্ষা নিজে জমা করা
  for (const e of EXAMS) {
    if (e.my && e.my.status === 'started') {
      const s = store.get(sessKey(ME.roll, e.id), null);
      if (s && s.deadline <= nowMs()) await finishStored(s);
    }
  }
  paintExams(host);
}

function prefetchBank() {
  EXAMS.forEach(e => { const st = examState(e); if (st === 'open' || st === 'resume') (e.chapters || []).forEach(p => { try { chapterFile(p).catch(() => {}); } catch (x) { /* পরে চেষ্টা হবে */ } }); });
}

function paintExams(host) {
  const groups = { open: [], soon: [], past: [] };
  EXAMS.forEach(e => {
    const st = examState(e);
    if (st === 'open' || st === 'resume' || st === 'lost') groups.open.push([e, st]);
    else if (st === 'soon') groups.soon.push([e, st]);
    else groups.past.push([e, st]);
  });
  groups.open.sort((a, b) => a[0].to - b[0].to);
  groups.soon.sort((a, b) => a[0].from - b[0].from);
  groups.past.sort((a, b) => b[0].from - a[0].from);
  const sec = (title, arr) => arr.length ? '<h3 class="group-title">' + title + '</h3><div class="list">' + arr.map(x => examRow(x[0], x[1])).join('') + '</div>' : '';
  const html = sec('এখন চলছে', groups.open) + sec('আসছে', groups.soon) + sec('শেষ হয়েছে', groups.past);
  host.innerHTML = html || '<p class="empty">এখনো কোনো পরীক্ষা নেই।<br>নতুন পরীক্ষা এলে এখানে দেখা যাবে।</p>';
  host.onclick = ev => {
    const b = ev.target.closest('button[data-start],button[data-resume],button[data-review]');
    if (!b) return;
    if (b.dataset.start) startExam(b.dataset.start);
    else if (b.dataset.resume) resumeExam(b.dataset.resume);
    else openReview(b.dataset.review, 'exam');
  };
}

/* ---------- পরীক্ষা শুরু ---------- */
async function startExam(id) {
  const e = EXAMS.find(x => x.id === id);
  if (!e) return;
  const ok = await confirmBox('পরীক্ষা শুরু করবেন?', '<p><b>' + esc(e.title) + '</b></p><p class="muted">' + e.count + ' প্রশ্ন · ' + e.minutes +
    ' মিনিট। শুরু করলে সময় চলতে থাকবে এবং আবার শুরু করা যাবে না।</p>', 'শুরু করো', 'এখন না');
  if (!ok) return;
  toast('প্রশ্ন নামানো হচ্ছে...');
  try { await Promise.all(e.chapters.map(chapterFile)); } catch (err) { toast('প্রশ্ন নামানো যায়নি। ইন্টারনেট দেখে আবার চেষ্টা করুন।'); return; }
  let r;
  try { r = await api({ action: 'start', roll: ME.roll, pw: ME.pw, exam: id }); } catch (err) { toast('ইন্টারনেট সংযোগ নেই। আবার চেষ্টা করুন।'); return; }
  if (!r.ok) {
    if (r.code === 'started') { const s = store.get(sessKey(ME.roll, id), null); if (s && s.token === r.token) { resumeExam(id); return; } }
    toast(r.error || 'শুরু করা যায়নি।'); loadExams(); return;
  }
  const items = (await resolveQuestions(r.exam.chapters, r.exam.qids)).filter(x => x.q);
  const perm = {}; items.forEach(x => { perm[x.key] = shuffle([0, 1, 2, 3]); });
  const s = { roll: ME.roll, id: id, title: r.exam.title, token: r.token, deadline: r.deadline, chapters: r.exam.chapters, qids: r.exam.qids,
    order: shuffle(items.map(x => x.key)), perm: perm, answers: {} };
  store.set(sessKey(ME.roll, id), s);
  const tt = $('.toast'); if (tt) tt.hidden = true;
  runExam(s, items);
}

async function resumeExam(id) {
  const s = store.get(sessKey(ME.roll, id), null);
  if (!s) { toast('এই পরীক্ষা এখানে চালু করা যাচ্ছে না।'); return; }
  if (s.deadline <= nowMs()) { await finishStored(s); toast('সময় শেষ, উত্তর জমা হচ্ছে।'); loadExams(); return; }
  let items;
  try { items = (await resolveQuestions(s.chapters, s.qids)).filter(x => x.q); } catch (e) { toast('প্রশ্ন নামানো যায়নি। ইন্টারনেট দেখে আবার চেষ্টা করুন।'); return; }
  runExam(s, items);
}

/* ---------- পরীক্ষা চলছে ---------- */
function runExam(s, items) {
  clearInterval(listTimer);
  const byKey = {}; items.forEach(x => { byKey[x.key] = x; });
  const order = s.order.filter(k => byKey[k]);
  exam = { s: s, items: items, byKey: byKey, order: order, done: false, timer: null };
  root.innerHTML = '<div class="app"><div class="examtop"><div><div class="timer num" id="tm" role="timer">--:--</div><div class="small muted" id="pg"></div></div>' +
    '<button class="btn sm" id="sheetBtn">উত্তরপত্র</button></div><div class="progress"><i id="pgbar"></i></div><div class="screen" id="qs"></div></div>' +
    '<div class="examfoot"><div class="inner"><button class="btn primary" id="submitBtn">জমা দাও</button></div></div>';
  $('#qs').innerHTML = '<h2>' + esc(s.title) + '</h2>' + order.map((k, i) => {
    const x = byKey[k];
    return '<div class="qblock" id="q' + i + '" data-k="' + k + '"><div class="qhead"><div class="qno num">' + (i + 1) + '.</div><div class="qtext">' + x.q.q + '</div></div>' +
      '<div class="opts" role="radiogroup">' + s.perm[k].map((o, pos) => '<button class="opt" role="radio" aria-checked="' + (s.answers[k] === o) + '" data-o="' + o + '"><span>' + x.q.o[o] + '</span></button>').join('') + '</div></div>';
  }).join('');
  $('#qs').onclick = e => {
    const b = e.target.closest('.opt');
    if (!b || exam.done) return;
    const k = b.closest('.qblock').dataset.k;
    s.answers[k] = Number(b.dataset.o);
    $$('.opt', b.parentNode).forEach(x => x.setAttribute('aria-checked', String(x === b)));
    store.set(sessKey(s.roll, s.id), s);
    updProgress();
  };
  $('#submitBtn').onclick = askSubmit;
  $('#sheetBtn').onclick = openSheet;
  window.onbeforeunload = ev => { if (exam && !exam.done) { ev.preventDefault(); ev.returnValue = ''; } };
  updProgress(); tick();
  exam.timer = setInterval(tick, 500);
  window.scrollTo(0, 0);
}

function answeredCount() { return exam.order.filter(k => exam.s.answers[k] != null).length; }
function updProgress() {
  const n = answeredCount(), t = exam.order.length;
  $('#pg').textContent = n + '/' + t + ' উত্তর দেওয়া হয়েছে';
  $('#pgbar').style.width = (t ? (n / t) * 100 : 0) + '%';
}
function tick() {
  if (!exam || exam.done) return;
  const left = Math.max(0, Math.ceil((exam.s.deadline - nowMs()) / 1000));
  const h = Math.floor(left / 3600), m = Math.floor((left % 3600) / 60), sec = left % 60;
  const p = n => String(n).padStart(2, '0');
  const tm = $('#tm');
  if (tm) { tm.textContent = (h ? h + ':' : '') + p(m) + ':' + p(sec); tm.classList.toggle('low', left <= 300); }
  if (left <= 0) finishExam('⏰ সময় শেষ। আপনার দেওয়া উত্তর নিজে থেকেই জমা হয়েছে।');
}
function openSheet() {
  const d = dialog('<h3>উত্তরপত্র</h3><p class="small muted">ভরাট বৃত্ত = উত্তর দেওয়া হয়েছে। টিপলে সেই প্রশ্নে যাবে।</p><div class="omr">' +
    exam.order.map((k, i) => '<button class="bub ' + (exam.s.answers[k] != null ? 'a' : '') + '" data-go="' + i + '">' + (i + 1) + '</button>').join('') +
    '</div><div class="row"><button class="btn" data-x="1">বন্ধ করো</button></div>', 'sheet');
  d.onclick = e => {
    const g = e.target.closest('[data-go]');
    if (g) { d.close(); const el = $('#q' + g.dataset.go); if (el) el.scrollIntoView({ block: 'start' }); }
    else if (e.target.closest('[data-x]')) d.close();
  };
}
async function askSubmit() {
  const left = exam.order.length - answeredCount();
  const ok = await confirmBox('জমা দেবেন?', '<p>' + (left ? '<b>' + left + 'টি প্রশ্নের উত্তর দেওয়া হয়নি।</b> ' : 'সব প্রশ্নের উত্তর দিয়েছেন। ') + 'জমা দিলে আর বদলানো বা আবার দেওয়া যাবে না।</p>', 'জমা দাও', 'ফিরে যাও');
  if (ok && exam && !exam.done) finishExam('');
}

/* ---------- জমা ---------- */
function scoreOf(items, answers) {
  let c = 0, w = 0;
  items.forEach(x => { if (answers[x.key] != null) { if (answers[x.key] === x.q.a) c++; else w++; } });
  return { correct: c, wrong: w, skipped: items.length - c - w, total: items.length };
}
function queue(s, items) {
  const sc = scoreOf(items, s.answers);
  const list = store.get(PEND_KEY, []).filter(p => !(p.roll === s.roll && p.exam === s.id));
  list.push({ roll: s.roll, pw: ME ? ME.pw : '', exam: s.id, token: s.token, correct: sc.correct, wrong: sc.wrong, skipped: sc.skipped, total: sc.total, answers: JSON.stringify(s.answers) });
  store.set(PEND_KEY, list);
  store.del(sessKey(s.roll, s.id));
}
async function finishStored(s) {
  try { const items = (await resolveQuestions(s.chapters, s.qids)).filter(x => x.q); queue(s, items); await trySend(); } catch (e) { /* পরে আবার চেষ্টা হবে */ }
}
function finishExam(reason) {
  if (!exam || exam.done) return;
  exam.done = true; clearInterval(exam.timer); window.onbeforeunload = null;
  const e = exam;
  queue(e.s, e.items);
  const ctx = { chapters: e.s.chapters.map(p => (INFO[p] ? INFO[p].name : p)), items: e.order.map(k => e.byKey[k]), answers: e.s.answers };
  const back = tab;
  root.innerHTML = '<div class="app"><header class="topbar"><span class="brand">' + esc(e.s.title) + '</span><button class="btn sm" id="backBtn">My Exam</button></header><div class="screen">' +
    (reason ? '<div class="banner">' + esc(reason) + '</div>' : '') + '<div class="banner" id="sendstat">ফলাফল জমা হচ্ছে...</div><div id="rv"></div></div></div>';
  $('#backBtn').onclick = () => { exam = null; shell('exam'); };
  renderReview($('#rv'), ctx);
  exam = Object.assign({}, e, { shown: true });
  trySend();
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
          if (!r.ok) setSend('bad', r.error || 'ফলাফল জমা হয়নি।');
        } catch (e) {
          setSend('', 'ফলাফল পাঠানো যাচ্ছে না, আবার চেষ্টা হচ্ছে...');
          await new Promise(res => setTimeout(res, 1500 * a));
        }
      }
      if (!ok) { setSend('', 'ইন্টারনেট নেই। এই পাতা খোলা রাখুন বা পরে অ্যাপ খুলুন, সংযোগ এলেই ফলাফল নিজে জমা হবে।'); break; }
      store.set(PEND_KEY, store.get(PEND_KEY, []).filter(x => !(x.roll === p.roll && x.exam === p.exam)));
      setSend('ok', '✅ ফলাফল জমা হয়েছে।');
    }
  } finally { sending = false; }
}
function setSend(kind, text) {
  const b = $('#sendstat');
  if (b) { b.className = 'banner' + (kind ? ' ' + kind : ''); b.textContent = text; }
}
window.addEventListener('offline', () => { if (exam && !exam.done) finishExam('📵 ইন্টারনেট চলে গেছে। আপনার দেওয়া উত্তর নিজে থেকেই জমা হয়েছে।'); });
window.addEventListener('online', () => { trySend(); });
document.addEventListener('visibilitychange', () => { if (!document.hidden) tick(); });

/* ---------- My Results ---------- */
async function showResults() {
  const sc = $('#screen');
  sc.innerHTML = '<h2>My Results</h2><p class="lead muted">আগের সব পরীক্ষার ফলাফল।</p><div id="rl"><p class="empty">লোড হচ্ছে...</p></div>';
  let r;
  try { r = await api({ action: 'results', roll: ME.roll, pw: ME.pw }); } catch (e) { $('#rl').innerHTML = '<p class="empty">ইন্টারনেট সংযোগ নেই।</p>'; return; }
  if (!r.ok) { $('#rl').innerHTML = '<p class="empty">' + esc(r.error) + '</p>'; return; }
  const all = r.results.sort((a, b) => b.submittedAt - a.submittedAt);
  if (!all.length) { $('#rl').innerHTML = '<p class="empty">এখনো কোনো পরীক্ষা দেওয়া হয়নি।</p>'; return; }
  const subs = all.map(x => x.exam.subject).filter((v, i, a) => a.indexOf(v) === i);
  let sel = 'all';
  const draw = () => {
    const rows = all.filter(x => sel === 'all' || x.exam.subject === sel);
    const pcts = rows.map(x => (x.total ? (x.correct / x.total) * 100 : 0));
    const avg = pcts.reduce((a, b) => a + b, 0) / (pcts.length || 1);
    $('#rl').innerHTML = '<div class="chips" role="group" aria-label="বিষয়">' + [['all', 'সব বিষয়']].concat(subs.map(s => [s, SUBJ[s] || s])).map(c => '<button class="chip" data-s="' + esc(c[0]) + '" aria-pressed="' + (c[0] === sel) + '">' + esc(c[1]) + '</button>').join('') + '</div>' +
      '<div class="summary"><div><b class="num">' + rows.length + '</b><span class="small muted">পরীক্ষা</span></div><div><b class="num">' + Math.round(avg) + '%</b><span class="small muted">গড় স্কোর</span></div><div><b class="num">' + Math.round(Math.max.apply(null, pcts)) + '%</b><span class="small muted">সর্বোচ্চ</span></div></div>' +
      '<div class="list">' + rows.map(x => '<div class="item"><div class="top"><div><h3>' + esc(x.exam.title) + '</h3><div class="meta">' + esc(SUBJ[x.exam.subject] || x.exam.subject) + ' · ' + fmtDate(x.submittedAt) + '</div></div>' +
        '<div class="score-chip num">' + x.correct + '/' + x.total + '</div></div><div class="when muted small">Correct ' + x.correct + ' · Incorrect ' + x.wrong + ' · Skip ' + x.skipped + '</div>' +
        '<div class="act"><button class="btn sm" data-review="' + x.exam.id + '">রিভিউ দেখো</button></div></div>').join('') + '</div>';
  };
  draw();
  $('#rl').onclick = e => {
    const c = e.target.closest('[data-s]');
    if (c) { sel = c.dataset.s; draw(); return; }
    const b = e.target.closest('[data-review]');
    if (b) openReview(b.dataset.review, 'results');
  };
}

async function openReview(id, back) {
  toast('লোড হচ্ছে...');
  let r;
  try { r = await api({ action: 'review', roll: ME.roll, pw: ME.pw, exam: id }); } catch (e) { toast('ইন্টারনেট সংযোগ নেই।'); return; }
  if (!r.ok) { toast(r.error || 'ফলাফল পাওয়া যায়নি।'); return; }
  const v = r.review;
  let items;
  try { items = await resolveQuestions(v.exam.chapters, v.qids); } catch (e) { toast('প্রশ্ন নামানো যায়নি।'); return; }
  root.innerHTML = '<div class="app"><header class="topbar"><span class="brand">' + esc(v.exam.title) + '</span><button class="btn sm" id="backBtn">ফিরে যাও</button></header><div class="screen"><div id="rv"></div></div></div>';
  $('#backBtn').onclick = () => shell(back);
  renderReview($('#rv'), { chapters: v.exam.chapters.map(p => (INFO[p] ? INFO[p].name : p)), items: items, answers: v.answers });
  window.scrollTo(0, 0);
}

/* ---------- প্রোফাইল ---------- */
function showProfile() {
  const lv = (ME.levels ? ME.levels.split(',') : []).map(x => LEVEL[x.trim()] || x.trim()).join(', ') || 'সব স্তর';
  $('#screen').innerHTML = '<h2>প্রোফাইল</h2><div class="list" style="margin:14px 0 22px"><div class="item"><div class="muted small">নাম</div><h3>' + esc(ME.name) + '</h3></div>' +
    '<div class="item"><div class="muted small">রোল</div><h3 class="num">' + esc(ME.roll) + '</h3></div><div class="item"><div class="muted small">স্তর</div><h3>' + esc(lv) + '</h3></div></div>' +
    '<h3>পাসওয়ার্ড বদলান</h3><form id="pf" style="margin-top:10px"><label class="field"><span>নতুন পাসওয়ার্ড (কমপক্ষে ৪ অক্ষর)</span><input class="input" id="np" type="password" autocomplete="new-password" required minlength="4"></label>' +
    '<label class="field"><span>আবার লিখুন</span><input class="input" id="np2" type="password" autocomplete="new-password" required></label><p class="msg" id="pmsg" role="alert"></p>' +
    '<button class="btn" type="submit">পাসওয়ার্ড বদলাও</button></form><div style="margin-top:30px"><button class="btn danger" id="lo">লগআউট</button></div>';
  $('#pf').onsubmit = async e => {
    e.preventDefault();
    const a = $('#np').value.trim(), b = $('#np2').value.trim(), m = $('#pmsg');
    m.className = 'msg';
    if (a !== b) { m.textContent = 'দুটি পাসওয়ার্ড মিলছে না।'; return; }
    let r;
    try { r = await api({ action: 'changepw', roll: ME.roll, pw: ME.pw, newpw: a }); } catch (err) { m.textContent = 'ইন্টারনেট সংযোগ নেই।'; return; }
    if (!r.ok) { m.textContent = r.error; return; }
    ME.pw = a;
    if (store.get(CRED_KEY, null)) store.set(CRED_KEY, { roll: ME.roll, pw: a });
    m.className = 'msg ok'; m.textContent = 'পাসওয়ার্ড বদলানো হয়েছে।'; $('#pf').reset();
  };
  $('#lo').onclick = logout;
}

/* ---------- শুরু ---------- */
(async function init() {
  const c = store.get(CRED_KEY, null);
  const me = store.get('mcq.me', null);
  if (c && me && me.roll === c.roll) {
    ME = me;
    shell('exam');
    bankIndex().then(ix => { INDEX = ix; INFO = chapterInfo(ix); ix.levels.forEach(l => { LEVEL[l.id] = l.name; l.subjects.forEach(x => { SUBJ[x.id] = x.name; }); }); const h = $('#exl'); if (h && tab === 'exam' && !exam) paintExams(h); }).catch(() => {});
    trySend();
    api({ action: 'login', roll: c.roll, pw: c.pw }).then(r => { if (r && r.ok === false && r.error) { logout(); } }).catch(() => {});
  } else if (c) {
    root.innerHTML = '<div class="login"><p class="muted">লোড হচ্ছে...</p></div>';
    const r = await login(c.roll, c.pw, true);
    if (r !== true) showLogin(r);
  } else showLogin();
})();

/* সার্ভার ঘুমিয়ে থাকলে আগেই জাগিয়ে রাখা */
try { fetch(CFG.API_URL + '?action=ping', { mode: 'no-cors' }); } catch (e) { /* কিছু না */ }
