import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { MindARThree } from 'mind-ar/dist/mindar-image-three.prod.js';
import { Compiler } from 'mind-ar/dist/mindar-image.prod.js';

const $ = (id) => document.getElementById(id);
const DEBUG0 = /[?&]debug\b/.test(location.search);

/* ---------- saved on this phone (IndexedDB, with in-memory fallback) ---------- */
const mem = {};
let dbp = null;
function openDB() {
  if (!dbp) dbp = new Promise((res, rej) => {
    try {
      const r = indexedDB.open('ar-studio', 1);
      r.onupgradeneeded = () => r.result.createObjectStore('kv');
      r.onsuccess = () => res(r.result);
      r.onerror = () => rej(r.error);
    } catch (e) { rej(e); }
  });
  return dbp;
}
async function kvGet(k) {
  try {
    const db = await openDB();
    return await new Promise((res, rej) => { const q = db.transaction('kv').objectStore('kv').get(k); q.onsuccess = () => res(q.result); q.onerror = () => rej(q.error); });
  } catch (e) { return mem[k]; }
}
async function kvSet(k, v) {
  mem[k] = v;
  try {
    const db = await openDB();
    await new Promise((res, rej) => { const t = db.transaction('kv', 'readwrite'); t.objectStore('kv').put(v, k); t.oncomplete = res; t.onerror = () => rej(t.error); });
    return true;
  } catch (e) { return false; }
}
async function kvDel(k) {
  delete mem[k];
  try {
    const db = await openDB();
    await new Promise((res) => { const t = db.transaction('kv', 'readwrite'); t.objectStore('kv').delete(k); t.oncomplete = res; t.onerror = res; });
  } catch (e) {}
}

/* ---------- screens ---------- */
function show(name) {
  ['home', 'scan', 'crop', 'preview', 'ar'].forEach((n) => { $(n).hidden = n !== name; });
  document.body.dataset.screen = name;
}
const msg = (id, text, kind) => { const e = $(id); e.textContent = text || ''; e.className = 'note ' + (kind || ''); };

let trigger = null; // { mind: ArrayBuffer, thumb, aspect }
let model = null;   // { buf: ArrayBuffer, name, size }

function refreshHome() {
  $('trigThumb').hidden = !trigger;
  if (trigger) $('trigThumb').src = trigger.thumb;
  $('trigStatus').textContent = trigger ? 'Trigger saved on this phone' : 'No trigger yet';
  $('modelStatus').textContent = model ? model.name + ' (' + (model.size / 1048576).toFixed(1) + ' MB) saved on this phone' : 'No model yet';
  $('btnPreview').disabled = !model;
  $('btnAR').disabled = !(trigger && model);
  $('btnClear').hidden = !(trigger || model);
  $('step1').classList.toggle('done', !!trigger);
  $('step2').classList.toggle('done', !!model);
}

/* ---------- step 1: trigger ---------- */
// Grayscale + stretch contrast so washed-out photos give the tracker more to work with
function enhance(src) {
  const c = document.createElement('canvas'); c.width = src.width; c.height = src.height;
  const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(src, 0, 0);
  const id = x.getImageData(0, 0, c.width, c.height), d = id.data, n = c.width * c.height;
  const g = new Uint8Array(n), h = new Uint32Array(256);
  for (let i = 0; i < n; i++) { g[i] = (0.299 * d[i * 4] + 0.587 * d[i * 4 + 1] + 0.114 * d[i * 4 + 2]) | 0; h[g[i]]++; }
  let acc = 0, lo = 0, hi = 255;
  for (let i = 0; i < 256; i++) { acc += h[i]; if (acc >= n * 0.01) { lo = i; break; } }
  acc = 0;
  for (let i = 255; i >= 0; i--) { acc += h[i]; if (acc >= n * 0.01) { hi = i; break; } }
  const k = 255 / Math.max(24, hi - lo);
  for (let i = 0; i < n; i++) { const v = Math.max(0, Math.min(255, (g[i] - lo) * k)); d[i * 4] = d[i * 4 + 1] = d[i * 4 + 2] = v; d[i * 4 + 3] = 255; }
  x.putImageData(id, 0, 0);
  return c;
}
// How many trackable details did the compiler find?
function scoreTarget(comp) {
  const d = comp.data[0];
  const match = d.matchingData.reduce((a, m) => a + m.maximaPoints.length + m.minimaPoints.length, 0);
  const track = d.trackingData.reduce((a, t) => a + (t.points ? t.points.length : 0), 0);
  const level = track >= 45 && match >= 1800 ? 'good' : track >= 20 && match >= 700 ? 'fair' : 'weak';
  return { match, track, level };
}

