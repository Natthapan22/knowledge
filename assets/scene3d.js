/* scene3d.js — Knowledge Star Graph (Obsidian-style, in 3D). Three.js r170 from CDN, lazy-loaded by app.js.
 * Everything is generated from data (manifest categories + every lesson JSON):
 *   core ─ category stars ─ lesson stars ─ section stars (+ flashcard "dust") ; faint cross-links between lessons that share tags.
 * Add a lesson JSON + manifest entry → new stars appear automatically, no code change.
 * Rendering: ONE Points draw call for all stars, ONE LineSegments for all links, DOM overlay for crisp labels/tooltip.
 * Throws if WebGL is unavailable → app.js shows the CSS fallback.
 */
import * as THREE from 'https://cdn.jsdelivr.net/npm/three@0.170.0/build/three.module.js';

/* ---------- helpers ---------- */
function glowTexture(color) {
  const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d');
  const grd = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  grd.addColorStop(0, 'rgba(255,255,255,1)'); grd.addColorStop(0.18, color); grd.addColorStop(0.45, color + '55'); grd.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = grd; g.fillRect(0, 0, 128, 128);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
const hex = h => { h = (h || '#818cf8').replace('#', ''); if (h.length === 3) h = h.split('').map(x => x + x).join(''); const n = parseInt(h, 16); return [(n >> 16 & 255) / 255, (n >> 8 & 255) / 255, (n & 255) / 255]; };
const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const css = c => 'rgb(' + c.map(v => Math.round(v * 255)).join(',') + ')';
function rng(seed) { let s = 2166136261; for (let i = 0; i < seed.length; i++) { s ^= seed.charCodeAt(i); s = Math.imul(s, 16777619); } return () => { s |= 0; s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
const seg = typeof Intl !== 'undefined' && Intl.Segmenter ? new Intl.Segmenter('th', { granularity: 'word' }) : null;
function shorten(s, max) {
  s = String(s || '').replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim(); if (s.length <= max) return s;
  if (seg) { let out = ''; for (const p of seg.segment(s)) { if ((out + p.segment).length > max) break; out += p.segment; } if (out.length > max * 0.5) return out.trim() + '…'; }
  return s.slice(0, max).trim() + '…';
}
const GOLD = 2.399963229728653;

/* ---------- build graph model from data ---------- */
function buildModel(data) {
  const cats = []; const catByName = new Map(); const palette = ['#22d3ee', '#f472b6', '#a78bfa', '#34d399', '#f87171', '#fbbf24', '#60a5fa', '#fb923c'];
  const addCat = (name, color, icon) => { if (catByName.has(name)) return catByName.get(name); const c = { name, color: color || palette[cats.length % palette.length], icon: icon || '⭐', lessons: [] }; cats.push(c); catByName.set(name, c); return c; };
  (data.categories || []).forEach(c => addCat(c.name, c.color, c.icon));
  const lessons = [];
  (data.lessons || []).forEach(l => {
    const c = addCat(l.category || 'อื่น ๆ', l.categoryColor, l.icon);
    const L = { slug: l.slug, title: l.title || l.slug, date: l.date || '', color: l.accentColor || c.color, cat: c, tags: (l.tags || []).map(t => String(t).trim().toLowerCase()).filter(Boolean),
      sections: (l.sections || []).map(s => ({ id: s.id, heading: s.heading || s.id })), cards: (l.glossary || []).map(g => ({ term: g.term })) };
    c.lessons.push(L); lessons.push(L);
  });
  const newest = lessons.reduce((m, l) => l.date > m ? l.date : m, '');
  lessons.forEach(l => { l.isNew = !!newest && l.date === newest; });
  return { cats, lessons };
}

/* ---------- layout: orbital seed + short force relaxation (layout nodes only), dust placed after ---------- */
function layout(model) {
  const nodes = []; const edges = [];
  const push = n => { n.i = nodes.length; nodes.push(n); return n; };
  const nCat = model.cats.length;
  model.cats.forEach((c, i) => {
    const y = 1 - (i + 0.5) / nCat * 2; const rad = Math.sqrt(1 - y * y); const th = i * GOLD + 0.6; const R = 4.3;
    c.node = push({ type: 'cat', cat: c, title: c.name, color: hex(c.color), p: [Math.cos(th) * rad * R, y * R * 0.72, Math.sin(th) * rad * R], count: c.lessons.length });
    edges.push({ a: -1, b: c.node.i, kind: 'core' });
  });
  model.cats.forEach(c => {
    const cp = c.node.p; const len = Math.hypot(...cp) || 1; const dir = cp.map(v => v / len);
    const up = Math.abs(dir[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0];
    const t1 = norm(cross(dir, up)); const t2 = cross(dir, t1); const n = c.lessons.length;
    c.lessons.forEach((l, j) => {
      const rnd = rng(l.slug); const a = (0.35 + 0.95 * Math.sqrt((j + 0.5) / n)) * (n === 1 ? 0.4 : 1); const ph = j * GOLD + rnd() * 0.6; const r = 2.7 + rnd() * 0.7;
      const d = [0, 1, 2].map(k => dir[k] * Math.cos(a) + (t1[k] * Math.cos(ph) + t2[k] * Math.sin(ph)) * Math.sin(a));
      l.node = push({ type: 'lesson', lesson: l, title: l.title, color: hex(l.color), p: [cp[0] + d[0] * r, cp[1] + d[1] * r, cp[2] + d[2] * r], isNew: l.isNew });
      edges.push({ a: c.node.i, b: l.node.i, kind: 'cat' });
      const m = l.sections.length;
      l.sections.forEach((s, k) => {
        const yy = m === 1 ? 0 : 1 - (k + 0.5) / m * 2; const rr = Math.sqrt(1 - yy * yy); const tt = k * GOLD + ph; const R2 = 1.15 + rnd() * 0.4;
        s.node = push({ type: 'sec', lesson: l, sec: s, title: s.heading, color: mix(hex(l.color), [1, 1, 1], 0.3), p: [l.node.p[0] + Math.cos(tt) * rr * R2, l.node.p[1] + yy * R2, l.node.p[2] + Math.sin(tt) * rr * R2] });
        edges.push({ a: l.node.i, b: s.node.i, kind: 'sec' });
      });
    });
  });
  // relax
  const nL = nodes.length; const q = { cat: 3.2, lesson: 1.7, sec: 0.55 }; const springs = edges.filter(e => e.a >= 0 || true).map(e => ({ a: e.a, b: e.b, rest: e.kind === 'core' ? 4.3 : e.kind === 'cat' ? 2.8 : 1.2, k: e.kind === 'core' ? 0.05 : e.kind === 'cat' ? 0.1 : 0.16 }));
  const F = new Float32Array(nL * 3); const V = new Float32Array(nL * 3); const iters = nL > 700 ? 40 : nL > 420 ? 70 : 110;
  for (let it = 0; it < iters; it++) {
    F.fill(0); const cool = 1 - it / iters * 0.7;
    for (let i = 0; i < nL; i++) {
      const A = nodes[i]; const pa = A.p; const qa = q[A.type];
      let d0 = Math.hypot(...pa) + 0.01; const cr = 4.5 * qa / (d0 * d0 + 1); F[i * 3] += pa[0] / d0 * cr; F[i * 3 + 1] += pa[1] / d0 * cr; F[i * 3 + 2] += pa[2] / d0 * cr;
      if (A.type !== 'cat') { const want = A.type === 'lesson' ? 0.012 : 0; if (want) { F[i * 3] += pa[0] / d0 * want * 4; F[i * 3 + 1] += pa[1] / d0 * want * 4; F[i * 3 + 2] += pa[2] / d0 * want * 4; } }
      for (let j = i + 1; j < nL; j++) {
        const B = nodes[j]; const pb = B.p; const dx = pa[0] - pb[0], dy = pa[1] - pb[1], dz = pa[2] - pb[2]; const d2 = dx * dx + dy * dy + dz * dz;
        const cut = (A.type === 'sec' && B.type === 'sec') ? 2.2 : 6.5; if (d2 > cut * cut) continue;
        const dd = Math.sqrt(d2) + 0.01; let f = q[A.type] * q[B.type] / (d2 + 0.15); f = Math.min(f, 2.5);
        const fx = dx / dd * f, fy = dy / dd * f, fz = dz / dd * f;
        F[i * 3] += fx; F[i * 3 + 1] += fy; F[i * 3 + 2] += fz; F[j * 3] -= fx; F[j * 3 + 1] -= fy; F[j * 3 + 2] -= fz;
      }
    }
    for (const s of springs) {
      const pa = s.a < 0 ? [0, 0, 0] : nodes[s.a].p; const B = nodes[s.b]; const pb = B.p;
      const dx = pb[0] - pa[0], dy = pb[1] - pa[1], dz = pb[2] - pa[2]; const d = Math.hypot(dx, dy, dz) + 0.01; const f = (d - s.rest) * s.k;
      const fx = dx / d * f, fy = dy / d * f, fz = dz / d * f; F[s.b * 3] -= fx; F[s.b * 3 + 1] -= fy; F[s.b * 3 + 2] -= fz; if (s.a >= 0) { F[s.a * 3] += fx; F[s.a * 3 + 1] += fy; F[s.a * 3 + 2] += fz; }
    }
    for (let i = 0; i < nL; i++) for (let k = 0; k < 3; k++) { V[i * 3 + k] = (V[i * 3 + k] + F[i * 3 + k] * 0.12) * 0.8; const step = Math.max(-0.3, Math.min(0.3, V[i * 3 + k])) * cool; nodes[i].p[k] += step; }
  }
  // dust (flashcards) around each lesson
  model.lessons.forEach(l => {
    const rnd = rng('d' + l.slug); const lp = l.node.p;
    l.cards.forEach((cd, k) => {
      const u = rnd() * 2 - 1, t = rnd() * Math.PI * 2, rr = Math.sqrt(1 - u * u), R = 0.55 + rnd() * 1.5;
      cd.node = push({ type: 'dust', lesson: l, card: cd, title: cd.term, color: mix(hex(l.color), [1, 1, 1], 0.5), p: [lp[0] + Math.cos(t) * rr * R, lp[1] + u * R * 0.9, lp[2] + Math.sin(t) * rr * R] });
      edges.push({ a: l.node.i, b: cd.node.i, kind: 'dust' });
    });
  });
  // cross-links: lessons sharing tags (top 3 per lesson)
  const seen = new Set(); const ls = model.lessons;
  ls.forEach(l => {
    const cand = []; ls.forEach(o => { if (o === l) return; const w = l.tags.filter(t => o.tags.includes(t)).length; if (w) cand.push([w, o]); });
    cand.sort((x, y) => y[0] - x[0]).slice(0, 3).forEach(([w, o]) => { const key = Math.min(l.node.i, o.node.i) + '-' + Math.max(l.node.i, o.node.i); if (!seen.has(key)) { seen.add(key); edges.push({ a: l.node.i, b: o.node.i, kind: 'cross', w }); } });
  });
  return { nodes, edges };
}
function cross(a, b) { return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]; }
function norm(a) { const l = Math.hypot(...a) || 1; return a.map(v => v / l); }

/* ---------- shaders ---------- */
const STAR_VS = 'attribute float aSize; attribute float aAlpha; attribute float aPhase; attribute float aAmp; attribute vec3 aColor;' +
  'uniform float uScale; uniform float uTime; uniform float uIntro; uniform float uZoomK; uniform float uMaxPx; varying vec3 vC; varying float vA;' +
  'void main(){ vec4 mv = modelViewMatrix * vec4(position * uIntro, 1.0); float tw = 1.0 + aAmp * sin(uTime * 1.7 + aPhase);' +
  ' gl_PointSize = clamp(aSize * tw * uZoomK * uScale / -mv.z, 2.5, uMaxPx); gl_Position = projectionMatrix * mv; vC = aColor; vA = aAlpha * smoothstep(0.0, 0.5, uIntro); }';
const STAR_FS = 'varying vec3 vC; varying float vA; void main(){ float d = length(gl_PointCoord - 0.5) * 2.0; if (d > 1.0) discard;' +
  ' float core = 1.0 - smoothstep(0.1, 0.3, d); float halo = pow(1.0 - d, 1.9); vec3 c = vC * halo * 1.7 + mix(vC, vec3(1.0), 0.7) * core * 1.5;' +
  ' c = (vec3(1.0) - exp(-c * 1.25)) * vA; gl_FragColor = vec4(c, clamp(max(c.r, max(c.g, c.b)), 0.0, 1.0)); }';
const LINE_VS = 'attribute vec3 aColor; uniform float uIntro; varying vec3 vC; void main(){ vC = aColor * smoothstep(0.1, 0.8, uIntro); gl_Position = projectionMatrix * modelViewMatrix * vec4(position * uIntro, 1.0); }';
const LINE_FS = 'varying vec3 vC; void main(){ gl_FragColor = vec4(vC, clamp(max(vC.r, max(vC.g, vC.b)), 0.0, 1.0)); }';

/* ---------- main ---------- */
export async function initScene(canvas, data, opts = {}) {
  const test = document.createElement('canvas');
  if (!(test.getContext('webgl2') || test.getContext('webgl'))) throw new Error('no webgl');
  try { await document.fonts.load('600 20px Prompt'); } catch {}
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const PR = Math.min(window.devicePixelRatio || 1, 2);
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(PR); renderer.setClearColor(0x000000, 0);
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(55, 1, 0.1, 300);
  const world = new THREE.Group(); scene.add(world);
  const host = canvas.parentElement;
  const isSmall = () => canvas.clientWidth < 640;

  const model = buildModel(data); const { nodes, edges } = layout(model); const N = nodes.length;
  const stats = { categories: model.cats.length, lessons: model.lessons.length, sections: nodes.filter(n => n.type === 'sec').length, cards: nodes.filter(n => n.type === 'dust').length, nodes: N };

  /* adjacency */
  const adj = nodes.map(() => new Set()); edges.forEach(e => { if (e.a >= 0) { adj[e.a].add(e.b); adj[e.b].add(e.a); } });

  /* star attributes */
  const pos = new Float32Array(N * 3), col = new Float32Array(N * 3), size = new Float32Array(N), alpha = new Float32Array(N), phase = new Float32Array(N), amp = new Float32Array(N);
  const baseA = new Float32Array(N), tgtA = new Float32Array(N); const rr = rng('phase');
  nodes.forEach((n, i) => {
    pos.set(n.p, i * 3); col.set(n.color, i * 3); phase[i] = rr() * 6.28;
    const empty = n.type === 'cat' && !n.count;
    if (n.type === 'cat') { size[i] = 3.0 + Math.min(n.count, 8) * 0.25; baseA[i] = empty ? 0.42 : 1; amp[i] = 0.05; }
    else if (n.type === 'lesson') { size[i] = 2.0; baseA[i] = 1; amp[i] = n.isNew ? 0.22 : 0.06; if (n.isNew) size[i] = 2.3; }
    else if (n.type === 'sec') { size[i] = 0.95; baseA[i] = 1; amp[i] = 0.18; }
    else { size[i] = 0.55; baseA[i] = 0.8; amp[i] = 0.35; }
    alpha[i] = tgtA[i] = baseA[i];
  });
  const sg = new THREE.BufferGeometry();
  sg.setAttribute('position', new THREE.BufferAttribute(pos, 3)); sg.setAttribute('aColor', new THREE.BufferAttribute(col, 3));
  sg.setAttribute('aSize', new THREE.BufferAttribute(size, 1)); sg.setAttribute('aPhase', new THREE.BufferAttribute(phase, 1)); sg.setAttribute('aAmp', new THREE.BufferAttribute(amp, 1));
  const aAlpha = new THREE.BufferAttribute(alpha, 1); aAlpha.setUsage(THREE.DynamicDrawUsage); sg.setAttribute('aAlpha', aAlpha);
  const uniforms = { uScale: { value: 600 }, uTime: { value: 0 }, uIntro: { value: reduce ? 1 : 0 }, uZoomK: { value: 1 }, uMaxPx: { value: 120 * PR } };
  const starMat = new THREE.ShaderMaterial({ uniforms, vertexShader: STAR_VS, fragmentShader: STAR_FS, transparent: true, depthWrite: false, depthTest: false, blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneFactor });
  const starPts = new THREE.Points(sg, starMat); starPts.frustumCulled = false; world.add(starPts);

  /* links */
  const baseB = { core: 0.3, cat: 0.62, sec: 0.42, dust: 0.2, cross: 0.2 };
  const E = edges.length; const lpos = new Float32Array(E * 6), lcol = new Float32Array(E * 6), eCur = new Float32Array(E).fill(1), eTgt = new Float32Array(E).fill(1);
  const ec = edges.map(e => { const A = e.a < 0 ? [0.55, 0.62, 1] : nodes[e.a].color; const B = nodes[e.b].color; return [A, e.kind === 'cross' ? mix(A, nodes[e.b].color, 0.5) : B]; });
  edges.forEach((e, k) => { const pa = e.a < 0 ? [0, 0, 0] : nodes[e.a].p; lpos.set(pa, k * 6); lpos.set(nodes[e.b].p, k * 6 + 3); });
  const lg = new THREE.BufferGeometry(); lg.setAttribute('position', new THREE.BufferAttribute(lpos, 3));
  const lcolAttr = new THREE.BufferAttribute(lcol, 3); lcolAttr.setUsage(THREE.DynamicDrawUsage); lg.setAttribute('aColor', lcolAttr);
  const lineMat = new THREE.ShaderMaterial({ uniforms, vertexShader: LINE_VS, fragmentShader: LINE_FS, transparent: true, depthWrite: false, depthTest: false, blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneFactor });
  const lines = new THREE.LineSegments(lg, lineMat); lines.frustumCulled = false; world.add(lines);
  const emptyCat = i => { const n = nodes[i]; return n && n.type === 'cat' && !n.count; };
  function writeLines() {
    edges.forEach((e, k) => { const f = eCur[k] * baseB[e.kind] * (e.kind === 'core' && emptyCat(e.b) ? 0.4 : 1) * (e.kind === 'cross' ? Math.min(1.6, 0.8 + (e.w || 1) * 0.3) : 1);
      const A = ec[k][0], B = ec[k][1]; for (let c = 0; c < 3; c++) { lcol[k * 6 + c] = A[c] * f; lcol[k * 6 + 3 + c] = B[c] * f; } });
    lcolAttr.needsUpdate = true;
  }
  writeLines();

  /* core + rings + deep starfield (kept from the original look) */
  const core = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture('#67e8f9'), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0.9 })); core.scale.set(3.4, 3.4, 1); world.add(core);
  const ico = new THREE.Mesh(new THREE.IcosahedronGeometry(1.0, 1), new THREE.MeshBasicMaterial({ color: 0xa5b4fc, wireframe: true, transparent: true, opacity: 0.5 })); world.add(ico);
  const rings = [];
  [[6.6, 0x22d3ee, 0.3], [9.4, 0x818cf8, -0.5]].forEach(([r, c, tilt]) => {
    const pts = []; for (let a = 0; a <= 128; a++) { const t = a / 128 * Math.PI * 2; pts.push(new THREE.Vector3(Math.cos(t) * r, 0, Math.sin(t) * r)); }
    const ring = new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineBasicMaterial({ color: c, transparent: true, opacity: 0.12 }));
    ring.rotation.x = Math.PI / 2 + tilt * 0.3; ring.rotation.z = tilt; world.add(ring); rings.push(ring);
  });
  const STAR = isSmall() ? 700 : 1400; const sp = new Float32Array(STAR * 3), sc = new Float32Array(STAR * 3);
  const pal = ['#818cf8', '#22d3ee', '#34d399', '#ffffff', '#f472b6'].map(c => new THREE.Color(c)); const r2 = rng('bg');
  for (let i = 0; i < STAR; i++) { const r = 9 + r2() * 45; const u = r2() * 2 - 1, t = r2() * Math.PI * 2, q = Math.sqrt(1 - u * u); sp.set([Math.cos(t) * q * r, u * r * 0.7, Math.sin(t) * q * r], i * 3); const c = pal[i % pal.length]; sc.set([c.r, c.g, c.b], i * 3); }
  const bg = new THREE.BufferGeometry(); bg.setAttribute('position', new THREE.BufferAttribute(sp, 3)); bg.setAttribute('color', new THREE.BufferAttribute(sc, 3));
  const bgStars = new THREE.Points(bg, new THREE.PointsMaterial({ size: 0.11, map: glowTexture('#ffffff'), vertexColors: true, transparent: true, opacity: 0.7, blending: THREE.AdditiveBlending, depthWrite: false, sizeAttenuation: true }));
  scene.add(bgStars);

  /* travelling pulses along links (cat→lesson, core→cat) */
  const pulseEdges = edges.map((e, k) => k).filter(k => edges[k].kind === 'core' || edges[k].kind === 'cat'); const PN = reduce ? 0 : Math.min(28, pulseEdges.length);
  const ppos = new Float32Array(Math.max(PN, 1) * 3), pcol = new Float32Array(Math.max(PN, 1) * 3), psz = new Float32Array(Math.max(PN, 1)).fill(0.42), pal2 = new Float32Array(Math.max(PN, 1)), pph = new Float32Array(Math.max(PN, 1)), pamp = new Float32Array(Math.max(PN, 1));
  const pulses = []; const rp = rng('pulse');
  for (let i = 0; i < PN; i++) { const k = pulseEdges[Math.floor(rp() * pulseEdges.length)]; pulses.push({ k, t: rp() }); pcol.set(nodes[edges[k].b].color, i * 3); }
  const pg = new THREE.BufferGeometry(); pg.setAttribute('position', new THREE.BufferAttribute(ppos, 3)); pg.setAttribute('aColor', new THREE.BufferAttribute(pcol, 3));
  pg.setAttribute('aSize', new THREE.BufferAttribute(psz, 1)); const pAl = new THREE.BufferAttribute(pal2, 1); pAl.setUsage(THREE.DynamicDrawUsage); pg.setAttribute('aAlpha', pAl);
  pg.setAttribute('aPhase', new THREE.BufferAttribute(pph, 1)); pg.setAttribute('aAmp', new THREE.BufferAttribute(pamp, 1)); pg.setDrawRange(0, PN);
  const pulsePts = new THREE.Points(pg, new THREE.ShaderMaterial({ uniforms, vertexShader: STAR_VS, fragmentShader: STAR_FS, transparent: true, depthWrite: false, depthTest: false, blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneFactor }));
  pulsePts.frustumCulled = false; if (PN) world.add(pulsePts);

  /* ---------- DOM overlay: labels, tooltip, controls ---------- */
  const layer = document.createElement('div'); layer.className = 'g-layer'; host.insertBefore(layer, canvas.nextSibling);
  const mkLab = (cls, html, color) => { const d = document.createElement('div'); d.className = 'g-lab ' + cls; d.style.setProperty('--c', color); d.innerHTML = html; layer.appendChild(d); return d; };
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const labels = []; // {node, el, w, h, pri, vis}
  nodes.forEach(n => {
    if (n.type === 'cat') { n.lab = { n, el: mkLab('g-cat' + (n.count ? '' : ' empty'), esc(n.title) + (n.count ? ' <b>· ' + n.count + '</b>' : ''), css(n.color)), pri: 100, dy: 18 }; }
    else if (n.type === 'lesson') { n.lab = { n, el: mkLab('g-lesson', '<i></i>' + esc(shorten(n.title, 24)), css(n.color)), pri: 80, dy: 12 }; }
    if (n.lab) labels.push(n.lab);
  });
  const tip = document.createElement('a'); tip.className = 'g-tip'; tip.setAttribute('tabindex', '-1'); layer.appendChild(tip);
  const ctrl = document.createElement('div'); ctrl.className = 'g-ctrl';
  ctrl.innerHTML = '<button type="button" data-z="in" aria-label="ซูมเข้า">＋</button><button type="button" data-z="out" aria-label="ซูมออก">－</button><button type="button" data-z="reset" aria-label="รีเซ็ตมุมมอง">⟲</button>';
  host.appendChild(ctrl);

  /* ---------- view / camera ---------- */
  let zoomT = 1, zoom = 1, baseDist = 16, offX = 0, offY = 0; const tanH = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
  let boundR = 8; { const rs = nodes.map(n => Math.hypot(...n.p)).sort((a, b) => a - b); boundR = (rs[Math.floor(rs.length * 0.96)] || 6) * 1.14 + 0.6; }
  let W = 1, H = 1;
  function resize() {
    W = canvas.clientWidth; H = canvas.clientHeight; if (!W || !H) return; renderer.setSize(W, H, false); camera.aspect = W / H;
    // full-frame: galaxy centred in the whole hero card and scaled to fill it edge to edge
    const inner = host.querySelector('.hero-inner'); const wide = W / H > 1.3; const tall = !wide && inner && inner.offsetTop < H * 0.8;
    // tall hero (mobile): centre the galaxy in the open area above the stats/caption panel
    const cy = tall ? Math.max(0.2, inner.offsetTop / H / 2) : 0.5;
    const av = { cx: 0.5, cy, aw: 1.04, ah: 1.08 };
    const dv = boundR / (tanH * av.ah), dh = boundR / (tanH * camera.aspect * av.aw); baseDist = Math.max(dv, dh);
    if (wide) baseDist = dh * 1.45; // wide desktop hero: fit galaxy to the full width (top/bottom edges bleed off slightly)
    offX = (av.cx - 0.5) * 2; offY = (0.5 - av.cy) * 2; camera.updateProjectionMatrix();
    uniforms.uScale.value = H * PR / (2 * tanH);
  }
  const ro = new ResizeObserver(resize); ro.observe(canvas); resize();

  /* ---------- interaction ---------- */
  let rx = 0.28, ry = 0.4, tx = 0.28, ty = 0.4, vyaw = 0; const pointers = new Map(); let moved = 0, dragging = false, pinch0 = 0, zoom0 = 1;
  let hover = -1, pinned = -1, lastEv = null, hoverLock = false;
  const sx = new Float32Array(N), sy = new Float32Array(N), sz = new Float32Array(N);
  const tmp = new THREE.Vector3();
  const RAD = { cat: 30, lesson: 22, sec: 15, dust: 11 };
  function pick(cx, cy, touch) {
    let best = -1, bs = 1e9; const k = touch ? 1.5 : 1;
    for (let i = 0; i < N; i++) { const t = nodes[i].type; if (t === 'dust' && zoom < 1.25 && !(hover === i)) { /* dust only pickable when zoomed or already hovered */ } const dx = sx[i] - cx, dy = sy[i] - cy; const r = RAD[t] * k; const d2 = dx * dx + dy * dy; if (d2 > r * r) continue; const s = Math.sqrt(d2) / r - (t === 'cat' ? 0.3 : t === 'lesson' ? 0.2 : t === 'sec' ? 0.1 : 0); if (s < bs) { bs = s; best = i; } }
    return best;
  }
  function setFocus(i) {
    if (i === focus) return; focus = i;
    for (let a = 0; a < N; a++) tgtA[a] = baseA[a];
    for (let k = 0; k < E; k++) eTgt[k] = 1;
    if (i >= 0) {
      const keep = new Set([i, ...adj[i]]);
      if (nodes[i].type === 'cat') nodes[i].cat.lessons.forEach(l => keep.add(l.node.i));
      for (let a = 0; a < N; a++) if (!keep.has(a)) tgtA[a] = baseA[a] * (nodes[a].type === 'dust' ? 0.06 : 0.14); else tgtA[a] = Math.min(1, baseA[a] + 0.25);
      for (let k = 0; k < E; k++) { const e = edges[k]; const touches = e.a === i || e.b === i; eTgt[k] = touches ? 3.2 : (keep.has(e.a) && keep.has(e.b)) ? 0.8 : 0.1; }
    }
    animating = true; showTip(i);
  }
  let focus = -2, animating = false; setFocus(-1);
  function showTip(i) {
    if (i < 0) { tip.classList.remove('on'); tip.removeAttribute('href'); return; }
    const n = nodes[i]; let kind = '', sub = '';
    if (n.type === 'cat') { kind = 'หมวด'; sub = n.count ? n.count + ' บทเรียน' : 'ยังไม่มีบทเรียน — เร็ว ๆ นี้'; }
    else if (n.type === 'lesson') { kind = 'บทเรียน'; sub = n.lesson.cat.name + ' · ' + n.lesson.sections.length + ' หัวข้อ'; }
    else if (n.type === 'sec') { kind = 'หัวข้อ'; sub = n.lesson.title; }
    else { kind = 'แฟลชการ์ด'; sub = n.lesson.title; }
    tip.style.setProperty('--c', css(n.color)); tip.innerHTML = '<small>' + kind + '</small><b>' + esc(shorten(n.title, 60)) + '</b><span>' + esc(shorten(sub, 54)) + '</span>';
    const u = urlFor(n); if (u) tip.setAttribute('href', u); else tip.removeAttribute('href'); tip.classList.add('on'); tip.dataset.i = i;
  }
  function urlFor(n) {
    if (n.type === 'lesson') return '#/lesson/' + encodeURIComponent(n.lesson.slug);
    if (n.type === 'sec') return '#/lesson/' + encodeURIComponent(n.lesson.slug) + '/' + encodeURIComponent(n.sec.id);
    if (n.type === 'dust') return '#/lesson/' + encodeURIComponent(n.lesson.slug) + '/glossary';
    return '';
  }
  function activate(i) {
    const n = nodes[i]; if (!n) return;
    if (n.type === 'cat') { if (opts.onCategory) opts.onCategory(n.title); return; }
    const u = urlFor(n); if (u) location.hash = u;
  }
  const onDown = e => {
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY }); moved = 0; lastEv = e;
    if (pointers.size === 2) { const [a, b] = [...pointers.values()]; pinch0 = Math.hypot(a.x - b.x, a.y - b.y); zoom0 = zoomT; }
    if (e.pointerType === 'mouse') { try { canvas.setPointerCapture(e.pointerId); } catch {} }
  };
  const onMove = e => {
    const rect = canvas.getBoundingClientRect(); const px = e.clientX - rect.left, py = e.clientY - rect.top; lastEv = e;
    const p = pointers.get(e.pointerId);
    if (p) {
      const dx = e.clientX - p.x, dy = e.clientY - p.y; p.x = e.clientX; p.y = e.clientY;
      if (pointers.size === 2) { const [a, b] = [...pointers.values()]; const d = Math.hypot(a.x - b.x, a.y - b.y); if (pinch0 > 0) zoomT = clampZ(zoom0 * d / pinch0); moved = 99; dragging = false; return; }
      moved += Math.abs(dx) + Math.abs(dy);
      if (moved > 5) { dragging = true; ty += dx * 0.008; tx = Math.max(-1.2, Math.min(1.2, tx + dy * 0.006)); vyaw = dx * 0.0007; canvas.style.cursor = 'grabbing'; }
    } else if (e.pointerType === 'mouse') { const i = pick(px, py, false); canvas.style.cursor = i >= 0 ? 'pointer' : 'grab'; if (i !== hover) { hover = i; setFocus(pinned >= 0 && i < 0 ? pinned : i); } placeTip(px, py); }
  };
  const onUp = e => {
    const had = pointers.has(e.pointerId); pointers.delete(e.pointerId); if (pointers.size < 2) pinch0 = 0;
    if (!had) return; dragging = false; canvas.style.cursor = e.pointerType === 'mouse' ? 'grab' : '';
    if (moved <= 5 && e.type === 'pointerup') {
      const rect = canvas.getBoundingClientRect(); const px = e.clientX - rect.left, py = e.clientY - rect.top; const touch = e.pointerType !== 'mouse'; const i = pick(px, py, touch);
      if (i < 0) { pinned = -1; if (touch) { hover = -1; setFocus(-1); } return; }
      const n = nodes[i];
      if (!touch || n.type === 'lesson' || n.type === 'cat' || pinned === i) { activate(i); }
      else { pinned = i; hover = i; setFocus(i); placeTip(px, py); }
    }
  };
  const onLeave = e => { if (e.pointerType === 'mouse' && !pointers.size) { hover = -1; lastEv = null; setFocus(pinned); } };
  const onWheel = e => { if (e.ctrlKey || e.metaKey) { e.preventDefault(); zoomT = clampZ(zoomT * Math.exp(-e.deltaY * 0.01)); } };
  const clampZ = z => Math.max(0.6, Math.min(3.2, z));
  canvas.addEventListener('pointerdown', onDown); canvas.addEventListener('pointermove', onMove); canvas.addEventListener('pointerup', onUp); canvas.addEventListener('pointercancel', onUp); canvas.addEventListener('pointerleave', onLeave);
  canvas.addEventListener('wheel', onWheel, { passive: false }); canvas.style.cursor = 'grab';
  const onCtrl = e => { const b = e.target.closest('button'); if (!b) return; const z = b.dataset.z; if (z === 'in') zoomT = clampZ(zoomT * 1.35); else if (z === 'out') zoomT = clampZ(zoomT / 1.35); else { zoomT = 1; tx = 0.28; ty = ry; } };
  ctrl.addEventListener('click', onCtrl);
  function placeTip(px, py) { tip.style.transform = 'translate(' + Math.round(Math.min(Math.max(px + 16, 6), W - 230)) + 'px,' + Math.round(Math.min(Math.max(py + 14, 6), H - 80)) + 'px)'; }

  /* ---------- loop ---------- */
  let visible = true, raf = 0, last = performance.now(); const clock = new THREE.Clock(); let frame = 0;
  const io = new IntersectionObserver(es => { visible = es[0].isIntersecting; if (visible && !raf) { last = performance.now(); loop(); } }, { threshold: 0 }); io.observe(canvas);
  const onVis = () => { if (!document.hidden && visible && !raf) { last = performance.now(); loop(); } }; document.addEventListener('visibilitychange', onVis);
  const secLabs = new Map();
  function secLabel(n) { let l = secLabs.get(n.i); if (!l) { l = { n, el: mkLab('g-sec', esc(shorten(n.title, 28)), css(n.color)), pri: 40, dy: 7 }; secLabs.set(n.i, l); } return l; }
  const placed = [];
  function updateLabels() {
    const cand = []; const focusSet = focus >= 0 ? new Set([focus, ...adj[focus]]) : null;
    labels.forEach(l => cand.push(l));
    const wantSec = zoom >= 1.7;
    if (focus >= 0) { const f = nodes[focus]; const L = f.type === 'lesson' ? f.lesson : (f.type === 'sec' || f.type === 'dust') ? f.lesson : null; if (L) L.sections.forEach(s => cand.push(secLabel(s.node))); }
    else if (wantSec) { model.lessons.forEach(L => L.sections.forEach(s => { if (sz[s.node.i] < 0 && Math.hypot(sx[s.node.i] - W / 2, sy[s.node.i] - H / 2) < Math.max(W, H)) cand.push(secLabel(s.node)); })); }
    const on = new Set(cand);
    secLabs.forEach(l => { if (!on.has(l)) l.el.style.opacity = 0; });
    const items = cand.map(l => { const i = l.n.i; let pri = l.pri; if (focus === i) pri += 200; else if (focusSet && focusSet.has(i)) pri += 120; return { l, i, pri }; }).sort((a, b) => b.pri - a.pri);
    placed.length = 0;
    for (const it of items) {
      const { l, i } = it; const el = l.el; if (!l.w) { l.w = el.offsetWidth; l.h = el.offsetHeight; }
      const depth = sz[i]; const dist = baseDist / zoom; const behind = Math.max(0, Math.min(1, (-depth - (dist - boundR)) / (2 * boundR))); // depth = view z (negative)
      let x = sx[i] - l.w / 2, y = sy[i] + l.dy + (l.n.type === 'cat' ? Math.min(size[i] * 3, 18) : 0); x = Math.max(4, Math.min(W - l.w - 4, x)); y = Math.max(4, Math.min(H - l.h - 4, y));
      let ok = intro >= 0.85 && sx[i] > -50 && sx[i] < W + 50 && sy[i] > -50 && sy[i] < H + 50;
      if (ok && focus !== i && l.n.type !== 'cat') { for (const r of placed) { if (x < r[2] + 3 && x + l.w + 3 > r[0] && y < r[3] + 2 && y + l.h + 2 > r[1]) { ok = false; break; } } }
      if (ok && l.n.type === 'cat') { // category pills never hide; nudge down/up to avoid other pills
        for (let tries = 0; tries < 6; tries++) { const hit = placed.find(r => r[4] && x < r[2] + 2 && x + l.w + 2 > r[0] && y < r[3] + 2 && y + l.h + 2 > r[1]); if (!hit) break; y = hit[3] + 3; }
        y = Math.min(y, H - l.h - 4); }
      if (ok) placed.push([x, y, x + l.w, y + l.h, l.n.type === 'cat']);
      let o = ok ? (focusSet ? (focusSet.has(i) ? 1 : 0.15) : 1) * (l.n.type === 'cat' ? (l.n.count ? 1 : 0.55) : 0.35 + 0.65 * (1 - behind)) : 0;
      if (l.n.type === 'sec' && !focusSet) o *= 0.85;
      el.style.transform = 'translate(' + x.toFixed(1) + 'px,' + y.toFixed(1) + 'px)'; el.style.opacity = o.toFixed(2);
    }
  }
  let intro = reduce ? 1 : 0, auto = 0; const proj = new THREE.Matrix4();
  function loop() {
    raf = 0; if (!visible || document.hidden) return;
    const now = performance.now(); const dt = Math.min(0.05, (now - last) / 1000); last = now; const t = clock.getElapsedTime(); frame++;
    if (intro < 1) { intro = Math.min(1, intro + dt / 1.9); uniforms.uIntro.value = 1 - Math.pow(1 - intro, 3); }
    uniforms.uTime.value = reduce ? 0 : t;
    // rotation
    const freeze = dragging || pointers.size > 0 || hover >= 0 || pinned >= 0; const spin = reduce ? 0 : (freeze ? 0 : 0.1);
    if (!dragging) { ty += dt * spin + vyaw; vyaw *= 0.94; }
    rx += (tx - rx) * 0.08; ry += (ty - ry) * 0.08; world.rotation.set(rx, ry, 0);
    zoom += (zoomT - zoom) * 0.14; if (Math.abs(zoomT - zoom) < 0.0005) zoom = zoomT;
    uniforms.uZoomK.value = Math.pow(zoom, -0.45); const d = baseDist / zoom; camera.position.set(0, 0, d); camera.lookAt(0, 0, 0); world.position.set(offX * d * tanH * camera.aspect, offY * d * tanH, 0);
    world.updateMatrixWorld(true); camera.updateMatrixWorld(); proj.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    const I = uniforms.uIntro.value; const wm = world.matrixWorld; const vm = camera.matrixWorldInverse;
    for (let i = 0; i < N; i++) {
      tmp.set(pos[i * 3] * I, pos[i * 3 + 1] * I, pos[i * 3 + 2] * I).applyMatrix4(wm); const vz = tmp.applyMatrix4(vm).z; tmp.applyMatrix4(camera.projectionMatrix);
      sx[i] = (tmp.x * 0.5 + 0.5) * W; sy[i] = (-tmp.y * 0.5 + 0.5) * H; sz[i] = vz;
    }
    // hover re-pick while the graph moves under a still mouse
    if (lastEv && lastEv.pointerType === 'mouse' && !pointers.size && frame % 3 === 0) { const rect = canvas.getBoundingClientRect(); const i = pick(lastEv.clientX - rect.left, lastEv.clientY - rect.top, false); if (i !== hover) { hover = i; setFocus(pinned >= 0 && i < 0 ? pinned : i); canvas.style.cursor = i >= 0 ? 'pointer' : 'grab'; } }
    if (focus >= 0) { /* keep tooltip glued to the focused star */ const i = focus; if (pinned === i || hover === i) { const px = Math.min(Math.max(sx[i] + 14, 6), W - 230), py = Math.min(Math.max(sy[i] + 12, 6), H - 80); tip.style.transform = 'translate(' + px.toFixed(0) + 'px,' + py.toFixed(0) + 'px)'; } }
    // smooth highlight transitions
    if (animating) {
      let any = false; const k = 1 - Math.exp(-dt * 9);
      for (let i = 0; i < N; i++) { const df = tgtA[i] - alpha[i]; if (Math.abs(df) > 0.003) { alpha[i] += df * k; any = true; } else alpha[i] = tgtA[i]; }
      let anyE = false; for (let j = 0; j < E; j++) { const df = eTgt[j] - eCur[j]; if (Math.abs(df) > 0.004) { eCur[j] += df * k; anyE = true; } else eCur[j] = eTgt[j]; }
      aAlpha.needsUpdate = true; if (anyE) writeLines(); animating = any || anyE;
    }
    // pulses
    if (PN) { for (let i = 0; i < PN; i++) { const p = pulses[i]; p.t += dt * 0.28; if (p.t >= 1) { p.t = 0; p.k = pulseEdges[Math.floor(Math.random() * pulseEdges.length)]; pcol.set(nodes[edges[p.k].b].color, i * 3); pg.attributes.aColor.needsUpdate = true; }
        const e = edges[p.k]; const a = e.a < 0 ? [0, 0, 0] : nodes[e.a].p; const b = nodes[e.b].p; const s = p.t; ppos[i * 3] = a[0] + (b[0] - a[0]) * s; ppos[i * 3 + 1] = a[1] + (b[1] - a[1]) * s; ppos[i * 3 + 2] = a[2] + (b[2] - a[2]) * s; pal2[i] = Math.sin(s * Math.PI) * (focus >= 0 ? 0.25 : 0.85); }
      pg.attributes.position.needsUpdate = true; pAl.needsUpdate = true; }
    ico.rotation.x = t * 0.3; ico.rotation.y = t * 0.45; core.scale.setScalar((3.2 + Math.sin(t * 2) * 0.25) * Math.max(0.01, I));
    if (!reduce) { bgStars.rotation.y = t * 0.008; rings.forEach((r, i) => { r.rotation.z += dt * 0.03 * (i % 2 ? -1 : 1); }); }
    updateLabels();
    renderer.render(scene, camera);
    raf = requestAnimationFrame(loop);
  }
  loop();

  const api = {
    stats,
    /* test/debug helpers */
    _debug: { nodes, screen: i => ({ x: sx[i], y: sy[i] }), focus: () => focus },
    dispose() {
      cancelAnimationFrame(raf); raf = 0; visible = false; ro.disconnect(); io.disconnect(); document.removeEventListener('visibilitychange', onVis);
      canvas.removeEventListener('pointerdown', onDown); canvas.removeEventListener('pointermove', onMove); canvas.removeEventListener('pointerup', onUp); canvas.removeEventListener('pointercancel', onUp); canvas.removeEventListener('pointerleave', onLeave); canvas.removeEventListener('wheel', onWheel);
      ctrl.removeEventListener('click', onCtrl); layer.remove(); ctrl.remove();
      scene.traverse(o => { if (o.geometry) o.geometry.dispose(); if (o.material) { if (o.material.map) o.material.map.dispose(); o.material.dispose(); } });
      renderer.dispose();
    } };
  canvas.__kgraph = api._debug; // read-only handle for QA
  return api;
}
