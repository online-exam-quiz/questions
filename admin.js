'use strict';
/* শিক্ষকের (অ্যাডমিন) পাতা */
const root = $('#root');
const APW_KEY = 'mcq.apw';
let APW = '', INDEX = null, INFO = {}, SUBJ = {}, LEVEL = {};
let EXAMS = [], STUDENTS = [], tab = 'exams';

const A = (action, p) => api(Object.assign({ action: action, apw: APW }, p || {}));
const plain = html => { const d = document.createElement('div'); d.innerHTML = html; return d.textContent.replace(/\s+/g, ' ').trim(); };
const levelsOf = s => (s.levels ? s.levels.split(',').map(x => x.trim()).filter(Boolean) : []);
const levelText = s => levelsOf(s).map(x => LEVEL[x] || x).join(', ') || 'সব স্তর';
const pctOf = (c, t) => (t ? Math.round((c / t) * 100) : 0);

/* ---------- প্রবেশ ---------- */
function showLogin(msg) {
  root.innerHTML = '<div class="login"><div class="login-box"><div class="brand">' + esc(CFG.SITE_NAME) + '</div><h1>শিক্ষকের পাতা</h1><p class="muted">অ্যাডমিন পাসওয়ার্ড দিন।</p>' +
    '<form id="lf"><label class="field"><span>অ্যাডমিন পাসওয়ার্ড</span><input class="input" id="apw" type="password" autocomplete="current-password" required></label>' +
    '<p class="msg" id="lmsg" role="alert">' + esc(msg || '') + '</p><button class="btn primary block" type="submit">ঢুকুন</button></form></div></div>';
  $('#lf').onsubmit = async e => {
    e.preventDefault();
    const pw = $('#apw').value.trim();
    $('#lmsg').textContent = 'যাচাই হচ্ছে...';
    const r = await enter(pw);
    if (r !== true) $('#lmsg').textContent = r;
  };
}
async function enter(pw) {
  APW = pw;
  let r;
  try { r = await A('a_ping'); } catch (e) { return 'ইন্টারনেট সংযোগ পরীক্ষা করে আবার চেষ্টা করুন।'; }
  if (!r.ok) { APW = ''; try { sessionStorage.removeItem(APW_KEY); } catch (e) { /* কিছু না */ } return r.error || 'ঢোকা যায়নি।'; }
  try { sessionStorage.setItem(APW_KEY, pw); } catch (e) { /* কিছু না */ }
  try {
    INDEX = await bankIndex(); INFO = chapterInfo(INDEX);
    INDEX.levels.forEach(l => { LEVEL[l.id] = l.name; l.subjects.forEach(s => { SUBJ[s.id] = s.name; }); });
  } catch (e) { return 'প্রশ্নভান্ডারের তালিকা (bank-index.json) পাওয়া যায়নি।'; }
  shell(tab);
  return true;
}

/* ---------- কাঠামো ---------- */
function shell(t) {
  tab = t;
  root.innerHTML = '<div class="admin"><header class="topbar"><span class="brand">' + esc(CFG.SITE_NAME) + ' — শিক্ষক</span><button class="btn sm" id="lo">লগআউট</button></header>' +
    '<div class="tabs" role="tablist">' + [['exams', 'পরীক্ষা'], ['students', 'ছাত্র'], ['results', 'ফলাফল']].map(x => '<button role="tab" data-t="' + x[0] + '" aria-selected="' + (x[0] === t) + '">' + x[1] + '</button>').join('') +
    '</div><div class="panel" id="panel"></div></div>';
  $$('.tabs button').forEach(b => { b.onclick = () => shell(b.dataset.t); });
  $('#lo').onclick = () => { try { sessionStorage.removeItem(APW_KEY); } catch (e) { /* কিছু না */ } APW = ''; showLogin(); };
  if (t === 'exams') pageExams(); else if (t === 'students') pageStudents(); else pageResults();
}

/* =========================================================
   পরীক্ষা
   ========================================================= */
async function loadExams() {
  const r = await A('a_exams');
  if (r.ok) EXAMS = r.exams;
  return r;
}
function stateOf(e) {
  const now = nowMs();
  if (e.status === 'cancelled') return ['bad', 'বাতিল'];
  if (now < e.from) return ['soon', 'আসছে'];
  if (now < e.to) return ['open', 'চলছে'];
  return ['done', 'শেষ'];
}

async function pageExams() {
  $('#panel').innerHTML = '<div class="toolbar"><h2 style="margin:0;flex:1">পরীক্ষা</h2><button class="btn primary" id="newBtn">নতুন পরীক্ষা</button></div><div id="form"></div><div id="el"><p class="empty">লোড হচ্ছে...</p></div>';
  $('#newBtn').onclick = () => { const f = $('#form'); f.innerHTML ? (f.innerHTML = '') : examForm(); };
  let r;
  try { r = await loadExams(); } catch (e) { $('#el').innerHTML = '<p class="empty">ইন্টারনেট সংযোগ নেই।</p>'; return; }
  if (!r.ok) { $('#el').innerHTML = '<p class="empty">' + esc(r.error) + '</p>'; return; }
  drawExamList();
}
function drawExamList() {
  const list = EXAMS.slice().sort((a, b) => b.from - a.from);
  if (!list.length) { $('#el').innerHTML = '<p class="empty">এখনো কোনো পরীক্ষা তৈরি হয়নি। উপরে "নতুন পরীক্ষা" চাপুন।</p>'; return; }
  $('#el').innerHTML = '<div class="table-wrap"><table><thead><tr><th>পরীক্ষা</th><th>সময়সূচি</th><th>অবস্থা</th><th>জমা / চলছে</th><th></th></tr></thead><tbody>' + list.map(e => {
    const st = stateOf(e);
    return '<tr><td><b>' + esc(e.title) + '</b><div class="small muted">' + esc(SUBJ[e.subject] || e.subject) + ' · ' + e.count + ' প্রশ্ন · ' + e.minutes + ' মিনিট</div></td>' +
      '<td class="small">' + fmtDT(e.from) + '<br>থেকে ' + fmtDT(e.to) + '</td><td><span class="tag ' + st[0] + '">' + st[1] + '</span></td>' +
      '<td class="num">' + e.counts.submitted + ' / ' + e.counts.started + '</td><td class="actions">' +
      '<button class="btn sm" data-a="res" data-id="' + e.id + '">ফলাফল</button><button class="btn sm" data-a="q" data-id="' + e.id + '">প্রশ্ন</button>' +
      '<button class="btn sm" data-a="edit" data-id="' + e.id + '">সময় বদলাও</button>' +
      '<button class="btn sm ' + (e.status === 'cancelled' ? '' : 'danger') + '" data-a="cancel" data-id="' + e.id + '">' + (e.status === 'cancelled' ? 'ফিরিয়ে আনো' : 'বাতিল') + '</button></td></tr>';
  }).join('') + '</tbody></table></div>';
  $('#el').onclick = ev => {
    const b = ev.target.closest('button[data-a]');
    if (!b) return;
    const e = EXAMS.find(x => x.id === b.dataset.id);
    if (b.dataset.a === 'res') { resultsSel = { mode: 'exam', id: e.id }; shell('results'); }
    else if (b.dataset.a === 'q') showQuestions(e);
    else if (b.dataset.a === 'edit') editExam(e);
    else cancelExam(e);
  };
}

