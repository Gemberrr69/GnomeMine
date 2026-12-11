// «Шпион»: 3D-стол. Все сидят за круглым столом, камера со своего места, крутить мышью или пальцем.
// Скины - свои, из простых форм (никаких чужих моделей): случайные на партию, у всех разные, у всех игроков одинаковые.
// three.js грузится только здесь (динамически), 2D-режим его не трогает.
let THREE = null;
import { SKIN_IDS as SKINS, SKIN_NAME, MODELS } from './skins.js';
export { SKIN_NAME };

// одинаковая у всех раздача скинов: перемешивание от номера партии и кода комнаты
export function skinsFor(ids, seedStr) {
  let h = 2166136261; for (const c of seedStr) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  const rnd = () => ((h = Math.imul(h ^ (h >>> 15), 2246822507) ^ Math.imul(h ^ (h >>> 13), 3266489909)) >>> 0) / 4294967296;
  const s = SKINS.slice(); for (let i = s.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [s[i], s[j]] = [s[j], s[i]]; }
  return Object.fromEntries(ids.map((id, i) => [id, s[i % s.length]]));
}
export function webglOk() { try { const c = document.createElement('canvas'); return !!(c.getContext('webgl2') || c.getContext('webgl')); } catch { return false; } }

// ---------- детали ----------
const M = (c, o = {}) => new THREE.MeshLambertMaterial({ color: c, flatShading: true, ...o });
function mesh(geo, mat, x = 0, y = 0, z = 0) { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); return m; }
const box = (w, h, d, c, x, y, z) => mesh(new THREE.BoxGeometry(w, h, d), M(c), x, y, z);
const ball = (r, c, x, y, z, seg = 10) => mesh(new THREE.SphereGeometry(r, seg, Math.max(6, seg - 3)), M(c), x, y, z);
const cyl = (rt, rb, h, c, x, y, z, seg = 12) => mesh(new THREE.CylinderGeometry(rt, rb, h, seg), M(c), x, y, z);
const cone = (r, h, c, x, y, z, seg = 12) => mesh(new THREE.ConeGeometry(r, h, seg), M(c), x, y, z);
const eyes = (g, c, y, z, dx = 0.07, r = 0.028) => { g.add(ball(r, c, -dx, y, z, 8)); g.add(ball(r, c, dx, y, z, 8)); };

