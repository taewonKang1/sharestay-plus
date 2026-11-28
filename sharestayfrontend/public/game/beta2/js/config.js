/* 관리자 난이도 설정 (DD.Cfg)
 * GET https://api.sharestay.dpdns.org/api/public/game-config/zombie → { game, values:{...}, updatedAt }
 * - 2.5초 안에 못 받으면(또는 CORS·오프라인) 조용히 기본값을 쓴다.
 * - ?cfg=off      : 서버에서 받지 않음
 * - ?cfgjson=...  : (시험용) URL 인코딩한 JSON 으로 값을 덮어씀. 이때도 서버에서 받지 않음.
 * 숫자만 받는다(daySpawn 만 숫자 15개 목록). 배수는 기본 1, startCoins 는 절대값(기본 300), headshotMult 기본 2.
 * 값을 쓰는 곳: data.js(체력·보상·낮밤 길이), zombies.js(속도·피해), daynight.js(마릿수·간격·러너 비율·시작 코인),
 *              weapons.js(플레이어 피해·헤드샷), turrets.js(터렛 피해), house.js·map.js(집·금고 체력), player.js(플레이어 체력).
 * 가격(turretPrice, shopPrice)은 받았을 때와 새 게임에서 DD.Data 의 가격표에 곱해 넣는다(원래 값은 따로 보관).
 */
