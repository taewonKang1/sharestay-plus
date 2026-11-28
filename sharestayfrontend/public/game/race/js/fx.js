(function () {
  'use strict';

  var MAX_PARTICLES = 120;
  var W = 480;
  var H = 270;
  var RAIN_MAX = 44;
  var RAIN_LIFE = 0.55;
  var RAIN_VY = 560;
  var RAIN_VX = -70;

  var pool = [];
  var rainPool = [];
  var shakeX = 0;
  var shakeY = 0;
  var shakePower = 0;
  var shakeTime = 0;
  var shakeDur = 0;
  var nitroOn = false;
  var nitroTimer = 0;
  var nitroDur = 0;
  var nitroAcc = 0;
  var speedAcc = 0;
  var rainAcc = 0;
  var rainActive = 0;
  var rainOn = false;
  var inited = false;

  function clamp(v, a, b) {
    return v < a ? a : (v > b ? b : v);
  }

  // 효과 전용 난수 (시뮬레이션 난수열과 분리)
  var fSeed = 4242;
  function fr() {
    fSeed = (Math.imul(fSeed, 1664525) + 1013904223) | 0;
    return (fSeed >>> 0) / 4294967296;
  }
  function rand(a, b) {
    return a + fr() * (b - a);
  }

  function randInt(a, b) {
    return Math.floor(rand(a, b + 1));
  }

  function pick(arr) {
    return arr[randInt(0, arr.length - 1)];
  }

  function getMood() {
    var s = window.DD && window.DD.State;
    return s ? s.mood : 'day';
  }

  function project(xLane, yM, zM, curveOffsetM) {
    var road = window.DD && window.DD.Road;
    if (road && typeof road.project === 'function') {
      return road.project(xLane, yM, zM, curveOffsetM);
    }
    var s = window.DD && window.DD.State;
    var P = (window.DD && window.DD.Data && window.DD.Data.PHYSICS) || {};
    var camZ = (s ? s.playerZ : 0) - (P.CAM_BACK || 4);
    var dz = zM - camZ;
    if (dz <= 0.1) return null;
    var laneW = P.LANE_W || 3.5;
    var camH = P.CAM_H || 1.6;
    var D = P.D || 1;
    var horizon = P.HORIZON_Y || (H * 0.42);
    var worldX = xLane * laneW;
    var camX = (s ? s.playerX : 0) * laneW;
    var dx = worldX - camX - (curveOffsetM || 0);
    var dy = yM - camH;
    var scale = D / dz;
    var sx = 240 + scale * dx * 240;
    var sy = horizon - scale * dy * 240;
    return { x: sx, y: sy, w: 0, scale: scale };
  }

  function playerScreen() {
    var s = window.DD && window.DD.State;
    var p = project(s ? s.playerX : 0, 0, (s ? s.playerZ : 0) + 1.2, 0);
    if (p) return p;
    return { x: 240, y: 232, scale: 0.5 };
  }

  function freeSlot() {
    for (var i = 0; i < pool.length; i++) {
      if (!pool[i].active) return pool[i];
    }
    return null;
  }

  function freeRain() {
    for (var i = 0; i < rainPool.length; i++) {
      if (!rainPool[i].active) return rainPool[i];
    }
    return null;
  }

  function spawnParticle(x, y, vx, vy, life, color, size, kind) {
    var p = freeSlot();
    if (!p) return;
    p.x = x;
    p.y = y;
    p.vx = vx;
    p.vy = vy;
    p.life = life;
    p.maxLife = life;
    p.color = color;
    p.size = size;
    p.kind = kind;
    p.active = true;
  }

  function spawnWind(x, y, dir) {
    var n = 3;
    for (var i = 0; i < n; i++) {
      var ox = x + rand(-6, 6);
      var oy = y + rand(-4, 4);
      var vx = dir * rand(40, 90) + rand(-20, 20);
      var vy = rand(-30, 10);
      var life = rand(0.25, 0.45);
      var size = rand(10, 24);
      spawnParticle(ox, oy, vx, vy, life, 'rgba(255,255,255,0.7)', size, 'wind');
    }
  }

  function spawnSpark(x, y, color, n, power) {
    for (var i = 0; i < n; i++) {
      var ang = rand(0, Math.PI * 2);
      var sp = rand(40, power);
      var vx = Math.cos(ang) * sp;
      var vy = Math.sin(ang) * sp - rand(0, 30);
      var life = rand(0.3, 0.6);
      var size = rand(2, 3);
      spawnParticle(x, y, vx, vy, life, color, size, 'spark');
    }
  }

  function spawnStar(x, y, color, n, power) {
    for (var i = 0; i < n; i++) {
      var ang = rand(0, Math.PI * 2);
      var sp = rand(30, power);
      var vx = Math.cos(ang) * sp;
      var vy = Math.sin(ang) * sp - rand(10, 40);
      var life = rand(0.4, 0.7);
      var size = 4;
      spawnParticle(x, y, vx, vy, life, color, size, 'star');
    }
  }

  function spawnCoinSparkle(x, y) {
    var n = 6;
    for (var i = 0; i < n; i++) {
      var ang = rand(0, Math.PI * 2);
      var sp = rand(20, 60);
      var vx = Math.cos(ang) * sp;
      var vy = Math.sin(ang) * sp - rand(10, 30);
      var life = rand(0.3, 0.5);
      var color = pick(['#ffe066', '#fff3b0', '#ffd23f']);
      var size = rand(2, 3);
      spawnParticle(x, y, vx, vy, life, color, size, 'spark');
    }
  }

  function spawnNitroFlame(x, y) {
    var ox = x + rand(-6, 6);
    var oy = y + rand(0, 4);
    var vx = rand(-20, 20);
    var vy = rand(30, 80);
    var life = rand(0.25, 0.45);
    var color = pick(['#ff7b00', '#ff9e00', '#ff5500', '#ff3300']);
    var size = rand(3, 6);
    spawnParticle(ox, oy, vx, vy, life, color, size, 'flame');
  }

  function spawnSmoke(x, y) {
    var ox = x + rand(-6, 6);
    var oy = y + rand(0, 4);
    var vx = rand(-15, 15);
    var vy = rand(-20, 10);
    var life = rand(0.4, 0.8);
    var size = rand(4, 10);
    spawnParticle(ox, oy, vx, vy, life, 'rgba(128,128,128,0.35)', size, 'smoke');
  }

  function spawnSpeedLine() {
    var x = rand(0, W);
    var y = rand(0, H * 0.8);
    var vx = rand(-40, 40);
    var vy = rand(300, 520);
    var life = rand(0.15, 0.3);
    var size = rand(10, 24);
    spawnParticle(x, y, vx, vy, life, 'rgba(255,255,255,0.7)', size, 'wind');
  }

  function spawnRain() {
    var p = freeRain();
    if (!p) return;
    p.x = rand(-20, W + 20);
    p.y = rand(-20, -4);
    p.vx = RAIN_VX;
    p.vy = RAIN_VY;
    p.life = RAIN_LIFE;
    p.maxLife = RAIN_LIFE;
    p.color = 'rgba(100,150,255,0.6)';
    p.size = 6;
    p.active = true;
  }

  function onPassClose(payload) {
    var p = playerScreen();
    var level = payload && payload.level;
    if (level === 'super') {
      spawnWind(p.x, p.y, 0);
      spawnSpark(p.x, p.y, '#ffe066', 10, 120);
      spawnStar(p.x, p.y, '#ffffff', 4, 90);
      shake(0.5, 0.25);
    } else {
      spawnWind(p.x, p.y, 0);
      spawnSpark(p.x, p.y, '#ffd23f', 6, 80);
      shake(0.3, 0.18);
    }
  }

  function onCrash(payload) {
    var p = playerScreen();
    var kind = payload && payload.kind;
    if (kind === 'major') {
      spawnStar(p.x, p.y, '#ffffff', 14, 160);
      spawnSpark(p.x, p.y, '#ff5500', 12, 140);
      spawnSpark(p.x, p.y, '#ffd23f', 8, 100);
      spawnSmoke(p.x, p.y);
      shake(1.0, 0.5);
    } else {
      spawnStar(p.x, p.y, '#ffffff', 6, 90);
      spawnSpark(p.x, p.y, '#ff9e00', 6, 70);
      shake(0.5, 0.3);
    }
  }

  function onItem(payload) {
    var p = playerScreen();
    var kind = payload && payload.kind;
    if (kind === 'coin') {
      spawnCoinSparkle(p.x, p.y - 10);
    } else if (kind === 'nitro') {
      spawnSpark(p.x, p.y, '#33ccff', 8, 90);
    } else if (kind === 'wrench') {
      spawnSpark(p.x, p.y, '#9be7ff', 8, 80);
    }
  }

  function onNitroStart() {
    nitroOn = true;
    nitroTimer = 0;
    nitroDur = 2.0;
    nitroAcc = 0;
    speedAcc = 0;
    shake(0.6, 0.4);
  }

  function onNitroEnd() {
    nitroOn = false;
    nitroTimer = 0;
  }

  function onMoodChange(payload) {
    var mood = payload && payload.mood;
    rainOn = mood === 'rain';
    if (!rainOn) {
      for (var i = 0; i < rainPool.length; i++) {
        rainPool[i].active = false;
      }
      rainActive = 0;
    }
  }

  function update(dt) {
    var i, p;

    if (shakeTime > 0) {
      shakeTime -= dt;
      if (shakeTime <= 0) {
        shakeTime = 0;
        shakePower = 0;
        shakeX = 0;
        shakeY = 0;
      } else {
        var k = shakeTime / shakeDur;
        var amp = shakePower * k;
        shakeX = rand(-amp, amp);
        shakeY = rand(-amp, amp);
      }
    }

    if (nitroOn) {
      nitroTimer += dt;
      nitroAcc += dt;
      speedAcc += dt;
      var ps = playerScreen();
      while (nitroAcc >= 0.03) {
        nitroAcc -= 0.03;
        spawnNitroFlame(ps.x, ps.y + 6);
      }
      while (speedAcc >= 0.05) {
        speedAcc -= 0.05;
        spawnSpeedLine();
      }
      if (nitroTimer >= nitroDur) {
        nitroOn = false;
        nitroTimer = 0;
      }
    }

    var mood = getMood();
    // 터널 안에는 비가 오지 않는다 (남은 빗방울도 지운다)
    var covered = !!(window.DD.Render && window.DD.Render.tunnelK && window.DD.Render.tunnelK() > 0.3);
    rainOn = mood === 'rain' && !covered;
    if (covered && rainActive) {
      for (i = 0; i < rainPool.length; i++) rainPool[i].active = false;
      rainActive = 0;
    }
    if (rainOn) {
      rainAcc += dt;
      while (rainAcc >= 0.02 && rainActive < RAIN_MAX) {
        rainAcc -= 0.02;
        spawnRain();
        rainActive++;
      }
    } else {
      rainAcc = 0;
    }

    for (i = 0; i < pool.length; i++) {
      p = pool[i];
      if (!p.active) continue;
      p.life -= dt;
      if (p.life <= 0) {
        p.active = false;
        continue;
      }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      if (p.kind !== 'wind' && p.kind !== 'smoke') {
        p.vy += 120 * dt;
      }
    }

    for (i = 0; i < rainPool.length; i++) {
      p = rainPool[i];
      if (!p.active) continue;
      p.life -= dt;
      if (p.life <= 0) {
        p.active = false;
        rainActive--;
        continue;
      }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      if (p.y > H + 10) {
        p.active = false;
        rainActive--;
      }
    }
  }

  function drawParticle(ctx, p) {
    var t = p.life / p.maxLife;
    var kind = p.kind;
    var s = p.size;

    if (kind === 'wind') {
      ctx.globalAlpha = 0.7 * t;
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1;
      var len = s;
      var dx = p.vx * 0.02;
      var dy = p.vy * 0.02;
      var mag = Math.sqrt(dx * dx + dy * dy);
      if (mag < 0.01) { dx = 0; dy = len; mag = len; }
      var nx = dx / mag;
      var ny = dy / mag;
      ctx.beginPath();
      ctx.moveTo(p.x - nx * len / 2, p.y - ny * len / 2);
      ctx.lineTo(p.x + nx * len / 2, p.y + ny * len / 2);
      ctx.stroke();
    } else if (kind === 'spark') {
      ctx.globalAlpha = t;
      ctx.fillStyle = p.color;
      ctx.fillRect(p.x - s / 2, p.y - s / 2, s, s);
    } else if (kind === 'star') {
      ctx.globalAlpha = t;
      ctx.fillStyle = p.color;
      ctx.fillRect(p.x - s / 2, p.y - s / 2, s, s);
    } else if (kind === 'flame') {
      ctx.globalAlpha = t;
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, s / 2, 0, Math.PI * 2);
      ctx.fill();
    } else if (kind === 'smoke') {
      ctx.globalAlpha = 0.35 * t;
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, s / 2, 0, Math.PI * 2);
      ctx.fill();
    } else {
      ctx.globalAlpha = t;
      ctx.fillStyle = p.color;
      ctx.fillRect(p.x - s / 2, p.y - s / 2, s, s);
    }
  }

  function draw(ctx) {
    var i, p;
    ctx.save();
    ctx.translate(shakeX, shakeY);

    for (i = 0; i < pool.length; i++) {
      p = pool[i];
      if (!p.active) continue;
      drawParticle(ctx, p);
    }

    for (i = 0; i < rainPool.length; i++) {
      p = rainPool[i];
      if (!p.active) continue;
      ctx.globalAlpha = 0.6;
      ctx.strokeStyle = p.color;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(p.x, p.y);
      ctx.lineTo(p.x - p.vx * 0.01, p.y - p.vy * 0.01);
      ctx.stroke();
    }

    ctx.globalAlpha = 1;
    ctx.restore();
  }

  function shake(intensity) {
    var power = clamp(intensity, 0, 2);
    var dur = 0.3 + power * 0.3;
    shakePower = power;
    shakeTime = dur;
    shakeDur = dur;
  }

  function spawn(type, x, y, z) {
    var p = project(x, y, z, 0);
    if (!p) {
      p = { x: 240, y: 200, scale: 0.5 };
    }
    var sx = p.x;
    var sy = p.y;
    if (type === 'wind') {
      spawnWind(sx, sy, 0);
    } else if (type === 'spark') {
      spawnSpark(sx, sy, '#ffd23f', 8, 100);
    } else if (type === 'star') {
      spawnStar(sx, sy, '#ffffff', 8, 120);
    } else if (type === 'coin') {
      spawnCoinSparkle(sx, sy);
    } else if (type === 'nitro') {
      spawnNitroFlame(sx, sy);
    } else if (type === 'speedline') {
      spawnSpeedLine();
    }
  }

  function init() {
    if (inited) return;
    inited = true;

    for (var i = 0; i < MAX_PARTICLES; i++) {
      pool.push({
        x: 0, y: 0, vx: 0, vy: 0,
        life: 0, maxLife: 1,
        color: '#fff', size: 2, kind: 'spark', active: false
      });
    }

    for (var j = 0; j < RAIN_MAX; j++) {
      rainPool.push({
        x: 0, y: 0, vx: 0, vy: 0,
        life: 0, maxLife: 1,
        color: 'rgba(100,150,255,0.6)', size: 6, active: false
      });
    }

    var bus = window.DD && window.DD.Bus;
    if (bus && typeof bus.on === 'function') {
      bus.on('pass:close', onPassClose);
      bus.on('crash', onCrash);
      bus.on('item', onItem);
      bus.on('nitro:start', onNitroStart);
      bus.on('nitro:end', onNitroEnd);
      bus.on('mood:change', onMoodChange);
    }
  }

  window.DD = window.DD || {};
  window.DD.FX = {
    init: init,
    update: update,
    draw: draw,
    spawn: spawn,
    shake: shake
  };

})();
