(function () {
  'use strict';

  var DD = window.DD;
  if (!DD) {
    return;
  }

  var Player = {};
  var RADIUS = 0.25;
  var BASE_SPEED = 3.0;
  var RUN_MUL = 1.5;
  var DASH_MUL = 3.0;
  var DASH_TIME = 0.2;
  var DASH_CD = 2.0;
  var LOOK_SENS = 0.0025;
  var PITCH_MAX = 0.62;       // 위아래 시점 한계(약 ±35°) — render.js 와 같게
  var PITCH_MIN_UP = -0.85;   // 위층에서는 창밖 아래(마당)를 더 내려다볼 수 있게(약 -49°)
  var TURN_SPEED = 2.6;
  var HEAL_PER_SEC = 5.0;
  var INTERACT_RANGE = 1.2;
  var MAX_HP = 100;
  var GUIDE_DURATION = 20.0;

  var ACCEL = 14.0;        // 가속(부드러운 출발/정지)
  var DASH_SPEED = 9.0;
  var CORNER_NUDGE = 0.22; // 모서리에 걸릴 때 옆으로 밀어 주는 최대 거리

  var bob = 0;
  var bobPhase = 0;
  var velX = 0;
  var velY = 0;
  var moveAmt = 0;         // 0..1 (무기 흔들림·퍼짐에 사용)
  var sprinting = false;
  var dashDirX = 0;
  var dashDirY = 0;
  var wasDashing = false;
  var hurtT = 0;
  var dashT = 0;
  var dashCd = 0;
  var dead = false;
  var healAcc = 0;
  var interactHeld = false;
  var lastMove = { x: 0, y: 0 };
  var lastLook = { dx: 0, dy: 0 };
  var guideActive = false;
  var guideTimer = 0;
  var guideDone = false;
  var guideDoorOutside = null;

  function clamp(v, a, b) {
    if (v < a) {
      return a;
    }
    if (v > b) {
      return b;
    }
    return v;
  }

  function dist(x1, y1, x2, y2) {
    var dx = x2 - x1;
    var dy = y2 - y1;
    return Math.sqrt(dx * dx + dy * dy);
  }

  function normalizeAngle(a) {
    while (a > Math.PI) {
      a -= Math.PI * 2;
    }
    while (a < -Math.PI) {
      a += Math.PI * 2;
    }
    return a;
  }

  function solidAt(x, y, fl) {
    var map = DD.Map;
    if (!map || typeof map.isSolid !== 'function') {
      return false;
    }
    return map.isSolid(x, y, 'player', fl == null ? (DD.State.floor | 0) : fl);
  }

  // ---------------------------------------------------------------- 높이(층 단위 연속값)·점프 (2026-11 3D)
  // DD.State.pz = 발 높이(절대, 층 단위: 1층 바닥 0, 2층 바닥 1 …). 계단은 경사로라 걸으며 높이가 이어진다.
  // 수평 충돌은 언제나 '디딘 바닥' 기준(점프해도 벽·울타리·난간을 넘지 못함 → 집 밖으로 나가거나 층을 건너뛸 수 없다).
  var STEP = 0.15;          // 한 번에 오르내릴 수 있는 턱(층 단위 ≈ 45cm)
  var PLAYER_H = 0.6;       // 키(층 단위 ≈ 1.8m) — 천장 판정
  var GRAV = 8.0;           // 중력(층/초²)
  var JUMP_V = 2.53;        // 점프 속도(층/초) → 약 0.40층(≈1.2m, 실내 1층은 천장에 막혀 0.36층). 체공 0.63초
  // 점프로 넘기(2026-11): 발코니 난간·계단 난간(높이 RAIL 0.34층)을 뛰어넘어 아래로 떨어질 수 있다.
  //  - 아래로 STEP 넘게 낮은 곳으로: 공중이고 발이 난간 위(RAIL_CLEAR)일 때만. 걸어서는 여전히 난간에 막힘
  //  - 위로 STEP 넘게 높은 곳으로: 경사로(계단) 위로만, 발 높이 + STEP 까지. 마당 → 2층 발코니(1층 높이)는 불가
  //  - 머리가 들어갈 곳의 천장(위층 바닥 판)에 닿으면 막힘 → 바닥 판을 뚫고 층을 건너뛰지 못함
  //  - 낙하 피해 없음(착지 소리·화면 흔들림만)
  var RAIL_CLEAR = 0.3;
  var curGround = 0, vz = 0, grounded = true, jumpBuf = 0;
  // (x,y) 의 디딜 바닥. refZ(발 높이 근처)에서 시작해 그 층에 바닥이 없으면(발코니 밖 허공 ' ', 계단 구멍 'V') 아래층으로
  function groundInfo(x, y, refZ) {
    var map = DD.Map;
    var g = map && map.stairGeomAt ? map.stairGeomAt(x, y) : null;
    if (g) return { z: map.rampZ(g, x, y), fl: g.fl, ramp: g };
    var f = Math.round(refZ);
    var fmin = map && map.minFloor ? map.minFloor() : 0;   // 2부 지하층이 있으면 -1
    var ftop = map && map.topFloor ? map.topFloor() : 2;
    if (f < fmin) f = fmin; else if (f > ftop) f = ftop;
    if (map && map.cell) {
      var cx = Math.floor(x), cy = Math.floor(y);
      while (f > 0) { var c = map.cell(cx, cy, f); if (c !== ' ' && c !== 'V') break; f--; }
      // 1층의 지하 계단 구멍(V) 위: 지하 바닥으로
      if (f === 0 && fmin < 0 && map.cell(cx, cy, 0) === 'V') f = -1;
    }
    return { z: f, fl: f, ramp: null };
  }
  function ceilingAt(x, y, gz) {
    var map = DD.Map;
    var g = map && map.stairGeomAt ? map.stairGeomAt(x, y) : null;
    if (g) return g.to + 1 - 0.04;
    var f = Math.floor(gz + 0.001);
    if (f < 0) return f + 1 - 0.04;   // 지하: 어디나 천장(1층 바닥 판)
    if (f >= 3) return 99;            // 옥상: 하늘
    if (map && map.inFoot && map.inFoot(x, y) && !(map.isBooth && map.isBooth(Math.floor(x), Math.floor(y)))) return f + 1 - 0.04;
    return 99;
  }
  function syncHeight() {
    var S = DD.State;
    var gi = groundInfo(S.px, S.py, S.floor | 0);
    if (!(typeof S.pz === 'number' && isFinite(S.pz))) { curGround = gi.z; S.pz = gi.z; vz = 0; grounded = true; return; }
    if (!grounded) return;   // 뛰거나 떨어지는 중: 층·바닥은 updateVertical 이 정함
    if (Math.round(curGround) !== (S.floor | 0) && !gi.ramp || Math.abs(gi.z - curGround) > 0.5) {
      curGround = gi.z; S.pz = gi.z; vz = 0; grounded = true;
    }
  }
  function refZ() { return grounded ? curGround : DD.State.pz; }
  function setPos(nx, ny) {
    DD.State.px = nx;
    DD.State.py = ny;
    curGround = groundInfo(nx, ny, refZ()).z;
  }

  function pitchMin() { return (DD.State.floor | 0) > 0 ? PITCH_MIN_UP : -PITCH_MAX; }

  // ---------------------------------------------------------------- 층 이동(계단)
  var stairCellKey = '';
  var stairCd = 0;
  var FLOOR_NAMES = ['1층', '2층', '3층', '옥상'];
  function floorName(f) { return f < -1 ? '지하 2층' : f < 0 ? '지하' : (FLOOR_NAMES[f] || ((f + 1) + '층')); }
  // st: Map 계단 {fl,x,y,to,land}
  function useStair(st, how) {
    if (!st || stairCd > 0) return false;
    var from = DD.State.floor | 0;
    var g = DD.Map && DD.Map.stairGeomOf ? DD.Map.stairGeomOf(st) : null;
    DD.State.floor = st.to;
    if (g && st.to < from) {
      // 경사로로 내려가기(버튼·E): 아래층 발치에 서서 방 쪽을 봄
      DD.State.px = g.fx + 0.5;
      DD.State.py = g.fy + 0.5;
      DD.State.dir = Math.atan2(g.dy, g.dx);
    } else {
      DD.State.px = st.land[0] + 0.5;
      DD.State.py = st.land[1] + 0.5;
      // 계단에서 방 안쪽(도착 칸 방향)을 바라봄
      DD.State.dir = Math.atan2(st.land[1] - st.y, st.land[0] - st.x);
    }
    curGround = st.to; DD.State.pz = st.to; vz = 0; grounded = true;
    velX = 0;
    velY = 0;
    stairCd = 0.45;
    stairCellKey = st.land[0] + ',' + st.land[1];
    unstick();
    DD.Bus.emit('floor:change', { floor: st.to, from: from, how: how || 'walk' });
    var hf = DD.Map && DD.Map.getHeartFloor ? DD.Map.getHeartFloor() : 2;
    var tip = st.to === hf ? ' — 💰 금고가 있는 층' : st.to === 3 ? ' — 🏙️ 기관총 진지·보급 상자·넓은 미니맵' : (st.to > 0 ? ' — 발코니로 나가 아래 마당 좀비를 쏠 수 있어요' : st.to < -1 ? ' — 🚀 미사일 연구소' : st.to < 0 ? ' — 🧪 지하 연구소' : '');
    DD.Bus.emit('toast', { text: (st.to > from ? '⬆ ' : '⬇ ') + floorName(st.to) + tip, duration: 1800 });
    if (DD.Audio && DD.Audio.play) { try { DD.Audio.play('ui'); } catch (e) { } }
    return true;
  }
  // 계단 칸에 걸어 들어가면 자동으로 오르내림(같은 칸에서 되돌아가지 않게 칸이 바뀔 때만)
  function updateStairs(dt) {
    if (stairCd > 0) stairCd -= dt;
    var map = DD.Map;
    if (!map || !map.stairAt) return;
    // 경사로 계단: 디딘 높이가 층을 정한다(경사로 아래 절반 = 아래층, 위 절반 = 위층)
    var nf = grounded ? Math.round(curGround) : Math.floor(DD.State.pz + 0.3);   // 공중: 발 높이로(발코니에서 뛰어내리면 반쯤 떨어졌을 때 1층)
    var nfMin = map.minFloor ? map.minFloor() : 0;
    var nfTop = map.topFloor ? map.topFloor() : 2;
    if (nf < nfMin) nf = nfMin; else if (nf > nfTop) nf = nfTop;
    nf = nf | 0;   // Math.round(-0.3) = -0 → 0 (지하에서 올라온 뒤 -0 이 남지 않게)
    var from = DD.State.floor | 0;
    if (nf !== from) {
      DD.State.floor = nf;
      DD.Bus.emit('floor:change', { floor: nf, from: from, how: 'walk' });
      var hf = DD.Map && DD.Map.getHeartFloor ? DD.Map.getHeartFloor() : 2;
      var tip = nf === hf ? ' — 💰 금고가 있는 층' : (nf > 0 && nf > from ? ' — 발코니로 나가 아래 마당 좀비를 쏠 수 있어요' : nf < 0 ? ' — 🧪 지하 연구소' : '');
      DD.Bus.emit('toast', { text: (nf > from ? '⬆ ' : '⬇ ') + floorName(nf) + tip, duration: 1800 });
      return;
    }
    // 경사로가 없는 옛 계단 칸(데이터에 경사로를 만들 자리가 없을 때)만 예전처럼 걸어 들어가면 이동
    var cx = Math.floor(DD.State.px), cy = Math.floor(DD.State.py);
    var key = cx + ',' + cy;
    if (key === stairCellKey) return;
    stairCellKey = key;
    var st = map.stairAt(cx, cy, DD.State.floor | 0);
    if (st && !(map.stairGeomOf && map.stairGeomOf(st))) useStair(st, 'walk');
  }
  // 점프·중력·착지(천장에 머리 닿으면 멈춤)
  function updateVertical(dt) {
    var S = DD.State;
    var input = DD.Input;
    if (input && input.consumeJump && input.consumeJump()) jumpBuf = 0.12;
    if (jumpBuf > 0) jumpBuf -= dt;
    var pz = S.pz;
    if (grounded && jumpBuf > 0) {
      jumpBuf = 0;
      grounded = false;
      vz = JUMP_V;
      DD.Bus.emit('player:jump', { x: S.px, y: S.py, z: pz });
      if (DD.Audio && DD.Audio.play) { try { DD.Audio.play('dash'); } catch (e) { } }
    }
    if (!grounded) {
      vz -= GRAV * dt;
      pz += vz * dt;
      var ceil = ceilingAt(S.px, S.py, curGround);
      if (pz + PLAYER_H > ceil) { pz = ceil - PLAYER_H; if (vz > 0) vz = 0; }
      if (pz <= curGround) {
        pz = curGround;
        grounded = true;
        if (vz < -1.2) DD.Bus.emit('player:land', { x: S.px, y: S.py, z: pz, v: -vz });
        vz = 0;
      }
    } else {
      pz = curGround;
    }
    S.pz = pz;
  }
  // E 키·계단 버튼: 가까운 계단 사용
  function stairNearby() {
    var map = DD.Map;
    if (!map || !map.stairNear) return null;
    return map.stairNear(DD.State.px, DD.State.py, DD.State.floor | 0, 1.6);
  }

  // 높이를 아는 이동 판정: 그 자리 바닥이 지금 바닥과 턱(STEP) 넘게 다르면 막힘(계단 옆면·난간), 그다음 그 층의 벽 판정
  function blockedAt(x, y) {
    var S = DD.State;
    var gi = groundInfo(x, y, refZ());
    var dz = gi.z - curGround;
    if (dz > STEP) {
      // 더 높은 곳: 공중에서 경사로 위로만(발 높이 + STEP 까지)
      if (grounded || !gi.ramp || gi.z > S.pz + STEP) return true;
    } else if (dz < -STEP) {
      // 더 낮은 곳(난간 너머): 공중이고 발이 난간 위일 때만. 경사로 옆 난간은 낮은 쪽 기준
      if (grounded) return true;
      var here = groundInfo(S.px, S.py, refZ());
      var base = (gi.ramp || here.ramp) ? Math.min(gi.z, curGround) : curGround;
      if (S.pz < base + RAIL_CLEAR) return true;
    }
    if (!grounded && (Math.floor(x) !== Math.floor(S.px) || Math.floor(y) !== Math.floor(S.py))) {
      // 머리 위 천장(위층 바닥 판): 들어갈 칸 천장보다 머리가 높으면 막힘
      if (S.pz + PLAYER_H > ceilingAt(x, y, gi.z) + 0.001) return true;
    }
    // 공중에서 발이 난간 위면 위층의 허공(' ')·계단 구멍(V) 칸은 막지 않음(난간을 넘어감)
    var over = !grounded && curGround >= 0.999 && S.pz >= curGround + RAIL_CLEAR;
    return blocked2D(x, y, gi.fl, over ? Math.round(curGround) : -1);
  }
  function blocked2D(x, y, fl, airFl) {
    var minX = Math.floor(x - RADIUS);
    var maxX = Math.floor(x + RADIUS);
    var minY = Math.floor(y - RADIUS);
    var maxY = Math.floor(y + RADIUS);
    for (var cx = minX; cx <= maxX; cx++) {
      for (var cy = minY; cy <= maxY; cy++) {
        if (solidAt(cx, cy, fl)) {
          if (airFl > 0 && DD.Map.cell) { var ac = DD.Map.cell(cx, cy, airFl); if ((ac === ' ' || ac === 'V') && !solidAt(cx, cy, 0)) continue; }
          if (fl < 0) return true;   // 지하: 칸 전체가 바위·벽
          // 집 바깥벽: 얇은 판만 막는다(판까지 다가갈 수 있음)
          var tb = DD.Map.thinBoxes ? DD.Map.thinBoxes(cx, cy) : null;
          if (!tb) return true;
          for (var bi = 0; bi < tb.length; bi++) {
            var bb = tb[bi];
            if (x + RADIUS > bb[0] && x - RADIUS < bb[2] && y + RADIUS > bb[1] && y - RADIUS < bb[3]) return true;
          }
        }
      }
    }
    return false;
  }

  // 한 축 이동: 막히면 벽에 딱 붙이고, 모서리에 살짝 걸린 경우 옆으로 밀어 미끄러지게
  function moveAxis(axis, amount) {
    if (amount === 0) {
      return true;
    }
    var px = DD.State.px;
    var py = DD.State.py;
    var nx = axis === 'x' ? px + amount : px;
    var ny = axis === 'y' ? py + amount : py;
    if (!blockedAt(nx, ny)) {
      setPos(nx, ny);
      return true;
    }
    // 모서리 보정: 수직 방향으로 조금 옮기면 지나갈 수 있으면 옮김
    var step = Math.min(Math.abs(amount), 0.06);
    for (var k = 1; k <= 4; k++) {
      var off = CORNER_NUDGE * k / 4;
      for (var sgn = -1; sgn <= 1; sgn += 2) {
        var tx = axis === 'x' ? nx : px + sgn * off;
        var ty = axis === 'y' ? ny : py + sgn * off;
        var sx = axis === 'x' ? px : px + sgn * off;
        var sy = axis === 'y' ? py : py + sgn * off;
        if (!blockedAt(sx, sy) && !blockedAt(tx, ty)) {
          // 옆으로는 조금씩만(순간이동 느낌 없게)
          if (axis === 'x') {
            setPos(px, py + sgn * Math.min(off, step));
          } else {
            setPos(px + sgn * Math.min(off, step), py);
          }
          return false;
        }
      }
    }
    // 벽에 딱 붙이기(틈 없이)
    var dir = amount > 0 ? 1 : -1;
    var lo = 0;
    var hi = Math.abs(amount);
    for (var it = 0; it < 6; it++) {
      var mid = (lo + hi) / 2;
      var mx = axis === 'x' ? px + dir * mid : px;
      var my = axis === 'y' ? py + dir * mid : py;
      if (blockedAt(mx, my)) {
        hi = mid;
      } else {
        lo = mid;
      }
    }
    if (axis === 'x') {
      setPos(px + dir * lo, py);
    } else {
      setPos(px, py + dir * lo);
    }
    return false;
  }

  // 끼임 탈출(터렛이 발밑에 놓이거나 위치가 벽 안으로 바뀐 경우)
  function unstick() {
    var px = DD.State.px;
    var py = DD.State.py;
    if (!blockedAt(px, py)) {
      return;
    }
    for (var r = 1; r <= 6; r++) {
      for (var a = 0; a < 16; a++) {
        var ang = a / 16 * Math.PI * 2;
        var tx = px + Math.cos(ang) * r * 0.25;
        var ty = py + Math.sin(ang) * r * 0.25;
        if (!blockedAt(tx, ty)) {
          setPos(tx, ty);
          return;
        }
      }
    }
  }

  function isInsideHouse(x, y) {
    if ((DD.State.floor | 0) > 0) return true;
    var stage = DD.Maps.stages[DD.State.expansion];
    var grid = stage.grid;
    var cx = Math.floor(x);
    var cy = Math.floor(y);
    if (cy < 0 || cy >= grid.length || cx < 0 || cx >= grid[0].length) {
      return false;
    }
    var ch = grid[cy][cx];
    return ch === 'i' || ch === 'P' || ch === 'H' || ch === 'U';
  }

  function isOutsideFloor(ch) {
    return ch === '.' || ch === ',' || ch === 'S';
  }

  // 가장 가까운 문 바로 바깥(마당) 칸. 터렛·벽으로 막힌 칸은 건너뜀.
  function findDoorOutside(fromX, fromY) {
    var stage = DD.Maps.stages[DD.State.expansion];
    if (!stage) {
      return null;
    }
    var grid = stage.grid;
    var segments = stage.segments || [];
    var best = null;
    var bestD = Infinity;
    if (fromX === undefined) {
      fromX = DD.State.px;
      fromY = DD.State.py;
    }
    for (var i = 0; i < segments.length; i++) {
      var seg = segments[i];
      if (seg.type !== 'door') {
        continue;
      }
      var cells = seg.cells || [];
      for (var j = 0; j < cells.length; j++) {
        var dx = cells[j][0];
        var dy = cells[j][1];
        var dirs = [[1, 0], [-1, 0], [0, 1], [0, -1]];
        for (var k = 0; k < dirs.length; k++) {
          var nx = dx + dirs[k][0];
          var ny = dy + dirs[k][1];
          if (ny < 0 || ny >= grid.length || nx < 0 || nx >= grid[0].length) {
            continue;
          }
          if (!isOutsideFloor(grid[ny][nx])) {
            continue;
          }
          // 한 칸 더 바깥(1.5칸)에 세워 문에 끼지 않게
          var ox = nx + dirs[k][0];
          var oy = ny + dirs[k][1];
          var tx = nx + 0.5;
          var ty = ny + 0.5;
          if (oy >= 0 && oy < grid.length && ox >= 0 && ox < grid[0].length && isOutsideFloor(grid[oy][ox])) {
            tx += dirs[k][0] * 0.5;
            ty += dirs[k][1] * 0.5;
          }
          if (blockedAt(tx, ty)) {
            continue;
          }
          var d = dist(fromX, fromY, dx + 0.5, dy + 0.5);
          if (d < bestD) {
            bestD = d;
            best = { x: tx, y: ty, doorX: dx + 0.5, doorY: dy + 0.5 };
          }
        }
      }
    }
    return best;
  }

  function onNightStart() {
    if (dead && DD.State.hp > 0) {
      dead = false;
    }
    velX = 0;
    velY = 0;
    if ((DD.State.floor | 0) > 0) {
      DD.Bus.emit('toast', { text: '🪟 ' + floorName(DD.State.floor | 0) + '에서 밤을 맞습니다 — 발코니에서 아래 좀비를 쏘세요', duration: 2400 });
    } else if (isInsideHouse(DD.State.px, DD.State.py)) {
      // 자리는 옮기지 않는다(낮·밤 전환에도 위치·층·방향 유지) — 알림만
      DD.Bus.emit('toast', { text: '🚪 문 밖 마당으로 나가 좀비를 막으세요', duration: 2200 });
    }
    unstick();

    if (DD.State.day === 1) {
      guideActive = true;
      guideTimer = GUIDE_DURATION;
      guideDone = false;
      guideDoorOutside = findDoorOutside();
    } else {
      guideActive = false;
      guideTimer = 0;
      guideDone = false;
      guideDoorOutside = null;
      DD.State.guideTarget = null;
    }
  }

  function onDayStart() {
    if (dead && DD.State.hp > 0) {
      dead = false;
    }
    velX = 0;
    velY = 0;
    unstick();   // 자리 유지. 혹시 그 자리가 막혔으면 같은 층 가장 가까운 빈 곳으로만 살짝 민다
    guideActive = false;
    DD.State.guideTarget = null;
  }

  function onZombieHit() {
    if (guideActive && !guideDone) {
      guideDone = true;
      guideActive = false;
      DD.State.guideTarget = null;
    }
  }

  function updateGuide(dt) {
    if (!guideActive) {
      return;
    }
    guideTimer -= dt;
    if (guideTimer <= 0) {
      guideActive = false;
      guideDone = true;
      DD.State.guideTarget = null;
      return;
    }

    var zombies = DD.State.zombies || [];
    var best = null;
    var bestD = Infinity;
    for (var i = 0; i < zombies.length; i++) {
      var z = zombies[i];
      if (z.state === 'dying') {
        continue;
      }
      var d = dist(DD.State.px, DD.State.py, z.x, z.y);
      if (d < bestD) {
        bestD = d;
        best = z;
      }
    }

    if (best) {
      DD.State.guideTarget = { x: best.x, y: best.y };
    } else if (guideDoorOutside) {
      DD.State.guideTarget = { x: guideDoorOutside.x, y: guideDoorOutside.y };
    }
  }

  function updateMovement(dt) {
    var input = DD.Input;
    var move = input.getMovement();
    var look = input.getLook();
    lastMove = move;
    lastLook = look;

    // 조준경 배율만큼 시점 감도를 낮춤
    var zk = 1 / Math.max(1, DD.State.zoom || 1);
    var ldx = (look.dx || 0) * zk;
    if (ldx !== 0) {
      DD.State.dir += ldx * LOOK_SENS;
    }
    var ldy = (look.dy || 0) * zk;
    if (ldy !== 0) {
      var pv = (DD.State.pitch || 0) - ldy * LOOK_SENS;
      var pmin = pitchMin();
      DD.State.pitch = pv > PITCH_MAX ? PITCH_MAX : (pv < pmin ? pmin : pv);
    }
    if ((DD.State.pitch || 0) < pitchMin()) DD.State.pitch = pitchMin(); // 1층으로 내려오면 한계 안으로
    var turn = (look.turn || 0) * zk;
    if (turn !== 0) {
      // 배속 중에도 방향키 회전은 실제 시간 속도(한 프레임에 여러 번 update 가 돌므로 나눔)
      DD.State.dir += turn * TURN_SPEED * dt * ((DD.Main && DD.Main.turnScale) || 1);
    }
    DD.State.dir = normalizeAngle(DD.State.dir);

    var mx = move.x || 0;
    var my = move.y || 0;
    var len = Math.sqrt(mx * mx + my * my);
    if (len > 1) {
      mx = mx / len;
      my = my / len;
      len = 1;
    }

    var speed = BASE_SPEED;
    sprinting = !!(input.run && input.run()) && len > 0.1 && my < 0.3;
    if (sprinting) {
      speed = speed * RUN_MUL;
    }
    var stats = null;
    if (DD.Weapons && typeof DD.Weapons.getStats === 'function') {
      stats = DD.Weapons.getStats();
    }
    if (stats && stats.move) {
      speed = speed * (1 + stats.move);
    }

    var dir = DD.State.dir;
    var fwdX = Math.cos(dir);
    var fwdY = Math.sin(dir);
    var rightX = -Math.sin(dir);
    var rightY = Math.cos(dir);
    var tvx = (fwdX * (-my) + rightX * mx) * speed;
    var tvy = (fwdY * (-my) + rightY * mx) * speed;

    // 대시(스페이스): 입력 모듈의 대시 상태를 따름 — 이동 방향(없으면 앞)으로 짧게 돌진
    var ds = input.getDashState ? input.getDashState() : null;
    var dashing = !!(ds && ds.active);
    if (dashing && !wasDashing) {
      var l2 = Math.sqrt(tvx * tvx + tvy * tvy);
      if (l2 > 0.01) {
        dashDirX = tvx / l2;
        dashDirY = tvy / l2;
      } else {
        dashDirX = fwdX;
        dashDirY = fwdY;
      }
      if (DD.Audio && DD.Audio.play) {
        DD.Audio.play('dash');
      }
    }
    wasDashing = dashing;
    dashT = dashing ? 0.1 : 0;

    if (dashing) {
      velX = dashDirX * DASH_SPEED;
      velY = dashDirY * DASH_SPEED;
    } else {
      var k = 1 - Math.exp(-ACCEL * dt);
      velX += (tvx - velX) * k;
      velY += (tvy - velY) * k;
      if (len === 0 && Math.abs(velX) < 0.02 && Math.abs(velY) < 0.02) {
        velX = 0;
        velY = 0;
      }
    }

    // 큰 dt 에서 벽 통과 방지: 0.2 칸씩 나눠 이동
    var sx = velX * dt;
    var sy = velY * dt;
    var steps = Math.max(1, Math.ceil(Math.max(Math.abs(sx), Math.abs(sy)) / 0.2));
    for (var i = 0; i < steps; i++) {
      if (!moveAxis('x', sx / steps)) {
        velX *= 0.5;
      }
      if (!moveAxis('y', sy / steps)) {
        velY *= 0.5;
      }
    }

    var spd = Math.sqrt(velX * velX + velY * velY);
    moveAmt = clamp(spd / BASE_SPEED, 0, 1.5);
    bobPhase += dt * (4 + 7 * clamp(spd / BASE_SPEED, 0, 1.6));
    bob = Math.sin(bobPhase) * 0.05 * clamp(moveAmt, 0, 1);
  }

  function updateDash(dt) {
    // 대시는 updateMovement 에서 처리(Input.getDashState)
  }

  function updateHeal(dt) {
    if (DD.State.phase !== 'day') {
      return;
    }
    if (dead) {
      return;
    }
    if (DD.State.hp >= DD.State.maxHp) {
      return;
    }
    healAcc += HEAL_PER_SEC * dt;
    if (healAcc >= 1) {
      var amt = Math.floor(healAcc);
      healAcc -= amt;
      Player.heal(amt);
    }
  }

  function findInteractTarget() {
    var px = DD.State.px;
    var py = DD.State.py;
    var best = null;
    var bestD = INTERACT_RANGE;

    var mounts = DD.Maps && DD.Maps.stages;
    if (mounts && mounts[DD.State.expansion]) {
      var stage = mounts[DD.State.expansion];
      var list = stage.mounts || [];
      for (var i = 0; i < list.length; i++) {
        var m = list[i];
        if ((m.fl | 0) !== (DD.State.floor | 0)) continue;
        var d = dist(px, py, m.x + 0.5, m.y + 0.5);
        if (d < bestD) {
          bestD = d;
          best = { kind: 'mount', id: m.id };
        }
      }
    }

    var segs = (DD.State.floor | 0) > 0 ? [] : (DD.State.segments || []);
    var stn = stairNearby();
    if (stn) {
      var sd0 = dist(px, py, stn.x + 0.5, stn.y + 0.5) - 0.4; // 계단은 조금 더 우선
      if (sd0 < bestD) { bestD = sd0; best = { kind: 'stair', st: stn }; }
    }
    for (var j = 0; j < segs.length; j++) {
      var s = segs[j];
      if (s.hp >= s.maxHp) {
        continue;
      }
      var cells = s.cells || [];
      for (var k = 0; k < cells.length; k++) {
        var c = cells[k];
        var d2 = dist(px, py, c[0] + 0.5, c[1] + 0.5);
        if (d2 < bestD) {
          bestD = d2;
          best = { kind: 'segment', id: s.id };
        }
      }
    }
    // 지상 마을 바리케이드(js/world.js)
    var wt = DD.World && DD.World.interactTarget ? DD.World.interactTarget(px, py) : null;
    if (wt && (!best || wt.d < bestD)) best = wt;
    // 옥상 기관총 진지(js/roof.js): 잡고 있으면 E 는 늘 내리기
    var rt = DD.Roof && DD.Roof.interactTarget ? DD.Roof.interactTarget(px, py) : null;
    if (rt && (!best || rt.d < bestD || rt.what === 'unman')) best = rt;
    // 3부(js/act3.js): 지하 2층 조립대 · 옥상 미사일 발사대
    var a3 = DD.Act3 && DD.Act3.interactTarget ? DD.Act3.interactTarget(px, py) : null;
    if (a3 && (!best || a3.d < bestD)) best = a3;
    return best;
  }

  function segHp(id) {
    var segs = DD.State.segments || [];
    for (var i = 0; i < segs.length; i++) if (segs[i].id === id) return segs[i].hp;
    return 0;
  }

  function updateInteract(dt) {
    var input = DD.Input;
    var held = input.isInteracting();
    if (held && !interactHeld) {
      var target = findInteractTarget();
      if (target) {
        if (target.kind === 'stair') {
          useStair(target.st, 'key');
        } else if (target.kind === 'roof') {
          DD.Roof.interact(target);
        } else if (target.kind === 'act3') {
          DD.Act3.interact(target);
        } else if (target.kind === 'world') {
          DD.World.interact(target);
        } else if (target.kind === 'mount') {
          DD.Bus.emit('mount:select', { mountId: target.id });
        } else if (target.kind === 'segment') {
          var cost = DD.House.getRepairCost ? DD.House.getRepairCost(target.id) : 0;
          var before = segHp(target.id);
          DD.House.repairSegment(target.id);
          if (segHp(target.id) > before) {
            DD.Bus.emit('toast', { text: '🔧 수리 완료' + (cost > 0 ? ' (-' + cost + '코인)' : ''), duration: 1500 });
            if (DD.Audio && DD.Audio.play) { try { DD.Audio.play('purchase'); } catch (e) { } }
          }
        }
      } else {
        DD.Bus.emit('toast', { text: 'E: 가까이에 고칠 벽·설치대가 없어요', duration: 1400 });
      }
    }
    interactHeld = held;
  }

  function updateHurt(dt) {
    if (hurtT > 0) {
      hurtT -= dt;
      if (hurtT < 0) {
        hurtT = 0;
      }
    }
  }

  function update(dt) {
    simClock += dt * 1000;
    if (DD.State.state === 'menu' || DD.State.state === 'gameover' || DD.State.state === 'ending') {
      return;
    }
    if (DD.State.state === 'paused') {
      return;
    }
    if (DD.State.state === 'shop' || DD.State.state === 'house') {
      return;
    }
    if (dead && DD.State.hp > 0) {
      // 새 게임 등으로 체력이 채워졌는데 쓰러짐 표시가 남은 경우
      dead = false;
    }
    if (dead) {
      updateHurt(dt);
      return;
    }

    syncHeight();
    unstick();
    updateMovement(dt);
    if (DD.Roof && DD.Roof.manning && DD.Roof.manning()) DD.Roof.hold();   // 옥상 기관총을 잡고 있으면 그 자리에 고정
    updateStairs(dt);
    updateVertical(dt);
    updateDash(dt);
    updateHeal(dt);
    updateInteract(dt);
    updateHurt(dt);
    updateGuide(dt);
  }

  function init() {
    var stage = DD.Maps.stages[DD.State.expansion];
    var start = stage.playerStart;
    DD.State.px = start[0] + 0.5;
    DD.State.py = start[1] + 0.5;
    DD.State.dir = start[2];
    DD.State.pitch = 0;
    DD.State.floor = 0;
    DD.State.pz = 0;
    curGround = 0; vz = 0; grounded = true; jumpBuf = 0;
    stairCellKey = '';
    stairCd = 0;
    var hpMax = Math.max(1, Math.round(MAX_HP * (DD.Cfg ? DD.Cfg.get('playerHp') : 1)));
    DD.State.maxHp = hpMax;
    DD.State.hp = hpMax;
    dead = false;
    bob = 0;
    bobPhase = 0;
    hurtT = 0;
    dashT = 0;
    dashCd = 0;
    healAcc = 0;
    interactHeld = false;
    lastMove = { x: 0, y: 0 };
    lastLook = { dx: 0, dy: 0 };
    guideActive = false;
    guideTimer = 0;
    guideDone = false;
    guideDoorOutside = null;
    DD.State.guideTarget = null;
  }

  // 공격한 좀비 방향 추정(가장 가까운 공격 중 좀비)
  function attackerAngle(src) {
    if (src && typeof src.x === 'number') {
      return Math.atan2(src.y - DD.State.py, src.x - DD.State.px);
    }
    var zs = DD.State.zombies || [];
    var best = null;
    var bestD = 3.0;
    for (var i = 0; i < zs.length; i++) {
      var z = zs[i];
      if (!z || z.state === 'dying') {
        continue;
      }
      if ((z.fl | 0) !== (DD.State.floor | 0)) {
        continue;
      }
      var d = dist(DD.State.px, DD.State.py, z.x, z.y);
      if (z.state === 'attack') {
        d -= 0.5;
      }
      if (d < bestD) {
        bestD = d;
        best = z;
      }
    }
    if (!best) {
      return null;
    }
    return Math.atan2(best.y - DD.State.py, best.x - DD.State.px);
  }

  var invulnUntil = 0; // 부활 직후 잠깐 무적(ms, performance.now 기준)
  // 시뮬레이션 시계(ms): 배속(x2..x10)에서도 무적 시간이 게임 시간 기준이 되게 update(dt) 로만 흐름
  var simClock = 0;
  function nowMs() { return simClock; }

  function takeDamage(dmg, src) {
    if (dead || DD.State.hp <= 0) {
      return;
    }
    if (nowMs() < invulnUntil) {
      return;
    }
    if (!(dmg > 0)) {
      return;
    }
    DD.State.hp -= dmg;
    if (DD.State.hp < 0) {
      DD.State.hp = 0;
    }
    hurtT = 0.5;
    var ang = attackerAngle(src);
    DD.Bus.emit('player:hurt', {
      damage: dmg,
      source: (src && src.kind) || 'zombie',
      angle: ang,
      x: DD.State.px,
      y: DD.State.py
    });
    if (DD.State.hp <= 0) {
      Player.die();
    }
  }

  function heal(amount) {
    if (dead) {
      return;
    }
    DD.State.hp += amount;
    if (DD.State.hp > DD.State.maxHp) {
      DD.State.hp = DD.State.maxHp;
    }
  }

  function die() {
    if (dead) {
      return;
    }
    dead = true;
    DD.State.hp = 0;
    DD.Bus.emit('player:down', {});
  }

  // 살아 있는 좀비까지의 가장 짧은 거리(보스는 3칸 더 가깝게 친다)
  function nearestZombieDist(x, y) {
    var zs = DD.State.zombies || [], best = Infinity;
    for (var i = 0; i < zs.length; i++) {
      var z = zs[i];
      if (!z || z.state === 'dying' || z.state === 'dead' || !(z.hp > 0)) continue;
      if (z.fl) continue;
      var d = dist(x, y, z.x, z.y);
      if (z.boss || (z.type && String(z.type).indexOf('boss') !== -1)) d -= 3;
      if (d < best) best = d;
    }
    return best;
  }
  function safeReviveSpot(stage) {
    var start = stage.playerStart;
    var sx = start[0] + 0.5, sy = start[1] + 0.5;
    if (nearestZombieDist(sx, sy) >= 7) return null; // 원래 자리가 안전하면 그대로
    var grid = stage.grid, cands = [];
    for (var y = 0; y < grid.length; y++) {
      for (var x = 0; x < grid[y].length; x++) {
        var ch = grid[y][x];
        if (ch === 'i' || ch === 'P') cands.push({ x: x + 0.5, y: y + 0.5 });
      }
    }
    var segs = stage.segments || [];
    for (var i = 0; i < segs.length; i++) {
      if (segs[i].type !== 'door') continue;
      var cs = segs[i].cells || [];
      for (var j = 0; j < cs.length; j++) {
        var o = null;
        try { o = findDoorOutside(cs[j][0] + 0.5, cs[j][1] + 0.5); } catch (e) { o = null; }
        if (o) cands.push({ x: o.x, y: o.y });
      }
    }
    var best = null, bestD = -1;
    for (var k = 0; k < cands.length; k++) {
      var c = cands[k];
      if (blockedAt(c.x, c.y)) continue;
      var d = nearestZombieDist(c.x, c.y);
      if (d > bestD) { bestD = d; best = c; }
    }
    return best;
  }

  // 쓰러졌을 때만 부활(알림·소리). 쓰러지지 않았으면 체력만 채움.
  function revive() {
    var wasDead = dead || DD.State.hp <= 0;
    dead = false;
    DD.State.hp = DD.State.maxHp;
    velX = 0;
    velY = 0;
    if (!wasDead) {
      return false;
    }
    var stage = DD.Maps.stages[DD.State.expansion];
    var start = stage.playerStart;
    DD.State.px = start[0] + 0.5;
    DD.State.py = start[1] + 0.5;
    DD.State.dir = start[2];
    DD.State.pitch = 0;
    DD.State.floor = 0;
    // 밤: 좀비(특히 보스)가 부활 지점 근처에 있으면 집 안·문 앞 중 좀비에서 가장 먼 곳에서 일어난다
    if (DD.State.phase === 'night') {
      var safe = safeReviveSpot(stage);
      if (safe) { DD.State.px = safe.x; DD.State.py = safe.y; }
      invulnUntil = nowMs() + 2500;
    }
    unstick();
    // 밤에 부활하면 집 안(안전)에서 가장 가까운 문을 바라보게
    if (DD.State.phase === 'night') {
      var door = findDoorOutside(DD.State.px, DD.State.py);
      if (door) {
        DD.State.dir = Math.atan2(door.doorY - DD.State.py, door.doorX - DD.State.px);
      }
    }
    DD.Bus.emit('player:revive', {});
    return true;
  }

  Player.init = init;
  Player.update = update;
  Player.takeDamage = takeDamage;
  Player.heal = heal;
  Player.die = die;
  Player.revive = revive;
  Player.isGrounded = function () { return grounded; };
  Player.eyeZ = function () { return (+DD.State.pz || 0) + 0.52; };
  Player.isDead = function () {
    return dead;
  };
  Player.moveFrac = function () {
    return clamp(moveAmt, 0, 1);
  };
  Player.bobPhase = function () {
    return bobPhase;
  };
  Player.isSprinting = function () {
    return sprinting;
  };
  Player.isDashing = function () {
    return wasDashing;
  };
  Player.findDoorOutside = findDoorOutside;
  Player.useStair = function (st) { return useStair(st || stairNearby(), 'button'); };
  Player.stairNearby = stairNearby;
  Player.floorName = floorName;
  Player.pitchMin = pitchMin;

  DD.State.bob = 0;
  DD.State.hurtT = 0;
  Object.defineProperty(DD.State, 'bob', {
    get: function () {
      return bob;
    },
    set: function (v) {
      bob = v;
    }
  });
  Object.defineProperty(DD.State, 'hurtT', {
    get: function () {
      return hurtT;
    },
    set: function (v) {
      hurtT = v;
    }
  });

  DD.Bus.on('night:start', onNightStart);
  DD.Bus.on('day:start', onDayStart);
  DD.Bus.on('zombie:hit', onZombieHit);

  DD.Player = Player;
})();