// голова (центр в 0,0,0, смотрит в +z) и цвет одежды
function head(kind) {
  const g = new THREE.Group();
  switch (kind) {
    case 'knight': {
      g.add(cyl(0.17, 0.17, 0.32, '#9aa3ad', 0, 0, 0));
      g.add(ball(0.17, '#9aa3ad', 0, 0.16, 0));
      g.add(box(0.26, 0.035, 0.05, '#2a2d33', 0, 0.03, 0.16));
      g.add(box(0.03, 0.2, 0.05, '#7e8792', 0, -0.03, 0.17));
      const pl = cone(0.06, 0.28, '#c8402f', 0, 0.42, -0.04, 8); pl.rotation.x = -0.4; g.add(pl);
      return [g, '#5d6670'];
    }
    case 'cyborg': {
      g.add(box(0.3, 0.32, 0.3, '#b8bec6', 0, 0, 0));
      g.add(box(0.31, 0.12, 0.16, '#3b4048', 0.0, 0.03, 0.08));
      g.add(box(0.08, 0.05, 0.02, '#e23b2e', 0.07, 0.04, 0.17));
      g.add(ball(0.03, '#2a2d33', -0.08, 0.04, 0.165, 8));
      g.add(cyl(0.01, 0.01, 0.18, '#3b4048', 0.1, 0.24, 0)); g.add(ball(0.025, '#e23b2e', 0.1, 0.34, 0, 8));
      g.add(box(0.31, 0.06, 0.31, '#7d848e', 0, -0.13, 0));
      return [g, '#4a525c'];
    }
    case 'cat': {
      g.add(ball(0.19, '#e8913a', 0, 0, 0, 12));
      for (const s of [-1, 1]) { const e = cone(0.07, 0.14, '#e8913a', s * 0.11, 0.19, 0, 4); e.rotation.z = -s * 0.3; g.add(e); g.add(cone(0.035, 0.08, '#f5c9a3', s * 0.11, 0.18, 0.025, 4)); }
      g.add(ball(0.08, '#f8e7d2', 0, -0.06, 0.13, 10));
      g.add(ball(0.022, '#d45b6e', 0, -0.03, 0.2, 6));
      eyes(g, '#1d1d1d', 0.04, 0.16, 0.075, 0.03);
      for (const s of [-1, 1]) for (const k of [0, 1]) { const w = box(0.14, 0.006, 0.006, '#fff', s * 0.13, -0.05 - k * 0.025, 0.15); w.rotation.z = s * (0.1 - k * 0.2); g.add(w); }
      return [g, '#d9822f'];
    }
    case 'wizard': {
      g.add(ball(0.16, '#f0c9a0', 0, 0, 0, 12)); eyes(g, '#26302f', 0.03, 0.15);
      g.add(cone(0.13, 0.3, '#eeeeee', 0, -0.2, 0.06, 8));
      g.add(cyl(0.27, 0.27, 0.02, '#3f3a8c', 0, 0.12, 0, 16));
      const hat = cone(0.16, 0.42, '#3f3a8c', 0, 0.34, -0.02, 12); hat.rotation.x = -0.15; g.add(hat);
      g.add(ball(0.03, '#e8c25a', 0.06, 0.3, 0.12, 6));
      return [g, '#3f3a8c'];
    }
    case 'pirate': {
      g.add(ball(0.16, '#d9a77d', 0, 0, 0, 12)); g.add(ball(0.025, '#26302f', -0.06, 0.03, 0.15, 8));
      g.add(cyl(0.05, 0.05, 0.015, '#111', 0.06, 0.03, 0.15)); g.children.at(-1).rotation.x = Math.PI / 2;
      g.add(box(0.3, 0.012, 0.012, '#111', 0, 0.07, 0.13));
      g.add(box(0.14, 0.05, 0.04, '#5b3a1e', 0, -0.1, 0.14));
      g.add(cyl(0.2, 0.22, 0.1, '#1f1f24', 0, 0.16, 0, 14)); g.add(box(0.48, 0.04, 0.26, '#1f1f24', 0, 0.12, 0));
      g.add(box(0.08, 0.05, 0.01, '#f2efe6', 0, 0.18, 0.2));
      return [g, '#8c2f2a'];
    }
    case 'astronaut': {
      g.add(ball(0.21, '#f2f2f2', 0, 0, 0, 14));
      const v = ball(0.15, '#2b3d5c', 0, 0.01, 0.09, 12); v.scale.set(1.1, 0.8, 0.8); g.add(v);
      g.add(ball(0.03, '#8fb3e0', -0.05, 0.05, 0.2, 6));
      g.add(cyl(0.2, 0.2, 0.05, '#c9ccd2', 0, -0.18, 0, 14));
      return [g, '#e9e9e9'];
    }
    case 'frog': {
      const h = ball(0.2, '#5fae4a', 0, 0, 0, 12); h.scale.set(1.15, 0.8, 1); g.add(h);
      for (const s of [-1, 1]) { g.add(ball(0.07, '#5fae4a', s * 0.1, 0.14, 0.06, 10)); g.add(ball(0.04, '#f6f3ea', s * 0.1, 0.16, 0.11, 8)); g.add(ball(0.022, '#111', s * 0.1, 0.165, 0.145, 6)); }
      g.add(box(0.22, 0.015, 0.02, '#2f5d27', 0, -0.05, 0.19));
      return [g, '#3f7a33'];
    }
    case 'detective': {
      g.add(ball(0.16, '#e7b893', 0, 0, 0, 12)); eyes(g, '#26302f', 0.02, 0.15);
      g.add(box(0.12, 0.02, 0.02, '#3a2a1e', 0, -0.06, 0.15));
      g.add(cyl(0.3, 0.3, 0.02, '#4b3f33', 0, 0.12, 0, 16)); g.add(cyl(0.15, 0.17, 0.13, '#4b3f33', 0, 0.19, 0, 14)); g.add(cyl(0.172, 0.172, 0.03, '#1f1f24', 0, 0.15, 0, 14));
      const pipe = cyl(0.015, 0.015, 0.12, '#3a2a1e', 0.06, -0.08, 0.2); pipe.rotation.x = Math.PI / 2; g.add(pipe); g.add(cyl(0.03, 0.025, 0.05, '#3a2a1e', 0.06, -0.06, 0.26));
      return [g, '#6b5a43'];
    }
    case 'bear': {
      g.add(ball(0.19, '#7a5232', 0, 0, 0, 12));
      for (const s of [-1, 1]) g.add(ball(0.065, '#7a5232', s * 0.14, 0.15, 0, 8));
      g.add(ball(0.08, '#c49a6c', 0, -0.05, 0.14, 10)); g.add(ball(0.03, '#1d1d1d', 0, -0.02, 0.21, 6));
      eyes(g, '#1d1d1d', 0.05, 0.16);
      return [g, '#5f4026'];
    }
    case 'viking': {
      g.add(ball(0.16, '#e9c09c', 0, 0, 0, 12)); eyes(g, '#26302f', 0.03, 0.15);
      g.add(cone(0.16, 0.3, '#c46a2a', 0, -0.17, 0.07, 8)); g.children.at(-1).rotation.x = Math.PI;
      g.add(ball(0.17, '#8d95a2', 0, 0.06, -0.01, 12)); g.children.at(-1).scale.set(1, 0.75, 1);
      for (const s of [-1, 1]) { const hn = cone(0.04, 0.2, '#efe6d2', s * 0.2, 0.15, 0, 8); hn.rotation.z = -s * 0.9; g.add(hn); }
      return [g, '#7a4a2a'];
    }
    case 'chef': {
      g.add(ball(0.16, '#f0c9a0', 0, 0, 0, 12)); eyes(g, '#26302f', 0.03, 0.15);
      for (const sd of [-1, 1]) { const m = box(0.09, 0.025, 0.02, '#3a2a1e', sd * 0.05, -0.05, 0.155); m.rotation.z = sd * 0.25; g.add(m); }
      g.add(cyl(0.15, 0.15, 0.08, '#fafafa', 0, 0.15, 0, 14)); g.add(ball(0.2, '#fafafa', 0, 0.3, 0, 12)); g.children.at(-1).scale.set(1, 0.6, 1);
      return [g, '#f2f2f2'];
    }
    case 'ninja': {
      g.add(ball(0.17, '#22252b', 0, 0, 0, 12));
      g.add(box(0.26, 0.06, 0.05, '#e3b98f', 0, 0.03, 0.14)); eyes(g, '#111', 0.03, 0.17, 0.06, 0.02);
      g.add(box(0.36, 0.035, 0.035, '#c0392b', 0, 0.1, 0.02)); const t = box(0.03, 0.14, 0.02, '#c0392b', 0.05, 0.05, -0.17); t.rotation.z = 0.4; g.add(t);
      return [g, '#22252b'];
    }
    case 'alien': {
      const h = ball(0.2, '#8fd16a', 0, 0.02, 0, 12); h.scale.set(1, 1.15, 1); g.add(h);
      for (const sd of [-1, 1]) { const e = ball(0.06, '#111', sd * 0.08, 0.03, 0.15, 8); e.scale.set(1, 1.4, 0.6); e.rotation.z = sd * 0.5; g.add(e); }
      for (const sd of [-1, 1]) { g.add(cyl(0.008, 0.008, 0.16, '#6aa84f', sd * 0.08, 0.28, 0, 4)); g.add(ball(0.025, '#e8d24a', sd * 0.08, 0.37, 0, 6)); }
      return [g, '#5d8f44'];
    }
    case 'penguin': {
      g.add(ball(0.18, '#1f2329', 0, 0, 0, 12)); const f = ball(0.13, '#f6f3ea', 0, -0.02, 0.08, 10); f.scale.set(1, 1, 0.7); g.add(f);
      eyes(g, '#111', 0.04, 0.17, 0.06, 0.025);
      const bk = cone(0.04, 0.1, '#f0a030', 0, -0.03, 0.21, 6); bk.rotation.x = Math.PI / 2; g.add(bk);
      return [g, '#1f2329'];
    }
    case 'fox': {
      g.add(ball(0.17, '#d9662a', 0, 0, 0, 12));
      for (const sd of [-1, 1]) { const e = cone(0.06, 0.16, '#d9662a', sd * 0.1, 0.19, 0, 4); e.rotation.z = -sd * 0.25; g.add(e); }
      const sn = cone(0.08, 0.17, '#f6efe4', 0, -0.05, 0.17, 8); sn.rotation.x = Math.PI / 2; g.add(sn); g.add(ball(0.022, '#111', 0, -0.05, 0.26, 6));
      eyes(g, '#111', 0.04, 0.15);
      return [g, '#b8551f'];
    }
    case 'mummy': {
      g.add(ball(0.17, '#e4dcc4', 0, 0, 0, 10));
      for (let i = 0; i < 5; i++) { const b = cyl(0.175, 0.175, 0.025, i % 2 ? '#cfc5a8' : '#ece4cc', 0, -0.12 + i * 0.06, 0, 12); b.rotation.z = (i % 2 ? 1 : -1) * 0.12; g.add(b); }
      eyes(g, '#b8322a', 0.03, 0.16, 0.065, 0.022);
      return [g, '#d8cfb4'];
    }
    case 'king': {
      g.add(ball(0.16, '#e9c09c', 0, 0, 0, 12)); eyes(g, '#26302f', 0.03, 0.15);
      g.add(ball(0.12, '#8a5a2b', 0, -0.13, 0.05, 10));
      g.add(cyl(0.15, 0.15, 0.09, '#e8c25a', 0, 0.17, 0, 10));
      for (let i = 0; i < 5; i++) { const a = (i / 5) * Math.PI * 2; g.add(cone(0.035, 0.08, '#e8c25a', Math.sin(a) * 0.13, 0.25, Math.cos(a) * 0.13, 4)); }
      g.add(ball(0.025, '#b8322a', 0, 0.17, 0.15, 6));
      return [g, '#8c2f6a'];
    }
    case 'panda': {
      g.add(ball(0.19, '#f4f2ee', 0, 0, 0, 12));
      for (const sd of [-1, 1]) { g.add(ball(0.065, '#1f1f22', sd * 0.14, 0.15, 0, 8)); const p = ball(0.05, '#1f1f22', sd * 0.07, 0.03, 0.15, 8); p.scale.set(1, 1.3, 0.6); g.add(p); g.add(ball(0.018, '#fff', sd * 0.07, 0.04, 0.18, 6)); }
      g.add(ball(0.03, '#1f1f22', 0, -0.05, 0.18, 6));
      return [g, '#1f1f22'];
    }
    case 'pumpkin': {
      for (let i = 0; i < 6; i++) { const a = (i / 6) * Math.PI * 2; const s2 = ball(0.12, '#e8782a', Math.sin(a) * 0.08, 0, Math.cos(a) * 0.08, 10); s2.scale.set(1, 1.2, 1); g.add(s2); }
      g.add(cyl(0.02, 0.03, 0.08, '#4f6b2c', 0, 0.17, 0, 6));
      for (const sd of [-1, 1]) { const e = cone(0.035, 0.05, '#2a1606', sd * 0.06, 0.04, 0.19, 3); e.rotation.x = Math.PI / 2; g.add(e); }
      g.add(box(0.12, 0.03, 0.02, '#2a1606', 0, -0.06, 0.195));
      return [g, '#3f4a2a'];
    }
    default: { // ghost
      const h = ball(0.2, '#eef1f4', 0, 0, 0, 12); h.scale.set(1, 1.1, 1); g.add(h);
      eyes(g, '#26302f', 0.04, 0.17, 0.07, 0.035); g.add(ball(0.035, '#26302f', 0, -0.06, 0.18, 8));
      return [g, '#dfe4ea'];
    }
  }
}

