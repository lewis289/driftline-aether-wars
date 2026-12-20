// Procedural assets: textures, ship and station meshes. Everything is generated in code.
import * as THREE from '../vendor/three.module.min.js';

// ---------- noise + canvas textures ----------
function mulberry(seed) { return () => { seed |= 0; seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
function makeNoise(seed) {
  const rnd = mulberry(seed), N = 256, perm = new Uint8Array(512), val = new Float32Array(256);
  for (let i = 0; i < 256; i++) { perm[i] = i; val[i] = rnd(); }
  for (let i = 255; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [perm[i], perm[j]] = [perm[j], perm[i]]; }
  for (let i = 0; i < 256; i++) perm[i + 256] = perm[i];
  const sm = t => t * t * (3 - 2 * t);
  const n2 = (x, y) => {
    const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi;
    const a = val[perm[(xi & 255) + perm[yi & 255]]], b = val[perm[((xi + 1) & 255) + perm[yi & 255]]];
    const c = val[perm[(xi & 255) + perm[(yi + 1) & 255]]], d = val[perm[((xi + 1) & 255) + perm[(yi + 1) & 255]]];
    const u = sm(xf), v = sm(yf);
    return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
  };
  return (x, y, oct = 5) => { let s = 0, amp = 0.5, f = 1, n = 0; for (let i = 0; i < oct; i++) { s += n2(x * f, y * f) * amp; n += amp; amp *= 0.5; f *= 2.03; } return s / n; };
}

function canvasTex(w, h, fn, srgb = true) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const ctx = c.getContext('2d'); fn(ctx, w, h);
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

export function glowTexture() {
  return canvasTex(128, 128, (g, w, h) => {
    const gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.18, 'rgba(255,255,255,0.85)');
    gr.addColorStop(0.45, 'rgba(255,255,255,0.25)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr; g.fillRect(0, 0, w, h);
  }, false);
}

export function ringTexture() {
  return canvasTex(128, 128, (g) => {
    const gr = g.createRadialGradient(64, 64, 30, 64, 64, 64);
    gr.addColorStop(0, 'rgba(255,255,255,0)'); gr.addColorStop(0.75, 'rgba(255,255,255,0.9)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
  }, false);
}

export function cloudTexture(seed, c1, c2, size = 512) {
  const noise = makeNoise(seed);
  return canvasTex(size, size, (g, w, h) => {
    const img = g.createImageData(w, h), d = img.data;
    const A = new THREE.Color(c1), B = new THREE.Color(c2);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const nx = x / w - 0.5, ny = y / h - 0.5, r = Math.sqrt(nx * nx + ny * ny) * 2;
      const n = noise(x / 70, y / 70, 6), m = noise(x / 30 + 9, y / 30 + 3, 4);
      const fall = Math.max(0, 1 - r) ** 1.6;
      const a = Math.max(0, (n - 0.35) * 2.2) * fall;
      const k = m;
      const i = (y * w + x) * 4;
      d[i] = (A.r * (1 - k) + B.r * k) * 255; d[i + 1] = (A.g * (1 - k) + B.g * k) * 255; d[i + 2] = (A.b * (1 - k) + B.b * k) * 255;
      d[i + 3] = Math.min(255, a * 255);
    }
    g.putImageData(img, 0, 0);
  });
}

export function moonTexture(seed, tint) {
  const noise = makeNoise(Math.floor(seed * 1e6));
  const rnd = mulberry(Math.floor(seed * 1e6) + 7);
  return canvasTex(512, 256, (g, w, h) => {
    const img = g.createImageData(w, h), d = img.data;
    const T = new THREE.Color(tint);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const n = noise(x / 40, y / 40, 6), f = noise(x / 8, y / 8, 3);
      const v = 0.35 + n * 0.5 + f * 0.15;
      const i = (y * w + x) * 4;
      d[i] = Math.min(255, v * 255 * T.r); d[i + 1] = Math.min(255, v * 255 * T.g); d[i + 2] = Math.min(255, v * 255 * T.b); d[i + 3] = 255;
    }
    g.putImageData(img, 0, 0);
    for (let k = 0; k < 70; k++) { // craters
      const x = rnd() * w, y = h * 0.1 + rnd() * h * 0.8, r = 2 + rnd() ** 3 * 22;
      const gr = g.createRadialGradient(x - r * 0.2, y - r * 0.2, 0, x, y, r);
      gr.addColorStop(0, 'rgba(0,0,0,0.35)'); gr.addColorStop(0.8, 'rgba(0,0,0,0.15)'); gr.addColorStop(0.92, 'rgba(255,255,255,0.18)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = gr; g.beginPath(); g.ellipse(x, y, r, r, 0, 0, Math.PI * 2); g.fill();
    }
  });
}

export function planetTexture(seed) {
  const noise = makeNoise(seed);
  return canvasTex(1024, 512, (g, w, h) => {
    const img = g.createImageData(w, h), d = img.data;
    const cols = [new THREE.Color('#2c1d4a'), new THREE.Color('#7a3d6b'), new THREE.Color('#d9825b'), new THREE.Color('#f3c98b'), new THREE.Color('#4a2f6e')];
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const warp = noise(x / 120, y / 60, 5) * 3;
      let b = (y / h) * 6 + warp + noise(x / 400, y / 25, 3) * 1.5;
      b = ((b % cols.length) + cols.length) % cols.length;
      const i0 = Math.floor(b), t = b - i0, A = cols[i0], B = cols[(i0 + 1) % cols.length];
      const i = (y * w + x) * 4;
      d[i] = (A.r + (B.r - A.r) * t) * 255; d[i + 1] = (A.g + (B.g - A.g) * t) * 255; d[i + 2] = (A.b + (B.b - A.b) * t) * 255; d[i + 3] = 255;
    }
    g.putImageData(img, 0, 0);
  });
}

export function skyTexture() {
  const noise = makeNoise(42), n2 = makeNoise(77);
  return canvasTex(1024, 1024, (g, w, h) => {
    const img = g.createImageData(w, h), d = img.data;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const a = noise(x / 160, y / 160, 6), b = n2(x / 90 + 5, y / 90, 5);
      const neb = Math.max(0, a - 0.42) * 3.2, neb2 = Math.max(0, b - 0.5) * 3;
      const i = (y * w + x) * 4;
      d[i] = 6 + neb * 70 + neb2 * 20; d[i + 1] = 8 + neb * 30 + neb2 * 60; d[i + 2] = 18 + neb * 90 + neb2 * 80; d[i + 3] = 255;
    }
    g.putImageData(img, 0, 0);
    for (let k = 0; k < 2600; k++) {
      const x = Math.random() * w, y = Math.random() * h, s = Math.random() ** 4 * 1.8 + 0.3;
      g.fillStyle = `rgba(${200 + Math.random() * 55},${200 + Math.random() * 55},255,${0.3 + Math.random() * 0.7})`;
      g.fillRect(x, y, s, s);
    }
  });
}

