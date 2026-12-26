// Makes an uploaded .glb sit properly in table AR:
//  - standing on the table (lowest point at height 0) and centred
//  - if it is absurdly small or big (for example made in millimetres), resized to 30 cm
// A model that is already fine is returned untouched. Only a tiny wrapper node is added; nothing else in the file changes.
(function (root) {
  var MIN_OK = 0.05, MAX_OK = 2.0, TARGET = 0.3;        // metres

  function readChunks(buf) {
    var dv = new DataView(buf);
    if (buf.byteLength < 20 || dv.getUint32(0, true) !== 0x46546c67 || dv.getUint32(4, true) !== 2) return null;
    var chunks = [], off = 12, end = Math.min(dv.getUint32(8, true), buf.byteLength);
    while (off + 8 <= end) {
      var len = dv.getUint32(off, true), type = dv.getUint32(off + 4, true);
      chunks.push({ type: type, data: new Uint8Array(buf, off + 8, len) });
      off += 8 + len;
    }
    return chunks;
  }

  function mul(a, b) {                                   // 4x4 column-major
    var o = new Array(16);
    for (var c = 0; c < 4; c++) for (var r = 0; r < 4; r++) {
      var s = 0; for (var k = 0; k < 4; k++) s += a[k * 4 + r] * b[c * 4 + k]; o[c * 4 + r] = s;
    }
    return o;
  }
  function local(n) {
    if (n.matrix && n.matrix.length === 16) return n.matrix.slice();
    var t = n.translation || [0, 0, 0], q = n.rotation || [0, 0, 0, 1], s = n.scale || [1, 1, 1];
    var x = q[0], y = q[1], z = q[2], w = q[3];
    var r = [1 - 2 * (y * y + z * z), 2 * (x * y + z * w), 2 * (x * z - y * w), 0,
             2 * (x * y - z * w), 1 - 2 * (x * x + z * z), 2 * (y * z + x * w), 0,
             2 * (x * z + y * w), 2 * (y * z - x * w), 1 - 2 * (x * x + y * y), 0, 0, 0, 0, 1];
    return [r[0] * s[0], r[1] * s[0], r[2] * s[0], 0, r[4] * s[1], r[5] * s[1], r[6] * s[1], 0,
            r[8] * s[2], r[9] * s[2], r[10] * s[2], 0, t[0], t[1], t[2], 1];
  }

  // bounding box of the whole scene in metres, or null if it cannot be worked out safely
  function bounds(json, bin) {
    if ((json.extensionsUsed || []).indexOf('KHR_mesh_quantization') >= 0) return null;
    var scene = (json.scenes || [])[json.scene || 0]; if (!scene || !scene.nodes) return null;
    var mn = [Infinity, Infinity, Infinity], mx = [-Infinity, -Infinity, -Infinity], bad = false, seen = 0;
    var I = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
    // exact: look at every vertex (a rotated box would overstate the size)
    function exact(a, m) {
      var bv = json.bufferViews && json.bufferViews[a.bufferView];
      if (!bin || !bv || a.componentType !== 5126 || a.type !== 'VEC3' || a.sparse || bv.buffer !== 0) return false;
      var stride = bv.byteStride || 12, base = (bv.byteOffset || 0) + (a.byteOffset || 0);
      if (base + (a.count - 1) * stride + 12 > bin.length) return false;
      var dv = new DataView(bin.buffer, bin.byteOffset, bin.length);
      for (var i = 0; i < a.count; i++) {
        var o = base + i * stride, x = dv.getFloat32(o, true), y = dv.getFloat32(o + 4, true), z = dv.getFloat32(o + 8, true);
        for (var k = 0; k < 3; k++) {
          var c = m[k] * x + m[4 + k] * y + m[8 + k] * z + m[12 + k];
          if (c < mn[k]) mn[k] = c;
          if (c > mx[k]) mx[k] = c;
        }
      }
      return true;
    }
    function walk(idx, parent, depth) {
      if (depth > 64 || bad) return;
      var n = json.nodes[idx]; if (!n) return;
      var m = mul(parent, local(n));
      if (n.mesh !== undefined && json.meshes[n.mesh]) {
        json.meshes[n.mesh].primitives.forEach(function (p) {
          var a = p.attributes && json.accessors[p.attributes.POSITION];
          if (!a || !a.min || !a.max || a.min.length < 3) { bad = true; return; }
          if (exact(a, m)) { seen++; return; }
          for (var i = 0; i < 8; i++) {
            var v = [i & 1 ? a.max[0] : a.min[0], i & 2 ? a.max[1] : a.min[1], i & 4 ? a.max[2] : a.min[2]];
            for (var k = 0; k < 3; k++) {
              var c = m[k] * v[0] + m[4 + k] * v[1] + m[8 + k] * v[2] + m[12 + k];
              if (c < mn[k]) mn[k] = c;
              if (c > mx[k]) mx[k] = c;
            }
          }
          seen++;
        });
      }
      (n.children || []).forEach(function (c) { walk(c, m, depth + 1); });
    }
    scene.nodes.forEach(function (r) { walk(r, I, 0); });
    if (bad || !seen || !isFinite(mn[0]) || !isFinite(mx[0])) return null;
    return { min: mn, max: mx };
  }

  // arrayBuffer in -> { buffer, changed, scale, before:[w,h,d], after:[w,h,d] }
  function normalizeGlb(buf) {
    var same = { buffer: buf, changed: false };
    var chunks = readChunks(buf); if (!chunks || chunks[0].type !== 0x4e4f534a) return same;
    var json; try { json = JSON.parse(new TextDecoder().decode(chunks[0].data)); } catch (e) { return same; }
    var b = bounds(json, chunks[1] && chunks[1].type === 0x004e4942 ? chunks[1].data : null); if (!b) return same;
    var size = [b.max[0] - b.min[0], b.max[1] - b.min[1], b.max[2] - b.min[2]];
    var maxDim = Math.max(size[0], size[1], size[2]); if (!(maxDim > 0)) return same;
    var s = (maxDim < MIN_OK || maxDim > MAX_OK) ? TARGET / maxDim : 1;
    var cx = (b.min[0] + b.max[0]) / 2, cz = (b.min[2] + b.max[2]) / 2;
    var t = [-s * cx, -s * b.min[1], -s * cz], tol = 0.02 * maxDim * s;
    if (s === 1 && Math.abs(t[0]) < tol && Math.abs(t[1]) < tol && Math.abs(t[2]) < tol) { same.before = size; same.after = size; same.scale = 1; return same; }

    var scene = json.scenes[json.scene || 0];
    json.nodes.push({ name: 'SankofaFit', children: scene.nodes.slice(), scale: [s, s, s], translation: t });
    scene.nodes = [json.nodes.length - 1];

    var js = new TextEncoder().encode(JSON.stringify(json));
    var jlen = Math.ceil(js.length / 4) * 4, total = 12 + 8 + jlen;
    for (var i = 1; i < chunks.length; i++) total += 8 + Math.ceil(chunks[i].data.length / 4) * 4;
    var out = new Uint8Array(total), dv = new DataView(out.buffer);
    dv.setUint32(0, 0x46546c67, true); dv.setUint32(4, 2, true); dv.setUint32(8, total, true);
    dv.setUint32(12, jlen, true); dv.setUint32(16, 0x4e4f534a, true); out.set(js, 20); out.fill(0x20, 20 + js.length, 20 + jlen);
    var off = 20 + jlen;
    for (var j = 1; j < chunks.length; j++) {
      var d = chunks[j].data, pl = Math.ceil(d.length / 4) * 4;
      dv.setUint32(off, pl, true); dv.setUint32(off + 4, chunks[j].type, true); out.set(d, off + 8); off += 8 + pl;
    }
    return { buffer: out.buffer, changed: true, scale: s, before: size, after: [size[0] * s, size[1] * s, size[2] * s] };
  }

  root.normalizeGlb = normalizeGlb;
  if (typeof module !== 'undefined') module.exports = { normalizeGlb: normalizeGlb };
})(typeof window !== 'undefined' ? window : globalThis);