async function useTriggerCanvas(src) {
  // shrink big photos so compiling is quick on a phone
  const max = 1000, s = Math.min(1, max / Math.max(src.width, src.height));
  const raw = document.createElement('canvas');
  raw.width = Math.round(src.width * s); raw.height = Math.round(src.height * s);
  raw.getContext('2d').drawImage(src, 0, 0, raw.width, raw.height);
  const cv = enhance(raw);

  $('busy').hidden = false; $('busyText').textContent = 'Preparing your trigger…'; $('busyBar').style.width = '0%';
  await new Promise((r) => setTimeout(r, 60));
  try {
    const comp = new Compiler();
    await comp.compileImageTargets([cv], (p) => { $('busyBar').style.width = Math.round(p) + '%'; $('busyText').textContent = 'Preparing your trigger… ' + Math.round(p) + '%'; });
    const sc = scoreTarget(comp);
    const mind = comp.exportData();
    const th = document.createElement('canvas'); const ts = 160 / Math.max(raw.width, raw.height);
    th.width = Math.round(raw.width * ts); th.height = Math.round(raw.height * ts);
    th.getContext('2d').drawImage(raw, 0, 0, th.width, th.height);
    trigger = { mind, thumb: th.toDataURL('image/jpeg', 0.8), aspect: raw.height / raw.width, level: sc.level };
    const ok = await kvSet('trigger', trigger);
    const saveNote = ok ? '' : ' (Could not save for next time on this browser.)';
    if (sc.level === 'good') msg('trigMsg', 'Trigger ready. Detail: good.' + saveNote, 'ok');
    else if (sc.level === 'fair') msg('trigMsg', 'Trigger saved. Detail: fair. It should work, but a busier picture will be steadier.' + saveNote, 'warn');
    else msg('trigMsg', 'Saved, but this image has very few details, so tracking will be shaky or may fail. Use a busy picture with lots of corners and texture (a drawing, a map, a pattern, a crowded photo).' + saveNote, 'warn');
  } catch (e) {
    console.error(e);
    msg('trigMsg', 'Could not use this image. Try a different, more detailed picture.', 'err');
  }
  $('busy').hidden = true;
  refreshHome();
}

function loadImageFile(file) {
  return new Promise((res, rej) => {
    const url = URL.createObjectURL(file), im = new Image();
    im.onload = () => { URL.revokeObjectURL(url); res(im); };
    im.onerror = () => { URL.revokeObjectURL(url); rej(new Error('bad image')); };
    im.src = url;
  });
}
$('fileTrigger').onchange = async (e) => {
  const f = e.target.files[0]; e.target.value = '';
  if (!f) return;
  try { await useTriggerCanvas(await loadImageFile(f)); } catch (err) { msg('trigMsg', 'That file is not an image I can read.', 'err'); }
};

