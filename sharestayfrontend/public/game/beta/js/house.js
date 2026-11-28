(function () {
  'use strict';

  var S = window.DD.State;
  var Bus = window.DD.Bus;
  var Utils = window.DD.Utils;
  var Data = window.DD.Data;

  var MAX_TRAPS = 6;
  var BARRICADE_PRICE_DIV = 4;
  var BARRICADE_DEFAULT_PRICE = 50;
  var REINFORCE_ORDER = ['r_wood', 'r_brick', 'r_steel', 'r_titanium'];
  var REINFORCE_INDEX = {
    r_wood: 0,
    r_brick: 1,
    r_steel: 2,
    r_titanium: 3
  };
  var DECOR_SPOTS = [
    [1, 1], [1, 31], [31, 1], [31, 31],
    [16, 1], [16, 31], [1, 16], [31, 16]
  ];
  var HEART_REPAIR_PER_HP = 0.2;
  var HEART_REPAIR_MIN = 5;
  // 아침 자동 금고 회복(잃은 체력의 비율). 0: 금고 회복은 아침 응급 보수(DayNight.endNight → morningPatch: 5일차까지 최대치의 25%, 이후 10%)
  // 한 번만 — 예전엔 0.4 로 두 번 회복돼 밤에 입은 피해가 거의 다 사라졌다. 나머지는 낮에 코인으로 수리(getHeartRepairCost).
  var HEART_AUTO_HEAL_FRAC = 0;

  var heartWarn50 = false;
  var heartWarn25 = false;

  function getSeg(id) {
    for (var i = 0; i < S.segments.length; i++) {
      if (S.segments[i].id === id) return S.segments[i];
    }
    return null;
  }

  function recalcTotals() {
    var hp = 0;
    var max = 0;
    for (var i = 0; i < S.segments.length; i++) {
      var s = S.segments[i];
      hp += s.hp;
      max += s.maxHp;
    }
    S.houseHp = hp;
    S.houseMaxHp = max;
  }

  function applyReinforce() {
    var r = Data.reinforce[S.reinforce];
    if (!r) return;
    for (var i = 0; i < S.segments.length; i++) {
      var s = S.segments[i];
      var newMax = 0;
      if (s.type === 'wall') newMax = r.wallHp;
      else if (s.type === 'door') newMax = r.doorHp;
      else if (s.type === 'window') newMax = r.windowHp;
      newMax = Math.round(newMax * cfg('houseHp'));
      if (newMax <= 0) continue;
      var ratio = s.maxHp > 0 ? s.hp / s.maxHp : 1;
      s.maxHp = newMax;
      s.hp = Math.max(0, Math.min(newMax, Math.round(newMax * ratio)));
    }
    recalcTotals();
  }

  function cfg(k) { return window.DD.Cfg ? window.DD.Cfg.get(k) : 1; }

  function buildSegments() {
    var stage = window.DD.Maps.stages[S.expansion];
    var defs = stage ? stage.segments : [];
    var r = Data.reinforce[S.reinforce];
    S.segments = [];
    for (var i = 0; i < defs.length; i++) {
      var d = defs[i];
      var max = 0;
      if (d.type === 'wall') max = r.wallHp;
      else if (d.type === 'door') max = r.doorHp;
      else if (d.type === 'window') max = r.windowHp;
      max = Math.round(max * cfg('houseHp'));
      S.segments.push({
        id: d.id,
        type: d.type,
        cells: d.cells,
        hp: max,
        maxHp: max,
        broken: false,
        barricade: 0
      });
    }
    recalcTotals();
  }

  function init() {
    S.expansion = 0;
    S.reinforce = 'r_wood';
    S.traps = [];
    S.decor = [];
    S.heartHp = 100;
    S.heartMaxHp = 100;
    S.houseHp = 0;
    S.houseMaxHp = 0;
    heartWarn50 = false;
    heartWarn25 = false;
    buildSegments();
    var stage = window.DD.Maps.stages[0];
    if (stage && stage.heart) {
      var exp = Data.expansions['x0'];
      S.heartMaxHp = Math.round((exp ? exp.heartHp : 100) * cfg('vaultHp'));
      S.heartHp = S.heartMaxHp;
    }
    Bus.on('day:start', onDayStart);
  }

  // 새 게임용 초기화(이벤트 재등록 없음)
  function reset() {
    S.expansion = 0;
    S.reinforce = 'r_wood';
    S.traps = [];
    S.decor = [];
    heartWarn50 = false;
    heartWarn25 = false;
    buildSegments();
    var exp = Data.expansions['x0'];
    S.heartMaxHp = Math.round((exp ? exp.heartHp : 1500) * cfg('vaultHp'));
    S.heartHp = S.heartMaxHp;
  }

  function onDayStart() {
    if (S.heartHp < S.heartMaxHp) {
      var lost = S.heartMaxHp - S.heartHp;
      var heal = Math.floor(lost * HEART_AUTO_HEAL_FRAC);
      if (heal > 0) {
        S.heartHp = Math.min(S.heartMaxHp, S.heartHp + heal);
        Bus.emit('toast', { text: '🔧 밤새 금고를 손봤어요 +' + heal, duration: 2000 });
      }
    }
  }

  function getRepairRate() {
    if (Data.house && Data.house.repairCostPerHp) {
      return Data.house.repairCostPerHp;
    }
    return 0.15;
  }

  function getRepairCost(id) {
    var s = getSeg(id);
    if (!s) return 0;
    var rate = getRepairRate();
    var cost = Math.ceil((s.maxHp - s.hp) * rate);
    if (cost < 5) cost = 5;
    return cost;
  }

  function repairSegment(id) {
    var s = getSeg(id);
    if (!s) return;
    var cost = getRepairCost(id);
    if (cost <= 0) return;
    if (window.DD.Economy && window.DD.Economy.canAfford && !window.DD.Economy.canAfford(cost)) {
      Bus.emit('toast', { text: '코인이 부족합니다', duration: 1500 });
      return;
    }
    if (window.DD.Economy && window.DD.Economy.spend) {
      window.DD.Economy.spend(cost);
    }
    s.hp = s.maxHp;
    s.broken = false;
    if (window.DD.Map && window.DD.Map.repairSegment) {
      window.DD.Map.repairSegment(id, s.hp);
    }
    recalcTotals();
    Bus.emit('segment:repaired', { id: id, hp: s.hp });
  }

  function getHeartRepairCost() {
    var lost = S.heartMaxHp - S.heartHp;
    if (lost <= 0) return 0;
    var cost = Math.ceil(lost * HEART_REPAIR_PER_HP);
    if (cost < HEART_REPAIR_MIN) cost = HEART_REPAIR_MIN;
    return cost;
  }

  function repairHeart() {
    var cost = getHeartRepairCost();
    if (cost <= 0) return;
    if (window.DD.Economy && window.DD.Economy.canAfford && !window.DD.Economy.canAfford(cost)) {
      Bus.emit('toast', { text: '코인이 부족합니다', duration: 1500 });
      return;
    }
    if (window.DD.Economy && window.DD.Economy.spend) {
      window.DD.Economy.spend(cost);
    }
    S.heartHp = S.heartMaxHp;
    heartWarn50 = false;
    heartWarn25 = false;
    Bus.emit('segment:repaired', { id: 'heart', hp: S.heartHp });
  }

  function repairAll() {
    var items = [];
    for (var i = 0; i < S.segments.length; i++) {
      var s = S.segments[i];
      var segCost = getRepairCost(s.id);
      if (segCost > 0) {
        items.push({ kind: 'seg', id: s.id, cost: segCost });
      }
    }
    var heartCost = getHeartRepairCost();
    if (heartCost > 0) {
      items.push({ kind: 'heart', id: 'heart', cost: heartCost });
    }
    var I = window.DD.Indoor;
    if (I) for (var g = -1; g < 2; g++) {   // -1: 2부 지하 방폭문
      var gc = I.gateRepairCost(g);
      if (gc > 0) items.push({ kind: 'gate', id: g, cost: gc });
    }
    items.sort(function (a, b) { return a.cost - b.cost; });
    for (var j = 0; j < items.length; j++) {
      var it = items[j];
      if (window.DD.Economy && window.DD.Economy.canAfford && !window.DD.Economy.canAfford(it.cost)) {
        continue;
      }
      if (it.kind === 'seg') {
        repairSegment(it.id);
      } else if (it.kind === 'gate') {
        I.repairGate(it.id);
      } else {
        repairHeart();
      }
    }
  }

  function getReinforceCost(id) {
    var idx = REINFORCE_INDEX[S.reinforce];
    if (idx === undefined) return 0;
    var next = REINFORCE_ORDER[idx + 1];
    if (!next) return 0;
    var r = Data.reinforce[next];
    return r ? r.price : 0;
  }

  function reinforce(id) {
    var idx = REINFORCE_INDEX[S.reinforce];
    if (idx === undefined) return;
    var next = REINFORCE_ORDER[idx + 1];
    if (!next) return;
    var r = Data.reinforce[next];
    var cost = r ? r.price : 0;
    if (window.DD.Economy && window.DD.Economy.canAfford && !window.DD.Economy.canAfford(cost)) {
      Bus.emit('toast', { text: '코인이 부족합니다', duration: 1500 });
      return;
    }
    if (window.DD.Economy && window.DD.Economy.spend) {
      window.DD.Economy.spend(cost);
    }
    S.reinforce = next;
    applyReinforce();
    Bus.emit('purchase', { id: next, type: 'reinforce', price: cost });
  }

  function addBarricade(segId) {
    var s = getSeg(segId);
    if (!s) return;
    if (s.type !== 'door' && s.type !== 'window') return;
    var r = Data.reinforce[S.reinforce];
    var price = BARRICADE_DEFAULT_PRICE;
    if (r && r.price) {
      price = Math.round(r.price / BARRICADE_PRICE_DIV);
    }
    if (window.DD.Economy && window.DD.Economy.canAfford && !window.DD.Economy.canAfford(price)) {
      Bus.emit('toast', { text: '코인이 부족합니다', duration: 1500 });
      return;
    }
    if (window.DD.Economy && window.DD.Economy.spend) {
      window.DD.Economy.spend(price);
    }
    s.barricade = r ? r.barricadeHp : 10;
    noteSeg(segId);
    Bus.emit('purchase', { id: 'barricade', type: 'barricade', price: price });
  }

  function getExpandCost(stage) {
    var key = 'x' + stage;
    var e = Data.expansions[key];
    return e ? e.price : 0;
  }

  function expand() {
    var next = S.expansion + 1;
    if (next > 4) return;
    var key = 'x' + next;
    var e = Data.expansions[key];
    if (!e) return;
    if (window.DD.Economy && window.DD.Economy.canAfford && !window.DD.Economy.canAfford(e.price)) {
      Bus.emit('toast', { text: '코인이 부족합니다', duration: 1500 });
      return;
    }
    if (window.DD.Economy && window.DD.Economy.spend) {
      window.DD.Economy.spend(e.price);
    }
    S.expansion = next;
    S.heartMaxHp = Math.round(e.heartHp * cfg('vaultHp'));
    S.heartHp = S.heartMaxHp;
    heartWarn50 = false;
    heartWarn25 = false;
    if (window.DD.Map && window.DD.Map.load) {
      window.DD.Map.load(next);
    }
    buildSegments();
    Bus.emit('expansion:done', { stage: next });
  }

  function placeTrap(trId, x, y) {
    if (S.traps.length >= MAX_TRAPS) {
      Bus.emit('toast', { text: '함정은 최대 6개까지 설치할 수 있습니다', duration: 1500 });
      return;
    }
    var t = Data.traps[trId];
    if (!t) return;
    if (window.DD.Economy && window.DD.Economy.canAfford && !window.DD.Economy.canAfford(t.price)) {
      Bus.emit('toast', { text: '코인이 부족합니다', duration: 1500 });
      return;
    }
    if (window.DD.Economy && window.DD.Economy.spend) {
      window.DD.Economy.spend(t.price);
    }
    var id = S.traps.length ? S.traps[S.traps.length - 1].id + 1 : 1;
    S.traps.push({ id: id, tid: trId, x: x, y: y, cooldown: 0 });
    Bus.emit('purchase', { id: trId, type: 'trap', price: t.price });
  }

  function placeDecor(dId) {
    var d = Data.decor[dId];
    if (!d) return;
    if (window.DD.Economy && window.DD.Economy.canAfford && !window.DD.Economy.canAfford(d.price)) {
      Bus.emit('toast', { text: '코인이 부족합니다', duration: 1500 });
      return;
    }
    if (window.DD.Economy && window.DD.Economy.spend) {
      window.DD.Economy.spend(d.price);
    }
    var id = S.decor.length ? S.decor[S.decor.length - 1].id + 1 : 1;
    var spot = DECOR_SPOTS[S.decor.length % DECOR_SPOTS.length];
    S.decor.push({ id: id, did: dId, x: spot[0], y: spot[1] });
    Bus.emit('purchase', { id: dId, type: 'decor', price: d.price });
  }

  function checkTraps(dt) {
    if (S.phase !== 'night') return;
    for (var i = 0; i < S.traps.length; i++) {
      var tr = S.traps[i];
      if (tr.cooldown > 0) {
        tr.cooldown -= dt;
        continue;
      }
      var def = Data.traps[tr.tid];
      if (!def) continue;
      var hit = false;
      var zombies = S.zombies;
      var tfl = tr.fl | 0;   // 함정은 놓은 층에서만(옛 저장: 1층)
      for (var j = 0; j < zombies.length; j++) {
        var z = zombies[j];
        if (z.state === 'dying' || z.state === 'spawn' || (z.fl | 0) !== tfl || z.climb) continue;
        var dx = z.x - (tr.x + 0.5);
        var dy = z.y - (tr.y + 0.5);
        if (dx * dx + dy * dy <= 0.5) {
          hit = true;
          break;
        }
      }
      if (!hit) continue;
      tr.cooldown = def.cooldown || 1;
      Bus.emit('trap:triggered', { id: tr.id, tid: tr.tid, x: tr.x, y: tr.y, fl: tfl });
      var eff = def.effect;
      if (!eff) continue;
      for (var k = 0; k < zombies.length; k++) {
        var zz = zombies[k];
        if (zz.state === 'dying' || zz.state === 'spawn' || (zz.fl | 0) !== tfl) continue;
        var ddx = zz.x - (tr.x + 0.5);
        var ddy = zz.y - (tr.y + 0.5);
        if (ddx * ddx + ddy * ddy > 0.5) continue;
        if (eff.slow) {
          if (window.DD.Zombies && window.DD.Zombies.applyEffect) {
            window.DD.Zombies.applyEffect(zz.id, 'slow', eff.slow.t);
          }
        }
        if (eff.dmg) {
          if (window.DD.Zombies && window.DD.Zombies.damage) {
            window.DD.Zombies.damage(zz.id, eff.dmg, 'trap');
          }
        }
        if (eff.stun) {
          if (window.DD.Zombies && window.DD.Zombies.applyEffect) {
            window.DD.Zombies.applyEffect(zz.id, 'freeze', eff.stun);
          }
        }
      }
    }
  }

  function getBonus() {
    var vision = 0;
    var coinMul = 0;
    var comboMul = 0;
    for (var i = 0; i < S.decor.length; i++) {
      var d = Data.decor[S.decor[i].did];
      if (!d || !d.bonus) continue;
      if (d.bonus.vision) vision += d.bonus.vision;
      if (d.bonus.coinMul) coinMul += d.bonus.coinMul;
      if (d.bonus.comboMul) comboMul += d.bonus.comboMul;
    }
    return { vision: vision, coinMul: coinMul, comboMul: comboMul };
  }

  function getHeartDmgMul() {
    if (Data.heartDmgMul !== undefined) return Data.heartDmgMul;
    if (Data.economy && Data.economy.heartDmgMul !== undefined) return Data.economy.heartDmgMul;
    if (Data.house && Data.house.heartDmgMul !== undefined) return Data.house.heartDmgMul;
    return 0.5;
  }

  // 처음 며칠은 금고 피해를 줄여 준다(처음 하는 사람이 집 안 사정을 배우는 동안): 1일 50% → 5일차부터 100%
  function earlyHeartMul() {
    var d = S.day || 1;
    if (S.endless || d >= 5) return 1;
    return 0.5 + 0.125 * (d - 1);
  }

  function damageHeart(n) {
    var actual = n * getHeartDmgMul() * earlyHeartMul() * (window.DD.Act2 && window.DD.Act2.heartMul ? window.DD.Act2.heartMul() : 1);
    S.heartHp -= actual;
    Bus.emit('heart:hit', { damage: actual, remaining: Math.max(0, S.heartHp) });
    var ratio = S.heartMaxHp > 0 ? S.heartHp / S.heartMaxHp : 1;
    if (!heartWarn50 && ratio <= 0.5) {
      heartWarn50 = true;
      if (window.DD.UI && window.DD.UI.showBanner) {
        window.DD.UI.showBanner('⚠️ 금고가 위험합니다! (50% 이하)', 'danger', 3000);
      }
    }
    if (!heartWarn25 && ratio <= 0.25) {
      heartWarn25 = true;
      if (window.DD.UI && window.DD.UI.showBanner) {
        window.DD.UI.showBanner('🚨 금고가 곧 파괴됩니다! (25% 이하)', 'danger', 3000);
      }
    }
    if (S.heartHp <= 0) {
      S.heartHp = 0;
      if (window.DD.DayNight && window.DD.DayNight.gameOver) {
        window.DD.DayNight.gameOver();
      }
    }
  }

  function getSegmentLocationName(seg) {
    var stage = window.DD.Maps.stages[S.expansion];
    var heart = stage ? stage.heart : [16, 16];
    var hx = heart[0] + 0.5;
    var hy = heart[1] + 0.5;
    var sx = 0;
    var sy = 0;
    var count = 0;
    for (var i = 0; i < seg.cells.length; i++) {
      sx += seg.cells[i][0] + 0.5;
      sy += seg.cells[i][1] + 0.5;
      count++;
    }
    if (count > 0) {
      sx /= count;
      sy /= count;
    }
    var dx = sx - hx;
    var dy = sy - hy;
    var dirName = '';
    if (Math.abs(dx) > Math.abs(dy)) {
      dirName = dx > 0 ? '동' : '서';
    } else {
      dirName = dy > 0 ? '남' : '북';
    }
    var typeName = '';
    if (seg.type === 'wall') typeName = '벽';
    else if (seg.type === 'door') typeName = '문';
    else if (seg.type === 'window') typeName = '창문';
    return dirName + typeName;
  }

  // 좀비 길찾기(1층 흐름장)에 구간 HP 변화를 알린다: 비용 단계가 바뀔 때만 다시 계산됨
  function noteSeg(id) {
    if (window.DD.Map && window.DD.Map.noteSegHp) window.DD.Map.noteSegHp(id);
  }

  function damageSegment(id, dmg) {
    var s = getSeg(id);
    if (!s || s.broken) return;
    if (s.barricade > 0) {
      s.barricade -= dmg;
      if (s.barricade <= 0) {
        s.barricade = 0;
        Bus.emit('barricade:broken', { segmentId: id });
      }
      noteSeg(id);
      return;
    }
    s.hp -= dmg;
    noteSeg(id);
    Bus.emit('segment:hit', { id: id, damage: dmg, remaining: Math.max(0, s.hp) });
    if (s.hp <= 0) {
      s.hp = 0;
      s.broken = true;
      if (window.DD.Map && window.DD.Map.breakSegment) {
        window.DD.Map.breakSegment(id);
      }
      S.stats.breaches = (S.stats.breaches || 0) + 1;
      if (!(window.DD.Map && window.DD.Map.breakSegment)) {
        Bus.emit('segment:broken', { id: id, type: s.type });
      }
      var locName = getSegmentLocationName(s);
      if (window.DD.UI && window.DD.UI.showBanner) {
        window.DD.UI.showBanner('⚠️ ' + locName + ' 뚫림! 금고가 위험해요', 'danger', 3000);
      }
    }
    recalcTotals();
  }

  // 아침 응급 보수(무료): 부서진 벽·창문은 판자로 막아 segFrac 까지, 금고는 최대치의 heartFrac 만큼 회복
  function morningPatch(segFrac, heartFrac) {
    var fixed = 0, healed = 0;
    var segs = S.segments || [];
    for (var i = 0; i < segs.length; i++) {
      var s = segs[i];
      var floor = Math.round(s.maxHp * segFrac);
      if (s.broken || s.hp < floor) {
        if (s.broken) fixed++;
        s.hp = Math.max(s.hp, floor);
        s.broken = false;
        if (window.DD.Map && window.DD.Map.repairSegment) window.DD.Map.repairSegment(s.id, s.hp);
      }
    }
    if (heartFrac > 0 && S.heartHp < S.heartMaxHp) {
      var before = S.heartHp;
      S.heartHp = Math.min(S.heartMaxHp, S.heartHp + S.heartMaxHp * heartFrac);
      healed = Math.round(S.heartHp - before);
      if (S.heartHp / S.heartMaxHp > 0.5) heartWarn50 = false;
      if (S.heartHp / S.heartMaxHp > 0.25) heartWarn25 = false;
    }
    if (window.DD.Indoor && window.DD.Indoor.morningPatch) fixed += window.DD.Indoor.morningPatch(segFrac);
    recalcTotals();
    if (fixed || healed) Bus.emit('segment:repaired', { id: 'morning', hp: 0 });
    return { fixed: fixed, healed: healed };
  }

  window.DD.House = {
    morningPatch: morningPatch,
    init: init,
    reset: reset,
    damageSegment: damageSegment,
    damageHeart: damageHeart,
    repairSegment: repairSegment,
    repairAll: repairAll,
    repairHeart: repairHeart,
    getHeartRepairCost: getHeartRepairCost,
    reinforce: reinforce,
    addBarricade: addBarricade,
    expand: expand,
    getRepairCost: getRepairCost,
    getReinforceCost: getReinforceCost,
    getExpandCost: getExpandCost,
    placeTrap: placeTrap,
    placeDecor: placeDecor,
    checkTraps: checkTraps,
    getBonus: getBonus
  };
})();
