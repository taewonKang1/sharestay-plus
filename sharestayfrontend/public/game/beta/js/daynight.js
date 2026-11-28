(function () {
  'use strict';

  var DD = window.DD;
  if (!DD) {
    return;
  }

  var MAX_CONCURRENT = 40;
  var BOSS_WARN_TIME = 2.5;
  var FADE_SPEED = 2.5;
  var BEST_KEY = 'zhbeta_best_v1';

  var DayNight = {
    _spawnQueue: [],
    _waves: [],
    _elapsed: 0,
    _clearedNotified: false,
    _reviveT: 0,
    _bossSpawned: false,
    _bossWarned: false,
    _tickAcc: 0,
    _fade: 0,
    _fadeTarget: 0,
    _aiRecord: null,
    _ended: false,
    _gameOver: false,
    _firstDayStarted: false
  };

  function getDayData(day) {
    var d = DD.Data.days(day);
    return d;
  }

  function getSpawnData() {
    return DD.Data.spawn;
  }

  function getZombieData(type) {
    return DD.Data.zombies[type];
  }

  function getEconomyData() {
    return DD.Data.economy;
  }

  function clamp(v, min, max) {
    if (v < min) return min;
    if (v > max) return max;
    return v;
  }

  function randFloat(min, max) {
    return min + Math.random() * (max - min);
  }

  var SIDE_NAME = { n: '북쪽', s: '남쪽', e: '동쪽', w: '서쪽' };
  var REVIVE_TIME = 8;

  function pickZombieType(day) {
    var mix = getSpawnData().mix(day);
    if (mix.z_runner && DD.Cfg) { mix = Object.assign({}, mix); mix.z_runner *= Math.max(0, DD.Cfg.get('runnerRatio')); }
    var keys = Object.keys(mix);
    var sum = 0;
    for (var j = 0; j < keys.length; j++) { sum += mix[keys[j]]; }
    var r = Math.random() * sum;
    var acc = 0;
    for (var i = 0; i < keys.length; i++) {
      acc += mix[keys[i]];
      if (r <= acc) { return keys[i]; }
    }
    return keys[keys.length - 1] || 'z_slow';
  }

  // 밤 전체를 여러 무리(wave)로 나눈다. 각 무리는 1~3 방향에서 동시에 몰려온다.
  // 뒤쪽 무리일수록 크다. 방향은 출현 직전(경고 시점)에 플레이어와 먼 쪽으로 정한다.
  function buildWaves(day) {
    var sp = getSpawnData();
    var dayData = getDayData(day);
    var total = sp.total(day);
    var nWaves = sp.waves(day);
    var nightTime = dayData.nightTime;
    var active = nightTime * (sp.activeFrac || 0.8);
    var first = day <= 1 ? 8 : 5;
    if (DD.Cfg) {
      // 관리자 난이도: 마릿수 = 기본 × spawnCount × daySpawn[일차], 무리 간격 × spawnInterval(밤 끝 10초 전까지)
      total = Math.max(1, Math.round(total * DD.Cfg.get('spawnCount') * DD.Cfg.daySpawn(day)));
      active = Math.min(nightTime - 10, first + (active - first) * DD.Cfg.get('spawnInterval'));
      if (active < first) { active = first; }
    }
    var weights = [], wsum = 0, i;
    for (i = 0; i < nWaves; i++) { var w = 1 + i * 0.35; weights.push(w); wsum += w; }
    var waves = [];
    var left = total;
    for (i = 0; i < nWaves; i++) {
      var n = (i === nWaves - 1) ? left : Math.max(2, Math.round(total * weights[i] / wsum));
      if (n > left) { n = left; }
      left -= n;
      var types = [];
      for (var k = 0; k < n; k++) { types.push(pickZombieType(day)); }
      // 2일차부터 무리마다 러너 1마리는 보장하지 않음 — 섞임 그대로
      var t = first + (active - first) * (nWaves === 1 ? 0 : i / (nWaves - 1));
      waves.push({ t: t, types: types, sides: Math.min(sp.sides(day), Math.max(1, Math.ceil(n / 3))), warned: false, done: false });
    }
    if (dayData.boss) {
      // 보스는 밤의 40% 지점 무리에 합류
      var bt = nightTime * 0.4;
      var bi = 0, bd = 1e9;
      for (i = 0; i < waves.length; i++) { var dd = Math.abs(waves[i].t - bt); if (dd < bd) { bd = dd; bi = i; } }
      waves[bi].boss = dayData.boss;
    }
    return waves;
  }

  // 플레이어가 바라보는 쪽(정면)에 가까운 방향
  function frontSide(list) {
    var map = DD.Map, sp = map.getSpawns ? map.getSpawns() : [];
    var best = null, bd = 1e9, minD = getSpawnData().spawnMinDist || 9;
    for (var i = 0; i < sp.length; i++) {
      var sx = sp[i][0] + 0.5, sy = sp[i][1] + 0.5;
      var d = Math.sqrt((sx - DD.State.px) * (sx - DD.State.px) + (sy - DD.State.py) * (sy - DD.State.py));
      if (d <= minD) { continue; }
      var a = Math.atan2(sy - DD.State.py, sx - DD.State.px) - (DD.State.dir || 0);
      while (a > Math.PI) { a -= Math.PI * 2; }
      while (a < -Math.PI) { a += Math.PI * 2; }
      if (Math.abs(a) < bd) { bd = Math.abs(a); best = map.spawnSide(sp[i]); }
    }
    return best;
  }

  function chooseSides(count, idx) {
    var list = DD.Zombies.sidesByDistance ? DD.Zombies.sidesByDistance() : [{ side: 'n' }];
    // 1~2일차 첫 무리는 플레이어 정면에서 온다(처음 하는 사람도 바로 보고 쏠 수 있게)
    // 1~2일차는 모든 무리가 정면에서, 3일차는 첫 무리만 정면에서
    if (DD.State.day <= 2 || (DD.State.day === 3 && idx === 0)) {
      var f = frontSide(list);
      if (f) { return [f]; }
    }
    // 네 방향 모두에서 고르게(날마다·무리마다 다르게). 예전엔 플레이어에게 가장 가까운 쪽을 늘 뺐는데,
    // 밤에 집 안(가운데보다 한쪽)에 있으면 같은 쪽이 매번 빠져 그 벽은 한 번도 맞지 않았다.
    // 플레이어가 마당에 나와 있을 때만 바로 코앞 쪽을 뺀다(생성 지점은 어차피 spawnMinDist 보다 먼 곳).
    var pool = list.slice(0);
    var pIn = DD.Map && DD.Map.isInside ? DD.Map.isInside(DD.State.px, DD.State.py, DD.State.floor | 0) : false;
    if (!pIn && pool.length > 2) { pool.pop(); }
    // 바로 앞 무리가 온 쪽은 뒤로(연달아 같은 쪽만 오지 않게)
    var last = DayNight._lastSides || [];
    pool.sort(function (a, b) { return (last.indexOf(a.side) >= 0 ? 1 : 0) - (last.indexOf(b.side) >= 0 ? 1 : 0) || (Math.random() - 0.5); });
    var out = [];
    // 3~6일차: 무리의 절반 남짓은 앞마당(남쪽, 첫 터렛·플레이어 자리) 쪽에서도 온다 — 터렛 하나로 버티던 초반 난이도 유지
    if (DD.State.day <= 6 && Math.random() < 0.6) {
      for (var fi = 0; fi < pool.length; fi++) if (pool[fi].side === 's') { out.push(pool.splice(fi, 1)[0].side); break; }
    }
    while (out.length < count && pool.length) {
      var k = Math.floor(Math.random() * Math.min(pool.length, 2 + out.length));
      out.push(pool.splice(k, 1)[0].side);
    }
    if (!out.length) { out.push('n'); }
    DayNight._lastSides = out.slice();
    return out;
  }

  function warnWave(w, idx) {
    w.warned = true;
    w.sideList = chooseSides(w.sides, idx);
    var names = [];
    for (var i = 0; i < w.sideList.length; i++) { names.push(SIDE_NAME[w.sideList[i]] || w.sideList[i]); }
    var count = w.types.length + (w.boss ? 1 : 0);
    var text = w.boss
      ? '⚠️ ' + names.join('·') + '에서 보스와 좀비 ' + w.types.length + '마리가 몰려온다!'
      : '⚠️ ' + names.join('·') + '에서 좀비 ' + count + '마리가 몰려온다!';
    DD.Bus.emit('wave:incoming', {
      wave: idx + 1, waves: DayNight._waves.length, sides: w.sideList.slice(), names: names,
      count: count, boss: w.boss || null, inSec: getSpawnData().warnTime || 3, text: text
    });
    DD.Bus.emit('toast', { text: text, duration: 3000 });
  }

  // 무리 출현: 방향별로 나눠 0.35초 간격으로 땅에서 솟아오른다
  function releaseWave(w) {
    w.done = true;
    var q = DayNight._spawnQueue;
    var elapsed = DayNight._elapsed;
    var sides = w.sideList || ['n'];
    for (var i = 0; i < w.types.length; i++) {
      q.push({ type: w.types[i], side: sides[i % sides.length], at: elapsed + Math.floor(i / sides.length) * 0.35 * (DD.Cfg ? DD.Cfg.get('spawnInterval') : 1) });
    }
    if (w.boss) {
      q.push({ type: w.boss, side: sides[0], at: elapsed + 0.5, isBoss: true });
    }
    q.sort(function (a, b) { return a.at - b.at; });
  }

  function updateWaves(dt) {
    DayNight._elapsed += dt;
    // 남은 시간이 바깥에서 줄어들면(시험 도구 등) 그만큼 무리 시간표도 따라간다
    var nt = getDayData(DD.State.day).nightTime;
    if (nt && DD.State.timeLeft >= 0) { DayNight._elapsed = Math.max(DayNight._elapsed, nt - DD.State.timeLeft); }
    var el = DayNight._elapsed;
    var warn = getSpawnData().warnTime || 3;
    var waves = DayNight._waves;
    // 빈 시간 줄이기: 첫 무리가 나온 뒤 마당이 비면(살아 있는 좀비 0, 대기열 0) 다음 무리를 곧바로 당겨 온다
    if (waves.length && waves[0].done && DayNight._spawnQueue.length === 0 && DD.Zombies.getAliveCount() === 0) {
      for (var j = 0; j < waves.length; j++) {
        if (!waves[j].warned) {
          if (waves[j].t > el + warn + 1) { waves[j].t = el + warn + 1; }
          break;
        }
      }
    }
    for (var i = 0; i < waves.length; i++) {
      var w = waves[i];
      if (!w.warned && el >= w.t - warn) {
        warnWave(w, i);
        if (w.boss && !DayNight._bossWarned) {
          DayNight._bossWarned = true;
          var bd = getZombieData(w.boss);
          DD.Bus.emit('boss:incoming', { type: w.boss, name: bd ? bd.name : '보스', inSec: warn });
          DD.Bus.emit('toast', { text: '👹 보스 ' + (bd ? bd.name : '') + ' 접근 중!', duration: 3500 });
        }
      }
      if (!w.done && el >= w.t) { releaseWave(w); }
    }
    var q = DayNight._spawnQueue;
    var cap = getSpawnData().maxAlive || MAX_CONCURRENT;
    // 2부(16일차~): 좀비가 꽉 차 대기열이 막혀도 때가 된 보스는 줄 맨 앞으로(1~15일차는 예전 그대로)
    if (DD.Act2 && DD.Act2.active && DD.Act2.active() && q.length && !q[0].isBoss) {
      for (var bi = 1; bi < q.length && q[bi].at <= el; bi++) if (q[bi].isBoss) { q.unshift(q.splice(bi, 1)[0]); break; }
    }
    while (q.length && q[0].at <= el) {
      if (!q[0].isBoss && DD.Zombies.getAliveCount() >= cap) { break; }
      var it = q.shift();
      var p = DD.Zombies.getSpawnPoint(it.side);
      var z = DD.Zombies.spawn(it.type, { x: p.x, y: p.y, side: it.side });
      if (it.isBoss && z) {
        DayNight._bossSpawned = true;
        DD.Bus.emit('boss:spawn', { id: z.id, type: z.type, x: z.x, y: z.y });
      }
    }
  }

  function allWavesCleared() {
    var waves = DayNight._waves;
    for (var i = 0; i < waves.length; i++) { if (!waves[i].done) { return false; } }
    return DayNight._spawnQueue.length === 0 && DD.Zombies.getAliveCount() === 0;
  }

  function wavesLeft() {
    var n = 0;
    for (var i = 0; i < DayNight._waves.length; i++) { if (!DayNight._waves[i].done) { n++; } }
    return n;
  }

  function updateFade(dt) {
    var target = DayNight._fadeTarget;
    var current = DayNight._fade;
    if (current === target) {
      return;
    }

    var diff = target - current;
    var step = FADE_SPEED * dt;
    if (Math.abs(diff) <= step) {
      DayNight._fade = target;
    } else {
      DayNight._fade += (diff > 0 ? step : -step);
    }
    DD.State.fade = DayNight._fade;
  }

  function saveGame() {
    try {
      DD.Save.save();
    } catch (e) {
      // ignore
    }
  }

  function updateBestRecord(day) {
    try {
      var best = parseInt(localStorage.getItem(BEST_KEY) || '0', 10);
      if (day > best) {
        localStorage.setItem(BEST_KEY, String(day));
      }
    } catch (e) {
      // ignore
    }
  }

  function clearZombiesWithSmoke() {
    var zombies = DD.State.zombies;
    for (var i = zombies.length - 1; i >= 0; i--) {
      var z = zombies[i];
      if (z.state !== 'dying' && DD.FX) {
        DD.FX.effect('smoke', z.x, z.y, {
          z: 0.5, life: 1.0, vx: randFloat(-0.5, 0.5), vy: randFloat(-0.5, 0.5), color: '#88cc88'
        });
      }
    }
    if (DD.Zombies && DD.Zombies.clear) { DD.Zombies.clear(); }
    else { DD.State.zombies.length = 0; }
  }

  function resetStats() {
    // 밤 단위 통계만 초기화(누적 처치 totalKills 는 유지)
    DD.State.kills = 0;
    DD.State.combo = 0;
    var st = DD.State.stats;
    if (st) {
      st.breaches = 0;
      // 아침 보고·미션은 '이번 밤' 기준. 게임 전체 최고 콤보는 bestComboAll 에 남긴다
      st.bestComboAll = Math.max(st.bestComboAll || 0, st.bestCombo || 0);
      st.killsPlayer = 0;
      st.killsTurret = 0;
      st.bestCombo = 0;
      st.headshots = 0;
    }
  }

  function isPlayerDown() {
    return DD.State.hp <= 0;
  }

  // 아침: 쓰러져 있었을 때만 부활(부활 알림은 그때만), 아니면 체력 회복(자리는 그대로)
  function handlePlayerMorning() {
    DayNight._reviveT = 0;
    DD.State.reviveT = 0;
    if (isPlayerDown()) {
      if (DD.Player && DD.Player.revive) { DD.Player.revive(); }
    } else {
      DD.State.hp = DD.State.maxHp;
      // 낮·밤이 바뀌어도 플레이어는 서 있던 자리(층·방향·시선 그대로)에 남는다
    }
  }

  // 밤에 쓰러지면 REVIVE_TIME 초 뒤 집 안에서 다시 일어난다(그동안 터렛이 방어)
  function updateNightRevive(dt) {
    if (!isPlayerDown()) {
      DayNight._reviveT = 0;
      DD.State.reviveT = 0;
      return;
    }
    if (DayNight._reviveT <= 0) {
      DayNight._reviveT = REVIVE_TIME;
    }
    DayNight._reviveT -= dt;
    DD.State.reviveT = Math.max(0, DayNight._reviveT);
    if (DayNight._reviveT <= 0) {
      DayNight._reviveT = 0;
      DD.State.reviveT = 0;
      if (DD.Player && DD.Player.revive) { DD.Player.revive(); }
      DD.State.hp = Math.round(DD.State.maxHp * 0.6);
    }
  }

  function handleFirstDayCoins() {
    if (DayNight._firstDayStarted) {
      return;
    }
    DayNight._firstDayStarted = true;
    if (DD.State.day === 1 && !DD.State._startCoinsGiven) {
      var startCoins = (DD.Data.economy && DD.Data.economy.startCoins) || 300;
      if (DD.Cfg && DD.Cfg.has('startCoins')) { startCoins = Math.max(0, Math.round(DD.Cfg.get('startCoins'))); } // 관리자 설정(절대값)
      DD.State._startCoinsGiven = true;
      if ((DD.State.coins || 0) < startCoins) {
        DD.State.coins = startCoins;
        DD.Bus.emit('coins:changed', { amount: startCoins, total: DD.State.coins });
      }
    }
  }

  // 첫 밤 안내는 ui.js 의 coach 카드('night1')가 담당
  function showDay1NightBanner() {}

  DayNight.init = function () {
    DayNight._spawnQueue = [];
    DayNight._waves = [];
    DayNight._elapsed = 0;
    DayNight._bossSpawned = false;
    DayNight._bossWarned = false;
    DayNight._tickAcc = 0;
    DayNight._fade = 0;
    DayNight._fadeTarget = 0;
    DayNight._aiRecord = null;
    DayNight._ended = false;
    DayNight._gameOver = false;
    DayNight._firstDayStarted = false;
    DayNight._clearedNotified = false;
    DayNight._reviveT = 0;
    DD.State.fade = 0;
  };

  // 새 게임: 상태 전체 초기화 후 1일차 낮 시작. (UI 의 '새 게임'·'다시 하기' 에서 호출)
  DayNight.newGame = function () {
    if (DD.Cfg && DD.Cfg.applyData) { DD.Cfg.applyData(); }
    if (DD.State.reset) { DD.State.reset(true); }
    DD.State.totalKills = 0;
    DD.State.endless = false;
    DD.State._startCoinsGiven = false;
    DD.State.reviveT = 0;
    if (DD.Zombies && DD.Zombies.init) { DD.Zombies.init(); }
    if (DD.Map && DD.Map.load) { DD.Map.load(0); }
    if (DD.House && DD.House.reset) { DD.House.reset(); }
    DD.State.turrets = [];
    if (DD.Player && DD.Player.init) { DD.Player.init(); }
    if (DD.Weapons && DD.Weapons.init && DD.Weapons.reset) { DD.Weapons.reset(); }
    DayNight.init();
    DayNight.startDay();
  };

  DayNight.update = function (dt) {
    var state = DD.State.state;
    if (state === 'menu' || state === 'gameover' || state === 'ending') {
      return;
    }

    updateFade(dt);

    if (state !== 'day' && state !== 'night') {
      return;
    }

    DD.State.timeLeft -= dt;
    if (DD.State.timeLeft < 0) {
      DD.State.timeLeft = 0;
    }

    DayNight._tickAcc += dt;
    while (DayNight._tickAcc >= 1) {
      DayNight._tickAcc -= 1;
      DD.Bus.emit('phase:tick', { timeLeft: DD.State.timeLeft });
    }

    if (state === 'night') {
      updateWaves(dt);
      updateNightRevive(dt);
      DD.State.wavesLeft = wavesLeft();

      if (DD.State.heartHp <= 0 && !DayNight._gameOver) {
        DayNight.gameOver();
        return;
      }

      // 마지막 무리까지 다 잡으면 밤을 5초 안에 끝낸다
      if (!DayNight._clearedNotified && DayNight._elapsed > 10 && allWavesCleared()) {
        DayNight._clearedNotified = true;
        if (DD.State.timeLeft > 5) {
          DD.State.timeLeft = 5;
          DD.Bus.emit('night:cleared', { day: DD.State.day });
          DD.Bus.emit('toast', { text: '🌅 오늘 밤 좀비를 모두 물리쳤어요! 곧 아침', duration: 3000 });
        }
      }

      if (DD.State.timeLeft <= 0 && !DayNight._ended) {
        DayNight.endNight();
        return;
      }
    } else if (state === 'day') {
      if (DD.State.timeLeft <= 0) {
        DayNight.startNight(false);
        return;
      }
    }
  };

  DayNight.startDay = function () {
    var day = DD.State.day;
    var dayData = getDayData(day);

    DD.State.phase = 'day';
    DD.State.timeLeft = dayData.dayTime;
    DD.State.state = 'day';
    DD.State.endless = !!(DD.State.endless || day > 15);

    DayNight._spawnQueue = [];
    DayNight._waves = [];
    DayNight._bossSpawned = false;
    DayNight._bossWarned = false;
    DayNight._ended = false;
    DayNight._gameOver = false;
    DayNight._fadeTarget = 0;

    if (DD.Zombies && DD.Zombies.clear) { DD.Zombies.clear(); }
    handleFirstDayCoins();
    handlePlayerMorning();
    saveGame();

    if (DayNight._morningMsg) {
      DD.Bus.emit('toast', { text: DayNight._morningMsg, duration: 3000 });
      DayNight._morningMsg = null;
    }

    DD.Bus.emit('day:start', {
      day: day,
      timeLeft: dayData.dayTime,
      endless: DD.State.endless
    });
  };

  DayNight.startNight = function (early) {
    if (DD.State.state === 'night') { return; }
    var day = DD.State.day;
    var dayData = getDayData(day);
    var payload = {
      day: day,
      timeLeft: dayData.nightTime,
      isBoss: !!dayData.boss,
      boss: dayData.boss || null,
      early: false
    };
    if (early && DD.State.timeLeft > 0) {
      payload.early = true;
      payload.earlySeconds = Math.floor(DD.State.timeLeft);
    }
    DD.Bus.emit('night:start', payload);

    DD.State.phase = 'night';
    DD.State.timeLeft = dayData.nightTime;
    DD.State.state = 'night';

    DayNight._waves = buildWaves(day);
    DayNight._spawnQueue = [];
    DayNight._elapsed = 0;
    DayNight._bossSpawned = false;
    DayNight._bossWarned = false;
    DayNight._ended = false;
    DayNight._gameOver = false;
    DayNight._clearedNotified = false;
    DayNight._reviveT = 0;
    DD.State.wavesTotal = DayNight._waves.length;
    DD.State.wavesLeft = DayNight._waves.length;

    DayNight._fadeTarget = 1;

    resetStats();
    showDay1NightBanner();
  };

  DayNight.endNight = function () {
    if (DayNight._ended) {
      return;
    }
    DayNight._ended = true;

    clearZombiesWithSmoke();

    var day = DD.State.day;
    var kills = DD.State.kills;
    var houseHp = DD.State.houseHp;
    var heartHp = DD.State.heartHp;

    DayNight._aiRecord = { day: day, kills: kills, houseHp: houseHp, heartHp: heartHp };

    DD.Bus.emit('night:end', { day: day, kills: kills, houseHp: houseHp, heartHp: heartHp });

    DD.State.day = day + 1;
    updateBestRecord(day);

    // 아침 응급 보수: 부서진 곳은 판자로 막고(30%), 금고는 조금 회복(초반 25%, 이후 10%)
    if (DD.House && DD.House.morningPatch && DD.State.heartHp > 0) {
      var mp = DD.House.morningPatch(0.3, day <= 5 ? 0.25 : 0.1);
      if (mp.fixed || mp.healed) {
        DayNight._morningMsg = '🌅 밤새 ' + (mp.fixed ? '부서진 곳 ' + mp.fixed + '군데를 판자로 막고 ' : '') + (mp.healed ? '금고를 +' + mp.healed + ' 고쳤어요' : '버텼어요');
      }
    }

    // 15일차를 처음 넘기면 엔딩 화면. '무한 모드 계속' 은 UI 가 startDay() 를 부른다(16일차부터)
    if (day >= 15 && !DD.State.endless) {
      DD.State.endless = true;
      saveGame();
      DayNight.showEnding();
      return;
    }

    DayNight.startDay();
  };

  DayNight.gameOver = function () {
    if (DayNight._gameOver) {
      return;
    }
    DayNight._gameOver = true;
    DayNight._ended = true;

    DD.State.state = 'gameover';
    updateBestRecord(DD.State.day);

    DD.Bus.emit('game:over', {
      day: DD.State.day,
      kills: DD.State.kills,
      totalKills: DD.State.totalKills || 0
    });
  };

  DayNight.showEnding = function () {
    DD.State.state = 'ending';
    DD.Bus.emit('game:ending', { day: DD.State.day - 1, totalKills: DD.State.totalKills || 0 });
  };

  DayNight.spawnZombies = function () {
    updateWaves(0);
  };

  DayNight.getWaves = function () {
    return DayNight._waves;
  };

  // 낮 동안 산 것·설치한 것·수리한 것도 바로 저장(예전엔 새벽에만 저장 → 낮에 새로고침·탭이 죽으면 그날 쇼핑이 사라졌다).
  // 밤에는 저장하지 않음: 이어하기는 늘 그날 아침부터(밤 도중 저장·불러오기로 되감기 금지).
  (function wireDaySave() {
    if (!DD.Bus || !DD.Bus.on) return;
    var pend = false;
    function inDay() { var S = DD.State; return S && S.state === 'day' && S.phase === 'day'; }
    function soon() {
      if (!inDay() || pend) return;
      pend = true;
      setTimeout(function () { pend = false; if (inDay()) saveGame(); }, 0);
    }
    ['purchase', 'inventory:changed', 'turret:placed', 'turret:upgraded', 'turret:removed', 'trap:placed', 'segment:repaired'].forEach(function (n) { DD.Bus.on(n, soon); });
    function now() { if (inDay()) saveGame(); }
    try {
      window.addEventListener('pagehide', now);
      document.addEventListener('visibilitychange', function () { if (document.visibilityState === 'hidden') now(); });
    } catch (e) {}
  })();

  DD.DayNight = DayNight;
})();