// camera scan with a guide frame
let scanStream = null;
async function startScan() {
  msg('trigMsg', '');
  try {
    scanStream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 } }, audio: false });
  } catch (e) {
    msg('trigMsg', 'Camera blocked. Allow camera access for this site, or use "Choose image" instead.', 'err'); return;
  }
  const v = $('scanVideo'); v.srcObject = scanStream; await v.play().catch(() => {});
  show('scan');
}
function stopScan() { if (scanStream) scanStream.getTracks().forEach((t) => t.stop()); scanStream = null; $('scanVideo').srcObject = null; }
$('btnScan').onclick = startScan;
$('scanCancel').onclick = () => { stopScan(); show('home'); };
// After capturing, the user drags 4 corners onto the trigger; we then flatten it into a straight rectangle.
let shot = null, corners = [], dragging = -1, cview = { s: 1, ox: 0, oy: 0 };
function solveH(dst, src) {                      // homography mapping dst points -> src points
  const A = [], b = [];
  for (let i = 0; i < 4; i++) {
    const [x, y] = dst[i], [u, v] = src[i];
    A.push([x, y, 1, 0, 0, 0, -u * x, -u * y]); b.push(u);
    A.push([0, 0, 0, x, y, 1, -v * x, -v * y]); b.push(v);
  }
  for (let c = 0; c < 8; c++) {                  // gaussian elimination
    let p = c; for (let r = c + 1; r < 8; r++) if (Math.abs(A[r][c]) > Math.abs(A[p][c])) p = r;
    [A[c], A[p]] = [A[p], A[c]]; [b[c], b[p]] = [b[p], b[c]];
    for (let r = c + 1; r < 8; r++) { const f = A[r][c] / A[c][c]; for (let k = c; k < 8; k++) A[r][k] -= f * A[c][k]; b[r] -= f * b[c]; }
  }
  const h = new Array(8);
  for (let r = 7; r >= 0; r--) { let t = b[r]; for (let k = r + 1; k < 8; k++) t -= A[r][k] * h[k]; h[r] = t / A[r][r]; }
  return h;
}
function rectify(srcCanvas, q) {
  const d = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
  let w = (d(q[0], q[1]) + d(q[3], q[2])) / 2, hh = (d(q[0], q[3]) + d(q[1], q[2])) / 2;
  const sc = Math.min(1, 1000 / Math.max(w, hh)); w = Math.max(16, Math.round(w * sc)); hh = Math.max(16, Math.round(hh * sc));
  const H = solveH([[0, 0], [w, 0], [w, hh], [0, hh]], q);
  const sx = srcCanvas.getContext('2d', { willReadFrequently: true }), sw = srcCanvas.width, sh = srcCanvas.height;
  const sd = sx.getImageData(0, 0, sw, sh).data;
  const out = document.createElement('canvas'); out.width = w; out.height = hh;
  const ox = out.getContext('2d'), od = ox.createImageData(w, hh), o = od.data;
  for (let y = 0; y < hh; y++) for (let x = 0; x < w; x++) {
    const z = H[6] * x + H[7] * y + 1, u = (H[0] * x + H[1] * y + H[2]) / z, v = (H[3] * x + H[4] * y + H[5]) / z;
    const x0 = Math.floor(u), y0 = Math.floor(v), fx = u - x0, fy = v - y0, i = (y * w + x) * 4;
    if (x0 < 0 || y0 < 0 || x0 >= sw - 1 || y0 >= sh - 1) { o[i] = o[i + 1] = o[i + 2] = 128; o[i + 3] = 255; continue; }
    const a = (y0 * sw + x0) * 4, b2 = a + 4, c2 = a + sw * 4, d2 = c2 + 4;
    for (let k = 0; k < 3; k++) o[i + k] = sd[a + k] * (1 - fx) * (1 - fy) + sd[b2 + k] * fx * (1 - fy) + sd[c2 + k] * (1 - fx) * fy + sd[d2 + k] * fx * fy;
    o[i + 3] = 255;
  }
  ox.putImageData(od, 0, 0);
  return out;
}
function drawCrop() {
  const cv = $('cropCv'), x = cv.getContext('2d');
  x.clearRect(0, 0, cv.width, cv.height);
  x.drawImage(shot, cview.ox, cview.oy, shot.width * cview.s, shot.height * cview.s);
  const P = corners.map(([u, v]) => [cview.ox + u * cview.s, cview.oy + v * cview.s]);
  x.lineWidth = 3; x.strokeStyle = '#ff8800'; x.beginPath(); P.forEach(([a, b], i) => (i ? x.lineTo(a, b) : x.moveTo(a, b))); x.closePath(); x.stroke();
  P.forEach(([a, b]) => { x.fillStyle = 'rgba(255,136,0,.85)'; x.beginPath(); x.arc(a, b, 15, 0, 7); x.fill(); x.strokeStyle = '#fff'; x.lineWidth = 2; x.stroke(); });
}
function layoutCrop() {
  const wrap = $('cropWrap'), cv = $('cropCv'), r = devicePixelRatio > 1 ? 2 : 1;
  cv.width = wrap.clientWidth * r; cv.height = wrap.clientHeight * r;
  cview.s = Math.min(cv.width / shot.width, cv.height / shot.height) * 0.94;
  cview.ox = (cv.width - shot.width * cview.s) / 2; cview.oy = (cv.height - shot.height * cview.s) / 2;
  drawCrop();
}
function openCrop(canvas, quad) {
  shot = canvas;
  corners = quad || [[0.2, 0.2], [0.8, 0.2], [0.8, 0.8], [0.2, 0.8]].map(([a, b]) => [a * canvas.width, b * canvas.height]);
  show('crop'); layoutCrop();
}
const cropPt = (e) => { const cv = $('cropCv'), r = cv.getBoundingClientRect(), k = cv.width / r.width; return [(e.clientX - r.left) * k, (e.clientY - r.top) * k]; };
$('cropCv').addEventListener('pointerdown', (e) => {
  const [px, py] = cropPt(e); let best = -1, bd = 1e9;
  corners.forEach(([u, v], i) => { const d = Math.hypot(cview.ox + u * cview.s - px, cview.oy + v * cview.s - py); if (d < bd) { bd = d; best = i; } });
  if (bd < 90) { dragging = best; $('cropCv').setPointerCapture(e.pointerId); }
});
$('cropCv').addEventListener('pointermove', (e) => {
  if (dragging < 0) return;
  const [px, py] = cropPt(e);
  corners[dragging] = [Math.min(Math.max((px - cview.ox) / cview.s, 0), shot.width), Math.min(Math.max((py - cview.oy) / cview.s, 0), shot.height)];
  drawCrop();
});
const endDrag = () => { dragging = -1; };
$('cropCv').addEventListener('pointerup', endDrag); $('cropCv').addEventListener('pointercancel', endDrag);
addEventListener('resize', () => { if (!$('crop').hidden && shot) layoutCrop(); });
$('cropRetake').onclick = () => { shot = null; startScan(); };
$('cropUse').onclick = async () => {
  const q = corners.slice(); shot_ = shot; shot = null; show('home');
  await useTriggerCanvas(rectify(shot_, q));
};
let shot_ = null;
$('scanShot').onclick = () => {
  const v = $('scanVideo'), g = $('guide').getBoundingClientRect(), r = v.getBoundingClientRect();
  const vw = v.videoWidth, vh = v.videoHeight;
  const cv = document.createElement('canvas'); cv.width = vw; cv.height = vh;
  cv.getContext('2d').drawImage(v, 0, 0, vw, vh);
  // start the 4 corners where the guide square was
  const s = Math.max(r.width / vw, r.height / vh), ox = (vw * s - r.width) / 2, oy = (vh * s - r.height) / 2;
  const gx = (g.left - r.left + ox) / s, gy = (g.top - r.top + oy) / s, gw = g.width / s, gh = g.height / s;
  stopScan();
  openCrop(cv, [[gx, gy], [gx + gw, gy], [gx + gw, gy + gh], [gx, gy + gh]]);
};
if (DEBUG0) window.__crop = { set: (q) => { corners = q; drawCrop(); }, get: () => corners.slice(), shot: () => [shot && shot.width, shot && shot.height] };

