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

  // 그리기 전용 난수 (Math.random 을 쓰면 그린 화면 수에 따라 시뮬레이션 난수열이 달라져 주사율마다 결과가 달라진다)
  var vSeed = 9781;
  function vr() {
    vSeed = (Math.imul(vSeed, 1664525) + 1013904223) | 0;
    return (vSeed >>> 0) / 4294967296;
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

  var passSuper = false;
  function onPassClose(payload) {
    passFlash = 1.0;
    // 지나간 차가 있던 쪽에 바람 줄기를 그린다 (예전엔 플레이어 위치로 짐작했다)
    passFlashSide = payload && payload.side ? payload.side : ((DD.State.playerX || 0) > 0 ? -1 : 1);
    passSuper = !!(payload && payload.level === 'super');
  }

  function initRain() {
    rainDrops = [];
    for (var i = 0; i < 80; i++) {
      rainDrops.push({
        x: Math.floor(vr() * W),
        y: Math.floor(vr() * H),
        speed: 180 + vr() * 120,
        len: 4 + vr() * 6
      });
    }
    rainInit = true;
  }

  function initStars() {
    stars = [];
    for (var i = 0; i < 60; i++) {
      stars.push({
        x: Math.floor(vr() * W),
        y: Math.floor(vr() * (HORIZON - 10)),
        size: vr() < 0.3 ? 2 : 1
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

  // ===== 지역 배경 (2026-11 R6: 코드로 미리 그린 시차 배경) =====
  // (지역 × 분위기)마다 먼 층·가까운 층 두 장(가로 960, 세로 지평선까지)을 한 번만 그려 두고 매 프레임 drawImage 만 한다.
  // 밤·비는 모든 지역을 코드 그림으로, 낮·노을의 도시·해안은 기존 그림 파일을 쓴다 (그림 파일은 낮 하늘이 그려져 있어 밤에 어색했다).
  // 능선은 주기적인 중점 변위(midpoint displacement, 공개 기법)로 만들어 좌우가 이어진다.
  var BW = 960;
  var backdrops = {};
  var bgFade = 0;

  function bRng(seed) {
    var st = seed | 0;
    return function () { st = (Math.imul(st, 1664525) + 1013904223) | 0; return (st >>> 0) / 4294967296; };
  }

  // 길이 n(2의 거듭제곱)인 주기 능선. 값은 대략 -1..1
  function ridge(n, rough, rnd) {
    var a = new Float32Array(n + 1);
    a[0] = a[n] = 0;
    var step = n, amp = 1;
    while (step > 1) {
      var half = step >> 1;
      for (var i = half; i < n; i += step) {
        a[i] = (a[i - half] + a[i + half]) / 2 + (rnd() * 2 - 1) * amp;
      }
      amp *= rough;
      step = half;
    }
    var mx = 0;
    for (var k = 0; k <= n; k++) { if (Math.abs(a[k]) > mx) mx = Math.abs(a[k]); }
    if (mx > 0) for (var k2 = 0; k2 <= n; k2++) a[k2] /= mx;
    return a;
  }

  function fillRidge(x, arr, base, amp, color) {
    var n = arr.length - 1;
    x.fillStyle = color;
    x.beginPath();
    x.moveTo(0, HORIZON);
    for (var i = 0; i <= n; i++) x.lineTo(i * BW / n, Math.round(base - arr[i] * amp));
    x.lineTo(BW, HORIZON);
    x.closePath();
    x.fill();
  }

  var BG_COL = {
    night: { far: '#1a2142', near: '#0d1226', ridge1: '#1e2a48', ridge2: '#14203a', hill: '#0b1a1a', sea: '#0b1836', win: ['#ffd27a', '#ffe9b0', '#9fd3ff', '#ffb36b'], snow: 'rgba(150,170,215,0.3)', mist: 'rgba(40,50,110,0.0)' },
    rain: { far: '#7d8896', near: '#5d6876', ridge1: '#7f8b95', ridge2: '#65737b', hill: '#3d5246', sea: '#5f7383', win: ['#d8dde4'], snow: 'rgba(235,240,245,0.8)', mist: 'rgba(150,160,172,0.55)' },
    day: { far: '#9fb0c8', near: '#7a8aa2', ridge1: '#9fb4d6', ridge2: '#6f93a8', hill: '#3f7a4c', sea: '#2f7fc0', win: ['#ffffff'], snow: 'rgba(255,255,255,0.9)', mist: 'rgba(200,225,245,0.35)' },
    dusk: { far: '#8c6a8e', near: '#5a4466', ridge1: '#8a6a96', ridge2: '#5a4a6e', hill: '#33503f', sea: '#c4806a', win: ['#ffcf8a'], snow: 'rgba(255,215,200,0.8)', mist: 'rgba(255,180,140,0.3)' }
  };

  function buildLayer(region, mood, which) {
    var c = makeCanvas(BW, HORIZON);
    var x = c.getContext('2d');
    var C = BG_COL[mood] || BG_COL.day;
    var night = mood === 'night';
    var rnd = bRng((region.length * 131 + mood.length * 17 + (which === 'far' ? 7 : 3)) * 9973);
    var i, k;
    if (which === 'far') {
      if (night) {
        // 별과 달
        for (i = 0; i < 140; i++) {
          x.fillStyle = rnd() < 0.15 ? '#fff6d8' : 'rgba(255,255,255,' + (0.35 + rnd() * 0.6).toFixed(2) + ')';
          x.fillRect(Math.floor(rnd() * BW), Math.floor(rnd() * (HORIZON - 30)), 1, 1);
        }
        var mg = x.createRadialGradient(700, 26, 0, 700, 26, 40);
        mg.addColorStop(0, 'rgba(255,250,220,0.45)'); mg.addColorStop(1, 'rgba(255,250,220,0)');
        x.fillStyle = mg; x.fillRect(660, 0, 80, 70);
        x.fillStyle = '#fff4cf'; x.beginPath(); x.arc(700, 26, 10, 0, Math.PI * 2); x.fill();
        x.fillStyle = 'rgba(210,200,170,0.5)'; x.fillRect(696, 22, 3, 2); x.fillRect(702, 29, 2, 2);
      }
      if (region === 'city') {
        if (night) {   // 지평선 위 도시 불빛 번짐
          var gg = x.createLinearGradient(0, HORIZON - 40, 0, HORIZON);
          gg.addColorStop(0, 'rgba(255,140,60,0)'); gg.addColorStop(1, 'rgba(255,150,80,0.35)');
          x.fillStyle = gg; x.fillRect(0, HORIZON - 40, BW, 40);
        }
        for (var bx = 0; bx < BW;) {
          var bw = 8 + Math.floor(rnd() * 16), bh = 14 + Math.floor(rnd() * 42);
          if (bx + bw > BW) bw = BW - bx;
          x.fillStyle = C.far;
          x.fillRect(bx, HORIZON - bh, bw, bh);
          if (rnd() < 0.15) x.fillRect(bx + (bw >> 1), HORIZON - bh - 6, 1, 6);   // 안테나
          if (night || mood === 'rain') {
            for (var wy = HORIZON - bh + 3; wy < HORIZON - 2; wy += 3) for (var wx = bx + 2; wx < bx + bw - 1; wx += 3) {
              if (rnd() < (night ? 0.3 : 0.12)) { x.fillStyle = C.win[Math.floor(rnd() * C.win.length)]; x.globalAlpha = night ? 0.85 : 0.5; x.fillRect(wx, wy, 1, 1); x.globalAlpha = 1; }
            }
          }
          bx += bw + (rnd() < 0.3 ? 2 : 0);
        }
      } else if (region === 'coast') {
        // 먼 섬과 등대, 바다
        var isl = ridge(128, 0.55, rnd);
        for (i = 0; i <= 128; i++) isl[i] = Math.max(0, isl[i]);
        fillRidge(x, isl, HORIZON - 24, 16, C.ridge2);
        x.fillStyle = C.sea;
        x.fillRect(0, HORIZON - 24, BW, 24);
        // 물결 반짝임
        for (i = 0; i < 260; i++) {
          var sy = HORIZON - 23 + Math.floor(rnd() * 22);
          x.fillStyle = night ? 'rgba(200,210,255,' + (0.15 + rnd() * 0.3).toFixed(2) + ')' : 'rgba(255,255,255,' + (0.2 + rnd() * 0.4).toFixed(2) + ')';
          x.fillRect(Math.floor(rnd() * BW), sy, 2 + Math.floor(rnd() * 5), 1);
        }
        if (night) {   // 달빛 길
          for (k = 0; k < 22; k++) { x.fillStyle = 'rgba(255,245,200,' + (0.5 - k * 0.018).toFixed(2) + ')'; x.fillRect(700 - 4 - Math.floor(rnd() * 6), HORIZON - 23 + k, 8 + Math.floor(rnd() * 10), 1); }
        }
        // 등대
        x.fillStyle = night ? '#2a3150' : '#e8e2d8'; x.fillRect(240, HORIZON - 44, 4, 20);
        x.fillStyle = night ? '#4a2830' : '#c03a30'; x.fillRect(240, HORIZON - 38, 4, 3); x.fillRect(240, HORIZON - 30, 4, 3);
        x.fillStyle = night ? '#ffe9a0' : '#3a3a3a'; x.fillRect(239, HORIZON - 47, 6, 3);
        if (night) { var lb = x.createLinearGradient(242, 0, 290, 0); lb.addColorStop(0, 'rgba(255,240,170,0.35)'); lb.addColorStop(1, 'rgba(255,240,170,0)'); x.fillStyle = lb; x.beginPath(); x.moveTo(243, HORIZON - 46); x.lineTo(290, HORIZON - 52); x.lineTo(290, HORIZON - 42); x.closePath(); x.fill(); }
      } else {
        var r1 = ridge(256, 0.58, rnd), r2 = ridge(256, 0.55, rnd);
        fillRidge(x, r1, HORIZON - 52, 26, C.ridge1);
        // 눈 덮인 봉우리
        x.fillStyle = C.snow;
        for (i = 0; i <= 256; i++) { var ry = HORIZON - 52 - r1[i] * 26; if (r1[i] > 0.35) x.fillRect(Math.floor(i * BW / 256), Math.round(ry), 4, 2 + Math.floor((r1[i] - 0.35) * 8)); }
        fillRidge(x, r2, HORIZON - 34, 16, C.ridge2);
      }
      if (mood === 'rain' || mood === 'day' || mood === 'dusk') {
        var mg2 = x.createLinearGradient(0, HORIZON - 30, 0, HORIZON);
        mg2.addColorStop(0, 'rgba(0,0,0,0)'); mg2.addColorStop(1, C.mist);
        x.fillStyle = mg2; x.fillRect(0, HORIZON - 30, BW, 30);
      }
    } else {
      if (region === 'city') {
        for (var nx = 0; nx < BW;) {
          var nw = 18 + Math.floor(rnd() * 26), nh = 26 + Math.floor(rnd() * 46);
          if (nx + nw > BW) nw = BW - nx;
          x.fillStyle = C.near;
          x.fillRect(nx, HORIZON - nh, nw, nh);
          if (rnd() < 0.3) x.fillRect(nx + 3, HORIZON - nh - 4, nw - 6, 4);
          for (var yy = HORIZON - nh + 4; yy < HORIZON - 3; yy += 5) for (var xx = nx + 3; xx < nx + nw - 2; xx += 4) {
            var lit = rnd() < (night ? 0.42 : 0.18);
            if (!lit) continue;
            x.fillStyle = night ? C.win[Math.floor(rnd() * C.win.length)] : (mood === 'rain' ? 'rgba(220,225,232,0.35)' : 'rgba(255,255,255,0.25)');
            x.fillRect(xx, yy, 2, 2);
          }
          nx += nw + 1 + Math.floor(rnd() * 6);
        }
      } else if (region === 'coast') {
        // 가까운 모래 언덕과 야자수 실루엣 (드문드문)
        var dn = ridge(128, 0.5, rnd);
        for (i = 0; i <= 128; i++) dn[i] = dn[i] * 0.5 + 0.5;
        fillRidge(x, dn, HORIZON - 4, 7, night ? '#141a26' : mood === 'rain' ? '#6f7466' : '#c8b07a');
        x.fillStyle = night ? '#0a0f18' : mood === 'rain' ? '#3d4a42' : '#2f5a32';
        for (i = 0; i < 9; i++) {
          var px0 = Math.floor(rnd() * BW), ph = 16 + Math.floor(rnd() * 14);
          for (k = 0; k < ph; k++) x.fillRect(px0 + Math.round(Math.sin(k / ph * 1.6) * 3), HORIZON - 6 - k, 2, 1);
          var tx = px0 + Math.round(Math.sin(1.6) * 3), ty = HORIZON - 6 - ph;
          for (var f = 0; f < 6; f++) {
            var ang = -Math.PI / 2 + (f - 2.5) * 0.55;
            for (var l = 0; l < 9; l++) x.fillRect(tx + Math.round(Math.cos(ang) * l), ty + Math.round(Math.sin(ang) * l * 0.5 + l * l * 0.06), 2, 1);
          }
        }
      } else {
        var h1 = ridge(128, 0.5, rnd);
        fillRidge(x, h1, HORIZON - 14, 9, C.hill);
        // 침엽수 톱니
        x.fillStyle = C.hill;
        for (var tx2 = 0; tx2 < BW; tx2 += 3 + Math.floor(rnd() * 3)) {
          var ti = Math.round(tx2 / BW * 128);
          var top = Math.round(HORIZON - 14 - h1[ti] * 9);
          var th = 4 + Math.floor(rnd() * 6);
          for (k = 0; k < th; k++) x.fillRect(tx2 - (k >> 1), top - th + k, 1 + k, 1);
        }
      }
    }
    return c;
  }

  // 그림 파일을 쓰는 조합인가 (낮·노을의 도시·해안)
  function usesImage(region, mood) {
    return (region === 'city' || region === 'coast') && (mood === 'day' || mood === 'dusk');
  }

  function backdropFor(region, mood) {
    var byR = backdrops[region] || (backdrops[region] = {});
    var b = byR[mood];
    if (!b) b = byR[mood] = { far: null, near: null };
    // 아직 안 그려졌으면 이번 프레임에 그린다 (처음 한 번만, 미리 그리기가 대부분 끝내 둔다)
    if (!b.far) b.far = buildLayer(region, mood, 'far');
    if (!b.near) b.near = buildLayer(region, mood, 'near');
    return b;
  }

  // 메뉴 화면 등 한가한 프레임마다 한 장씩 미리 그려 둔다
  var PREWARM = [];
  (function () { var R = ['city', 'coast', 'mountain'], M = ['night', 'rain', 'day', 'dusk']; for (var i = 0; i < M.length; i++) for (var j = 0; j < R.length; j++) if (!usesImage(R[j], M[i])) PREWARM.push(R[j] + '|' + M[i]); })();
  function prewarmStep() {
    for (var i = 0; i < PREWARM.length; i++) {
      var parts = PREWARM[i].split('|');
      var byR = backdrops[parts[0]] || (backdrops[parts[0]] = {});
      var b = byR[parts[1]] || (byR[parts[1]] = { far: null, near: null });
      if (!b.far) { b.far = buildLayer(parts[0], parts[1], 'far'); return; }
      if (!b.near) { b.near = buildLayer(parts[0], parts[1], 'near'); return; }
    }
  }

  function tileLayer(ctx, img, off, y) {
    var o = Math.floor(off) % BW;
    if (o < 0) o += BW;
    ctx.drawImage(img, -o, y);
    if (BW - o < W) ctx.drawImage(img, BW - o, y);
  }

  function drawRegionBg(ctx, region, mood, alpha) {
    if (alpha < 1) ctx.globalAlpha = alpha;
    if (usesImage(region, mood)) {
      var img = DD.Assets && DD.Assets.get ? DD.Assets.get(regionBg[region]) : null;
      if (img && img.width > 0) {
        var drawW = Math.max(1, Math.floor(img.width * (HORIZON / img.height)));
        var offset = Math.floor(bgOffset) % drawW;
        if (offset < 0) offset += drawW;
        for (var x = -offset; x < W; x += drawW) ctx.drawImage(img, x, 0, drawW + 1, HORIZON);
        ctx.globalAlpha = 1;
        return;
      }
    }
    var b = backdropFor(region, mood);
    tileLayer(ctx, b.far, bgOffset * 0.6, 0);
    if (fxLevel > 0 || alpha < 1) tileLayer(ctx, b.near, bgNear, 0);
    ctx.globalAlpha = 1;
  }

  var bgCurR = null, bgCurM = null, bgPrevR = null, bgPrevM = null;
  function drawBackground(ctx) {
    var region = getRegion();
    var mood = getMood();
    if (region !== bgCurR || mood !== bgCurM) {
      if (bgCurR) { bgPrevR = bgCurR; bgPrevM = bgCurM; bgFade = 1; }
      bgCurR = region; bgCurM = mood;
    }
    if (bgFade > 0 && bgPrevR) {
      // 지역·분위기가 바뀌면 1.2초 동안 이전 배경에서 겹쳐 바뀐다
      drawRegionBg(ctx, bgPrevR, bgPrevM, 1);
      drawRegionBg(ctx, region, mood, 1 - bgFade);
    } else {
      drawRegionBg(ctx, region, mood, 1);
    }
  }

  // ===== 길 그리기 (2026-11 R2: 굽은 길·언덕·가림·세그먼트 안개) =====
  // 참고(MIT): jakesgordon/javascript-racer 의 세그먼트 단위 투영·maxy 가림·줄무늬 띠. 코드는 새로 작성.
  // 색은 (지역, 분위기)마다 안개 16단계를 미리 문자열로 만들어 두고 고르기만 한다 (프레임마다 문자열을 만들지 않음).
  var FOG_STEPS = 16;
  var GROUND = {
    city: { g1: [92, 96, 104], g2: [84, 88, 96], r1: [58, 58, 62], r2: [54, 54, 58], c1: [210, 210, 214], c2: [120, 120, 128], side: [150, 150, 156], face: [150, 150, 152], faceD: [120, 120, 124], faceL: [172, 172, 174], veg: [70, 96, 70] },
    coast: { g1: [222, 200, 146], g2: [212, 189, 134], r1: [66, 66, 70], r2: [61, 61, 65], c1: [214, 40, 40], c2: [240, 240, 240], side: [235, 225, 190], face: [150, 126, 92], faceD: [110, 92, 70], faceL: [188, 166, 126], veg: [92, 122, 60] },
    mountain: { g1: [52, 138, 52], g2: [44, 124, 44], r1: [60, 60, 60], r2: [55, 55, 55], c1: [214, 40, 40], c2: [240, 240, 240], side: [120, 110, 90], face: [70, 100, 62], faceD: [50, 76, 52], faceL: [128, 124, 110], veg: [30, 82, 40] }
  };
  // 다리 아래 물·계곡, 구조물 색 (지역과 상관없이 같고 분위기·안개만 탄다)
  var BRIDGE_COL = {
    sea1: [26, 100, 178], sea2: [20, 86, 158], river1: [40, 96, 140], river2: [33, 84, 124],
    val1: [40, 74, 52], val2: [36, 68, 48], frame: [184, 182, 176], steel: [70, 96, 140], rail: [200, 202, 206], post: [120, 124, 130]
  };
  var MOOD_MUL = {
    day: [1, 1, 1], dusk: [0.95, 0.78, 0.7], night: [0.55, 0.6, 0.8], rain: [0.72, 0.76, 0.82]
  };
  var MOOD_FOG = {
    day: { c: [196, 222, 240], max: 0.8 }, dusk: { c: [250, 196, 150], max: 0.8 },
    night: { c: [20, 26, 60], max: 0.9 }, rain: { c: [104, 118, 134], max: 0.92 }
  };
  var palCache = {};
  function palette(region, mood) {
    var byR = palCache[region] || (palCache[region] = {});
    var pal = byR[mood];
    if (pal) return pal;
    var G = GROUND[region] || GROUND.city, M = MOOD_MUL[mood] || MOOD_MUL.day, F = MOOD_FOG[mood] || MOOD_FOG.day;
    function ramp(c) {
      var out = [];
      for (var i = 0; i < FOG_STEPS; i++) {
        var f = (i / (FOG_STEPS - 1)) * F.max;
        var r = Math.round(c[0] * M[0] * (1 - f) + F.c[0] * f), g = Math.round(c[1] * M[1] * (1 - f) + F.c[1] * f), b = Math.round(c[2] * M[2] * (1 - f) + F.c[2] * f);
        out.push('rgb(' + r + ',' + g + ',' + b + ')');
      }
      return out;
    }
    var lane = [235, 235, 235];
    var B = BRIDGE_COL;
    pal = byR[mood] = {
      g: [ramp(G.g1), ramp(G.g2)], r: [ramp(G.r1), ramp(G.r2)], c: [ramp(G.c1), ramp(G.c2)],
      side: ramp(G.side), lane: ramp(lane), far: ramp(G.g2)[10],
      face: ramp(G.face), faceD: ramp(G.faceD), faceL: ramp(G.faceL), veg: ramp(G.veg), frame: ramp(B.frame), steel: ramp(B.steel), rail: ramp(B.rail), post: ramp(B.post),
      // 다리 스타일 1 바다, 2 계곡, 3 강
      wat: [null, [ramp(B.sea1), ramp(B.sea2)], [ramp(B.val1), ramp(B.val2)], [ramp(B.river1), ramp(B.river2)]]
    };
    return pal;
  }

  function fogStep(dz) {
    var f = (dz - 40) / 340;
    if (f <= 0) return 0;
    if (f >= 1) return FOG_STEPS - 1;
    return Math.round(f * f * (3 - 2 * f) * (FOG_STEPS - 1));
  }

  var V = null;              // 이번 프레임 투영표 (DD.Road.buildView)
  var DRAW_SEGS = [200, 150, 100];      // 품질 단계 2/1/0 의 그리기 거리(세그먼트) = 400/300/200m
  var DETAIL_SEGS = [200, 60, 40];      // 차선·연석을 그릴 거리

  function quad(ctx, x1, y1, w1, x2, y2, w2) {
    ctx.beginPath();
    ctx.moveTo(x1 - w1, y1);
    ctx.lineTo(x1 + w1, y1);
    ctx.lineTo(x2 + w2, y2);
    ctx.lineTo(x2 - w2, y2);
    ctx.closePath();
    ctx.fill();
  }

  // ===== 터널·다리 (2026-11 R10) =====
  // 터널은 세그먼트마다 바닥·양쪽 벽·천장 사다리꼴을 먼 곳부터 그리는 '관'이다. 가까운 단면일수록 크므로 관 안에서는
  // 출구 구멍을 뺀 화면 전체가 덮인다. 바깥에서 볼 때는 터널 부분을 입구 구멍으로 잘라 그리고 입구 면(산·콘크리트)을 덮는다.
  // 다리는 물·계곡을 노면보다 낮춰(drop) 그려 아래로 떨어진 느낌을 내고, 난간·트러스·사장교 주탑을 더한다.
  var TUN_H = 5.6;             // 천장 높이(m)
  var TUN_M = 0.55;            // 길 가장자리에서 벽까지(차선 폭 단위)
  var RAIL_M = 0.42;           // 길 가장자리에서 다리 난간까지(차선 폭 단위)
  var TUN_FOG = 16;
  var tunRS = new Int16Array(264);
  // 굽은 터널에서 가까운 단면들이 함께 열어 둔 가로 범위(이 밖의 조명은 벽 뒤라 빛 번짐을 만들지 않는다)
  var tunWinL = new Float32Array(264), tunWinR = new Float32Array(264);       // 투영표 세그먼트별 그 터널의 입구 번호
  var TB = { on: false, d: 0, enter: false, x0: 0, y0: 0, x1: 0, y1: 0 };   // 앞쪽 첫 경계(입구 또는 출구) 구멍
  var HOLE = { x0: 0, y0: 0, x1: 0, y1: 0 };
  var camTunPrev = 0, tunK = 0, tunEntry = 0, tunExitFlash = 0, skipSky = false, frameDt = 0;
  // 입구 위 산 모양 (m: 가로, 높이)
  // 입구를 둘러싼 산(m: 가로, 높이). 뒤 능선은 넓고 높아 접근할 때 화면 양옆·위를 채우고, 앞 산자락에 입구가 박힌다
  var MT_BACK = [-240, 0, -205, 16, -172, 28, -140, 38, -112, 49, -86, 55, -58, 62, -34, 57, -8, 66, 20, 60, 46, 64, 76, 53, 106, 46, 138, 37, 170, 25, 206, 13, 240, 0];
  var MT_FRONT = [-125, 0, -104, 11, -82, 19, -62, 25, -42, 29, -24, 32, -6, 33, 12, 32, 30, 30, 48, 26, 68, 21, 90, 14, 110, 6, 125, 0];
  function mtPath(ctx, A, x, y, sx, sy) {
    ctx.moveTo(x + A[0] * sx, y - A[1] * sy);
    for (var i = 2; i < A.length; i += 2) ctx.lineTo(x + A[i] * sx, y - A[i + 1] * sy);
    ctx.closePath();
  }
  var tunPalC = null;
  function tunPal() {
    if (tunPalC) return tunPalC;
    var fogC = [8, 8, 12];
    function ramp(c) {
      var out = [];
      for (var i = 0; i < TUN_FOG; i++) {
        var f = (i / (TUN_FOG - 1)) * 0.94;
        out.push('rgb(' + Math.round(c[0] * (1 - f) + fogC[0] * f) + ',' + Math.round(c[1] * (1 - f) + fogC[1] * f) + ',' + Math.round(c[2] * (1 - f) + fogC[2] * f) + ')');
      }
      return out;
    }
    tunPalC = {
      wall: [ramp([106, 104, 100]), ramp([97, 95, 91])], tile: [ramp([204, 198, 176]), ramp([192, 186, 164])],
      ceil: ramp([60, 60, 64]), floor: ramp([74, 74, 76]), road: [ramp([62, 62, 66]), ramp([57, 57, 61])],
      lane: ramp([226, 226, 222]), light: ramp([255, 214, 140]), cap: 'rgb(8,8,12)'
    };
    return tunPalC;
  }
  function tunFog(dz) {
    var f = (dz - 6) / 210;
    if (f <= 0) return 0;
    if (f >= 1) return TUN_FOG - 1;
    return Math.round(f * (2 - f) * (TUN_FOG - 1));
  }
  // 세로 벽 띠: 아래 높이 lo~위 높이 hi (화면 px, 각 끝에서)
  function band(ctx, xa, ya, loA, hiA, xb, yb, loB, hiB) {
    ctx.beginPath();
    ctx.moveTo(xa, ya - loA);
    ctx.lineTo(xa, ya - hiA);
    ctx.lineTo(xb, yb - hiB);
    ctx.lineTo(xb, yb - loB);
    ctx.closePath();
    ctx.fill();
  }
  function holeAt(d, out) {
    var sc = V.sc[d], ww = sc * (V.half + TUN_M) * getPhysics().LANE_W;
    out.x0 = V.x[d] - ww; out.x1 = V.x[d] + ww;
    out.y1 = Math.floor(V.y[d]); out.y0 = out.y1 - sc * TUN_H;
    return out;
  }
  function clipHole(ctx, h) {
    ctx.save();
    ctx.beginPath();
    ctx.rect(h.x0, h.y0, h.x1 - h.x0, h.y1 - h.y0);
    ctx.clip();
  }

  // 터널 세그먼트 d 하나 (바닥·노면은 보일 때만, 벽·천장은 언덕 너머라도 — 빠지면 관에 구멍이 난다)
  var tunLightN = 0, tunCapD = 0;
  function drawTunnelSeg(ctx, d, seg, laneCount, detail, lvl) {
    var X = V.x, Y = V.y, SW = V.w, SC = V.sc;
    var LW = getPhysics().LANE_W, half = V.half;
    var T = tunPal();
    var x1 = X[d], x2 = X[d + 1], y1 = Math.floor(Y[d]), y2 = Math.floor(Y[d + 1]);
    var ww1 = SC[d] * (half + TUN_M) * LW, ww2 = SC[d + 1] * (half + TUN_M) * LW;
    var h1 = SC[d] * TUN_H, h2 = SC[d + 1] * TUN_H;
    var tf = tunFog(seg.z - V.camZ);
    var band3 = (Math.floor(seg.index / 3) & 1);
    if (d === tunCapD) {
      // 그리기 거리 끝: 관 끝을 어둠으로 막는다 (뒤 하늘이 비치지 않게)
      ctx.fillStyle = T.cap;
      ctx.fillRect(x2 - ww2 - 1, y2 - h2 - 1, ww2 * 2 + 2, h2 + 2);
    }
    if (V.vis[d] && y1 > y2 && y2 < H) {
      ctx.fillStyle = T.floor[tf];
      quad(ctx, x1, y1, ww1, x2, y2, ww2);
      var w1 = SW[d], w2 = SW[d + 1];
      ctx.fillStyle = T.road[band3][tf];
      quad(ctx, x1, y1, w1, x2, y2, w2);
      if (d < detail) {
        ctx.fillStyle = T.lane[tf];
        if (laneCount > 1 && (seg.index % 6) < 2) {
          var lw1 = Math.max(0.5, w1 * 0.018), lw2 = Math.max(0.5, w2 * 0.018);
          for (var lane = 1; lane < laneCount; lane++) {
            var f = (lane - laneCount / 2) / half;
            quad(ctx, x1 + f * w1, y1, lw1, x2 + f * w2, y2, lw2);
          }
        }
        var ew1 = Math.max(0.5, w1 * 0.02), ew2 = Math.max(0.5, w2 * 0.02);
        quad(ctx, x1 - w1 * 0.95, y1, ew1, x2 - w2 * 0.95, y2, ew2);
        quad(ctx, x1 + w1 * 0.95, y1, ew1, x2 + w2 * 0.95, y2, ew2);
      }
    }
    // 벽 (먼 쪽 끝을 0.7px 안쪽으로 겹쳐 세그먼트 사이 틈을 막고, 위로 1px 더 올려 천장과의 틈을 막는다)
    ctx.fillStyle = T.wall[band3][tf];
    band(ctx, x1 - ww1, y1, 0, h1 + 1, x2 - ww2 + 0.7, y2, 0, h2 + 1);
    band(ctx, x1 + ww1, y1, 0, h1 + 1, x2 + ww2 - 0.7, y2, 0, h2 + 1);
    if (lvl >= 1 && d < detail) {
      // 아래쪽 밝은 타일 띠
      ctx.fillStyle = T.tile[band3][tf];
      band(ctx, x1 - ww1, y1, 0, h1 * 0.24, x2 - ww2 + 0.7, y2, 0, h2 * 0.24);
      band(ctx, x1 + ww1, y1, 0, h1 * 0.24, x2 + ww2 - 0.7, y2, 0, h2 * 0.24);
    }
    ctx.fillStyle = T.ceil[tf];
    quad(ctx, x1, y1 - h1, ww1 + 0.5, x2, y2 - h2 + 0.7, ww2 + 0.5);
    // 천장 모서리의 조명 줄 (품질 0: 8칸마다·가까운 곳만, 1: 4칸마다, 2: 4칸마다 먼 곳까지)
    var lsp = lvl >= 1 ? 4 : 8;
    var lmax = lvl >= 2 ? 150 : lvl >= 1 ? 80 : 45;
    if (seg.index % lsp === 0 && d < lmax) {
      ctx.fillStyle = T.light[tf >> 1];
      var lx1 = ww1 * 0.8, lx2 = ww2 * 0.8, lt1 = Math.max(0.6, ww1 * 0.05), lt2 = Math.max(0.6, ww2 * 0.05);
      var ly1 = y1 - h1 * 0.975, ly2 = y2 - h2 * 0.975;
      quad(ctx, x1 - lx1, ly1, lt1, x2 - lx2, ly2, lt2);
      quad(ctx, x1 + lx1, ly1, lt1, x2 + lx2, ly2, lt2);
      // 빛 번짐·어둠 오려 내기용 (가까운 몇 개만)
      var lnMax = lvl >= 2 ? 40 : lvl >= 1 ? 20 : 10;
      // 빛 번짐은 가까운 단면들을 통해 실제로 보이는 조명만 (굽은 곳 벽 뒤의 조명이 화면 가운데에 줄로 번지던 문제)
      if ((tunK > 0.05 || getMood() === 'night') && tunLightN < lnMax && ly1 > -20 && ly1 < H && ly1 < V.clip[d]) {
        var lr = Math.max(1.5, ww1 * 0.12), wl = tunWinL[d], wr = tunWinR[d];
        var lxa = x1 - lx1, lxb = x1 + lx1;
        if (lxa > wl && lxa < wr) { var La = lightRec(); La.k = 'tl'; La.x = lxa; La.y = ly1; La.r = lr; tunLightN++; }
        if (lxb > wl && lxb < wr) { var Lb = lightRec(); Lb.k = 'tl'; Lb.x = lxb; Lb.y = ly1; Lb.r = lr; tunLightN++; }
      }
    }
  }

  // 터널 입구 면 (d = 터널 첫 세그먼트, 바깥에서 볼 때만)
  function drawPortal(ctx, d, seg, mood) {
    var sc = V.sc[d];
    if (sc <= 0) return;
    var x = V.x[d], y = Math.floor(V.y[d]);
    var ww = sc * (V.half + TUN_M) * getPhysics().LANE_W, th = sc * TUN_H;
    var pal = palette(seg.region || 'city', mood);
    var fs = fogStep(seg.z - V.camZ);
    if (seg.tun === 2) {
      // 도시 지하차도: 위로 지나가는 고가 도로(화면 끝까지) + 양쪽 옹벽
      ctx.fillStyle = pal.frame[fs];
      ctx.fillRect(-4, y - th - sc * 2.4, W + 8, sc * 2.4 + 1);
      ctx.fillStyle = pal.post[fs];
      ctx.fillRect(-4, y - th - sc * 3.3, W + 8, Math.max(1, sc * 0.9));
      ctx.fillStyle = pal.face[fs];
      ctx.beginPath();
      ctx.rect(x - sc * 18, y - th, sc * 36, th);
      ctx.rect(x - ww, y - th, ww * 2, th);
      ctx.fill('evenodd');
      return;
    }
    var flip = (seg.index & 1) ? -1 : 1;
    var hs = seg.tun === 3 ? 0.72 : 1;          // 해안 곶은 조금 낮게
    var sx = sc * flip, sy = sc * hs;
    var hwm = ww / sc;                          // 구멍 반폭(m)
    // 1) 뒤 능선 (그늘색) 2) 앞 산자락 3) 입구 둘레 깎은 비탈(밝은 바위) — 모두 구멍은 뺀다
    ctx.fillStyle = pal.faceD[fs];
    ctx.beginPath(); mtPath(ctx, MT_BACK, x, y, sx, sy); ctx.rect(x - ww, y - th, ww * 2, th); ctx.fill('evenodd');
    ctx.fillStyle = pal.face[fs];
    ctx.beginPath(); mtPath(ctx, MT_FRONT, x, y, sx, sy); ctx.rect(x - ww, y - th, ww * 2, th); ctx.fill('evenodd');
    ctx.fillStyle = pal.faceL[fs];
    ctx.beginPath();
    ctx.moveTo(x - (hwm + 11) * sc, y);
    ctx.lineTo(x - (hwm + 3) * sc, y - (TUN_H + 6) * sc);
    ctx.lineTo(x + (hwm + 3) * sc, y - (TUN_H + 6) * sc);
    ctx.lineTo(x + (hwm + 11) * sc, y);
    ctx.closePath();
    ctx.rect(x - ww, y - th, ww * 2, th);
    ctx.fill('evenodd');
    if (fxLevel >= 1 && sc > 0.25) {
      // 나무(산: 침엽수 톱니, 해안: 낮은 덤불)를 앞 산자락 능선을 따라
      ctx.fillStyle = pal.veg[fs];
      ctx.beginPath();
      var tall = seg.tun === 3 ? 2.2 : 5, step = seg.tun === 3 ? 5 : 4;
      for (var i = 0; i < MT_FRONT.length - 2; i += 2) {
        var ax = MT_FRONT[i], ay = MT_FRONT[i + 1], bx = MT_FRONT[i + 2], by = MT_FRONT[i + 3];
        var len = Math.abs(bx - ax);
        for (var t = 0; t < len; t += step) {
          var px = ax + (bx - ax) * t / len, py = ay + (by - ay) * t / len - 0.5;
          var hh = tall * (0.7 + ((i * 7 + t * 3) % 5) * 0.12);
          ctx.moveTo(x + (px - step * 0.55) * sx, y - py * sy);
          ctx.lineTo(x + px * sx, y - (py + hh) * sy);
          ctx.lineTo(x + (px + step * 0.55) * sx, y - py * sy);
        }
      }
      ctx.fill();
    }
    // 콘크리트 갱문(테두리)
    var fw = sc * 0.9, fh = sc * 1.1;
    ctx.fillStyle = pal.frame[fs];
    ctx.beginPath();
    ctx.rect(x - ww - fw, y - th - fh, (ww + fw) * 2, th + fh);
    ctx.rect(x - ww, y - th, ww * 2, th);
    ctx.fill('evenodd');
  }

  // 다리 세그먼트의 물·계곡(노면보다 drop m 낮게), 반대편 둑
  // 다리 끝에서 가운데로 갈수록 땅이 내려간다 (계곡은 60m 에 걸쳐 22m, 물은 10m 에 걸쳐 6m): 양쪽 비탈이 보인다
  function bridgeDrop(seg, k) {
    var deep = seg.br === 2;
    var D = deep ? 22 : 6, R = deep ? 30 : 5;
    var e = k < seg.stN - k ? k : seg.stN - k;
    if (e >= R) return D;
    if (e <= 0) return 0;
    var t = e / R;
    return D * t * t * (3 - 2 * t);
  }
  function hash01(i) {
    var h = Math.imul(i | 0, 2654435761) ^ 0x5bd1e995;
    h = Math.imul(h ^ (h >>> 15), 2246822519);
    return ((h ^ (h >>> 13)) >>> 0) / 4294967296;
  }

  // 다리 세그먼트의 물·계곡(노면보다 낮게), 반대편 둑
  function drawBridgeUnder(ctx, d, seg, pal, fs, mood) {
    var SC = V.sc, Y = V.y;
    var dr1 = bridgeDrop(seg, seg.stK), dr2 = bridgeDrop(seg, seg.stK + 1);
    var wy1 = Math.floor(Y[d] + SC[d] * dr1), wy2 = Math.floor(Y[d + 1] + SC[d + 1] * dr2);
    var nxt = V.seg[d + 1];
    if (!nxt || !nxt.br) {
      // 다리 끝 너머 둑 (지역이 바뀌어 다리가 일찍 끝났을 때 땅과 낮춘 바닥 사이)
      ctx.fillStyle = pal.side[fs];
      var yt = Math.floor(Y[d + 1]);
      if (wy2 > yt) ctx.fillRect(0, yt, W, wy2 - yt);
    }
    if (wy2 >= H || wy1 <= wy2) return;
    var wb = (seg.index >> 1) & 1;
    var f2 = fs >> 1;                   // 물·계곡은 낮은 각도로 멀리 보이므로 안개를 절반만 (계곡은 1/4)
    if (seg.br === 2) f2 = fs >> 2;
    if (seg.br === 2) {
      // 계곡: 비탈(초록 바위) → 바닥(더 깊은 아지랑이) 가운데 강, 드문드문 바위
      var e = seg.stK < seg.stN - seg.stK ? seg.stK : seg.stN - seg.stK;
      var mid = Math.abs(seg.stK - (seg.stN >> 1));
      if (e < 30) ctx.fillStyle = pal.faceD[f2];
      else if (mid < 7) ctx.fillStyle = pal.wat[3][wb][f2 + 2];
      else ctx.fillStyle = pal.wat[2][wb][f2 + 2];
      ctx.fillRect(0, wy2, W, (wy1 > H ? H : wy1) - wy2);
      if (fxLevel >= 1 && e >= 30 && mid >= 7 && wy1 - wy2 >= 1) {
        var r = hash01(seg.index);
        if (r < 0.5) {
          ctx.fillStyle = pal.faceD[f2 + 2];
          var rw = Math.max(1, SC[d] * 3), rh = Math.max(1, SC[d] * 1.2);
          var rx = V.x[d] + (r * 2 - 0.5) * SC[d] * 60;
          ctx.fillRect(rx, wy1 - rh, rw, rh);
          ctx.fillRect(V.x[d] - (hash01(seg.index + 7) - 0.2) * SC[d] * 70, wy1 - rh * 0.8, rw * 0.7, rh * 0.8);
        }
      }
      return;
    }
    ctx.fillStyle = pal.wat[seg.br][wb][f2];
    ctx.fillRect(0, wy2, W, (wy1 > H ? H : wy1) - wy2);
  }

  // 다리 위: 난간(품질 0 = 막힌 낮은 벽), 기둥, 트러스
  function drawBridgeRails(ctx, d, seg, pal, fs, detail, lvl) {
    var X = V.x, Y = V.y, SW = V.w, SC = V.sc;
    var LW = getPhysics().LANE_W;
    var x1 = X[d], x2 = X[d + 1], y1 = Math.floor(Y[d]), y2 = Math.floor(Y[d + 1]);
    var e1 = SW[d] + SC[d] * RAIL_M * LW, e2 = SW[d + 1] + SC[d + 1] * RAIL_M * LW;
    var k1 = SC[d], k2 = SC[d + 1];
    if (lvl <= 0 || d >= detail) {
      ctx.fillStyle = pal.post[fs];
      band(ctx, x1 - e1, y1, 0, k1 * 0.7, x2 - e2 + 0.5, y2, 0, k2 * 0.7);
      band(ctx, x1 + e1, y1, 0, k1 * 0.7, x2 + e2 - 0.5, y2, 0, k2 * 0.7);
    } else {
      ctx.fillStyle = pal.frame[fs];
      band(ctx, x1 - e1, y1, 0, k1 * 0.45, x2 - e2 + 0.5, y2, 0, k2 * 0.45);
      band(ctx, x1 + e1, y1, 0, k1 * 0.45, x2 + e2 - 0.5, y2, 0, k2 * 0.45);
      ctx.fillStyle = pal.rail[fs];
      band(ctx, x1 - e1, y1, k1 * 1.0, k1 * 1.12, x2 - e2 + 0.5, y2, k2 * 1.0, k2 * 1.12);
      band(ctx, x1 + e1, y1, k1 * 1.0, k1 * 1.12, x2 + e2 - 0.5, y2, k2 * 1.0, k2 * 1.12);
      if ((seg.index & 1) === 0) {
        ctx.fillStyle = pal.post[fs];
        var pw = Math.max(1, k1 * 0.12);
        ctx.fillRect(x1 - e1 - pw / 2, y1 - k1 * 1.1, pw, k1 * 0.65);
        ctx.fillRect(x1 + e1 - pw / 2, y1 - k1 * 1.1, pw, k1 * 0.65);
      }
    }
    if (seg.br === 2 && lvl >= 1 && d < detail) {
      // 계곡 트러스: 위 현재(4.6m), 4칸마다 수직재와 사재
      var TH = 4.6;
      ctx.fillStyle = pal.steel[fs];
      band(ctx, x1 - e1, y1, k1 * (TH - 0.35), k1 * TH, x2 - e2 + 0.5, y2, k2 * (TH - 0.35), k2 * TH);
      band(ctx, x1 + e1, y1, k1 * (TH - 0.35), k1 * TH, x2 + e2 - 0.5, y2, k2 * (TH - 0.35), k2 * TH);
      if (seg.index % 4 === 0) {
        var vw = Math.max(1, k1 * 0.3);
        ctx.fillRect(x1 - e1 - vw / 2, y1 - k1 * TH, vw, k1 * TH);
        ctx.fillRect(x1 + e1 - vw / 2, y1 - k1 * TH, vw, k1 * TH);
        var d4 = d + 4;
        if (d4 <= V.n && SC[d4] > 0) {
          var e4 = SW[d4] + SC[d4] * RAIL_M * LW, y4 = Math.floor(Y[d4]);
          ctx.strokeStyle = pal.steel[fs];
          ctx.lineWidth = Math.max(1, k1 * 0.22);
          ctx.beginPath();
          ctx.moveTo(x1 - e1, y1); ctx.lineTo(X[d4] - e4, y4 - SC[d4] * TH);
          ctx.moveTo(x1 + e1, y1); ctx.lineTo(X[d4] + e4, y4 - SC[d4] * TH);
          ctx.stroke();
        }
      }
    }
  }

  // 사장교 주탑 (스프라이트 차례에 그린다: 차와 앞뒤가 맞게)
  function drawTower(ctx, prop, sx, sy, scale) {
    var k = scale * 240;
    if (k < 0.15) return;
    var LW = getPhysics().LANE_W, half = V ? V.half : 1.5;
    var pal = palette(getRegion(), getMood());
    var fs = fogStep(prop.z - (V ? V.camZ : 0));
    var legX = (half * LW + 2.2) * k, legW = Math.max(1, 1.6 * k), TH = 52;
    var top = sy - TH * k;
    var bot = sy < curClip ? sy : curClip;
    if (bot <= top) return;
    ctx.fillStyle = pal.frame[fs];
    // 양쪽 기둥은 위로 갈수록 안쪽으로 모인다 (A 자)
    for (var s = -1; s <= 1; s += 2) {
      ctx.beginPath();
      ctx.moveTo(sx + s * (legX + legW), bot);
      ctx.lineTo(sx + s * legX * 0.42 + s * legW * 0.5, top);
      ctx.lineTo(sx + s * legX * 0.42 - s * legW * 0.5, top);
      ctx.lineTo(sx + s * (legX - legW * 0.2), bot);
      ctx.closePath();
      ctx.fill();
    }
    var cb = sy - TH * 0.62 * k;
    if (cb < bot) ctx.fillRect(sx - legX * 0.7, cb, legX * 1.4, Math.max(1, 1.4 * k));
    ctx.fillRect(sx - legX * 0.45, top, legX * 0.9, Math.max(1, 2.2 * k));
    // 케이블 (품질 2: 앞뒤 4가닥, 1: 2가닥, 0: 없음)
    var nc = fxLevel >= 2 ? 4 : fxLevel >= 1 ? 2 : 0;
    if (nc && k > 0.4) {
      ctx.strokeStyle = pal.rail[fs];
      ctx.lineWidth = 1;
      ctx.beginPath();
      var xl = half + RAIL_M * 0.7;
      for (var c = 1; c <= nc; c++) {
        var dz = c * (48 / nc);
        var ay = top + (c - 1) * 1.2 * k;
        for (var dir = -1; dir <= 1; dir += 2) {
          var pz = prop.z + dir * dz;
          if (V && pz <= V.camZ + 1) continue;
          for (var s2 = -1; s2 <= 1; s2 += 2) {
            var p = projTo(P1, s2 * xl, 0, pz, 0);
            if (!p) continue;
            ctx.moveTo(sx + s2 * legX * 0.42, ay);
            ctx.lineTo(p.x, p.y - p.scale * 240 * 1.1);
          }
        }
      }
      ctx.stroke();
    }
    // 밤: 꼭대기 항공 장애등
    if (isNightLike() && k > 0.3) {
      var L1 = lightRec(); L1.k = 'tail'; L1.x = sx - legX * 0.42; L1.y = top; L1.r = Math.max(1.2, k * 0.8); L1.brake = false;
      var L2 = lightRec(); L2.k = 'tail'; L2.x = sx + legX * 0.42; L2.y = top; L2.r = Math.max(1.2, k * 0.8); L2.brake = false;
    }
  }

  function drawRoad(ctx, segments) {
    var laneCount = getLaneCount();
    var mood = getMood();
    var lvl = fxLevel;
    V = DD.Road && DD.Road.buildView ? DD.Road.buildView(DRAW_SEGS[2 - lvl] || 200) : null;
    if (!V || !V.n) { roadDrawnCount = 0; return; }
    var n = V.n, X = V.x, Y = V.y, SW = V.w, vis = V.vis, segs = V.seg;
    var camZ = V.camZ;
    var detail = DETAIL_SEGS[2 - lvl] || 200;
    var SC = V.sc, LWd = getPhysics().LANE_W;
    // 터널: 카메라가 터널 안인지, 앞쪽 첫 경계(입구·출구), 세그먼트별 입구 번호
    var camTun = segs[0].tun ? 1 : 0;
    var bnd = -1;
    for (var q = 0; q < n; q++) {
      var sq = segs[q];
      if (sq.tun) {
        tunRS[q] = (q > 0 && segs[q - 1].tun) ? tunRS[q - 1] : q;
        var wwq = SC[q] > 0 ? SC[q] * (V.half + TUN_M) * LWd : 1e9;
        if (tunRS[q] === q) { tunWinL[q] = X[q] - wwq; tunWinR[q] = X[q] + wwq; }
        else {
          tunWinL[q] = Math.max(tunWinL[q - 1], X[q] - wwq);
          tunWinR[q] = Math.min(tunWinR[q - 1], X[q] + wwq);
        }
      }
      if (bnd < 0 && q > 0 && (sq.tun ? 1 : 0) !== camTun && SC[q] > 0) bnd = q;
    }
    // 시야 끝까지 터널이면, 안개로 완전히 어두워지는 곳(약 216m)에서 관을 막고 그 너머는 그리지 않는다
    var tEnd = n;
    while (tEnd > 0 && segs[tEnd - 1].tun) tEnd--;
    tunCapD = n - 1;
    if (tEnd < n) {
      for (var qc = tEnd; qc < n - 1; qc++) {
        if (tunFog(segs[qc].z - camZ) === TUN_FOG - 1) { tunCapD = qc; break; }
      }
    }
    TB.on = bnd >= 0;
    if (TB.on) { TB.d = bnd; TB.enter = !camTun; holeAt(bnd, TB); }
    if (camTun && !camTunPrev) tunEntry = 1;
    if (!camTun && camTunPrev && mood !== 'night' && DD.State.phase === 'playing') tunExitFlash = 1;
    camTunPrev = camTun;
    tunK += (camTun - tunK) * Math.min(1, frameDt * 6);
    if (tunK < 0.001) tunK = 0;
    tunEntry = Math.max(0, tunEntry - frameDt / 1.4);
    tunExitFlash = Math.max(0, tunExitFlash - frameDt / 0.9);
    // 터널 깊숙이(출구가 시야에 없음)면 다음 프레임은 하늘·배경을 건너뛴다 (관이 화면을 다 덮는다)
    skipSky = !!camTun && !TB.on;
    tunLightN = 0;
    // 지평선 아래 바탕 (내리막 너머로 길이 내려가 보일 때 드러나는 먼 땅)
    var farPal = palette(getRegion(), mood);
    if (!skipSky) {
      // 다리 위면 먼 바탕도 그 다리 아래 풍경(바다·강·계곡) 색으로
      var s0 = segs[1] || segs[0];
      ctx.fillStyle = s0.br ? palette(s0.region || 'city', mood).wat[s0.br][0][9] : farPal.far;
      ctx.fillRect(0, HORIZON - 2, W, H - HORIZON + 2);
    }
    var drawnCount = 0;
    var clipE = -1;
    for (var d = n - 1; d >= 0; d--) {
      var seg = segs[d];
      if (seg.tun) {
        if (SC[d] <= 0 || SC[d + 1] <= 0 || d > tunCapD) continue;
        var own = camTun && tunRS[d] === 0;
        if (!own) {
          // 바깥에서 보이는 터널: 입구 구멍 안으로만
          var e0 = tunRS[d];
          if (clipE !== e0) { if (clipE >= 0) ctx.restore(); clipHole(ctx, holeAt(e0, HOLE)); clipE = e0; }
        }
        drawTunnelSeg(ctx, d, seg, laneCount, detail, lvl);
        if (!own && d === tunRS[d]) { ctx.restore(); clipE = -1; drawPortal(ctx, d, seg, mood); }
        drawnCount++;
        continue;
      }
      if (clipE >= 0) { ctx.restore(); clipE = -1; }
      if (!vis[d]) continue;
      // y 를 정수로 맞춰야 이웃 세그먼트 사이에 안티앨리어싱 틈(가로 줄)이 생기지 않는다
      var y1 = Math.floor(Y[d]), y2 = Math.floor(Y[d + 1]);
      if (y2 >= H || y1 < 0 || y1 <= y2) continue;
      var x1 = X[d], x2 = X[d + 1], w1 = SW[d], w2 = SW[d + 1];
      var pal = palette(seg.region || 'city', mood);
      var band = (Math.floor(seg.index / 3) & 1);
      var fs = fogStep(seg.z - camZ);
      var yb = y1 > H ? H : y1;
      if (seg.br) {
        drawBridgeUnder(ctx, d, seg, pal, fs, mood);
        // 다리 바닥판 (난간까지)
        var de1 = w1 + SC[d] * RAIL_M * LWd, de2 = w2 + SC[d + 1] * RAIL_M * LWd;
        ctx.fillStyle = pal.frame[fs];
        quad(ctx, x1, y1, de1, x2, y2, de2);
      } else {
        ctx.fillStyle = pal.g[band][fs];
        ctx.fillRect(0, y2, W, yb - y2);
      }
      if (d < detail && !seg.br) {
        // 갓길(지역 색) → 연석(빨강·흰 띠) → 노면
        var e1 = w1 * 1.12, e2 = w2 * 1.12;
        ctx.fillStyle = pal.side[fs];
        quad(ctx, x1, y1, e1 + w1 * 0.05, x2, y2, e2 + w2 * 0.05);
        ctx.fillStyle = pal.c[band][fs];
        quad(ctx, x1, y1, w1 * 1.07, x2, y2, w2 * 1.07);
      }
      ctx.fillStyle = pal.r[band][fs];
      quad(ctx, x1, y1, w1, x2, y2, w2);
      if (d < detail && laneCount > 1 && (seg.index % 6) < 2) {
        ctx.fillStyle = pal.lane[fs];
        var lw1 = Math.max(0.5, w1 * 0.018), lw2 = Math.max(0.5, w2 * 0.018);
        for (var lane = 1; lane < laneCount; lane++) {
          var f = (lane - laneCount / 2) / V.half;
          quad(ctx, x1 + f * w1, y1, lw1, x2 + f * w2, y2, lw2);
        }
      }
      if (d < detail) {
        // 가장자리 흰 실선
        ctx.fillStyle = pal.lane[fs];
        var ew1 = Math.max(0.5, w1 * 0.02), ew2 = Math.max(0.5, w2 * 0.02);
        quad(ctx, x1 - w1 * 0.95, y1, ew1, x2 - w2 * 0.95, y2, ew2);
        quad(ctx, x1 + w1 * 0.95, y1, ew1, x2 + w2 * 0.95, y2, ew2);
      }
      if (seg.br) drawBridgeRails(ctx, d, seg, pal, fs, detail, lvl);
      drawnCount++;
    }
    if (clipE >= 0) ctx.restore();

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

  // 스프라이트 기록은 풀에서 재사용한다. 각 스프라이트는 투영표의 세그먼트 번호(vi)를 갖고, 그 세그먼트의 가림 높이로 잘라 그린다.
  var sprPool = [];
  var sprList = [];
  var curClip = H;
  function sprByDzDesc(a, b) { return b.dz - a.dz; }

  function pushSprite(n, type, data, z, dz, xLane, vi) {
    var r = sprPool[n];
    if (!r) { r = sprPool[n] = { type: '', data: null, z: 0, dz: 0, xLane: 0, seg: -1 }; }
    r.type = type; r.data = data; r.z = z; r.dz = dz; r.xLane = xLane; r.seg = vi;
    sprList[n] = r;
  }

  // 아래쪽이 clip 보다 내려가면(언덕 뒤) 그만큼 잘라서 그린다
  function blit(ctx, img, dx, dy, w, h) {
    if (dy + h <= curClip) { ctx.drawImage(img, dx, dy, w, h); return; }
    var vh = curClip - dy;
    if (vh < 1) return;
    var sh = img.height * vh / h;
    if (sh < 1) return;
    ctx.drawImage(img, 0, 0, img.width, sh, dx, dy, w, vh);
  }

  function drawSprites(ctx, segments, trafficCars, phase) {
    if (!V || !V.n) return;
    var camZ = V.camZ;
    var playerZ = DD.State.playerZ;
    var count = 0;
    var vi;

    for (var t = 0; t < trafficCars.length && count < MAX_TRAFFIC; t++) {
      var car = trafficCars[t];
      if (!car.active) continue;
      if (car.z - playerZ < -1) continue;
      vi = DD.Road.viewIndex(car.z);
      if (vi < 0) continue;
      pushSprite(count, 'traffic', car, car.z, car.z - camZ, car.x, vi);
      count++;
    }

    var drawItems = (phase === 'playing');
    var halfW = V.half;
    var segs = V.seg;
    for (var i = 0; i < V.n && count < MAX_SPRITES; i++) {
      var seg = segs[i];
      var dz = seg.z - camZ;
      if (dz <= 0.5) continue;
      var items = seg.items;
      if (drawItems && items) {
        for (var it = 0; it < items.length && count < MAX_SPRITES; it++) {
          var item = items[it];
          if (!item.active || item.collected) continue;
          pushSprite(count, 'item', item, seg.z, dz, item.x_lane, i);
          count++;
        }
      }
      var props = seg.props;
      if (!props) continue;
      for (var p = 0; p < props.length && count < MAX_SPRITES; p++) {
        var prop = props[p];
        if (!prop.active) continue;
        var pxl = prop.side ? prop.side * (halfW + prop.off) : prop.x_lane;
        pushSprite(count, 'prop', prop, seg.z, dz, pxl, i);
        count++;
      }
    }

    sprList.length = count;
    sprList.sort(sprByDzDesc);

    // 앞쪽 첫 터널 경계 너머의 스프라이트는 그 구멍 안으로만 (먼 것부터 그리므로 앞부분에 모여 있다)
    var holeDone = !TB.on, holeClip = false;
    for (var sp = 0; sp < count; sp++) {
      var spr = sprList[sp];
      if (!holeDone) {
        if (spr.seg >= TB.d) {
          if (!holeClip) { clipHole(ctx, TB); holeClip = true; }
        } else {
          finishHole(ctx, holeClip); holeClip = false; holeDone = true;
        }
      }
      var pp = projTo(P0, spr.xLane, 0, spr.z, 0);
      if (!pp) continue;
      curClip = V.clip[spr.seg];
      var scale = pp.scale;
      var sx = Math.floor(pp.x);
      var sy = Math.floor(pp.y);
      if (sy > H + 400) continue;

      collectLight(spr, sx, sy, scale);
      if (spr.type === 'prop') {
        drawProp(ctx, spr.data, sx, sy, scale);
      } else if (spr.type === 'item') {
        drawItem(ctx, spr.data, sx, sy, scale);
      } else if (spr.type === 'traffic') {
        drawTraffic(ctx, spr.data, sx, sy, scale);
      }
    }
    if (!holeDone) finishHole(ctx, holeClip);
    curClip = H;
    for (var q = 0; q < count; q++) { sprList[q].data = null; }
  }

  // 구멍 색 보정: 낮에 바깥에서 본 터널 안은 어둡게, 터널 안에서 본 출구는 눈부시게
  function finishHole(ctx, clipped) {
    var m = getMood();
    var a = 0, col = null;
    if (m !== 'night') {
      if (TB.enter) { a = 0.38; col = '#000'; }
      else if (tunK > 0.05) { a = 0.3 * tunK; col = '#fffbea'; }
    }
    if (a > 0) {
      if (!clipped) { clipHole(ctx, TB); clipped = true; }
      ctx.globalAlpha = a;
      ctx.fillStyle = col;
      ctx.fillRect(TB.x0, TB.y0, TB.x1 - TB.x0, TB.y1 - TB.y0);
      ctx.globalAlpha = 1;
    }
    if (clipped) ctx.restore();
  }

  function drawProp(ctx, prop, sx, sy, scale) {
    var type = prop.type;
    if (type === 'prop_tower') { drawTower(ctx, prop, sx, sy, scale); return; }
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
      if (dx + w < 0 || dx > W || dy + h < 0 || dy > H || dy >= curClip) return;
      blit(ctx, img, dx, dy, w, h);
    } else {
      var dx2 = sx - Math.floor(w / 2);
      var dy2 = sy - h;
      if (dx2 + w < 0 || dx2 > W || dy2 + h < 0 || dy2 > H || dy2 >= curClip) return;
      ctx.fillStyle = shortName === 'cone' ? '#ff6600' : shortName === 'barrier' ? '#ffcc00' : '#4a7a4a';
      ctx.fillRect(dx2, dy2, w, h);
    }

    if (shortName === 'sign' && sy - h * 0.4 < curClip) {
      drawSignText(ctx, sx, sy, w, h, prop);
    }
  }

  function drawSignText(ctx, sx, sy, w, h, prop) {
    if (w < (prop && prop.label ? 16 : 40)) return;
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
    if (prop && prop.label) { line1 = prop.label; line2 = prop.label2 || ''; }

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
      if (dx + w < 0 || dx > W || dy + h < 0 || dy > H || dy >= curClip) return;
      blit(ctx, img, dx, dy, w, h);
    } else {
      var dx2 = sx - Math.floor(w / 2);
      var dy2 = sy - h;
      if (dx2 + w < 0 || dx2 > W || dy2 + h < 0 || dy2 > H || dy2 >= curClip) return;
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
      if (dx + w < 0 || dx > W || dy + h < 0 || dy > H || dy >= curClip) return;
      blit(ctx, img, dx, dy, w, h);
      drawCarLamps(ctx, car, sx, sy, w, h);
    } else {
      var dx2 = sx - Math.floor(w / 2);
      var dy2 = sy - h;
      if (dx2 + w < 0 || dx2 > W || dy2 + h < 0 || dy2 > H || dy2 >= curClip) return;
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

  // 브레이크등(감속 중)과 방향지시등(차선 바꾸기 전 0.9초부터, 2Hz 깜빡임)
  function drawCarLamps(ctx, car, sx, sy, w, h) {
    if (w < 6) return;
    var ly = sy - h * 0.38;
    if (ly > curClip) return;
    var lw = Math.max(1, Math.round(w * 0.1)), lh = Math.max(1, Math.round(h * 0.07));
    if (car.braking) {
      ctx.fillStyle = '#ff2414';
      ctx.fillRect(Math.round(sx - w * 0.36), Math.round(ly - lh / 2), lw, lh);
      ctx.fillRect(Math.round(sx + w * 0.36 - lw), Math.round(ly - lh / 2), lw, lh);
      if (w > 30) { ctx.fillStyle = '#ffd0c0'; ctx.fillRect(Math.round(sx - w * 0.36 + lw * 0.3), Math.round(ly - lh * 0.2), Math.max(1, lw * 0.4), Math.max(1, lh * 0.4)); ctx.fillRect(Math.round(sx + w * 0.36 - lw * 0.7), Math.round(ly - lh * 0.2), Math.max(1, lw * 0.4), Math.max(1, lh * 0.4)); }
    }
    if (car.blinkDir && (Math.floor((DD.State.time || 0) * 4) & 1) === 0) {
      var bx = car.blinkDir > 0 ? sx + w * 0.47 - lw : sx - w * 0.47;
      var bw = Math.max(2, lw), bh = Math.max(2, Math.round(lh * 1.3));
      ctx.fillStyle = '#ffb000';
      ctx.fillRect(Math.round(bx), Math.round(ly - bh / 2), bw, bh);
      ctx.fillRect(Math.round(bx), Math.round(sy - h * 0.82), bw, Math.max(1, bh >> 1));   // 옆 거울 쪽 깜빡이
      var L = lightRec(); L.k = 'amber'; L.x = bx + bw / 2; L.y = ly; L.r = Math.max(1.5, w * 0.08);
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

    // 핸들을 꺾는 정도(조향 속도)만큼 부드럽게 기운다 (예전엔 누르는 순간 ±0.15 로 튀었다)
    var steerAngle = lean;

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

  // 칼치기 순간: 지나간 쪽 화면 가장자리에 바람 줄기 (초근접이면 노란 빛을 섞는다)
  function drawPassEffect(ctx) {
    if (passFlash <= 0) return;
    var k = passFlash;
    var side = passFlashSide;
    var px = PLAYER_SCREEN_X;
    var py = PLAYER_SCREEN_Y;
    var pw = Math.floor(W * 0.17);
    var ph = Math.floor(pw * (PLAYER_SPRITE_H / PLAYER_SPRITE_W));
    // 차 옆으로 소실점을 향해 뻗는 바람 줄기 (예전의 가로 막대 세 줄은 공중에 뜬 것처럼 보였다)
    ctx.strokeStyle = passSuper ? 'rgba(255,225,110,' + (0.85 * k).toFixed(2) + ')' : 'rgba(255,255,255,' + (0.7 * k).toFixed(2) + ')';
    ctx.lineWidth = 1;
    var startX = side > 0 ? px + Math.floor(pw / 2) + 2 : px - Math.floor(pw / 2) - 2;
    var vx = W / 2, vy = HORIZON + 6;
    ctx.beginPath();
    for (var i = 0; i < 4; i++) {
      var sx0 = startX + side * i * 7, sy0 = py - 4 - i * 9;
      var t0 = 0.08 + (1 - k) * 0.5, t1 = t0 + 0.22;
      ctx.moveTo(sx0 + (vx - sx0) * t0, sy0 + (vy - sy0) * t0);
      ctx.lineTo(sx0 + (vx - sx0) * t1, sy0 + (vy - sy0) * t1);
    }
    ctx.stroke();
    if (fxLevel < 1 || reduceMotion) return;
    // 화면 가장자리 줄기 (지나간 쪽만)
    ctx.lineWidth = 1;
    ctx.strokeStyle = 'rgba(255,255,255,' + (0.5 * k).toFixed(2) + ')';
    ctx.beginPath();
    var ex = side > 0 ? W : 0;
    for (var e = 0; e < 6; e++) {
      var ey = HORIZON + 10 + e * 24;
      var elen = (24 + ((e * 37) % 20)) * (0.6 + (1 - k));
      ctx.moveTo(ex, ey);
      ctx.lineTo(ex - side * elen, ey + 3);
    }
    ctx.stroke();
  }

  // 슬립스트림: 앞차 뒤에 붙어 있으면 차 양옆으로 흐르는 바람 줄
  var draftT = 0;
  function drawDraft(ctx) {
    var d = DD.State.draft || 0;
    if (d < 0.15 || fxLevel < 1 || reduceMotion) return;
    var pw = Math.floor(W * 0.17);
    ctx.strokeStyle = 'rgba(190,230,255,' + (0.45 * d).toFixed(2) + ')';
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (var i = 0; i < 8; i++) {
      var ph = (draftT * 3 + i * 0.137) % 1;
      var side = (i & 1) ? 1 : -1;
      var x0 = PLAYER_SCREEN_X + side * (pw * 0.55 + (i % 3) * 5);
      var y0 = HORIZON + 40 + ph * (PLAYER_SCREEN_Y - HORIZON - 40);
      ctx.moveTo(x0 + side * ph * 30, y0);
      ctx.lineTo(x0 + side * (ph * 30 + 4 + ph * 10), y0 + 10 + ph * 24);
    }
    ctx.stroke();
    if (DD.State.slingshot > 0) {
      ctx.fillStyle = 'rgba(120,220,255,0.9)';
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
      var y = Math.floor(vr() * H);
      var len = 30 + Math.floor(vr() * 40);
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

    if (mood === 'rain' && tunK < 0.3) {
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
        drop.x = Math.floor(vr() * W);
      }
      if (drop.x < 0) drop.x = W;
    }
  }

  // 배경은 길이 굽을 때만 옆으로 흐른다 (곧은 길에서 속도에 따라 흐르던 것은 틀린 표현이라 뺐다).
  // 굽은 길의 실제 방향 전환 속도(속도 ÷ 반지름)를 화면 픽셀로 바꾼 값. 먼 층은 덜, 가까운 층은 더 움직인다(시차).
  var bgNear = 0;
  function updateBgOffset(dt) {
    var S = DD.State;
    var seg = DD.Road && DD.Road.segmentAt ? DD.Road.segmentAt(S.playerZ) : null;
    var curve = seg ? seg.curve : 0;
    var K = (DD.Road && DD.Road.K_CURVE) || 0.0044;
    var segLen = (DD.Road && DD.Road.SEG_LEN) || 2;
    var v = (S.speed || 0) / 3.6;
    // 방향 전환 속도(rad/s) = v × curve × K / segLen² , 화면 1rad ≈ D×240 px
    var yaw = v * curve * K / (segLen * segLen);
    var px = yaw * getPhysics().D * 240 * dt;
    bgOffset += px * 0.7;
    bgNear += px;
    if (bgOffset > 1e7 || bgOffset < -1e7) bgOffset = 0;
    if (bgNear > 1e7 || bgNear < -1e7) bgNear = 0;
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
  var G_AMBER = null;
  var G_MASK = null, G_RED = null, G_LAMP = null, G_WHITE = null, G_SHADOW = null;
  var vignetteCv = null, flameFrames = [];
  var BEAM_Z = [1.2, 4, 8, 14, 22, 32, 44, 58];
  var nitroK = 0, fovScale = 1, fovVel = 0, nitroLines = [];
  var shakeT = 0, shakeAmp = 0, lastFrameT = 0, animT = 0;
  var speedPct = 0, roll = 0, lean = 0, crashFlash = 0;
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
    G_AMBER = makeGlow(32, 255, 170, 20, 0.5);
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
      nitroLines.push({ a: vr() * Math.PI * 2, r: vr(), l: 0.07 + vr() * 0.12 });
    }
    if (DD.Bus && DD.Bus.on) {
      DD.Bus.on('nitro:start', function () { addShake(2.2, 0.35); fovVel -= 0.9; });
      // 시험용 지역 강제 전환: 배경을 겹쳐 바꾸지 않고 바로 새 지역으로 (이전 지역 배경이 남아 보이던 문제)
      DD.Bus.on('region:forced', function () { bgFade = 0; bgPrevR = null; bgCurR = null; });
      DD.Bus.on('crash', function (p) {
        var major = p && (p.type === 'major' || p.kind === 'major');
        addShake(major ? 4 : 2, major ? 0.45 : 0.25);
        if (major && !reduceMotion) crashFlash = 0.1;
      });
      // 길 밖(풀·모래)을 달리면 낮게 덜컹거린다
      DD.Bus.on('player:offroad', function () { addShake(1.1, 0.3); });
    }
  }

  function addShake(amp, dur) {
    shakeAmp = Math.max(shakeAmp, amp);
    shakeT = Math.max(shakeT, dur);
  }

  // 터널 안도 밤처럼 미등·전조등이 의미가 있다
  function isNightLike() {
    var m = getMood();
    return m === 'night' || tunK > 0.3;
  }

  // 어둠 세기. 터널 안이면 들어간 직후 더 어둡다가(눈이 적응) 조금 밝아진다. 그라디언트 캐시가 늘지 않게 0.05 단위로
  function nightAmbient() {
    var m = getMood();
    var a = m === 'night' ? 0.82 : 0;
    if (tunK > 0.01) {
      var t = tunK * (0.5 + 0.28 * tunEntry);
      if (t > a) a = t;
    }
    return Math.round(a * 20) / 20;
  }
  var ambStr = [];
  function ambientFill(a) {
    var q = Math.round(a * 20);
    var s0 = ambStr[q];
    if (!s0) s0 = ambStr[q] = 'rgba(4,6,24,' + (q / 20 * 0.67).toFixed(3) + ')';
    return s0;
  }
  // 낮에 터널 안에서 출구가 보이면 어둠 층에서 그 구멍은 뺀다
  function exitHoleLit() {
    return TB.on && !TB.enter && tunK > 0.05 && getMood() !== 'night';
  }

  // 프레임마다 호출: 니트로 강도·시야(FOV) 스프링·흔들림·속도선 갱신
  function updateFx(dt) {
    animT += dt;
    var on = DD.State.nitroActive ? 1 : 0;
    nitroK += (on - nitroK) * Math.min(1, dt * (on ? 6 : 2.2));
    // 속도감 (2026-11 R4): 빠를수록 시야가 조금 넓어지고(최고속도에서 7%), 니트로면 14% 더
    var S0 = DD.State;
    var sp = clamp((S0.speed || 0) / (S0.carMaxSpeed || 200), 0, 1.5);
    speedPct = sp;
    var target = 1 - 0.14 * on - (reduceMotion ? 0 : 0.07 * sp);
    // 카메라가 노면을 따라 3Hz 로 살짝 흔들린다 (가장 낮은 품질에서는 생략)
    S0.camBob = (fxLevel > 0 && !reduceMotion && S0.phase === 'playing') ? Math.sin(animT * Math.PI * 6) * 0.03 * sp : 0;
    // 굽은 길에서 화면이 안쪽으로 기운다 (최고 품질에서만)
    var segR = DD.Road && DD.Road.segmentAt ? DD.Road.segmentAt(S0.playerZ) : null;
    var rollT = (fxLevel >= 2 && !reduceMotion && S0.phase === 'playing' && segR) ? clamp(-segR.curve * Math.min(sp, 1.2) * 0.005, -0.03, 0.03) : 0;
    roll += (rollT - roll) * Math.min(1, dt * 3);
    var steerN = S0.steerN || 0;
    lean += (steerN * 0.1 - lean) * Math.min(1, dt * 10);
    if (crashFlash > 0) crashFlash = Math.max(0, crashFlash - dt);
    fovVel += ((target - fovScale) * 120 - fovVel * 14) * dt;
    fovScale += fovVel * dt;
    if (fovScale < 0.75) fovScale = 0.75;
    if (fovScale > 1.1) fovScale = 1.1;
    DD.State.fovScale = fovScale;
    for (var i = 0; i < nitroLines.length; i++) {
      var L = nitroLines[i];
      L.r += (0.4 + L.r) * dt * 2.6;
      if (L.r > 1.15) { L.r = 0.42 + vr() * 0.18; L.a = vr() * Math.PI * 2; }
    }
    if (shakeT > 0) { shakeT -= dt; if (shakeT <= 0) { shakeT = 0; shakeAmp = 0; } }
  }

  var shakeOut = { x: 0, y: 0 };
  function shakeOffset() {
    if (reduceMotion) return null;
    var amp = shakeAmp * (shakeT > 0 ? Math.min(1, shakeT * 4) : 0);
    if (nitroK > 0.5) amp = Math.max(amp, 0.6 * nitroK);   // 니트로 중 미세한 진동
    if (amp <= 0) return null;
    shakeOut.x = (vr() * 2 - 1) * amp;
    shakeOut.y = (vr() * 2 - 1) * amp * 0.7;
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
      if (ty > curClip) return;
      var br = !!spr.data.braking;
      var t1 = lightRec(); t1.k = 'tail'; t1.x = sx - w * 0.33; t1.y = ty; t1.r = r; t1.brake = br;
      var t2 = lightRec(); t2.k = 'tail'; t2.x = sx + w * 0.33; t2.y = ty; t2.r = r; t2.brake = br;
    } else if (spr.type === 'prop' && getShortName(spr.data.type, 'prop_') === 'lamp') {
      var lh = Math.min(PROP_MAX_H, 7 * scale * 240);
      if (lh < 6) return;
      var side = spr.xLane < 0 ? 1 : -1;        // 길 쪽으로 뻗은 팔 끝
      var headX = sx + side * lh * 0.2, headY = sy - lh * 0.93;
      if (headY > curClip) return;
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
    if (!r) { r = lightPool[nightLightN] = { k: '', x: 0, y: 0, r: 0, hx: 0, hy: 0, hs: 0, px: 0, py: 0, pw: 0, ph: 0, brake: false }; }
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
      ctx.fillStyle = getMood() === 'night' ? 'rgba(4,6,24,0.55)' : ambientFill(ambient);
      if (exitHoleLit()) {
        ctx.beginPath();
        ctx.rect(0, 0, W, H);
        ctx.rect(TB.x0, TB.y0, TB.x1 - TB.x0, TB.y1 - TB.y0);
        ctx.fill('evenodd');
      } else {
        ctx.fillRect(0, 0, W, H);
      }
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
    if (exitHoleLit()) {
      c2.fillStyle = '#000';
      c2.fillRect(TB.x0 * ls, TB.y0 * ls, (TB.x1 - TB.x0) * ls, (TB.y1 - TB.y0) * ls);
    }
    for (i = 0; i < nightLightN; i++) {
      L = nightLights[i];
      if (L.k === 'lamp') {
        if (L.pw > 0) c2.drawImage(G_MASK, (L.px - L.pw / 2) * ls, (L.py - L.ph / 2) * ls, L.pw * ls, L.ph * ls);
        c2.drawImage(G_MASK, (L.hx - L.hs) * ls, (L.hy - L.hs) * ls, L.hs * 2 * ls, L.hs * 2 * ls);
      } else if (L.k === 'tl') {
        c2.drawImage(G_MASK, (L.x - L.r * 2) * ls, (L.y - L.r) * ls, L.r * 4 * ls, L.r * 3 * ls);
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
      if (L.k === 'tl') {
        if (!night) continue;
        ctx.globalAlpha = 0.8;
        ctx.drawImage(G_LAMP, L.x - L.r * 1.4, L.y - L.r * 0.8, L.r * 2.8, L.r * 1.8);
        ctx.globalAlpha = 1;
        continue;
      }
      if (L.k === 'amber') {
        var da = L.r * 3.2;
        ctx.globalAlpha = night ? 0.9 : 0.55;
        ctx.drawImage(G_AMBER, L.x - da / 2, L.y - da / 2, da, da);
        ctx.globalAlpha = 1;
        continue;
      }
      var d = L.r * (L.brake ? 3.4 : 2.6);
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

  // 최고속도 85% 이상이면 니트로가 아니어도 옅은 속도선 (최고 품질에서만)
  function drawSpeedLines(ctx) {
    if (fxLevel < 2 || reduceMotion || nitroK > 0.3 || speedPct < 0.85) return;
    var k = Math.min(1, (speedPct - 0.85) / 0.3);
    var cx = W / 2, cy = HORIZON + 8, R = W * 0.68;
    ctx.strokeStyle = 'rgba(255,255,255,' + (0.22 * k).toFixed(2) + ')';
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (var i = 0; i < nitroLines.length; i += 2) {
      var L = nitroLines[i];
      var ca = Math.cos(L.a), sa = Math.sin(L.a) * 0.6, r0 = L.r * R, r1 = r0 + L.l * R * 0.6;
      ctx.moveTo(cx + ca * r0, cy + sa * r0);
      ctx.lineTo(cx + ca * r1, cy + sa * r1);
    }
    ctx.stroke();
  }

  function drawNitroFlame(ctx, px, py, pw) {
    if (nitroK < 0.05) return;
    ctx.globalCompositeOperation = 'lighter';
    ctx.imageSmoothingEnabled = true;
    var fr = flameFrames[(vr() * 3) | 0];
    var fl = (pw * 0.22 + vr() * pw * 0.1) * nitroK;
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
      if (bgFade > 0) { bgFade -= fdt / 1.2; if (bgFade < 0) bgFade = 0; }
      if (phase !== 'playing') prewarmStep();
      updateRain(fdt);
      if (passFlash > 0) {
        passFlash -= fdt;
        if (passFlash < 0) passFlash = 0;
      }

      var rolled = Math.abs(roll) > 0.0005;
      if (rolled) {
        ctx.save();
        ctx.translate(W / 2, H * 0.62);
        ctx.rotate(roll);
        ctx.scale(1.07, 1.07);
        ctx.translate(-W / 2, -H * 0.62);
      }
      frameDt = fdt;
      if (!skipSky) {
        drawSky(ctx);
        drawBackground(ctx);
      }
      drawRoad(ctx, segments);
      drawSprites(ctx, segments, trafficCars, phase);

      var tint = moodTint[getMood()];
      if (getMood() === 'night' || nightAmbient() > 0) {
        // 터널 안(낮·노을·비): 분위기 색을 덮고 그 위에 어둠 층 + 전조등·터널 조명
        if (getMood() !== 'night' && tint && tint.a > 0) {
          var ts0 = tintStr[getMood()];
          if (!ts0) { ts0 = tintStr[getMood()] = 'rgba(' + tint.r + ',' + tint.g + ',' + tint.b + ',' + tint.a + ')'; }
          ctx.fillStyle = ts0;
          ctx.fillRect(0, 0, W, H);
        }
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

      if (rolled) ctx.restore();
      // 낮에 터널을 나오면 잠깐 눈부시다
      if (tunExitFlash > 0) {
        ctx.globalAlpha = tunExitFlash * (reduceMotion ? 0.18 : 0.32);
        ctx.fillStyle = '#fffdf2';
        ctx.fillRect(0, 0, W, H);
        ctx.globalAlpha = 1;
      }

      if (phase === 'playing') {
        drawSpeedLines(ctx);
        drawNitroFx(ctx);
        drawPlayer(ctx);
      }
      ctx.restore();

      drawPassEffect(ctx);
      if (crashFlash > 0) { ctx.fillStyle = 'rgba(255,255,255,' + (crashFlash * 5).toFixed(2) + ')'; ctx.fillRect(0, 0, W, H); }
      if (phase === 'playing') { draftT += fdt; drawDraft(ctx); }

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
    getQuality: getFxLevel,
    tunnelK: function () { return tunK; }
  };
})();
