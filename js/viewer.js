// Visor 3D procedural: figura de cristal + músculos resaltados, sin modelos externos.
import * as THREE from '../vendor/three.min.js';
import { sample } from './poses.js';

const D2R = Math.PI / 180;
const V3 = THREE.Vector3;

// Longitudes (m)
const L = { thigh: 0.43, shin: 0.42, upper: 0.30, fore: 0.27, grip: 0.06, hipX: 0.095, hipY: -0.03,
  waist: 0.07, chest: 0.18, shX: 0.2, shY: 0.26, neck: 0.33 };

export const COL = { primary: '#ff5470', secondary: '#4fc9e6', ghost: '#a8bad8', muscle: '#93a8cb', prop: '#454d63' };

const U = { uCam: { value: 3.6 }, uTime: { value: 0 } };

const VERT = `
attribute vec3 aF;
varying vec3 vN; varying vec3 vV; varying float vDepth; varying vec3 vW; varying vec3 vF;
void main(){
  vF = aF;
  vec4 mv = modelViewMatrix * vec4(position,1.0);
  vN = normalize(normalMatrix * normal);
  vV = normalize(-mv.xyz);
  vDepth = -mv.z;
  vW = (modelMatrix * vec4(position,1.0)).xyz;
  gl_Position = projectionMatrix * mv;
}`;
const FRAG = `
uniform vec3 uColor; uniform float uRim; uniform float uAlpha; uniform float uGlow; uniform float uFiber;
varying vec3 vN; varying vec3 vV; varying float vDepth; varying vec3 vW; varying vec3 vF;
void main(){
  vec3 n = normalize(vN); if (!gl_FrontFacing) n = -n;
  vec3 v = normalize(vV);
  float key = max(dot(n, normalize(vec3(-0.35, 0.6, 0.75))), 0.0);
  float fill = max(dot(n, normalize(vec3(0.7, -0.2, 0.3))), 0.0) * 0.22;
  float lit = 0.62 + 0.55 * key + fill;
  float rim = pow(1.0 - clamp(dot(n, v), 0.0, 1.0), 2.6);
  float st = vF.z > 0.5 ? cos(atan(vF.y, vF.x) * 30.0) : cos(vF.x * 6.2832 * 14.0);
  float fib = 1.0 - uFiber * 0.22 * (0.5 - 0.5 * st);
  vec3 col = uColor * lit * fib * uGlow + vec3(0.75, 0.85, 1.0) * rim * 0.22 * uRim;
  gl_FragColor = vec4(col, uAlpha);
}`;

function glass(color, o = {}) {
  return new THREE.ShaderMaterial({
    uniforms: {
      uColor: { value: new THREE.Color(color) }, uRim: { value: o.rim ?? 0.7 }, uAlpha: { value: o.alpha ?? 1 },
      uGlow: { value: 1 }, uFiber: { value: o.fiber ?? 0 },
    },
    vertexShader: VERT, fragmentShader: FRAG, transparent: (o.alpha ?? 1) < 1, depthWrite: true,
    side: o.double ? THREE.DoubleSide : THREE.FrontSide,
    polygonOffset: !!o.double, polygonOffsetFactor: -1, polygonOffsetUnits: -1,
  });
}

const sphereGeo = new THREE.SphereGeometry(1, 20, 14);

function ell(parent, mat, pos, rad, rot) {
  const m = new THREE.Mesh(sphereGeo, mat);
  m.position.set(pos[0], pos[1], pos[2]);
  m.scale.set(rad[0], rad[1], rad[2]);
  if (rot) m.rotation.set(rot[0] * D2R, rot[1] * D2R, rot[2] * D2R);
  parent.add(m);
  return m;
}

function tapered(len, r0, r1) {
  const pts = [];
  const cap = 7;
  for (let i = 0; i <= cap; i++) { const a = (i / cap) * Math.PI / 2; pts.push(new THREE.Vector2(Math.sin(a) * r0, Math.cos(a) * r0)); }
  for (let i = 0; i <= cap; i++) { const a = (i / cap) * Math.PI / 2; pts.push(new THREE.Vector2(Math.cos(a) * r1, -len - Math.sin(a) * r1)); }
  // hay un salto entre r0 en y=0 y r1 en y=-len: la línea recta los une
  return new THREE.LatheGeometry(pts, 18);
}


// ---------- Geometrías anatómicas ----------
// Vientre muscular fusiforme a lo largo de Y (de +len/2 a -len/2), sección elíptica.
function belly(len, r, { peak = 0.45, wx = 1, wz = 1, b = 0.7 } = {}) {
  const a = Math.log(0.5) / Math.log(peak), pts = [], n = 20;
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    pts.push(new THREE.Vector2(Math.max(0.0005, r * Math.pow(Math.sin(Math.PI * Math.pow(t, a)), b)), len / 2 - t * len));
  }
  const g = new THREE.LatheGeometry(pts, 16);
  g.scale(wx, 1, wz);
  const uv = g.attributes.uv, f = new Float32Array(uv.count * 3);
  for (let i = 0; i < uv.count; i++) f[i * 3] = uv.getX(i);
  g.setAttribute('aF', new THREE.BufferAttribute(f, 3));
  return g;
}

