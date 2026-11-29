/* 실내 방어 — 계단으로 올라오는 좀비 대응.
 *
 * 1) 실내 설치대(type 'm_inner', id ih0/ih1/ih2): 1층 거실 · 2층 계단참 · 3층 금고방 구석 한 칸.
 *    코인으로 '공사'(잠금 해제)하면 보통 터렛을 설치·업그레이드·교체할 수 있다(DD.State.turrets 에 그대로 들어감).
 *    실내 터렛은 자기 층 좀비만 노린다(시야 필요) — turrets.js getTarget. 단계(증축)마다 지도에서 자리를 자동으로 고른다.
 * 2) 계단 철문(gate 0: 1층→2층 계단 입구, gate 1: 2층→3층): 체력이 있는 문. 좀비는 부숴야 계단을 오른다(zombies.js).
 *    체력 = 지금 벽 강화 단계의 문 체력 × 2. 낮에 수리(전체 수리에 포함), 아침 응급 보수도 받음.
 * 3) 금고 방어 장치(Lv 0~3): 금고 층에서 금고 옆 좀비를 주기적으로 감전시킨다.
 * 4) 함정(tr_*): 놓은 층(fl)에서 작동하게 고침(예전에는 아예 작동하지 않았음).
 *
 * 상태(저장됨): DD.State.indoor = { mounts: ['ih0',..], gates: { '0': {hp}, '1': {hp} }, vault: 0..3 }
 * 렌더러용 getter: DD.Indoor.getDefenses() → [{kind:'gate', gate, fl, x, y, hp, maxHp, broken}, {kind:'vault', fl, x, y, level, zapT}],
 *   실내 터렛은 DD.State.turrets(mount type 'm_inner', t.fl) 그대로. DD.Indoor.innerMounts() → 지금 단계 실내 설치대(잠금 여부 포함).
 * 이벤트: 'indoor:bought' {kind,id}, 'gate:hit' {gate,hp}, 'gate:broken' {gate}, 'vault:zap' {x,y,fl,targets,dmg}
 */
