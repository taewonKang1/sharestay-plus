// 좀비 하우스 — 지상 마을(2026-11 world): 집 지도(32×32) 바깥에 붙는 큰 마을 격자.
// 집 격자·좌표·흐름장은 그대로 두고, 집 지도 밖 칸(1층)만 이 모듈이 맡는다(map.js 가 범위 밖 칸을 여기로 넘김).
//  - 지도 정의는 데이터(DD.World.define(def)) — 한빛동은 js/world_hanbit.js. 3부는 새 정의를 등록하거나 구역을 덧붙이면 된다.
//  - 구역(district)은 바리케이드를 치워(코인·도구, 낮에만) 연다. 열린 방향은 밤 좀비가 그 거리에서 걸어온다.
//  - 길찾기: 마을 격자 하나의 흐름장(집 지도와 맞닿은 칸에서 다익스트라). 바리케이드·문이 바뀔 때만 다시 계산.
//  - 저장: progress.world (core.js). 없으면 빈 상태(옛 저장 호환).
(function () {
  'use strict';
  var DD = window.DD = window.DD || {};
  function S() { return DD.State || {}; }
  var INF = 32000;
  var HOME = [0, 0, 31, 31];   // 집 지도(map.js 32×32)

  // 칸 글자 규칙
  var WALK = { '_': 1, '=': 1, 'g': 1, 'd': 1, 'p': 1, 'b': 1, 'i': 1, 'r': 1 };   // r = 무너진 건물 잔해   // i = 건물 안 바닥(들어갈 수 있는 1층)
  var SHOT = { '_': 1, '=': 1, 'g': 1, 'd': 1, 'p': 1, 'b': 1, 'w': 1, 'a': 1, 'i': 1, 'r': 1 };

  var W = { ready: false, defs: {}, def: null, ver: 0, gridVer: 0 };
  var X0 = 0, Y0 = 0, NW = 0, NH = 0;
  var grid = null;        // Uint8Array 칸 글자 코드
  var base = null;        // 바리케이드·문 칸이 열렸을 때 글자
  var barAt = null;       // Int16Array: 칸 → barriers 번호(-1 없음)
  var flow = null;        // Int16Array 흐름장(집까지 걸음 수)
  var distRegion = null;  // Int8Array: 칸 → 구역 번호(-1)
  var barriers = [];      // {id, kind:'bar'|'gate', district, style, label, cells:[k], rect, open, cost, day, tool}
  var feats = null;       // 그림용 목록 {buildings, props, cars, trees, lamps, vends, woods}
  var districts = [];
  var dById = {};
  var applied = null;     // 마지막으로 격자에 반영한 S.world 객체
  var CH = []; for (var ci = 0; ci < 128; ci++) CH.push(String.fromCharCode(ci));

  function inTown(x, y) { return x >= X0 && y >= Y0 && x < X0 + NW && y < Y0 + NH && !inHome(x, y); }
  function inHome(x, y) { return x >= HOME[0] && y >= HOME[1] && x <= HOME[2] && y <= HOME[3]; }
  function idx(x, y) { return (y - Y0) * NW + (x - X0); }
  function inRect(r, x, y) { return x >= r[0] && y >= r[1] && x <= r[2] && y <= r[3]; }

  // ---------------------------------------------------------------- 정의 → 격자
  function define(def) { W.defs[def.id] = def; if (!W.def) use(def.id); }
  function use(id) {
    var def = W.defs[id]; if (!def) return false;
    W.def = def;
    build(def);
    return true;
  }
  function build(def) {
    var b = def.bounds;
    X0 = b[0]; Y0 = b[1]; NW = b[2] - b[0] + 1; NH = b[3] - b[1] + 1;
    var n = NW * NH;
    grid = new Uint8Array(n); grid.fill(126);   // '~'
    base = new Uint8Array(n);
    barAt = new Int16Array(n); barAt.fill(-1);
    flow = new Int16Array(n);
    distRegion = new Int8Array(n); distRegion.fill(-1);
    barriers = [];
    feats = { buildings: [], props: [], cars: [], trees: [], lamps: [], vends: [], woods: [], signs: [], posters: [], rooms: [] };
    links = []; spawnPts = null; grateList = null;
    districts = def.districts.map(function (d, i) { var o = Object.assign({}, d); o.i = i; return o; });
    dById = {}; districts.forEach(function (d) { dById[d.id] = d; });
    var ctx = makeCtx();
    def.build(ctx);
    // 구역 번호(그린 뒤): 먼저 나온 사각형이 이김
    for (var y = Y0; y < Y0 + NH; y++) for (var x = X0; x < X0 + NW; x++) {
      if (inHome(x, y)) continue;
      for (var di = 0; di < districts.length; di++) {
        var rs = districts[di].rects, hit = false;
        for (var r = 0; r < rs.length; r++) if (inRect(rs[r], x, y)) { hit = true; break; }
        if (hit) { distRegion[idx(x, y)] = di; break; }
      }
    }
    if (ctx.autoLamps) autoLamps();
    buildRooms(def);
    W.ready = true;
    applied = null;
    W.gridVer++;
    apply(true);
  }

  // ---------------------------------------------------------------- 들어갈 수 있는 1층(방)·지하 통로 연결
  // def.rooms: [{id, rect:[x0,y0,x1,y1](건물 bld 와 같은 칸), name, face?, loot?:{coins,ammo}, note?:{title,text}, sleepers?:[[type,dx,dy]]}]
  // 바깥 한 줄은 벽(B), 안쪽은 바닥(i), 길 쪽 벽 가운데 한 칸이 문(i)
  // def.links: [{id, tun:'n'|'e'|'s'|'w', under:[x,y](지하 32×32 격자), room:id, name}] — 지하 통로 끝 사다리 ↔ 그 방 안 맨홀
  var links = [], spawnPts = null, roomById = {};
  function buildRooms(def) {
    roomById = {};
    var rooms = def.rooms || [];
    for (var i = 0; i < rooms.length; i++) {
      var R = rooms[i], r = R.rect;
      if (r[2] - r[0] < 2 || r[3] - r[1] < 2) continue;
      var x0 = r[0] + 1, y0 = r[1] + 1, x1 = r[2] - 1, y1 = r[3] - 1, mx = (r[0] + r[2]) >> 1, my = (r[1] + r[3]) >> 1;
      // 각 벽에서 가운데부터 바깥으로 훑어 길과 맞닿은 첫 칸
      var sideOf = function (f, t) {
        var horiz = f === 's' || f === 'n', lo = horiz ? r[0] + 1 : r[1] + 1, hi = horiz ? r[2] - 1 : r[3] - 1, mid = horiz ? mx : my;
        for (var o = 0; o <= hi - lo; o++) for (var sg = -1; sg <= 1; sg += 2) {
          var v = mid + sg * o; if (v < lo || v > hi) continue;
          var c = f === 's' ? [v, r[3], 0, 1] : f === 'n' ? [v, r[1], 0, -1] : f === 'w' ? [r[0], v, -1, 0] : [r[2], v, 1, 0];
          if (WALK[getC(c[0] + c[2], c[1] + c[3])]) return c;
        }
        // 담 한 칸 너머가 길이면 그 담에 쪽문을 낸다
        for (var o2 = 0; o2 <= hi - lo; o2++) for (var sg2 = -1; sg2 <= 1; sg2 += 2) {
          var v2 = mid + sg2 * o2; if (v2 < lo || v2 > hi) continue;
          var c2 = f === 's' ? [v2, r[3], 0, 1] : f === 'n' ? [v2, r[1], 0, -1] : f === 'w' ? [r[0], v2, -1, 0] : [r[2], v2, 1, 0];
          var n2 = getC(c2[0] + c2[2] * 2, c2[1] + c2[3] * 2);
          if (getC(c2[0] + c2[2], c2[1] + c2[3]) === '~' && WALK[n2] && n2 !== 'i') { c2.push(n2); return c2; }
        }
        return null;
      };
      var order = [R.face, 's', 'n', 'w', 'e'], door = null;
      for (var k = 0; k < order.length && !door; k++) if (order[k]) door = sideOf(order[k]);
      if (!door) continue;
      for (var y = y0; y <= y1; y++) for (var x = x0; x <= x1; x++) setC(x, y, 'i');
      setC(door[0], door[1], 'i');
      if (door[4]) setC(door[0] + door[2], door[1] + door[3], door[4]);
      var cx = (x0 + x1) >> 1, cy = (y0 + y1) >> 1;
      var rm = { id: R.id, name: R.name || '', x0: x0, y0: y0, x1: x1 + 1, y1: y1 + 1, door: [door[0], door[1]], out: [door[0] + door[2], door[1] + door[3]], cx: cx, cy: cy };
      rm.kind = R.kind || 'house'; rm.items = []; rm.lootId = R.loot ? 'L_r_' + R.id : null; rm.sleep = R.sleepers || null;
      feats.rooms.push(rm); roomById[R.id] = rm;
      var di0 = distRegion[idx(cx, cy)], d = di0 >= 0 ? districts[di0] : null;
      rm.district = d ? d.id : null;
      // 방 안 상자·기록·잠든 좀비(정의 표에 한 번만 더함)
      var L = def.loot || (def.loot = []), N = def.notes || (def.notes = []);
      if (R.loot && d && !L.some(function (q) { return q.id === 'L_r_' + R.id; })) L.push(Object.assign({ id: 'L_r_' + R.id, district: d.id, x: x0, y: y0 }, R.loot));
      if (R.prize && d && !L.some(function (q) { return q.id === 'L_p_' + R.id; })) L.push(Object.assign({ id: 'L_p_' + R.id, district: d.id, x: cx, y: y0, hidden: 1 }, R.prize));   // 방 안 숨긴 보물(복권: 북쪽 벽 가운데 세탁기 안 — 상자 안 그림, 세탁기 앞에 서면 꺼냄)
      if (R.note && d && !N.some(function (q) { return q.id === 'w_r_' + R.id; })) N.push({ id: 'w_r_' + R.id, district: d.id, x: x1, y: y0, title: R.note.title, text: R.note.text });
    }
    var ls = def.links || [];
    for (var j = 0; j < ls.length; j++) {
      var l = ls[j], rr = roomById[l.room];
      if (!rr) continue;
      var tx = rr.cx, ty = rr.cy;
      if (l.top) { tx = l.top[0]; ty = l.top[1]; }
      links.push({ id: l.id, tun: l.tun, under: l.under.slice(0), top: [tx, ty], room: rr.id, district: rr.district, name: l.name || rr.name });
    }
    for (var q = 0; q < feats.rooms.length; q++) furnish(feats.rooms[q], def);
  }
  // 방 가구: 벽에 붙은 것(그림만, 걸을 수 있음)과 가운데 줄(막힘 'o'). 상자·기록·맨홀·문 앞 칸은 비워 둔다
  var FURN = {
    mart: { wall: { n: 'fridge', e: 'fridge', s: 'shelf' }, rows: 'shelf', gap: 5, rowFrom: 4, counter: true },
    conv: { wall: { n: 'shelf', e: 'fridge', s: 'shelf' }, rows: 'shelf', gap: 3, counter: true },
    hardware: { wall: { n: 'rack', e: 'rack', s: 'rack', w: 'rack' }, rows: 'rack', gap: 5 },
    laundry: { wall: { n: 'washer', e: 'washer', s: 'washer' }, rows: 'bench', gap: 4 },
    clinic: { wall: { n: 'bed', s: 'bed', e: 'cabinet' }, rows: 'desk', gap: 4 },
    senior: { wall: { n: 'tv', s: 'sofa', e: 'cabinet' }, rows: 'table', gap: 3, spaced: true },
    house: { wall: { n: 'sofa', e: 'cabinet', s: 'bed', w: 'tv' }, rows: 'table', gap: 9, spaced: true },
    tower: { wall: { n: 'console', e: 'console', w: 'console' }, rows: 'desk', gap: 9 },
    shed: { wall: { n: 'rack', e: 'rack', s: 'cabinet' }, rows: null },
    logi: { wall: { n: 'rack', e: 'rack', s: 'rack' }, rows: 'pallet', gap: 5, rowFrom: 3 }
  };
  function furnish(rm, def) {
    var F = FURN[rm.kind] || FURN.house, ix0 = rm.x0, iy0 = rm.y0, ix1 = rm.x1 - 1, iy1 = rm.y1 - 1;
    var res = {}, dx = rm.door[0], dy = rm.door[1];
    var inX = Math.max(ix0, Math.min(ix1, dx)), inY = Math.max(iy0, Math.min(iy1, dy));   // 문 안쪽 칸
    function rv(x, y, r) { for (var a = -r; a <= r; a++) for (var b = -r; b <= r; b++) res[(x + a) + ',' + (y + b)] = 1; }
    rv(inX, inY, 1);
    (def.loot || []).concat(def.notes || []).forEach(function (L) { if (!L.hidden && L.x >= ix0 && L.x <= ix1 && L.y >= iy0 && L.y <= iy1) rv(L.x, L.y, 0); });
    links.forEach(function (l) { if (l.room === rm.id) rv(l.top[0], l.top[1], 1); });
    rm.reserved = res;
    var items = rm.items;
    // 벽 쪽(그림만)
    var W0 = F.wall || {};
    for (var side in W0) {
      var t = W0[side], horiz = side === 'n' || side === 's';
      var lo = horiz ? ix0 : iy0, hi = horiz ? ix1 : iy1;
      for (var v = lo; v <= hi; v++) {
        var x = horiz ? v : (side === 'w' ? ix0 : ix1), y = horiz ? (side === 'n' ? iy0 : iy1) : v;
        if (res[x + ',' + y]) continue;
        if ((t === 'tv' || t === 'sofa' || t === 'bed') && (v - lo) % 3 !== 1) continue;
        items.push({ t: t, x: x, y: y, side: side });
      }
    }
    // 가운데(막힘)
    if (F.rows) {
      var x0 = ix0 + (F.rowFrom || 2), x1 = ix1 - 2;
      for (var yy = iy0 + 2; yy <= iy1 - 2; yy += F.gap) for (var xx = x0; xx <= x1; xx++) {
        if (F.spaced && ((xx - x0) % 3) === 2) continue;
        if (res[xx + ',' + yy] || res[xx + ',' + (yy - 1)] && res[xx + ',' + (yy + 1)]) continue;
        setC(xx, yy, 'o');
        items.push({ t: F.rows, x: xx, y: yy, solid: 1 });
      }
    }
    // 계산대: 문 안쪽 두 칸 옆
    if (F.counter) {
      var ox = dx < ix0 ? 2 : dx > ix1 ? -2 : 0, oy = dy < iy0 ? 2 : dy > iy1 ? -2 : 0;
      [[2, 1], [-2, 1]].forEach(function (k) {
        var cx = inX + ox + (oy ? k[0] : 0), cy = inY + oy + (ox ? k[0] : 0);
        if (cx < ix0 + 1 || cx > ix1 - 1 || cy < iy0 + 1 || cy > iy1 - 1 || res[cx + ',' + cy] || getC(cx, cy) !== 'i') return;
        setC(cx, cy, 'o'); items.push({ t: 'counter', x: cx, y: cy, solid: 1, side: ox ? (ox > 0 ? 'w' : 'e') : (oy > 0 ? 'n' : 's') });
      });
    }
  }
  // 방에 처음 가까이 가면(그날, 상자가 남아 있을 때) 잠든 좀비 1~3마리
  var roomWoke = {};
  function roomSleepers(s) {
    if (s.state !== 'day' || !DD.Zombies || !DD.Zombies.spawnAt) return;
    var a = st(), day = s.day | 0;
    for (var i = 0; i < feats.rooms.length; i++) {
      var rm = feats.rooms[i];
      if (!rm.lootId || rm.ruined || a.got[rm.lootId] || roomWoke[rm.id] === day) continue;
      if (rm.district && !isOpen(rm.district)) continue;
      if (Math.abs(s.px - rm.cx) > 14 || Math.abs(s.py - rm.cy) > 14) continue;
      roomWoke[rm.id] = day;
      var n = Math.min(3, 1 + (day >= 10 ? 1 : 0) + (day >= 16 ? 1 : 0)), free = [];
      for (var y = rm.y0; y < rm.y1; y++) for (var x = rm.x0; x < rm.x1; x++) if (getC(x, y) === 'i' && !rm.reserved[x + ',' + y] && Math.hypot(x - s.px, y - s.py) > 4) free.push([x, y]);
      for (var k = 0; k < n && free.length; k++) {
        var p = free.splice((Math.random() * free.length) | 0, 1)[0];
        var ty = (rm.sleep && rm.sleep[k] && rm.sleep[k][0]) || (day >= 12 && k === 2 ? 'z_runner' : 'z_slow');
        var z = DD.Zombies.spawnAt(ty, p[0] + 0.5, p[1] + 0.5, { instant: true });
        if (z) { z.guard = true; z.aggro = 4; z.reward = Math.round(z.reward * 0.5); z.townSleeper = true; }
      }
    }
  }
  function linkOpen(l) {
    var a = DD.State && DD.State.act2;
    return !!(a && a.tun && a.tun[l.tun] && (a.lab | 0) >= 1);
  }
  function linkNear(px, py, fl) {
    for (var i = 0; i < links.length; i++) {
      var l = links[i], p = fl < 0 ? l.under : l.top;
      if ((fl < 0 ? -1 : 0) !== fl) continue;
      var d = Math.hypot(p[0] + 0.5 - px, p[1] + 0.5 - py);
      if (d < 1.3) return { l: l, d: d };
    }
    return null;
  }
  function useLink(l, fl) {
    if (!linkOpen(l)) { toast('🔒 지하 통로가 아직 막혀 있어요 — 2부 지하실에서 「' + l.name + '」 쪽 통로를 개척하세요', 2600); play('deny'); return false; }
    var up = fl < 0;
    var from = up ? l.under : l.top, to = up ? l.top : l.under;
    if (up && l.district && !isOpen(l.district)) { openDistrict(l.district, false); banner('🪜 지하 통로로 올라왔어요 — 「' + (dById[l.district] ? dById[l.district].name : '') + '」 구역이 열렸어요!', 'info', 3200); }
    var land = null;
    for (var k = 0; k < 4 && !land; k++) {
      var nx = to[0] + DIRS[k][0], ny = to[1] + DIRS[k][1];
      if (up ? walkable(nx, ny) : !(DD.Map && DD.Map.isSolid && DD.Map.isSolid(nx, ny, 'player', -1))) land = [nx, ny];
    }
    land = land || to;
    var st = { fl: up ? -1 : 0, x: to[0], y: to[1], to: up ? 0 : -1, land: land, link: l.id };
    if (DD.Player && DD.Player.useStair) DD.Player.useStair(st);
    else { var s = S(); s.floor = st.to; s.px = land[0] + 0.5; s.py = land[1] + 0.5; s.pz = st.to; }
    toast(up ? '🪜 ' + l.name + ' — 지상으로 올라왔어요' : '🪜 지하 통로로 내려왔어요', 1600);
    if (DD.Bus) DD.Bus.emit('world:link', { id: l.id, up: up });
    return true;
  }
  function setC(x, y, ch) { if (!inTown(x, y)) return; var k = idx(x, y); grid[k] = ch.charCodeAt(0); }
  function getC(x, y) { if (!inTown(x, y)) return inHome(x, y) ? ',' : '~'; return CH[grid[idx(x, y)]] || '~'; }
  function makeCtx() {
    var ctx = {
      fill: function (x0, y0, x1, y1, ch) { for (var y = y0; y <= y1; y++) for (var x = x0; x <= x1; x++) setC(x, y, ch); },
      get: getC,
      // 건물: 칸은 막힘('B'), 그림 정보는 feats.buildings
      bld: function (x0, y0, x1, y1, o) {
        ctx.fill(x0, y0, x1, y1, 'B');
        o = o || {};
        feats.buildings.push({ x0: x0, y0: y0, x1: x1 + 1, y1: y1 + 1, floors: o.floors || 2, style: o.style || 'villa', name: o.name || '',
          color: o.color || null, roof: o.roof || null, sign: o.sign || null, face: o.face || null, id: o.id || ('b' + feats.buildings.length), ruined: false, hidden: !!o.hidden, armored: !!o.armored, nestable: o.nest !== false, nest: false,
          hp: o.hp || Math.round(Math.sqrt((x1 - x0 + 1) * (y1 - y0 + 1)) * (o.floors || 2) * 120) });
      },
      car: function (x, y, horiz, color, rot) {
        setC(x, y, 'c'); if (horiz) setC(x + 1, y, 'c'); else setC(x, y + 1, 'c');
        feats.cars.push({ x: horiz ? x + 1 : x + 0.5, y: horiz ? y + 0.5 : y + 1, horiz: !!horiz, color: color == null ? -1 : color, rot: rot || 0 });
      },
      tree: function (x, y, s) { setC(x, y, 't'); feats.trees.push({ x: x + 0.5, y: y + 0.5, s: s || 1 }); },
      prop: function (kind, x, y, o) {
        o = o || {};
        var w = o.w || 1, h = o.h || 1;
        if (o.solid !== false) for (var yy = y; yy < y + h; yy++) for (var xx = x; xx < x + w; xx++) setC(xx, yy, 'o');
        feats.props.push({ kind: kind, x: x, y: y, w: w, h: h, rot: o.rot || 0, text: o.text || '', face: o.face || null });
      },
      vend: function (x, y, face) { setC(x, y, 'v'); feats.vends.push({ x: x + 0.5, y: y + 0.5, face: face || 's' }); },
      lamp: function (x, y) { feats.lamps.push({ x: x + 0.5, y: y + 0.5 }); },
      woods: function (x0, y0, x1, y1, dens) { feats.woods.push({ r: [x0, y0, x1, y1], d: dens || 0.25 }); },
      // 바리케이드(구역 열기) / 문(다른 이야기에서 여는 곳). under = 열렸을 때 칸 글자
      barricade: function (id, x0, y0, x1, y1, o) { addBarrier('bar', id, x0, y0, x1, y1, o || {}); },
      gate: function (id, x0, y0, x1, y1, o) { addBarrier('gate', id, x0, y0, x1, y1, o || {}); },
      autoLamps: false
    };
    return ctx;
  }
  function addBarrier(kind, id, x0, y0, x1, y1, o) {
    var b = { id: id, kind: kind, district: o.district || null, style: o.style || (kind === 'gate' ? 'gate' : 'junk'), label: o.label || '',
      cells: [], rect: [x0, y0, x1, y1], open: false, under: o.under || '_', act: o.act || null };
    var bi = barriers.length;
    for (var y = y0; y <= y1; y++) for (var x = x0; x <= x1; x++) {
      if (!inTown(x, y)) continue;
      var k = idx(x, y);
      var cur = CH[grid[k]];
      base[k] = (WALK[cur] ? cur : b.under).charCodeAt(0);
      grid[k] = (kind === 'gate' ? 'G' : 'x').charCodeAt(0);
      barAt[k] = bi;
      b.cells.push(k);
    }
    barriers.push(b);
  }
  // 보도(=) 중 찻길(_) 옆 칸에 9칸마다 가로등
  function autoLamps() {
    for (var y = Y0; y < Y0 + NH; y++) for (var x = X0; x < X0 + NW; x++) {
      if (getC(x, y) !== '=') continue;
      if (((x * 7 + y * 13) % 9) !== 0) continue;
      var road = getC(x + 1, y) === '_' || getC(x - 1, y) === '_' || getC(x, y + 1) === '_' || getC(x, y - 1) === '_';
      if (road) feats.lamps.push({ x: x + 0.5, y: y + 0.5 });
    }
  }

  // ---------------------------------------------------------------- 상태(저장)
  function fresh() { return { v: 1, open: {}, got: {}, notes: [], tools: {}, gates: {}, seen: {}, daily: null, ruin: {}, bhp: {} }; }
  function sanitize(o) {
    var a = fresh();
    if (!o || typeof o !== 'object') return a;
    var k;
    if (o.open && typeof o.open === 'object') for (k in o.open) if (dById[k] && o.open[k]) a.open[k] = 1;
    if (o.got && typeof o.got === 'object') for (k in o.got) if (o.got[k]) a.got[k] = 1;
    if (Array.isArray(o.notes)) a.notes = o.notes.filter(function (n) { return typeof n === 'string'; }).slice(0, 200);
    if (o.tools && typeof o.tools === 'object') for (k in o.tools) if (o.tools[k]) a.tools[k] = 1;
    if (o.gates && typeof o.gates === 'object') for (k in o.gates) if (o.gates[k]) a.gates[k] = 1;
    if (o.seen && typeof o.seen === 'object') for (k in o.seen) if (o.seen[k]) a.seen[k] = 1;
    if (o.ruin && typeof o.ruin === 'object') for (k in o.ruin) if (o.ruin[k]) a.ruin[k] = 1;
    if (o.bhp && typeof o.bhp === 'object') for (k in o.bhp) if (typeof o.bhp[k] === 'number' && o.bhp[k] > 0) a.bhp[k] = Math.round(o.bhp[k]);
    if (o.bhpMig) a.bhpMig = 1;
    if (o.daily && typeof o.daily === 'object' && typeof o.daily.day === 'number' && Array.isArray(o.daily.spots)) {
      a.daily = { day: o.daily.day, spots: o.daily.spots.filter(function (s) { return s && typeof s.x === 'number' && typeof s.y === 'number'; }).slice(0, 40) };
    }
    return a;
  }
  function st() { var s = S(); if (!s.world || typeof s.world !== 'object') s.world = fresh(); return s.world; }
  function pack() { return S().world ? JSON.parse(JSON.stringify(S().world)) : null; }
  function unpack(o) { S().world = sanitize(o); applied = null; }

  // S.world → 격자(바리케이드·문 열림). 바뀌었으면 흐름장 다시
  function apply(force) {
    if (!W.ready) return;
    var a = st();
    if (!force && applied === a && !W._dirty) return;
    applied = a; W._dirty = false;
    for (var i = 0; i < barriers.length; i++) {
      var b = barriers[i];
      var open = b.kind === 'bar' ? !!a.open[b.district] : !!a.gates[b.id];
      b.open = open;
      for (var j = 0; j < b.cells.length; j++) {
        var k = b.cells[j];
        grid[k] = open ? base[k] : (b.kind === 'gate' ? 71 : 120);   // 'G' / 'x'
      }
    }
    // 무너진 건물(저장됨): 새 판에서 줄었으면 격자를 처음부터 다시
    var need = a.ruin || (a.ruin = {}), have = false;
    for (var bi2 = 0; bi2 < feats.buildings.length; bi2++) if (feats.buildings[bi2].ruined && !need[feats.buildings[bi2].id]) have = true;
    if (have) { build(W.def); return; }
    // 3부 공장(act3.factory)이 무너졌으면 칸도 잔해
    var A3 = S().act3;
    if (A3 && A3.factory) need.factory = 1;
    for (var id2 in need) { var bb = bldById(id2); if (bb && !bb.ruined) ruinCells(bb); }
    // 건물 체력(저장됨). 옛 3부 임시 저장(act3.bhp)은 한 번 옮겨 옴
    if (!a.bhp) a.bhp = {};
    if (!a.bhpMig && A3 && A3.bhp) { for (var hk2 in A3.bhp) if (typeof A3.bhp[hk2] === 'number' && !(hk2 in a.bhp)) a.bhp[hk2] = A3.bhp[hk2]; a.bhpMig = 1; }
    for (var bi3 = 0; bi3 < feats.buildings.length; bi3++) { var b3 = feats.buildings[bi3]; b3.hpNow = (!b3.ruined && a.bhp[b3.id] > 0) ? Math.min(b3.hp, a.bhp[b3.id]) : (b3.ruined ? 0 : null); }
    refreshFlow();
    W.ver++;
    spawnCache = null;
  }
  // ---------------------------------------------------------------- 건물 부수기(3부: 옥상 미사일이 마을 건물을 무너뜨림)
  function bldById(id) { for (var i = 0; i < feats.buildings.length; i++) if (feats.buildings[i].id === id) return feats.buildings[i]; return null; }
  function bldInfo(b) {
    var cx = (b.x0 + b.x1) / 2, cy = (b.y0 + b.y1) / 2, d = districtAt(cx, cy);
    return { id: b.id, name: b.name, style: b.style, district: d ? d.id : null, rect: [b.x0, b.y0, b.x1 - 1, b.y1 - 1], height: b.floors * 1.5,
      floors: b.floors, hp: Math.max(0, b.hpNow == null ? b.hp : b.hpNow), maxHp: b.hp, state: b.ruined ? 'ruined' : (b.hpNow != null && b.hpNow < b.hp ? 'damaged' : 'intact'),
      room: roomById[b.id] ? b.id : null, cx: cx, cy: cy, nest: isNestB(b), nestable: b.nestable && !b.armored, spawns: bldSpawns(b).map(function (p) { return [p[0], p[1]]; }) };
  }
  // 칸: 건물·방 바닥·가구 → 잔해(r, 걸을 수 있음). 3부 문·바리케이드 칸은 그대로
  function ruinCells(b) {
    b.ruined = true;
    for (var y = b.y0; y < b.y1; y++) for (var x = b.x0; x < b.x1; x++) {
      if (!inTown(x, y)) continue;
      var c = getC(x, y);
      if (c === 'B' || c === 'i' || c === 'o') setC(x, y, 'r');
    }
    // 그 안 방은 없어짐(맨홀 칸은 잔해 위에 남음)
    for (var i = feats.rooms.length - 1; i >= 0; i--) {
      var rm = feats.rooms[i];
      if (rm.x0 >= b.x0 && rm.x1 <= b.x1 && rm.y0 >= b.y0 && rm.y1 <= b.y1) { rm.ruined = true; }
    }
    W.ruinVer = (W.ruinVer || 0) + 1;
    W.ruinLast = b.id;
  }
  // 둥지: setNest 로 켠 것 + 3부 상태(act3.nests, 죽은 것 act3.dead)
  function isNestB(b) {
    if (!b || b.ruined) return false;
    if (b.nest) return true;
    var A3 = S().act3;
    return !!(A3 && A3.nests && A3.nests.indexOf(b.id) >= 0 && !(A3.dead && A3.dead[b.id]));
  }
  function setNest(id, on) { var b = bldById(id); if (!b) return false; b.nest = !!on; spawnCache = null; return true; }
  // 건물 둘레의 걸을 수 있는 칸 중 3곳(문 쪽 먼저): 그 건물의 출몰 지점
  function bldSpawns(b) {
    if (b._sp && b._spV === W.ver) return b._sp;
    var c = [];
    for (var x = b.x0 - 1; x <= b.x1; x++) for (var y = b.y0 - 1; y <= b.y1; y++) {
      if (x >= b.x0 && x < b.x1 && y >= b.y0 && y < b.y1) continue;
      if (walkable(x, y) && flow[idx(x, y)] < INF) c.push([x, y, flow[idx(x, y)]]);
    }
    var out = [];
    if (c.length) {
      c.sort(function (p, q) { return p[2] - q[2]; });
      out.push(c[0]);
      if (c.length > 2) out.push(c[(c.length / 2) | 0]);
      if (c.length > 4) out.push(c[c.length - 1]);
    }
    b._sp = out; b._spV = W.ver;
    return out;
  }
  function nestSpawns() {
    var out = [];
    for (var i = 0; i < feats.buildings.length; i++) {
      var b = feats.buildings[i];
      if (!isNestB(b)) continue;
      var sp = bldSpawns(b);
      for (var j = 0; j < sp.length; j++) { var sd = sideAt(sp[j][0], sp[j][1]); if (sd) out.push([sp[j][0], sp[j][1], sd, b.id]); }
    }
    return out;
  }
  function zombiesNear(x, y, r, fl) {
    var zs = S().zombies || [], out = [];
    for (var i = 0; i < zs.length; i++) {
      var z = zs[i];
      if (z.state === 'dying' || ((z.fl | 0) !== (fl | 0))) continue;
      if (Math.hypot(z.x - x, z.y - y) <= r) out.push(z);
    }
    return out;
  }
  function destroyBuilding(id, opt) {
    var b = bldById(id);
    if (!b || b.ruined) return false;
    var a = st();
    a.ruin[id] = 1;
    if (a.bhp) delete a.bhp[id];
    b.hpNow = 0;
    ruinCells(b);
    // 안에·바로 옆에 있던 좀비는 깔림
    var killed = 0, zs = S().zombies || [];
    for (var i = 0; i < zs.length; i++) {
      var z = zs[i];
      if (z.state === 'dying' || (z.fl | 0) !== 0) continue;
      if (z.x >= b.x0 - 1 && z.x <= b.x1 + 1 && z.y >= b.y0 - 1 && z.y <= b.y1 + 1) {
        if (DD.Zombies && DD.Zombies.damage) { DD.Zombies.damage(z.id, 1e6, (opt && opt.source) || 'world'); killed++; }
      }
    }
    // 플레이어가 안에 있었다면 문 밖으로
    var s = S();
    if ((s.floor | 0) === 0 && s.px >= b.x0 && s.px < b.x1 && s.py >= b.y0 && s.py < b.y1 && DD.Player && DD.Player.takeDamage) { try { DD.Player.takeDamage(20); } catch (e) { } }
    refreshFlow(); W.ver++; spawnCache = null;
    if (DD.Bus) DD.Bus.emit('world:ruin', { id: id, x: (b.x0 + b.x1) / 2, y: (b.y0 + b.y1) / 2, rect: [b.x0, b.y0, b.x1 - 1, b.y1 - 1], killed: killed, height: b.floors * 1.5 });
    return { killed: killed };
  }
  function damageBuilding(id, dmg, x, y, opt) {
    var b = bldById(id);
    if (!b || b.ruined) return 0;
    if (b.armored) return b.hpNow == null ? b.hp : b.hpNow;
    if (b.hpNow == null) b.hpNow = b.hp;
    b.hpNow -= Math.max(0, +dmg || 0);
    var sa = st(); if (!sa.bhp) sa.bhp = {};
    if (b.hpNow > 0) sa.bhp[id] = Math.round(b.hpNow); else delete sa.bhp[id];
    if (DD.Bus) DD.Bus.emit('world:bdmg', { id: id, hp: Math.max(0, b.hpNow), maxHp: b.hp, x: x, y: y });
    if (b.hpNow <= 0) { destroyBuilding(id, opt); return 0; }
    return b.hpNow;
  }
  function buildingAt(x, y) {
    var cx = Math.floor(x), cy = Math.floor(y);
    for (var i = 0; i < feats.buildings.length; i++) { var b = feats.buildings[i]; if (!b.ruined && cx >= b.x0 && cx < b.x1 && cy >= b.y0 && cy < b.y1) return b.id; }
    return null;
  }
  function sync() { if (W.ready && S().world !== applied) apply(false); }

  // ---------------------------------------------------------------- 칸·충돌
  function cellOut(x, y) {
    if (!W.ready) return '#';
    sync();
    if (!inTown(x, y)) return '#';
    return CH[grid[idx(x, y)]] || '~';
  }
  function solid(x, y, who) {
    if (!W.ready || !inTown(x, y)) return true;
    sync();
    var c = CH[grid[idx(x, y)]];
    if (who === 'ray' || who === 'projectile') return !SHOT[c];
    if (c === 'x' && who === 'zombie') return false;   // 좀비는 바리케이드를 타고 넘는다(사람은 못 지나감)
    return !WALK[c];
  }
  function bulletPass(x, y) {
    if (!W.ready || !inTown(x, y)) return false;
    return !!SHOT[CH[grid[idx(x, y)]]];
  }
  function walkable(x, y) { return inTown(x, y) && !!WALK[CH[grid[idx(x, y)]]]; }
  function homeWalk(x, y) { return inHome(x, y) && DD.Map && DD.Map.isSolid && !DD.Map.isSolid(x, y, 'zombie', 0); }

  // ---------------------------------------------------------------- 흐름장(마을 → 집 입구)
  var hk = [], hd = [];
  function hpush(k, d) {
    var i = hk.length; hk.push(k); hd.push(d);
    while (i > 0) { var p = (i - 1) >> 1; if (hd[p] <= d) break; hk[i] = hk[p]; hd[i] = hd[p]; i = p; }
    hk[i] = k; hd[i] = d;
  }
  function hpop() {
    var top = hk[0], lk = hk.pop(), ld = hd.pop(), n = hk.length;
    if (n > 0) {
      var i = 0;
      for (;;) { var l = i * 2 + 1; if (l >= n) break; var r = l + 1, m = (r < n && hd[r] < hd[l]) ? r : l; if (hd[m] >= ld) break; hk[i] = hk[m]; hd[i] = hd[m]; i = m; }
      hk[i] = lk; hd[i] = ld;
    }
    return top;
  }
  var DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1]];
  function refreshFlow() {
    flow.fill(INF);
    hk.length = 0; hd.length = 0;
    // 시작: 집 지도와 맞닿은 걸을 수 있는 마을 칸(입구 골목 끝)
    for (var y = HOME[1] - 1; y <= HOME[3] + 1; y++) for (var x = HOME[0] - 1; x <= HOME[2] + 1; x++) {
      if (inHome(x, y) || !walkable(x, y)) continue;
      var touch = false;
      for (var d = 0; d < 4; d++) if (inHome(x + DIRS[d][0], y + DIRS[d][1])) touch = true;
      if (touch) { var k0 = idx(x, y); flow[k0] = 0; hpush(k0, 0); }
    }
    var guard = 0;
    while (hk.length && guard++ < 200000) {
      var kd = hd[0], k = hpop();
      if (kd > flow[k]) continue;
      var cx = (k % NW) + X0, cy = ((k / NW) | 0) + Y0;
      for (var j = 0; j < 4; j++) {
        var nx = cx + DIRS[j][0], ny = cy + DIRS[j][1];
        if (!inTown(nx, ny)) continue;
        var nk = idx(nx, ny), nc = CH[grid[nk]], nd = kd + 1;
        if (!WALK[nc]) { if (nc !== 'x') continue; nd = kd + 6; }
        if (nd < flow[nk]) { flow[nk] = nd; hpush(nk, nd); }
      }
    }
    W.flowCount = (W.flowCount || 0) + 1;
  }
  function flowAt(x, y) { var cx = Math.floor(x), cy = Math.floor(y); return inTown(cx, cy) ? flow[idx(cx, cy)] : INF; }
  // 다음 칸(가운데 좌표). 입구 끝 칸이면 집 지도 안 칸으로
  function nextStep(x, y, bias) {
    if (!W.ready) return null;
    sync();
    var cx = Math.floor(x), cy = Math.floor(y);
    if (!inTown(cx, cy)) return null;
    var here = flow[idx(cx, cy)];
    var b = bias | 0, j, nx, ny;
    if (here === 0) {
      for (j = 0; j < 4; j++) { var d0 = DIRS[(j + b) % 4]; nx = cx + d0[0]; ny = cy + d0[1]; if (homeWalk(nx, ny)) return { x: nx + 0.5, y: ny + 0.5, seg: null, heart: false, stair: null }; }
    }
    var best = here >= INF ? INF : here, bx = 0, by = 0, found = false;
    for (j = 0; j < 4; j++) {
      var dd = DIRS[(j + b) % 4]; nx = cx + dd[0]; ny = cy + dd[1];
      if (!inTown(nx, ny)) continue;
      var f = flow[idx(nx, ny)];
      if (f < best) { best = f; bx = nx; by = ny; found = true; }
    }
    if (!found) return null;
    return { x: bx + 0.5, y: by + 0.5, seg: null, heart: false, stair: null };
  }
  // 플레이어 안내: 흐름장을 따라 n 칸 앞(집 쪽) 지점
  function homeward(x, y, n) {
    var cx = Math.floor(x), cy = Math.floor(y);
    if (!inTown(cx, cy)) return null;
    if (flow[idx(cx, cy)] >= INF) return null;
    for (var s = 0; s < (n || 6); s++) {
      var f = flow[idx(cx, cy)];
      if (f === 0) {
        for (var j = 0; j < 4; j++) if (inHome(cx + DIRS[j][0], cy + DIRS[j][1])) return { x: cx + DIRS[j][0] * 2 + 0.5, y: cy + DIRS[j][1] * 2 + 0.5 };
        break;
      }
      var best = f, bx = cx, by = cy;
      for (var j2 = 0; j2 < 4; j2++) { var nx = cx + DIRS[j2][0], ny = cy + DIRS[j2][1]; if (!inTown(nx, ny)) continue; var g = flow[idx(nx, ny)]; if (g < best) { best = g; bx = nx; by = ny; } }
      if (bx === cx && by === cy) break;
      cx = bx; cy = by;
    }
    return { x: cx + 0.5, y: cy + 0.5 };
  }

  // ---------------------------------------------------------------- 방향·스폰
  function sideAt(x, y) {
    var rs = W.def ? W.def.regions : [];
    for (var i = 0; i < rs.length; i++) if (inRect(rs[i].rect, x, y)) return rs[i].side;
    return null;
  }
  function districtAt(x, y) {
    var cx = Math.floor(x), cy = Math.floor(y);
    if (!W.ready || !inTown(cx, cy)) return null;
    var di = distRegion[idx(cx, cy)];
    return di >= 0 ? districts[di] : null;
  }
  function isOpen(id) { return !!st().open[id]; }
  var spawnCache = null, spawnSrc = null, spawnKey = '';
  // 마을의 밤 출몰 지점: 구역 거리(열렸든 아니든 — 닫힌 곳은 바리케이드를 넘어옴)·건물 문 앞·맨홀·3부 문 앞
  function hasNests() { var A3 = S().act3; if (A3 && A3.nests && A3.nests.length) return true; for (var i = 0; i < feats.buildings.length; i++) if (feats.buildings[i].nest) return true; return false; }
  function nestKey() { var A3 = S().act3, k = ''; if (A3 && A3.nests) k = A3.nests.join(',') + '|' + Object.keys(A3.dead || {}).join(','); for (var i = 0; i < feats.buildings.length; i++) if (feats.buildings[i].nest) k += '+' + i; return k; }
  function spawnPoints(maxD) {
    sync();
    var out = [], seen = {};
    function add(x, y, kind) {
      if (!walkable(x, y)) return;
      var f = flow[idx(x, y)];
      if (f >= INF || f < 9 || f > maxD) return;
      var sd = sideAt(x, y); if (!sd) return;
      var k = x + ',' + y; if (seen[k]) return; seen[k] = 1;
      out.push({ x: x, y: y, side: sd, kind: kind, f: f });
    }
    function near(x, y, kind) {
      for (var r = 1; r <= 2; r++) for (var dy = -r; dy <= r; dy++) for (var dx = -r; dx <= r; dx++) if (walkable(x + dx, y + dy)) { add(x + dx, y + dy, kind); return; }
    }
    for (var i = 0; i < districts.length; i++) { var d = districts[i]; (d.spawns || []).forEach(function (p) { add(p[0], p[1], 'street'); }); }
    for (var j = 0; j < barriers.length; j++) { var b = barriers[j]; if (b.kind === 'gate') near((b.rect[0] + b.rect[2]) >> 1, (b.rect[1] + b.rect[3]) >> 1, 'gate'); }
    for (var r2 = 0; r2 < feats.rooms.length; r2++) add(feats.rooms[r2].out[0], feats.rooms[r2].out[1], 'door');
    var gr = grates();
    for (var g = 0; g < gr.length; g++) add(gr[g][0], gr[g][1], 'grate');
    return out;
  }
  // 맨홀(그림·출몰 공용): 찻길 칸 중 일정 간격
  var grateList = null;
  function grates() {
    if (grateList) return grateList;
    grateList = [];
    for (var y = Y0 + 2; y < Y0 + NH - 2; y++) for (var x = X0 + 2; x < X0 + NW - 2; x++) {
      if (getC(x, y) !== '_' || ((x * 7 + y * 13) % 41) !== 0) continue;
      var ok = true;
      for (var q = 0; q < grateList.length && ok; q++) if (Math.abs(grateList[q][0] - x) + Math.abs(grateList[q][1] - y) < 14) ok = false;
      if (ok) grateList.push([x, y]);
    }
    return grateList;
  }
  // map.js getSpawns: 열린 방향은 그 구역 거리의 지점들([x,y,side]), 아닌 방향은 원래 마당 가장자리 S 칸
  function spawnList(orig) {
    if (!W.ready) return orig;
    sync();
    var day = S().day | 0;
    if (day <= 3) return orig;          // 1~3일차는 예전 그대로(마당 가장자리)
    var key = W.ver + ':' + (day >= 8 ? 2 : 1);
    key += ':' + nestKey();
    if (spawnCache && spawnSrc === orig && spawnKey === key) return spawnCache;
    spawnKey = key;
    var bySide = {}, pts = spawnPoints(day >= 8 ? 56 : 44);
    for (var i = 0; i < pts.length; i++) (bySide[pts[i].side] || (bySide[pts[i].side] = [])).push([pts[i].x, pts[i].y, pts[i].side]);
    // 둥지가 정해져 있으면(3부): 살아 있는 둥지 건물 둘레에서만 나옴(무너진 둥지는 끊김). [x, y, side, 건물 id]
    var ns = nestSpawns();
    if (ns.length) {
      bySide = {};
      for (var n2 = 0; n2 < ns.length; n2++) (bySide[ns[n2][2]] || (bySide[ns[n2][2]] = [])).push(ns[n2]);
    }
    var out = [];
    for (var k = 0; k < (orig || []).length; k++) {
      var s = orig[k], sd = DD.Map && DD.Map.spawnSide ? DD.Map.spawnSide(s) : null;
      if (!bySide[sd]) out.push(s);
    }
    for (var side in bySide) out = out.concat(bySide[side]);
    spawnCache = out; spawnSrc = orig;
    return out;
  }
  // 거리(집 지도 밖)를 걸어오는 좀비는 빠르게: 늘어난 길만큼 도착이 늦어지지 않게(밤 밸런스 유지)
  var STREET_MUL = 1.7;
  function streetMul(z) {
    if (!z || (z.fl | 0) !== 0 || z.townSleeper) return 1;
    var cx = Math.floor(z.x), cy = Math.floor(z.y);
    if (inHome(cx, cy)) return 1;
    // 느린 좀비도 거리에서는 초당 1.9칸 이상(최대 3배)
    var sp = z.speed || 1;
    return Math.min(3, Math.max(STREET_MUL, 1.9 / sp));
  }

  // ---------------------------------------------------------------- 상호작용(바리케이드)
  function barrierNear(px, py, r) {
    var best = null, bd = r;
    for (var i = 0; i < barriers.length; i++) {
      var b = barriers[i];
      if (b.open) continue;
      var R = b.rect;
      var qx = Math.max(R[0], Math.min(R[2] + 1, px)), qy = Math.max(R[1], Math.min(R[3] + 1, py));
      var d = Math.hypot(qx - px, qy - py);
      if (d < bd) { bd = d; best = b; }
    }
    return best ? { b: best, d: bd } : null;
  }
  function interactTarget(px, py) {
    if (!W.ready) return null;
    var fl = S().floor | 0;
    var ln = (fl === 0 || fl === -1) ? linkNear(px, py, fl) : null;
    if (ln) return { kind: 'world', link: ln.l.id, d: ln.d * 0.5 };
    if (fl !== 0) return null;
    var n = barrierNear(px, py, 1.4);
    return n ? { kind: 'world', id: n.b.id, d: n.d } : null;
  }
  function barrierById(id) { for (var i = 0; i < barriers.length; i++) if (barriers[i].id === id) return barriers[i]; return null; }
  function fmt(n) { return String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ','); }
  function itemName(id) { var it = W.def && W.def.items && W.def.items[id]; return it || id; }
  // 지금 이 바리케이드를 치울 수 있나 → {ok, why, cost}
  function canOpen(b) {
    if (!b) return { ok: false, why: '' };
    if (b.kind === 'gate') return { ok: false, why: b.label || '굳게 잠긴 문이에요' };
    var d = dById[b.district]; if (!d) return { ok: false, why: '' };
    var s = S();
    if ((s.day || 1) < d.day) return { ok: false, why: d.day + '일차부터 치울 수 있어요' };
    if (d.need && !isOpen(d.need)) return { ok: false, why: '먼저 「' + (dById[d.need] ? dById[d.need].name : d.need) + '」을 여세요' };
    if (d.tool && !st().tools[d.tool]) return { ok: false, why: itemName(d.tool) + '가 필요해요' + (d.toolHint ? ' (' + d.toolHint + ')' : '') };
    var cost = costOf(d);
    if (s.state !== 'day') return { ok: false, why: '바리케이드는 낮에만 치울 수 있어요', cost: cost };
    if ((s.coins || 0) < cost) return { ok: false, why: '코인이 모자라요 (' + fmt(cost) + ')', cost: cost };
    return { ok: true, cost: cost };
  }
  function costOf(d) {
    var m = DD.Cfg && DD.Cfg.get ? (DD.Cfg.get('shopPrice') || 1) : 1;
    return Math.round(d.cost * m);
  }
  function toast(t, ms) { if (DD.Bus) DD.Bus.emit('toast', { text: t, duration: ms || 2200 }); }
  function banner(t, type, ms) { if (DD.UI && DD.UI.showBanner) DD.UI.showBanner(t, type || 'info', ms || 2800); else toast(t, ms); }
  function play(n) { if (DD.Audio && DD.Audio.play) { try { DD.Audio.play(n); } catch (e) { } } }
  function interact(t) {
    if (t && t.link) { for (var li = 0; li < links.length; li++) if (links[li].id === t.link) return useLink(links[li], S().floor | 0); return false; }
    var b = barrierById(t && t.id);
    if (!b) return false;
    var c = canOpen(b);
    if (!c.ok) { toast((b.kind === 'gate' ? '🔒 ' : '🚧 ') + c.why, 2000); play('deny'); return false; }
    if (DD.Economy && DD.Economy.spend) DD.Economy.spend(c.cost); else S().coins -= c.cost;
    openDistrict(b.district, true);
    play('purchase');
    return true;
  }
  function openDistrict(id, announce) {
    var d = dById[id]; if (!d) return;
    var a = st();
    if (a.open[id]) return;
    a.open[id] = 1;
    W._dirty = true; apply(false);
    if (announce) {
      banner('🚧 바리케이드를 치웠어요 — 「' + d.name + '」이 열렸어요! ' + (d.blurb || ''), 'info', 3600);
      later(1.2, function () { toast('⚠️ 오늘 밤부터 ' + sideKo(d.side) + ' 좀비는 이 거리로 걸어와요', 3000); });
    }
    if (S().state === 'day') spawnSleepers(d);
    if (DD.Bus) DD.Bus.emit('world:open', { district: id, side: d.side });
    saveSoon();
  }
  function setGate(id, open) {
    var b = barrierById(id); if (!b || b.kind !== 'gate') return false;
    var a = st();
    if (open) a.gates[id] = 1; else delete a.gates[id];
    W._dirty = true; apply(false);
    if (DD.Bus) DD.Bus.emit('world:gate', { id: id, open: !!open });
    saveSoon();
    return true;
  }
  function sideKo(s) { return { n: '북쪽', e: '동쪽', s: '남쪽', w: '서쪽' }[s] || ''; }
  function saveSoon() { var t = S().state; if ((t === 'day' || t === 'house' || t === 'shop') && DD.Save && DD.Save.save) { try { DD.Save.save(); } catch (e) { } } }

  // ---------------------------------------------------------------- 낮 좀비(잠든 좀비)
  function spawnSleepers(d) {
    if (!DD.Zombies || !DD.Zombies.spawnAt || !d.sleepers) return;
    for (var i = 0; i < d.sleepers.length; i++) {
      var q = d.sleepers[i];
      if (!walkable(q[1], q[2])) continue;
      var z = DD.Zombies.spawnAt(q[0], q[1] + 0.5, q[2] + 0.5, { instant: true });
      if (z) { z.guard = true; z.aggro = 6; z.reward = Math.round(z.reward * 0.5); z.townSleeper = true; }
    }
  }
  function townZombies() {
    var zs = S().zombies || [], n = 0;
    for (var i = 0; i < zs.length; i++) if (zs[i].townSleeper && zs[i].state !== 'dying') n++;
    return n;
  }

  // ---------------------------------------------------------------- 보급·기록
  function dailyRoll() {
    var s = S(), a = st();
    if (a.daily && a.daily.day === s.day) return;
    var spots = [];
    for (var i = 0; i < districts.length; i++) {
      var d = districts[i];
      if (!a.open[d.id] || !d.daily || !d.daily.length) continue;
      var p = d.daily[Math.floor(Math.random() * d.daily.length)];
      if (!walkable(p[0], p[1])) continue;
      var sp = { id: 'd' + s.day + '_' + d.id, x: p[0], y: p[1], coins: 40 + (s.day || 1) * 8, district: d.id };
      if (Math.random() < 0.3 && d.dailyAmmo) { sp.ammo = {}; sp.ammo[d.dailyAmmo[0]] = d.dailyAmmo[1]; }
      spots.push(sp);
    }
    a.daily = { day: s.day, spots: spots };
  }
  function lootList() { return (W.def && W.def.loot) || []; }
  function noteList() { return (W.def && W.def.notes) || []; }
  function noteById(id) { var L = noteList(); for (var i = 0; i < L.length; i++) if (L[i].id === id) return L[i]; return null; }
  function giveAmmo(am) {
    var parts = [];
    for (var k in am) {
      if (DD.Weapons && DD.Weapons.addAmmo) { try { DD.Weapons.addAmmo(k, am[k]); } catch (e) { } }
      else { var inv = S().inv; inv.ammo[k] = (inv.ammo[k] || 0) + am[k]; }
      var ad = DD.Data && DD.Data.ammo && DD.Data.ammo[k];
      parts.push((ad ? ad.name : k) + ' ' + am[k]);
    }
    if (DD.Bus) DD.Bus.emit('inventory:changed', {});
    return parts;
  }
  function pickups() {
    var s = S(), a = st();
    if ((s.floor | 0) !== 0) return;
    var px = s.px, py = s.py;
    if (inHome(Math.floor(px), Math.floor(py))) return;
    var L = lootList(), i, parts;
    for (i = 0; i < L.length; i++) {
      var c = L[i];
      if (a.got[c.id] || !a.open[c.district]) continue;
      if (Math.hypot(c.x + 0.5 - px, c.y + 0.5 - py) > (c.hidden ? 1.4 : 1.0)) continue;   // 숨긴 보물(세탁기 안)은 앞에 서면
      a.got[c.id] = 1;
      parts = [];
      if (c.coins) { if (DD.Economy) DD.Economy.add(c.coins); parts.push('🪙 ' + fmt(c.coins)); }
      if (c.ammo) parts = parts.concat(giveAmmo(c.ammo));
      if (c.item) { a.tools[c.item] = 1; parts.push('🧰 ' + itemName(c.item)); }
      W.ver++;
      if (c.label) banner(c.label + ' ' + parts.join(' · '), 'info', 4500);
      else banner('📦 보급 상자: ' + parts.join(' · ') + (c.item && c.itemUse ? ' — ' + c.itemUse : ''), 'info', 3200);
      play('buy');
      if (DD.Bus) DD.Bus.emit('world:loot', { id: c.id, x: c.x + 0.5, y: c.y + 0.5 });
      saveSoon();
    }
    var N = noteList();
    for (i = 0; i < N.length; i++) {
      var n = N[i];
      if (a.got[n.id] || !a.open[n.district]) continue;
      if (Math.hypot(n.x + 0.5 - px, n.y + 0.5 - py) > 1.0) continue;
      a.got[n.id] = 1;
      if (a.notes.indexOf(n.id) < 0) a.notes.push(n.id);
      W.ver++;
      showNote(n);
      play('ui');
      if (DD.Bus) DD.Bus.emit('world:note', { id: n.id });
      saveSoon();
    }
    var D = a.daily && a.daily.day === s.day ? a.daily.spots : null;
    if (D) for (i = D.length - 1; i >= 0; i--) {
      var q = D[i];
      if (Math.hypot(q.x + 0.5 - px, q.y + 0.5 - py) > 1.0) continue;
      D.splice(i, 1);
      parts = [];
      if (q.coins) { if (DD.Economy) DD.Economy.add(q.coins); parts.push('🪙 ' + fmt(q.coins)); }
      if (q.ammo) parts = parts.concat(giveAmmo(q.ammo));
      W.ver++;
      toast('🎒 오늘의 보급: ' + parts.join(' · '), 2200);
      play('buy');
      saveSoon();
    }
  }
  function showNote(n) {
    if (DD.UI && DD.UI.coach) DD.UI.coach('wn_' + n.id, '📄 ' + n.title, n.text, 14000, { always: true });
    else toast('📄 ' + n.title, 3000);
  }

  // ---------------------------------------------------------------- 매 스텝
  var tickT = 0, warnDay = -1, lastDist = null, hintKey = '';
  function update(dt) {
    if (!W.ready) return;
    sync();
    runTimers(dt);
    var s = S();
    if (s.state !== 'day' && s.state !== 'night') { showHint(null); return; }
    var fl0 = s.floor | 0;
    if (fl0 === -1) { tickT -= dt; if (tickT <= 0) { tickT = 0.15; var lu = linkNear(s.px, s.py, -1); showHint(lu ? { link: lu.l } : null); } return; }
    // 낮에 잠든 좀비가 있으면 좀비도 움직인다(2부가 켜져 있으면 act2.js 가 이미 돌림)
    if (s.state === 'day') {
      var nz = townZombies();
      if (nz && !s.act2 && DD.Zombies) { if (DD.Zombies.setDayRun) DD.Zombies.setDayRun(true); if (DD.Zombies.update) DD.Zombies.update(dt); }
      else if (!nz && !s.act2 && DD.Zombies && DD.Zombies.setDayRun) DD.Zombies.setDayRun(false);
    }
    tickT -= dt;
    if (tickT > 0) return;
    tickT = 0.15;
    pickups();
    if (feats && feats.rooms.length) roomSleepers(s);
    var outside = (s.floor | 0) === 0 && !inHome(Math.floor(s.px), Math.floor(s.py));
    // 구역 들어감
    var d = outside ? districtAt(s.px, s.py) : null;
    if (d !== lastDist) {
      lastDist = d;
      if (d && isOpen(d.id)) {
        var a = st();
        if (!a.seen[d.id]) { a.seen[d.id] = 1; banner('📍 ' + d.name + ' — ' + (d.blurb || '상자와 기록을 찾아보세요'), 'info', 3000); }
        else toast('📍 ' + d.name, 1200);
        if (DD.Bus) DD.Bus.emit('world:enter', { district: d.id });
      }
    }
    // 밤이 가까우면(낮 25초) 밖에 있을 때 집으로 안내
    var late = s.state === 'day' && (s.timeLeft || 0) <= 25;
    if (outside && late && warnDay !== s.day) { warnDay = s.day; banner('🌆 곧 밤이에요! 노란 화살표를 따라 집으로 돌아가세요', 'danger', 3200); }
    if (outside && (late || s.state === 'night')) {
      var g = homeward(s.px, s.py, 7);
      if (g) s.guideTarget = { x: g.x, y: g.y, world: true };
    } else if (s.guideTarget && s.guideTarget.world) s.guideTarget = null;
    // 바리케이드 안내 문구
    var lk = fl0 === 0 ? linkNear(s.px, s.py, 0) : null;
    var near = outside ? barrierNear(s.px, s.py, 2.2) : null;
    showHint(lk ? { link: lk.l } : near ? near.b : null);
  }
  function showHint(b) {
    var el = hintEl();
    if (!el) return;
    var key = '';
    var html = '';
    if (b && b.link) {
      var pre0 = (document.body && document.body.classList.contains('touch')) ? '🔧 버튼' : '<b>E</b>';
      var up = (S().floor | 0) < 0;
      html = linkOpen(b.link) ? '🪜 ' + esc(b.link.name) + ' — ' + pre0 + (up ? ' 로 지상(마을)으로 올라가기' : ' 로 지하 통로로 내려가기')
        : '🪜 ' + esc(b.link.name) + ' — 지하 통로가 아직 막혀 있어요';
      key = 'L' + b.link.id + html;
    } else if (b) {
      var c = canOpen(b), d = dById[b.district];
      var pre = (document.body && document.body.classList.contains('touch')) ? '🔧 버튼' : '<b>E</b>';
      if (b.kind === 'gate') html = '🔒 ' + esc(b.label || '잠긴 문');
      else if (c.ok) html = '🚧 「' + esc(d.name) + '」 바리케이드 — ' + pre + ' 로 치우기 · 🪙 ' + fmt(c.cost);
      else html = '🚧 「' + esc(d ? d.name : '') + '」 바리케이드 — ' + esc(c.why) + (c.cost && c.why.indexOf('코인') < 0 ? ' · 🪙 ' + fmt(c.cost) : '');
      key = b.id + html;
    }
    if (key === hintKey) return;
    hintKey = key;
    el.innerHTML = html;
    el.classList.toggle('on', !!html);
  }
  function esc(t) { return String(t).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  var hintNode = null;
  function hintEl() {
    if (hintNode) return hintNode;
    if (typeof document === 'undefined' || !document.body) return null;
    hintNode = document.createElement('div');
    hintNode.id = 'world-hint';
    var host = document.getElementById('hud-container') || document.body;
    host.appendChild(hintNode);
    return hintNode;
  }

  // 게임 시간 예약
  var timers = [];
  function later(sec, fn) { timers.push({ t: sec, fn: fn }); }
  function runTimers(dt) {
    for (var i = timers.length - 1; i >= 0; i--) {
      timers[i].t -= dt;
      if (timers[i].t <= 0) { var f = timers[i].fn; timers.splice(i, 1); try { f(); } catch (e) { if (window.console) console.warn('[world]', e); } }
    }
  }

  // ---------------------------------------------------------------- 하루
  function onDayStart() {
    if (!W.ready) return;
    sync();
    var s = S(), a = st();
    lastDist = null;
    if ((s.day || 1) >= 4) dailyRoll();
    // 처음 열 수 있는 날 아침: 한 번 안내
    for (var i = 0; i < districts.length; i++) {
      var d = districts[i];
      if (d.tier === 1 && s.day === d.day && !a.open[d.id] && !a.seen['hint_' + d.id]) {
        a.seen['hint_' + d.id] = 1;
        later(2.2, (function (dd) { return function () {
          banner('🗺️ ' + sideKo(dd.side) + ' 골목 바리케이드를 치울 수 있어요 — 「' + dd.name + '」 (🪙 ' + fmt(costOf(dd)) + ')', 'info', 3600);
        }; })(d));
        break;
      }
    }
    // 열린 구역마다 잠든 좀비 조금(보급을 지킴)
    for (var j = 0; j < districts.length; j++) {
      var dj = districts[j];
      if (!a.open[dj.id] || !dj.sleepers || !dj.sleepers.length) continue;
      var q = dj.sleepers[(s.day + j) % dj.sleepers.length];
      if (DD.Zombies && walkable(q[1], q[2])) {
        var z = DD.Zombies.spawnAt(q[0], q[1] + 0.5, q[2] + 0.5, { instant: true });
        if (z) { z.guard = true; z.aggro = 6; z.reward = Math.round(z.reward * 0.5); z.townSleeper = true; }
      }
    }
    W.ver++;
  }
  function onNightStart() {
    // 낮 탐사 좀비는 사라진다(밤 마릿수·밸런스 그대로)
    var s = S();
    if (s.zombies && s.zombies.length) s.zombies = s.zombies.filter(function (z) { return !z.townSleeper; });
    if (DD.Zombies && DD.Zombies.setDayRun && !s.act2) DD.Zombies.setDayRun(false);
    hintKey = '';
  }

  function init() {
    if (!W.ready && W.def) build(W.def);
    if (W._inited) return;
    W._inited = true;
    hookAct2();
    testHelpers();
    if (!DD.Bus) return;
    DD.Bus.on('day:start', onDayStart);
    DD.Bus.on('night:start', onNightStart);
  }

  // 2부 방송탑을 지상 마을로(정의에 act2Tower 가 있을 때만)
  function hookAct2() {
    var t = W.def && W.def.act2Tower;
    if (!t || !DD.Act2 || !DD.Act2.setTowerSite) return;
    var o = {}; for (var k in t) if (k !== 'district') o[k] = t[k];
    var dist = t.district;
    o.open = function () { return dist ? isOpen(dist) : true; };
    try { DD.Act2.setTowerSite(o); } catch (e) { if (window.console) console.warn('world act2 hook', e); }
  }
  // ?test=1 일 때만: __zh.test.world.*
  function testHelpers() {
    var zt = window.__zh && window.__zh.test;
    if (!zt) return;
    zt.world = {
      list: function () { return districts.map(function (d) { return d.id + ' ' + d.name + (isOpen(d.id) ? ' (열림)' : ''); }); },
      open: function (id) { openDistrict(id, true); return isOpen(id); },
      openAll: function () { districts.forEach(function (d) { openDistrict(d.id, true); }); return true; },
      tools: function () { var s = st(); for (var k in (W.def.items || {})) s.tools[k] = 1; W.ver++; return s.tools; },
      gate: function (id, on) { setGate(id, on !== false); return true; },
      tp: function (id) {
        var p = W.place(id), d = dById[id], s = DD.State, xy = null;
        if (p) xy = [p.x + 0.5, p.y + 0.5];
        else if (d && d.spawns && d.spawns[0]) xy = [d.spawns[0][0] + 0.5, d.spawns[0][1] + 0.5];
        else if (id === 'home') xy = [16.5, 16.5];
        if (!xy) return 'places: ' + Object.keys(W.places()).join(',') + ' / districts: ' + districts.map(function (q) { return q.id; }).join(',');
        // 장소에 건물이 있으면: 건물 밖 탁 트인 길 위, 건물을 바라보는 자리로(벽 코앞·언덕 너머 X)
        var bd = null, fb = (feats && feats.buildings) || [];
        for (var bi = 0; bi < fb.length && p; bi++) {
          var B = fb[bi];
          if (B.id === id || (p.x >= B.x0 && p.x < B.x1 && p.y >= B.y0 && p.y < B.y1)) { bd = B; if (B.id === id) break; }
        }
        if (bd) {
          var cx = (bd.x0 + bd.x1) / 2, cy = (bd.y0 + bd.y1) / 2, bestS = -1e9, bxy = null;
          for (var gy = bd.y0 - 14; gy < bd.y1 + 14; gy++) for (var gx = bd.x0 - 14; gx < bd.x1 + 14; gx++) {
            if (!walkable(gx, gy)) continue;
            var ex = Math.max(bd.x0 - gx, 0, gx - (bd.x1 - 1)), ey = Math.max(bd.y0 - gy, 0, gy - (bd.y1 - 1)), ed = Math.max(ex, ey);
            if (ed < 4 || ed > 12) continue;
            var open = 0;
            for (var oy = -2; oy <= 2; oy++) for (var ox = -2; ox <= 2; ox++) if (walkable(gx + ox, gy + oy)) open++;
            if (open < 18) continue;
            // 건물까지 시야: 사이 칸이 다 길(막힘 없이 건물 벽에 닿음)
            var ang = Math.atan2(cy - (gy + 0.5), cx - (gx + 0.5)), clear = true;
            for (var st2 = 1; st2 < 30; st2++) {
              var qx = Math.floor(gx + 0.5 + Math.cos(ang) * st2 * 0.5), qy = Math.floor(gy + 0.5 + Math.sin(ang) * st2 * 0.5);
              if (qx >= bd.x0 && qx < bd.x1 && qy >= bd.y0 && qy < bd.y1) break;
              if (!walkable(qx, qy)) { clear = false; break; }
            }
            if (!clear) continue;
            var sc = open * 3 - Math.abs(ed - 6) * 4;
            if (sc > bestS) { bestS = sc; bxy = [gx + 0.5, gy + 0.5]; }
          }
          if (bxy) {
            xy = bxy;
            s.dir = Math.atan2(cy - xy[1], cx - xy[0]);
            if (DD.Player && DD.Player.state && 'dir' in DD.Player.state) DD.Player.state.dir = s.dir;
          }
        }
        if (p && !walkable(Math.floor(xy[0]), Math.floor(xy[1]))) {
          for (var r = 1; r < 6 && !walkable(Math.floor(xy[0]), Math.floor(xy[1])); r++)
            for (var a = 0; a < 8; a++) { var nx = p.x + Math.round(Math.cos(a * 0.785) * r), ny = p.y + Math.round(Math.sin(a * 0.785) * r); if (walkable(nx, ny)) { xy = [nx + 0.5, ny + 0.5]; break; } }
        }
        s.px = xy[0]; s.py = xy[1]; s.floor = 0;
        if (DD.Player && DD.Player.state) { var P = DD.Player.state; if ('x' in P) { P.x = xy[0]; P.y = xy[1]; } }
        return xy;
      }
    };
  }

  // ---------------------------------------------------------------- 그림·지도 도우미
  function regionCells() { return { x0: X0, y0: Y0, w: NW, h: NH }; }
  // 미니맵 바탕(1칸 = 1px, 집 지도 자리는 투명)
  var mmBase = null, mmKey = '';
  var MMCOL = { '_': '#3a3d44', '=': '#6f6a60', 'g': '#2d5a22', 'd': '#6b5536', 'p': '#55524c', 'b': '#7a746a', 'w': '#1f4a78',
    'B': '#a89a86', 'h': '#3f5a2c', 'c': '#8a4040', 't': '#244a1c', 'o': '#7a6a50', 'v': '#ffd23f', 'x': '#ff7a2a', 'G': '#ff3b3b',
    'R': '#5a5048', 'a': '#24402a', '~': '#1a2216', 'i': '#8a7458', 'r': '#6a5e50' };
  function minimapBase() {
    if (!W.ready || typeof document === 'undefined') return null;
    var key = W.ver + ':' + W.gridVer;
    if (mmBase && mmKey === key) return mmBase;
    var c = mmBase || document.createElement('canvas');
    c.width = NW; c.height = NH;
    var g = c.getContext('2d');
    var img = g.createImageData(NW, NH), D = img.data, a = st();
    var lockDim = {};
    for (var i = 0; i < districts.length; i++) lockDim[i] = !a.open[districts[i].id];
    for (var y = 0; y < NH; y++) for (var x = 0; x < NW; x++) {
      var wx = x + X0, wy = y + Y0, o = (y * NW + x) * 4;
      if (inHome(wx, wy)) { D[o + 3] = 0; continue; }
      var k = y * NW + x, col = MMCOL[CH[grid[k]]] || '#1a2216';
      var r = parseInt(col.substr(1, 2), 16), gg = parseInt(col.substr(3, 2), 16), bb = parseInt(col.substr(5, 2), 16);
      var di = distRegion[k];
      if (di >= 0 && lockDim[di]) { r = r * 0.45 + 10; gg = gg * 0.45 + 10; bb = bb * 0.45 + 14; }
      D[o] = r; D[o + 1] = gg; D[o + 2] = bb; D[o + 3] = 255;
    }
    g.putImageData(img, 0, 0);
    mmBase = c; mmKey = key;
    return c;
  }
  // 미니맵 보기 범위: 집 지도 안이면 지금처럼(32칸), 밖이면 플레이어 중심 64칸
  function minimapView(px, py, fl) {
    if (!W.ready || (fl | 0) !== 0 || inHome(Math.floor(px), Math.floor(py))) return { x0: 0, y0: 0, n: 32, town: false };
    var n = 64;
    var x0 = Math.max(X0, Math.min(X0 + NW - n, px - n / 2)), y0 = Math.max(Y0, Math.min(Y0 + NH - n, py - n / 2));
    return { x0: x0, y0: y0, n: n, town: true };
  }
  // 미니맵 위 덧그림: 보급·기록·바리케이드·집 방향(ui.js drawMinimap 이 부름)
  function drawMinimapOver(x, v, Wpx, tnow) {
    if (!W.ready) return;
    var sc = Wpx / v.n, a = st(), s = S();
    function P(wx, wy) { return [(wx - v.x0) * sc, (wy - v.y0) * sc]; }
    var i, p;
    if (v.town) {
      // 보급(노랑)·기록(흰색)
      var L = lootList();
      for (i = 0; i < L.length; i++) { var c = L[i]; if (c.hidden || a.got[c.id] || !a.open[c.district]) continue; p = P(c.x + 0.5, c.y + 0.5); x.fillStyle = '#ffd23f'; x.fillRect(p[0] - 2, p[1] - 2, 4, 4); }
      var N = noteList();
      for (i = 0; i < N.length; i++) { var n = N[i]; if (a.got[n.id] || !a.open[n.district]) continue; p = P(n.x + 0.5, n.y + 0.5); x.fillStyle = '#ffffff'; x.fillRect(p[0] - 1.5, p[1] - 2, 3, 4); }
      var D = a.daily && a.daily.day === s.day ? a.daily.spots : [];
      for (i = 0; i < D.length; i++) { p = P(D[i].x + 0.5, D[i].y + 0.5); x.fillStyle = '#9cff6a'; x.fillRect(p[0] - 1.5, p[1] - 1.5, 3, 3); }
      // 집 표시(보이면 집 모양, 안 보이면 가장자리 화살표)
      var hx = 16, hy = 16;
      p = P(hx, hy);
      var m = 7;
      if (p[0] < m || p[1] < m || p[0] > Wpx - m || p[1] > Wpx - m) {
        var cx = Wpx / 2, cy = Wpx / 2, ang = Math.atan2(p[1] - cy, p[0] - cx);
        var ex = cx + Math.cos(ang) * (Wpx / 2 - 9), ey = cy + Math.sin(ang) * (Wpx / 2 - 9);
        x.save(); x.translate(ex, ey); x.rotate(ang);
        x.fillStyle = '#7cff9a'; x.strokeStyle = '#003a10'; x.lineWidth = 1.5;
        x.beginPath(); x.moveTo(7, 0); x.lineTo(-4, -5); x.lineTo(-4, 5); x.closePath(); x.fill(); x.stroke();
        x.restore();
        x.font = 'bold 10px sans-serif'; x.fillStyle = '#7cff9a'; x.textAlign = 'center';
        x.fillText('🏠', ex - Math.cos(ang) * 12, ey - Math.sin(ang) * 12 + 4);
      }
    }
  }
  // 마을 전체 지도(미니맵을 누르면)
  var mapPanel = null;
  function openMap() {
    if (!W.ready || typeof document === 'undefined') return;
    if (!mapPanel) {
      mapPanel = document.createElement('div');
      mapPanel.id = 'world-map';
      mapPanel.innerHTML = '<div class="wm-card"><div class="wm-head"><b>🗺️ ' + esc(W.def.name || '마을') + ' 지도</b><span><button class="btn wm-z" type="button">🔍 x1</button> <button class="btn wm-x" type="button">닫기</button></span></div>' +
        '<div class="wm-body"><div class="wm-cvw"><canvas class="wm-cv"></canvas></div><div class="wm-side"><div class="wm-list"></div><div class="wm-notes"></div></div></div></div>';
      document.body.appendChild(mapPanel);
      mapPanel.querySelector('.wm-x').addEventListener('click', closeMap);
      // 확대: 🔍 단추(x1→x2→x3) · 휠 · 두 손가락 벌리기
      var cvw = mapPanel.querySelector('.wm-cvw');
      mapPanel.querySelector('.wm-z').addEventListener('click', function () { setMapZoom(mapZoom >= 3 ? 1 : mapZoom + 1); });
      cvw.addEventListener('wheel', function (e) { e.preventDefault(); setMapZoom(mapZoom * (e.deltaY < 0 ? 1.25 : 0.8)); }, { passive: false });
      var pinch0 = 0, pz0 = 1;
      var pd = function (e) { var a = e.touches[0], b = e.touches[1]; return Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY); };
      cvw.addEventListener('touchstart', function (e) { if (e.touches.length === 2) { pinch0 = pd(e); pz0 = mapZoom; } }, { passive: true });
      cvw.addEventListener('touchmove', function (e) { if (e.touches.length === 2 && pinch0 > 0) { e.preventDefault(); setMapZoom(pz0 * pd(e) / pinch0, true); } }, { passive: false });
      cvw.addEventListener('touchend', function (e) { if (e.touches.length < 2 && pinch0 > 0) { pinch0 = 0; setMapZoom(mapZoom); } }, { passive: true });
      mapPanel.addEventListener('click', function (e) { if (e.target === mapPanel) closeMap(); });
      mapPanel.querySelector('.wm-notes').addEventListener('click', function (e) {
        var t = e.target && e.target.closest ? e.target.closest('[data-note]') : null;
        if (t) { var n = noteById(t.getAttribute('data-note')); if (n) showNote(n); }
      });
    }
    mapPanel.classList.add('on');
    W.mapOpen = true;
    setMapZoom(mapZoom);
  }
  var mapZoom = 1;
  function setMapZoom(z, noDraw) {
    mapZoom = Math.max(1, Math.min(4, z || 1));
    if (!mapPanel) return;
    var cv = mapPanel.querySelector('.wm-cv'), cvw = mapPanel.querySelector('.wm-cvw');
    var fx = cvw.scrollWidth ? (cvw.scrollLeft + cvw.clientWidth / 2) / cvw.scrollWidth : 0.5, fy = cvw.scrollHeight ? (cvw.scrollTop + cvw.clientHeight / 2) / cvw.scrollHeight : 0.5;
    cv.style.width = (mapZoom * 100) + '%';
    mapPanel.querySelector('.wm-z').textContent = '🔍 x' + (Math.round(mapZoom * 10) / 10);
    if (!noDraw) drawBigMap();
    cvw.scrollLeft = fx * cvw.scrollWidth - cvw.clientWidth / 2; cvw.scrollTop = fy * cvw.scrollHeight - cvw.clientHeight / 2;
  }
  function closeMap() { if (mapPanel) mapPanel.classList.remove('on'); W.mapOpen = false; }
  function drawBigMap() {
    var cv = mapPanel.querySelector('.wm-cv'), K = 4;
    cv.width = NW * K; cv.height = NH * K;
    // 글자 크기: 화면에 보이는 크기(CSS px) 기준 → 캔버스 px 로(작은 폰에서도 읽히게)
    var FS = cv.width / Math.max(60, cv.getBoundingClientRect().width || cv.width);
    var g = cv.getContext('2d');
    g.imageSmoothingEnabled = false;
    g.fillStyle = '#0d120c'; g.fillRect(0, 0, cv.width, cv.height);
    var mb = minimapBase();
    if (mb) g.drawImage(mb, 0, 0, NW * K, NH * K);
    // 집
    g.fillStyle = '#3a2a1a'; g.fillRect((0 - X0) * K, (0 - Y0) * K, 32 * K, 32 * K);
    g.fillStyle = '#e8d9b8'; g.fillRect((12 - X0) * K, (12 - Y0) * K, 8 * K, 8 * K);
    var a = st(), s = S(), i;
    var lbls = [];
    var lblR = function (g2, t, x, y, h) { var w = g2.measureText(t).width + 4 * FS; return [x - w / 2, y - h / 2, x + w / 2, y + h / 2]; };
    var lblHit = function (g2, t, x, y, h) { var r = lblR(g2, t, x, y, h); for (var q = 0; q < lbls.length; q++) { var o = lbls[q]; if (r[0] < o[2] && r[2] > o[0] && r[1] < o[3] && r[3] > o[1]) return true; } return false; };
    var lblBox = function (g2, t, x, y, h) { lbls.push(lblR(g2, t, x, y, h)); };
    // 캔버스 밖으로 잘리지 않게(오른쪽 끝 '국도 …' 등)
    var clampX = function (g2, t, x) { var hw = g2.measureText(t).width / 2 + 3 * FS; return Math.max(hw, Math.min(cv.width - hw, x)); };
    var dNames = [];
    var dupName = function (t) { var k = t.replace(/\s+/g, ''); for (var q = 0; q < dNames.length; q++) if (dNames[q] === k || dNames[q].indexOf(k) >= 0 || k.indexOf(dNames[q]) >= 0) return true; return false; };
    g.textAlign = 'center'; g.textBaseline = 'middle';
    // 구역 이름
    for (i = 0; i < districts.length; i++) {
      var d = districts[i], r = d.label || d.rects[0];
      var lx = ((r[0] + r[2]) / 2 - X0) * K, ly = ((r[1] + r[3]) / 2 - Y0) * K;
      var open = !!a.open[d.id];
      g.font = 'bold ' + Math.round((d.tier === 1 ? 14 : 13) * FS) + 'px sans-serif';
      g.lineWidth = 3 * FS; g.strokeStyle = 'rgba(0,0,0,0.75)';
      var t = (open ? '' : '🔒 ') + d.name;
      dNames.push(d.name.replace(/\s+/g, ''));
      lx = clampX(g, t, lx);
      lblBox(g, t, lx, ly, 14 * FS);
      g.strokeText(t, lx, ly); g.fillStyle = open ? '#fff6d8' : '#a8a8a8'; g.fillText(t, lx, ly);
      if (!open) { g.font = Math.round(10.5 * FS) + 'px sans-serif'; var sub = d.day + '일차~ · 🪙' + fmt(costOf(d)) + (d.tool ? ' · ' + itemName(d.tool) : ''); var sx = clampX(g, sub, lx); g.strokeText(sub, sx, ly + 14 * FS); g.fillStyle = '#cfcfcf'; g.fillText(sub, sx, ly + 14 * FS); }
    }
    // 장소
    var P = W.def.places || {};
    g.font = 'bold ' + Math.round(11 * FS) + 'px sans-serif';
    for (var pk in P) {
      var pl = P[pk]; if (!pl.label) continue;
      var x = (pl.x - X0) * K, y = (pl.y - Y0) * K;
      g.fillStyle = pl.exit ? '#ff6b6b' : '#7cc6ff'; g.beginPath(); g.arc(x, y, 3.5 * FS, 0, Math.PI * 2); g.fill();
      // 이름이 겹치면 점 아래로 옮겨 보고, 그래도 겹치면 이름은 생략(점만)
      if (dupName(pl.label)) continue;   // 구역 이름과 같은 장소 이름(한빛초등학교·한빛천 다리)은 한 번만
      var ly2 = y - 9 * FS, lx2 = clampX(g, pl.label, x);
      if (lblHit(g, pl.label, lx2, ly2, 12 * FS)) { ly2 = y + 10 * FS; if (lblHit(g, pl.label, lx2, ly2, 12 * FS)) continue; }
      lblBox(g, pl.label, lx2, ly2, 12 * FS);
      g.strokeStyle = 'rgba(0,0,0,0.8)'; g.lineWidth = 2.5 * FS; g.strokeText(pl.label, lx2, ly2); g.fillStyle = '#e8f4ff'; g.fillText(pl.label, lx2, ly2);
    }
    // 보급·기록
    var L = lootList();
    for (i = 0; i < L.length; i++) if (!L[i].hidden && !a.got[L[i].id] && a.open[L[i].district]) { g.fillStyle = '#ffd23f'; g.fillRect((L[i].x - X0) * K - 3, (L[i].y - Y0) * K - 3, 7, 7); }
    var N = noteList();
    for (i = 0; i < N.length; i++) if (!a.got[N[i].id] && a.open[N[i].district]) { g.fillStyle = '#ffffff'; g.fillRect((N[i].x - X0) * K - 2, (N[i].y - Y0) * K - 3, 5, 7); }
    // 플레이어
    g.save(); g.translate((s.px - X0) * K, (s.py - Y0) * K); g.rotate(s.dir || 0); g.scale(Math.max(1, FS * 0.7), Math.max(1, FS * 0.7));
    g.fillStyle = '#fff'; g.strokeStyle = '#000'; g.lineWidth = 2;
    g.beginPath(); g.moveTo(10, 0); g.lineTo(-6, -6); g.lineTo(-3, 0); g.lineTo(-6, 6); g.closePath(); g.fill(); g.stroke();
    g.restore();
    // 목록
    var list = '<div class="wm-t">구역</div>';
    for (i = 0; i < districts.length; i++) {
      var dd = districts[i], op = !!a.open[dd.id];
      list += '<div class="wm-row' + (op ? ' open' : '') + '">' + (op ? '✅ ' : '🔒 ') + esc(dd.name) + ' <small>' + sideKo(dd.side) + (op ? '' : ' · ' + dd.day + '일차~ · 🪙' + fmt(costOf(dd)) + (dd.tool ? ' · ' + esc(itemName(dd.tool)) + (a.tools[dd.tool] ? ' ✔' : '') : '')) + '</small></div>';
    }
    mapPanel.querySelector('.wm-list').innerHTML = list;
    var nl = '<div class="wm-t">주운 기록 ' + a.notes.length + '/' + N.length + '</div>';
    for (i = 0; i < a.notes.length; i++) { var nn = noteById(a.notes[i]); if (nn) nl += '<button type="button" class="wm-note" data-note="' + esc(nn.id) + '">📄 ' + esc(nn.title) + '</button>'; }
    mapPanel.querySelector('.wm-notes').innerHTML = nl;
  }
  function wireMinimap() {
    if (typeof document === 'undefined') return;
    var mm = document.getElementById('minimap');
    if (!mm || mm._worldWired) return;
    mm._worldWired = true;
    mm.addEventListener('click', function (e) { e.preventDefault(); openMap(); });
    mm.addEventListener('touchend', function (e) { e.preventDefault(); openMap(); });
    document.addEventListener('keydown', function (e) {
      if (e.code === 'KeyM' && !e.repeat) { var st0 = S().state; if (st0 === 'day' || st0 === 'night') { if (W.mapOpen) closeMap(); else openMap(); } }
      else if (e.code === 'Escape' && W.mapOpen) closeMap();
    });
  }
  if (typeof document !== 'undefined') {
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', wireMinimap); else wireMinimap();
  }

  // ---------------------------------------------------------------- 공개
  W.define = define;
  W.use = use;
  W.init = init;
  W.update = update;
  W.inTown = function (x, y) { return W.ready && inTown(x, y); };
  W.inHome = function (x, y) { return inHome(Math.floor(x), Math.floor(y)); };
  W.cellOut = cellOut;
  W.cell = getC;
  W.solid = solid;
  W.bulletPass = bulletPass;
  W.walkable = walkable;
  W.nextStep = nextStep;
  W.flowAt = flowAt;
  W.homeward = homeward;
  W.sideAt = sideAt;
  W.districtAt = districtAt;
  W.districts = function () { return districts; };
  W.district = function (id) { return dById[id] || null; };
  W.isOpen = isOpen;
  W.canOpen = function (id) { return canOpen(barrierById(id)); };
  W.barriers = function () { return barriers; };
  W.spawnList = spawnList;
  W.streetMul = streetMul;
  W.interactTarget = interactTarget;
  W.interact = interact;
  W.openDistrict = function (id) { openDistrict(id, true); };
  W.setGate = setGate;
  W.gateOpen = function (id) { return !!st().gates[id]; };
  W.place = function (id) {
    var p = W.def && W.def.places && W.def.places[id];
    if (!p) return null;
    return { x: p.x, y: p.y, district: p.district || null, open: p.district ? isOpen(p.district) : true, label: p.label || '', gate: p.gate || null };
  };
  W.places = function () { return (W.def && W.def.places) || {}; };
  W.features = function () { return feats; };
  W.links = function () { return links; };
  // 3부 건물 부수기 API
  W.buildings = function () { if (!feats) return []; sync(); return feats.buildings.map(bldInfo); };
  W.building = function (id) { if (!feats) return null; sync(); var b = bldById(id); return b ? bldInfo(b) : null; };
  W.buildingAt = buildingAt;
  W.damageBuilding = damageBuilding;
  W.destroyBuilding = destroyBuilding;
  W.zombiesNear = zombiesNear;
  W.setNest = setNest;
  W.isNest = function (id) { return isNestB(bldById(id)); };
  W.nestSpawns = function () { return W.ready ? nestSpawns() : []; };
  W.buildingSpawns = function (id) { var b = bldById(id); return b ? bldSpawns(b).map(function (p) { return [p[0], p[1]]; }) : []; };
  W.linkOpen = linkOpen;
  W.rooms = function () { return feats ? feats.rooms : []; };
  W.room = function (id) { return roomById[id] || null; };
  W.grates = grates;
  W.spawnPoints = function (maxD) { return W.ready ? spawnPoints(maxD || 56) : []; };
  W.bounds = function () { return regionCells(); };
  W.loot = lootList;
  W.notes = noteList;
  W.noteById = noteById;
  W.state = st;
  W.fresh = fresh;
  W.sanitize = sanitize;
  W.pack = pack;
  W.unpack = unpack;
  W.minimapBase = minimapBase;
  W.minimapView = minimapView;
  W.drawMinimapOver = drawMinimapOver;
  W.openMap = openMap;
  W.closeMap = closeMap;
  W.townZombies = townZombies;
  W.STREET_MUL = STREET_MUL;
  W.HOME = HOME;
  DD.World = W;
})();
