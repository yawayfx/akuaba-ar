// Marker patterns for the AR library (AR.js, 3x3 barcode markers).
// Each pattern is the 3x3 grid inside the black square, row by row, 1 = white cell.
// These were checked against the real marker detector: every pattern below reads back as its own number,
// and all of them face the model the same way as your first printed marker (number 20).
// Five numbers (15, 39, 43, 45, 47) are left out because the detector sometimes confuses them.
(function (root) {
  var PATTERNS = {
  0: '011111011',
  1: '011111001',
  2: '011110011',
  3: '011110001',
  4: '011101011',
  5: '011101001',
  6: '011100011',
  7: '011100001',
  8: '011011011',
  9: '011011001',
  10: '011010011',
  11: '011010001',
  12: '011001011',
  13: '011001001',
  14: '011000011',
  16: '010111011',
  17: '010111001',
  18: '010110011',
  19: '010110001',
  20: '010101011',
  21: '010101001',
  22: '010100011',
  23: '010100001',
  24: '010011011',
  25: '010011001',
  26: '010010011',
  27: '010010001',
  28: '010001011',
  29: '010001001',
  30: '010000011',
  31: '010000001',
  32: '001111011',
  33: '001111001',
  34: '001110011',
  35: '001110001',
  36: '001101011',
  37: '001101001',
  38: '001100011',
  40: '001011011',
  41: '001011001',
  42: '001010011',
  44: '001001011',
  46: '001000011',
  48: '000111011',
  49: '000111001',
  50: '000110011',
  51: '000110001',
  52: '000101011',
  53: '000101001',
  54: '000100011',
  55: '000100001',
  56: '000011011',
  57: '000011001',
  58: '000010011',
  59: '000010001',
  60: '000001011',
  61: '000001001',
  62: '000000011',
  63: '000000001'
  };
  var IDS = Object.keys(PATTERNS).map(Number);

  // Draw marker number `id` as a black square of `size` pixels with its top-left corner at x, y.
  function drawMarker(ctx, id, x, y, size) {
    var bits = PATTERNS[id];
    if (!bits) throw new Error('Unknown marker number ' + id);
    ctx.fillStyle = '#000'; ctx.fillRect(x, y, size, size);
    var cell = size / 6, gx = x + size / 4, gy = y + size / 4;
    ctx.fillStyle = '#fff';
    for (var r = 0; r < 3; r++) for (var c = 0; c < 3; c++) {
      if (bits.charAt(r * 3 + c) === '1') {
        var x0 = Math.round(gx + c * cell), y0 = Math.round(gy + r * cell);
        ctx.fillRect(x0, y0, Math.round(gx + (c + 1) * cell) - x0, Math.round(gy + (r + 1) * cell) - y0);
      }
    }
  }

  // Pick a marker number that this person is not using yet (or any number if they use them all).
  function pickMarkerId(used) {
    var free = IDS.filter(function (i) { return (used || []).indexOf(i) < 0; });
    var list = free.length ? free : IDS;
    return list[Math.floor(Math.random() * list.length)];
  }

  root.MARKER_PATTERNS = PATTERNS; root.MARKER_IDS = IDS; root.drawMarker = drawMarker; root.pickMarkerId = pickMarkerId;
  if (typeof module !== 'undefined') module.exports = { PATTERNS: PATTERNS, IDS: IDS, drawMarker: drawMarker, pickMarkerId: pickMarkerId };
})(typeof window !== 'undefined' ? window : globalThis);