/* ---------- step 2: model ---------- */
const draco = new DRACOLoader(); draco.setDecoderPath('lib/draco/');
function gltfLoader() { const l = new GLTFLoader(); l.setDRACOLoader(draco); l.setMeshoptDecoder(MeshoptDecoder); return l; }

// Parse a .glb and return a group: base on y=0, centred, largest side = 1
function buildModel(buf) {
  return new Promise((res, rej) => {
    gltfLoader().parse(buf.slice(0), '', (gltf) => {
      const root = gltf.scene;
      root.updateMatrixWorld(true);
      const box = new THREE.Box3().setFromObject(root);
      const size = box.getSize(new THREE.Vector3()), c = box.getCenter(new THREE.Vector3());
      const m = Math.max(size.x, size.y, size.z) || 1;
      const inner = new THREE.Group(); inner.add(root);
      root.position.set(-c.x, -box.min.y, -c.z);
      const g = new THREE.Group(); g.add(inner); g.scale.setScalar(1 / m);
      const outer = new THREE.Group(); outer.add(g);
      outer.userData.height = size.y / m; outer.userData.width = Math.max(size.x, size.z) / m;
      res(outer);
    }, rej);
  });
}
$('fileModel').onchange = async (e) => {
  const f = e.target.files[0]; e.target.value = '';
  if (!f) return;
  if (!/\.glb$/i.test(f.name)) { msg('modelMsg', 'Please choose a single .glb file. (.gltf files with separate textures, and .obj, .fbx, .usdz are not supported.)', 'err'); return; }
  msg('modelMsg', 'Reading model…');
  try {
    const buf = await f.arrayBuffer();
    await buildModel(buf);   // check it opens
    model = { buf, name: f.name, size: f.size };
    const ok = await kvSet('model', model);
    msg('modelMsg', f.size > 40 * 1048576
      ? 'Model ready, but it is large and may be slow or crash on older phones.'
      : 'Model ready.' + (ok ? '' : ' (Could not save for next time on this browser.)'), f.size > 40 * 1048576 ? 'warn' : 'ok');
  } catch (err) {
    console.error(err);
    model = await kvGet('model') || null;
    msg('modelMsg', 'This file could not be opened as a 3D model. Try exporting it again as .glb.', 'err');
  }
  refreshHome();
};

