(function () {
  'use strict';

  var DD = window.DD;
  if (!DD) {
    return;
  }

  var MAX_CONCURRENT = 40;
  var BOSS_WARN_TIME = 2.5;
  var FADE_SPEED = 2.5;
  var BEST_KEY = 'zh_best_v1';

  var DayNight = {
    _spawnQueue: [],
    _spawnTimer: 0,
    _spawnInterval: 1,
    _bossSpawned: false,
    _bossWarned: false,
    _bossWarnT: 0,
    _tickAcc: 0,
    _fade: 0,
    _fadeTarget: 0,
    _aiRecord: null,
    _ended: false,
    _gameOver: false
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

  function pickZombieType(day) {
    var mix = getSpawnData().mix(day);
    var r = Math.random();
    var acc = 0;
    var keys = Object.keys(mix);
    for (var i = 0; i < keys.length; i++) {
      var k = keys[i];
      acc += mix[k];
      if (r <= acc) {
        return k;
      }
    }
    return keys[keys.length - 1] || 'z_slow';
  }

  function getSpawnPoint() {
    var map = DD.Map;
    if (!map || !map._stage) {
      return { x: 1.5, y: 1.5 };
    }
    var spawns = map._stage.spawns;
    if (!spawns || spawns.length === 0) {
      return { x: 1.5, y: 1.5 };
    }
    var idx = Math.floor(Math.random() * spawns.length);
    var s = spawns[idx];
    return { x: s[0] + 0.5, y: s[1] + 0.5 };
  }

  function buildSpawnQueue(day) {
    var spawnData = getSpawnData();
    var dayData = getDayData(day);
    var total = spawnData.base + spawnData.perDay * day;
    var nightTime = dayData.nightTime;
    var activeFrac = spawnData.activeFrac;
    var interval = (nightTime * activeFrac) / total;

    var queue = [];
    for (var i = 0; i < total; i++) {
      var type = pickZombieType(day);
      var pt = getSpawnPoint();
      queue.push({
        type: type,
        x: pt.x,
        y: pt.y,
        delay: i * interval
      });
    }

    if (dayData.boss) {
      var bossTime = nightTime / 3;
      var bossPt = getSpawnPoint();
      queue.push({
        type: dayData.boss,
        x: bossPt.x,
        y: bossPt.y,
        delay: bossTime,
        isBoss: true
      });
    }

    queue.sort(function (a, b) {
      return a.delay - b.delay;
    });

    return queue;
  }

  function trySpawnNext() {
    var queue = DayNight._spawnQueue;
    if (queue.length === 0) {
      return;
    }

    var aliveCount = DD.Zombies.getAliveCount();
    if (aliveCount >= MAX_CONCURRENT) {
      return;
    }

    var elapsed = DD.Data.days(DD.State.day).nightTime - DD.State.timeLeft;
    var next = queue[0];
    if (elapsed >= next.delay) {
      queue.shift();
      DD.Zombies.spawn(next.type);
      if (next.isBoss) {
        DayNight._bossSpawned = true;
      }
    }
  }

  function updateBossWarning(dt) {
    var dayData = getDayData(DD.State.day);
    if (!dayData.boss || DayNight._bossSpawned) {
      return;
    }

    var nightTime = dayData.nightTime;
    var bossTime = nightTime / 3;
    var elapsed = nightTime - DD.State.timeLeft;

    if (!DayNight._bossWarned && elapsed >= bossTime - BOSS_WARN_TIME) {
      DayNight._bossWarned = true;
      DayNight._bossWarnT = BOSS_WARN_TIME;
      DD.Bus.emit('toast', {
        text: '⚠️ 보스 좀비 접근 중!',
        duration: 3
      });
    }

    if (DayNight._bossWarnT > 0) {
      DayNight._bossWarnT -= dt;
    }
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
      if (z.state !== 'dying') {
        DD.FX.effect('smoke', z.x, z.y, {
          z: 0.5,
          life: 1.0,
          vx: randFloat(-0.5, 0.5),
          vy: randFloat(-0.5, 0.5),
          color: '#88cc88'
        });
      }
    }
    DD.State.zombies.length = 0;
  }

  function resetStats() {
    DD.State.stats.killsPlayer = 0;
    DD.State.stats.killsTurret = 0;
    DD.State.stats.shots = 0;
    DD.State.stats.hits = 0;
    DD.State.stats.bestCombo = 0;
    DD.State.stats.breaches = 0;
    DD.State.kills = 0;
    DD.State.combo = 0;
  }

  DayNight.init = function () {
    DayNight._spawnQueue = [];
    DayNight._spawnTimer = 0;
    DayNight._spawnInterval = 1;
    DayNight._bossSpawned = false;
    DayNight._bossWarned = false;
    DayNight._bossWarnT = 0;
    DayNight._tickAcc = 0;
    DayNight._fade = 0;
    DayNight._fadeTarget = 0;
    DayNight._aiRecord = null;
    DayNight._ended = false;
    DayNight._gameOver = false;
    DD.State.fade = 0;
  };

  DayNight.update = function (dt) {
    var state = DD.State.state;
    if (state === 'menu' || state === 'gameover' || state === 'ending') {
      return;
    }

    updateFade(dt);

    if (state === 'paused') {
      return;
    }

    if (state === 'shop' || state === 'house') {
      return;
    }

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
      trySpawnNext();
      updateBossWarning(dt);

      if (DD.State.heartHp <= 0 && !DayNight._gameOver) {
        DayNight.gameOver();
        return;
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

    DayNight._spawnQueue = [];
    DayNight._spawnTimer = 0;
    DayNight._bossSpawned = false;
    DayNight._bossWarned = false;
    DayNight._bossWarnT = 0;
    DayNight._ended = false;
    DayNight._gameOver = false;

    DayNight._fadeTarget = 0;

    DD.Player.revive();
    saveGame();

    DD.Bus.emit('day:start', {
      day: day,
      timeLeft: dayData.dayTime
    });
  };

  DayNight.startNight = function (early) {
    var day = DD.State.day;
    var dayData = getDayData(day);

    if (early && DD.State.timeLeft > 0) {
      DD.Bus.emit('night:start', {
        day: day,
        timeLeft: dayData.nightTime,
        isBoss: !!dayData.boss,
        early: true,
        earlySeconds: Math.floor(DD.State.timeLeft)
      });
    } else {
      DD.Bus.emit('night:start', {
        day: day,
        timeLeft: dayData.nightTime,
        isBoss: !!dayData.boss,
        early: false
      });
    }

    DD.State.phase = 'night';
    DD.State.timeLeft = dayData.nightTime;
    DD.State.state = 'night';

    DayNight._spawnQueue = buildSpawnQueue(day);
    DayNight._spawnTimer = 0;
    DayNight._bossSpawned = false;
    DayNight._bossWarned = false;
    DayNight._bossWarnT = 0;
    DayNight._ended = false;
    DayNight._gameOver = false;

    DayNight._fadeTarget = 1;

    resetStats();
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

    DayNight._aiRecord = {
      day: day,
      kills: kills,
      houseHp: houseHp,
      heartHp: heartHp
    };

    DD.Bus.emit('night:end', {
      day: day,
      kills: kills,
      houseHp: houseHp,
      heartHp: heartHp
    });

    if (day >= 15) {
      DayNight.showEnding();
      return;
    }

    DD.State.day = day + 1;
    DayNight.startDay();
  };

  DayNight.gameOver = function () {
    if (DayNight._gameOver) {
      return;
    }
    DayNight._gameOver = true;

    DD.State.state = 'gameover';
    updateBestRecord(DD.State.day);

    DD.Bus.emit('game:over', {
      day: DD.State.day,
      kills: DD.State.kills
    });
  };

  DayNight.showEnding = function () {
    DD.State.state = 'ending';
    DD.Bus.emit('game:ending', { day: DD.State.day });
  };

  DayNight.spawnZombies = function () {
    trySpawnNext();
  };

  DD.DayNight = DayNight;
})();
