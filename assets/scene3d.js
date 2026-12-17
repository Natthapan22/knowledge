/* scene3d.js — Yggdrasil: glowing cosmic World Tree in 3D (procedural, original art). Three.js r170 from CDN, lazy-loaded by app.js.
 * Trunk with roots below + crown of branches above, energy light flowing along the limbs, the Nine Realms as small glowing worlds,
 * background stars + nebula haze + drifting motes. Drag/touch to rotate (with inertia), gentle auto-rotate, ＋/－/⟲ zoom controls.
 * Perf: pixel ratio capped, merged geometry (few draw calls), pauses when hero is offscreen or tab hidden, static frame for prefers-reduced-motion.
 * Throws if WebGL is unavailable → app.js shows the CSS fallback.
 */
import * as THREE from 'https://cdn.jsdelivr.net/npm/three@0.170.0/build/three.module.js';

function rng(seed) { let s = 2166136261; for (let i = 0; i < seed.length; i++) { s ^= seed.charCodeAt(i); s = Math.imul(s, 16777619); } return () => { s |= 0; s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
function hazeTex() { const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d'); const grd = g.createRadialGradient(64, 64, 0, 64, 64, 64); [[0, 'rgba(255,255,255,.55)'], [0.35, 'rgba(255,255,255,.22)'], [0.7, 'rgba(255,255,255,.05)'], [1, 'rgba(255,255,255,0)']].forEach(s => grd.addColorStop(s[0], s[1])); g.fillStyle = grd; g.fillRect(0, 0, 128, 128); return new THREE.CanvasTexture(c); }

const GOLD = new THREE.Color('#ffc861'), TEAL = new THREE.Color('#3fe0d0'), VIOLET = new THREE.Color('#a78bfa'), PALE = new THREE.Color('#fff3d0');
const UP = new THREE.Vector3(0, 1, 0);

/* ---------- procedural tree skeleton ----------
 * limb = polyline with radii; kind: trunk | branch | root. s = distance from trunk centre (for energy flow). */
function buildTree(R, mobile) {
  const limbs = [], tips = [], joints = [];
  const bez = (p0, p1, p2, n) => { const out = []; for (let i = 0; i <= n; i++) { const t = i / n, a = (1 - t) * (1 - t), b = 2 * (1 - t) * t, c = t * t; out.push(new THREE.Vector3(a * p0.x + b * p1.x + c * p2.x, a * p0.y + b * p1.y + c * p2.y, a * p0.z + b * p1.z + c * p2.z)); } return out; };
  const plen = pts => { let l = 0; for (let i = 1; i < pts.length; i++) l += pts[i].distanceTo(pts[i - 1]); return l; };

  // grow one limb as a quadratic curve: leaves 'start' heading 'dir', bends toward 'target dir'
  function limb(start, dir, target, len, r0, r1, s0, kind, segs) {
    const end = start.clone().addScaledVector(dir, len * 0.5).addScaledVector(target, len * 0.5);
    // control point along initial dir → smooth departure
    const ctrl = start.clone().addScaledVector(dir, len * 0.55);
    const pts = bez(start, ctrl, end, segs);
    const L = plen(pts); limbs.push({ pts, r0, r1, s0, s1: s0 + L, kind });
    const td = new THREE.Vector3().subVectors(pts[pts.length - 1], pts[pts.length - 2]).normalize();
    return { end: pts[pts.length - 1].clone(), dir: td, s: s0 + L };
  }
  const horiz = a => new THREE.Vector3(Math.cos(a), 0, Math.sin(a));

  function grow(start, dir, len, rad, depth, s0, kind, maxDepth) {
    const isB = kind === 'branch';
    // target direction: spread outward + rise (branches) / spread outward + slight dive then flatten (roots)
    const target = dir.clone();
    const r1 = depth >= maxDepth ? rad * 0.3 : rad * 0.66;
    const e = limb(start, dir, target, len, rad, r1, s0, kind, depth === 0 ? 8 : 6);
    if (depth >= maxDepth) { tips.push({ p: e.end, kind, s: e.s }); return; }
    const n = depth === 0 ? (isB ? 3 : 2) : (R() < 0.3 ? 3 : 2);
    if (depth > 0) joints.push({ p: e.end, kind });
    for (let i = 0; i < n; i++) {
      // fan children around the parent's heading, in the plane perpendicular to it, biased outward
      const out = e.end.clone(); out.y = 0; if (out.lengthSq() < 1e-4) out.copy(horiz(R() * 6.28)); out.normalize();
      const side = new THREE.Vector3().crossVectors(UP, out).normalize();
      const fan = (i - (n - 1) / 2) * (depth === 0 ? 0.55 : 0.7) + (R() - 0.5) * 0.3;
      const nd = new THREE.Vector3();
      const outward = (depth === 0 ? 0.95 : 0.75) + R() * 0.25;
      nd.addScaledVector(out, outward).addScaledVector(side, fan);
      if (isB) nd.y = (depth === 0 ? 0.55 : 0.5) + R() * 0.3 - (depth >= 2 ? 0.1 : 0);
      else nd.y = depth === 0 ? -(0.75 + R() * 0.25) : -(0.45 + R() * 0.3) * (depth >= 2 ? 0.6 : 1);
      nd.normalize();
      const startDir = e.dir.clone().lerp(nd, 0.5).normalize();
      grow(e.end, startDir, len * (0.66 + R() * 0.1), r1 * 0.92, depth + 1, e.s, kind, maxDepth);
    }
  }

  // trunk
  const trunkTop = new THREE.Vector3(0, 1.25, 0), trunkBase = new THREE.Vector3(0, -1.15, 0);
  const tpts = []; for (let i = 0; i <= 14; i++) { const t = i / 14; tpts.push(new THREE.Vector3(Math.sin(t * 4.2) * 0.06, trunkBase.y + (trunkTop.y - trunkBase.y) * t, Math.cos(t * 3.4) * 0.05)); }
  limbs.push({ pts: tpts, r0: 0.36, r1: 0.24, s0: 1.15, s1: 3.55, kind: 'trunk' });

  // crown: a short leader + primary limbs that spread out
  const NB = 6; const lead = limb(trunkTop, UP.clone(), UP.clone(), 0.55, 0.24, 0.17, 3.55, 'branch', 5);
  for (let i = 0; i < NB; i++) {
    const a = i / NB * Math.PI * 2 + R() * 0.5; const out = horiz(a);
    const d = out.clone().multiplyScalar(0.95).addScaledVector(UP, 0.45 + R() * 0.25).normalize();
    const from = i % 2 ? lead.end : trunkTop.clone().lerp(lead.end, 0.35 + R() * 0.4);
    grow(from, d, 1.35 + R() * 0.25, 0.15, 1, 4.1, 'branch', mobile ? 3 : 4);
  }
  grow(lead.end, UP.clone(), 1.0, 0.16, 1, lead.s, 'branch', mobile ? 3 : 4);
  // roots: primary roots spread outward and down
  const NR = 6;
  for (let i = 0; i < NR; i++) {
    const a = i / NR * Math.PI * 2 + 0.4 + R() * 0.4; const out = horiz(a);
    const d = out.clone().multiplyScalar(0.9).addScaledVector(UP, -(0.7 + R() * 0.2)).normalize();
    grow(trunkBase, d, 1.15 + R() * 0.2, 0.17, 1, 1.15, 'root', 3);
  }
  // buttress roots hugging trunk base
  return { limbs, tips, joints };
}

/* tapered tube merged for all limbs; attributes: aS (flow distance), aKind */
function tubeGeometry(limbs, radial) {
  const P = [], N = [], S = [], K = [], I = []; let base = 0;
  for (const L of limbs) {
    const pts = L.pts, n = pts.length; const lens = [0];
    for (let i = 1; i < n; i++) lens.push(lens[i - 1] + pts[i].distanceTo(pts[i - 1]));
    const total = lens[n - 1] || 1;
    let normal = null;
    for (let i = 0; i < n; i++) {
      const t = new THREE.Vector3().subVectors(pts[Math.min(n - 1, i + 1)], pts[Math.max(0, i - 1)]).normalize();
      if (!normal) { const a = Math.abs(t.y) < 0.9 ? UP : new THREE.Vector3(1, 0, 0); normal = new THREE.Vector3().crossVectors(t, a).normalize(); }
      else { normal = normal.clone().addScaledVector(t, -normal.dot(t)).normalize(); }
      const b = new THREE.Vector3().crossVectors(t, normal).normalize();
      const f = i / (n - 1); const r = L.r0 + (L.r1 - L.r0) * Math.pow(f, 0.8);
      const s = L.s0 + (L.s1 - L.s0) * (lens[i] / total);
      for (let j = 0; j <= radial; j++) {
        const a = j / radial * Math.PI * 2; const nx = Math.cos(a), ny = Math.sin(a);
        const nv = new THREE.Vector3().addScaledVector(normal, nx).addScaledVector(b, ny);
        P.push(pts[i].x + nv.x * r, pts[i].y + nv.y * r, pts[i].z + nv.z * r); N.push(nv.x, nv.y, nv.z); S.push(s); K.push(L.kind === 'root' ? 1 : 0);
      }
    }
    for (let i = 0; i < n - 1; i++) for (let j = 0; j < radial; j++) { const a = base + i * (radial + 1) + j, b2 = a + radial + 1; I.push(a, b2, a + 1, b2, b2 + 1, a + 1); }
    base += n * (radial + 1);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3));
  g.setAttribute('aS', new THREE.Float32BufferAttribute(S, 1)); g.setAttribute('aKind', new THREE.Float32BufferAttribute(K, 1));
  g.setIndex(I); return g;
}

const TREE_VS = `attribute float aS; attribute float aKind; varying float vS; varying float vK; varying vec3 vN; varying vec3 vV; varying vec3 vP;
void main(){ vS=aS; vK=aKind; vP=position; vec4 mv=modelViewMatrix*vec4(position,1.0); vN=normalize(normalMatrix*normal); vV=normalize(-mv.xyz); gl_Position=projectionMatrix*mv; }`;
const TREE_FS = `uniform float uTime; uniform float uIntro; varying float vS; varying float vK; varying vec3 vN; varying vec3 vV; varying vec3 vP;
void main(){
  vec3 n=normalize(vN); float ndv=abs(dot(n,normalize(vV)));
  float rim=pow(1.0-ndv,1.8);
  float lam=0.5+0.5*max(dot(n,normalize(vec3(-0.4,0.6,0.8))),0.0);
  float grain=0.9+0.1*sin(vS*40.0+vP.x*9.0);
  vec3 bark=mix(vec3(0.16,0.11,0.26),vec3(0.09,0.13,0.26),vK)*lam*grain;
  float pulse=pow(0.5+0.5*sin((vS*1.1 - uTime*1.2)*2.0),8.0);
  float pulse2=pow(0.5+0.5*sin((vS*0.6 - uTime*0.55)*2.0+2.1),12.0);
  vec3 gold=vec3(1.0,0.74,0.32), teal=vec3(0.25,0.90,0.82), violet=vec3(0.62,0.48,1.0);
  vec3 flow=mix(gold,teal,smoothstep(2.5,6.5,vS)); flow=mix(flow,violet,vK*0.6*smoothstep(1.5,4.5,vS));
  vec3 col=bark;
  col+=flow*(0.18+0.95*rim);
  col+=mix(gold,vec3(1.0,0.96,0.85),0.5)*pulse*1.1;
  col+=teal*pulse2*0.45;
  col+=gold*exp(-vS*0.5)*0.35;
  float g=smoothstep(uIntro*12.0-1.2,uIntro*12.0,vS); col*=(1.0-g);
  gl_FragColor=vec4(col,1.0);
}`;

// procedural round glow sprite (no texture → no square artifacts)
const GLOW_VS = `attribute vec3 aColor; attribute float aSize; attribute float aPhase; uniform float uScale; uniform float uTime; varying vec3 vC; varying float vA;
void main(){ vC=aColor; vA=0.6+0.4*sin(uTime*1.6+aPhase); vec4 mv=modelViewMatrix*vec4(position,1.0); gl_PointSize=clamp(aSize*uScale/max(0.1,-mv.z),1.5,90.0); gl_Position=projectionMatrix*mv; }`;
const GLOW_FS = `uniform float uAlpha; varying vec3 vC; varying float vA; void main(){ float d=length(gl_PointCoord-0.5)*2.0; if(d>1.0) discard; float core=1.0-smoothstep(0.0,0.35,d); float halo=pow(1.0-d,2.2); vec3 c=vC*halo*1.3+mix(vC,vec3(1.0),0.6)*core; gl_FragColor=vec4(c*vA*uAlpha,1.0); }`;

export async function initScene(canvas, data, opts = {}) {
  const test = document.createElement('canvas');
  if (!(test.getContext('webgl2') || test.getContext('webgl'))) throw new Error('no webgl');
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const mobile = canvas.clientWidth < 640 || matchMedia('(pointer:coarse)').matches;
  const PR = Math.min(window.devicePixelRatio || 1, mobile ? 1.5 : 2);
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: !mobile, alpha: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(PR); renderer.setClearColor(0x000000, 0);
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(50, 1, 0.1, 300);
  const world = new THREE.Group(); scene.add(world);
  const host = canvas.parentElement;
  const R = rng('yggdrasil-diamante');
  const HT = hazeTex();

  /* ---------- tree ---------- */
  const { limbs, tips } = buildTree(R, mobile);
  const box = new THREE.Box3(); limbs.forEach(L => L.pts.forEach(p => box.expandByPoint(p)));
  const center = box.getCenter(new THREE.Vector3()); const size = box.getSize(new THREE.Vector3());
  limbs.forEach(L => L.pts.forEach(p => p.sub(center))); tips.forEach(t => t.p.sub(center));

  const uniforms = { uTime: { value: 0 }, uIntro: { value: reduce ? 1 : 0 } };
  const treeMat = new THREE.ShaderMaterial({ uniforms, vertexShader: TREE_VS, fragmentShader: TREE_FS });
  world.add(new THREE.Mesh(tubeGeometry(limbs, mobile ? 5 : 7), treeMat));

  function makePoints(arr, alpha, parent) { // arr: [{p, c, size}]
    const n = arr.length; const p = new Float32Array(n * 3), c = new Float32Array(n * 3), s = new Float32Array(n), ph = new Float32Array(n);
    arr.forEach((d, i) => { p.set([d.p.x, d.p.y, d.p.z], i * 3); c.set([d.c.r, d.c.g, d.c.b], i * 3); s[i] = d.size; ph[i] = R() * 6.28; });
    const g = new THREE.BufferGeometry(); const pa = new THREE.BufferAttribute(p, 3); pa.setUsage(THREE.DynamicDrawUsage); g.setAttribute('position', pa);
    g.setAttribute('aColor', new THREE.BufferAttribute(c, 3)); g.setAttribute('aSize', new THREE.BufferAttribute(s, 1)); g.setAttribute('aPhase', new THREE.BufferAttribute(ph, 1));
    const u = { uTime: { value: 0 }, uScale: { value: 400 }, uAlpha: { value: alpha } };
    const pts = new THREE.Points(g, new THREE.ShaderMaterial({ uniforms: u, vertexShader: GLOW_VS, fragmentShader: GLOW_FS, transparent: true, depthWrite: false, depthTest: false, blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor }));
    pts.frustumCulled = false; parent.add(pts); return { pts, u, pa, p };
  }
  const tint = (s, kind) => { let c = GOLD.clone().lerp(TEAL, Math.min(1, Math.max(0, (s - 3) / 4))); if (kind === 'root') c.lerp(VIOLET, Math.min(0.75, Math.max(0, (s - 1.5) / 3.5))); return c; };

  // luminous motes hugging limbs and gathering at tips (foliage / root glow)
  const dust = [];
  for (const L of limbs) for (let i = 0; i < L.pts.length - 1; i++) {
    const k = L.kind === 'trunk' ? 4 : 3;
    for (let j = 0; j < k; j++) { const p = new THREE.Vector3().lerpVectors(L.pts[i], L.pts[i + 1], R()); const rr = L.r0 * 1.3 + 0.06; p.x += (R() - .5) * rr * 2; p.y += (R() - .5) * rr * 2; p.z += (R() - .5) * rr * 2; dust.push({ p, c: tint(L.s0, L.kind), size: 0.05 + R() * 0.07 }); }
  }
  for (const t of tips) for (let j = 0; j < (mobile ? 8 : 12); j++) { const p = t.p.clone(); const rr = 0.22 + R() * 0.3; p.x += (R() - .5) * rr * 2; p.y += (R() - .5) * rr * 2; p.z += (R() - .5) * rr * 2; const c = tint(t.s, t.kind); if (R() < 0.25) c.lerp(PALE, 0.6); dust.push({ p, c, size: 0.05 + R() * 0.1 }); }
  const dustP = makePoints(dust, 0.8, world);

  // soft halos: big faint sprites along limbs for bloom-like glow
  const haloArr = [];
  for (const L of limbs) for (let i = 0; i < L.pts.length; i += 2) haloArr.push({ p: L.pts[i], c: tint(L.s0, L.kind), size: (L.r0 + 0.25) * 2.2 });
  const haloP = makePoints(haloArr, 0.16, world);

  /* ---------- energy orbs flowing along limbs ---------- */
  const paths = limbs.filter(L => L.kind !== 'trunk');
  const FN = mobile ? 60 : 110; const flows = [];
  for (let i = 0; i < FN; i++) { const L = paths[Math.floor(R() * paths.length)]; flows.push({ L, t: R(), sp: 0.1 + R() * 0.18, c: L.kind === 'root' ? VIOLET.clone().lerp(TEAL, 0.45).lerp(PALE, 0.3) : GOLD.clone().lerp(PALE, 0.55), size: 0.1 + R() * 0.08 }); }
  const flowP = makePoints(flows.map(f => ({ p: f.L.pts[0], c: f.c, size: f.size })), 0.95, world);
  const fv = new THREE.Vector3();
  function placeFlows(dt) {
    flows.forEach((f, i) => {
      if (!reduce) { f.t += dt * f.sp; if (f.t > 1) { f.t = 0; if (R() < 0.3) f.L = paths[Math.floor(R() * paths.length)]; } }
      const pts = f.L.pts; const x = f.t * (pts.length - 1); const k = Math.min(pts.length - 2, Math.floor(x)); fv.lerpVectors(pts[k], pts[k + 1], x - k);
      flowP.p[i * 3] = fv.x; flowP.p[i * 3 + 1] = fv.y; flowP.p[i * 3 + 2] = fv.z;
    });
    flowP.pa.needsUpdate = true;
  }

  /* ---------- the Nine Realms ---------- */
  const realms = [['#ffd27a'], ['#5aa9ff'], ['#bfe9ff'], ['#6ee7a8'], ['#fff4c2'], ['#9b8bc8'], ['#ff9f5a'], ['#ff5a3c'], ['#9fd3ff']];
  const byLen = tips.slice().sort((a, b) => b.p.length() - a.p.length());
  const chosen = [];
  const wantRoot = t => t.kind === 'root';
  for (const pass of [false, true]) for (const t of byLen) { // 5 in the crown, 4 among roots
    const cnt = chosen.filter(c => wantRoot(c) === pass).length; if (cnt >= (pass ? 4 : 5)) continue;
    if (wantRoot(t) !== pass) continue; if (chosen.every(c => c.p.distanceTo(t.p) > 1.1)) chosen.push(t);
  }
  for (const t of byLen) { if (chosen.length >= 9) break; if (!chosen.includes(t)) chosen.push(t); }
  const realmObjs = [];
  chosen.slice(0, 9).forEach((t, i) => {
    const color = new THREE.Color(realms[i][0]); const rad = 0.15 + R() * 0.09;
    const m = new THREE.Mesh(new THREE.SphereGeometry(rad, 20, 14), new THREE.ShaderMaterial({
      uniforms: { uC: { value: color } },
      vertexShader: `varying vec3 vN; varying vec3 vV; varying vec3 vP; void main(){ vP=normal; vec4 mv=modelViewMatrix*vec4(position,1.0); vN=normalize(normalMatrix*normal); vV=normalize(-mv.xyz); gl_Position=projectionMatrix*mv; }`,
      fragmentShader: `uniform vec3 uC; varying vec3 vN; varying vec3 vV; varying vec3 vP; void main(){ float ndv=max(dot(normalize(vN),normalize(vV)),0.0);
        float light=0.3+0.7*max(dot(normalize(vN),normalize(vec3(-0.5,0.7,0.6))),0.0);
        float bands=0.85+0.15*sin(vP.y*16.0+vP.x*5.0); float rim=pow(1.0-ndv,2.5);
        vec3 c=uC*light*bands + uC*rim*1.3 + vec3(1.0)*rim*0.2; gl_FragColor=vec4(c,1.0); }` }));
    const dir = t.p.clone().normalize(); const pos = t.p.clone().addScaledVector(dir, rad * 0.8);
    m.position.copy(pos); world.add(m);
    const halo = makePoints([{ p: pos, c: color, size: rad * 6 }], 0.55, world);
    realmObjs.push({ m, halo, ph: R() * 6.28 });
  });
  const heart = makePoints([{ p: new THREE.Vector3(0, 0.05 - center.y, 0), c: new THREE.Color('#ffd58a'), size: 2.6 }], 0.35, world);

  /* ---------- cosmic background (not rotated with the tree) ---------- */
  const stars = []; const SN = mobile ? 380 : 750;
  for (let i = 0; i < SN; i++) { const c = new THREE.Color().setHSL(R() < .5 ? 0.62 : R() < .8 ? 0.1 : 0.78, 0.5, 0.75 + R() * 0.2); stars.push({ p: new THREE.Vector3((R() - .5) * 40, (R() - .5) * 30, -6 - R() * 18), c, size: 0.07 + Math.pow(R(), 3) * 0.28 }); }
  const bgStars = makePoints(stars, 0.85, scene);
  const nebCols = ['#7c3aed', '#0d9488', '#f59e0b', '#4f46e5', '#db2777'];
  const nebulae = nebCols.map((c, i) => { const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: HT, color: new THREE.Color(c), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: i === 2 ? 0.16 : 0.24 })); s.position.set((R() - .5) * 14, (R() - .5) * 10, -8 - R() * 4); s.scale.setScalar(9 + R() * 7); scene.add(s); return s; });
  const motes = []; const MN = mobile ? 50 : 100;
  for (let i = 0; i < MN; i++) { const a = R() * 6.28, r = 2.5 + R() * 4.5; const c = R() < .5 ? GOLD : R() < .8 ? TEAL : VIOLET; motes.push({ p: new THREE.Vector3(Math.cos(a) * r, (R() - .5) * 10, Math.sin(a) * r * 0.6 - 1), c, size: 0.05 + R() * 0.08 }); }
  const moteP = makePoints(motes, 0.7, scene);
  const allU = [dustP.u, haloP.u, flowP.u, bgStars.u, moteP.u, heart.u, ...realmObjs.map(r => r.halo.u)];

  /* ---------- controls ---------- */
  const ctrl = document.createElement('div'); ctrl.className = 'g-ctrl';
  ctrl.innerHTML = '<button type="button" data-z="in" aria-label="ซูมเข้า">＋</button><button type="button" data-z="out" aria-label="ซูมออก">－</button><button type="button" data-z="reset" aria-label="รีเซ็ตมุมมอง">⟲</button>';
  host.appendChild(ctrl);

  /* ---------- view / camera: fit tree into free hero area (same layout logic as before) ---------- */
  let maxR = 0; limbs.forEach(L => L.pts.forEach(p => { maxR = Math.max(maxR, Math.hypot(p.x, p.z)); }));
  const boundR = (maxR + 0.7) * 1.22, boundH = (size.y * 0.5 + 0.7) * 1.12;
  let zoomT = 1, zoom = 1, baseDist = 16, offX = 0, offY = 0; const tanH = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
  let W = 1, H = 1;
  function resize() {
    W = canvas.clientWidth; H = canvas.clientHeight; if (!W || !H) return; renderer.setSize(W, H, false); camera.aspect = W / H;
    const m = W < 640; const inner = host.querySelector('.hero-inner'); let av;
    if (m) { const top = Math.max(H * 0.25, Math.min(H * 0.7, inner ? inner.offsetTop : H * 0.45)); av = { cx: 0.5, cy: top / H / 2 - 0.01, aw: 0.94, ah: top / H * 0.92 }; }
    else { const x0 = Math.max(0.42 * W, Math.min(575, 0.55 * W)); av = { cx: (x0 + W) / 2 / W - 0.025, cy: 0.5, aw: (W - x0) / W * 0.9, ah: 0.92 }; }
    const dv = boundH / (tanH * av.ah), dh = boundR / (tanH * camera.aspect * av.aw); baseDist = Math.max(dv, dh);
    offX = (av.cx - 0.5) * 2; offY = (0.5 - av.cy) * 2; camera.updateProjectionMatrix();
    const sc = H * PR / (2 * tanH); allU.forEach(u => { u.uScale.value = sc; });
    kick();
  }
  const ro = new ResizeObserver(resize); ro.observe(canvas);

  /* ---------- interaction ---------- */
  let rx = 0.05, ry = 0.5, tx = 0.05, ty = 0.5, vyaw = 0; const pointers = new Map(); let dragging = false, pinch0 = 0, zoom0 = 1, moved = 0;
  const clampZ = z => Math.max(0.6, Math.min(2.6, z));
  const onDown = e => { pointers.set(e.pointerId, { x: e.clientX, y: e.clientY }); moved = 0; if (pointers.size === 2) { const [a, b] = [...pointers.values()]; pinch0 = Math.hypot(a.x - b.x, a.y - b.y); zoom0 = zoomT; } if (e.pointerType === 'mouse') { try { canvas.setPointerCapture(e.pointerId); } catch {} } kick(); };
  const onMove = e => {
    const p = pointers.get(e.pointerId);
    if (p) {
      const dx = e.clientX - p.x, dy = e.clientY - p.y; p.x = e.clientX; p.y = e.clientY;
      if (pointers.size === 2) { const [a, b] = [...pointers.values()]; const d = Math.hypot(a.x - b.x, a.y - b.y); if (pinch0 > 0) zoomT = clampZ(zoom0 * d / pinch0); dragging = false; kick(); return; }
      moved += Math.abs(dx) + Math.abs(dy);
      if (moved > 5) { dragging = true; ty += dx * 0.008; tx = Math.max(-0.9, Math.min(0.9, tx + dy * 0.005)); vyaw = dx * 0.0007; canvas.style.cursor = 'grabbing'; }
      kick();
    }
  };
  const onUp = e => { pointers.delete(e.pointerId); if (pointers.size < 2) pinch0 = 0; dragging = false; canvas.style.cursor = e.pointerType === 'mouse' ? 'grab' : ''; kick(); };
  const onWheel = e => { if (e.ctrlKey || e.metaKey) { e.preventDefault(); zoomT = clampZ(zoomT * Math.exp(-e.deltaY * 0.01)); kick(); } };
  canvas.addEventListener('pointerdown', onDown); canvas.addEventListener('pointermove', onMove); canvas.addEventListener('pointerup', onUp); canvas.addEventListener('pointercancel', onUp);
  canvas.addEventListener('wheel', onWheel, { passive: false }); canvas.style.cursor = 'grab';
  const onCtrl = e => { const b = e.target.closest('button'); if (!b) return; const z = b.dataset.z; if (z === 'in') zoomT = clampZ(zoomT * 1.3); else if (z === 'out') zoomT = clampZ(zoomT / 1.3); else { zoomT = 1; tx = 0.05; ty = ry; } kick(); };
  ctrl.addEventListener('click', onCtrl);

  /* ---------- loop ---------- */
  let visible = true, raf = 0, last = performance.now(); const clock = new THREE.Clock(); let intro = reduce ? 1 : 0;
  function frameStep(dt, t) {
    if (intro < 1) intro = Math.min(1, intro + dt / 2.2);
    uniforms.uIntro.value = 1 - Math.pow(1 - intro, 3);
    const tt = reduce ? 0 : t; uniforms.uTime.value = tt; allU.forEach(u => { u.uTime.value = tt; });
    const spin = reduce ? 0 : (dragging || pointers.size ? 0 : 0.09);
    if (!dragging) { ty += dt * spin + vyaw; vyaw *= 0.94; }
    rx += (tx - rx) * (reduce ? 1 : 0.08); ry += (ty - ry) * (reduce ? 1 : 0.08); world.rotation.set(rx, ry, 0);
    zoom += (zoomT - zoom) * (reduce ? 1 : 0.14); if (Math.abs(zoomT - zoom) < 0.0005) zoom = zoomT;
    const d = baseDist / zoom; camera.position.set(0, 0, d); camera.lookAt(0, 0, 0); world.position.set(offX * d * tanH * camera.aspect, offY * d * tanH, 0);
    placeFlows(dt);
    realmObjs.forEach(r => { r.m.rotation.y = tt * 0.3 + r.ph; });
    if (!reduce) { bgStars.pts.rotation.z = t * 0.004; moteP.pts.rotation.y = t * 0.03; nebulae.forEach((n, i) => { n.material.rotation = t * 0.01 * (i % 2 ? 1 : -1); }); }
    renderer.render(scene, camera);
  }
  function loop() {
    raf = 0; if (!visible || document.hidden) return;
    const now = performance.now(); const dt = Math.min(0.05, (now - last) / 1000); last = now;
    frameStep(dt, clock.getElapsedTime());
    if (reduce) return; // reduced motion: draw only when something changes (drag / zoom / resize)
    raf = requestAnimationFrame(loop);
  }
  function kick() { if (!raf && visible && !document.hidden) { last = performance.now(); raf = requestAnimationFrame(loop); } }
  const io = new IntersectionObserver(es => { visible = es[0].isIntersecting; kick(); }, { threshold: 0 }); io.observe(canvas);
  const onVis = () => kick(); document.addEventListener('visibilitychange', onVis);
  resize(); kick();

  return {
    stats: null,
    dispose() {
      cancelAnimationFrame(raf); raf = 0; visible = false; ro.disconnect(); io.disconnect(); document.removeEventListener('visibilitychange', onVis);
      canvas.removeEventListener('pointerdown', onDown); canvas.removeEventListener('pointermove', onMove); canvas.removeEventListener('pointerup', onUp); canvas.removeEventListener('pointercancel', onUp); canvas.removeEventListener('wheel', onWheel);
      ctrl.removeEventListener('click', onCtrl); ctrl.remove();
      scene.traverse(o => { if (o.geometry) o.geometry.dispose(); if (o.material) { if (o.material.map) o.material.map.dispose(); o.material.dispose(); } });
      renderer.dispose();
    }
  };
}