$('btnClear').onclick = async () => {
  if (!confirm('Remove the saved trigger and model from this phone?')) return;
  await kvDel('trigger'); await kvDel('model'); trigger = null; model = null;
  msg('trigMsg', ''); msg('modelMsg', ''); refreshHome();
};

/* ---------- lights ---------- */
function addLights(scene) {
  scene.add(new THREE.HemisphereLight(0xffffff, 0x888888, 1.6));
  const d = new THREE.DirectionalLight(0xffffff, 1.2); d.position.set(1, 2, 1.5); scene.add(d);
}

/* ---------- preview ---------- */
let pv = null;
async function openPreview() {
  show('preview');
  const box = $('pvBox'); box.innerHTML = '';
  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2)); renderer.setClearColor(0xdddddd, 1);
  box.appendChild(renderer.domElement);
  const scene = new THREE.Scene(); addLights(scene);
  const camera = new THREE.PerspectiveCamera(40, 1, 0.01, 100);
  const resize = () => { const w = box.clientWidth, h = box.clientHeight; renderer.setSize(w, h); camera.aspect = w / h; camera.updateProjectionMatrix(); };
  resize(); addEventListener('resize', resize);
  try {
    const m = await buildModel(model.buf); scene.add(m);
    const h = m.userData.height;
    camera.position.set(0, h * 0.6, 2.4); const ctl = new OrbitControls(camera, renderer.domElement);
    ctl.target.set(0, h * 0.5, 0); ctl.enableDamping = true; ctl.autoRotate = true; ctl.autoRotateSpeed = 2; ctl.update();
    const loop = () => { ctl.update(); renderer.render(scene, camera); };
    renderer.setAnimationLoop(loop);
    pv = { renderer, resize };
  } catch (e) { box.textContent = 'Could not show this model.'; }
}
function closePreview() {
  if (pv) { pv.renderer.setAnimationLoop(null); removeEventListener('resize', pv.resize); pv.renderer.dispose(); pv = null; }
  $('pvBox').innerHTML = ''; show('home');
}
$('btnPreview').onclick = openPreview;
$('pvBack').onclick = closePreview;

/* ---------- AR ---------- */
// Tuning knobs. (In debug mode they can be set from the address bar for testing.)
const CFG = { minCF: 0.001, beta: 1000, miss: 6, warm: 4, alpha: 0.15, pr: 1.5 };
const DEBUG = /[?&]debug\b/.test(location.search);
if (DEBUG) { const q = new URLSearchParams(location.search); Object.keys(CFG).forEach((k) => { if (q.has(k)) CFG[k] = parseFloat(q.get(k)); }); }

// Phone rotation from the motion sensors. Used to keep the model in place while the trigger is out of view.
const gyro = { q: new THREE.Quaternion(), ok: false, w: 0, t: 0 };
const _e = new THREE.Euler(), _q1 = new THREE.Quaternion(-Math.SQRT1_2, 0, 0, Math.SQRT1_2), _q0 = new THREE.Quaternion(), _z = new THREE.Vector3(0, 0, 1), _prev = new THREE.Quaternion();
function onOrient(e) {
  if (e.alpha === null || e.alpha === undefined) return;
  const r = THREE.MathUtils.degToRad, orient = r((screen.orientation && screen.orientation.angle) || window.orientation || 0);
  _prev.copy(gyro.q);
  _e.set(r(e.beta), r(e.alpha), -r(e.gamma), 'YXZ');
  gyro.q.setFromEuler(_e).multiply(_q1).multiply(_q0.setFromAxisAngle(_z, -orient));
  const now = performance.now();
  if (gyro.ok && gyro.t) gyro.w = 2 * Math.acos(Math.min(1, Math.abs(_prev.dot(gyro.q)))) / (Math.max(1, now - gyro.t) / 1000);
  gyro.t = now; gyro.ok = true;
}
async function askMotion() {            // must be called straight from the tap (iOS rule)
  try {
    if (typeof DeviceOrientationEvent !== 'undefined' && DeviceOrientationEvent.requestPermission) {
      if ((await DeviceOrientationEvent.requestPermission()) !== 'granted') return false;
    }
    gyro.ok = false; gyro.t = 0; gyro.w = 0;
    addEventListener('deviceorientation', onOrient);
    return true;
  } catch (e) { return false; }
}