// procedural planet surfaces: returns { map, emissiveMap? }
const planetCache = new Map();
export function planetTextures(look, seed = 7, w = 512) {
  const key = look + seed + w;
  if (planetCache.has(key)) return planetCache.get(key);
  const h = w / 2, noise = makeNoise(seed), n2 = makeNoise(seed + 101);
  const ramp = (stops, t) => { // stops: [[t, '#hex'], ...]
    t = Math.max(0, Math.min(1, t));
    for (let i = 1; i < stops.length; i++) if (t <= stops[i][0]) {
      const [t0, c0] = stops[i - 1], [t1, c1] = stops[i], k = (t - t0) / (t1 - t0 || 1);
      const A = new THREE.Color(c0), B = new THREE.Color(c1);
      return [A.r + (B.r - A.r) * k, A.g + (B.g - A.g) * k, A.b + (B.b - A.b) * k];
    }
    const c = new THREE.Color(stops[stops.length - 1][1]); return [c.r, c.g, c.b];
  };
  let glow = null;
  const map = canvasTex(w, h, (g) => {
    const img = g.createImageData(w, h), d = img.data;
    const gimg = look === 'lava' ? g.createImageData(w, h) : null;
    const sx = w / 512;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4, lat = Math.abs(y / h - 0.5) * 2;
      let c;
      if (look === 'gas') {
        const warp = noise(x / (120 * sx), y / (60 * sx), 5) * 3;
        const b = (y / h) * 7 + warp + noise(x / (400 * sx), y / (25 * sx), 3) * 1.5;
        c = ramp([[0, '#2c1d4a'], [0.25, '#7a3d6b'], [0.5, '#d9825b'], [0.7, '#f3c98b'], [0.85, '#a6587a'], [1, '#2c1d4a']], (b % 1 + 1) % 1);
      } else if (look === 'ocean') {
        const n = noise(x / (60 * sx), y / (60 * sx), 6), cl = n2(x / (35 * sx), y / (22 * sx), 5);
        c = n > 0.53 ? ramp([[0, '#3d6b3a'], [0.5, '#8a8f55'], [1, '#c9b48a']], (n - 0.53) * 5) : ramp([[0, '#06183a'], [1, '#1d5fa0']], n / 0.53);
        if (lat > 0.82) c = ramp([[0, '#c9dcef'], [1, '#ffffff']], (lat - 0.82) * 5);
        const cloud = Math.max(0, (cl - 0.52) * 3.2);
        c = c.map(v => v + (1 - v) * Math.min(0.85, cloud));
      } else if (look === 'ice') {
        const n = noise(x / (70 * sx), y / (45 * sx), 6), cr = Math.abs(n2(x / (18 * sx), y / (18 * sx), 4) - 0.5);
        c = ramp([[0, '#5d86a8'], [0.45, '#a9d4ea'], [1, '#f2fbff']], n * 1.2);
        if (cr < 0.025) c = c.map(v => v * 0.6);
      } else { // lava
        const n = noise(x / (55 * sx), y / (55 * sx), 6), cr = Math.abs(n2(x / (24 * sx), y / (24 * sx), 5) - 0.5);
        c = ramp([[0, '#1a1210'], [0.6, '#3b2a24'], [1, '#6a4a3a']], n);
        const hot = cr < 0.04 ? 1 - cr / 0.04 : 0;
        const gi = i; gimg.data[gi] = 255 * hot; gimg.data[gi + 1] = 110 * hot * hot; gimg.data[gi + 2] = 20 * hot; gimg.data[gi + 3] = 255;
      }
      d[i] = c[0] * 255; d[i + 1] = c[1] * 255; d[i + 2] = c[2] * 255; d[i + 3] = 255;
    }
    g.putImageData(img, 0, 0);
    if (gimg) glow = canvasTex(w, h, (g2) => g2.putImageData(gimg, 0, 0));
  });
  const out = { map, emissiveMap: glow };
  planetCache.set(key, out);
  return out;
}

// banded, semi-transparent planetary ring (u runs from inner to outer edge)
export function planetRingTexture(seed = 3, tint = '#d9c7a8') {
  const rnd = mulberry(seed), T = new THREE.Color(tint);
  return canvasTex(512, 8, (g, w, h) => {
    for (let x = 0; x < w; x++) {
      const t = x / w, band = 0.5 + 0.5 * Math.sin(t * 60 + rnd() * 0.6) * Math.sin(t * 17);
      const edge = Math.min(1, t * 8, (1 - t) * 6);
      const a = Math.max(0, band * 0.8 * edge * (t > 0.55 && t < 0.6 ? 0.15 : 1));
      g.fillStyle = `rgba(${T.r * 255 * (0.7 + band * 0.3)},${T.g * 255 * (0.7 + band * 0.3)},${T.b * 255},${a})`;
      g.fillRect(x, 0, 1, h);
    }
  });
}

// soft, lumpy puff for smoke
export function smokeTexture() {
  const noise = makeNoise(5);
  return canvasTex(128, 128, (g, w, h) => {
    const img = g.createImageData(w, h), d = img.data;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const nx = x / w - 0.5, ny = y / h - 0.5, r = Math.sqrt(nx * nx + ny * ny) * 2;
      const a = Math.max(0, 1 - r) ** 1.5 * (0.55 + 0.6 * noise(x / 14, y / 14, 4));
      const i = (y * w + x) * 4; d[i] = d[i + 1] = d[i + 2] = 255; d[i + 3] = Math.min(255, a * 255);
    }
    g.putImageData(img, 0, 0);
  }, false);
}

// lumpy rock: a jittered icosphere, shared by every asteroid
export function rockGeometry(seed = 9) {
  const rnd = mulberry(seed);
  const g = new THREE.IcosahedronGeometry(1, 1), p = g.attributes.position, v = new THREE.Vector3();
  const seen = new Map();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    const k = v.x.toFixed(3) + v.y.toFixed(3) + v.z.toFixed(3);
    if (!seen.has(k)) seen.set(k, 0.72 + rnd() * 0.5);
    v.multiplyScalar(seen.get(k)); p.setXYZ(i, v.x, v.y, v.z);
  }
  g.computeVertexNormals();
  return g;
}