/* ---- নতুন পরীক্ষা ---- */
function usedSet() {
  const used = new Set();
  EXAMS.filter(e => e.status !== 'cancelled').forEach(e => e.qids.forEach(k => { const [ci, n] = k.split('.'); if (e.chapters[ci]) used.add(e.chapters[ci] + '#' + n); }));
  return used;
}

/* অধ্যায়ের সব প্রশ্ন দেখে টিক দিয়ে বাছাই। বাছা প্রশ্নের "ci.n" তালিকা ফেরত দেয়; বাতিল করলে undefined */
function pickDialog(paths, current, used) {
  return new Promise(async res => {
    const d = dialog('<h3>প্রশ্ন বাছাই করুন</h3>' +
      '<div class="toolbar" style="margin-bottom:8px"><input class="input" id="pq" placeholder="প্রশ্ন খুঁজুন…" style="flex:1;min-width:140px">' +
      '<button class="btn sm" type="button" id="pAll">সব বাছো</button><button class="btn sm" type="button" id="pNone">কিছুই না</button>' +
      '<button class="btn sm" type="button" id="pNew">শুধু নতুন</button></div>' +
      '<p class="small muted" id="pc" style="margin-bottom:6px"></p>' +
      '<div id="pl" style="max-height:58vh;overflow:auto"><p class="empty">প্রশ্ন নামছে…</p></div>' +
      '<div class="row"><button class="btn" type="button" id="pX">বাদ দাও</button><button class="btn primary" type="button" id="pOk">এই প্রশ্নগুলো নিন</button></div>');
    d.style.maxWidth = 'min(96vw, 760px)';
    let done = false;
    d.addEventListener('close', () => { if (!done) res(undefined); });
    $('#pX', d).onclick = () => d.close();
    let maps;
    try { maps = await Promise.all(paths.map(chapterFile)); }
    catch (e) { $('#pl', d).innerHTML = '<p class="empty">প্রশ্ন নামানো যায়নি।</p>'; return; }
    const keys = [], cur = new Set(current || []);
    let html = '';
    paths.forEach((p, ci) => {
      const total = INFO[p].count;
      for (let n = 1; n <= total; n++) {
        const q = maps[ci] && maps[ci][n]; if (!q) continue;
        const k = ci + '.' + n; keys.push(k);
        const isUsed = used.has(p + '#' + n);
        html += '<label class="qblock pk" data-k="' + k + '" data-new="' + (isUsed ? 0 : 1) + '" style="display:block;cursor:pointer">' +
          '<div class="qhead"><input type="checkbox" value="' + k + '"' + (cur.has(k) ? ' checked' : '') + ' style="width:20px;height:20px;margin-right:6px;flex:none">' +
          '<span class="qno">' + esc(INFO[p].name.split(':')[0]) + ' · প্র.' + n + '</span>' +
          (isUsed ? ' <span class="tag">আগে ব্যবহার হয়েছে</span>' : '') + '</div>' +
          '<div class="qtext" style="margin:6px 0">' + q.q + '</div>' +
          q.o.map((o, i) => '<div class="opt' + (i === q.a ? ' right' : '') + '">' + o + '</div>').join('') + '</label>';
      }
    });
    $('#pl', d).innerHTML = html || '<p class="empty">কোনো প্রশ্ন নেই।</p>';
    const boxes = () => $$('#pl input', d);
    const upd = () => { $('#pc', d).textContent = boxes().filter(b => b.checked).length + 'টি বাছা হয়েছে (মোট ' + keys.length + 'টি)'; };
    $('#pl', d).onchange = upd; upd();
    $('#pAll', d).onclick = () => { boxes().forEach(b => { if (!b.closest('label').hidden) b.checked = true; }); upd(); };
    $('#pNone', d).onclick = () => { boxes().forEach(b => { b.checked = false; }); upd(); };
    $('#pNew', d).onclick = () => { boxes().forEach(b => { b.checked = b.closest('label').dataset.new === '1'; }); upd(); };
    $('#pq', d).oninput = ev => {
      const t = ev.target.value.trim().toLowerCase();
      $$('#pl label', d).forEach(l => { l.hidden = !!t && !l.textContent.toLowerCase().includes(t); });
    };
    $('#pOk', d).onclick = () => { done = true; res(boxes().filter(b => b.checked).map(b => b.value)); d.close(); };
  });
}

