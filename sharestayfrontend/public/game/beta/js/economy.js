(function () {
  'use strict';

  function DD() { return window.DD; }

  function clamp(v, a, b) {
    if (v < a) return a;
    if (v > b) return b;
    return v;
  }

  function isNum(v) {
    return typeof v === 'number' && !isNaN(v);
  }

  function fmt(n) {
    if (!isNum(n)) return '0';
    return Math.round(n).toLocaleString('ko-KR');
  }

  function dataOf(id) {
    var D = DD().Data;
    var tables = ['guns', 'ammo', 'mags', 'parts', 'opParts', 'turrets', 'traps', 'decor', 'expansions', 'reinforce', 'mounts'];
    for (var i = 0; i < tables.length; i++) {
      var t = D[tables[i]];
      if (t && t[id]) return t[id];
    }
    return null;
  }

  // 해금 일차: 데이터의 unlockDay, 없으면 Data.unlocks 표에서 찾기
  function unlockOf(id, d) {
    if (d && typeof d.unlockDay === 'number') return d.unlockDay;
    var U = DD().Data.unlocks || {};
    for (var k in U) {
      if (U.hasOwnProperty(k) && U[k] && U[k].indexOf(id) !== -1) return parseInt(k, 10) || 1;
    }
    return 1;
  }

  function iconKey(id) {
    if (!id) return 'icon';
    var d = dataOf(id);
    if (d && d.icon) return d.icon;
    if (id.indexOf('g_') === 0) return 'weapon_' + id;
    if (id.indexOf('t_') === 0) return 'turret_' + id;
    return 'icon_' + id;
  }

  function hasDecor(id) {
    var arr = DD().State.decor || [];
    for (var i = 0; i < arr.length; i++) {
      if (arr[i] && arr[i].did === id) return true;
    }
    return false;
  }

  function coinMul() {
    var m = 1;
    if (hasDecor('d_plant')) {
      var d = DD().Data.decor && DD().Data.decor.d_plant;
      if (d && d.bonus && d.bonus.coinMul) m += d.bonus.coinMul;
    }
    return m;
  }

  function comboMul() {
    var m = 1;
    if (hasDecor('d_flag')) {
      var d = DD().Data.decor && DD().Data.decor.d_flag;
      if (d && d.bonus && d.bonus.comboMul) m += d.bonus.comboMul;
    }
    return m;
  }

  function toast(text) {
    try {
      DD().Bus.emit('toast', { text: text, duration: 2200 });
    } catch (e) {}
  }

  function inv() {
    var S = DD().State;
    if (!S.inv) S.inv = {};
    if (!S.inv.guns) S.inv.guns = ['g_pistol'];
    if (!S.inv.ammo) S.inv.ammo = { a_pistol: Infinity };
    if (!S.inv.special) S.inv.special = {};
    if (!S.inv.loadedSpecial) S.inv.loadedSpecial = {};
    if (!S.inv.mags) S.inv.mags = {};
    if (!S.inv.parts) S.inv.parts = {};
    if (!S.inv.magsOwned) S.inv.magsOwned = [];
    if (!S.inv.partsOwned) S.inv.partsOwned = [];
    if (!Array.isArray(S.inv.opOwned)) S.inv.opOwned = [];
    if (!S.inv.turretsOwned) S.inv.turretsOwned = [];
    return S.inv;
  }

  function emitInv() {
    try { DD().Bus.emit('inventory:changed', {}); } catch (e) {}
  }

  function addGun(id) {
    var g = inv();
    if (g.guns.indexOf(id) === -1) g.guns.push(id);
  }

  function addAmmo(id, n) {
    var g = inv();
    if (n === Infinity) { g.ammo[id] = Infinity; return; }
    g.ammo[id] = (g.ammo[id] || 0) + n;
  }

  function addSpecial(id, n) {
    var g = inv();
    g.special[id] = (g.special[id] || 0) + n;
  }

  function addMag(id) {
    var g = inv();
    if (g.magsOwned.indexOf(id) === -1) g.magsOwned.push(id);
  }

  function addPart(id) {
    var g = inv();
    if (g.partsOwned.indexOf(id) === -1) g.partsOwned.push(id);
  }

  function addTurretOwned(id) {
    var g = inv();
    if (g.turretsOwned.indexOf(id) === -1) g.turretsOwned.push(id);
  }

  function gunKind(id) {
    var g = DD().Data.guns && DD().Data.guns[id];
    return g ? g.kind : null;
  }

  function magFamilies(id) {
    var m = DD().Data.mags && DD().Data.mags[id];
    return m && m.families ? m.families : [];
  }

  function partSlot(id) {
    var p = DD().Data.parts && DD().Data.parts[id];
    return p ? p.slot : null;
  }

  function ammoGuns(id) {
    var a = DD().Data.ammo && DD().Data.ammo[id];
    return a ? a.guns : null;
  }

  // 어떤 총의 기본 탄(guns[].ammo)이면 일반 예비탄으로 취급 (예: a_rocket 은 splash 효과가 있어도 바나나 캐논의 기본 탄)
  function isPrimaryAmmo(id) {
    var G = DD().Data.guns || {};
    for (var k in G) {
      if (G.hasOwnProperty(k) && G[k].ammo === id) return true;
    }
    return false;
  }

  function isSpecialAmmo(id) {
    var a = DD().Data.ammo && DD().Data.ammo[id];
    return !!(a && a.effect) && !isPrimaryAmmo(id);
  }

  function gunNamesFor(ammoId) {
    var a = DD().Data.ammo && DD().Data.ammo[ammoId];
    if (!a || !a.guns || a.guns === 'all') return '';
    var out = [];
    for (var i = 0; i < a.guns.length; i++) {
      var g = DD().Data.guns[a.guns[i]];
      if (g) out.push(g.name);
    }
    return out.join('·');
  }

  function giveAmmo(id, n) {
    var W = DD().Weapons;
    if (W && typeof W.addAmmo === 'function') {
      try { W.addAmmo(id, n); return; } catch (e) {}
    }
    addAmmo(id, n);
    var S = DD().State;
    var gd = DD().Data.guns[S.weapon];
    if (gd && gd.ammo === id && S.weapon !== 'g_pistol') S.reserve = inv().ammo[id] || 0;
  }

  function isNormalAmmo(id) {
    var a = DD().Data.ammo && DD().Data.ammo[id];
    return !!(a && !a.effect);
  }

  function autoEquipMag(magId) {
    var fams = magFamilies(magId);
    var g = inv();
    var guns = g.guns || [];
    for (var i = 0; i < guns.length; i++) {
      var gid = guns[i];
      var k = gunKind(gid);
      if (k && fams.indexOf(k) !== -1) {
        g.mags[gid] = magId;
        return;
      }
    }
  }

  function autoEquipPart(partId) {
    var slot = partSlot(partId);
    if (!slot) return;
    var g = inv();
    var guns = g.guns || [];
    for (var i = 0; i < guns.length; i++) {
      var gid = guns[i];
      if (!g.parts[gid]) g.parts[gid] = {};
      g.parts[gid][slot] = partId;
      return;
    }
  }

  function autoLoadSpecial(ammoId) {
    var guns = ammoGuns(ammoId);
    var g = inv();
    if (guns === 'all') {
      var all = g.guns || [];
      for (var i = 0; i < all.length; i++) g.loadedSpecial[all[i]] = ammoId;
      return;
    }
    if (guns && guns.length) {
      for (var j = 0; j < guns.length; j++) g.loadedSpecial[guns[j]] = ammoId;
      return;
    }
    var any = g.guns || [];
    if (any.length) g.loadedSpecial[any[0]] = ammoId;
  }

  // 바로 앞 칸: 플레이어가 선 칸에서 바라보는 방향으로 한 칸(px,py 는 칸 안의 실수 좌표 — 예전엔 +0.5 를 더해 늘 남동쪽으로 한 칸 밀렸다).
  // 앞 칸이 벽·막힌 칸이거나 벽 너머(집 안↔밖이 바뀜)면 발밑 칸.
  function frontCell() {
    var S = DD().State, Mp = DD().Map, fl = S.floor | 0;
    var d = S.dir || 0;
    var own = [Math.floor(S.px), Math.floor(S.py)];
    var c = [Math.floor(S.px + Math.cos(d)), Math.floor(S.py + Math.sin(d))];
    if (c[0] === own[0] && c[1] === own[1]) return own;
    if (!Mp) return c;
    if (Mp.isSolid && (Mp.isSolid(c[0], c[1], 'zombie', fl) || Mp.isSolid(c[0], c[1], 'player', fl))) return own;
    // 대각선이면 사이 두 칸 중 하나라도 막혀 있으면 벽 모서리 너머
    if (c[0] !== own[0] && c[1] !== own[1] && Mp.isSolid &&
        (Mp.isSolid(c[0], own[1], 'player', fl) || Mp.isSolid(own[0], c[1], 'player', fl))) return own;
    if (Mp.isInside && !!Mp.isInside(own[0] + 0.5, own[1] + 0.5, fl) !== !!Mp.isInside(c[0] + 0.5, c[1] + 0.5, fl)) return own;
    return c;
  }

  // 함정을 놓을 칸: 앞 칸 → 막혔거나 이미 함정이 있으면 발밑 → 거기도 있으면 null(겹쳐 놓기 금지)
  function trapCell() {
    var S = DD().State, fl = S.floor | 0, Mp = DD().Map;
    var list = S.traps || [];
    function taken(c) { for (var i = 0; i < list.length; i++) if (list[i].x === c[0] && list[i].y === c[1] && (list[i].fl | 0) === fl) return true; return false; }
    var c = frontCell();
    if (Mp && Mp.isSolid && Mp.isSolid(c[0], c[1], 'zombie', fl)) c = [Math.floor(S.px), Math.floor(S.py)];
    if (taken(c)) c = [Math.floor(S.px), Math.floor(S.py)];
    if (taken(c)) return null;
    return c;
  }

  // 함정: 지금 층(fl), 바로 앞 칸(걸을 수 있는 칸이 아니면 발밑)
  function placeTrap(tid, c) {
    var S = DD().State;
    if (!S.traps) S.traps = [];
    var fl = S.floor | 0;
    c = c || trapCell() || [Math.floor(S.px), Math.floor(S.py)];
    S.traps.push({
      id: (S.traps.length + 1) * 1000 + Math.floor(Math.random() * 1000),
      tid: tid,
      x: c[0],
      y: c[1],
      fl: fl,
      cooldown: 0
    });
    try { DD().Bus.emit('trap:placed', { tid: tid, x: c[0], y: c[1], fl: fl }); } catch (e) {}
  }

  function placeDecor(did) {
    var S = DD().State;
    if (!S.decor) S.decor = [];
    var c = frontCell();
    S.decor.push({ id: (S.decor.length + 1) * 1000, did: did, x: c[0], y: c[1] });
  }

  function buyGun(id) {
    var S = DD().State;
    var g = inv();
    if (g.guns.indexOf(id) !== -1) return { ok: false, reason: '이미 가졌어요' };
    var d = DD().Data.guns && DD().Data.guns[id];
    var price = d ? d.price : 0;
    if (!canAfford(price)) return { ok: false, reason: '코인이 부족해요' };
    spend(price);
    addGun(id);
    // 구매 시 기본 탄약 1팩 포함 (탄 없는 총을 사는 일이 없게)
    var extra = '';
    if (d && d.ammo && d.ammo !== 'a_pistol') {
      var ad = DD().Data.ammo && DD().Data.ammo[d.ammo];
      var pn = ad ? (ad.packSize || 10) : 10;
      giveAmmo(d.ammo, pn);
      extra = ' (탄 ' + pn + '발 포함)';
    }
    var W = DD().Weapons;
    if (W && typeof W.equipNow === 'function') {
      try { W.equipNow(id); } catch (e) { S.weapon = id; }
    } else if (W && typeof W.switchTo === 'function') {
      try { W.switchTo(id); } catch (e) { S.weapon = id; }
    }
    emitInv();
    try { DD().Bus.emit('purchase', { id: id, type: 'gun', price: price }); } catch (e) {}
    var slot = g.guns.indexOf(id) + 1;
    toast(d ? d.name + ' 구매!' + extra : '구매!');
    return { ok: true, msg: (d ? d.name : id) + ' 구매! 지금 손에 들었어요' + (slot > 0 ? ' (' + slot + '번 키)' : '') + extra };
  }

  function buyAmmo(id) {
    var d = DD().Data.ammo && DD().Data.ammo[id];
    if (!d) return { ok: false, reason: '없는 상품이에요' };
    if (id === 'a_pistol') return { ok: false, reason: '권총탄은 무제한이에요' };
    var price = d.price || 0;
    if (!canAfford(price)) return { ok: false, reason: '코인이 부족해요' };
    spend(price);
    var n = d.packSize || 10;
    if (isSpecialAmmo(id)) {
      addSpecial(id, n);
      autoLoadSpecial(id);
    } else {
      giveAmmo(id, n);
    }
    emitInv();
    try { DD().Bus.emit('purchase', { id: id, type: 'ammo', price: price }); } catch (e) {}
    toast(d.name + ' +' + n + '발');
    return { ok: true, msg: d.name + ' +' + n + '발' };
  }

  // 탄약 대량 구매: packs 묶음(또는 'max' = 살 수 있는 만큼, 최대 999묶음)을 한 번에
  function buyAmmoBulk(id, packs) {
    var S = DD().State;
    if (S.phase === 'night') return { ok: false, reason: '밤에는 상점이 닫혀요' };
    if (id === 'a_vaccine' && DD().Act2) return DD().Act2.act('vam', packs === 'max' ? 20 : packs);   // 2부 백신탄
    var d = DD().Data.ammo && DD().Data.ammo[id];
    if (!d) return { ok: false, reason: '없는 상품이에요' };
    if (id === 'a_pistol') return { ok: false, reason: '권총탄은 무제한이에요' };
    if (unlockOf(id, d) > (S.day || 1)) return { ok: false, reason: unlockOf(id, d) + '일차에 열려요' };
    var price = d.price || 0;
    var n = packs === 'max' ? (price > 0 ? Math.floor((S.coins || 0) / price) : 999) : Math.max(1, packs | 0);
    n = Math.min(999, n);
    if (n < 1 || !canAfford(price * n)) return { ok: false, reason: '코인이 부족해요' };
    spend(price * n);
    var rounds = (d.packSize || 10) * n;
    if (isSpecialAmmo(id)) { addSpecial(id, rounds); autoLoadSpecial(id); }
    else giveAmmo(id, rounds);
    emitInv();
    try { DD().Bus.emit('purchase', { id: id, type: 'ammo', price: price * n }); } catch (e) {}
    toast(d.name + ' +' + rounds + '발');
    return { ok: true, msg: d.name + ' +' + rounds + '발 (' + n + '묶음, ' + fmt(price * n) + '코인)' };
  }

  function buyMag(id) {
    var g = inv();
    if (g.magsOwned.indexOf(id) !== -1) return { ok: false, reason: '이미 가졌어요' };
    var d = DD().Data.mags && DD().Data.mags[id];
    var price = d ? d.price : 0;
    if (!canAfford(price)) return { ok: false, reason: '코인이 부족해요' };
    spend(price);
    addMag(id);
    autoEquipMag(id);
    emitInv();
    try { DD().Bus.emit('purchase', { id: id, type: 'mag', price: price }); } catch (e) {}
    toast(d ? d.name + ' 장착! ' + fmt(price) + '코인' : '구매!');
    return { ok: true };
  }

  function buyPart(id) {
    var g = inv();
    if (g.partsOwned.indexOf(id) !== -1) return { ok: false, reason: '이미 가졌어요' };
    var d = DD().Data.parts && DD().Data.parts[id];
    var price = d ? d.price : 0;
    if (!canAfford(price)) return { ok: false, reason: '코인이 부족해요' };
    spend(price);
    addPart(id);
    autoEquipPart(id);
    emitInv();
    try { DD().Bus.emit('purchase', { id: id, type: 'part', price: price }); } catch (e) {}
    toast(d ? d.name + ' 장착! ' + fmt(price) + '코인' : '구매!');
    return { ok: true };
  }

  // 전설(OP) 파츠: 그 총을 가져야 살 수 있고, 사면 그 총에 늘 적용(장착 단계 없음)
  function opBlock(id, d) {
    var S = DD().State, g = inv();
    if (!d) return '없는 상품이에요';
    if (unlockOf(id, d) > (S.day || 1)) return unlockOf(id, d) + '일차에 열려요';
    if (g.opOwned.indexOf(id) !== -1) return '이미 가졌어요';
    if (g.guns.indexOf(d.gun) === -1) {
      var gd = DD().Data.guns[d.gun];
      return '필요: ' + (gd ? gd.name : d.gun);
    }
    return '';
  }

  function buyOp(id) {
    var d = DD().Data.opParts && DD().Data.opParts[id];
    var why = opBlock(id, d);
    if (why) return { ok: false, reason: why };
    var price = d.price || 0;
    if (!canAfford(price)) return { ok: false, reason: '코인이 부족해요' };
    spend(price);
    inv().opOwned.push(id);
    var W = DD().Weapons;
    if (W && typeof W.opChanged === 'function') { try { W.opChanged(d.gun); } catch (e) {} }
    emitInv();
    try { DD().Bus.emit('purchase', { id: id, type: 'op', price: price }); } catch (e) {}
    var gn = DD().Data.guns[d.gun] ? DD().Data.guns[d.gun].name : '';
    toast('⭐ 전설 ' + d.name + ' 장착! (' + gn + ')');
    return { ok: true, msg: '⭐ 전설 파츠 ' + d.name + ' → ' + gn + '에 장착!' };
  }

  function stageMounts() {
    var S = DD().State;
    var st = DD().Maps && DD().Maps.stages && DD().Maps.stages[S.expansion || 0];
    return (st && st.mounts) || [];
  }

  // 실내 설치대는 공사(잠금 해제)해야 쓸 수 있다
  function mountUsable(m) {
    var I = DD().Indoor;
    return !I || I.mountAvailable(m);
  }
  function isInner(m) { var I = DD().Indoor; return !!(I && I.isInnerMount(m)); }

  function mountTaken(mountId) {
    var arr = DD().State.turrets || [];
    for (var i = 0; i < arr.length; i++) if (arr[i].mountId === mountId) return true;
    return false;
  }

  // 비어 있는 설치대 중 보너스가 가장 좋은 곳 (사거리+피해 우선)
  // 밤에 서는 곳(앞문 밖 마당) — 첫 터렛은 여기서 보이는 설치대에 둔다(산 것이 눈에 보이게)
  function frontSpot() {
    var S = DD().State;
    var st = DD().Maps && DD().Maps.stages && DD().Maps.stages[S.expansion || 0];
    var ps = st && st.playerStart;
    if (!ps) return null;
    var P = DD().Player, o = null;
    try { o = P && P.findDoorOutside ? P.findDoorOutside(ps[0] + 0.5, ps[1] + 0.5) : null; } catch (e) { o = null; }
    return o ? { x: o.x, y: o.y } : { x: ps[0] + 0.5, y: ps[1] + 4 };
  }

  function bestEmptyMount() {
    var ms = stageMounts();
    var best = null, bestScore = -1e9;
    var first = (DD().State.turrets || []).length === 0;
    var fs = first ? frontSpot() : null;
    for (var i = 0; i < ms.length; i++) {
      if (mountTaken(ms[i].id) || !mountUsable(ms[i])) continue;
      var md = DD().Data.mounts && DD().Data.mounts[ms[i].type];
      var b = (md && md.bonus) || {};
      var sc = (b.range || 0) + (b.dmgMul || 0) * 10 + (b.rofMul || 0) * 8 + (b.rotMul || 0) * 2;
      if (isInner(ms[i])) sc -= 50;   // 상점에서 산 터렛은 바깥부터(실내는 집 관리 › 실내 방어에서 직접)
      if (fs) sc -= Math.sqrt((ms[i].x + 0.5 - fs.x) * (ms[i].x + 0.5 - fs.x) + (ms[i].y + 0.5 - fs.y) * (ms[i].y + 0.5 - fs.y)) * 10;
      if (sc > bestScore) { bestScore = sc; best = ms[i]; }
    }
    return best;
  }

  function emptyMountCount() {
    var ms = stageMounts(), n = 0;
    for (var i = 0; i < ms.length; i++) if (!mountTaken(ms[i].id) && mountUsable(ms[i])) n++;
    return n;
  }

  // 집(금고) 기준 방향 이름: '동쪽 ', '북서쪽 '
  function mountDir(m) {
    var S = DD().State;
    if (isInner(m)) return '';   // 실내 설치대 이름에 층이 들어 있음('2층 계단참 설치대')
    if (m && m.fl === 3) return '';   // 옥상 받침: 이름에 '옥상'
    if (m && m.fl) {
      // 발코니 설치대: '2층 북쪽 ' + '발코니'
      var SN = { n: '북쪽', e: '동쪽', s: '남쪽', w: '서쪽' };
      return (m.fl + 1) + '층 ' + (SN[m.side] ? SN[m.side] + ' ' : '');
    }
    var st = DD().Maps && DD().Maps.stages && DD().Maps.stages[S.expansion || 0];
    var h = (st && st.heart) || [15, 15];
    var dx = m.x - h[0], dy = m.y - h[1], ns = '', ew = '';
    if (dy <= -2) ns = '북'; else if (dy >= 2) ns = '남';
    if (dx <= -2) ew = '서'; else if (dx >= 2) ew = '동';
    return (ns || ew) ? ns + ew + '쪽 ' : '';
  }

  function mountName(m) {
    if (isInner(m)) {
      var idd = DD().Data.indoor && DD().Data.indoor.mounts && DD().Data.indoor.mounts[m.id];
      if (idd) return idd.name;
    }
    var md = m && DD().Data.mounts && DD().Data.mounts[m.type];
    return md ? md.name : (m ? m.id : '');
  }

  // 터렛을 사서 설치대에 바로 설치 (mountId 없으면 가장 좋은 빈 설치대)
  function placeTurret(id, mountId) {
    var S = DD().State;
    if (S.phase === 'night') return { ok: false, reason: '밤에는 설치할 수 없어요' };
    var d = DD().Data.turrets && DD().Data.turrets[id];
    if (!d) return { ok: false, reason: '없는 터렛이에요' };
    if ((d.unlockDay || 1) > S.day) return { ok: false, reason: (d.unlockDay || 1) + '일차에 열려요' };
    var m = null;
    if (mountId) {
      var ms = stageMounts();
      for (var i = 0; i < ms.length; i++) if (ms[i].id === mountId) m = ms[i];
      if (!m) return { ok: false, reason: '설치대를 찾을 수 없어요' };
      if (!mountUsable(m)) return { ok: false, reason: '먼저 설치대 공사를 하세요' };
      if (mountTaken(mountId)) return { ok: false, reason: '이미 터렛이 있어요' };
    } else {
      m = bestEmptyMount();
      if (!m) return { ok: false, reason: '설치대가 가득 찼어요 — 집 관리 › 터렛 배치에서 교체·판매할 수 있어요' };
    }
    var price = d.price || 0;
    if (!canAfford(price)) return { ok: false, reason: '코인이 부족해요' };
    var T = DD().Turrets;
    var placed = false;
    try { placed = !!(T && T.place(id, m.id)); } catch (e) { placed = false; }
    if (!placed) return { ok: false, reason: '설치하지 못했어요' };
    spend(price);
    addTurretOwned(id);
    emitInv();
    try { DD().Bus.emit('purchase', { id: id, type: 'turret', price: price }); } catch (e) {}
    var msg = d.name + ' → ' + mountDir(m) + mountName(m) + '에 설치!';
    toast(msg);
    return { ok: true, msg: msg, mountId: m.id };
  }

  function findMount(mountId) {
    var ms = stageMounts();
    for (var i = 0; i < ms.length; i++) if (ms[i].id === mountId) return ms[i];
    return null;
  }
  function turretAt(mountId) {
    var arr = DD().State.turrets || [];
    for (var i = 0; i < arr.length; i++) if (arr[i].mountId === mountId) return arr[i];
    return null;
  }
  function refundOf(mountId) {
    var T = DD().Turrets, t = turretAt(mountId);
    return t && T && T.refundValue ? T.refundValue(t) : 0;
  }

  // 터렛 판매: 산 값+업그레이드 값의 50% 환불, 설치대가 빈다
  function sellTurret(mountId) {
    var S = DD().State;
    if (S.phase === 'night') return { ok: false, reason: '밤에는 팔 수 없어요' };
    var T = DD().Turrets, t = turretAt(mountId), m = findMount(mountId);
    if (!t || !T || !T.remove) return { ok: false, reason: '팔 터렛이 없어요' };
    var refund = T.refundValue(t);
    var d = DD().Data.turrets[t.tid] || {};
    T.remove(mountId);
    add(refund);
    emitInv();
    var msg = (d.name || '터렛') + ' 판매 +' + fmt(refund) + '코인 · ' + (m ? mountDir(m) + mountName(m) : '설치대') + ' 비었어요';
    toast(msg);
    return { ok: true, msg: msg, refund: refund };
  }

  // 터렛 교체: 기존 터렛을 50% 환불하고 그 자리에 새 터렛 설치 (차액만 낸다)
  function replaceTurret(mountId, newId) {
    var S = DD().State;
    if (S.phase === 'night') return { ok: false, reason: '밤에는 바꿀 수 없어요' };
    var d = DD().Data.turrets && DD().Data.turrets[newId];
    if (!d) return { ok: false, reason: '없는 터렛이에요' };
    if ((d.unlockDay || 1) > S.day) return { ok: false, reason: (d.unlockDay || 1) + '일차에 열려요' };
    var T = DD().Turrets, t = turretAt(mountId), m = findMount(mountId);
    if (!t || !m || !T || !T.remove) return { ok: false, reason: '바꿀 터렛이 없어요' };
    if (t.tid === newId) return { ok: false, reason: '같은 터렛이에요' };
    var refund = T.refundValue(t), price = d.price || 0, net = price - refund;
    if (net > 0 && !canAfford(net)) return { ok: false, reason: '코인이 부족해요' };
    var old = T.remove(mountId);
    var placed = false;
    try { placed = !!T.place(newId, mountId); } catch (e) { placed = false; }
    if (!placed) { if (old) S.turrets.push(old); return { ok: false, reason: '설치하지 못했어요' }; }
    if (net > 0) spend(net); else if (net < 0) add(-net);
    addTurretOwned(newId);
    emitInv();
    try { DD().Bus.emit('purchase', { id: newId, type: 'turret', price: Math.max(0, net) }); } catch (e) {}
    var od = DD().Data.turrets[old.tid] || {};
    var msg = (od.name || '터렛') + ' → ' + d.name + ' 교체! (' + mountDir(m) + mountName(m) + ', ' + (net >= 0 ? fmt(net) + '코인' : '+' + fmt(-net) + '코인') + ')';
    toast(msg);
    return { ok: true, msg: msg, mountId: mountId };
  }

  function buyTurret(id) {
    return placeTurret(id, null);
  }

  function buyHouse(id) {
    var S = DD().State;
    var D = DD().Data;
    if (id.indexOf('x') === 0) {
      var st = parseInt(id.slice(1), 10);
      if (S.expansion >= st) return { ok: false, reason: '이미 가졌어요' };
      if (st !== S.expansion + 1) return { ok: false, reason: '이전 단계 증축 먼저' };
      var ex = D.expansions && D.expansions[id];
      var price = ex ? ex.price : 0;
      if (ex && unlockOf(id, ex) > S.day) return { ok: false, reason: unlockOf(id, ex) + '일차에 열려요' };
      if (!canAfford(price)) return { ok: false, reason: '코인이 부족해요' };
      // House.expand 가 코인을 직접 차감한다 (여기서 또 빼면 이중 차감)
      try { DD().House.expand(st); } catch (e) {}
      if (S.expansion < st) return { ok: false, reason: '증축하지 못했어요' };
      emitInv();
      try { DD().Bus.emit('purchase', { id: id, type: 'house', price: price }); } catch (e) {}
      toast(ex ? ex.name + ' 증축! ' + fmt(price) + '코인' : '증축!');
      return { ok: true };
    }
    if (id.indexOf('r_') === 0) {
      var order = ['r_wood', 'r_brick', 'r_steel', 'r_titanium'];
      var cur = order.indexOf(S.reinforce);
      var next = order.indexOf(id);
      if (next <= cur) return { ok: false, reason: '이미 가졌어요' };
      if (next !== cur + 1) return { ok: false, reason: '이전 단계 강화 먼저' };
      var rf = D.reinforce && D.reinforce[id];
      var price2 = rf ? rf.price : 0;
      if (!canAfford(price2)) return { ok: false, reason: '코인이 부족해요' };
      // House.reinforce 가 코인을 직접 차감한다
      try { DD().House.reinforce(id); } catch (e) {}
      if (S.reinforce !== id) return { ok: false, reason: '강화하지 못했어요' };
      emitInv();
      try { DD().Bus.emit('purchase', { id: id, type: 'house', price: price2 }); } catch (e) {}
      toast(rf ? rf.name + ' 강화! ' + fmt(price2) + '코인' : '강화!');
      return { ok: true };
    }
    if (id === 'repair') {
      var cost = 0;
      try {
        var segs = S.segments || [];
        for (var i = 0; i < segs.length; i++) {
          var c = DD().House.getRepairCost(segs[i].id);
          if (c > 0) cost += c;
        }
      } catch (e) {}
      if (cost <= 0) return { ok: false, reason: '이미 가졌어요' };
      if (!canAfford(cost)) return { ok: false, reason: '코인이 부족해요' };
      spend(cost);
      try {
        var segs2 = S.segments || [];
        for (var j = 0; j < segs2.length; j++) DD().House.repairSegment(segs2[j].id);
      } catch (e) {}
      emitInv();
      try { DD().Bus.emit('purchase', { id: id, type: 'house', price: cost }); } catch (e) {}
      toast('집 수리 완료! ' + fmt(cost) + '코인');
      return { ok: true };
    }
    return { ok: false, reason: '이미 가졌어요' };
  }

  function buyTrap(id) {
    var d = DD().Data.traps && DD().Data.traps[id];
    var price = d ? d.price : 0;
    if ((DD().State.traps || []).length >= 6) return { ok: false, reason: '함정은 6개까지예요' };
    if (!canAfford(price)) return { ok: false, reason: '코인이 부족해요' };
    var tc = trapCell();
    if (!tc) return { ok: false, reason: '여기엔 이미 함정이 있어요. 옆으로 옮겨서 사세요' };
    spend(price);
    placeTrap(id, tc);
    emitInv();
    try { DD().Bus.emit('purchase', { id: id, type: 'trap', price: price }); } catch (e) {}
    toast(d ? d.name + ' 설치! ' + fmt(price) + '코인' : '설치!');
    return { ok: true };
  }

  // 실내 방어(js/indoor.js): in_ih0..2 실내 설치대 공사, in_gate0/1 계단 철문, in_vault 금고 방어 장치
  function buyIndoor(id) {
    var I = DD().Indoor;
    if (!I) return { ok: false, reason: '없는 상품이에요' };
    var r = I.buy(id);
    if (r && r.ok) { emitInv(); toast(r.msg); }
    return r;
  }

  function buyDecor(id) {
    var d = DD().Data.decor && DD().Data.decor[id];
    var price = d ? d.price : 0;
    if (!canAfford(price)) return { ok: false, reason: '코인이 부족해요' };
    spend(price);
    placeDecor(id);
    emitInv();
    try { DD().Bus.emit('purchase', { id: id, type: 'decor', price: price }); } catch (e) {}
    toast(d ? d.name + ' 설치! ' + fmt(price) + '코인' : '설치!');
    return { ok: true };
  }

  function buy(id) {
    var S = DD().State;
    if (S.phase === 'night') return { ok: false, reason: '밤에는 상점이 닫혀요' };
    var dd = dataOf(id);
    if (dd && unlockOf(id, dd) > (S.day || 1)) return { ok: false, reason: unlockOf(id, dd) + '일차에 열려요' };
    if (id === 'a_vaccine' && DD().Act2) return DD().Act2.act('vam', 1);   // 2부 백신탄
    if (id.indexOf('g_') === 0) return buyGun(id);
    if (id.indexOf('a_') === 0) return buyAmmo(id);
    if (id.indexOf('m_') === 0) return buyMag(id);
    if (id.indexOf('p_') === 0) return buyPart(id);
    if (id.indexOf('o_') === 0) return buyOp(id);
    if (id.indexOf('t_') === 0) return buyTurret(id);
    if (id.indexOf('tr_') === 0) return buyTrap(id);
    if (id.indexOf('d_') === 0) return buyDecor(id);
    if (id.indexOf('in_') === 0) return buyIndoor(id);
    if (id.indexOf('x') === 0 || id.indexOf('r_') === 0 || id === 'repair') return buyHouse(id);
    return { ok: false, reason: '이미 가졌어요' };
  }

  var KIND_KO = { pistol: '권총', smg: '기관단총', shotgun: '샷건', assault: '돌격소총', sniper: '저격총', rocket: '로켓 발사기',
    minigun: '미니건', aa12: '자동 산탄총', barrett: '대물 저격총', m32: '유탄 발사기', tesla: '레일건' };
  var SLOT_KO = { optic: '조준', grip: '손잡이', stock: '개머리판', muzzle: '총구', mech: '장전' };

  function makeItem(id, tab, price, locked, owned, canBuy, reason, name, desc, unlockDay, icon) {
    return {
      id: id,
      tab: tab,
      name: name,
      desc: desc,
      icon: icon || iconKey(id),
      price: price,
      locked: locked,
      owned: owned,
      canBuy: canBuy,
      reason: reason,
      unlockDay: unlockDay
    };
  }

  function buildGuns() {
    var S = DD().State;
    var D = DD().Data;
    var g = inv();
    var out = [];
    var ids = Object.keys(D.guns || {});
    for (var i = 0; i < ids.length; i++) {
      var id = ids[i];
      var d = D.guns[id];
      var price = d.price || 0;
      var unlockDay = unlockOf(id, d);
      var locked = unlockDay > S.day;
      var owned = g.guns.indexOf(id) !== -1;
      var canBuy = !locked && !owned && canAfford(price);
      var reason = locked ? unlockDay + '일차에 열려요' : (owned ? '이미 가졌어요' : (canAfford(price) ? '' : '코인이 부족해요'));
      if (d.legend) {
        // ⭐ 전설 무기: 금색 카드(.op — '전설' 띠), 실제 총 한 줄 + 효과 한 줄
        var lit = makeItem(id, 'guns', price, locked, owned, canBuy, reason, d.name,
          d.fx + ' · 탄창 ' + d.mag + ' · 전용탄 ' + ((DD().Data.ammo[d.ammo] || {}).name || ''), unlockDay);
        lit.op = true; lit.legend = true; lit.real = d.real; lit.badge = '⭐ 전설 무기';
        out.push(lit);
        continue;
      }
      out.push(makeItem(id, 'guns', price, locked, owned, canBuy, reason, d.name,
        (d.real ? d.real + ' · ' : '') + '피해 ' + d.dmg + (d.pellets > 1 ? 'x' + d.pellets : '') + ' · ' + (d.rpm ? d.rpm + '발/분' : '연사 ' + d.rof) + ' · 탄창 ' + d.mag + ' · 장전 ' + d.reload + '초', unlockDay));
    }
    return out;
  }

  function buildAmmo() {
    var S = DD().State;
    var D = DD().Data;
    var g = inv();
    var out = [];
    var ids = Object.keys(D.ammo || {});
    for (var i = 0; i < ids.length; i++) {
      var id = ids[i];
      var d = D.ammo[id];
      var price = d.price || 0;
      var unlockDay = unlockOf(id, d);
      var guns = d.guns;
      var usedByOwned = false;
      if (guns === 'all') {
        usedByOwned = (g.guns || []).length > 0;
      } else if (guns && guns.length) {
        for (var k = 0; k < guns.length; k++) {
          if ((g.guns || []).indexOf(guns[k]) !== -1) { usedByOwned = true; break; }
        }
      }
      if (id === 'a_pistol') continue;
      var locked = guns === 'all' ? unlockDay > S.day : !usedByOwned;
      var owned = false;
      if (isSpecialAmmo(id)) owned = (g.special[id] || 0) > 0;
      else owned = (g.ammo[id] || 0) > 0;
      var canBuy = !locked && canAfford(price);
      var reason = locked ? (guns === 'all' ? unlockDay + '일차에 열려요' : '필요: ' + gunNamesFor(id)) : (canAfford(price) ? '' : '코인이 부족해요');
      var have = isSpecialAmmo(id) ? (g.special[id] || 0) : (g.ammo[id] || 0);
      var desc = '10발 ' + fmt(price) + '코인';
      if (d.packSize && d.packSize !== 10) desc = d.packSize + '발 ' + fmt(price) + '코인';
      if (d.effect) {
        if (d.effect.slow) desc += ' · 느려짐';
        else if (d.effect.freeze) desc += ' · 정지';
        else if (d.effect.pierce) desc += ' · 관통';
        else if (d.effect.splash) desc += ' · 폭발';
      }
      if (have > 0 && have !== Infinity) desc += ' · 보유 ' + fmt(have) + '발';
      var it = makeItem(id, 'ammo', price, locked, false, canBuy, reason, d.name, desc, unlockDay);
      it.consumable = true;
      if (d.legend) { it.op = true; it.badge = '⭐ 전설 탄'; }
      out.push(it);
    }
    // 2부 백신탄(js/act2.js): 백신 연구를 마치면 전설 탄 옆에 나온다(모든 총에 덧씌우는 탄, 샘플 + 코인)
    var vx = DD().Act2 && DD().Act2.shopItem ? DD().Act2.shopItem(makeItem, canAfford) : null;
    if (vx) out.push(vx);
    return out;
  }

  function buildGear() {
    var S = DD().State;
    var D = DD().Data;
    var g = inv();
    var out = [];
    var mids = Object.keys(D.mags || {});
    for (var i = 0; i < mids.length; i++) {
      var id = mids[i];
      var d = D.mags[id];
      var price = d.price || 0;
      var unlockDay = unlockOf(id, d);
      var locked = unlockDay > S.day;
      var owned = g.magsOwned.indexOf(id) !== -1;
      var canBuy = !locked && !owned && canAfford(price);
      var reason = locked ? unlockDay + '일차에 열려요' : (owned ? '이미 가졌어요' : (canAfford(price) ? '' : '코인이 부족해요'));
      var fam = (d.families || []).map(function (f) { return KIND_KO[f] || f; }).join('·');
      out.push(makeItem(id, 'gear', price, locked, owned, canBuy, reason, d.name,
        (fam ? fam + ' ' : '') + '탄창 ' + (d.capMul ? d.capMul + '배' : '확장') + ' · 자동 장착', unlockDay));
    }
    var pids = Object.keys(D.parts || {});
    for (var j = 0; j < pids.length; j++) {
      var pid = pids[j];
      var pd = D.parts[pid];
      var pprice = pd.price || 0;
      var punlock = unlockOf(pid, pd);
      var plocked = punlock > S.day;
      var powned = g.partsOwned.indexOf(pid) !== -1;
      var pcan = !plocked && !powned && canAfford(pprice);
      var preason = plocked ? punlock + '일차에 열려요' : (powned ? '이미 가졌어요' : (canAfford(pprice) ? '' : '코인이 부족해요'));
      out.push(makeItem(pid, 'gear', pprice, plocked, powned, pcan, preason, pd.name,
        (pd.desc ? pd.desc.split(',').slice(0, 2).join(',').replace(/^[^.]*\.\s*/, '') : (SLOT_KO[pd.slot] || pd.slot) + ' 파츠') + ' · 자동 장착', punlock));
    }
    return out;
  }

  function buildOp() {
    var D = DD().Data;
    var g = inv();
    var out = [];
    var ids = Object.keys(D.opParts || {});
    for (var i = 0; i < ids.length; i++) {
      var id = ids[i];
      var d = D.opParts[id];
      var price = d.price || 0;
      var why = opBlock(id, d);
      var owned = g.opOwned.indexOf(id) !== -1;
      var locked = !owned && why !== '';
      var canBuy = !why && canAfford(price);
      var reason = why || (canAfford(price) ? '' : '코인이 부족해요');
      var it = makeItem(id, 'op', price, locked, owned, canBuy, reason, d.name, d.desc, unlockOf(id, d), d.icon);
      it.op = true;
      it.real = d.real;
      it.gun = d.gun;
      if (d.ultra) { it.ultra = true; it.badge = '💎 초고가'; }
      out.push(it);
    }
    return out;
  }

  function buildTurrets() {
    var S = DD().State;
    var D = DD().Data;
    var out = [];
    var ids = Object.keys(D.turrets || {});
    for (var i = 0; i < ids.length; i++) {
      var id = ids[i];
      var d = D.turrets[id];
      var price = d.price || 0;
      var unlockDay = unlockOf(id, d);
      var locked = unlockDay > S.day;
      var owned = false;
      var canBuy = !locked && canAfford(price);
      var reason = locked ? unlockDay + '일차에 열려요' : (canAfford(price) ? '' : '코인이 부족해요');
      var free = emptyMountCount();
      var full = !locked && free <= 0;
      if (full) { canBuy = false; reason = '설치대 가득 — 집 관리(Tab) › 터렛 배치에서 교체'; }
      var it2 = makeItem(id, 'turrets', price, locked, owned, canBuy, reason, d.name,
        '사거리 ' + d.range + ' · 피해 ' + d.dmg + ' · 사면 빈 설치대에 자동 설치', unlockDay);
      it2.consumable = true;
      it2.full = full;
      out.push(it2);
    }
    return out;
  }

  function buildHouse() {
    var S = DD().State;
    var D = DD().Data;
    var out = [];

    var xids = Object.keys(D.expansions || {});
    for (var i = 0; i < xids.length; i++) {
      var id = xids[i];
      var d = D.expansions[id];
      var price = d.price || 0;
      var unlockDay = unlockOf(id, d);
      var locked = unlockDay > S.day;
      var stg = parseInt(id.slice(1), 10);
      var owned = S.expansion >= stg;
      if (!owned && !locked && stg > S.expansion + 1) locked = true;
      var canBuy = !locked && !owned && canAfford(price);
      var reason = locked ? (unlockDay > S.day ? unlockDay + '일차에 열려요' : '이전 단계 증축 먼저') : (owned ? '이미 가졌어요' : (canAfford(price) ? '' : '코인이 부족해요'));
      var icon = d.icon || 'icon_expand';
      out.push(makeItem(id, 'house', price, locked, owned, canBuy, reason, d.name,
        '터렛 설치대 ' + d.slots + '곳 · 금고 체력 ' + d.heartHp, unlockDay, icon));
    }

    var rids = Object.keys(D.reinforce || {});
    for (var j = 0; j < rids.length; j++) {
      var rid = rids[j];
      var rd = D.reinforce[rid];
      var rprice = rd.price || 0;
      var runlock = unlockOf(rid, rd);
      var rlocked = runlock > S.day;
      var rorder = ['r_wood', 'r_brick', 'r_steel', 'r_titanium'];
      var rowned = rorder.indexOf(rid) <= rorder.indexOf(S.reinforce);
      if (!rowned && !rlocked && rorder.indexOf(rid) > rorder.indexOf(S.reinforce) + 1) rlocked = true;
      var rcan = !rlocked && !rowned && canAfford(rprice);
      var rreason = rlocked ? (runlock > S.day ? runlock + '일차에 열려요' : '이전 단계 강화 먼저') : (rowned ? '이미 가졌어요' : (canAfford(rprice) ? '' : '코인이 부족해요'));
      out.push(makeItem(rid, 'house', rprice, rlocked, rowned, rcan, rreason, rd.name,
        '내구도: 벽 ' + rd.wallHp + ' · 문 ' + rd.doorHp + ' · 창 ' + rd.windowHp, runlock));
    }

    // 실내 방어(계단 철문·실내 설치대 공사·금고 방어 장치)
    if (DD().Indoor && DD().Indoor.shopItems) {
      var iis = DD().Indoor.shopItems();
      for (var q = 0; q < iis.length; q++) out.push(iis[q]);
    }

    var tids = Object.keys(D.traps || {});
    for (var m = 0; m < tids.length; m++) {
      var tid = tids[m];
      var td = D.traps[tid];
      var tprice = td.price || 0;
      var tunlock = unlockOf(tid, td);
      var tlocked = tunlock > S.day;
      var tcan = !tlocked && canAfford(tprice);
      var treason = tlocked ? tunlock + '일차에 열려요' : (canAfford(tprice) ? '' : '코인이 부족해요');
      var it3 = makeItem(tid, 'house', tprice, tlocked, false, tcan, treason, td.name,
        (td.desc ? td.desc.split(',')[0] + ' · ' : '') + '내 앞 칸에 설치(집 안 계단 앞도 됨)', tunlock);
      it3.consumable = true;
      out.push(it3);
    }

    return out;
  }

  function buildDecor() {
    var S = DD().State;
    var D = DD().Data;
    var out = [];
    var ids = Object.keys(D.decor || {});
    for (var i = 0; i < ids.length; i++) {
      var id = ids[i];
      var d = D.decor[id];
      var price = d.price || 0;
      var unlockDay = unlockOf(id, d);
      var locked = unlockDay > S.day;
      var owned = hasDecor(id);
      var canBuy = !locked && !owned && canAfford(price);
      var reason = locked ? unlockDay + '일차에 열려요' : (owned ? '이미 가졌어요' : (canAfford(price) ? '' : '코인이 부족해요'));
      var desc = '장식';
      if (d.bonus) {
        if (d.bonus.vision) desc = '밤 시야 +20%';
        else if (d.bonus.coinMul) desc = '코인 획득량 +5%';
        else if (d.bonus.comboMul) desc = '콤보 보너스 +10%';
      }
      out.push(makeItem(id, 'decor', price, locked, owned, canBuy, reason, d.name, desc, unlockDay));
    }
    return out;
  }

  function getShopItems(tab) {
    if (tab === 'guns') return buildGuns();
    if (tab === 'ammo') return buildAmmo();
    if (tab === 'gear') return buildGear();
    if (tab === 'op') return buildOp();
    if (tab === 'turrets') return buildTurrets();
    if (tab === 'house') return buildHouse();
    if (tab === 'decor') return buildDecor();
    return [];
  }

  function getInventory() {
    var g = inv();
    return {
      weapons: g.guns.slice(),
      ammo: Object.assign({}, g.ammo),
      special: Object.assign({}, g.special),
      mags: Object.assign({}, g.mags),
      parts: Object.assign({}, g.parts),
      magsOwned: g.magsOwned.slice(),
      partsOwned: g.partsOwned.slice(),
      opOwned: g.opOwned.slice(),
      turretsOwned: g.turretsOwned.slice()
    };
  }

  function equipWeapon(id) {
    var S = DD().State;
    var g = inv();
    if (g.guns.indexOf(id) === -1) return false;
    S.weapon = id;
    emitInv();
    try { DD().Bus.emit('weapon:switch', { from: S.weapon, to: id }); } catch (e) {}
    return true;
  }

  function equipPart(id) {
    var g = inv();
    var slot = partSlot(id);
    if (!slot) return false;
    if (g.partsOwned.indexOf(id) === -1) return false;
    var gid = DD().State.weapon;
    if (!g.parts[gid]) g.parts[gid] = {};
    g.parts[gid][slot] = id;
    emitInv();
    return true;
  }

  function equipMag(id) {
    var g = inv();
    if (g.magsOwned.indexOf(id) === -1) return false;
    var gid = DD().State.weapon;
    var k = gunKind(gid);
    var fams = magFamilies(id);
    if (k && fams.indexOf(k) !== -1) {
      g.mags[gid] = id;
      emitInv();
      return true;
    }
    return false;
  }

  function onKilled(p) {
    var S = DD().State;
    var D = DD().Data;
    var base = p && p.reward;
    if (!isNum(base)) {
      var zid = p && p.type;
      if (zid && D.zombieReward) base = D.zombieReward(zid);
      else if (zid && D.zombies && D.zombies[zid]) base = D.zombies[zid].reward;
      else base = 0;
    }
    var mult = (D.economy && D.economy.coinMultiplier) || 1;
    var amt = Math.round(base * mult * coinMul());
    if (amt > 0) add(amt);
    var combo = S.combo || 0;
    if (combo > 0) {
      var cb = (D.economy && D.economy.comboBonus) || 0;
      var cAmt = Math.round(cb * combo * comboMul());
      if (cAmt > 0) add(cAmt);
    }
  }

  function onNightEnd(p) {
    var S = DD().State;
    var D = DD().Data;
    var ratio = 0;
    if (S.houseMaxHp > 0) ratio = clamp(S.houseHp / S.houseMaxHp, 0, 1);
    var sb = (D.economy && D.economy.survivalBonus) || 0;
    var amt = Math.round(sb * S.day * ratio * (DD().Cfg ? DD().Cfg.get('coinReward') : 1));
    if (amt > 0) add(amt);
  }

  function onNightStart(p) {
    var S = DD().State;
    var D = DD().Data;
    if (p && p.early) {
      var eb = (D.economy && D.economy.earlyBonus) || 0;
      var left = S.timeLeft || 0;
      var amt = Math.round(eb * left);
      if (amt > 0) add(amt);
    }
  }

  function init() {
    var S = DD().State;
    if (!S.inv) S.inv = {};
    inv();
    if (S.coins === undefined) S.coins = 0;
    try {
      DD().Bus.on('zombie:killed', onKilled);
      DD().Bus.on('night:end', onNightEnd);
      DD().Bus.on('night:start', onNightStart);
    } catch (e) {}
  }

  function canAfford(price) {
    if (!isNum(price)) return true;
    return DD().State.coins >= price;
  }

  function spend(amount) {
    var S = DD().State;
    if (!isNum(amount) || amount <= 0) return;
    S.coins -= amount;
    if (S.coins < 0) S.coins = 0;
    try { DD().Bus.emit('coins:changed', { amount: -amount, total: S.coins }); } catch (e) {}
  }

  function add(amount) {
    var S = DD().State;
    if (!isNum(amount) || amount <= 0) return;
    S.coins += amount;
    try { DD().Bus.emit('coins:changed', { amount: amount, total: S.coins }); } catch (e) {}
  }

  window.DD = window.DD || {};
  window.DD.Economy = {
    init: init,
    canAfford: canAfford,
    spend: spend,
    add: add,
    getShopItems: getShopItems,
    placeTurret: placeTurret,
    sellTurret: sellTurret,
    replaceTurret: replaceTurret,
    refundOf: refundOf,
    mountDir: mountDir,
    bestEmptyMount: bestEmptyMount,
    emptyMountCount: emptyMountCount,
    mountName: mountName,
    dataOf: dataOf,
    buy: buy,
    buyAmmoBulk: buyAmmoBulk,
    getInventory: getInventory,
    equipWeapon: equipWeapon,
    equipPart: equipPart,
    equipMag: equipMag
  };
})();
