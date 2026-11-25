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
    var ctx = canvas.getContext('2d');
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
    var sky = moodSky[mood] || moodSky.day;
    var grad = ctx.createLinearGradient(0, 0, 0, HORIZON);
    grad.addColorStop(0, sky.top);
    grad.addColorStop(1, sky.bot);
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
    if (img && img.width > 0) {
      var imgW = Math.floor(img.width);
      var imgH = Math.floor(img.height);
      var offset = Math.floor(bgOffset) % imgW;
      if (offset < 0) offset += imgW;
      var startX = -offset;
      var scaleH = HORIZON / imgH;
      var scaleW = scaleH;
      var drawW = Math.floor(imgW * scaleW);
      if (drawW < 1) drawW = 1;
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

  function drawMountainFallback(ctx, mood) {
    var layers = [
      { color: mood === 'night' ? '#2a3a5a' : '#8a9aba', peak: 45, snow: false },
      { color: mood === 'night' ? '#1a3a2a' : '#4a7a4a', peak: 35, snow: true },
      { color: mood === 'night' ? '#0a2a1a' : '#2a5a2a', peak: 25, snow: true }
    ];
    for (var i = 0; i < layers.length; i++) {
      var layer = layers[i];
      ctx.fillStyle = layer.color;
      ctx.beginPath();
      ctx.moveTo(0, HORIZON);
      for (var x = 0; x <= W; x += 10) {
        var y = HORIZON - layer.peak + Math.sin(x * 0.05 + i * 2) * 10 + Math.sin(x * 0.02 + i) * 5;
        ctx.lineTo(x, y);
      }
      ctx.lineTo(W, HORIZON);
      ctx.closePath();
      ctx.fill();

      if (layer.snow) {
        ctx.fillStyle = '#ffffff';
        for (var sx = 0; sx < W; sx += 15) {
          var sy = HORIZON - layer.peak + Math.sin(sx * 0.05 + i * 2) * 10 + Math.sin(sx * 0.02 + i) * 5;
          if (sy < HORIZON - layer.peak + 5) {
            ctx.fillRect(sx, sy, 8, 3);
          }
        }
      }
    }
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

  function drawRoad(ctx, segments) {
    var laneCount = getLaneCount();
    var phys = getPhysics();
    var camZ = DD.State.playerZ - phys.CAM_BACK;
    var dxAccum = 0;
    var drawn = [];
    var drawnCount = 0;

    for (var i = 0; i < segments.length; i++) {
      var seg = segments[i];
      var dz = seg.z - camZ;
      if (dz <= 0.1) continue;
      if (dz > phys.MAX_Z * phys.SEGMENT_LENGTH) continue;

      dxAccum += seg.curve;
      var curveOffsetM = dxAccum * phys.LANE_W;

      var p = project(0, 0, seg.z, curveOffsetM);
      if (!p) continue;

      drawn.push({ seg: seg, p: p, dz: dz, curveOffsetM: curveOffsetM });
    }

    drawn.sort(function (a, b) { return b.dz - a.dz; });

    for (var d = 0; d < drawn.length; d++) {
      var item = drawn[d];
      var seg = item.seg;
      var p = item.p;
      var dz = item.dz;
      var curveOffsetM = item.curveOffsetM;

      var nextDz = dz - phys.SEGMENT_LENGTH;
      if (nextDz <= 0.1) continue;

      var nextCurveOffset = curveOffsetM - seg.curve * phys.LANE_W;
      var pNext = project(0, 0, seg.z - phys.SEGMENT_LENGTH, nextCurveOffset);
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
          var pL1 = project(laneX, 0, seg.z, curveOffsetM);
          var pL2 = project(laneX, 0, seg.z - phys.SEGMENT_LENGTH, nextCurveOffset);
          if (!pL1 || !pL2) continue;
          var lw1 = Math.max(1, Math.floor(pL1.w * 0.015));
          var lw2 = Math.max(1, Math.floor(pL2.w * 0.015));
          ctx.beginPath();
          ctx.moveTo(Math.floor(pL1.x) - lw1, Math.floor(pL1.y));
          ctx.lineTo(Math.floor(pL1.x) + lw1, Math.floor(pL1.y));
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
    var grad = ctx.createLinearGradient(0, HORIZON, 0, HORIZON + 100);
    grad.addColorStop(0, 'rgba(' + fogColor.r + ',' + fogColor.g + ',' + fogColor.b + ',' + alpha + ')');
    grad.addColorStop(1, 'rgba(' + fogColor.r + ',' + fogColor.g + ',' + fogColor.b + ',0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, HORIZON, W, 100);
  }

  function drawSprites(ctx, segments, trafficCars, phase) {
    var phys = getPhysics();
    var camZ = DD.State.playerZ - phys.CAM_BACK;
    var playerZ = DD.State.playerZ;
    var sprites = [];
    var count = 0;

    for (var t = 0; t < trafficCars.length && count < MAX_TRAFFIC; t++) {
      var car = trafficCars[t];
      if (!car.active) continue;
      var carDz = car.z - camZ;
      if (carDz <= 0.1 || carDz > phys.MAX_Z * phys.SEGMENT_LENGTH) continue;
      if (car.z - playerZ < -1) continue;
      sprites.push({
        type: 'traffic',
        data: car,
        z: car.z,
        dz: carDz,
        xLane: car.x
      });
      count++;
    }

    var drawItems = (phase === 'playing');

    if (drawItems) {
      for (var i = 0; i < segments.length && count < MAX_SPRITES; i++) {
        var seg = segments[i];
        var dz = seg.z - camZ;
        if (dz <= 0.1 || dz > phys.MAX_Z * phys.SEGMENT_LENGTH) continue;

        var items = seg.items || [];
        for (var it = 0; it < items.length && count < MAX_SPRITES; it++) {
          var item = items[it];
          if (!item.active || item.collected) continue;
          sprites.push({
            type: 'item',
            data: item,
            z: seg.z,
            dz: dz,
            xLane: item.x_lane
          });
          count++;
        }
      }
    }

    for (var i2 = 0; i2 < segments.length && count < MAX_SPRITES; i2++) {
      var seg2 = segments[i2];
      var dz2 = seg2.z - camZ;
      if (dz2 <= 0.1 || dz2 > phys.MAX_Z * phys.SEGMENT_LENGTH) continue;

      var props = seg2.props || [];
      for (var p = 0; p < props.length && count < MAX_SPRITES; p++) {
        var prop = props[p];
        if (!prop.active) continue;
        sprites.push({
          type: 'prop',
          data: prop,
          z: seg2.z,
          dz: dz2,
          xLane: prop.x_lane
        });
        count++;
      }
    }

    sprites.sort(function (a, b) { return b.dz - a.dz; });

    var dxAccum = 0;
    var curveOffsets = {};
    for (var c = 0; c < segments.length; c++) {
      var s2 = segments[c];
      var dz3 = s2.z - camZ;
      if (dz3 <= 0.1) continue;
      dxAccum += s2.curve;
      curveOffsets[s2.z] = dxAccum * phys.LANE_W;
    }

    for (var sp = 0; sp < sprites.length; sp++) {
      var spr = sprites[sp];
      var curveOff = curveOffsets[spr.z] || 0;
      var p = project(spr.xLane, 0, spr.z, curveOff);
      if (!p) continue;

      var scale = p.scale;
      var sx = Math.floor(p.x);
      var sy = Math.floor(p.y);

      collectLight(spr, sx, sy, scale);
      if (spr.type === 'prop') {
        drawProp(ctx, spr.data, sx, sy, scale);
      } else if (spr.type === 'item') {
        drawItem(ctx, spr.data, sx, sy, scale);
      } else if (spr.type === 'traffic') {
        drawTraffic(ctx, spr.data, sx, sy, scale);
      }
    }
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

    ctx.save();
    ctx.beginPath();
    ctx.rect(boardX, boardY, boardW, boardH);
    ctx.clip();

    var maxChars = Math.max(line1.length, line2.length);
    var fontSize = Math.min(
      Math.floor(boardH * 0.32),
      Math.floor(boardW / (maxChars * 0.62))
    );
    fontSize = Math.max(4, Math.min(64, fontSize));

    var prevSmoothing = ctx.imageSmoothingEnabled;
    ctx.imageSmoothingEnabled = true;

    ctx.font = 'bold ' + fontSize + 'px "Apple SD Gothic Neo","Noto Sans KR","Malgun Gothic",sans-serif';
    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    var centerX = sx;
    var centerY = boardY + Math.floor(boardH / 2);
    var lineSpacing = Math.floor(fontSize * 1.2);
    ctx.fillText(line1, centerX, centerY - Math.floor(lineSpacing / 2));
    ctx.fillText(line2, centerX, centerY + Math.floor(lineSpacing / 2));

    ctx.imageSmoothingEnabled = prevSmoothing;
    ctx.restore();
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
      for (var i = 0; i < rainDrops.length; i++) {
        var drop = rainDrops[i];
        ctx.beginPath();
        ctx.moveTo(drop.x, drop.y);
        ctx.lineTo(drop.x - 2, drop.y + drop.len);
        ctx.stroke();
      }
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
    bgOffset = bgOffset % 1024;
    if (bgOffset < 0) bgOffset += 1024;
  }

  function drawOverlay(ctx, phase) {
    if (phase === 'result' || phase === 'paused') {
      ctx.save();
      if (ctx.filter !== undefined) {
        ctx.filter = 'blur(3px)';
      }
      ctx.fillStyle = 'rgba(0,0,0,0.55)';
      ctx.fillRect(0, 0, W, H);
      if (ctx.filter !== undefined) {
        ctx.filter = 'none';
      }
      ctx.restore();
    }
  }

  // ===================== 조명·니트로 효과 (2026-11 그래픽 개선) =====================
  // 참고: jakesgordon/javascript-racer (MIT) 의 렌더 구조, MDN/web.dev 캔버스 최적화 문서,
  // 어둠 마스크(destination-out) + 미리 그린 빛 스프라이트('lighter') 기법. 코드는 이 게임에 맞게 새로 작성.
  var LS = 0.5;                          // 조명 층은 절반 해상도로 그리고 늘려서 가장자리를 부드럽게
  var lightCv = null, lctx = null;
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

  function shakeOffset() {
    var amp = shakeAmp * (shakeT > 0 ? Math.min(1, shakeT * 4) : 0);
    if (nitroK > 0.5) amp = Math.max(amp, 0.6 * nitroK);   // 니트로 중 미세한 진동
    if (amp <= 0) return null;
    return { x: (Math.random() * 2 - 1) * amp, y: (Math.random() * 2 - 1) * amp * 0.7 };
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
      nightLights.push({ k: 'tail', x: sx - w * 0.33, y: ty, r: r });
      nightLights.push({ k: 'tail', x: sx + w * 0.33, y: ty, r: r });
    } else if (spr.type === 'prop' && getShortName(spr.data.type, 'prop_') === 'lamp') {
      var lh = Math.min(PROP_MAX_H, 7 * scale * 240);
      if (lh < 6) return;
      var side = spr.xLane < 0 ? 1 : -1;        // 길 쪽으로 뻗은 팔 끝
      var headX = sx + side * lh * 0.2, headY = sy - lh * 0.93;
      var pool = project(spr.xLane + side * 1.6, 0, spr.z, 0);
      var pz1 = project(spr.xLane, 0, spr.z - 3, 0), pz2 = project(spr.xLane, 0, spr.z + 3, 0);
      var pw = pool ? Math.max(8, pool.scale * 240 * 6) : 0;
      var ph = (pz1 && pz2) ? Math.max(3, pz1.y - pz2.y) : pw * 0.25;
      nightLights.push({ k: 'lamp', hx: headX, hy: headY, hs: Math.max(6, lh * 0.18), px: pool ? pool.x : headX, py: pool ? pool.y : sy, pw: pw, ph: ph });
    }
  }

  function beamPath(c, s) {
    var px = DD.State.playerX || 0, z0 = DD.State.playerZ || 0, i, p, hw, first = true;
    c.beginPath();
    for (i = 0; i < BEAM_Z.length; i++) {
      hw = 0.28 + BEAM_Z[i] * 0.028;
      p = project(px - hw, 0, z0 + BEAM_Z[i], 0);
      if (!p) continue;
      if (first) { c.moveTo(p.x * s, p.y * s); first = false; } else c.lineTo(p.x * s, p.y * s);
    }
    for (i = BEAM_Z.length - 1; i >= 0; i--) {
      hw = 0.28 + BEAM_Z[i] * 0.028;
      p = project(px + hw, 0, z0 + BEAM_Z[i], 0);
      if (p) c.lineTo(p.x * s, p.y * s);
    }
    c.closePath();
  }

  // 밤: 어둠 층에 전조등 빛줄기·차 앞 빛웅덩이·가로등 빛을 오려 내고, 그 위에 빛 번짐을 더한다
  function drawNightLighting(ctx, phase) {
    var ambient = nightAmbient();
    if (ambient <= 0) return;
    var lw = lightCv.width, lh = lightCv.height, i, L;
    lctx.globalCompositeOperation = 'source-over';
    lctx.clearRect(0, 0, lw, lh);
    // 하늘은 조금 덜 어둡게 (별·달·도시 불빛이 보이도록)
    var dg = lctx.createLinearGradient(0, 0, 0, lh);
    dg.addColorStop(0, 'rgba(4,6,22,' + (ambient * 0.45).toFixed(2) + ')');
    dg.addColorStop(HORIZON / H, 'rgba(3,5,18,' + (ambient * 0.8).toFixed(2) + ')');
    dg.addColorStop(1, 'rgba(2,3,12,' + ambient.toFixed(2) + ')');
    lctx.fillStyle = dg;
    lctx.fillRect(0, 0, lw, lh);
    lctx.globalCompositeOperation = 'destination-out';
    if (phase === 'playing') {
      var bg = lctx.createLinearGradient(0, PLAYER_SCREEN_Y * LS, 0, (HORIZON + 4) * LS);
      bg.addColorStop(0, 'rgba(0,0,0,0.97)');
      bg.addColorStop(0.55, 'rgba(0,0,0,0.75)');
      bg.addColorStop(1, 'rgba(0,0,0,0)');
      lctx.fillStyle = bg;
      beamPath(lctx, LS);
      lctx.fill();
      lctx.drawImage(G_MASK, (PLAYER_SCREEN_X - 80) * LS, (PLAYER_SCREEN_Y - 70) * LS, 160 * LS, 60 * LS);
    }
    for (i = 0; i < nightLights.length; i++) {
      L = nightLights[i];
      if (L.k === 'lamp') {
        if (L.pw > 0) lctx.drawImage(G_MASK, (L.px - L.pw / 2) * LS, (L.py - L.ph / 2) * LS, L.pw * LS, L.ph * LS);
        lctx.drawImage(G_MASK, (L.hx - L.hs) * LS, (L.hy - L.hs) * LS, L.hs * 2 * LS, L.hs * 2 * LS);
      } else {
        lctx.drawImage(G_MASK, (L.x - L.r * 2.5) * LS, (L.y - L.r * 1.5) * LS, L.r * 5 * LS, L.r * 3 * LS);
      }
    }
    lctx.globalCompositeOperation = 'source-over';
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(lightCv, 0, 0, W, H);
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
    for (var i = 0; i < nightLights.length; i++) {
      var L = nightLights[i];
      if (L.k === 'lamp') {
        if (!night) continue;
        ctx.drawImage(G_LAMP, L.hx - L.hs, L.hy - L.hs, L.hs * 2, L.hs * 2);
        if (L.pw > 0) { ctx.globalAlpha = 0.22; ctx.drawImage(G_LAMP, L.px - L.pw / 2, L.py - L.ph / 2, L.pw, L.ph); ctx.globalAlpha = 1; }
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
    ctx.globalAlpha = k;
    ctx.drawImage(vignetteCv, 0, 0);
    ctx.globalAlpha = 1;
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

  function draw(ctx) {
    try {
      ctx.imageSmoothingEnabled = false;
      ctx.clearRect(0, 0, W, H);

      var phase = DD.State.phase || 'menu';
      var segments = getSegments();
      var trafficCars = getTrafficCars();

      var nowT = performance.now();
      var fdt = lastFrameT ? Math.min(0.05, (nowT - lastFrameT) / 1000) : 1 / 60;
      lastFrameT = nowT;
      if (!lightCv) initFx();
      if (phase !== 'playing') { DD.State.nitroActive = DD.State.nitroActive && phase === 'paused'; }
      updateFx(fdt);
      nightLights.length = 0;
      var sh = shakeOffset();
      ctx.save();
      if (sh) ctx.translate(sh.x, sh.y);

      updateBgOffset(1 / 60);
      updateRain(1 / 60);
      if (passFlash > 0) {
        passFlash -= 1 / 60;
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
          ctx.fillStyle = 'rgba(' + tint.r + ',' + tint.g + ',' + tint.b + ',' + tint.a + ')';
          ctx.fillRect(0, 0, W, H);
        }
        if (getMood() === 'rain' && nightLights.length) {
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
    draw: draw
  };
})();
