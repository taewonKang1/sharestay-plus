/* 유도 미사일(바나나 캐논·로켓 터렛) — 3D 상태와 비례 항법 유도.
 *
 * 투사체(DD.State.projectiles 의 p.homing === true) 필드 — 3D 렌더러가 그대로 그리면 된다:
 *   p.x, p.y      세계 좌표(칸)            p.z     높이(층 단위, 땅 0 · 2층 바닥 1 · 3층 바닥 2)
 *   p.vx,p.vy,p.vz 속도(칸/초)             p.fl    지금 있는 층(= floor(z), 0..2)
 *   p.kind 'rocket'                        p.type  'banana'(바나나 캐논) | 'turret_rocket'(로켓 터렛)
 *   p.targetId    쫓는 좀비 id(-1 = 없음)   p.speed 현재 속력, p.age 발사 후 시간, p.life 남은 수명(초)
 *   p.owner 'player'|'turret'              p.dmg, p.radius 폭발 피해·반경
 * 이벤트: 'missile:launch' {id,type,owner,x,y,z,targetId}, 'missile:explode' {id,type,owner,x,y,z,fl,r,hit}
 *
 * 유도: 목표 방향과 진행 방향 차이가 크면(>50°) 최대 선회율로 추격(pure pursuit), 작으면 비례 항법
 *   a = N · (Ω × V),  Ω = (r × v_rel) / |r|²  (r: 미사일→목표, v_rel: 목표 속도 - 미사일 속도)
 * 횡가속은 속력 × 선회율로 제한(선회 반경 = 속력/선회율) → 가까이서 급히 옆으로 비키는 빠른 좀비는 가끔 피한다.
 * 목표가 죽으면 진행 방향 앞 원뿔 안에서 새 목표를 찾는다. 0.1칸 이하 걸음으로 움직이며 벽·바닥 판·땅에 닿으면 터진다
 * (벽을 뚫고 지나가지 않음). 근접 신관: 목표 몸통에 닿거나, 0.55칸 안에서 멀어지기 시작하면 폭발.
 * 폭발 피해: 반경 안 좀비에게 중심 100% → 가장자리 50%, 벽·바닥 판 너머는 안 맞음.
 * 난수는 쓰지 않는다(시험 결정성). 시간은 dt 만 쓴다.
 */
