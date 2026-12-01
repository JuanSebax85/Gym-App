// Animaciones de cada ejercicio: keyframes de pose (IK) + utilería (barras, bancos, poleas).
// Mundo: y arriba, la figura mira a +z. "L" = lado +x. Una clave sin sufijo se espeja a ambos lados.
// Claves: r (cadera), rr (rotación cadera, grados), w/c (flexión cintura/pecho), n (cuello),
// h/hp (mano y polo del codo), f/kn (tobillo y polo de la rodilla), pt (punta del pie arriba, grados),
// hm (0 mundo · 1 relativo al pecho · 2 relativo a la cadera)

const D2R = Math.PI / 180;
const mir = (v) => [-v[0], v[1], v[2]];
const BASE = {
  r: [0, 0.945, 0], rr: [0, 0, 0], w: 0, c: 0, n: 0, tw: 0, hm: 0,
  hL: [0.25, 0.82, 0], hR: [-0.25, 0.82, 0], pL: [0.1, 0, -1], pR: [-0.1, 0, -1],
  fL: [0.14, 0.08, 0], fR: [-0.14, 0.08, 0], kL: [0.05, 0.1, 1], kR: [-0.05, 0.1, 1], ptL: 0, ptR: 0,
};
const SPEC = [['r', 3], ['rr', 3], ['w', 1], ['c', 1], ['n', 1], ['tw', 1], ['hm', 1], ['hL', 3], ['hR', 3],
  ['pL', 3], ['pR', 3], ['fL', 3], ['fR', 3], ['kL', 3], ['kR', 3], ['ptL', 1], ['ptR', 1]];

function applyKeys(st, k) {
  for (const [key, v] of Object.entries(k)) {
    if (key === 'h') { st.hL = [...v]; st.hR = mir(v); }
    else if (key === 'hp') { st.pL = [...v]; st.pR = mir(v); }
    else if (key === 'f') { st.fL = [...v]; st.fR = mir(v); }
    else if (key === 'kn') { st.kL = [...v]; st.kR = mir(v); }
    else if (key === 'pt') { st.ptL = v; st.ptR = v; }
    else st[key] = Array.isArray(v) ? [...v] : v;
  }
}
function flat(st) {
  const out = [];
  for (const [k, n] of SPEC) { if (n === 1) out.push(st[k]); else out.push(...st[k]); }
  return Float32Array.from(out);
}
function unflat(a) {
  const st = {}; let i = 0;
  for (const [k, n] of SPEC) { if (n === 1) st[k] = a[i++]; else { st[k] = [a[i], a[i + 1], a[i + 2]]; i += 3; } }
  st.hm = Math.round(st.hm);
  return st;
}

export function sample(frames, u) {
  const N = frames.length;
  const out = new Float32Array(frames[0].length);
  if (N === 1) return unflat(frames[0]);
  const x = Math.min(Math.max(u, 0), 1) * (N - 1);
  const i = Math.min(Math.floor(x), N - 2);
  const t = x - i;
  if (N === 2) {
    for (let k = 0; k < out.length; k++) out[k] = frames[0][k] + (frames[1][k] - frames[0][k]) * t;
  } else {
    const p0 = frames[Math.max(i - 1, 0)], p1 = frames[i], p2 = frames[i + 1], p3 = frames[Math.min(i + 2, N - 1)];
    const t2 = t * t, t3 = t2 * t;
    for (let k = 0; k < out.length; k++) {
      out[k] = 0.5 * ((2 * p1[k]) + (-p0[k] + p2[k]) * t + (2 * p0[k] - 5 * p1[k] + 4 * p2[k] - p3[k]) * t2 + (-p0[k] + 3 * p1[k] - 3 * p2[k] + p3[k]) * t3);
    }
  }
  return unflat(out);
}

