// three.js view of the simulation
import * as THREE from '../vendor/three.module.min.js';
import { MAP, MAP_W, MAP_H, HW, HH, FOG_COLS, FOG_ROWS, VEIL, TYPES, visibleTo, cellOf } from './sim.js';
import { glowTexture, ringTexture, cloudTexture, moonTexture, skyTexture, planetTextures, planetRingTexture, smokeTexture, rockGeometry, skyMaterial, makeShip, makeStation, PALETTE } from './assets.js';

export function createView(canvas, sim, me, opts = {}) {
  let quality = opts.quality === 'low' ? 'low' : 'high';
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  const setRatio = () => renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, quality === 'high' ? 1.75 : 1.25));
  setRatio();
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.12;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  // if any of our hand-written shaders fail on this GPU, fall back to the plain look instead of a black screen
  let shaderFailed = false;
  renderer.debug.onShaderError = () => { shaderFailed = true; };
  const floatOK = renderer.extensions.has('EXT_color_buffer_float') || renderer.extensions.has('EXT_color_buffer_half_float');
  const HDR = floatOK ? THREE.HalfFloatType : THREE.UnsignedByteType;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#020309');
  const camera = new THREE.PerspectiveCamera(42, 1, 10, 40000);
  const cam = { x: sim.starts[me].x + 250 * (me ? -1 : 1), z: sim.starts[me].z - 150 * (me ? -1 : 1), h: 1150, minH: 420, maxH: 2800, yaw: 0 };
  let curH = cam.h;

  // ---------- lights ----------
  scene.add(new THREE.HemisphereLight('#8fa6ff', '#1a0f24', 0.5));
  const sun = new THREE.DirectionalLight('#ffe9cf', 2.8); sun.position.set(-1, 1.5, 0.6); scene.add(sun);
  const rim = new THREE.DirectionalLight('#7a5cff', 1.0); rim.position.set(1, 0.35, -1); scene.add(rim);
  // a few pooled point lights for explosions (fixed count, so materials never recompile)
  const boomLights = [];
  for (let i = 0; i < 4; i++) { const l = new THREE.PointLight('#ffb070', 0, 520, 0); l.position.y = 70; scene.add(l); boomLights.push({ l, t: 0, max: 1, peak: 0 }); }
  let boomIdx = 0;
  function boomLight(x, z, peak, life) {
    if (quality !== 'high') return;
    const b = boomLights[boomIdx++ % boomLights.length];
    b.l.position.set(x, 70, z); b.peak = peak; b.t = life; b.max = life;
  }

  const GLOW = glowTexture(), RING = ringTexture(), SMOKE = smokeTexture();
  // soft studio-style environment so metal hulls catch light
  try {
    const envScene = new THREE.Scene();
    const sphere = new THREE.Mesh(new THREE.SphereGeometry(50, 32, 16), new THREE.MeshBasicMaterial({ side: THREE.BackSide, vertexColors: true }));
    const cols = [], pos = sphere.geometry.attributes.position, c = new THREE.Color();
    for (let i = 0; i < pos.count; i++) { const y = pos.getY(i) / 50; c.setRGB(0.16 + 0.5 * Math.max(0, y), 0.18 + 0.45 * Math.max(0, y), 0.3 + 0.5 * Math.max(0, y)); cols.push(c.r, c.g, c.b); }
    sphere.geometry.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
    envScene.add(sphere);
    const panel = (x, y, z, col, s) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(s, s), new THREE.MeshBasicMaterial({ color: col, side: THREE.DoubleSide })); m.position.set(x, y, z); m.lookAt(0, 0, 0); envScene.add(m); };
    panel(-30, 30, 15, '#fff3e0', 30); panel(35, 10, -20, '#8a7cff', 20); panel(0, -35, 0, '#203050', 40); panel(20, -10, 30, '#2a6f8a', 18);
    const pm = new THREE.PMREMGenerator(renderer);
    scene.environment = pm.fromScene(envScene, 0.04).texture;
    scene.environmentIntensity = 0.8;
  } catch (e) { /* environment lighting is optional */ }

  // ---------- the distant sky, baked once into a cube map ----------
  let skyRT = null;
  function bakeSky() {
    try {
      shaderFailed = false;
      skyRT = new THREE.WebGLCubeRenderTarget(quality === 'high' ? 1024 : 512, { type: HDR, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter });
      const cc = new THREE.CubeCamera(1, 200, skyRT);
      const s = new THREE.Scene(); const ball = new THREE.Mesh(new THREE.SphereGeometry(100, 96, 48), skyMaterial()); s.add(ball);
      cc.update(renderer, s);
      ball.geometry.dispose(); ball.material.dispose();
      if (shaderFailed) throw new Error('sky shader');
      scene.background = skyRT.texture;
    } catch (e) {
      if (skyRT) skyRT.dispose(); skyRT = null; shaderFailed = false;
      const sky = new THREE.Mesh(new THREE.PlaneGeometry(30000, 30000), new THREE.MeshBasicMaterial({ map: skyTexture(), depthWrite: false }));
      sky.rotation.x = -Math.PI / 2; sky.position.y = -5200; scene.add(sky);
    }
  }
  bakeSky();

  // parallax nebula clouds far below the battlefield
  const nebs = [
    ['#3b1d6e', '#c04d8a', -2800, -2200, 6200, 11, -3600], ['#0f3f6a', '#3fc6d8', 2600, -400, 5600, 23, -3300],
    ['#4a1530', '#ff7a4d', 200, -3400, 4600, 5, -3900], ['#1c2a6a', '#8a5cff', -600, 1400, 5000, 31, -4200]
  ];
  const nebMeshes = [];
  for (const [a, b, x, z, s, seed, y] of nebs) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(s, s), new THREE.MeshBasicMaterial({ map: cloudTexture(seed, a, b), transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false }));
    m.rotation.x = -Math.PI / 2; m.rotation.z = seed; m.position.set(x, y, z); scene.add(m); nebMeshes.push(m);
  }
  // distant worlds (decoration only): a ringed gas giant and a rust-coloured planet
  const farWorlds = [];
  {
    const gas = planetTextures('gas', 5, 1024);
    const giant = new THREE.Mesh(new THREE.SphereGeometry(1500, 96, 64), new THREE.MeshStandardMaterial({ map: gas.map, roughness: 0.85 }));
    giant.position.set(3000, -4200, -3600); giant.rotation.set(0.25, 0, 0.35); scene.add(giant); farWorlds.push([giant, 0.006]);
    const ringTex = planetRingTexture(3, '#e2c9a6');
    const rg = new THREE.RingGeometry(1900, 3300, 128, 1);
    { const p = rg.attributes.position, uv = rg.attributes.uv, v = new THREE.Vector3(); for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i); uv.setXY(i, (v.length() - 1900) / 1400, 0.5); } }
    const ring = new THREE.Mesh(rg, new THREE.MeshStandardMaterial({ map: ringTex, transparent: true, side: THREE.DoubleSide, depthWrite: false, roughness: 1 }));
    ring.position.copy(giant.position); ring.rotation.set(-Math.PI / 2 + 0.38, 0.12, 0); scene.add(ring);
    addAtmosphere(giant, 1500, '#ffb38a', 1.05, 0.9);
    const rust = planetTextures('lava', 19, 512);
    const red = new THREE.Mesh(new THREE.SphereGeometry(900, 64, 48), new THREE.MeshStandardMaterial({ map: rust.map, emissiveMap: rust.emissiveMap, emissive: '#ffffff', emissiveIntensity: 0.6, roughness: 0.9 }));
    red.position.set(-3300, -3600, -1300); scene.add(red); farWorlds.push([red, 0.01]);
    addAtmosphere(red, 900, '#ff7a4d', 1.06, 0.8);
    const icy = planetTextures('ice', 41, 512);
    const moonlet = new THREE.Mesh(new THREE.SphereGeometry(380, 48, 32), new THREE.MeshStandardMaterial({ map: icy.map, roughness: 0.8 }));
    moonlet.position.set(1500, -3000, 2000); scene.add(moonlet); farWorlds.push([moonlet, 0.015]);
    addAtmosphere(moonlet, 380, '#9fe8ff', 1.07, 0.6);
  }
  function addAtmosphere(mesh, r, color, k = 1.06, strength = 1) {
    const m = new THREE.Mesh(new THREE.SphereGeometry(r * k, 64, 32), new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      uniforms: { uColor: { value: new THREE.Color(color) }, uS: { value: strength } },
      vertexShader: 'varying vec3 vN; varying vec3 vV; void main(){ vN = normalize(normalMatrix * normal); vec4 mv = modelViewMatrix * vec4(position, 1.0); vV = normalize(-mv.xyz); gl_Position = projectionMatrix * mv; }',
      fragmentShader: 'uniform vec3 uColor; uniform float uS; varying vec3 vN; varying vec3 vV; void main(){ float f = pow(1.0 - max(dot(vN, vV), 0.0), 3.0); gl_FragColor = vec4(uColor * f * 1.8 * uS, f * uS); }'
    }));
    m.position.copy(mesh.position); scene.add(m);
    return m;
  }
  // near dust inside the play volume for parallax
  {
    const n = 2200, pos = new Float32Array(n * 3), col = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      pos[i * 3] = (Math.random() - 0.5) * MAP_W * 1.7; pos[i * 3 + 1] = -150 - Math.random() * 2200; pos[i * 3 + 2] = (Math.random() - 0.5) * MAP_H * 1.7;
      const c = new THREE.Color().setHSL(0.55 + Math.random() * 0.25, 0.5, 0.55 + Math.random() * 0.4); col.set([c.r, c.g, c.b], i * 3);
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    scene.add(new THREE.Points(g, new THREE.PointsMaterial({ size: 7, map: GLOW, vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0.75 })));
  }
  // map border
  {
    const pts = [[-HW, -HH], [HW, -HH], [HW, HH], [-HW, HH], [-HW, -HH]].map(([x, z]) => new THREE.Vector3(x, -2, z));
    scene.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineBasicMaterial({ color: '#3a62a8', transparent: true, opacity: 0.55 })));
  }
  // faint tactical grid
  {
    const v = [];
    for (let x = -HW; x <= HW; x += 200) v.push(x, -3, -HH, x, -3, HH);
    for (let z = -HH; z <= HH; z += 200) v.push(-HW, -3, z, HW, -3, z);
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3));
    scene.add(new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: '#1a2a48', transparent: true, opacity: 0.14, depthWrite: false })));
  }
  function dashedCircle(x, z, r, color, opacity = 0.3) {
    const pts = []; for (let i = 0; i <= 96; i++) { const a = (i / 96) * Math.PI * 2; pts.push(new THREE.Vector3(x + Math.cos(a) * r, 1, z + Math.sin(a) * r)); }
    const l = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineDashedMaterial({ color, dashSize: 26, gapSize: 22, transparent: true, opacity, depthWrite: false }));
    l.computeLineDistances(); scene.add(l); return l;
  }

  // ---------- the Ion Veil ----------
  const veil = new THREE.Group(); veil.position.set(VEIL.x, 0, VEIL.z); scene.add(veil);
  const veilLayers = [];
  for (let i = 0; i < 5; i++) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(VEIL.r * 2.7, VEIL.r * 2.7), new THREE.MeshBasicMaterial({ map: cloudTexture(100 + i, i % 2 ? '#6a2bd9' : '#d43fa0', i % 2 ? '#38d6ff' : '#7f5cff', 256), transparent: true, opacity: 0.5, blending: THREE.AdditiveBlending, depthWrite: false }));
    m.rotation.x = -Math.PI / 2; m.position.y = -14 + i * 12; veil.add(m); veilLayers.push(m);
  }
  const veilRing = new THREE.Mesh(new THREE.RingGeometry(VEIL.r - 4, VEIL.r, 128), new THREE.MeshBasicMaterial({ color: '#b37aff', transparent: true, opacity: 0.25, side: THREE.DoubleSide, depthWrite: false }));
  veilRing.rotation.x = -Math.PI / 2; veilRing.position.y = 1; veil.add(veilRing);
  let veilBolt = 0;

  // ---------- dust clouds ----------
  const dustLayers = [];
  for (const d of MAP.dust) {
    const g = new THREE.Group(); g.position.set(d.x, 0, d.z); scene.add(g);
    for (let i = 0; i < 3; i++) {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(d.r * 2.6, d.r * 2.6), new THREE.MeshBasicMaterial({ map: cloudTexture(200 + i + Math.round(d.x), i % 2 ? d.c2 : d.c1, i % 2 ? d.c1 : '#2a1a3a', 256), transparent: true, opacity: 0.42, blending: THREE.AdditiveBlending, depthWrite: false }));
      m.rotation.x = -Math.PI / 2; m.rotation.z = i * 2.1; m.position.y = -10 + i * 16; g.add(m); dustLayers.push([m, i % 2 ? -1 : 1]);
    }
    dashedCircle(d.x, d.z, d.r, d.c1, 0.22);
  }

  // ---------- planets (solid obstacles) ----------
  const planetViews = [];
  for (const p of sim.planets) {
    const tx = planetTextures(p.look, { ocean: 13, ice: 27, lava: 33 }[p.look] || 7, 512);
    const mat = new THREE.MeshStandardMaterial({ map: tx.map, roughness: p.look === 'ice' ? 0.55 : 0.85, metalness: 0 });
    if (tx.emissiveMap) { mat.emissiveMap = tx.emissiveMap; mat.emissive = new THREE.Color('#ffffff'); mat.emissiveIntensity = 1.4; }
    const mesh = new THREE.Mesh(new THREE.SphereGeometry(p.r, 64, 40), mat);
    mesh.position.set(p.x, -p.r * 0.4, p.z); mesh.rotation.z = 0.3; scene.add(mesh);
    const atmo = addAtmosphere(mesh, p.r, { ocean: '#5fb6ff', ice: '#bff4ff', lava: '#ff6a3d' }[p.look] || '#9fb7ff', 1.07, 0.9);
    let ring = null;
    if (p.ring) {
      const rg = new THREE.RingGeometry(p.r * 1.35, p.r * 2.1, 96, 1);
      const pa = rg.attributes.position, uv = rg.attributes.uv, v = new THREE.Vector3();
      for (let i = 0; i < pa.count; i++) { v.fromBufferAttribute(pa, i); uv.setXY(i, (v.length() - p.r * 1.35) / (p.r * 0.75), 0.5); }
      ring = new THREE.Mesh(rg, new THREE.MeshStandardMaterial({ map: planetRingTexture(8, '#cfe6ff'), transparent: true, side: THREE.DoubleSide, depthWrite: false, roughness: 1 }));
      ring.position.copy(mesh.position); ring.rotation.set(-Math.PI / 2 + 0.3, 0.2, 0); scene.add(ring);
    }
    planetViews.push({ p, mesh, atmo, ring });
  }

  // ---------- asteroid fields (slow ships down) ----------
  const fieldGroups = [];
  {
    const geo = rockGeometry(9);
    const mat = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.95, metalness: 0.05, flatShading: true });
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), col = new THREE.Color();
    MAP.fields.forEach((f, fi) => {
      const g = new THREE.Group(); g.position.set(f.x, 0, f.z); scene.add(g);
      const n = Math.round(f.r * 0.6), im = new THREE.InstancedMesh(geo, mat, n);
      for (let i = 0; i < n; i++) {
        const a = Math.random() * Math.PI * 2, rr = Math.sqrt(Math.random()) * f.r * 0.95;
        const s = 5 + Math.random() ** 2.5 * 26;
        e.set(Math.random() * 6, Math.random() * 6, Math.random() * 6); q.setFromEuler(e);
        m4.compose(new THREE.Vector3(Math.cos(a) * rr, -10 - Math.random() * 40, Math.sin(a) * rr), q, new THREE.Vector3(s, s * (0.6 + Math.random() * 0.5), s * (0.7 + Math.random() * 0.4)));
        im.setMatrixAt(i, m4);
        col.setHSL(0.05 + Math.random() * 0.08, 0.12 + Math.random() * 0.1, 0.28 + Math.random() * 0.2); im.setColorAt(i, col);
      }
      g.add(im);
      const haze = new THREE.Mesh(new THREE.PlaneGeometry(f.r * 2.5, f.r * 2.5), new THREE.MeshBasicMaterial({ map: cloudTexture(300 + fi, '#6a5040', '#3a3040', 256), transparent: true, opacity: 0.35, depthWrite: false }));
      haze.rotation.x = -Math.PI / 2; haze.position.y = -40; g.add(haze);
      dashedCircle(f.x, f.z, f.r, '#c9a27a', 0.28);
      fieldGroups.push({ g, spin: (fi % 2 ? -1 : 1) * 0.012 });
    });
  }

  // ---------- moons ----------
  const moonViews = new Map();
  const crystalGeo = new THREE.OctahedronGeometry(1, 0);
  const crystalMat = new THREE.MeshStandardMaterial({ color: '#7ff7ff', emissive: '#29d9ff', emissiveIntensity: 1.6, metalness: 0.2, roughness: 0.15, transparent: true, opacity: 0.95 });
  for (const m of sim.moons) {
    const g = new THREE.Group(); g.position.set(m.x, -m.r * 0.35, m.z);
    const tints = ['#b8b2c8', '#c9b49a', '#9fb7c9', '#c2a6b8'];
    const sphere = new THREE.Mesh(new THREE.SphereGeometry(m.r, 40, 28), new THREE.MeshStandardMaterial({ map: moonTexture(m.seed, tints[Math.floor(m.seed * 4)]), roughness: 0.95, metalness: 0 }));
    sphere.rotation.set(m.seed * 3, m.seed * 7, 0);
    g.add(sphere);
    const n = Math.round(10 + m.r / 5), im = new THREE.InstancedMesh(crystalGeo, crystalMat, n);
    const crystals = [];
    for (let i = 0; i < n; i++) {
      const th = Math.random() * Math.PI * 2, ph = Math.random() * Math.PI * 0.42;
      const dir = new THREE.Vector3(Math.sin(ph) * Math.cos(th), Math.cos(ph), Math.sin(ph) * Math.sin(th));
      const qq = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
      crystals.push({ pos: dir.clone().multiplyScalar(m.r * 0.98), q: qq, s: 3 + Math.random() * 6, h: 2 + Math.random() * 1.6 });
    }
    g.add(im);
    const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: GLOW, color: '#2ad8ff', transparent: true, opacity: 0.35, blending: THREE.AdditiveBlending, depthWrite: false }));
    glow.scale.set(m.r * 3.2, m.r * 3.2, 1); g.add(glow);
    const ring = selRing(m.r + 14, '#9fe8ff'); ring.position.y = m.r * 0.35 + 2; g.add(ring);
    scene.add(g);
    moonViews.set(m.id, { g, sphere, im, crystals, glow, ring, last: -1, m4: new THREE.Matrix4() });
  }
  const sv = new THREE.Vector3();
  function updateMoonCrystals(mv, m) {
    const frac = m.aether / m.max;
    const key = Math.ceil(frac * 20);
    if (key === mv.last) return; mv.last = key;
    const vis = Math.ceil(mv.crystals.length * frac);
    mv.crystals.forEach((c, i) => {
      const s = i < vis ? c.s : 0.0001;
      mv.m4.compose(c.pos, c.q, sv.set(s * 0.6, s * c.h, s * 0.6)); mv.im.setMatrixAt(i, mv.m4);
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
    transparent: true, depthWrite: false, depthTest: false,
    uniforms: { tFog: { value: fogTex }, uTime: { value: 0 } },
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `uniform sampler2D tFog; uniform float uTime; varying vec2 vUv;
      void main(){ float a = texture2D(tFog, vec2(vUv.x, 1.0 - vUv.y)).r;
        float n = fract(sin(dot(floor(vUv * vec2(${FOG_COLS * 4}.0, ${FOG_ROWS * 4}.0)), vec2(12.9898, 78.233))) * 43758.5453);
        float w = 0.5 + 0.5 * sin(vUv.x * 40.0 + uTime * 0.3) * sin(vUv.y * 31.0 - uTime * 0.2);
        vec3 c = mix(vec3(0.006, 0.010, 0.030), vec3(0.020, 0.026, 0.070), w * a);
        gl_FragColor = vec4(c, a * (0.93 + 0.07 * n)); }`
  });
  const fogPlane = new THREE.Mesh(new THREE.PlaneGeometry(MAP_W, MAP_H), fogMat);
  fogPlane.rotation.x = -Math.PI / 2; fogPlane.position.y = 0; fogPlane.renderOrder = 1;
  scene.add(fogPlane);
  function updateFogTex(dt) {
    const sd = sim.sides[me];
    for (let i = 0; i < FOG_COLS * FOG_ROWS; i++) {
      const target = sd.vis[i] ? 0 : sd.explored[i] ? 112 : 218;
      const cur = fogData[i * 4];
      fogData[i * 4] = cur + (target - cur) * Math.min(1, dt * 6);
    }
    fogTex.needsUpdate = true;
  }

  // ---------- particles (one glowing additive set, one smoky set) ----------
  function particleSystem(max, tex, additive, order) {
    const pos = new Float32Array(max * 3), col = new Float32Array(max * 3), size = new Float32Array(max), alpha = new Float32Array(max);
    const list = [];
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    geo.setAttribute('size', new THREE.BufferAttribute(size, 1)); geo.setAttribute('alpha', new THREE.BufferAttribute(alpha, 1));
    const mat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending, uniforms: { tex: { value: tex }, scale: { value: 600 } },
      vertexShader: `attribute float size; attribute float alpha; attribute vec3 color; varying vec3 vC; varying float vA;
        uniform float scale; void main(){ vC = color; vA = alpha; vec4 mv = modelViewMatrix * vec4(position, 1.0); gl_PointSize = size * scale / -mv.z; gl_Position = projectionMatrix * mv; }`,
      fragmentShader: 'uniform sampler2D tex; varying vec3 vC; varying float vA; void main(){ vec4 t = texture2D(tex, gl_PointCoord); gl_FragColor = vec4(vC * t.rgb, t.a * vA); }'
    });
    const pts = new THREE.Points(geo, mat); pts.frustumCulled = false; pts.renderOrder = order; scene.add(pts);
    const c = new THREE.Color();
    return {
      mat, list,
      emit(x, y, z, n, o) {
        const k = quality === 'high' ? 1 : 0.5;
        n = Math.max(1, Math.round(n * k));
        for (let i = 0; i < n && list.length < max; i++) {
          const a = Math.random() * Math.PI * 2, b = (Math.random() - 0.5) * Math.PI;
          const sp = (o.speed || 60) * (0.3 + Math.random() * 0.7);
          c.set(o.color); if (o.color2 && Math.random() < 0.5) c.set(o.color2);
          list.push({ x, y, z, vx: Math.cos(a) * Math.cos(b) * sp + (o.vx || 0), vy: Math.sin(b) * sp * (o.flat ? 0.3 : 1) + (o.vy || 0), vz: Math.sin(a) * Math.cos(b) * sp + (o.vz || 0),
            life: (o.life || 1) * (0.5 + Math.random() * 0.5), max: o.life || 1, size: (o.size || 10) * (0.6 + Math.random() * 0.6), grow: o.grow || 0,
            r: c.r, g: c.g, b: c.b, drag: o.drag ?? 1.5, fade: o.fade || 1.5 });
        }
      },
      step(dt) {
        let w = 0;
        for (let i = 0; i < list.length; i++) {
          const p = list[i]; p.life -= dt;
          if (p.life <= 0) continue;
          const k = Math.exp(-p.drag * dt); p.vx *= k; p.vy *= k; p.vz *= k;
          p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; p.size += p.grow * dt;
          list[w++] = p;
          const j = w - 1;
          pos[j * 3] = p.x; pos[j * 3 + 1] = p.y; pos[j * 3 + 2] = p.z;
          col[j * 3] = p.r; col[j * 3 + 1] = p.g; col[j * 3 + 2] = p.b;
          size[j] = p.size; alpha[j] = Math.min(1, (p.life / p.max) * p.fade);
        }
        list.length = w;
        geo.setDrawRange(0, w);
        for (const nm of ['position', 'color', 'size', 'alpha']) geo.attributes[nm].needsUpdate = true;
      }
    };
  }
  const sparks = particleSystem(9000, GLOW, true, 5);
  const smoke = particleSystem(2500, SMOKE, false, 4);
  const emit = (x, y, z, n, o) => sparks.emit(x, y, z, n, o);

  // ---------- pooled flashes and shockwave rings ----------
  const flashes = [], flashPool = { sprite: [], ring: [] };
  const ringGeo = new THREE.PlaneGeometry(1, 1);
  function flash(x, y, z, size, color, life = 0.35, ring = false) {
    const pool = ring ? flashPool.ring : flashPool.sprite;
    let o = pool.pop();
    if (!o) {
      if (ring) { o = new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({ map: RING, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide })); o.rotation.x = -Math.PI / 2; }
      else o = new THREE.Sprite(new THREE.SpriteMaterial({ map: GLOW, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
      o.renderOrder = 6; scene.add(o);
    }
    o.visible = true; o.material.color.set(color); o.position.set(x, y, z);
    flashes.push({ o, life, max: life, size, ring });
  }
  function stepFlashes(dt) {
    for (let i = flashes.length - 1; i >= 0; i--) {
      const f = flashes[i]; f.life -= dt;
      const t = 1 - f.life / f.max;
      if (f.life <= 0) { f.o.visible = false; (f.ring ? flashPool.ring : flashPool.sprite).push(f.o); flashes.splice(i, 1); continue; }
      const s = f.ring ? f.size * (0.2 + t * 1.2) : f.size * (0.6 + t * 0.6);
      f.o.scale.set(s, s, s); f.o.material.opacity = (1 - t) * (f.ring ? 0.8 : 1);
    }
  }

  // ---------- pooled beams ----------
  const beamGeo = new THREE.CylinderGeometry(1, 1, 1, 6, 1, true); beamGeo.translate(0, 0.5, 0);
  const beams = [], beamPool = [];
  const UP = new THREE.Vector3(0, 1, 0), tv = new THREE.Vector3(), tq = new THREE.Quaternion();
  function beamFx(x1, y1, z1, x2, y2, z2, color, width = 1.6, life = 0.2) {
    let b = beamPool.pop();
    if (!b) {
      const core = new THREE.Mesh(beamGeo, new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
      const outer = new THREE.Mesh(beamGeo, new THREE.MeshBasicMaterial({ transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
      core.renderOrder = outer.renderOrder = 6; scene.add(core); scene.add(outer);
      b = { core, outer };
    }
    b.outer.material.color.set(color);
    tv.set(x2 - x1, y2 - y1, z2 - z1); const len = tv.length(); tv.normalize(); tq.setFromUnitVectors(UP, tv);
    for (const [m, w] of [[b.core, width * 0.45], [b.outer, width * 1.7]]) { m.visible = true; m.position.set(x1, y1, z1); m.quaternion.copy(tq); m.scale.set(w, len, w); }
    b.life = life; b.max = life; b.w = width;
    beams.push(b);
  }
  function stepBeams(dt) {
    for (let i = beams.length - 1; i >= 0; i--) {
      const b = beams[i]; b.life -= dt;
      if (b.life <= 0) { b.core.visible = b.outer.visible = false; beamPool.push(b); beams.splice(i, 1); continue; }
      const t = b.life / b.max;
      b.core.material.opacity = t; b.outer.material.opacity = 0.65 * t;
      const w = b.w * (0.7 + 0.3 * t); b.core.scale.x = b.core.scale.z = w * 0.45; b.outer.scale.x = b.outer.scale.z = w * 1.7;
    }
  }

  // ---------- tumbling debris ----------
  const DEBRIS = 320;
  const debrisMesh = new THREE.InstancedMesh(new THREE.TetrahedronGeometry(1, 0), new THREE.MeshStandardMaterial({ color: '#8a8a96', roughness: 0.5, metalness: 0.7, flatShading: true }), DEBRIS);
  debrisMesh.count = 0; debrisMesh.frustumCulled = false; scene.add(debrisMesh);
  const debris = [];
  const dm = new THREE.Matrix4(), dq = new THREE.Quaternion(), de = new THREE.Euler(), dsv = new THREE.Vector3(), dpv = new THREE.Vector3();
  function addDebris(x, z, size, n) {
    if (quality !== 'high') n = Math.ceil(n / 2);
    for (let i = 0; i < n && debris.length < DEBRIS; i++) {
      const a = Math.random() * Math.PI * 2, sp = 40 + Math.random() * 120 * Math.sqrt(size / 20);
      debris.push({ x, y: 10, z, vx: Math.cos(a) * sp, vy: (Math.random() - 0.3) * 60, vz: Math.sin(a) * sp, rx: Math.random() * 6, ry: Math.random() * 6, sx: (Math.random() - 0.5) * 8, sy: (Math.random() - 0.5) * 8, s: 1.5 + Math.random() * size * 0.18, life: 2 + Math.random() * 2, max: 4 });
    }
  }
  function stepDebris(dt) {
    let w = 0;
    for (const d of debris) {
      d.life -= dt; if (d.life <= 0) continue;
      const k = Math.exp(-0.6 * dt); d.vx *= k; d.vy *= k; d.vz *= k;
      d.x += d.vx * dt; d.y += d.vy * dt; d.z += d.vz * dt; d.rx += d.sx * dt; d.ry += d.sy * dt;
      if (Math.random() < dt * 6) emit(d.x, d.y, d.z, 1, { color: '#ff9a4a', color2: '#ffd27a', speed: 6, life: 0.5, size: 5 * Math.min(1, d.life), drag: 2 });
      debris[w++] = d;
      const s = d.s * Math.min(1, d.life);
      de.set(d.rx, d.ry, 0); dq.setFromEuler(de); dm.compose(dpv.set(d.x, d.y, d.z), dq, dsv.set(s, s * 0.6, s * 1.4));
      debrisMesh.setMatrixAt(w - 1, dm);
    }
    debris.length = w; debrisMesh.count = w;
    if (w) debrisMesh.instanceMatrix.needsUpdate = true;
  }

  // explosions that go off a moment later (stations break up in stages)
  const timers = [];
  function later(t, fn) { timers.push({ t, fn }); }
  function explode(x, z, r, station, trim) {
    const big = station ? 2.2 : 1;
    flash(x, 12, z, r * 9 * big, '#fff2c8', 0.45 * big);
    flash(x, 12, z, r * 7 * big, '#ff8a3d', 0.9 * big);
    flash(x, 0, z, r * 14 * big, trim, 1.0 * big, true);
    if (station) flash(x, 0, z, r * 22, '#ffd9a0', 1.6, true);
    emit(x, 10, z, Math.round(55 * big), { color: '#ffd27a', color2: '#ff5a2a', speed: 230 * big, life: 1.3, size: 15 });
    emit(x, 10, z, Math.round(30 * big), { color: '#ff7a2a', color2: '#ffb04a', speed: 70 * big, life: 1.0, size: r * 1.2, grow: r * 0.8, drag: 2.5 });
    emit(x, 10, z, 16, { color: trim, speed: 320 * big, life: 0.8, size: 7, drag: 0.3 });
    smoke.emit(x, 12, z, Math.round(18 * big), { color: '#2c2a33', color2: '#48424e', speed: 50 * big, life: 3.2, size: r * 1.6, grow: r * 1.2, drag: 0.8, fade: 0.9 });
    addDebris(x, z, r, station ? 26 : Math.round(5 + r / 4));
    boomLight(x, z, station ? 9 : 4, station ? 1.4 : 0.6);
    if (station) for (let i = 0; i < 4; i++) later(0.15 + i * 0.25 + Math.random() * 0.15, () => {
      const a = Math.random() * Math.PI * 2, d = r * (0.3 + Math.random() * 0.7), ex = x + Math.cos(a) * d, ez = z + Math.sin(a) * d;
      flash(ex, 14, ez, r * 4, '#ffe2b0', 0.4); emit(ex, 12, ez, 22, { color: '#ffd27a', color2: '#ff5a2a', speed: 160, life: 0.9, size: 13 });
      smoke.emit(ex, 14, ez, 5, { color: '#2c2a33', speed: 30, life: 2.4, size: r * 0.9, grow: r * 0.7, drag: 1, fade: 0.9 });
    });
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

  // shield bubble: hex shimmer plus a bright ripple where the shot landed
  const shieldMat = (color) => new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.FrontSide,
    uniforms: { uColor: { value: new THREE.Color(color) }, uA: { value: 0 }, uT: { value: 0 }, uHit: { value: new THREE.Vector3(1, 0, 0) } },
    vertexShader: 'varying vec3 vN; varying vec3 vV; varying vec3 vP; void main(){ vN = normalize(normalMatrix * normal); vec4 mv = modelViewMatrix * vec4(position, 1.0); vV = normalize(-mv.xyz); vP = position; gl_Position = projectionMatrix * mv; }',
    fragmentShader: `uniform vec3 uColor; uniform float uA; uniform float uT; uniform vec3 uHit; varying vec3 vN; varying vec3 vV; varying vec3 vP;
      void main(){
        float f = pow(1.0 - abs(dot(vN, vV)), 2.2);
        vec3 p = normalize(vP);
        float hex = 0.7 + 0.3 * sin(vP.x * 9.0 + uT * 6.0) * sin(vP.z * 9.0 - uT * 4.0);
        float hd = 1.0 - clamp(dot(p, normalize(uHit)) * 0.5 + 0.5, 0.0, 1.0);
        float ripple = exp(-hd * 9.0) * (0.6 + 0.4 * sin(hd * 60.0 - uT * 25.0));
        float k = f * 1.3 * hex + ripple * 1.6 + 0.05;
        gl_FragColor = vec4(uColor * k, clamp(k, 0.0, 1.0) * uA);
      }`
  });
  const shieldGeo = new THREE.SphereGeometry(1, 32, 20);

  // ---------- entity views ----------
  const views = new Map();
  const wp = new THREE.Vector3();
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
    return { root, body, glows, engineGlows: glows.slice(0, engines.length), ring, shield, holo, spin, lastRot: e.rot, roll: 0, bob: Math.random() * 10, built: null, faction };
  }

  function syncEntities(dt, t) {
    const seen = new Set();
    for (const e of sim.entities) {
      seen.add(e.id);
      let v = views.get(e.id);
      if (!v) {
        v = makeView(e); views.set(e.id, v);
        if (e.kind === 'ship' && sim.time - e.born < 0.5) { flash(e.x, 0, e.z, e.def.r * 5, PALETTE[v.faction].trim, 0.5); flash(e.x, 0, e.z, e.def.r * 6, PALETTE[v.faction].trim, 0.6, true); }
      }
      const vis = e.side === me || visibleTo(sim, e, me) || (e.kind === 'station' && e.everSeen[me]);
      v.root.visible = vis;
      if (!vis) continue;
      const al = api.alpha ?? 1;
      const ex = e.px === undefined ? e.x : e.px + (e.x - e.px) * al, ez = e.pz === undefined ? e.z : e.pz + (e.z - e.pz) * al;
      let er = e.rot;
      if (e.prot !== undefined) { let d = e.rot - e.prot; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI; er = e.prot + d * al; }
      v.root.position.x = ex; v.root.position.z = ez;
      const pal = PALETTE[v.faction];
      if (e.kind === 'ship') {
        let dr = er - v.lastRot; while (dr > Math.PI) dr -= 2 * Math.PI; while (dr < -Math.PI) dr += 2 * Math.PI;
        v.lastRot = er;
        const targetRoll = Math.max(-0.6, Math.min(0.6, (dr / Math.max(dt, 1e-3)) * 0.35));
        v.roll += (targetRoll - v.roll) * Math.min(1, dt * 4);
        v.root.rotation.set(0, -er, 0);
        v.body.rotation.x = v.roll;
        v.root.position.y = Math.sin(t * 1.3 + v.bob) * 2.5 + 6;
        const sp = Math.hypot(e.vx, e.vz) / e.def.speed;
        for (const g of v.engineGlows) { const s = e.def.r * (0.5 + sp * 0.9) * (0.9 + Math.random() * 0.2); g.scale.set(s, s, 1); }
        // engine trails
        if (quality === 'high' && sp > 0.15 && dt > 0) {
          for (const g of v.engineGlows) {
            if (Math.random() > dt * 30 * sp) continue;
            g.getWorldPosition(wp);
            sparks.emit(wp.x, wp.y, wp.z, 1, { color: pal.engine, speed: 4, life: 0.35 + e.def.r * 0.01, size: e.def.r * 0.55, drag: 3, fade: 1 });
          }
        }
      } else {
        if (v.built !== e.built) {
          v.built = e.built;
          v.body.visible = e.built; if (v.holo) v.holo.visible = !e.built;
          for (const g of v.glows) g.visible = e.built;
          if (e.built && sim.time > 1) { flash(e.x, 10, e.z, e.def.r * 5, pal.trim, 0.8, true); emit(e.x, 20, e.z, 30, { color: pal.trim, color2: '#ffffff', speed: 120, life: 0.8, size: 9, flat: true }); }
        }
        if (!e.built && v.holo) { const s = 0.5 + 0.5 * e.progress; v.holo.scale.set(1, s, 1); v.holo.children.forEach(c => (c.material.opacity = 0.2 + 0.3 * e.progress)); }
        for (const [obj, speed] of v.spin) {
          if (speed === 'aim') { if (e.target) { const tg = sim.byId.get(e.target); if (tg) obj.rotation.y = -Math.atan2(tg.z - e.z, tg.x - e.x); } else obj.rotation.y += dt * 0.3; }
          else if (speed === 'slide') { obj.position.x = Math.sin(t * 0.4) * e.def.r * 0.6; }
          else obj.rotation.y += dt * speed;
        }
        if (e.built && v.glows.length) { const b = v.glows[v.glows.length - 1]; b.material.opacity = 0.35 + 0.2 * Math.sin(t * 2 + v.bob); }
      }
      // shields, with the ripple facing where the last shot came from
      const sf = Math.max(e.fx.shieldFlash, e.bulwarkT > sim.time ? 0.45 : 0);
      if (sf > 0) {
        const u = v.shield.material.uniforms;
        v.shield.visible = true; u.uA.value = Math.min(1, sf) * 0.9; u.uT.value = t;
        if (e.fx.hitDir !== undefined) { const a = e.fx.hitDir - (e.kind === 'ship' ? er : 0); u.uHit.value.set(Math.cos(a), 0.15, Math.sin(a)); }
      } else v.shield.visible = false;
      v.ring.visible = !!selection.has(e.id);
      if (v.ring.visible) v.ring.material.opacity = 0.65 + 0.3 * Math.sin(t * 5);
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
          beamFx(e.x, 8, e.z, px, Math.random() * 20, pz, pal.engine, 1.0, 0.12);
          emit(px, 10, pz, 4, { color: pal.engine, color2: '#ffffff', speed: 70, life: 0.5, size: 8 });
        }
      }
      // smoke and sparks from damaged hulls
      if (e.built && e.hp < e.maxHp * 0.35 && Math.random() < dt * 8) {
        const sx = e.x + (Math.random() - 0.5) * e.def.r, sz = e.z + (Math.random() - 0.5) * e.def.r;
        emit(sx, 10, sz, 1, { color: '#ff8a3d', color2: '#ffcf5a', speed: 20, life: 0.8, size: 10, drag: 0.5 });
        smoke.emit(sx, 12, sz, 1, { color: '#3a3640', speed: 12, life: 1.8, size: e.def.r * 0.6, grow: e.def.r * 0.5, drag: 0.5, fade: 0.8 });
      }
    }
    for (const [id, v] of views) if (!seen.has(id)) { scene.remove(v.root); views.delete(id); }
  }

  // ---------- events -> effects ----------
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
        const sy = src && src.kind === 'station' ? src.def.r * 0.3 : 7;
        beamFx(sx, sy, sz, hx, 7, hz, fpal.beam, src && src.type === 'basilisk' ? 2.6 : src && src.type === 'fighter' ? 0.9 : 1.7);
        flash(sx, sy, sz, 26, fpal.beam, 0.12);
        flash(hx, 7, hz, ev.shield ? 34 : 26, ev.shield ? PALETTE[sim.sides[1 - ev.side].faction].shield : '#ffb35a', 0.18);
        emit(hx, 7, hz, ev.shield ? 4 : 7, { color: ev.shield ? PALETTE[sim.sides[1 - ev.side].faction].shield : '#ffb35a', color2: '#ffffff', speed: 80, life: 0.45, size: 9 });
        sound('beam', ev.x1, ev.z1);
      } else if (ev.e === 'torp') { if (visAt(ev.x, ev.z)) { flash(ev.x, 8, ev.z, 30, fpal.torp, 0.15); sound('torp', ev.x, ev.z); } }
      else if (ev.e === 'hit') {
        if (!visAt(ev.x, ev.z)) continue;
        flash(ev.x, 8, ev.z, ev.big ? 75 : 48, ev.shield ? PALETTE[sim.sides[ev.side].faction].shield : '#ffb35a', 0.3);
        emit(ev.x, 8, ev.z, ev.big ? 16 : 9, { color: '#ffcf7a', color2: '#ff6a3d', speed: 110, life: 0.6, size: 11 });
        if (!ev.shield) smoke.emit(ev.x, 10, ev.z, 2, { color: '#3a3640', speed: 25, life: 1.2, size: 18, grow: 14, drag: 1, fade: 0.9 });
        sound('hit', ev.x, ev.z);
      } else if (ev.e === 'explode') {
        if (!visAt(ev.x, ev.z) && ev.side !== me) continue;
        explode(ev.x, ev.z, ev.size, ev.station, fpal.trim);
        sound(ev.station ? 'bigboom' : 'boom', ev.x, ev.z);
      } else if (ev.e === 'jump') {
        flash(ev.x1, 8, ev.z1, 90, fpal.trim, 0.5); flash(ev.x2, 8, ev.z2, 120, '#ffffff', 0.4);
        flash(ev.x2, 0, ev.z2, 160, fpal.trim, 0.6, true);
        emit(ev.x1, 8, ev.z1, 20, { color: fpal.trim, speed: 120, life: 0.6, size: 10 });
        // a streak of light along the jump
        const n = 18; for (let i = 0; i <= n; i++) { const k = i / n; emit(ev.x1 + (ev.x2 - ev.x1) * k, 8, ev.z1 + (ev.z2 - ev.z1) * k, 1, { color: fpal.trim, color2: '#ffffff', speed: 6, life: 0.5, size: 12, drag: 3 }); }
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
        const u = sim.byId.get(ev.id); if (u && visAt(u.x, u.z)) { flash(u.x, 8, u.z, u.def.r * 5, fpal.shield, 0.6); flash(u.x, 2, u.z, u.def.r * 6, fpal.shield, 0.6, true); sound('shield', u.x, u.z); }
      } else if (ev.e === 'barrage') { const u = sim.byId.get(ev.id); if (u && visAt(u.x, u.z)) sound('barrage', u.x, u.z); }
      else if (ev.e === 'flare') {
        if (ev.side !== me && !visAt(ev.x, ev.z)) continue;
        // a bright shell arcs out and bursts into a slowly fading ring of light
        const n = 14; for (let i = 0; i <= n; i++) { const k = i / n; emit(ev.x1 + (ev.x - ev.x1) * k, 20 + Math.sin(k * Math.PI) * 60, ev.z1 + (ev.z - ev.z1) * k, 1, { color: fpal.trim, color2: '#ffffff', speed: 5, life: 0.4 + k * 0.4, size: 10, drag: 3 }); }
        flash(ev.x, 30, ev.z, ev.r * 1.1, '#ffffff', 0.6); flash(ev.x, 2, ev.z, ev.r * 2, fpal.trim, 1.6, true);
        emit(ev.x, 30, ev.z, 30, { color: fpal.trim, color2: '#ffffff', speed: ev.r * 0.6, life: 1.4, size: 9, drag: 2 });
        if (ev.side === me) sound('jump', ev.x1, ev.z1);
      } else if (ev.e === 'bombard') {
        const u = sim.byId.get(ev.id);
        if (u && visAt(u.x, u.z)) { flash(u.x + Math.cos(u.rot) * u.def.r * 1.4, 10, u.z + Math.sin(u.rot) * u.def.r * 1.4, 70, fpal.torp, 0.25); sound('torp', u.x, u.z); }
        // warning ring where the shells will land, for whoever can see the spot
        if (ev.side === me || visAt(ev.x, ev.z)) flash(ev.x, 1, ev.z, ev.r * 2, ev.side === me ? fpal.torp : '#ff5a6e', ev.delay, true);
      } else if (ev.e === 'strike') {
        if (!visAt(ev.x, ev.z) && ev.side !== me) continue;
        for (let i = 0; i < 5; i++) { const a = i * 1.26, d = i ? ev.r * 0.55 : 0; explode(ev.x + Math.cos(a) * d, ev.z + Math.sin(a) * d, 14, false, fpal.torp); }
        flash(ev.x, 2, ev.z, ev.r * 2.4, '#ffb35a', 0.5, true);
        sound('boom', ev.x, ev.z);
      } else if (ev.e === 'bulwark' || ev.e === 'prism') {
        if (!visAt(ev.x, ev.z)) continue;
        flash(ev.x, 3, ev.z, ev.r * 2.1, fpal.shield, 0.8, true); flash(ev.x, 8, ev.z, ev.r * 0.6, '#ffffff', 0.3);
        emit(ev.x, 8, ev.z, 26, { color: fpal.shield, color2: fpal.trim, speed: ev.r * 1.1, life: 0.6, size: 8, flat: true, drag: 3 });
        for (const id of ev.ids || []) { const u = sim.byId.get(id); if (u) flash(u.x, 8, u.z, u.def.r * 3.5, fpal.shield, 0.5); }
        sound('shield', ev.x, ev.z);
      } else if (ev.e === 'jam') {
        if (!visAt(ev.x, ev.z)) continue;
        flash(ev.x, 4, ev.z, ev.r * 2.2, '#ff4d6a', 0.8, true);
        emit(ev.x, 8, ev.z, 36, { color: '#ff8a9c', color2: '#b78cff', speed: ev.r * 1.5, life: 0.7, size: 8, flat: true, drag: 3 });
        sound('ion', ev.x, ev.z);
      } else if (ev.e === 'scramble' || ev.e === 'bloom' || ev.e === 'swarm') {
        const u = sim.byId.get(ev.id); if (!u || !visAt(u.x, u.z)) continue;
        flash(u.x, 6, u.z, u.def.r * 4, fpal.trim, 0.6, true); flash(u.x, 10, u.z, u.def.r * 2.5, fpal.engine, 0.35);
        for (const id of ev.ids || []) { const f = sim.byId.get(id); if (f) flash(f.x, 8, f.z, 40, fpal.engine, 0.4); }
        sound(ev.e === 'bloom' ? 'mend' : 'barrage', u.x, u.z);
      } else if (ev.e === 'launch') {
        const f = sim.byId.get(ev.id); if (f && visAt(f.x, f.z)) flash(f.x, 8, f.z, 28, fpal.engine, 0.3);
      }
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
      const sz = (p.big ? 32 : 26) * (0.85 + 0.3 * Math.sin(t * 40 + i));
      s.scale.set(sz, sz, 1); s.position.set(p.x, 8, p.z);
      if (Math.random() < 0.8) emit(p.x, 8, p.z, 1, { color: pal.torp, color2: '#ffffff', speed: 5, life: 0.4, size: 10, drag: 2 });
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
  function marker(x, z, color) { flash(x, 2, z, 60, color, 0.5, true); flash(x, 2, z, 30, color, 0.3); }

  // ---------- post-processing: bloom, vignette, tone mapping ----------
  const post = (() => {
    const quadCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)); quad.frustumCulled = false;
    const qScene = new THREE.Scene(); qScene.add(quad);
    const vs = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';
    const rtOpts = { type: HDR, depthBuffer: false };
    const sceneRT = new THREE.WebGLRenderTarget(4, 4, { type: HDR, samples: 4 });
    const levels = [0, 1, 2].map(() => ({ a: new THREE.WebGLRenderTarget(4, 4, rtOpts), b: new THREE.WebGLRenderTarget(4, 4, rtOpts) }));
    const bright = new THREE.ShaderMaterial({
      uniforms: { tDiffuse: { value: null }, uTexel: { value: new THREE.Vector2() }, uThreshold: { value: 1.0 } }, vertexShader: vs, depthTest: false, depthWrite: false,
      fragmentShader: `uniform sampler2D tDiffuse; uniform vec2 uTexel; uniform float uThreshold; varying vec2 vUv;
        void main(){
          vec3 c = texture2D(tDiffuse, vUv + uTexel * vec2(-0.5, -0.5)).rgb + texture2D(tDiffuse, vUv + uTexel * vec2(0.5, -0.5)).rgb
                 + texture2D(tDiffuse, vUv + uTexel * vec2(-0.5, 0.5)).rgb + texture2D(tDiffuse, vUv + uTexel * vec2(0.5, 0.5)).rgb;
          c *= 0.25;
          float l = max(c.r, max(c.g, c.b));
          float k = smoothstep(uThreshold, uThreshold + 0.9, l);
          gl_FragColor = vec4(min(c * k, vec3(24.0)), 1.0);
        }`
    });
    const blur = new THREE.ShaderMaterial({
      uniforms: { tDiffuse: { value: null }, uDir: { value: new THREE.Vector2() } }, vertexShader: vs, depthTest: false, depthWrite: false,
      fragmentShader: `uniform sampler2D tDiffuse; uniform vec2 uDir; varying vec2 vUv;
        void main(){
          vec3 c = texture2D(tDiffuse, vUv).rgb * 0.2270270270;
          c += texture2D(tDiffuse, vUv + uDir * 1.3846153846).rgb * 0.3162162162;
          c += texture2D(tDiffuse, vUv - uDir * 1.3846153846).rgb * 0.3162162162;
          c += texture2D(tDiffuse, vUv + uDir * 3.2307692308).rgb * 0.0702702703;
          c += texture2D(tDiffuse, vUv - uDir * 3.2307692308).rgb * 0.0702702703;
          gl_FragColor = vec4(c, 1.0);
        }`
    });
    const comp = new THREE.ShaderMaterial({
      uniforms: { tScene: { value: sceneRT.texture }, tB0: { value: levels[0].b.texture }, tB1: { value: levels[1].b.texture }, tB2: { value: levels[2].b.texture }, uStrength: { value: 0.85 } },
      vertexShader: vs, depthTest: false, depthWrite: false,
      fragmentShader: `uniform sampler2D tScene; uniform sampler2D tB0; uniform sampler2D tB1; uniform sampler2D tB2; uniform float uStrength; varying vec2 vUv;
        void main(){
          vec3 c = texture2D(tScene, vUv).rgb;
          vec3 b = texture2D(tB0, vUv).rgb * 0.6 + texture2D(tB1, vUv).rgb * 0.8 + texture2D(tB2, vUv).rgb * 1.0;
          c += b * uStrength;
          vec2 d = vUv - 0.5;
          c *= 1.0 - dot(d, d) * 0.6;
          gl_FragColor = vec4(c, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`
    });
    let W = 4, H = 4;
    function setSize(w, h) {
      W = Math.max(4, w); H = Math.max(4, h);
      sceneRT.setSize(W, H);
      levels.forEach((l, i) => { const k = 2 ** (i + 1), lw = Math.max(2, Math.round(W / k)), lh = Math.max(2, Math.round(H / k)); l.a.setSize(lw, lh); l.b.setSize(lw, lh); l.w = lw; l.h = lh; });
    }
    function pass(mat, target) { quad.material = mat; renderer.setRenderTarget(target); renderer.render(qScene, quadCam); }
    function render() {
      renderer.setRenderTarget(sceneRT); renderer.render(scene, camera);
      bright.uniforms.tDiffuse.value = sceneRT.texture; bright.uniforms.uTexel.value.set(1 / W, 1 / H);
      pass(bright, levels[0].b);
      levels.forEach((l, i) => {
        const src = i === 0 ? levels[0].b : levels[i - 1].b;
        const sw = i === 0 ? l.w : levels[i - 1].w;
        blur.uniforms.tDiffuse.value = src.texture; blur.uniforms.uDir.value.set(1 / sw, 0); pass(blur, l.a);
        blur.uniforms.tDiffuse.value = l.a.texture; blur.uniforms.uDir.value.set(0, 1 / l.h); pass(blur, l.b);
      });
      pass(comp, null);
    }
    function dispose() { sceneRT.dispose(); levels.forEach(l => { l.a.dispose(); l.b.dispose(); }); bright.dispose(); blur.dispose(); comp.dispose(); }
    return { setSize, render, dispose };
  })();
  let postOK = true, postChecked = false;

  // ---------- camera & picking ----------
  const ray = new THREE.Raycaster(), ndc = new THREE.Vector2(), ground = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), hit = new THREE.Vector3();
  function updateCamera(dt) {
    cam.x = Math.max(-HW, Math.min(HW, cam.x)); cam.z = Math.max(-HH + 200, Math.min(HH + 300, cam.z));
    cam.h = Math.max(cam.minH, Math.min(cam.maxH, cam.h));
    curH += (cam.h - curH) * Math.min(1, dt * 10);
    // tilt a little more when zoomed in, for a closer, more cinematic angle
    const z01 = (curH - cam.minH) / (cam.maxH - cam.minH), back = 0.82 - 0.24 * z01;
    // yaw turns the view around the point the camera looks at (two-finger twist on touch screens)
    if (!Number.isFinite(cam.yaw)) cam.yaw = 0;
    cam.yaw = Math.atan2(Math.sin(cam.yaw), Math.cos(cam.yaw));
    camera.position.set(cam.x + Math.sin(cam.yaw) * curH * back, curH, cam.z + Math.cos(cam.yaw) * curH * back);
    camera.lookAt(cam.x, 0, cam.z);
    camera.updateMatrixWorld();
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
    setRatio();
    const w = canvas.clientWidth, h = canvas.clientHeight;
    renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix();
    const pr = renderer.getPixelRatio();
    post.setSize(Math.round(w * pr), Math.round(h * pr));
    sparks.mat.uniforms.scale.value = h * 1.6; smoke.mat.uniforms.scale.value = h * 1.6;
  }
  function setQuality(q) {
    if (q === quality) return;
    quality = q === 'low' ? 'low' : 'high';
    resize();
  }

  const selection = new Set();
  let time = 0, perf = { t: 0, n: 0, acc: 0, done: false };
  function frame(dt) {
    time += dt;
    updateCamera(dt);
    for (const [i, l] of veilLayers.entries()) l.rotation.z += dt * 0.03 * (i % 2 ? -1 : 1);
    veilRing.material.opacity = 0.18 + 0.1 * Math.sin(time * 1.5);
    veilBolt -= dt;
    if (veilBolt <= 0 && sim.sides[me].explored[cellOf(VEIL.x, VEIL.z)]) {
      veilBolt = 0.4 + Math.random() * 1.4;
      const a = Math.random() * Math.PI * 2, d = Math.random() * VEIL.r * 0.85;
      const x = VEIL.x + Math.cos(a) * d, z = VEIL.z + Math.sin(a) * d;
      flash(x, 10 + Math.random() * 20, z, 60 + Math.random() * 90, Math.random() < 0.5 ? '#c9a6ff' : '#7ad8ff', 0.25 + Math.random() * 0.2);
    }
    for (const [m, s] of dustLayers) m.rotation.z += dt * 0.012 * s;
    for (const f of fieldGroups) f.g.rotation.y += dt * f.spin;
    for (const [w, s] of farWorlds) w.rotation.y += dt * s * 0.4;
    for (const pv2 of planetViews) { pv2.mesh.rotation.y += dt * 0.02; }
    for (const m of sim.moons) {
      const mv = moonViews.get(m.id);
      const cell = cellOf(m.x, m.z);
      mv.g.visible = sim.sides[me].explored[cell] === 1;
      updateMoonCrystals(mv, m);
      mv.ring.visible = selection.has(m.id);
      mv.sphere.rotation.y += dt * 0.01;
    }
    for (const b of boomLights) { if (b.t > 0) { b.t -= dt; b.l.intensity = b.peak * Math.max(0, b.t / b.max) ** 2; } else b.l.intensity = 0; }
    for (let i = timers.length - 1; i >= 0; i--) { timers[i].t -= dt; if (timers[i].t <= 0) { const fn = timers[i].fn; timers.splice(i, 1); fn(); } }
    syncEntities(dt, time);
    drawProjectiles(time);
    sparks.step(dt); smoke.step(dt); stepFlashes(dt); stepBeams(dt); stepDebris(dt);
    fogMat.uniforms.uTime.value = time;
    updateFogTex(Math.max(dt, 0.016));
    if (quality === 'high' && postOK) {
      post.render();
      if (!postChecked) { postChecked = true; if (shaderFailed) { postOK = false; shaderFailed = false; } }
    } else { renderer.setRenderTarget(null); renderer.render(scene, camera); }
    // if the first seconds run slowly, drop to the lighter look and say so
    if (!perf.done && quality === 'high') {
      perf.t += dt;
      if (perf.t > 2) { perf.acc += dt; perf.n++; }
      if (perf.t > 7) { perf.done = true; if (perf.acc / perf.n > 1 / 26 && api.onSlow) api.onSlow(); }
    }
  }
  function dispose() { post.dispose(); if (skyRT) skyRT.dispose(); renderer.dispose(); }

  const api = { renderer, scene, camera, cam, frame, consume, resize, screenToGround, worldToScreen, groundCorners, setGhost, marker, selection, views, emit, flash, alpha: 1, setQuality, dispose, onSlow: null, get quality() { return quality; } };
  return api;
}
