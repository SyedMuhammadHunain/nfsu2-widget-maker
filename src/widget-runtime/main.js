// Sticker widget runtime: plays one or more sprite sheets, each with its own per-frame delays.
// Uses only window.nfsu2Widget and bundle-local / data: assets.
(function () {
  'use strict';
  var sdk = window.nfsu2Widget;
  var root = document.getElementById('stickers');
  var SCALES = { placed: 1, smaller: 0.75, bigger: 1.25 };
  var DEFAULT_PLACE = { x: 0.92, y: 0.45, h: 0.18 };

  var data = window.__STICKERS__ || JSON.parse(sdk.assetText('assets/sprite.json'));
  var stickers = data.stickers.map(function (m, i) {
    var el = document.createElement('div');
    el.className = 'sticker';
    el.dataset.index = String(i);
    el.style.backgroundImage = 'url("' + (m.url || sdk.assetUrl('assets/' + m.sheet)) + '")';
    el.style.backgroundSize = m.cols * 100 + '% ' + m.rows * 100 + '%';
    root.appendChild(el);
    return { meta: m, el: el, frame: 0 };
  });

  var settings = Object.assign({}, sdk.settings);
  var layout = null;
  var carOk = false;
  var userHidden = false;

  function showFrame(s, i) {
    var m = s.meta;
    var c = i % m.cols;
    var r = Math.floor(i / m.cols);
    s.el.style.backgroundPositionX = m.cols > 1 ? (c * 100) / (m.cols - 1) + '%' : '0%';
    s.el.style.backgroundPositionY = m.rows > 1 ? (r * 100) / (m.rows - 1) + '%' : '0%';
    s.el.dataset.frame = String(i);
  }

  function tick(s) {
    var n = s.meta.delays.length;
    showFrame(s, s.frame);
    var delay = Math.max(20, s.meta.delays[s.frame] || 100);
    s.frame = (s.frame + 1) % n;
    if (n > 1) setTimeout(function () { tick(s); }, delay);
  }

  function place() {
    var W = innerWidth || 1920;
    var H = innerHeight || 1080;
    var rect = layout && layout.rect && layout.rect.length === 4 ? layout.rect : [0, 0, 1, 1];
    var px = rect[0] * W, py = rect[1] * H, pw = rect[2] * W, ph = rect[3] * H;
    var scale = SCALES[settings.size] || 1;
    stickers.forEach(function (s) {
      var p = s.meta.place || DEFAULT_PLACE;
      var h = Math.round(ph * p.h * scale);
      var w = Math.round(h * (s.meta.frameW / s.meta.frameH));
      var x = Math.round(Math.min(Math.max(px + p.x * pw - w / 2, px), px + pw - w));
      var y = Math.round(Math.min(Math.max(py + p.y * ph - h / 2, py), py + ph - h));
      s.el.style.width = w + 'px';
      s.el.style.height = h + 'px';
      s.el.style.transform = 'translate(' + x + 'px,' + y + 'px)';
    });
  }

  function update() {
    root.hidden = !carOk || userHidden;
  }

  sdk.on('car', function (c) {
    var ok = !!(c && c.car && c.state && c.state.world && !c.state.menu);
    if (ok !== carOk) { carOk = ok; update(); }
  });
  sdk.on('layout', function (l) { layout = l; place(); });
  sdk.on('settings', function (s) { settings = Object.assign({}, s); place(); });
  sdk.on('hotkey', function (id) {
    if (id === 'toggle') { userHidden = !userHidden; update(); }
  });
  addEventListener('resize', place);

  place();
  stickers.forEach(tick);
})();