function examForm() {
  const lv = INDEX.levels.filter(l => l.subjects.length);
  if (!lv.length) { toast('প্রশ্নভান্ডারে এখনো কোনো প্রশ্ন নেই।'); return; }
  const start = Math.ceil(nowMs() / 3600000) * 3600000;
  $('#form').innerHTML = '<form class="card-form" id="ef"><h3 style="margin-bottom:12px">নতুন পরীক্ষা</h3><div class="grid2">' +
    '<label class="field"><span>শ্রেণি</span><select class="input" id="lvl">' + lv.map(l => '<option value="' + l.id + '">' + esc(l.name) + '</option>').join('') + '</select></label>' +
    '<label class="field"><span>বিষয়</span><select class="input" id="sbj"></select></label></div>' +
    '<div class="field"><span>অধ্যায় (এক বা একাধিক)</span><div class="chapters" id="chs"></div></div>' +
    '<div class="field"><button class="btn" type="button" id="pickBtn">প্রশ্ন দেখে নিজে বাছাই করুন</button> <span class="small muted" id="pickSt">না বাছলে নিজে থেকে এলোমেলো প্রশ্ন বসবে।</span></div>' +
    '<div class="grid2"><label class="field"><span>কয়টি প্রশ্ন</span><input class="input num" id="cnt" type="number" min="1" value="30"></label>' +
    '<div class="field"><span>&nbsp;</span><label class="check"><input type="checkbox" id="all"> অধ্যায়ের সবগুলো প্রশ্ন</label></div>' +
    '<label class="field"><span>পরীক্ষার সময় (মিনিট)</span><input class="input num" id="min" type="number" min="1" value="30"></label>' +
    '<label class="field" style="grid-column:1/-1"><span>শিরোনাম</span><input class="input" id="ttl" required></label>' +
    '<label class="field"><span>ঢোকা যাবে — শুরু</span><input class="input" id="from" type="datetime-local" value="' + msToLocal(start) + '" required></label>' +
    '<label class="field"><span>ঢোকা যাবে — শেষ</span><input class="input" id="to" type="datetime-local" value="' + msToLocal(start + 3600000) + '" required></label></div>' +
    '<p class="small muted" style="margin-bottom:10px">ছাত্র শেষ সময়ের আগে ঢুকলে সে পুরো ' + 'পরীক্ষার সময়' + ' পাবে।</p>' +
    '<p class="msg" id="emsg" role="alert"></p><div style="display:flex;gap:10px"><button class="btn primary" type="submit">পরীক্ষা তৈরি ও প্রকাশ</button><button class="btn" type="button" id="cx">বাদ দাও</button></div></form>';
  let titleEdited = false, manual = null;
  const pickStatus = () => { $('#pickSt').textContent = manual ? '✓ আপনার বাছা ' + manual.length + 'টি প্রশ্ন থাকবে।' : 'না বাছলে নিজে থেকে এলোমেলো প্রশ্ন বসবে।'; $('#cnt').disabled = !!manual || $('#all').checked; $('#all').disabled = !!manual; };
  const fillSubj = () => {
    const l = INDEX.levels.find(x => x.id === $('#lvl').value);
    $('#sbj').innerHTML = l.subjects.map(s => '<option value="' + s.id + '">' + esc(s.name) + '</option>').join('');
    fillCh();
  };
  const fillCh = () => {
    const l = INDEX.levels.find(x => x.id === $('#lvl').value), s = l.subjects.find(x => x.id === $('#sbj').value);
    $('#chs').innerHTML = s.chapters.map(c => '<label><input type="checkbox" value="' + c.path + '"><span>' + esc(c.name) + ' <span class="muted small">(' + c.count + ' প্রশ্ন)</span></span></label>').join('');
    autoTitle();
  };
  const picked = () => $$('#chs input:checked').map(i => i.value);
  const autoTitle = () => {
    if (titleEdited) return;
    const l = INDEX.levels.find(x => x.id === $('#lvl').value), s = l.subjects.find(x => x.id === $('#sbj').value);
    const ch = picked().map(p => INFO[p].name.split(':')[0]);
    $('#ttl').value = s.name + (ch.length ? ' — ' + ch.join(', ') : '');
  };
  $('#lvl').onchange = fillSubj; $('#sbj').onchange = fillCh;
  $('#chs').onchange = () => { manual = null; autoTitle(); syncAll(); pickStatus(); };
  $('#pickBtn').onclick = async () => {
    const paths = picked();
    if (!paths.length) { toast('আগে অধ্যায় বাছুন।'); return; }
    const r = await pickDialog(paths, manual, usedSet());
    if (r) { manual = r.length ? r : null; pickStatus(); }
  };
  $('#ttl').oninput = () => { titleEdited = true; };
  const syncAll = () => { if ($('#all').checked) $('#cnt').value = picked().reduce((n, p) => n + INFO[p].count, 0) || ''; $('#cnt').disabled = $('#all').checked || !!manual; };
  $('#all').onchange = syncAll;
  $('#cx').onclick = () => { $('#form').innerHTML = ''; };
  fillSubj(); pickStatus();
  $('#ef').onsubmit = async ev => {
    ev.preventDefault();
    const msg = $('#emsg'); msg.className = 'msg';
    const paths = picked();
    if (!paths.length) { msg.textContent = 'কমপক্ষে একটি অধ্যায় বাছুন।'; return; }
    const from = localToMs($('#from').value), to = localToMs($('#to').value), minutes = Number($('#min').value);
    if (!(to > from)) { msg.textContent = 'শেষের সময় শুরুর সময়ের পরে হতে হবে।'; return; }
    if (!(minutes > 0)) { msg.textContent = 'পরীক্ষার সময় দিন।'; return; }
    const pool = [];
    paths.forEach((p, ci) => { for (let n = 1; n <= INFO[p].count; n++) pool.push({ ci: ci, n: n, p: p }); });
    const used = usedSet();
    let chosen;
    if (manual) {
      chosen = manual.map(k => { const [ci, n] = k.split('.').map(Number); return { ci: ci, n: n, p: paths[ci] }; });
    } else {
      const want0 = $('#all').checked ? pool.length : Math.min(Number($('#cnt').value) || 0, pool.length);
      if (want0 < 1) { msg.textContent = 'প্রশ্নসংখ্যা দিন।'; return; }
      // আগের পরীক্ষায় ব্যবহার হওয়া প্রশ্ন যতটা পারা যায় এড়ানো
      const fresh = shuffle(pool.filter(x => !used.has(x.p + '#' + x.n))), old = shuffle(pool.filter(x => used.has(x.p + '#' + x.n)));
      chosen = fresh.concat(old).slice(0, want0);
    }
    const want = chosen.length;
    const freshN = chosen.filter(x => !used.has(x.p + '#' + x.n)).length;
    const ok = await confirmBox('পরীক্ষা প্রকাশ করবেন?', '<p><b>' + esc($('#ttl').value) + '</b></p><p class="muted">' + want + ' প্রশ্ন (' + freshN + 'টি নতুন, ' + (want - freshN) + 'টি আগের পরীক্ষায় এসেছিল) · ' + minutes + ' মিনিট</p><p class="muted">' +
      fmtDT(from) + ' থেকে ' + fmtDT(to) + ' পর্যন্ত ঢোকা যাবে।</p>', 'প্রকাশ করো', 'ফিরে যাও');
    if (!ok) return;
    const qids = chosen.map(x => x.ci + '.' + x.n);
    const r = await A('a_create', { title: $('#ttl').value.trim(), level: $('#lvl').value, subject: $('#sbj').value, chapters: JSON.stringify(paths), qids: JSON.stringify(qids), minutes: minutes, from: from, to: to });
    if (!r.ok) { msg.textContent = r.error; return; }
    toast('পরীক্ষা প্রকাশ হয়েছে।'); pageExams();
  };
}

