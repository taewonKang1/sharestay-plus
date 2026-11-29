(function () {
  'use strict';

  // 좀비 하우스 — 무기 (D 영역)
  // - 조준선 기준 히트스캔: 화면에 그려지는 좀비 스프라이트 폭으로 판정(거리 무관하게 "보이는 대로 맞음")
  // - 총알은 문(D)·창문(N)·부서진 구간을 통과, 벽은 막힘 → 집 안에서 창문/문으로 밖을 쏠 수 있음
  // - 총마다 다른 손맛: 반동·퍼짐·관통·산탄·폭발·장전 방식(샷건은 한 발씩)
  // - 피드백: 히트마커/처치마커, 데미지 숫자, 방향성 피격 표시, 장전 링 (drawOverlay — render.js 가 호출)

  var DD = window.DD;
  if (!DD) {
    DD = window.DD = {};
  }

  var PLANE = Math.tan(0.66 / 2); // render.js FOV 와 같게
  var PITCH_MAX = 0.62;          // 위아래 시점 한계 (render.js·player.js 와 같게)
  var EYE_Z = 0.52;              // 눈높이(층 단위, 발 높이 위) — player.js Player.eyeZ 와 같게
  // 헤드샷: 그림(불투명 상자) 위쪽 이 비율이 머리. 보스는 그림마다 다름.
  var HEAD_FRAC = { z_boss_grant: 0.27, z_boss_demon: 0.34, z_boss_hybrid: 0.3 };
  var HEAD_FRAC_DEFAULT = 0.3;
  var HEAD_MUL = 2.0, HEAD_MUL_BOSS = 1.5, HEAD_MUL_PELLET = 1.5;
  var SWITCH_DUR = 0.32;
  var MUZZLE_DUR = 0.06;

  // 총마다 손맛(그래픽·판정 보정). 수치 밸런스(dmg/rof/mag 등)는 data.js 그대로.
  var FEEL = {
    pistol:  { spreadMul: 0.22, bloomAdd: 0.6, bloomMax: 2.0, kickY: 12, kickX: 2, yaw: 0.0,    shake: 0.0, pierce: 1, falloff: 2.2, auto: true },
    smg:     { spreadMul: 0.22, bloomAdd: 0.35, bloomMax: 3.0, kickY: 6,  kickX: 3, yaw: 0.004, shake: 0.05, pierce: 1, falloff: 1.8, auto: true },
    shotgun: { spreadMul: 0.1, pelletR: 0.07, bloomAdd: 0.0, bloomMax: 0.0, kickY: 26, kickX: 4, yaw: 0.0,    shake: 0.45, pierce: 1, falloff: 1.6, auto: true },
    assault: { spreadMul: 0.22, bloomAdd: 0.25, bloomMax: 2.5, kickY: 8,  kickX: 2, yaw: 0.003, shake: 0.08, pierce: 1, falloff: 2.0, auto: true },
    sniper:  { spreadMul: 0.22, bloomAdd: 0.0, bloomMax: 0.0, kickY: 30, kickX: 3, yaw: 0.0,    shake: 0.25, pierce: 2, falloff: 1.4, auto: true },
    rocket:  { spreadMul: 0.0,  bloomAdd: 0.0, bloomMax: 0.0, kickY: 34, kickX: 5, yaw: 0.0,    shake: 0.6, pierce: 1, falloff: 1.0, auto: true },
    // ⭐ 전설 무기
    minigun: { spreadMul: 0.22, bloomAdd: 0.0, bloomMax: 0.0, kickY: 3,  kickX: 1.5, yaw: 0.0025, shake: 0.14, pierce: 1, falloff: 2.0, auto: true },
    aa12:    { spreadMul: 0.1, pelletR: 0.08, bloomAdd: 0.0, bloomMax: 0.0, kickY: 16, kickX: 3, yaw: 0.0, shake: 0.3, pierce: 1, falloff: 1.6, auto: true },
    barrett: { spreadMul: 0.22, bloomAdd: 0.0, bloomMax: 0.0, kickY: 42, kickX: 4, yaw: 0.0,    shake: 0.75, pierce: 1, falloff: 1.0, auto: true },
    m32:     { spreadMul: 0.0,  bloomAdd: 0.0, bloomMax: 0.0, kickY: 24, kickX: 3, yaw: 0.0,    shake: 0.35, pierce: 1, falloff: 1.0, auto: true },
    tesla:   { spreadMul: 0.22, bloomAdd: 0.0, bloomMax: 0.0, kickY: 16, kickX: 2, yaw: 0.0,    shake: 0.3, pierce: 1, falloff: 1.0, auto: true }
  };
  var LEG_MAX_SHOTS = 4;   // 전설 연사 총(미니건): 한 스텝에 최대 몇 발(낮은 프레임에서도 초당 40발)

  var W = {
    ready: false,
    gid: null,
    invRef: null,
    fireCd: 0,
    reloading: false,
    reloadT: 0,
    reloadDur: 0,
    reloadStep: 0,        // 샷건: 한 발씩
    reloadInPlayed: false,
    autoReloadT: -1,
    switchT: 0,
    switchTo: null,
    muzzleT: 0,
    kick: 0,
    kickVel: 0,
    kickX: 0,
    bloom: 0,
    bloomDeg: 0,          // 명중 모델: 연사로 쌓인 추가 퍼짐(도)
    recIdx: 0,            // 반동 패턴에서 몇 번째 발
    pitchKick: 0,         // 반동으로 올라간 시점(돌아올 양)
    shake: 0,
    yawKick: 0,
    emptyCd: 0,
    emptyToastCd: 0,
    projId: 1,
    rockets: [],
    subs: [],             // 집속 탄두 자탄(차례로 터짐)
    hitT: 0,
    killT: 0,
    headT: 0,
    dmgNums: [],
    hurts: [],
    time: 0,
    lastFireAt: -9,
    spin: 0,              // 미니건 총열 회전(0~1, 1 이어야 발사)
    spinOn: false,
    burns: {},            // 불붙은 좀비 id → {t, dps, tick}
    lastLen: 0            // 이번 발이 날아간 거리(번개·궤적 그림용)
  };

  function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }
  function rand(a, b) { return a + Math.random() * (b - a); }
  function normAng(a) {
    while (a > Math.PI) a -= Math.PI * 2;
    while (a < -Math.PI) a += Math.PI * 2;
    return a;
  }
  function emit(name, payload) {
    if (DD.Bus && typeof DD.Bus.emit === 'function') DD.Bus.emit(name, payload);
  }
  function play(name, arg) {
    if (DD.Audio && typeof DD.Audio.play === 'function') {
      try { DD.Audio.play(name, arg); } catch (e) { /* 소리 실패는 무시 */ }
    }
  }
  function toast(text, ms) {
    emit('toast', { text: text, duration: ms || 1500 });
  }

  // ---------------------------------------------------------------------------
  // 스탯
  // ---------------------------------------------------------------------------
  var PART_KEYS = {
    optic: ['spread', 'range', 'rof'],
    grip: ['reload', 'spread'],
    stock: ['spread', 'move'],
    muzzle: ['spread', 'rof'],
    mech: ['reload']
  };

  function curGid() {
    return DD.State.weapon || 'g_pistol';
  }

  function getStats(gid) {
    gid = gid || curGid();
    var base = (DD.Data && DD.Data.guns && DD.Data.guns[gid]) || {};
    var s = {
      id: gid,
      name: base.name || gid,
      kind: base.kind || 'pistol',
      ammo: base.ammo || 'a_pistol',
      dmg: base.dmg || 10,
      pellets: base.pellets || 1,
      rof: base.rof || 4,
      mag: base.mag || 12,
      reload: base.reload || 1.5,
      spread: base.spread === undefined ? 5 : base.spread,
      range: base.range || 8,
      price: base.price || 0,
      unlockDay: base.unlockDay || 1,
      acc: base.acc || null,          // 명중 모델(도) — data.js 설명 참고
      falloff: base.falloff || null,  // 거리별 피해
      recoil: base.recoil || null     // 발마다 시점 반동 패턴
    };
    if (base.legend) {
      // ⭐ 전설 무기 고유 성질(data.js LEGEND_GUNS)
      s.legend = true;
      s.spinUp = base.spinUp || 0;
      if (base.pierce) s.pierceAdd = base.pierce - 1;
      if (base.pierceKeep) s.pierceKeep = base.pierceKeep;
      if (base.wallPierce) s.wallPierce = true;
      if (base.noFalloff) s.noFalloff = true;
      s.burn = base.burn || null;
      s.grenade = base.grenade || null;
      s.chain = base.chain || null;
      s.stun = base.stun || 0;
      s.scope = !!base.scope;
      s.shellReload = !!base.shellReload;
    }
    var spread0 = s.spread, range0 = s.range;
    var inv = DD.State.inv || {};
    var magId = inv.mags ? inv.mags[gid] : null;
    if (magId && DD.Data && DD.Data.mags && DD.Data.mags[magId]) {
      var m = DD.Data.mags[magId];
      if (m.capMul) s.mag = Math.round(s.mag * m.capMul);
    }
    var parts = inv.parts ? inv.parts[gid] : null;
    if (parts && DD.Data && DD.Data.parts) {
      var slots = ['optic', 'grip', 'stock', 'muzzle', 'mech'];
      for (var i = 0; i < slots.length; i++) {
        var pid = parts[slots[i]];
        if (!pid) continue;
        var p = DD.Data.parts[pid];
        if (!p || !p.mods) continue;
        var keys = PART_KEYS[slots[i]] || [];
        for (var k = 0; k < keys.length; k++) {
          var key = keys[k];
          var mod = p.mods[key];
          if (!mod) continue;
          if (key === 'range') s.range += mod;
          else if (key === 'move') s.move = (s.move || 0) + mod;
          else s[key] *= (1 + mod);
        }
      }
    }
    var opMag = applyOp(s, gid, inv);
    s.spread = Math.max(0, s.spread);
    s.range = Math.max(1, s.range);
    // 파츠의 퍼짐 %·사거리 + 를 명중 모델·거리 감쇠에도 같은 비율로
    if (s.acc) {
      var sm = spread0 > 0 ? s.spread / spread0 : 1;
      s.acc = { base: s.acc.base * sm, perShot: s.acc.perShot * sm, max: s.acc.max * sm, decay: s.acc.decay, move: s.acc.move };
    }
    if (s.falloff) {
      var dr = s.range - range0;
      s.falloff = { near: s.falloff.near + dr, far: s.falloff.far + dr, min: s.falloff.min };
    }
    if (s.noFalloff && s.falloff) s.falloff = { near: s.falloff.far, far: s.falloff.far, min: 1 };
    if (s.steady && s.acc) {
      // 반동·퍼짐 제거: 첫 발 퍼짐만 steady 배로 남기고 연사해도 벌어지지 않음
      s.acc = { base: s.acc.base * s.steady, perShot: 0, max: s.acc.base * s.steady, decay: s.acc.decay || 6, move: s.acc.move * 0.3 };
    }
    if (s.steady) s.recoil = null;
    if (opMag) s.mag = opMag;
    s.rof = Math.max(0.1, s.rof);
    s.reload = Math.max(0.1, s.reload);
    s.mag = Math.max(1, Math.round(s.mag));
    return s;
  }

  // 전설(OP) 파츠(data.js opParts): 산 것 중 이 총 것만 적용. 반환 = 고정 탄창 수(없으면 0)
  function applyOp(s, gid, inv) {
    var list = inv.opOwned, OPD = DD.Data && DD.Data.opParts, mag = 0;
    if (!list || !list.length || !OPD) return 0;
    for (var i = 0; i < list.length; i++) {
      var d = OPD[list[i]];
      if (!d || d.gun !== gid || !d.op) continue;
      var o = d.op;
      s.op = true;
      if (o.mag) mag = Math.max(mag, o.mag);
      if (o.dmgMul) s.dmg *= o.dmgMul;
      if (o.rofMul) s.rof *= o.rofMul;
      if (o.reloadMul) s.reload *= o.reloadMul;
      if (o.pellets) s.pellets = o.pellets;
      if (o.pierce) s.pierceAdd = (s.pierceAdd || 0) + o.pierce;
      if (o.pierceKeep) s.pierceKeep = Math.max(s.pierceKeep || 0, o.pierceKeep);
      if (o.wallPierce) s.wallPierce = true;
      if (o.noFalloff) s.noFalloff = true;
      if (o.steady) s.steady = s.steady ? Math.min(s.steady, o.steady) : o.steady;
      if (o.twin) s.twin = true;
      if (o.cluster) s.cluster = o.cluster;
      if (o.boxReload) s.boxReload = true;
      // ⭐ 전설 무기 전용 파츠
      if (o.noSpin) s.spinUp = 0;
      if (o.maxShots) s.maxShots = o.maxShots;
      if (o.he) s.he = o.he;
      if (o.burn) s.burn = o.burn;
      if (o.bossMul) s.bossMul = o.bossMul;
      if (o.homing) s.homingNade = true;
      if (o.radiusMul && s.grenade) s.grenade = { r: s.grenade.r * o.radiusMul };
      if (o.beamR) s.beamR = o.beamR;
      if (o.chain) s.chain = o.chain;
      if (o.stun) s.stun = Math.max(s.stun || 0, o.stun);
      if (o.infinite) s.infinite = true;
    }
    return mag;
  }

  // 상점에서 전설 파츠를 산 직후: 탄창이 커졌으면 예비탄으로 바로 채워 줌(낮에 새 탄창을 끼운 셈)
  function opChanged(gid) {
    if (!W.ready) return;
    adoptExternal();
    var st = getStats(gid), inv = ensureInv();
    if (gid === curGid()) {
      cancelReload();
      var need = st.mag - DD.State.ammo;
      if (need > 0) DD.State.ammo += takeFromReserve(gid, need);
      saveMag();
    } else if (inv.guns.indexOf(gid) !== -1) {
      var cur = typeof inv.magLeft[gid] === 'number' ? inv.magLeft[gid] : getStats(gid).mag;
      var n2 = st.mag - cur;
      if (n2 > 0) inv.magLeft[gid] = cur + takeFromReserve(gid, n2);
    }
    syncReserve();
  }

  function feelOf(kind) {
    return FEEL[kind] || FEEL.pistol;
  }

  // ---------------------------------------------------------------------------
  // 탄약: inv.ammo[ammoId] = 예비탄(탄창 밖), inv.magLeft[gid] = 탄창 잔량
  // ---------------------------------------------------------------------------
  function ensureInv() {
    var inv = DD.State.inv;
    if (!inv) {
      inv = DD.State.inv = {};
    }
    if (!inv.guns || inv.guns.length === 0) inv.guns = ['g_pistol'];
    if (!inv.ammo) inv.ammo = {};
    inv.ammo.a_pistol = Infinity; // 저장/불러오기에서 null 이 되어도 복구
    if (!inv.special) inv.special = {};
    if (!inv.loadedSpecial) inv.loadedSpecial = {};
    if (!inv.mags) inv.mags = {};
    if (!inv.parts) inv.parts = {};
    if (!inv.magsOwned) inv.magsOwned = [];
    if (!inv.partsOwned) inv.partsOwned = [];
    if (!inv.magLeft) inv.magLeft = {};
    return inv;
  }

  function reserveOf(gid) {
    var st = getStats(gid);
    if (st.ammo === 'a_pistol') return Infinity;
    var inv = DD.State.inv || {};
    var n = inv.ammo ? inv.ammo[st.ammo] : 0;
    return (typeof n === 'number' && n > 0) ? n : 0;
  }

  function syncReserve() {
    DD.State.reserve = reserveOf(curGid());
  }

  function saveMag() {
    var inv = ensureInv();
    if (W.gid) inv.magLeft[W.gid] = DD.State.ammo;
  }

  function loadMag(gid) {
    var inv = ensureInv();
    var st = getStats(gid);
    var m = inv.magLeft[gid];
    if (typeof m !== 'number' || m < 0 || isNaN(m)) m = st.mag; // 새로 산 총은 한 탄창 들어 있음
    if (m > st.mag) m = st.mag;
    DD.State.ammo = m;
    inv.magLeft[gid] = m;
  }

  // 외부(경제/불러오기/새 게임)에서 상태가 바뀌었을 때 맞춰 줌
  function adoptExternal() {
    var inv = DD.State.inv;
    if (inv !== W.invRef) {
      W.invRef = inv;
      ensureInv();
      inv = DD.State.inv;
      W.invRef = inv;
      cancelReload();
      W.switchT = 0;
      W.switchTo = null;
      W.gid = curGid();
      var heldOk = true;
      if (inv.guns.indexOf(W.gid) === -1) {
        W.gid = inv.guns[0];
        DD.State.weapon = W.gid;
        heldOk = false;   // State.ammo 는 다른 총의 탄창 → 이 총에 옮겨 담지 않음
      }
      if (heldOk && typeof inv.magLeft[W.gid] !== 'number' && typeof DD.State.ammo === 'number') {
        inv.magLeft[W.gid] = DD.State.ammo;
      }
      loadMag(W.gid);
    }
    if (DD.State.weapon !== W.gid && W.switchT <= 0) {
      // 상점의 '장착' 등이 직접 바꾼 경우
      if (W.gid) inv.magLeft[W.gid] = DD.State.ammo;
      cancelReload();
      W.gid = curGid();
      loadMag(W.gid);
    }
    if (inv.ammo && inv.ammo.a_pistol !== Infinity) inv.ammo.a_pistol = Infinity;
  }

  // ---------------------------------------------------------------------------
  // 총알 레이 (벽까지 거리). 문·창문·부서진 구간은 통과.
  // ---------------------------------------------------------------------------
  function bulletPassable(cx, cy, fl) {
    var Map = DD.Map;
    if (!Map || typeof Map.cell !== 'function') return true;
    if (fl < 0) return !Map.isSolid(cx, cy, 'ray', fl);   // 2부 지하층
    if (fl > 0) {
      // 위층: 바닥·창문·바깥 허공(창밖 마당으로)은 통과, 벽·계단·금고는 막힘
      var u = Map.cell(cx, cy, fl);
      // 옥상(층 3): 난간 R·뚜껑 U·물탱크 K 는 총알이 넘어감(난간 너머 마당·거리로 내려 쏘기 — 높이는 traceShot 의 조준 높이가 맡음)
      return u === 'i' || u === 'O' || u === ' ' || u === 'B' || u === 'G' || (fl === 3 && (u === 'R' || u === 'U' || u === 'K'));
    }
    var c = Map.cell(cx, cy);
    if (c === ',' || c === '.' || c === 'i' || c === 'S' || c === 'P') return true;
    if (c === 'D' || c === 'N') return true;
    if (typeof Map.segmentAt === 'function') {
      var sid = Map.segmentAt(cx, cy);
      if (sid) {
        var segs = DD.State.segments || [];
        for (var i = 0; i < segs.length; i++) {
          if (segs[i].id === sid) return !!segs[i].broken;
        }
      }
    }
    return false;
  }

  // 얇은 집 벽(칸 가운데 판)과 광선의 교차 거리(없으면 -1)
  function rayThin(x, y, dx, dy, boxes) {
    var best = -1;
    for (var i = 0; i < boxes.length; i++) {
      var b = boxes[i];
      var t0 = -1e9, t1 = 1e9, a, c;
      if (Math.abs(dx) < 1e-9) { if (x < b[0] || x > b[2]) continue; }
      else { a = (b[0] - x) / dx; c = (b[2] - x) / dx; if (a > c) { var q = a; a = c; c = q; } t0 = Math.max(t0, a); t1 = Math.min(t1, c); }
      if (Math.abs(dy) < 1e-9) { if (y < b[1] || y > b[3]) continue; }
      else { a = (b[1] - y) / dy; c = (b[3] - y) / dy; if (a > c) { var q2 = a; a = c; c = q2; } t0 = Math.max(t0, a); t1 = Math.min(t1, c); }
      if (t1 < Math.max(t0, 0)) continue;
      var t = Math.max(t0, 0);
      if (best < 0 || t < best) best = t;
    }
    return best;
  }

  // opt(터렛): overFence = 마당 울타리(F) 위로 쏨, high = 옥상 높이(마을에서 건물만 막음)
  function bulletWallDist(x, y, angle, maxDist, fl, opt) {
    fl = fl | 0;
    var dirX = Math.cos(angle);
    var dirY = Math.sin(angle);
    var mapX = Math.floor(x);
    var mapY = Math.floor(y);
    var TB = fl < 0 ? null : (DD.Map && DD.Map.thinBoxes);
    // 바깥벽 칸 안쪽 절반에 서 있으면: 그 칸의 판부터 검사
    if (TB && !bulletPassable(mapX, mapY, fl)) {
      var sb = TB(mapX, mapY);
      if (sb) { var st0 = rayThin(x, y, dirX, dirY, sb); if (st0 >= 0) return Math.min(st0, maxDist); }
    }
    var deltaX = Math.abs(1 / (dirX || 1e-9));
    var deltaY = Math.abs(1 / (dirY || 1e-9));
    var stepX, stepY, sideX, sideY;
    if (dirX < 0) { stepX = -1; sideX = (x - mapX) * deltaX; } else { stepX = 1; sideX = (mapX + 1 - x) * deltaX; }
    if (dirY < 0) { stepY = -1; sideY = (y - mapY) * deltaY; } else { stepY = 1; sideY = (mapY + 1 - y) * deltaY; }
    for (var guard = 0; guard < 192; guard++) {
      var d;
      if (sideX < sideY) { d = sideX; sideX += deltaX; mapX += stepX; }
      else { d = sideY; sideY += deltaY; mapY += stepY; }
      if (d > maxDist) return maxDist;
      if (mapX < 0 || mapY < 0 || mapX >= 32 || mapY >= 32) {
        // 지상 마을(js/world.js): 1층 높이면 마을 칸 규칙(건물·차·담은 막고 길·물은 지나감)
        // 위층(발코니·창)에서 쏘면 낮은 것(차·담·자판기)은 넘어가고 건물·나무·바위만 막힘
        var TW = fl >= 0 && DD.World && DD.World.ready ? DD.World : null;
        if (!TW || !TW.inTown(mapX, mapY)) return d;
        if (fl === 0 ? !TW.bulletPass(mapX, mapY) : (opt && opt.high ? TW.cell(mapX, mapY) === 'B' : 'BtRG'.indexOf(TW.cell(mapX, mapY)) >= 0)) return d;
        continue;
      }
      if (opt && opt.overFence && fl === 0 && DD.Map.cell(mapX, mapY) === 'F') continue;
      if (!bulletPassable(mapX, mapY, fl)) {
        var tb = TB ? TB(mapX, mapY) : null;
        if (!tb) return d;
        var tt = rayThin(x, y, dirX, dirY, tb);
        if (tt >= 0) return Math.min(tt, maxDist);
      }
    }
    return maxDist;
  }

  function zombieSize(z) {
    if (!z || !z.type) return 1;
    if (z.type.indexOf('z_boss') === 0) return 1.6;
    if (z.type === 'z_tank') return 1.2;
    return 1;
  }

  function canvasDims() {
    // 그리는 버퍼 크기(품질 단계에 따라 캔버스보다 작을 수 있음 — 무기 흔들림 등은 이 좌표로 그려짐)
    if (DD.Render && typeof DD.Render.size === 'function') { var rs = DD.Render.size(); if (rs && rs.w && rs.h) return { w: rs.w, h: rs.h }; }
    var cv = document.getElementById('game-canvas');
    var w = cv && cv.width ? cv.width : 640;
    var h = cv && cv.height ? cv.height : 360;
    return { w: w, h: h };
  }

  // 플레이어 사격용: 화면에 보이는 스프라이트 폭으로 판정.
  // 반환: 가까운 순 [{z, d}]
  function aimTan() {
    var p = +DD.State.pitch || 0;
    var pmin = (DD.State.floor | 0) > 0 ? -0.85 : -PITCH_MAX; // 위층은 창밖 아래를 더 내려다봄 (player.js 와 같게)
    if (p > PITCH_MAX) p = PITCH_MAX; else if (p < pmin) p = pmin;
    return Math.tan(p);
  }
  function cfgv(k) { return DD.Cfg ? DD.Cfg.get(k) : (k === 'headshotMult' ? 2 : 1); }
  // 헤드샷 배수: 관리자 설정 headshotMult(기본 2). 보스는 1+(m-1)/2, 산탄 알갱이는 보스와 같게
  function headMul(z, pellet) {
    var m = cfgv('headshotMult');
    if (!(m > 0)) m = HEAD_MUL;
    if (z.boss || pellet) return 1 + (m - 1) / 2;
    return m;
  }

  function traceShot(x, y, angle, maxRange, extraR, thruWalls) {
    var out = [];
    var tanP = aimTan();
    var vfl = DD.State.floor | 0;
    var Mp = DD.Map;
    var wallD = thruWalls ? maxRange : bulletWallDist(x, y, angle, maxRange, vfl);   // 벽 관통탄: 벽을 무시
    var zs = DD.State.zombies || [];
    var cs = Math.cos(angle);
    var sn = Math.sin(angle);
    var R = DD.Render;
    var hasR = R && typeof R.zombieHalfWidth === 'function';
    var dims = canvasDims();
    var pxToWorldAt1 = (R && typeof R.pxToWorld === 'function') ? R.pxToWorld() : (2 * PLANE) / dims.w;
    var VS = (R && typeof R.floorH === 'function') ? R.floorH() : 1;
    for (var i = 0; i < zs.length; i++) {
      var z = zs[i];
      // 땅에서 올라오는 중(무적)인 좀비는 총알이 지나감 → 뒤의 좀비가 맞음
      if (!z || z.state === 'dying' || z.state === 'spawn' || z.hp <= 0) continue;
      if (Mp && Mp.zVisible && !Mp.zVisible(vfl, z)) continue; // 다른 층(창밖 마당 제외)은 못 맞힘
      var dx = z.x - x;
      var dy = z.y - y;
      var depth = dx * cs + dy * sn;
      if (depth <= 0.05 || depth > wallD + 0.25) continue;
      var lat = Math.abs(-dx * sn + dy * cs);
      var half;
      if (hasR) {
        half = R.zombieHalfWidth(z);                 // 그림 속 몸통 반폭(세계 단위)
      } else {
        half = PLANE * dims.h * zombieSize(z) / dims.w * 0.7;
      }
      var bodyHalf = half;
      half += (extraR || 0);                         // 산탄 알갱이 크기
      var minHalf = 6 * pxToWorldAt1 * depth;        // 멀어도 조준선(±6px) 안이면 맞음
      if (half < minHalf) half = minHalf;
      if (depth < 1.0 && half < 0.38) half = 0.38;   // 코앞
      if (lat > half) continue;
      // 세로: 조준선(화면 가운데)이 이 깊이에서 가리키는 높이 — 위아래 시점(pitch) 반영
      var zh = (R && typeof R.zombieHeight === 'function') ? R.zombieHeight(z) : 0.84 * zombieSize(z);
      // 좀비 발 기준 조준 높이(층 단위): 눈높이(연속 높이 pz — 계단·점프 반영) − 좀비 발 높이 + 시선 기울기.
      // 3D 렌더러는 한 층 높이가 가로 VS 칸이라 기울기로 오르는 높이를 층 단위로 바꿔 준다.
      var pzE = (typeof DD.State.pz === 'number' && isFinite(DD.State.pz)) ? DD.State.pz : vfl;
      var aimZ = pzE + EYE_Z - ((z.fl | 0) + (z.climbZ || 0)) + tanP * Math.max(0, depth - (+DD.State.camLean || 0)) / VS;   // 창밖으로 몸 내밀기(main3d) 반영
      var tolV = Math.max(4 * pxToWorldAt1 * depth, extraR || 0);
      if (depth < 1.0 && tolV < 0.12) tolV = 0.12;
      if (aimZ < -tolV || aimZ > zh + tolV) continue; // 머리 위로 지나가거나 발밑 땅에 박힘
      var hf = (R && typeof R.headFrac === 'function') ? R.headFrac(z) : (HEAD_FRAC[z.type] || HEAD_FRAC_DEFAULT);
      var headHalf = Math.max(bodyHalf * 0.8, 3 * pxToWorldAt1 * depth) + (extraR || 0) * 0.5;
      var head = aimZ >= zh * (1 - hf) && lat <= headHalf;
      out.push({ z: z, d: depth, head: head });
    }
    out.sort(function (a, b) { return a.d - b.d; });
    return out;
  }

  // 공개 API(터렛 등): 예전과 같은 반환(좀비 id 배열, 가까운 순)
  function hitScan(x, y, angle, range, pierce, fl, opt) {
    var hits = [];
    fl = fl | 0;
    var Mp = DD.Map;
    var wallD = bulletWallDist(x, y, angle, range, fl, opt);
    var zs = DD.State.zombies || [];
    var cs = Math.cos(angle);
    var sn = Math.sin(angle);
    for (var i = 0; i < zs.length; i++) {
      var z = zs[i];
      if (!z || z.state === 'dying') continue;
      if (Mp && Mp.zVisible && !Mp.zVisible(fl, z)) continue;
      var dx = z.x - x;
      var dy = z.y - y;
      var proj = dx * cs + dy * sn;
      if (proj <= 0 || proj > wallD + 0.25) continue;
      var perp = Math.abs(-dx * sn + dy * cs);
      if (perp > 0.45 * zombieSize(z)) continue;
      hits.push({ id: z.id, d: proj });
    }
    hits.sort(function (a, b) { return a.d - b.d; });
    var out = [];
    for (var j = 0; j < hits.length; j++) out.push(hits[j].id);
    return out;
  }

  // ---------------------------------------------------------------------------
  // 장전
  // ---------------------------------------------------------------------------
  function cancelReload() {
    W.reloading = false;
    W.reloadT = 0;
    W.autoReloadT = -1;
  }

  function startReload() {
    var gid = curGid();
    var st = getStats(gid);
    if (W.reloading || W.switchT > 0) return false;
    if (DD.State.ammo >= st.mag) return false;
    if (reserveOf(gid) <= 0) return false;
    W.reloading = true;
    W.reloadT = 0;
    W.reloadInPlayed = false;
    W.autoReloadT = -1;
    if ((st.kind === 'shotgun' || st.shellReload) && !st.boxReload) {
      W.reloadStep = st.reload / st.mag; // 한 발씩
      W.reloadDur = W.reloadStep * (st.mag - DD.State.ammo);
    } else {
      W.reloadStep = 0;
      W.reloadDur = st.reload;
    }
    emit('weapon:reload', { gid: gid, time: W.reloadDur });
    return true;
  }

  function takeFromReserve(gid, n) {
    var st = getStats(gid);
    if (st.ammo === 'a_pistol') return n;
    var inv = ensureInv();
    var have = inv.ammo[st.ammo] || 0;
    var take = Math.min(n, have);
    inv.ammo[st.ammo] = have - take;
    return take;
  }

  function updateReload(dt) {
    var gid = curGid();
    var st = getStats(gid);
    W.reloadT += dt;
    if (W.reloadStep > 0) {
      // 샷건: 한 발 넣을 때마다 탄 +1
      while (W.reloadT >= W.reloadStep && W.reloading) {
        W.reloadT -= W.reloadStep;
        W.reloadDur -= W.reloadStep;
        var got = takeFromReserve(gid, 1);
        if (got > 0) {
          DD.State.ammo += got;
          play('shell', gid);
        }
        if (got <= 0 || DD.State.ammo >= st.mag) {
          W.reloading = false;
          play('rack', gid);
          emit('weapon:reloaded', { gid: gid });
        }
      }
      saveMag();
      return;
    }
    if (!W.reloadInPlayed && W.reloadT >= W.reloadDur * 0.55) {
      W.reloadInPlayed = true;
      play('mag_in', gid);
    }
    if (W.reloadT >= W.reloadDur) {
      var need = st.mag - DD.State.ammo;
      if (need > 0) DD.State.ammo += takeFromReserve(gid, need);
      W.reloading = false;
      saveMag();
      play('rack', gid);
      emit('weapon:reloaded', { gid: gid });
    }
  }

  // ---------------------------------------------------------------------------
  // 사격
  // ---------------------------------------------------------------------------
  function moveFrac() {
    if (DD.Player && typeof DD.Player.moveFrac === 'function') return DD.Player.moveFrac();
    return 0;
  }

  // 바나나 캐논: 조준선(yaw·pitch) 근처 좀비를 골라 유도 미사일로 쏜다(missiles.js). 목표가 없으면 조준선대로 곧게 날다가 앞에 보이는 좀비를 찾는다.
  function fireRocket(gid, st) {
    var S0 = DD.State;
    var px = S0.px, py = S0.py, dir = S0.dir, fl = S0.floor | 0;
    var data = DD.Data && DD.Data.ammo ? DD.Data.ammo[st.ammo] : null;
    var splash = (data && data.splash) || { r: 2, dmg: 20 };
    var tp = aimTan();
    var ux = Math.cos(dir), uy = Math.sin(dir), uz = tp;
    var l = Math.sqrt(ux * ux + uy * uy + uz * uz);
    ux /= l; uy /= l; uz /= l;
    var ez = fl + EYE_Z - 0.12;
    var M = DD.Missiles;
    var tgt = M ? M.pickForPlayer(px, py, ez, ux, uy, uz, Math.min(st.range * 1.6, 40), fl) : null;
    var p = M ? M.launch({
      type: 'banana', owner: 'player',
      // 문/창문 칸 안에서 쏘면 바로 터지지 않게 살짝 앞에서 출발
      x: px + ux * 0.3, y: py + uy * 0.3, z: ez + uz * 0.3,
      dx: ux, dy: uy, dz: uz,
      dmg: st.dmg * cfgv('playerDamage'),
      radius: Math.max(splash.r, 1.6),
      targetId: tgt ? tgt.id : -1
    }) : null;
    if (p) {
      // 폭발 직전 주변 좀비 hp 기록 → 폭발 피해를 히트마커/숫자로
      W.rockets.push({ p: p, id: p.id, x: p.x, y: p.y, z: p.z, cluster: st.cluster || 0, dmg: st.dmg * cfgv('playerDamage') });
    }
    // 전설 '쌍발 탄두': 조준선 옆으로 한 발 더, 첫 발과 다른 좀비를 노림
    if (st.twin && M) {
      var side = Math.random() < 0.5 ? -1 : 1, off = 0.14 * side;
      var ux2 = Math.cos(dir + off), uy2 = Math.sin(dir + off);
      var tgt2 = pickOther(px, py, ez, ux2, uy2, uz, Math.min(st.range * 1.6, 40), fl, tgt ? tgt.id : -1);
      var p2 = M.launch({
        type: 'banana', owner: 'player',
        x: px + ux2 * 0.3, y: py + uy2 * 0.3, z: ez + uz * 0.3,
        dx: ux2, dy: uy2, dz: uz,
        dmg: st.dmg * cfgv('playerDamage'),
        radius: Math.max(splash.r, 1.6),
        targetId: tgt2 ? tgt2.id : (tgt ? tgt.id : -1)
      });
      if (p2) W.rockets.push({ p: p2, id: p2.id, x: p2.x, y: p2.y, z: p2.z, cluster: st.cluster || 0, dmg: st.dmg * cfgv('playerDamage') });
    }
  }

  // 쌍발 탄두 두 번째 로켓의 목표: 조준선 근처, 첫 발 목표(skip)가 아닌 것
  function pickOther(x, y, z, ux, uy, uz, range, fl, skip) {
    var zs = DD.State.zombies || [], best = null, bestS = 1e9, cosC = Math.cos(35 * Math.PI / 180);
    var M = DD.Missiles;
    for (var i = 0; i < zs.length; i++) {
      var q = zs[i];
      if (!q || q.id === skip || q.state === 'dying' || q.state === 'spawn' || q.hp <= 0) continue;
      if (DD.Map && DD.Map.zVisible && !DD.Map.zVisible(fl, q)) continue;
      var zh = M && M.zHeight ? M.zHeight(q) : 0.84;
      var tx = q.x - x, ty = q.y - y, tz = (q.fl | 0) + (q.climbZ || 0) + zh * 0.5 - z;
      var d = Math.sqrt(tx * tx + ty * ty + tz * tz);
      if (d > range || d < 0.3) continue;
      var c = (tx * ux + ty * uy + tz * uz) / d;
      if (c < cosC) continue;
      var hd = Math.sqrt(tx * tx + ty * ty);
      if (bulletWallDist(x, y, Math.atan2(ty, tx), hd, fl) < hd - 0.3) continue;
      var sc = (1 - c) * 40 + d * 0.04;
      if (sc < bestS) { bestS = sc; best = q; }
    }
    return best;
  }

  // 전설 '집속 탄두': 로켓이 터진 곳 둘레에 자탄이 차례로 터짐(벽 너머로는 안 감)
  function queueCluster(r) {
    var n = r.cluster | 0, fl = Math.max(0, Math.min(2, Math.floor(r.z || 0)));
    var a0 = Math.random() * Math.PI * 2;
    for (var i = 0; i < n; i++) {
      var a = a0 + i / n * Math.PI * 2, want = 1.3 + Math.random() * 0.6;
      var dd = Math.max(0, Math.min(want, bulletWallDist(r.x, r.y, a, want, fl) - 0.25));
      W.subs.push({ x: r.x + Math.cos(a) * dd, y: r.y + Math.sin(a) * dd, z: r.z || 0.3, t: 0.07 + i * 0.06, dmg: r.dmg * 0.6 });
    }
  }
  function updateSubs(dt) {
    if (!W.subs.length) return;
    var M = DD.Missiles;
    for (var i = W.subs.length - 1; i >= 0; i--) {
      var b = W.subs[i];
      b.t -= dt;
      if (b.t > 0) continue;
      W.subs.splice(i, 1);
      if (M && M.explode) {
        try { M.explode({ id: -1, type: 'banana', owner: 'player', x: b.x, y: b.y, z: b.z, radius: 1.5, dmg: b.dmg, life: 1 }, null); } catch (e) { }
      }
      play('explosion', { x: b.x, y: b.y });
    }
  }

  function trackRockets() {
    if (!W.rockets.length) return;
    var projs = DD.State.projectiles || [];
    for (var i = W.rockets.length - 1; i >= 0; i--) {
      var r = W.rockets[i];
      var alive = r.p && r.p.id === r.id && projs.indexOf(r.p) !== -1;
      if (alive) {
        r.x = r.p.x;
        r.y = r.p.y;
        r.z = r.p.z;
        continue;
      }
      W.rockets.splice(i, 1);
      if (r.cluster) queueCluster(r);
      if (r.burn) {   // 네이팜 유탄: 폭발 반경 안 좀비에 불
        var zsb = DD.State.zombies || [], rr2 = (r.r || 2) * (r.r || 2);
        for (var bi = 0; bi < zsb.length; bi++) { var bz = zsb[bi]; if (bz && bz.hp > 0 && bz.state !== 'dying' && (bz.x - r.x) * (bz.x - r.x) + (bz.y - r.y) * (bz.y - r.y) <= rr2) igniteZombie(bz, r.burn); }
      }
      // 터짐
      play('explosion', { x: r.x, y: r.y });
      var dx = r.x - DD.State.px;
      var dy = r.y - DD.State.py;
      var d = Math.sqrt(dx * dx + dy * dy);
      W.shake = Math.max(W.shake, clamp(1.2 - d * 0.08, 0.2, 1));
    }
  }

  // 폭발 등 다른 경로로 들어온 플레이어 피해도 숫자로 보여 줌
  function onZombieHitEvent(p) {
    if (!p || p.source !== 'player' || W.inShot) return;
    var z = findZombie(p.id);
    if (!z) return;
    addDmgNum(z, p.damage, z.hp <= 0 || z.state === 'dying');
    W.hitT = 0.14;
  }

  function onZombieKilled(p) {
    if (!p || p.by !== 'player') return;
    W.killT = 0.32;
  }

  function findZombie(id) {
    var zs = DD.State.zombies || [];
    for (var i = 0; i < zs.length; i++) if (zs[i].id === id) return zs[i];
    return null;
  }

  function addDmgNum(z, dmg, kill, head) {
    W.dmgNums.push({
      x: z.x + rand(-0.15, 0.15),
      y: z.y + rand(-0.15, 0.15),
      h: ((DD.Render && typeof DD.Render.zombieHeight === 'function') ? DD.Render.zombieHeight(z) + 0.05 : 0.25 * zombieSize(z)) + (z.fl | 0),
      dmg: Math.round(dmg),
      kill: !!kill,
      head: !!head,
      t: 0
    });
    if (W.dmgNums.length > 24) W.dmgNums.shift();
  }

  function onEmptyTrigger(gid) {
    if (W.emptyCd > 0) return;
    W.emptyCd = 0.28;
    play('empty', gid);
    if (reserveOf(gid) > 0) {
      startReload();
      return;
    }
    emit('weapon:empty', { gid: gid });
    if (W.emptyToastCd <= 0) {
      W.emptyToastCd = 3;
      toast('탄약 없음 — 낮에 상점(탄약)에서 사세요', 1800);
    }
    // 탄이 완전히 없으면 무한 탄 권총으로 자동 전환
    if (gid !== 'g_pistol') {
      var inv = ensureInv();
      if (inv.guns.indexOf('g_pistol') !== -1) switchTo('g_pistol');
    }
  }

  function fire() {
    if (!W.ready) return false;
    adoptExternal();
    var gid = curGid();
    var st = getStats(gid);
    if (W.switchT > 0) return false;
    if (W.reloading) {
      // 샷건은 쏘면 장전 중단
      if (W.reloadStep > 0 && DD.State.ammo > 0) {
        W.reloading = false;
        play('rack', gid);
      } else {
        return false;
      }
    }
    if (W.fireCd > 0) return false;
    if (DD.State.ammo <= 0) {
      onEmptyTrigger(gid);
      return false;
    }

    var feel = feelOf(st.kind);
    if (!st.infinite) DD.State.ammo--;   // 영점 발전기: 탄을 안 씀
    saveMag();
    W.fireCd += 1 / st.rof;
    if (st.legend) { if (W.fireCd < -0.1) W.fireCd = -0.1; }   // 전설 연사: 한 스텝에 여러 발(update 가 이어서 쏨)
    else if (W.fireCd < 0.5 / st.rof) W.fireCd = 1 / st.rof;
    W.muzzleT = MUZZLE_DUR;
    W.kick = Math.min(1.4, W.kick + (st.steady ? 0.35 : 1));
    W.kickX = rand(-1, 1) * feel.kickX * (st.steady ? 0.3 : 1);
    W.shake = Math.max(W.shake, feel.shake * (st.steady ? 0.3 : 1));
    W.lastFireAt = W.time;
    var inv = ensureInv();
    var specialId = inv.loadedSpecial ? inv.loadedSpecial[gid] : null;
    if (specialId && !(inv.special && inv.special[specialId] > 0)) specialId = null;

    var stStats = DD.State.stats;
    if (stStats) stStats.shots = (stStats.shots || 0) + 1;

    W.lastLen = 0;
    if (st.kind === 'rocket') {
      fireRocket(gid, st);
    } else if (st.grenade) {
      fireGrenade(gid, st);
    } else {
      var spreadHalf;
      if (st.acc) {
        // 첫 발은 base, 연사하면 perShot 씩 max 까지, 움직이면 move 배만큼 더
        spreadHalf = (st.acc.base + W.bloomDeg) * (1 + moveFrac() * st.acc.move) * Math.PI / 180;
        W.bloomDeg = Math.min(Math.max(0, st.acc.max - st.acc.base), W.bloomDeg + st.acc.perShot);
        W.bloom = st.acc.base > 0 ? W.bloomDeg / st.acc.base : 0;   // 조준선 벌어짐(그림용)
      } else {
        spreadHalf = (st.spread * feel.spreadMul) * Math.PI / 180;
        spreadHalf *= 1 + W.bloom * 0.5 + moveFrac() * 0.6;
        W.bloom = Math.min(feel.bloomMax, W.bloom + feel.bloomAdd);
      }
      var pellets = st.pellets || 1;
      var pierce = feel.pierce + (specialId === 'a_piercing' ? 2 : 0) + (st.pierceAdd || 0);
      var keep = st.pierceKeep || 0.7;
      var maxRange = st.falloff ? Math.min(st.falloff.far, 130) : Math.min(st.range * feel.falloff, 130); // 유효거리: 실제 제원 비례(시야 안개 끝 약 110칸)
      var acc = {};
      var order = [];
      for (var p = 0; p < pellets; p++) {
        var a;
        if (pellets > 1) {
          var f = pellets === 1 ? 0 : (p / (pellets - 1)) * 2 - 1;
          a = DD.State.dir + f * spreadHalf + rand(-0.3, 0.3) * spreadHalf / pellets * 2;
        } else {
          a = DD.State.dir + rand(-1, 1) * spreadHalf;
        }
        var hits = traceShot(DD.State.px, DD.State.py, a, maxRange, st.beamR || feel.pelletR || 0, !!st.wallPierce);
        var n = Math.min(pierce, hits.length);
        if (st.legend && p === 0) W.lastLen = st.wallPierce ? maxRange : (n > 0 && n >= pierce ? hits[n - 1].d : bulletWallDist(DD.State.px, DD.State.py, a, maxRange, DD.State.floor | 0));
        for (var h = 0; h < n; h++) {
          var z = hits[h].z;
          var d = hits[h].d;
          var fall;
          if (st.falloff) {
            var FO = st.falloff;
            fall = d <= FO.near ? 1 : (d >= FO.far ? FO.min : 1 - (1 - FO.min) * (d - FO.near) / Math.max(0.01, FO.far - FO.near));
          } else fall = d <= st.range ? 1 : clamp(1 - (d - st.range) / (st.range * (feel.falloff - 1) || 1) * 0.6, 0.4, 1);
          var dmg = st.dmg * cfgv('playerDamage') * fall * (h === 0 ? 1 : keep);
          if (hits[h].head) dmg *= headMul(z, pellets > 1);
          if (st.bossMul && z.boss) dmg *= st.bossMul;
          if (DD.Roof && isScopeGun(curGid())) dmg *= DD.Roof.sniperMul();   // 옥상 저격 +25%
          if (!acc[z.id]) { acc[z.id] = { z: z, dmg: 0, head: false }; order.push(z.id); }
          acc[z.id].dmg += dmg;
          if (hits[h].head) acc[z.id].head = true;
        }
      }
      var anyHit = false;
      var anyKill = false;
      var anyHead = false;
      W.inShot = true;
      for (var k = 0; k < order.length; k++) {
        var e = acc[order[k]];
        var zz = e.z;
        var before = zz.hp;
        var amt = Math.max(1, Math.round(e.dmg));
        if (DD.Zombies && typeof DD.Zombies.damage === 'function') {
          DD.Zombies.damage(zz.id, amt, 'player');
        }
        if (zz.hp < before) {
          anyHit = true;
          var killed = zz.hp <= 0 || zz.state === 'dying';
          if (killed) anyKill = true;
          addDmgNum(zz, amt, killed, e.head);
          if (specialId === 'a_sticky' || specialId === 'a_freeze') applySpecial(zz.id, specialId);
          if (st.burn && !killed) igniteZombie(zz, st.burn);
          if (st.stun && !killed && DD.Zombies && DD.Zombies.applyEffect) DD.Zombies.applyEffect(zz.id, 'freeze', st.stun);
          if (e.head) {
            anyHead = true;
            if (stStats) { stStats.headshots = (stStats.headshots || 0) + 1; stStats.headshotsAll = (stStats.headshotsAll || 0) + 1; }
            emit('weapon:headshot', { zid: zz.id, dmg: amt, kill: killed, x: zz.x, y: zz.y, gid: gid, boss: !!zz.boss });
          }
          emit('weapon:hit', { zid: zz.id, dmg: amt, kill: killed, x: zz.x, y: zz.y, gid: gid, head: !!e.head });
        }
      }
      if (st.he && order.length) heRounds(order, acc, st);
      if (st.chain && order.length) {
        var ch = chainLightning(order, acc, st);
        if (ch.kill) anyKill = true;
        if (ch.hit) anyHit = true;
      }
      W.inShot = false;
      if (anyHit) {
        W.hitT = 0.14;
        if (stStats) stStats.hits = (stStats.hits || 0) + 1;
        play(anyKill ? 'hitmark_kill' : 'hitmark');
        if (anyHead) { W.headT = 0.5; play('headshot'); }
      }
      if (anyKill) W.killT = 0.32;
    }

    if (specialId && inv.special[specialId] > 0) {
      inv.special[specialId]--;
      if (inv.special[specialId] <= 0) inv.loadedSpecial[gid] = null;
    }

    // 반동은 이번 발이 나간 뒤에(첫 발은 조준한 곳으로)
    if (st.recoil && st.recoil.pattern && st.recoil.pattern.length) {
      // 실제 총 반동: 패턴대로 시점이 위·옆으로 움직이고(조준점도 같이), 쉬면 recover 속도로 돌아온다
      var pat = st.recoil.pattern, n0 = pat.length;
      var pr = W.recIdx < n0 ? pat[W.recIdx] : pat[Math.max(0, n0 - 3) + ((W.recIdx - n0) % Math.min(3, n0))];
      W.recIdx++;
      var rk = Math.PI / 180;
      var yk2 = (pr[0] + rand(-0.08, 0.08)) * rk, pk = pr[1] * rk;
      DD.State.dir = normAng(DD.State.dir + yk2);
      W.yawKick += yk2;
      var p0 = +DD.State.pitch || 0, p1 = Math.min(PITCH_MAX, p0 + pk);
      DD.State.pitch = p1;
      W.pitchKick += p1 - p0;
    } else if (feel.yaw && !st.steady) {
      var yk = rand(-1, 1) * feel.yaw;
      DD.State.dir = normAng(DD.State.dir + yk);
      W.yawKick += yk;
    }

    emit('weapon:fired', { gid: gid, ammoLeft: DD.State.ammo, len: W.lastLen });

    if (DD.State.ammo <= 0 && reserveOf(gid) > 0) {
      W.autoReloadT = 0.18; // 마지막 발 소리 뒤 자동 장전
    }
    return true;
  }

  // ---------------------------------------------------------------------------
  // ⭐ 전설 무기 효과
  // ---------------------------------------------------------------------------
  // M32: 40mm 유탄을 조준선대로 곡사(missiles.js 'm32' — 중력, 유도 없음, 닿으면 폭발)
  function fireGrenade(gid, st) {
    var S0 = DD.State, M = DD.Missiles;
    if (!M) return;
    var dir = S0.dir, fl = S0.floor | 0, tp = aimTan();
    var VS = (DD.Render && typeof DD.Render.floorH === 'function') ? DD.Render.floorH() : 1;
    var ux = Math.cos(dir), uy = Math.sin(dir);
    var pzE = (typeof S0.pz === 'number' && isFinite(S0.pz)) ? S0.pz : fl;
    var ez = pzE + EYE_Z - 0.1;
    var dmg = st.dmg * cfgv('playerDamage');
    // 스마트 유도 유탄(전설 파츠): RPG 처럼 조준선 근처 좀비를 골라 쫓아감
    var tgt = st.homingNade && M.pickForPlayer ? M.pickForPlayer(S0.px, S0.py, ez, ux, uy, tp / VS, st.range * 1.4, fl) : null;
    var p = M.launch({
      type: st.homingNade ? 'm32h' : 'm32', owner: 'player',
      x: S0.px + ux * 0.3, y: S0.py + uy * 0.3, z: ez,
      dx: ux, dy: uy, dz: tp / VS + (st.homingNade ? 0 : 0.04),      // 층 단위 높이 기울기(+살짝 위로: 유탄 조준선 보정)
      dmg: dmg, radius: st.grenade.r || 2.4, targetId: tgt ? tgt.id : -1
    });
    if (p) W.rockets.push({ p: p, id: p.id, x: p.x, y: p.y, z: p.z, cluster: st.cluster || 0, dmg: dmg, burn: st.burn || null, r: st.grenade.r || 2.4 });
  }

  // AA-12 용의 숨결: 불붙음(새로 맞으면 시간만 다시 채움, 겹치지 않음)
  function igniteZombie(z, burn) {
    var b = W.burns[z.id];
    if (b) { b.t = Math.max(b.t, burn.t); b.dps = Math.max(b.dps, burn.dps); return; }
    W.burns[z.id] = { t: burn.t, dps: burn.dps, tick: 0.25, spread: burn.spread || 0, src: burn };
  }
  // 백린탄: 불탄 좀비 둘레(spread 칸) 안의 안 탄 좀비에게 옮겨 붙음(한 번에 한 마리)
  function spreadFire(z, b) {
    var zs = DD.State.zombies || [];
    for (var i = 0; i < zs.length; i++) {
      var q = zs[i];
      if (!q || q === z || W.burns[q.id] || q.hp <= 0 || q.state === 'dying' || q.state === 'spawn') continue;
      if ((q.fl | 0) !== (z.fl | 0)) continue;
      var dx = q.x - z.x, dy = q.y - z.y;
      if (dx * dx + dy * dy > b.spread * b.spread) continue;
      igniteZombie(q, { t: b.src.t * 0.7, dps: b.dps, spread: b.spread });
      emit('weapon:chain', { segs: [], fire: [z.x, z.y, q.x, q.y, z.fl | 0] });
      return;
    }
  }
  // 고폭탄(전설 파츠): 맞은 좀비 자리마다 작은 폭발(he.r 칸, 이번 발 피해 × he.k)
  function heRounds(order, acc, st) {
    var n = Math.min(order.length, 6);
    for (var i = 0; i < n; i++) {
      var e = acc[order[i]], z = e.z;
      var dmg = Math.max(1, Math.round(e.dmg * st.he.k));
      if (DD.Zombies && DD.Zombies.damageArea) DD.Zombies.damageArea(z.x, z.y, st.he.r, dmg, 'player', z.fl | 0);
      emit('weapon:pop', { x: z.x, y: z.y, fl: z.fl | 0, z: (z.climbZ || 0) + 0.4, r: st.he.r });
    }
    play('pop', { x: acc[order[0]].z.x, y: acc[order[0]].z.y, r: st.he.r });
  }
  function updateBurns(dt) {
    var any = false;
    for (var id in W.burns) {
      if (!W.burns.hasOwnProperty(id)) continue;
      any = true;
      var b = W.burns[id], z = findZombie(+id);
      if (!z || z.hp <= 0 || z.state === 'dying') { delete W.burns[id]; continue; }
      b.t -= dt; b.tick -= dt;
      if (b.tick <= 0) {
        b.tick += 0.25;
        emit('zombie:burn', { id: z.id, x: z.x, y: z.y, fl: z.fl | 0, z: (z.climbZ || 0) });
        W.inShot = true;   // 불 피해는 숫자를 띄우지 않음(초당 4번이라 화면이 숫자로 덮임)
        if (DD.Zombies && DD.Zombies.damage) DD.Zombies.damage(z.id, Math.max(1, Math.round(b.dps * 0.25 * cfgv('playerDamage'))), 'player');
        W.inShot = false;
        if (b.spread > 0 && z.hp > 0) spreadFire(z, b);
      }
      if (b.t <= 0) delete W.burns[id];
    }
    return any;
  }

  // 테슬라: 빔에 맞은 좀비마다 가까운 좀비로 번개가 튐(최대 chain.n 마리, 같은 층에서 보이는 것만, 벽 너머 안 감)
  function chainLightning(order, acc, st) {
    var C = st.chain, zs = DD.State.zombies || [], hitSet = {}, out = { hit: false, kill: false }, segs = [];
    var i;
    for (i = 0; i < order.length; i++) hitSet[order[i]] = true;
    var srcs = [];
    for (i = 0; i < order.length; i++) srcs.push(acc[order[i]].z);
    var dmg = st.dmg * cfgv('playerDamage') * (C.keep || 0.6), left = C.n || 4, si = 0;
    while (left > 0 && si < srcs.length) {
      var s0 = srcs[si++], best = null, bd = C.r || 3.5;
      for (var k = 0; k < zs.length; k++) {
        var q = zs[k];
        if (!q || hitSet[q.id] || q.hp <= 0 || q.state === 'dying' || q.state === 'spawn') continue;
        if (DD.Map && DD.Map.zVisible && !DD.Map.zVisible(s0.fl | 0, q)) continue;
        var d = Math.sqrt((q.x - s0.x) * (q.x - s0.x) + (q.y - s0.y) * (q.y - s0.y));
        if (d >= bd) continue;
        if ((q.fl | 0) === (s0.fl | 0) && bulletWallDist(s0.x, s0.y, Math.atan2(q.y - s0.y, q.x - s0.x), d, s0.fl | 0) < d - 0.3) continue;
        bd = d; best = q;
      }
      if (!best) continue;
      hitSet[best.id] = true; left--;
      srcs.push(best);
      segs.push([s0.x, s0.y, (s0.fl | 0) + (s0.climbZ || 0) + 0.4, best.x, best.y, (best.fl | 0) + (best.climbZ || 0) + 0.4]);
      var before = best.hp, amt = Math.max(1, Math.round(dmg));
      if (DD.Zombies && DD.Zombies.damage) DD.Zombies.damage(best.id, amt, 'player');
      if (best.hp < before) {
        out.hit = true;
        var killed = best.hp <= 0 || best.state === 'dying';
        if (killed) out.kill = true;
        else if (st.stun && DD.Zombies.applyEffect) DD.Zombies.applyEffect(best.id, 'freeze', st.stun);
        addDmgNum(best, amt, killed, false);
      }
    }
    if (segs.length) emit('weapon:chain', { segs: segs });
    return out;
  }

  function applySpecial(zid, specialId) {
    var data = DD.Data && DD.Data.ammo ? DD.Data.ammo[specialId] : null;
    var eff = data ? data.effect : null;
    if (!eff || !DD.Zombies || typeof DD.Zombies.applyEffect !== 'function') return;
    if (eff.slow) DD.Zombies.applyEffect(zid, 'slow', eff.slow.t);
    else if (eff.freeze) DD.Zombies.applyEffect(zid, 'freeze', eff.freeze.t);
  }

  // ---------------------------------------------------------------------------
  // 전환
  // ---------------------------------------------------------------------------
  function switchTo(id) {
    if (!W.ready) return;
    adoptExternal();
    var inv = ensureInv();
    if (inv.guns.indexOf(id) === -1) return;
    if (W.switchT > 0) {
      // 전환 중 다른 번호: 목적지만 바꿈
      if (id !== W.switchTo) { W.switchTo = id; emit('weapon:switch', { from: W.gid, to: id }); }
      return;
    }
    if (id === curGid()) return;
    saveMag();
    cancelReload();
    W.switchTo = id;
    W.switchT = SWITCH_DUR;
    W.bloom = 0;
    W.bloomDeg = 0;
    W.recIdx = 0;
    W.muzzleT = 0;
    emit('weapon:switch', { from: W.gid, to: id });
  }

  // 상점에서 산 총처럼 즉시 손에 들기(전환 애니메이션 없이; 게임 루프가 멈춘 상점에서도 동작)
  function equipNow(id) {
    if (!W.ready) { DD.State.weapon = id; return; }
    adoptExternal();
    var inv = ensureInv();
    if (inv.guns.indexOf(id) === -1) return;
    if (id === curGid() && W.switchT <= 0) return;
    saveMag();
    cancelReload();
    W.switchT = 0;
    W.switchTo = id;
    finishSwitch();
    emit('weapon:switch', { from: null, to: id });
  }

  function finishSwitch() {
    var to = W.switchTo;
    W.switchT = 0;
    W.switchTo = null;
    if (!to) return;
    DD.State.weapon = to;
    W.gid = to;
    W.spin = 0;
    if (W.spinOn) { W.spinOn = false; emit('weapon:spin', { gid: to, on: false }); }
    W.fireCd = Math.max(W.fireCd, 0.05);
    loadMag(to);
    syncReserve();
    if (DD.State.ammo <= 0 && reserveOf(to) > 0) W.autoReloadT = 0.1;
    emit('weapon:switched', { gid: to });
  }

  function addAmmo(id, count) {
    var inv = ensureInv();
    if (id === 'a_pistol') return;
    inv.ammo[id] = (inv.ammo[id] || 0) + (count || 0);
    syncReserve();
  }

  function loadSpecial(gid, aid) {
    var inv = ensureInv();
    if (!aid) { inv.loadedSpecial[gid] = null; return; }
    if (inv.special[aid] > 0) inv.loadedSpecial[gid] = aid;
  }

  // ---------------------------------------------------------------------------
  // 초기화/업데이트
  // ---------------------------------------------------------------------------
  function init() {
    W.ready = true;
    W.fireCd = 0;
    cancelReload();
    W.switchT = 0;
    W.switchTo = null;
    W.kick = 0;
    W.bloom = 0;
    W.bloomDeg = 0;
    W.recIdx = 0;
    W.muzzleT = 0;
    W.emptyCd = 0;
    W.rockets = [];
    W.subs = [];
    W.burns = {};
    W.spin = 0;
    W.spinOn = false;
    W.dmgNums = [];
    W.hurts = [];
    W.invRef = null;
    ensureInv();
    if (DD.State.inv.guns.indexOf(DD.State.weapon) === -1) DD.State.weapon = DD.State.inv.guns[0];
    adoptExternal();
    syncReserve();
    if (DD.Bus && typeof DD.Bus.on === 'function' && !W.busBound) {
      W.busBound = true;
      DD.Bus.on('zombie:hit', onZombieHitEvent);
      DD.Bus.on('zombie:killed', onZombieKilled);
      DD.Bus.on('player:hurt', onPlayerHurt);
      DD.Bus.on('night:start', function () { W.dmgNums = []; W.burns = {}; });
    }
  }

  function onPlayerHurt(p) {
    W.hurts.push({ angle: p && typeof p.angle === 'number' ? p.angle : null, t: 0, amt: (p && p.damage) || 5 });
    if (W.hurts.length > 6) W.hurts.shift();
  }

  // 화면 효과 타이머(일시정지/상점에서도 자연스럽게 사라지도록 drawOverlay 에서도 진행)
  function tickFx(dt) {
    W.time += dt;
    if (W.muzzleT > 0) W.muzzleT = Math.max(0, W.muzzleT - dt);
    if (W.hitT > 0) W.hitT = Math.max(0, W.hitT - dt);
    if (W.killT > 0) W.killT = Math.max(0, W.killT - dt);
    if (W.headT > 0) W.headT = Math.max(0, W.headT - dt);
    // 반동 스프링(빠르게 튀고 부드럽게 복귀)
    W.kick += (0 - W.kick) * (1 - Math.exp(-dt * 11));
    W.shake = Math.max(0, W.shake - dt * 3);
    var i;
    for (i = W.dmgNums.length - 1; i >= 0; i--) {
      W.dmgNums[i].t += dt;
      if (W.dmgNums[i].t > 0.8) W.dmgNums.splice(i, 1);
    }
    for (i = W.hurts.length - 1; i >= 0; i--) {
      W.hurts[i].t += dt;
      if (W.hurts[i].t > 0.9) W.hurts.splice(i, 1);
    }
  }

  // 저격총 조준경: 오른쪽 버튼·Z·🔭. 장전·무기 교체 중에는 풀림(모바일 켜기 상태도 해제)
  var SCOPE_ZOOM = 3.5;
  function isScopeGun(gid) { var g = DD.Data.guns && DD.Data.guns[gid]; return !!(g && (g.kind === 'sniper' || g.scope)); }
  function updateZoom(gid) {
    var I = DD.Input, S = DD.State;
    var gameplay = S.state === 'day' || S.state === 'night';
    var busy = W.reloading || W.switchT > 0 || !gameplay || (S.hp <= 0);
    var want = isScopeGun(gid) && !!(I && I.zoomWanted && I.zoomWanted());
    if (busy && I && I.clearZoom && (want || (S.zoom || 1) > 1)) I.clearZoom();
    S.zoom = (want && !busy) ? SCOPE_ZOOM * (DD.Roof ? DD.Roof.zoomMul() : 1) : 1;   // 옥상: 배율 +30%
  }

  function update(dt) {
    if (!W.ready) return;
    if (!(dt > 0)) dt = 0.016;
    adoptExternal();
    tickFx(dt);
    W.fxTicked = true;
    var gid = curGid();
    updateZoom(gid);
    var st = getStats(gid);
    var feel = feelOf(st.kind);

    // 반동 시점 복귀(좌우 흔들림 일부 되돌리기)
    if (W.yawKick !== 0) {
      var back = W.yawKick * (1 - Math.exp(-dt * 8));
      DD.State.dir = normAng(DD.State.dir - back);
      W.yawKick -= back;
      if (Math.abs(W.yawKick) < 1e-5) W.yawKick = 0;
    }
    if (W.lastFireAt < W.time - 0.12) {
      if (st.acc) {
        W.bloomDeg = Math.max(0, W.bloomDeg - dt * (st.acc.decay || 6));
        W.bloom = st.acc.base > 0 ? W.bloomDeg / st.acc.base : 0;
      } else W.bloom = Math.max(0, W.bloom - dt * 4);
    }
    // 반동 패턴: 잠깐(0.3초) 쉬면 처음부터, 올라간 시점은 recover 속도로 되돌림
    if (W.lastFireAt < W.time - 0.3) W.recIdx = 0;
    if (W.pitchKick !== 0) {
      // 쏘는 동안에도 일부(35%) 돌아옴 → 길게 연사해도 몇 도에서 멈춤(폰에서도 조준 유지)
      var rcv = ((st.recoil && st.recoil.recover) || 8) * (W.lastFireAt < W.time - 0.06 ? 1 : 0.35);
      var pb = W.pitchKick * (1 - Math.exp(-dt * rcv));
      DD.State.pitch = (+DD.State.pitch || 0) - pb;
      W.pitchKick -= pb;
      if (Math.abs(W.pitchKick) < 1e-5) W.pitchKick = 0;
    }
    if (W.emptyCd > 0) W.emptyCd -= dt;
    if (W.emptyToastCd > 0) W.emptyToastCd -= dt;
    trackRockets();
    updateSubs(dt);
    updateBurns(dt);

    if (W.fireCd > 0) {
      W.fireCd -= dt;
    } else if (W.fireCd < 0) {
      W.fireCd = 0;
    }

    if (W.switchT > 0) {
      W.switchT -= dt;
      if (W.switchT <= 0) finishSwitch();
      syncReserve();
      return;
    }

    var down = DD.State.hp <= 0 || !!(DD.Roof && DD.Roof.manning && DD.Roof.manning());   // 옥상 기관총을 잡은 동안은 내 총을 안 쏨
    var firing = !down && DD.Input && typeof DD.Input.isFiring === 'function' && DD.Input.isFiring();

    if (W.reloading && W.spinOn) { W.spinOn = false; W.spin = 0; emit('weapon:spin', { gid: gid, on: false }); }
    if (W.reloading) {
      if (firing && W.reloadStep > 0 && DD.State.ammo > 0) {
        fire();
      } else {
        updateReload(dt);
      }
    } else {
      if (W.autoReloadT >= 0) {
        W.autoReloadT -= dt;
        if (W.autoReloadT < 0) startReload();
      }
      // 미니건: 방아쇠를 당기는 동안 총열이 돌고(spinUp 초), 다 돌아야 나감
      var spinOk = true;
      if (st.kind === 'minigun') {
        var wantSpin = firing && DD.State.ammo > 0;
        W.spin = wantSpin ? (st.spinUp > 0 ? Math.min(1, W.spin + dt / st.spinUp) : 1) : Math.max(0, W.spin - dt / 0.9);
        if (wantSpin !== W.spinOn) { W.spinOn = wantSpin; emit('weapon:spin', { gid: gid, on: wantSpin }); }
        spinOk = W.spin >= 1 || DD.State.ammo <= 0;
      }
      if (firing && W.fireCd <= 0 && spinOk) {
        var shot = fire();
        if (st.legend && shot) { var nShot = 1; while (W.fireCd <= 0 && nShot < (st.maxShots || LEG_MAX_SHOTS) && firing && !W.reloading && fire()) nShot++; }
      }
      if (!firing && W.fireCd < 0) W.fireCd = 0;
    }
    // 들고 있지 않을 때 fireCd 누적 음수 방지
    if (!firing && W.fireCd < 0) W.fireCd = 0;
    if (feel && W.fireCd < -0.1) W.fireCd = -0.1;
    syncReserve();
  }

  // ---------------------------------------------------------------------------
  // 그래픽 데이터(render.js 가 사용)
  // ---------------------------------------------------------------------------
  function getViewModel() {
    var st = getStats(curGid());
    var feel = feelOf(st.kind);
    var mf = moveFrac();
    var bp = (DD.Player && typeof DD.Player.bobPhase === 'function') ? DD.Player.bobPhase() : W.time * 9;
    var sprint = (DD.Player && typeof DD.Player.isSprinting === 'function') ? DD.Player.isSprinting() : false;
    var ox = Math.sin(bp) * 7 * mf;
    var oy = Math.abs(Math.cos(bp)) * 5 * mf + Math.sin(W.time * 1.6) * 1.2;
    if (sprint) { ox += 6; oy += 10; }
    // 반동: 위로 튀는 대신 화면 아래·오른쪽으로 밀림(총이 몸쪽으로)
    oy += W.kick * feel.kickY * 0.9;
    ox += W.kick * (feel.kickY * 0.25 + W.kickX);
    var reload = -1;
    if (W.reloading) {
      var total = W.reloadStep > 0 ? Math.max(W.reloadDur, 0.01) : W.reloadDur;
      reload = W.reloadStep > 0 ? clamp((DD.State.ammo + W.reloadT / W.reloadStep) / st.mag, 0, 1) : clamp(W.reloadT / total, 0, 1);
      var dipP = W.reloadStep > 0 ? 1 : Math.sin(Math.PI * clamp(W.reloadT / total, 0, 1));
      oy += 55 * Math.pow(Math.max(0, dipP), 0.6);
      ox -= 10 * Math.max(0, dipP);
    }
    var switchP = 0;
    if (W.switchT > 0) {
      switchP = 1 - W.switchT / SWITCH_DUR;
      oy += 90 * (1 - Math.abs(switchP * 2 - 1));
    }
    var dead = DD.State.hp <= 0;
    if (dead) oy += 120;
    var dims = canvasDims();
    var sc = dims.h / 360;
    return {
      ox: ox * sc,
      oy: oy * sc,
      muzzle: W.muzzleT > 0,
      reload: reload,
      switchP: switchP,
      shake: clamp(W.shake, 0, 1),
      gid: curGid(),
      spin: W.spin
    };
  }

  function project(wx, wy, wz, w, h) {
    if (DD.Render && typeof DD.Render.project === 'function') {
      var rp = DD.Render.project(wx, wy, wz);
      if (!rp || !(rp.depth > 0.2)) return null;
      return { x: rp.x, y: rp.y, depth: rp.depth };
    }
    var dx = wx - DD.State.px;
    var dy = wy - DD.State.py;
    var cs = Math.cos(DD.State.dir);
    var sn = Math.sin(DD.State.dir);
    var depth = dx * cs + dy * sn;
    if (depth < 0.2) return null;
    var lat = -dx * sn + dy * cs;
    var sx = (w / 2) * (1 + lat / (PLANE * depth));
    var sy = h / 2 - (h / depth) * wz;
    return { x: sx, y: sy, depth: depth };
  }

  var lastOverlayAt = 0;
  function drawOverlay(ctx, w, h) {
    if (!ctx) return;
    // 일시정지·상점 등 update 가 안 돌 때도 효과가 멈춰 있지 않게
    var nowMs = (window.performance && performance.now) ? performance.now() : Date.now();
    // (낮·밤에는 시뮬레이션 스텝이 진행시킴: 스텝 없이 그려지는 화면(고주사율·절전)에서 실제 시간으로 돌리면
    //  W.time·탄 퍼짐이 화면 주사율에 따라 달라지므로 그때는 건드리지 않는다)
    var simSt = DD.State.state === 'day' || DD.State.state === 'night';
    if (!W.fxTicked && lastOverlayAt && !simSt) tickFx(Math.min(0.05, (nowMs - lastOverlayAt) / 1000));
    W.fxTicked = false;
    lastOverlayAt = nowMs;
    var S = DD.State;
    if (S.state === 'menu') return;
    var cx = w / 2;
    var cy = h / 2;
    ctx.save();
    try {
      // 1) 방향성 피격 표시 + 가장자리 붉은빛
      for (var i = 0; i < W.hurts.length; i++) {
        var hu = W.hurts[i];
        var a = clamp(1 - hu.t / 0.9, 0, 1);
        var strength = clamp(0.25 + hu.amt / 40, 0.25, 0.6) * a / Math.max(1, W.hurts.length * 0.7);
        var g = ctx.createRadialGradient(cx, cy, Math.min(w, h) * 0.28, cx, cy, Math.max(w, h) * 0.62);
        g.addColorStop(0, 'rgba(200,0,0,0)');
        g.addColorStop(1, 'rgba(200,0,0,' + (strength * 0.55).toFixed(3) + ')');
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, w, h);
        if (hu.angle !== null) {
          var rel = normAng(hu.angle - S.dir); // 0 = 정면
          var R = Math.min(w, h) * 0.36;
          var ix = cx + Math.sin(rel) * R * (w / h);
          var iy = cy - Math.cos(rel) * R;
          ix = clamp(ix, 18, w - 18);
          iy = clamp(iy, 18, h - 18);
          ctx.save();
          ctx.translate(ix, iy);
          ctx.rotate(rel);
          ctx.fillStyle = 'rgba(255,40,30,' + (0.9 * a).toFixed(3) + ')';
          ctx.beginPath();
          ctx.moveTo(0, -16);
          ctx.lineTo(13, 6);
          ctx.lineTo(0, 1);
          ctx.lineTo(-13, 6);
          ctx.closePath();
          ctx.fill();
          ctx.restore();
          // 맞은 쪽 가장자리 강조
          var ex = cx + Math.sin(rel) * w;
          var ey = cy - Math.cos(rel) * h;
          var g2 = ctx.createRadialGradient(ex, ey, 0, ex, ey, Math.max(w, h) * 0.7);
          g2.addColorStop(0, 'rgba(255,0,0,' + (0.38 * a).toFixed(3) + ')');
          g2.addColorStop(1, 'rgba(255,0,0,0)');
          ctx.fillStyle = g2;
          ctx.fillRect(0, 0, w, h);
        }
      }
      // 2) 저체력 맥박
      if (S.maxHp > 0 && S.hp > 0 && S.hp / S.maxHp < 0.3) {
        var pulse = 0.18 + 0.14 * Math.sin(W.time * 6);
        var g3 = ctx.createRadialGradient(cx, cy, Math.min(w, h) * 0.35, cx, cy, Math.max(w, h) * 0.65);
        g3.addColorStop(0, 'rgba(140,0,0,0)');
        g3.addColorStop(1, 'rgba(140,0,0,' + pulse.toFixed(3) + ')');
        ctx.fillStyle = g3;
        ctx.fillRect(0, 0, w, h);
      }
      // 3) 데미지 숫자
      if (W.dmgNums.length) {
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        for (var j = 0; j < W.dmgNums.length; j++) {
          var dn = W.dmgNums[j];
          var pr = project(dn.x, dn.y, dn.h + dn.t * 0.5, w, h);
          if (!pr) continue;
          var al = clamp(1 - dn.t / 0.8, 0, 1);
          var size = clamp(Math.round(16 / Math.sqrt(pr.depth)) + (dn.kill ? 4 : 0), 9, 22);
          var pop = dn.t < 0.08 ? 1 + (0.08 - dn.t) * 5 : 1;
          ctx.font = 'bold ' + Math.round(size * pop) + 'px sans-serif';
          ctx.lineWidth = 3;
          ctx.strokeStyle = 'rgba(0,0,0,' + (0.8 * al).toFixed(3) + ')';
          ctx.strokeText(String(dn.dmg), pr.x, pr.y);
          ctx.fillStyle = dn.head ? 'rgba(80,235,255,' + al.toFixed(3) + ')' : (dn.kill ? 'rgba(255,90,60,' + al.toFixed(3) + ')' : 'rgba(255,230,90,' + al.toFixed(3) + ')');
          ctx.fillText(String(dn.dmg), pr.x, pr.y);
        }
      }
      // 4) 히트마커 / 처치마커
      if (W.hitT > 0 || W.killT > 0) {
        var kill = W.killT > 0;
        var t = kill ? W.killT / 0.32 : W.hitT / 0.14;
        var r0 = kill ? 6 : 4;
        var r1 = (kill ? 13 : 9) + (1 - t) * 3;
        ctx.lineCap = 'round';
        ctx.strokeStyle = 'rgba(0,0,0,' + (0.6 * t).toFixed(3) + ')';
        ctx.lineWidth = kill ? 4 : 3.5;
        strokeX(ctx, cx, cy, r0, r1);
        ctx.strokeStyle = kill ? 'rgba(255,60,50,' + t.toFixed(3) + ')' : 'rgba(255,255,255,' + t.toFixed(3) + ')';
        ctx.lineWidth = kill ? 2.2 : 1.8;
        strokeX(ctx, cx, cy, r0, r1);
      }
      // 4-1) 헤드샷: 금빛 큰 X + '헤드샷!' 글자
      if (W.headT > 0) {
        var ht = W.headT / 0.5;
        var hr0 = 7, hr1 = 17 + (1 - ht) * 5;
        ctx.lineCap = 'round';
        ctx.strokeStyle = 'rgba(0,0,0,' + (0.65 * ht).toFixed(3) + ')';
        ctx.lineWidth = 5;
        strokeX(ctx, cx, cy, hr0, hr1);
        ctx.strokeStyle = 'rgba(255,205,40,' + ht.toFixed(3) + ')';
        ctx.lineWidth = 2.6;
        strokeX(ctx, cx, cy, hr0, hr1);
        var hpop = ht > 0.85 ? 1 + (ht - 0.85) * 2.4 : 1;
        ctx.font = 'bold ' + Math.round(15 * hpop) + 'px sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        var hy = cy - 30 - (1 - ht) * 8;
        ctx.lineWidth = 3.5;
        ctx.strokeStyle = 'rgba(0,0,0,' + (0.8 * Math.min(1, ht * 1.6)).toFixed(3) + ')';
        ctx.strokeText('헤드샷!', cx, hy);
        ctx.fillStyle = 'rgba(255,215,60,' + Math.min(1, ht * 1.6).toFixed(3) + ')';
        ctx.fillText('헤드샷!', cx, hy);
      }
      // 5) 장전 링
      if (W.reloading) {
        var vm = getViewModel();
        if (vm.reload >= 0) {
          ctx.lineWidth = 2.5;
          ctx.strokeStyle = 'rgba(0,0,0,0.45)';
          ctx.beginPath();
          ctx.arc(cx, cy, 14, 0, Math.PI * 2);
          ctx.stroke();
          ctx.strokeStyle = 'rgba(255,220,120,0.95)';
          ctx.beginPath();
          ctx.arc(cx, cy, 14, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * vm.reload);
          ctx.stroke();
        }
      } else if (S.ammo <= 0 && S.reserve <= 0 && S.hp > 0 && (S.phase === 'night' || S.state === 'night')) {
        ctx.font = 'bold 11px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillStyle = 'rgba(255,120,100,' + (0.6 + 0.4 * Math.sin(W.time * 8)).toFixed(3) + ')';
        ctx.fillText('탄약 없음', cx, cy + 24);
      } else if (S.ammo > 0 && S.ammo <= Math.ceil(getStats().mag * 0.2) && S.reserve > 0) {
        ctx.font = 'bold 10px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillStyle = 'rgba(255,220,120,0.85)';
        ctx.fillText(isTouch() ? '장전 버튼' : 'R 장전', cx, cy + 24);
      }
    } catch (e) {
      // 그리기 실패는 게임을 멈추지 않음
    }
    ctx.restore();
  }

  function isTouch() {
    return document.body && document.body.classList && document.body.classList.contains('touch');
  }

  function strokeX(ctx, cx, cy, r0, r1) {
    var k = Math.SQRT1_2;
    ctx.beginPath();
    ctx.moveTo(cx - r0 * k, cy - r0 * k); ctx.lineTo(cx - r1 * k, cy - r1 * k);
    ctx.moveTo(cx + r0 * k, cy - r0 * k); ctx.lineTo(cx + r1 * k, cy - r1 * k);
    ctx.moveTo(cx - r0 * k, cy + r0 * k); ctx.lineTo(cx - r1 * k, cy + r1 * k);
    ctx.moveTo(cx + r0 * k, cy + r0 * k); ctx.lineTo(cx + r1 * k, cy + r1 * k);
    ctx.stroke();
  }

  // 공개 API
  DD.Weapons = {
    init: init,
    update: update,
    fire: fire,
    reload: function () { adoptExternal(); return startReload(); },
    switchTo: switchTo,
    equipNow: equipNow,
    getStats: getStats,
    addAmmo: addAmmo,
    hitScan: hitScan,
    traceShot: traceShot,
    bulletWallDist: bulletWallDist,
    opChanged: opChanged,
    bulletPassable: bulletPassable,
    loadSpecial: loadSpecial,
    getViewModel: getViewModel,
    drawOverlay: drawOverlay,
    isReloading: function () { return W.reloading; },
    isScopeGun: function (gid) { return isScopeGun(gid || curGid()); },
    scopeZoom: SCOPE_ZOOM,
    headshotActive: function () { return W.headT > 0; },
    traceShot: function (angle, range) { return traceShot(DD.State.px, DD.State.py, angle == null ? DD.State.dir : angle, range || 26, 0).map(function (h) { return { id: h.z.id, d: h.d, head: !!h.head }; }); },
    isSwitching: function () { return W.switchT > 0; },
    cycle: function (dir) {
      var inv = ensureInv();
      var len = inv.guns.length;
      if (len <= 1) return;
      var base = W.switchT > 0 && W.switchTo ? W.switchTo : curGid();
      var curIdx = inv.guns.indexOf(base);
      if (curIdx === -1) curIdx = 0;
      var nextIdx = (curIdx + (dir < 0 ? -1 : 1) + len) % len;
      switchTo(inv.guns[nextIdx]);
    },
    switchToIndex: function (i) {
      var inv = ensureInv();
      if (!(i >= 1 && i <= inv.guns.length)) {
        if (i >= 1 && i <= 11) toast((i === 10 ? '0' : i === 11 ? '-' : i) + '번 총이 아직 없어요', 1200);
        return;
      }
      switchTo(inv.guns[i - 1]);
    },
    _debug: function () {
      return {
        gid: W.gid, reloading: W.reloading, switchT: W.switchT, fireCd: W.fireCd,
        bloom: W.bloom, kick: W.kick, hitT: W.hitT, killT: W.killT,
        dmgNums: W.dmgNums.length, hurts: W.hurts.length, rockets: W.rockets.length,
        magLeft: DD.State.inv ? DD.State.inv.magLeft : null
      };
    }
  };

})();
