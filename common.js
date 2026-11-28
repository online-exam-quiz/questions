'use strict';
/* শেয়ার্ড কোড: ছাত্র ও অ্যাডমিন দুই পাতাই ব্যবহার করে */
const CFG = window.APP_CONFIG;
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const LETTERS = ['a', 'b', 'c', 'd'];

/* ---- সার্ভারের ঘড়ির সাথে মেলানো ---- */
let skew = 0;
const nowMs = () => Date.now() + skew;

async function api(params) {
  const r = await fetch(CFG.API_URL + '?' + new URLSearchParams(params).toString());
  const j = await r.json();
  if (j && j.now) skew = j.now - Date.now();
  return j;
}

/* ---- তারিখ ---- */
const bnNum = n => new Intl.NumberFormat('bn-BD', { useGrouping: false }).format(n);
const hmParts = new Intl.DateTimeFormat('en-US', { timeZone: 'Asia/Dhaka', hourCycle: 'h23', hour: 'numeric', minute: 'numeric' });
const dmFmt = new Intl.DateTimeFormat('bn-BD', { timeZone: 'Asia/Dhaka', day: 'numeric', month: 'long' });
const dateFmt = new Intl.DateTimeFormat('bn-BD', { timeZone: 'Asia/Dhaka', day: 'numeric', month: 'long', year: 'numeric' });
function dayPart(h) { return h < 4 ? 'রাত' : h < 6 ? 'ভোর' : h < 12 ? 'সকাল' : h < 15 ? 'দুপুর' : h < 17 ? 'বিকাল' : h < 19 ? 'সন্ধ্যা' : 'রাত'; }
function fmtDT(ms) {
  const d = new Date(ms), p = {};
  hmParts.formatToParts(d).forEach(x => { p[x.type] = x.value; });
  const h = Number(p.hour), m = Number(p.minute);
  return dmFmt.format(d) + ', ' + dayPart(h) + ' ' + bnNum(h % 12 || 12) + ':' + bnNum(m).padStart(2, '০');
}
const fmtDate = ms => dateFmt.format(new Date(ms));
function fmtLeft(ms) {
  const m = Math.max(0, Math.ceil(ms / 60000));
  if (m < 60) return bnNum(m) + ' মিনিট';
  if (m < 1440) return bnNum(Math.floor(m / 60)) + ' ঘণ্টা' + (m % 60 ? ' ' + bnNum(m % 60) + ' মিনিট' : '');
  return bnNum(Math.floor(m / 1440)) + ' দিন';
}
/* datetime-local এর মান (ঢাকার সময়) <-> মিলিসেকেন্ড */
function localToMs(v) { return v ? new Date(v + ':00+06:00').getTime() : 0; }
function msToLocal(ms) {
  const d = new Date(ms + 6 * 3600000);
  return d.toISOString().slice(0, 16);
}