function label(text, color) {
  const c = document.createElement('canvas'); c.width = 512; c.height = 96;
  const x = c.getContext('2d');
  x.font = '700 44px "PT Sans Narrow", "Arial Narrow", sans-serif';
  // только ник, без кружка и подложки: светлый текст с тёмной обводкой, цвет - кто спрашивает/отвечает
  x.textBaseline = 'middle'; x.textAlign = 'center'; x.lineJoin = 'round';
  x.lineWidth = 9; x.strokeStyle = 'rgba(12,20,16,.9)'; x.strokeText(text, 256, 50, 496);
  x.fillStyle = color || '#f2efe6'; x.fillText(text, 256, 50, 496);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, depthTest: false, transparent: true }));
  s.scale.set(1.15, 0.22, 1); s.renderOrder = 10; return s;
}

// картинки скинов для выбора в лобби (один рендер на всё, потом data URL)
export async function thumbs(size = 96) {
  if (!THREE) THREE = await import('/vendor/three.min.js');
  const r = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
  r.setSize(size, size, false); r.outputColorSpace = THREE.SRGBColorSpace;
  const cam = new THREE.PerspectiveCamera(30, 1, 0.1, 10); cam.position.set(0.25, 0.12, 1.25); cam.lookAt(0, 0.03, 0);
  const out = {};
  for (const k of SKINS) {
    if (MODELS[k]) continue;
    const sc = new THREE.Scene(); sc.add(new THREE.HemisphereLight('#fff6e0', '#2a3a30', 2.2));
    const dl = new THREE.DirectionalLight('#ffffff', 1.4); dl.position.set(1, 2, 2); sc.add(dl);
    const [h] = head(k); sc.add(h); r.render(sc, cam); out[k] = r.domElement.toDataURL('image/png');
  }
  r.dispose(); r.forceContextLoss?.();
  return out;
}

