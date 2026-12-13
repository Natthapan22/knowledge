/* scene3d.js — Knowledge Constellation (Three.js from CDN, lazy-loaded by app.js)
 * Glowing skill-pillar nodes orbiting a core, interconnected by lines + starfield.
 * Responds to mouse / touch drag; pauses when off-screen or tab hidden. Throws if WebGL unavailable → app.js uses CSS fallback.
 */
import * as THREE from 'https://cdn.jsdelivr.net/npm/three@0.170.0/build/three.module.js';

function glowTexture(color) {
  const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d');
  const grd = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  grd.addColorStop(0, 'rgba(255,255,255,1)'); grd.addColorStop(0.18, color); grd.addColorStop(0.45, color + '55'); grd.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = grd; g.fillRect(0, 0, 128, 128);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
function labelTexture(text, color) {
  const c = document.createElement('canvas'); const g = c.getContext('2d'); const fs = 44;
  g.font = '600 ' + fs + 'px Prompt, sans-serif'; const w = Math.ceil(g.measureText(text).width) + 48;
  c.width = w; c.height = 76; g.font = '600 ' + fs + 'px Prompt, sans-serif';
  g.fillStyle = 'rgba(8,12,29,0.55)'; const r = 36; g.beginPath(); g.roundRect ? g.roundRect(2, 2, w - 4, 72, r) : g.rect(2, 2, w - 4, 72); g.fill();
  g.strokeStyle = color; g.lineWidth = 3; g.stroke();
  g.fillStyle = '#ffffff'; g.textBaseline = 'middle'; g.textAlign = 'center'; g.fillText(text, w / 2, 40);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return { tex: t, aspect: w / 76 };
}

export async function initScene(canvas, pillars) {
  const test = document.createElement('canvas');
  if (!(test.getContext('webgl2') || test.getContext('webgl'))) throw new Error('no webgl');
  try { await document.fonts.load('600 20px Prompt'); } catch {}
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setClearColor(0x000000, 0);
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(55, 1, 0.1, 200);
  camera.position.set(0, 0.6, 15);
  const world = new THREE.Group(); scene.add(world);
  const small = () => canvas.clientWidth < 640;

  // core
  const coreMat = new THREE.SpriteMaterial({ map: glowTexture('#67e8f9'), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true });
  const core = new THREE.Sprite(coreMat); core.scale.set(3.4, 3.4, 1); world.add(core);
  const ico = new THREE.Mesh(new THREE.IcosahedronGeometry(1.05, 1), new THREE.MeshBasicMaterial({ color: 0xa5b4fc, wireframe: true, transparent: true, opacity: 0.55 }));
  world.add(ico);

  // pillar nodes on a tilted sphere distribution
  const nodes = []; const N = pillars.length; const R = 5.2;
  pillars.forEach((p, i) => {
    const y = 1 - (i + 0.5) / N * 2; const rad = Math.sqrt(1 - y * y); const th = i * 2.399963;
    const pos = new THREE.Vector3(Math.cos(th) * rad * R, y * R * 0.62, Math.sin(th) * rad * R);
    const g = new THREE.Group(); g.position.copy(pos);
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture(p.color), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true }));
    const sz = 1.5 + Math.min(p.count, 6) * 0.25; s.scale.set(sz, sz, 1); g.add(s);
    const ball = new THREE.Mesh(new THREE.SphereGeometry(0.2 + Math.min(p.count, 6) * 0.04, 20, 20), new THREE.MeshBasicMaterial({ color: p.color }));
    g.add(ball);
    const lt = labelTexture(p.label + (p.count ? '  ·  ' + p.count : ''), p.color);
    const lab = new THREE.Sprite(new THREE.SpriteMaterial({ map: lt.tex, transparent: true, depthWrite: false, opacity: p.count ? 1 : 0.6 }));
    const lh = 0.62; lab.scale.set(lh * lt.aspect, lh, 1); lab.position.set(0, -0.95, 0); g.add(lab);
    g.userData = { base: pos.clone(), phase: i * 1.3, sprite: s, sz };
    world.add(g); nodes.push(g);
  });

  // connection lines (core→node + ring between nodes)
  const linePos = []; nodes.forEach((n, i) => { linePos.push(0, 0, 0, n.position.x, n.position.y, n.position.z); const m = nodes[(i + 1) % N]; linePos.push(n.position.x, n.position.y, n.position.z, m.position.x, m.position.y, m.position.z); const k = nodes[(i + 2) % N]; linePos.push(n.position.x, n.position.y, n.position.z, k.position.x, k.position.y, k.position.z); });
  const lineGeo = new THREE.BufferGeometry(); lineGeo.setAttribute('position', new THREE.Float32BufferAttribute(linePos, 3));
  const lines = new THREE.LineSegments(lineGeo, new THREE.LineBasicMaterial({ color: 0x8ea2ff, transparent: true, opacity: 0.28, blending: THREE.AdditiveBlending, depthWrite: false }));
  world.add(lines);

  // orbit rings
  const rings = [];
  [[6.6, 0x22d3ee, 0.3], [7.8, 0x818cf8, -0.5], [9.2, 0x34d399, 0.9]].forEach(([r, col, tilt]) => {
    const pts = []; for (let a = 0; a <= 128; a++) { const t = a / 128 * Math.PI * 2; pts.push(new THREE.Vector3(Math.cos(t) * r, 0, Math.sin(t) * r)); }
    const ring = new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineBasicMaterial({ color: col, transparent: true, opacity: 0.16 }));
    ring.rotation.x = Math.PI / 2 + tilt * 0.3; ring.rotation.z = tilt; world.add(ring); rings.push(ring);
  });

  // starfield / knowledge particles
  const STAR = small() ? 700 : 1400; const sp = new Float32Array(STAR * 3); const sc = new Float32Array(STAR * 3);
  const palette = [new THREE.Color('#818cf8'), new THREE.Color('#22d3ee'), new THREE.Color('#34d399'), new THREE.Color('#ffffff'), new THREE.Color('#f472b6')];
  for (let i = 0; i < STAR; i++) { const r = 8 + Math.random() * 30; const u = Math.random() * 2 - 1, t = Math.random() * Math.PI * 2, q = Math.sqrt(1 - u * u); sp.set([Math.cos(t) * q * r, u * r * 0.7, Math.sin(t) * q * r], i * 3); const c = palette[i % palette.length]; sc.set([c.r, c.g, c.b], i * 3); }
  const sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.BufferAttribute(sp, 3)); sg.setAttribute('color', new THREE.BufferAttribute(sc, 3));
  const stars = new THREE.Points(sg, new THREE.PointsMaterial({ size: 0.09, map: glowTexture('#ffffff'), vertexColors: true, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false, sizeAttenuation: true }));
  scene.add(stars);

  // pulses travelling along core→node lines
  const pulses = nodes.map((n, i) => { const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture(pillars[i].color), blending: THREE.AdditiveBlending, transparent: true, depthWrite: false })); s.scale.set(0.5, 0.5, 1); world.add(s); return { s, n, t: Math.random() }; });

  // interaction
  let tx = 0.25, ty = 0, rx = 0.25, ry = 0, drag = false, lx = 0, ly = 0, auto = 0, vx = 0;
  const host = canvas.parentElement;
  const onMove = e => { const r = host.getBoundingClientRect(); const x = (e.clientX - r.left) / r.width - 0.5, y = (e.clientY - r.top) / r.height - 0.5;
    if (drag) { const dx = e.clientX - lx, dy = e.clientY - ly; lx = e.clientX; ly = e.clientY; ty += dx * 0.008; tx += dy * 0.005; vx = dx * 0.0006; tx = Math.max(-0.7, Math.min(0.9, tx)); }
    else if (e.pointerType === 'mouse') { ty += (x * 0.9 - (ty - auto)) * 0.05; tx = 0.25 + y * 0.5; } };
  const onDown = e => { drag = true; lx = e.clientX; ly = e.clientY; };
  const onUp = () => { drag = false; };
  host.addEventListener('pointermove', onMove, { passive: true }); host.addEventListener('pointerdown', onDown, { passive: true });
  window.addEventListener('pointerup', onUp, { passive: true }); host.addEventListener('pointerleave', onUp, { passive: true });

  function resize() { const w = canvas.clientWidth, h = canvas.clientHeight; if (!w || !h) return; renderer.setSize(w, h, false); camera.aspect = w / h; const m = w < 640; camera.position.z = m ? 21 : 15.5; camera.position.y = m ? 0.5 : 0.6; camera.updateProjectionMatrix(); world.position.set(m ? 0 : (w > 1000 ? 6.2 : 4.2), m ? 7.4 : 0.3, 0); world.scale.setScalar(m ? 1 : 0.9); }
  const ro = new ResizeObserver(resize); ro.observe(canvas); resize();

  let visible = true, raf = 0, last = performance.now(); const clock = new THREE.Clock();
  const io = new IntersectionObserver(es => { visible = es[0].isIntersecting; if (visible && !raf) loop(); }, { threshold: 0 }); io.observe(canvas);
  const onVis = () => { if (!document.hidden && visible && !raf) loop(); }; document.addEventListener('visibilitychange', onVis);

  function loop() {
    raf = 0; if (!visible || document.hidden) return;
    const now = performance.now(); const dt = Math.min(0.05, (now - last) / 1000); last = now; const t = clock.getElapsedTime();
    if (!drag) { auto += dt * 0.12; ty += dt * 0.12 + vx; vx *= 0.95; }
    rx += (tx - rx) * 0.06; ry += (ty - ry) * 0.06; world.rotation.x = rx; world.rotation.y = ry;
    ico.rotation.x = t * 0.3; ico.rotation.y = t * 0.45; core.scale.setScalar(3.2 + Math.sin(t * 2) * 0.25);
    nodes.forEach(n => { const u = n.userData; n.position.y = u.base.y + Math.sin(t * 0.9 + u.phase) * 0.25; const k = u.sz * (1 + Math.sin(t * 1.6 + u.phase) * 0.08); u.sprite.scale.set(k, k, 1); });
    pulses.forEach(p => { p.t = (p.t + dt * 0.35) % 1; p.s.position.copy(p.n.position).multiplyScalar(p.t); p.s.material.opacity = Math.sin(p.t * Math.PI); });
    stars.rotation.y = t * 0.01; rings.forEach((r, i) => { r.rotation.z += dt * 0.03 * (i % 2 ? -1 : 1); });
    renderer.render(scene, camera);
    raf = requestAnimationFrame(loop);
  }
  loop();

  return { dispose() {
    cancelAnimationFrame(raf); raf = 0; visible = false; ro.disconnect(); io.disconnect(); document.removeEventListener('visibilitychange', onVis);
    host.removeEventListener('pointermove', onMove); host.removeEventListener('pointerdown', onDown); window.removeEventListener('pointerup', onUp); host.removeEventListener('pointerleave', onUp);
    scene.traverse(o => { if (o.geometry) o.geometry.dispose(); if (o.material) { if (o.material.map) o.material.map.dispose(); o.material.dispose(); } });
    renderer.dispose();
  } };
}