// ---------- utilidades de montaje ----------
const SEATH = 0.46;
const seatBase = (h = SEATH) => ({ r: [0, h + 0.09, 0], f: [0.17, 0.09, 0.46], kn: [0.1, 1, 0.5], h: [0.25, 0.7, 0.2] });
const seatProps = (h = SEATH, back = true) => [
  { t: 'box', p: [0, h - 0.035, 0.0], s: [0.4, 0.07, 0.46] },
  ...(back ? [{ t: 'box', p: [0, 0.98, -0.17], s: [0.42, 0.95, 0.07] }] : []),
  { t: 'box', p: [0, (h - 0.07) / 2, -0.02], s: [0.1, h - 0.07, 0.1] },
];
const column = (x, z, h = 2.3, w = 0.12) => ({ t: 'box', p: [x, h / 2, z], s: [w, h, w] });
const lyingBase = (top) => ({ r: [0, top + 0.1, 0], rr: [-90, 0, 0], f: [0.27, 0.09, 0.44], kn: [0.2, 1, 0.3] });
const benchProps = (top = 0.45, zc = -0.1, len = 1.55) => [
  { t: 'box', p: [0, top - 0.05, zc], s: [0.32, 0.1, len] },
  { t: 'box', p: [0, (top - 0.1) / 2, zc - len / 2 + 0.12], s: [0.07, top - 0.1, 0.07] },
  { t: 'box', p: [0, (top - 0.1) / 2, zc + len / 2 - 0.12], s: [0.07, top - 0.1, 0.07] },
];
const CAM = {
  stand: { az: 42, el: 8, dist: 4.2, ty: 0.92 },
  standBack: { az: 148, el: 8, dist: 4.2, ty: 0.92 },
  seat: { az: 46, el: 9, dist: 4.1, ty: 0.9 },
  seatBack: { az: 150, el: 9, dist: 4.3, ty: 1.0 },
  lie: { az: 52, el: 24, dist: 4.2, ty: 0.62 },
};
const DB = { t: 'db', at: 'both', ax: 'x' };

