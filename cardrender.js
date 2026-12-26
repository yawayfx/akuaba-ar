// Draws the printable A4 share card: the title and a big QR code that opens the AR on someone's phone.
// A4 at 300 dpi = 2481 x 3508 pixels. Used by card.html (browser) and by the tests.
(function (root) {
  var W = 2481, H = 3508;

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

  // opts: { title, link }   deps (optional): { qrcode }
  function renderCard(canvas, opts, deps) {
    deps = deps || {};
    var qrcode = deps.qrcode || root.qrcode;
    canvas.width = W; canvas.height = H;
    var ctx = canvas.getContext('2d');
    ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, W, H);
    ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic';
    var FONT = 'Arial, Helvetica, sans-serif', cx = W / 2;

    // 1. title
    ctx.fillStyle = '#111'; ctx.font = 'bold 128px ' + FONT;
    var lines = wrapLines(ctx, opts.title, W - 2 * 354, 3), y = 520;
    for (var i = 0; i < lines.length; i++) { ctx.fillText(lines[i], cx, y); y += 150; }

    // 2. the QR code, big, with a white margin
    var q = qrcode(0, 'M'); q.addData(opts.link); q.make();
    var n = q.getModuleCount(), quiet = 4, QR = 1400, mod = Math.floor(QR / (n + 2 * quiet)), side = mod * (n + 2 * quiet);
    var qx = Math.round((W - side) / 2), qy = Math.max(y + 60, 1100);
    ctx.fillStyle = '#fff'; ctx.fillRect(qx, qy, side, side);
    ctx.fillStyle = '#000';
    for (var r = 0; r < n; r++) for (var c = 0; c < n; c++) if (q.isDark(r, c)) ctx.fillRect(qx + (c + quiet) * mod, qy + (r + quiet) * mod, mod, mod);

    // 3. what to do
    var ty = qy + side + 170;
    ctx.fillStyle = '#111'; ctx.font = 'bold 104px ' + FONT; ctx.fillText('Scan to view in AR', cx, ty);
    ctx.fillStyle = '#555'; ctx.font = '58px ' + FONT; ctx.fillText('Point your phone camera at the code.', cx, ty + 100);
    ctx.fillStyle = '#999'; ctx.font = '34px ' + FONT;
    var link = lines && String(opts.link);
    while (link.length > 20 && ctx.measureText(link).width > W - 2 * 300) link = link.slice(0, -2);
    ctx.fillText(link === String(opts.link) ? link : link + '...', cx, ty + 190);

    // 4. brand
    ctx.fillStyle = '#aaa'; ctx.font = '40px ' + FONT; ctx.fillText('Sankofa AR', cx, H - 120);
    return { qrBox: [qx, qy, side], bottom: ty + 190 };
  }

  root.renderCard = renderCard; root.CARD_SIZE = { w: W, h: H };
  if (typeof module !== 'undefined') module.exports = { renderCard: renderCard, CARD_SIZE: { w: W, h: H } };
})(typeof window !== 'undefined' ? window : globalThis);
