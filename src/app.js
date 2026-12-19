import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { MindARThree } from 'mind-ar/dist/mindar-image-three.prod.js';
import { Compiler } from 'mind-ar/dist/mindar-image.prod.js';

const $ = (id) => document.getElementById(id);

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
  ['home', 'scan', 'preview', 'ar'].forEach((n) => { $(n).hidden = n !== name; });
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
function quality(canvas) {
  const w = 128, h = Math.max(16, Math.round(128 * canvas.height / canvas.width));
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(canvas, 0, 0, w, h);
  const d = x.getImageData(0, 0, w, h).data, g = new Float32Array(w * h);
  let sum = 0;
  for (let i = 0; i < w * h; i++) { g[i] = 0.3 * d[i * 4] + 0.59 * d[i * 4 + 1] + 0.11 * d[i * 4 + 2]; sum += g[i]; }
  const mean = sum / (w * h); let v = 0, strong = 0;
  for (let i = 0; i < w * h; i++) v += (g[i] - mean) * (g[i] - mean);
  for (let yy = 1; yy < h - 1; yy++) for (let xx = 1; xx < w - 1; xx++) {
    const i = yy * w + xx;
    if (Math.abs(g[i + 1] - g[i - 1]) + Math.abs(g[i + w] - g[i - w]) > 60) strong++;
  }
  return { std: Math.sqrt(v / (w * h)), strong: strong / (w * h) };
}

async function useTriggerCanvas(src) {
  // shrink big photos so compiling is quick on a phone
  const max = 900, s = Math.min(1, max / Math.max(src.width, src.height));
  const cv = document.createElement('canvas');
  cv.width = Math.round(src.width * s); cv.height = Math.round(src.height * s);
  cv.getContext('2d').drawImage(src, 0, 0, cv.width, cv.height);

  const q = quality(cv);
  const weak = q.strong < 0.04 || q.std < 30;
  $('busy').hidden = false; $('busyText').textContent = 'Preparing your trigger…'; $('busyBar').style.width = '0%';
  await new Promise((r) => setTimeout(r, 60));
  try {
    const comp = new Compiler();
    await comp.compileImageTargets([cv], (p) => { $('busyBar').style.width = Math.round(p) + '%'; $('busyText').textContent = 'Preparing your trigger… ' + Math.round(p) + '%'; });
    const mind = comp.exportData();
    const th = document.createElement('canvas'); const ts = 160 / Math.max(cv.width, cv.height);
    th.width = Math.round(cv.width * ts); th.height = Math.round(cv.height * ts);
    th.getContext('2d').drawImage(cv, 0, 0, th.width, th.height);
    trigger = { mind, thumb: th.toDataURL('image/jpeg', 0.8), aspect: cv.height / cv.width };
    const ok = await kvSet('trigger', trigger);
    msg('trigMsg', weak
      ? 'Saved, but this image has few details, so tracking may be shaky. A busy picture with lots of corners and contrast (a drawing, a map, a photo of a crowd or a pattern) works much better.'
      : 'Trigger ready.' + (ok ? '' : ' (Could not save for next time on this browser.)'), weak ? 'warn' : 'ok');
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
$('scanShot').onclick = async () => {
  const v = $('scanVideo'), g = $('guide').getBoundingClientRect(), r = v.getBoundingClientRect();
  const vw = v.videoWidth, vh = v.videoHeight;
  const s = Math.max(r.width / vw, r.height / vh);          // object-fit: cover
  const ox = (vw * s - r.width) / 2, oy = (vh * s - r.height) / 2;
  const sx = (g.left - r.left + ox) / s, sy = (g.top - r.top + oy) / s, sw = g.width / s, sh = g.height / s;
  const cv = document.createElement('canvas'); cv.width = Math.round(sw); cv.height = Math.round(sh);
  cv.getContext('2d').drawImage(v, sx, sy, sw, sh, 0, 0, cv.width, cv.height);
  stopScan(); show('home');
  await useTriggerCanvas(cv);
};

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
let ar = null;
const clamp = (v) => Math.min(Math.max(v, 0.1), 8);
async function openAR() {
  show('ar');
  const hint = $('arHint'); hint.classList.remove('found'); hint.textContent = 'Starting camera…';
  const box = $('arBox'); box.innerHTML = '';
  let k = 1, yaw = 0, mindar = null, url = null;
  const holder = new THREE.Group();
  const spin = new THREE.Group(); holder.add(spin);
  const apply = () => { holder.scale.setScalar(k); spin.rotation.y = THREE.MathUtils.degToRad(yaw); $('arPct').textContent = Math.round(k * 100) + '%'; };
  try {
    url = URL.createObjectURL(new Blob([trigger.mind]));
    mindar = new MindARThree({ container: box, imageTargetSrc: url, uiLoading: 'no', uiScanning: 'no', uiError: 'no', maxTrack: 1, missTolerance: 10, warmupTolerance: 4 });
    const { renderer, scene, camera } = mindar;
    renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    addLights(scene);
    const anchor = mindar.addAnchor(0);
    const m = await buildModel(model.buf);
    m.rotation.x = Math.PI / 2;            // model "up" points out of the trigger, toward you
    spin.add(m); anchor.group.add(holder);
    anchor.onTargetFound = () => { hint.textContent = 'Trigger found. Walk around to look at the model.'; hint.classList.add('found'); };
    anchor.onTargetLost = () => { hint.textContent = 'Trigger lost. Point the camera back at it.'; hint.classList.remove('found'); };
    apply();
    await mindar.start();
    hint.textContent = 'Point the camera at your trigger.';
    renderer.setAnimationLoop(() => renderer.render(scene, camera));
    ar = { mindar, url, bump: (f) => { k = clamp(k * f); apply(); }, set: (v) => { k = clamp(v); apply(); }, get k() { return k; }, turn: () => { yaw = (yaw + 45) % 360; apply(); } };
  } catch (e) {
    console.error(e);
    hint.textContent = /denied|permission|NotAllowed/i.test(String(e && (e.name || e.message || e)))
      ? 'Camera blocked. Allow camera access for this site (in Safari settings), then try again.'
      : 'Could not start AR on this device. Make sure the page is opened with https.';
    ar = { mindar, url, bump() {}, set() {}, turn() {}, k: 1 };
  }
}
function closeAR() {
  if (ar) {
    try { ar.mindar && ar.mindar.renderer.setAnimationLoop(null); ar.mindar && ar.mindar.stop(); } catch (e) {}
    if (ar.url) URL.revokeObjectURL(ar.url);
    ar = null;
  }
  $('arBox').innerHTML = ''; show('home');
}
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
