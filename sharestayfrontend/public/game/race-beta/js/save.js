(function () {
  'use strict';

  var SAVE_KEY = 'krbeta_save_v1';
  var BEST_KEY = 'krbeta_best_v1';
  var SETTINGS_KEY = 'krbeta_settings_v1';

  var DEFAULT_SAVE = {
    coins: 0,
    unlockedCars: ['car_01'],
    selectedCar: 'car_01',
    upgrades: {},
    colors: {},
    totalClosePasses: 0,
    totalDistance: 0
  };

  var DEFAULT_BEST = {
    endless: { score: 0, distance: 0 },
    daily: { score: 0, distance: 0 }
  };

  var DEFAULT_SETTINGS = {
    volume: 0.7,
    control: 'auto',
    graphics: 'mid',
    sfx: true,
    controlChosen: false
  };

  var PARTS = ['engine', 'tires', 'aero', 'nitro'];
  var MAX_LEVEL = 5;

  var _save = null;
  var _best = null;
  var _settings = null;
  var _raceEndHandled = false;

  function clone(obj) {
    return JSON.parse(JSON.stringify(obj));
  }

  function readJSON(key, fallback) {
    try {
      var raw = window.localStorage.getItem(key);
      if (!raw) {
        return clone(fallback);
      }
      var parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== 'object') {
        return clone(fallback);
      }
      return parsed;
    } catch (e) {
      return clone(fallback);
    }
  }

  function writeJSON(key, value) {
    try {
      window.localStorage.setItem(key, JSON.stringify(value));
    } catch (e) {
      // 저장 실패는 조용히 무시
    }
  }

  function getCarDef(id) {
    var cars = DD.Data.CARS;
    for (var i = 0; i < cars.length; i++) {
      if (cars[i].id === id) {
        return cars[i];
      }
    }
    return null;
  }

  function getUpgradeCost(part, level) {
    var def = DD.Data.UPGRADES[part];
    // 가격표는 data.js 의 levels[n].cost 에 있다 (예전엔 없는 costs 배열을 읽어 항상 0원이었다)
    var idx = level - 1;
    if (!def) return level * 100;
    if (def.levels && def.levels[idx] && typeof def.levels[idx].cost === 'number') {
      return def.levels[idx].cost;
    }
    if (def.costs && typeof def.costs[idx] === 'number') return def.costs[idx];
    return level * (def.baseCost || 100);
  }

  function getUpgradeLevel(part) {
    var carId = _save.selectedCar;
    var up = _save.upgrades[carId];
    if (!up) {
      return 0;
    }
    var lvl = up[part] || 0;
    if (typeof lvl !== 'number') {
      return 0;
    }
    return Math.max(0, Math.min(MAX_LEVEL, Math.floor(lvl)));
  }

  function computeStats(carId) {
    var def = getCarDef(carId);
    if (!def) {
      return null;
    }
    var up = _save.upgrades[carId] || {};
    var engine = up.engine || 0;
    var tires = up.tires || 0;
    var aero = up.aero || 0;
    var nitro = up.nitro || 0;

    var maxSpeed = def.maxSpeed;
    var accel = def.accel;
    var handling = def.handling;
    var durability = def.durability;
    var nitroEff = def.nitroEff;
    var nitroCharge = 1.0;
    var nitroDuration = 2.0;

    if (engine >= 1) {
      maxSpeed *= 1.05;
    }
    if (engine >= 2) {
      maxSpeed *= 1.05;
    }
    if (engine >= 3) {
      maxSpeed *= 1.05;
      accel *= 1.05;
    }
    if (engine >= 4) {
      maxSpeed *= 1.05;
      accel *= 1.05;
    }
    if (engine >= 5) {
      maxSpeed *= 1.05;
      accel *= 1.05;
    }

    if (tires >= 1) {
      handling *= 1.10;
    }
    if (tires >= 2) {
      handling *= 1.10;
    }
    if (tires >= 3) {
      handling *= 1.10;
      durability += 5;
    }
    if (tires >= 4) {
      handling *= 1.10;
      durability += 5;
    }
    if (tires >= 5) {
      handling *= 1.10;
      durability += 5;
    }

    if (aero >= 1) {
      durability += 10;
    }
    if (aero >= 2) {
      durability += 10;
    }
    if (aero >= 3) {
      durability += 10;
      nitroEff *= 1.05;
    }
    if (aero >= 4) {
      durability += 10;
      nitroEff *= 1.05;
    }
    if (aero >= 5) {
      durability += 10;
      nitroEff *= 1.05;
    }

    if (nitro >= 1) {
      nitroCharge *= 1.10;
    }
    if (nitro >= 2) {
      nitroCharge *= 1.10;
    }
    if (nitro >= 3) {
      nitroCharge *= 1.10;
      nitroDuration += 0.5;
    }
    if (nitro >= 4) {
      nitroCharge *= 1.10;
      nitroDuration += 0.5;
    }
    if (nitro >= 5) {
      nitroCharge *= 1.10;
      nitroDuration += 0.5;
    }

    return {
      maxSpeed: Math.round(maxSpeed),
      accel: Math.round(accel * 10) / 10,
      handling: Math.round(handling * 100) / 100,
      durability: Math.round(durability),
      nitroEff: Math.round(nitroEff * 100) / 100,
      nitroCharge: Math.round(nitroCharge * 100) / 100,
      nitroDuration: Math.round(nitroDuration * 10) / 10
    };
  }

  function persist() {
    writeJSON(SAVE_KEY, _save);
    writeJSON(BEST_KEY, _best);
    writeJSON(SETTINGS_KEY, _settings);
  }

  function init() {
    _save = readJSON(SAVE_KEY, DEFAULT_SAVE);
    _best = readJSON(BEST_KEY, DEFAULT_BEST);
    _settings = readJSON(SETTINGS_KEY, DEFAULT_SETTINGS);

    if (!_save.upgrades || typeof _save.upgrades !== 'object') {
      _save.upgrades = {};
    }
    if (!_save.colors || typeof _save.colors !== 'object') {
      _save.colors = {};
    }
    if (!_save.unlockedCars || !_save.unlockedCars.length) {
      _save.unlockedCars = ['car_01'];
    }
    if (!_save.selectedCar) {
      _save.selectedCar = 'car_01';
    }
    if (_save.coins === undefined || typeof _save.coins !== 'number') {
      _save.coins = 0;
    }
    if (_save.totalClosePasses === undefined || typeof _save.totalClosePasses !== 'number') {
      _save.totalClosePasses = 0;
    }
    if (_save.totalDistance === undefined || typeof _save.totalDistance !== 'number') {
      _save.totalDistance = 0;
    }

    if (!_best.endless) {
      _best.endless = { score: 0, distance: 0 };
    }
    if (!_best.daily) {
      _best.daily = { score: 0, distance: 0 };
    }

    if (typeof _settings.volume !== 'number') {
      _settings.volume = 0.7;
    }
    if (typeof _settings.sfx !== 'boolean') {
      _settings.sfx = true;
    }
    if (!_settings.graphics) {
      _settings.graphics = 'mid';
    }
    if (!_settings.control) {
      _settings.control = 'auto';
    }
    if (_settings.control === 'keyboard' && !_settings.controlChosen) {
      _settings.control = 'auto';
    }
    if (typeof _settings.controlChosen !== 'boolean') {
      _settings.controlChosen = false;
    }

    _raceEndHandled = false;

    DD.Bus.on('race:start', function () {
      _raceEndHandled = false;
    });
    hookProgress();

    DD.Bus.on('race:end', function (p) {
      if (_raceEndHandled) {
        return;
      }
      _raceEndHandled = true;

      var coins = p && typeof p.coins === 'number' ? p.coins : 0;
      var score = p && typeof p.score === 'number' ? p.score : 0;
      var distance = p && typeof p.distance === 'number' ? p.distance : 0;
      var closePasses = p && typeof p.closePasses === 'number' ? p.closePasses : 0;

      addCoins(coins);
      try { finishRunProgress(p); } catch (e) { console.error('[save] progress', e); }
      recordBest('endless', score, distance);

      _save.totalClosePasses += Math.round(closePasses);
      _save.totalDistance += Math.round(distance);
      persist();
    });

    persist();
  }

  function load() {
    if (!_save) {
      init();
    }
    return clone(_save);
  }

  function save() {
    persist();
  }

  function reset() {
    _save = clone(DEFAULT_SAVE);
    _best = clone(DEFAULT_BEST);
    _settings = clone(DEFAULT_SETTINGS);
    persist();
  }

  function getCars() {
    var result = [];
    var cars = DD.Data.CARS;
    for (var i = 0; i < cars.length; i++) {
      var def = cars[i];
      var owned = _save.unlockedCars.indexOf(def.id) !== -1;
      var stats = computeStats(def.id);
      result.push({
        id: def.id,
        name: def.name,
        price: def.price,
        owned: owned,
        selected: _save.selectedCar === def.id,
        stats: stats
      });
    }
    return result;
  }

  function selectCar(id) {
    if (_save.unlockedCars.indexOf(id) === -1) {
      return { ok: false, reason: '차량이 해금되지 않았습니다.' };
    }
    _save.selectedCar = id;
    persist();
    return { ok: true, reason: '' };
  }

  function buyCar(id) {
    var def = getCarDef(id);
    if (!def) {
      return { ok: false, reason: '존재하지 않는 차량입니다.' };
    }
    if (_save.unlockedCars.indexOf(id) !== -1) {
      return { ok: false, reason: '이미 보유한 차량입니다.' };
    }
    if (_save.coins < def.price) {
      return { ok: false, reason: '코인이 부족합니다.' };
    }
    _save.coins -= def.price;
    _save.unlockedCars.push(id);
    _save.selectedCar = id;
    persist();
    return { ok: true, reason: '' };
  }

  function upgrade(part, level) {
    if (PARTS.indexOf(part) === -1) {
      return { ok: false, reason: '잘못된 부위입니다.', cost: 0 };
    }
    var carId = _save.selectedCar;
    var current = getUpgradeLevel(part);
    var target = (level === undefined) ? current + 1 : level;
    if (target <= current) {
      return { ok: false, reason: '이미 해당 단계입니다.', cost: 0 };
    }
    if (target > MAX_LEVEL) {
      return { ok: false, reason: '최대 단계입니다.', cost: 0 };
    }
    var cost = 0;
    for (var lvl = current + 1; lvl <= target; lvl++) {
      cost += getUpgradeCost(part, lvl);
    }
    if (_save.coins < cost) {
      return { ok: false, reason: '코인이 부족합니다.', cost: cost };
    }
    _save.coins -= cost;
    if (!_save.upgrades[carId]) {
      _save.upgrades[carId] = {};
    }
    _save.upgrades[carId][part] = target;
    persist();
    return { ok: true, reason: '', cost: cost };
  }

  function getStats(carId) {
    return computeStats(carId);
  }

  function addCoins(n) {
    if (typeof n !== 'number' || isNaN(n)) {
      return;
    }
    _save.coins += Math.round(n);
    if (_save.coins < 0) {
      _save.coins = 0;
    }
    persist();
  }

  function getCoins() {
    return _save.coins;
  }

  function getBest(mode) {
    if (mode === 'daily') {
      return clone(_best.daily);
    }
    return clone(_best.endless);
  }

  function recordBest(mode, score, distance) {
    var target = (mode === 'daily') ? _best.daily : _best.endless;
    score = Math.round(score || 0);
    distance = Math.round(distance || 0);
    if (score > target.score) {
      target.score = score;
    }
    if (distance > target.distance) {
      target.distance = distance;
    }
    persist();
  }

  function getSettings() {
    return clone(_settings);
  }

  function setSettings(patch) {
    if (!patch || typeof patch !== 'object') {
      return;
    }
    if (typeof patch.volume === 'number') {
      _settings.volume = Math.max(0, Math.min(1, patch.volume));
    }
    if (typeof patch.sfx === 'boolean') {
      _settings.sfx = patch.sfx;
    }
    if (typeof patch.control === 'string') {
      _settings.control = patch.control;
      _settings.controlChosen = true;
    }
    if (typeof patch.graphics === 'string') {
      _settings.graphics = patch.graphics;
    }
    if (typeof patch.powerSave === 'boolean') {
      _settings.powerSave = patch.powerSave;
    }
    persist();
  }

  // ===================== 진행 요소 (2026-11 R8): 미션·오늘의 목표·내 기록 TOP 10 =====================
  // 모두 이 기기(localStorage)에만 저장한다. 한 판 동안 runStats 를 세고, 판이 끝나면 달성을 판정해 코인을 준다.
  var KEY_MISSIONS = 'kr_missions_v1';
  var KEY_DAILY = 'kr_daily_v1';
  var KEY_RUNS = 'kr_runs_v1';
  var runStats = null;
  var lastCleanZ = 0;
  var progResult = null;

  function newRunStats() {
    return { passes: 0, supers: 0, maxCombo: 0, distance: 0, cleanDist: 0, heavyPasses: 0, nitroPasses: 0, curvePasses: 0, slingshots: 0, coinsPicked: 0, score: 0 };
  }

  function missionDefs() { return (DD.Data && DD.Data.MISSIONS) || []; }
  function dailyDefs() { return (DD.Data && DD.Data.DAILY_GOALS) || []; }
  function findDef(list, id) { for (var i = 0; i < list.length; i++) { if (list[i].id === id) { return list[i]; } } return null; }

  function todayKey() {
    var d = new Date();
    return d.getFullYear() * 10000 + (d.getMonth() + 1) * 100 + d.getDate();
  }

  // 미션 3개: 아직 안 한 것 중 쉬운 순서로 채운다 (다 깼으면 처음부터 다시)
  function getMissions() {
    var st = readJSON(KEY_MISSIONS, { active: [], done: [] });
    var defs = missionDefs();
    if (!st.active) { st.active = []; }
    if (!st.done) { st.done = []; }
    st.active = st.active.filter(function (id) { return !!findDef(defs, id); });
    var guard = 0;
    while (st.active.length < 3 && defs.length >= 3 && guard++ < 100) {
      var pick = null;
      // 같은 종류(stat)가 이미 걸려 있으면 건너뛴다 → 칼치기·콤보·거리처럼 서로 다른 미션 3개
      var usedStats = {};
      for (var u = 0; u < st.active.length; u++) { var ud = findDef(defs, st.active[u]); if (ud) { usedStats[ud.stat] = 1; } }
      for (var pass = 0; pass < 2 && !pick; pass++) {
        for (var i = 0; i < defs.length; i++) {
          var id = defs[i].id;
          if (st.active.indexOf(id) < 0 && st.done.indexOf(id) < 0 && (pass === 1 || !usedStats[defs[i].stat])) { pick = id; break; }
        }
      }
      if (!pick) { st.done = []; continue; }
      st.active.push(pick);
    }
    writeJSON(KEY_MISSIONS, st);
    return st;
  }

  function getDaily() {
    var key = todayKey();
    var st = readJSON(KEY_DAILY, { date: 0, ids: [], done: [] });
    if (st.date !== key) {
      var defs = dailyDefs();
      var h = key;
      var a = defs.length ? Math.abs((h * 2654435761) | 0) % defs.length : 0;
      var b = defs.length > 1 ? (a + 1 + Math.abs((h * 40503) | 0) % (defs.length - 1)) % defs.length : a;
      st = { date: key, ids: defs.length ? [defs[a].id, defs[b].id] : [], done: [] };
      writeJSON(KEY_DAILY, st);
    }
    return st;
  }

  function getRuns() {
    var r = readJSON(KEY_RUNS, { list: [] });
    return r.list || [];
  }

  function statValue(stat) { return runStats && typeof runStats[stat] === 'number' ? runStats[stat] : 0; }

  function finishRunProgress(p) {
    if (!runStats) { runStats = newRunStats(); }
    var S = DD.State || {};
    runStats.distance = Math.round(S.distance || 0);
    runStats.score = Math.round(S.score || 0);
    runStats.maxCombo = Math.max(runStats.maxCombo, S.maxCombo || 0);
    runStats.cleanDist = Math.max(runStats.cleanDist, Math.round((S.distance || 0) - lastCleanZ));
    var res = { missions: [], daily: [], rank: 0, total: 0, best: 0, prevBest: 0, reward: 0 };
    // 미션
    var ms = getMissions();
    var defs = missionDefs();
    for (var i = 0; i < ms.active.length; i++) {
      var d = findDef(defs, ms.active[i]);
      if (!d) { continue; }
      var v = statValue(d.stat);
      var ok = v >= d.goal;
      res.missions.push({ text: d.text, goal: d.goal, value: Math.min(v, d.goal), done: ok, reward: d.reward });
      if (ok) {
        res.reward += d.reward;
        ms.done.push(d.id);
        ms.active[i] = null;
      }
    }
    ms.active = ms.active.filter(function (x) { return !!x; });
    writeJSON(KEY_MISSIONS, ms);
    // 오늘의 목표
    var ds = getDaily();
    var dd = dailyDefs();
    for (var j = 0; j < ds.ids.length; j++) {
      var g = findDef(dd, ds.ids[j]);
      if (!g) { continue; }
      var already = ds.done.indexOf(g.id) >= 0;
      var gv = statValue(g.stat);
      var gok = !already && gv >= g.goal;
      res.daily.push({ text: g.text, goal: g.goal, value: Math.min(gv, g.goal), done: already || gok, fresh: gok, reward: g.reward });
      if (gok) { res.reward += g.reward; ds.done.push(g.id); }
    }
    writeJSON(KEY_DAILY, ds);
    // 내 기록 TOP 10
    var list = getRuns();
    res.prevBest = list.length ? list[0].score : 0;
    var entry = { score: runStats.score, dist: runStats.distance, car: S.carId || 'car_01', date: todayKey(), combo: runStats.maxCombo, t: Date.now() };
    list.push(entry);
    list.sort(function (x, y) { return y.score - x.score || x.t - y.t; });
    var rank = list.indexOf(entry) + 1;
    if (list.length > 10) { list.length = 10; }
    writeJSON(KEY_RUNS, { list: list });
    res.rank = rank <= 10 ? rank : 0;
    res.total = list.length;
    res.best = list[0].score;
    if (res.reward > 0) { addCoins(res.reward); }
    progResult = res;
    return res;
  }

  function hookProgress() {
    DD.Bus.on('race:start', function () {
      runStats = newRunStats();
      lastCleanZ = 0;
      progResult = null;
    });
    DD.Bus.on('pass:close', function (p) {
      if (!runStats || !p) { return; }
      var S = DD.State;
      runStats.passes++;
      if (p.level === 'super') { runStats.supers++; }
      if (p.carType === 'truck' || p.carType === 'bus') { runStats.heavyPasses++; }
      if (S.nitroActive) { runStats.nitroPasses++; }
      if (p.slingshot) { runStats.slingshots++; }
      var seg = DD.Road && DD.Road.segmentAt ? DD.Road.segmentAt(S.playerZ) : null;
      if (seg && Math.abs(seg.curve) > 2) { runStats.curvePasses++; }
      if (S.combo > runStats.maxCombo) { runStats.maxCombo = S.combo; }
    });
    DD.Bus.on('crash', function () {
      if (!runStats) { return; }
      var S = DD.State;
      runStats.cleanDist = Math.max(runStats.cleanDist, Math.round((S.distance || 0) - lastCleanZ));
      lastCleanZ = S.distance || 0;
    });
    DD.Bus.on('item', function (p) {
      if (runStats && p && p.kind === 'coin') { runStats.coinsPicked++; }
    });
  }

  function getProgress() {
    return { missions: getMissions(), daily: getDaily(), runs: getRuns(), last: progResult };
  }

  function initSave() {
    init();
  }

  window.DD = window.DD || {};

  window.DD.Save = {
    init: initSave,
    load: load,
    save: save,
    reset: reset,
    addCoins: addCoins,
    getCoins: getCoins,
    getBest: getBest,
    recordBest: recordBest,
    getSettings: getSettings,
    setSettings: setSettings,
    getProgress: getProgress
  };

  window.DD.Garage = {
    getCars: getCars,
    selectCar: selectCar,
    buyCar: buyCar,
    upgrade: upgrade,
    getUpgradeLevel: getUpgradeLevel,
    getStats: getStats
  };

})();
