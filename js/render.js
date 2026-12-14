// three.js view of the simulation
import * as THREE from '../vendor/three.module.min.js';
import { MAP_W, MAP_H, HW, HH, FOG_COLS, FOG_ROWS, VEIL, TYPES, FACTIONS, visibleTo, cellOf } from './sim.js';
import { glowTexture, ringTexture, cloudTexture, moonTexture, planetTexture, skyTexture, makeShip, makeStation, PALETTE } from './assets.js';

export function createView(canvas, sim, me) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.15;
  renderer.outputColorSpace = THREE.SRGBColorSpace;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#020309');
  const camera = new THREE.PerspectiveCamera(42, 1, 10, 30000);
  const cam = { x: sim.starts[me].x + 250 * (me ? -1 : 1), z: sim.starts[me].z - 150 * (me ? -1 : 1), h: 1150, minH: 420, maxH: 2600 };

  // lights
  scene.add(new THREE.HemisphereLight('#8fa6ff', '#1a0f24', 0.55));
  const sun = new THREE.DirectionalLight('#fff1dc', 2.6); sun.position.set(-1, 1.4, 0.5); scene.add(sun);
  const rim = new THREE.DirectionalLight('#7a5cff', 0.9); rim.position.set(1, 0.3, -1); scene.add(rim);

  const GLOW = glowTexture(), RING = ringTexture();
  // soft studio-style environment so metal hulls catch light
  try {
    const envScene = new THREE.Scene();
    const sphere = new THREE.Mesh(new THREE.SphereGeometry(50, 32, 16), new THREE.MeshBasicMaterial({ side: THREE.BackSide, vertexColors: true }));
    const cols = [], pos = sphere.geometry.attributes.position, c = new THREE.Color();
    for (let i = 0; i < pos.count; i++) { const y = pos.getY(i) / 50; c.setRGB(0.18 + 0.5 * Math.max(0, y), 0.2 + 0.45 * Math.max(0, y), 0.32 + 0.5 * Math.max(0, y)); cols.push(c.r, c.g, c.b); }
    sphere.geometry.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
    envScene.add(sphere);
    const panel = (x, y, z, col, s) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(s, s), new THREE.MeshBasicMaterial({ color: col, side: THREE.DoubleSide })); m.position.set(x, y, z); m.lookAt(0, 0, 0); envScene.add(m); };
    panel(-30, 30, 15, '#fff3e0', 30); panel(35, 10, -20, '#8a7cff', 20); panel(0, -35, 0, '#203050', 40);
    const pm = new THREE.PMREMGenerator(renderer);
    scene.environment = pm.fromScene(envScene, 0.04).texture;
    scene.environmentIntensity = 0.8;
  } catch (e) { /* environment lighting is optional */ }

  // ---------- backdrop ----------
  const sky = new THREE.Mesh(new THREE.PlaneGeometry(26000, 26000), new THREE.MeshBasicMaterial({ map: skyTexture(), depthWrite: false }));
  sky.rotation.x = -Math.PI / 2; sky.position.y = -4200; scene.add(sky);
  const nebs = [
    ['#3b1d6e', '#c04d8a', -2600, -1200, 5200, 11], ['#12406a', '#3fc6d8', 2400, 900, 4800, 23], ['#4a1530', '#ff7a4d', 400, -2600, 3800, 5]
  ];
  for (const [a, b, x, z, s, seed] of nebs) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(s, s), new THREE.MeshBasicMaterial({ map: cloudTexture(seed, a, b), transparent: true, opacity: 0.75, blending: THREE.AdditiveBlending, depthWrite: false }));
    m.rotation.x = -Math.PI / 2; m.rotation.z = seed; m.position.set(x, -3000, z); scene.add(m);
  }
  const planet = new THREE.Mesh(new THREE.SphereGeometry(1100, 64, 48), new THREE.MeshStandardMaterial({ map: planetTexture(5), roughness: 0.9 }));
  planet.position.set(-3400, -2200, -2600); planet.rotation.z = 0.4; scene.add(planet);
  const atmo = new THREE.Sprite(new THREE.SpriteMaterial({ map: GLOW, color: '#ff9a6b', transparent: true, opacity: 0.45, blending: THREE.AdditiveBlending, depthWrite: false }));
  atmo.scale.set(3300, 3300, 1); atmo.position.copy(planet.position); scene.add(atmo);
  // near stars / dust inside the play volume for parallax
  {
    const n = 1800, pos = new Float32Array(n * 3), col = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      pos[i * 3] = (Math.random() - 0.5) * MAP_W * 1.6; pos[i * 3 + 1] = -200 - Math.random() * 1800; pos[i * 3 + 2] = (Math.random() - 0.5) * MAP_H * 1.6;
      const c = new THREE.Color().setHSL(0.55 + Math.random() * 0.2, 0.5, 0.6 + Math.random() * 0.4); col.set([c.r, c.g, c.b], i * 3);
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    scene.add(new THREE.Points(g, new THREE.PointsMaterial({ size: 7, map: GLOW, vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0.8 })));
  }
  // map border
  {
    const pts = [[-HW, -HH], [HW, -HH], [HW, HH], [-HW, HH], [-HW, -HH]].map(([x, z]) => new THREE.Vector3(x, -2, z));
    scene.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineBasicMaterial({ color: '#2d4a7a', transparent: true, opacity: 0.6 })));
  }
  // faint tactical grid
  {
    const v = [];
    for (let x = -HW; x <= HW; x += 200) v.push(x, -3, -HH, x, -3, HH);
    for (let z = -HH; z <= HH; z += 200) v.push(-HW, -3, z, HW, -3, z);
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3));
    scene.add(new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: '#1a2a48', transparent: true, opacity: 0.22, depthWrite: false })));
  }

  // ---------- the Ion Veil ----------
  const veil = new THREE.Group(); veil.position.set(VEIL.x, 0, VEIL.z); scene.add(veil);
  const veilLayers = [];
  for (let i = 0; i < 4; i++) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(VEIL.r * 2.7, VEIL.r * 2.7), new THREE.MeshBasicMaterial({ map: cloudTexture(100 + i, i % 2 ? '#6a2bd9' : '#d43fa0', i % 2 ? '#38d6ff' : '#7f5cff', 256), transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false }));
    m.rotation.x = -Math.PI / 2; m.position.y = -10 + i * 14; veil.add(m); veilLayers.push(m);
  }
  const veilRing = new THREE.Mesh(new THREE.RingGeometry(VEIL.r - 4, VEIL.r, 96), new THREE.MeshBasicMaterial({ color: '#b37aff', transparent: true, opacity: 0.25, side: THREE.DoubleSide, depthWrite: false }));
  veilRing.rotation.x = -Math.PI / 2; veilRing.position.y = 1; veil.add(veilRing);

  // decorative asteroid belts
  {
    const geo = new THREE.DodecahedronGeometry(1, 0);
    const mat = new THREE.MeshStandardMaterial({ color: '#6b6170', roughness: 0.95, flatShading: true });
    const n = 220, im = new THREE.InstancedMesh(geo, mat, n), m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler();
    let k = 0;
    const belt = (cx, cz, a0, a1, rad, cnt) => {
      for (let i = 0; i < cnt && k < n; i++, k++) {
        const a = a0 + Math.random() * (a1 - a0), rr = rad + (Math.random() - 0.5) * 160;
        const s = 4 + Math.random() ** 2 * 18;
        e.set(Math.random() * 6, Math.random() * 6, Math.random() * 6); q.setFromEuler(e);
        m4.compose(new THREE.Vector3(cx + Math.cos(a) * rr, -20 - Math.random() * 30, cz + Math.sin(a) * rr), q, new THREE.Vector3(s, s * (0.6 + Math.random() * 0.5), s * (0.7 + Math.random() * 0.4)));
        im.setMatrixAt(k, m4);
      }
    };
    belt(HW, HH, Math.PI, Math.PI * 1.5, 700, 110); belt(-HW, -HH, 0, Math.PI * 0.5, 700, 110);
    im.count = k; scene.add(im);
  }

  // ---------- moons ----------
  const moonViews = new Map();
  const crystalGeo = new THREE.OctahedronGeometry(1, 0);
  const crystalMat = new THREE.MeshStandardMaterial({ color: '#7ff7ff', emissive: '#29d9ff', emissiveIntensity: 1.4, metalness: 0.2, roughness: 0.15, transparent: true, opacity: 0.95 });
  for (const m of sim.moons) {
    const g = new THREE.Group(); g.position.set(m.x, -m.r * 0.35, m.z);
    const tints = ['#b8b2c8', '#c9b49a', '#9fb7c9', '#c2a6b8'];
    const sphere = new THREE.Mesh(new THREE.SphereGeometry(m.r, 40, 28), new THREE.MeshStandardMaterial({ map: moonTexture(m.seed, tints[Math.floor(m.seed * 4)]), roughness: 0.95, metalness: 0 }));
    sphere.rotation.set(m.seed * 3, m.seed * 7, 0);
    g.add(sphere);
    const n = Math.round(10 + m.r / 5), im = new THREE.InstancedMesh(crystalGeo, crystalMat, n);
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), crystals = [];
    for (let i = 0; i < n; i++) {
      const th = Math.random() * Math.PI * 2, ph = Math.random() * Math.PI * 0.42;
      const dir = new THREE.Vector3(Math.sin(ph) * Math.cos(th), Math.cos(ph), Math.sin(ph) * Math.sin(th));
      q.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
      const s = 3 + Math.random() * 6;
      crystals.push({ pos: dir.clone().multiplyScalar(m.r * 0.98), q: q.clone(), s, h: 2 + Math.random() * 1.6 });
    }
    g.add(im);
    const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: GLOW, color: '#2ad8ff', transparent: true, opacity: 0.35, blending: THREE.AdditiveBlending, depthWrite: false }));
    glow.scale.set(m.r * 3.2, m.r * 3.2, 1); g.add(glow);
    const ring = selRing(m.r + 14, '#9fe8ff'); ring.position.y = m.r * 0.35 + 2; g.add(ring);
    scene.add(g);
    moonViews.set(m.id, { g, im, crystals, glow, ring, last: -1, m4 });
  }
  function updateMoonCrystals(mv, m) {
    const frac = m.aether / m.max;
    const key = Math.ceil(frac * 20);
    if (key === mv.last) return; mv.last = key;
    const vis = Math.ceil(mv.crystals.length * frac);
    mv.crystals.forEach((c, i) => {
      const s = i < vis ? c.s : 0.0001;
      mv.m4.compose(c.pos, c.q, new THREE.Vector3(s * 0.6, s * c.h, s * 0.6)); mv.im.setMatrixAt(i, mv.m4);
    });
    mv.im.instanceMatrix.needsUpdate = true;
    mv.glow.material.opacity = 0.08 + 0.3 * frac;
  }

  function selRing(r, color) {
    const m = new THREE.Mesh(new THREE.RingGeometry(r, r + 3.5, 48), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.9, side: THREE.DoubleSide, depthWrite: false }));
    m.rotation.x = -Math.PI / 2; m.visible = false; m.renderOrder = 2;
    return m;
  }

  // ---------- fog of war ----------
  const fogData = new Uint8Array(FOG_COLS * FOG_ROWS * 4);
  const fogTex = new THREE.DataTexture(fogData, FOG_COLS, FOG_ROWS, THREE.RGBAFormat);
  fogTex.magFilter = THREE.LinearFilter; fogTex.minFilter = THREE.LinearFilter; fogTex.needsUpdate = true;
  const fogMat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false,
    uniforms: { tFog: { value: fogTex }, uTime: { value: 0 } },
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
    fragmentShader: `uniform sampler2D tFog; uniform float uTime; varying vec2 vUv;
      void main(){ float a = texture2D(tFog, vec2(vUv.x, 1.0 - vUv.y)).r;
        float n = fract(sin(dot(floor(vUv*vec2(${FOG_COLS * 4}.0, ${FOG_ROWS * 4}.0)), vec2(12.9898,78.233)))*43758.5453);
        gl_FragColor = vec4(0.008, 0.012, 0.035, a * (0.92 + 0.08*n)); }`
  });
  const fogPlane = new THREE.Mesh(new THREE.PlaneGeometry(MAP_W, MAP_H), fogMat);
  fogPlane.rotation.x = -Math.PI / 2; fogPlane.position.y = 0; fogPlane.renderOrder = 1;
  scene.add(fogPlane);
  let fogT = 0;
  function updateFogTex(dt) {
    const sd = sim.sides[me];
    for (let i = 0; i < FOG_COLS * FOG_ROWS; i++) {
      const target = sd.vis[i] ? 0 : sd.explored[i] ? 120 : 235;
      const cur = fogData[i * 4];
      fogData[i * 4] = cur + (target - cur) * Math.min(1, dt * 6);
    }
    fogTex.needsUpdate = true;
  }

  // ---------- particles ----------
  const MAXP = 6000;
  const pPos = new Float32Array(MAXP * 3), pCol = new Float32Array(MAXP * 3), pSize = new Float32Array(MAXP), pAlpha = new Float32Array(MAXP);
  const parts = [];
  const pGeo = new THREE.BufferGeometry();
  pGeo.setAttribute('position', new THREE.BufferAttribute(pPos, 3)); pGeo.setAttribute('color', new THREE.BufferAttribute(pCol, 3));
  pGeo.setAttribute('size', new THREE.BufferAttribute(pSize, 1)); pGeo.setAttribute('alpha', new THREE.BufferAttribute(pAlpha, 1));
  const pMat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { tex: { value: GLOW }, scale: { value: 600 } },
    vertexShader: `attribute float size; attribute float alpha; attribute vec3 color; varying vec3 vC; varying float vA;
      uniform float scale; void main(){ vC = color; vA = alpha; vec4 mv = modelViewMatrix * vec4(position,1.0); gl_PointSize = size * scale / -mv.z; gl_Position = projectionMatrix * mv; }`,
    fragmentShader: 'uniform sampler2D tex; varying vec3 vC; varying float vA; void main(){ vec4 t = texture2D(tex, gl_PointCoord); gl_FragColor = vec4(vC * t.rgb, t.a * vA); }'
  });
  const pPoints = new THREE.Points(pGeo, pMat); pPoints.frustumCulled = false; pPoints.renderOrder = 5; scene.add(pPoints);
  const tmpC = new THREE.Color();
  function emit(x, y, z, n, opt) {
    for (let i = 0; i < n && parts.length < MAXP; i++) {
      const a = Math.random() * Math.PI * 2, b = (Math.random() - 0.5) * Math.PI;
      const sp = (opt.speed || 60) * (0.3 + Math.random() * 0.7);
      tmpC.set(opt.color); if (opt.color2 && Math.random() < 0.5) tmpC.set(opt.color2);
      parts.push({ x, y, z, vx: Math.cos(a) * Math.cos(b) * sp + (opt.vx || 0), vy: Math.sin(b) * sp * (opt.flat ? 0.3 : 1), vz: Math.sin(a) * Math.cos(b) * sp + (opt.vz || 0),
        life: (opt.life || 1) * (0.5 + Math.random() * 0.5), max: opt.life || 1, size: (opt.size || 10) * (0.6 + Math.random() * 0.6), r: tmpC.r, g: tmpC.g, b: tmpC.b, drag: opt.drag ?? 1.5 });
    }
  }
  function stepParticles(dt) {
    let w = 0;
    for (let i = 0; i < parts.length; i++) {
      const p = parts[i]; p.life -= dt;
      if (p.life <= 0) continue;
      const k = Math.exp(-p.drag * dt); p.vx *= k; p.vy *= k; p.vz *= k;
      p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
      parts[w++] = p;
      const j = w - 1;
      pPos[j * 3] = p.x; pPos[j * 3 + 1] = p.y; pPos[j * 3 + 2] = p.z;
      pCol[j * 3] = p.r; pCol[j * 3 + 1] = p.g; pCol[j * 3 + 2] = p.b;
      pSize[j] = p.size; pAlpha[j] = Math.min(1, (p.life / p.max) * 1.5);
    }
    parts.length = w;
    pGeo.setDrawRange(0, w);
    for (const n of ['position', 'color', 'size', 'alpha']) pGeo.attributes[n].needsUpdate = true;
  }

  // flashes and shockwave rings
  const flashes = [];
  function flash(x, y, z, size, color, life = 0.35, ring = false) {
    const mat = ring
      ? new THREE.MeshBasicMaterial({ map: RING, color, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide })
      : new THREE.SpriteMaterial({ map: GLOW, color, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false });
    const o = ring ? new THREE.Mesh(new THREE.PlaneGeometry(1, 1), mat) : new THREE.Sprite(mat);
    if (ring) o.rotation.x = -Math.PI / 2;
    o.position.set(x, y, z); o.renderOrder = 6; scene.add(o);
    flashes.push({ o, life, max: life, size, ring });
  }
  function stepFlashes(dt) {
    for (let i = flashes.length - 1; i >= 0; i--) {
      const f = flashes[i]; f.life -= dt;
      const t = 1 - f.life / f.max;
      if (f.life <= 0) { scene.remove(f.o); f.o.material.dispose(); if (f.ring) f.o.geometry.dispose(); flashes.splice(i, 1); continue; }
      const s = f.ring ? f.size * (0.2 + t * 1.2) : f.size * (0.6 + t * 0.6);
      f.o.scale.set(s, s, s); f.o.material.opacity = (1 - t) * (f.ring ? 0.8 : 1);
    }
  }

  // beams
  const beamGeo = new THREE.CylinderGeometry(1, 1, 1, 6, 1, true); beamGeo.translate(0, 0.5, 0);
  const beams = [];
  const UP = new THREE.Vector3(0, 1, 0), tv = new THREE.Vector3(), tq = new THREE.Quaternion();
  function beamFx(x1, y1, z1, x2, y2, z2, color, width = 1.6, life = 0.2) {
    const core = new THREE.Mesh(beamGeo, new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
    const outer = new THREE.Mesh(beamGeo, new THREE.MeshBasicMaterial({ color, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0.6 }));
    tv.set(x2 - x1, y2 - y1, z2 - z1); const len = tv.length(); tv.normalize(); tq.setFromUnitVectors(UP, tv);
    for (const [m, w] of [[core, width * 0.45], [outer, width * 1.6]]) { m.position.set(x1, y1, z1); m.quaternion.copy(tq); m.scale.set(w, len, w); m.renderOrder = 6; scene.add(m); }
    beams.push({ core, outer, life, max: life, w: width });
  }
  function stepBeams(dt) {
    for (let i = beams.length - 1; i >= 0; i--) {
      const b = beams[i]; b.life -= dt;
      if (b.life <= 0) { for (const m of [b.core, b.outer]) { scene.remove(m); m.material.dispose(); } beams.splice(i, 1); continue; }
      const t = b.life / b.max;
      b.core.material.opacity = t; b.outer.material.opacity = 0.6 * t;
    }
  }

  // projectiles (pooled sprites)
  const projPool = [];
  function projSprite(i) {
    if (!projPool[i]) {
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: GLOW, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
      s.renderOrder = 6; scene.add(s); projPool[i] = s;
    }
    return projPool[i];
  }

  // shield bubble material
  const shieldMat = (color) => new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.FrontSide,
    uniforms: { uColor: { value: new THREE.Color(color) }, uA: { value: 0 }, uT: { value: 0 } },
    vertexShader: 'varying vec3 vN; varying vec3 vV; varying vec3 vP; void main(){ vN = normalize(normalMatrix*normal); vec4 mv = modelViewMatrix*vec4(position,1.0); vV = normalize(-mv.xyz); vP = position; gl_Position = projectionMatrix*mv; }',
    fragmentShader: 'uniform vec3 uColor; uniform float uA; uniform float uT; varying vec3 vN; varying vec3 vV; varying vec3 vP; void main(){ float f = pow(1.0 - abs(dot(vN, vV)), 2.2); float hex = 0.75 + 0.25*sin(vP.x*0.9+uT*6.0)*sin(vP.z*0.9-uT*4.0); gl_FragColor = vec4(uColor * (f*1.6+0.08) * hex, (f*0.9+0.08) * uA); }'
  });
  const shieldGeo = new THREE.SphereGeometry(1, 24, 16);

  // ---------- entity views ----------
  const views = new Map();
  function makeView(e) {
    const faction = sim.sides[e.side].faction, pal = PALETTE[faction];
    const root = new THREE.Group();
    let body, engines = [], spin = [];
    if (e.kind === 'ship') { const s = makeShip(e.type, faction, e.def.r); body = s.group; engines = s.engines; }
    else { const s = makeStation(e.type, faction, e.def.r); body = s.group; spin = s.spin; }
    root.add(body);
    const glows = engines.map(p => {
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: GLOW, color: pal.engine, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
      s.position.copy(p); s.scale.set(e.def.r * 0.8, e.def.r * 0.8, 1); body.add(s); return s;
    });
    // station beacon lights
    if (e.kind === 'station') {
      const b = new THREE.Sprite(new THREE.SpriteMaterial({ map: GLOW, color: pal.trim, transparent: true, opacity: 0.5, blending: THREE.AdditiveBlending, depthWrite: false }));
      b.scale.set(e.def.r * 1.4, e.def.r * 1.4, 1); b.position.y = e.def.r * 0.1; root.add(b); glows.push(b);
    }
    const ring = selRing(e.def.r * (e.kind === 'ship' ? 1.5 : 1.15), e.side === me ? '#6dff9e' : '#ff5a6e');
    ring.position.y = e.kind === 'ship' ? -6 : -e.def.r * 0.2; root.add(ring);
    const shield = new THREE.Mesh(shieldGeo, shieldMat(pal.shield));
    if (e.kind === 'ship') shield.scale.set(e.def.r * 1.45, e.def.r * 0.75, e.def.r * 1.05); else shield.scale.set(e.def.r * 1.15, e.def.r * 0.8, e.def.r * 1.15);
    shield.visible = false; root.add(shield);
    // hologram for stations under construction
    let holo = null;
    if (e.kind === 'station') {
      holo = new THREE.Group();
      const hm = new THREE.MeshBasicMaterial({ color: pal.trim, wireframe: true, transparent: true, opacity: 0.35, depthWrite: false });
      body.traverse(o => { if (o.isMesh) { const c = new THREE.Mesh(o.geometry, hm); o.updateWorldMatrix(true, false); c.applyMatrix4(new THREE.Matrix4().copy(o.matrixWorld)); holo.add(c); } });
      root.add(holo);
    }
    scene.add(root);
    return { root, body, glows, ring, shield, holo, spin, lastRot: e.rot, roll: 0, bob: Math.random() * 10, built: null, faction };
  }

  function syncEntities(dt, t) {
    const seen = new Set();
    for (const e of sim.entities) {
      seen.add(e.id);
      let v = views.get(e.id);
      if (!v) { v = makeView(e); views.set(e.id, v); if (e.kind === 'ship' && sim.time - e.born < 0.5) flash(e.x, 0, e.z, e.def.r * 5, PALETTE[v.faction].trim, 0.5); }
      const vis = e.side === me || visibleTo(sim, e, me) || (e.kind === 'station' && e.everSeen[me]);
      v.root.visible = vis;
      if (!vis) continue;
      const al = api.alpha ?? 1;
      const ex = e.px === undefined ? e.x : e.px + (e.x - e.px) * al, ez = e.pz === undefined ? e.z : e.pz + (e.z - e.pz) * al;
      let er = e.rot;
      if (e.prot !== undefined) { let d = e.rot - e.prot; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI; er = e.prot + d * al; }
      v.root.position.x = ex; v.root.position.z = ez;
      if (e.kind === 'ship') {
        let dr = er - v.lastRot; while (dr > Math.PI) dr -= 2 * Math.PI; while (dr < -Math.PI) dr += 2 * Math.PI;
        v.lastRot = er;
        const targetRoll = Math.max(-0.6, Math.min(0.6, (dr / Math.max(dt, 1e-3)) * 0.35));
        v.roll += (targetRoll - v.roll) * Math.min(1, dt * 4);
        v.root.rotation.set(0, -er, 0);
        v.body.rotation.x = v.roll;
        v.root.position.y = Math.sin(t * 1.3 + v.bob) * 2.5 + 6;
        const sp = Math.hypot(e.vx, e.vz) / e.def.speed;
        for (const g of v.glows) { const s = e.def.r * (0.5 + sp * 0.9) * (0.9 + Math.random() * 0.2); g.scale.set(s, s, 1); }
      } else {
        if (v.built !== e.built) {
          v.built = e.built;
          v.body.visible = e.built; if (v.holo) v.holo.visible = !e.built;
          for (const g of v.glows) g.visible = e.built;
          if (e.built && sim.time > 1) flash(e.x, 10, e.z, e.def.r * 5, PALETTE[v.faction].trim, 0.8, true);
        }
        if (!e.built && v.holo) { const s = 0.5 + 0.5 * e.progress; v.holo.scale.set(1, s, 1); v.holo.children.forEach(c => (c.material.opacity = 0.2 + 0.3 * e.progress)); }
        for (const [obj, speed] of v.spin) {
          if (speed === 'aim') { if (e.target) { const tg = sim.byId.get(e.target); if (tg) obj.rotation.y = -Math.atan2(tg.z - e.z, tg.x - e.x); } else obj.rotation.y += dt * 0.3; }
          else if (speed === 'slide') { obj.position.x = Math.sin(t * 0.4) * e.def.r * 0.6; }
          else obj.rotation.y += dt * speed;
        }
      }
      // shields
      const sf = e.fx.shieldFlash;
      if (sf > 0) { v.shield.visible = true; v.shield.material.uniforms.uA.value = Math.min(1, sf) * 0.9; v.shield.material.uniforms.uT.value = t; }
      else v.shield.visible = false;
      v.ring.visible = !!selection.has(e.id);
      // mining & construction beams
      if (e.mining && Math.random() < dt * 12) {
        const m = sim.byId.get(e.order && e.order.moon);
        if (m) {
          const a = Math.atan2(e.z - m.z, e.x - m.x);
          const hx = m.x + Math.cos(a) * m.r * 0.9, hz = m.z + Math.sin(a) * m.r * 0.9;
          beamFx(e.x + Math.cos(e.rot) * e.def.r, 6, e.z + Math.sin(e.rot) * e.def.r, hx, 0, hz, '#5fe8ff', 1.1, 0.14);
          emit(hx, 2, hz, 3, { color: '#8ff4ff', color2: '#ffffff', speed: 50, life: 0.6, size: 9 });
        }
      }
      if (e.building && Math.random() < dt * 10) {
        const s = e.order && sim.byId.get(e.order.site);
        if (s) {
          const px = s.x + (Math.random() - 0.5) * s.def.r, pz = s.z + (Math.random() - 0.5) * s.def.r;
          beamFx(e.x, 8, e.z, px, Math.random() * 20, pz, PALETTE[v.faction].engine, 1.0, 0.12);
          emit(px, 10, pz, 4, { color: PALETTE[v.faction].engine, color2: '#ffffff', speed: 70, life: 0.5, size: 8 });
        }
      }
      // smoke and sparks from damaged hulls
      if (e.built && e.hp < e.maxHp * 0.35 && Math.random() < dt * 8) emit(e.x + (Math.random() - 0.5) * e.def.r, 10, e.z + (Math.random() - 0.5) * e.def.r, 1, { color: '#ff8a3d', color2: '#5a5a66', speed: 20, life: 1.2, size: 14, drag: 0.5 });
    }
    for (const [id, v] of views) if (!seen.has(id)) { scene.remove(v.root); views.delete(id); }
  }

  // ---------- events → effects ----------
  const visAt = (x, z) => sim.sides[me].vis[cellOf(x, z)] === 1;
  function consume(events, sound) {
    for (const ev of events) {
      const fpal = ev.side !== undefined ? PALETTE[sim.sides[ev.side].faction] : null;
      if (ev.e === 'beam') {
        if (!visAt(ev.x1, ev.z1) && !visAt(ev.x2, ev.z2)) continue;
        const src = sim.byId.get(ev.from);
        const off = src && src.kind === 'ship' ? src.def.r * 0.6 : 0;
        const sx = ev.x1 + (src ? Math.cos(src.rot) * off : 0), sz = ev.z1 + (src ? Math.sin(src.rot) * off : 0);
        const a = Math.atan2(ev.z1 - ev.z2, ev.x1 - ev.x2);
        const hr = ev.shield ? ev.tr * 1.15 : ev.tr * 0.4;
        const hx = ev.x2 + Math.cos(a) * hr, hz = ev.z2 + Math.sin(a) * hr;
        beamFx(sx, src && src.kind === 'station' ? src.def.r * 0.3 : 7, sz, hx, 7, hz, fpal.beam, src && src.type === 'basilisk' ? 2.4 : 1.6);
        emit(hx, 7, hz, ev.shield ? 4 : 7, { color: ev.shield ? PALETTE[sim.sides[1 - ev.side].faction].shield : '#ffb35a', color2: '#ffffff', speed: 80, life: 0.45, size: 9 });
        sound('beam', ev.x1, ev.z1);
      } else if (ev.e === 'torp') { if (visAt(ev.x, ev.z)) sound('torp', ev.x, ev.z); }
      else if (ev.e === 'hit') {
        if (!visAt(ev.x, ev.z)) continue;
        flash(ev.x, 8, ev.z, ev.big ? 70 : 45, ev.shield ? PALETTE[sim.sides[ev.side].faction].shield : '#ffb35a', 0.3);
        emit(ev.x, 8, ev.z, ev.big ? 16 : 9, { color: '#ffcf7a', color2: '#ff6a3d', speed: 110, life: 0.6, size: 11 });
        sound('hit', ev.x, ev.z);
      } else if (ev.e === 'explode') {
        if (!visAt(ev.x, ev.z) && ev.side !== me) continue;
        const big = ev.station ? 2.2 : 1;
        flash(ev.x, 10, ev.z, ev.size * 9 * big, '#fff2c8', 0.5 * big);
        flash(ev.x, 10, ev.z, ev.size * 7 * big, '#ff8a3d', 0.9 * big);
        flash(ev.x, 0, ev.z, ev.size * 14 * big, fpal.trim, 1.0 * big, true);
        emit(ev.x, 10, ev.z, Math.round(50 * big), { color: '#ffd27a', color2: '#ff5a2a', speed: 220 * big, life: 1.4, size: 16 });
        emit(ev.x, 10, ev.z, Math.round(25 * big), { color: '#6a6a78', color2: '#2e2e38', speed: 90 * big, life: 2.5, size: 22, drag: 0.6 });
        emit(ev.x, 10, ev.z, 16, { color: fpal.trim, speed: 300 * big, life: 0.8, size: 7, drag: 0.3 });
        sound(ev.station ? 'bigboom' : 'boom', ev.x, ev.z);
      } else if (ev.e === 'jump') {
        flash(ev.x1, 8, ev.z1, 90, fpal.trim, 0.5); flash(ev.x2, 8, ev.z2, 120, '#ffffff', 0.4);
        flash(ev.x2, 0, ev.z2, 160, fpal.trim, 0.6, true);
        emit(ev.x1, 8, ev.z1, 20, { color: fpal.trim, speed: 120, life: 0.6, size: 10 });
        if (visAt(ev.x2, ev.z2)) sound('jump', ev.x2, ev.z2);
      } else if (ev.e === 'ion') {
        flash(ev.x, 4, ev.z, ev.r * 2.2, '#b78cff', 0.7, true); flash(ev.x, 8, ev.z, ev.r, '#b78cff', 0.5);
        emit(ev.x, 8, ev.z, 40, { color: '#c9a6ff', color2: '#6ad8ff', speed: ev.r * 1.6, life: 0.6, size: 9, flat: true, drag: 3 });
        if (visAt(ev.x, ev.z)) sound('ion', ev.x, ev.z);
      } else if (ev.e === 'mend') {
        if (!visAt(ev.x, ev.z)) continue;
        flash(ev.x, 4, ev.z, ev.r * 2.1, fpal.trim, 0.8, true); flash(ev.x, 8, ev.z, ev.r * 0.7, '#eafff0', 0.4);
        emit(ev.x, 8, ev.z, 30, { color: fpal.trim, color2: fpal.engine, speed: ev.r * 1.2, life: 0.7, size: 8, flat: true, drag: 3 });
        for (const id of ev.ids || []) {
          const u = sim.byId.get(id); if (!u) continue;
          emit(u.x, 10, u.z, 6, { color: '#b8ffc9', color2: '#ffffff', speed: 40, life: 0.9, size: 7 });
          flash(u.x, 8, u.z, u.def.r * 3, fpal.trim, 0.5);
        }
        sound('mend', ev.x, ev.z);
      } else if (ev.e === 'overcharge') {
        const u = sim.byId.get(ev.id); if (u && visAt(u.x, u.z)) { flash(u.x, 8, u.z, u.def.r * 5, fpal.shield, 0.6); sound('shield', u.x, u.z); }
      } else if (ev.e === 'barrage') { const u = sim.byId.get(ev.id); if (u && visAt(u.x, u.z)) sound('barrage', u.x, u.z); }
    }
  }

  function drawProjectiles(t) {
    let i = 0;
    for (const p of sim.projectiles) {
      if (p.delay > 0) continue;
      const s = projSprite(i++);
      const vis = visAt(p.x, p.z);
      s.visible = vis; if (!vis) continue;
      const pal = PALETTE[sim.sides[p.side].faction];
      s.material.color.set(pal.torp);
      const sz = (p.big ? 30 : 24) * (0.85 + 0.3 * Math.sin(t * 40 + i));
      s.scale.set(sz, sz, 1); s.position.set(p.x, 8, p.z);
      if (Math.random() < 0.6) emit(p.x, 8, p.z, 1, { color: pal.torp, speed: 5, life: 0.35, size: 9, drag: 2 });
    }
    for (; i < projPool.length; i++) projPool[i].visible = false;
  }

  // ---------- build ghost ----------
  let ghost = null, ghostType = null;
  const ghostRange = new THREE.Mesh(new THREE.RingGeometry(1, 1.012, 96), new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.35, side: THREE.DoubleSide, depthWrite: false }));
  ghostRange.rotation.x = -Math.PI / 2; ghostRange.visible = false; scene.add(ghostRange);
  const ghostOK = new THREE.MeshBasicMaterial({ color: '#6dff9e', wireframe: true, transparent: true, opacity: 0.55 });
  const ghostBad = new THREE.MeshBasicMaterial({ color: '#ff4d5e', wireframe: true, transparent: true, opacity: 0.55 });
  function setGhost(type, x, z, ok) {
    if (type !== ghostType) {
      if (ghost) scene.remove(ghost);
      ghost = null; ghostType = type;
      if (type) { ghost = makeStation(type, sim.sides[me].faction, TYPES[type].r).group; scene.add(ghost); }
    }
    ghostRange.visible = !!type;
    if (!ghost) return;
    ghost.position.set(x, 0, z);
    ghost.traverse(o => { if (o.isMesh) o.material = ok ? ghostOK : ghostBad; });
    const rr = TYPES[type].weapons.length ? TYPES[type].weapons[0].range : TYPES[type].sight;
    ghostRange.position.set(x, 2, z); ghostRange.scale.set(rr, rr, 1);
  }

  // move markers
  function marker(x, z, color) { flash(x, 2, z, 60, color, 0.5, true); }

  // ---------- camera & picking ----------
  const ray = new THREE.Raycaster(), ndc = new THREE.Vector2(), ground = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), hit = new THREE.Vector3();
  function updateCamera() {
    cam.x = Math.max(-HW, Math.min(HW, cam.x)); cam.z = Math.max(-HH + 200, Math.min(HH + 300, cam.z));
    cam.h = Math.max(cam.minH, Math.min(cam.maxH, cam.h));
    camera.position.set(cam.x, cam.h, cam.z + cam.h * 0.62);
    camera.lookAt(cam.x, 0, cam.z);
  }
  function screenToGround(sx, sy) {
    const r = canvas.getBoundingClientRect();
    ndc.set(((sx - r.left) / r.width) * 2 - 1, -((sy - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(ndc, camera);
    return ray.ray.intersectPlane(ground, hit) ? { x: hit.x, z: hit.z } : null;
  }
  const pv = new THREE.Vector3();
  function worldToScreen(x, y, z) {
    pv.set(x, y, z).project(camera);
    const r = canvas.getBoundingClientRect();
    return { x: (pv.x * 0.5 + 0.5) * r.width, y: (-pv.y * 0.5 + 0.5) * r.height, behind: pv.z > 1 };
  }
  function groundCorners() {
    const r = canvas.getBoundingClientRect();
    return [[0, 0], [r.width, 0], [r.width, r.height], [0, r.height]].map(([x, y]) => screenToGround(r.left + x, r.top + y) || { x: cam.x, z: cam.z });
  }

  function resize() {
    const w = canvas.clientWidth, h = canvas.clientHeight;
    renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix();
    pMat.uniforms.scale.value = h * 1.6;
  }

  const selection = new Set();
  let time = 0;
  function frame(dt) {
    time += dt;
    updateCamera();
    for (const [i, l] of veilLayers.entries()) l.rotation.z += dt * 0.03 * (i % 2 ? -1 : 1);
    veilRing.material.opacity = 0.18 + 0.1 * Math.sin(time * 1.5);
    planet.rotation.y += dt * 0.004;
    for (const m of sim.moons) {
      const mv = moonViews.get(m.id);
      const cell = cellOf(m.x, m.z);
      mv.g.visible = sim.sides[me].explored[cell] === 1;
      updateMoonCrystals(mv, m);
      mv.ring.visible = selection.has(m.id);
      mv.g.children[0].rotation.y += dt * 0.01;
    }
    syncEntities(dt, time);
    drawProjectiles(time);
    stepParticles(dt); stepFlashes(dt); stepBeams(dt);
    fogT += dt; updateFogTex(Math.max(dt, 0.016));
    renderer.render(scene, camera);
  }

  const api = { renderer, scene, camera, cam, frame, consume, resize, screenToGround, worldToScreen, groundCorners, setGhost, marker, selection, views, emit, flash, alpha: 1 };
  return api;
}
