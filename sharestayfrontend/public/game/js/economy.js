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

  function iconKey(id) {
    if (!id) return 'icon';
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
      DD().Bus.emit('toast', { text: text, duration: 2.2 });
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

  function isSpecialAmmo(id) {
    var a = DD().Data.ammo && DD().Data.ammo[id];
    return !!(a && a.effect);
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

  function frontCell() {
    var S = DD().State;
    var x = S.px + 0.5;
    var y = S.py + 0.5;
    var d = S.dir || 0;
    var fx = x + Math.cos(d) * 1.5;
    var fy = y + Math.sin(d) * 1.5;
    return [Math.floor(fx), Math.floor(fy)];
  }

  function placeTrap(tid) {
    var S = DD().State;
    if (!S.traps) S.traps = [];
    var c = frontCell();
    S.traps.push({
      id: (S.traps.length + 1) * 1000 + Math.floor(Math.random() * 1000),
      tid: tid,
      x: c[0],
      y: c[1],
      cooldown: 0
    });
    try { DD().Bus.emit('trap:placed', { tid: tid, x: c[0], y: c[1] }); } catch (e) {}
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
    if (g.guns.length === 1) S.weapon = id;
    emitInv();
    try { DD().Bus.emit('purchase', { id: id, type: 'gun', price: price }); } catch (e) {}
    toast(d ? d.name + ' 구매! ' + fmt(price) + '코인' : '구매!');
    return { ok: true };
  }

  function buyAmmo(id) {
    var d = DD().Data.ammo && DD().Data.ammo[id];
    if (!d) return { ok: false, reason: '이미 가졌어요' };
    var price = d.price || 0;
    if (!canAfford(price)) return { ok: false, reason: '코인이 부족해요' };
    spend(price);
    var n = d.packSize || 10;
    if (isSpecialAmmo(id)) {
      addSpecial(id, n);
      autoLoadSpecial(id);
    } else {
      addAmmo(id, n);
    }
    emitInv();
    try { DD().Bus.emit('purchase', { id: id, type: 'ammo', price: price }); } catch (e) {}
    toast(d.name + ' +' + n + '발');
    return { ok: true };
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

  function buyTurret(id) {
    var d = DD().Data.turrets && DD().Data.turrets[id];
    var price = d ? d.price : 0;
    if (!canAfford(price)) return { ok: false, reason: '코인이 부족해요' };
    spend(price);
    addTurretOwned(id);
    emitInv();
    try { DD().Bus.emit('purchase', { id: id, type: 'turret', price: price }); } catch (e) {}
    toast(d ? d.name + ' 구매! 설치대에서 배치하세요' : '구매!');
    return { ok: true };
  }

  function buyHouse(id) {
    var S = DD().State;
    var D = DD().Data;
    if (id.indexOf('x') === 0) {
      var st = parseInt(id.slice(1), 10);
      if (S.expansion >= st) return { ok: false, reason: '이미 가졌어요' };
      var ex = D.expansions && D.expansions[id];
      var price = ex ? ex.price : 0;
      if (!canAfford(price)) return { ok: false, reason: '코인이 부족해요' };
      spend(price);
      try { DD().House.expand(st); } catch (e) {}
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
      var rf = D.reinforce && D.reinforce[id];
      var price2 = rf ? rf.price : 0;
      if (!canAfford(price2)) return { ok: false, reason: '코인이 부족해요' };
      spend(price2);
      try { DD().House.reinforce(id); } catch (e) {}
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
    if (!canAfford(price)) return { ok: false, reason: '코인이 부족해요' };
    spend(price);
    placeTrap(id);
    emitInv();
    try { DD().Bus.emit('purchase', { id: id, type: 'trap', price: price }); } catch (e) {}
    toast(d ? d.name + ' 설치! ' + fmt(price) + '코인' : '설치!');
    return { ok: true };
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
    if (id.indexOf('g_') === 0) return buyGun(id);
    if (id.indexOf('a_') === 0) return buyAmmo(id);
    if (id.indexOf('m_') === 0) return buyMag(id);
    if (id.indexOf('p_') === 0) return buyPart(id);
    if (id.indexOf('t_') === 0) return buyTurret(id);
    if (id.indexOf('tr_') === 0) return buyTrap(id);
    if (id.indexOf('d_') === 0) return buyDecor(id);
    if (id.indexOf('x') === 0 || id.indexOf('r_') === 0 || id === 'repair') return buyHouse(id);
    return { ok: false, reason: '이미 가졌어요' };
  }

  function makeItem(id, tab, price, locked, owned, canBuy, reason, name, desc, unlockDay) {
    return {
      id: id,
      tab: tab,
      name: name,
      desc: desc,
      icon: iconKey(id),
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
      var unlockDay = d.unlockDay || 1;
      var locked = unlockDay > S.day;
      var owned = g.guns.indexOf(id) !== -1;
      var canBuy = !locked && !owned && canAfford(price);
      var reason = locked ? '아직 잠겨 있어요' : (owned ? '이미 가졌어요' : (canAfford(price) ? '' : '코인이 부족해요'));
      out.push(makeItem(id, 'guns', price, locked, owned, canBuy, reason, d.name,
        '피해 ' + d.dmg + ' · 연사 ' + d.rof + ' · 탄창 ' + d.mag, unlockDay));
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
      var unlockDay = d.unlockDay || 1;
      var locked = unlockDay > S.day;
      var owned = false;
      if (isSpecialAmmo(id)) owned = (g.special[id] || 0) > 0;
      else owned = (g.ammo[id] || 0) > 0;
      var canBuy = !locked && canAfford(price);
      var reason = locked ? '아직 잠겨 있어요' : (canAfford(price) ? '' : '코인이 부족해요');
      var desc = '10발 ' + fmt(price) + '코인';
      if (d.effect) {
        if (d.effect.slow) desc += ' · 느려짐';
        else if (d.effect.freeze) desc += ' · 정지';
        else if (d.effect.pierce) desc += ' · 관통';
        else if (d.effect.splash) desc += ' · 폭발';
      }
      out.push(makeItem(id, 'ammo', price, locked, owned, canBuy, reason, d.name, desc, unlockDay));
    }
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
      var unlockDay = d.unlockDay || 1;
      var locked = unlockDay > S.day;
      var owned = g.magsOwned.indexOf(id) !== -1;
      var canBuy = !locked && !owned && canAfford(price);
      var reason = locked ? '아직 잠겨 있어요' : (owned ? '이미 가졌어요' : (canAfford(price) ? '' : '코인이 부족해요'));
      out.push(makeItem(id, 'gear', price, locked, owned, canBuy, reason, d.name,
        '탄창 +용량 · 자동 장착', unlockDay));
    }
    var pids = Object.keys(D.parts || {});
    for (var j = 0; j < pids.length; j++) {
      var pid = pids[j];
      var pd = D.parts[pid];
      var pprice = pd.price || 0;
      var punlock = pd.unlockDay || 1;
      var plocked = punlock > S.day;
      var powned = g.partsOwned.indexOf(pid) !== -1;
      var pcan = !plocked && !powned && canAfford(pprice);
      var preason = plocked ? '아직 잠겨 있어요' : (powned ? '이미 가졌어요' : (canAfford(pprice) ? '' : '코인이 부족해요'));
      out.push(makeItem(pid, 'gear', pprice, plocked, powned, pcan, preason, pd.name,
        '슬롯 ' + pd.slot + ' · 자동 장착', punlock));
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
      var unlockDay = d.unlockDay || 1;
      var locked = unlockDay > S.day;
      var owned = false;
      var canBuy = !locked && canAfford(price);
      var reason = locked ? '아직 잠겨 있어요' : (canAfford(price) ? '' : '코인이 부족해요');
      out.push(makeItem(id, 'turrets', price, locked, owned, canBuy, reason, d.name,
        '사거리 ' + d.range + ' · 피해 ' + d.dmg + ' · 자동 배치', unlockDay));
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
      var unlockDay = d.unlockDay || 1;
      var locked = unlockDay > S.day;
      var owned = S.expansion >= parseInt(id.slice(1), 10);
      var canBuy = !locked && !owned && canAfford(price);
      var reason = locked ? '아직 잠겨 있어요' : (owned ? '이미 가졌어요' : (canAfford(price) ? '' : '코인이 부족해요'));
      out.push(makeItem(id, 'house', price, locked, owned, canBuy, reason, d.name,
        '슬롯 ' + d.slots + ' · 구간 ' + d.segments + ' · 심장 ' + d.heartHp, unlockDay));
    }

    var rids = Object.keys(D.reinforce || {});
    for (var j = 0; j < rids.length; j++) {
      var rid = rids[j];
      var rd = D.reinforce[rid];
      var rprice = rd.price || 0;
      var runlock = rd.unlockDay || 1;
      var rlocked = runlock > S.day;
      var rowned = S.reinforce === rid;
      var rcan = !rlocked && !rowned && canAfford(rprice);
      var rreason = rlocked ? '아직 잠겨 있어요' : (rowned ? '이미 가졌어요' : (canAfford(rprice) ? '' : '코인이 부족해요'));
      out.push(makeItem(rid, 'house', rprice, rlocked, rowned, rcan, rreason, rd.name,
        '벽 ' + rd.wallHp + ' · 문 ' + rd.doorHp + ' · 창 ' + rd.windowHp, runlock));
    }

    var repairOwned = false;
    try {
      var segs = S.segments || [];
      for (var k = 0; k < segs.length; k++) {
        if (DD().House.getRepairCost(segs[k].id) > 0) { repairOwned = false; break; }
      }
      if (segs.length === 0) repairOwned = true;
    } catch (e) {}
    var repairCan = !repairOwned && true;
    var repairReason = repairOwned ? '이미 가졌어요' : '';
    out.push(makeItem('repair', 'house', 0, false, repairOwned, repairCan, repairReason, '집 수리',
      '모든 외벽 구간을 최대 내구도로 회복', 1));

    var tids = Object.keys(D.traps || {});
    for (var m = 0; m < tids.length; m++) {
      var tid = tids[m];
      var td = D.traps[tid];
      var tprice = td.price || 0;
      var tunlock = td.unlockDay || 1;
      var tlocked = tunlock > S.day;
      var tcan = !tlocked && canAfford(tprice);
      var treason = tlocked ? '아직 잠겨 있어요' : (canAfford(tprice) ? '' : '코인이 부족해요');
      out.push(makeItem(tid, 'house', tprice, tlocked, false, tcan, treason, td.name,
        '플레이어 앞 칸에 자동 설치', tunlock));
    }

    var mids = Object.keys(D.mounts || {});
    for (var n = 0; n < mids.length; n++) {
      var mid = mids[n];
      var md = D.mounts[mid];
      var mprice = md.price || 0;
      var munlock = md.unlockDay || 1;
      var mlocked = munlock > S.day;
      var mowned = false;
      var mcan = !mlocked && canAfford(mprice);
      var mreason = mlocked ? '아직 잠겨 있어요' : (canAfford(mprice) ? '' : '코인이 부족해요');
      out.push(makeItem(mid, 'house', mprice, mlocked, mowned, mcan, mreason, md.name,
        '터렛 설치대 · 슬롯 ' + md.slots, munlock));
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
      var unlockDay = d.unlockDay || 1;
      var locked = unlockDay > S.day;
      var owned = hasDecor(id);
      var canBuy = !locked && !owned && canAfford(price);
      var reason = locked ? '아직 잠겨 있어요' : (owned ? '이미 가졌어요' : (canAfford(price) ? '' : '코인이 부족해요'));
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
    var amt = Math.round(sb * S.day * ratio);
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
    buy: buy,
    getInventory: getInventory,
    equipWeapon: equipWeapon,
    equipPart: equipPart,
    equipMag: equipMag
  };
})();
