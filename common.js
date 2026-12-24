'use strict';
/* শেয়ার্ড কোড: ছাত্র ও অ্যাডমিন দুই পাতাই ব্যবহার করে */
const CFG = window.APP_CONFIG;
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

/* ---- সার্ভারের ঘড়ির সাথে মেলানো ---- */
let skew = 0;
const nowMs = () => Date.now() + skew;

async function api(params) {
  const r = await fetch(CFG.API_URL + '?' + new URLSearchParams(params).toString());
  const j = await r.json();
  if (j && j.now) skew = j.now - Date.now();
  return j;
}

/* ---- dates (Asia/Dhaka) ---- */
const _o = { timeZone: 'Asia/Dhaka' };
const _d = new Intl.DateTimeFormat('en-GB', Object.assign({ day: '2-digit', month: 'short', year: 'numeric' }, _o));
const _t = new Intl.DateTimeFormat('en-US', Object.assign({ hour: '2-digit', minute: '2-digit', hour12: true }, _o));
const _k = new Intl.DateTimeFormat('en-GB', Object.assign({ day: '2-digit', month: '2-digit', year: 'numeric' }, _o));
const fmtDate = ms => _d.format(new Date(ms)).replace(/ (\d{4})$/, ', $1');
const fmtTime = ms => _t.format(new Date(ms));
const fmtDT = ms => fmtDate(ms) + ' ' + fmtTime(ms);
const fmtRange = (a, b) => (_k.format(new Date(a)) === _k.format(new Date(b)) ? fmtDate(a) + ' ' + fmtTime(a) + ' to ' + fmtTime(b) : fmtDT(a) + ' to ' + fmtDT(b));
function fmtLeft(ms) {
  const m = Math.max(0, Math.ceil(ms / 60000));
  if (m < 60) return m + ' min';
  if (m < 1440) return Math.floor(m / 60) + ' h' + (m % 60 ? ' ' + (m % 60) + ' min' : '');
  const d = Math.floor(m / 1440), h = Math.floor((m % 1440) / 60);
  return d + ' day' + (d > 1 ? 's' : '') + (h ? ' ' + h + ' h' : '');
}
const bnDigits = n => String(n).replace(/\d/g, d => '০১২৩৪৫৬৭৮৯'[d]).replace('.', '.');
const fmtMarks = n => String(Math.round(n * 100) / 100);
/* datetime-local এর মান (ঢাকার সময়) <-> মিলিসেকেন্ড */
function localToMs(v) { return v ? new Date(v + ':00+06:00').getTime() : 0; }
function msToLocal(ms) {
  const d = new Date(ms + 6 * 3600000);
  return d.toISOString().slice(0, 16);
}