let ar = null;
const clamp = (v) => Math.min(Math.max(v, 0.1), 8);
async function openAR() {
  const motionP = askMotion();
  show('ar');
  const hint = $('arHint');
  const setHint = (text, cls) => { hint.textContent = text; hint.classList.remove('found', 'held'); if (cls) hint.classList.add(cls); };
  setHint('Starting camera…');
  const box = $('arBox'); box.innerHTML = '';
  let k = 1, yaw = 0, mindar = null, url = null;
  const holder = new THREE.Group();
  const spin = new THREE.Group(); holder.add(spin);
  const apply = () => { holder.scale.setScalar(k); spin.rotation.y = THREE.MathUtils.degToRad(yaw); $('arPct').textContent = Math.round(k * 100) + '%'; };

  // ask the camera for a sharper picture: it helps the tracker (restored right after start)
  const gum = navigator.mediaDevices && navigator.mediaDevices.getUserMedia ? navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices) : null;
  if (gum) navigator.mediaDevices.getUserMedia = (c) => gum(c && c.video && typeof c.video === 'object'
    ? { ...c, video: { ...c.video, width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 30 } } } : c);
  try {
    const hasMotion = await motionP;
    url = URL.createObjectURL(new Blob([trigger.mind]));
    mindar = new MindARThree({ container: box, imageTargetSrc: url, uiLoading: 'no', uiScanning: 'no', uiError: 'no', maxTrack: 1,
      filterMinCF: CFG.minCF, filterBeta: CFG.beta, missTolerance: CFG.miss, warmupTolerance: CFG.warm });
    const { renderer, scene, camera } = mindar;
    renderer.setPixelRatio(Math.min(devicePixelRatio, CFG.pr));
    addLights(scene);
    const anchor = mindar.addAnchor(0);     // used for tracking only; the model lives in `world` so it can stay put when the trigger is lost
    const world = new THREE.Group(); world.visible = false; scene.add(world); world.add(holder);
    const m = await buildModel(model.buf);
    m.rotation.x = Math.PI / 2;             // model "up" points out of the trigger, toward you
    spin.add(m);
    apply();

    const tp = new THREE.Vector3(), tq = new THREE.Quaternion(), ts = new THREE.Vector3();
    const rawP = new THREE.Vector3(), rawQ = new THREE.Quaternion(), rawS = new THREE.Vector3(), lastG = new THREE.Quaternion(), dq = new THREE.Quaternion();
    let have = false, first = true, mode = 'none', shown = '', reacq = 0, t0 = performance.now();
    const samples = DEBUG ? (window.__samples = []) : null;
    const update = () => {
      let now = 'none';
      if (anchor.visible) {
        anchor.group.matrix.decompose(rawP, rawQ, rawS);
        lastG.copy(gyro.q); have = true; now = 'tracked';
        tp.copy(rawP); tq.copy(rawQ); ts.copy(rawS);
      } else if (have && hasMotion && gyro.ok && performance.now() - gyro.t < 1000) {
        // trigger out of view: turn the last known pose opposite to how the phone has turned
        dq.copy(gyro.q).invert().multiply(lastG);
        tp.copy(rawP).applyQuaternion(dq); tq.copy(dq).multiply(rawQ); ts.copy(rawS); now = 'held';
      }
      if (now === 'none') { world.visible = false; first = true; }
      else {
        world.visible = true;
        if (first) { world.position.copy(tp); world.quaternion.copy(tq); world.scale.copy(ts); first = false; }
        else {
          let a;
          if (now === 'held') a = 0.7;
          else {
            // steady when the phone is still, quick when it moves
            const w = hasMotion && gyro.ok ? gyro.w : 1;
            a = CFG.alpha + w * 0.9;
            a = Math.max(a, tp.distanceTo(world.position) / (rawS.x || 1) * 25);
            if (mode === 'held') reacq = 10;
            if (reacq > 0) { reacq--; a = Math.min(a, 0.35); }
            a = Math.min(1, a);
          }
          world.position.lerp(tp, a); world.quaternion.slerp(tq, a); world.scale.copy(ts);
        }
      }
      if (samples && samples.length < 1500) samples.push([rawP.x, rawP.y, rawP.z, world.position.x, world.position.y, world.position.z, rawS.x, now === 'tracked' ? 1 : now === 'held' ? 2 : 0, performance.now()]);
      mode = now;
      if (now !== shown) {
        shown = now;
        if (now === 'tracked') setHint('Trigger found. Walk around to look at the model.', 'found');
        else if (now === 'held') setHint('Trigger out of view. The model is held in place. Point the camera back at the trigger.', 'held');
        else if (have) setHint('Trigger lost. Point the camera back at it.');
      }
      if (!have && performance.now() - t0 > 10000 && shown !== 'tips') {
        shown = 'tips'; setHint('Not found yet. Hold the phone 20 to 40 cm away, keep the trigger flat and well lit, and fill most of the screen with it.');
      }
    };

    await mindar.start();
    if (gum) navigator.mediaDevices.getUserMedia = gum;
    setHint('Point the camera at your trigger.');
    renderer.setAnimationLoop(() => { update(); renderer.render(scene, camera); });
    ar = { mindar, url, bump: (f) => { k = clamp(k * f); apply(); }, set: (v) => { k = clamp(v); apply(); }, get k() { return k; }, turn: () => { yaw = (yaw + 45) % 360; apply(); },
      dbg: () => ({ mode, have, gyro: gyro.ok, visible: world.visible, pos: world.position.toArray(), quat: world.quaternion.toArray() }) };
    if (DEBUG) window.__ar = ar;
  } catch (e) {
    console.error(e);
    if (gum) navigator.mediaDevices.getUserMedia = gum;
    setHint(/denied|permission|NotAllowed/i.test(String(e && (e.name || e.message || e)))
      ? 'Camera blocked. Allow camera access for this site (in Safari settings), then try again.'
      : 'Could not start AR on this device. Make sure the page is opened with https.');
    ar = { mindar, url, bump() {}, set() {}, turn() {}, k: 1, dbg: () => ({}) };
  }
}
function closeAR() {
  removeEventListener('deviceorientation', onOrient); gyro.ok = false;
  if (ar) {
    try { ar.mindar && ar.mindar.renderer.setAnimationLoop(null); ar.mindar && ar.mindar.stop(); } catch (e) {}
    if (ar.url) URL.revokeObjectURL(ar.url);
    ar = null;
  }
  $('arBox').innerHTML = ''; show('home');
}
// free the camera if the user leaves the page or switches app
document.addEventListener('visibilitychange', () => { if (document.hidden && ar) closeAR(); });
$('btnAR').onclick = openAR;
$('arBack').onclick = closeAR;
$('arBigger').onclick = () => ar && ar.bump(1.15);
$('arSmaller').onclick = () => ar && ar.bump(1 / 1.15);
$('arTurn').onclick = () => ar && ar.turn();

// pinch to resize
let d0 = null, k0 = 1;
const dist = (t) => Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY);
const arScreen = $('ar');
arScreen.addEventListener('touchstart', (e) => { if (ar && e.touches.length === 2) { d0 = dist(e.touches); k0 = ar.k; } }, { passive: false });
arScreen.addEventListener('touchmove', (e) => { if (ar && d0 && e.touches.length === 2) { e.preventDefault(); ar.set(k0 * dist(e.touches) / d0); } }, { passive: false });
arScreen.addEventListener('touchend', (e) => { if (e.touches.length < 2) d0 = null; });
document.addEventListener('gesturestart', (e) => e.preventDefault());

/* ---------- start ---------- */
(async () => {
  trigger = (await kvGet('trigger')) || null;
  model = (await kvGet('model')) || null;
  refreshHome(); show('home');
})();
