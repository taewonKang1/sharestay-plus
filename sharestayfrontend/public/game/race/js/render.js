(function () {
  'use strict';

  var W = 480;
  var H = 270;
  var HORIZON = 113;
  var PLAYER_SCREEN_Y = Math.floor(H * 0.96);
  var PLAYER_SCREEN_X = 240;
  var PLAYER_SPRITE_H = 40;
  var PLAYER_SPRITE_W = 30;
  var MAX_SPRITES = 160;
  var MAX_TRAFFIC = 30;
  var TRAFFIC_MAX_W = W * 0.45;
  var ITEM_MAX_H = H * 0.11;
  var PROP_MAX_H = H * 0.9;
  var PROP_MAX_W = W * 0.35;

  var moodTint = {
    day: { r: 0, g: 0, b: 0, a: 0 },
    dusk: { r: 255, g: 120, b: 40, a: 0.18 },
    night: { r: 10, g: 15, b: 50, a: 0.45 },
    rain: { r: 60, g: 70, b: 90, a: 0.25 }
  };

  var moodSky = {
    day: { top: '#6ec6ff', bot: '#cfeaff' },
    dusk: { top: '#ff9a4d', bot: '#ffd9a0' },
    night: { top: '#0a0f2e', bot: '#1a2050' },
    rain: { top: '#3a4a5a', bot: '#5a6a7a' }
  };

  var regionBg = {
    city: 'bg_city',
    coast: 'bg_coast',
    mountain: 'bg_mountain'
  };

  var regionFogColor = {
    city: { r: 120, g: 130, b: 150 },
    coast: { r: 100, g: 140, b: 180 },
    mountain: { r: 100, g: 130, b: 100 }
  };

  var trafficSpriteMap = {
    sedan: 'traffic_sedan',
    taxi: 'traffic_taxi',
    van: 'traffic_van',
    truck: 'traffic_truck',
    bus: 'traffic_bus',
    suv: 'traffic_suv',
    mini: 'traffic_mini',
    police: 'traffic_police'
  };

  var itemSpriteMap = {
    coin: 'item_coin',
    nitro: 'item_nitro',
    wrench: 'item_wrench'
  };

  var propSpriteMap = {
    palm: 'prop_palm',
    pine: 'prop_pine',
    tree: 'prop_tree',
    building: 'prop_building',
    sign: 'prop_sign',
    cone: 'prop_cone',
    barrier: 'prop_barrier',
    rock: 'prop_rock',
    lamp: 'prop_lamp'
  };

  var propBaseH = {
    palm: 7, pine: 6, tree: 6, building: 18,
    sign: 4, cone: 0.8, barrier: 1.2, rock: 2, lamp: 7
  };

  var propBaseW = {
    palm: 3, pine: 2.5, tree: 2.5, building: 10,
    sign: 2, cone: 0.6, barrier: 2, rock: 1.5, lamp: 0.5
  };

  var itemBaseH = { coin: 0.8, nitro: 0.8, wrench: 0.8 };
  var itemBaseW = { coin: 0.8, nitro: 0.8, wrench: 0.8 };

  var trafficBaseH = {
    sedan: 1.5, taxi: 1.5, van: 2.3, truck: 3.4,
    bus: 3.2, suv: 1.8, mini: 1.4, police: 1.5
  };
  var trafficBaseW = {
    sedan: 1.8, taxi: 1.8, van: 2.0, truck: 2.5,
    bus: 2.6, suv: 1.9, mini: 1.5, police: 1.8
  };

  var carSpriteMap = {
    car_01: 'car_p1', car_02: 'car_p2', car_03: 'car_p3', car_04: 'car_p4',
    car_05: 'car_p5', car_06: 'car_p6', car_07: 'car_p7', car_08: 'car_p8'
  };

  var bgOffset = 0;
  var rainDrops = [];
  var rainInit = false;
  var roadDrawnCount = 0;
  var lastRoadDrawnUpdate = 0;
  var passFlash = 0;
  var passFlashSide = 1;
  var stars = [];
  var starsInit = false;

  // ===== 전력·품질 관리 (2026-11) =====
  // fxLevel 2 = 전체 효과, 1 = 가벼움(조명층 1/4 해상도, 반사·속도선·가장자리 줄 생략), 0 = 최소(조명층 없이 색 덮기)
  // main.js 의 자동 품질 조절기가 프레임 시간을 보고 올리고 내린다.
  var fxLevel = 2;
  var reduceMotion = false;
  try {
    reduceMotion = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  } catch (e) { reduceMotion = false; }
  var P0 = { x: 0, y: 0, w: 0, scale: 0 };   // 투영 결과 재사용 (프레임마다 객체를 만들지 않음)
  var P1 = { x: 0, y: 0, w: 0, scale: 0 };
  var P2 = { x: 0, y: 0, w: 0, scale: 0 };
  var P3 = { x: 0, y: 0, w: 0, scale: 0 };
  var gradCache = {};                          // 하늘·안개·어둠 그라디언트는 한 번만 만든다
  var tintStr = {};

  function setFxLevel(n) {
    n = n | 0;
    if (n < 0) n = 0;
    if (n > 2) n = 2;
    fxLevel = n;
  }

  function getFxLevel() {
    return fxLevel;
  }

  function projTo(out, xLane, yM, zM, curveOffsetM) {
    if (!DD.Road) return null;
    if (DD.Road.projectTo) return DD.Road.projectTo(out, xLane, yM, zM, curveOffsetM);
    return DD.Road.project ? DD.Road.project(xLane, yM, zM, curveOffsetM) : null;
  }

  function clamp(v, lo, hi) {
    if (v < lo) return lo;
    if (v > hi) return hi;
    return v;
  }

  function lerp(a, b, t) {
    return a + (b - a) * t;
  }

  function init() {
    var canvas = document.getElementById('game-canvas');
    if (!canvas) return;
    canvas.width = W;
    canvas.height = H;
    var ctx = canvas.getContext('2d', { alpha: false });   // 불투명 캔버스: 합성기가 뒤를 섞지 않아도 된다
    ctx.imageSmoothingEnabled = false;
    initRain();
    initStars();
    initFx();
    if (DD.Bus && DD.Bus.on) {
      DD.Bus.on('pass:close', onPassClose);
    }
  }

  function onPassClose(payload) {
    passFlash = 1.0;
    passFlashSide = (DD.State.playerX || 0) > 0 ? -1 : 1;
  }

  function initRain() {
    rainDrops = [];
    for (var i = 0; i < 80; i++) {
      rainDrops.push({
        x: Math.floor(Math.random() * W),
        y: Math.floor(Math.random() * H),
        speed: 180 + Math.random() * 120,
        len: 4 + Math.random() * 6
      });
    }
    rainInit = true;
  }

  function initStars() {
    stars = [];
    for (var i = 0; i < 60; i++) {
      stars.push({
        x: Math.floor(Math.random() * W),
        y: Math.floor(Math.random() * (HORIZON - 10)),
        size: Math.random() < 0.3 ? 2 : 1
      });
    }
    starsInit = true;
  }

  function getMood() {
    return DD.State.mood || 'day';
  }

  function getRegion() {
    return DD.State.region || 'city';
  }

  function getLaneCount() {
    return DD.State.laneCount || 3;
  }

  function getPhysics() {
    return DD.Data.PHYSICS;
  }

  function getSegments() {
    if (!DD.Road || !DD.Road.getSegments) return [];
    return DD.Road.getSegments() || [];
  }

  function getTrafficCars() {
    if (!DD.Traffic || !DD.Traffic.getCars) return [];
    return DD.Traffic.getCars() || [];
  }

  function project(xLane, yM, zM, curveOffsetM) {
    if (!DD.Road || !DD.Road.project) return null;
    return DD.Road.project(xLane, yM, zM, curveOffsetM);
  }

  function resolveSpriteKey(type, spriteMap, prefix) {
    if (!type) return null;
    var key = spriteMap[type];
    if (key) return key;
    if (type.indexOf(prefix) === 0) return type;
    return prefix + type;
  }

  function getShortName(type, prefix) {
    if (!type) return '';
    if (type.indexOf(prefix) === 0) return type.substring(prefix.length);
    return type;
  }

  function drawSky(ctx) {
    var mood = getMood();
    var key = 'sky_' + mood;
    var grad = gradCache[key];
    if (!grad) {
      var sky = moodSky[mood] || moodSky.day;
      grad = ctx.createLinearGradient(0, 0, 0, HORIZON);
      grad.addColorStop(0, sky.top);
      grad.addColorStop(1, sky.bot);
      gradCache[key] = grad;
    }
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, W, HORIZON);
  }

  function drawBackground(ctx) {
    var region = getRegion();
    var mood = getMood();
    var bgKey = regionBg[region] || 'bg_city';
    var img = null;
    if (DD.Assets && DD.Assets.get) {
      img = DD.Assets.get(bgKey);
    }
    if (region === 'mountain') {
      // 산 지역은 그림 파일이 없다 (assets.js 의 임시 그림은 밋밋해서 쓰지 않는다)
      drawMountainFallback(ctx, mood);
    } else if (img && img.width > 0) {
      var imgW = Math.floor(img.width);
      var imgH = Math.floor(img.height);
      var scaleH = HORIZON / imgH;
      var scaleW = scaleH;
      var drawW = Math.floor(imgW * scaleW);
      if (drawW < 1) drawW = 1;
      // 그려지는 한 장의 너비로 나눈 나머지를 써야 이음매에서 튀지 않는다
      var offset = Math.floor(bgOffset) % drawW;
      if (offset < 0) offset += drawW;
      var startX = -offset;
      var x = startX;
      while (x < W) {
        ctx.drawImage(img, x, 0, drawW + 1, HORIZON);
        x += drawW;
      }
    } else {
      drawFallbackBg(ctx, region, mood);
    }
  }

  function drawFallbackBg(ctx, region, mood) {
    var sky = moodSky[mood] || moodSky.day;
    var grad = ctx.createLinearGradient(0, 0, 0, HORIZON);
    grad.addColorStop(0, sky.top);
    grad.addColorStop(1, sky.bot);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, W, HORIZON);

    if (mood === 'night') {
      drawStars(ctx);
      drawMoon(ctx);
    }

    if (region === 'city') {
      ctx.fillStyle = mood === 'night' ? '#1a1a3a' : '#4a5a6a';
      for (var i = 0; i < 12; i++) {
        var bx = (i * 45 + 10) % W;
        var bh = 30 + (i * 17) % 40;
        ctx.fillRect(bx, HORIZON - bh, 30, bh);
      }
    } else if (region === 'coast') {
      ctx.fillStyle = mood === 'night' ? '#0a1a3a' : '#2a6aaa';
      ctx.fillRect(0, HORIZON - 20, W, 20);
      ctx.fillStyle = mood === 'night' ? '#1a2a4a' : '#3a7aba';
      ctx.fillRect(0, HORIZON - 10, W, 10);
    } else {
      drawMountainFallback(ctx, mood);
    }
  }

  // 산 지역은 배경 그림 파일이 없어서 코드로 그린다. 한 번만 그려 두고(분위기별) 주행에 맞춰 옆으로 흘린다.
  var mountainCache = {};
  function buildMountain(mood) {
    var c = document.createElement('canvas');
    c.width = W; c.height = HORIZON;
    var x = c.getContext('2d');
    var night = mood === 'night', dusk = mood === 'dusk', rain = mood === 'rain';
    var layers = [
      { col: night ? '#1c2440' : dusk ? '#6b5a86' : rain ? '#7f8a96' : '#9fb4d6', base: 62, amp: 20, k: [2, 5, 9], snow: true },
      { col: night ? '#152a33' : dusk ? '#4a4a6a' : rain ? '#5f7078' : '#6f93a8', base: 46, amp: 16, k: [3, 7, 11], snow: true },
      { col: night ? '#10261c' : dusk ? '#33503f' : rain ? '#3f5a48' : '#3f7a4c', base: 30, amp: 11, k: [4, 6, 13], snow: false },
      { col: night ? '#0a1a12' : dusk ? '#233a2a' : rain ? '#2c4433' : '#2b5c34', base: 16, amp: 6, k: [5, 9, 17], snow: false }
    ];
    function ridge(L, px, i) {
      var t = px / W * Math.PI * 2;      // 주기가 화면 너비의 약수라 좌우가 이어진다
      return HORIZON - L.base - (Math.sin(t * L.k[0] + i * 1.7) * 0.55 + Math.sin(t * L.k[1] + i * 0.6) * 0.3 + Math.sin(t * L.k[2] + i * 2.9) * 0.15) * L.amp;
    }
    for (var i = 0; i < layers.length; i++) {
      var L = layers[i];
      x.fillStyle = L.col;
      x.beginPath();
      x.moveTo(0, HORIZON);
      for (var px = 0; px <= W; px += 2) x.lineTo(px, Math.floor(ridge(L, px, i)));
      x.lineTo(W, HORIZON);
      x.closePath();
      x.fill();
      if (L.snow && !night) {
        x.fillStyle = dusk ? 'rgba(255,220,210,0.75)' : 'rgba(255,255,255,0.85)';
        for (var sx = 0; sx < W; sx += 2) {
          var ry = ridge(L, sx, i);
          if (ry < HORIZON - L.base - L.amp * 0.35) x.fillRect(sx, Math.floor(ry), 2, 2 + ((sx * 7) % 3));
        }
      }
      if (i >= 2) {                      // 가까운 능선에는 나무 톱니
        x.fillStyle = L.col;
        for (var tx = 0; tx < W; tx += 5) {
          var ty = Math.floor(ridge(L, tx, i));
          x.fillRect(tx + 1, ty - 3 - ((tx * 13) % 3), 2, 4);
        }
      }
    }
    return c;
  }

  function drawMountainFallback(ctx, mood) {
    var c = mountainCache[mood];
    if (!c) { c = mountainCache[mood] = buildMountain(mood); }
    var off = Math.floor(bgOffset) % W;
    if (off < 0) off += W;
    ctx.drawImage(c, -off, 0);
    ctx.drawImage(c, W - off, 0);
  }

  function drawStars(ctx) {
    if (!starsInit) initStars();
    ctx.fillStyle = '#ffffff';
    for (var i = 0; i < stars.length; i++) {
      var star = stars[i];
      ctx.fillRect(star.x, star.y, star.size, star.size);
    }
  }

  function drawMoon(ctx) {
    ctx.fillStyle = '#ffffcc';
    ctx.beginPath();
    ctx.arc(400, 30, 15, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#0a0f2e';
    ctx.beginPath();
    ctx.arc(405, 28, 12, 0, Math.PI * 2);
    ctx.fill();
  }

  // 보이는 구간의 (세그먼트 번호, 곡선 오프셋) 을 담는 재사용 배열. 세그먼트는 z 오름차순이라 정렬 대신 거꾸로 돈다.
  var roadIdx = [];
  var roadCurve = [];
  var roadProjX = [], roadProjY = [], roadProjW = [];

  function drawRoad(ctx, segments) {
    var laneCount = getLaneCount();
    var phys = getPhysics();
    var camZ = DD.State.playerZ - phys.CAM_BACK;
    var dxAccum = 0;
    var drawnCount = 0;
    var n = 0;
    var maxDz = phys.MAX_Z * phys.SEGMENT_LENGTH;

    for (var i = 0; i < segments.length; i++) {
      var seg0 = segments[i];
      var dz0 = seg0.z - camZ;
      if (dz0 <= 0.1) continue;
      if (dz0 > maxDz) continue;

      dxAccum += seg0.curve;
      var co = dxAccum * phys.LANE_W;

      var p0 = projTo(P0, 0, 0, seg0.z, co);
      if (!p0) continue;
      roadIdx[n] = i;
      roadCurve[n] = co;
      roadProjX[n] = p0.x; roadProjY[n] = p0.y; roadProjW[n] = p0.w;
      n++;
    }

    for (var d = n - 1; d >= 0; d--) {
      var seg = segments[roadIdx[d]];
      var dz = seg.z - camZ;
      var curveOffsetM = roadCurve[d];
      var p = P3;
      p.x = roadProjX[d]; p.y = roadProjY[d]; p.w = roadProjW[d];

      var nextDz = dz - phys.SEGMENT_LENGTH;
      if (nextDz <= 0.1) continue;

      var nextCurveOffset = curveOffsetM - seg.curve * phys.LANE_W;
      var pNext = projTo(P1, 0, 0, seg.z - phys.SEGMENT_LENGTH, nextCurveOffset);
      if (!pNext) continue;

      var y1 = Math.floor(p.y);
      var y2 = Math.floor(pNext.y);
      if (y2 <= y1) continue;

      var halfW1 = Math.floor(p.w);
      var halfW2 = Math.floor(pNext.w);
      var cx1 = Math.floor(p.x);
      var cx2 = Math.floor(pNext.x);

      var segIdx = seg.index || 0;
      var isAlt = (segIdx % 3) === 0;

      var grassColor = isAlt ? '#2d8a2d' : '#257a25';
      var roadColor = isAlt ? '#3a3a3a' : '#353535';
      var curbColor = isAlt ? '#cc2222' : '#eeeeee';
      var lineColor = '#eeeeee';

      ctx.fillStyle = grassColor;
      ctx.fillRect(0, y1, W, y2 - y1 + 1);

      ctx.fillStyle = roadColor;
      ctx.beginPath();
      ctx.moveTo(cx1 - halfW1, y1);
      ctx.lineTo(cx1 + halfW1, y1);
      ctx.lineTo(cx2 + halfW2, y2);
      ctx.lineTo(cx2 - halfW2, y2);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = curbColor;
      var curbW1 = Math.max(1, Math.floor(halfW1 * 0.04));
      var curbW2 = Math.max(1, Math.floor(halfW2 * 0.04));
      ctx.beginPath();
      ctx.moveTo(cx1 - halfW1, y1);
      ctx.lineTo(cx1 - halfW1 + curbW1, y1);
      ctx.lineTo(cx2 - halfW2 + curbW2, y2);
      ctx.lineTo(cx2 - halfW2, y2);
      ctx.closePath();
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(cx1 + halfW1 - curbW1, y1);
      ctx.lineTo(cx1 + halfW1, y1);
      ctx.lineTo(cx2 + halfW2, y2);
      ctx.lineTo(cx2 + halfW2 - curbW2, y2);
      ctx.closePath();
      ctx.fill();

      if (isAlt && laneCount > 1) {
        ctx.fillStyle = lineColor;
        for (var lane = 1; lane < laneCount; lane++) {
          var laneX = -((laneCount - 1) / 2) + lane;
          var pL1 = projTo(P0, laneX, 0, seg.z, curveOffsetM);
          if (!pL1) continue;
          var l1x = Math.floor(pL1.x), l1y = Math.floor(pL1.y);
          var lw1 = Math.max(1, Math.floor(pL1.w * 0.015));
          var pL2 = projTo(P2, laneX, 0, seg.z - phys.SEGMENT_LENGTH, nextCurveOffset);
          if (!pL2) continue;
          var lw2 = Math.max(1, Math.floor(pL2.w * 0.015));
          ctx.beginPath();
          ctx.moveTo(l1x - lw1, l1y);
          ctx.lineTo(l1x + lw1, l1y);
          ctx.lineTo(Math.floor(pL2.x) + lw2, Math.floor(pL2.y));
          ctx.lineTo(Math.floor(pL2.x) - lw2, Math.floor(pL2.y));
          ctx.closePath();
          ctx.fill();
        }
      }

      drawnCount++;
    }

    roadDrawnCount = drawnCount;
    var now = performance.now();
    if (now - lastRoadDrawnUpdate >= 1000) {
      DD.State.roadDrawn = drawnCount;
      lastRoadDrawnUpdate = now;
    }
  }

  function drawFog(ctx) {
    var mood = getMood();
    var region = getRegion();
    var fogColor = regionFogColor[region] || regionFogColor.city;
    var alpha = mood === 'rain' ? 0.4 : mood === 'night' ? 0.3 : mood === 'dusk' ? 0.15 : 0.1;
    var key = 'fog_' + region + '_' + mood;
    var grad = gradCache[key];
    if (!grad) {
      grad = ctx.createLinearGradient(0, HORIZON, 0, HORIZON + 100);
      grad.addColorStop(0, 'rgba(' + fogColor.r + ',' + fogColor.g + ',' + fogColor.b + ',' + alpha + ')');
      grad.addColorStop(1, 'rgba(' + fogColor.r + ',' + fogColor.g + ',' + fogColor.b + ',0)');
      gradCache[key] = grad;
    }
    ctx.fillStyle = grad;
    ctx.fillRect(0, HORIZON, W, 100);
  }

  // 스프라이트 기록은 풀에서 재사용하고, 곡선 오프셋은 z 문자열 키 사전 대신 세그먼트 번호 배열로 찾는다
  var sprPool = [];
  var sprList = [];
  var segCurve = [];
  function sprByDzDesc(a, b) { return b.dz - a.dz; }

  function pushSprite(n, type, data, z, dz, xLane, segI) {
    var r = sprPool[n];
    if (!r) { r = sprPool[n] = { type: '', data: null, z: 0, dz: 0, xLane: 0, seg: -1 }; }
    r.type = type; r.data = data; r.z = z; r.dz = dz; r.xLane = xLane; r.seg = segI;
    sprList[n] = r;
  }

  function drawSprites(ctx, segments, trafficCars, phase) {
    var phys = getPhysics();
    var camZ = DD.State.playerZ - phys.CAM_BACK;
    var playerZ = DD.State.playerZ;
    var maxDz = phys.MAX_Z * phys.SEGMENT_LENGTH;
    var count = 0;

    for (var t = 0; t < trafficCars.length && count < MAX_TRAFFIC; t++) {
      var car = trafficCars[t];
      if (!car.active) continue;
      var carDz = car.z - camZ;
      if (carDz <= 0.1 || carDz > maxDz) continue;
      if (car.z - playerZ < -1) continue;
      pushSprite(count, 'traffic', car, car.z, carDz, car.x, -1);
      count++;
    }

    var drawItems = (phase === 'playing');

    if (drawItems) {
      for (var i = 0; i < segments.length && count < MAX_SPRITES; i++) {
        var seg = segments[i];
        var dz = seg.z - camZ;
        if (dz <= 0.1 || dz > maxDz) continue;

        var items = seg.items;
        if (!items) continue;
        for (var it = 0; it < items.length && count < MAX_SPRITES; it++) {
          var item = items[it];
          if (!item.active || item.collected) continue;
          pushSprite(count, 'item', item, seg.z, dz, item.x_lane, i);
          count++;
        }
      }
    }

    for (var i2 = 0; i2 < segments.length && count < MAX_SPRITES; i2++) {
      var seg2 = segments[i2];
      var dz2 = seg2.z - camZ;
      if (dz2 <= 0.1 || dz2 > maxDz) continue;

      var props = seg2.props;
      if (!props) continue;
      for (var p = 0; p < props.length && count < MAX_SPRITES; p++) {
        var prop = props[p];
        if (!prop.active) continue;
        pushSprite(count, 'prop', prop, seg2.z, dz2, prop.x_lane, i2);
        count++;
      }
    }

    sprList.length = count;
    sprList.sort(sprByDzDesc);

    var dxAccum = 0;
    for (var c = 0; c < segments.length; c++) {
      var s2 = segments[c];
      var dz3 = s2.z - camZ;
      if (dz3 <= 0.1) { segCurve[c] = 0; continue; }
      dxAccum += s2.curve;
      segCurve[c] = dxAccum * phys.LANE_W;
    }
    var z0 = segments.length ? segments[0].z : 0;
    var segLen = phys.SEGMENT_LENGTH;

    for (var sp = 0; sp < count; sp++) {
      var spr = sprList[sp];
      var curveOff = 0;
      if (spr.seg >= 0) {
        curveOff = segCurve[spr.seg] || 0;
      } else if (segments.length) {
        // 원래 코드는 z 가 세그먼트 z 와 정확히 같을 때만 곡선 오프셋을 썼다 (그대로 유지)
        var k = Math.round((spr.z - z0) / segLen);
        if (k >= 0 && k < segments.length && segments[k].z === spr.z && segments[k].z - camZ > 0.1) curveOff = segCurve[k] || 0;
      }
      var pp = projTo(P0, spr.xLane, 0, spr.z, curveOff);
      if (!pp) continue;

      var scale = pp.scale;
      var sx = Math.floor(pp.x);
      var sy = Math.floor(pp.y);

      collectLight(spr, sx, sy, scale);
      if (spr.type === 'prop') {
        drawProp(ctx, spr.data, sx, sy, scale);
      } else if (spr.type === 'item') {
        drawItem(ctx, spr.data, sx, sy, scale);
      } else if (spr.type === 'traffic') {
        drawTraffic(ctx, spr.data, sx, sy, scale);
      }
    }
    for (var q = 0; q < count; q++) { sprList[q].data = null; }
  }

  function drawProp(ctx, prop, sx, sy, scale) {
    var type = prop.type;
    var shortName = getShortName(type, 'prop_');
    var baseH = propBaseH[shortName] || 3;
    var baseW = propBaseW[shortName] || 2;
    var h = Math.max(1, Math.floor(baseH * scale * 240));
    var w = Math.max(1, Math.floor(baseW * scale * 240));

    if (h > PROP_MAX_H) {
      h = Math.floor(PROP_MAX_H);
      w = Math.max(1, Math.floor(w * (PROP_MAX_H / (baseH * scale * 240))));
    }
    if (w > PROP_MAX_W) {
      w = Math.floor(PROP_MAX_W);
      h = Math.max(1, Math.floor(h * (PROP_MAX_W / (baseW * scale * 240))));
    }

    var key = resolveSpriteKey(type, propSpriteMap, 'prop_');
    var img = null;
    if (key && DD.Assets && DD.Assets.get) {
      img = DD.Assets.get(key);
    }
    if (img && img.width > 0) {
      w = Math.max(1, Math.floor(h * (img.width / img.height)));
      if (w > PROP_MAX_W) {
        h = Math.max(1, Math.floor(h * (PROP_MAX_W / w)));
        w = Math.floor(PROP_MAX_W);
      }
      var dx = sx - Math.floor(w / 2);
      var dy = sy - h;
      if (dx + w < 0 || dx > W || dy + h < 0 || dy > H) return;
      ctx.drawImage(img, dx, dy, w, h);
    } else {
      var dx2 = sx - Math.floor(w / 2);
      var dy2 = sy - h;
      if (dx2 + w < 0 || dx2 > W || dy2 + h < 0 || dy2 > H) return;
      ctx.fillStyle = shortName === 'cone' ? '#ff6600' : shortName === 'barrier' ? '#ffcc00' : '#4a7a4a';
      ctx.fillRect(dx2, dy2, w, h);
    }

    if (shortName === 'sign') {
      drawSignText(ctx, sx, sy, w, h);
    }
  }

  function drawSignText(ctx, sx, sy, w, h) {
    if (w < 40) return;
    var region = getRegion();
    var distance = DD.State.distance || 0;
    var km = Math.floor(distance / 1000);
    var line1, line2;
    if (region === 'city') {
      line1 = '서울';
      line2 = (12 + km) + 'km';
    } else if (region === 'coast') {
      line1 = '부산';
      line2 = (34 + km) + 'km';
    } else {
      line1 = '대관령';
      line2 = (8 + km) + 'km';
    }

    var boardW = Math.floor(w * 0.8);
    var boardH = Math.floor(h * 0.55);
    var boardX = sx - Math.floor(boardW / 2);
    var boardY = sy - h;
    if (boardW < 2 || boardH < 2) return;

    // 글자는 표지판마다 한 번만 큰 캔버스에 그려 두고 늘려 붙인다 (매 프레임 fillText·글꼴 해석·clip 제거)
    var tc = signTextCanvas(line1, line2);
    var prevSmoothing = ctx.imageSmoothingEnabled;
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(tc, boardX, boardY, boardW, boardH);
    ctx.imageSmoothingEnabled = prevSmoothing;
  }

  var signCache = {};
  var signCacheN = 0;
  var SIGN_TW = 160, SIGN_TH = 88;   // 표지판 판(가로 0.8w × 세로 0.55h) 비율에 가까운 고정 크기

  function signTextCanvas(line1, line2) {
    var key = line1 + '|' + line2;
    var c = signCache[key];
    if (c) return c;
    if (signCacheN > 12) { signCache = {}; signCacheN = 0; }
    c = makeCanvas(SIGN_TW, SIGN_TH);
    var x = c.getContext('2d');
    var maxChars = Math.max(line1.length, line2.length);
    var fontSize = Math.min(Math.floor(SIGN_TH * 0.32), Math.floor(SIGN_TW / (maxChars * 0.62)));
    fontSize = Math.max(4, Math.min(64, fontSize));
    x.font = 'bold ' + fontSize + 'px "Apple SD Gothic Neo","Noto Sans KR","Malgun Gothic",sans-serif';
    x.fillStyle = '#ffffff';
    x.textAlign = 'center';
    x.textBaseline = 'middle';
    var lineSpacing = Math.floor(fontSize * 1.2);
    var cy = Math.floor(SIGN_TH / 2);
    x.fillText(line1, SIGN_TW / 2, cy - Math.floor(lineSpacing / 2));
    x.fillText(line2, SIGN_TW / 2, cy + Math.floor(lineSpacing / 2));
    signCache[key] = c;
    signCacheN++;
    return c;
  }

  function drawItem(ctx, item, sx, sy, scale) {
    var type = item.type;
    var shortName = getShortName(type, 'item_');
    var baseH = itemBaseH[shortName] || 0.8;
    var baseW = itemBaseW[shortName] || 0.8;
    var h = Math.max(1, Math.floor(baseH * scale * 240));
    var w = Math.max(1, Math.floor(baseW * scale * 240));

    if (h > ITEM_MAX_H) {
      h = Math.floor(ITEM_MAX_H);
      w = Math.max(1, Math.floor(w * (ITEM_MAX_H / (baseH * scale * 240))));
    }

    var key = resolveSpriteKey(type, itemSpriteMap, 'item_');
    var img = null;
    if (key && DD.Assets && DD.Assets.get) {
      img = DD.Assets.get(key);
    }
    if (img && img.width > 0) {
      w = Math.max(1, Math.floor(h * (img.width / img.height)));
      if (w > ITEM_MAX_H) {
        h = Math.max(1, Math.floor(h * (ITEM_MAX_H / w)));
        w = Math.floor(ITEM_MAX_H);
      }
      var dx = sx - Math.floor(w / 2);
      var dy = sy - h;
      if (dx + w < 0 || dx > W || dy + h < 0 || dy > H) return;
      ctx.drawImage(img, dx, dy, w, h);
    } else {
      var dx2 = sx - Math.floor(w / 2);
      var dy2 = sy - h;
      if (dx2 + w < 0 || dx2 > W || dy2 + h < 0 || dy2 > H) return;
      var color = shortName === 'coin' ? '#ffcc00' : shortName === 'nitro' ? '#00ccff' : '#cccccc';
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(sx, sy - Math.floor(h / 2), Math.floor(w / 2), 0, Math.PI * 2);
      ctx.fill();
    }
  }

  function drawTraffic(ctx, car, sx, sy, scale) {
    var type = car.type || 'sedan';
    var shortName = getShortName(type, 'traffic_');
    var baseH = trafficBaseH[shortName] || 1.5;
    var baseW = trafficBaseW[shortName] || 1.8;
    var h = Math.max(1, Math.floor(baseH * scale * 240));
    var w = Math.max(1, Math.floor(baseW * scale * 240));

    if (w > TRAFFIC_MAX_W) {
      h = Math.max(1, Math.floor(h * (TRAFFIC_MAX_W / w)));
      w = Math.floor(TRAFFIC_MAX_W);
    }

    var key = resolveSpriteKey(type, trafficSpriteMap, 'traffic_');
    var img = null;
    if (key && DD.Assets && DD.Assets.get) {
      img = DD.Assets.get(key);
    }
    if (img && img.width > 0) {
      w = Math.max(1, Math.floor(h * (img.width / img.height)));
      if (w > TRAFFIC_MAX_W) {
        h = Math.max(1, Math.floor(h * (TRAFFIC_MAX_W / w)));
        w = Math.floor(TRAFFIC_MAX_W);
      }
      var dx = sx - Math.floor(w / 2);
      var dy = sy - h;
      if (dx + w < 0 || dx > W || dy + h < 0 || dy > H) return;
      ctx.drawImage(img, dx, dy, w, h);
    } else {
      var dx2 = sx - Math.floor(w / 2);
      var dy2 = sy - h;
      if (dx2 + w < 0 || dx2 > W || dy2 + h < 0 || dy2 > H) return;
      var colors = {
        sedan: '#6688aa', taxi: '#ffcc00', van: '#aaaaaa',
        truck: '#886644', bus: '#4488cc', suv: '#556677',
        mini: '#cc8866', police: '#2244aa'
      };
      ctx.fillStyle = colors[shortName] || '#6688aa';
      ctx.fillRect(dx2, dy2, w, h);
      ctx.fillStyle = '#222222';
      ctx.fillRect(dx2 + 2, dy2 + Math.floor(h * 0.2), Math.floor(w * 0.3), Math.floor(h * 0.3));
      ctx.fillRect(dx2 + Math.floor(w * 0.7) - 2, dy2 + Math.floor(h * 0.2), Math.floor(w * 0.3), Math.floor(h * 0.3));
    }
  }

  function drawHeadlightBeam(ctx) {
    var mood = getMood();
    if (mood !== 'night') return;
    ctx.fillStyle = 'rgba(255,255,180,0.12)';
    ctx.beginPath();
    ctx.moveTo(PLAYER_SCREEN_X - 15, PLAYER_SCREEN_Y - 5);
    ctx.lineTo(PLAYER_SCREEN_X - 50, HORIZON + 20);
    ctx.lineTo(PLAYER_SCREEN_X + 50, HORIZON + 20);
    ctx.lineTo(PLAYER_SCREEN_X + 15, PLAYER_SCREEN_Y - 5);
    ctx.closePath();
    ctx.fill();
  }

  function drawPlayer(ctx) {
    var playerX = DD.State.playerX || 0;
    var speed = DD.State.speed || 0;
    var maxSpeed = DD.State.maxSpeed || 200;
    var nitroActive = DD.State.nitroActive || false;
    var invincible = DD.State.invincible || 0;

    var steerAngle = 0;
    if (DD.Input && DD.Input.getState) {
      var input = DD.Input.getState();
      if (input.left) steerAngle = -0.15;
      if (input.right) steerAngle = 0.15;
    }

    var carId = DD.State.carId || 'car_01';
    var spriteKey = carSpriteMap[carId] || 'car_p1';
    var img = null;
    if (DD.Assets && DD.Assets.get) {
      img = DD.Assets.get(spriteKey);
    }

    var px = PLAYER_SCREEN_X;
    var py = PLAYER_SCREEN_Y;
    var pw = Math.floor(W * 0.17);
    var ph = Math.floor(pw * (PLAYER_SPRITE_H / PLAYER_SPRITE_W));
    // 속도에 따른 미세한 노면 진동
    var bounce = Math.sin(animT * 38) * clamp(speed / 250, 0, 1) * 0.8;
    var braking = false;
    if (DD.Input && DD.Input.getState) { var ist = DD.Input.getState(); braking = !!ist.down; }

    drawPlayerShadow(ctx, px, py, pw);
    drawNitroFlame(ctx, px, py, pw);

    ctx.save();
    ctx.translate(px, py + bounce);
    ctx.rotate(steerAngle);

    if (invincible > 0 && Math.floor(invincible * 10) % 2 === 0) {
      ctx.globalAlpha = 0.5;
    } else {
      ctx.globalAlpha = 1;
    }

    if (img && img.width > 0) {
      var srcH = Math.floor(img.height * 0.94);
      ctx.drawImage(img, 0, 0, img.width, srcH, -Math.floor(pw / 2), -ph, pw, ph);
    } else {
      ctx.fillStyle = '#cc3333';
      ctx.fillRect(-Math.floor(pw / 2), -ph, pw, ph);
      ctx.fillStyle = '#222222';
      ctx.fillRect(-Math.floor(pw / 2) + 3, -ph + 5, Math.floor(pw * 0.3), Math.floor(ph * 0.35));
      ctx.fillRect(Math.floor(pw / 2) - Math.floor(pw * 0.3) - 3, -ph + 5, Math.floor(pw * 0.3), Math.floor(ph * 0.35));
    }

    ctx.restore();
    ctx.globalAlpha = 1;
    drawPlayerLights(ctx, px, py + bounce, pw, ph, braking);
  }

  function drawPassEffect(ctx) {
    if (passFlash <= 0) return;
    var alpha = passFlash * 0.8;
    var side = passFlashSide;
    var px = PLAYER_SCREEN_X;
    var py = PLAYER_SCREEN_Y;
    var pw = Math.floor(W * 0.17);
    var ph = Math.floor(pw * (PLAYER_SPRITE_H / PLAYER_SPRITE_W));

    ctx.strokeStyle = 'rgba(255,255,255,' + alpha.toFixed(2) + ')';
    ctx.lineWidth = 2;
    var startX = side > 0 ? px + Math.floor(pw / 2) + 4 : px - Math.floor(pw / 2) - 4;
    for (var i = 0; i < 3; i++) {
      var ly = py - ph + i * 12;
      var len = 15 + i * 5;
      ctx.beginPath();
      ctx.moveTo(startX, ly);
      ctx.lineTo(startX + side * len, ly);
      ctx.stroke();
    }

    if (fxLevel < 2 || reduceMotion) return;
    var edgeAlpha = passFlash * 0.5;
    ctx.strokeStyle = 'rgba(255,255,255,' + edgeAlpha.toFixed(2) + ')';
    ctx.lineWidth = 1;
    for (var e = 0; e < 5; e++) {
      var ey = 40 + e * 40;
      var elen = 20 + Math.random() * 20;
      ctx.beginPath();
      ctx.moveTo(0, ey);
      ctx.lineTo(elen, ey);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(W, ey + 10);
      ctx.lineTo(W - elen, ey + 10);
      ctx.stroke();
    }
  }

  function drawNitroSpeedLines(ctx) {
    var nitroActive = DD.State.nitroActive || false;
    if (!nitroActive) return;
    var speed = DD.State.speed || 0;
    var maxSpeed = DD.State.maxSpeed || 200;
    var ratio = clamp(speed / maxSpeed, 0, 1);
    var alpha = 0.3 + ratio * 0.4;
    ctx.strokeStyle = 'rgba(255,255,255,' + alpha.toFixed(2) + ')';
    ctx.lineWidth = 1;
    for (var i = 0; i < 8; i++) {
      var y = Math.floor(Math.random() * H);
      var len = 30 + Math.floor(Math.random() * 40);
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(len, y);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(W, y + 5);
      ctx.lineTo(W - len, y + 5);
      ctx.stroke();
    }
  }

  function drawWeather(ctx) {
    var mood = getMood();

    if (mood === 'rain') {
      ctx.fillStyle = 'rgba(100,120,140,0.15)';
      ctx.fillRect(0, 0, W, H);
      if (!rainInit) initRain();
      ctx.strokeStyle = 'rgba(180,200,220,0.4)';
      ctx.lineWidth = 1;
      // 빗줄기는 경로 하나로 모아 한 번에 그린다 (낮은 품질이면 절반만)
      var nDrops = fxLevel >= 2 ? rainDrops.length : (rainDrops.length >> 1);
      ctx.beginPath();
      for (var i = 0; i < nDrops; i++) {
        var drop = rainDrops[i];
        ctx.moveTo(drop.x, drop.y);
        ctx.lineTo(drop.x - 2, drop.y + drop.len);
      }
      ctx.stroke();
    }
  }

  function updateRain(dt) {
    if (!rainInit) return;
    var mood = getMood();
    if (mood !== 'rain') return;
    for (var i = 0; i < rainDrops.length; i++) {
      var drop = rainDrops[i];
      drop.y += drop.speed * dt;
      drop.x -= 10 * dt;
      if (drop.y > H) {
        drop.y = -drop.len;
        drop.x = Math.floor(Math.random() * W);
      }
      if (drop.x < 0) drop.x = W;
    }
  }

  function updateBgOffset(dt) {
    var speed = DD.State.speed || 0;
    var maxSpeed = DD.State.maxSpeed || 200;
    var speedRatio = speed / maxSpeed;
    var curve = 0;
    var segments = getSegments();
    if (segments.length > 0) {
      var phys = getPhysics();
      var camZ = DD.State.playerZ - phys.CAM_BACK;
      var nearest = null;
      for (var i = 0; i < segments.length; i++) {
        var dz = segments[i].z - camZ;
        if (dz > 0.1 && (!nearest || dz < nearest.dz)) {
          nearest = { dz: dz, curve: segments[i].curve };
        }
      }
      if (nearest) curve = nearest.curve;
    }
    var steer = 0;
    if (DD.Input && DD.Input.getState) {
      var input = DD.Input.getState();
      if (input.left) steer = -1;
      if (input.right) steer = 1;
    }
    bgOffset += (speedRatio * 2 + curve * 0.5 + steer * 1.5) * dt * 30;
    if (bgOffset > 1e7 || bgOffset < -1e7) bgOffset = 0;
  }

  function drawOverlay(ctx, phase) {
    if (phase === 'result' || phase === 'paused') {
      // (예전엔 단색 사각형에 blur 필터를 걸었는데 보이는 차이 없이 비싸기만 해서 뺐다)
      ctx.fillStyle = 'rgba(0,0,0,0.55)';
      ctx.fillRect(0, 0, W, H);
    }
  }

  // ===================== 조명·니트로 효과 (2026-11 그래픽 개선) =====================
  // 참고: jakesgordon/javascript-racer (MIT) 의 렌더 구조, MDN/web.dev 캔버스 최적화 문서,
  // 어둠 마스크(destination-out) + 미리 그린 빛 스프라이트('lighter') 기법. 코드는 이 게임에 맞게 새로 작성.
  var LS = 0.5;                          // 조명 층은 절반 해상도로 그리고 늘려서 가장자리를 부드럽게
  var lightCv = null, lctx = null;
  var LS_LO = 0.25, lightCvLo = null, lctxLo = null;   // 가벼운 품질용 1/4 해상도 조명층
  var nightLights = [];                  // 매 프레임 drawSprites 에서 채운다
  var G_MASK = null, G_RED = null, G_LAMP = null, G_WHITE = null, G_SHADOW = null;
  var vignetteCv = null, flameFrames = [];
  var BEAM_Z = [1.2, 4, 8, 14, 22, 32, 44, 58];
  var nitroK = 0, fovScale = 1, fovVel = 0, nitroLines = [];
  var shakeT = 0, shakeAmp = 0, lastFrameT = 0, animT = 0;
  var skyGradCache = {};

  function makeCanvas(w, h) {
    var c = document.createElement('canvas');
    c.width = w; c.height = h;
    return c;
  }

  function makeGlow(size, r, g, b, mid) {
    var c = makeCanvas(size, size);
    var x = c.getContext('2d');
    var hh = size / 2;
    var gr = x.createRadialGradient(hh, hh, 0, hh, hh, hh);
    gr.addColorStop(0, 'rgba(' + r + ',' + g + ',' + b + ',1)');
    gr.addColorStop(0.35, 'rgba(' + r + ',' + g + ',' + b + ',' + (mid || 0.45) + ')');
    gr.addColorStop(1, 'rgba(' + r + ',' + g + ',' + b + ',0)');
    x.fillStyle = gr;
    x.fillRect(0, 0, size, size);
    return c;
  }

  function initFx() {
    if (lightCv) return;
    lightCv = makeCanvas(Math.round(W * LS), Math.round(H * LS));
    lctx = lightCv.getContext('2d');
    lightCvLo = makeCanvas(Math.round(W * LS_LO), Math.round(H * LS_LO));
    lctxLo = lightCvLo.getContext('2d');
    G_MASK = makeGlow(64, 0, 0, 0, 0.75);
    G_RED = makeGlow(32, 255, 45, 30, 0.5);
    G_LAMP = makeGlow(64, 255, 200, 120, 0.4);
    G_WHITE = makeGlow(64, 255, 250, 225, 0.35);
    G_SHADOW = makeGlow(64, 0, 0, 0, 0.55);
    // 니트로 비네트 (가장자리 푸른 어둠)
    vignetteCv = makeCanvas(W, H);
    var v = vignetteCv.getContext('2d');
    var vg = v.createRadialGradient(W / 2, H * 0.58, H * 0.28, W / 2, H * 0.58, W * 0.62);
    vg.addColorStop(0, 'rgba(0,40,120,0)');
    vg.addColorStop(0.62, 'rgba(0,70,200,0.16)');
    vg.addColorStop(1, 'rgba(0,12,60,0.72)');
    v.fillStyle = vg;
    v.fillRect(0, 0, W, H);
    // 파란 니트로 불꽃 3프레임
    for (var f = 0; f < 3; f++) {
      var c = makeCanvas(16, 44);
      var x = c.getContext('2d');
      x.translate(8, 3);
      x.scale(1, 3.3 + f * 0.45);
      var fg = x.createRadialGradient(0, 0, 0, 0, 0, 8);
      fg.addColorStop(0, '#ffffff');
      fg.addColorStop(0.28, 'rgba(140,225,255,0.95)');
      fg.addColorStop(0.65, 'rgba(50,100,255,0.55)');
      fg.addColorStop(1, 'rgba(30,0,140,0)');
      x.fillStyle = fg;
      x.fillRect(-8, 0, 16, 13);
      flameFrames.push(c);
    }
    for (var i = 0; i < 40; i++) {
      nitroLines.push({ a: Math.random() * Math.PI * 2, r: Math.random(), l: 0.07 + Math.random() * 0.12 });
    }
    if (DD.Bus && DD.Bus.on) {
      DD.Bus.on('nitro:start', function () { addShake(2.2, 0.35); fovVel -= 0.9; });
      DD.Bus.on('crash', function (p) { addShake(p && p.type === 'major' ? 4 : 2, p && p.type === 'major' ? 0.45 : 0.25); });
    }
  }

  function addShake(amp, dur) {
    shakeAmp = Math.max(shakeAmp, amp);
    shakeT = Math.max(shakeT, dur);
  }

  function isNightLike() {
    var m = getMood();
    return m === 'night';
  }

  function nightAmbient() {
    var m = getMood();
    if (m === 'night') return 0.82;
    return 0;
  }

  // 프레임마다 호출: 니트로 강도·시야(FOV) 스프링·흔들림·속도선 갱신
  function updateFx(dt) {
    animT += dt;
    var on = DD.State.nitroActive ? 1 : 0;
    nitroK += (on - nitroK) * Math.min(1, dt * (on ? 6 : 2.2));
    var target = 1 - 0.14 * on;                 // 니트로: 시야가 넓어져 세상이 밀려 나간다
    fovVel += ((target - fovScale) * 120 - fovVel * 14) * dt;
    fovScale += fovVel * dt;
    if (fovScale < 0.75) fovScale = 0.75;
    if (fovScale > 1.1) fovScale = 1.1;
    DD.State.fovScale = fovScale;
    for (var i = 0; i < nitroLines.length; i++) {
      var L = nitroLines[i];
      L.r += (0.4 + L.r) * dt * 2.6;
      if (L.r > 1.15) { L.r = 0.42 + Math.random() * 0.18; L.a = Math.random() * Math.PI * 2; }
    }
    if (shakeT > 0) { shakeT -= dt; if (shakeT <= 0) { shakeT = 0; shakeAmp = 0; } }
  }

  var shakeOut = { x: 0, y: 0 };
  function shakeOffset() {
    if (reduceMotion) return null;
    var amp = shakeAmp * (shakeT > 0 ? Math.min(1, shakeT * 4) : 0);
    if (nitroK > 0.5) amp = Math.max(amp, 0.6 * nitroK);   // 니트로 중 미세한 진동
    if (amp <= 0) return null;
    shakeOut.x = (Math.random() * 2 - 1) * amp;
    shakeOut.y = (Math.random() * 2 - 1) * amp * 0.7;
    return shakeOut;
  }

  // drawSprites 에서 부른다: 밤이면 차량 미등·가로등 빛을 모아 둔다
  function collectLight(spr, sx, sy, scale) {
    if (!isNightLike() && getMood() !== 'rain') return;
    if (spr.type === 'traffic') {
      var key = spr.data.type || 'sedan';
      var short = getShortName(key, 'traffic_');
      var bh = trafficBaseH[short] || 1.5, bw = trafficBaseW[short] || 1.8;
      var h = Math.max(1, bh * scale * 240), w = Math.max(1, bw * scale * 240);
      if (w > TRAFFIC_MAX_W) { h = h * (TRAFFIC_MAX_W / w); w = TRAFFIC_MAX_W; }
      var img = DD.Assets && DD.Assets.get ? DD.Assets.get(resolveSpriteKey(key, trafficSpriteMap, 'traffic_')) : null;
      if (img && img.width > 0) { w = h * (img.width / img.height); if (w > TRAFFIC_MAX_W) { h = h * (TRAFFIC_MAX_W / w); w = TRAFFIC_MAX_W; } }
      if (w < 3) return;
      var ty = sy - h * 0.38, r = Math.max(1.2, w * 0.1);
      var t1 = lightRec(); t1.k = 'tail'; t1.x = sx - w * 0.33; t1.y = ty; t1.r = r;
      var t2 = lightRec(); t2.k = 'tail'; t2.x = sx + w * 0.33; t2.y = ty; t2.r = r;
    } else if (spr.type === 'prop' && getShortName(spr.data.type, 'prop_') === 'lamp') {
      var lh = Math.min(PROP_MAX_H, 7 * scale * 240);
      if (lh < 6) return;
      var side = spr.xLane < 0 ? 1 : -1;        // 길 쪽으로 뻗은 팔 끝
      var headX = sx + side * lh * 0.2, headY = sy - lh * 0.93;
      var pool = projTo(P1, spr.xLane + side * 1.6, 0, spr.z, 0);
      var pz1 = projTo(P2, spr.xLane, 0, spr.z - 3, 0), pz2 = projTo(P3, spr.xLane, 0, spr.z + 3, 0);
      var pw = pool ? Math.max(8, pool.scale * 240 * 6) : 0;
      var ph = (pz1 && pz2) ? Math.max(3, pz1.y - pz2.y) : pw * 0.25;
      var L = lightRec();
      L.k = 'lamp'; L.hx = headX; L.hy = headY; L.hs = Math.max(6, lh * 0.18);
      L.px = pool ? pool.x : headX; L.py = pool ? pool.y : sy; L.pw = pw; L.ph = ph;
    }
  }

  var lightPool = [];
  var nightLightN = 0;
  function lightRec() {
    var r = lightPool[nightLightN];
    if (!r) { r = lightPool[nightLightN] = { k: '', x: 0, y: 0, r: 0, hx: 0, hy: 0, hs: 0, px: 0, py: 0, pw: 0, ph: 0 }; }
    nightLights[nightLightN] = r;
    nightLightN++;
    return r;
  }

  function beamPath(c, s) {
    var px = DD.State.playerX || 0, z0 = DD.State.playerZ || 0, i, p, hw, first = true;
    c.beginPath();
    for (i = 0; i < BEAM_Z.length; i++) {
      hw = 0.28 + BEAM_Z[i] * 0.028;
      p = projTo(P1, px - hw, 0, z0 + BEAM_Z[i], 0);
      if (!p) continue;
      if (first) { c.moveTo(p.x * s, p.y * s); first = false; } else c.lineTo(p.x * s, p.y * s);
    }
    for (i = BEAM_Z.length - 1; i >= 0; i--) {
      hw = 0.28 + BEAM_Z[i] * 0.028;
      p = projTo(P1, px + hw, 0, z0 + BEAM_Z[i], 0);
      if (p) c.lineTo(p.x * s, p.y * s);
    }
    c.closePath();
  }

  // 밤: 어둠 층에 전조등 빛줄기·차 앞 빛웅덩이·가로등 빛을 오려 내고, 그 위에 빛 번짐을 더한다
  function drawNightLighting(ctx, phase) {
    var ambient = nightAmbient();
    if (ambient <= 0) return;
    if (fxLevel <= 0) {
      // 최소 품질: 별도 조명층 없이 푸른 어둠을 한 번 덮고 미등만 더한다
      ctx.fillStyle = 'rgba(4,6,24,0.55)';
      ctx.fillRect(0, 0, W, H);
      if (phase === 'playing') {
        // 전조등 빛줄기는 단색 다각형 하나로 (오려 내기 없이)
        ctx.fillStyle = 'rgba(255,250,215,0.10)';
        beamPath(ctx, 1);
        ctx.fill();
      }
      ctx.globalCompositeOperation = 'lighter';
      ctx.imageSmoothingEnabled = true;
      drawLightGlows(ctx, true);
      ctx.globalCompositeOperation = 'source-over';
      ctx.imageSmoothingEnabled = false;
      return;
    }
    var lowRes = fxLevel === 1;
    var cv = lowRes ? lightCvLo : lightCv;
    var c2 = lowRes ? lctxLo : lctx;
    var ls = lowRes ? LS_LO : LS;
    var lw = cv.width, lh = cv.height, i, L;
    c2.globalCompositeOperation = 'source-over';
    c2.clearRect(0, 0, lw, lh);
    // 하늘은 조금 덜 어둡게 (별·달·도시 불빛이 보이도록). 그라디언트는 해상도별로 한 번만 만든다
    var dkey = 'dark_' + lh + '_' + ambient;
    var dg = gradCache[dkey];
    if (!dg) {
      dg = c2.createLinearGradient(0, 0, 0, lh);
      dg.addColorStop(0, 'rgba(4,6,22,' + (ambient * 0.45).toFixed(2) + ')');
      dg.addColorStop(HORIZON / H, 'rgba(3,5,18,' + (ambient * 0.8).toFixed(2) + ')');
      dg.addColorStop(1, 'rgba(2,3,12,' + ambient.toFixed(2) + ')');
      gradCache[dkey] = dg;
    }
    c2.fillStyle = dg;
    c2.fillRect(0, 0, lw, lh);
    c2.globalCompositeOperation = 'destination-out';
    if (phase === 'playing') {
      var bkey = 'beam_' + lh;
      var bg = gradCache[bkey];
      if (!bg) {
        bg = c2.createLinearGradient(0, PLAYER_SCREEN_Y * ls, 0, (HORIZON + 4) * ls);
        bg.addColorStop(0, 'rgba(0,0,0,0.97)');
        bg.addColorStop(0.55, 'rgba(0,0,0,0.75)');
        bg.addColorStop(1, 'rgba(0,0,0,0)');
        gradCache[bkey] = bg;
      }
      c2.fillStyle = bg;
      beamPath(c2, ls);
      c2.fill();
      c2.drawImage(G_MASK, (PLAYER_SCREEN_X - 80) * ls, (PLAYER_SCREEN_Y - 70) * ls, 160 * ls, 60 * ls);
    }
    for (i = 0; i < nightLightN; i++) {
      L = nightLights[i];
      if (L.k === 'lamp') {
        if (L.pw > 0) c2.drawImage(G_MASK, (L.px - L.pw / 2) * ls, (L.py - L.ph / 2) * ls, L.pw * ls, L.ph * ls);
        c2.drawImage(G_MASK, (L.hx - L.hs) * ls, (L.hy - L.hs) * ls, L.hs * 2 * ls, L.hs * 2 * ls);
      } else {
        c2.drawImage(G_MASK, (L.x - L.r * 2.5) * ls, (L.y - L.r * 1.5) * ls, L.r * 5 * ls, L.r * 3 * ls);
      }
    }
    c2.globalCompositeOperation = 'source-over';
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(cv, 0, 0, W, H);
    // 빛 번짐 (가산 합성)
    ctx.globalCompositeOperation = 'lighter';
    if (phase === 'playing') {
      ctx.globalAlpha = 0.16;
      ctx.drawImage(G_WHITE, PLAYER_SCREEN_X - 70, HORIZON + 30, 140, 70);
      ctx.globalAlpha = 1;
    }
    drawLightGlows(ctx, true);
    ctx.globalCompositeOperation = 'source-over';
    ctx.imageSmoothingEnabled = false;
  }

  // 미등·가로등 빛 번짐. 비 오는 노면에는 세로로 늘어진 반사를 더한다
  function drawLightGlows(ctx, night) {
    var wet = getMood() === 'rain';
    var spd = clamp((DD.State.speed || 0) / 260, 0, 1);
    if (fxLevel < 2) wet = false;              // 젖은 노면 반사는 최고 품질에서만
    for (var i = 0; i < nightLightN; i++) {
      var L = nightLights[i];
      if (L.k === 'lamp') {
        if (!night) continue;
        ctx.drawImage(G_LAMP, L.hx - L.hs, L.hy - L.hs, L.hs * 2, L.hs * 2);
        if (L.pw > 0 && fxLevel >= 2) { ctx.globalAlpha = 0.22; ctx.drawImage(G_LAMP, L.px - L.pw / 2, L.py - L.ph / 2, L.pw, L.ph); ctx.globalAlpha = 1; }
        continue;
      }
      var d = L.r * 2.6;
      ctx.globalAlpha = night ? 1 : 0.7;
      ctx.drawImage(G_RED, L.x - d / 2, L.y - d / 2, d, d * (1 + spd * 0.8));
      if (wet) { ctx.globalAlpha = 0.45; ctx.drawImage(G_RED, L.x - d * 0.3, L.y, d * 0.6, d * 4.5); }
      ctx.globalAlpha = 1;
    }
  }

  // 차 아래 그림자 (땅에 붙어 보이게)
  function drawPlayerShadow(ctx, px, py, pw) {
    ctx.globalAlpha = 0.55;
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(G_SHADOW, px - pw * 0.62, py - pw * 0.2, pw * 1.24, pw * 0.36);
    ctx.imageSmoothingEnabled = false;
    ctx.globalAlpha = 1;
  }

  // 플레이어 미등·브레이크등 (밤이면 더 밝게)
  function drawPlayerLights(ctx, px, py, pw, ph, braking) {
    var night = isNightLike();
    if (!night && !braking) return;
    ctx.globalCompositeOperation = 'lighter';
    ctx.imageSmoothingEnabled = true;
    var r = pw * (braking ? 0.2 : 0.13);
    var ly = py - ph * 0.36;
    ctx.globalAlpha = braking ? 0.95 : 0.6;
    ctx.drawImage(G_RED, px - pw * 0.34 - r, ly - r, r * 2, r * 2);
    ctx.drawImage(G_RED, px + pw * 0.34 - r, ly - r, r * 2, r * 2);
    if (getMood() === 'rain') {
      ctx.globalAlpha = 0.35;
      ctx.drawImage(G_RED, px - pw * 0.34 - r * 0.5, py - 2, r, r * 3);
      ctx.drawImage(G_RED, px + pw * 0.34 - r * 0.5, py - 2, r, r * 3);
    }
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
    ctx.imageSmoothingEnabled = false;
  }

  // 니트로: 비네트 + 소실점에서 퍼지는 속도선 + 파란 배기 불꽃
  function drawNitroFx(ctx, px, py, pw) {
    if (nitroK < 0.02) return;
    var k = nitroK, cx = W / 2, cy = HORIZON + 8, R = W * 0.68, i, L;
    if (fxLevel <= 0) return;
    ctx.globalAlpha = k;
    ctx.drawImage(vignetteCv, 0, 0);
    ctx.globalAlpha = 1;
    if (fxLevel < 2 || reduceMotion) return;
    ctx.strokeStyle = 'rgba(200,230,255,' + (0.55 * k).toFixed(2) + ')';
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (i = 0; i < nitroLines.length; i++) {
      L = nitroLines[i];
      var ca = Math.cos(L.a), sa = Math.sin(L.a) * 0.6, r0 = L.r * R, r1 = r0 + L.l * R * k;
      ctx.moveTo(cx + ca * r0, cy + sa * r0);
      ctx.lineTo(cx + ca * r1, cy + sa * r1);
    }
    ctx.stroke();
  }

  function drawNitroFlame(ctx, px, py, pw) {
    if (nitroK < 0.05) return;
    ctx.globalCompositeOperation = 'lighter';
    ctx.imageSmoothingEnabled = true;
    var fr = flameFrames[(Math.random() * 3) | 0];
    var fl = (pw * 0.22 + Math.random() * pw * 0.1) * nitroK;
    var fw = pw * 0.09;
    ctx.drawImage(fr, px - pw * 0.24 - fw / 2, py - 6, fw, fl);
    ctx.drawImage(fr, px + pw * 0.24 - fw / 2, py - 6, fw, fl);
    ctx.globalAlpha = 0.35 * nitroK;
    ctx.drawImage(G_WHITE, px - pw * 0.5, py - pw * 0.15, pw, pw * 0.4);
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
    ctx.imageSmoothingEnabled = false;
  }
  // ===================== 조명·니트로 효과 끝 =====================

  // dtArg: main.js 가 넘겨 주는 '이번 화면에서 흐른 시뮬레이션 시간'(초). 일시정지면 0.
  // 화면 효과(배경 흐름·비·스침 번쩍임)를 화면 주사율과 상관없이 같은 속도로 움직이게 한다.
  function draw(ctx, dtArg) {
    try {
      ctx.imageSmoothingEnabled = false;
      ctx.clearRect(0, 0, W, H);

      var phase = DD.State.phase || 'menu';
      var segments = getSegments();
      var trafficCars = getTrafficCars();

      var fdt;
      if (typeof dtArg === 'number') {
        fdt = Math.min(0.1, Math.max(0, dtArg));
      } else {
        var nowT = performance.now();
        fdt = lastFrameT ? Math.min(0.05, (nowT - lastFrameT) / 1000) : 1 / 60;
        lastFrameT = nowT;
      }
      if (!lightCv) initFx();
      if (phase !== 'playing') { DD.State.nitroActive = DD.State.nitroActive && phase === 'paused'; }
      updateFx(fdt);
      nightLightN = 0;
      var sh = shakeOffset();
      ctx.save();
      if (sh) ctx.translate(sh.x, sh.y);

      updateBgOffset(fdt);
      updateRain(fdt);
      if (passFlash > 0) {
        passFlash -= fdt;
        if (passFlash < 0) passFlash = 0;
      }

      drawSky(ctx);
      drawBackground(ctx);
      drawRoad(ctx, segments);
      drawFog(ctx);
      drawSprites(ctx, segments, trafficCars, phase);

      var tint = moodTint[getMood()];
      if (getMood() === 'night') {
        // 밤: 화면 전체를 파랗게 덮는 대신 어둠 층 + 전조등·가로등·미등 빛
        drawNightLighting(ctx, phase);
      } else {
        if (tint && tint.a > 0) {
          var ts = tintStr[getMood()];
          if (!ts) { ts = tintStr[getMood()] = 'rgba(' + tint.r + ',' + tint.g + ',' + tint.b + ',' + tint.a + ')'; }
          ctx.fillStyle = ts;
          ctx.fillRect(0, 0, W, H);
        }
        if (getMood() === 'rain' && nightLightN) {
          ctx.globalCompositeOperation = 'lighter';
          ctx.imageSmoothingEnabled = true;
          drawLightGlows(ctx, false);
          ctx.globalCompositeOperation = 'source-over';
          ctx.imageSmoothingEnabled = false;
        }
      }

      if (phase === 'playing') {
        drawNitroFx(ctx);
        drawPlayer(ctx);
      }
      ctx.restore();

      drawPassEffect(ctx);

      drawWeather(ctx);

      if (DD.FX && DD.FX.draw) {
        DD.FX.draw(ctx);
      }

      drawOverlay(ctx, phase);
    } catch (e) {
      if (!draw._lastErr || draw._lastErr !== e.message) {
        draw._lastErr = e.message;
        console.error('Render error:', e.message);
      }
    }
  }

  window.DD = window.DD || {};
  window.DD.Render = {
    init: init,
    draw: draw,
    setFxLevel: setFxLevel,
    getFxLevel: getFxLevel,
    getQuality: getFxLevel
  };
})();
