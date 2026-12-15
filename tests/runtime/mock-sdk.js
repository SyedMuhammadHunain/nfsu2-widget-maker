// Mock window.nfsu2Widget for the runtime test. Assets come from window.__ASSETS__.
(function () {
  var listeners = {};
  var cache = {};
  var settings = { pos: 'custom', size: 'custom' };
  function emit(ev, data) {
    if (ev === 'layout') cache[ev] = data;
    (listeners[ev] || []).forEach(function (fn) { fn(data); });
  }
  window.nfsu2Widget = {
    get settings() { return settings; },
    on: function (ev, fn) { (listeners[ev] = listeners[ev] || []).push(fn); if (cache[ev]) fn(cache[ev]); },
    assetText: function (p) { return (window.__ASSETS__ || {})[p] || null; },
    assetUrl: function (p) { return p; },
  };
  window.__mock = {
    emit: emit,
    car: function (world, menu) { emit('car', { car: true, state: { world: world, menu: menu } }); },
    setSetting: function (k, v) { settings = Object.assign({}, settings, (function () { var o = {}; o[k] = v; return o; })()); emit('settings', settings); },
    hotkey: function (id) { emit('hotkey', id); },
  };
  emit('layout', { width: innerWidth, height: innerHeight, dpr: 1, rect: [0, 0, 1, 1] });
})();
