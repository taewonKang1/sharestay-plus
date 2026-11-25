(function () {
  'use strict';

  var DD = window.DD;
  if (!DD) {
    console.error('[config] DD(core.js) not found');
    return;
  }

  var DEFAULTS = {
    trafficDensity: 1,
    trafficMax: 22,
    trafficSpeed: 1,
    laneChangeRate: 1,
    rampMinutes: 6,
    lanes4At: 60,
    lanes5At: 150,
    regionInterval: 60,
    playerMaxSpeed: 1,
    playerAccel: 1,
    steering: 1,
    durability: 1,
    crashDamage: 1,
    grazeDamage: 1,
    maxCrashes: 3,
    closeGap: 2.1,
    superGap: 0.9,
    comboTime: 4,
    scoreMult: 1,
    coinMult: 1,
    nitroGain: 1,
    itemRate: 1,
    nitroBoost: 1.5,
    nitroNoLimit: 0
  };

  var API_URL = 'https://api.sharestay.dpdns.org/api/public/game-config/racing';
  var TIMEOUT_MS = 2500;

  var values = {};
  var loaded = false;
  var readyCbs = [];

  var keys = Object.keys(DEFAULTS);
  for (var i = 0; i < keys.length; i++) {
    values[keys[i]] = DEFAULTS[keys[i]];
  }

  function isFiniteNumber(v) {
    return typeof v === 'number' && isFinite(v);
  }

  function applyRemote(remote) {
    if (!remote || typeof remote !== 'object') {
      return;
    }
    for (var i = 0; i < keys.length; i++) {
      var k = keys[i];
      if (isFiniteNumber(remote[k])) {
        values[k] = remote[k];
      }
    }
  }

  function finish() {
    if (loaded) {
      return;
    }
    loaded = true;
    if (DD.Bus && typeof DD.Bus.emit === 'function') {
      DD.Bus.emit('config:loaded', values);
    }
    var cbs = readyCbs.slice();
    readyCbs.length = 0;
    for (var i = 0; i < cbs.length; i++) {
      try {
        cbs[i]();
      } catch (e) {
        console.error('[config] ready cb error', e);
      }
    }
  }

  function isCfgOff() {
    try {
      var q = window.location.search || '';
      return q.indexOf('cfg=off') !== -1;
    } catch (e) {
      return false;
    }
  }

  function load() {
    if (isCfgOff()) {
      finish();
      return;
    }
    var controller = null;
    if (typeof AbortController !== 'undefined') {
      controller = new AbortController();
    }
    var timer = setTimeout(function () {
      if (controller) {
        try {
          controller.abort();
        } catch (e) {}
      }
      console.warn('[config] fetch timeout, using defaults');
      finish();
    }, TIMEOUT_MS);

    var opts = { cache: 'no-store' };
    if (controller) {
      opts.signal = controller.signal;
    }

    fetch(API_URL, opts)
      .then(function (res) {
        if (!res.ok) {
          throw new Error('HTTP ' + res.status);
        }
        return res.json();
      })
      .then(function (json) {
        clearTimeout(timer);
        applyRemote(json && json.values);
        finish();
      })
      .catch(function (err) {
        clearTimeout(timer);
        if (err && err.name === 'AbortError') {
          return;
        }
        console.warn('[config] fetch failed, using defaults');
        finish();
      });
  }

  DD.Cfg = {
    values: values,
    loaded: false,
    get: function (key) {
      return values[key];
    },
    ready: function (cb) {
      if (typeof cb !== 'function') {
        return;
      }
      if (loaded) {
        try {
          cb();
        } catch (e) {
          console.error('[config] ready cb error', e);
        }
        return;
      }
      readyCbs.push(cb);
    }
  };

  load();
})();
