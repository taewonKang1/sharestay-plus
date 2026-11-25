(function () {
  'use strict';

  var P = window.DD.Data.PHYSICS;
  var NITRO_DURATION = 2.0;      // (예전 고정 시간, 지금은 게이지가 남아 있는 동안 계속)
  var NITRO_BOOST = 1.5;         // 니트로 중 최고속도 배수 (최고속도 돌파)
  var NITRO_INVINCIBLE = 1.0;
  var NITRO_DRAIN = 30;          // 초당 게이지 소모 (100 → 약 3.3초). 쓰는 중에 충전하면 그만큼 길어진다
  var NITRO_REGEN = 2;
  var NITRO_ACCEL_MULT = 2.5;    // 니트로 중 가속 배수 (가속을 안 눌러도 밀어 준다)
  var NITRO_HARD_CAP = 2000;     // 제한 해제 때도 숫자가 망가지지 않게 두는 안전 상한(km/h)
  var NITRO_MIN_START = 3;       // 이만큼만 있어도 누르면 켜진다 (누르고 있는 동안만 사용)
  var OVERSPEED_DECEL = 14;      // 니트로가 끝난 뒤 최고속도로 돌아오는 감속 (km/h per s)
  var BASE_SPEED = 100;
  var BRAKE_DECEL = 40;
  var CURVE_FORCE = 0.22;        // 차선/초 (curve 1, 최고속도 기준)
  var GRAZE_DURABILITY = 8;
  var GRAZE_SPEED_MULT = 0.9;
  var GRAZE_INVINCIBLE = 0.5;
  var MAJOR_DURABILITY = 35;
  var MAJOR_SPEED_MULT = 0.35;
  var MAJOR_INVINCIBLE = 1.5;
  var MAJOR_REACCEL = 40;
  var MAX_CRASHES = 3;
  var COIN_PER_KM = 10;
  var STEER_MAX_MULT = 1.3;
  var STEER_RAMP_IN = 0.12;
  var STEER_RAMP_OUT = 0.10;

  var OFFROAD_MARGIN = 0.2;
  var OFFROAD_LIMIT_PAD = 0.15;
  var OFFROAD_MAX_SPEED_PCT = 0.6;
  var OFFROAD_DECEL = 40;
  var OFFROAD_SHAKE_INTERVAL = 0.5;

  var _carId = 'car_01';
  var _stats = null;
  var _nitroTimer = 0;
  var _nitroInvincible = 0;
  var _reaccelTimer = 0;
  var _offroad = false;
  var _offroadShakeTimer = 0;
  var _lastKm = 0;
  var _ended = false;
  var _log = {};
  var _crashFrame = -1;
  var _steerVel = 0;
  // 슬립스트림 (2026-11 R5): 같은 차선 앞차 3~15m 뒤에 붙어 있으면 1.2초에 걸쳐 0→1 로 찬다.
  // 차 있는 동안 최고속도 +6%, 니트로 자연 충전 1.5배. 0.8 이상 찬 상태에서 빠져나오면 1.5초 동안 '새총' (다음 칼치기 1.5배)
  var DRAFT_MIN = 3, DRAFT_MAX = 15, DRAFT_FILL = 1.2, DRAFT_SPEED = 0.06, SLING_TIME = 1.5;
  var _draft = 0;

  var _cfg = {
    playerMaxSpeed: 1,
    playerAccel: 1,
    steering: 1,
    durability: 1,
    crashDamage: 1,
    grazeDamage: 1,
    maxCrashes: 3
  };

  function _logOnce(key, msg) {
    if (_log[key]) return;
    _log[key] = true;
    console.error('[player] ' + msg);
  }

  function _currentFrame() {
    var f = window.DD.State.frame;
    if (typeof f === 'number' && f >= 0) return f;
    return Math.floor(performance.now() / 16);
  }

  function _cfgGet(key, def) {
    if (window.DD.Cfg && typeof window.DD.Cfg.get === 'function') {
      var v = window.DD.Cfg.get(key);
      if (typeof v === 'number') return v;
    }
    return def;
  }

  function _readCfg() {
    _cfg.playerMaxSpeed = _cfgGet('playerMaxSpeed', 1);
    _cfg.playerAccel = _cfgGet('playerAccel', 1);
    _cfg.steering = _cfgGet('steering', 1);
    _cfg.durability = _cfgGet('durability', 1);
    _cfg.crashDamage = _cfgGet('crashDamage', 1);
    _cfg.grazeDamage = _cfgGet('grazeDamage', 1);
    _cfg.maxCrashes = Math.max(1, Math.floor(_cfgGet('maxCrashes', 3)));
    _cfg.nitroBoost = _cfgGet('nitroBoost', NITRO_BOOST);       // 니트로 중 최고속도 배율 (운영진 설정)
    _cfg.nitroNoLimit = _cfgGet('nitroNoLimit', 0) >= 1;        // 1 이면 니트로 중 속도 제한 없음 (운영진 설정)
  }

  function _baseStats() {
    var cars = window.DD.Data.CARS || [];
    for (var i = 0; i < cars.length; i++) {
      if (cars[i].id === _carId) return cars[i];
    }
    return {
      id: 'car_01', name: '스파크',
      maxSpeed: 200, accel: 20, handling: 2.0,
      durability: 100, nitroEff: 1.0
    };
  }

  function _upgradeBonus() {
    var b = { maxSpeed: 0, accel: 0, handling: 0, durability: 0, nitroEff: 0 };
    var garage = window.DD.Garage;
    if (!garage || typeof garage.getUpgradeLevel !== 'function') return b;
    var parts = ['engine', 'tires', 'aero', 'nitro'];
    for (var i = 0; i < parts.length; i++) {
      var lvl = garage.getUpgradeLevel(parts[i]);
      if (!lvl || lvl <= 0) continue;
      if (parts[i] === 'engine') {
        b.maxSpeed += lvl * 5;
        if (lvl >= 3) b.accel += (lvl - 2) * 5;
      } else if (parts[i] === 'tires') {
        b.handling += lvl * 10;
        if (lvl >= 3) b.durability += (lvl - 2) * 5;
      } else if (parts[i] === 'aero') {
        b.durability += lvl * 10;
        if (lvl >= 3) b.nitroEff += (lvl - 2) * 5;
      } else if (parts[i] === 'nitro') {
        b.nitroEff += lvl * 10;
      }
    }
    return b;
  }

  function _computeStats() {
    var base = _baseStats();
    var b = _upgradeBonus();
    var maxSpeed = base.maxSpeed * (1 + b.maxSpeed / 100) * _cfg.playerMaxSpeed;
    var accel = base.accel * (1 + b.accel / 100) * _cfg.playerAccel;
    var handling = base.handling * (1 + b.handling / 100) * _cfg.steering;
    var durability = (base.durability + b.durability) * _cfg.durability;
    var nitroEff = base.nitroEff * (1 + b.nitroEff / 100);
    return {
      maxSpeed: maxSpeed,
      accel: accel,
      handling: handling,
      durability: durability,
      nitroEff: nitroEff
    };
  }

  function _currentSegment() {
    var road = window.DD.Road;
    if (!road || typeof road.getSegments !== 'function') return null;
    if (typeof road.segmentAt === 'function') return road.segmentAt(window.DD.State.playerZ);
    return null;
  }

  function _roadHalf() {
    var laneCount = window.DD.State.laneCount || 3;
    return laneCount / 2;
  }

  function _isOffroad() {
    return Math.abs(window.DD.State.playerX) > (_roadHalf() - OFFROAD_MARGIN);
  }

  function _emitCrash(kind) {
    var bus = window.DD.Bus;
    if (bus && typeof bus.emit === 'function') {
      bus.emit('crash', { kind: kind });
    }
  }

  function _emitNitroStart() {
    var bus = window.DD.Bus;
    if (bus && typeof bus.emit === 'function') bus.emit('nitro:start', null);
  }

  function _emitNitroEnd() {
    var bus = window.DD.Bus;
    if (bus && typeof bus.emit === 'function') bus.emit('nitro:end', null);
  }

  function _emitOffroad() {
    var bus = window.DD.Bus;
    if (bus && typeof bus.emit === 'function') bus.emit('player:offroad', {});
  }

  function _emitRaceEnd() {
    var s = window.DD.State;
    var payload = {
      score: Math.round(s.score),
      distance: Math.round(s.distance),
      coins: Math.round(s.coins),
      maxCombo: s.maxCombo,
      closePasses: s.closePasses,
      crashes: s.crashes
    };
    var bus = window.DD.Bus;
    if (bus && typeof bus.emit === 'function') bus.emit('race:end', payload);
  }

  function onCrash(payload) {
    var s = window.DD.State;
    if (s.phase !== 'playing') return;
    if (_ended) return;
    if (s.invincible > 0) return;

    var frame = _currentFrame();
    if (frame === _crashFrame) return;
    _crashFrame = frame;

    var kind = (payload && payload.kind) ? payload.kind : 'graze';

    if (kind === 'major') {
      s.durability = Math.max(0, s.durability - MAJOR_DURABILITY * _cfg.crashDamage);
      s.speed = s.speed * MAJOR_SPEED_MULT;
      s.invincible = MAJOR_INVINCIBLE;
      s.crashes += 1;
      s.combo = 0;
      _reaccelTimer = MAJOR_INVINCIBLE;
    } else {
      s.durability = Math.max(0, s.durability - GRAZE_DURABILITY * _cfg.grazeDamage);
      s.speed = s.speed * GRAZE_SPEED_MULT;
      s.invincible = GRAZE_INVINCIBLE;
      s.combo = 0;
    }

    _checkGameOver();
  }

  function _applyCrashDirect(kind) {
    onCrash({ kind: kind });
    _emitCrash(kind);
  }

  function _readInput() {
    var inp = window.DD.Input;
    var accel = false;
    var brake = false;
    var steer = 0;
    var nitro = false;

    if (inp && typeof inp.isAccel === 'function') {
      accel = inp.isAccel();
    } else if (inp && typeof inp.getState === 'function') {
      var st = inp.getState();
      accel = st.up;
    }

    if (inp && typeof inp.isBrake === 'function') {
      brake = inp.isBrake();
    } else if (inp && typeof inp.getState === 'function') {
      var st2 = inp.getState();
      brake = st2.down;
    }

    if (inp && typeof inp.getSteer === 'function') {
      steer = inp.getSteer();
    } else if (inp && typeof inp.getState === 'function') {
      var st3 = inp.getState();
      steer = (st3.right ? 1 : 0) - (st3.left ? 1 : 0);
    }

    if (inp && typeof inp.isNitro === 'function') {
      nitro = inp.isNitro();
    } else if (inp && typeof inp.getState === 'function') {
      var st4 = inp.getState();
      nitro = st4.nitro;
    }

    return { accel: accel, brake: brake, steer: steer, nitro: nitro };
  }

  function _updateNitro(dt, input) {
    var s = window.DD.State;
    var eff = _stats.nitroEff;

    // 누르고 있는 동안만 쓴다. 게이지가 조금이라도 있으면 켜지고, 손을 떼면 남은 게이지는 그대로 남는다.
    // 쓰는 중에 아슬아슬 추월·아이템으로 충전되면 그만큼 계속 누르고 있을 수 있다.
    if (!_nitroTimer && input.nitro && s.nitro >= NITRO_MIN_START) {
      _nitroTimer = 1;
      // 무적은 가득 찬 게이지로 켰을 때만 (짧게 눌렀다 떼기를 반복해 무적을 얻지 못하게)
      _nitroInvincible = s.nitro >= 100 ? NITRO_INVINCIBLE : 0;
      s.nitroActive = true;
      _emitNitroStart();
    }

    if (_nitroTimer > 0) {
      _nitroInvincible = Math.max(0, _nitroInvincible - dt);
      s.nitro = Math.max(0, s.nitro - NITRO_DRAIN * dt);
      if (!input.nitro || s.nitro <= 0) {
        _nitroTimer = 0;
        _nitroInvincible = 0;
        s.nitroActive = false;
        _emitNitroEnd();
      }
    } else {
      s.nitroActive = false;
      // 버튼을 누른 채로는 자연 충전하지 않는다 (바닥난 뒤 조금 찼다고 켜졌다 꺼졌다 하지 않게). 추월·아이템 충전은 그대로 들어온다
      if (!input.nitro) s.nitro = Math.min(100, s.nitro + NITRO_REGEN * eff * (_draft > 0.5 ? 1.5 : 1) * dt);
    }
  }

  function _updateSteering(dt, input) {
    var s = window.DD.State;
    var maxSteer = _stats.handling * STEER_MAX_MULT;
    var limit = _roadHalf() + OFFROAD_LIMIT_PAD;

    if (input.steer !== 0) {
      var target = input.steer * maxSteer;
      var ramp = STEER_RAMP_IN;
      var delta = target - _steerVel;
      var maxDelta = (maxSteer / ramp) * dt;
      if (Math.abs(delta) <= maxDelta) {
        _steerVel = target;
      } else {
        _steerVel += (delta > 0 ? maxDelta : -maxDelta);
      }
    } else {
      if (_steerVel !== 0) {
        var rampOut = STEER_RAMP_OUT;
        var maxDeltaOut = (maxSteer / rampOut) * dt;
        if (Math.abs(_steerVel) <= maxDeltaOut) {
          _steerVel = 0;
        } else {
          _steerVel -= (_steerVel > 0 ? maxDeltaOut : -maxDeltaOut);
        }
      }
    }

    s.playerX += _steerVel * dt;
    s.steerN = maxSteer > 0 ? _steerVel / maxSteer : 0;

    // 원심력: 굽은 길에서 바깥쪽으로 밀린다 (오른쪽으로 굽으면 왼쪽으로). 최고속도에서 산길 급커브(curve 6)는
    // 핸들을 절반쯤 계속 꺾어야 버틸 정도. 니트로로 최고속도를 넘어도 1.25배까지만 세진다 (조종 불능 방지)
    var seg = _currentSegment();
    if (seg && seg.curve) {
      var sp = s.speed / _stats.maxSpeed;
      if (sp > 1.25) sp = 1.25;
      s.playerX -= sp * seg.curve * CURVE_FORCE * dt;
    }

    if (s.playerX > limit) {
      s.playerX = limit;
      _steerVel = 0;
    } else if (s.playerX < -limit) {
      s.playerX = -limit;
      _steerVel = 0;
    }
  }

  function _updateDraft(dt) {
    var s = window.DD.State;
    var T = window.DD.Traffic;
    var g = (T && T.draftGap) ? T.draftGap(s.playerX, s.playerZ) : -1;
    var inDraft = g >= DRAFT_MIN && g <= DRAFT_MAX && s.speed > _stats.maxSpeed * 0.4;
    var was = _draft;
    if (inDraft) _draft = Math.min(1, _draft + dt / DRAFT_FILL);
    else _draft = Math.max(0, _draft - dt / 0.5);
    if (!inDraft && was >= 0.8) s.slingshot = SLING_TIME;
    else if (s.slingshot > 0) s.slingshot = Math.max(0, s.slingshot - dt);
    s.draft = _draft;
  }

  function _updateSpeed(dt, input) {
    var s = window.DD.State;
    var maxSpeed = _stats.maxSpeed * (1 + DRAFT_SPEED * _draft);
    var accel = _stats.accel;

    if (_reaccelTimer > 0) {
      _reaccelTimer -= dt;
      s.speed = Math.min(s.speed + (maxSpeed * MAJOR_REACCEL / 100) * dt, maxSpeed * MAJOR_REACCEL / 100);
      return;
    }

    var effectiveMax = maxSpeed;
    var boosting = _nitroTimer > 0;
    if (boosting) {
      effectiveMax = _cfg.nitroNoLimit ? NITRO_HARD_CAP : maxSpeed * (_cfg.nitroBoost || NITRO_BOOST);
    }

    if (boosting && !input.brake) {
      // 니트로: 최고속도를 넘어 boost 최고치까지 밀어 주고, 켜져 있는 동안 그 속도를 유지한다
      s.speed += accel * NITRO_ACCEL_MULT * dt;
    } else if (input.brake) {
      s.speed -= BRAKE_DECEL * dt;
    } else if (s.speed > maxSpeed) {
      // 니트로가 꺼진 뒤 최고속도를 넘은 상태: 가속은 더 붙지 않고 아래에서 조금씩 줄어든다
    } else if (input.accel) {
      s.speed += accel * dt;
    } else if (input.brake) {
      s.speed -= BRAKE_DECEL * dt;
    } else {
      s.speed -= (accel * 0.3) * dt;
    }

    _offroad = _isOffroad();
    if (_offroad) {
      var offroadCap = maxSpeed * OFFROAD_MAX_SPEED_PCT;
      if (s.speed > offroadCap) {
        s.speed = Math.max(offroadCap, s.speed - OFFROAD_DECEL * dt);
      }
      _offroadShakeTimer += dt;
      if (_offroadShakeTimer >= OFFROAD_SHAKE_INTERVAL) {
        _offroadShakeTimer = 0;
        _emitOffroad();
      }
    } else {
      _offroadShakeTimer = 0;
    }

    if (s.speed > effectiveMax) {
      // 니트로가 끝난 뒤에는 한 번에 잘리지 않고 부드럽게 최고속도로 돌아온다 (오프로드는 위에서 따로 줄인다)
      s.speed = boosting ? effectiveMax : Math.max(effectiveMax, s.speed - OVERSPEED_DECEL * dt);
    }
    s.speed = Math.max(0, s.speed);
  }

  function _updateDistance(dt) {
    var s = window.DD.State;
    var meters = (s.speed / 3.6) * dt;
    s.distance += meters;
    s.playerZ += meters;

    var km = Math.floor(s.distance / 1000);
    if (km > _lastKm) {
      var gained = (km - _lastKm) * COIN_PER_KM;
      s.coins += gained;
      _lastKm = km;
    }
  }

  function _updateInvincible(dt) {
    var s = window.DD.State;
    if (s.invincible > 0) {
      s.invincible = Math.max(0, s.invincible - dt);
    }
  }

  function _checkGameOver() {
    var s = window.DD.State;
    if (s.durability <= 0 || s.crashes >= _cfg.maxCrashes) {
      _ended = true;
      _emitRaceEnd();
    }
  }

  function init() {
    _carId = 'car_01';
    if (window.DD.State) window.DD.State.nitroActive = false;
    _readCfg();
    _stats = _computeStats();
    _nitroTimer = 0;
    _nitroInvincible = 0;
    _reaccelTimer = 0;
    _offroad = false;
    _offroadShakeTimer = 0;
    _lastKm = 0;
    _ended = false;
    _log = {};
    _crashFrame = -1;
    _steerVel = 0;

    var s = window.DD.State;
    s.playerX = 0;
    s.playerZ = 0;
    s.speed = 0;
    s.nitro = 0;
    s.durability = _stats.durability;
    s.maxDurability = _stats.durability;
    s.invincible = 0;
    s.crashes = 0;
    s.distance = 0;
    s.score = 0;
    s.coins = 0;
    s.combo = 0;
    s.maxCombo = 0;
    s.closePasses = 0;

    var bus = window.DD.Bus;
    if (bus && typeof bus.on === 'function') {
      bus.on('crash', onCrash);
    }
  }

  function update(dt) {
    if (window.DD.State.phase !== 'playing') return;
    if (_ended) return;

    try {
      var input = _readInput();
      _updateDraft(dt);
      _updateNitro(dt, input);
      _updateSteering(dt, input);
      _updateSpeed(dt, input);
      _updateDistance(dt);
      _updateInvincible(dt);
      _checkGameOver();
    } catch (e) {
      _logOnce('update', e.message || String(e));
    }
  }

  function applyUpgrade(carId, part, level) {
    if (carId) _carId = carId;
    _stats = _computeStats();
    return {
      maxSpeed: _stats.maxSpeed,
      accel: _stats.accel,
      handling: _stats.handling,
      durability: _stats.durability,
      nitroEff: _stats.nitroEff
    };
  }

  function handleCrash(kind) {
    if (window.DD.State.phase !== 'playing') return;
    _applyCrashDirect(kind);
  }

  function setCarId(id) {
    _carId = id || 'car_01';
    _stats = _computeStats();
  }

  function getCarId() {
    return _carId;
  }

  function reset() {
    _readCfg();
    _stats = _computeStats();
    _nitroTimer = 0;
    _nitroInvincible = 0;
    _reaccelTimer = 0;
    _offroad = false;
    _offroadShakeTimer = 0;
    _lastKm = 0;
    _ended = false;
    _log = {};
    _crashFrame = -1;
    _steerVel = 0;
    _draft = 0;

    var s = window.DD.State;
    s.draft = 0;
    s.slingshot = 0;
    s.carMaxSpeed = _stats.maxSpeed;
    s.durability = _stats.durability;
    s.maxDurability = _stats.durability;
    s.crashes = 0;
    s.speed = 0;
    s.playerX = 0;
    s.nitro = 0;
    s.nitroActive = false;
  }

  window.DD.Player = {
    init: init,
    update: update,
    applyUpgrade: applyUpgrade,
    handleCrash: handleCrash,
    setCarId: setCarId,
    getCarId: getCarId,
    reset: reset,
    onCrash: onCrash
  };

})();
