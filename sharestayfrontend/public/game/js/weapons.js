(function () {
  'use strict';

  var DD = window.DD;
  if (!DD) {
    DD = window.DD = {};
  }

  // 내부 상태 (모듈 전용)
  var W = {
    ready: false,
    fireCd: 0,
    reloadT: 0,
    reloadDur: 0,
    reloading: false,
    switchT: 0,
    switchDur: 0.3,
    switchFrom: null,
    switchTo: null,
    recoil: 0,
    muzzleT: 0,
    muzzleDur: 0.06,
    emptyCd: 0,
    emptyCdDur: 0.25,
    projId: 1
  };

  // 유틸 (DD.Utils 가 있으면 사용, 없으면 로컬 폴백)
  function clamp(v, a, b) {
    if (v < a) return a;
    if (v > b) return b;
    return v;
  }
  function rand(a, b) {
    return a + Math.random() * (b - a);
  }
  function dist(x1, y1, x2, y2) {
    var dx = x2 - x1;
    var dy = y2 - y1;
    return Math.sqrt(dx * dx + dy * dy);
  }
  function emit(name, payload) {
    if (DD.Bus && typeof DD.Bus.emit === 'function') {
      DD.Bus.emit(name, payload);
    }
  }
  function play(name) {
    if (DD.Audio && typeof DD.Audio.play === 'function') {
      DD.Audio.play(name);
    }
  }
  function toast(text) {
    if (DD.UI && typeof DD.UI.showToast === 'function') {
      DD.UI.showToast(text, 1.5);
    }
  }

  // 무기 계열 (탄창/파츠 적용용)
  var FAMILY = {
    g_pistol: 'pistol',
    g_smg: 'smg',
    g_shotgun: 'shotgun',
    g_assault: 'assault',
    g_sniper: 'sniper',
    g_rocket: 'rocket'
  };

  // 특수탄 효과 매핑
  var SPECIAL = {
    a_sticky: 'slow',
    a_freeze: 'freeze',
    a_piercing: 'pierce'
  };

  // 파츠 슬롯별 적용 키
  var PART_KEYS = {
    optic: ['spread', 'range', 'rof'],
    grip: ['reload', 'spread'],
    stock: ['spread', 'move'],
    muzzle: ['spread', 'rof'],
    mech: ['reload']
  };

  // 현재 무기 ID
  function curGid() {
    return DD.State.weapon || 'g_pistol';
  }

  // 파츠·탄창 보정 합산 getStats(gid)
  function getStats(gid) {
    var base = (DD.Data && DD.Data.guns && DD.Data.guns[gid]) || {};
    var s = {
      name: base.name || gid,
      kind: base.kind || 'pistol',
      ammo: base.ammo || 'a_pistol',
      dmg: base.dmg || 10,
      pellets: base.pellets || 1,
      rof: base.rof || 4,
      mag: base.mag || 12,
      reload: base.reload || 1.5,
      spread: base.spread || 5,
      range: base.range || 8,
      price: base.price || 0,
      unlockDay: base.unlockDay || 1
    };

    // 탄창 보정 (capMul)
    var inv = DD.State.inv || {};
    var magId = inv.mags ? inv.mags[gid] : null;
    if (magId && DD.Data && DD.Data.mags && DD.Data.mags[magId]) {
      var m = DD.Data.mags[magId];
      if (m.capMul && m.capMul !== 0) {
        s.mag = Math.round(s.mag * m.capMul);
      }
    }

    // 파츠 보정 (mods)
    var parts = inv.parts ? inv.parts[gid] : null;
    if (parts && DD.Data && DD.Data.parts) {
      var slots = ['optic', 'grip', 'stock', 'muzzle', 'mech'];
      for (var i = 0; i < slots.length; i++) {
        var slot = slots[i];
        var pid = parts[slot];
        if (!pid) continue;
        var p = DD.Data.parts[pid];
        if (!p || !p.mods) continue;
        var keys = PART_KEYS[slot] || [];
        for (var k = 0; k < keys.length; k++) {
          var key = keys[k];
          var mod = p.mods[key];
          if (mod === undefined || mod === null || mod === 0) continue;
          if (key === 'range') {
            s.range += mod;
          } else if (key === 'move') {
            s.move = (s.move || 0) + mod;
          } else {
            s[key] *= (1 + mod);
          }
        }
      }
    }

    // 하한/상한
    s.spread = Math.max(0, s.spread);
    s.range = Math.max(1, s.range);
    s.rof = Math.max(0.1, s.rof);
    s.reload = Math.max(0.1, s.reload);
    s.mag = Math.max(1, s.mag);
    return s;
  }

  // 예비탄 동기화
  function syncReserve(gid) {
    var inv = DD.State.inv || {};
    var stats = getStats(gid);
    if (gid === 'g_pistol') {
      DD.State.reserve = Infinity;
      if (inv.ammo && inv.ammo[stats.ammo] !== undefined) {
        inv.ammo[stats.ammo] = Infinity;
      }
    } else {
      DD.State.reserve = (inv.ammo && inv.ammo[stats.ammo]) || 0;
    }
  }

  // 탄약 소모 (권총도 탄창 1 감소, 예비탄 무한)
  function consumeAmmo(gid, stats) {
    var inv = DD.State.inv || {};
    var ammoId = stats.ammo;
    if (ammoId === 'a_pistol') {
      DD.State.ammo--;
      syncReserve(gid);
      return;
    }
    if (DD.State.ammo > 0) {
      DD.State.ammo--;
    }
    if (inv.ammo && inv.ammo[ammoId] !== undefined) {
      if (inv.ammo[ammoId] > 0) {
        inv.ammo[ammoId]--;
      }
    }
    syncReserve(gid);
  }

  // 장전 시작
  function startReload(gid) {
    var stats = getStats(gid);
    if (W.reloading) return;
    if (DD.State.ammo >= stats.mag) return;
    var reserve = DD.State.reserve;
    if (reserve <= 0) return;
    W.reloading = true;
    W.reloadT = 0;
    W.reloadDur = stats.reload;
    emit('weapon:reload', { gid: gid, time: stats.reload });
    play('reload');
  }

  // 장전 완료
  function finishReload(gid) {
    var stats = getStats(gid);
    var inv = DD.State.inv || {};
    var ammoId = stats.ammo;
    var need = stats.mag - DD.State.ammo;
    if (need <= 0) {
      W.reloading = false;
      return;
    }
    if (ammoId === 'a_pistol') {
      DD.State.ammo = stats.mag;
    } else {
      var avail = DD.State.reserve;
      var take = Math.min(need, avail);
      DD.State.ammo += take;
      DD.State.reserve -= take;
      if (inv.ammo && inv.ammo[ammoId] !== undefined) {
        inv.ammo[ammoId] = Math.max(0, inv.ammo[ammoId] - take);
      }
    }
    W.reloading = false;
    syncReserve(gid);
    play('reload_done');
  }

  // 특수탄 적용
  function applySpecial(zid, specialId) {
    var data = DD.Data && DD.Data.ammo ? DD.Data.ammo[specialId] : null;
    var eff = data ? data.effect : null;
    if (!eff) return;
    if (eff.slow) {
      if (DD.Zombies && typeof DD.Zombies.applyEffect === 'function') {
        DD.Zombies.applyEffect(zid, 'slow', eff.slow.t);
      }
    } else if (eff.freeze) {
      if (DD.Zombies && typeof DD.Zombies.applyEffect === 'function') {
        DD.Zombies.applyEffect(zid, 'freeze', eff.freeze.t);
      }
    }
  }

  // 관통탄 관통 처리
  function applyPierce(zids, specialId) {
    var data = DD.Data && DD.Data.ammo ? DD.Data.ammo[specialId] : null;
    var n = (data && data.effect && data.effect.pierce) || 3;
    for (var i = 0; i < zids.length && i < n; i++) {
      if (DD.Zombies && typeof DD.Zombies.applyEffect === 'function') {
        DD.Zombies.applyEffect(zids[i], 'pierce', 0);
      }
    }
  }

  // hitScan: 벽 거리보다 가까운 좀비만, 사거리 이후 무효
  function hitScan(x, y, angle, range, pierce) {
    var hits = [];
    if (!DD.Map || typeof DD.Map.castRay !== 'function') return hits;
    var ray = DD.Map.castRay(x, y, angle, range);
    var wallDist = ray ? ray.dist : range;
    var maxD = Math.min(range, wallDist);
    var zs = DD.State.zombies || [];
    var cos = Math.cos(angle);
    var sin = Math.sin(angle);
    for (var i = 0; i < zs.length; i++) {
      var z = zs[i];
      if (!z || z.state === 'dying') continue;
      var dx = z.x - x;
      var dy = z.y - y;
      var proj = dx * cos + dy * sin;
      if (proj <= 0 || proj > maxD) continue;
      var perp = Math.abs(-dx * sin + dy * cos);
      if (perp > 0.5) continue;
      hits.push({ id: z.id, d: proj });
    }
    hits.sort(function (a, b) { return a.d - b.d; });
    var out = [];
    for (var j = 0; j < hits.length; j++) {
      out.push(hits[j].id);
    }
    return out;
  }

  // 유탄 발사
  function fireRocket(gid, stats) {
    var px = DD.State.px;
    var py = DD.State.py;
    var dir = DD.State.dir;
    var speed = 8;
    var vx = Math.cos(dir) * speed;
    var vy = Math.sin(dir) * speed;
    var data = DD.Data && DD.Data.ammo ? DD.Data.ammo[stats.ammo] : null;
    var splash = (data && data.effect && data.effect.splash) || { r: 2, dmg: 20 };
    var obj = {
      id: W.projId++,
      owner: 'player',
      kind: 'rocket',
      x: px,
      y: py,
      vx: vx,
      vy: vy,
      dmg: stats.dmg,
      radius: splash.r,
      life: stats.range / speed,
      effect: 'none'
    };
    if (DD.FX && typeof DD.FX.projectile === 'function') {
      DD.FX.projectile(obj);
    } else {
      var arr = DD.State.projectiles;
      if (arr) arr.push(obj);
    }
  }

  // 발사 처리
  function fire() {
    if (!W.ready) return;
    if (W.reloading) return;
    if (W.switchT > 0) return;
    if (W.fireCd > 0) return;

    var gid = curGid();
    var stats = getStats(gid);
    var inv = DD.State.inv || {};

    // 탄창 확인
    if (DD.State.ammo <= 0) {
      // 빈 탄창 딸깍
      if (W.emptyCd <= 0) {
        play('empty');
        W.emptyCd = W.emptyCdDur;
      }
      // 자동 장전 (탄창 0 & 예비 있음)
      if (DD.State.reserve > 0) {
        startReload(gid);
      } else {
        // 예비탄 0 이고 탄창도 0 이면 토스트
        toast('탄약 없음');
      }
      return;
    }

    // 탄약 소모
    consumeAmmo(gid, stats);

    // 쿨다운
    W.fireCd = 1 / stats.rof;

    // 반동
    W.recoil = Math.min(1, W.recoil + 0.35);

    // 발사 프레임
    W.muzzleT = W.muzzleDur;

    // 특수탄 확인
    var specialId = inv.loadedSpecial ? inv.loadedSpecial[gid] : null;
    var specialData = null;
    if (specialId && DD.Data && DD.Data.ammo && DD.Data.ammo[specialId]) {
      specialData = DD.Data.ammo[specialId];
    }

    // 유탄
    if (stats.kind === 'rocket') {
      fireRocket(gid, stats);
      emit('weapon:fired', { gid: gid, ammoLeft: DD.State.ammo });
      play('shoot');
      // 특수탄은 유탄에도 적용 (발사 시점)
      if (specialId && inv.special && inv.special[specialId] > 0) {
        inv.special[specialId]--;
        if (inv.special[specialId] <= 0) {
          inv.loadedSpecial[gid] = null;
        }
      }
      return;
    }

    // hitScan 계열
    var px = DD.State.px;
    var py = DD.State.py;
    var baseAngle = DD.State.dir;
    var spreadRad = (stats.spread / 100) * (Math.PI / 180) * 2;
    var pierce = 0;
    if (specialId === 'a_piercing') {
      pierce = 3;
    }

    var pellets = stats.pellets || 1;
    var totalHits = 0;
    var hitIds = {};

    for (var p = 0; p < pellets; p++) {
      var angle = baseAngle + rand(-spreadRad, spreadRad);
      var zids = hitScan(px, py, angle, stats.range, pierce);
      for (var h = 0; h < zids.length; h++) {
        var zid = zids[h];
        if (hitIds[zid]) continue;
        hitIds[zid] = true;
        totalHits++;
        if (DD.Zombies && typeof DD.Zombies.damage === 'function') {
          DD.Zombies.damage(zid, stats.dmg, 'player');
        }
        if (specialId === 'a_sticky' || specialId === 'a_freeze') {
          applySpecial(zid, specialId);
        }
      }
    }

    // 관통탄: 첫 명중 대상에 관통 효과
    if (specialId === 'a_piercing' && totalHits > 0) {
      var firstId = null;
      for (var key in hitIds) {
        if (hitIds.hasOwnProperty(key)) {
          firstId = parseInt(key, 10);
          break;
        }
      }
      if (firstId !== null) {
        applyPierce([firstId], specialId);
      }
    }

    // 통계
    var st = DD.State.stats;
    if (st) {
      st.shots += 1;
      st.hits += totalHits;
    }

    // 특수탄 소모
    if (specialId && inv.special && inv.special[specialId] > 0) {
      inv.special[specialId]--;
      if (inv.special[specialId] <= 0) {
        inv.loadedSpecial[gid] = null;
      }
    }

    emit('weapon:fired', { gid: gid, ammoLeft: DD.State.ammo });
    play('shoot');

    // 자동 장전 (탄창 0 & 예비 있음)
    if (DD.State.ammo <= 0 && DD.State.reserve > 0) {
      startReload(gid);
    }
  }

  // 무기 전환
  function switchTo(id) {
    if (!DD.State.inv || !DD.State.inv.guns) return;
    var guns = DD.State.inv.guns;
    if (guns.indexOf(id) === -1) return;
    if (id === DD.State.weapon) return;
    if (W.switchT > 0) return;

    W.switchFrom = DD.State.weapon;
    W.switchTo = id;
    W.switchT = W.switchDur;
    W.reloading = false;
    W.fireCd = 0;
    W.recoil = 0;
    W.muzzleT = 0;

    emit('weapon:switch', { from: W.switchFrom, to: id });
    play('switch');
  }

  // 탄약 추가
  function addAmmo(id, count) {
    var inv = DD.State.inv || {};
    if (!inv.ammo) inv.ammo = {};
    if (id === 'a_pistol') {
      inv.ammo[id] = Infinity;
      syncReserve(DD.State.weapon);
      return;
    }
    if (inv.ammo[id] === undefined) {
      inv.ammo[id] = 0;
    }
    inv.ammo[id] += count;
    syncReserve(DD.State.weapon);
  }

  // 특수탄 장전
  function loadSpecial(gid, aid) {
    var inv = DD.State.inv || {};
    if (!inv.loadedSpecial) inv.loadedSpecial = {};
    if (!inv.special) inv.special = {};
    if (!aid) {
      inv.loadedSpecial[gid] = null;
      return;
    }
    if (inv.special[aid] > 0) {
      inv.loadedSpecial[gid] = aid;
    }
  }

  // 초기화
  function init() {
    W.ready = true;
    W.fireCd = 0;
    W.reloadT = 0;
    W.reloadDur = 0;
    W.reloading = false;
    W.switchT = 0;
    W.switchFrom = null;
    W.switchTo = null;
    W.recoil = 0;
    W.muzzleT = 0;
    W.emptyCd = 0;
    W.projId = 1;

    var inv = DD.State.inv;
    if (!inv) {
      DD.State.inv = {
        guns: ['g_pistol'],
        ammo: { a_pistol: Infinity },
        special: {},
        loadedSpecial: {},
        mags: {},
        parts: {},
        magsOwned: [],
        partsOwned: [],
        magLeft: {}
      };
      inv = DD.State.inv;
    }
    if (!inv.guns || inv.guns.length === 0) {
      inv.guns = ['g_pistol'];
    }
    if (!inv.ammo) inv.ammo = { a_pistol: Infinity };
    if (inv.ammo.a_pistol === undefined) inv.ammo.a_pistol = Infinity;
    if (!inv.special) inv.special = {};
    if (!inv.loadedSpecial) inv.loadedSpecial = {};
    if (!inv.mags) inv.mags = {};
    if (!inv.parts) inv.parts = {};
    if (!inv.magsOwned) inv.magsOwned = [];
    if (!inv.partsOwned) inv.partsOwned = [];
    if (!inv.magLeft) inv.magLeft = {};

    DD.State.weapon = inv.guns[0];
    var stats = getStats(DD.State.weapon);
    if (inv.magLeft[DD.State.weapon] === undefined) {
      inv.magLeft[DD.State.weapon] = stats.mag;
    }
    DD.State.ammo = inv.magLeft[DD.State.weapon];
    syncReserve(DD.State.weapon);
  }

  // 업데이트
  function update(dt) {
    if (!W.ready) return;

    // 전환 타이머
    if (W.switchT > 0) {
      W.switchT -= dt;
      if (W.switchT <= 0) {
        W.switchT = 0;
        var oldGid = DD.State.weapon;
        DD.State.weapon = W.switchTo;
        W.switchTo = null;
        W.switchFrom = null;
        
        var inv = DD.State.inv || {};
        if (!inv.magLeft) inv.magLeft = {};
        
        var newStats = getStats(DD.State.weapon);
        if (inv.magLeft[DD.State.weapon] === undefined) {
          inv.magLeft[DD.State.weapon] = newStats.mag;
        }
        DD.State.ammo = inv.magLeft[DD.State.weapon];
        syncReserve(DD.State.weapon);
      }
      return;
    }

    // 장전 타이머
    if (W.reloading) {
      W.reloadT += dt;
      if (W.reloadT >= W.reloadDur) {
        finishReload(DD.State.weapon);
      }
      return;
    }

    // 쿨다운
    if (W.fireCd > 0) {
      W.fireCd -= dt;
      if (W.fireCd < 0) W.fireCd = 0;
    }

    // 빈 탄창 쿨다운
    if (W.emptyCd > 0) {
      W.emptyCd -= dt;
      if (W.emptyCd < 0) W.emptyCd = 0;
    }

    // 반동 감소
    if (W.recoil > 0) {
      W.recoil -= dt * 2.5;
      if (W.recoil < 0) W.recoil = 0;
    }

    // 발사 프레임 감소
    if (W.muzzleT > 0) {
      W.muzzleT -= dt;
      if (W.muzzleT < 0) W.muzzleT = 0;
    }

    // 발사 입력
    if (DD.Input && typeof DD.Input.isFiring === 'function') {
      if (DD.Input.isFiring()) {
        fire();
      }
    }

    // 장전 입력 (탄창이 가득이면 무시)
    if (DD.Input && typeof DD.Input.isReloading === 'function') {
      if (DD.Input.isReloading()) {
        var curStats = getStats(DD.State.weapon);
        if (DD.State.ammo < curStats.mag) {
          startReload(DD.State.weapon);
        }
      }
    }

    // 무기 전환 입력
    if (DD.Input && typeof DD.Input.switchWeapon === 'function') {
      var idx = DD.Input.switchWeapon();
      if (idx > 0) {
        var inv = DD.State.inv;
        if (inv && inv.guns && inv.guns[idx - 1]) {
          switchTo(inv.guns[idx - 1]);
        }
      }
    }
  }

  // 공개 API
  DD.Weapons = {
    init: init,
    update: update,
    fire: fire,
    reload: function () {
      var stats = getStats(DD.State.weapon);
      if (DD.State.ammo < stats.mag) {
        startReload(DD.State.weapon);
      }
    },
    switchTo: switchTo,
    getStats: getStats,
    addAmmo: addAmmo,
    hitScan: hitScan,
    loadSpecial: loadSpecial,
    cycle: function (dir) {
      var inv = DD.State.inv;
      if (!inv || !inv.guns || inv.guns.length === 0) return;
      var len = inv.guns.length;
      var curIdx = inv.guns.indexOf(DD.State.weapon);
      if (curIdx === -1) curIdx = 0;
      var nextIdx = curIdx + dir;
      if (nextIdx < 0) nextIdx = len - 1;
      if (nextIdx >= len) nextIdx = 0;
      switchTo(inv.guns[nextIdx]);
    },
    switchToIndex: function (i) {
      var inv = DD.State.inv;
      if (!inv || !inv.guns) return;
      if (i < 1 || i > inv.guns.length) return;
      switchTo(inv.guns[i - 1]);
    }
  };

})();
