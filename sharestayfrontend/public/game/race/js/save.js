(function () {
  'use strict';

  var SAVE_KEY = 'kr_save_v1';
  var BEST_KEY = 'kr_best_v1';
  var SETTINGS_KEY = 'kr_settings_v1';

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
    setSettings: setSettings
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