(function () {
  'use strict';

  var DD = window.DD = window.DD || {};
  function S() { return DD.State; }
  function Data() { return DD.Data || {}; }
  function cfg(k) { return DD.Cfg ? DD.Cfg.get(k) : 1; }
  function emit(n, p) { if (DD.Bus) DD.Bus.emit(n, p); }
  function toast(t, ms) { emit('toast', { text: t, duration: ms || 2200 }); }
  function fmt(n) { return Math.round(n).toLocaleString('ko-KR'); }

  // ---------------------------------------------------------------- 실내 설치대 자리(단계마다 지도에서 고름)
  function cellOf(stage, x, y, fl) {
    var row = fl === 0 ? stage.grid[y] : (stage.floors && stage.floors[fl - 1] ? stage.floors[fl - 1][y] : null);
    return row ? row.charAt(x) : ' ';
  }
  function pickSpot(stage, fl) {
    var fp = stage.footprint, st = stage.stairs || [], i;
    var key = null, avoid = [];
    for (i = 0; i < st.length; i++) {
      if (st[i].fl === fl) avoid.push([st[i].x, st[i].y]);
      if (st[i].to === fl) avoid.push(st[i].land);
      // 경사로(3D 계단, map.js buildStairGeo): 계단 칸에서 도착 방향과 직각으로 앞 칸(E)·발치(F) 두 칸을 쓴다.
      // 그 칸들과 위층의 계단 구멍(E 자리)을 피함 — 예전엔 2·3단계 2층 설치대가 경사로 발치에 놓여 계단을 막았다.
      if (st[i].to > st[i].fl && (st[i].fl === fl || st[i].to === fl)) {
        var lx = st[i].land[0] - st[i].x, ly = st[i].land[1] - st[i].y;
        var cand = lx ? [[0, 1], [0, -1]] : [[1, 0], [-1, 0]];
        for (var c = 0; c < 2; c++) for (var k = 1; k <= 3; k++) avoid.push([st[i].x + cand[c][0] * k, st[i].y + cand[c][1] * k]);
      }
    }
    var up = null, land = null;
    for (i = 0; i < st.length; i++) { if (st[i].fl === fl && st[i].to > fl) up = st[i]; if (st[i].to === fl && st[i].fl < fl) land = st[i].land; }
    if (fl === (stage.heartFloor || 0) && stage.heart) { key = stage.heart; avoid.push(stage.heart); }
    else if (up && land) key = [(up.x + land[0]) / 2, (up.y + land[1]) / 2];
    else if (up) key = [up.x, up.y];
    else key = [(fp[0] + fp[2]) / 2, (fp[1] + fp[3]) / 2];
    if (stage.playerStart && fl === 0) avoid.push([stage.playerStart[0], stage.playerStart[1]]);
    var best = null, bs = -1e9;
    for (var y = fp[1] + 1; y < fp[3]; y++) for (var x = fp[0] + 1; x < fp[2]; x++) {
      if (cellOf(stage, x, y, fl) !== 'i') continue;
      var bad = false, walls = 0;
      for (i = 0; i < avoid.length; i++) if (Math.abs(avoid[i][0] - x) + Math.abs(avoid[i][1] - y) <= 1) bad = true;
      if (bad) continue;
      var nb = [[1, 0], [-1, 0], [0, 1], [0, -1]];
      for (i = 0; i < 4; i++) { var c = cellOf(stage, x + nb[i][0], y + nb[i][1], fl); if (c !== 'i' && c !== 'P' && c !== 'U' && c !== 'L' && c !== 'H') walls++; }
      // 1층: 문·창 칸 바로 안쪽은 피함(드나드는 길)
      if (fl === 0) for (i = 0; i < 4; i++) { var c2 = cellOf(stage, x + nb[i][0], y + nb[i][1], 0); if (c2 === 'D' || c2 === 'N') bad = true; }
      if (bad) continue;
      var d = Math.sqrt((x - key[0]) * (x - key[0]) + (y - key[1]) * (y - key[1]));
      var sc = walls * 2 - Math.abs(d - 3.5);
      if (sc > bs) { bs = sc; best = [x, y]; }
    }
    return best;
  }
  var INNER_IDS = ['ih0', 'ih1', 'ih2'];
  // maps.js 는 자동 생성이라 고치지 않고, 불러올 때 단계마다 실내 설치대를 덧붙인다(Map.init 전에 실행됨)
  (function injectMounts() {
    var stages = DD.Maps && DD.Maps.stages;
    if (!stages) return;
    for (var si = 0; si < stages.length; si++) {
      var stg = stages[si];
      if (!stg.mounts || !stg.footprint) continue;
      for (var fl = 0; fl < 3; fl++) {
        var id = INNER_IDS[fl], has = false;
        for (var k = 0; k < stg.mounts.length; k++) if (stg.mounts[k].id === id) has = true;
        if (has) continue;
        var spot = pickSpot(stg, fl);
        if (spot) stg.mounts.push({ id: id, type: 'm_inner', x: spot[0], y: spot[1], fl: fl, inner: true });
      }
    }
  })();

  // ---------------------------------------------------------------- 상태
  function st() {
    var s = S();
    if (!s.indoor || typeof s.indoor !== 'object') s.indoor = { mounts: [], gates: {}, vault: 0 };
    var o = s.indoor;
    if (!Array.isArray(o.mounts)) o.mounts = [];
    if (!o.gates || typeof o.gates !== 'object') o.gates = {};
    if (!(o.vault >= 0 && o.vault <= 3)) o.vault = 0;
    if (!o.pos || typeof o.pos !== 'object' || Array.isArray(o.pos)) o.pos = {};     // 옮긴 기본 설치대 ih0~2: { ih1: {x, y} }
    if (!Array.isArray(o.extra)) o.extra = [];                                       // 더 놓은 설치대: [{ id:'ix0', fl, x, y }]
    return o;
  }
  function D() { return Data().indoor || {}; }
  function isUnlocked(mountId) { return st().mounts.indexOf(mountId) !== -1; }
  function isInnerMount(m) { return !!(m && (m.inner || m.type === 'm_inner')); }
  function stageMounts() {
    var stg = DD.Maps && DD.Maps.stages && DD.Maps.stages[S().expansion || 0];
    return (stg && stg.mounts) || [];
  }
  function innerMounts() {
    var ms = stageMounts(), out = [];
    for (var i = 0; i < ms.length; i++) if (isInnerMount(ms[i])) out.push({ id: ms[i].id, x: ms[i].x, y: ms[i].y, fl: ms[i].fl | 0, unlocked: isUnlocked(ms[i].id), mount: ms[i] });
    return out;
  }
  function mountAvailable(m) { return !isInnerMount(m) || isUnlocked(m.id); }

  // ---------------------------------------------------------------- 자유 배치(공용 DD.Place, kind 'in') — 1·2·3층 집 안 바닥 아무 칸
  // 층마다 최대 FLOOR_MAX 곳(기본 설치대 ih 하나 + 더 놓기). 더 놓을수록 비싸짐: 그 층 기본 공사값 × (1.5 + 0.5 × 이미 더 놓은 수)
  // 안 되는 칸: 집 밖·벽·문·창, 계단·계단참·경사로와 그 둘레(철문 자리 포함), 1층 문·창 바로 안쪽, 금고 칸과 그 옆, 길을 끊는 칸.
  var FLOOR_MAX = 4;
  function extrasOn(fl) { var e = st().extra, out = []; for (var i = 0; i < e.length; i++) if ((e[i].fl | 0) === fl) out.push(e[i]); return out; }
  function extraPrice(fl) {
    var d = (D().mounts || {})['ih' + fl] || { price: 1000 };
    return Math.round(d.price * (1.5 + 0.5 * extrasOn(fl).length) / 50) * 50;
  }
  function curStage() { return DD.Maps && DD.Maps.stages && DD.Maps.stages[S().expansion || 0]; }
  function bStair(stage) { return DD.Act2 && DD.Act2.bStairFor ? DD.Act2.bStairFor(stage) : null; }
  function avoidOf(stage, fl) {
    var st0 = stage.stairs || [], out = [], i;
    for (i = 0; i < st0.length; i++) {
      var q = st0[i];
      if (q.fl === fl) out.push([q.x, q.y]);
      if (q.to === fl) out.push(q.land);
      if (q.to > q.fl && (q.fl === fl || q.to === fl)) {
        var lx = q.land[0] - q.x, cand = lx ? [[0, 1], [0, -1]] : [[1, 0], [-1, 0]];
        for (var c = 0; c < 2; c++) for (var k = 1; k <= 3; k++) out.push([q.x + cand[c][0] * k, q.y + cand[c][1] * k]);
      }
    }
    var b = fl === 0 ? bStair(stage) : null;
    if (b) { out.push(b.u); out.push(b.land); }
    return out;
  }
  function walkCh(c) { return c === 'i' || c === 'U' || c === 'L' || c === 'P' || c === 'H' || c === 'D'; }
  // 정적 단계 자료로만 판단(불러올 때·놓을 때 같은 규칙) — '' 이면 됨
  function cellWhy(stage, fl, x, y, blocked) {
    var fp = stage.footprint, i;
    if (!fp || x <= fp[0] || y <= fp[1] || x >= fp[2] || y >= fp[3] || cellOf(stage, x, y, fl) !== 'i') return '집 안 바닥이 아니에요';
    if (blocked[x + ',' + y]) return '이미 설치대가 있어요';
    var av = avoidOf(stage, fl);
    for (i = 0; i < av.length; i++) if (Math.abs(av[i][0] - x) + Math.abs(av[i][1] - y) <= 1) return '계단 앞은 비워 둬요';
    if (fl === 0) {
      var nb = [[1, 0], [-1, 0], [0, 1], [0, -1]];
      for (i = 0; i < 4; i++) { var c2 = cellOf(stage, x + nb[i][0], y + nb[i][1], 0); if (c2 === 'D' || c2 === 'N') return '문·창 바로 앞은 비워 둬요'; }
      if (stage.playerStart && stage.playerStart[0] === x && stage.playerStart[1] === y) return '처음 서는 자리예요';
    }
    if (stage.heart && fl === (stage.heartFloor || 0) && Math.abs(stage.heart[0] - x) + Math.abs(stage.heart[1] - y) <= 1) return '금고 옆은 비워 둬요';
    // 길: 계단(없으면 계단참)에서 걸어 닿던 칸이 하나라도 끊기면 안 됨
    var start = null, sts = stage.stairs || [];
    for (i = 0; i < sts.length && !start; i++) if (sts[i].fl === fl) start = [sts[i].x, sts[i].y];
    for (i = 0; i < sts.length && !start; i++) if (sts[i].to === fl) start = sts[i].land;
    if (start && DD.Place && DD.Place.cutsPath({ start: start, cand: [x, y], blocked: blocked, W: 32, H: 32,
      walk: function (cx, cy) { return cx >= fp[0] && cy >= fp[1] && cx <= fp[2] && cy <= fp[3] && walkCh(cellOf(stage, cx, cy, fl)); } })) return '길을 막아요';
    return '';
  }
  function nearestOk(stage, fl, from, blocked) {
    var fp = stage.footprint, best = null, bd = 1e9;
    if (!fp) return null;
    for (var y = fp[1] + 1; y < fp[3]; y++) for (var x = fp[0] + 1; x < fp[2]; x++) {
      var d = (x - from[0]) * (x - from[0]) + (y - from[1]) * (y - from[1]);
      if (d < bd && !cellWhy(stage, fl, x, y, blocked)) { bd = d; best = [x, y]; }
    }
    return best;
  }
  function blockedOn(ms, fl, skipId) {
    var b = {};
    for (var i = 0; i < ms.length; i++) if ((ms[i].fl | 0) === fl && ms[i].id !== skipId) b[ms[i].x + ',' + ms[i].y] = 1;
    return b;
  }
  // 단계 자료의 실내 설치대를 저장된 자리로(Map.load 가 설치대를 읽기 전에 부름). 저장 없으면 예전 자동 자리(pickSpot) 그대로.
  function syncMounts() {
    var stages = DD.Maps && DD.Maps.stages;
    if (!stages || !S()) return;
    var o = st(), IM = D().mounts || {};
    for (var si = 0; si < stages.length; si++) {
      var stg = stages[si];
      if (!stg.mounts || !stg.footprint) continue;
      var ms = stg.mounts;
      for (var j = ms.length - 1; j >= 0; j--) if (isInnerMount(ms[j]) && (ms[j].fl | 0) >= 0 && /^i[hx]\d+$/.test(ms[j].id)) ms.splice(j, 1);
      for (var fl = 0; fl < 3; fl++) {
        var bl = blockedOn(ms, fl, null), id = INNER_IDS[fl], p = o.pos[id], spot = null;
        if (p && !cellWhy(stg, fl, p.x, p.y, bl)) spot = [p.x, p.y];
        if (!spot) { spot = pickSpot(stg, fl); if (spot && bl[spot[0] + ',' + spot[1]]) spot = nearestOk(stg, fl, spot, bl); }
        if (spot) { ms.push({ id: id, type: 'm_inner', x: spot[0], y: spot[1], fl: fl, inner: true }); bl[spot[0] + ',' + spot[1]] = 1; }
        var ex = extrasOn(fl);
        for (var k = 0; k < ex.length; k++) {
          var sp2 = !cellWhy(stg, fl, ex[k].x, ex[k].y, bl) ? [ex[k].x, ex[k].y] : nearestOk(stg, fl, [ex[k].x, ex[k].y], bl);
          if (!sp2) continue;
          ms.push({ id: ex[k].id, type: 'm_inner', x: sp2[0], y: sp2[1], fl: fl, inner: true }); bl[sp2[0] + ',' + sp2[1]] = 1;
        }
      }
    }
    for (var e = 0; e < o.extra.length; e++) {
      var xe = o.extra[e];
      if (!IM[xe.id]) IM[xe.id] = { name: (xe.fl + 1) + '층 추가 설치대', fl: xe.fl, price: 0, unlockDay: 1, desc: '내가 고른 집 안 자리. 같은 층으로 올라온 좀비만 쏴요' };
      if (o.mounts.indexOf(xe.id) < 0) o.mounts.push(xe.id);
    }
  }
  function mountById(id) { var ms = stageMounts(); for (var i = 0; i < ms.length; i++) if (ms[i].id === id) return ms[i]; return null; }
  function floorInfo(fl) {
    var n = 0, ims = innerMounts(), d = (D().mounts || {})['ih' + fl] || {};
    for (var i = 0; i < ims.length; i++) if (ims[i].fl === fl && ims[i].unlocked) n++;
    var price = extraPrice(fl), baseOk = isUnlocked('ih' + fl), why = '';
    if (!baseOk) why = '먼저 ' + (d.name || '기본 설치대') + ' 공사';
    else if (n >= FLOOR_MAX) why = '이 층은 ' + FLOOR_MAX + '곳까지예요';
    else if (!canSpend(price)) why = '🪙 ' + fmt(price - (S().coins || 0)) + '코인 더 필요';
    return { n: n, max: FLOOR_MAX, price: price, canAdd: !why && S().phase !== 'night', why: why, baseOk: baseOk };
  }
  function placeCheck(x, y, P) {
    var stg = curStage(), M = DD.Map;
    if (!stg) return '놓을 수 없어요';
    var bl = blockedOn(M && M.getMounts ? M.getMounts() : stageMounts(), P.fl, P.id);
    var c = M && M.cell ? M.cell(x, y, P.fl) : 'i';
    if (c === 'V' || c === 'L' || c === 'U') return '계단 앞은 비워 둬요';
    if (P.id) { var m = mountById(P.id); if (m && m.x === x && m.y === y) return '지금 자리예요'; }
    var w = cellWhy(stg, P.fl, x, y, bl);
    if (w) return w;
    if (M && M.turretAt && M.turretAt(x, y, P.fl)) return '터렛이 있어요';
    return '';
  }
  function placeCommit(P) {
    var o = st(), msg;
    if (P.id) {
      if (/^ih\d$/.test(P.id)) o.pos[P.id] = { x: P.x, y: P.y };
      else for (var i = 0; i < o.extra.length; i++) if (o.extra[i].id === P.id) { o.extra[i].x = P.x; o.extra[i].y = P.y; }
      msg = '설치대를 옮겼어요 (터렛도 같이)';
    } else {
      var fi = floorInfo(P.fl);
      if (fi.n >= FLOOR_MAX || !fi.baseOk) return { ok: false, reason: fi.why };
      if (!canSpend(fi.price)) return { ok: false, reason: '코인이 부족해요' };
      spend(fi.price);
      var used = {}; for (var j = 0; j < o.extra.length; j++) used[o.extra[j].id] = 1;
      var n = 0; while (used['ix' + n]) n++;
      o.extra.push({ id: 'ix' + n, fl: P.fl, x: P.x, y: P.y, paid: fi.price });
      emit('purchase', { id: 'ixmount', type: 'indoor', price: fi.price });
      msg = (P.fl + 1) + '층 설치대 완성! 실내 방어 탭에서 터렛을 올려요';
    }
    syncMounts();
    if (DD.Place) DD.Place.reload();
    emit('indoor:bought', { kind: 'place', id: P.id || 'new' });
    return { ok: true, msg: msg };
  }
  function removeExtra(id) {
    var n = nightNo(); if (n) return n;
    var o = st(), ts = S().turrets || [];
    if (!/^ix\d+$/.test(id)) return { ok: false, reason: '기본 설치대는 옮기기만 돼요' };
    for (var i = 0; i < ts.length; i++) if (ts[i].mountId === id) return { ok: false, reason: '터렛을 먼저 팔아요' };
    // 치우면 낸 값의 50% 돌려줌(옛 저장은 값이 없어 그 층 기본 공사값 × 1.5 로 셈)
    var back = 0;
    for (var j = o.extra.length - 1; j >= 0; j--) if (o.extra[j].id === id) {
      var ex = o.extra[j], bd = (D().mounts || {})['ih' + (ex.fl | 0)] || { price: 1000 };
      back = Math.round((ex.paid > 0 ? ex.paid : bd.price * 1.5) * 0.5);
      o.extra.splice(j, 1);
    }
    var k = o.mounts.indexOf(id); if (k >= 0) o.mounts.splice(k, 1);
    if (back > 0) { if (DD.Economy && DD.Economy.add) DD.Economy.add(back); else S().coins += back; }
    syncMounts();
    if (DD.Place) DD.Place.reload();
    return { ok: true, msg: '설치대를 치웠어요' + (back > 0 ? ' (🪙 ' + fmt(back) + ' 돌려받음)' : '') };
  }
  if (DD.Place) DD.Place.register('in', {
    check: placeCheck,
    commit: placeCommit,
    canStart: function (o) {
      if (o.id) { var m = mountById(o.id); return !m || !isInnerMount(m) || (m.fl | 0) < 0 ? '없는 설치대예요' : !isUnlocked(o.id) ? '먼저 공사해요' : ''; }
      if (!(o.fl >= 0 && o.fl <= 2)) return '없는 층이에요';
      var fi = floorInfo(o.fl); return fi.why;
    },
    title: function (P) { return P.id ? '📍 ' + (P.fl + 1) + '층 설치대 옮기기' : '📍 ' + (P.fl + 1) + '층 설치대 놓기 (🪙' + fmt(extraPrice(P.fl)) + ')'; },
    flOf: function (id) { var m = mountById(id); return m ? m.fl | 0 : 0; },
    act: function (what, id) { return what === 'del' ? removeExtra(id) : { ok: false }; }
  });

  // 계단 철문
  // g = -1: 2부 지하 방폭문(지하 계단 발치) — 철문보다 1.5배 튼튼
  function gateMax(g) {
    var r = (Data().reinforce || {})[S().reinforce] || { doorHp: 180 };
    return Math.round(r.doorHp * (D().gate ? D().gate.hpMul : 2) * cfg('houseHp') * (g === -1 ? 1.5 : 1));
  }
  function gate(g) { var o = st().gates[g]; if (o && o.hp > gateMax(g)) o.hp = gateMax(g); return o || null; }
  function gateStair(g) {
    var sts = DD.Map && DD.Map.getStairs ? DD.Map.getStairs() : [];
    for (var i = 0; i < sts.length; i++) if (sts[i].fl === g && sts[i].to > g) return sts[i];
    return null;
  }
  // 좀비가 이 계단을 오르려 할 때: 철문이 서 있으면 true(zombies.js 가 문을 친다)
  function gateBlocks(stair) {
    if (!stair || !(stair.to > stair.fl)) return false;
    var o = gate(stair.fl);
    return !!(o && o.hp > 0);
  }
  // 철문이 서는 자리: 경사로 발치 가장자리(경사로 없는 옛 계단은 계단 칸 입구 면)
  function gatePos(stair) {
    var g = DD.Map && DD.Map.stairGeomOf ? DD.Map.stairGeomOf(stair) : null;
    if (g) return { x: g.bx + g.dx * 0.05, y: g.by + g.dy * 0.05, nx: g.dx, ny: g.dy, g: g };
    var ex = stair.land ? stair.land[0] - stair.x : 0, ey = stair.land ? stair.land[1] - stair.y : 0;
    return { x: stair.x + 0.5 + ex * 0.56, y: stair.y + 0.5 + ey * 0.56, nx: ex, ny: ey, g: null };
  }
  function hitGate(stair, dmg) {
    var o = gate(stair.fl);
    if (!o || o.hp <= 0) return;
    o.hp = Math.max(0, o.hp - dmg);
    var gp = gatePos(stair);
    emit('gate:hit', { gate: stair.fl, hp: o.hp, x: gp.x, y: gp.y, fl: stair.fl });
    if (o.hp <= 0) {
      emit('gate:broken', { gate: stair.fl, x: gp.x, y: gp.y, fl: stair.fl });
      if (DD.UI && DD.UI.showBanner) DD.UI.showBanner('⚠️ ' + (stair.fl < 0 ? '지하 방폭문' : (stair.fl + 1) + '층 계단 철문') + '이 부서졌어요!', 'danger', 2500);
      if (DD.FX) for (var i = 0; i < 6; i++) DD.FX.effect('spark', gp.x + (i - 3) * 0.08, gp.y, { fl: stair.fl, z: 0.2 + i * 0.08, life: 0.4, color: '#c8c8c8' });
    }
  }
  // 좀비가 서 있는 철문(fl 층, 문 바깥쪽 r 안): 그 계단. 발치 칸에 못 들어간 뒤쪽 좀비도 문을 친다.
  function gateNear(x, y, fl, r) {
    var sts = DD.Map && DD.Map.getStairs ? DD.Map.getStairs() : [];
    for (var i = 0; i < sts.length; i++) {
      var sr = sts[i];
      if (sr.fl !== fl || !(sr.to > sr.fl) || !gateBlocks(sr)) continue;
      var gp = gatePos(sr);
      var dx = x - gp.x, dy = y - gp.y;
      if (dx * dx + dy * dy > r * r) continue;
      if (gp.g && dx * gp.nx + dy * gp.ny < 0) continue;
      return sr;
    }
    return null;
  }
  function gateRepairCost(g) {
    var o = gate(g);
    if (!o) return 0;
    var lost = gateMax(g) - o.hp;
    if (lost <= 0) return 0;
    return Math.max(5, Math.ceil(lost * ((Data().economy || {}).repairCostPerHp || 0.15)));
  }

  // ---------------------------------------------------------------- 구매
  function canSpend(n) { return DD.Economy ? DD.Economy.canAfford(n) : S().coins >= n; }
  function spend(n) { if (DD.Economy) DD.Economy.spend(n); else S().coins -= n; }
  function dayOk(unlockDay) { return (unlockDay || 1) <= (S().day || 1); }
  function nightNo() { return S().phase === 'night' ? { ok: false, reason: '밤에는 공사할 수 없어요' } : null; }

  function buyMount(id) {
    var n = nightNo(); if (n) return n;
    var d = (D().mounts || {})[id];
    if (!d) return { ok: false, reason: '없는 설치대예요' };
    if (isUnlocked(id)) return { ok: false, reason: '이미 공사했어요' };
    if (!dayOk(d.unlockDay)) return { ok: false, reason: d.unlockDay + '일차에 열려요' };
    if (!canSpend(d.price)) return { ok: false, reason: '코인이 부족해요' };
    spend(d.price);
    st().mounts.push(id);
    emit('indoor:bought', { kind: 'mount', id: id });
    emit('purchase', { id: id, type: 'indoor', price: d.price });
    return { ok: true, msg: d.name + ' 공사 완료! 이제 터렛을 놓을 수 있어요' };
  }
  function buyGate(g) {
    var n = nightNo(); if (n) return n;
    var d = D().gate || {};
    if (gate(g)) return { ok: false, reason: '이미 있어요' };
    if (!gateStair(g)) return { ok: false, reason: '계단이 없어요' };
    if (!dayOk(d.unlockDay)) return { ok: false, reason: d.unlockDay + '일차에 열려요' };
    if (!canSpend(d.price)) return { ok: false, reason: '코인이 부족해요' };
    spend(d.price);
    st().gates[g] = { hp: gateMax(g) };
    emit('indoor:bought', { kind: 'gate', id: g });
    emit('purchase', { id: 'gate' + g, type: 'indoor', price: d.price });
    return { ok: true, msg: gateName(g) + ' 설치! (체력 ' + fmt(gateMax(g)) + ')' };
  }
  function repairGate(g) {
    var n = nightNo(); if (n) return n;
    var o = gate(g), c = gateRepairCost(g);
    if (!o || c <= 0) return { ok: false, reason: '멀쩡해요' };
    if (!canSpend(c)) return { ok: false, reason: '코인이 부족해요' };
    spend(c);
    o.hp = gateMax(g);
    emit('segment:repaired', { id: 'gate' + g, hp: o.hp });
    return { ok: true, msg: gateName(g) + ' 수리 완료' };
  }
  function vaultNext() {
    var lv = st().vault, L = (D().vault || {}).levels || [];
    return lv < L.length ? L[lv] : null;
  }
  function buyVault() {
    var n = nightNo(); if (n) return n;
    var nx = vaultNext(), d = D().vault || {};
    if (!nx) return { ok: false, reason: '최대 단계예요' };
    if (!dayOk(d.unlockDay)) return { ok: false, reason: d.unlockDay + '일차에 열려요' };
    if (!canSpend(nx.price)) return { ok: false, reason: '코인이 부족해요' };
    spend(nx.price);
    st().vault++;
    emit('indoor:bought', { kind: 'vault', id: st().vault });
    emit('purchase', { id: 'vault' + st().vault, type: 'indoor', price: nx.price });
    return { ok: true, msg: '금고 방어 장치 Lv.' + st().vault + '! (' + nx.dmg + ' 피해, ' + nx.every + '초마다)' };
  }
  // 상점·집 관리 공용 id: in_ih0..2, in_gate0..1, in_vault
  function buy(id) {
    if (id.indexOf('in_ih') === 0) return buyMount(id.slice(3));
    if (id.indexOf('in_gate') === 0) return buyGate(parseInt(id.slice(7), 10) || 0);
    if (id === 'in_vault') return buyVault();
    return { ok: false, reason: '없는 상품이에요' };
  }
  function gateName(g) { return g < 0 ? '지하 방폭문' : (g + 1) + '층→' + (g + 2) + '층 계단 철문'; }

  // 상점 '집' 탭 카드(economy.js makeItem 형식)
  function shopItems() {
    var out = [], s = S(), M = D().mounts || {};
    var ims = innerMounts();
    for (var i = 0; i < ims.length; i++) {
      var d = M[ims[i].id]; if (!d) continue;
      var owned = ims[i].unlocked, locked = !dayOk(d.unlockDay);
      out.push({ id: 'in_' + ims[i].id, tab: 'house', name: d.name, desc: d.desc, icon: 'icon_mount', price: d.price, locked: locked, owned: owned,
        canBuy: !locked && !owned && canSpend(d.price), reason: locked ? d.unlockDay + '일차에 열려요' : owned ? '공사 완료' : (canSpend(d.price) ? '' : '코인이 부족해요'), unlockDay: d.unlockDay || 1 });
    }
    var gd = D().gate || {};
    for (var g = 0; g < 2; g++) {
      if (!gateStair(g)) continue;
      var have = !!gate(g), gl = !dayOk(gd.unlockDay);
      out.push({ id: 'in_gate' + g, tab: 'house', name: gateName(g), desc: '계단 입구를 막는 문 · 체력 ' + fmt(gateMax()) + ' · 부서질 때까지 좀비가 못 올라와요', icon: 'tex_door', price: gd.price, locked: gl, owned: have,
        canBuy: !gl && !have && canSpend(gd.price), reason: gl ? gd.unlockDay + '일차에 열려요' : have ? '설치됨 (집 관리에서 수리)' : (canSpend(gd.price) ? '' : '코인이 부족해요'), unlockDay: gd.unlockDay || 1 });
    }
    var vd = D().vault || {}, nx = vaultNext(), vl = !dayOk(vd.unlockDay);
    out.push({ id: 'in_vault', tab: 'house', name: '금고 방어 장치' + (st().vault ? ' Lv.' + (st().vault + (nx ? 1 : 0)) : ''), icon: 'icon_heart',
      desc: nx ? '금고 옆 좀비 감전: ' + nx.dmg + ' 피해 · ' + nx.every + '초마다 · 반경 ' + nx.r + '칸' : '최대 단계',
      price: nx ? nx.price : 0, locked: vl, owned: !nx, canBuy: !vl && !!nx && canSpend(nx.price),
      reason: vl ? vd.unlockDay + '일차에 열려요' : !nx ? '최대 단계' : (canSpend(nx.price) ? '' : '코인이 부족해요'), unlockDay: vd.unlockDay || 1 });
    return out;
  }

  // ---------------------------------------------------------------- 밤: 금고 방어 장치 · 함정
  var vaultT = 0, zapT = 0;
  function heart() {
    var stg = DD.Maps && DD.Maps.stages && DD.Maps.stages[S().expansion || 0];
    return { x: (stg && stg.heart ? stg.heart[0] : 15) + 0.5, y: (stg && stg.heart ? stg.heart[1] : 15) + 0.5, fl: stg && stg.heartFloor != null ? stg.heartFloor : 2 };
  }
  function updateVault(dt) {
    var lv = st().vault, L = (D().vault || {}).levels || [];
    if (zapT > 0) zapT -= dt;
    if (!lv || !L[lv - 1]) return;
    var p = L[lv - 1];
    vaultT -= dt;
    if (vaultT > 0) return;
    var h = heart(), zs = S().zombies || [], hit = [];
    for (var i = 0; i < zs.length; i++) {
      var z = zs[i];
      if (z.state === 'dying' || z.state === 'spawn' || (z.fl | 0) !== h.fl || z.climb) continue;
      var dx = z.x - h.x, dy = z.y - h.y;
      if (dx * dx + dy * dy <= p.r * p.r) hit.push(z);
    }
    if (!hit.length) { vaultT = 0.2; return; }      // 아무도 없으면 곧 다시 살핌(충전된 채로 기다림)
    vaultT = p.every;
    zapT = 0.25;
    var dmg = p.dmg * cfg('turretDamage');
    for (var j = 0; j < hit.length; j++) {
      if (DD.Zombies) { DD.Zombies.damage(hit[j].id, dmg, 'turret'); if (p.stun) DD.Zombies.applyEffect(hit[j].id, 'freeze', p.stun); }
      if (DD.FX) DD.FX.effect('lightning', hit[j].x, hit[j].y, { fl: h.fl, life: 0.25, x2: h.x, y2: h.y });
    }
    emit('vault:zap', { x: h.x, y: h.y, fl: h.fl, targets: hit.length, dmg: dmg });
  }

  function update(dt) {
    if (S().phase !== 'night' || S().state !== 'night') return;
    updateVault(dt);
    if (DD.House && DD.House.checkTraps) DD.House.checkTraps(dt);
  }

  // 아침 응급 보수에 철문도(house.js morningPatch 가 부름)
  function morningPatch(frac) {
    var gs = st().gates, n = 0;
    for (var k in gs) if (gs.hasOwnProperty(k) && gs[k]) {
      var floor = Math.round(gateMax(+k) * frac);
      if (gs[k].hp < floor) { gs[k].hp = floor; n++; }
    }
    return n;
  }

  // 렌더러용: 철문·금고 장치
  function getDefenses() {
    var out = [], gs = st().gates;
    for (var g = -1; g < 2; g++) {
      var o = gs[g], sr = gateStair(g);
      if (!o || !sr) continue;
      // 경사로 발치 가장자리(좀비가 오르기 시작하는 곳)를 가로질러 선다
      var gp = gatePos(sr);
      out.push({ kind: 'gate', gate: g, fl: g, x: gp.x, y: gp.y, nx: gp.nx, ny: gp.ny, stairX: sr.x, stairY: sr.y, hp: o.hp, maxHp: gateMax(g), broken: o.hp <= 0 });
    }
    if (st().vault > 0) { var h = heart(); out.push({ kind: 'vault', fl: h.fl, x: h.x, y: h.y, level: st().vault, zapT: zapT }); }
    return out;
  }

  // 첫 침입 때 한 번(하루에 한 번): 실내 방어가 하나도 없으면 안내
  var hintDay = -1;
  function onClimb(p) {
    if (!p || S().state !== 'night') return;
    var o = st();
    if (o.mounts.length || Object.keys(o.gates).length || o.vault) return;
    if (hintDay === S().day) return;
    hintDay = S().day;
    setTimeout(function () { toast('💡 낮에 집 관리 › 🏠 실내 방어에서 계단 철문·실내 터렛·금고 방어 장치를 갖출 수 있어요', 3000); }, 2500);
  }
  if (DD.Bus) {
    DD.Bus.on('zombie:climb', onClimb);
    DD.Bus.on('night:start', function () { vaultT = 0; zapT = 0; });
  }

  DD.Indoor = {
    INNER_IDS: INNER_IDS,
    state: st,
    innerMounts: innerMounts,
    isInnerMount: isInnerMount,
    isUnlocked: isUnlocked,
    mountAvailable: mountAvailable,
    gate: gate,
    gateMax: gateMax,
    gateName: gateName,
    gateStair: gateStair,
    gateBlocks: gateBlocks,
    gateNear: gateNear,
    gatePos: gatePos,
    hitGate: hitGate,
    gateRepairCost: gateRepairCost,
    repairGate: repairGate,
    vaultNext: vaultNext,
    buy: buy,
    shopItems: shopItems,
    update: update,
    morningPatch: morningPatch,
    getDefenses: getDefenses,
    pickSpot: pickSpot,
    syncMounts: syncMounts,
    floorInfo: floorInfo,
    extraPrice: extraPrice,
    FLOOR_MAX: FLOOR_MAX
  };
})();