// ---------- модели со Sketchfab ----------
// файл качаем один раз, но разбираем заново на каждую сцену: позу меняем прямо в модели, второй раз её не применить
const cache = new Map();
async function loadModel(id) {
  const m = MODELS[id]; if (!m) return null;
  if (!cache.has(m.file)) cache.set(m.file, fetch(`/spy/models/${m.file}.glb`).then((r) => (r.ok ? r.arrayBuffer() : null)).catch(() => null));
  const buf = await cache.get(m.file); if (!buf) return null;
  try { return await new THREE.GLTFLoader().parseAsync(buf.slice(0), ''); } catch { return null; }
}
// тело, торчащее сквозь одежду: убираем треугольники тела, все вершины которых рядом с одеждой
// (в three.js тело иначе рисуется поверх топа и джинсов). Позиции берём из геометрии (поза привязки у обоих одна)
function hideUnder(root, clothes, body, dist = 0.012, hide = []) {
  root.updateMatrixWorld(true);
  const cl = [], bd = []; root.traverse((o) => { if (!o.isMesh) return; if (!o.visible) return; const nm = o.material?.name; if (nm === clothes) cl.push(o); else if (nm === body) bd.push(o); });
  if (!cl.length || !bd.length) return;
  for (const nm of hide) { const o = root.getObjectByName(nm); if (o) o.visible = false; }
  const box = new THREE.Box3().setFromObject(root), H = box.max.y - box.min.y || 1, d = dist * H, cell = d;
  const grid = new Map(), v = new THREE.Vector3(), key = (x, y, z) => x + ',' + y + ',' + z;
  for (const m of cl) { const p = m.geometry.attributes.position; for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i).applyMatrix4(m.matrixWorld); const k = key(Math.floor(v.x / cell), Math.floor(v.y / cell), Math.floor(v.z / cell)); let a = grid.get(k); if (!a) grid.set(k, (a = [])); a.push(v.x, v.y, v.z); } }
  const near = (x, y, z) => { const cx = Math.floor(x / cell), cy = Math.floor(y / cell), cz = Math.floor(z / cell);
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (let k = -1; k <= 1; k++) { const a = grid.get(key(cx + i, cy + j, cz + k)); if (a) for (let t = 0; t < a.length; t += 3) { const dx = a[t] - x, dy = a[t + 1] - y, dz = a[t + 2] - z; if (dx * dx + dy * dy + dz * dz < d * d) return true; } }
    return false; };
  for (const m of bd) {
    const g = m.geometry, p = g.attributes.position, idx = g.index; if (!idx) continue;
    const hid = new Uint8Array(p.count); for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i).applyMatrix4(m.matrixWorld); hid[i] = near(v.x, v.y, v.z) ? 1 : 0; }
    const keep = []; for (let i = 0; i < idx.count; i += 3) { const a = idx.getX(i), b = idx.getX(i + 1), c = idx.getX(i + 2); if (!(hid[a] && hid[b] && hid[c])) keep.push(a, b, c); }
    m.geometry = g.clone(); m.geometry.setIndex(keep);
  }
}
// ---------- поза: двигаем сами вершины (у половины моделей костей нет, у других ноги и руки
// держатся на лишних костях-скрутках), поэтому одна и та же поза одинаково ложится на все модели ----------
// Обходит вершины всех видимых мешей в мировых координатах позы покоя. Для SkinnedMesh учитывает скиннинг:
// A = matrixWorld * bindMatrixInverse * сумма(w * bone.matrixWorld * boneInverse) * bindMatrix.
// f(W) возвращает null (не трогать) или [новая точка, кватернион поворота нормали]
function walk(root, f, write = true) {
  root.updateMatrixWorld(true);
  const W = new THREE.Vector3(), A = new THREE.Matrix4(), Ai = new THREE.Matrix4(), n = new THREE.Vector3(), N = new THREE.Matrix3();
  root.traverse((m) => {
    if (!m.isMesh || !m.visible) return;
    let C = null;
    if (m.isSkinnedMesh) {
      const pre = m.matrixWorld.clone().multiply(m.bindMatrixInverse);
      C = m.skeleton.bones.map((b, j) => (b ? pre.clone().multiply(b.matrixWorld).multiply(m.skeleton.boneInverses[j]).multiply(m.bindMatrix) : null));
    }
    if (write) m.geometry = m.geometry.clone();
    const g = m.geometry, pos = g.attributes.position, nor = g.attributes.normal, si = g.attributes.skinIndex, sw = g.attributes.skinWeight;
    let moved = false;
    for (let i = 0; i < pos.count; i++) {
      if (C && si && sw) {
        A.set(0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0); const e = A.elements; let ws = 0;
        for (let j = 0; j < 4; j++) { const w = sw.getComponent(i, j), c = C[si.getComponent(i, j)]; if (!w || !c) continue; ws += w; for (let t = 0; t < 16; t++) e[t] += w * c.elements[t]; }
        if (ws < 1e-4) A.copy(m.matrixWorld); else if (Math.abs(ws - 1) > 1e-3) for (let t = 0; t < 16; t++) e[t] /= ws;
      } else A.copy(m.matrixWorld);
      W.fromBufferAttribute(pos, i).applyMatrix4(A);
      const r = f(W); if (!r || !write) continue;
      Ai.copy(A).invert(); const p = r[0].clone().applyMatrix4(Ai); pos.setXYZ(i, p.x, p.y, p.z); moved = true;
      if (nor && r[1]) { N.setFromMatrix4(A); n.fromBufferAttribute(nor, i).applyMatrix3(N.clone().invert().transpose()).normalize().applyQuaternion(r[1]); n.applyMatrix3(N.transpose()).normalize(); nor.setXYZ(i, n.x, n.y, n.z); }
    }
    if (moved) { pos.needsUpdate = true; if (nor) nor.needsUpdate = true; g.computeBoundingBox(); g.computeBoundingSphere(); if (m.isSkinnedMesh) { m.boundingBox = null; m.boundingSphere = null; } }
  });
}
function restBox(root) { const b = new THREE.Box3(); walk(root, (W) => { b.expandByPoint(W); return null; }, false); return b; }
// середина тела по ступням: рамку модели сбивают рукава, хвосты и волосы
function midX(root, b) { let s = 0, n = 0; const H = b.max.y - b.min.y; walk(root, (W) => { if (W.y < b.min.y + 0.1 * H) { s += W.x; n++; } return null; }, false); return n > 20 ? s / n : (b.min.x + b.max.x) / 2; }
const smooth = (t) => { t = Math.max(0, Math.min(1, t)); return t * t * (3 - 2 * t); };
const qAxis = (ax, a) => new THREE.Quaternion().setFromAxisAngle(ax, a);
// руки из Т/А-позы вниз: ось руки строим по самим вершинам (крайняя точка кисти и середина руки),
// плечо - на этой оси у края тела. Руки, которые и так висят, не трогаем
function armsDown(root) {
  const b = restBox(root), H = b.max.y - b.min.y || 1, cx = midX(root, b);
  for (const side of [-1, 1]) {
    let E = null, M = new THREE.Vector3(), mn = 0;
    walk(root, (W) => {
      const rel = (W.y - b.min.y) / H, o = side * (W.x - cx); if (rel < 0.35 || rel > 0.95) return null;
      if (!E || o > side * (E.x - cx)) E = W.clone();
      if (o > 0.17 * H && o < 0.25 * H) { M.add(W); mn++; }
      return null;
    }, false);
    if (!E || side * (E.x - cx) < 0.27 * H || mn < 10) continue; // рука уже внизу
    M.divideScalar(mn);
    const d = E.clone().sub(M).normalize(); if (side * d.x < 0.5) continue;
    const S = M.clone().addScaledVector(d, (0.08 * H - side * (M.x - cx)) / (side * d.x)); // плечо: 0.08 роста от середины
    const want = new THREE.Vector3(side * 0.12, -1, 0.04).normalize(), q = new THREE.Quaternion().setFromUnitVectors(d, want), I = new THREE.Quaternion();
    const r = 0.12 * H, ramp = 0.06 * H, v = new THREE.Vector3();
    walk(root, (W) => {
      v.copy(W).sub(S); const t = v.dot(d); if (t <= 0) return null;
      if (v.clone().addScaledVector(d, -t).length() > r + t * 0.3) return null; // дальше от оси - не рука (волосы, юбка)
      const k = smooth(t / ramp), qk = I.clone().slerp(q, k);
      return [v.applyQuaternion(qk).add(S), qk];
    });
  }
}
// посадить: бедро поворачиваем вперёд вокруг таза, голень переносим за коленом, у таза и колена плавный переход.
// Таз - где расходятся ноги (0.40..0.52 роста), колено - чуть ниже середины ноги. Возвращает точку таза или null
function sitMesh(root) {
  const b = restBox(root), H = b.max.y - b.min.y || 1, cx = midX(root, b), wide = 0.17 * H;
  const rows = new Array(40).fill(0); // сколько вершин у самой середины по высоте: где ноги сходятся - таз
  walk(root, (W) => { const rel = (W.y - b.min.y) / H; if (rel > 0.3 && rel < 0.6 && Math.abs(W.x - cx) < 0.012 * H) rows[Math.floor(rel * 40)]++; return null; }, false);
  let crotch = 0.48; for (let i = 13; i < 24; i++) if (rows[i] > 3) { crotch = i / 40; break; }
  crotch = Math.max(0.4, Math.min(0.52, crotch + 0.02));
  const hipY = b.min.y + crotch * H, kneeY = b.min.y + crotch * 0.54 * H, L = hipY - kneeY, band = 0.035 * H;
  let zs = 0, zn = 0;
  walk(root, (W) => { if (W.y < hipY && W.y > kneeY && Math.abs(W.x - cx) < 0.12 * H) { zs += W.z; zn++; } return null; }, false);
  if (zn < 20) return null;
  const zc = zs / zn, X = new THREE.Vector3(1, 0, 0);
  const thigh = (p) => [hipY + (p.z - zc), zc - (p.y - hipY)]; // [y, z]: поворот на 90° вперёд вокруг таза
  walk(root, (W) => {
    if (W.y > hipY + band || Math.abs(W.x - cx) > wide) return null;
    let y, z, t;
    if (W.y > kneeY + band) { const [ty, tz] = thigh(W), k = smooth((hipY + band - W.y) / (2 * band)); y = W.y + (ty - W.y) * k; z = W.z + (tz - W.z) * k; t = k; }
    else { const sy = W.y + L, sz = W.z + L, k = smooth((kneeY + band - W.y) / (2 * band)), [ty, tz] = thigh(W); y = ty + (sy - ty) * k; z = tz + (sz - tz) * k; t = 1 - k; }
    return [new THREE.Vector3(W.x, y, z), t > 0 ? qAxis(X, -t * Math.PI / 2) : null];
  });
  return new THREE.Vector3(cx, hipY, zc);
}
// своя модель без головы: убираем треугольники выше шеи
function cutHead(root, y) {
  root.traverse((m) => {
    if (!m.isMesh || !m.visible) return;
    const hi = new Set(); let i = 0;
    walk(m, (W) => { if (W.y > y) hi.add(i); i++; return null; }, false);
    if (!hi.size) return;
    const g = m.geometry.clone(), idx = g.index; m.geometry = g;
    if (!idx) { m.visible = hi.size < g.attributes.position.count / 2; return; }
    const keep = []; for (let k = 0; k < idx.count; k += 3) { const a = idx.getX(k), b2 = idx.getX(k + 1), c = idx.getX(k + 2); if (!hi.has(a) && !hi.has(b2) && !hi.has(c)) keep.push(a, b2, c); }
    g.setIndex(keep);
  });
}
function headBone(root) { let h = null; root.traverse((b) => { if (!h && b.isBone && /head|頭|kopf/i.test(b.name) && !/(end|top|nub|hair|collider|sphere)/i.test(b.name)) h = b; }); return h; }
// модель ростом H (стоя), лицом в +z. sit: сидит, таз в точке (0, 0.6, 0.02); иначе стоит ногами в 0.
// self: своя модель без головы. Возвращает obj, кость головы, сел ли, точку глаз (в координатах obj)
export async function modelFor(id, H = 1.62, sit = false, self = false) {
  const g = await loadModel(id); if (!g) return null;
  const MD = MODELS[id], asIs = MD.asIs;
  const inner = g.scene; inner.rotation.y = MD.yaw;
  const w = new THREE.Group(); w.add(inner);
  const b = restBox(w), k = H / (b.max.y - b.min.y || 1); w.scale.setScalar(k);
  if (MD.body) hideUnder(inner, MD.clothes, MD.body, MD.dist, MD.hide);
  if (!asIs && !MD.stand) armsDown(w); // ND - позу не меняем; stand - поза уже своя
  const b2 = restBox(w), c = b2.getCenter(new THREE.Vector3());
  inner.position.set(-c.x / k, -b2.min.y / k, -c.z / k);
  let hp = null;
  if (sit && !asIs && !MD.stand) hp = sitMesh(w);
  else if (sit && MD.stand) { const bb = restBox(w); hp = new THREE.Vector3(midX(w, bb), bb.min.y + MD.stand * (bb.max.y - bb.min.y), (bb.min.z + bb.max.z) / 2); } // уже сидит: только опустить на стул
  if (hp) w.position.set(-hp.x, 0.6 - hp.y, 0.02 - hp.z);
  const o = new THREE.Group(); o.add(w);
  o.traverse((m) => { if (m.isMesh) m.frustumCulled = false; });
  const bone = asIs ? null : headBone(inner);
  o.updateMatrixWorld(true);
  const top = restBox(o).max.y, hb = bone && bone.getWorldPosition(new THREE.Vector3());
  const hy = hb && hb.y < top && hb.y > top - 0.45 ? hb.y : top - 0.2; // низ головы (у кости головы обычно шея)
  const eye = new THREE.Vector3(0, hy + 0.1, 0.12);
  if (self) cutHead(o, hy - 0.02);
  return { obj: o, bone: self ? null : bone, sat: !!hp, eye };
}