// Placa muscular que abulta sobre una superficie: contorno (x,y) + función de superficie.
function padGeo(pts, depth, surf, { sign = 1, rings = 6, focus } = {}) {
  const curve = new THREE.CatmullRomCurve3(pts.map(([x, y]) => new V3(x, y, 0)), true, 'catmullrom', 0.5);
  let o = curve.getPoints(30).slice(0, -1).map((p) => [p.x, p.y]);
  const cx = o.reduce((a, p) => a + p[0], 0) / o.length, cy = o.reduce((a, p) => a + p[1], 0) / o.length;
  const fx = focus ? focus[0] : cx, fy = focus ? focus[1] : cy;
  const n = o.length, pos = [], af = [], idx = [];
  const put = (x, y, s) => {
    const z = sign * (surf(x, y) + 0.004 + depth * Math.sqrt(Math.max(0, 1 - s * s)));
    pos.push(x - cx, y - cy, z); af.push(x - fx, y - fy, 1);
  };
  for (let k = 0; k < rings; k++) { const s = 1 - k / rings; for (const [x, y] of o) put(cx + (x - cx) * s, cy + (y - cy) * s, s); }
  put(cx, cy, 0);
  const area = o.reduce((a, p, i) => a + (p[0] * o[(i + 1) % n][1] - o[(i + 1) % n][0] * p[1]), 0);
  const ccw = (area > 0) === (sign > 0);
  for (let k = 0; k < rings - 1; k++) for (let i = 0; i < n; i++) {
    const a = k * n + i, b = k * n + (i + 1) % n, c = (k + 1) * n + i, d = (k + 1) * n + (i + 1) % n;
    ccw ? idx.push(a, b, c, b, d, c) : idx.push(a, c, b, b, c, d);
  }
  const last = (rings - 1) * n, apex = rings * n;
  for (let i = 0; i < n; i++) { const a = last + i, b = last + (i + 1) % n; ccw ? idx.push(a, b, apex) : idx.push(a, apex, b); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('aF', new THREE.Float32BufferAttribute(af, 3));
  g.setIndex(idx); g.computeVertexNormals();
  return { geo: g, cx, cy };
}
const mirrorPts = (pts, sx) => pts.map(([x, y]) => [x * sx, y]);
const ellSurf = (rx, ry, rz, cy = 0) => (x, y) => rz * Math.sqrt(Math.max(0, 1 - (x / rx) ** 2 - ((y - cy) / ry) ** 2));

// ---------- IK de dos huesos ----------
function ik(A, T, l1, l2, pole) {
  const d = T.clone().sub(A);
  let D = d.length();
  const maxD = (l1 + l2) * 0.998;
  if (D > maxD) { d.multiplyScalar(maxD / D); D = maxD; }
  if (D < 0.05) { d.set(0, -0.05, 0); D = 0.05; }
  const dir = d.clone().normalize();
  const pn = pole.clone().sub(dir.clone().multiplyScalar(pole.dot(dir)));
  if (pn.lengthSq() < 1e-6) pn.set(0, 0, 1).sub(dir.clone().multiplyScalar(dir.z));
  pn.normalize();
  const a = (l1 * l1 - l2 * l2 + D * D) / (2 * D);
  const h = Math.sqrt(Math.max(l1 * l1 - a * a, 0));
  const E = A.clone().add(dir.clone().multiplyScalar(a)).add(pn.clone().multiplyScalar(h));
  return { E, T: A.clone().add(d), dir, pn };
}

function segMatrix(A, B, hinge, out) {
  const y = A.clone().sub(B).normalize();
  const x = hinge.clone().sub(y.clone().multiplyScalar(hinge.dot(y)));
  if (x.lengthSq() < 1e-8) x.set(1, 0, 0);
  x.normalize();
  const z = new V3().crossVectors(x, y);
  out.makeBasis(x, y, z).setPosition(A);
  return out;
}

const setM = (g, m) => m.decompose(g.position, g.quaternion, g.scale);
const T4 = (x, y, z) => new THREE.Matrix4().makeTranslation(x, y, z);
const RX = (d) => new THREE.Matrix4().makeRotationX(d * D2R);
const RY = (d) => new THREE.Matrix4().makeRotationY(d * D2R);
const mul = (...ms) => ms.reduce((a, b) => a.clone().multiply(b));
const pt = (M, x, y, z) => new V3(x, y, z).applyMatrix4(M);

// ---------- Figura ----------
function buildFigure(scene) {
  const ghost = glass(COL.ghost, { rim: 0.8 });
  const mus = {}, reg = {};
  const matFor = (id) => (mus[id] ||= id === 'tendon'
    ? glass('#c9d4ec', { rim: 0.4, alpha: 0.6, double: true })
    : glass(COL.muscle, { rim: 0.5, alpha: 0.55, fiber: 1, double: true }));
  const add = (parent, id, geo, pos, rot) => {
    const m = new THREE.Mesh(geo, matFor(id));
    m.position.set(...pos);
    if (rot) m.rotation.set(rot[0] * D2R, rot[1] * D2R, rot[2] * D2R);
    parent.add(m); (reg[id] ||= []).push(m); m.userData.base = m.scale.clone();
    return m;
  };
  // fusiforme
  const fus = (parent, id, pos, len, r, o = {}, rot) => add(parent, id, belly(len, r, o), pos, rot);
  // placas en ambos lados
  const pads = (parent, id, pts, depth, surf, o = {}) => {
    for (const sx of [1, -1]) {
      const { geo, cx, cy } = padGeo(mirrorPts(pts, sx), depth, surf, { ...o, focus: o.focus && [o.focus[0] * sx, o.focus[1]] });
      add(parent, id, geo, [cx, cy, 0]);
    }
  };
  const padOne = (parent, id, pts, depth, surf, o = {}) => { const { geo, cx, cy } = padGeo(pts, depth, surf, o); return add(parent, id, geo, [cx, cy, 0]); };

  const g = {};
  const mk = (n) => { const o = new THREE.Group(); scene.add(o); g[n] = o; return o; };
  const P = mk('P'), W = mk('W'), C = mk('C'), N = mk('N');

  const chestS = ellSurf(0.2, 0.2, 0.12, 0.14), absS = ellSurf(0.145, 0.125, 0.095, 0.09), pelvS = ellSurf(0.16, 0.105, 0.108, 0);

  // ===== Pelvis =====
  ell(P, ghost, [0, 0, 0], [0.16, 0.105, 0.108]);
  pads(P, 'gluteo', [[0.008, 0.075], [0.1, 0.1], [0.16, 0.05], [0.17, -0.03], [0.125, -0.092], [0.03, -0.105], [0.006, -0.03]], 0.034, pelvS, { sign: -1 });
  pads(P, 'gluteo_medio', [[0.1, 0.085], [0.165, 0.07], [0.172, 0.0], [0.135, -0.012], [0.105, 0.03]], 0.02, pelvS, { sign: -1 });
  // Cresta ilíaca / ingle (tendinoso)
  for (const s of [1, -1]) fus(P, 'tendon', [s * 0.1, 0.012, 0.085], 0.14, 0.007, { peak: 0.5 }, [0, 0, s * -62]);

  // ===== Abdomen =====
  ell(W, ghost, [0, 0.09, 0], [0.145, 0.125, 0.095]);
  const rows = [[0.005, 0.036, 0.04], [0.063, 0.036, 0.046], [0.123, 0.034, 0.05], [0.183, 0.03, 0.044]];
  rows.forEach(([cy, hh, hw]) => {
    const pts = [[0.008, cy + hh], [hw * 0.55, cy + hh * 1.02], [hw, cy + hh * 0.7], [hw * 1.02, cy - hh * 0.7], [hw * 0.55, cy - hh * 1.02], [0.008, cy - hh]];
    pads(W, 'abdomen', [[0.009, cy + hh * 0.9], [hw * 0.6 + 0.01, cy + hh], [hw + 0.012, cy + hh * 0.6], [hw + 0.014, cy - hh * 0.6], [hw * 0.6 + 0.01, cy - hh], [0.009, cy - hh * 0.9]], 0.014, absS);
  });
  padOne(W, 'tendon', [[-0.007, 0.21], [0.007, 0.21], [0.007, -0.02], [-0.007, -0.02]], 0.007, absS); // línea alba
  for (const y of [0.037, 0.095, 0.153]) padOne(W, 'tendon', [[-0.06, y + 0.004], [0.06, y + 0.004], [0.06, y - 0.004], [-0.06, y - 0.004]], 0.006, absS);
  pads(W, 'oblicuos', [[0.092, 0.01], [0.145, 0.03], [0.152, 0.1], [0.14, 0.19], [0.105, 0.21], [0.096, 0.12]], 0.018, absS);
  pads(W, 'lumbar', [[0.012, -0.03], [0.07, -0.025], [0.08, 0.1], [0.056, 0.215], [0.012, 0.215]], 0.022, absS, { sign: -1 });

  // ===== Tórax =====
  ell(C, ghost, [0, 0.14, 0], [0.2, 0.2, 0.12]);
  pads(C, 'pecho', [[0.014, 0.288], [0.08, 0.298], [0.14, 0.286], [0.194, 0.258], [0.2, 0.226], [0.17, 0.186], [0.14, 0.13], [0.09, 0.094], [0.03, 0.098], [0.011, 0.14], [0.011, 0.22]], 0.034, chestS, { focus: [0.21, 0.23], rings: 7 });
  pads(C, 'dorsal', [[0.04, 0.025], [0.1, 0.0], [0.165, 0.04], [0.198, 0.12], [0.19, 0.195], [0.15, 0.175], [0.11, 0.12], [0.055, 0.085]], 0.03, chestS, { sign: -1, focus: [0.2, 0.19] });
  pads(C, 'espalda_media', [[0.03, 0.245], [0.1, 0.255], [0.17, 0.238], [0.19, 0.195], [0.15, 0.15], [0.09, 0.13], [0.03, 0.15]], 0.026, chestS, { sign: -1 });
  padOne(C, 'trapecio', [[0, 0.345], [0.075, 0.325], [0.15, 0.293], [0.195, 0.27], [0.125, 0.235], [0.065, 0.17], [0.026, 0.085], [0, 0.015], [-0.026, 0.085], [-0.065, 0.17], [-0.125, 0.235], [-0.195, 0.27], [-0.15, 0.293], [-0.075, 0.325]], 0.032, chestS, { sign: -1, focus: [0, 0.4] });
  for (const s of [1, -1]) fus(C, 'trapecio', [s * 0.1, 0.305, 0.03], 0.2, 0.034, { peak: 0.5, wz: 0.8 }, [0, 0, s * -78]);
  // Clavícula y esternón
  for (const s of [1, -1]) fus(C, 'tendon', [s * 0.1, 0.285, 0.1], 0.2, 0.008, { peak: 0.5 }, [0, 0, s * -84]);
  padOne(C, 'tendon', [[-0.012, 0.29], [0.012, 0.29], [0.014, 0.1], [-0.014, 0.1]], 0.01, chestS);

  // ===== Cuello y cabeza =====
  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.044, 0.054, 0.14, 14, 1, true), ghost);
  neck.position.set(0, 0.05, 0); N.add(neck);
  for (const s of [1, -1]) fus(N, 'trapecio', [s * 0.03, 0.04, 0.036], 0.17, 0.02, { peak: 0.5 }, [8, 0, s * 14]);
  ell(N, ghost, [0, 0.16, 0.01], [0.085, 0.107, 0.1]);
  ell(N, ghost, [0, 0.11, 0.045], [0.06, 0.055, 0.06]);
  ell(N, ghost, [0, 0.145, 0.108], [0.02, 0.03, 0.03]);
  for (const s of [1, -1]) ell(N, ghost, [s * 0.088, 0.16, 0.0], [0.014, 0.03, 0.02]);

  // ===== Extremidades =====
  const limbs = {};
  for (const [side, sx] of [['L', 1], ['R', -1]]) {
    const ua = new THREE.Group(), fa = new THREE.Group(), th = new THREE.Group(), sh = new THREE.Group(), ft = new THREE.Group();
    [ua, fa, th, sh, ft].forEach((o) => scene.add(o));
    // -- brazo --
    ua.add(new THREE.Mesh(tapered(L.upper, 0.05, 0.04), ghost));
    fus(ua, 'hombro_ant', [sx * 0.004, -0.075, 0.046], 0.17, 0.042, { peak: 0.4, wz: 0.9 });
    fus(ua, 'hombro_lat', [sx * 0.052, -0.07, 0.0], 0.18, 0.043, { peak: 0.38, wx: 0.8 });
    fus(ua, 'hombro_post', [0, -0.075, -0.048], 0.17, 0.042, { peak: 0.4, wz: 0.9 });
    fus(ua, 'biceps', [sx * 0.012, -0.165, 0.038], 0.22, 0.034, { peak: 0.5 });
    fus(ua, 'biceps', [-sx * 0.014, -0.16, 0.034], 0.2, 0.03, { peak: 0.5 });
    fus(ua, 'triceps', [0, -0.15, -0.04], 0.23, 0.04, { peak: 0.42 });
    fus(ua, 'triceps', [sx * 0.034, -0.14, -0.028], 0.18, 0.03, { peak: 0.45 });
    fus(ua, 'tendon', [0, -0.285, 0.0], 0.06, 0.02, { peak: 0.5 });
    fa.add(new THREE.Mesh(tapered(L.fore, 0.043, 0.03), ghost));
    fus(fa, 'antebrazo', [sx * 0.014, -0.1, 0.012], 0.2, 0.034, { peak: 0.28, wz: 0.95 });
    fus(fa, 'antebrazo', [-sx * 0.016, -0.11, -0.012], 0.22, 0.032, { peak: 0.3 });
    fus(fa, 'tendon', [0, -0.235, 0.0], 0.07, 0.026, { peak: 0.5 });
    // mano y dedos
    ell(fa, ghost, [0, -L.fore - 0.04, 0], [0.038, 0.05, 0.02]);
    for (let i = -1.5; i <= 1.5; i++) fus(fa, 'tendon', [i * 0.016, -L.fore - 0.1, 0], 0.07 - Math.abs(i) * 0.004, 0.008, { peak: 0.5 });
    ell(fa, ghost, [sx * 0.04, -L.fore - 0.045, 0.01], [0.012, 0.035, 0.012]);
    // -- pierna --
    th.add(new THREE.Mesh(tapered(L.thigh, 0.088, 0.062), ghost));
    fus(th, 'cuadriceps', [0, -0.2, 0.05], 0.36, 0.05, { peak: 0.42, wz: 0.85 });
    fus(th, 'cuadriceps', [sx * 0.052, -0.215, 0.026], 0.36, 0.052, { peak: 0.42, wx: 0.9 }, [0, 0, sx * -2]);
    fus(th, 'cuadriceps', [-sx * 0.04, -0.31, 0.042], 0.22, 0.046, { peak: 0.72, wz: 0.8 });
    ell(th, matFor('tendon'), [0, -0.42, 0.056], [0.03, 0.034, 0.016]); reg.tendon.push(th.children[th.children.length - 1]);
    fus(th, 'femoral', [sx * 0.026, -0.2, -0.05], 0.36, 0.046, { peak: 0.45 });
    fus(th, 'femoral', [-sx * 0.026, -0.2, -0.05], 0.36, 0.042, { peak: 0.45 });
    fus(th, 'aductores', [-sx * 0.058, -0.15, 0.0], 0.27, 0.04, { peak: 0.33, wx: 0.8, wz: 1.1 });
    fus(th, 'tendon', [sx * 0.078, -0.21, 0.004], 0.38, 0.012, { peak: 0.5, wz: 1.5 });
    sh.add(new THREE.Mesh(tapered(L.shin, 0.058, 0.04), ghost));
    fus(sh, 'tendon', [0, -0.04, 0.052], 0.1, 0.014, { peak: 0.5 });
    fus(sh, 'gemelos', [sx * 0.024, -0.12, -0.04], 0.26, 0.043, { peak: 0.3 });
    fus(sh, 'gemelos', [-sx * 0.024, -0.12, -0.04], 0.26, 0.043, { peak: 0.3 });
    fus(sh, 'gemelos', [0, -0.2, -0.034], 0.22, 0.034, { peak: 0.42 });
    fus(sh, 'tendon', [0, -0.35, -0.03], 0.12, 0.014, { peak: 0.5 });
    fus(sh, 'tibial', [sx * 0.012, -0.17, 0.034], 0.28, 0.026, { peak: 0.3 });
    // pie
    ell(ft, ghost, [0, -0.045, 0.06], [0.042, 0.038, 0.115]);
    fus(ft, 'tendon', [0, 0.03, -0.015], 0.1, 0.02, { peak: 0.5 });
    limbs[side] = { ua, fa, th, sh, ft, sx };
  }
  return { g, limbs, mus, reg, ghost };
}

