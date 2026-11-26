/* ============ Shared helpers: message card, text fitting, QR drawing, server calls ============ */
(function (global) {
  'use strict';

  /** Build a message card. All guest text is inserted with textContent (no HTML) = XSS-safe. */
  function buildCard(data) {
    var card = document.createElement('div');
    card.className = 'mcard';
    if (data && data.id) card.setAttribute('data-id', data.id);

    var ribbon = el('div', 'mcard-new', 'NEW ♡');
    var heart = el('span', 'mcard-heart', '♥');
    var heartSm = el('span', 'mcard-heart-sm', '♡');

    var head = el('div', 'mcard-head');
    var photo = el('div', 'mcard-photo');
    setPhoto(photo, data && data.photo, data && data.name);
    var nameBox = el('div', 'mcard-namebox');
    nameBox.appendChild(el('div', 'mcard-from', 'With love from'));
    nameBox.appendChild(el('div', 'mcard-name', (data && data.name) || 'Your Name'));
    head.appendChild(photo); head.appendChild(nameBox);

    var rule = el('div', 'mcard-rule');
    var msg = el('div', 'mcard-msg');
    msg.appendChild(el('p', '', (data && data.message) || 'Write Something Special for Lim...'));

    [ribbon, heart, heartSm, head, rule, msg].forEach(function (n) { card.appendChild(n); });
    return card;
  }

  function setPhoto(photoBox, src, name) {
    photoBox.textContent = '';
    if (src) {
      var img = new Image();
      img.alt = '';
      img.decoding = 'async';
      img.onerror = function () { setPhoto(photoBox, '', name); };   // missing image -> initial
      img.src = src;
      photoBox.appendChild(img);
    } else {
      var initial = (String(name || '♡').trim().charAt(0) || '♡').toUpperCase();
      photoBox.appendChild(el('div', 'mcard-initial', initial));
    }
  }

  function updateCard(card, data) {
    card.querySelector('.mcard-name').textContent = data.name || 'Your Name';
    card.querySelector('.mcard-msg p').textContent = data.message || 'Write Something Special for Lim...';
    card.classList.toggle('is-placeholder', !data.name && !data.message);
    var box = card.querySelector('.mcard-photo');
    if (!box.querySelector('img')) setPhoto(box, '', data.name);
    fitCardText(card);
  }

  /** Shrink message font until it fits inside the card (long Thai messages stay readable). */
  function fitCardText(card) {
    var box = card.querySelector('.mcard-msg');
    var p = box.querySelector('p');
    var len = (p.textContent || '').length;
    var size = len <= 40 ? 30 : len <= 80 ? 26 : len <= 130 ? 23 : len <= 200 ? 20 : 18;
    p.style.fontSize = size + 'px';
    var guard = 0;
    while (p.scrollHeight > box.clientHeight + 1 && size > 14 && guard++ < 30) {
      size -= 1;
      p.style.fontSize = size + 'px';
      p.style.lineHeight = size < 18 ? '1.42' : '1.5';
    }
  }

  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }

  /** Draw a branded QR code (navy modules, rounded, small gold heart in the centre). */
  function drawQR(canvas, text, opt) {
    opt = opt || {};
    var size = opt.size || 600;
    var dark = opt.dark || '#14264A';
    var light = opt.light || '#FFFFFF';
    var quiet = opt.quiet == null ? 4 : opt.quiet;
    var qr = qrcode(0, 'H');
    qr.addData(text);
    qr.make();
    var count = qr.getModuleCount();
    var cell = size / (count + quiet * 2);
    canvas.width = size; canvas.height = size;
    var ctx = canvas.getContext('2d');
    ctx.fillStyle = light; ctx.fillRect(0, 0, size, size);
    ctx.fillStyle = dark;
    var c = Math.ceil(count / 2), hole = Math.round(count * 0.11);
    for (var r = 0; r < count; r++) {
      for (var col = 0; col < count; col++) {
        if (!qr.isDark(r, col)) continue;
        if (opt.heart !== false && Math.abs(r - c + 1) <= hole && Math.abs(col - c + 1) <= hole) continue;
        var x = (col + quiet) * cell, y = (r + quiet) * cell;
        ctx.fillRect(Math.floor(x), Math.floor(y), Math.ceil(cell), Math.ceil(cell));
      }
    }
    if (opt.heart !== false) {
      var cx = size / 2, cy = size / 2, s = cell * (hole * 2 + 1);
      ctx.fillStyle = light; ctx.fillRect(cx - s / 2, cy - s / 2, s, s);
      drawHeart(ctx, cx, cy + s * 0.04, s * 0.78, opt.heartColor || '#D6B15C');
    }
    return canvas;
  }

  function drawHeart(ctx, cx, cy, w, color) {
    var h = w * 0.9;
    ctx.save(); ctx.translate(cx - w / 2, cy - h / 2); ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(w / 2, h * 0.28);
    ctx.bezierCurveTo(w / 2, h * 0.05, w * 0.05, h * 0.0, w * 0.04, h * 0.34);
    ctx.bezierCurveTo(w * 0.04, h * 0.62, w * 0.36, h * 0.8, w / 2, h * 0.98);
    ctx.bezierCurveTo(w * 0.64, h * 0.8, w * 0.96, h * 0.62, w * 0.96, h * 0.34);
    ctx.bezierCurveTo(w * 0.95, h * 0.0, w / 2, h * 0.05, w / 2, h * 0.28);
    ctx.fill(); ctx.restore();
  }

  /** google.script.run as a Promise */
  function callServer(fn) {
    var args = Array.prototype.slice.call(arguments, 1);
    if (global.MTL_API) {   // GitHub Pages version: talk to the Apps Script web app over HTTPS
      var ctrl = global.AbortController ? new AbortController() : null;
      var timer = ctrl ? setTimeout(function () { ctrl.abort(); }, 60000) : null;
      return fetch(global.MTL_API, {
        method: 'POST', redirect: 'follow', cache: 'no-store',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },   // "simple" request = no CORS preflight
        body: JSON.stringify({ fn: fn, args: args }),
        signal: ctrl ? ctrl.signal : undefined
      }).then(function (r) {
        if (!r.ok) throw new Error('HTTP ' + r.status);
        return r.json();
      }).then(function (j) {
        if (timer) clearTimeout(timer);
        if (!j || !j.ok) throw new Error((j && j.error) || 'Server error');
        return j.result;
      }, function (err) { if (timer) clearTimeout(timer); throw err; });
    }
    return new Promise(function (resolve, reject) {
      var runner = google.script.run.withSuccessHandler(resolve).withFailureHandler(reject);
      runner[fn].apply(runner, args);
    });
  }

  global.MTL = { buildCard: buildCard, updateCard: updateCard, setPhoto: setPhoto, fitCardText: fitCardText,
                 drawQR: drawQR, drawHeart: drawHeart, callServer: callServer, el: el };
})(window);