// ---------- сцена ----------
export async function create(host) {
  if (!THREE) THREE = await import('/vendor/three.min.js');
  const renderer = new THREE.WebGLRenderer({ antialias: devicePixelRatio < 2, powerPreference: 'low-power' });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 1.75));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  const canvas = renderer.domElement; canvas.className = 't3d';
  const scene = new THREE.Scene(); scene.background = new THREE.Color('#14201a'); scene.fog = new THREE.Fog('#14201a', 6, 13);
  const cam = new THREE.PerspectiveCamera(62, 1, 0.05, 40);
  scene.add(new THREE.HemisphereLight('#f4e8cf', '#1b2a22', 1.4));
  const lamp = new THREE.PointLight('#ffe2a8', 22, 9, 1.6); lamp.position.set(0, 2.6, 0); scene.add(lamp);
  // стол, пол, лампа
  const R = 1.25;
  scene.add(cyl(R, R, 0.08, '#2f5a43', 0, 0.78, 0, 48));
  scene.add(cyl(R + 0.06, R + 0.06, 0.06, '#4a3424', 0, 0.74, 0, 48));
  scene.add(cyl(0.16, 0.3, 0.74, '#3b2a1d', 0, 0.37, 0, 16));
  scene.add(mesh(new THREE.CircleGeometry(9, 40).rotateX(-Math.PI / 2), M('#1e2b23'), 0, 0, 0));
  scene.add(cone(0.42, 0.28, '#d9a521', 0, 2.25, 0, 20)); scene.add(cyl(0.008, 0.008, 1.2, '#222', 0, 2.95, 0, 4));
  // папка с делом посередине
  const folder = box(0.5, 0.02, 0.36, '#c9b27a', 0, 0.83, 0); folder.rotation.y = 0.4; scene.add(folder);
  const stamp = box(0.18, 0.022, 0.06, '#b8322a', 0.05, 0.835, 0.03); stamp.rotation.y = 0.4; scene.add(stamp);

  const seats = new Map(); // id -> {g, head, lbl, skin, ang}
  let me = null, yaw = 0, pitch = -0.12, ids = [], disposed = false, raf = 0, onTap = null, onLook = null;
  const looks = new Map(); // id -> {y, p}: куда смотрит игрок (приходит с сервера)
  const target = new THREE.Vector3();

  function seatPos(i, n) { const a = (i / n) * Math.PI * 2; return [a, Math.sin(a) * (R + 0.42), Math.cos(a) * (R + 0.42)]; }
  let buildNo = 0;
  function dim(s) { s.g.traverse((m) => { if (m.material && m !== s.lbl && !m.isSprite) { const mats = Array.isArray(m.material) ? m.material : [m.material]; m.material = mats.map((x) => { const c = x.clone(); if (c.color) c.color.lerp(new THREE.Color('#3a4440'), 0.6); return c; }); if (!Array.isArray(m.material) || m.material.length === 1) m.material = m.material[0]; } }); }
  function build(players, skins, meId) {
    buildNo++;
    for (const s of seats.values()) scene.remove(s.g);
    seats.clear(); ids = players.map((p) => p.id); me = meId;
    const n = players.length, mi = Math.max(0, ids.indexOf(meId));
    players.forEach((p, i) => {
      const [a, x, z] = seatPos((i - mi + n) % n, n);
      const g = new THREE.Group(); g.position.set(x, 0, z); g.rotation.y = a + Math.PI; // лицом к центру
      const skin0 = p.skin || skins[p.id], isModel = !!MODELS[skin0];
      // стул
      g.add(box(0.5, 0.06, 0.46, '#3b2a1d', 0, 0.5, 0.05));
      g.add(box(0.5, 0.7, 0.06, '#3b2a1d', 0, 0.85, -0.2));
      for (const [sx, sz] of [[-0.21, -0.15], [0.21, -0.15], [-0.21, 0.24], [0.21, 0.24]]) g.add(box(0.05, 0.5, 0.05, '#2c1f15', sx, 0.25, sz));
      const isMe = p.id === meId;
      const skin = skin0, [h, cloth0] = isModel ? [null, MODELS[skin].color] : head(skin), cloth = cloth0;
      const rec = { g, head: null, bone: null, lbl: null, skin, a, name: p.name, color: p.color, out: false, bot: !!p.virtual };
      if (isModel) { // своя модель без головы: смотришь её глазами, видно своё тело и руки
        const ver = buildNo;
        modelFor(skin, 1.62, true, isMe).then((mm) => {
          if (!mm || ver !== buildNo || disposed) return;
          if (!mm.sat) mm.obj.position.z = -0.48; // не садится (ND или поза на корточках) - стоит за стулом
          if (isMe) { g.add(mm.obj); g.updateMatrixWorld(true); cam.position.copy(mm.obj.localToWorld(mm.eye.clone())); return; }
          g.add(mm.obj); rec.bone = mm.bone; rec.model = mm.obj;
          if (mm.bone) rec.base = mm.bone.quaternion.clone();
          g.updateMatrixWorld(true);
          let top; if (mm.bone) top = g.worldToLocal(mm.bone.getWorldPosition(new THREE.Vector3())).y + 0.36;
          else { const bb = new THREE.Box3().setFromObject(mm.obj); top = bb.max.y - g.position.y + 0.14; }
          rec.lbl.position.y = top;
          if (rec.out) dim(rec);
        });
      } else if (!isMe) {
        const body = cyl(0.2, 0.26, 0.55, cloth, 0, 0.82, 0.02, 12); g.add(body);
        for (const s of [-1, 1]) { const arm = cyl(0.06, 0.06, 0.42, cloth, s * 0.24, 0.9, 0.22, 8); arm.rotation.x = 1.25; g.add(arm); g.add(ball(0.065, '#e0b48c', s * 0.2, 0.85, 0.42, 8)); }
        h.position.set(0, 1.3, 0.02); g.add(h);
      }
      const lbl = label(p.name, '#f2efe6'); lbl.position.set(0, isMe ? 0 : isModel ? 1.5 : 1.78, 0); lbl.visible = !isMe; g.add(lbl);
      scene.add(g);
      rec.head = isMe || isModel ? null : h; rec.lbl = lbl;
      seats.set(p.id, rec);
    });
    const s = seats.get(meId) || [...seats.values()][0];
    if (s) { cam.position.set(s.g.position.x * 1.02, 1.24, s.g.position.z * 1.02); }
    yaw = 0; pitch = -0.12;
  }
  function look() {
    const s = seats.get(me); const base = s ? s.a + Math.PI : 0;
    const y = base + yaw;
    target.set(cam.position.x + Math.sin(y) * Math.cos(pitch), cam.position.y + Math.sin(pitch), cam.position.z + Math.cos(y) * Math.cos(pitch));
    cam.lookAt(target);
  }
  let focus = null, asker = null, tgt = null;
  function state(o) {
    asker = o.asker; tgt = o.target; focus = o.focus || null;
    for (const [id, s] of seats) {
      const out = !!o.out?.[id];
      if (out !== s.out) { s.out = out; if (out && (s.head || s.model)) dim(s); }
      const tag = id === asker ? 'спрашивает' : id === tgt ? 'отвечает' : '';
      const key = s.name + '|' + tag + '|' + out;
      if (s.lk !== key) { s.lk = key; const nl = label(s.name, out ? '#7d867f' : id === asker ? '#f2c230' : id === tgt ? '#7fd39a' : '#f2efe6'); nl.position.copy(s.lbl.position); nl.visible = s.lbl.visible; s.g.remove(s.lbl); s.lbl = nl; s.g.add(nl); }
    }
  }
  // головы поворачиваются к тому, кто говорит
  const tmp = new THREE.Vector3(), q = new THREE.Quaternion(), m4 = new THREE.Matrix4();
  function heads(dt) {
    const speaker = tgt || asker;
    for (const [id, s] of seats) {
      if (s.bone) { turnBone(s, id, speaker, dt); continue; }
      if (!s.head) continue;
      let to = id === asker && tgt ? seats.get(tgt) : id === tgt && asker ? seats.get(asker) : speaker && speaker !== id ? seats.get(speaker) : null;
      const wp = new THREE.Vector3(); s.head.getWorldPosition(wp);
      if (to) { if (to.head) to.head.getWorldPosition(tmp); else tmp.copy(cam.position); } else tmp.set(0, 0.9, 0);
      const lp = s.g.worldToLocal(tmp.clone()), hp = s.head.position;
      let ang = Math.atan2(lp.x - hp.x, lp.z - hp.z); ang = Math.max(-1.3, Math.min(1.3, ang));
      s.head.rotation.y += (ang - s.head.rotation.y) * Math.min(1, dt * 5);
      const tilt = s.out ? 0.5 : 0; s.head.rotation.x += (tilt - s.head.rotation.x) * Math.min(1, dt * 4);
    }
  }
  const qy = new THREE.Quaternion(), qx = new THREE.Quaternion(), Y = new THREE.Vector3(0, 1, 0);
  function turnBone(s, id, speaker, dt) {
    let ang, tilt;
    if (!s.bot) { // человек: голова смотрит туда же, куда его камера
      const L = looks.get(id) || { y: 0, p: -0.12 };
      ang = Math.max(-1.1, Math.min(1.1, L.y)); tilt = Math.max(-0.45, Math.min(0.6, -L.p - 0.12));
    } else { // бот: смотрит на того, кто говорит
      const to = id === asker && tgt ? seats.get(tgt) : id === tgt && asker ? seats.get(asker) : speaker && speaker !== id ? seats.get(speaker) : null;
      if (to) { if (to.head) to.head.getWorldPosition(tmp); else if (to.bone) to.bone.getWorldPosition(tmp); else tmp.copy(cam.position); } else tmp.set(0, 0.9, 0);
      const lp = s.g.worldToLocal(tmp.clone());
      ang = Math.max(-1.1, Math.min(1.1, Math.atan2(lp.x, lp.z))); tilt = 0;
    }
    if (s.out) tilt += 0.45;
    s.ang = (s.ang || 0) + (ang - (s.ang || 0)) * Math.min(1, dt * 6);
    s.tilt = (s.tilt || 0) + (tilt - (s.tilt || 0)) * Math.min(1, dt * 6);
    // поворот вокруг вертикали мира, пересчитанный в локальные оси кости
    const b = s.bone, pw = b.parent.getWorldQuaternion(new THREE.Quaternion());
    qy.setFromAxisAngle(Y, s.ang);
    const right = new THREE.Vector3(1, 0, 0).applyQuaternion(s.g.quaternion); qx.setFromAxisAngle(right, s.tilt);
    const baseW = pw.clone().multiply(s.base);
    b.quaternion.copy(pw.clone().invert().multiply(qx).multiply(qy).multiply(baseW));
  }
  // управление: тянуть - оглядываться, тап по игроку - onTap(id)
  const ray = new THREE.Raycaster(), v2 = new THREE.Vector2();
  let drag = null;
  canvas.style.touchAction = 'none';
  canvas.addEventListener('pointerdown', (e) => { drag = { x: e.clientX, y: e.clientY, yaw, pitch, moved: false }; try { canvas.setPointerCapture(e.pointerId); } catch {} });
  canvas.addEventListener('pointermove', (e) => {
    if (!drag) return;
    const dx = e.clientX - drag.x, dy = e.clientY - drag.y; if (Math.hypot(dx, dy) > 6) drag.moved = true;
    const k = 2.6 / Math.max(300, canvas.clientWidth);
    yaw = Math.max(-1.9, Math.min(1.9, drag.yaw + dx * k)); pitch = Math.max(-0.75, Math.min(0.35, drag.pitch + dy * k));
  });
  const up = (e) => {
    if (drag && !drag.moved && onTap) {
      const r = canvas.getBoundingClientRect(); v2.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
      ray.setFromCamera(v2, cam);
      const hit = ray.intersectObjects([...seats.values()].map((s) => s.g), true)[0];
      if (hit) for (const [id, s] of seats) { let o = hit.object; while (o && o !== s.g) o = o.parent; if (o === s.g && id !== me) { onTap(id); break; } }
    }
    drag = null;
  };
  canvas.addEventListener('pointerup', up); canvas.addEventListener('pointercancel', () => (drag = null));
  canvas.addEventListener('dblclick', () => { yaw = 0; pitch = -0.12; });
  // повернуть взгляд к игроку (когда он спрашивает тебя и т.п.)
  function turnTo(id) {
    const s = seats.get(id), mys = seats.get(me); if (!s || !mys) return;
    const d = s.g.position.clone().sub(cam.position); const want = Math.atan2(d.x, d.z) - (mys.a + Math.PI);
    yaw = Math.max(-1.9, Math.min(1.9, Math.atan2(Math.sin(want), Math.cos(want)))); pitch = -0.1;
  }
  let w0 = 0, h0 = 0, last = performance.now(), sentT = 0; const sent = { y: 0, p: -0.12 };
  function frame(t) {
    if (disposed) return;
    raf = requestAnimationFrame(frame);
    if (!canvas.isConnected || document.hidden) return;
    const w = canvas.parentElement?.clientWidth || 0, h = canvas.parentElement?.clientHeight || 0;
    if (!w || !h) return;
    if (w !== w0 || h !== h0) { w0 = w; h0 = h; renderer.setSize(w, h, false); cam.aspect = w / h; cam.fov = w / h < 1 ? 78 : 62; cam.updateProjectionMatrix(); }
    const dt = Math.min(0.1, (t - last) / 1000); last = t;
    heads(dt); look(); renderer.render(scene, cam);
    // свой взгляд - на сервер, не чаще 5 раз в секунду
    if (onLook && t - sentT > 200 && (Math.abs(yaw - sent.y) > 0.03 || Math.abs(pitch - sent.p) > 0.03)) { sentT = t; sent.y = yaw; sent.p = pitch; onLook(+yaw.toFixed(3), +pitch.toFixed(3)); }
  }
  raf = requestAnimationFrame(frame);
  return {
    canvas, build, state, turnTo,
    set onTap(f) { onTap = f; },
    set onLook(f) { onLook = f; },
    look(id, y, p) { if (Number.isFinite(y) && Number.isFinite(p)) looks.set(id, { y, p }); },
    key: '',
    destroy() { disposed = true; cancelAnimationFrame(raf); renderer.dispose(); canvas.remove(); },
  };
}

// для разработки: портрет модели (голова и плечи) для картинки в лобби
export async function modelPortrait(id, size = 160) {
  if (!THREE) THREE = await import('/vendor/three.min.js');
  const mm = await modelFor(id); if (!mm) return null;
  const r = PR || (PR = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true }));
  r.setSize(size, size, false); r.outputColorSpace = THREE.SRGBColorSpace; r.setClearColor(0x000000, 0);
  const sc = new THREE.Scene(); sc.add(new THREE.HemisphereLight('#fff6e0', '#2a3a30', 2.4));
  const dl = new THREE.DirectionalLight('#ffffff', 1.6); dl.position.set(1, 2, 3); sc.add(dl); sc.add(mm.obj);
  const hy = mm.bone ? mm.bone.getWorldPosition(new THREE.Vector3()).y : 1.4;
  const cam = new THREE.PerspectiveCamera(30, 1, 0.01, 20); cam.position.set(0.15, hy + 0.02, 1.25); cam.lookAt(0, hy - 0.08, 0);
  r.render(sc, cam);
  const blob = await new Promise((res) => r.domElement.toBlob(res, 'image/webp', 0.85));
  return blob;
}
let PR = null;
