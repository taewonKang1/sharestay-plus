/* 좀비: 스폰(등장 연출·무적), 길찾기(가중치 흐름장), 플레이어 추적, 특수 좀비·보스 능력.
 * 렌더러용 필드: z.spawnT(0→1 등장), z.alpha(0~1 투명도), z.windupT(>0 이면 보스/돌진 준비 중),
 *               z.dir(바라보는 각도), z.state('spawn'|'walk'|'attack'|'windup'|'dying').
 * 적 투사체: DD.State.enemyShots = [{x,y,vx,vy,life,dmg,kind:'spit'}]
 */
(function () {
  'use strict';

  var DD = window.DD;
  if (!DD) { DD = window.DD = {}; }
  if (!DD.State) { DD.State = {}; }
  if (!DD.State.zombies) { DD.State.zombies = []; }
  if (!DD.State.enemyShots) { DD.State.enemyShots = []; }
  if (!DD.State.stats) { DD.State.stats = {}; }

  var SPAWN_DUR = 1.0;        // 땅에서 올라오는 시간(이 동안 무적, 움직이지 않음)
  var MAX_ZOMBIES = 40;
  var MELEE_PLAYER = 0.85;    // 플레이어 근접 공격 거리
  var SEG_REACH = 1.08;       // 벽 칸 중심까지 이 거리면 벽을 친다
  var SEP_R = 0.5;            // 서로 밀어내는 반경
  var BODY_R = 0.22;          // 벽 충돌 반경

  var Z = {
    _nextId: 1,
    _lastKillTime: -999,
    _time: 0,
    _flowTimer: 0,
    _turretSlowUntil: 0,
    _turretSlowMul: 1.0,
    _nanErrorLogged: false
  };

  function S() { return DD.State; }

  function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }
  function dist(x1, y1, x2, y2) { var dx = x2 - x1, dy = y2 - y1; return Math.sqrt(dx * dx + dy * dy); }
  function rand(min, max) { return min + Math.random() * (max - min); }
  function zdef(type) { return (DD.Data && DD.Data.zombies && DD.Data.zombies[type]) || null; }

  function solid(x, y, fl) {
    var m = DD.Map;
    if (!m || !m.isSolid) { return false; }
    return m.isSolid(Math.floor(x), Math.floor(y), 'zombie', fl | 0);
  }
  // 플레이어와 같은 층인가
  function sameFloor(fl) { return (fl | 0) === ((S().floor) | 0); }
  // 지금 처리 중인 좀비의 층(효과 입자 높이용)
  var curFl = 0;
  function cfg(k) { return DD.Cfg ? DD.Cfg.get(k) : 1; }

  // ---------------------------------------------------------------- 스폰 지점
  function minSpawnDist() {
    var sp = DD.Data && DD.Data.spawn;
    return (sp && sp.spawnMinDist) || 9;
  }

  // side: 'n'|'s'|'e'|'w'|null. 플레이어에게서 minDist 칸보다 먼 지점만 고른다.
  function getSpawnPoint(side) {
    var map = DD.Map;
    var list = (map && map.getSpawns) ? map.getSpawns() : [];
    if (!list || !list.length) { return { x: 1.5, y: 1.5, side: 'n' }; }
    var px = S().px, py = S().py;
    var minD = minSpawnDist();
    var onSide = [], far = [], farthest = null, fd = -1;
    for (var i = 0; i < list.length; i++) {
      var sx = list[i][0] + 0.5, sy = list[i][1] + 0.5;
      var d = dist(sx, sy, px, py);
      var sd = map.spawnSide ? map.spawnSide(list[i]) : 'n';
      var c = { x: sx, y: sy, d: d, side: sd };
      if (d > minD) {
        far.push(c);
        if (side && sd === side) { onSide.push(c); }
      }
      if (d > fd) { fd = d; farthest = c; }
    }
    var pool = onSide.length ? onSide : far;
    var ch = pool.length ? pool[Math.floor(Math.random() * pool.length)] : farthest;
    // 살짝 흩뿌리되 막힌 칸은 피한다
    for (var t = 0; t < 6; t++) {
      var jx = ch.x + rand(-0.45, 0.45), jy = ch.y + rand(-0.45, 0.45);
      if (!solid(jx, jy)) { return { x: jx, y: jy, side: ch.side }; }
    }
    return { x: ch.x, y: ch.y, side: ch.side };
  }

  // 플레이어에게서 먼 방향(side) 목록. 가까운 방향은 뒤로.
  function sidesByDistance() {
    var map = DD.Map;
    var list = (map && map.getSpawns) ? map.getSpawns() : [];
    var best = {};
    for (var i = 0; i < list.length; i++) {
      var sd = map.spawnSide ? map.spawnSide(list[i]) : 'n';
      var d = dist(list[i][0] + 0.5, list[i][1] + 0.5, S().px, S().py);
      if (best[sd] === undefined || d > best[sd]) { best[sd] = d; }
    }
    var out = [];
    for (var k in best) { if (best.hasOwnProperty(k)) { out.push({ side: k, d: best[k] }); } }
    out.sort(function (a, b) { return b.d - a.d; });
    return out;
  }

  // ---------------------------------------------------------------- 보조
  function isPlayerAlive() { return S().hp > 0; }

  function hasLineOfSight(x1, y1, x2, y2, fl) {
    var map = DD.Map;
    if (!map || !map.castRay) { return true; }
    var d = dist(x1, y1, x2, y2);
    if (d < 0.01) { return true; }
    var ray = map.castRay(x1, y1, Math.atan2(y2 - y1, x2 - x1), d, fl | 0);
    if (!ray) { return true; }
    return ray.dist >= d - 0.2;
  }

  function hurtPlayer(n, z) {
    if (!isPlayerAlive() || n <= 0) { return; }
    var src = z ? { kind: z.kind || (z.type === 'z_remote' ? 'spit' : 'zombie'), type: z.type, x: z.x, y: z.y } : null;
    if (DD.Player && DD.Player.takeDamage) { DD.Player.takeDamage(Math.round(n), src); }
  }

  function hitSegment(segId, n, x, y) {
    if (!segId || n <= 0) { return; }
    if (DD.House) { DD.House.damageSegment(segId, n); }
    if (DD.Bus) { DD.Bus.emit('house:hit', { segId: segId, x: x, y: y, damage: n }); }
  }

  function segmentsNear(x, y, r) {
    var out = [];
    var segs = S().segments || [];
    for (var i = 0; i < segs.length; i++) {
      var sg = segs[i];
      if (sg.broken) { continue; }
      var cells = sg.cells || [];
      for (var j = 0; j < cells.length; j++) {
        if (dist(x, y, cells[j][0] + 0.5, cells[j][1] + 0.5) <= r) {
          out.push({ id: sg.id, x: cells[j][0] + 0.5, y: cells[j][1] + 0.5 });
          break;
        }
      }
    }
    return out;
  }

  function fx(kind, x, y, opts) {
    if (curFl) { opts = opts || {}; if (opts.fl == null) { opts.fl = curFl; } }
    if (DD.FX && DD.FX.effect) { DD.FX.effect(kind, x, y, opts); }
  }

  // 벽을 미끄러지듯 이동
  function tryMove(z, nx, ny) {
    var dx = nx - z.x, dy = ny - z.y;
    var ox = dx > 0 ? BODY_R : (dx < 0 ? -BODY_R : 0);
    var oy = dy > 0 ? BODY_R : (dy < 0 ? -BODY_R : 0);
    var moved = false;
    var fl = z.fl | 0;
    if (!solid(nx + ox, z.y, fl) && !solid(nx, z.y, fl)) { z.x = nx; moved = true; }
    if (!solid(z.x, ny + oy, fl) && !solid(z.x, ny, fl)) { z.y = ny; moved = true; }
    return moved;
  }

  function moveToward(z, tx, ty, speed, dt, useLane) {
    var dx = tx - z.x, dy = ty - z.y;
    var d = Math.sqrt(dx * dx + dy * dy);
    if (d < 0.001) { return; }
    var ux = dx / d, uy = dy / d;
    var step = Math.min(speed * dt, d);
    var mx = ux * step, my = uy * step;
    if (useLane) {
      // 줄 서기 방지: 좀비마다 고유한 옆걸음(lane) + 러너는 지그재그
      var lat = z.lane;
      if (z.type === 'z_runner') { lat += Math.sin(Z._time * 5 + z.id) * 0.35; }
      var want = lat * 0.9 * dt * speed;
      mx += -uy * want;
      my += ux * want;
    }
    z.dir = Math.atan2(uy, ux);
    tryMove(z, z.x + mx, z.y + my);
  }

  // ---------------------------------------------------------------- 생성
  function spawnAt(type, x, y, opts) {
    var data = DD.Data;
    var d = zdef(type);
    if (!d) { return null; }
    var day = S().day || 1;
    var hp = data.zombieHp ? data.zombieHp(type, day) : d.hp;
    var reward = data.zombieReward ? data.zombieReward(type) : d.reward;
    // 관리자 난이도 설정(DD.Cfg): 보스와 일반 좀비 피해 배수 따로
    var dmgMul = d.isBoss ? cfg('bossDamage') : cfg('zombieDamage');
    var z = {
      id: Z._nextId++,
      type: type,
      x: x, y: y,
      hp: hp, maxHp: hp,
      // 같은 종류라도 ±12% 속도 차이 → 무리가 자연스럽게 퍼진다
      speed: (d.speed || 1) * rand(0.88, 1.12) * cfg('zombieSpeed'),
      fl: (opts && opts.fl) | 0,
      dmgMul: dmgMul,
      boss: !!d.isBoss,
      size: d.size || 1,
      state: 'spawn',
      spawnT: 0,
      target: null,
      attackCd: rand(0, 0.5),
      slowT: 0, slowMul: 1.0, freezeT: 0,
      frame: 0, frameT: Math.random(),
      hitFlash: 0, dyingT: 0,
      reward: reward,
      dmgHouse: (d.dmgHouse || 10) * dmgMul,
      dmgPlayer: (d.dmgPlayer || 10) * dmgMul,
      atkRate: d.atkRate || 1.0,
      aggro: d.aggro || 4,
      lane: rand(-0.3, 0.3),
      bias: Math.floor(Math.random() * 4),
      alpha: 1,
      windupT: 0,
      dashT: 0,
      abilityCd: rand(2, 4),
      summonCd: 8,
      rangedCd: rand(1, 2),
      blinkCd: rand(1.5, 4),
      blinkT: 0,
      stuckT: 0, lastX: x, lastY: y,
      dir: Math.atan2((DD.Map && DD.Map.getHeart ? DD.Map.getHeart()[1] : 16) - y, (DD.Map && DD.Map.getHeart ? DD.Map.getHeart()[0] : 16) - x),
      mode: 'house'
    };
    if (opts && opts.instant) { z.spawnT = 1; z.state = 'walk'; }
    S().zombies.push(z);
    var pf = curFl; curFl = z.fl;
    fx('smoke', x, y, { life: 0.9, color: '#5a4a3a' });
    curFl = pf;
    if (DD.Bus) { DD.Bus.emit('zombie:spawn', { id: z.id, x: z.x, y: z.y, type: type, boss: z.boss, fl: z.fl }); }
    return z;
  }

  function spawn(type, opts) {
    if (S().zombies.length >= MAX_ZOMBIES && !(zdef(type) && zdef(type).isBoss)) { return null; }
    var p;
    if (opts && typeof opts.x === 'number') {
      p = opts;
      if (dist(p.x, p.y, S().px, S().py) <= minSpawnDist()) { p = getSpawnPoint(opts.side || null); }
    } else {
      p = getSpawnPoint(opts && opts.side ? opts.side : null);
    }
    return spawnAt(type, p.x, p.y, opts);
  }

  // ---------------------------------------------------------------- 죽음
  function onKilled(z) {
    var d = zdef(z.type) || {};
    if (z.type === 'z_boss_demon') {
      for (var i = 0; i < 4; i++) {
        var a = (i / 4) * Math.PI * 2;
        var sx = z.x + Math.cos(a) * 0.6, sy = z.y + Math.sin(a) * 0.6;
        if (solid(sx, sy, z.fl)) { sx = z.x; sy = z.y; }
        spawnAt('z_slow', sx, sy, { fl: z.fl });
      }
    } else if (z.type === 'z_splatter' && d.splash) {
      var r = d.splash.r || 1.6;
      for (var k = 0; k < 10; k++) {
        var ang = Math.random() * Math.PI * 2, sp = rand(1, 2.5);
        fx('slime', z.x, z.y, { z: 0.4, life: 0.9, vx: Math.cos(ang) * sp, vy: Math.sin(ang) * sp, color: '#7CFC00' });
      }
      var pd = dist(z.x, z.y, S().px, S().py);
      if (pd <= r && sameFloor(z.fl)) { hurtPlayer(d.splash.dmgPlayer * (z.dmgMul || 1) * (1 - 0.5 * pd / r), z); }
      var near = z.fl ? [] : segmentsNear(z.x, z.y, r);
      for (var n = 0; n < near.length; n++) { hitSegment(near[n].id, d.splash.dmgHouse * (z.dmgMul || 1), near[n].x, near[n].y); }
      if (DD.Bus) { DD.Bus.emit('zombie:splat', { x: z.x, y: z.y, r: r, fl: z.fl | 0 }); }
    }
  }

  function killZombie(z, by) {
    z.state = 'dying';
    z.dyingT = 0.5;
    z.hp = 0;
    z.windupT = 0;
    var pf = curFl; curFl = z.fl | 0;
    fx('smoke', z.x, z.y, { life: 0.8, color: '#aaaaaa' });
    curFl = pf;
    var st = S().stats;
    if (by === 'player') { st.killsPlayer = (st.killsPlayer || 0) + 1; }
    else if (by === 'turret') { st.killsTurret = (st.killsTurret || 0) + 1; }
    S().kills = (S().kills || 0) + 1;
    S().totalKills = (S().totalKills || 0) + 1;
    if (Z._time - Z._lastKillTime <= 2.0) { S().combo = (S().combo || 0) + 1; }
    else { S().combo = 1; }
    Z._lastKillTime = Z._time;
    if (S().combo > (st.bestCombo || 0)) { st.bestCombo = S().combo; }
    var pf2 = curFl; curFl = z.fl | 0;
    onKilled(z);
    curFl = pf2;
    if (DD.Bus) {
      DD.Bus.emit('zombie:killed', { id: z.id, type: z.type, by: by, reward: z.reward, x: z.x, y: z.y, boss: z.boss, fl: z.fl | 0 });
    }
  }

  // ---------------------------------------------------------------- 특수 능력
  function bossSlam(z, d) {
    var sl = d.slam;
    var segs = z.fl ? [] : segmentsNear(z.x, z.y, sl.r);
    var bm = z.dmgMul || 1;
    for (var i = 0; i < segs.length; i++) { hitSegment(segs[i].id, sl.dmgHouse * bm, segs[i].x, segs[i].y); }
    var pd = dist(z.x, z.y, S().px, S().py);
    if (pd <= sl.r && sameFloor(z.fl)) { hurtPlayer(sl.dmgPlayer * bm, z); }
    for (var k = 0; k < 12; k++) {
      var a = (k / 12) * Math.PI * 2;
      fx('smoke', z.x, z.y, { life: 0.7, vx: Math.cos(a) * 3, vy: Math.sin(a) * 3, color: '#8b7355' });
    }
    if (DD.Bus) { DD.Bus.emit('boss:slam', { id: z.id, type: z.type, x: z.x, y: z.y, r: sl.r, fl: z.fl | 0 }); }
  }

  // 반환값 true 면 이번 프레임 다른 행동을 하지 않는다
  function updateAbilities(z, dt, d) {
    // 반짝이: 주기적으로 흐려지며 빨라진다
    if (d.blink) {
      if (z.blinkT > 0) {
        z.blinkT -= dt;
        z.alpha = 0.3 + 0.15 * Math.sin(Z._time * 20);
        if (z.blinkT <= 0) { z.blinkT = 0; z.alpha = 1; z.blinkCd = d.blink.every; }
      } else {
        z.blinkCd -= dt;
        if (z.blinkCd <= 0) {
          z.blinkT = d.blink.dur;
          fx('spark', z.x, z.y, { z: 0.5, life: 0.4, color: '#ffd6ff' });
        }
      }
    }
    // 윈드업(보스 내려찍기 / 데몬 돌진 준비)
    if (z.windupT > 0) {
      z.windupT -= dt;
      z.state = 'windup';
      if (z.windupT <= 0) {
        z.windupT = 0;
        z.state = 'walk';
        if (d.slam && z._pending === 'slam') { bossSlam(z, d); z.abilityCd = d.slam.every; }
        if (d.dash && z._pending === 'dash') { z.dashT = d.dash.dur; z.abilityCd = d.dash.every; }
        z._pending = null;
      }
      return true;
    }
    if (z.dashT > 0) { z.dashT -= dt; }
    z.abilityCd -= dt;
    if (d.slam && z.abilityCd <= 0) {
      var near = (!z.fl && segmentsNear(z.x, z.y, d.slam.r).length > 0) || (sameFloor(z.fl) && dist(z.x, z.y, S().px, S().py) < d.slam.r);
      if (near) {
        z.windupT = d.slam.windup; z._pending = 'slam'; z.state = 'windup';
        if (DD.Bus) { DD.Bus.emit('boss:windup', { id: z.id, type: z.type, kind: 'slam', t: d.slam.windup }); }
        return true;
      }
    }
    if (d.dash && z.abilityCd <= 0 && z.dashT <= 0) {
      z.windupT = d.dash.windup; z._pending = 'dash'; z.state = 'windup';
      if (DD.Bus) { DD.Bus.emit('boss:windup', { id: z.id, type: z.type, kind: 'dash', t: d.dash.windup }); }
      return true;
    }
    if (d.summon) {
      z.summonCd -= dt;
      if (z.summonCd <= 0) {
        z.summonCd = d.summon.every;
        for (var i = 0; i < d.summon.n; i++) {
          var a = Math.random() * Math.PI * 2;
          var sx = z.x + Math.cos(a) * 1.2, sy = z.y + Math.sin(a) * 1.2;
          if (solid(sx, sy, z.fl)) { sx = z.x; sy = z.y; }
          if (S().zombies.length < MAX_ZOMBIES) { spawnAt(d.summon.type, sx, sy, { fl: z.fl }); }
        }
        if (DD.Bus) { DD.Bus.emit('toast', { text: '⚠️ ' + DD.josa(d.name, '이/가') + ' 부하를 불렀다!', duration: 2000 }); }
      }
    }
    if (z.type === 'z_boss_hybrid') {
      z._hybridCd = (z._hybridCd || 0) - dt;
      if (z._hybridCd <= 0) {
        z._hybridCd = 8;
        Z._turretSlowUntil = Z._time + 3;
        Z._turretSlowMul = 0.5;
        fx('slime', z.x, z.y, { life: 1.0, color: '#88ff88' });
      }
    }
    return false;
  }

  // ---------------------------------------------------------------- 침 투사체(리모컨 리)
  function spit(z, tx, ty, d) {
    var r = d.ranged;
    var a = Math.atan2(ty - z.y, tx - z.x);
    S().enemyShots.push({
      x: z.x + Math.cos(a) * 0.3, y: z.y + Math.sin(a) * 0.3,
      vx: Math.cos(a) * r.speed, vy: Math.sin(a) * r.speed,
      life: (r.range + 2) / r.speed, dmg: r.dmg * (z.dmgMul || 1), kind: 'spit', trailT: 0, from: z.id, fl: z.fl | 0
    });
    z.dir = a;
    z.frame = 3;
    if (DD.Bus) { DD.Bus.emit('zombie:spit', { id: z.id, x: z.x, y: z.y }); }
  }

  function updateShots(dt) {
    var shots = S().enemyShots;
    for (var i = shots.length - 1; i >= 0; i--) {
      var p = shots[i];
      p.life -= dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.trailT -= dt;
      curFl = p.fl | 0;
      if (p.trailT <= 0) { p.trailT = 0.05; fx('slime', p.x, p.y, { z: 0.45, life: 0.25, color: '#9dff3a' }); }
      var gone = p.life <= 0;
      if (!gone && isPlayerAlive() && sameFloor(p.fl) && dist(p.x, p.y, S().px, S().py) < 0.4) {
        hurtPlayer(p.dmg, { kind: 'spit', type: 'z_remote', x: p.x - p.vx * 0.2, y: p.y - p.vy * 0.2 });
        fx('slime', p.x, p.y, { z: 0.5, life: 0.5, color: '#7CFC00' });
        gone = true;
      }
      if (!gone && DD.Map && DD.Map.isSolid && DD.Map.isSolid(Math.floor(p.x), Math.floor(p.y), 'ray', p.fl | 0)) {
        var sid = (!p.fl && DD.Map.segmentAt) ? DD.Map.segmentAt(p.x, p.y) : null;
        if (sid) { hitSegment(sid, p.dmg, Math.floor(p.x) + 0.5, Math.floor(p.y) + 0.5); }
        fx('slime', p.x - p.vx * 0.03, p.y - p.vy * 0.03, { z: 0.4, life: 0.4, color: '#7CFC00' });
        gone = true;
      }
      if (gone) { shots.splice(i, 1); }
    }
    curFl = 0;
  }

  // ---------------------------------------------------------------- 한 마리 갱신
  function updateZombie(z, dt) {
    var d = zdef(z.type) || {};
    if (z.hitFlash > 0) { z.hitFlash -= dt; }
    if (z.slowT > 0) { z.slowT -= dt; if (z.slowT <= 0) { z.slowMul = 1.0; } }
    if (z.freezeT > 0) { z.freezeT -= dt; }
    if (z.attackCd > 0) { z.attackCd -= dt; }
    if (z.freezeT > 0) { z.frame = 0; return; }

    if (updateAbilities(z, dt, d)) { return; }

    var speed = z.speed * z.slowMul;
    if (z.blinkT > 0 && d.blink) { speed *= d.blink.speedMul; }
    if (z.dashT > 0 && d.dash) { speed *= d.dash.speedMul; }

    var px = S().px, py = S().py;
    var map = DD.Map;
    var fl = z.fl | 0;
    var same = sameFloor(fl);
    var inside = map && map.isInside ? map.isInside(z.x, z.y, fl) : false;
    var pInside = map && map.isInside ? map.isInside(px, py, S().floor | 0) : false;
    var pd = same ? dist(z.x, z.y, px, py) : 999;

    // 1) 금고 옆이면 금고 공격 (금고는 3층 — 그 층까지 올라온 좀비만)
    var near = map && map.targetNear ? map.targetNear(z.x, z.y, fl) : null;
    if (near && near.kind === 'heart') {
      z.state = 'attack'; z.mode = 'heart';
      z.dir = Math.atan2(near.y + 0.5 - z.y, near.x + 0.5 - z.x);
      if (pd < MELEE_PLAYER && isPlayerAlive()) { attackPlayer(z); return; }
      if (z.attackCd <= 0) {
        z.attackCd = z.atkRate;
        var hd = (d.dmgHeart || z.dmgHouse) * (d.dmgHeart ? (z.dmgMul || 1) : 1);
        if (DD.House) { DD.House.damageHeart(hd); }
        if (DD.Bus) { DD.Bus.emit('house:hit', { segId: 'heart', x: near.x + 0.5, y: near.y + 0.5, damage: hd, type: z.type }); }
      }
      return;
    }

    // 2) 플레이어 추적(가까이 있고 보이면). 집 안/밖이 다르면 추적하지 않는다.
    var chase = false;
    if (same && isPlayerAlive() && pd < z.aggro && inside === pInside && hasLineOfSight(z.x, z.y, px, py, fl)) { chase = true; }
    if (chase) {
      z.mode = 'player';
      if (pd < MELEE_PLAYER) { attackPlayer(z); return; }
      if (d.ranged && pd < d.ranged.range && pd > 2) {
        // 원거리: 멈춰 서서 침을 뱉는다
        z.state = 'attack';
        z.dir = Math.atan2(py - z.y, px - z.x);
        z.rangedCd -= dt;
        if (z.rangedCd <= 0) { z.rangedCd = d.ranged.cd; spit(z, px, py, d); }
        return;
      }
      z.state = 'walk';
      moveToward(z, px, py, speed, dt, pd > 2);
      animate(z, dt, speed);
      return;
    }

    // 3) 집으로: 흐름장을 따라가다 막힌 구간을 부순다
    z.mode = 'house';
    // 계단 칸에 들어왔으면 위층으로
    var stIn = map && map.stairAt ? map.stairAt(z.x, z.y, fl) : null;
    if (stIn && stIn.to > fl) { climb(z, stIn); return; }
    var ns = map && map.nextStep ? map.nextStep(z.x, z.y, z.bias, fl) : null;
    if (!ns) {
      // 흐름장이 없는 칸(드물게): 금고 쪽으로 직진
      var h = map && map.getHeart ? map.getHeart() : [16, 16];
      moveToward(z, h[0] + 0.5, h[1] + 0.5, speed, dt, true);
      animate(z, dt, speed);
      return;
    }
    if (ns.seg) {
      var sd = dist(z.x, z.y, ns.x, ns.y);
      if (sd <= SEG_REACH) {
        z.state = 'attack';
        z.dir = Math.atan2(ns.y - z.y, ns.x - z.x);
        if (d.ranged) {
          z.rangedCd -= dt;
          if (z.rangedCd <= 0) { z.rangedCd = d.ranged.cd; spit(z, ns.x, ns.y, d); }
          return;
        }
        if (z.attackCd <= 0) {
          z.attackCd = z.atkRate;
          z.frame = 3;
          hitSegment(ns.seg, z.dmgHouse, ns.x, ns.y);
        }
        return;
      }
      // 벽 앞까지 다가간다(벽 칸 안으로는 못 들어감)
      z.state = 'walk';
      moveToward(z, ns.x, ns.y, speed, dt, true);
      animate(z, dt, speed);
      return;
    }
    z.state = 'walk';
    moveToward(z, ns.x, ns.y, speed, dt, true);
    animate(z, dt, speed);

    // 끼임 방지
    z.stuckT += dt;
    if (z.stuckT > 1.5) {
      if (dist(z.x, z.y, z.lastX, z.lastY) < 0.15) {
        z.bias = (z.bias + 1) % 4;
        z.lane = -z.lane;
        tryMove(z, z.x + rand(-0.2, 0.2), z.y + rand(-0.2, 0.2));
      }
      z.stuckT = 0; z.lastX = z.x; z.lastY = z.y;
    }
  }

  // 계단으로 다음 층 도착 칸에 올라선다
  function climb(z, st) {
    z.fl = st.to;
    z.x = st.land[0] + 0.5 + rand(-0.2, 0.2);
    z.y = st.land[1] + 0.5 + rand(-0.2, 0.2);
    z.lastX = z.x; z.lastY = z.y; z.stuckT = 0;
    z.dir = Math.atan2(st.land[1] - st.y, st.land[0] - st.x);
    if (DD.Bus) { DD.Bus.emit('zombie:climb', { id: z.id, fl: z.fl, x: z.x, y: z.y, type: z.type }); }
  }

  function attackPlayer(z) {
    z.state = 'attack';
    z.dir = Math.atan2(S().py - z.y, S().px - z.x);
    if (z.attackCd <= 0) {
      z.attackCd = z.atkRate;
      z.frame = 3;
      hurtPlayer(z.dmgPlayer, z);
    }
  }

  function animate(z, dt, speed) {
    if (speed <= 0) { z.frame = 0; return; }
    z.frameT += dt * (3 + speed * 3);
    if (z.frameT >= 1) { z.frameT -= 1; z.frame = (z.frame + 1) % 4; }
  }

  // 겹침 방지: 서로 밀어낸다(벽 안으로는 밀지 않음)
  function separateZombies() {
    var zs = S().zombies;
    var n = zs.length;
    for (var i = 0; i < n; i++) {
      var a = zs[i];
      if (a.state === 'dying') { continue; }
      for (var j = i + 1; j < n; j++) {
        var b = zs[j];
        if (b.state === 'dying') { continue; }
        if ((a.fl | 0) !== (b.fl | 0)) { continue; }
        var r = SEP_R * Math.max(1, (a.size + b.size) * 0.5);
        var dx = b.x - a.x, dy = b.y - a.y;
        if (dx > r || dx < -r || dy > r || dy < -r) { continue; }
        var d = Math.sqrt(dx * dx + dy * dy);
        if (d >= r) { continue; }
        if (d < 0.001) { dx = Math.random() - 0.5; dy = Math.random() - 0.5; d = Math.sqrt(dx * dx + dy * dy) || 1; }
        var push = (r - d) * 0.35;
        var nx = dx / d, ny = dy / d;
        // 보스·탱커는 덜 밀린다
        var wa = b.boss ? 0.9 : (a.boss ? 0.1 : 0.5);
        var wb = 1 - wa;
        if (a.state !== 'spawn') { tryMove(a, a.x - nx * push * wa * 2, a.y - ny * push * wa * 2); }
        if (b.state !== 'spawn') { tryMove(b, b.x + nx * push * wb * 2, b.y + ny * push * wb * 2); }
      }
    }
  }

  // ---------------------------------------------------------------- 메인 루프
  function update(dt) {
    if (S().state !== 'night') { return; }
    Z._time += dt;
    Z._flowTimer -= dt;
    if (Z._flowTimer <= 0) {
      Z._flowTimer = 0.4;
      if (DD.Map && DD.Map.refreshFlow) { DD.Map.refreshFlow(); }
    }
    if (Z._turretSlowUntil > 0 && Z._time >= Z._turretSlowUntil) {
      Z._turretSlowUntil = 0;
      Z._turretSlowMul = 1.0;
    }
    if (S().combo > 0 && Z._time - Z._lastKillTime > 2.0) { S().combo = 0; }

    var zs = S().zombies;
    var removeAny = false;
    for (var i = 0; i < zs.length; i++) {
      var z = zs[i];
      if (z.state === 'dying') {
        z.dyingT -= dt;
        if (z.dyingT <= 0) { z._remove = true; removeAny = true; }
        continue;
      }
      if (z.state === 'spawn') {
        z.spawnT += dt / SPAWN_DUR;
        if (z.spawnT >= 1) { z.spawnT = 1; z.state = 'walk'; }
        continue;
      }
      curFl = z.fl | 0;
      updateZombie(z, dt);
      curFl = 0;
      if (z.state === 'attack' || z.state === 'windup') { z.frame = 3; }
      if (!isFinite(z.x) || !isFinite(z.y)) {
        z.x = z.lastX; z.y = z.lastY;
        if (!Z._nanErrorLogged) { Z._nanErrorLogged = true; console.warn('Zombie NaN position reverted'); }
      }
    }
    separateZombies();
    updateShots(dt);
    if (removeAny) {
      var keep = [];
      for (var k = 0; k < zs.length; k++) { if (!zs[k]._remove) { keep.push(zs[k]); } }
      S().zombies = keep;
    }
  }

  function init() {
    Z._nextId = 1;
    Z._lastKillTime = -999;
    Z._time = 0;
    Z._flowTimer = 0;
    Z._turretSlowUntil = 0;
    Z._turretSlowMul = 1.0;
    Z._nanErrorLogged = false;
    S().zombies = [];
    S().enemyShots = [];
    S().combo = 0;
    S().kills = 0;
  }

  function clear() {
    S().zombies.length = 0;
    S().enemyShots.length = 0;
  }

  function findById(id) {
    var zs = S().zombies;
    for (var i = 0; i < zs.length; i++) { if (zs[i].id === id) { return zs[i]; } }
    return null;
  }

  function damage(id, n, source) {
    var z = findById(id);
    if (!z) { return; }
    if (z.state === 'dying' || z.state === 'spawn') { return; }
    var d = zdef(z.type) || {};
    if (z.blinkT > 0 && d.blink) { n *= d.blink.dmgTaken; }
    if (!(n > 0)) { return; }
    z.hp -= n;
    z.hitFlash = 0.12;
    var pf = curFl; curFl = z.fl | 0;
    fx('slime', z.x, z.y, { z: 0.5, life: 0.3, color: '#66ff66' });
    curFl = pf;
    if (DD.Bus) { DD.Bus.emit('zombie:hit', { id: id, damage: n, source: source, x: z.x, y: z.y, type: z.type, fl: z.fl | 0 }); }
    if (z.hp <= 0) { killZombie(z, source); }
  }

  // fl 을 주면 그 층에서 보이는 좀비만(위층 폭발이 아래층 집 안 좀비를 치지 않게)
  function damageArea(x, y, r, dmg, source, fl) {
    var zs = S().zombies.slice();
    for (var i = 0; i < zs.length; i++) {
      var z = zs[i];
      if (z.state === 'dying' || z.state === 'spawn') { continue; }
      if (fl != null && DD.Map && DD.Map.zVisible && !DD.Map.zVisible(fl, z)) { continue; }
      if (dist(x, y, z.x, z.y) <= r) { damage(z.id, dmg, source); }
    }
  }

  function applyEffect(id, effect, duration) {
    var z = findById(id);
    if (!z || z.state === 'dying' || z.state === 'spawn') { return; }
    var d = zdef(z.type) || {};
    var resist = d.slowResist || 0;
    if (z.boss) { resist = Math.max(resist, 0.5); }
    if (effect === 'slow') {
      z.slowT = duration;
      z.slowMul = 0.5 + 0.5 * resist;
    } else if (effect === 'freeze') {
      z.freezeT = duration * (1 - resist);
    }
  }

  // 살아 있는(등장 중 포함) 좀비 수
  function getAliveCount() {
    var count = 0;
    var zs = S().zombies;
    for (var i = 0; i < zs.length; i++) { if (zs[i].state !== 'dying') { count++; } }
    return count;
  }

  DD.Zombies = {
    init: init,
    update: update,
    spawn: spawn,
    spawnAt: spawnAt,
    clear: clear,
    damage: damage,
    damageArea: damageArea,
    applyEffect: applyEffect,
    getAliveCount: getAliveCount,
    getSpawnPoint: getSpawnPoint,
    sidesByDistance: sidesByDistance,
    getTurretSlowMul: function () { return Z._turretSlowMul; },
    getRemoteReloadBonus: function () { return 0; }
  };
})();
