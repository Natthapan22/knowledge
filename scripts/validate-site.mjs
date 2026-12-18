#!/usr/bin/env node
/* Validate Diamante Knowledge Hub before/after deploy.
 * Usage: node scripts/validate-site.mjs [siteDir]
 * Exit 0 = OK, exit 1 = problems found (prints every problem).
 * Static checks only (no browser): files exist, JS syntax, JSON validity,
 * required fields, duplicate ids, broken references, literal "undefined"/"NaN"/"[object Object]".
 */
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

const root = path.resolve(process.argv[2] || path.join(path.dirname(new URL(import.meta.url).pathname), '..'));
const errors = [];
const warnings = [];
const err = m => errors.push(m);
const rel = p => path.relative(root, p) || '.';

// 1) required files + JS syntax
for (const f of ['index.html', 'assets/app.js', 'assets/scene3d.js', 'assets/style.css', 'data/manifest.json']) {
  const p = path.join(root, f);
  if (!fs.existsSync(p)) err(`missing file: ${f}`);
  else if (fs.statSync(p).size === 0) err(`empty file: ${f}`);
}
for (const f of ['assets/app.js', 'assets/scene3d.js']) {
  const p = path.join(root, f);
  if (!fs.existsSync(p)) continue;
  const r = spawnSync(process.execPath, ['--check', p], { encoding: 'utf8' });
  if (r.status !== 0) err(`JS syntax error in ${f}:\n${(r.stderr || '').trim()}`);
}
// index.html must reference the app script + stylesheet
const idx = path.join(root, 'index.html');
if (fs.existsSync(idx)) {
  const h = fs.readFileSync(idx, 'utf8');
  if (!/assets\/app\.js/.test(h)) err('index.html does not load assets/app.js');
  if (!/assets\/style\.css/.test(h)) err('index.html does not load assets/style.css');
  if (!/id=["']app["']/.test(h)) err('index.html has no #app container');
}

// helpers
const BAD_TEXT = /(^|[^\w$])undefined([^\w]|$)|\bNaN\b|\[object Object\]/;
function scanStrings(v, where, file) {
  if (typeof v === 'string') {
    if (BAD_TEXT.test(v)) err(`${file}: literal bad text in ${where}: ${JSON.stringify(v.slice(0, 80))}`);
  } else if (Array.isArray(v)) v.forEach((x, i) => scanStrings(x, `${where}[${i}]`, file));
  else if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) scanStrings(x, `${where}.${k}`, file);
}
const isStr = v => typeof v === 'string' && v.trim() !== '';
function need(obj, keys, where, file) {
  for (const k of keys) {
    if (!(k in obj) || obj[k] === null || obj[k] === undefined) err(`${file}: ${where} missing "${k}" (would render "undefined")`);
    else if (typeof obj[k] === 'string' && obj[k].trim() === '') err(`${file}: ${where} has empty "${k}"`);
  }
}
function readJson(p, file) {
  try { return JSON.parse(fs.readFileSync(p, 'utf8')); }
  catch (e) { err(`${file}: invalid JSON (${e.message})`); return null; }
}

// block content checks (fields app.js prints directly)
function checkBlock(b, where, file) {
  if (!b || typeof b !== 'object') { err(`${file}: ${where} is not an object`); return; }
  const t = b.type;
  const items = Array.isArray(b.items) ? b.items : null;
  switch (t) {
    case 'paragraphs': case 'list': case 'checklist':
      if (!items) err(`${file}: ${where} (${t}) missing items[]`);
      else items.forEach((x, i) => { if (!isStr(x)) err(`${file}: ${where}.items[${i}] is not text`); });
      break;
    case 'analogy': case 'example': case 'warning': case 'tip':
      if (!isStr(b.text) && !items) err(`${file}: ${where} (${t}) has neither text nor items`);
      break;
    case 'cards':
      if (!items) err(`${file}: ${where} (cards) missing items[]`);
      else items.forEach((c, i) => need(c || {}, ['title', 'text'], `${where}.items[${i}]`, file));
      break;
    case 'steps':
      if (!items) err(`${file}: ${where} (steps) missing items[]`);
      else items.forEach((s, i) => { if (!s || typeof s !== 'object' || !isStr(s.title)) err(`${file}: ${where}.items[${i}] (step) missing "title"`); });
      break;
    case 'diagram':
      if (!Array.isArray(b.flow)) err(`${file}: ${where} (diagram) missing flow[]`);
      else b.flow.forEach((n, i) => { if (!n || typeof n !== 'object' || !isStr(n.label)) err(`${file}: ${where}.flow[${i}] missing "label"`); });
      break;
    case 'compare':
      for (const side of ['left', 'right']) {
        const s = b[side];
        if (!s || typeof s !== 'object') err(`${file}: ${where} (compare) missing ${side}`);
        else { if (!isStr(s.title)) err(`${file}: ${where}.${side} missing "title"`); if (!Array.isArray(s.items)) err(`${file}: ${where}.${side} missing items[]`); }
      }
      break;
    case 'table':
      if (!Array.isArray(b.headers)) err(`${file}: ${where} (table) missing headers[]`);
      if (!Array.isArray(b.rows)) err(`${file}: ${where} (table) missing rows[]`);
      else b.rows.forEach((r, i) => { if (!Array.isArray(r)) err(`${file}: ${where}.rows[${i}] is not an array`); else r.forEach((c, j) => { if (c === null || c === undefined) err(`${file}: ${where}.rows[${i}][${j}] is null`); }); });
      break;
    case 'code':
      if (typeof b.code !== 'string') err(`${file}: ${where} (code) missing "code"`);
      break;
    case 'adpreview':
      need(b, ['url', 'headline', 'desc'], where, file);
      break;
    case 'calculator':
      break;
    default:
      warnings.push(`${file}: ${where} unknown block type ${JSON.stringify(t)}`);
  }
}

// 2) manifest
const mf = path.join(root, 'data/manifest.json');
let manifest = fs.existsSync(mf) ? readJson(mf, 'data/manifest.json') : null;
const lessonFiles = new Set();
if (manifest) {
  scanStrings(manifest, 'manifest', 'data/manifest.json');
  if (!Array.isArray(manifest.categories) || !manifest.categories.length) err('data/manifest.json: categories[] missing or empty');
  else manifest.categories.forEach((c, i) => need(c || {}, ['name', 'color', 'icon'], `categories[${i}]`, 'data/manifest.json'));
  const catNames = new Set((manifest.categories || []).map(c => c && c.name));
  if (!Array.isArray(manifest.lessons) || !manifest.lessons.length) err('data/manifest.json: lessons[] missing or empty');
  else {
    const ids = new Map(), slugs = new Map();
    manifest.lessons.forEach((m, i) => {
      const where = `lessons[${i}] (${m && m.id})`;
      if (!m || typeof m !== 'object') { err(`data/manifest.json: ${where} is not an object`); return; }
      need(m, ['id', 'slug', 'title', 'subtitle', 'category', 'date', 'readTime', 'icon', 'accentColor'], where, 'data/manifest.json');
      if (m.id) { if (ids.has(m.id)) err(`data/manifest.json: duplicate id "${m.id}" (lessons[${ids.get(m.id)}] and lessons[${i}])`); else ids.set(m.id, i); }
      if (m.slug) { if (slugs.has(m.slug)) err(`data/manifest.json: duplicate slug "${m.slug}" (lessons[${slugs.get(m.slug)}] and lessons[${i}])`); else slugs.set(m.slug, i); }
      if (m.category && !catNames.has(m.category)) warnings.push(`data/manifest.json: ${where} category "${m.category}" not in categories[]`);
      if (m.date && !/^\d{4}-\d{2}-\d{2}$/.test(m.date)) err(`data/manifest.json: ${where} date "${m.date}" is not YYYY-MM-DD`);
      if ('readTime' in m && !(typeof m.readTime === 'number' && m.readTime > 0)) err(`data/manifest.json: ${where} readTime must be a positive number`);
      const f = m.file || (m.id ? `data/lessons/${m.id}.json` : null);
      if (!f) return;
      const p = path.join(root, f);
      if (!fs.existsSync(p)) { err(`data/manifest.json: ${where} points to missing file ${f}`); return; }
      lessonFiles.add(path.resolve(p));
      // 3) lesson file
      const l = readJson(p, f);
      if (!l) return;
      scanStrings(l, 'lesson', f);
      need(l, ['id', 'slug', 'title', 'subtitle', 'category', 'date', 'readTime', 'icon', 'accentColor'], 'lesson', f);
      if (l.id && m.id && l.id !== m.id) err(`${f}: id "${l.id}" != manifest id "${m.id}"`);
      if (l.slug && m.slug && l.slug !== m.slug) err(`${f}: slug "${l.slug}" != manifest slug "${m.slug}"`);
      if (!Array.isArray(l.sections) || !l.sections.length) err(`${f}: sections[] missing or empty`);
      else l.sections.forEach((s, si) => {
        const sw = `sections[${si}]`;
        if (!s || typeof s !== 'object') { err(`${f}: ${sw} is not an object`); return; }
        need(s, ['id', 'heading'], sw, f);
        if (!Array.isArray(s.blocks)) err(`${f}: ${sw} missing blocks[]`);
        else s.blocks.forEach((b, bi) => checkBlock(b, `${sw}.blocks[${bi}]`, f));
      });
      if (l.glossary !== undefined) {
        if (!Array.isArray(l.glossary)) err(`${f}: glossary is not an array`);
        else l.glossary.forEach((g, gi) => need(g || {}, ['term', 'simpleThai', 'example'], `glossary[${gi}]`, f));
      }
      if (l.quiz !== undefined) {
        if (!Array.isArray(l.quiz)) err(`${f}: quiz is not an array`);
        else l.quiz.forEach((q, qi) => {
          const qw = `quiz[${qi}]`;
          need(q || {}, ['q', 'explain'], qw, f);
          if (!q || !Array.isArray(q.choices) || q.choices.length < 2) err(`${f}: ${qw} needs choices[] (>=2)`);
          else {
            q.choices.forEach((c, ci) => { if (!isStr(c)) err(`${f}: ${qw}.choices[${ci}] is not text`); });
            if (!Number.isInteger(q.answer) || q.answer < 0 || q.answer >= q.choices.length) err(`${f}: ${qw} answer index invalid`);
          }
        });
      }
    });
  }
}
// orphan lesson files (warning only)
const ldir = path.join(root, 'data/lessons');
if (fs.existsSync(ldir)) for (const f of fs.readdirSync(ldir)) {
  if (f.endsWith('.json') && !lessonFiles.has(path.resolve(ldir, f))) warnings.push(`data/lessons/${f} is not referenced by manifest.json`);
}

const n = manifest && Array.isArray(manifest.lessons) ? manifest.lessons.length : 0;
for (const w of warnings) console.log('WARN  ' + w);
if (errors.length) {
  for (const e of errors) console.log('ERROR ' + e);
  console.log(`\nFAIL: ${errors.length} problem(s) in ${rel(root)} (${n} lessons in manifest)`);
  process.exit(1);
}
console.log(`OK: site valid — ${n} lessons, ${lessonFiles.size} lesson files, ${warnings.length} warning(s)`);
