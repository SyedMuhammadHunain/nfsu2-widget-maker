// Sticker widget runtime: plays a sprite sheet with per-frame delays.
// Uses only window.nfsu2Widget and bundle-local / data: assets.
(function () {
  'use strict';
  var sdk = window.nfsu2Widget;
  var el = document.getElementById('sticker');
  var SIZES = { s: 0.12, m: 0.18, l: 0.26 }; // sticker height as a share of the game picture

  var data = window.__STICKER__ || {
    meta: JSON.parse(sdk.assetText('assets/sprite.json')),
    url: sdk.assetUrl('assets/sheet.png'),
  };
  var meta = data.meta;
  var n = meta.delays.length;
  var aspect = meta.frameW / meta.frameH;

  el.style.backgroundImage = 'url("' + data.url + '")';
  el.style.backgroundSize = meta.cols * 100 + '% ' + meta.rows * 100 + '%';

  var settings = Object.assign({}, sdk.settings);
  var layout = null;
  var carOk = false;
  var userHidden = false;
  var frame = 0;

  function showFrame(i) {
    var c = i % meta.cols;
    var r = Math.floor(i / meta.cols);
    el.style.backgroundPositionX = meta.cols > 1 ? (c * 100) / (meta.cols - 1) + '%' : '0%';
    el.style.backgroundPositionY = meta.rows > 1 ? (r * 100) / (meta.rows - 1) + '%' : '0%';
    el.dataset.frame = String(i);
  }

  function tick() {
    showFrame(frame);
    var delay = Math.max(20, meta.delays[frame] || 100);
    frame = (frame + 1) % n;
    if (n > 1) setTimeout(tick, delay);
  }

  function place() {
    var W = innerWidth || 1920;
    var H = innerHeight || 1080;
    var rect = layout && layout.rect && layout.rect.length === 4 ? layout.rect : [0, 0, 1, 1];
    var px = rect[0] * W, py = rect[1] * H, pw = rect[2] * W, ph = rect[3] * H;
    var place = meta.place || { x: 0.92, y: 0.45, h: 0.18 };
    var share = settings.size === 'custom' || !SIZES[settings.size] ? place.h : SIZES[settings.size];
    var h = Math.round(ph * share);
    var w = Math.round(h * aspect);
    var m = Math.round(ph * 0.03);
    var mm = settings.pos === 'custom' || !settings.pos ? 0 : m;
    var clampX = function (x) { return Math.round(Math.min(Math.max(x, px + mm), px + pw - w - mm)); };
    var clampY = function (y) { return Math.round(Math.min(Math.max(y, py + mm), py + ph - h - mm)); };
    var left = px + m, right = px + pw - w - m, center = px + (pw - w) / 2;
    var top = py + m, bottom = py + ph - h - m;
    var p;
    switch (settings.pos) {
      case 'right-mid': p = [right, py + ph * 0.6 - h - m]; break;
      case 'left-mid': p = [left, py + ph * 0.66 - h - m]; break;
      case 'top-left': p = [left, top]; break;
      case 'top-center': p = [center, top]; break;
      case 'top-right': p = [right, py + ph * 0.2]; break;
      case 'bottom-left': p = [left, bottom]; break;
      case 'bottom-right': p = [right, bottom]; break;
      default: p = [px + place.x * pw - w / 2, py + place.y * ph - h / 2]; // 'custom'
    }
    el.style.width = w + 'px';
    el.style.height = h + 'px';
    el.style.transform = 'translate(' + clampX(p[0]) + 'px,' + clampY(p[1]) + 'px)';
  }

  function update() {
    el.hidden = !carOk || userHidden;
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
  tick();
})();