/* ---- প্রশ্নভান্ডার ---- */
const bankCache = {};
/* Corrected answers made by the teacher ("path#n" -> option index). Each portal sets fixesLoader. */
let FIXES = {}, fixesLoader = async () => ({}), fixesP = null;
function fixesReady() { if (!fixesP) fixesP = Promise.resolve().then(fixesLoader).then(f => { FIXES = f || {}; }).catch(() => { fixesP = null; }); return fixesP; }
function applyFix(path, q) {
  const f = FIXES[path + '#' + q.n];
  if (f === 0 || f === 1 || f === 2 || f === 3) { if (q.a0 === undefined) q.a0 = q.a; q.a = f; q.fixed = 1; }
  else if (q.a0 !== undefined) { q.a = q.a0; delete q.fixed; }
}
function chapterFile(path) {
  if (!bankCache[path]) {
    bankCache[path] = Promise.all([fetch(path.replace(/\//g, '-') + '.json', { cache: 'no-cache' }), fixesReady()])
      .then(x => { if (!x[0].ok) throw new Error('bank ' + path); return x[0].json(); })
      .then(j => { const m = {}; j.questions.forEach(q => { applyFix(path, q); m[q.n] = q; }); return m; })
      .catch(e => { delete bankCache[path]; throw e; });
  }
  return bankCache[path];
}
let bankIndexP = null;
function bankIndex() {
  if (!bankIndexP) {
    bankIndexP = fetch('bank-index.json', { cache: 'no-cache' }).then(r => r.json()).catch(e => { bankIndexP = null; throw e; });
  }
  return bankIndexP;
}
function chapterInfo(index) {
  const m = {};
  index.levels.forEach(l => l.subjects.forEach(s => s.chapters.forEach(c => { m[c.path] = { level: l.name, subject: s.name, name: c.name, count: c.count }; })));
  return m;
}
async function resolveQuestions(chapters, qids) {
  const maps = await Promise.all(chapters.map(chapterFile));
  return qids.map(k => {
    const [ci, n] = k.split('.').map(Number);
    return { key: k, ci: ci, n: n, q: (maps[ci] && maps[ci][n]) || null };
  });
}
function shuffle(a) {
  const r = a.slice();
  for (let i = r.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [r[i], r[j]] = [r[j], r[i]]; }
  return r;
}

/* প্রশ্ন ও অপশন এলোমেলো করা — উদ্দীপক-ভিত্তিক প্রশ্নগুলো একসাথে (ক্রমানুসারে) থাকে */
function stimOf_(h) {
  const i = String(h || '').lastIndexOf('<br>');
  return i < 0 ? '' : h.slice(0, i);
}
function sharedStim_(a, b) {
  if (!a || !b) return false;
  const x = String(a.q.q || ''), y = String(b.q.q || '');
  let n = 0; const m = Math.min(x.length, y.length);
  while (n < m && x[n] === y[n]) n++;
  const p = x.slice(0, n), cut = p.lastIndexOf('<br>');
  if (cut < 0) return false;
  const pre = p.slice(0, cut).replace(/<[^>]*>/g, '').trim();
  const hasImg = /<img/.test(p.slice(0, cut));
  return pre.length >= 4 || hasImg;
}
function groupedOrder(items) {
  const groups = []; let prev = null;
  items.forEach(it => {
    if (prev && prev.ci === it.ci && it.n === prev.n + 1 && sharedStim_(prev, it)) groups[groups.length - 1].push(it.key);
    else groups.push([it.key]);
    prev = it;
  });
  const out = []; shuffle(groups).forEach(g => g.forEach(k => out.push(k)));
  return out;
}
function optPerm(q) {
  const fixed = (q.o || []).some(t => /সবগুলো|সবকয়টি|কোনোটিই নয়|কোনটিই নয়|all of the above|none of the above/i.test(String(t).replace(/<[^>]*>/g, '')));
  return fixed ? [0, 1, 2, 3] : shuffle([0, 1, 2, 3]);
}

/* ---- ডায়ালগ ---- */
function dialog(html, cls) {
  const d = document.createElement('dialog');
  if (cls) d.className = cls;
  d.innerHTML = html;
  document.body.appendChild(d);
  d.addEventListener('close', () => d.remove());
  d.showModal();
  return d;
}
function confirmBox(title, body, ok, cancel) {
  return new Promise(res => {
    const d = dialog('<h3>' + esc(title) + '</h3><div>' + body + '</div><div class="row"><button class="btn" data-v="0">' + esc(cancel || 'Cancel') +
      '</button><button class="btn primary" data-v="1">' + esc(ok || 'OK') + '</button></div>');
    d.addEventListener('click', e => {
      const b = e.target.closest('button[data-v]');
      if (b) { d.dataset.r = b.dataset.v; d.close(); }
    });
    d.addEventListener('close', () => res(d.dataset.r === '1'));
  });
}
let toastT = null;
function toast(msg) {
  let t = $('.toast');
  if (!t) { t = document.createElement('div'); t.className = 'toast'; t.setAttribute('role', 'status'); document.body.appendChild(t); }
  t.textContent = msg; t.hidden = false;
  clearTimeout(toastT); toastT = setTimeout(() => { t.hidden = true; }, 2600);
}

/* ---- review list (student, teacher) ----
   ctx = { chapters:[names], items:[{key,ci,n,q}], answers:{key:idx}, noAnswerMark:bool } */
function reviewStats(ctx) {
  const rows = ctx.items.map((it, i) => {
    const chosen = it.q && ctx.answers[it.key] != null ? ctx.answers[it.key] : null;
    let st = 's';
    if (it.q && chosen !== null) st = chosen === it.q.a ? 'c' : 'w';
    return { i: i, it: it, chosen: chosen, st: st };
  });
  const c = rows.filter(r => r.st === 'c').length, w = rows.filter(r => r.st === 'w').length;
  return { rows: rows, correct: c, wrong: w, skipped: rows.length - c - w, total: rows.length };
}

function renderReview(host, ctx) {
  const S = reviewStats(ctx);
  let html = '<div class="omr">' + S.rows.map(r => '<button class="bub ' + r.st + '" data-go="' + r.i + '" aria-label="Question ' + (r.i + 1) + '">' + (r.i + 1) + '</button>').join('') + '</div>';
  html += '<div class="legend">Green = correct · Red = wrong · Grey = skipped. Tap a number to jump.</div>';
  html += '<div class="review-buttons" role="group" aria-label="Filter">' +
    [['all', 'All'], ['c', 'Correct'], ['w', 'Incorrect'], ['s', 'Skip']]
      .map((f, i) => '<button class="chip" data-f="' + f[0] + '" aria-pressed="' + (i === 0) + '">' + f[1] + '</button>').join('') + '</div>';
  html += '<div class="qlist">' + S.rows.map(r => {
    const q = r.it.q;
    if (!q) return '<div class="qblock" data-st="s" id="rq' + r.i + '"><div class="qhead"><div class="qno">' + (r.i + 1) + '.</div><div class="qtext muted">This question is no longer available.</div></div></div>';
    const opts = q.o.map((o, k) => {
      let cls = 'opt', note = '';
      if (k === q.a) { cls += ' right'; note = r.chosen === k ? 'Your answer' : 'Correct answer'; }
      else if (k === r.chosen) { cls += ' wrong'; note = 'Your answer'; }
      return '<div class="' + cls + '"><span>' + o + '</span>' + (note && !ctx.noAnswerMark ? '<span class="note">' + note + '</span>' : (note === 'Correct answer' ? '<span class="note">' + note + '</span>' : '')) + '</div>';
    }).join('');
    return '<div class="qblock" data-st="' + r.st + '" id="rq' + r.i + '"><div class="qhead"><div class="qno num">' + (r.i + 1) + '.</div><div class="qtext">' + q.q + '</div></div><div class="opts">' + opts + '</div></div>';
  }).join('') + '</div>';
  host.innerHTML = html;
  host.onclick = e => {
    const g = e.target.closest('[data-go]');
    if (g) { const el = $('#rq' + g.dataset.go, host); if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' }); return; }
    const f = e.target.closest('[data-f]');
    if (f) {
      $$('[data-f]', host).forEach(b => b.setAttribute('aria-pressed', String(b === f)));
      $$('.qblock', host).forEach(b => { b.hidden = !(f.dataset.f === 'all' || b.dataset.st === f.dataset.f); });
    }
  };
  return S;
}

/* subject English name (falls back to the bank name) */
let SUBJ_EN = {};
function subjName(id) { return SUBJ_EN[id] || id; }

/* marks */
function calcMarks(ex, c, w) { return Math.round((c * ex.mpq - w * ex.neg) * 100) / 100; }

/* ---- light / dark mode (default: light) ---- */
const THEME_KEY = 'mcq.theme';
function themeCurrent() { try { return localStorage.getItem(THEME_KEY) === 'dark' ? 'dark' : 'light'; } catch (e) { return 'light'; } }
function themeApply(t) { document.documentElement.setAttribute('data-theme', t); }
function themeToggle() { const t = themeCurrent() === 'dark' ? 'light' : 'dark'; try { localStorage.setItem(THEME_KEY, t); } catch (e) { /* ok */ } themeApply(t); return t; }
themeApply(themeCurrent());

/* ---- icons ---- */
const IC = {
  menu: '<svg viewBox="0 0 24 24"><path d="M4 6h16M4 12h16M4 18h16"/></svg>',
  close: '<svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg>',
  bell: '<svg viewBox="0 0 24 24"><path d="M6 9a6 6 0 0 1 12 0c0 6 2 7 2 7H4s2-1 2-7"/><path d="M10 20a2 2 0 0 0 4 0"/></svg>',
  user: '<svg viewBox="0 0 24 24"><circle cx="12" cy="8" r="4"/><path d="M4 21c1-4 4-6 8-6s7 2 8 6"/></svg>',
  chev: '<svg class="chev" viewBox="0 0 24 24"><path d="M6 9l6 6 6-6"/></svg>',
  chevr: '<svg class="chev" viewBox="0 0 24 24" style="transform:none"><path d="M9 6l6 6-6 6"/></svg>',
  up: '<svg viewBox="0 0 24 24"><path d="M6 15l6-6 6 6"/></svg>',
  home: '<svg viewBox="0 0 24 24"><rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/></svg>',
  live: '<svg viewBox="0 0 24 24"><rect x="4" y="3" width="16" height="18" rx="2"/><path d="M8 8h8M8 12h8M8 16h5"/></svg>',
  prev: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>',
  perf: '<svg viewBox="0 0 24 24"><path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/></svg>',
  mode: '<svg viewBox="0 0 24 24"><path d="M20 14A8 8 0 0 1 10 4a8 8 0 1 0 10 10z"/></svg>',
  out: '<svg viewBox="0 0 24 24"><path d="M9 4H5v16h4M16 8l4 4-4 4M20 12H9"/></svg>',
  plus: '<svg viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg>',
  people: '<svg viewBox="0 0 24 24"><circle cx="9" cy="8" r="3.5"/><path d="M2 20c1-4 4-5.5 7-5.5s6 1.5 7 5.5M16 4.5a3.5 3.5 0 0 1 0 7M18 15c2 .8 3.5 2.4 4 5"/></svg>',
  list: '<svg viewBox="0 0 24 24"><path d="M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01"/></svg>',
  send: '<svg viewBox="0 0 24 24"><path d="M22 2L11 13M22 2l-7 20-4-9-9-4z"/></svg>'
};

/* Bengali instructions for the exam (depends on the exam's own settings) */
function instructionsBn(ex) {
  const n = bnDigits(ex.count), m = bnDigits(fmtMarks(ex.mpq)), f = bnDigits(fmtMarks(ex.full)), t = bnDigits(ex.minutes);
  const l = [];
  l.push('নিচের "Start Exam" বোতামে ক্লিক করার সাথে সাথেই পরীক্ষার টাইমার চালু হয়ে যাবে।');
  l.push('মোট প্রশ্ন ' + n + 'টি, প্রতিটি প্রশ্নের মান ' + m + ' নম্বর। পূর্ণমান ' + f + '। পরীক্ষার সময় ' + t + ' মিনিট।');
  l.push('প্রতিটি প্রশ্নের চারটি উত্তরের মধ্যে একটিই সঠিক।');
  l.push(ex.neg > 0 ? 'প্রতিটি ভুল উত্তরের জন্য ' + bnDigits(fmtMarks(ex.neg)) + ' নম্বর কাটা যাবে।' : 'ভুল উত্তরে নম্বর কাটা যাবে না।');
  l.push(ex.lock ? 'একবার উত্তর বাছাই করলে আর বদলানো যাবে না, তাই ভেবেচিন্তে উত্তর দিন।' : 'জমা দেওয়ার আগে পর্যন্ত যতবার ইচ্ছা উত্তর বদলানো যাবে।');
  l.push('উত্তর না দিলে সেই প্রশ্নের জন্য কোনো নম্বর পাওয়া যাবে না।');
  l.push('সময় শেষ হলে দেওয়া উত্তরগুলো নিজে থেকেই জমা হয়ে যাবে। চাইলে আগেই "Submit" চাপা যাবে, তবে একবার জমা দিলে আর পরীক্ষা দেওয়া যাবে না।');
  l.push('পরীক্ষা চলার সময় পাতা ছেড়ে বের হয়ে গেলেও সময় চলতে থাকবে। ফিরে এসে "Resume Exam" চাপলে আগের উত্তরসহ চালিয়ে যেতে পারবেন।');
  l.push('ইন্টারনেট সংযোগ চলে গেলে উত্তর নিজে থেকেই জমা হয়ে যাবে, তাই পরীক্ষার সময় ইন্টারনেট চালু রাখুন।');
  l.push('সঠিক উত্তর, রিভিউ, সর্বোচ্চ নম্বর ও মেধাস্থান পরীক্ষার সময়সীমা শেষ হওয়ার পর দেখা যাবে।');
  return l;
}

/* ---- small helper ---- */
function examTitleParts(ex, info) {
  const subj = ex.chapters.map(p => info[p] ? info[p].subject : '').filter((v, i, a) => v && a.indexOf(v) === i);
  return subj.join(', ');
}
