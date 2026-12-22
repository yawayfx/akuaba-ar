// Checks a .glb file in the browser BEFORE it is uploaded. Returns a short problem message, or null if it looks fine.
(function (root) {
  var MAX_BYTES = 15 * 1024 * 1024;       // matches the 15 MB limit in the database setup
  var MAX_TEX_SIDE = 4096;                // largest allowed texture width or height
  var MAX_TEX_PIXELS = 30e6;              // all textures together (phones run out of memory beyond this)
  var UNSUPPORTED = ['KHR_draco_mesh_compression', 'EXT_meshopt_compression', 'KHR_texture_basisu'];

  function imageSize(b) {                 // b = first bytes of a PNG or JPEG
    if (b.length > 24 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) {
      var w = ((b[16] << 24) | (b[17] << 16) | (b[18] << 8) | b[19]) >>> 0;
      var h = ((b[20] << 24) | (b[21] << 16) | (b[22] << 8) | b[23]) >>> 0;
      return [w, h];
    }
    if (b.length > 4 && b[0] === 0xff && b[1] === 0xd8) {
      var i = 2;
      while (i + 9 < b.length) {
        if (b[i] !== 0xff) { i++; continue; }
        var m = b[i + 1];
        if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) {
          return [(b[i + 7] << 8) | b[i + 8], (b[i + 5] << 8) | b[i + 6]];
        }
        if (m === 0xd8 || m === 0x01 || (m >= 0xd0 && m <= 0xd7)) { i += 2; continue; }
        i += 2 + ((b[i + 2] << 8) | b[i + 3]);
      }
    }
    return null;
  }

  async function checkGlb(file) {
    var mb = (file.size / 1048576).toFixed(1);
    if (!/\.glb$/i.test(file.name)) return 'Choose a .glb file.';
    if (file.size > MAX_BYTES) return 'Too big: ' + mb + ' MB. The limit is 15 MB.';
    if (file.size < 100) return 'This file is empty.';
    var dv = new DataView(await file.slice(0, 20).arrayBuffer());
    if (dv.getUint32(0, true) !== 0x46546c67) return 'This is not a valid .glb file.';
    if (dv.getUint32(4, true) !== 2) return 'Only glTF 2.0 models work.';
    var jsonLen = dv.getUint32(12, true);
    if (dv.getUint32(16, true) !== 0x4e4f534a || jsonLen > 8e6 || 20 + jsonLen > file.size) return 'This .glb file looks damaged.';
    var json;
    try { json = JSON.parse(new TextDecoder().decode(await file.slice(20, 20 + jsonLen).arrayBuffer())); }
    catch (e) { return 'This .glb file looks damaged.'; }

    var needs = (json.extensionsRequired || []).filter(function (x) { return UNSUPPORTED.indexOf(x) >= 0; });
    if (needs.length) return 'This model uses compression the app cannot show yet (' + needs.join(', ') + '). Export it again without compression.';
    if (!json.meshes || !json.meshes.length) return 'This model has no 3D shape inside.';

    var binStart = 20 + jsonLen + 8, total = 0, worst = 0;
    var images = json.images || [], views = json.bufferViews || [];
    for (var i = 0; i < images.length; i++) {
      var v = images[i].bufferView != null ? views[images[i].bufferView] : null;
      if (!v) continue;
      var from = binStart + (v.byteOffset || 0);
      var bytes = new Uint8Array(await file.slice(from, from + Math.min(v.byteLength, 262144)).arrayBuffer());
      var s = imageSize(bytes);
      if (s) { total += s[0] * s[1]; worst = Math.max(worst, s[0], s[1]); }
    }
    if (worst > MAX_TEX_SIDE) return 'The pictures on this model are too big (' + worst + ' px). Shrink them to 2048 px or less and try again.';
    if (total > MAX_TEX_PIXELS) return 'The pictures on this model use too much phone memory. Shrink them to 2048 px or less and try again.';
    return null;
  }

  root.checkGlb = checkGlb; root.GLB_MAX_MB = 15;
  if (typeof module !== 'undefined') module.exports = { checkGlb: checkGlb, imageSize: imageSize };
})(typeof window !== 'undefined' ? window : globalThis);
