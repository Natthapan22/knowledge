/* Diamante Knowledge Hub — app.js
 * Zero-build SPA: hash routing (#/ , #/lesson/<slug>, #/category/<slug>), loads ./data/manifest.json + ./data/lessons/*.json
 * Daily update = add 1 lesson JSON + 1 entry in manifest.lessons[]. All paths are relative (works under /knowledge/).
 */
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const app = $('#app');
const store = {
  get(k, d) { try { const v = localStorage.getItem('kh.' + k); return v ? JSON.parse(v) : d; } catch { return d; } },
  set(k, v) { try { localStorage.setItem('kh.' + k, JSON.stringify(v)); } catch {} }
};
const esc = (s = '') => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const stripTags = (s = '') => String(s).replace(/<[^>]*>/g, '');
// rich text: lesson JSON may contain <b>, <small>, <br>, <code> — allow only those
const linkify = h => h.replace(/(?:<code>)?(https?:\/\/[^\s<]+?)(?:<\/code>)?(?=[.,)]?(?:\s|<|$))/g, (m, u) => '<a class="src-link" href="' + u + '" target="_blank" rel="noopener noreferrer">' + (/youtube\.com|youtu\.be/.test(u) ? '▶️ ' : '🔗 ') + u.replace(/^https?:\/\/(www\.)?/, '') + '</a>');
const rich = (s = '') => linkify(esc(s).replace(/&lt;(\/?)(b|small|br|code|em)&gt;/g, '<$1$2>'));
const todayKey = () => { const d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };

let manifest = null; const lessons = new Map(); let state = { q: '', cat: 'ทั้งหมด' };
let sceneHandle = null; let cleanup = [];

/* ---------- progress / streak ---------- */
function markActivity() { const days = new Set(store.get('days', [])); days.add(todayKey()); store.set('days', [...days].sort().slice(-400)); }
function streak() {
  const days = new Set(store.get('days', [])); let n = 0; const d = new Date();
  if (!days.has(todayKey())) d.setDate(d.getDate() - 1);
  for (;;) { const k = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); if (days.has(k)) { n++; d.setDate(d.getDate() - 1); } else break; }
  return n;
}
const readMap = () => store.get('read', {});
const quizMap = () => store.get('quiz', {});
function updateChip() { $('#streakChip').innerHTML = '🔥 <b>' + streak() + '</b> วัน'; }

/* ---------- theme ---------- */
function applyThemeIcon() { $('#themeBtn').textContent = document.documentElement.dataset.theme === 'light' ? '☀️' : '🌙'; }
$('#themeBtn').addEventListener('click', () => {
  const t = document.documentElement.dataset.theme === 'light' ? 'dark' : 'light';
  document.documentElement.dataset.theme = t; store.set('theme', t); try { localStorage.setItem('kh.theme', t); } catch {}
  applyThemeIcon(); toast(t === 'light' ? '☀️ โหมดกระดาษอุ่น อ่านกลางวันสบายตา' : '🌙 โหมดอวกาศ');
});
// store.set stringifies; index.html reads raw value → keep raw
(function fixTheme() { try { const raw = localStorage.getItem('kh.theme'); if (raw && raw.startsWith('"')) localStorage.setItem('kh.theme', JSON.parse(raw)); } catch {} })();

let toastT; function toast(msg) { const t = $('#toast'); t.textContent = msg; t.classList.add('show'); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('show'), 2200); }

/* ---------- data ---------- */
async function loadAll() {
  const res = await fetch('./data/manifest.json', { cache: 'no-cache' });
  if (!res.ok) throw new Error('manifest ' + res.status);
  manifest = await res.json();
  manifest.lessons.sort((a, b) => (b.date + b.id).localeCompare(a.date + a.id));
  await Promise.all(manifest.lessons.map(async m => {
    try { const r = await fetch('./' + (m.file || ('data/lessons/' + m.id + '.json'))); if (r.ok) { const l = await r.json(); l._text = indexText(l); lessons.set(m.slug, l); } } catch (e) { console.warn('lesson load failed', m.id, e); }
  }));
}
function indexText(l) {
  const parts = [l.title, l.subtitle, l.category, ...(l.tags || []), ...(l.tldr || [])];
  for (const s of l.sections || []) { parts.push(s.heading, s.summary); for (const b of s.blocks || []) parts.push(JSON.stringify(b)); }
  for (const g of l.glossary || []) parts.push(g.term, g.simpleThai, g.example);
  return stripTags(parts.join(' \n ')).toLowerCase();
}
const catColor = name => (manifest.categories.find(c => c.name === name) || {}).color || '#818cf8';
// defensive fallbacks: a lesson missing icon/accentColor (e.g. 89–97 before the 2026-12-18 fix) must never render the text "undefined"
const catIcon = name => (manifest.categories.find(c => c.name === name) || {}).icon || '📚';
const lIcon = m => m.icon || catIcon(m.category);
const lColor = m => m.accentColor || catColor(m.category);