function propMat() { return glass(COL.prop, { rim: 1.0 }); }
const lineMat = () => new THREE.LineBasicMaterial({ color: '#9aa6c4', transparent: true, opacity: 0.45, depthWrite: false });

// ---------- Visor ----------
export class Viewer {
  constructor(host) {
    this.host = host;
    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2));
    this.renderer.setClearColor(0x000000, 0);
    host.appendChild(this.renderer.domElement);
    this.renderer.domElement.style.cssText = 'width:100%;height:100%;display:block;touch-action:none';
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(30, 1, 0.1, 30);
    this.cam = { az: 40, el: 12, dist: 3.7, ty: 0.9 };
    this.tgt = { ...this.cam };
    this.fig = buildFigure(this.scene);
    this.propsG = new THREE.Group();
    this.scene.add(this.propsG);
    this._floor();
    this.frames = null;
    this.playing = true; this.speed = 1; this.t = 0; this.frozen = null;
    this.joints = {};
    this._input();
    this._ro = new ResizeObserver(() => this.resize());
    this._ro.observe(host);
    this.resize();
    this._raf = 0;
    this._last = performance.now();
    this._loop = this._loop.bind(this);
  }

  _floor() {
    const f = new THREE.Group();
    const mat = new THREE.ShaderMaterial({
      uniforms: { uC: { value: new THREE.Color('#9fb2ff') } },
      vertexShader: 'varying vec2 vP; void main(){ vP = position.xy; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0);} ',
      fragmentShader: `uniform vec3 uC; varying vec2 vP;
        void main(){ float r = length(vP);
          float glow = smoothstep(1.5, 0.0, r) * 0.08;
          float ring = smoothstep(0.012, 0.0, abs(r - 0.55)) * 0.28 + smoothstep(0.012, 0.0, abs(r - 1.0)) * 0.18 + smoothstep(0.012, 0.0, abs(r-1.45)) * 0.08;
          float a = (glow + ring) * smoothstep(1.55, 1.1, r);
          gl_FragColor = vec4(uC, a); }`,
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    });
    const m = new THREE.Mesh(new THREE.CircleGeometry(1.6, 64), mat);
    m.rotation.x = -Math.PI / 2; m.position.y = 0.002;
    f.add(m);
    this.scene.add(f);
  }

  _input() {
    const el = this.renderer.domElement;
    const pts = new Map();
    let pinch = 0;
    el.addEventListener('pointerdown', (e) => { el.setPointerCapture(e.pointerId); pts.set(e.pointerId, [e.clientX, e.clientY]); this._userT = performance.now(); });
    el.addEventListener('pointermove', (e) => {
      if (!pts.has(e.pointerId)) return;
      const p = pts.get(e.pointerId);
      if (pts.size === 1) {
        this.tgt.az -= (e.clientX - p[0]) * 0.5;
        this.tgt.el = Math.max(-8, Math.min(65, this.tgt.el + (e.clientY - p[1]) * 0.3));
        this.cam.az = this.tgt.az; this.cam.el = this.tgt.el;
      }
      pts.set(e.pointerId, [e.clientX, e.clientY]);
      if (pts.size === 2) {
        const [a, b] = [...pts.values()];
        const d = Math.hypot(a[0] - b[0], a[1] - b[1]);
        if (pinch) { this.tgt.dist = Math.max(1.8, Math.min(6, this.tgt.dist * (pinch / d))); this.cam.dist = this.tgt.dist; }
        pinch = d;
      }
    });
    const up = (e) => { pts.delete(e.pointerId); pinch = 0; };
    el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up);
    el.addEventListener('wheel', (e) => { e.preventDefault(); this.tgt.dist = Math.max(1.8, Math.min(6, this.tgt.dist * (1 + e.deltaY * 0.001))); }, { passive: false });
  }

  resize() {
    const w = this.host.clientWidth || 300, h = this.host.clientHeight || 300;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    // en pantallas anchas / bajas ajusta fov para que quepa la figura
    this.camera.fov = w / h < 0.9 ? 36 : 30;
    this.camera.updateProjectionMatrix();
  }

  setView(name) {
    const az = name === 'three' ? (this.anim?.cam?.az ?? 40) : { front: 0, side: 90, back: 180 }[name];
    if (az === undefined) return;
    // camino corto
    let cur = ((this.tgt.az % 360) + 360) % 360;
    let diff = ((az - cur + 540) % 360) - 180;
    this.tgt.az = this.tgt.az + diff;
  }

  load(anim, primary, secondary, names = {}) {
    this._clearProps();
    this.anim = anim;
    this.frames = anim.frames;
    this._buildProps(anim.props || []);
    this.tgt = { ...this.tgt, ...anim.cam, dist: anim.cam.dist };
    this.cam = { ...this.tgt };
    this.t = 0;
    const pc = new THREE.Color(COL.primary), sc = new THREE.Color(COL.secondary), gc = new THREE.Color(COL.muscle);
    for (const [id, m] of Object.entries(this.fig.mus)) {
      if (id === 'tendon') continue;
      const u = m.uniforms;
      let k = 0;
      m.transparent = true;
      if (primary.includes(id)) { u.uColor.value.copy(pc); u.uRim.value = 0.8; u.uAlpha.value = 1; m.transparent = false; k = 1; }
      else if (secondary.includes(id)) { u.uColor.value.copy(sc); u.uRim.value = 0.7; u.uAlpha.value = 0.9; k = 0.5; }
      else { u.uColor.value.copy(gc); u.uRim.value = 0.4; u.uAlpha.value = 0.4; }
      m.needsUpdate = true;
      m.userData.p = k;
      for (const mesh of this.fig.reg[id] || []) mesh.scale.copy(mesh.userData.base).multiplyScalar(k ? 1.06 : 1);
    }
    this._buildLabels(primary, secondary, names);
    this._buildTrail();
    this.pose(sample(this.frames, 0));
    this.start();
  }

  _buildLabels(primary, secondary, names) {
    this.labelsEl?.remove();
    const root = document.createElement('div');
    root.className = 'labels';
    root.innerHTML = '<svg class="lbl-lines"></svg>';
    this.host.appendChild(root);
    this.labelsEl = root;
    this.labelItems = [...primary.map((id) => ({ id, k: 'p' })), ...secondary.map((id) => ({ id, k: 's' }))].map((it) => {
      const el = document.createElement('div');
      el.className = 'lbl ' + it.k;
      el.innerHTML = `<i></i>${names[it.id] || it.id}`;
      root.appendChild(el);
      const line = document.createElementNS('http://www.w3.org/2000/svg', 'path');
      line.setAttribute('class', 'ln ' + it.k);
      const dot = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
      dot.setAttribute('r', '3.2'); dot.setAttribute('class', 'dt ' + it.k);
      root.firstChild.append(line, dot);
      return { ...it, el, line, dot, w: 0 };
    });
  }

  _updateLabels() {
    const items = this.labelItems; if (!items?.length) return;
    const W = this.host.clientWidth, H = this.host.clientHeight;
    if (!W) return;
    const cam = this.camera.position, wp = new V3(), tmp = new V3();
    const side = { L: [], R: [] };
    for (const it of items) {
      let best = null, bd = 1e9;
      for (const m of this.fig.reg[it.id] || []) {
        m.getWorldPosition(wp);
        const d = wp.distanceToSquared(cam);
        if (d < bd) { bd = d; best = wp.clone(); }
      }
      if (!best) { it.el.style.display = 'none'; continue; }
      it.el.style.display = '';
      tmp.copy(best).project(this.camera);
      it.ax = (tmp.x * 0.5 + 0.5) * W; it.ay = (-tmp.y * 0.5 + 0.5) * H;
      it.w = it.w || it.el.offsetWidth;
      (it.ax < W / 2 ? side.L : side.R).push(it);
    }
    const top = 58, bot = H - 66, gap = 30;
    for (const [s, arr] of Object.entries(side)) {
      arr.sort((a, b) => a.ay - b.ay);
      let prev = top - gap;
      for (const it of arr) { it.ly = Math.min(Math.max(it.ay - 12, prev + gap, top), bot); prev = it.ly; }
      // empuja hacia arriba si se pasó del borde inferior
      for (let i = arr.length - 2; i >= 0; i--) if (arr[i].ly > arr[i + 1].ly - gap) arr[i].ly = arr[i + 1].ly - gap;
      for (const it of arr) {
        const left = s === 'L';
        const x = left ? 8 : W - 8 - it.w;
        it.el.style.transform = `translate(${x}px,${it.ly}px)`;
        const ex = left ? x + it.w : x, ey = it.ly + 13;
        const mx = left ? ex + 14 : ex - 14;
        it.line.setAttribute('d', `M${ex},${ey}L${mx},${ey}L${it.ax},${it.ay}`);
        it.dot.setAttribute('cx', it.ax); it.dot.setAttribute('cy', it.ay);
      }
    }
  }

  _buildTrail() {
    if (this.trail) { this.scene.remove(this.trail); this.trail.traverse((o) => o.geometry?.dispose()); this.trail = null; }
    const keys = ['gripL', 'gripR', 'mid', 'feet'];
    const paths = Object.fromEntries(keys.map((k) => [k, []]));
    const steps = 28;
    for (let i = 0; i <= steps; i++) {
      const j = this._apply(sample(this.frames, i / steps));
      for (const k of keys) paths[k].push(j[k].clone());
    }
    const len = (p) => p.reduce((a, v, i) => a + (i ? v.distanceTo(p[i - 1]) : 0), 0);
    const L = Object.fromEntries(keys.map((k) => [k, len(paths[k])]));
    let pick = 'mid';
    const hands = Math.max(L.gripL, L.gripR);
    if (L.mid < 0.8 * hands) pick = L.gripL > L.gripR ? 'gripL' : 'gripR';
    if (L.feet > Math.max(L[pick], 0.25) * 1.2) pick = 'feet';
    const pts = paths[pick];
    if (len(pts) < 0.12) return;
    const g = new THREE.Group();
    const curve = new THREE.CatmullRomCurve3(pts);
    const geo = new THREE.BufferGeometry().setFromPoints(curve.getPoints(80));
    const line = new THREE.Line(geo, new THREE.LineDashedMaterial({ color: '#c8ff4d', dashSize: 0.045, gapSize: 0.03, transparent: true, opacity: 0.9, depthWrite: false, blending: THREE.AdditiveBlending }));
    line.computeLineDistances();
    g.add(line);
    const mat = new THREE.MeshBasicMaterial({ color: '#c8ff4d', transparent: true, opacity: 0.95, depthWrite: false, blending: THREE.AdditiveBlending });
    const end = pts[pts.length - 1], dir = end.clone().sub(pts[pts.length - 3]).normalize();
    const cone = new THREE.Mesh(new THREE.ConeGeometry(0.035, 0.1, 12), mat);
    cone.position.copy(end); cone.quaternion.setFromUnitVectors(new V3(0, 1, 0), dir);
    const s0 = new THREE.Mesh(new THREE.SphereGeometry(0.022, 10, 8), mat); s0.position.copy(pts[0]);
    g.add(cone, s0);
    this.trail = g; this.scene.add(g);
  }

  _clearProps() {
    this._dyn = [];
    for (const c of [...this.propsG.children]) {
      this.propsG.remove(c);
      c.traverse((o) => { if (o.geometry) o.geometry.dispose(); });
    }
  }

  _buildProps(list) {
    const pm = propMat();
    const lm = lineMat();
    const addBox = (d) => {
      const geo = new THREE.BoxGeometry(...d.s);
      const o = new THREE.Group();
      o.add(new THREE.Mesh(geo, pm));
      o.add(new THREE.LineSegments(new THREE.EdgesGeometry(geo), lm));
      return o;
    };
    const orient = (o, d) => { if (d.r) o.rotation.set(d.r[0] * D2R, d.r[1] * D2R, d.r[2] * D2R); };
    const cylGeo = (r, l, ax) => {
      const g = new THREE.CylinderGeometry(r, r, l, 16, 1);
      if (ax === 'x') g.rotateZ(Math.PI / 2); else if (ax === 'z') g.rotateX(Math.PI / 2);
      return g;
    };
    for (const d of list) {
      let o;
      if (d.t === 'box') {
        o = addBox(d); orient(o, d);
        if (d.p) o.position.set(...d.p);
        if (d.f) this._dyn.push((j) => { const v = j[d.f]; o.position.set(v.x + (d.o?.[0] || 0), v.y + (d.o?.[1] || 0), v.z + (d.o?.[2] || 0)); });
      } else if (d.t === 'cyl') {
        const geo = cylGeo(d.r, d.l, d.ax || 'x');
        o = new THREE.Group(); o.add(new THREE.Mesh(geo, pm));
        o.add(new THREE.LineSegments(new THREE.EdgesGeometry(geo, 40), lm));
        orient(o, d);
        if (d.p) o.position.set(...d.p);
        if (d.f) this._dyn.push((j) => { const v = j[d.f]; o.position.set(v.x + (d.o?.[0] || 0), v.y + (d.o?.[1] || 0), v.z + (d.o?.[2] || 0)); });
      } else if (d.t === 'bar') {
        o = new THREE.Group();
        const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 1, 10).rotateZ(Math.PI / 2), pm);
        o.add(bar);
        const plates = [];
        if (d.plates) {
          const half = (typeof d.len === 'number' ? d.len : 1.8) / 2 - 0.17;
          for (const s of [1, -1]) for (const k of [0, 1]) {
            const pg = new THREE.CylinderGeometry(0.2 - k * 0.04, 0.2 - k * 0.04, 0.035, 22).rotateZ(Math.PI / 2);
            const p = new THREE.Group(); p.add(new THREE.Mesh(pg, pm)); p.add(new THREE.LineSegments(new THREE.EdgesGeometry(pg, 30), lm));
            p.position.x = s * (half - k * 0.045); o.add(p); plates.push(p);
          }
        }
        const fixed = typeof d.len === 'number' ? d.len : 0;
        if (d.ends) for (const s of [1, -1]) { const e = new THREE.Mesh(new THREE.SphereGeometry(0.03, 10, 8), pm); e.userData.end = s; o.add(e); }
        this._dyn.push((j) => {
          const a = j.gripL, b = j.gripR;
          const mid = d.at === 'L' ? a : d.at === 'R' ? b : a.clone().add(b).multiplyScalar(0.5);
          o.position.copy(mid);
          const len = fixed || Math.max(0.1, a.distanceTo(b) + 0.08);
          bar.scale.x = len;
          o.children.forEach((c) => { if (c.userData.end) c.position.x = c.userData.end * len / 2; });
        });
      } else if (d.t === 'band' || d.t === 'rod') {
        // varilla / banda elástica entre dos articulaciones (d.a, d.b); d.ext alarga más allá de los extremos
        const mat = d.t === 'band' ? new THREE.MeshBasicMaterial({ color: '#c8ff4d' }) : pm;
        const m = new THREE.Mesh(new THREE.CylinderGeometry(d.r || (d.t === 'band' ? 0.007 : 0.014), d.r || (d.t === 'band' ? 0.007 : 0.014), 1, 8), mat);
        this.propsG.add(m);
        const Y = new V3(0, 1, 0), dir = new V3();
        this._dyn.push((j) => {
          const p = j[d.a], q = j[d.b];
          dir.copy(q).sub(p); const len = dir.length();
          m.position.copy(p).add(q).multiplyScalar(0.5);
          m.scale.y = len + 2 * (d.ext || 0);
          if (len > 1e-4) m.quaternion.setFromUnitVectors(Y, dir.normalize());
        });
        continue;
      } else if (d.t === 'db') {
        const make = () => {
          const g = new THREE.Group();
          const h = new THREE.Mesh(cylGeo(0.016, 0.14, 'x'), pm); g.add(h);
          for (const s of [1, -1]) {
            const hg = new THREE.CylinderGeometry(0.055, 0.055, 0.05, 6).rotateZ(Math.PI / 2);
            const hd = new THREE.Group(); hd.add(new THREE.Mesh(hg, pm)); hd.add(new THREE.LineSegments(new THREE.EdgesGeometry(hg), lm));
            hd.position.x = s * 0.1; g.add(hd);
          }
          if (d.ax === 'z') g.rotation.y = Math.PI / 2; else if (d.ax === 'y') g.rotation.z = Math.PI / 2;
          const w = new THREE.Group(); w.add(g); return w;
        };
        const sides = d.at === 'both' || !d.at ? ['L', 'R'] : [d.at];
        for (const sd of sides) {
          const w = make(); this.propsG.add(w);
          if (d.ax === 'hammer') {
            // agarre neutro: el eje de la mancuerna queda perpendicular al antebrazo, en el plano sagital
            const X = new V3(1, 0, 0), f = new V3(), bb = new V3();
            this._dyn.push((j) => {
              const g = sd === 'L' ? j.gripL : j.gripR, e = sd === 'L' ? j.elbowL : j.elbowR;
              w.position.copy(g);
              f.copy(g).sub(e).normalize(); bb.set(0, -f.z, f.y).normalize();
              w.quaternion.setFromUnitVectors(X, bb);
            });
          } else this._dyn.push((j) => w.position.copy(sd === 'L' ? j.gripL : j.gripR));
        }
        continue;
      } else if (d.t === 'cable') {
        const targets = d.to === 'both' ? ['gripL', 'gripR'] : [d.to === 'L' ? 'gripL' : d.to === 'R' ? 'gripR' : 'mid'];
        const a = new V3(...d.a);
        for (const tn of targets) {
          const geo = new THREE.BufferGeometry().setFromPoints([a, a]);
          const line = new THREE.Line(geo, new THREE.LineBasicMaterial({ color: '#c9d4ff', transparent: true, opacity: 0.55, depthWrite: false, blending: THREE.AdditiveBlending }));
          line.frustumCulled = false;
          this.propsG.add(line);
          this._dyn.push((j) => { const p = geo.attributes.position; p.setXYZ(0, a.x, a.y, a.z); const t = j[tn]; p.setXYZ(1, t.x, t.y, t.z); p.needsUpdate = true; });
        }
        const pl = new THREE.Mesh(new THREE.TorusGeometry(0.04, 0.008, 8, 20), pm);
        pl.position.copy(a); pl.rotation.y = Math.PI / 2; this.propsG.add(pl);
        continue;
      }
      if (o) this.propsG.add(o);
    }
  }

  pose(s) { this.joints = this._apply(s); for (const f of this._dyn || []) f(this.joints); }

  _apply(s) {
    const { g, limbs } = this.fig;
    const Mp = new THREE.Matrix4().compose(new V3(...s.r), new THREE.Quaternion().setFromEuler(new THREE.Euler(s.rr[0] * D2R, s.rr[1] * D2R, s.rr[2] * D2R, 'XYZ')), new V3(1, 1, 1));
    const Mw = mul(Mp, T4(0, L.waist, 0), RY(s.tw), RX(s.w));
    const Mc = mul(Mw, T4(0, L.chest, 0), RX(s.c));
    const Mn = mul(Mc, T4(0, L.neck, 0), RX(s.n));
    setM(g.P, Mp); setM(g.W, Mw); setM(g.C, Mc); setM(g.N, Mn);
    const j = { root: new V3(...s.r), head: pt(Mn, 0, 0.16, 0.01), chest: pt(Mc, 0, 0.14, 0) };
    const yaw = s.rr[1];

    for (const [side, sx] of [['L', 1], ['R', -1]]) {
      const lb = limbs[side];
      // brazo
      const S = pt(Mc, sx * L.shX, L.shY, 0);
      const h = s['h' + side];
      let T;
      if (s.hm === 1) T = pt(Mc, h[0], h[1], h[2]);
      else if (s.hm === 2) T = new V3(s.r[0] + h[0], s.r[1] + h[1], s.r[2] + h[2]);
      else T = new V3(...h);
      const pole = new V3(...s['p' + side]);
      const r1 = ik(S, T, L.upper, L.fore + L.grip, pole);
      const fd = r1.T.clone().sub(r1.E).normalize();
      const Wr = T.clone().sub(fd.clone().multiplyScalar(L.grip));
      const r2 = ik(S, Wr, L.upper, L.fore, pole);
      const hinge = new V3().crossVectors(r2.dir, r2.pn);
      const m = new THREE.Matrix4();
      setM(lb.ua, segMatrix(S, r2.E, hinge, m));
      setM(lb.fa, segMatrix(r2.E, r2.T, hinge, m));
      const fdir = r2.T.clone().sub(r2.E).normalize();
      j['grip' + side] = r2.T.clone().add(fdir.multiplyScalar(L.grip));
      j['elbow' + side] = r2.E;
      j['sh' + side] = S.clone();

      // pierna
      const H = pt(Mp, sx * L.hipX, L.hipY, 0);
      const A = new V3(...s['f' + side]);
      const kp = new V3(...s['k' + side]);
      const r3 = ik(H, A, L.thigh, L.shin, kp);
      const hg = new V3().crossVectors(r3.pn, r3.dir);
      setM(lb.th, segMatrix(H, r3.E, hg, m));
      setM(lb.sh, segMatrix(r3.E, r3.T, hg, m));
      const Mf = mul(T4(r3.T.x, r3.T.y, r3.T.z), RY(yaw + sx * 10), RX(-s['pt' + side]));
      setM(lb.ft, Mf);
      j['ankle' + side] = r3.T.clone();
      j['knee' + side] = r3.E;
    }
    j.mid = j.gripL.clone().add(j.gripR).multiplyScalar(0.5);
    j.feet = j.ankleL.clone().add(j.ankleR).multiplyScalar(0.5);
    return j;
  }

  start() { if (!this._raf) { this._last = performance.now(); this._raf = requestAnimationFrame(this._loop); } }
  stop() { cancelAnimationFrame(this._raf); this._raf = 0; }

  // lento arriba: 1.5s, pausa .4, baja: 2.5s, pausa .4
  static CYCLE = [1.5, 0.4, 2.5, 0.4];

  _u(t) {
    const [a, b, c, d] = Viewer.CYCLE;
    const T = a + b + c + d;
    t = ((t % T) + T) % T;
    const ease = (x) => 0.5 - 0.5 * Math.cos(Math.PI * x);
    if (t < a) return ease(t / a);
    if (t < a + b) return 1;
    if (t < a + b + c) return 1 - ease((t - a - b) / c);
    return 0;
  }

  freeze(u) { this.frozen = u; this._render(0); }
  unfreeze() { this.frozen = null; }

  _loop(now) {
    this._raf = requestAnimationFrame(this._loop);
    const dt = Math.min(0.05, (now - this._last) / 1000);
    this._last = now;
    this._render(dt);
  }

  _render(dt) {
    if (this.playing && this.frozen == null) this.t += dt * this.speed;
    const u = this.frozen != null ? this.frozen : this._u(this.t);
    U.uTime.value += dt;
    if (this.frames) this.pose(sample(this.frames, u));
    // pulso de músculos
    const pulse = 0.88 + 0.12 * Math.sin(U.uTime.value * 3);
    for (const m of Object.values(this.fig.mus)) m.uniforms.uGlow.value = m.userData.p ? pulse : 1;
    // cámara
    const k = 1 - Math.pow(0.0008, dt || 1);
    for (const key of ['az', 'el', 'dist', 'ty']) this.cam[key] += (this.tgt[key] - this.cam[key]) * (dt ? k : 1);
    const az = this.cam.az * D2R, el = this.cam.el * D2R;
    const c = this.camera;
    c.position.set(Math.sin(az) * Math.cos(el) * this.cam.dist, this.cam.ty + Math.sin(el) * this.cam.dist, Math.cos(az) * Math.cos(el) * this.cam.dist);
    c.lookAt(0, this.cam.ty - 0.04 * this.cam.dist, 0);
    U.uCam.value = this.cam.dist;
    this.renderer.render(this.scene, c);
    this._updateLabels();
  }

  dispose() { this.labelsEl?.remove(); this.stop(); this._ro.disconnect(); this.renderer.dispose(); this.renderer.domElement.remove(); }
}