async function showQuestions(e) {
  const d = dialog('<h3>' + esc(e.title) + '</h3><p class="muted small">' + e.count + ' প্রশ্ন। সঠিক উত্তর সবুজ।</p><div id="qv" style="max-height:60vh;overflow:auto"><p class="empty">লোড হচ্ছে...</p></div><div class="row"><button class="btn" data-x="1">বন্ধ করো</button></div>');
  d.style.maxWidth = 'min(94vw, 680px)';
  d.onclick = ev => { if (ev.target.closest('[data-x]')) d.close(); };
  try {
    const items = await resolveQuestions(e.chapters, e.qids);
    renderReview($('#qv', d), { chapters: e.chapters.map(p => (INFO[p] ? INFO[p].name : p)), items: items, answers: {} });
    // শিক্ষকের জন্য স্কোর অংশ লুকানো — শুধু প্রশ্নতালিকা
    $$('.score-head,.stats,.legend,.omr,.bars,.chips', d).forEach(x => x.remove());
  } catch (err) { $('#qv', d).innerHTML = '<p class="empty">প্রশ্ন নামানো যায়নি।</p>'; }
}

function editExam(e) {
  const d = dialog('<h3>সময় বদলান</h3><form id="xf"><label class="field"><span>শিরোনাম</span><input class="input" id="t" value="' + esc(e.title) + '"></label>' +
    '<label class="field"><span>ঢোকা যাবে — শুরু</span><input class="input" id="f" type="datetime-local" value="' + msToLocal(e.from) + '"></label>' +
    '<label class="field"><span>ঢোকা যাবে — শেষ</span><input class="input" id="o" type="datetime-local" value="' + msToLocal(e.to) + '"></label>' +
    '<label class="field"><span>পরীক্ষার সময় (মিনিট)</span><input class="input" id="m" type="number" min="1" value="' + e.minutes + '"></label><p class="msg" id="xm"></p>' +
    '<div class="row"><button class="btn" type="button" data-x="1">বাদ দাও</button><button class="btn primary" type="submit">সংরক্ষণ</button></div></form>');
  d.onclick = ev => { if (ev.target.closest('[data-x]')) d.close(); };
  $('#xf', d).onsubmit = async ev => {
    ev.preventDefault();
    const r = await A('a_update', { id: e.id, title: $('#t', d).value.trim(), from: localToMs($('#f', d).value), to: localToMs($('#o', d).value), minutes: $('#m', d).value });
    if (!r.ok) { $('#xm', d).textContent = r.error; return; }
    d.close(); toast('সংরক্ষণ হয়েছে।'); pageExams();
  };
}
async function cancelExam(e) {
  const undo = e.status === 'cancelled';
  const ok = await confirmBox(undo ? 'পরীক্ষা ফিরিয়ে আনবেন?' : 'পরীক্ষা বাতিল করবেন?', '<p>' + esc(e.title) + '</p>' + (undo ? '' : '<p class="muted">ছাত্রদের তালিকা থেকে সরে যাবে। ফলাফল মুছবে না।</p>'), undo ? 'ফিরিয়ে আনো' : 'বাতিল করো');
  if (!ok) return;
  const r = await A('a_cancel', { id: e.id, undo: undo ? '1' : '0' });
  if (r.ok) { toast('হয়েছে।'); pageExams(); } else toast(r.error);
}

/* =========================================================
   ছাত্র
   ========================================================= */