// ---------- ejercicios ----------
const defs = {
  press_banca_smith: {
    cam: CAM.lie,
    frames: [
      { ...lyingBase(0.45), h: [0.3, 0.72, -0.42], hp: [0.6, -0.7, 0.3] },
      { h: [0.3, 1.14, -0.42] },
    ],
    props: [
      ...benchProps(),
      { t: 'cyl', ax: 'y', r: 0.02, l: 2.35, p: [0.88, 1.18, -0.42] },
      { t: 'cyl', ax: 'y', r: 0.02, l: 2.35, p: [-0.88, 1.18, -0.42] },
      { t: 'bar', len: 1.7, ends: true },
    ],
  },
  jalon_pecho: {
    cam: CAM.seatBack,
    frames: [
      { ...seatBase(), rr: [-8, 0, 0], n: 8, h: [0.42, 1.58, 0], hp: [0.6, 0, -0.5] },
      { h: [0.42, 1.27, 0.12], hp: [0.4, -1, -0.6] },
    ],
    props: [
      ...seatProps(SEATH, false),
      { t: 'box', p: [0, 0.69, 0.3], s: [0.46, 0.1, 0.28] },
      { t: 'cable', a: [0, 2.4, -0.05], to: 'both' },
      { t: 'bar', len: 1.2, ends: true },
      column(0, -0.25, 2.5, 0.1),
    ],
  },
  press_militar_mancuernas: {
    cam: CAM.seat,
    frames: [
      { ...seatBase(), h: [0.4, 1.3, 0.06], hp: [0.8, -0.8, -0.2] },
      { h: [0.23, 1.63, 0.02], hp: [0.5, 0, 0.3] },
    ],
    props: [...seatProps(), DB],
  },
  remo_maquina: {
    cam: CAM.seatBack,
    frames: [
      { ...seatBase(), rr: [6, 0, 0], h: [0.17, 1.0, 0.54], hp: [0.4, -0.5, -1] },
      { h: [0.2, 1.0, 0.18], hp: [0.5, -0.2, -1] },
    ],
    props: [
      ...seatProps(SEATH, false),
      { t: 'box', p: [0, 1.02, 0.22], s: [0.36, 0.42, 0.08] },
      { t: 'cable', a: [0, 1.0, 1.0], to: 'both' },
      { t: 'bar', at: 'L', len: 0.14 }, { t: 'bar', at: 'R', len: 0.14 },
      column(0, 1.05, 1.9),
    ],
  },
  elevaciones_laterales: {
    // arco de radio ~0.58 m alrededor del hombro (y = 1.45): de 8° a ~92° de abducción, plano escapular
    cam: CAM.stand,
    frames: [
      { h: [0.28, 0.88, 0.07], hp: [0.3, -1, -0.5] },
      { h: [0.53, 0.98, 0.08] },
      { h: [0.73, 1.2, 0.08] },
      { h: [0.78, 1.47, 0.07] },
    ],
    props: [{ t: 'db', at: 'both', ax: 'z' }],
  },
  curl_mancuernas: {
    cam: CAM.stand,
    frames: [
      { h: [0.21, 0.84, 0.05], hp: [0, -1, -0.3] },
      { h: [0.21, 0.99, 0.29] },
      { h: [0.21, 1.15, 0.33] },
      { h: [0.21, 1.38, 0.22] },
    ],
    props: [DB],
  },
  triceps_polea_barra: {
    cam: CAM.stand,
    frames: [
      { w: 6, h: [0.17, 1.04, 0.3], hp: [0.3, 0, -1] },
      { h: [0.17, 0.7, 0.1] },
    ],
    props: [{ t: 'cable', a: [0, 2.3, 0.6], to: 'mid' }, { t: 'bar', len: 0.5 }, column(0, 0.65, 2.3)],
  },
  sentadilla_smith: {
    cam: { ...CAM.stand, az: 70 },
    frames: [
      { r: [0, 0.945, 0], f: [0.17, 0.08, 0.12], kn: [0.1, 0.1, 1], hm: 1, h: [0.36, 0.3, -0.12], hp: [0.2, -1, -0.3] },
      { r: [0, 0.62, -0.15], rr: [28, 0, 0], n: -8 },
    ],
    props: [
      { t: 'cyl', ax: 'y', r: 0.02, l: 2.4, p: [0.9, 1.2, -0.12] },
      { t: 'cyl', ax: 'y', r: 0.02, l: 2.4, p: [-0.9, 1.2, -0.12] },
      { t: 'bar', len: 1.9, plates: true },
    ],
  },
  prensa_piernas: {
    cam: { az: 62, el: 12, dist: 4.7, ty: 0.85 },
    frames: [
      { r: [0, 0.529, -0.021], rr: [-135, 0, 0], f: [0.2, 1.137, 0.191], pt: 135, kn: [0.3, 0.7, -0.7], h: [0.32, 0.5, -0.1], hp: [0.4, -0.5, 0.3] },
      { f: [0.2, 1.242, 0.41] },
    ],
    props: [
      { t: 'box', p: [0, 0.218, -0.134], s: [0.45, 0.08, 1.6], r: [-45, 0, 0] },
      { t: 'box', f: 'feet', o: [0, 0.07, 0.07], s: [0.7, 0.55, 0.05], r: [-45, 0, 0] },
      { t: 'box', p: [0.38, 0.5, 0.35], s: [0.05, 0.05, 1.4], r: [-45, 0, 0] },
      { t: 'box', p: [-0.38, 0.5, 0.35], s: [0.05, 0.05, 1.4], r: [-45, 0, 0] },
    ],
  },
  sentadilla_bulgara: {
    // pie de atrás (empeine) sobre el banco; la rodilla de atrás queda colgando por debajo y delante del banco
    cam: { ...CAM.stand, az: 75 },
    frames: [
      { r: [0, 0.82, 0], fL: [0.13, 0.08, 0.42], fR: [-0.13, 0.52, -0.55], ptR: -70, kL: [0.05, 0.1, 1], kR: [-0.05, -1, 0.1], hm: 2, h: [0.27, -0.12, 0.02], hp: [0.1, 0, -1] },
      { r: [0, 0.58, 0.14], h: [0.27, -0.12, 0.0] },
    ],
    props: [
      DB,
      { t: 'box', p: [-0.13, 0.4, -0.72], s: [0.35, 0.1, 0.7] },
      { t: 'box', p: [-0.13, 0.175, -0.42], s: [0.07, 0.35, 0.07] },
      { t: 'box', p: [-0.13, 0.175, -1.02], s: [0.07, 0.35, 0.07] },
    ],
  },
  extension_cuadriceps: {
    cam: { ...CAM.seat, az: 75 },
    frames: [
      { ...seatBase(), f: [0.12, 0.13, 0.45], kn: [0.1, 1, 0.2], h: [0.22, 0.66, 0.15], hp: [0.3, -0.3, -1] },
      { f: [0.12, 0.6, 0.81], pt: 25 },
    ],
    props: [...seatProps(), { t: 'cyl', ax: 'x', r: 0.04, l: 0.4, f: 'feet', o: [0, 0.0, 0.04] }],
  },
  curl_femoral_sentado: {
    cam: { ...CAM.seat, az: 75 },
    frames: [
      { ...seatBase(), f: [0.12, 0.56, 0.8], kn: [0.1, 1, 0.2], h: [0.22, 0.66, 0.15], hp: [0.3, -0.3, -1] },
      { f: [0.12, 0.16, 0.4] },
    ],
    props: [...seatProps(), { t: 'box', p: [0, 0.69, 0.3], s: [0.36, 0.07, 0.3] }, { t: 'cyl', ax: 'x', r: 0.04, l: 0.4, f: 'feet', o: [0, -0.06, 0] }],
  },
  pantorrillas: {
    cam: { ...CAM.stand, az: 70, dist: 4.1, ty: 0.98 },
    frames: [
      { r: [0, 0.98, 0], f: [0.14, 0.12, 0], pt: 10, hm: 2, h: [0.26, -0.12, 0.0], hp: [0.1, 0, -1] },
      { r: [0, 1.085, 0], f: [0.14, 0.23, 0], pt: -45 },
    ],
    props: [DB, { t: 'box', p: [0, 0.04, 0.12], s: [0.6, 0.08, 0.26] }],
  },
  press_inclinado_mancuernas: {
    cam: { az: 50, el: 14, dist: 4.1, ty: 0.8 },
    frames: [
      { r: [0, 0.5, 0], rr: [-60, 0, 0], f: [0.25, 0.09, 0.45], kn: [0.2, 1, 0.4], h: [0.3, 0.9, -0.3], hp: [0.6, -0.7, 0.3] },
      { h: [0.22, 1.31, -0.4] },
    ],
    props: [
      DB,
      { t: 'box', p: [0, 0.4, 0.05], s: [0.32, 0.08, 0.4] },
      { t: 'box', p: [0, 0.604, -0.46], s: [0.32, 0.07, 0.95], r: [30, 0, 0] },
      { t: 'box', p: [0, 0.2, -0.05], s: [0.07, 0.4, 0.07] },
    ],
  },
  press_pecho_maquina: {
    cam: CAM.seat,
    frames: [
      { ...seatBase(), h: [0.26, 1.02, 0.14], hp: [0.7, -0.5, -0.4] },
      { h: [0.2, 1.02, 0.58], hp: [0.3, -1, -0.1] },
    ],
    props: [
      ...seatProps(),
      { t: 'bar', at: 'L', len: 0.14 }, { t: 'bar', at: 'R', len: 0.14 },
      { t: 'cable', a: [0.55, 1.02, -0.05], to: 'L' }, { t: 'cable', a: [-0.55, 1.02, -0.05], to: 'R' },
    ],
  },
  peck_deck: {
    cam: { ...CAM.seat, az: 30, el: 18 },
    frames: [
      { ...seatBase(), hL: [0.74, 1.1, 0.0], hR: [-0.74, 1.1, 0.0], hp: [0.2, -0.2, -1] },
      { h: [0.1, 1.1, 0.55], hp: [0.8, -0.4, -0.3] },
    ],
    props: [
      ...seatProps(),
      { t: 'cyl', ax: 'y', r: 0.04, l: 0.34, f: 'gripL', o: [0, 0, 0] },
      { t: 'cyl', ax: 'y', r: 0.04, l: 0.34, f: 'gripR', o: [0, 0, 0] },
    ],
  },
  press_hombro_maquina: {
    cam: CAM.seat,
    frames: [
      { ...seatBase(), h: [0.3, 1.28, 0.12], hp: [0.8, -0.8, -0.2] },
      { h: [0.2, 1.63, 0.02], hp: [0.5, 0, 0.3] },
    ],
    props: [...seatProps(), { t: 'bar', at: 'L', len: 0.14 }, { t: 'bar', at: 'R', len: 0.14 }],
  },
  elevaciones_laterales_polea: {
    // brazo izquierdo trabaja: el cable viene de la columna derecha y cruza el cuerpo; arco de 0.58 m alrededor del hombro
    cam: { ...CAM.stand, az: 28 },
    frames: [
      { hL: [0.08, 0.88, 0.12], hR: [-0.35, 1.15, 0.15], pL: [0.1, 0, -1], pR: [-0.3, -0.2, -1] },
      { hL: [0.45, 0.92, 0.1], pL: [0.4, -1, -0.4] },
      { hL: [0.7, 1.16, 0.08] },
      { hL: [0.78, 1.47, 0.07] },
    ],
    props: [column(-0.58, 0.1, 2.0), { t: 'cable', a: [-0.5, 0.2, 0.1], to: 'L' }, { t: 'bar', at: 'L', len: 0.12 }],
  },
  triceps_cuerda: {
    cam: CAM.stand,
    frames: [
      { w: 6, h: [0.07, 1.04, 0.3], hp: [0.3, 0, -1] },
      { h: [0.21, 0.7, 0.1] },
    ],
    props: [{ t: 'cable', a: [0, 2.3, 0.6], to: 'mid' }, { t: 'bar', ends: true }, column(0, 0.65, 2.3)],
  },
  triceps_sobre_cabeza: {
    cam: { ...CAM.stand, az: 70, dist: 4.4, ty: 1.0 },
    frames: [
      { w: 8, h: [0.1, 1.5, -0.2], hp: [0, 1, 0.2] },
      { h: [0.12, 1.99, 0.14], hp: [0, 0.2, 1] },
    ],
    props: [{ t: 'cable', a: [0, 2.3, -0.6], to: 'mid' }, { t: 'bar', ends: true }, column(0, -0.65, 2.3)],
  },
  jalon_cerrado_v: {
    cam: CAM.seatBack,
    frames: [
      { ...seatBase(), rr: [-10, 0, 0], n: 8, h: [0.1, 1.6, 0.0], hp: [0.3, 0, -0.6] },
      { h: [0.09, 1.32, 0.18], hp: [0.3, -0.7, -0.5] },
      { h: [0.09, 1.0, 0.2], hp: [0.2, -1, -0.4] },
    ],
    props: [
      ...seatProps(SEATH, false),
      { t: 'box', p: [0, 0.69, 0.3], s: [0.46, 0.1, 0.28] },
      { t: 'cable', a: [0, 2.4, -0.05], to: 'mid' },
      { t: 'bar', len: 0.24, ends: true },
      column(0, -0.25, 2.5, 0.1),
    ],
  },
  remo_mancuerna: {
    cam: { az: 70, el: 12, dist: 4.0, ty: 0.7 },
    frames: [
      { r: [0, 0.8, -0.12], rr: [72, 0, 0], n: -30, fL: [0.2, 0.08, -0.3], fR: [-0.22, 0.08, 0.2], kL: [0.1, 0.3, 1], kR: [-0.1, 0.3, 1],
        hL: [0.23, 0.4, 0.4], hR: [-0.3, 0.5, 0.5], pL: [0, 0, -1], pR: [-0.2, 0, -1] },
      { hL: [0.25, 0.66, 0.24], pL: [0.2, 0.1, -1] },
      { hL: [0.25, 0.87, 0.03], pL: [0.2, 0.15, -1] },
    ],
    props: [{ t: 'db', at: 'L', ax: 'z' }, { t: 'box', p: [-0.32, 0.41, 0.3], s: [0.3, 0.1, 1.0] }, { t: 'box', p: [-0.32, 0.18, 0.7], s: [0.07, 0.36, 0.07] }, { t: 'box', p: [-0.32, 0.18, -0.1], s: [0.07, 0.36, 0.07] }],
  },
  remo_polea: {
    cam: CAM.seatBack,
    frames: [
      { ...seatBase(), w: 12, f: [0.16, 0.2, 0.55], pt: 55, h: [0.1, 0.8, 0.55], hp: [0.4, -0.2, -1] },
      { w: -4, h: [0.12, 0.8, 0.14] },
    ],
    props: [
      ...seatProps(SEATH, false),
      { t: 'box', p: [0, 0.33, 0.66], s: [0.5, 0.5, 0.04], r: [-20, 0, 0] },
      { t: 'cable', a: [0, 0.8, 1.9], to: 'mid' },
      { t: 'bar', len: 0.22, ends: true },
    ],
  },
  pullover_polea: {
    // brazos rectos: la mano describe un arco de ~0.6 m alrededor del hombro (1.42, 0.18)
    cam: { ...CAM.stand, az: 70 },
    frames: [
      { w: 24, kn: [0.05, 0.1, 1], h: [0.1, 1.88, 0.56], hp: [0.5, -0.5, 0] },
      { h: [0.12, 1.52, 0.77] },
      { h: [0.12, 1.12, 0.7] },
      { h: [0.12, 0.88, 0.43] },
      { h: [0.12, 0.82, 0.2] },
    ],
    props: [{ t: 'cable', a: [0, 2.35, 0.5], to: 'mid' }, { t: 'bar', len: 0.5, ends: true }, column(0, 0.55, 2.35)],
  },
  face_pull: {
    cam: { ...CAM.standBack, az: 130, el: 14 },
    frames: [
      { rr: [-4, 0, 0], h: [0.1, 1.46, 0.54], hp: [0.3, 0, -1] },
      { h: [0.22, 1.52, 0.12], hp: [1, 0.1, -0.3] },
    ],
    props: [{ t: 'cable', a: [0, 1.5, 1.5], to: 'mid' }, { t: 'bar', ends: true }, column(0, 1.55, 2.0, 0.15)],
  },
  curl_polea_baja: {
    cam: { ...CAM.stand, az: 62 },
    frames: [
      { h: [0.12, 0.84, 0.05], hp: [0, -1, -0.3] },
      { h: [0.12, 0.99, 0.29] },
      { h: [0.12, 1.15, 0.33] },
      { h: [0.12, 1.38, 0.22] },
    ],
    props: [{ t: 'cable', a: [0, 0.15, 0.9], to: 'mid' }, { t: 'bar', len: 0.45, ends: true }, { t: 'box', p: [0, 0.3, 0.95], s: [0.2, 0.6, 0.2] }],
  },
  curl_martillo: {
    cam: CAM.stand,
    frames: [
      { h: [0.2, 0.84, 0.05], hp: [0, -1, -0.3] },
      { h: [0.2, 0.99, 0.29] },
      { h: [0.2, 1.15, 0.33] },
      { h: [0.2, 1.38, 0.22] },
    ],
    props: [{ t: 'db', at: 'both', ax: 'hammer' }],
  },
  peso_muerto_rumano: {
    cam: { ...CAM.standBack, az: 70, dist: 4.2 },
    frames: [
      { r: [0, 0.945, 0], f: [0.14, 0.08, 0], kn: [0.05, 0.1, 1], h: [0.26, 0.86, 0.14], hp: [0.2, 0, -1] },
      { r: [0, 0.84, -0.27], rr: [68, 0, 0], n: -25, h: [0.26, 0.5, 0.17] },
    ],
    props: [{ t: 'bar', len: 1.7, plates: true }],
  },
  hip_thrust: {
    cam: { az: 70, el: 14, dist: 4.2, ty: 0.6 },
    frames: [
      { r: [0, 0.26, 0.06], rr: [-52, 0, 0], f: [0.19, 0.08, 0.42], kn: [0.1, 1, 0.3], hm: 2, h: [0.34, 0.14, 0.02], hp: [0.5, -0.5, 0] },
      { r: [0, 0.52, 0], rr: [-82, 0, 0] },
    ],
    props: [
      ...benchProps(0.47, -0.75, 0.6),
      { t: 'bar', len: 1.7, plates: true },
    ],
  },
  zancadas: {
    cam: { ...CAM.stand, az: 75, dist: 4.2 },
    frames: [
      { fL: [0.12, 0.08, 0], fR: [-0.12, 0.08, 0], hm: 2, h: [0.26, -0.12, 0], hp: [0.1, 0, -1] },
      { r: [0, 0.6, 0.18], fL: [0.12, 0.08, 0.62], fR: [-0.12, 0.32, -0.3], ptR: -60, kL: [0, 0.2, 1], kR: [0, -0.8, 0.6] },
    ],
    props: [DB],
  },
  curl_femoral_acostado: {
    cam: { az: 62, el: 20, dist: 4.4, ty: 0.6 },
    frames: [
      { r: [0, 0.55, 0], rr: [90, 0, 0], f: [0.1, 0.56, -0.84], kn: [0, -1, 0], h: [0.2, 0.56, 0.8], hp: [0.5, -0.2, -0.2] },
      { f: [0.1, 0.95, -0.33] },
    ],
    props: [
      ...benchProps(0.45, 0.0, 1.7),
      { t: 'cyl', ax: 'x', r: 0.04, l: 0.4, f: 'feet', o: [0, 0.07, 0] },
    ],
  },
  abductores: {
    cam: { ...CAM.seat, az: 20, el: 14 },
    frames: [
      { ...seatBase(), w: 10, f: [0.16, 0.09, 0.44], kn: [0, 1, 0.5], h: [0.26, 0.7, 0.22], hp: [0.3, -0.5, -1] },
      { f: [0.42, 0.09, 0.36], kn: [0.7, 1, 0.3] },
    ],
    props: [
      ...seatProps(),
      { t: 'box', f: 'kneeL', o: [0.09, 0, 0], s: [0.07, 0.2, 0.2] },
      { t: 'box', f: 'kneeR', o: [-0.09, 0, 0], s: [0.07, 0.2, 0.2] },
    ],
  },
  crunch_polea: {
    cam: { ...CAM.stand, az: 70, ty: 0.75 },
    frames: [
      { r: [0, 0.53, 0.1], f: [0.1, 0.08, -0.33], pt: -70, kn: [0, 0, 1], w: 10, hm: 1, h: [0.1, 0.5, 0.14], hp: [0.2, -0.5, 0.7] },
      { w: 50, c: 30, hp: [0.2, -1, 0.1] },
    ],
    props: [{ t: 'cable', a: [0, 2.3, 0.5], to: 'mid' }, { t: 'bar', ends: true }, column(0, 0.55, 2.3)],
  },
  // ================= Calentamientos =================
  marcha: {
    cam: { az: 50, el: 8, dist: 4.2, ty: 0.92 },
    frames: [
      { fL: [0.12, 0.55, 0.28], fR: [-0.12, 0.08, 0], kL: [0.05, 0.1, 1], kR: [-0.05, 0.1, 1],
        hL: [0.22, 1.12, -0.22], pL: [0.1, -0.3, -1], hR: [-0.22, 1.18, 0.38], pR: [-0.1, -1, 0] },
      { fL: [0.12, 0.08, 0], fR: [-0.12, 0.55, 0.28],
        hL: [0.22, 1.18, 0.38], pL: [0.1, -1, 0], hR: [-0.22, 1.12, -0.22], pR: [-0.1, -0.3, -1] },
    ],
    props: [],
  },
  circulos_brazos: {
    cam: { az: 62, el: 8, dist: 4.3, ty: 0.95 },
    frames: [0, 45, 90, 135, 180, 225, 270, 315, 360].map((a, i) => ({
      h: [0.75, +(1.45 + 0.14 * Math.cos(a * D2R)).toFixed(3), +(0.14 * Math.sin(a * D2R)).toFixed(3)],
      ...(i === 0 ? { hp: [0, -1, -0.2] } : {}),
    })),
    props: [],
  },
  rotacion_toracica: {
    cam: { az: 30, el: 28, dist: 4.0, ty: 1.0 },
    frames: [
      { tw: -45, hm: 1, hL: [-0.1, 0.22, 0.15], hR: [0.1, 0.18, 0.17], pL: [0, -0.5, 1], pR: [0, -0.5, 1] },
      { tw: 45 },
    ],
    props: [],
  },
  retraccion_banda: {
    cam: { az: 40, el: 12, dist: 4.3, ty: 1.0 },
    frames: [
      { h: [0.2, 1.45, 0.58], hp: [0, -1, 0] },
      { h: [0.57, 1.45, 0.44] },
      { h: [0.78, 1.45, 0.1] },
    ],
    props: [{ t: 'band', a: 'gripL', b: 'gripR' }],
  },
  rotacion_externa: {
    cam: { az: 25, el: 12, dist: 4.2, ty: 1.0 },
    frames: [
      { h: [0.06, 1.16, 0.3], hp: [0, -1, -0.05] },
      { h: [0.49, 1.16, 0.165] },
    ],
    props: [{ t: 'band', a: 'gripL', b: 'gripR' }],
  },
  sentadilla_profunda: {
    cam: { az: 75, el: 8, dist: 4.2, ty: 0.85 },
    frames: [
      { r: [0, 0.945, 0], f: [0.16, 0.08, 0.08], kn: [0.15, 0.1, 1], hm: 1, h: [0.07, 0.12, 0.22], hp: [0.3, -1, 0] },
      { r: [0, 0.44, -0.24], rr: [36, 0, 0], n: -10 },
    ],
    props: [],
  },
  rodilla_pared: {
    cam: { az: 80, el: 8, dist: 4.3, ty: 0.85 },
    frames: [
      { r: [0, 0.945, -0.02], fL: [0.12, 0.08, 0.25], fR: [-0.12, 0.08, -0.3], kL: [0.05, 0.1, 1], kR: [-0.05, 0.1, 1],
        h: [0.2, 1.3, 0.62], hp: [0.3, -1, -0.2] },
      { r: [0, 0.89, 0.22] },
    ],
    props: [{ t: 'box', p: [0, 0.9, 0.69], s: [1.0, 1.8, 0.06] }],
  },
  caminata_lateral: {
    cam: { az: 22, el: 10, dist: 4.2, ty: 0.8 },
    frames: [
      { r: [0, 0.78, 0], rr: [14, 0, 0], fL: [0.15, 0.08, 0.05], fR: [-0.15, 0.08, 0.05], kn: [0.3, 0.1, 1], hm: 1, h: [0.07, 0.14, 0.2], hp: [0.3, -1, 0] },
      { r: [0.1, 0.78, 0], fL: [0.44, 0.08, 0.05] },
    ],
    props: [{ t: 'band', a: 'kneeL', b: 'kneeR' }],
  },
  abrazos: {
    cam: { az: 30, el: 12, dist: 4.3, ty: 1.0 },
    frames: [
      { h: [0.74, 1.46, 0.12], hp: [0, -1, -0.3] },
      { h: [0.4, 1.46, 0.48] },
      { hL: [-0.2, 1.52, 0.28], hR: [0.2, 1.42, 0.34], pL: [0.6, 0.1, 0.5], pR: [-0.6, 0.1, 0.5] },
    ],
    props: [],
  },
  bisagra_palo: {
    cam: { ...CAM.standBack, az: 70, dist: 4.2 },
    frames: [
      { r: [0, 0.945, 0], f: [0.14, 0.08, 0], kn: [0.05, 0.1, 1], hm: 1, hL: [0.1, 0.34, -0.14], hR: [-0.1, -0.2, -0.14], pL: [0.8, 0.4, -0.2], pR: [-0.8, -0.3, -0.5] },
      { r: [0, 0.84, -0.27], rr: [62, 0, 0], n: -15 },
    ],
    props: [{ t: 'rod', a: 'gripL', b: 'gripR', ext: 0.25 }],
  },
  colgado_activo: {
    cam: { az: 40, el: 6, dist: 4.8, ty: 1.2 },
    frames: [
      { r: [0, 1.0, 0], f: [0.11, 0.14, 0.02], kn: [0.05, 0.1, 1], h: [0.25, 2.14, 0], hp: [0, 0, -1] },
      { r: [0, 1.04, 0], f: [0.11, 0.18, 0.02] },
    ],
    props: [{ t: 'cyl', ax: 'x', r: 0.022, l: 1.1, p: [0, 2.14, 0] }, column(0.58, 0, 2.14, 0.07), column(-0.58, 0, 2.14, 0.07)],
  },

  zancada_rotacion: {
    cam: { ...CAM.stand, az: 40, el: 14, dist: 4.2 },
    frames: [
      { r: [0, 0.6, 0.18], fL: [0.12, 0.08, 0.62], fR: [-0.12, 0.32, -0.3], ptR: -60, kL: [0, 0.2, 1], kR: [0, -0.8, 0.6],
        hm: 1, h: [0.04, 0.16, 0.27], hp: [0.4, -1, 0] },
      { tw: -40 },
    ],
    props: [],
  },
  flexiones_escapulares: {
    cam: { az: 80, el: 10, dist: 4.6, ty: 0.5 },
    frames: [
      { r: [0, 0.41, -0.2], rr: [63, 0, 0], n: 40, f: [0.1, 0.1, -0.98], pt: -60, kn: [0, 1, 0], h: [0.2, 0.05, 0.255], hp: [0.6, 0.2, 0] },
      { r: [0, 0.43, -0.2] },
    ],
    props: [],
  },
  gato_vaca: {
    cam: { az: 80, el: 12, dist: 4.8, ty: 0.5 },
    frames: [
      { r: [0, 0.45, -0.25], rr: [74, 0, 0], w: -12, c: -12, n: -25, f: [0.1, 0.08, -0.67], pt: -70, kn: [0, -1, 0], h: [0.2, 0.05, 0.24], hp: [0.4, 0.2, 0] },
      { r: [0, 0.52, -0.25], w: 16, c: 16, n: 30 },
    ],
    props: [],
  },
  puente_gluteo: {
    cam: { az: 60, el: 18, dist: 4.4, ty: 0.4 },
    frames: [
      { r: [0, 0.13, 0], rr: [-90, 0, 0], f: [0.12, 0.08, 0.42], kn: [0.05, 1, 0.3], h: [0.28, 0.05, 0.1], hp: [0, 1, 0.2] },
      { r: [0, 0.46, 0], rr: [-133, 0, 0], n: 43 },
    ],
    props: [{ t: 'box', p: [0, 0.015, -0.25], s: [0.7, 0.03, 1.6] }],
  },
  bird_dog: {
    cam: { az: 80, el: 12, dist: 5.2, ty: 0.5 },
    frames: [
      { r: [0, 0.52, -0.25], rr: [74, 0, 0], hL: [0.2, 0.7, 0.84], hR: [-0.2, 0.05, 0.24], pL: [0.4, 0.2, 0], pR: [-0.4, 0.2, 0],
        fL: [0.1, 0.08, -0.67], fR: [-0.1, 0.55, -1.05], ptL: -70, ptR: -20, kL: [0, -1, 0], kR: [-0.05, 1, 0] },
      { hL: [0.2, 0.05, 0.24], hR: [-0.2, 0.7, 0.84], fL: [0.1, 0.55, -1.05], fR: [-0.1, 0.08, -0.67], ptL: -20, ptR: -70, kL: [0.05, 1, 0], kR: [0, -1, 0] },
    ],
    props: [],
  },

};

// ---------- compilación ----------
const cache = {};
export function getAnim(id) {
  if (cache[id]) return cache[id];
  const d = defs[id];
  if (!d) return null;
  const st = JSON.parse(JSON.stringify(BASE));
  const frames = d.frames.map((k) => { applyKeys(st, k); return flat(st); });
  return (cache[id] = { frames, cam: d.cam || CAM.stand, props: d.props || [] });
}
export const ANIM_IDS = Object.keys(defs);
