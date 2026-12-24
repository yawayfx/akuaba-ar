// Draws the printable A4 card: the marker (15 cm), the title, and a QR code that opens the AR.
// A4 at 300 dpi = 2481 x 3508 pixels. Used by card.html (browser) and by the tests.
(function (root) {
  var W = 2481, H = 3508, CM = 118.11;                       // pixels per centimetre at 300 dpi

  function wrapLines(ctx, text, maxWidth, maxLines) {
    var words = String(text).split(/\s+/).filter(Boolean), lines = [], line = '';
    for (var i = 0; i < words.length; i++) {
      var test = line ? line + ' ' + words[i] : words[i];
      if (ctx.measureText(test).width <= maxWidth || !line) line = test; else { lines.push(line); line = words[i]; }
    }
    if (line) lines.push(line);
    if (lines.length > maxLines) {
      lines = lines.slice(0, maxLines); var last = lines[maxLines - 1];
      while (last.length > 1 && ctx.measureText(last + '...').width > maxWidth) last = last.slice(0, -1);
      lines[maxLines - 1] = last + '...';
    }
    return lines;
  }

  // opts: { title, link, markerId }   deps (optional): { qrcode, drawMarker }
  function renderCard(canvas, opts, deps) {
    deps = deps || {};
    var qrcode = deps.qrcode || root.qrcode, drawMarker = deps.drawMarker || root.drawMarker;
    canvas.width = W; canvas.height = H;
    var ctx = canvas.getContext('2d');
    ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, W, H);
    ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic';
    var FONT = 'Arial, Helvetica, sans-serif';

    // 1. the marker: exactly 15 cm wide, with a white margin all around
    var M = Math.round(15 * CM), mx = Math.round((W - M) / 2), my = Math.round(3 * CM);
    drawMarker(ctx, opts.markerId, mx, my, M);

    // 2. small triangle under the marker: the model faces this edge
    var cx = W / 2, ty = my + M + 70;
    ctx.fillStyle = '#000'; ctx.beginPath(); ctx.moveTo(cx - 45, ty); ctx.lineTo(cx + 45, ty); ctx.lineTo(cx, ty + 75); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#777'; ctx.font = '36px ' + FONT; ctx.fillText('The model faces this edge', cx, ty + 150);

    // 3. title
    ctx.fillStyle = '#111'; ctx.font = 'bold 88px ' + FONT;
    var lines = wrapLines(ctx, opts.title, W - 2 * Math.round(3 * CM), 2), y = ty + 330;
    for (var i = 0; i < lines.length; i++) { ctx.fillText(lines[i], cx, y); y += 104; }

    // 4. QR code (left) and a short instruction (right)
    var q = qrcode(0, 'M'); q.addData(opts.link); q.make();
    var n = q.getModuleCount(), quiet = 4, QR = 640, mod = Math.floor(QR / (n + 2 * quiet)), side = mod * (n + 2 * quiet);
    var blockW = side + 90 + 800, qx = Math.round((W - blockW) / 2), qy = Math.max(y + 40, 2700);
    ctx.fillStyle = '#fff'; ctx.fillRect(qx, qy, side, side);
    ctx.fillStyle = '#000';
    for (var r = 0; r < n; r++) for (var c = 0; c < n; c++) if (q.isDark(r, c)) ctx.fillRect(qx + (c + quiet) * mod, qy + (r + quiet) * mod, mod, mod);
    ctx.textAlign = 'left'; var tx = qx + side + 90;
    ctx.fillStyle = '#111'; ctx.font = 'bold 66px ' + FONT; ctx.fillText('Scan to open', tx, qy + side / 2 - 40);
    ctx.fillStyle = '#444'; ctx.font = '46px ' + FONT;
    ctx.fillText('then point your phone', tx, qy + side / 2 + 40); ctx.fillText('at the marker above.', tx, qy + side / 2 + 100);

    // 5. brand
    ctx.textAlign = 'center'; ctx.fillStyle = '#aaa'; ctx.font = '40px ' + FONT; ctx.fillText('Sankofa AR', cx, H - 120);
    return { markerBox: [mx, my, M], qrBox: [qx, qy, side] };
  }

  root.renderCard = renderCard; root.CARD_SIZE = { w: W, h: H };
  if (typeof module !== 'undefined') module.exports = { renderCard: renderCard, CARD_SIZE: { w: W, h: H } };
})(typeof window !== 'undefined' ? window : globalThis);