(function () {
  'use strict';
  var DD = window.DD = window.DD || {};

  var URL_CFG = 'https://api.sharestay.dpdns.org/api/public/game-config/zombie';
  var TIMEOUT_MS = 2500;

  var DEFAULTS = {
    zombieHp: 1, zombieSpeed: 1, zombieDamage: 1, spawnCount: 1, spawnInterval: 1, runnerRatio: 1,
    bossHp: 1, bossDamage: 1, playerHp: 1, playerDamage: 1, headshotMult: 2,
    houseHp: 1, vaultHp: 1, turretDamage: 1, turretPrice: 1, shopPrice: 1, coinReward: 1,
    startCoins: 300, dayLength: 1, nightLength: 1
  };
  // 너무 엉뚱한 값은 막는다(관리 화면 실수 대비)
  var LIMITS = {
    startCoins: [0, 1000000], headshotMult: [1, 10], spawnInterval: [0.1, 10], dayLength: [0.2, 5], nightLength: [0.2, 5]
  };
  var MUL_LIMIT = [0, 20];

  var values = {};
  var daySpawnList = null;
  var source = 'default';   // 'default' | 'server' | 'url'
  var updatedAt = null;
  var listeners = [];

  function clampKey(k, v) {
    var lim = LIMITS[k] || MUL_LIMIT;
    if (v < lim[0]) v = lim[0];
    if (v > lim[1]) v = lim[1];
    return v;
  }

  function accept(obj) {
    if (!obj || typeof obj !== 'object') return 0;
    var n = 0;
    for (var k in DEFAULTS) {
      if (!DEFAULTS.hasOwnProperty(k) || !obj.hasOwnProperty(k)) continue;
      var v = obj[k];
      if (typeof v === 'string' && v.trim() !== '' && !isNaN(+v)) v = +v;
      if (typeof v !== 'number' || !isFinite(v)) continue;
      values[k] = clampKey(k, v);
      n++;
    }
    if (Array.isArray(obj.daySpawn)) {
      var list = [];
      for (var i = 0; i < obj.daySpawn.length && i < 15; i++) {
        var d = obj.daySpawn[i];
        if (typeof d === 'string' && d.trim() !== '' && !isNaN(+d)) d = +d;
        if (typeof d !== 'number' || !isFinite(d)) { list = null; break; }
        list.push(clampKey('daySpawn', d));
      }
      if (list && list.length) { daySpawnList = list; n++; }
    }
    return n;
  }

  function get(k) {
    if (values.hasOwnProperty(k)) return values[k];
    return DEFAULTS.hasOwnProperty(k) ? DEFAULTS[k] : 1;
  }

  // 일차별 마릿수 배수(1~15일, 그 뒤는 마지막 값)
  function daySpawn(day) {
    if (!daySpawnList || !daySpawnList.length) return 1;
    var i = Math.max(1, day | 0) - 1;
    if (i >= daySpawnList.length) i = daySpawnList.length - 1;
    return daySpawnList[i];
  }

  // ---- 가격표에 배수 적용 (원래 값 보관 → 여러 번 불러도 한 번만 곱함)
  var basePrices = null;
  function snapshot() {
    var D = DD.Data;
    if (!D || basePrices) return;
    basePrices = { turrets: {}, up: {}, shop: [] };
    var k;
    for (k in D.turrets) if (D.turrets.hasOwnProperty(k)) basePrices.turrets[k] = D.turrets[k].price;
    for (k in D.turretUpgrades) if (D.turretUpgrades.hasOwnProperty(k)) basePrices.up[k] = { a: D.turretUpgrades[k].lv2Price, b: D.turretUpgrades[k].lv3Price };
    ['guns', 'ammo', 'mags', 'parts', 'opParts'].forEach(function (t) {
      var tb = D[t] || {};
      for (var id in tb) if (tb.hasOwnProperty(id) && typeof tb[id].price === 'number') basePrices.shop.push([t, id, tb[id].price]);
    });
  }
  function applyData() {
    var D = DD.Data;
    if (!D) return;
    snapshot();
    if (!basePrices) return;
    var tp = get('turretPrice'), sp = get('shopPrice'), k;
    for (k in basePrices.turrets) if (D.turrets[k]) D.turrets[k].price = Math.round(basePrices.turrets[k] * tp);
    for (k in basePrices.up) {
      if (!D.turretUpgrades[k]) continue;
      D.turretUpgrades[k].lv2Price = Math.round(basePrices.up[k].a * tp);
      D.turretUpgrades[k].lv3Price = Math.round(basePrices.up[k].b * tp);
    }
    for (var i = 0; i < basePrices.shop.length; i++) {
      var r = basePrices.shop[i], it = D[r[0]] && D[r[0]][r[1]];
      if (it && r[2] > 0) it.price = Math.round(r[2] * sp);
    }
  }

  function changed() {
    applyData();
    for (var i = 0; i < listeners.length; i++) { try { listeners[i](values); } catch (e) { } }
    if (DD.Bus && DD.Bus.emit) { try { DD.Bus.emit('config:loaded', { source: source, values: values }); } catch (e) { } }
  }

  function param(name) {
    try {
      var m = new RegExp('[?&]' + name + '=([^&#]*)').exec(window.location.search || '');
      return m ? decodeURIComponent(m[1].replace(/\+/g, ' ')) : null;
    } catch (e) { return null; }
  }

  var ready = false;
  var readyCbs = [];
  function markReady() {
    if (ready) return;
    ready = true;
    for (var i = 0; i < readyCbs.length; i++) { try { readyCbs[i](); } catch (e) { } }
    readyCbs.length = 0;
  }

  function load() {
    var cj = param('cfgjson');
    if (cj) {
      try {
        var o = JSON.parse(cj);
        if (accept(o && o.values ? o.values : o)) { source = 'url'; changed(); }
      } catch (e) { /* 잘못된 JSON: 무시 */ }
      markReady();
      return;
    }
    if (param('cfg') === 'off' || typeof fetch !== 'function') { markReady(); return; }
    var done = false;
    var ctl = null;
    try { ctl = typeof AbortController === 'function' ? new AbortController() : null; } catch (e) { ctl = null; }
    var timer = setTimeout(function () {
      if (done) return;
      done = true;
      try { if (ctl) ctl.abort(); } catch (e) { }
      markReady();
    }, TIMEOUT_MS);
    var opts = { method: 'GET', cache: 'no-store', credentials: 'omit', mode: 'cors' };
    if (ctl) opts.signal = ctl.signal;
    var p;
    try { p = fetch(URL_CFG, opts); } catch (e) { p = null; }
    if (!p || !p.then) { clearTimeout(timer); done = true; markReady(); return; }
    p.then(function (res) {
      if (!res || !res.ok) throw new Error('http');
      return res.json();
    }).then(function (j) {
      if (done) return;
      done = true;
      clearTimeout(timer);
      if (j && j.values && accept(j.values)) {
        source = 'server';
        updatedAt = j.updatedAt || null;
        changed();
      }
      markReady();
    }).catch(function () {
      // CORS·오프라인·시간 초과: 조용히 기본값
      if (!done) { done = true; clearTimeout(timer); }
      markReady();
    });
  }

  DD.Cfg = {
    get: get,
    has: function (k) { return values.hasOwnProperty(k); },
    daySpawn: daySpawn,
    applyData: applyData,
    values: function () { var o = {}; for (var k in DEFAULTS) o[k] = get(k); o.daySpawn = daySpawnList ? daySpawnList.slice(0) : null; return o; },
    source: function () { return source; },
    updatedAt: function () { return updatedAt; },
    isReady: function () { return ready; },
    onReady: function (cb) { if (ready) { try { cb(); } catch (e) { } } else readyCbs.push(cb); },
    onChange: function (cb) { listeners.push(cb); },
    defaults: DEFAULTS
  };

  load();
})();