async function pageStudents() {
  $('#panel').innerHTML = '<h2>ছাত্র</h2><div class="card-form"><h3 style="margin-bottom:10px">নতুন ছাত্র যোগ করুন</h3><form id="af"><div class="grid2">' +
    '<label class="field"><span>রোল</span><input class="input" id="r" required></label><label class="field"><span>নাম</span><input class="input" id="n" required></label></div>' +
    '<div class="field"><span>স্তর</span><div id="lv" style="display:flex;gap:16px;flex-wrap:wrap">' + INDEX.levels.map(l => '<label class="check"><input type="checkbox" value="' + l.id + '"' + (l.id === 'hsc' ? ' checked' : '') + '> ' + esc(l.name) + '</label>').join('') + '</div></div>' +
    '<p class="msg" id="am" role="alert"></p><button class="btn primary" type="submit">যোগ করো</button> <button class="btn" type="button" id="bulkBtn">একসাথে অনেকজন</button></form></div>' +
    '<div class="toolbar"><input class="input" id="srch" placeholder="নাম বা রোল খুঁজুন"></div><div id="sl"><p class="empty">লোড হচ্ছে...</p></div>';
  const lvls = () => $$('#lv input:checked').map(i => i.value).join(',');
  $('#af').onsubmit = async e => {
    e.preventDefault();
    if (!lvls()) { $('#am').textContent = 'কমপক্ষে একটি স্তর বাছুন।'; return; }
    const r = await A('a_addstudent', { roll: $('#r').value.trim(), name: $('#n').value.trim(), levels: lvls() });
    if (!r.ok) { $('#am').textContent = r.error; return; }
    if (!r.added.length) { $('#am').textContent = 'এই রোল আগেই আছে।'; return; }
    $('#am').textContent = ''; $('#af').reset(); $$('#lv input').forEach(i => { i.checked = i.value === 'hsc'; });
    showCodes(r.added, r.skipped); loadStudents();
  };
  $('#bulkBtn').onclick = () => bulkAdd(lvls);
  $('#srch').oninput = drawStudents;
  loadStudents();
}
async function loadStudents() {
  let r;
  try { r = await A('a_students'); } catch (e) { $('#sl').innerHTML = '<p class="empty">ইন্টারনেট সংযোগ নেই।</p>'; return; }
  if (!r.ok) { $('#sl').innerHTML = '<p class="empty">' + esc(r.error) + '</p>'; return; }
  STUDENTS = r.students; drawStudents();
}
function drawStudents() {
  const host = $('#sl'); if (!host) return;
  const q = ($('#srch') ? $('#srch').value : '').trim().toLowerCase();
  const rows = STUDENTS.filter(s => !q || s.roll.toLowerCase().indexOf(q) >= 0 || s.name.toLowerCase().indexOf(q) >= 0);
  if (!rows.length) { host.innerHTML = '<p class="empty">' + (STUDENTS.length ? 'কেউ মেলেনি।' : 'এখনো কোনো ছাত্র নেই। উপরে যোগ করুন।') + '</p>'; return; }
  host.innerHTML = '<p class="small muted" style="margin-bottom:8px">মোট ' + STUDENTS.length + ' জন</p><div class="table-wrap"><table><thead><tr><th>রোল</th><th>নাম</th><th>স্তর</th><th>পাসওয়ার্ড</th><th></th></tr></thead><tbody>' + rows.map(s =>
    '<tr><td class="num">' + esc(s.roll) + '</td><td>' + esc(s.name) + (s.active ? '' : ' <span class="tag bad">বন্ধ</span>') + '</td><td class="small">' + esc(levelText(s)) + '</td>' +
    '<td><span class="code" data-code="' + esc(s.code) + '">••••••</span> <button class="btn sm" data-a="show" data-r="' + esc(s.roll) + '">দেখো</button></td><td class="actions">' +
    '<button class="btn sm" data-a="reset" data-r="' + esc(s.roll) + '">নতুন পাসওয়ার্ড</button><button class="btn sm" data-a="lv" data-r="' + esc(s.roll) + '">স্তর</button>' +
    '<button class="btn sm" data-a="res" data-r="' + esc(s.roll) + '">ফলাফল</button><button class="btn sm" data-a="act" data-r="' + esc(s.roll) + '">' + (s.active ? 'বন্ধ করো' : 'চালু করো') + '</button>' +
    '<button class="btn sm danger" data-a="del" data-r="' + esc(s.roll) + '">মুছো</button></td></tr>').join('') + '</tbody></table></div>';
  host.onclick = async ev => {
    const b = ev.target.closest('button[data-a]');
    if (!b) return;
    const s = STUDENTS.find(x => x.roll === b.dataset.r), a = b.dataset.a;
    if (a === 'show') { const c = b.previousElementSibling; c.textContent = c.textContent.indexOf('•') === 0 ? c.dataset.code : '••••••'; return; }
    if (a === 'res') { resultsSel = { mode: 'student', roll: s.roll }; shell('results'); return; }
    if (a === 'reset') {
      if (!(await confirmBox('নতুন পাসওয়ার্ড বানাবেন?', '<p>' + esc(s.name) + ' (রোল ' + esc(s.roll) + ')-এর আগের পাসওয়ার্ড বাতিল হবে।</p>', 'বানাও'))) return;
      const r = await A('a_resetcode', { roll: s.roll });
      if (r.ok) { showCodes([{ roll: s.roll, name: s.name, code: r.code }], []); loadStudents(); } else toast(r.error);
    } else if (a === 'lv') levelsDialog(s);
    else if (a === 'act') { const r = await A('a_setactive', { roll: s.roll, active: s.active ? 'no' : 'yes' }); if (r.ok) loadStudents(); }
    else if (a === 'del') {
      if (!(await confirmBox('ছাত্র মুছবেন?', '<p>' + esc(s.name) + ' (রোল ' + esc(s.roll) + ') তালিকা থেকে সরে যাবে। তার আগের ফলাফল শিটে থেকে যাবে।</p>', 'মুছে ফেলো'))) return;
      const r = await A('a_delstudent', { roll: s.roll }); if (r.ok) { toast('মুছে ফেলা হয়েছে।'); loadStudents(); } else toast(r.error);
    }
  };
}
function showCodes(added, skipped) {
  const d = dialog('<h3>পাসওয়ার্ড তৈরি হয়েছে</h3><p class="small muted">এগুলো ছাত্রদের জানিয়ে দিন। ছাত্র চাইলে ঢুকে নিজে বদলে নিতে পারবে।</p><div class="table-wrap" style="margin-top:10px"><table><thead><tr><th>রোল</th><th>নাম</th><th>পাসওয়ার্ড</th></tr></thead><tbody>' +
    added.map(a => '<tr><td class="num">' + esc(a.roll) + '</td><td>' + esc(a.name) + '</td><td class="code"><b>' + esc(a.code) + '</b></td></tr>').join('') + '</tbody></table></div>' +
    (skipped.length ? '<p class="small muted" style="margin-top:8px">আগে থেকেই ছিল (বাদ গেছে): ' + esc(skipped.join(', ')) + '</p>' : '') +
    '<div class="row"><button class="btn" data-c="1">সব কপি করো</button><button class="btn primary" data-x="1">ঠিক আছে</button></div>');
  d.onclick = async ev => {
    if (ev.target.closest('[data-x]')) d.close();
    if (ev.target.closest('[data-c]')) {
      const t = added.map(a => a.roll + '\t' + a.name + '\t' + a.code).join('\n');
      try { await navigator.clipboard.writeText(t); toast('কপি হয়েছে।'); } catch (e) { toast('কপি করা যায়নি।'); }
    }
  };
}
function bulkAdd(lvls) {
  const d = dialog('<h3>একসাথে অনেক ছাত্র যোগ</h3><p class="small muted">প্রতি লাইনে একজন: রোল, নাম (কমা বা ট্যাব দিয়ে আলাদা)। Excel থেকে কপি করে পেস্ট করা যায়।</p>' +
    '<textarea class="input" id="bt" placeholder="101, রাফি আহমেদ&#10;102, মিম আক্তার"></textarea><p class="small muted" style="margin-top:6px">স্তর: ' + esc(lvls().split(',').map(x => LEVEL[x] || x).join(', ') || 'কিছু বাছা হয়নি') + '</p><p class="msg" id="bm"></p>' +
    '<div class="row"><button class="btn" data-x="1">বাদ দাও</button><button class="btn primary" data-ok="1">যোগ করো</button></div>');
  d.onclick = async ev => {
    if (ev.target.closest('[data-x]')) d.close();
    if (!ev.target.closest('[data-ok]')) return;
    if (!lvls()) { $('#bm', d).textContent = 'আগে ফর্মে স্তর বাছুন।'; return; }
    const rows = $('#bt', d).value.split('\n').map(l => l.trim()).filter(Boolean).map(l => { const m = l.split(/[\t,]/); return { roll: (m[0] || '').trim(), name: m.slice(1).join(',').trim(), levels: lvls() }; }).filter(x => x.roll && x.name);
    if (!rows.length) { $('#bm', d).textContent = 'কোনো সঠিক লাইন পাওয়া যায়নি।'; return; }
    const r = await A('a_addbulk', { rows: JSON.stringify(rows) });
    if (!r.ok) { $('#bm', d).textContent = r.error; return; }
    d.close(); showCodes(r.added, r.skipped); loadStudents();
  };
}
function levelsDialog(s) {
  const cur = levelsOf(s);
  const d = dialog('<h3>স্তর বদলান</h3><p class="muted small">' + esc(s.name) + '</p><div style="display:grid;gap:4px;margin-top:8px">' + INDEX.levels.map(l => '<label class="check"><input type="checkbox" value="' + l.id + '"' + (!cur.length || cur.indexOf(l.id) >= 0 ? ' checked' : '') + '> ' + esc(l.name) + '</label>').join('') +
    '</div><div class="row"><button class="btn" data-x="1">বাদ দাও</button><button class="btn primary" data-ok="1">সংরক্ষণ</button></div>');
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
   ফলাফল
   ========================================================= */
let resultsSel = null;
async function pageResults() {
  $('#panel').innerHTML = '<h2>ফলাফল</h2><div class="toolbar"><select class="input" id="mode"><option value="exam">পরীক্ষা ধরে</option><option value="student">ছাত্র ধরে</option></select><select class="input" id="pick" style="min-width:260px"></select></div><div id="rb"><p class="empty">লোড হচ্ছে...</p></div>';
  try { await Promise.all([loadExams(), A('a_students').then(r => { if (r.ok) STUDENTS = r.students; })]); } catch (e) { $('#rb').innerHTML = '<p class="empty">ইন্টারনেট সংযোগ নেই।</p>'; return; }
  const sel = resultsSel || { mode: 'exam', id: (EXAMS.slice().sort((a, b) => b.from - a.from)[0] || {}).id };
  resultsSel = null;
  const fillPick = mode => {
    $('#pick').innerHTML = mode === 'exam'
      ? (EXAMS.slice().sort((a, b) => b.from - a.from).map(e => '<option value="' + e.id + '">' + esc(e.title) + ' — ' + fmtDT(e.from) + '</option>').join('') || '<option value="">কোনো পরীক্ষা নেই</option>')
      : (STUDENTS.map(s => '<option value="' + esc(s.roll) + '">' + esc(s.roll) + ' — ' + esc(s.name) + '</option>').join('') || '<option value="">কোনো ছাত্র নেই</option>');
  };
  $('#mode').value = sel.mode; fillPick(sel.mode);
  $('#pick').value = sel.mode === 'exam' ? (sel.id || '') : (sel.roll || '');
  const go = () => ($('#mode').value === 'exam' ? examResults($('#pick').value) : studentResults($('#pick').value));
  $('#mode').onchange = () => { fillPick($('#mode').value); go(); };
  $('#pick').onchange = go;
  go();
}

async function examResults(id) {
  const host = $('#rb');
  const e = EXAMS.find(x => x.id === id);
  if (!e) { host.innerHTML = '<p class="empty">পরীক্ষা বেছে নিন।</p>'; return; }
  host.innerHTML = '<p class="empty">লোড হচ্ছে...</p>';
  let r;
  try { r = await A('a_results', { exam: id }); } catch (err) { host.innerHTML = '<p class="empty">ইন্টারনেট সংযোগ নেই।</p>'; return; }
  if (!r.ok) { host.innerHTML = '<p class="empty">' + esc(r.error) + '</p>'; return; }
  const done = r.results.filter(x => x.status === 'submitted').sort((a, b) => b.correct - a.correct || (a.submittedAt - a.startedAt) - (b.submittedAt - b.startedAt));
  const open = r.results.filter(x => x.status !== 'submitted');
  const have = new Set(r.results.map(x => x.roll));
  const eligible = STUDENTS.filter(s => s.active && (!levelsOf(s).length || levelsOf(s).indexOf(e.level) >= 0));
  const absent = eligible.filter(s => !have.has(s.roll));
  const avg = done.length ? Math.round(done.reduce((n, x) => n + pctOf(x.correct, x.total), 0) / done.length) : 0;
  let html = '<div class="summary" style="grid-template-columns:repeat(auto-fit,minmax(120px,1fr))"><div><b class="num">' + done.length + '</b><span class="small muted">জমা দিয়েছে</span></div><div><b class="num">' + open.length + '</b><span class="small muted">শুরু করেছে, জমা নেই</span></div><div><b class="num">' + absent.length + '</b><span class="small muted">দেয়নি</span></div><div><b class="num">' + avg + '%</b><span class="small muted">গড় স্কোর</span></div></div>';
  if (done.length) {
    html += '<h3 style="margin:18px 0 8px">স্কোর তালিকা</h3><div class="table-wrap"><table><thead><tr><th>#</th><th>রোল</th><th>নাম</th><th>স্কোর</th><th>%</th><th>Correct</th><th>Incorrect</th><th>Skip</th><th>সময় লেগেছে</th><th></th></tr></thead><tbody>' + done.map((x, i) =>
      '<tr><td class="num">' + (i + 1) + '</td><td class="num">' + esc(x.roll) + '</td><td>' + esc(x.name) + (x.submittedAt > x.deadline + 120000 ? ' <span class="tag soon">দেরিতে জমা</span>' : '') + '</td><td class="num"><b>' + x.correct + '/' + x.total + '</b></td><td class="num">' + pctOf(x.correct, x.total) + '%</td><td class="num">' + x.correct + '</td><td class="num">' + x.wrong + '</td><td class="num">' + x.skipped + '</td><td class="num">' + Math.max(1, Math.round((x.submittedAt - x.startedAt) / 60000)) + ' মি.</td><td class="actions"><button class="btn sm" data-a="rv" data-r="' + esc(x.roll) + '">রিভিউ</button><button class="btn sm" data-a="ro" data-r="' + esc(x.roll) + '">আবার খুলে দাও</button></td></tr>').join('') + '</tbody></table></div>';
  }
  if (open.length) {
    html += '<h3 style="margin:18px 0 8px">শুরু করেছে কিন্তু জমা পড়েনি</h3><div class="table-wrap"><table><tbody>' + open.map(x => '<tr><td class="num">' + esc(x.roll) + '</td><td>' + esc(x.name) + '</td><td class="small">শুরু ' + fmtDT(x.startedAt) + '</td><td class="actions"><button class="btn sm" data-a="ro" data-r="' + esc(x.roll) + '">আবার খুলে দাও</button></td></tr>').join('') + '</tbody></table></div>' +
      '<p class="small muted" style="margin-top:6px">নেটের সমস্যায় জমা না হলে ছাত্রের ফোন নেট পেলে নিজে জমা হয়ে যেতে পারে। অনেকক্ষণ পরও না হলে "আবার খুলে দাও" দিন।</p>';
  }
  if (absent.length) html += '<h3 style="margin:18px 0 8px">পরীক্ষা দেয়নি (' + absent.length + ')</h3><p class="small">' + absent.map(s => esc(s.name) + ' (' + esc(s.roll) + ')').join(' · ') + '</p>';
  html += '<h3 style="margin:22px 0 8px">কোন প্রশ্নে কতজন ভুল করেছে</h3><div id="qa"><p class="muted small">হিসাব হচ্ছে...</p></div>';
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
  if (!done.length) { host.innerHTML = '<p class="muted small">কেউ এখনো জমা দেয়নি।</p>'; return; }
  let items;
  try { items = await resolveQuestions(e.chapters, e.qids); } catch (err) { host.innerHTML = '<p class="muted small">প্রশ্ন নামানো যায়নি।</p>'; return; }
  const rows = items.map((it, i) => {
    let w = 0, s = 0;
    done.forEach(x => { const a = x.answers[it.key]; if (a == null) s++; else if (it.q && a !== it.q.a) w++; });
    return { i: i, it: it, w: w, s: s };
  }).sort((a, b) => b.w - a.w || b.s - a.s);
  const n = done.length;
  const draw = all => {
    host.innerHTML = '<div class="table-wrap"><table><thead><tr><th>প্রশ্ন</th><th style="width:34%">ভুল</th><th>স্কিপ</th></tr></thead><tbody>' + (all ? rows : rows.slice(0, 10)).map(r =>
      '<tr><td><span class="small muted">' + esc((((INFO[e.chapters[r.it.ci]] || {}).name) || '').split(':')[0]) + ' · প্রশ্ন ' + r.it.n + '</span><div class="small clip">' + (r.it.q ? r.it.q.q : 'প্রশ্নটি নেই') + '</div></td>' +
      '<td><div class="lab small"><b class="num">' + Math.round((r.w / n) * 100) + '%</b><span class="muted">' + r.w + ' জন</span></div><div class="bar"><i style="width:' + (r.w / n) * 100 + '%;background:var(--bad)"></i></div></td><td class="num">' + r.s + '</td></tr>').join('') + '</tbody></table></div>' +
      (rows.length > 10 ? '<p style="margin-top:8px"><button class="btn sm" id="more">' + (all ? 'কম দেখাও' : 'সব প্রশ্ন দেখো (' + rows.length + ')') + '</button></p>' : '');
    const m = $('#more'); if (m) m.onclick = () => draw(!all);
  };
  draw(false);
}

async function reviewDialog(e, x) {
  const d = dialog('<h3>' + esc(x.name) + ' (রোল ' + esc(x.roll) + ')</h3><p class="muted small">' + esc(e.title) + '</p><div id="rv" style="margin-top:6px"><p class="empty">লোড হচ্ছে...</p></div><div class="row"><button class="btn" data-x="1">বন্ধ করো</button></div>');
  d.style.maxWidth = 'min(94vw, 700px)'; d.style.maxHeight = '90vh'; d.style.overflow = 'auto';
  d.onclick = ev => { if (ev.target.closest('[data-x]')) d.close(); };
  try {
    const items = await resolveQuestions(e.chapters, e.qids);
    renderReview($('#rv', d), { chapters: e.chapters.map(p => (INFO[p] ? INFO[p].name : p)), items: items, answers: x.answers });
  } catch (err) { $('#rv', d).innerHTML = '<p class="empty">প্রশ্ন নামানো যায়নি।</p>'; }
}

function reopenDialog(e, x) {
  const d = dialog('<h3>আবার খুলে দেবেন?</h3><p>' + esc(x.name) + ' (রোল ' + esc(x.roll) + ') — ' + esc(e.title) + '</p><p class="small muted" style="margin:6px 0 10px">আগের চেষ্টা মুছে যাবে, ছাত্র নতুন করে পরীক্ষা দিতে পারবে। ঢোকার সময় শেষ হয়ে গেলে নিচে বাড়তি সময় দিন।</p>' +
    '<label class="field"><span>এই ছাত্রের জন্য ঢোকার সময় আরও (মিনিট)</span><input class="input num" id="ex" type="number" min="0" value="30"></label>' +
    '<div class="row"><button class="btn" data-x="1">বাদ দাও</button><button class="btn primary" data-ok="1">আবার খুলে দাও</button></div>');
  d.onclick = async ev => {
    if (ev.target.closest('[data-x]')) d.close();
    if (ev.target.closest('[data-ok]')) {
      const r = await A('a_reopen', { exam: e.id, roll: x.roll, extra: $('#ex', d).value || 0 });
      d.close();
      if (r.ok) { toast('ছাত্র আবার পরীক্ষা দিতে পারবে।'); examResults(e.id); } else toast(r.error);
    }
  };
}

async function studentResults(roll) {
  const host = $('#rb');
  const s = STUDENTS.find(x => x.roll === roll);
  if (!s) { host.innerHTML = '<p class="empty">ছাত্র বেছে নিন।</p>'; return; }
  host.innerHTML = '<p class="empty">লোড হচ্ছে...</p>';
  let r;
  try { r = await A('a_results', { roll: roll }); } catch (err) { host.innerHTML = '<p class="empty">ইন্টারনেট সংযোগ নেই।</p>'; return; }
  if (!r.ok) { host.innerHTML = '<p class="empty">' + esc(r.error) + '</p>'; return; }
  const ex = {}; r.exams.forEach(e => { ex[e.id] = e; });
  const rows = r.results.filter(x => x.status === 'submitted' && ex[x.examId]).sort((a, b) => b.submittedAt - a.submittedAt);
  if (!rows.length) { host.innerHTML = '<p class="empty">' + esc(s.name) + ' এখনো কোনো পরীক্ষা দেয়নি।</p>'; return; }
  const subs = rows.map(x => ex[x.examId].subject).filter((v, i, a) => a.indexOf(v) === i);
  let selS = 'all';
  const draw = () => {
    const rs = rows.filter(x => selS === 'all' || ex[x.examId].subject === selS);
    const pcts = rs.map(x => pctOf(x.correct, x.total));
    host.innerHTML = '<div class="chips">' + [['all', 'সব বিষয়']].concat(subs.map(v => [v, SUBJ[v] || v])).map(c => '<button class="chip" data-s="' + esc(c[0]) + '" aria-pressed="' + (c[0] === selS) + '">' + esc(c[1]) + '</button>').join('') + '</div>' +
      '<div class="summary"><div><b class="num">' + rs.length + '</b><span class="small muted">পরীক্ষা</span></div><div><b class="num">' + Math.round(pcts.reduce((a, b) => a + b, 0) / (pcts.length || 1)) + '%</b><span class="small muted">গড় স্কোর</span></div><div><b class="num">' + Math.max.apply(null, pcts) + '%</b><span class="small muted">সর্বোচ্চ</span></div></div>' +
      '<div class="table-wrap" style="margin-top:12px"><table><thead><tr><th>পরীক্ষা</th><th>তারিখ</th><th>স্কোর</th><th>Correct</th><th>Incorrect</th><th>Skip</th><th></th></tr></thead><tbody>' + rs.map(x => '<tr><td>' + esc(ex[x.examId].title) + '<div class="small muted">' + esc(SUBJ[ex[x.examId].subject] || '') + '</div></td><td class="small">' + fmtDate(x.submittedAt) + '</td><td class="num"><b>' + x.correct + '/' + x.total + '</b> (' + pctOf(x.correct, x.total) + '%)</td><td class="num">' + x.correct + '</td><td class="num">' + x.wrong + '</td><td class="num">' + x.skipped + '</td><td class="actions"><button class="btn sm" data-rv="' + x.examId + '">রিভিউ</button></td></tr>').join('') + '</tbody></table></div>';
  };
  draw();
  host.onclick = ev => {
    const c = ev.target.closest('[data-s]');
    if (c) { selS = c.dataset.s; draw(); return; }
    const b = ev.target.closest('[data-rv]');
    if (b) { const x = rows.find(y => y.examId === b.dataset.rv); reviewDialog(ex[x.examId], { name: s.name, roll: s.roll, answers: x.answers }); }
  };
}

/* ---------- শুরু ---------- */
(async function init() {
  let pw = '';
  try { pw = sessionStorage.getItem(APW_KEY) || ''; } catch (e) { /* কিছু না */ }
  if (pw) { const r = await enter(pw); if (r !== true) showLogin(r); } else showLogin();
})();