/* ---- প্রশ্নভান্ডার ---- */
const bankCache = {};
function chapterFile(path) {
  if (!bankCache[path]) {
    bankCache[path] = fetch(path.replace(/\//g, '-') + '.json', { cache: 'no-cache' })
      .then(r => { if (!r.ok) throw new Error('bank ' + path); return r.json(); })
      .then(j => { const m = {}; j.questions.forEach(q => { m[q.n] = q; }); return m; })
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
    const d = dialog('<h3>' + esc(title) + '</h3><div>' + body + '</div><div class="row"><button class="btn" data-v="0">' + esc(cancel || 'ফিরে যাও') +
      '</button><button class="btn primary" data-v="1">' + esc(ok || 'ঠিক আছে') + '</button></div>');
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

/* ---- রিভিউ (ছাত্র, অ্যাডমিন, পরীক্ষার পরপর — সবখানে একই) ----
   ctx = { chapters:[নাম...], items:[{key,ci,n,q}], answers:{key:idx} } */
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
  const pct = S.total ? Math.round((S.correct / S.total) * 100) : 0;
  let html = '<div class="result"><p>Quiz Finished! (' + pct + '%)</p><p>Correct Answers: ' + S.correct + '</p><p>Wrong Answers: ' + S.wrong + '</p><p>Skipped: ' + S.skipped + '</p></div>';
  html += '<div class="omr">' + S.rows.map(r => '<button class="bub ' + r.st + '" data-go="' + r.i + '" aria-label="প্রশ্ন ' + (r.i + 1) + '">' + (r.i + 1) + '</button>').join('') + '</div>';
  html += '<div class="legend">সবুজ = সঠিক · লাল = ভুল · ধূসর = স্কিপ। নম্বর চাপলে প্রশ্নে যাবে।</div>';

  if (ctx.chapters.length > 1) {
    const per = ctx.chapters.map((name, ci) => {
      const rs = S.rows.filter(r => r.it.ci === ci);
      const ok = rs.filter(r => r.st === 'c').length;
      return { name: name, ok: ok, n: rs.length };
    });
    html += '<div class="bars">' + per.map(p => '<div class="bar-row"><div class="lab"><span>' + esc(p.name) + '</span><b class="num">' + p.ok + '/' + p.n +
      '</b></div><div class="bar"><i style="width:' + (p.n ? (p.ok / p.n) * 100 : 0) + '%"></i></div></div>').join('') + '</div>';
  }
  html += '<div class="review-buttons" role="group" aria-label="ফিল্টার">' +
    [['all', 'All'], ['c', 'Correct'], ['w', 'Incorrect'], ['s', 'Skip']]
      .map((f, i) => '<button class="chip" data-f="' + f[0] + '" aria-pressed="' + (i === 0) + '">' + f[1] + '</button>').join('') + '</div>';

  html += '<div class="qlist">' + S.rows.map(r => {
    const q = r.it.q;
    if (!q) return '<div class="qblock" data-st="s" id="rq' + r.i + '"><div class="qhead"><div class="qno">' + (r.i + 1) + '.</div><div class="qtext muted">প্রশ্নটি আর পাওয়া যায় না।</div></div></div>';
    const opts = q.o.map((o, k) => {
      let cls = 'opt', note = '';
      if (k === q.a) { cls += ' right'; note = r.chosen === k ? 'আপনার উত্তর' : 'সঠিক উত্তর'; }
      else if (k === r.chosen) { cls += ' wrong'; note = 'আপনার উত্তর'; }
      return '<div class="' + cls + '"><span>' + o + '</span>' + (note ? '<span class="note">' + note + '</span>' : '') + '</div>';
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

/* ---- ছোট সহায়ক ---- */
function examTitleParts(ex, info) {
  const subj = ex.chapters.map(p => info[p] ? info[p].subject : '').filter((v, i, a) => v && a.indexOf(v) === i);
  return subj.join(', ');
}


/* ---- আলো/অন্ধকার মোড ---- */
(function () {
  const KEY = 'mcq.theme';
  function saved() { try { return localStorage.getItem(KEY); } catch (e) { return null; } }
  function current() { return saved() || (window.matchMedia && matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'); }
  function apply(t) { document.documentElement.setAttribute('data-theme', t); const b = document.getElementById('themeBtn'); if (b) b.textContent = t === 'dark' ? '☀ Light' : '☾ Dark'; }
  apply(current());
  window.mountThemeButton = function () {
    if (document.getElementById('themeBtn')) return;
    const b = document.createElement('button');
    b.id = 'themeBtn'; b.className = 'btn sm'; b.type = 'button';
    
    b.onclick = function () { const t = current() === 'dark' ? 'light' : 'dark'; try { localStorage.setItem(KEY, t); } catch (e) {} apply(t); };
    const w = document.createElement('div'); w.className = 'themebar'; w.appendChild(b); document.body.insertBefore(w, document.body.firstChild); apply(current());
  };
  document.addEventListener('DOMContentLoaded', window.mountThemeButton);
})();
