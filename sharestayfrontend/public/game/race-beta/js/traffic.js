(function () {
  'use strict';

  var DD = window.DD;
  if (!DD) {
    return;
  }

  var MAX_CARS = 22;
  var MAX_ITEMS = 40;
  var PLAYER_WIDTH_LANE = 1.8 / 3.5;
  var CAR_LENGTH = 4;
  var SPAWN_MIN = 60;
  var SPAWN_MAX = 250;
  var BLINK_TIME = 0.9;          // 깜빡이를 이만큼 켠 뒤에야 옮겨 간다
  var PASS_MIN_DV = 20;
  var PASS_CLOSE_GAP = 2.1;
  var PASS_SUPER_GAP = 0.9;
  var CRASH_DZ_EXTRA = 2.2;
  var ITEM_GAP = 45;
  var LANE_MOVE_TIME = 0.8;      // 일반 차가 옆 차선으로 넘어가는 데 걸리는 시간(초)
  var INITIAL_CARS = 4;
  var WALL_BAND = 25;
  var MIN_SAME_LANE_GAP = 30;
  var EARLY_SPAWN_BLOCK = 80;
  var EARLY_SPAWN_TIME = 5;
  var COMBO_WINDOW = 4;
  var COMBO_MAX_MULT = 8;
  var LANE_W = 3.5;

  // ===== 차간 거리 유지 (2026-11 R3) =====
  // Treiber 의 IDM(지능형 운전자 모델) 공식과 MOBIL 차선 변경 판단을 게임용 값으로 썼다 (공식만 사용, 코드는 새로 작성).
  // a = aMax·[1 − (v/v0)^4 − (s*/s)^2],  s* = s0 + v·T + v·Δv / (2·√(aMax·b))
  var IDM_S0 = 4;            // 정지 거리(m)
  var IDM_B = 3.0;           // 편안한 감속(m/s²)
  var IDM_MIN_ACC = -9;      // 급제동 한계
  var MOBIL_P = 0.3;         // 양보심 (뒤차 손해를 얼마나 신경 쓰나)
  var MOBIL_TH = 0.3;        // 이만큼은 이득이어야 차선을 바꾼다 (m/s²)
  var MOBIL_SAFE = -4;       // 새 뒤차가 이보다 세게 밟아야 하면 바꾸지 않는다
  var FAIR_GAP = 25;         // 플레이어 바로 앞(이 거리 안)에서는 플레이어 차선으로 끼어들지 않는다
  var BRAKE_LIGHT_ACC = -1.5;

  var CAR_TYPES = [
    { type: 'sedan', weight: 30, speedMin: 0.50, speedMax: 0.70, laneChange: 0.18, widthM: 1.8, T: 1.2, a: 2.0 },
    { type: 'taxi', weight: 12, speedMin: 0.52, speedMax: 0.72, laneChange: 0.22, widthM: 1.8, T: 1.0, a: 2.4 },
    { type: 'van', weight: 14, speedMin: 0.48, speedMax: 0.68, laneChange: 0.12, widthM: 2.0, T: 1.3, a: 1.6 },
    { type: 'truck', weight: 10, speedMin: 0.45, speedMax: 0.60, laneChange: 0.08, widthM: 2.5, T: 1.6, a: 1.0, heavy: true },
    { type: 'bus', weight: 6, speedMin: 0.45, speedMax: 0.58, laneChange: 0.06, widthM: 2.6, T: 1.6, a: 1.0, heavy: true },
    { type: 'suv', weight: 16, speedMin: 0.52, speedMax: 0.75, laneChange: 0.20, widthM: 1.9, T: 1.2, a: 2.0 },
    { type: 'mini', weight: 10, speedMin: 0.55, speedMax: 0.78, laneChange: 0.26, widthM: 1.5, T: 1.0, a: 2.4 },
    { type: 'police', weight: 2, speedMin: 0.60, speedMax: 0.80, laneChange: 0.30, widthM: 1.8, T: 0.9, a: 2.8 }
  ];

  var ITEM_TYPES = [
    { type: 'coin', weight: 60 },
    { type: 'nitro', weight: 20 },
    { type: 'wrench', weight: 10 },
    { type: 'cone', weight: 10 }
  ];

  var pool = [];
  var items = [];
  var nextId = 1;
  var spawnAccum = 0;
  var itemAccum = 0;
  var lastError = null;
  var lastDistance = 0;
  var scoreAccum = 0;

  var cfgTrafficDensity = 1;
  var cfgTrafficMax = 22;
  var cfgTrafficSpeed = 1;
  var cfgLaneChangeRate = 1;
  var cfgRampMinutes = 6;
  var cfgCloseGap = 2.1;
  var cfgSuperGap = 0.9;
  var cfgComboTime = 4;
  var cfgScoreMult = 1;
  var cfgCoinMult = 1;
  var cfgNitroGain = 1;

  function cfg(key, def) {
    if (DD.Cfg && typeof DD.Cfg.get === 'function') {
      var v = DD.Cfg.get(key);
      if (typeof v === 'number') {
        return v;
      }
    }
    return def;
  }

  function readCfg() {
    cfgTrafficDensity = cfg('trafficDensity', 1);
    cfgTrafficMax = cfg('trafficMax', 22);
    cfgTrafficSpeed = cfg('trafficSpeed', 1);
    cfgLaneChangeRate = cfg('laneChangeRate', 1);
    cfgRampMinutes = cfg('rampMinutes', 6);
    cfgCloseGap = cfg('closeGap', 2.1);
    cfgSuperGap = cfg('superGap', 0.9);
    cfgComboTime = cfg('comboTime', 4);
    cfgScoreMult = cfg('scoreMult', 1);
    cfgCoinMult = cfg('coinMult', 1);
    cfgNitroGain = cfg('nitroGain', 1);
  }

  function safe(fn) {
    try {
      return fn();
    } catch (e) {
      if (lastError !== e) {
        lastError = e;
        console.error('[traffic.js]', e);
      }
      return undefined;
    }
  }

  function rand(min, max) {
    return DD.Utils.rand(min, max);
  }

  function randInt(min, max) {
    return DD.Utils.randInt(min, max);
  }

  function clamp(v, lo, hi) {
    return DD.Utils.clamp(v, lo, hi);
  }

  function laneCenter(i, laneCount) {
    return i - (laneCount - 1) / 2;
  }

  function pickWeighted(list) {
    var total = 0;
    var i;
    for (i = 0; i < list.length; i++) {
      total += list[i].weight;
    }
    var r = Math.random() * total;
    for (i = 0; i < list.length; i++) {
      r -= list[i].weight;
      if (r <= 0) {
        return list[i];
      }
    }
    return list[list.length - 1];
  }

  function makeCar() {
    return {
      id: nextId++,
      type: 'sedan',
      x: 0,
      z: 0,
      speed: 0,
      width: 0.51,
      length: CAR_LENGTH,
      active: false,
      passed: false,
      lastPassGap: 0,
      blink: 0,
      targetLane: null,
      laneChangeTimer: 0,
      laneChangeCooldown: 0,
      spin: 0,
      crashed: false
    };
  }

  function initPool() {
    pool = [];
    var i;
    for (i = 0; i < MAX_CARS; i++) {
      pool.push(makeCar());
    }
  }

  function initItems() {
    items = [];
    var i;
    for (i = 0; i < MAX_ITEMS; i++) {
      items.push({
        type: 'coin',
        x_lane: 0,
        z: 0,
        active: false,
        collected: false
      });
    }
  }

  function getInactiveCar() {
    var i;
    for (i = 0; i < pool.length; i++) {
      if (!pool[i].active) {
        return pool[i];
      }
    }
    return null;
  }

  function getInactiveItem() {
    var i;
    for (i = 0; i < items.length; i++) {
      if (!items[i].active) {
        return items[i];
      }
    }
    return null;
  }

  function countActiveCars() {
    var count = 0;
    var i;
    for (i = 0; i < pool.length; i++) {
      if (pool[i].active) {
        count++;
      }
    }
    return count;
  }

  function spawnCar(laneX, dz) {
    var car = getInactiveCar();
    if (!car) {
      return null;
    }
    var playerZ = DD.State.playerZ;
    var maxSpeed = DD.State.maxSpeed || 200;
    var typeDef = pickWeighted(CAR_TYPES);
    // 트럭·버스는 맨 오른쪽 차선에만 나타난다. 그 자리가 막혔으면 승용차로 바꾼다
    var lc0 = DD.State.laneCount || 3;
    var heavyX = laneCenter(lc0 - 1, lc0);
    if (typeDef.heavy && lc0 >= 3 && (laneBusy(heavyX, playerZ + dz, MIN_SAME_LANE_GAP, null) || wouldCreateWall(heavyX, playerZ + dz, lc0, null))) {
      typeDef = CAR_TYPES[0];
    }
    var speedRatio = rand(typeDef.speedMin, typeDef.speedMax);
    var speed = maxSpeed * speedRatio * cfgTrafficSpeed;
    if (speed < 20) {
      speed = 20;
    }

    car.id = nextId++;
    car.type = typeDef.type;
    car.x = laneX;
    car.z = playerZ + dz;
    car.speed = speed;
    car.width = typeDef.widthM / LANE_W;
    car.length = CAR_LENGTH;
    car.active = true;
    car.passed = false;
    car.lastPassGap = 0;
    car.blink = 0;
    car.targetLane = null;
    car.moveFrom = null;
    car.moveT = 0;
    car.laneChangeTimer = 0;
    car.laneChangeCooldown = rand(0.3, 2);
    car.laneChange = typeDef.laneChange;
    car.spin = 0;
    car.crashed = false;
    car.v0 = speed / 3.6;                // 원하는 속도(m/s)
    car.T = typeDef.T || 1.2;
    car.aMax = typeDef.a || 2.0;
    car.heavy = !!typeDef.heavy;
    car.acc = 0;
    car.braking = false;
    car.blinkDir = 0;
    car.evalT = (car.id % 7) * 0.09;     // 차선 판단은 차마다 0.6초 간격으로 엇갈려 한다
    // 트럭·버스는 대개 맨 오른쪽 차선에 나타난다
    var lc = DD.State.laneCount || 3;
    if (car.heavy && lc >= 3) car.x = laneCenter(lc - 1, lc);
    // 바로 앞에 더 느린 차가 있으면 처음부터 그 속도에 맞춘다 (나타나자마자 급제동하지 않게)
    findLeader(car.x, car.z, car);
    if (_lc && _lc !== PLAYER_REF && _lg < 60 && _lv * 3.6 < car.speed) car.speed = _lv * 3.6;

    return car;
  }

  function spawnItem(type, laneX, dz) {
    var item = getInactiveItem();
    if (!item) {
      return null;
    }
    var playerZ = DD.State.playerZ;
    item.type = type;
    item.x_lane = laneX;
    item.z = playerZ + dz;
    item.active = true;
    item.collected = false;
    return item;
  }

  function isLaneBlockedInBand(laneX, targetZ, excludeCar) {
    var i;
    for (i = 0; i < pool.length; i++) {
      var other = pool[i];
      if (!other.active || other === excludeCar) {
        continue;
      }
      if (Math.abs(other.x - laneX) < 0.5 && Math.abs(other.z - targetZ) < WALL_BAND) {
        return true;
      }
    }
    return false;
  }

  function wouldCreateWall(laneX, targetZ, laneCount, excludeCar) {
    var occupiedLanes = {};
    var i;
    for (i = 0; i < pool.length; i++) {
      var other = pool[i];
      if (!other.active || other === excludeCar) {
        continue;
      }
      if (Math.abs(other.z - targetZ) < WALL_BAND) {
        var laneIdx = Math.round(other.x + (laneCount - 1) / 2);
        if (laneIdx >= 0 && laneIdx < laneCount) {
          occupiedLanes[laneIdx] = true;
        }
      }
    }
    var newLaneIdx = Math.round(laneX + (laneCount - 1) / 2);
    if (newLaneIdx >= 0 && newLaneIdx < laneCount) {
      occupiedLanes[newLaneIdx] = true;
    }
    var count = 0;
    for (var key in occupiedLanes) {
      if (occupiedLanes.hasOwnProperty(key)) {
        count++;
      }
    }
    return count >= laneCount;
  }

  // 새 차를 놓을 자리: 그 차선(옮겨 오는 중인 차 포함)에 앞뒤 minGap 안에 차가 있으면 안 된다
  function hasSameLaneCarAhead(laneX, targetZ, minGap, excludeCar) {
    return laneBusy(laneX, targetZ, minGap, excludeCar);
  }


  // ----- 앞차·뒤차 찾기와 IDM 가속 -----
  var PLAYER_REF = { player: true };
  var _lg = 0, _lv = 0, _lc = null;
  function inLane(o, laneX) {
    if (Math.abs(o.x - laneX) < 0.6) return true;
    // 차선을 옮기는 중인 차는 가는 차선도 차지한다
    return o.targetLane !== null && o.moveFrom !== null && o.moveFrom !== undefined && Math.abs(o.targetLane - laneX) < 0.6;
  }
  function findLeader(laneX, z, exclude) {
    _lc = null; _lg = 1e9; _lv = 0;
    for (var i = 0; i < pool.length; i++) {
      var o = pool[i];
      if (!o.active || o === exclude || !inLane(o, laneX)) continue;
      var d = o.z - z;
      if (d > 0 && d < _lg) { _lg = d; _lv = o.speed / 3.6; _lc = o; }
    }
    var S = DD.State;
    if (S.phase === 'playing' && Math.abs(S.playerX - laneX) < 0.6) {
      var dp = S.playerZ - z;
      if (dp > 0 && dp < _lg) { _lg = dp; _lv = (S.speed || 0) / 3.6; _lc = PLAYER_REF; }
    }
    if (_lc) _lg -= CAR_LENGTH;
  }
  function findFollower(laneX, z, exclude) {
    var best = null, bd = 1e9;
    for (var i = 0; i < pool.length; i++) {
      var o = pool[i];
      if (!o.active || o === exclude || !inLane(o, laneX)) continue;
      var d = z - o.z;
      if (d > 0 && d < bd) { bd = d; best = o; }
    }
    return best;
  }
  function idm(v, v0, T, aMax, gap, vLead) {
    if (v0 < 0.1) v0 = 0.1;
    var q = v / v0;
    var free = 1 - q * q * q * q;
    if (gap >= 1e8) return aMax * free;
    var s = gap < 0.1 ? 0.1 : gap;
    var dyn = v * T + v * (v - vLead) / (2 * Math.sqrt(aMax * IDM_B));
    var ss = IDM_S0 + (dyn > 0 ? dyn : 0);
    var r = ss / s;
    var acc = aMax * (free - r * r);
    return acc < IDM_MIN_ACC ? IDM_MIN_ACC : acc;
  }
  function accelIn(car, laneX) {
    findLeader(laneX, car.z, car);
    return idm(car.speed / 3.6, car.v0, car.T, car.aMax, _lg, _lv);
  }

  // 한 스텝: 앞차(같은 차선, 옮기는 중이면 두 차선 모두)를 보고 속도를 정한다
  function updateFollowing(car, dt) {
    var v = car.speed / 3.6;
    var acc = accelIn(car, car.x);
    var gapNow = _lg, vLeadNow = _lv;
    if (car.targetLane !== null && car.moveFrom !== null && car.moveFrom !== undefined) {
      var acc2 = accelIn(car, car.targetLane);
      if (acc2 < acc) { acc = acc2; gapNow = _lg; vLeadNow = _lv; }
    }
    if (car.spin > 0 && acc > -2) acc = -2;
    v += acc * dt;
    if (gapNow < 0.5 && v > vLeadNow) v = vLeadNow;   // 겹치지 않게 마지막 안전장치
    if (v < 0) v = 0;
    if (v > car.v0 * 1.05) v = car.v0 * 1.05;
    car.speed = v * 3.6;
    car.acc = acc;
    car.braking = acc < BRAKE_LIGHT_ACC;
  }

  function laneBusy(laneX, z, gap, exclude) {
    for (var i = 0; i < pool.length; i++) {
      var o = pool[i];
      if (!o.active || o === exclude) continue;
      if (inLane(o, laneX) && Math.abs(o.z - z) < gap) return true;
    }
    return false;
  }

  // MOBIL 판단: 옮기면 내가 얼마나 이득인지 + 새 뒤차가 위험하지 않은지. 이득이 없으면 -1e9
  function laneIncentive(car, dir, laneCount, aCur) {
    var curLane = Math.round(car.x + (laneCount - 1) / 2);
    var newLane = curLane + dir;
    if (newLane < 0 || newLane >= laneCount) return -1e9;
    var targetX = laneCenter(newLane, laneCount);
    var S = DD.State;
    // 공정성: 플레이어 바로 앞에서 플레이어 차선으로는 끼어들지 않는다
    var rel = car.z - S.playerZ;
    if (rel > 0 && rel < FAIR_GAP && Math.abs(S.playerX - targetX) < 0.6) return -1e9;
    var aNew = accelIn(car, targetX);
    if (_lc && _lg < 6) return -1e9;
    var f = findFollower(targetX, car.z, car);
    var fGain = 0;
    if (f) {
      var gapF = car.z - f.z - CAR_LENGTH;
      if (gapF < 6) return -1e9;
      var vf = f.speed / 3.6;
      var aFNew = idm(vf, f.v0, f.T, f.aMax, gapF, car.speed / 3.6);
      if (aFNew < MOBIL_SAFE) return -1e9;
      var aFOld = accelIn(f, targetX);
      fGain = aFNew - aFOld;
    }
    var inc = aNew - aCur + MOBIL_P * fGain;
    if (car.heavy) inc += dir > 0 ? 1.2 : -1.5;      // 트럭·버스는 바깥(오른쪽) 차선을 지킨다
    else if (dir < 0) inc += 0.1;                     // 추월은 왼쪽으로
    return inc;
  }

  function startLaneChange(car, targetX) {
    car.targetLane = targetX;
    car.laneChangeTimer = 0;
    car.blink = 1;
    car.blinkDir = targetX > car.x ? 1 : -1;
  }

  function endLaneChange(car, cooldown) {
    car.widen = false;
    car.targetLane = null;
    car.moveFrom = null;
    car.moveT = 0;
    car.laneChangeTimer = 0;
    car.blink = 0;
    car.blinkDir = 0;
    car.laneChangeCooldown = cooldown;
  }

  function updateLaneChange(car, dt, laneCount) {
    if (car.spin > 0) {
      return;
    }
    if (cfgLaneChangeRate <= 0) {
      return;
    }

    if (car.targetLane !== null) {
      car.laneChangeTimer += dt;
      if (car.laneChangeTimer >= BLINK_TIME) {
        if (car.moveFrom === null || car.moveFrom === undefined) {
          // 깜빡이를 켠 동안 상황이 바뀌었으면(벽이 생기거나 뒤차가 위험) 포기한다
          var dir = car.blinkDir;
          var cur = Math.round(car.x + (laneCount - 1) / 2);
          var stillOk = cur + dir >= 0 && cur + dir < laneCount && Math.abs(laneCenter(cur + dir, laneCount) - car.targetLane) < 0.01 &&
            !wouldCreateWall(car.targetLane, car.z, laneCount, car) && laneIncentive(car, dir, laneCount, -1e6) > -1e8;
          if (!stillOk) {
            endLaneChange(car, rand(2, 5));
            return;
          }
          car.moveFrom = car.x;
          car.moveT = 0;
        }
        // 깜빡이 뒤 LANE_MOVE_TIME 동안 부드럽게 넘어간다
        car.moveT += dt / LANE_MOVE_TIME;
        var mt = car.moveT >= 1 ? 1 : car.moveT;
        var ease = mt * mt * (3 - 2 * mt);
        car.x = car.moveFrom + (car.targetLane - car.moveFrom) * ease;
        if (mt >= 1) {
          car.x = car.targetLane;
          endLaneChange(car, rand(3, 8));
        }
      }
      return;
    }

    if (car.laneChangeCooldown > 0) {
      car.laneChangeCooldown -= dt;
      return;
    }
    car.evalT -= dt;
    if (car.evalT > 0) return;
    car.evalT = 0.6;

    var aCur = accelIn(car, car.x);
    // 가끔은 이유 없이도 바꾸고 싶어 한다 (예전처럼 무작위 끼어들기 맛은 남긴다. 안전 판단은 그대로)
    var whim = Math.random() < car.laneChange * cfgLaneChangeRate * 0.6 ? 1.0 : 0;
    var best = 0, bestInc = MOBIL_TH;
    var first = Math.random() < 0.5 ? -1 : 1;
    for (var k = 0; k < 2; k++) {
      var d = k === 0 ? first : -first;
      var inc = laneIncentive(car, d, laneCount, aCur) + whim;
      if (inc > bestInc) { bestInc = inc; best = d; }
    }
    if (!best) return;
    var curLane = Math.round(car.x + (laneCount - 1) / 2);
    var targetX = laneCenter(curLane + best, laneCount);
    if (wouldCreateWall(targetX, car.z, laneCount, car)) return;
    startLaneChange(car, targetX);
  }

  // 차선 수가 바뀌면 차선 중심이 반 칸씩 움직이므로, 달리던 차들을 가장 가까운 새 차선 중심으로 부드럽게 옮긴다 (깜빡이 없음)
  var lastLaneCount = 3;
  function snapToLanes(laneCount) {
    for (var i = 0; i < pool.length; i++) {
      var c = pool[i];
      if (!c.active || c.spin > 0) continue;
      var from = c.targetLane !== null ? c.targetLane : c.x;
      var idx = Math.round(from + (laneCount - 1) / 2);
      if (idx < 0) idx = 0;
      if (idx > laneCount - 1) idx = laneCount - 1;
      var tx = laneCenter(idx, laneCount);
      if (Math.abs(tx - c.x) < 0.01) { if (c.targetLane !== null) endLaneChange(c, rand(1, 3)); continue; }
      c.targetLane = tx;
      c.blinkDir = 0;
      c.blink = 0;
      c.laneChangeTimer = BLINK_TIME;
      c.moveFrom = c.x;
      c.moveT = 0;
      c.widen = true;
    }
  }

  function comboMultiplier() {
    var combo = DD.State.combo;
    if (combo <= 1) {
      return 1;
    }
    var mult = 1 + 0.5 * (combo - 1);
    if (mult > COMBO_MAX_MULT) {
      mult = COMBO_MAX_MULT;
    }
    return mult;
  }

  function checkPass(car) {
    if (car.passed || car.crashed) {
      return;
    }
    var playerZ = DD.State.playerZ;
    var playerX = DD.State.playerX;
    var playerSpeed = DD.State.speed;
    var prevRel = car._prevRel;
    var curRel = car.z - playerZ;

    if (prevRel !== undefined && prevRel > 0 && curRel <= 0) {
      car.passed = true;
      var dv = playerSpeed - car.speed;
      if (dv < PASS_MIN_DV) {
        return;
      }
      var dx = Math.abs(playerX - car.x);
      var gap = dx * LANE_W - (car.width * LANE_W + 1.8) / 2;
      car.lastPassGap = gap;

      if (gap < cfgSuperGap) {
        DD.State.combo++;
        if (DD.State.combo > DD.State.maxCombo) {
          DD.State.maxCombo = DD.State.combo;
        }
        DD.State.comboTimer = cfgComboTime;
        var mult = comboMultiplier();
        var sling = DD.State.slingshot > 0 ? 1.5 : 1;     // 슬립스트림에서 빠져나와 바로 추월하면 1.5배
        var score = Math.round(250 * mult * sling * cfgScoreMult);
        scoreAccum += score;
        DD.State.score = Math.round(scoreAccum);
        DD.State.coins += Math.round(2 * mult * cfgCoinMult);
        DD.State.nitro = clamp(DD.State.nitro + 10 * cfgNitroGain, 0, 100);
        DD.State.closePasses++;
        DD.Bus.emit('pass:close', {
          level: 'super',
          combo: DD.State.combo,
          score: score,
          gap: gap,
          mult: mult,
          side: car.x > playerX ? 1 : -1,
          relSpeed: dv,
          carType: car.type,
          slingshot: sling > 1
        });
      } else if (gap < cfgCloseGap) {
        DD.State.combo++;
        if (DD.State.combo > DD.State.maxCombo) {
          DD.State.maxCombo = DD.State.combo;
        }
        DD.State.comboTimer = cfgComboTime;
        var mult2 = comboMultiplier();
        var sling2 = DD.State.slingshot > 0 ? 1.5 : 1;
        var score2 = Math.round(100 * mult2 * sling2 * cfgScoreMult);
        scoreAccum += score2;
        DD.State.score = Math.round(scoreAccum);
        DD.State.coins += Math.round(2 * mult2 * cfgCoinMult);
        DD.State.nitro = clamp(DD.State.nitro + 5 * cfgNitroGain, 0, 100);
        DD.State.closePasses++;
        DD.Bus.emit('pass:close', {
          level: 'close',
          combo: DD.State.combo,
          score: score2,
          gap: gap,
          mult: mult2,
          side: car.x > playerX ? 1 : -1,
          relSpeed: dv,
          carType: car.type,
          slingshot: sling2 > 1
        });
      }
    }
    car._prevRel = curRel;
  }

  function checkCrash(car) {
    if (DD.State.invincible > 0) {
      return;
    }
    var playerZ = DD.State.playerZ;
    var playerX = DD.State.playerX;
    var dz = Math.abs(playerZ - car.z);
    var dx = Math.abs(playerX - car.x);

    if (dz < car.length / 2 + CRASH_DZ_EXTRA && dx < (car.width + PLAYER_WIDTH_LANE) / 2 * 0.9) {
      var kind;
      if (dx < 0.25) {
        kind = 'major';
      } else {
        kind = 'graze';
      }
      car.crashed = true;
      car.passed = true;
      car.spin = 1;
      car.speed = car.speed * 0.5;
      var dir = playerX < car.x ? 1 : -1;
      car.x += dir * 1.0;
      DD.State.combo = 0;
      DD.State.comboTimer = 0;
      DD.Bus.emit('crash', { kind: kind });
    }
  }

  // 길 위에 보이는 아이템(road.js 가 세그먼트마다 놓는 것)을 먹는다
  function checkRoadItems() {
    if (!DD.Road || !DD.Road.getSegments) return;
    var segs = DD.Road.getSegments();
    var playerZ = DD.State.playerZ;
    var playerX = DD.State.playerX;
    var reach = 2.5 + (DD.State.speed || 0) / 3.6 / 30;   // 빠를수록 한 스텝에 많이 지나가므로 조금 넉넉히
    for (var i = 0; i < segs.length; i++) {
      var seg = segs[i];
      if (seg.z < playerZ - reach) continue;
      if (seg.z > playerZ + reach) break;
      var list = seg.items;
      if (!list) continue;
      for (var k = 0; k < list.length; k++) {
        var it = list[k];
        if (!it.active || it.collected) continue;
        if (Math.abs(playerX - it.x_lane) >= 0.55) continue;
        it.collected = true;
        it.active = false;
        var kind = String(it.type).replace('item_', '');
        if (kind === 'coin') {
          DD.State.coins += Math.max(1, Math.round(randInt(2, 6) * cfgCoinMult));
          DD.State.nitro = clamp(DD.State.nitro + 1, 0, 100);
        } else if (kind === 'nitro') {
          DD.State.nitro = clamp(DD.State.nitro + 12 * cfgNitroGain, 0, 100);
        } else if (kind === 'wrench') {
          var maxDur = DD.State.maxDurability > 0 ? DD.State.maxDurability : 100;
          DD.State.durability = clamp(DD.State.durability + maxDur * 0.15, 0, maxDur);
        }
        DD.Bus.emit('item', { kind: kind });
      }
    }
  }

  function checkItemPickup(item) {
    if (item.collected || !item.active) {
      return;
    }
    var playerZ = DD.State.playerZ;
    var playerX = DD.State.playerX;
    var dz = Math.abs(playerZ - item.z);
    var dx = Math.abs(playerX - item.x_lane);

    if (dz < 3 && dx < 0.5) {
      item.collected = true;
      item.active = false;
      if (item.type === 'coin') {
        var coins = Math.round(randInt(10, 50) * cfgCoinMult);
        DD.State.coins += coins;
        DD.State.nitro = clamp(DD.State.nitro + 1, 0, 100);
        DD.Bus.emit('item', { kind: 'coin' });
      } else if (item.type === 'nitro') {
        DD.State.nitro = clamp(DD.State.nitro + 20, 0, 100);
        DD.Bus.emit('item', { kind: 'nitro' });
      } else if (item.type === 'wrench') {
        DD.State.durability = clamp(DD.State.durability + 30, 0, 100);
        DD.Bus.emit('item', { kind: 'wrench' });
      } else if (item.type === 'cone') {
        if (DD.State.invincible <= 0) {
          DD.State.durability = clamp(DD.State.durability - 15, 0, 100);
          DD.State.speed = DD.State.speed * 0.8;
          DD.State.combo = 0;
          DD.State.comboTimer = 0;
          DD.Bus.emit('crash', { kind: 'graze' });
        }
      }
    }
  }

  function computeDensity() {
    var time = DD.State.time || 0;
    var rampSec = cfgRampMinutes * 60;
    var density;
    if (time <= rampSec / 3) {
      density = 12;
    } else if (time <= rampSec) {
      var t = (time - rampSec / 3) / (rampSec * 2 / 3);
      density = 12 + t * (30 - 12);
    } else if (time <= rampSec * 2) {
      var t2 = (time - rampSec) / rampSec;
      density = 30 + t2 * (55 - 30);
    } else {
      density = 55;
    }
    density *= cfgTrafficDensity;
    DD.State.trafficDensity = density;
    return density;
  }

  function updateSpawning(dt) {
    var density = computeDensity();
    var laneCount = DD.State.laneCount;
    var playerSpeed = DD.State.speed;
    if (playerSpeed <= 0) {
      return;
    }

    var activeCount = countActiveCars();
    if (activeCount >= cfgTrafficMax) {
      return;
    }

    var metersPerSec = playerSpeed * 1000 / 3600;
    var carsPerKm = density;
    var spawnRate = (carsPerKm / 1000) * metersPerSec * laneCount;
    spawnAccum += spawnRate * dt;

    while (spawnAccum >= 1) {
      spawnAccum -= 1;
      if (countActiveCars() >= cfgTrafficMax) {
        break;
      }
      var lane = randInt(0, laneCount - 1);
      var laneX = laneCenter(lane, laneCount);
      var dz = rand(SPAWN_MIN, SPAWN_MAX);
      var targetZ = DD.State.playerZ + dz;

      if (DD.State.time < EARLY_SPAWN_TIME && dz < EARLY_SPAWN_BLOCK) {
        continue;
      }

      if (wouldCreateWall(laneX, targetZ, laneCount, null)) {
        continue;
      }

      if (hasSameLaneCarAhead(laneX, targetZ, MIN_SAME_LANE_GAP, null)) {
        continue;
      }

      spawnCar(laneX, dz);
    }

    // (예전: 화면에 보이지 않는 별도 아이템을 여기서 만들었다. 지금은 길 위에 보이는 아이템을 먹는다 → checkRoadItems)
    if (false && itemAccum >= ITEM_GAP) {
      itemAccum = 0;
      var itemDef = pickWeighted(ITEM_TYPES);
      var itemLane = randInt(0, laneCount - 1);
      var itemLaneX = laneCenter(itemLane, laneCount);
      var itemDz = rand(80, 200);
      spawnItem(itemDef.type, itemLaneX, itemDz);
    }
  }

  function spawnInitialCars() {
    var laneCount = DD.State.laneCount;
    var i;
    for (i = 0; i < INITIAL_CARS; i++) {
      var lane = randInt(0, laneCount - 1);
      var laneX = laneCenter(lane, laneCount);
      var dz = rand(SPAWN_MIN, SPAWN_MAX);
      var targetZ = DD.State.playerZ + dz;
      if (wouldCreateWall(laneX, targetZ, laneCount, null)) {
        continue;
      }
      if (hasSameLaneCarAhead(laneX, targetZ, MIN_SAME_LANE_GAP, null)) {
        continue;
      }
      spawnCar(laneX, dz);
    }
  }

  function updateDistanceScore(dt) {
    var dist = DD.State.distance;
    var moved = dist - lastDistance;
    if (moved < 0) {
      moved = 0;
    }
    lastDistance = dist;

    if (moved > 0) {
      var nitroBonus = DD.State.nitroActive ? 1.5 : 1.0;
      scoreAccum += moved * 0.5 * nitroBonus * cfgScoreMult;
      DD.State.score = Math.round(scoreAccum);
    }

    var km = Math.floor(dist / 1000);
    var prevKm = Math.floor(lastDistance / 1000);
    if (km > prevKm) {
      DD.State.coins += Math.round(10 * (km - prevKm) * cfgCoinMult);
    }
  }

  function updateComboTimer(dt) {
    if (DD.State.combo > 0 && DD.State.comboTimer > 0) {
      DD.State.comboTimer -= dt;
      if (DD.State.comboTimer <= 0) {
        DD.State.comboTimer = 0;
        DD.State.combo = 0;
      }
    }
  }

  function update(dt) {
    if (DD.State.phase !== 'playing') {
      return;
    }

    var playerZ = DD.State.playerZ;
    var laneCount = DD.State.laneCount;
    var i;

    updateDistanceScore(dt);
    updateComboTimer(dt);
    if (laneCount !== lastLaneCount) { snapToLanes(laneCount); lastLaneCount = laneCount; }

    for (i = 0; i < pool.length; i++) {
      var car = pool[i];
      if (!car.active) {
        continue;
      }

      updateFollowing(car, dt);
      var carSpeedMps = car.speed * 1000 / 3600;
      car.z += carSpeedMps * dt;

      if (car.spin > 0) {
        car.spin -= dt;
        if (car.spin < 0) {
          car.spin = 0;
        }
      } else {
        updateLaneChange(car, dt, laneCount);
      }

      checkCrash(car);
      checkPass(car);

      if (car.z < playerZ - 20) {
        car.active = false;
        car._prevRel = undefined;
      }
    }

    checkRoadItems();

    for (i = 0; i < items.length; i++) {
      var item = items[i];
      if (!item.active) {
        continue;
      }
      checkItemPickup(item);
      if (item.z < playerZ - 20) {
        item.active = false;
      }
    }

    updateSpawning(dt);

    DD.State.trafficCount = countActiveCars();
  }

  // 슬립스트림: 플레이어 바로 앞(같은 차선) 차까지의 거리(m). 없으면 -1
  function draftGap(px, pz) {
    var best = -1;
    for (var i = 0; i < pool.length; i++) {
      var c = pool[i];
      if (!c.active || c.spin > 0) continue;
      if (Math.abs(c.x - px) >= 0.4) continue;
      var d = c.z - pz - CAR_LENGTH;
      if (d > 0 && (best < 0 || d < best)) best = d;
    }
    return best;
  }

  function getCars() {
    var result = [];
    var i;
    for (i = 0; i < pool.length; i++) {
      if (pool[i].active) {
        result.push(pool[i]);
      }
    }
    return result;
  }

  function getItems() {
    var result = [];
    var i;
    for (i = 0; i < items.length; i++) {
      if (items[i].active) {
        result.push(items[i]);
      }
    }
    return result;
  }

  function reset() {
    var i;
    for (i = 0; i < pool.length; i++) {
      pool[i].active = false;
      pool[i]._prevRel = undefined;
    }
    for (i = 0; i < items.length; i++) {
      items[i].active = false;
      items[i].collected = false;
    }
    spawnAccum = 0;
    itemAccum = 0;
    lastLaneCount = 3;
    nextId = 1;          // 차 번호로 차선 판단 시점을 엇갈리므로 판마다 처음부터 센다 (재현성)
    lastDistance = 0;
    scoreAccum = 0;
    DD.State.trafficCount = 0;
    DD.State.trafficDensity = 12;
    DD.State.combo = 0;
    DD.State.comboTimer = 0;
    DD.State.maxCombo = 0;
    DD.State.comboTime = cfgComboTime;
  }

  function init() {
    safe(function () {
      initPool();
      initItems();
      DD.Bus.on('race:start', function () {
        readCfg();
        reset();
        // 메뉴 뒤 배경 주행이 옮겨 둔 위치가 아니라 출발점(0) 기준으로 첫 차들을 놓는다 (곧이어 startRun 이 0 으로 되돌린다)
        DD.State.playerZ = 0;
        DD.State.laneCount = 3;
        spawnInitialCars();
      });
    });
  }

  DD.Traffic = {
    init: init,
    update: update,
    getCars: getCars,
    getItems: getItems,
    spawnCar: spawnCar,
    draftGap: draftGap
  };

})();
