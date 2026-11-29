/* 좀비: 스폰(등장 연출·무적), 길찾기(가중치 흐름장), 플레이어 추적, 특수 좀비·보스 능력.
 * 렌더러용 필드: z.spawnT(0→1 등장), z.alpha(0~1 투명도), z.windupT(>0 이면 보스/돌진 준비 중),
 *               z.dir(바라보는 각도), z.state('spawn'|'walk'|'attack'|'windup'|'queue'|'climb'|'dying'),
 *               z.climbZ(계단 오르는 중 높이 보정, 층 단위), z.climb(계단 이동 중이면 {t:0→1, from, to, ...}).
 * 층 이동: 1층 좀비는 뚫린 곳으로 들어와 오름 계단(U)으로, 2층 좀비는 다음 계단으로, 3층 좀비는 금고로 간다(흐름장).
 *   계단은 순간 이동이 아니라 시간이 걸리는 '오르기'(앞 절반은 아래층 계단 칸으로 들어가고, 뒤 절반은 위층 계단에서 나온다).
 *   계단 하나에는 CLIMB_GAP 초에 한 마리씩만 들어간다(나머지는 계단 앞에서 줄 섬). 위층(2·3층)에는 UPPER_CAP 마리까지만.
 *   좀비는 아래층으로 내려가지 않는다.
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
  // 계단 오르기
  var CLIMB_GAP = 0.45;       // 같은 계단에 다음 좀비가 들어가기까지(초)
  var CLIMB_GAP_BIG = 0.8;    // 큰 좀비(탱커)
  var CLIMB_GAP_BOSS = 1.2;   // 보스
  var CLIMB_BASE = 0.85;      // 오르는 시간 = CLIMB_BASE / 속도 (0.6~1.6초, 보스 ×1.3)
  var CLIMB_LIFT = 0.3;       // 그림 높이 보정(층 단위): 들어갈 때 0→+0.3, 나올 때 -0.3→0
  var STAIR_ENTER_R = 0.9;    // 계단 칸 중심까지 이 거리 안이면 오르기 시작(또는 줄 서기)
  var UPPER_CAP = 10;         // 위층(2·3층)에 동시에 있을 수 있는 좀비 수. 넘으면 1층 계단 앞에서 기다림
  // 목표 고르기(추적 ↔ 집)
  var CHASE_COMMIT = 0.6;     // 집으로 가던 좀비가 플레이어 추적으로 바꾸기 전 최소 시간(경계에서 왔다 갔다 방지)
  var CHASE_MEMORY = 1.5;     // 추적 중 플레이어가 안 보여도 이 시간 동안은 마지막 방향으로 계속 쫓음
  var CHASE_LEAVE = 2;        // 추적을 그만두는 거리 = aggro + CHASE_LEAVE
  var VAULT_RUSH_FLOW = 6;    // 위층에서 금고까지 이 걸음 안이면 3칸보다 먼 플레이어는 무시하고 금고로
  var VAULT_RUSH_PD = 3;
  var REMOTE_VAULT_R = 3.2;   // 리모컨 리: 금고 층에서 이 거리 안이면 금고에 침을 뱉음

  var Z = {
    _nextId: 1,
    _lastKillTime: -999,
    _time: 0,
    _turretSlowUntil: 0,
    _turretSlowMul: 1.0,
    _nanErrorLogged: false,
    _stairBusy: [],           // 계단 번호(Map.getStairs 순서) → 다음 좀비가 들어갈 수 있는 시각(Z._time)
    _upper: 0,                // 이번 스텝 위층(오르는 중 포함) 좀비 수
    _blk: []                  // 이번 스텝 줄 서기 기준 좀비(queue/climb/attack)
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

  function hitSegment(segId, n, x, y, z) {
    if (!segId || n <= 0) { return; }
    if (DD.House) { DD.House.damageSegment(segId, n); }
    // zx·zy: 친 좀비 자리(그림: 벽의 그쪽 면에 파편) — 없으면 터진 자리
    if (DD.Bus) { DD.Bus.emit('house:hit', { segId: segId, x: x, y: y, damage: n, zx: z ? z.x : x, zy: z ? z.y : y, zid: z ? z.id : -1, type: z ? z.type : null }); }
  }

  // 1층 바깥벽(구간) 칸 가운데가 r 안에 있는 가장 가까운 칸
  function nearSegCell(x, y, r) {
    var segs = S().segments || [], best = null, bd = r;
    for (var i = 0; i < segs.length; i++) {
      var sg = segs[i];
      if (sg.broken) { continue; }
      var cells = sg.cells || [];
      for (var j = 0; j < cells.length; j++) {
        var dd = dist(x, y, cells[j][0] + 0.5, cells[j][1] + 0.5);
        if (dd <= bd) { bd = dd; best = { id: sg.id, x: cells[j][0] + 0.5, y: cells[j][1] + 0.5 }; }
      }
    }
    return best;
  }
  // 바깥벽 칸(cx,cy)을 치려고 설 자리: 칸 바로 바깥(모서리 칸은 좀비 쪽 면)
  function wallSpot(cx, cy, zx, zy) {
    var f = DD.Map && DD.Map.footprint ? DD.Map.footprint() : null;
    if (!f) { return null; }
    var ox = cx === f[0] ? -1 : (cx === f[2] ? 1 : 0), oy = cy === f[1] ? -1 : (cy === f[3] ? 1 : 0);
    var nx = 0, ny = 0;
    if (ox && oy) { if (Math.abs(zx - cx - 0.5) >= Math.abs(zy - cy - 0.5)) { nx = ox; } else { ny = oy; } }
    else if (ox) { nx = ox; } else if (oy) { ny = oy; } else { return null; }
    var k = 0.5 + BODY_R + 0.06;
    return { x: cx + 0.5 + nx * k, y: cy + 0.5 + ny * k, cx: cx, cy: cy };
  }
  // 벽을 치는 동안 몸을 벽 판에 붙인다: 걸어서는 벽 칸 밖(판 중심에서 ~0.9칸)까지만 가므로 판(칸 가운데, 두께 0.2)과의 사이에
  // 1.5m 넘는 허공이 남아 '허공을 친다'로 보였다. 판 중심에서 PRESS_D 칸 자리로 천천히 다가가 서고, 다음 틱 시작에 원래 자리로 되돌린다.
  var PRESS_D = 0.46;
  function pressToWall(z, hitC, dt) {
    var dx = z.x - hitC.x, dy = z.y - hitC.y;
    var tx, ty;
    // 벽을 따라선 제자리(옆 좀비와 겹치지 않게), 벽 방향으로만 다가감. 집 모서리 밖으로는 안 나감
    var f = DD.Map && DD.Map.footprint ? DD.Map.footprint() : null;
    if (Math.abs(dx) >= Math.abs(dy)) { tx = hitC.x + (dx >= 0 ? 1 : -1) * PRESS_D; ty = f ? clamp(z.y, f[1] + 0.5, f[3] + 0.5) : z.y; }
    else { ty = hitC.y + (dy >= 0 ? 1 : -1) * PRESS_D; tx = f ? clamp(z.x, f[0] + 0.5, f[2] + 0.5) : z.x; }
    var a = Math.min(1, (z._paPrev || 0) + dt * 3);
    z._pa = a;
    z._pb = { x: z.x, y: z.y };
    z.x += (tx - z.x) * a; z.y += (ty - z.y) * a;
    z.dir = Math.abs(dx) >= Math.abs(dy) ? (dx >= 0 ? Math.PI : 0) : (dy >= 0 ? -Math.PI / 2 : Math.PI / 2);
  }
  // 자리 sp 를 다른 좀비가 쓰고 있나(그 자리에서 치는 중이거나 그 자리로 가는 중)
  function spotTaken(z, sp) {
    var zs = S().zombies;
    for (var i = 0; i < zs.length; i++) {
      var o = zs[i];
      if (o === z || o.state === 'dying' || (o.fl | 0) !== 0 || o.climb) { continue; }
      if (o._spot && o._spot.cx === sp.cx && o._spot.cy === sp.cy && o.id < z.id) { return true; }
      var ox = o._pb ? o._pb.x : o.x, oy = o._pb ? o._pb.y : o.y;   // 벽에 붙어 치는 좀비는 원래 자리로 따짐
      if (o.state === 'attack' && dist(ox, oy, sp.x, sp.y) < 0.45) { return true; }
    }
    return false;
  }
  // 목표 칸 앞자리가 차 있으면 3칸 안 다른 바깥벽 칸 앞 빈자리(가까운 것). 0.6초마다 다시 고름.
  function pickWallSpot(z, ns) {
    if (z._spot && Z._time - z._spot.t < 0.6) { return z._spot; }
    var cx = Math.floor(ns.x), cy = Math.floor(ns.y);
    var sp = wallSpot(cx, cy, z.x, z.y);
    if (sp && !spotTaken(z, sp) && !solid(sp.x, sp.y, 0)) { z._spot = null; return null; }
    var segs = S().segments || [], best = null, bd = 3.2;
    for (var i = 0; i < segs.length; i++) {
      if (segs[i].broken) { continue; }
      var cells = segs[i].cells || [];
      for (var j = 0; j < cells.length; j++) {
        if (dist(z.x, z.y, cells[j][0] + 0.5, cells[j][1] + 0.5) > 3.4) { continue; }
        var c = wallSpot(cells[j][0], cells[j][1], z.x, z.y);
        if (!c || solid(c.x, c.y, 0) || spotTaken(z, c)) { continue; }
        var dd = dist(z.x, z.y, c.x, c.y);
        if (dd < bd) { bd = dd; best = c; }
      }
    }
    if (best) { best.t = Z._time; }
    z._spot = best;
    return best;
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

  // 바로 앞(0.6칸 안, 진행 방향 ±45°)에 줄 선·오르는·벽 치는 좀비가 있으면 앞으로는 천천히(옆걸음은 그대로)
  function brakeFactor(z, ux, uy) {
    var blk = Z._blk, fl = z.fl | 0;
    for (var i = 0; i < blk.length; i++) {
      var b = blk[i];
      if (b === z || (b.fl | 0) !== fl) { continue; }
      var bx = b.x - z.x, by = b.y - z.y, d2 = bx * bx + by * by;
      if (d2 > 0.36 || d2 < 1e-6) { continue; }
      if ((bx * ux + by * uy) > 0.7 * Math.sqrt(d2)) { return 0.3; }
    }
    return 1;
  }

  function moveToward(z, tx, ty, speed, dt, useLane, brake) {
    var dx = tx - z.x, dy = ty - z.y;
    var d = Math.sqrt(dx * dx + dy * dy);
    if (d < 0.001) { return; }
    var ux = dx / d, uy = dy / d;
    var step = Math.min(speed * dt, d);
    if (brake && Z._blk.length) { step *= brakeFactor(z, ux, uy); }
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
      mode: 'house',
      modeT: 0, lostT: 99,
      siege: !!d.siege,
      climb: null, climbZ: 0, _cl: null,
      _inH: false
    };
    // 나온 쪽(n/e/s/w): 그 쪽 흐름장을 따라 곧장 집으로 와서 그 쪽 벽을 부순다(map.js sideFlows)
    z.side = DD.Map && DD.Map.spawnSide ? DD.Map.spawnSide([Math.floor(x), Math.floor(y)]) : ((opts && opts.side) || null);
    // 처음부터 집 안·위층에서 생긴 좀비(보스가 부른 부하 등)는 '침입' 알림을 내지 않는다
    if (z.fl || (DD.Map && DD.Map.isInside && DD.Map.isInside(x, y, 0))) { z._inH = true; }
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
      for (var n = 0; n < near.length; n++) { hitSegment(near[n].id, d.splash.dmgHouse * (z.dmgMul || 1), near[n].x, near[n].y, z); }
      if (DD.Bus) { DD.Bus.emit('zombie:splat', { x: z.x, y: z.y, r: r, fl: z.fl | 0 }); }
    }
  }

  function killZombie(z, by) {
    z.state = 'dying';
    z.dyingT = 0.5;
    z.climb = null;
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
    for (var i = 0; i < segs.length; i++) { hitSegment(segs[i].id, sl.dmgHouse * bm, segs[i].x, segs[i].y, z); }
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
    if (d.dash && z.abilityCd <= 0 && z.dashT <= 0 && sameFloor(z.fl)) {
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
        // 금고 층에서 금고(H)에 맞은 침은 금고를 상하게 한다
        if ((p.fl | 0) > 0 && DD.Map.cell && DD.Map.cell(Math.floor(p.x), Math.floor(p.y), p.fl | 0) === 'H' &&
            DD.Map.getHeartFloor && (p.fl | 0) === DD.Map.getHeartFloor()) {
          if (DD.House) { DD.House.damageHeart(p.dmg); }
          if (DD.Bus) { DD.Bus.emit('house:hit', { segId: 'heart', x: Math.floor(p.x) + 0.5, y: Math.floor(p.y) + 0.5, damage: p.dmg, type: 'z_remote' }); }
        }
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
  function setMode(z, m) {
    if (z.mode !== m) { z.mode = m; z.modeT = 0; }
  }

  function updateZombie(z, dt) {
    var d = zdef(z.type) || {};
    if (z.hitFlash > 0) { z.hitFlash -= dt; }
    if (z.roofer && DD.Roof && DD.Roof.step(z, dt)) { return; }   // 벽 타는 좀비·옥상 좀비(js/roof.js)
    if (z.fly && DD.Act2 && DD.Act2.flyStep) { DD.Act2.flyStep(z, dt); return; }   // 2부 회수반 헬기(하늘)
    if (z.slowT > 0) { z.slowT -= dt; if (z.slowT <= 0) { z.slowMul = 1.0; } }
    if (z.freezeT > 0) { z.freezeT -= dt; }
    if (z.attackCd > 0) { z.attackCd -= dt; }
    if (z.freezeT > 0) {
      z.frame = 0;
      // 계단 입구에서 얼면 계단을 막고 있다(뒤 좀비도 못 들어감)
      if (z.climb && z.climb.t < 0.5) { Z._stairBusy[z.climb.si] = Math.max(Z._stairBusy[z.climb.si] || 0, Z._time + 0.1); }
      return;
    }
    if (z.climb) { updateClimb(z, dt); return; }
    // 벽에 붙어 치던 좀비: 지난 틱에 판 쪽으로 당겨 둔 자리 → 원래(걸어서 닿은) 자리로 되돌린 뒤 판단(길찾기·충돌은 늘 원래 자리 기준)
    z._paPrev = z._pa || 0; z._pa = 0;
    if (z._pb) { z.x = z._pb.x; z.y = z._pb.y; z._pb = null; }
    z.modeT += dt;
    // 유도 미사일 피하기(missiles.js 가 날쌘 좀비에게 dodgeT·방향을 줌): 잠깐 옆으로 몸을 날린다
    if (z.dodgeT > 0) {
      z.dodgeT -= dt;
      var dsp = z.speed * z.slowMul * 3;
      if (!tryMove(z, z.x + z.dodgeX * dsp * dt, z.y + z.dodgeY * dsp * dt)) { z.dodgeX = -z.dodgeX; z.dodgeY = -z.dodgeY; }
      z.state = 'walk';
      animate(z, dt, dsp);
      return;
    }

    if (updateAbilities(z, dt, d)) { return; }

    var speed = z.speed * z.slowMul;
    if (z.buffT > 0) { z.buffT -= dt; speed *= z.buffMul || 1; }   // 2부 보스 '야근 명령'
    if (z.blinkT > 0 && d.blink) { speed *= d.blink.speedMul; }
    if (z.dashT > 0 && d.dash) { speed *= d.dash.speedMul; }

    var px = S().px, py = S().py;
    var map = DD.Map;
    var fl = z.fl | 0;
    var same = sameFloor(fl);
    var inside = map && map.isInside ? map.isInside(z.x, z.y, fl) : false;
    var pInside = map && map.isInside ? map.isInside(px, py, S().floor | 0) : false;
    var pd = same ? dist(z.x, z.y, px, py) : 999;
    var heartFl = map && map.getHeartFloor ? map.getHeartFloor() : 0;

    // 집 안으로 처음 들어온 순간(1층): 알림
    if (!fl && inside && !z._inH) {
      z._inH = true;
      if (DD.Bus) { DD.Bus.emit('zombie:enter', { id: z.id, x: z.x, y: z.y, type: z.type, boss: z.boss }); }
    }

    // 1) 금고 옆이면 금고 공격 (금고는 3층 — 그 층까지 올라온 좀비만)
    var near = map && map.targetNear ? map.targetNear(z.x, z.y, fl) : null;
    if (near && near.kind === 'heart') {
      z.state = 'attack'; setMode(z, 'heart');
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

    // 2) 플레이어 추적. 집 안/밖이 다르면 추적하지 않는다.
    //  - 공성형(탱커·거인·하이브리드)은 붙어 있을 때만 때리고 계속 집·금고로 간다.
    //  - 그 밖은: 보이고 aggro 안이면 쫓기 시작(집으로 간 지 CHASE_COMMIT 초가 지난 뒤), 쫓는 중엔 aggro+2 까지,
    //    안 보여도 CHASE_MEMORY 초는 쫓는다. 위층에서 금고가 코앞이면(VAULT_RUSH_FLOW) 3칸보다 먼 플레이어는 무시(러너 제외).
    var chase = false;
    if (same && isPlayerAlive() && inside === pInside) {
      if (z.siege) {
        chase = pd < MELEE_PLAYER;
      } else {
        var chasing = z.mode === 'player';
        var reach = z.aggro + (chasing ? CHASE_LEAVE : 0);
        var vis = pd < reach && hasLineOfSight(z.x, z.y, px, py, fl);
        if (vis) { z.lostT = 0; } else { z.lostT += dt; }
        if (chasing) { chase = pd < reach && (vis || z.lostT < CHASE_MEMORY); }
        else { chase = vis && pd < z.aggro && (z.modeT >= CHASE_COMMIT || pd < 2); }
        if (chase && fl > 0 && z.type !== 'z_runner' && pd > VAULT_RUSH_PD && map && map.flowAt &&
            map.flowAt(z.x, z.y, fl) < VAULT_RUSH_FLOW) { chase = false; }
      }
    } else {
      z.lostT += dt;
    }
    if (chase) {
      setMode(z, 'player');
      if (pd < MELEE_PLAYER) { attackPlayer(z); return; }
      if (d.ranged && pd < d.ranged.range && pd > 2 && z.lostT === 0) {
        // 원거리: 멈춰 서서 침을 뱉는다
        z.state = 'attack';
        z.dir = Math.atan2(py - z.y, px - z.x);
        z.rangedCd -= dt;
        if (z.rangedCd <= 0) { z.rangedCd = d.ranged.cd; spit(z, px, py, d); }
        return;
      }
      z.state = 'walk';
      moveToward(z, px, py, speed, dt, pd > 2, false);
      animate(z, dt, speed);
      return;
    }

    // 2부 탐사 구역의 잠든 좀비(낮): 플레이어를 보기 전엔 제자리
    if (z.guard) { z.state = 'queue'; z.frame = 0; return; }
    // 3) 집으로: 흐름장을 따라가다 막힌 구간을 부수고, 계단을 오르고, 금고로
    setMode(z, 'house');
    // 리모컨 리: 금고 층에서 금고가 가까우면 멈춰 서서 금고에 침을 뱉는다
    if (d.ranged && fl === heartFl && fl > 0 && map && map.getHeart) {
      var hh = map.getHeart(), hcx = hh[0] + 0.5, hcy = hh[1] + 0.5, hdist = dist(z.x, z.y, hcx, hcy);
      if (hdist < REMOTE_VAULT_R && hdist > 1.2 && vaultInSight(z, hcx, hcy, hdist, fl)) {
        z.state = 'attack';
        z.dir = Math.atan2(hcy - z.y, hcx - z.x);
        z.rangedCd -= dt;
        if (z.rangedCd <= 0) { z.rangedCd = d.ranged.cd; spit(z, hcx, hcy, d); }
        return;
      }
    }
    // 마을 거리(집 지도 밖)를 걸어오는 동안은 빠르게(js/world.js) — 길이 길어져도 도착 시각은 예전과 비슷
    if (!fl && DD.World && DD.World.ready) { speed *= DD.World.streetMul(z); }
    var ns = map && map.nextStep ? map.nextStep(z.x, z.y, z.bias, fl, z.side) : null;
    // 계단(경사로): 발치 칸에 오면 오르기 시작(계단이 차 있으면 발치에서 줄 서기). 경사로가 없는 옛 계단은 예전처럼 계단 칸에서.
    var stW = null;
    var gF = map && map.stairFootAt ? map.stairFootAt(z.x, z.y, fl) : null;
    if (gF && gF.to > fl) { stW = gF.st; }
    if (!stW) {
      var stIn = map && map.stairAt ? map.stairAt(z.x, z.y, fl) : null;
      if (stIn && stIn.to > fl && !(map.stairGeomOf && map.stairGeomOf(stIn))) { stW = stIn; }
      if (!stW && ns && ns.stair && ns.stair.to > fl && dist(z.x, z.y, ns.x, ns.y) < STAIR_ENTER_R) { stW = ns.stair; }
    }
    // 철문 바로 앞(발치 칸 옆·뒤)에서 줄 선 좀비도 문을 친다
    if (!stW && DD.Indoor && DD.Indoor.gateNear) { stW = DD.Indoor.gateNear(z.x, z.y, fl, 1.05); }
    if (stW) {
      // 계단 철문(js/indoor.js): 서 있으면 부숴야 오른다
      if (DD.Indoor && DD.Indoor.gateBlocks(stW)) {
        z.state = 'attack';
        var gpz = DD.Indoor.gatePos ? DD.Indoor.gatePos(stW) : { x: stW.x + 0.5, y: stW.y + 0.5 };
        // 문에 붙어 선다(문 폭 안, 바깥쪽 0.32칸): 뒤에서 허공을 치지 않게 — 앞자리가 차면 밀려 그 자리에서 침
        if (gpz.g) {
          var lat = (z.x - gpz.x) * -gpz.ny + (z.y - gpz.y) * gpz.nx;
          lat = clamp(lat, -0.3, 0.3);
          var gx = gpz.x + gpz.nx * 0.32 - gpz.ny * lat, gy = gpz.y + gpz.ny * 0.32 + gpz.nx * lat;
          if (dist(z.x, z.y, gx, gy) > 0.08) { moveToward(z, gx, gy, speed * 0.7, dt, false, true); }
        }
        z.dir = Math.atan2(gpz.y - z.y, gpz.x - z.x);
        if (z.attackCd <= 0) {
          z.attackCd = z.atkRate;
          z.frame = 3;
          DD.Indoor.hitGate(stW, z.dmgHouse);
        }
        return;
      }
      if (startClimb(z, stW)) { return; }
      z.state = 'queue';
      z.frame = 0;
      var gq = map.stairGeomOf ? map.stairGeomOf(stW) : null;
      z.dir = gq ? Math.atan2(-gq.dy, -gq.dx) : Math.atan2(stW.y + 0.5 - z.y, stW.x + 0.5 - z.x);
      return;
    }
    if (!ns) {
      // 흐름장이 없는 칸(드물게): 이 층의 오름 계단으로, 금고 층이면 금고로
      var up = upStairOn(fl, z.x, z.y);
      var tgt = up ? [up.x, up.y] : (fl === heartFl && map && map.getHeart ? map.getHeart() : null);
      if (!tgt) { tgt = map && map.getHeart ? map.getHeart() : [16, 16]; }
      z.state = 'walk';
      moveToward(z, tgt[0] + 0.5, tgt[1] + 0.5, speed, dt, true, true);
      animate(z, dt, speed);
      return;
    }
    if (ns.seg) {
      var sd = dist(z.x, z.y, ns.x, ns.y);
      var hitC = sd <= SEG_REACH ? { id: ns.seg, x: ns.x, y: ns.y } : null;
      // 앞 좀비에 막혀 목표 칸에 못 닿아도, 팔이 닿는 다른 바깥벽·문·창 칸이 있으면 그걸 친다
      // (예전: 맨 앞 한 마리만 치고 나머지는 뒤에 서서 걷는 시늉만 함 → '좀비가 벽을 안 친다')
      if (!hitC && !inside) { hitC = nearSegCell(z.x, z.y, SEG_REACH); }
      if (hitC) {
        z._spot = null;
        z.state = 'attack';
        z.dir = Math.atan2(hitC.y - z.y, hitC.x - z.x);
        if (d.ranged) {
          z.rangedCd -= dt;
          if (z.rangedCd <= 0) { z.rangedCd = d.ranged.cd; spit(z, hitC.x, hitC.y, d); }
          return;
        }
        if (z.attackCd <= 0) {
          z.attackCd = z.atkRate;
          z.frame = 3;
          z.hitT = Z._time;
          hitSegment(hitC.id, z.dmgHouse, hitC.x, hitC.y, z);
        }
        if (!inside) { pressToWall(z, hitC, dt); }
        return;
      }
      // 벽 앞까지 다가간다(벽 칸 안으로는 못 들어감). 목표 칸 앞자리가 차 있으면 옆 칸 앞 빈자리로 퍼진다.
      var spot = sd < 3.2 ? pickWallSpot(z, ns) : null;
      z.state = 'walk';
      if (spot) { moveToward(z, spot.x, spot.y, speed, dt, false, false); }
      else { moveToward(z, ns.x, ns.y, speed, dt, true, true); }
      animate(z, dt, speed);
      return;
    }
    z.state = 'walk';
    moveToward(z, ns.x, ns.y, speed, dt, true, true);
    animate(z, dt, speed);
    // 앞이 막혀(계단 앞 줄 등) 0.5초 동안 거의 못 나아갔으면 '줄 서기'로 보임: 제자리걸음(문워크) 대신 서서 기다림.
    // 매 틱 다시 걸으려 하므로 길이 트이면 곧 'walk' 로 돌아온다.
    var wq = z._wq || (z._wq = { t: 0, x: z.x, y: z.y, still: false });
    wq.t += dt;
    if (wq.t >= 0.5) { wq.still = dist(z.x, z.y, wq.x, wq.y) < speed * 0.12 + 0.03; wq.t = 0; wq.x = z.x; wq.y = z.y; }
    if (wq.still && Z._blk.length) { z.state = 'queue'; z.frame = 0; }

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

  // 금고(H)까지 막힘 없이 보이는가(ray 가 H 칸에 닿거나 그 앞까지 비어 있음)
  function vaultInSight(z, hx, hy, hd, fl) {
    var m = DD.Map;
    if (!m || !m.castRay) { return true; }
    var ray = m.castRay(z.x, z.y, Math.atan2(hy - z.y, hx - z.x), hd, fl);
    return !ray || ray.ch === 'H' || ray.dist >= hd - 0.75;
  }

  // fl 층에서 위로 가는 계단 중 가장 가까운 것
  function upStairOn(fl, x, y) {
    var sts = DD.Map && DD.Map.getStairs ? DD.Map.getStairs() : [];
    var best = null, bd = 1e9;
    for (var i = 0; i < sts.length; i++) {
      var st = sts[i];
      if (st.fl !== fl || !(st.to > fl) || st.ladder) { continue; }
      var dd = dist(x, y, st.x + 0.5, st.y + 0.5);
      if (dd < bd) { bd = dd; best = st; }
    }
    return best;
  }

  function stairIndex(st) {
    var sts = DD.Map && DD.Map.getStairs ? DD.Map.getStairs() : [];
    for (var i = 0; i < sts.length; i++) { if (sts[i] === st) { return i; } }
    return 0;
  }

  // 계단 오르기 시작. 계단이 차 있거나(앞 좀비가 들어간 지 얼마 안 됨) 위층이 꽉 찼으면 false(줄 서기)
  function startClimb(z, st) {
    var si = stairIndex(st);
    if ((Z._stairBusy[si] || 0) > Z._time) { return false; }
    var from = z.fl | 0;
    if (from === 0 && Z._upper >= UPPER_CAP) { return false; }
    var gap = z.boss ? CLIMB_GAP_BOSS : (z.size > 1.1 ? CLIMB_GAP_BIG : CLIMB_GAP);
    Z._stairBusy[si] = Z._time + gap;
    if (from === 0) { Z._upper++; }
    var c = z._cl || (z._cl = {});
    c.si = si; c.from = from; c.to = st.to; c.t = 0; c.half = false;
    c.dur = clamp(CLIMB_BASE / Math.max(0.2, z.speed), 0.6, 1.6) * (z.boss ? 1.3 : 1);
    c.x0 = z.x; c.y0 = z.y;
    c.sx = st.x + 0.5; c.sy = st.y + 0.5;
    // 도착 칸 안에서 좀비마다 옆으로 조금씩 다른 자리(lane)에 내려서 겹치지 않게
    var ldx = st.land[0] - st.x, ldy = st.land[1] - st.y, ll = Math.sqrt(ldx * ldx + ldy * ldy) || 1;
    c.lx = st.land[0] + 0.5 - (ldy / ll) * z.lane; c.ly = st.land[1] + 0.5 + (ldx / ll) * z.lane;
    if (solid(c.lx, c.ly, st.to)) { c.lx = st.land[0] + 0.5; c.ly = st.land[1] + 0.5; }
    // 경사로: 발치 가장자리 → 경사로를 걸어 올라 꼭대기 평지 → 도착 칸. 거리(칸)로 진행(속도대로 걷는다)
    var g = DD.Map && DD.Map.stairGeomOf ? DD.Map.stairGeomOf(st) : null;
    c.g = g;
    if (g) {
      var side = clamp(z.lane * 0.35, -0.22, 0.22);           // 계단 폭 안에서 좀비마다 조금 다른 줄
      var px = -g.dy, py = g.dx;                                // 경사로 가로 방향
      c.bx = g.bx - g.dx * 0.05 + px * side; c.by = g.by - g.dy * 0.05 + py * side;
      c.tx = g.x + 0.5 - g.dx * 0.2 + px * side * 0.5; c.ty = g.y + 0.5 - g.dy * 0.2 + py * side * 0.5;
      c.d1 = dist(c.x0, c.y0, c.bx, c.by); c.d2 = c.d1 + dist(c.bx, c.by, c.tx, c.ty); c.d3 = c.d2 + dist(c.tx, c.ty, c.lx, c.ly);
      c.walked = 0;
    }
    z.climb = c;
    z.climbZ = 0;
    z.state = 'climb';
    z.dir = g ? Math.atan2(-g.dy, -g.dx) : Math.atan2(c.sy - z.y, c.sx - z.x);
    if (DD.Bus) { DD.Bus.emit('zombie:climbstart', { id: z.id, fl: from, to: st.to, x: c.sx, y: c.sy, type: z.type, stair: si, boss: z.boss }); }
    return true;
  }

  // 계단을 오르는 중(레일 위 이동: 밀리지 않고 벽 판정도 없음). 맞으면 다치고 얼면 멈춘다.
  // 경사로를 걸어 오르기: 발치 → (경사로, 높이 = 경사로 높이) → 꼭대기에서 위층으로 → 도착 칸.
  // 레일 위 이동이라 밀리지 않고 벽 판정도 없다. 맞으면 다치고 얼면 멈춘다(속도 배수).
  function updateRamp(z, dt) {
    var c = z.climb, g = c.g;
    var sp = z.slowMul || 1;
    z.state = 'climb';
    var v = Math.max(0.9, z.speed) * sp;
    animate(z, dt, v);
    c.walked += v * dt;
    var w = c.walked, ax, ay, bx, by, u;
    if (w < c.d1) { ax = c.x0; ay = c.y0; bx = c.bx; by = c.by; u = c.d1 > 0 ? w / c.d1 : 1; }
    else if (w < c.d2) { ax = c.bx; ay = c.by; bx = c.tx; by = c.ty; u = (w - c.d1) / Math.max(1e-6, c.d2 - c.d1); }
    else { ax = c.tx; ay = c.ty; bx = c.lx; by = c.ly; u = c.d3 > c.d2 ? (w - c.d2) / (c.d3 - c.d2) : 1; }
    if (u > 1) { u = 1; }
    var nx = ax + (bx - ax) * u, ny = ay + (by - ay) * u;
    if (Math.abs(nx - z.x) + Math.abs(ny - z.y) > 1e-5) { z.dir = Math.atan2(ny - z.y, nx - z.x); }
    z.x = nx; z.y = ny;
    if (w < c.d2) {
      z.climbZ = DD.Map.rampZ(g, z.x, z.y) - c.from;
      c.t = 0.5 * Math.min(1, w / Math.max(1e-6, c.d2));
      return;
    }
    if (!c.half) {
      // 꼭대기: 이제 위층(그 층에서 보이고 맞음)
      c.half = true;
      z.fl = c.to;
    }
    z.climbZ = 0;
    c.t = 0.5 + 0.5 * Math.min(1, (w - c.d2) / Math.max(1e-6, c.d3 - c.d2));
    if (w >= c.d3) {
      z.x = c.lx; z.y = c.ly;
      z.climb = null;
      z.climbZ = 0;
      z.state = 'walk';
      z.lastX = z.x; z.lastY = z.y; z.stuckT = 0;
      z.modeT = 0; z.mode = 'house';
      if (DD.Bus) { DD.Bus.emit('zombie:climb', { id: z.id, fl: z.fl, x: z.x, y: z.y, type: z.type, stair: c.si, boss: z.boss }); }
    }
  }

  function updateClimb(z, dt) {
    var c = z.climb;
    if (c.g) { updateRamp(z, dt); return; }
    var sp = z.slowMul || 1;
    c.t += dt * sp / c.dur;
    z.state = 'climb';
    animate(z, dt, z.speed * sp);
    if (c.t < 0.5) {
      var u = c.t / 0.5;
      z.x = c.x0 + (c.sx - c.x0) * u;
      z.y = c.y0 + (c.sy - c.y0) * u;
      z.climbZ = CLIMB_LIFT * u;
      return;
    }
    if (!c.half) {
      // 가운데: 위층으로 넘어감(이제 위층에서 보이고 맞음)
      c.half = true;
      z.fl = c.to;
      z.dir = Math.atan2(c.ly - c.sy, c.lx - c.sx);
    }
    if (c.t >= 1) {
      z.x = c.lx; z.y = c.ly;
      z.climb = null;
      z.climbZ = 0;
      z.state = 'walk';
      z.lastX = z.x; z.lastY = z.y; z.stuckT = 0;
      z.modeT = 0; z.mode = 'house';
      if (DD.Bus) { DD.Bus.emit('zombie:climb', { id: z.id, fl: z.fl, x: z.x, y: z.y, type: z.type, stair: c.si, boss: z.boss }); }
      return;
    }
    var u2 = (c.t - 0.5) / 0.5;
    z.x = c.sx + (c.lx - c.sx) * u2;
    z.y = c.sy + (c.ly - c.sy) * u2;
    z.climbZ = -CLIMB_LIFT * (1 - u2);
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
      if (a.state === 'dying' || a.climb || a.fly) { continue; }
      for (var j = i + 1; j < n; j++) {
        var b = zs[j];
        if (b.state === 'dying' || b.climb || b.fly) { continue; }
        if ((a.fl | 0) !== (b.fl | 0)) { continue; }
        var r = SEP_R * Math.max(1, (a.size + b.size) * 0.5);
        var dx = b.x - a.x, dy = b.y - a.y;
        if (dx > r || dx < -r || dy > r || dy < -r) { continue; }
        var d = Math.sqrt(dx * dx + dy * dy);
        if (d >= r) { continue; }
        if (d < 0.001) { dx = Math.random() - 0.5; dy = Math.random() - 0.5; d = Math.sqrt(dx * dx + dy * dy) || 1; }
        // 계단 아래 줄처럼 멈춰 서 있는 무리는 걸어오는 힘이 없으니 더 세게 떼어 놓는다(겹쳐 보이지 않게)
        var still = (a.state === 'queue' || a.state === 'attack') && (b.state === 'queue' || b.state === 'attack');
        var push = (r - d) * (still ? 0.8 : 0.35);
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
    if (S().state !== 'night' && !(Z.dayRun && S().state === 'day')) { return; }   // dayRun: 2부 낮 탐사(js/act2.js)
    Z._time += dt;
    // 1층 흐름장: 벽 비용이 바뀌었을 때만 다시 계산(위층은 불러올 때 한 번)
    if (DD.Map && DD.Map.tick) { DD.Map.tick(dt); }
    if (Z._turretSlowUntil > 0 && Z._time >= Z._turretSlowUntil) {
      Z._turretSlowUntil = 0;
      Z._turretSlowMul = 1.0;
    }
    if (S().combo > 0 && Z._time - Z._lastKillTime > 2.0) { S().combo = 0; }

    var zs = S().zombies;
    var removeAny = false;
    // 이번 스텝: 위층 좀비 수(계단 제한), 줄 서기 기준 좀비
    var up = 0, blk = Z._blk;
    blk.length = 0;
    for (var q = 0; q < zs.length; q++) {
      var zq = zs[q];
      if (zq.state === 'dying') { continue; }
      if ((zq.fl | 0) > 0 || zq.climb) { up++; }
      if (zq.state === 'queue' || zq.state === 'climb' || zq.state === 'attack') { blk.push(zq); }
    }
    Z._upper = up;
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
    Z._stairBusy = [];
    Z._upper = 0;
    Z._blk.length = 0;
    Z._turretSlowUntil = 0;
    Z._turretSlowMul = 1.0;
    Z._nanErrorLogged = false;
    S().zombies = [];
    S().enemyShots = [];
    S().combo = 0;
    S().kills = 0;
  }

  function clear() {
    Z._stairBusy = [];
    Z._blk.length = 0;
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
    // 2부(js/act2.js): 연구 피해 보너스·방호복 등
    if (DD.Act2 && DD.Act2.dmgMul) { n *= DD.Act2.dmgMul(z, source); z._hitT = Z._time; }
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
    if (DD.Act2 && DD.Act2.resist) { resist = Math.max(resist, DD.Act2.resist(z)); }
    if (resist >= 1) { return; }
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
    findById: findById,
    damageArea: damageArea,
    applyEffect: applyEffect,
    getAliveCount: getAliveCount,
    getSpawnPoint: getSpawnPoint,
    sidesByDistance: sidesByDistance,
    getTurretSlowMul: function () { return Z._turretSlowMul; },
    upperCount: function () { return Z._upper; },
    stairBusyUntil: function (i) { return Z._stairBusy[i] || 0; },
    time: function () { return Z._time; },
    UPPER_CAP: UPPER_CAP,
    getRemoteReloadBonus: function () { return 0; },
    setDayRun: function (on) { Z.dayRun = !!on; }
  };
})();