/* ---------- router ---------- */
function route() {
  cleanup.forEach(f => { try { f(); } catch {} }); cleanup = [];
  const h = location.hash.replace(/^#\/?/, '');
  const m = h.match(/^lesson\/([^/?#]+)(?:\/(.+))?/);
  const c = h.match(/^category\/([^/?#]+)/);
  let active = null;
  if (m && lessons.has(decodeURIComponent(m[1]))) { const l = lessons.get(decodeURIComponent(m[1])); renderLesson(l, m[2]); active = l.category; }
  else if (c) active = renderCategory(decodeURIComponent(c[1]));
  else renderHome();
  renderCatNav(active);
  updateChip();
}
window.addEventListener('hashchange', route);
window.addEventListener('resize', () => { if (manifest) document.documentElement.style.setProperty('--head-h', $('.site-head').offsetHeight + 'px'); });

/* ---------- category navbar ---------- */
const CAT_LABEL = { 'AI & Automation': 'AI Agent', 'Security': 'Security', 'Marketing & Ads': 'Marketing', 'DevOps & Cloud': 'DevOps', 'Backend & Data': 'Backend & Data', 'Career & Business': 'Career & Business', 'Testing & QA': 'Testing & QA' };
const CAT_SLUG = { 'AI & Automation': 'ai-agent', 'Security': 'security', 'Marketing & Ads': 'marketing', 'DevOps & Cloud': 'devops', 'Backend & Data': 'backend-data', 'Career & Business': 'career-business', 'Testing & QA': 'testing-qa' };
const catLabel = name => CAT_LABEL[name] || name;
// slug: known map, else ascii slug of the name, else the name itself (URL-encoded) so any new category works
function catSlug(name) { if (CAT_SLUG[name]) return CAT_SLUG[name]; const s = String(name).toLowerCase().replace(/&/g, ' ').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, ''); return s || String(name).trim().replace(/\s+/g, '-'); }
// manifest.categories first, then any lesson category missing from it
function catList() {
  const out = [...(manifest.categories || [])];
  for (const l of manifest.lessons) if (l.category && !out.some(c => c.name === l.category)) out.push({ name: l.category, color: l.accentColor, icon: l.icon });
  return out;
}
const catCount = name => manifest.lessons.filter(l => l.category === name).length;
function renderCatNav(active) {
  const nav = $('#catNav'); if (!nav) return;
  const tab = (href, name, icon, label, n, color) => '<a class="cat-tab' + (active === name ? ' active' : '') + '" href="' + href + '" style="--c:' + color + '"' + (active === name ? ' aria-current="page"' : '') + '><span class="ic">' + icon + '</span>' + esc(label) + '<span class="n">' + n + '</span></a>';
  nav.innerHTML = '<div class="catnav-in">' + tab('#/', null, '✨', 'ทั้งหมด', manifest.lessons.length, '#818cf8') +
    catList().map(c => tab('#/category/' + encodeURIComponent(catSlug(c.name)), c.name, c.icon || '📚', catLabel(c.name), catCount(c.name), c.color || '#818cf8')).join('') + '</div>';
  document.documentElement.style.setProperty('--head-h', $('.site-head').offsetHeight + 'px');
  const a = $('.cat-tab.active', nav);
  if (a) { const nr = nav.getBoundingClientRect(), ar = a.getBoundingClientRect(); nav.scrollLeft += ar.left - nr.left - (nav.clientWidth - ar.width) / 2; }
}
function renderCategory(slug) {
  if (sceneHandle) { sceneHandle.dispose(); sceneHandle = null; }
  setProgress(0);
  const c = catList().find(x => catSlug(x.name) === slug || x.name === slug);
  if (!c) {
    app.innerHTML = '<div class="view"><div class="empty" style="margin-top:40px">ไม่พบหมวดหมู่นี้ 😢<br><a href="#/">← กลับหน้าคลังความรู้</a></div></div>';
    window.scrollTo(0, 0); return false;
  }
  const items = manifest.lessons.filter(l => l.category === c.name); const read = readMap(); const readN = items.filter(l => read[l.id]).length;
  app.innerHTML = '<div class="view"><section class="cat-head" style="--c:' + (c.color || '#818cf8') + '"><a class="back" href="#/">← กลับหน้าคลังความรู้</a>' +
    '<div class="cat-head-row"><span class="icon">' + (c.icon || '📚') + '</span><div><h1>' + esc(catLabel(c.name)) + '</h1><p>' + esc(c.name) + ' · ' + items.length + ' บทเรียน · อ่านแล้ว ' + readN + '/' + items.length + '</p></div></div></section>' +
    '<div class="section-title"><h2>บทเรียนในหมวดนี้</h2><span>ใหม่ล่าสุดก่อน</span></div>' +
    '<div class="grid" id="grid">' + (items.length ? items.map((m, i) => cardHtml(m, i)).join('') : '<div class="empty">ยังไม่มีบทเรียนในหมวดนี้ เร็ว ๆ นี้ ✨</div>') + '</div></div>';
  window.scrollTo(0, 0);
  const grid = $('#grid'); bindTilt($$('.lcard', grid)); observeReveal($$('.reveal', grid));
  return c.name;
}

/* ---------- home ---------- */
function renderHome() {
  setProgress(0);
  const list = manifest.lessons; const read = readMap(); const quiz = quizMap();
  const readN = list.filter(l => read[l.id]).length; const pct = list.length ? Math.round(readN / list.length * 100) : 0;
  const quizAvg = (() => { const v = Object.values(quiz).filter(x => x && x.total); if (!v.length) return '—'; return Math.round(v.reduce((a, x) => a + x.best / x.total, 0) / v.length * 100) + '%'; })();
  const cats = ['ทั้งหมด', ...new Set(list.map(l => l.category))];
  app.innerHTML = '<div class="view">' +
    '<section class="hero" id="hero"><canvas id="scene" aria-label="กลุ่มดาวความรู้ 3 มิติ"></canvas>' +
    '<div class="hero-inner"><span class="eyebrow">💎 คลังความรู้ติดตัว · อัปเดตทุกวัน</span>' +
    '<div class="stats">' +
    '<div class="stat"><b>' + list.length + '</b><span>บทเรียน</span></div>' +
    '<div class="stat"><b>' + readN + '/' + list.length + '</b><span>อ่านจบแล้ว</span><div class="meter"><i id="meterBar"></i></div></div>' +
    '<div class="stat"><b>🔥 ' + streak() + '</b><span>วันติดต่อกัน</span></div>' +
    '<div class="stat"><b>' + quizAvg + '</b><span>คะแนนควิซเฉลี่ย</span></div>' +
    '</div><div class="hero-hint">ลาก/แตะ เพื่อหมุนกลุ่มดาวความรู้ ✨</div></div></section>' +
    '<div class="toolbar"><label class="search"><input id="q" type="search" placeholder="ค้นหา: Docker, ROAS, Webhook, Negative Keyword…" autocomplete="off" value="' + esc(state.q) + '" aria-label="ค้นหาบทเรียน"></label>' +
    '<div class="pills" role="tablist">' + cats.map(c => '<button class="pill' + (c === state.cat ? ' active' : '') + '" data-cat="' + esc(c) + '" style="--c:' + (c === 'ทั้งหมด' ? '#818cf8' : catColor(c)) + '">' + (c === 'ทั้งหมด' ? '✨ ' : (manifest.categories.find(x => x.name === c) || {}).icon + ' ') + esc(c) + '</button>').join('') + '</div></div>' +
    '<div class="section-title"><h2>บทเรียนทั้งหมด</h2><span id="count"></span></div>' +
    '<div class="grid" id="grid"></div></div>';
  requestAnimationFrame(() => { const mb = $('#meterBar'); if (mb) mb.style.width = pct + '%'; });
  const qi = $('#q');
  qi.addEventListener('input', () => { state.q = qi.value; drawGrid(); });
  $$('.pill').forEach(p => p.addEventListener('click', () => { state.cat = p.dataset.cat; $$('.pill').forEach(x => x.classList.toggle('active', x === p)); drawGrid(); }));
  drawGrid();
  startScene();
}
function highlight(text, q) { if (!q) return esc(text); const i = text.toLowerCase().indexOf(q); if (i < 0) return esc(text); return esc(text.slice(0, i)) + '<mark>' + esc(text.slice(i, i + q.length)) + '</mark>' + esc(text.slice(i + q.length)); }
function snippets(l, q) {
  const out = [];
  for (const g of l.glossary || []) if ((g.term + ' ' + g.simpleThai).toLowerCase().includes(q)) out.push('📖 ' + g.term + ' — ' + g.simpleThai);
  for (const s of l.sections || []) { if (out.length > 2) break; const t = stripTags(s.heading + ' ' + s.summary + ' ' + (s.blocks || []).map(b => JSON.stringify(b)).join(' ')); const i = t.toLowerCase().indexOf(q); if (i >= 0) out.push('§ ' + s.heading + ': …' + t.slice(Math.max(0, i - 30), i + 60).replace(/[{}\[\]"]/g, ' ').replace(/\s+/g, ' ') + '…'); }
  return out.slice(0, 3);
}
function drawGrid() {
  const q = state.q.trim().toLowerCase(); const read = readMap(); const quiz = quizMap();
  const items = manifest.lessons.filter(m => (state.cat === 'ทั้งหมด' || m.category === state.cat) && (!q || (lessons.get(m.slug)?._text || (m.title + m.subtitle).toLowerCase()).includes(q)));
  $('#count').textContent = items.length + ' บท';
  const grid = $('#grid');
  if (!items.length) { grid.innerHTML = '<div class="empty">ไม่พบ "' + esc(state.q) + '" ลองคำอื่น เช่น Docker, CPA, n8n 🔍</div>'; return; }
  grid.innerHTML = items.map((m, i) => cardHtml(m, i, q)).join('');
  bindTilt($$('.lcard', grid)); observeReveal($$('.reveal', grid));
}
function cardHtml(m, i, q = '') {
  const read = readMap(); const qz = quizMap()[m.id]; const l = lessons.get(m.slug); const hits = q && l ? snippets(l, q) : [];
  return '<a class="lcard reveal" href="#/lesson/' + encodeURIComponent(m.slug) + '" style="--c:' + lColor(m) + ';transition-delay:' + (i * 60) + 'ms">' +
    (read[m.id] ? '<span class="done-tag">✓ อ่านแล้ว</span>' : '') +
    '<span class="icon">' + lIcon(m) + '</span><span class="badge">' + esc(m.category) + '</span>' +
    '<h3>' + highlight(m.title, q) + '</h3><p>' + highlight(m.subtitle, q) + '</p>' +
    (hits.length ? '<div class="hits">' + hits.map(h => '<div class="hit">' + highlight(h, q) + '</div>').join('') + '</div>' : '') +
    '<div class="row"><span>⏱ ' + m.readTime + ' นาที</span><span>📅 ' + thaiDate(m.date) + '</span>' + (m.day ? '<span>Day ' + m.day + '</span>' : '<span>คู่มือหลัก</span>') + (qz ? '<span>🏆 ' + qz.best + '/' + qz.total + '</span>' : '') + '</div></a>';
}
function thaiDate(s) { try { return new Date(s + 'T00:00:00').toLocaleDateString('th-TH', { day: 'numeric', month: 'short', year: 'numeric' }); } catch { return s; } }

function bindTilt(cards) {
  const fine = matchMedia('(hover:hover) and (pointer:fine)').matches;
  cards.forEach(c => {
    const move = e => { const r = c.getBoundingClientRect(); const x = (e.clientX - r.left) / r.width, y = (e.clientY - r.top) / r.height;
      c.style.setProperty('--mx', x * 100 + '%'); c.style.setProperty('--my', y * 100 + '%');
      if (fine) c.style.transform = 'rotateX(' + ((0.5 - y) * 10).toFixed(2) + 'deg) rotateY(' + ((x - 0.5) * 12).toFixed(2) + 'deg) translateZ(6px)'; };
    c.addEventListener('pointermove', move); c.addEventListener('pointerleave', () => { c.style.transform = ''; });
  });
}
function observeReveal(els) {
  if (!('IntersectionObserver' in window)) { els.forEach(e => e.classList.add('in')); return; }
  const io = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); } }), { threshold: .12 });
  els.forEach(e => io.observe(e)); cleanup.push(() => io.disconnect());
}
async function startScene() {
  const canvas = $('#scene'); if (!canvas) return;
  try {
    const mod = await import('./scene3d.js');
    // graph is generated from data: every manifest lesson (+ its loaded JSON sections/glossary) becomes stars → new lessons appear automatically
    const data = { categories: manifest.categories, lessons: manifest.lessons.map(m => Object.assign({}, m, lessons.get(m.slug) || {})) };
    sceneHandle = await mod.initScene(canvas, data, { onCategory: name => { const pill = $$('.pill').find(p => p.dataset.cat === name); if (pill) { pill.click(); const t = $('.toolbar'); if (t) t.scrollIntoView({ behavior: 'smooth', block: 'start' }); } } });
    const hint = $('.hero-hint'); const st = sceneHandle && sceneHandle.stats;
    if (hint && st) hint.innerHTML = '⭐ <b>' + st.nodes + '</b> ดวง จาก ' + st.lessons + ' บทเรียน · ' + st.sections + ' หัวข้อ · ' + st.cards + ' แฟลชการ์ด — ลากเพื่อหมุน · แตะดาวเพื่อเปิด · ซูม ＋/－ (Ctrl+ล้อเมาส์) · เพิ่มบทใหม่แล้วดาวงอกเอง ✨';
    cleanup.push(() => { if (sceneHandle) { sceneHandle.dispose(); sceneHandle = null; } });
  } catch (e) { console.info('3D unavailable → CSS fallback', e && e.message); cssFallback(canvas); }
}
function cssFallback(canvas) {
  const hero = canvas.parentElement; canvas.remove(); const f = document.createElement('div'); f.className = 'hero-fallback';
  const cols = ['#818cf8', '#22d3ee', '#34d399', '#f472b6', '#fbbf24'];
  f.innerHTML = Array.from({ length: 26 }, (_, i) => { const s = 4 + (i * 37) % 14; return '<i style="left:' + ((i * 53) % 100) + '%;top:' + ((i * 29) % 80) + '%;width:' + s + 'px;height:' + s + 'px;background:' + cols[i % 5] + ';box-shadow:0 0 ' + s * 3 + 'px ' + cols[i % 5] + ';animation-delay:-' + i * .4 + 's"></i>'; }).join('');
  hero.prepend(f);
}

/* ---------- lesson ---------- */
function renderLesson(l, anchor) {
  if (sceneHandle) { sceneHandle.dispose(); sceneHandle = null; }
  markActivity();
  const read = readMap(); const isRead = !!read[l.id];
  const secs = l.sections || [];
  const html = '<div class="view"><article class="lesson" style="--c:' + lColor(l) + '">' +
    '<header class="lhead"><a class="back" href="#/">← กลับหน้าคลังความรู้</a><span class="icon">' + lIcon(l) + '</span>' +
    '<span class="badge">' + esc(l.category) + '</span><h1>' + esc(l.title) + '</h1><p class="sub">' + esc(l.subtitle) + '</p>' +
    '<div class="meta"><span>⏱ อ่าน ~' + l.readTime + ' นาที</span><span>🎯 ระดับ ' + esc(l.level || 'มือใหม่') + '</span><span>📅 ' + thaiDate(l.date) + '</span><span>📚 ' + secs.length + ' หัวข้อ · ' + (l.glossary || []).length + ' คำศัพท์ · ' + (l.quiz || []).length + ' ควิซ</span></div>' +
    '<div class="actions"><button class="btn primary" id="readBtn">' + (isRead ? '✓ อ่านจบแล้ว' : '☐ Mark as Read') + '</button><a class="btn" href="#/lesson/' + l.slug + '/glossary" data-jump="glossary">🃏 แฟลชการ์ด</a><a class="btn" href="#/lesson/' + l.slug + '/quiz" data-jump="quiz">🧩 ควิซ</a></div></header>' +
    '<aside class="toc"><h4>สารบัญ</h4><ol>' + secs.map(s => '<li><a href="#/lesson/' + l.slug + '/' + s.id + '" data-jump="' + s.id + '">' + esc(s.heading) + '</a></li>').join('') +
    '<li><a href="#/lesson/' + l.slug + '/glossary" data-jump="glossary">การ์ดถามตอบ (Q&A)</a></li><li><a href="#/lesson/' + l.slug + '/quiz" data-jump="quiz">ควิซทดสอบ</a></li></ol></aside>' +
    '<div class="content"><div class="toc-mobile"><select id="tocSel" aria-label="ไปยังหัวข้อ"><option value="">📑 ไปยังหัวข้อ…</option>' + secs.map((s, i) => '<option value="' + s.id + '">' + String(i + 1).padStart(2, '0') + ' · ' + esc(s.heading) + '</option>').join('') + '<option value="glossary">🃏 การ์ดถามตอบ (Q&A)</option><option value="quiz">🧩 ควิซทดสอบ</option></select></div>' +
    '<div class="tldr reveal"><h3>⚡ สรุป 3 บรรทัด (TL;DR)</h3><ul>' + (l.tldr || []).map(t => '<li>' + rich(t) + '</li>').join('') + '</ul></div>' +
    secs.map((s, i) => '<section class="sec" id="' + s.id + '"><div class="sec-head"><span class="sec-num">' + String(i + 1).padStart(2, '0') + '</span><div><h2>' + esc(s.heading) + '</h2>' + (s.summary ? '<p class="summary">' + rich(s.summary) + '</p>' : '') + '</div></div>' + (s.blocks || []).map(b => '<div class="blk reveal">' + block(b, l) + '</div>').join('') + '</section>').join('') +
    glossary(l) + quiz(l) + nextUp(l) + '</div></article></div>';
  app.innerHTML = html;
  window.scrollTo(0, 0);
  bindLesson(l);
  if (anchor) setTimeout(() => jump(anchor), 60);
}
function block(b, l) {
  const T = b.title ? '<h4 class="blk-title">' + rich(b.title) + '</h4>' : '';
  switch (b.type) {
    case 'paragraphs': return (b.items || []).map(p => '<p>' + rich(p) + '</p>').join('');
    case 'analogy': case 'example': case 'warning': case 'tip':
      return '<div class="callout ' + b.type + '"><h4>' + ({ analogy: 'เปรียบเทียบให้เห็นภาพ', example: 'ตัวอย่างจริง', warning: 'ระวัง', tip: 'เคล็ดลับ' }[b.type]) + (b.title ? ' · ' + rich(b.title) : '') + '</h4>' + (b.text ? '<p>' + rich(b.text) + '</p>' : '') + (b.items ? '<ul>' + b.items.map(x => '<li>' + rich(x) + '</li>').join('') + '</ul>' : '') + '</div>';
    case 'table': return T + '<div class="tbl-wrap"><table><thead><tr>' + b.headers.map(h => '<th>' + rich(h) + '</th>').join('') + '</tr></thead><tbody>' + b.rows.map(r => '<tr>' + r.map(c => '<td>' + rich(c) + '</td>').join('') + '</tr>').join('') + '</tbody></table></div>';
    case 'cards': return T + '<div class="mini-cards">' + b.items.map(c => '<div class="mini"><h4>' + rich(c.title) + '</h4><p>' + rich(c.text) + '</p>' + (c.tag ? '<span class="tag">🏷 ' + rich(c.tag) + '</span>' : '') + '</div>').join('') + '</div>';
    case 'steps': return T + '<ol class="steps">' + b.items.map(s => '<li><b>' + rich(s.title) + '</b>' + (s.text ? '<span>' + rich(s.text) + '</span>' : '') + '</li>').join('') + '</ol>';
    case 'diagram': return T + '<div class="flow">' + b.flow.map((n, i) => (i ? '<span class="arrow">➜</span>' : '') + '<div class="node" style="transition-delay:' + i * 110 + 'ms"><b>' + rich(n.label) + '</b>' + (n.sub ? '<small>' + rich(n.sub) + '</small>' : '') + '</div>').join('') + '</div>';
    case 'compare': return T + '<div class="compare">' + [b.left, b.right].map(s => '<div><h4>' + rich(s.title) + '</h4><ul>' + s.items.map(x => '<li>' + rich(x) + '</li>').join('') + '</ul></div>').join('') + '</div>';
    case 'code': return '<div class="code"><div class="code-head"><span class="dots"><i></i><i></i><i></i></span><span class="t">' + esc(b.title || b.lang || 'code') + '</span><button class="copy" data-code="' + esc(b.code) + '">📋 Copy</button></div><pre><code>' + hl(b.code, b.lang) + '</code></pre></div>';
    case 'list': return T + '<ul class="list">' + b.items.map(x => '<li>' + rich(x) + '</li>').join('') + '</ul>';
    case 'checklist': { const saved = store.get('check.' + l.id, {}); return T + '<ul class="check">' + b.items.map((x, i) => { const k = (b.title || '') + i; return '<li><label><input type="checkbox" data-ck="' + esc(k) + '"' + (saved[k] ? ' checked' : '') + '><span>' + rich(x) + '</span></label></li>'; }).join('') + '</ul>'; }
    case 'adpreview': return T + '<div class="adprev"><div class="sp">ได้รับการสนับสนุน</div><div class="u">' + esc(b.url) + '</div><div class="h">' + esc(b.headline) + '</div><div class="d">' + esc(b.desc) + '</div></div>';
    case 'calculator': return '<div class="calc"><h4 class="blk-title">🧮 ' + esc(b.title) + '</h4><p><small>' + rich(b.text) + '</small></p><label>กำไรต่อยอดขาย: <b id="mval">20</b>%</label><input type="range" min="5" max="80" value="20" id="mrange" aria-label="กำไรต่อยอดขาย"><div class="out"><span>ROAS เท่าทุน</span><span class="big" id="roasOut">5.00</span><span><small>ต่ำกว่านี้ = ขาดทุนค่าแอด</small></span></div></div>';
    default: return b.text ? '<p>' + rich(b.text) + '</p>' : '';
  }
}
function hl(code, lang) {
  // light, safe highlighter: escape first, then color comments & strings
  return code.split('\n').map(line => {
    let c = ''; let m = line.match(/^(.*?)(\s(#|\/\/).*)$/) || line.match(/^(\s*)((#|\/\/).*)$/);
    if (lang === 'html' || lang === 'text') m = null;
    let body = m ? m[1] : line; if (m) c = m[2];
    body = esc(body).replace(/(&quot;[^&]*?&quot;|&#39;[^&]*?&#39;)/g, '<span class="s">$1</span>').replace(/\b(\d+(?:\.\d+)?)\b/g, '<span class="n">$1</span>');
    return body + (c ? '<span class="c">' + esc(c) + '</span>' : '');
  }).join('\n');
}
function glossary(l) {
  const g = l.glossary || []; if (!g.length) return '';
  return '<section class="sec" id="glossary"><div class="sec-head"><span class="sec-num">🃏</span><div><h2>การ์ดถามตอบ (Q&A)</h2><p class="summary">แตะการ์ดเพื่อพลิกดูคำตอบ (' + g.length + ' ใบ)</p></div></div>' +
    '<div class="actions" style="margin:0 0 12px"><button class="btn" id="flipAll">🔄 พลิกทั้งหมด</button><button class="btn" id="shuffle">🔀 สลับลำดับ</button></div>' +
    '<div class="fc-grid" id="fcGrid">' + g.map(x => '<div class="fc" tabindex="0" role="button" aria-label="แฟลชการ์ด ' + esc(x.term) + '"><div class="fc-in"><div class="fc-face fc-front"><b>' + esc(x.term) + '</b><small>แตะเพื่อพลิก ↻</small></div><div class="fc-face fc-back"><p>' + esc(x.simpleThai) + '</p><em>เช่น ' + esc(x.example) + '</em></div></div></div>').join('') + '</div></section>';
}
function quiz(l) {
  const qs = l.quiz || []; if (!qs.length) return ''; const best = quizMap()[l.id];
  return '<section class="sec" id="quiz"><div class="quiz"><div class="qhead"><h2 style="margin:0">🧩 ควิซทดสอบความเข้าใจ</h2><span class="qscore" id="qscore">' + (best ? 'คะแนนดีที่สุด ' + best.best + '/' + best.total : 'ยังไม่เคยทำ') + '</span></div>' +
    qs.map((q, i) => '<div class="qitem" data-i="' + i + '"><h4>' + (i + 1) + '. ' + esc(q.q) + '</h4><div class="choices">' + q.choices.map((c, j) => '<button class="choice" data-j="' + j + '">' + String.fromCharCode(65 + j) + ') ' + esc(c) + '</button>').join('') + '</div></div>').join('') +
    '<div id="qres"></div></div></section>';
}
function nextUp(l) {
  const others = manifest.lessons.filter(m => m.slug !== l.slug).slice(0, 3); if (!others.length) return '';
  return '<section class="sec"><h2>📚 อ่านต่อ</h2><div class="next-wrap">' + others.map(m => '<a class="lcard" href="#/lesson/' + m.slug + '" style="--c:' + lColor(m) + '"><span class="icon">' + lIcon(m) + '</span><span class="badge">' + esc(m.category) + '</span><h3>' + esc(m.title) + '</h3><div class="row"><span>⏱ ' + m.readTime + ' นาที</span></div></a>').join('') + '</div></section>';
}
function jump(id) { const el = document.getElementById(id); if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' }); }
function setProgress(p) { $('#progress span').style.width = (p * 100).toFixed(2) + '%'; }
function bindLesson(l) {
  const art = $('.lesson');
  $$('[data-jump]', art).forEach(a => a.addEventListener('click', e => { e.preventDefault(); history.replaceState(null, '', a.getAttribute('href')); jump(a.dataset.jump); }));
  const sel = $('#tocSel'); if (sel) sel.addEventListener('change', () => { if (sel.value) { history.replaceState(null, '', '#/lesson/' + l.slug + '/' + sel.value); jump(sel.value); } sel.value = ''; });
  $('#readBtn').addEventListener('click', () => {
    const r = readMap(); if (r[l.id]) { delete r[l.id]; toast('ยกเลิกสถานะอ่านแล้ว'); } else { r[l.id] = todayKey(); markActivity(); toast('🎉 อ่านจบแล้ว! เก่งมาก Boss'); confetti(); }
    store.set('read', r); $('#readBtn').textContent = r[l.id] ? '✓ อ่านจบแล้ว' : '☐ Mark as Read'; $('#readBtn').classList.toggle('is-done', !!r[l.id]); updateChip();
  });
  $('#readBtn').classList.toggle('is-done', !!readMap()[l.id]);
  $$('.copy', art).forEach(b => b.addEventListener('click', async () => {
    const txt = b.dataset.code; let ok = false;
    try { await navigator.clipboard.writeText(txt); ok = true; } catch { const ta = document.createElement('textarea'); ta.value = txt; ta.style.position = 'fixed'; ta.style.opacity = '0'; document.body.appendChild(ta); ta.select(); try { ok = document.execCommand('copy'); } catch {} ta.remove(); }
    b.textContent = ok ? '✓ Copied' : '⚠ Copy ไม่ได้'; b.classList.toggle('ok', ok); setTimeout(() => { b.textContent = '📋 Copy'; b.classList.remove('ok'); }, 1600);
  }));
  $$('.check input', art).forEach(cb => cb.addEventListener('change', () => { const s = store.get('check.' + l.id, {}); s[cb.dataset.ck] = cb.checked; store.set('check.' + l.id, s); }));
  const mr = $('#mrange'); if (mr) { const upd = () => { $('#mval').textContent = mr.value; $('#roasOut').textContent = (100 / mr.value).toFixed(2); }; mr.addEventListener('input', upd); upd(); }
  // flashcards
  const fcBind = () => $$('.fc', art).forEach(c => { const f = () => c.classList.toggle('flipped'); c.onclick = f; c.onkeydown = e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); f(); } }; });
  fcBind();
  const fa = $('#flipAll'); if (fa) fa.addEventListener('click', () => { const cards = $$('.fc', art); const any = cards.some(c => !c.classList.contains('flipped')); cards.forEach((c, i) => setTimeout(() => c.classList.toggle('flipped', any), i * 40)); });
  const sh = $('#shuffle'); if (sh) sh.addEventListener('click', () => { const g = $('#fcGrid'); const cards = $$('.fc', g); cards.forEach(c => c.classList.remove('flipped')); for (let i = cards.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [cards[i], cards[j]] = [cards[j], cards[i]]; } cards.forEach(c => g.appendChild(c)); toast('🔀 สลับการ์ดแล้ว'); });
  // quiz
  const qs = l.quiz || []; const answers = {};
  $$('.qitem', art).forEach(item => {
    const i = +item.dataset.i; const q = qs[i];
    $$('.choice', item).forEach(btn => btn.addEventListener('click', () => {
      if (answers[i] !== undefined) return; const j = +btn.dataset.j; answers[i] = j === q.answer;
      $$('.choice', item).forEach(b => { b.disabled = true; if (+b.dataset.j === q.answer) b.classList.add('right'); });
      if (j !== q.answer) btn.classList.add('wrong');
      item.insertAdjacentHTML('beforeend', '<div class="explain">' + (j === q.answer ? '✅ ถูกต้อง! ' : '❌ ยังไม่ใช่ — คำตอบคือ ' + String.fromCharCode(65 + q.answer) + ' · ') + esc(q.explain) + '</div>');
      const done = Object.keys(answers).length; const score = Object.values(answers).filter(Boolean).length;
      $('#qscore').textContent = 'ตอบแล้ว ' + done + '/' + qs.length + ' · ถูก ' + score;
      if (done === qs.length) finishQuiz(l, score, qs.length);
    }));
  });
  // reading progress + active toc + reveal
  const tocLinks = $$('.toc a', art); const secsEl = $$('.sec[id]', art);
  const onScroll = () => {
    const h = document.documentElement; const max = h.scrollHeight - h.clientHeight; setProgress(max > 0 ? Math.min(1, h.scrollTop / max) : 0);
    let cur = ''; for (const s of secsEl) if (s.getBoundingClientRect().top < 140) cur = s.id;
    tocLinks.forEach(a => a.classList.toggle('active', a.dataset.jump === cur));
  };
  window.addEventListener('scroll', onScroll, { passive: true }); cleanup.push(() => window.removeEventListener('scroll', onScroll)); onScroll();
  observeReveal($$('.reveal', art));
  if ('IntersectionObserver' in window) { const io = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); } }), { threshold: .3 }); $$('.flow', art).forEach(f => io.observe(f)); cleanup.push(() => io.disconnect()); } else $$('.flow', art).forEach(f => f.classList.add('in'));
  bindTilt($$('.next-wrap .lcard', art));
}
function finishQuiz(l, score, total) {
  const m = quizMap(); const prev = m[l.id]; const best = Math.max(score, prev ? prev.best : 0);
  m[l.id] = { best, total, last: score, at: todayKey() }; store.set('quiz', m); markActivity(); updateChip();
  const pass = score / total >= 0.6;
  $('#qres').innerHTML = '<div class="qresult"><b>' + (pass ? '🎉 ' : '💪 ') + score + '/' + total + '</b>' + (pass ? 'ผ่านแล้ว! ความรู้นี้ติดตัว Boss แล้ว' : 'เกือบแล้ว ลองอ่านทวนแล้วทำใหม่นะครับ') + '<br><button class="btn" id="retry" style="margin-top:10px">🔁 ทำใหม่</button></div>';
  $('#qscore').textContent = 'คะแนนดีที่สุด ' + best + '/' + total;
  $('#retry').addEventListener('click', () => { const y = $('#quiz').offsetTop; renderLesson(l); setTimeout(() => window.scrollTo(0, y), 30); });
  if (pass) confetti();
}

/* ---------- confetti ---------- */
function confetti() {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const cv = $('#confetti'); const ctx = cv.getContext('2d'); const dpr = Math.min(2, devicePixelRatio || 1);
  cv.width = innerWidth * dpr; cv.height = innerHeight * dpr; ctx.scale(dpr, dpr);
  const cols = ['#818cf8', '#22d3ee', '#34d399', '#f472b6', '#fbbf24'];
  const P = Array.from({ length: 140 }, () => ({ x: innerWidth / 2 + (Math.random() - .5) * 120, y: innerHeight * .35, vx: (Math.random() - .5) * 12, vy: -Math.random() * 12 - 4, r: Math.random() * 6 + 3, c: cols[(Math.random() * 5) | 0], a: Math.random() * 6, va: (Math.random() - .5) * .3 }));
  let t = 0; (function f() { ctx.clearRect(0, 0, innerWidth, innerHeight); P.forEach(p => { p.vy += .32; p.vx *= .99; p.x += p.vx; p.y += p.vy; p.a += p.va; ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.a); ctx.fillStyle = p.c; ctx.fillRect(-p.r / 2, -p.r / 2, p.r, p.r * .6); ctx.restore(); }); if (++t < 150) requestAnimationFrame(f); else ctx.clearRect(0, 0, innerWidth, innerHeight); })();
}

/* ---------- boot ---------- */
(async function boot() {
  applyThemeIcon(); markActivity(); updateChip();
  try { await loadAll(); route(); }
  catch (e) { console.error(e); app.innerHTML = '<div class="empty" style="margin-top:40px">โหลดข้อมูลไม่สำเร็จ 😢 ลองรีเฟรชอีกครั้ง<br><small>' + esc(e.message) + '</small></div>'; }
})();
