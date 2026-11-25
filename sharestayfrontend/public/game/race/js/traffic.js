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
  var BLINK_TIME = 0.6;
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

  var CAR_TYPES = [
    { type: 'sedan', weight: 30, speedMin: 0.50, speedMax: 0.70, laneChange: 0.18, widthM: 1.8 },
    { type: 'taxi', weight: 12, speedMin: 0.52, speedMax: 0.72, laneChange: 0.22, widthM: 1.8 },
    { type: 'van', weight: 14, speedMin: 0.48, speedMax: 0.68, laneChange: 0.12, widthM: 2.0 },
    { type: 'truck', weight: 10, speedMin: 0.45, speedMax: 0.65, laneChange: 0.08, widthM: 2.5 },
    { type: 'bus', weight: 6, speedMin: 0.45, speedMax: 0.62, laneChange: 0.06, widthM: 2.6 },
    { type: 'suv', weight: 16, speedMin: 0.52, speedMax: 0.75, laneChange: 0.20, widthM: 1.9 },
    { type: 'mini', weight: 10, speedMin: 0.55, speedMax: 0.78, laneChange: 0.26, widthM: 1.5 },
    { type: 'police', weight: 2, speedMin: 0.60, speedMax: 0.80, laneChange: 0.30, widthM: 1.8 }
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
    car.laneChangeCooldown = rand(2, 5);
    car.laneChange = typeDef.laneChange;
    car.spin = 0;
    car.crashed = false;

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

  function hasSameLaneCarAhead(laneX, targetZ, minGap, excludeCar) {
    var i;
    for (i = 0; i < pool.length; i++) {
      var other = pool[i];
      if (!other.active || other === excludeCar) {
        continue;
      }
      if (Math.abs(other.x - laneX) < 0.5) {
        var dz = other.z - targetZ;
        if (dz > 0 && dz < minGap) {
          return true;
        }
      }
    }
    return false;
  }

  function updateLaneChange(car, dt, laneCount) {
    if (car.spin > 0) {
      return;
    }
    if (cfgLaneChangeRate <= 0) {
      return;
    }
    if (car.laneChangeCooldown > 0) {
      car.laneChangeCooldown -= dt;
      return;
    }

    if (car.targetLane !== null) {
      car.laneChangeTimer += dt;
      if (car.laneChangeTimer >= BLINK_TIME) {
        if ((car.moveFrom === null || car.moveFrom === undefined) && wouldCreateWall(car.targetLane, car.z, laneCount, car)) {
          car.targetLane = null;
          car.laneChangeTimer = 0;
          car.blink = 0;
          car.laneChangeCooldown = rand(3, 8);
          return;
        }
        // 깜빡이 뒤 한 번에 옮기지 않고 LANE_MOVE_TIME 동안 부드럽게 넘어간다
        if (car.moveFrom === null || car.moveFrom === undefined) {
          car.moveFrom = car.x;
          car.moveT = 0;
        }
        car.moveT += dt / LANE_MOVE_TIME;
        var mt = car.moveT >= 1 ? 1 : car.moveT;
        var ease = mt * mt * (3 - 2 * mt);
        car.x = car.moveFrom + (car.targetLane - car.moveFrom) * ease;
        if (mt >= 1) {
          car.x = car.targetLane;
          car.targetLane = null;
          car.moveFrom = null;
          car.moveT = 0;
          car.laneChangeTimer = 0;
          car.blink = 0;
          car.laneChangeCooldown = rand(3, 8);
        }
      }
      return;
    }

    if (Math.random() < car.laneChange * cfgLaneChangeRate * dt) {
      var currentLane = Math.round(car.x + (laneCount - 1) / 2);
      var dir = Math.random() < 0.5 ? -1 : 1;
      var newLane = currentLane + dir;
      if (newLane >= 0 && newLane < laneCount) {
        var targetX = laneCenter(newLane, laneCount);
        var blocked = false;
        var i;
        for (i = 0; i < pool.length; i++) {
          var other = pool[i];
          if (!other.active || other === car) {
            continue;
          }
          if (Math.abs(other.x - targetX) < 0.5 && Math.abs(other.z - car.z) < 10) {
            blocked = true;
            break;
          }
        }
        if (blocked) {
          return;
        }
        if (wouldCreateWall(targetX, car.z, laneCount, car)) {
          return;
        }
        car.targetLane = targetX;
        car.laneChangeTimer = 0;
        car.blink = 1;
      }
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
        var score = Math.round(250 * mult * cfgScoreMult);
        scoreAccum += score;
        DD.State.score = Math.round(scoreAccum);
        DD.State.coins += Math.round(2 * mult * cfgCoinMult);
        DD.State.nitro = clamp(DD.State.nitro + 10 * cfgNitroGain, 0, 100);
        DD.State.closePasses++;
        DD.Bus.emit('pass:close', {
          level: 'super',
          combo: DD.State.combo,
          score: score,
          gap: gap
        });
      } else if (gap < cfgCloseGap) {
        DD.State.combo++;
        if (DD.State.combo > DD.State.maxCombo) {
          DD.State.maxCombo = DD.State.combo;
        }
        DD.State.comboTimer = cfgComboTime;
        var mult2 = comboMultiplier();
        var score2 = Math.round(100 * mult2 * cfgScoreMult);
        scoreAccum += score2;
        DD.State.score = Math.round(scoreAccum);
        DD.State.coins += Math.round(2 * mult2 * cfgCoinMult);
        DD.State.nitro = clamp(DD.State.nitro + 5 * cfgNitroGain, 0, 100);
        DD.State.closePasses++;
        DD.Bus.emit('pass:close', {
          level: 'close',
          combo: DD.State.combo,
          score: score2,
          gap: gap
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

    for (i = 0; i < pool.length; i++) {
      var car = pool[i];
      if (!car.active) {
        continue;
      }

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
    lastDistance = 0;
    scoreAccum = 0;
    DD.State.trafficCount = 0;
    DD.State.trafficDensity = 12;
    DD.State.combo = 0;
    DD.State.comboTimer = 0;
    DD.State.maxCombo = 0;
  }

  function init() {
    safe(function () {
      initPool();
      initItems();
      DD.Bus.on('race:start', function () {
        readCfg();
        reset();
        spawnInitialCars();
      });
    });
  }

  DD.Traffic = {
    init: init,
    update: update,
    getCars: getCars,
    getItems: getItems,
    spawnCar: spawnCar
  };

})();