(function () {
  'use strict';

  var DD = window.DD = window.DD || {};

  // 종류별 성능
  var TYPES = {
    banana:        { v0: 6, vmax: 11, accel: 22, turn: 4.2, nav: 4, life: 2.4, fuse: 0.5, seekCone: 75, seekRange: 8, arm: 0.12 },
    turret_rocket: { v0: 6, vmax: 10, accel: 18, turn: 3.6, nav: 4, life: 2.6, fuse: 0.5, seekCone: 70, seekRange: 9, arm: 0.15 },
    // ⭐ M32 40mm 유탄: 유도 없이 곡사(중력 grav 층/초²), 닿으면 터짐
    m32:           { v0: 13, vmax: 99, accel: 0, turn: 0, nav: 0, life: 3.0, fuse: 0.5, seekCone: 0, seekRange: 0, arm: 99, ballistic: true, grav: 1.3 },
    // ⭐ 스마트 유도 유탄(M32 전설 파츠): 중력 없이 좀비를 쫓아감
    m32h:          { v0: 11, vmax: 15, accel: 10, turn: 5, nav: 4, life: 3.0, fuse: 0.5, seekCone: 70, seekRange: 10, arm: 0.1 }
  };
  var STEP = 0.1;           // 한 걸음 최대 이동(칸) — 얇은 벽(0.2)도 못 뚫게
  var BODY_R = 0.3;         // 좀비 몸통 반지름(크기 배수)
  var OPEN_FUSE = 0.55;     // 이 거리 안에서 멀어지기 시작하면 터짐
  var DODGE_R = 2.6;        // 날쌘 좀비가 피하려는 거리
  var DODGE_P = 0.4;        // 피하려는 확률
  var GIMBAL_R = 1.8, GIMBAL_COS = 0.5; // 이 거리 안에서 목표가 진행 방향 60° 밖이면 놓침
  var ZH = {                // 좀비 키(render.js 그림 높이와 같은 값; 렌더러와 무관하게 판정은 이 표로)
    z_slow: 0.84, z_runner: 0.8, z_tank: 1.12, z_splatter: 0.88, z_remote: 0.84, z_sparkle: 0.82,
    z_boss_grant: 1.9, z_boss_demon: 1.95, z_boss_hybrid: 2.05
  };

  function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }
  function S() { return DD.State; }
  // 3D 렌더러가 있으면 그 키(그림과 같은 크기)를 쓴다
  function zHeight(z) { var R = DD.Render; if (R && R.is3D && R.zombieHeight) return R.zombieHeight(z); return ZH[z.type] || 0.84 * (z.size || 1); }
  function zFeet(z) { return (z.fl | 0) + (z.climbZ || 0); }
  function zRad(z) { return BODY_R * Math.min(1.4, z.size || 1); }
  function valid(z) { return z && z.state !== 'dying' && z.state !== 'spawn' && z.hp > 0; }
  function floorOf(zz) { return clamp(Math.floor(zz), DD.Map && DD.Map.minFloor ? DD.Map.minFloor() : 0, DD.Map && DD.Map.topFloor ? DD.Map.topFloor() : 2); }

  function findZ(id) {
    var zs = S().zombies || [];
    for (var i = 0; i < zs.length; i++) if (zs[i].id === id) return zs[i];
    return null;
  }

  // 이 높이(z)에서 칸 (x,y) 를 지나갈 수 있나. 1층 높이는 총알 규칙(문·창·부서진 곳 통과, 얇은 벽은 판만 막음).
  function passAt(x, y, zz) {
    var Mp = DD.Map;
    if (x < 0 || y < 0 || x >= 32 || y >= 32) {
      // 지상 마을: 건물 위(2.4층)보다 높으면 하늘, 아니면 마을 칸 규칙
      var TW = DD.World && DD.World.ready ? DD.World : null;
      if (!TW || !TW.inTown(Math.floor(x), Math.floor(y))) return false;
      return zz >= 2.4 || TW.bulletPass(Math.floor(x), Math.floor(y));
    }
    if (zz >= 3) return true;                 // 지붕 위 하늘
    if (!Mp || !Mp.cell) return true;
    var cx = Math.floor(x), cy = Math.floor(y), fl = floorOf(zz);
    var Wp = DD.Weapons;
    var ok;
    if (fl < 0) return !Mp.isSolid(cx, cy, 'projectile', fl);   // 2부 지하층
    if (fl > 0) {
      var u = Mp.cell(cx, cy, fl);
      ok = u === 'i' || u === 'O' || u === ' ' || u === 'B' || u === 'G' || u === 'V';
      return ok;
    }
    ok = Wp && Wp.bulletPassable ? Wp.bulletPassable(cx, cy, 0) : !Mp.isSolid(cx, cy, 'projectile', 0);
    if (ok) return true;
    // 얇은 바깥벽: 판 상자 안일 때만 막힘
    var tb = Mp.thinBoxes ? Mp.thinBoxes(cx, cy) : null;
    if (!tb) return false;
    for (var i = 0; i < tb.length; i++) {
      var b = tb[i];
      if (x >= b[0] - 0.03 && x <= b[2] + 0.03 && y >= b[1] - 0.03 && y <= b[3] + 0.03) return false;
    }
    return true;
  }

  // 높이 k(1,2,3)의 바닥/천장 판이 (x,y) 에 있나
  function slabAt(x, y, k) {
    var Mp = DD.Map;
    if (!Mp || !Mp.inFoot) return false;
    if (Mp.inFoot(x, y)) return true;
    return k === 1 && Mp.isBooth && Mp.isBooth(Math.floor(x), Math.floor(y));
  }

  // 두 점 사이 같은 층 벽(얇은 벽·문 규칙 포함)
  function wallBetween(x0, y0, x1, y1, fl) {
    var dx = x1 - x0, dy = y1 - y0, d = Math.sqrt(dx * dx + dy * dy);
    if (d < 0.05) return false;
    var Wp = DD.Weapons;
    if (!Wp || !Wp.bulletWallDist) return false;
    return Wp.bulletWallDist(x0, y0, Math.atan2(dy, dx), d, fl) < d - 0.35;
  }

  // 미사일이 이 좀비를 볼 수 있나(같은 높이대는 벽, 다른 층은 판·zVisible)
  function canSee(p, z) {
    var fl = floorOf(p.z), zf = z.fl | 0;
    if (DD.Map && DD.Map.zVisible && !DD.Map.zVisible(fl, z)) return false;
    if (zf === fl) return !wallBetween(p.x, p.y, z.x, z.y, fl);
    return true;
  }

  // 진행 방향(ux,uy,uz) 원뿔 안에서 가장 '앞에 있는' 목표
  function acquire(p, cone, range, ux, uy, uz) {
    var zs = S().zombies || [];
    var cosC = Math.cos(cone * Math.PI / 180), best = null, bestS = 1e9;
    for (var i = 0; i < zs.length; i++) {
      var z = zs[i];
      if (!valid(z)) continue;
      var tx = z.x - p.x, ty = z.y - p.y, tz = zFeet(z) + zHeight(z) * 0.5 - p.z;
      var d = Math.sqrt(tx * tx + ty * ty + tz * tz);
      if (d > range || d < 0.05) continue;
      var c = (tx * ux + ty * uy + tz * uz) / d;
      if (c < cosC) continue;
      if (!canSee(p, z)) continue;
      var sc = (1 - c) * 8 + d * 0.12;
      if (sc < bestS) { bestS = sc; best = z; }
    }
    return best;
  }

  // ---------------------------------------------------------------- 발사
  // o: {type, owner, x,y,z, dx,dy,dz(방향), dmg, radius, targetId}
  function launch(o) {
    var T = TYPES[o.type] || TYPES.banana;
    var l = Math.sqrt(o.dx * o.dx + o.dy * o.dy + o.dz * o.dz) || 1;
    var ux = o.dx / l, uy = o.dy / l, uz = o.dz / l;
    var FX = DD.FX;
    if (!FX || !FX.projectile) return null;
    var p = FX.projectile({
      owner: o.owner || 'player', kind: 'rocket', type: o.type, homing: true,
      x: o.x, y: o.y, z: o.z, fl: floorOf(o.z),
      vx: ux * T.v0, vy: uy * T.v0, vz: uz * T.v0,
      dmg: o.dmg, radius: o.radius, life: T.life, effect: 'none',
      targetId: o.targetId != null ? o.targetId : -1
    });
    if (!p) return null;
    p.src = o.src || null;   // 쏜 터렛(처치 수 기록용)
    p.speed = T.v0; p.age = 0; p.lastD = 1e9; p.seekT = 0; p.dodgeTried = false;
    p.tpx = NaN; p.tpy = NaN; p.tpz = NaN; p.tvx = 0; p.tvy = 0; p.tvz = 0;
    if (DD.Bus) DD.Bus.emit('missile:launch', { id: p.id, type: p.type, owner: p.owner, x: p.x, y: p.y, z: p.z, targetId: p.targetId });
    return p;
  }

  // 플레이어 조준선(yaw·pitch) 근처에서 쏠 목표 고르기 — 화면 가운데에 가까운 것 우선
  function pickForPlayer(x, y, z, ux, uy, uz, range, fl) {
    var zs = S().zombies || [];
    var best = null, bestS = 1e9, cosC = Math.cos(22 * Math.PI / 180);
    for (var i = 0; i < zs.length; i++) {
      var q = zs[i];
      if (!valid(q)) continue;
      if (DD.Map && DD.Map.zVisible && !DD.Map.zVisible(fl, q)) continue;
      var tx = q.x - x, ty = q.y - y, tz = zFeet(q) + zHeight(q) * 0.5 - z;
      var d = Math.sqrt(tx * tx + ty * ty + tz * tz);
      if (d > range || d < 0.3) continue;
      var c = (tx * ux + ty * uy + tz * uz) / d;
      if (c < cosC) continue;
      var hd = Math.sqrt(tx * tx + ty * ty);
      if (DD.Weapons && DD.Weapons.bulletWallDist && DD.Weapons.bulletWallDist(x, y, Math.atan2(ty, tx), hd, fl) < hd - 0.3) continue;
      var sc = (1 - c) * 40 + d * 0.04;
      if (sc < bestS) { bestS = sc; best = q; }
    }
    return best;
  }

  // ---------------------------------------------------------------- 폭발
  function explode(p, direct) {
    var r = p.radius || 1.5, dmg = p.dmg || 0, Z = DD.Zombies;
    var zs = (S().zombies || []).slice();
    var pfl = floorOf(p.z), inF = DD.Map && DD.Map.inFoot ? DD.Map.inFoot(p.x, p.y) : false;
    var hits = 0;
    for (var i = 0; i < zs.length; i++) {
      var z = zs[i];
      if (!valid(z)) continue;
      var dx = z.x - p.x, dy = z.y - p.y, hd = Math.sqrt(dx * dx + dy * dy);
      if (hd > r + 0.4) continue;
      var feet = zFeet(z), top = feet + zHeight(z);
      var gap = p.z < feet ? feet - p.z : (p.z > top ? p.z - top : 0);
      var ed = Math.sqrt(hd * hd + gap * gap);
      if (z !== direct && ed > r) continue;
      var zfl = z.fl | 0;
      if (z !== direct) {
        // 다른 층(집 안)은 바닥 판이 막음, 같은 층은 벽이 막음
        if (zfl !== pfl && (inF || (DD.Map && DD.Map.inFoot && DD.Map.inFoot(z.x, z.y)))) continue;
        if (zfl === pfl && wallBetween(p.x, p.y, z.x, z.y, pfl)) continue;
      }
      var k = z === direct ? 1 : 1 - 0.5 * clamp(ed / r, 0, 1);
      if (Z && Z.damage) Z.damage(z.id, dmg * k, p.owner);
      if (p.src && z.hp <= 0 && typeof p.src.kills === 'number') p.src.kills++;   // 터렛 처치 수
      hits++;
    }
    // 불꽃(층 높이 기준으로)
    var FX = DD.FX;
    if (FX && FX.effect) {
      var efl = pfl, ez = Math.max(0, (p.z - efl - 0.2) * 2);
      for (var j = 0; j < 14; j++) {
        var a = j / 14 * Math.PI * 2, sp = 1.2 + (j % 3) * 0.7;
        FX.effect('explosion', p.x, p.y, { fl: efl, z: ez, life: 0.35 + (j % 4) * 0.07, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, color: '#FFA500' });
      }
      FX.effect('spark', p.x, p.y, { fl: efl, z: ez, life: 0.2, color: '#FFFF00' });
    }
    if (DD.Bus) DD.Bus.emit('missile:explode', { id: p.id, type: p.type, owner: p.owner, x: p.x, y: p.y, z: p.z, fl: pfl, r: r, hit: hits, direct: direct ? direct.id : -1 });
    p.life = 0;
    return true;
  }

  // ---------------------------------------------------------------- 매 스텝 (core.js FX.update 가 부른다). true = 끝(풀로 돌려보냄)
  function step(p, dt) {
    var T = TYPES[p.type] || TYPES.banana;
    p.age = (p.age || 0) + dt;
    p.life -= dt;
    if (p.life <= 0) return explode(p, null);           // 수명 끝: 공중 폭발
    if (T.ballistic) p.vz -= T.grav * dt;               // 곡사(유탄): 중력만, 아래 유도·탐색은 건너뜀

    var sp = (T.ballistic ? 0 : p.speed) || Math.sqrt(p.vx * p.vx + p.vy * p.vy + p.vz * p.vz) || T.v0;
    var ux = p.vx / sp, uy = p.vy / sp, uz = p.vz / sp;

    // 목표 유지·다시 찾기
    var tz = p.targetId >= 0 ? findZ(p.targetId) : null;
    if (!valid(tz)) {
      tz = null;
      if (p.targetId !== -1) { p.targetId = -1; p.tpx = NaN; }
      p.seekT -= dt;
      if (p.seekT <= 0 && !T.ballistic) {
        p.seekT = 0.12;
        tz = acquire(p, T.seekCone, T.seekRange, ux, uy, uz);
        if (tz) { p.targetId = tz.id; p.tpx = NaN; p.lastD = 1e9; }
      }
    }

    // 유도(발사 직후 arm 초는 곧게 — 아주 가까운 빠른 좀비는 이 틈에 비켜 갈 수 있다)
    var ax = 0, ay = 0, az = 0;
    if (tz && p.age >= T.arm) {
      var tx = tz.x, ty = tz.y, tzz = zFeet(tz) + zHeight(tz) * 0.5;
      // 목표 속도 추정(지난 스텝 위치 차이; 순간 이동 같은 큰 점프는 무시)
      if (p.tpx === p.tpx) {
        var mvx = (tx - p.tpx) / dt, mvy = (ty - p.tpy) / dt, mvz = (tzz - p.tpz) / dt;
        if (mvx * mvx + mvy * mvy + mvz * mvz < 64) { p.tvx += (mvx - p.tvx) * 0.35; p.tvy += (mvy - p.tvy) * 0.35; p.tvz += (mvz - p.tvz) * 0.35; }
      } else { p.tvx = 0; p.tvy = 0; p.tvz = 0; }
      p.tpx = tx; p.tpy = ty; p.tpz = tzz;
      var rx = tx - p.x, ry = ty - p.y, rz = tzz - p.z;
      var r2 = rx * rx + ry * ry + rz * rz, rl = Math.sqrt(r2) || 1e-6;
      var cosE = (rx * ux + ry * uy + rz * uz) / rl;
      var amax = sp * T.turn;
      if (rl < GIMBAL_R && cosE < GIMBAL_COS && p.age > 0.3) {
        // 코앞에서 목표가 탐색기 시야(±60°) 밖으로 벗어남: 놓침 → 잠깐 곧게 날다가 다시 찾는다
        p.targetId = -1; p.tpx = NaN; p.seekT = 0.5;
      } else if (cosE < 0.64) {
        // 큰 각도: 목표 쪽으로 최대 선회(추격)
        var px = rx / rl - ux * cosE, py = ry / rl - uy * cosE, pz = rz / rl - uz * cosE;
        var pl = Math.sqrt(px * px + py * py + pz * pz);
        if (pl < 1e-4) { px = -uy; py = ux; pz = 0; pl = Math.sqrt(px * px + py * py) || 1; }
        ax = px / pl * amax; ay = py / pl * amax; az = pz / pl * amax;
      } else {
        // 비례 항법
        var wx = p.tvx - p.vx, wy = p.tvy - p.vy, wz = p.tvz - p.vz;     // 상대 속도
        var ox = (ry * wz - rz * wy) / r2, oy = (rz * wx - rx * wz) / r2, oz = (rx * wy - ry * wx) / r2; // Ω
        ax = T.nav * (oy * p.vz - oz * p.vy);
        ay = T.nav * (oz * p.vx - ox * p.vz);
        az = T.nav * (ox * p.vy - oy * p.vx);
        // 남은 진행 방향 오차를 조금 더 줄이는 추격 항(정지 목표·저속에서 수렴 보장)
        var kx = rx / rl - ux * cosE, ky = ry / rl - uy * cosE, kz = rz / rl - uz * cosE;
        ax += kx * sp * 2.5; ay += ky * sp * 2.5; az += kz * sp * 2.5;
        var al = Math.sqrt(ax * ax + ay * ay + az * az);
        if (al > amax) { ax *= amax / al; ay *= amax / al; az *= amax / al; }
      }
    }

    // 속력·방향 적분(속력은 가속만, 방향은 횡가속으로)
    sp = Math.min(T.vmax, sp + T.accel * dt);
    var nvx = ux * sp + ax * dt, nvy = uy * sp + ay * dt, nvz = uz * sp + az * dt;
    var nl = Math.sqrt(nvx * nvx + nvy * nvy + nvz * nvz) || 1;
    p.vx = nvx / nl * sp; p.vy = nvy / nl * sp; p.vz = nvz / nl * sp;
    p.speed = sp;

    // 이동(작은 걸음) + 충돌
    var dist = sp * dt, n = Math.max(1, Math.ceil(dist / STEP));
    var sx = p.vx * dt / n, sy = p.vy * dt / n, sz = p.vz * dt / n;
    var zs = S().zombies || [];
    for (var s = 0; s < n; s++) {
      var ox0 = p.x, oy0 = p.y, oz0 = p.z;
      var nx = ox0 + sx, ny = oy0 + sy, nz = oz0 + sz;
      // 땅(1층 바닥 높이). 2부 지하: 지하에서는 지하 바닥·천장(높이 0 판), 지하 계단 구멍 위는 아래로 지나감
      var under = oz0 < -0.01, hole = DD.Map && DD.Map.slabZeroAt ? !DD.Map.slabZeroAt(nx, ny) : false;
      var gz = (under || hole) ? -0.98 : 0.02;
      if (nz <= gz) { p.x = nx; p.y = ny; p.z = gz; return explode(p, null); }
      if (under && !hole && nz >= -0.03) { p.x = nx; p.y = ny; p.z = -0.03; return explode(p, null); }
      // 바닥·천장 판(정수 높이)을 넘는가
      var k0 = Math.floor(oz0), k1 = Math.floor(nz);
      if (k0 !== k1) {
        var k = Math.max(k0, k1);
        if (k >= 1 && k <= 3 && slabAt(nx, ny, k)) { p.x = nx; p.y = ny; p.z = k + (k1 < k0 ? 0.03 : -0.03); return explode(p, null); }
      }
      // 벽(대각선 모서리 사이로 빠지지 않게 두 옆칸도 확인)
      if (!passAt(nx, ny, nz) ||
          (Math.floor(nx) !== Math.floor(ox0) && Math.floor(ny) !== Math.floor(oy0) && !passAt(nx, oy0, nz) && !passAt(ox0, ny, nz))) {
        return explode(p, null);
      }
      p.x = nx; p.y = ny; p.z = nz;
      // 좀비 몸통(원기둥)에 닿음
      for (var i = 0; i < zs.length; i++) {
        var z = zs[i];
        if (!valid(z)) continue;
        var dx = z.x - nx, dy = z.y - ny, rr = zRad(z) + 0.06;
        if (dx * dx + dy * dy > rr * rr) continue;
        var feet = zFeet(z);
        if (nz < feet - 0.05 || nz > feet + zHeight(z) + 0.05) continue;
        return explode(p, z);
      }
    }
    p.fl = floorOf(p.z);

    // 근접 신관: 목표 가까이에서 멀어지기 시작하면 터짐
    if (tz) {
      var qx = tz.x - p.x, qy = tz.y - p.y, qz = zFeet(tz) + zHeight(tz) * 0.5 - p.z;
      var qd = Math.sqrt(qx * qx + qy * qy + qz * qz);
      // 날쌘 좀비(기본 속도 1.4 이상)는 코앞(DODGE_R)에서 날아오는 미사일을 보면 옆으로 몸을 날린다(미사일마다 한 번, 확률 DODGE_P).
      // 결정적: 미사일·좀비 id 로 정함(난수 안 씀). zombies.js 가 z.dodgeT/dodgeX/dodgeY 를 읽어 옆걸음.
      if (!p.dodgeTried && qd < DODGE_R && p.age >= T.arm) {
        p.dodgeTried = true;
        var zd = DD.Data && DD.Data.zombies && DD.Data.zombies[tz.type];
        if (zd && zd.speed >= 1.4 && !tz.climb && ((p.id * 7 + tz.id * 13) % 100) < DODGE_P * 100) {
          var hl = Math.sqrt(p.vx * p.vx + p.vy * p.vy) || 1, sgn = ((p.id + tz.id) & 1) ? 1 : -1;
          tz.dodgeT = 0.4; tz.dodgeX = -p.vy / hl * sgn; tz.dodgeY = p.vx / hl * sgn;
        }
      }
      if (qd < T.fuse * 0.6) return explode(p, tz);
      if (qd < OPEN_FUSE && qd > p.lastD + 1e-4) return explode(p, null);
      p.lastD = qd;
    }
    return false;
  }

  DD.Missiles = {
    TYPES: TYPES,
    launch: launch,
    step: step,
    pickForPlayer: pickForPlayer,
    explode: explode,
    zHeight: zHeight,
    // 렌더러용: 지금 날아가는 유도 미사일 목록(새 배열)
    list: function () {
      var out = [], pr = S().projectiles || [];
      for (var i = 0; i < pr.length; i++) if (pr[i].homing) out.push(pr[i]);
      return out;
    }
  };
})();