// the distant sky: nebulae, a galactic band and stars, drawn once into a cube map
export function skyMaterial() {
  return new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false,
    vertexShader: 'varying vec3 vDir; void main(){ vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `varying vec3 vDir;
      float hash(vec3 p){ p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
      float vnoise(vec3 x){ vec3 i = floor(x); vec3 f = fract(x); f = f * f * (3.0 - 2.0 * f);
        return mix(mix(mix(hash(i), hash(i + vec3(1.0, 0.0, 0.0)), f.x), mix(hash(i + vec3(0.0, 1.0, 0.0)), hash(i + vec3(1.0, 1.0, 0.0)), f.x), f.y),
                   mix(mix(hash(i + vec3(0.0, 0.0, 1.0)), hash(i + vec3(1.0, 0.0, 1.0)), f.x), mix(hash(i + vec3(0.0, 1.0, 1.0)), hash(i + vec3(1.0, 1.0, 1.0)), f.x), f.y), f.z); }
      float fbm(vec3 p){ float s = 0.0; float a = 0.5; for (int i = 0; i < 6; i++) { s += a * vnoise(p); p = p * 2.03 + vec3(1.7, 9.2, 3.1); a *= 0.5; } return s; }
      float stars(vec3 d, float scale, float thresh, float size){
        vec3 sp = d * scale; vec3 id = floor(sp); vec3 f = fract(sp) - 0.5;
        float h = hash(id + 0.37);
        if (h < thresh) return 0.0;
        vec3 off = vec3(hash(id + 1.3), hash(id + 2.7), hash(id + 4.1)) - 0.5;
        float dd = length(f - off * 0.5);
        return (1.0 - smoothstep(0.0, size, dd)) * (0.4 + 0.6 * (h - thresh) / (1.0 - thresh));
      }
      void main(){
        vec3 d = normalize(vDir);
        float band = exp(-pow(dot(d, normalize(vec3(1.0, 0.12, 0.25))) * 2.2, 2.0));
        float n1 = fbm(d * 2.1 + vec3(3.0));
        float n2 = fbm(d * 4.3 + vec3(5.0) + n1 * 1.6);
        float n3 = fbm(d * 9.0 + vec3(11.0));
        vec3 c = vec3(0.003, 0.004, 0.012);
        float neb = smoothstep(0.40, 0.82, n2) * (0.35 + 0.9 * band);
        vec3 cA = vec3(0.30, 0.07, 0.50), cB = vec3(0.03, 0.28, 0.55), cC = vec3(0.85, 0.28, 0.18);
        c += mix(cA, cB, smoothstep(0.35, 0.65, n1)) * neb * 0.55;
        c += cC * smoothstep(0.55, 0.9, n2 * (0.6 + n1)) * 0.35 * band;
        c += vec3(0.25, 0.22, 0.30) * band * 0.05 * (0.5 + n3);
        c *= 1.0 - 0.65 * smoothstep(0.48, 0.70, n3) * band;
        float s = stars(d, 110.0, 0.93, 0.28) * 1.2 + stars(d, 55.0, 0.975, 0.22) * 3.5 + stars(d, 240.0, 0.9, 0.35) * 0.45 * (0.4 + band);
        vec3 sc = mix(vec3(0.7, 0.8, 1.0), vec3(1.0, 0.85, 0.7), hash(floor(d * 110.0)));
        c += sc * s;
        gl_FragColor = vec4(c, 1.0);
      }`
  });
}

// ---------- faction palettes ----------
export const PALETTE = {
  solari: { hull: '#c9d2de', dark: '#59677a', trim: '#3fe0c8', engine: '#ffcf5a', beam: '#7ff7e6', torp: '#ffd36b', shield: '#5fe8ff' },
  vashkar: { hull: '#4a3a46', dark: '#231a22', trim: '#ff4d6a', engine: '#c08bff', beam: '#ff5d7a', torp: '#d59bff', shield: '#ff7a9a' },
  choir: { hull: '#e6e2f4', dark: '#1f4a3e', trim: '#7dff9e', engine: '#ff9be6', beam: '#b8ffc9', torp: '#ffb0ef', shield: '#a6ffd0' }
};

const matCache = new Map();
export function mats(faction) {
  if (matCache.has(faction)) return matCache.get(faction);
  const p = PALETTE[faction];
  if (faction === 'choir') {
    // pearly living crystal: iridescent, clear-coated, faceted
    const m = {
      hull: new THREE.MeshPhysicalMaterial({ color: p.hull, metalness: 0.1, roughness: 0.15, flatShading: true, clearcoat: 1, clearcoatRoughness: 0.1, iridescence: 1, iridescenceIOR: 1.6, iridescenceThicknessRange: [200, 900], sheen: 0.6, sheenColor: new THREE.Color('#9effc4') }),
      dark: new THREE.MeshStandardMaterial({ color: p.dark, emissive: '#0c3a2a', emissiveIntensity: 0.6, metalness: 0.3, roughness: 0.35, flatShading: true }),
      trim: new THREE.MeshStandardMaterial({ color: p.trim, emissive: p.trim, emissiveIntensity: 1.8, metalness: 0.1, roughness: 0.2, flatShading: true }),
      engine: new THREE.MeshBasicMaterial({ color: p.engine }),
      glass: new THREE.MeshStandardMaterial({ color: '#2a0f2c', emissive: p.engine, emissiveIntensity: 0.9, metalness: 0.5, roughness: 0.1, flatShading: true })
    };
    matCache.set(faction, m);
    return m;
  }
  const m = {
    hull: new THREE.MeshStandardMaterial({ color: p.hull, metalness: faction === 'solari' ? 0.55 : 0.7, roughness: faction === 'solari' ? 0.32 : 0.45, flatShading: faction === 'vashkar' }),
    dark: new THREE.MeshStandardMaterial({ color: p.dark, metalness: 0.6, roughness: 0.5, flatShading: true }),
    trim: new THREE.MeshStandardMaterial({ color: p.trim, emissive: p.trim, emissiveIntensity: 1.6, metalness: 0.2, roughness: 0.4 }),
    engine: new THREE.MeshBasicMaterial({ color: p.engine }),
    glass: new THREE.MeshStandardMaterial({ color: faction === 'solari' ? '#16303f' : '#2b0b16', emissive: p.trim, emissiveIntensity: 0.35, metalness: 0.9, roughness: 0.1 })
  };
  matCache.set(faction, m);
  return m;
}

// ---------- ship geometry ----------
function symShape(pts, s) {
  // pts: half outline from nose (x>0, y=0) clockwise to tail (y=0); mirrored across x-axis
  const sh = new THREE.Shape();
  sh.moveTo(pts[0][0] * s, 0);
  for (let i = 1; i < pts.length; i++) sh.lineTo(pts[i][0] * s, pts[i][1] * s);
  for (let i = pts.length - 2; i >= 1; i--) sh.lineTo(pts[i][0] * s, -pts[i][1] * s);
  sh.closePath();
  return sh;
}
function extrude(shape, depth, bevel, y = 0) {
  const g = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel * 0.8, bevelSegments: 2, curveSegments: 6 });
  g.rotateX(Math.PI / 2); // shape y -> world z, extrusion -> -y
  g.translate(0, depth / 2 + y, 0);
  return g;
}

export const SHIP_OUTLINES = {
  solari: {
    constructor: [[0.9, 0], [0.75, 0.35], [0.2, 0.55], [-0.6, 0.55], [-0.85, 0.3], [-0.95, 0]],
    harvester: [[1.0, 0], [0.95, 0.18], [0.55, 0.22], [0.45, 0.6], [-0.4, 0.62], [-0.9, 0.35], [-0.95, 0]],
    lancer: [[1.25, 0], [0.4, 0.16], [-0.35, 0.62], [-0.65, 0.62], [-0.5, 0.18], [-0.8, 0.12], [-0.8, 0]],
    warden: [[1.2, 0], [0.55, 0.22], [0.05, 0.3], [-0.45, 0.78], [-0.75, 0.74], [-0.6, 0.25], [-0.9, 0.2], [-0.9, 0]],
    basilisk: [[1.25, 0], [0.8, 0.18], [0.3, 0.26], [0.05, 0.62], [-0.55, 0.7], [-0.7, 0.3], [-0.95, 0.28], [-0.95, 0]],
    scout: [[1.35, 0], [0.3, 0.12], [-0.3, 0.45], [-0.55, 0.45], [-0.4, 0.1], [-0.7, 0.08], [-0.7, 0]],
    support: [[1.0, 0], [0.7, 0.25], [0.2, 0.35], [0.0, 0.7], [-0.4, 0.75], [-0.55, 0.35], [-0.85, 0.3], [-0.85, 0]],
    artillery: [[1.45, 0], [0.6, 0.08], [0.4, 0.25], [-0.2, 0.32], [-0.4, 0.6], [-0.75, 0.6], [-0.7, 0.25], [-0.95, 0.2], [-0.95, 0]],
    carrier: [[1.1, 0], [0.95, 0.4], [0.5, 0.5], [-0.1, 0.5], [-0.3, 0.75], [-0.8, 0.75], [-0.85, 0.4], [-1.0, 0.35], [-1.0, 0]],
    fighter: [[1.0, 0], [0.0, 0.25], [-0.6, 0.7], [-0.8, 0.6], [-0.6, 0]]
  },
  vashkar: {
    constructor: [[0.85, 0], [0.55, 0.15], [0.85, 0.5], [0.2, 0.45], [-0.5, 0.6], [-0.9, 0.2], [-0.75, 0]],
    harvester: [[1.05, 0], [0.55, 0.12], [1.0, 0.42], [0.3, 0.5], [-0.3, 0.7], [-0.85, 0.4], [-0.95, 0]],
    lancer: [[1.15, 0], [0.25, 0.14], [0.55, 0.45], [-0.15, 0.32], [-0.6, 0.72], [-0.8, 0.6], [-0.45, 0.15], [-0.9, 0.08], [-0.9, 0]],
    warden: [[1.2, 0], [0.4, 0.2], [0.7, 0.55], [0.0, 0.45], [-0.3, 0.85], [-0.8, 0.7], [-0.55, 0.22], [-0.95, 0.15], [-0.95, 0]],
    basilisk: [[1.3, 0], [0.7, 0.14], [0.95, 0.5], [0.35, 0.42], [0.1, 0.8], [-0.5, 0.95], [-0.75, 0.45], [-1.0, 0.3], [-1.0, 0]],
    scout: [[1.2, 0], [0.3, 0.1], [0.6, 0.35], [-0.2, 0.25], [-0.5, 0.55], [-0.7, 0.4], [-0.5, 0.1], [-0.8, 0]],
    support: [[1.0, 0], [0.4, 0.2], [0.75, 0.6], [0.1, 0.5], [-0.3, 0.75], [-0.75, 0.5], [-0.6, 0.2], [-0.9, 0]],
    artillery: [[1.5, 0], [0.5, 0.1], [0.6, 0.3], [0.1, 0.3], [-0.1, 0.7], [-0.6, 0.55], [-0.5, 0.2], [-0.95, 0.15], [-0.95, 0]],
    carrier: [[1.15, 0], [0.6, 0.2], [1.0, 0.55], [0.3, 0.6], [0.1, 0.95], [-0.5, 0.85], [-0.4, 0.45], [-0.85, 0.5], [-1.05, 0.2], [-1.05, 0]],
    fighter: [[1.0, 0], [0.2, 0.15], [0.5, 0.6], [-0.4, 0.35], [-0.7, 0]]
  },
  choir: {
    constructor: [[0.8, 0], [0.3, 0.42], [-0.2, 0.3], [-0.55, 0.55], [-0.85, 0]],
    harvester: [[0.95, 0], [0.6, 0.3], [0.75, 0.62], [0.05, 0.45], [-0.6, 0.6], [-0.95, 0]],
    lancer: [[1.3, 0], [0.1, 0.22], [-0.2, 0.7], [-0.5, 0.25], [-0.85, 0]],
    warden: [[1.25, 0], [0.45, 0.3], [0.2, 0.85], [-0.2, 0.4], [-0.55, 0.7], [-0.75, 0.2], [-1.0, 0]],
    basilisk: [[1.35, 0], [0.65, 0.3], [0.5, 0.95], [0.05, 0.5], [-0.3, 1.0], [-0.6, 0.45], [-0.85, 0.6], [-1.05, 0]],
    scout: [[1.3, 0], [0.2, 0.18], [-0.3, 0.5], [-0.45, 0.15], [-0.8, 0]],
    support: [[1.0, 0], [0.5, 0.45], [0.0, 0.3], [-0.3, 0.75], [-0.7, 0.3], [-0.9, 0]],
    artillery: [[1.55, 0], [0.6, 0.15], [0.3, 0.55], [-0.1, 0.25], [-0.5, 0.6], [-0.95, 0]],
    carrier: [[1.2, 0], [0.7, 0.45], [0.6, 1.0], [0.1, 0.6], [-0.25, 1.05], [-0.55, 0.5], [-0.8, 0.8], [-1.05, 0]],
    fighter: [[1.0, 0], [0.0, 0.45], [-0.4, 0.2], [-0.8, 0]]
  }
};

// a tall faceted crystal (octahedron stretched along y)
function crystal(r, h, mat, sides = 4) {
  const geo = new THREE.OctahedronGeometry(r, 0);
  if (sides !== 4) { geo.dispose(); return new THREE.Mesh(new THREE.ConeGeometry(r, h, sides), mat); }
  geo.scale(1, h / (2 * r), 1);
  return new THREE.Mesh(geo, mat);
}

function makeChoirShip(type, r) {
  const M = mats('choir'), g = new THREE.Group();
  const s = r * 1.15, out = SHIP_OUTLINES.choir[type];
  // keel: a thin faceted plate with a raised crystal ridge
  g.add(new THREE.Mesh(extrude(symShape(out, s), r * 0.14, r * 0.05, -r * 0.07), M.hull));
  const ridge = crystal(r * 0.2, r * 0.5, M.hull); ridge.rotation.z = -Math.PI / 2; ridge.scale.set(1, s * 1.9 / (r * 0.5), 1); ridge.position.y = r * 0.12; g.add(ridge);
  // glowing veins
  const vein = new THREE.Mesh(extrude(symShape(out.map(([x, y]) => [x * 0.9, y * 0.55]), s), r * 0.04, 0, r * 0.08), M.trim); g.add(vein);
  // heart gem
  const heart = crystal(r * 0.17, r * 0.42, M.glass); heart.position.set(s * 0.05, r * 0.32, 0); g.add(heart);
  // shards fanning out of the wings
  const nSh = { constructor: 2, harvester: 2, lancer: 2, warden: 4, basilisk: 6, scout: 2, support: 4, artillery: 2, carrier: 6, fighter: 0 }[type];
  for (let i = 0; i < nSh; i++) {
    const side = i % 2 ? 1 : -1, k = Math.floor(i / 2);
    const sh = crystal(r * 0.09, r * (0.7 - k * 0.12), k === 0 ? M.trim : M.hull);
    sh.position.set(-s * (0.1 + k * 0.3), r * 0.05, side * r * (0.45 + k * 0.12));
    sh.rotation.set(side * 1.15, 0, 0.5 + k * 0.2); g.add(sh);
  }
  // no engines: a trailing song-light
  const tailX = Math.min(...out.map(p => p[0])) * s;
  const engines = [];
  const nEng = type === 'basilisk' || type === 'carrier' ? 2 : 1;
  for (let i = 0; i < nEng; i++) {
    const z = nEng === 1 ? 0 : (i - 0.5) * r * 0.5;
    const orb = new THREE.Mesh(new THREE.IcosahedronGeometry(r * 0.13, 0), M.engine); orb.position.set(tailX + r * 0.05, 0, z); g.add(orb);
    engines.push(new THREE.Vector3(tailX - r * 0.05, 0, z));
  }
  if (type === 'harvester') {
    const bowl = new THREE.Mesh(new THREE.SphereGeometry(r * 0.32, 8, 5, 0, Math.PI * 2, 0, Math.PI / 2), M.dark);
    bowl.rotation.z = -Math.PI / 2; bowl.position.set(s * 0.75, 0, 0); g.add(bowl);
  }
  if (type === 'constructor') {
    for (const z of [-1, 1]) { const f = crystal(r * 0.07, r * 0.6, M.trim); f.rotation.z = -Math.PI / 2; f.rotation.x = z * 0.35; f.position.set(s * 0.8, r * 0.15, z * r * 0.18); g.add(f); }
  }
  if (type === 'basilisk' || type === 'warden') {
    const crown = new THREE.Group(); crown.position.set(-s * 0.15, r * 0.3, 0); g.add(crown);
    const n = type === 'basilisk' ? 5 : 3;
    for (let i = 0; i < n; i++) { const c = crystal(r * 0.07, r * 0.55, M.trim); c.rotation.x = (i - (n - 1) / 2) * 0.35; c.position.y = r * 0.15; crown.add(c); }
  }
  if (type === 'scout') {
    // one tall listening spire
    const a = crystal(r * 0.08, r * 0.9, M.trim); a.position.set(-s * 0.05, r * 0.45, 0); g.add(a);
  }
  if (type === 'support') {
    // a halo of small singing crystals around the hull
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2, c = crystal(r * 0.06, r * 0.28, i % 2 ? M.trim : M.glass);
      c.position.set(Math.cos(a) * r * 0.85, r * 0.2, Math.sin(a) * r * 0.85); c.rotation.set(Math.sin(a) * 0.6, 0, -Math.cos(a) * 0.6); g.add(c);
    }
  }
  if (type === 'artillery') {
    // a long crystal lance along the keel
    const l = crystal(r * 0.12, s * 1.9, M.trim); l.rotation.z = -Math.PI / 2; l.position.set(s * 0.35, r * 0.18, 0); g.add(l);
    const b = crystal(r * 0.2, r * 0.5, M.glass); b.position.set(-s * 0.3, r * 0.25, 0); g.add(b);
  }
  if (type === 'carrier') {
    const crown = new THREE.Group(); crown.position.set(-s * 0.25, r * 0.25, 0); g.add(crown);
    for (let i = 0; i < 5; i++) { const c = crystal(r * 0.06, r * 0.5, M.trim); c.rotation.x = (i - 2) * 0.32; c.position.y = r * 0.12; crown.add(c); }
    // seed pods along both flanks, where the seedlings grow
    for (const z of [-1, 1]) for (let i = 0; i < 3; i++) {
      const pod = new THREE.Mesh(new THREE.IcosahedronGeometry(r * 0.09, 0), M.engine); pod.position.set(s * (0.35 - i * 0.3), r * 0.08, z * r * (0.55 + i * 0.08)); g.add(pod);
    }
  }
  return { group: g, engines };
}

function makeChoirStation(type, r) {
  const M = mats('choir'), g = new THREE.Group(), spin = [];
  const put = (mesh, x = 0, y = 0, z = 0, parent = g) => { mesh.position.set(x, y, z); parent.add(mesh); return mesh; };
  const cluster = (n, rad, h, mat, parent, tilt = 0.45, y = 0, phase = 0) => {
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + phase, hh = h * (0.75 + ((i * 37) % 10) / 30);
      const c = put(crystal(r * 0.07 + hh * 0.08, hh, mat), Math.cos(a) * rad, y + hh * 0.35, Math.sin(a) * rad, parent);
      c.rotation.set(Math.sin(a) * tilt, 0, -Math.cos(a) * tilt);
    }
  };
  if (type === 'starbase') {
    put(crystal(r * 0.26, r * 1.5, M.hull), 0, r * 0.35);
    put(crystal(r * 0.14, r * 0.5, M.glass), 0, r * 0.3);
    put(new THREE.Mesh(new THREE.IcosahedronGeometry(r * 0.36, 0), M.dark), 0, -r * 0.15);
    cluster(7, r * 0.35, r * 0.7, M.hull, g, 0.55, -r * 0.1);
    const petals = new THREE.Group(); g.add(petals); spin.push([petals, 0.12]);
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      const p = put(crystal(r * 0.1, r * 0.75, i % 2 ? M.trim : M.hull), Math.cos(a) * r * 0.85, 0, Math.sin(a) * r * 0.85, petals);
      p.rotation.set(Math.sin(a) * 1.2, 0, -Math.cos(a) * 1.2);
    }
    const motes = new THREE.Group(); motes.position.y = r * 0.5; g.add(motes); spin.push([motes, -0.5]);
    for (let i = 0; i < 5; i++) { const a = (i / 5) * Math.PI * 2; put(new THREE.Mesh(new THREE.IcosahedronGeometry(r * 0.05, 0), M.engine), Math.cos(a) * r * 0.5, Math.sin(i) * r * 0.1, Math.sin(a) * r * 0.5, motes); }
  } else if (type === 'refinery') {
    const bowl = put(new THREE.Mesh(new THREE.SphereGeometry(r * 0.5, 8, 5, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), M.hull), 0, r * 0.2);
    put(new THREE.Mesh(new THREE.CircleGeometry(r * 0.46, 8), M.trim), 0, r * 0.18).rotation.x = -Math.PI / 2;
    cluster(5, r * 0.62, r * 0.55, M.hull, g, 0.7, 0, 0.3);
    const ring = new THREE.Group(); ring.position.y = r * 0.45; g.add(ring); spin.push([ring, 0.4]);
    for (let i = 0; i < 3; i++) { const a = (i / 3) * Math.PI * 2; put(crystal(r * 0.06, r * 0.22, M.engine), Math.cos(a) * r * 0.3, 0, Math.sin(a) * r * 0.3, ring); }
  } else if (type === 'shipyard') {
    const L = r * 1.6, W = r * 0.9;
    for (let i = 0; i < 7; i++) {
      const x = -L / 2 + (i + 0.5) * (L / 7), h = r * (0.75 - Math.abs(i - 3) * 0.06);
      for (const z of [-1, 1]) { const c = put(crystal(r * 0.08, h, i % 2 ? M.trim : M.hull), x, h * 0.3, z * W / 2); c.rotation.x = -z * 0.55; }
    }
    put(new THREE.Mesh(new THREE.BoxGeometry(L, r * 0.06, r * 0.12), M.dark), 0, -r * 0.05, 0);
    const seed = put(new THREE.Mesh(new THREE.IcosahedronGeometry(r * 0.12, 0), M.engine), -L * 0.3, r * 0.3, 0);
    spin.push([seed, 'slide']);
    put(crystal(r * 0.2, r * 0.6, M.hull), L / 2 + r * 0.15, r * 0.2, 0);
  } else if (type === 'lab') {
    put(new THREE.Mesh(new THREE.IcosahedronGeometry(r * 0.34, 0), M.hull));
    put(crystal(r * 0.12, r * 0.9, M.glass), 0, r * 0.2);
    const rings = new THREE.Group(); g.add(rings); spin.push([rings, 0.45]);
    for (let i = 0; i < 8; i++) { const a = (i / 8) * Math.PI * 2; const c = put(crystal(r * 0.06, r * 0.3, M.trim), Math.cos(a) * r * 0.7, Math.sin(a * 2) * r * 0.12, Math.sin(a) * r * 0.7, rings); c.rotation.z = 0.4; }
    const t = put(new THREE.Mesh(new THREE.TorusGeometry(r * 0.55, r * 0.02, 3, 24), M.trim), 0, 0, 0, rings); t.rotation.x = Math.PI / 2 + 0.35;
  } else if (type === 'turret') {
    put(new THREE.Mesh(new THREE.CylinderGeometry(r * 0.7, r * 0.85, r * 0.25, 3), M.dark));
    cluster(3, r * 0.55, r * 0.45, M.hull, g, 0.6, 0, 0.5);
    const head = new THREE.Group(); head.position.y = r * 0.35; g.add(head); spin.push([head, 'aim']);
    const prism = put(crystal(r * 0.2, r * 1.3, M.hull), r * 0.3, 0, 0, head); prism.rotation.z = -Math.PI / 2;
    put(crystal(r * 0.1, r * 0.4, M.trim), r * 0.95, 0, 0, head).rotation.z = -Math.PI / 2;
  } else if (type === 'habitat') {
    put(crystal(r * 0.14, r * 1.0, M.hull), 0, r * 0.15);
    const ring = new THREE.Group(); g.add(ring); spin.push([ring, 0.25]);
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      const c = put(crystal(r * 0.12, r * 0.38, i % 3 ? M.hull : M.trim), Math.cos(a) * r * 0.78, 0, Math.sin(a) * r * 0.78, ring);
      c.rotation.set(Math.sin(a) * 0.9, 0, -Math.cos(a) * 0.9);
    }
    for (let i = 0; i < 4; i++) { const a = (i / 4) * Math.PI * 2 + 0.4; put(new THREE.Mesh(new THREE.IcosahedronGeometry(r * 0.07, 0), M.engine), Math.cos(a) * r * 0.35, r * 0.25, Math.sin(a) * r * 0.35); }
  }
  return { group: g, spin };
}

export function makeShip(type, faction, r) {
  if (faction === 'choir') return makeChoirShip(type, r);
  const M = mats(faction), g = new THREE.Group();
  const s = r * 1.15;
  const out = SHIP_OUTLINES[faction][type];
  const hullGeo = extrude(symShape(out, s), r * 0.22, r * 0.06, -r * 0.11);
  const hull = new THREE.Mesh(hullGeo, M.hull); g.add(hull);
  // dorsal spine
  const spine = out.map(([x, y]) => [x * 0.7 - 0.05, y * 0.38]);
  const sp = new THREE.Mesh(extrude(symShape(spine, s), r * 0.18, r * 0.05, r * 0.1), faction === 'solari' ? M.hull : M.dark); g.add(sp);
  // bridge / glass
  const br = new THREE.Mesh(new THREE.SphereGeometry(r * 0.16, 12, 8), M.glass);
  br.scale.set(1.8, 0.7, 1); br.position.set(s * 0.25, r * 0.3, 0); g.add(br);
  // trim stripes on wings
  const trimPts = out.map(([x, y]) => [x * 0.98, y * 1.02]);
  const trim = new THREE.Mesh(extrude(symShape(trimPts, s), r * 0.05, 0, -r * 0.03), M.trim);
  trim.scale.set(1, 1, 1); g.add(trim);
  // engines
  const tailX = Math.min(...out.map(p => p[0])) * s;
  const engines = [];
  const nEng = { basilisk: 3, carrier: 3, warden: 2, lancer: 2, support: 2, artillery: 2 }[type] || 1;
  for (let i = 0; i < nEng; i++) {
    const z = nEng === 1 ? 0 : (i - (nEng - 1) / 2) * r * 0.45;
    const nac = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.12, r * 0.15, r * 0.5, 8), M.dark);
    nac.rotation.z = Math.PI / 2; nac.position.set(tailX + r * 0.2, 0, z); g.add(nac);
    const cap = new THREE.Mesh(new THREE.CircleGeometry(r * 0.11, 10), M.engine);
    cap.rotation.y = -Math.PI / 2; cap.position.set(tailX - r * 0.06, 0, z); g.add(cap);
    engines.push(new THREE.Vector3(tailX - r * 0.1, 0, z));
  }
  // role details
  if (type === 'harvester') {
    for (const z of [-1, 1]) {
      const prong = new THREE.Mesh(new THREE.ConeGeometry(r * 0.1, r * 0.6, 6), M.trim);
      prong.rotation.z = -Math.PI / 2; prong.position.set(s * 1.05, 0, z * r * 0.22); g.add(prong);
    }
    const tank = new THREE.Mesh(new THREE.SphereGeometry(r * 0.28, 12, 10), M.dark); tank.scale.set(1.4, 0.8, 1); tank.position.set(-s * 0.2, r * 0.2, 0); g.add(tank);
  }
  if (type === 'constructor') {
    const arm = new THREE.Mesh(new THREE.BoxGeometry(r * 0.9, r * 0.12, r * 0.12), M.dark); arm.position.set(s * 0.55, r * 0.25, 0); g.add(arm);
    const claw = new THREE.Mesh(new THREE.TorusGeometry(r * 0.22, r * 0.05, 6, 12, Math.PI * 1.4), M.trim); claw.position.set(s * 1.0, r * 0.25, 0); claw.rotation.y = Math.PI / 2; g.add(claw);
  }
  if (type === 'basilisk' || type === 'warden') {
    for (const z of [-1, 1]) {
      const t = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.06, r * 0.08, r * 0.5, 6), M.dark);
      t.rotation.z = Math.PI / 2; t.position.set(s * 0.35, r * 0.18, z * r * 0.35); g.add(t);
    }
  }
  if (type === 'scout') {
    // sensor mast and dish
    const mast = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.03, r * 0.03, r * 0.5, 5), M.dark); mast.position.set(s * 0.05, r * 0.4, 0); g.add(mast);
    const dish = new THREE.Mesh(new THREE.TorusGeometry(r * 0.18, r * 0.04, 5, 14), M.trim); dish.position.set(s * 0.05, r * 0.65, 0); dish.rotation.y = Math.PI / 2; g.add(dish);
  }
  if (type === 'support') {
    // projector ring around the hull
    const ring = new THREE.Mesh(new THREE.TorusGeometry(r * 0.85, r * 0.04, 6, faction === 'solari' ? 32 : 6), M.trim); ring.rotation.x = Math.PI / 2; ring.position.y = r * 0.12; g.add(ring);
    for (const z of [-1, 1]) { const p = new THREE.Mesh(new THREE.SphereGeometry(r * 0.12, 8, 6), M.glass); p.position.set(-s * 0.2, r * 0.12, z * r * 0.85); g.add(p); }
  }
  if (type === 'artillery') {
    // one long spinal gun
    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.07, r * 0.11, s * 1.5, 8), M.dark); barrel.rotation.z = Math.PI / 2; barrel.position.set(s * 0.55, r * 0.25, 0); g.add(barrel);
    const muzzle = new THREE.Mesh(new THREE.TorusGeometry(r * 0.1, r * 0.03, 5, 10), M.trim); muzzle.rotation.y = Math.PI / 2; muzzle.position.set(s * 1.3, r * 0.25, 0); g.add(muzzle);
    const breech = new THREE.Mesh(new THREE.BoxGeometry(r * 0.5, r * 0.25, r * 0.35), M.hull); breech.position.set(-s * 0.2, r * 0.3, 0); g.add(breech);
  }
  if (type === 'carrier') {
    // flight deck with runway lights and a hangar mouth at the stern
    const deck = new THREE.Mesh(new THREE.BoxGeometry(s * 1.5, r * 0.06, r * 0.55), M.dark); deck.position.set(0, r * 0.25, 0); g.add(deck);
    for (const z of [-1, 1]) { const strip = new THREE.Mesh(new THREE.BoxGeometry(s * 1.4, r * 0.02, r * 0.03), M.trim); strip.position.set(0, r * 0.29, z * r * 0.2); g.add(strip); }
    const tower = new THREE.Mesh(new THREE.BoxGeometry(r * 0.3, r * 0.35, r * 0.15), M.hull); tower.position.set(-s * 0.3, r * 0.45, r * 0.35); g.add(tower);
    const mouth = new THREE.Mesh(new THREE.BoxGeometry(r * 0.08, r * 0.14, r * 0.4), M.trim); mouth.position.set(s * 0.82, r * 0.17, 0); g.add(mouth);
  }
  if (faction === 'vashkar' && type !== 'fighter') {
    // spines along the back
    for (let i = 0; i < (type === 'basilisk' || type === 'carrier' ? 4 : 2); i++) {
      const c = new THREE.Mesh(new THREE.ConeGeometry(r * 0.08, r * 0.45, 4), M.dark);
      c.position.set(-s * 0.1 - i * r * 0.28, r * 0.35, 0); c.rotation.z = 0.6; g.add(c);
    }
  }
  g.traverse(o => { if (o.isMesh) { o.castShadow = false; o.receiveShadow = false; } });
  return { group: g, engines };
}

// ---------- stations ----------
export function makeStation(type, faction, r) {
  if (faction === 'choir') return makeChoirStation(type, r);
  const M = mats(faction), g = new THREE.Group(), spin = [];
  const sol = faction === 'solari';
  const add = (geo, mat, x = 0, y = 0, z = 0, parent = g) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); parent.add(m); return m; };
  if (type === 'starbase') {
    if (sol) {
      add(new THREE.CylinderGeometry(r * 0.3, r * 0.38, r * 0.5, 16), M.hull);
      add(new THREE.ConeGeometry(r * 0.18, r * 0.7, 12), M.hull, 0, r * 0.55);
      add(new THREE.SphereGeometry(r * 0.12, 12, 8), M.trim, 0, r * 0.95);
      add(new THREE.ConeGeometry(r * 0.22, r * 0.45, 12), M.dark, 0, -r * 0.45).rotation.x = Math.PI;
      const ring = new THREE.Group(); g.add(ring); spin.push([ring, 0.15]);
      add(new THREE.TorusGeometry(r * 0.92, r * 0.07, 8, 48), M.hull, 0, 0, 0, ring).rotation.x = Math.PI / 2;
      add(new THREE.TorusGeometry(r * 0.92, r * 0.025, 6, 48), M.trim, 0, r * 0.06, 0, ring).rotation.x = Math.PI / 2;
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2;
        const sp = add(new THREE.BoxGeometry(r * 0.6, r * 0.05, r * 0.08), M.dark, Math.cos(a) * r * 0.62, 0, Math.sin(a) * r * 0.62, ring); sp.rotation.y = -a;
        add(new THREE.BoxGeometry(r * 0.16, r * 0.12, r * 0.22), M.hull, Math.cos(a) * r * 0.92, 0, Math.sin(a) * r * 0.92, ring).rotation.y = -a;
      }
      const ring2 = new THREE.Group(); g.add(ring2); spin.push([ring2, -0.25]);
      add(new THREE.TorusGeometry(r * 0.55, r * 0.04, 8, 40), M.hull, 0, r * 0.15, 0, ring2).rotation.x = Math.PI / 2;
    } else {
      const core = add(new THREE.OctahedronGeometry(r * 0.38, 0), M.hull); core.scale.set(1, 1.7, 1);
      add(new THREE.OctahedronGeometry(r * 0.16, 0), M.trim, 0, r * 0.1);
      const arms = new THREE.Group(); g.add(arms); spin.push([arms, 0.1]);
      for (let i = 0; i < 3; i++) {
        const a = (i / 3) * Math.PI * 2;
        const arc = add(new THREE.TorusGeometry(r * 0.8, r * 0.07, 5, 20, Math.PI * 0.5), M.dark, 0, 0, 0, arms);
        arc.rotation.x = Math.PI / 2; arc.rotation.z = a;
        const tip = add(new THREE.ConeGeometry(r * 0.09, r * 0.5, 4), M.hull, Math.cos(a) * r * 0.8, 0, Math.sin(a) * r * 0.8, arms);
        tip.rotation.z = Math.PI / 2; tip.rotation.y = -a;
        add(new THREE.SphereGeometry(r * 0.06, 6, 6), M.trim, Math.cos(a + 0.8) * r * 0.8, 0, Math.sin(a + 0.8) * r * 0.8, arms);
      }
      for (let i = 0; i < 5; i++) { const sp = add(new THREE.ConeGeometry(r * 0.06, r * 0.7, 4), M.dark, 0, r * 0.5, 0); sp.rotation.z = (i - 2) * 0.35; }
    }
  } else if (type === 'refinery') {
    add(new THREE.CylinderGeometry(r * 0.32, r * 0.32, r * 0.35, sol ? 12 : 6), M.hull);
    add(new THREE.SphereGeometry(r * 0.28, 14, 10), M.dark, 0, r * 0.3).scale.set(1, 0.7, 1);
    add(new THREE.TorusGeometry(r * 0.3, r * 0.03, 6, 24), M.trim, 0, r * 0.2).rotation.x = Math.PI / 2;
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI * 2 + 0.5;
      const arm = add(new THREE.BoxGeometry(r * 0.75, r * 0.08, r * 0.1), M.dark, Math.cos(a) * r * 0.55, 0, Math.sin(a) * r * 0.55); arm.rotation.y = -a;
      const pad = add(new THREE.CylinderGeometry(r * 0.16, r * 0.2, r * 0.08, sol ? 10 : 5), M.hull, Math.cos(a) * r * 0.92, 0, Math.sin(a) * r * 0.92);
      add(new THREE.SphereGeometry(r * 0.05, 6, 6), M.trim, Math.cos(a) * r * 0.92, r * 0.08, Math.sin(a) * r * 0.92);
      pad.rotation.y = a;
    }
  } else if (type === 'shipyard') {
    const L = r * 1.6, W = r * 0.9;
    for (const z of [-1, 1]) {
      add(new THREE.BoxGeometry(L, r * 0.1, r * 0.1), M.hull, 0, 0, z * W / 2);
      add(new THREE.BoxGeometry(L, r * 0.1, r * 0.1), M.dark, 0, r * 0.4, z * W / 2);
      add(new THREE.BoxGeometry(L * 0.98, r * 0.03, r * 0.03), M.trim, 0, r * 0.2, z * W / 2 * 1.02);
    }
    for (let i = 0; i < 6; i++) {
      const x = -L / 2 + (i + 0.5) * (L / 6);
      if (sol) add(new THREE.BoxGeometry(r * 0.06, r * 0.45, W), M.dark, x, r * 0.2, 0).geometry.translate(0, 0, 0);
      else { const rib = add(new THREE.TorusGeometry(W / 2, r * 0.04, 4, 12, Math.PI), M.dark, x, 0, 0); rib.rotation.y = Math.PI / 2; }
    }
    const gantry = add(new THREE.BoxGeometry(r * 0.12, r * 0.2, W * 1.1), M.trim, -L * 0.3, r * 0.55, 0);
    spin.push([gantry, 'slide']);
    add(new THREE.BoxGeometry(r * 0.4, r * 0.35, r * 0.4), M.hull, L / 2 + r * 0.15, r * 0.2, 0);
  } else if (type === 'lab') {
    add(new THREE.SphereGeometry(r * 0.42, 20, 14), M.hull);
    add(new THREE.SphereGeometry(r * 0.2, 12, 10), M.glass, 0, r * 0.32);
    const rings = new THREE.Group(); g.add(rings); spin.push([rings, 0.5]);
    const t1 = add(new THREE.TorusGeometry(r * 0.72, r * 0.025, 6, 40), M.trim, 0, 0, 0, rings); t1.rotation.x = Math.PI / 2 + 0.5;
    const t2 = add(new THREE.TorusGeometry(r * 0.62, r * 0.025, 6, 40), M.trim, 0, 0, 0, rings); t2.rotation.x = Math.PI / 2 - 0.5;
    const dish = add(new THREE.SphereGeometry(r * 0.3, 14, 8, 0, Math.PI * 2, 0, Math.PI / 3), M.dark, 0, r * 0.55); dish.rotation.x = Math.PI;
    add(new THREE.CylinderGeometry(r * 0.03, r * 0.03, r * 0.5), M.dark, 0, r * 0.55);
  } else if (type === 'turret') {
    add(new THREE.CylinderGeometry(r * 0.75, r * 0.9, r * 0.25, sol ? 6 : 3), M.hull);
    const head = new THREE.Group(); head.position.y = r * 0.3; g.add(head); spin.push([head, 'aim']);
    add(new THREE.SphereGeometry(r * 0.38, 12, 8), M.dark, 0, 0, 0, head).scale.set(1, 0.7, 1);
    for (const z of [-1, 1]) { const b = add(new THREE.CylinderGeometry(r * 0.07, r * 0.09, r * 0.9, 6), M.hull, r * 0.45, 0, z * r * 0.18, head); b.rotation.z = Math.PI / 2; }
    add(new THREE.SphereGeometry(r * 0.12, 8, 8), M.trim, 0, r * 0.22, 0, head);
  } else if (type === 'habitat') {
    const ring = new THREE.Group(); g.add(ring); spin.push([ring, 0.3]);
    const t = add(new THREE.TorusGeometry(r * 0.8, r * 0.16, 10, 40), M.hull, 0, 0, 0, ring); t.rotation.x = Math.PI / 2;
    const w = add(new THREE.TorusGeometry(r * 0.8, r * 0.1, 6, 40), M.glass, 0, r * 0.08, 0, ring); w.rotation.x = Math.PI / 2;
    for (let i = 0; i < 4; i++) { const a = (i / 4) * Math.PI * 2; const sp = add(new THREE.BoxGeometry(r * 0.8, r * 0.06, r * 0.06), M.dark, Math.cos(a) * r * 0.4, 0, Math.sin(a) * r * 0.4, ring); sp.rotation.y = -a; }
    add(new THREE.CylinderGeometry(r * 0.15, r * 0.15, r * 0.6, 10), M.hull);
    add(new THREE.SphereGeometry(r * 0.1, 8, 8), M.trim, 0, r * 0.35);
  }
  return { group: g, spin };
}

// faction-flavoured little icon of a ship outline for the HUD
export function iconFor(type, faction, color) {
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const g = c.getContext('2d');
  g.translate(32, 32);
  g.strokeStyle = color; g.fillStyle = color + '33'; g.lineWidth = 2.5; g.lineJoin = 'round';
  const out = SHIP_OUTLINES[faction][type];
  if (out) {
    g.rotate(-Math.PI / 2);
    const s = 22;
    g.beginPath(); g.moveTo(out[0][0] * s, 0);
    for (let i = 1; i < out.length; i++) g.lineTo(out[i][0] * s, out[i][1] * s);
    for (let i = out.length - 2; i >= 1; i--) g.lineTo(out[i][0] * s, -out[i][1] * s);
    g.closePath(); g.fill(); g.stroke();
  } else {
    g.beginPath();
    const R = 20;
    if (type === 'starbase') { g.arc(0, 0, R, 0, Math.PI * 2); g.moveTo(8, 0); g.arc(0, 0, 8, 0, Math.PI * 2); for (let i = 0; i < 6; i++) { const a = i * Math.PI / 3; g.moveTo(Math.cos(a) * 8, Math.sin(a) * 8); g.lineTo(Math.cos(a) * R, Math.sin(a) * R); } }
    else if (type === 'refinery') { g.arc(0, 0, 8, 0, Math.PI * 2); for (let i = 0; i < 3; i++) { const a = i * 2.094 + 0.5; g.moveTo(Math.cos(a) * 8, Math.sin(a) * 8); g.lineTo(Math.cos(a) * R, Math.sin(a) * R); g.moveTo(Math.cos(a) * R + 5, Math.sin(a) * R); g.arc(Math.cos(a) * R, Math.sin(a) * R, 5, 0, Math.PI * 2); } }
    else if (type === 'shipyard') { g.rect(-R, -11, R * 2, 22); for (let i = -2; i <= 2; i++) { g.moveTo(i * 8, -11); g.lineTo(i * 8, 11); } }
    else if (type === 'lab') { g.arc(0, 0, 10, 0, Math.PI * 2); g.moveTo(R, 0); g.ellipse(0, 0, R, 7, 0.5, 0, Math.PI * 2); }
    else if (type === 'turret') { g.moveTo(0, -R); g.lineTo(R * 0.87, R / 2); g.lineTo(-R * 0.87, R / 2); g.closePath(); g.moveTo(0, 0); g.lineTo(0, -R - 6); }
    else if (type === 'habitat') { g.arc(0, 0, R, 0, Math.PI * 2); g.moveTo(R - 7, 0); g.arc(0, 0, R - 7, 0, Math.PI * 2); g.moveTo(4, 0); g.arc(0, 0, 4, 0, Math.PI * 2); }
    else { g.arc(0, 0, 12, 0, Math.PI * 2); }
    g.fill(); g.stroke();
  }
  return c.toDataURL();
}
