/* 좀비 하우스 — 🏙️ 옥상(DD.Roof)
 * 3층 구석 사다리 + 지붕 뚜껑으로 옥상(층 번호 3)에 올라간다. 옥상은 집 바닥 크기 평지 + 가장자리 난간(R 칸, 얇은 판 충돌).
 * 집 관리 › 🏙️ 옥상 탭: 뚜껑 공사 · 터렛 받침(옥상 설치대 m_rooftop) · 기관총 진지(E 로 잡고 쏨, 과열) · 물탱크 텃밭 · 조명탄.
 * 옥상 보급 상자(낮·밤 가끔, 조명탄으로 부르기) · 벽 타는 좀비(6일차~, 옥상이 열렸을 때) · 헬기 회수반이 옥상에 내리기.
 * 옥상에선 미니맵이 넓게(정찰) 보이고 저격총 피해 +25%·배율 +30%.
 * 상태: DD.State.roof(저장 progress.chapters.roof, 없으면 null = 아무것도 안 지음). 그림은 js/r3d/roof3d.js.
 */
(function () {
  'use strict';
  var DD = window.DD = window.DD || {};
  function S() { return DD.State; }
  function emit(n, p) { if (DD.Bus) DD.Bus.emit(n, p); }
  function toast(t, ms) { emit('toast', { text: t, duration: ms || 2200 }); }
  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  var ROOF = 3;

  // ---------------------------------------------------------------- 값(가격·해금)
  var P = {
    hatch: { price: 250, day: 1 },
    pads: [{ price: 700, day: 3, n: 2 }, { price: 1600, day: 6, n: 4 }],
    nest: [{ price: 1500, day: 4, dmg: 14, heat: 0.05 }, { price: 3200, day: 8, dmg: 23, heat: 0.038 }],
    tank: { price: 900, day: 3 },
    flare: { price: 220, day: 3, max: 3 },
    nestRof: 10, nestRange: 48, plungeCone: 0.06, heliMul: 2.2, cool: 0.4, overRelease: 0.3,
    sniperMul: 1.25, sniperZoom: 1.3,
    climbDay: 6
  };

  function fresh() { return { open: 0, pads: 0, nest: 0, tank: 0, flares: 0, pos: {} }; }
  function sanitize(p) {
    var r = fresh();
    if (p && typeof p === 'object') {
      r.open = p.open ? 1 : 0;
      r.pads = clamp(p.pads | 0, 0, P.pads.length);
      r.nest = clamp(p.nest | 0, 0, P.nest.length);
      r.tank = p.tank ? 1 : 0;
      r.flares = clamp(p.flares | 0, 0, P.flare.max);
      // 받침 자리(DD.Place 로 옮긴 곳, 단계마다): pos['단계'] = { rp0: [x, y], … }
      if (p.pos && typeof p.pos === 'object') for (var sk in p.pos) {
        var o = p.pos[sk]; if (!o || typeof o !== 'object') continue;
        r.pos[sk] = {};
        for (var id in o) if (/^rp\d$/.test(id) && Array.isArray(o[id]) && o[id].length === 2) r.pos[sk][id] = [o[id][0] | 0, o[id][1] | 0];
      }
      if (!r.open) { r.pads = 0; r.nest = 0; r.tank = 0; }
    }
    syncMounts(r);
    return r;
  }
  if (DD.Chapters && DD.Chapters.register) DD.Chapters.register('roof', { sanitize: sanitize });
  function st() { var s = S(); return s && s.roof && s.roof.open ? s.roof : null; }
  function stAny() { var s = S(); if (!s.roof) s.roof = fresh(); return s.roof; }
  var ver = 0;
  function bump() { ver++; }

  // ---------------------------------------------------------------- 자리(단계마다 집 바닥에서 계산)
  var lay = {};
  function stageOf(si) { var ss = DD.Maps && DD.Maps.stages; return ss ? ss[si] : null; }
  function layout(si) {
    if (lay[si]) return lay[si];
    var stg = stageOf(si);
    if (!stg || !stg.footprint || !stg.floors || !stg.floors[1]) return null;
    var f = stg.footprint, g3 = stg.floors[1];
    var c3 = function (x, y) { var r = g3[y]; return r ? r.charAt(x) : ' '; };
    var busy = {};
    (stg.mounts || []).forEach(function (m) { if ((m.fl | 0) === 2) busy[m.x + ',' + m.y] = 1; });
    (stg.stairs || []).forEach(function (q) { if (q.fl === 2 || q.to === 2) { busy[q.x + ',' + q.y] = 1; busy[q.land[0] + ',' + q.land[1]] = 1; } });
    var nearH = function (x, y) { var h = stg.heart || [0, 0]; return Math.abs(x - h[0]) <= 1 && Math.abs(y - h[1]) <= 1; };
    var ok = function (x, y) { return c3(x, y) === 'i' && !busy[x + ',' + y] && !nearH(x, y) && c3(x, y - 1) !== 'V' && c3(x, y + 1) !== 'V'; };
    var cands = [[f[0] + 1, f[3] - 1, 1], [f[2] - 1, f[3] - 1, -1], [f[0] + 1, f[1] + 1, 1], [f[2] - 1, f[1] + 1, -1]];
    var hatch = null;
    for (var i = 0; i < cands.length && !hatch; i++) {
      var q = cands[i];
      if (ok(q[0], q[1]) && ok(q[0] + q[2], q[1])) hatch = { x: q[0], y: q[1], lx: q[0] + q[2], ly: q[1] };
    }
    if (!hatch) return (lay[si] = null);
    var taken = {}; taken[hatch.x + ',' + hatch.y] = 1; taken[hatch.lx + ',' + hatch.ly] = 1;
    var mid = Math.floor((f[0] + f[2]) / 2);
    var nest = { x: mid, y: f[3] - 1 };
    if (taken[nest.x + ',' + nest.y] || taken[(nest.x + 1) + ',' + nest.y]) nest = { x: mid, y: f[1] + 1 };
    taken[nest.x + ',' + nest.y] = 1;
    var tk = [[f[0] + 1, f[1] + 1], [f[2] - 1, f[1] + 1], [f[2] - 1, f[3] - 1]].filter(function (p) { return !taken[p[0] + ',' + p[1]]; })[0];
    var tank = { x: tk[0], y: tk[1] };
    taken[tank.x + ',' + tank.y] = 1;
    var pads = [];
    [[f[0] + 2, f[3] - 2], [f[2] - 2, f[3] - 2], [f[0] + 2, f[1] + 2], [f[2] - 2, f[1] + 2]].forEach(function (p) {
      var x = p[0], y = p[1];
      if (taken[x + ',' + y]) x += x < mid ? 1 : -1;
      if (!taken[x + ',' + y]) { taken[x + ',' + y] = 1; pads.push({ x: x, y: y }); }
    });
    var rows = [];
    for (var y = 0; y < 32; y++) {
      var row = '';
      for (var x = 0; x < 32; x++) {
        var inF = x >= f[0] && x <= f[2] && y >= f[1] && y <= f[3];
        if (!inF) { row += ' '; continue; }
        var edge = x === f[0] || x === f[2] || y === f[1] || y === f[3];
        row += edge ? 'R' : (x === hatch.x && y === hatch.y) ? 'U' : (x === tank.x && y === tank.y) ? 'K' : 'i';
      }
      rows.push(row);
    }
    return (lay[si] = { fp: f.slice(0), hatch: hatch, nest: nest, tank: tank, pads: pads, rows: rows });
  }
  function curLay() { return layout(S().expansion || 0); }

  // map.js load() 가 부른다: 옥상이 열렸으면 옥상 격자 + 사다리(경사로 없는 계단 2개)
  function mapFor(si) {
    if (!st()) return null;
    var L = layout(si);
    if (!L) return null;
    var h = L.hatch, rows = L.rows;
    // 3부 옥상 발사대(js/act3.js launcherSpot: 레일 → 오른쪽 VLS → 왼쪽 ICBM 기립대): 그 칸은 물건(K) — 걸어 들어가 카메라가 발사관 속에 들어가던 것
    var A3 = DD.Act3, a3 = A3 && A3.state ? A3.state() : null, sp = a3 && a3.rail && A3.launcherSpot ? A3.launcherSpot() : null, lk = '';
    if (sp && (S().expansion || 0) === si) {
      rows = rows.slice(0);
      var put = function (x, y) { var r = rows[y]; if (r && r.charAt(x) === 'i') { rows[y] = r.substring(0, x) + 'K' + r.substring(x + 1); lk += x + ',' + y + ';'; } };
      put(sp.x, sp.y); if (a3.rail >= 2) put(sp.x + 1, sp.y); if (a3.rail >= 3) put(sp.x - 1, sp.y);
    }
    return {
      sig: lk,
      grid: rows,
      ladder: [h.x, h.y],
      stairs: [{ fl: 2, x: h.x, y: h.y, to: ROOF, land: [h.lx, h.ly], ladder: true }, { fl: ROOF, x: h.x, y: h.y, to: 2, land: [h.lx, h.ly], ladder: true }]
    };
  }
  // 옥상 터렛 받침(설치대 type m_rooftop, fl 3): 단계 자료 설치대 목록에 넣고 빼기(상점·집 관리·저장이 단계 자료를 읽음)
  function syncMounts(r) {
    r = r || S().roof;
    var stages = DD.Maps && DD.Maps.stages; if (!stages) return;
    var n = r && r.open && r.pads ? P.pads[r.pads - 1].n : 0;
    for (var i = 0; i < stages.length; i++) {
      var ms = stages[i].mounts || (stages[i].mounts = []);
      for (var j = ms.length - 1; j >= 0; j--) if (/^rp\d$/.test(ms[j].id)) ms.splice(j, 1);
      var L = n ? layout(i) : null;
      if (!L) continue;
      var pp = (r.pos && r.pos[i]) || {};
      for (var k = 0; k < Math.min(n, L.pads.length); k++) {
        var q = pp['rp' + k] || [L.pads[k].x, L.pads[k].y];
        ms.push({ id: 'rp' + k, type: 'm_rooftop', x: q[0], y: q[1], fl: ROOF, side: null });
      }
    }
  }
  function reloadMap() {
    var s = S(), keep = { px: s.px, py: s.py, dir: s.dir, floor: s.floor, pz: s.pz };
    syncMounts();
    if (DD.Map && DD.Map.load) DD.Map.load(s.expansion || 0);
    if (DD.Map && !DD.Map.isSolid(keep.px, keep.py, 'player', keep.floor | 0) && ((keep.floor | 0) <= 2 || st())) {
      s.px = keep.px; s.py = keep.py; s.dir = keep.dir; s.floor = keep.floor; s.pz = keep.pz;
    }
    bump();
  }

  // ---------------------------------------------------------------- 공사(집 관리 › 옥상 탭)
  function pay(c) { if (DD.Economy && DD.Economy.spend) DD.Economy.spend(c); else S().coins -= c; }
  function canPay(c) { return (S().coins || 0) >= c; }
  function saveSoon() { try { if (DD.Save && DD.Save.save) DD.Save.save(); } catch (e) { } }
  function dayOk(d) { return (S().day || 1) >= d; }
  function act(what) {
    var s = S(), r = stAny();
    var night = s.phase === 'night';
    var res = function (ok, msg) { return ok ? { ok: true, msg: msg } : { ok: false, reason: msg }; };
    if (what === 'flare_use') return fireFlare();
    if (night && what !== 'flare') return res(false, '밤에는 공사할 수 없어요');
    if (what === 'hatch') {
      if (r.open) return res(false, '이미 열렸어요');
      if (!canPay(P.hatch.price)) return res(false, '코인이 부족해요');
      if (!curLay()) return res(false, '이 집에는 뚜껑 자리가 없어요');
      pay(P.hatch.price); r.open = 1; reloadMap(); saveSoon();
      return res(true, '🪜 옥상 뚜껑 공사 완료 — 3층 구석 사다리로 올라가요');
    }
    if (!r.open) return res(false, '먼저 옥상 뚜껑을 뚫으세요');
    if (what === 'pads') {
      var pd = P.pads[r.pads]; if (!pd) return res(false, '다 지었어요');
      if (!dayOk(pd.day)) return res(false, pd.day + '일차에 열려요');
      if (!canPay(pd.price)) return res(false, '코인이 부족해요');
      pay(pd.price); r.pads++; reloadMap(); saveSoon();
      return res(true, '🧱 옥상 터렛 받침 ' + pd.n + '곳 — 상점·터렛 배치에서 터렛을 올리세요');
    }
    if (what === 'nest') {
      var nd = P.nest[r.nest]; if (!nd) return res(false, '다 지었어요');
      if (!dayOk(nd.day)) return res(false, nd.day + '일차에 열려요');
      if (!canPay(nd.price)) return res(false, '코인이 부족해요');
      pay(nd.price); r.nest++; bump(); saveSoon();
      return res(true, r.nest === 1 ? '🔫 기관총 진지 완성 — 옥상에서 E(🔧)로 잡아요' : '🔫 기관총 개량 완료(피해↑ 과열↓)');
    }
    if (what === 'tank') {
      if (r.tank) return res(false, '이미 있어요');
      if (!dayOk(P.tank.day)) return res(false, P.tank.day + '일차에 열려요');
      if (!canPay(P.tank.price)) return res(false, '코인이 부족해요');
      pay(P.tank.price); r.tank = 1; bump(); saveSoon();
      return res(true, '🪴 물탱크 텃밭 완성 — 아침마다 수확');
    }
    if (what === 'flare') {
      if (r.flares >= P.flare.max) return res(false, '가득 찼어요');
      if (!dayOk(P.flare.day)) return res(false, P.flare.day + '일차에 열려요');
      if (!canPay(P.flare.price)) return res(false, '코인이 부족해요');
      pay(P.flare.price); r.flares++; bump(); saveSoon();
      return res(true, '🎆 조명탄 +1 (옥상에서 🎆 버튼·G 키)');
    }
    return res(false, '할 수 없어요');
  }

  // ---------------------------------------------------------------- 옥상에 있는가 · 정찰·저격 보너스
  function onRoof() { return !!st() && (S().floor | 0) === ROOF; }
  function sniperMul() { return onRoof() ? P.sniperMul : 1; }
  function zoomMul() { return onRoof() ? P.sniperZoom : 1; }

  // ---------------------------------------------------------------- 기관총 진지
  var man = null;          // { heat, over, cd, t } 잡고 있을 때
  var heat = 0, over = false;
  function nestPivot() { var L = curLay(); return L ? { x: L.nest.x + 0.5, y: L.nest.y + 0.5 } : null; }
  function manning() { return !!man; }
  function startMan() {
    var r = st(); if (!r || !r.nest || !onRoof()) return false;
    man = { cd: 0, t: 0 };
    if (DD.Input && DD.Input.clearZoom) DD.Input.clearZoom();
    toast('🔫 기관총을 잡았어요 — 사격 버튼으로 쏘고, 빨간 막대가 차면 식혀요 (E·⬇ 내리기)', 2600);
    if (DD.Audio && DD.Audio.play) DD.Audio.play('ui');
    emit('roof:man', { on: true });
    return true;
  }
  function stopMan() {
    if (!man) return;
    man = null;
    var p = nestPivot(), s = S();
    if (p) {
      // 진지 뒤(집 안쪽) 한 칸으로 내려섬
      var L = curLay(), iy = L.nest.y === L.fp[3] - 1 ? -1 : 1;
      s.px = p.x; s.py = p.y + iy;
    }
    emit('roof:man', { on: false });
  }
  // player.js 가 이동 뒤에 부른다: 잡고 있으면 진지 축 뒤 0.55칸에 고정(바라보는 쪽으로 총이 돈다)
  function hold() {
    if (!man) return;
    var s = S();
    if (!onRoof() || s.hp <= 0 || (s.state !== 'day' && s.state !== 'night')) { stopMan(); return; }
    var p = nestPivot(); if (!p) { stopMan(); return; }
    s.px = p.x - Math.cos(s.dir) * 0.55;
    s.py = p.y - Math.sin(s.dir) * 0.55;
  }
  function nestFire(dt) {
    var r = st(), s = S();
    if (!man || !r) { heat = Math.max(0, heat - P.cool * dt); if (heat < P.overRelease) over = false; return; }
    man.cd -= dt;
    var firing = DD.Input && DD.Input.isFiring && DD.Input.isFiring();
    if (over || !firing) {
      heat = Math.max(0, heat - P.cool * dt * (firing ? 0.6 : 1));
      if (over && heat < P.overRelease) { over = false; toast('🔫 다 식었어요', 1000); }
      return;
    }
    if (man.cd > 0) return;
    man.cd = 1 / P.nestRof;
    var nd = P.nest[r.nest - 1];
    heat += nd.heat;
    if (heat >= 1) { heat = 1; over = true; toast('🔥 과열! 잠깐 식혀요', 1200); if (DD.Audio && DD.Audio.play) DD.Audio.play('empty'); }
    var a = s.dir + (Math.random() - 0.5) * 0.035;
    var hits = DD.Weapons && DD.Weapons.traceShot ? DD.Weapons.traceShot(a, P.nestRange) : [];
    if (!hits.length) hits = plunge(a);   // 높은 받침대: 옆(좌우)만 맞으면 아래 마당·거리 좀비로 내리꽂힘
    var cfgD = DD.Cfg ? DD.Cfg.get('playerDamage') : 1;
    var len = P.nestRange * 0.6;
    for (var i = 0; i < Math.min(2, hits.length); i++) {
      var h = hits[i], z = DD.Zombies && DD.Zombies.findById ? DD.Zombies.findById(h.id) : null;
      var dmg = nd.dmg * cfgD * (i ? 0.6 : 1) * (h.head ? 1.5 : 1) * (z && (z.type === 'z_heli' || z.fly) ? P.heliMul : 1);
      if (i === 0) len = h.d;
      if (DD.Zombies && DD.Zombies.damage) DD.Zombies.damage(h.id, dmg, 'player');
      emit('weapon:hit', { zid: h.id, dmg: dmg, kill: !!(z && (z.hp <= 0 || z.state === 'dying')), x: z ? z.x : 0, y: z ? z.y : 0, gid: 'roof_mg', head: !!h.head });
    }
    var dz = null;
    if (hits.length && hits[0].k != null) { var hz = DD.Zombies && DD.Zombies.findById ? DD.Zombies.findById(hits[0].id) : null; if (hz) dz = { x: hz.x, y: hz.y, fl: hz.fl | 0 }; }
    emit('roof:mgfire', { a: a, len: len, to: dz });
    if (DD.Audio && DD.Audio.play) DD.Audio.play('shoot', 'g_assault');
  }

  // 높이 올린 기관총의 내리꽂는 사격: 바라보는 쪽 좁은 부채꼴(±plungeCone) 안 바닥 좀비 중
  // 내려다보는 각도가 가리키는 거리에 가장 가까운 놈(안 내려다보면 가장 가까운 놈) + 그 뒤 한 놈 관통
  function plunge(a) {
    var s = S(), zs = s.zombies || [], Mp = DD.Map, vfl = s.floor | 0, out = [];
    var cs = Math.cos(a), sn = Math.sin(a);
    var R = DD.Render, VS = R && R.floorH ? R.floorH() : 1;
    var hgt = ((typeof s.pz === 'number' && isFinite(s.pz)) ? s.pz : vfl) + 0.52 + 0.75;   // 눈 + 받침대 높이(층 단위, 카메라 +1.12 ÷ 1.5)
    var tp = Math.tan(Math.max(-1.2, Math.min(0, +s.pitch || 0)));
    var want = tp < -0.04 ? hgt * VS / -tp : 0;
    for (var i = 0; i < zs.length; i++) {
      var z = zs[i];
      if (!z || z.state === 'dying' || z.state === 'spawn' || z.hp <= 0) continue;
      if ((z.fl | 0) >= 3 && !z.fly) continue;
      if (Mp && Mp.zVisible && !Mp.zVisible(vfl, z)) continue;
      var dx = z.x - s.px, dy = z.y - s.py, depth = dx * cs + dy * sn;
      if (depth < 1.2 || depth > P.nestRange) continue;
      var lat = Math.abs(-dx * sn + dy * cs);
      if (lat > Math.max(0.6, depth * P.plungeCone)) continue;
      out.push({ id: z.id, d: depth, head: false, k: want ? Math.abs(depth - want) : depth });
    }
    out.sort(function (p, q) { return p.k - q.k; });
    if (out.length > 1) { var f = out[0]; out = [f].concat(out.slice(1).filter(function (h) { return h.d > f.d; }).sort(function (p, q) { return p.d - q.d; })); }
    return out;
  }

  // ---------------------------------------------------------------- 보급 상자 · 조명탄
  var crates = [];       // { x, y, alt(층 단위, 3 에 닿으면 착지), kind: 'day'|'night'|'flare', vt }
  var dropPlan = null;   // { at: 남은 초, kind }
  var flareUsed = '';    // 이번 낮·밤에 쏜 조명탄(한 번만)
  var flareShots = [];   // 그림용 { x, y, t }
  function roofSpot() {
    var L = curLay(); if (!L) return null;
    var f = L.fp, taken = {};
    taken[L.hatch.x + ',' + L.hatch.y] = 1; taken[L.nest.x + ',' + L.nest.y] = 1; taken[L.tank.x + ',' + L.tank.y] = 1;
    L.pads.forEach(function (p) { taken[p.x + ',' + p.y] = 1; });
    for (var k = 0; k < 20; k++) {
      var x = f[0] + 1 + Math.floor(Math.random() * (f[2] - f[0] - 1)), y = f[1] + 1 + Math.floor(Math.random() * (f[3] - f[1] - 1));
      if (!taken[x + ',' + y]) return { x: x + 0.5, y: y + 0.5 };
    }
    return { x: L.hatch.lx + 0.5, y: L.hatch.ly + 0.5 };
  }
  function dropCrate(kind) {
    var p = roofSpot(); if (!p) return null;
    var c = { x: p.x, y: p.y, alt: kind === 'flare' ? 7.5 : 6.5, kind: kind, id: Math.random() };
    crates.push(c);
    toast(kind === 'flare' ? '🪂 보급기가 옥상에 상자를 떨어뜨렸어요!' : '🪂 옥상에 보급 상자가 떨어지고 있어요 — 올라가서 주우세요', 2600);
    emit('roof:crate', { x: c.x, y: c.y });
    bump();
    return c;
  }
  function grab(c) {
    var s = S(), d = s.day || 1, msg = [];
    var coins = c.kind === 'flare' ? 150 + 20 * d : 60 + 12 * d;
    if (DD.Economy && DD.Economy.add) DD.Economy.add(coins); else s.coins += coins;
    msg.push('🪙 +' + coins);
    var g = DD.Data.guns && DD.Data.guns[s.weapon], aid = g && g.ammo;
    var ad = aid && DD.Data.ammo && DD.Data.ammo[aid];
    if (ad && aid !== 'a_pistol' && DD.Weapons && DD.Weapons.addAmmo) {
      var n = (ad.packSize || 10) * (c.kind === 'flare' ? 3 : 1);
      DD.Weapons.addAmmo(aid, n); msg.push('🔫 ' + ad.name + ' +' + n);
    }
    var a2 = s.act2;
    if (a2 && typeof a2.samples === 'number' && Math.random() < (c.kind === 'flare' ? 0.8 : 0.35)) { a2.samples += 1; msg.push('🧪 +1'); }
    toast('📦 보급 상자: ' + msg.join(' · '), 2600);
    if (DD.Audio && DD.Audio.play) DD.Audio.play('purchase');
    emit('roof:grab', { x: c.x, y: c.y });
  }
  function fireFlare() {
    var r = st(), s = S();
    if (!r) return { ok: false, reason: '옥상이 아직 없어요' };
    if (!onRoof()) return { ok: false, reason: '옥상에 올라가서 쏘세요' };
    if (r.flares <= 0) return { ok: false, reason: '조명탄이 없어요 — 집 관리 › 옥상에서 사요' };
    var key = s.day + s.phase;
    if (flareUsed === key) return { ok: false, reason: '보급기는 ' + (s.phase === 'night' ? '이번 밤' : '오늘 낮') + '에 이미 불렀어요' };
    flareUsed = key; r.flares--;
    flareShots.push({ x: s.px, y: s.py, t: 0 });
    dropPlan = { at: 6, kind: 'flare' };
    toast('🎆 조명탄 발사! 보급기가 6초 뒤에 와요', 2200);
    if (DD.Audio && DD.Audio.play) DD.Audio.play('shoot', 'g_rocket');
    bump(); saveSoon();
    return { ok: true, msg: '조명탄 발사' };
  }
  function updateCrates(dt) {
    var s = S();
    if (dropPlan) { dropPlan.at -= dt; if (dropPlan.at <= 0) { var k = dropPlan.kind; dropPlan = null; if (st()) dropCrate(k); } }
    for (var i = crates.length - 1; i >= 0; i--) {
      var c = crates[i];
      if (c.alt > ROOF) { c.alt = Math.max(ROOF, c.alt - dt * (c.alt > 3.6 ? 0.6 : 0.4)); continue; }
      if (onRoof() && Math.hypot(s.px - c.x, s.py - c.y) < 0.9) { crates.splice(i, 1); grab(c); bump(); }
    }
    for (var j = flareShots.length - 1; j >= 0; j--) { flareShots[j].t += dt; if (flareShots[j].t > 5) flareShots.splice(j, 1); }
  }

  // ---------------------------------------------------------------- 벽 타는 좀비(z.roofer) · 헬기 회수반 옥상 착지
  var climbPlan = [];    // 이번 밤 남은 등반 좀비 출현 시각(밤 지난 초)
  var nightT = 0, climbToast = false;
  function rect() { var L = curLay(); if (!L) return null; var f = L.fp; return [f[0] + 0.5, f[1] + 0.5, f[2] + 0.5, f[3] + 0.5]; }
  function onNightStart() {
    nightT = 0; climbPlan = []; climbToast = false; heat = 0; over = false;
    var r = st(), d = S().day || 1;
    if (r && d >= P.climbDay) {
      var n = Math.min(6, 1 + Math.floor((d - P.climbDay) / 2));
      for (var i = 0; i < n; i++) climbPlan.push(15 + i * 22 + Math.random() * 10);
    }
    if (r && Math.random() < 0.5) dropPlan = { at: 40 + Math.random() * 50, kind: 'night' };
  }
  function onDayStart() {
    stopMan();
    var r = st(), s = S();
    crates = crates.filter(function (c) { return c.alt <= ROOF; });   // 못 주운 상자는 그대로
    if (r && Math.random() < 0.6) dropPlan = { at: 8 + Math.random() * 25, kind: 'day' };
    if (r && r.tank) {
      var c = 50 + 5 * (s.day || 1);
      if (DD.Economy && DD.Economy.add) DD.Economy.add(c);
      var heal = 0;
      if (s.heartHp < s.heartMaxHp) { heal = Math.round(s.heartMaxHp * 0.03); s.heartHp = Math.min(s.heartMaxHp, s.heartHp + heal); }
      setTimeout(function () { toast('🪴 옥상 텃밭 수확 🪙 +' + c + (heal ? ' · 💧 물탱크로 금고 +' + heal : ''), 2600); }, 2500);
    }
  }
  function spawnClimber() {
    if (!DD.Zombies || !DD.Zombies.spawn) return;
    var d = S().day || 1, type = d >= 12 && Math.random() < 0.3 ? 'z_tank' : 'z_runner';
    var z = DD.Zombies.spawn(type, {});
    if (!z) return;
    z.roofer = { ph: 'walk', t: 0 };
    z.name = '🧗 벽타기';
  }
  // zombies.js updateZombie 맨 앞에서 부름. true = 여기서 처리함(길찾기 안 함)
  function step(z, dt) {
    var R = z.roofer; if (!R) return false;
    if (!st()) { z.roofer = null; if (z.fl === ROOF) z.fl = 2; return false; }
    var rc = rect(); if (!rc) { z.roofer = null; return false; }
    if (z.freezeT > 0) { z.freezeT -= dt; z.frame = 0; return true; }
    if (z.slowT > 0) { z.slowT -= dt; if (z.slowT <= 0) z.slowMul = 1; }
    var sp = z.speed * (z.slowMul || 1);
    if (R.ph === 'walk') {
      // 땅에서는 보통 좀비처럼 걷다가 집 벽에 닿으면(발코니 밑이 아닌 곳) 기어오른다
      if ((z.fl | 0) !== 0) { z.roofer = null; return false; }
      var qx = clamp(z.x, rc[0], rc[2]), qy = clamp(z.y, rc[1], rc[3]), dd = Math.hypot(z.x - qx, z.y - qy);
      var outside = z.x < rc[0] || z.x > rc[2] || z.y < rc[1] || z.y > rc[3];
      if (outside && dd < 0.75) {
        var c1 = DD.Map.cell(Math.floor(z.x), Math.floor(z.y), 1);
        if (c1 !== 'B' && c1 !== 'G') {
          var nx = (z.x - qx) / (dd || 1), ny = (z.y - qy) / (dd || 1);
          R.ph = 'climb'; R.wx = qx + nx * 0.28; R.wy = qy + ny * 0.28; R.nx = nx; R.ny = ny;
          z.x = R.wx; z.y = R.wy; z.climbZ = 0; z.state = 'climb'; z._inH = true;
          z.dir = Math.atan2(-ny, -nx);
          emit('zombie:climbstart', { id: z.id, fl: 0, to: ROOF, x: z.x, y: z.y, type: z.type });
          return true;
        }
      }
      return false;
    }
    z.lastX = z.x; z.lastY = z.y;
    if (R.ph === 'climb') {
      z.state = 'climb'; z.frame = (z.frame + dt * 6) % 4; z.x = R.wx; z.y = R.wy;
      z.climbZ += dt * 0.55 * Math.max(0.5, sp / 1.4);
      if (z.climbZ >= ROOF + 0.05) {
        z.climbZ = 0; z.fl = ROOF; R.ph = 'roof';
        z.x = clamp(R.wx - R.nx * 0.75, rc[0] + 0.45, rc[2] - 0.45); z.y = clamp(R.wy - R.ny * 0.75, rc[1] + 0.45, rc[3] - 0.45);
        z.state = 'walk';
        emit('zombie:climb', { id: z.id, fl: ROOF, x: z.x, y: z.y, type: z.type });
        if (!climbToast) { climbToast = true; toast('🧗 좀비가 벽을 타고 옥상에 올라왔어요! 뚜껑으로 3층에 들어가요', 2600); }
      }
      return true;
    }
    if (R.ph === 'roof') {
      var s = S(), L = curLay();
      if ((z.fl | 0) !== ROOF) { z.roofer = null; return false; }
      if (z.attackCd > 0) z.attackCd -= dt;
      var onR = onRoof() && s.hp > 0;
      var tx, ty;
      if (onR) { tx = s.px; ty = s.py; } else { tx = L.hatch.x + 0.5; ty = L.hatch.y + 0.5; }
      var dx = tx - z.x, dy = ty - z.y, d = Math.hypot(dx, dy);
      z.dir = Math.atan2(dy, dx);
      if (onR && d < 0.75) {
        z.state = 'attack';
        if (z.attackCd <= 0) { z.attackCd = z.atkRate || 1; z.frame = 3; if (DD.Player && DD.Player.takeDamage) DD.Player.takeDamage(z.dmgPlayer, { kind: 'zombie', type: z.type, x: z.x, y: z.y, id: z.id }); }
        return true;
      }
      if (!onR && d < 0.6) {
        // 뚜껑으로 3층에 내려감 → 보통 좀비(3층 흐름장 → 금고)
        z.fl = 2; z.x = L.hatch.lx + 0.5; z.y = L.hatch.ly + 0.5; z.roofer = null; z.state = 'walk'; z.climbZ = 0;
        emit('zombie:climb', { id: z.id, fl: 2, x: z.x, y: z.y, type: z.type });
        return true;
      }
      var mv = Math.min(d, sp * dt);
      var nx2 = z.x + dx / (d || 1) * mv, ny2 = z.y + dy / (d || 1) * mv;
      // 물탱크(K)·터렛이 선 칸만 막음(난간 R 칸은 아래 clamp 가 맡음), 막히면 옆으로 미끄러짐
      var blk = function (x, y) { var c = DD.Map.cell(Math.floor(x), Math.floor(y), ROOF); return c === 'K' || (c === 'i' && DD.Map.isSolid(x, y, 'zombie', ROOF)); };
      if (blk(nx2, ny2)) {
        if (!blk(nx2, z.y)) ny2 = z.y; else if (!blk(z.x, ny2)) nx2 = z.x; else { nx2 = z.x; ny2 = z.y; }
      }
      z.x = clamp(nx2, rc[0] + 0.3, rc[2] - 0.3); z.y = clamp(ny2, rc[1] + 0.3, rc[3] - 0.3);
      z.state = 'walk'; z.frame = (z.frame + dt * sp * 4) % 4;
      return true;
    }
    return false;
  }
  // act2.js 헬기: 회수반을 옥상에 내릴 수 있으면 내린 수(아니면 0 → 마당에)
  function rappel(h) {
    if (!st() || Math.random() > 0.45) return 0;
    var rc = rect(); if (!rc) return 0;
    var n = 0;
    for (var i = 0; i < 2; i++) {
      var x = clamp(h.x, rc[0] + 0.8, rc[2] - 0.8) + (i ? 0.35 : -0.35), y = clamp(h.y, rc[1] + 0.8, rc[3] - 0.8);
      if (DD.Map.cell(Math.floor(x), Math.floor(y), ROOF) !== 'i') { x = curLay().hatch.lx + 0.5; y = curLay().hatch.ly + 0.5; }
      var q = DD.Zombies.spawnAt('z_hazmat', x, y, { fl: ROOF, instant: true });
      if (q) { q.roofer = { ph: 'roof' }; n++; }
    }
    if (n) toast('🪢 헬기 회수반이 옥상에 줄을 타고 내렸어요!', 2200);
    return n;
  }

  // ---------------------------------------------------------------- 매 스텝(main.js 루프 → Bus 'tick' 없음: DayNight 대신 직접 부름)
  function update(dt) {
    var s = S();
    if (s.state !== 'day' && s.state !== 'night') { if (man) stopMan(); return; }
    if (man && !onRoof()) stopMan();
    nestFire(dt);
    updateCrates(dt);
    if (s.phase === 'night' && st()) {
      nightT += dt;
      while (climbPlan.length && climbPlan[0] <= nightT) { climbPlan.shift(); spawnClimber(); }
    }
    hud();
  }

  // ---------------------------------------------------------------- E 상호작용(player.js findInteractTarget)
  function interactTarget(px, py) {
    if (!onRoof()) return null;
    var r = st(), L = curLay(); if (!L) return null;
    if (man) return { kind: 'roof', what: 'unman', d: 0 };
    if (r.nest) { var d = Math.hypot(px - L.nest.x - 0.5, py - L.nest.y - 0.5); if (d < 1.4) return { kind: 'roof', what: 'man', d: d - 0.3 }; }
    return null;
  }
  function interact(t) {
    if (!t) return;
    if (t.what === 'unman') stopMan();
    else if (t.what === 'man') startMan();
  }

  // ---------------------------------------------------------------- HUD(과열 막대·버튼)
  var el = null, hk = '';
  function mkEl() {
    if (el || !document.body) return;
    var css = document.createElement('style');
    css.textContent =
      '#roof-hud{position:absolute;left:50%;bottom:calc(120px + env(safe-area-inset-bottom,0px));transform:translateX(-50%);z-index:5;pointer-events:none;display:none;' +
      'background:rgba(0,0,0,.55);color:#fff;font:800 12px/1.2 sans-serif;padding:5px 10px;border-radius:10px;text-align:center;max-width:min(320px,70vw);}' +
      '#roof-hud.on{display:block;}#roof-hud .hb{height:7px;width:170px;max-width:60vw;margin:4px auto 0;background:#333;border-radius:4px;overflow:hidden;}' +
      '#roof-hud .hb i{display:block;height:100%;background:linear-gradient(90deg,#ffd23f,#ff4d2e);}#roof-hud.over .hb i{background:#ff2a2a;}' +
      '.roof-btn{position:absolute;pointer-events:auto;width:56px;height:56px;border-radius:50%;padding:0;display:none;align-items:center;justify-content:center;flex-direction:column;' +
      'font:900 12px/1.1 sans-serif;border:3px solid rgba(0,0,0,.7);box-shadow:0 3px 0 rgba(0,0,0,.6);touch-action:none;z-index:6;}' +
      '.roof-btn.show{display:flex;}#roof-flare{right:calc(204px + env(safe-area-inset-right,0px));bottom:calc(92px + env(safe-area-inset-bottom,0px));background:#ff7a3d;color:#2a0b00;}' +
      '#roof-man{right:calc(204px + env(safe-area-inset-right,0px));bottom:calc(156px + env(safe-area-inset-bottom,0px));background:#ffd23f;color:#3a2a00;}' +
      'body:not(.touch) .roof-btn small{display:none;}';
    document.head.appendChild(css);
    el = document.createElement('div'); el.id = 'roof-hud';
    document.body.appendChild(el);
    var host = document.getElementById('mobile-controls') || document.body;
    var mkB = function (id, html, fn) {
      var b = document.createElement('button'); b.id = id; b.className = 'roof-btn'; b.innerHTML = html;
      var go = function (e) { e.preventDefault(); e.stopPropagation(); fn(); };
      b.addEventListener('touchstart', go, { passive: false });
      b.addEventListener('mousedown', go);
      host.appendChild(b);
      return b;
    };
    mkB('roof-flare', '🎆<small>조명탄</small>', function () { var r = fireFlare(); if (!r.ok) toast('⚠ ' + r.reason, 1600); });
    mkB('roof-man', '🔫<small>기관총</small>', function () { if (man) stopMan(); else startMan(); });
    document.addEventListener('keydown', function (e) {
      if (e.code !== 'KeyG' || e.repeat) return;
      var s = S(); if (s.state !== 'day' && s.state !== 'night') return;
      if (!onRoof()) return;
      var r = fireFlare(); if (!r.ok) toast('⚠ ' + r.reason, 1600);
    });
  }
  function hud() {
    mkEl(); if (!el) return;
    var r = st(), on = onRoof(), L = on ? curLay() : null;
    var nearNest = on && r.nest && L && !man && Math.hypot(S().px - L.nest.x - 0.5, S().py - L.nest.y - 0.5) < 1.4;
    var k = (man ? 'm' + Math.round(heat * 20) + (over ? 'o' : '') : nearNest ? 'n' : '') + '|' + (on && r.flares > 0 ? r.flares : 0) + '|' + (on ? 1 : 0);
    if (k === hk) return;
    hk = k;
    if (man) {
      el.className = 'on' + (over ? ' over' : '');
      el.innerHTML = (over ? '🔥 과열 — 식는 중' : '🔫 옥상 기관총 · 헬기에 강해요') + '<div class="hb"><i style="width:' + Math.round(heat * 100) + '%"></i></div>';
    } else if (nearNest) {
      el.className = 'on';
      el.innerHTML = '<b style="color:#ffd23f">E</b>·🔧 기관총 잡기';
    } else el.className = '';
    var fb = document.getElementById('roof-flare'), mb = document.getElementById('roof-man');
    if (fb) { fb.classList.toggle('show', on && r.flares > 0); fb.innerHTML = '🎆<small>조명탄 ' + (r ? r.flares : 0) + '</small>'; }
    if (mb) { mb.classList.toggle('show', !!(man || nearNest)); mb.innerHTML = man ? '⬇<small>내리기</small>' : '🔫<small>잡기</small>'; }
  }

  // ---------------------------------------------------------------- 집 관리 › 🏙️ 옥상 탭(ui.js renderHouse 가 부름)
  function renderTab(box, grid, h) {
    var s = S(), r = stAny(), coins = s.coins || 0, night = s.phase === 'night', fmt = h.fmt, mk = h.mk;
    var card = function (icon, name, desc, price, btn, cls) {
      var c = mk('div', 'card' + (cls ? ' ' + cls : ''));
      c.appendChild(mk('div', 'ic', icon)); c.firstChild.style.cssText = 'font-size:26px;display:flex;align-items:center;justify-content:center;';
      var tx = mk('div', 'tx'); tx.appendChild(mk('div', 'nm', name)); if (desc) tx.appendChild(mk('div', 'ds', desc)); if (price) tx.appendChild(mk('div', 'pr', price));
      c.appendChild(tx); var a = mk('div', 'act'); a.appendChild(btn); c.appendChild(a); return c;
    };
    var B = function (label, price, what, day) {
      var lock = day && !dayOk(day);
      var ok = !lock && !night && coins >= price;
      return h.actBtn(lock ? '🔒 ' + day + '일차' : label, ok ? 'green' : 'ghost', 'roof', what, null, !ok);
    };
    var done = function (t) { return h.actBtn(t || '완료', 'ghost', 'none', 'roof', null, true); };
    box.appendChild(mk('div', 'sec', '🏙️ 옥상 — 3층 구석 사다리로 올라가요. 옥상에선 미니맵이 넓게 보이고 저격총 피해 +25%' + (night ? ' · 🌙 밤에는 공사할 수 없어요' : '')));
    if (!r.open) {
      grid.appendChild(card('🪜', '옥상 뚜껑 + 사다리', '3층 구석에 사다리를 놓고 지붕을 뚫어요. 옥상(평지+난간)에 올라갈 수 있어요. ⚠ ' + P.climbDay + '일차부터 벽 타는 좀비가 옥상 뚜껑으로 들어와요', '🪙 ' + fmt(P.hatch.price), B('공사', P.hatch.price, 'hatch')));
      box.appendChild(grid);
      return;
    }
    grid.appendChild(card('🪜', '옥상 뚜껑 ✅', '3층 구석 사다리(E·⬆ 버튼). 옥상에 좀비가 없으면 뚜껑으로 3층에 들어와요 — 옥상을 지키세요', '', done()));
    var pd = P.pads[r.pads];
    grid.appendChild(card('🧱', '옥상 터렛 받침 ' + (pd ? pd.n + '곳' : '✅ ' + P.pads[P.pads.length - 1].n + '곳'), '사거리 +3 · 지붕 높이에서 마당·헬기·옥상 좀비를 쏴요. 터렛은 상점·🎯 터렛 배치에서', pd ? '🪙 ' + fmt(pd.price) : '', pd ? B(r.pads ? '늘리기' : '공사', pd.price, 'pads', pd.day) : done()));
    if (r.pads && DD.Place) padsNow().forEach(function (m, i) {
      var t = (S().turrets || []).filter(function (q) { return q.mountId === m.id; })[0];
      var td = t && DD.Data.turrets && DD.Data.turrets[t.tid];
      grid.appendChild(card('📍', '옥상 받침 ' + (i + 1), (td ? td.name + ' Lv' + t.level : '비어 있음') + ' · 옥상에 올라가 바라보는 칸으로 옮겨요(터렛도 같이)', '', h.actBtn('📍 옮기기', night ? 'ghost' : 'yellow', 'pick', 'roof', m.id, night)));
    });
    var nd = P.nest[r.nest];
    grid.appendChild(card('🔫', r.nest ? '기관총 진지 Lv' + r.nest + (nd ? '' : ' ✅') : '기관총 진지 + 서치라이트', '옥상 앞쪽. E(🔧)로 잡고 사격 — 피해 ' + (nd || P.nest[r.nest - 1]).dmg + ' × 초당 ' + P.nestRof + '발, 헬기 ×' + P.heliMul + ', 쏘면 달아올라요(과열)' + (r.nest && nd ? ' → 개량: 피해 ' + nd.dmg + ', 덜 달아오름' : ''),
      nd ? '🪙 ' + fmt(nd.price) : '', nd ? B(r.nest ? '개량' : '설치', nd.price, 'nest', nd.day) : done()));
    grid.appendChild(card('🪴', '물탱크 텃밭' + (r.tank ? ' ✅' : ''), '아침마다 수확 🪙 50+5×일차, 물탱크로 금고 3% 회복', r.tank ? '' : '🪙 ' + fmt(P.tank.price), r.tank ? done() : B('설치', P.tank.price, 'tank', P.tank.day)));
    var fl = dayOk(P.flare.day);
    grid.appendChild(card('🎆', '조명탄 (' + r.flares + '/' + P.flare.max + ')', '옥상에서 🎆 버튼·G 키로 쏘면 6초 뒤 보급기가 큰 상자(🪙 150+20×일차 + 탄약)를 떨어뜨려요. 낮·밤에 한 번씩', '🪙 ' + fmt(P.flare.price),
      h.actBtn(fl ? '사기' : '🔒 ' + P.flare.day + '일차', fl && coins >= P.flare.price && r.flares < P.flare.max ? 'green' : 'ghost', 'roof', 'flare', null, !(fl && coins >= P.flare.price && r.flares < P.flare.max))));
    box.appendChild(grid);
  }
  function uiKey() { var r = S().roof; return ver + ':' + (r ? [r.open, r.pads, r.nest, r.tank, r.flares, JSON.stringify(r.pos || {})].join('') : ''); }

  // ---------------------------------------------------------------- 시험(베타 도구)
  function debugAll() {
    var r = stAny(); r.open = 1; r.pads = P.pads.length; r.nest = P.nest.length; r.tank = 1; r.flares = P.flare.max;
    reloadMap(); saveSoon();
  }
  function debugClimber() { if (st()) spawnClimber(); }

  // ---------------------------------------------------------------- 받침 옮기기(공용 자유 배치 DD.Place, kind 'roof')
  function padsNow() { var ms = (stageOf(S().expansion || 0) || {}).mounts || []; return ms.filter(function (m) { return /^rp\d$/.test(m.id); }); }
  if (DD.Place && DD.Place.register) DD.Place.register('roof', {
    title: function (sess) { return '📍 옥상 터렛 받침 옮기기'; },
    flOf: function () { return ROOF; },
    canStart: function (o) { var r = st(); if (!r || !r.pads) return '옥상 터렛 받침이 없어요'; if (!o.id) return '옮길 받침을 고르세요'; return ''; },
    check: function (x, y, sess) {
      var L = curLay(); if (!L) return '옥상이 없어요';
      if (DD.Map.cell(x, y, ROOF) !== 'i') return '옥상 바닥이 아니에요';
      if ((x === L.hatch.lx && y === L.hatch.ly) || Math.abs(x - L.hatch.x) + Math.abs(y - L.hatch.y) <= 1) return '뚜껑 옆은 비워 둬요';
      if (x === L.nest.x && y === L.nest.y) return '기관총 진지 자리예요';
      var ps = padsNow();
      for (var i = 0; i < ps.length; i++) if (ps[i].id !== sess.id && ps[i].x === x && ps[i].y === y) return '다른 받침이 있어요';
      return '';
    },
    commit: function (sess) {
      var r = st(); if (!r) return { ok: false, reason: '옥상이 없어요' };
      var sk = String(S().expansion || 0);
      if (!r.pos[sk]) r.pos[sk] = {};
      r.pos[sk][sess.id] = [sess.x, sess.y];
      reloadMap(); saveSoon();
      return { ok: true, msg: '받침을 옮겼어요' };
    }
  });

  // 상점·집 관리·메뉴 화면에선 옥상 단추·막대를 숨김(update 는 낮·밤에만 돎)
  if (typeof setInterval !== 'undefined') setInterval(function () {
    var t = S() && S().state; if (t === 'day' || t === 'night' || !el) return;
    if (hk !== 'off') { hk = 'off'; el.className = ''; ['roof-flare', 'roof-man'].forEach(function (id) { var b = document.getElementById(id); if (b) b.classList.remove('show'); }); }
  }, 300);

  function init() {
    var B = DD.Bus; if (!B) return;
    B.on('night:start', onNightStart);
    B.on('day:start', onDayStart);
    B.on('map:loaded', function () { if (man) stopMan(); });
  }
  init();

  DD.Roof = {
    FLOOR: ROOF, P: P, sanitize: sanitize, layout: curLay, mapFor: mapFor, syncMounts: function () { syncMounts(); }, reloadMap: reloadMap,
    isOpen: function () { return !!st(); }, state: function () { return S().roof || null; }, onRoof: onRoof,
    act: act, renderTab: renderTab, uiKey: uiKey, ver: function () { return ver; },
    update: update, step: step, rappel: rappel, manning: manning, hold: hold, interactTarget: interactTarget, interact: interact,
    heat: function () { return heat; }, over: function () { return over; }, crates: function () { return crates; }, flares: function () { return flareShots; },
    sniperMul: sniperMul, zoomMul: zoomMul, fireFlare: fireFlare,
    _all: debugAll, _crate: function (k) { return dropCrate(k || 'day'); }, _climber: debugClimber
  };
})();
