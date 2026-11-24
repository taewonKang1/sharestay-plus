(function () {
  'use strict';

  var API_URL = 'https://api.sharestay.dpdns.org/api/game/ai/briefing';
  var TIMEOUT_MS = 16000;
  var CARD_MS = 10000;
  var MAX_REWARD = 300;

  var AI = {
    init: function () {
      var self = this;
      this._pending = null;
      this._cardTimer = 0;
      this._cardVisible = false;
      this._lastNight = -1;
      this._lastGoDay = -1;
      this._lastGoKills = -1;
      this._lastGoHp = -1;
      this._lastGoHouse = -1;
      this._lastGoHeart = -1;
      this._lastGoCoins = -1;
      this._lastGoTurretKills = -1;
      this._lastGoWeapon = '';
      this._lastGoBoss = false;
      this._lastGoExp = -1;
      this._lastGoWeapons = '';
      this._lastGoMaxHp = -1;
      this._lastGoHouseMax = -1;
      this._lastGoHeartMax = -1;
      this._lastGoAccuracy = -1;
      this._lastGoCombo = -1;
      this._lastGoTurrets = -1;
      this._lastGoHp = -1;
      this._lastGoHouse = -1;
      this._lastGoHeart = -1;
      this._lastGoCoins = -1;
      this._lastGoTurretKills = -1;
      this._lastGoWeapon = '';
      this._lastGoBoss = false;
      this._lastGoExp = -1;
      this._lastGoWeapons = '';
      this._lastGoMaxHp = -1;
      this._lastGoHouseMax = -1;
      this._lastGoHeartMax = -1;
      this._lastGoAccuracy = -1;
      this._lastGoCombo = -1;
      this._lastGoTurrets = -1;

      DD.Bus.on('night:end', function (p) {
        self.onNightEnd(p);
      });
      DD.Bus.on('game:over', function (p) {
        self.onGameOver(p);
      });
      DD.Bus.on('ai:missionDone', function (p) {
        self.onMissionDone(p);
      });
      DD.Bus.on('day:start', function () {
        self.onDayStart();
      });
    },

    onNightEnd: function (p) {
      var day = p.day;
      if (this._lastNight === day) {
        return;
      }
      this._lastNight = day;
      this.requestBriefing();
    },

    onGameOver: function (p) {
      var day = p.day;
      var kills = p.kills;
      var hp = DD.State.hp;
      var houseHp = DD.State.houseHp;
      var heartHp = DD.State.heartHp;
      var coins = DD.State.coins;
      var turretKills = DD.State.stats.killsTurret;
      var weapon = DD.State.weapon;
      var boss = this._isBossNight(day);
      var exp = DD.State.expansion;
      var weapons = this._weaponsKey();
      var maxHp = DD.State.maxHp;
      var houseMax = DD.State.houseMaxHp;
      var heartMax = DD.State.heartMaxHp;
      var accuracy = this._accuracy();
      var combo = DD.State.stats.bestCombo;
      var turrets = DD.State.turrets.length;

      if (
        this._lastGoDay === day &&
        this._lastGoKills === kills &&
        this._lastGoHp === hp &&
        this._lastGoHouse === houseHp &&
        this._lastGoHeart === heartHp &&
        this._lastGoCoins === coins &&
        this._lastGoTurretKills === turretKills &&
        this._lastGoWeapon === weapon &&
        this._lastGoBoss === boss &&
        this._lastGoExp === exp &&
        this._lastGoWeapons === weapons &&
        this._lastGoMaxHp === maxHp &&
        this._lastGoHouseMax === houseMax &&
        this._lastGoHeartMax === heartMax &&
        this._lastGoAccuracy === accuracy &&
        this._lastGoCombo === combo &&
        this._lastGoTurrets === turrets
      ) {
        return;
      }

      this._lastGoDay = day;
      this._lastGoKills = kills;
      this._lastGoHp = hp;
      this._lastGoHouse = houseHp;
      this._lastGoHeart = heartHp;
      this._lastGoCoins = coins;
      this._lastGoTurretKills = turretKills;
      this._lastGoWeapon = weapon;
      this._lastGoBoss = boss;
      this._lastGoExp = exp;
      this._lastGoWeapons = weapons;
      this._lastGoMaxHp = maxHp;
      this._lastGoHouseMax = houseMax;
      this._lastGoHeartMax = heartMax;
      this._lastGoAccuracy = accuracy;
      this._lastGoCombo = combo;
      this._lastGoTurrets = turrets;

      this.requestGameOver();
    },

    onDayStart: function () {
      this._lastNight = -1;
      this._lastGoDay = -1;
      this._lastGoKills = -1;
      this._lastGoHp = -1;
      this._lastGoHouse = -1;
      this._lastGoHeart = -1;
      this._lastGoCoins = -1;
      this._lastGoTurretKills = -1;
      this._lastGoWeapon = '';
      this._lastGoBoss = false;
      this._lastGoExp = -1;
      this._lastGoWeapons = '';
      this._lastGoMaxHp = -1;
      this._lastGoHouseMax = -1;
      this._lastGoHeartMax = -1;
      this._lastGoAccuracy = -1;
      this._lastGoCombo = -1;
      this._lastGoTurrets = -1;
    },

    onMissionDone: function (p) {
      var reward = p.reward || 0;
      if (reward > 0) {
        DD.Economy.add(reward);
      }
      this._toast('미션 달성! +' + reward + ' 코인');
      DD.State.mission = null;
      this._updateMissionDisplay();
    },

    requestBriefing: function () {
      var self = this;
      var payload = this._buildPayload('briefing');
      this._pending = 'briefing';
      this._fetch(API_URL, payload, function (ok, data) {
        self._pending = null;
        if (ok && data) {
          self._applyResponse(data, 'briefing');
        } else {
          self._applyFallback('briefing', payload);
        }
      });
    },

    requestGameOver: function () {
      var self = this;
      var payload = this._buildPayload('gameover');
      this._pending = 'gameover';
      this._fetch(API_URL, payload, function (ok, data) {
        self._pending = null;
        if (ok && data) {
          self._applyResponse(data, 'gameover');
        } else {
          self._applyFallback('gameover', payload);
        }
      });
    },

    checkMission: function () {
      var m = DD.State.mission;
      if (!m || !m.type || m.type === 'none') {
        return;
      }
      var target = m.target || 0;
      var reward = m.reward || 0;
      var done = false;

      if (m.type === 'kills') {
        done = DD.State.kills >= target;
      } else if (m.type === 'noBreach') {
        done = DD.State.stats.breaches === 0;
      } else if (m.type === 'combo') {
        done = DD.State.stats.bestCombo >= target;
      } else if (m.type === 'weapon') {
        done = this._weaponKills(m.weapon) >= target;
      } else if (m.type === 'turretKills') {
        done = DD.State.stats.killsTurret >= target;
      }

      if (done) {
        DD.Bus.emit('ai:missionDone', { reward: reward });
      } else {
        this._emitProgress(m);
      }
    },

    update: function (dt) {
      if (this._cardVisible) {
        this._cardTimer -= dt;
        if (this._cardTimer <= 0) {
          this._hideCard();
        }
      }
      if (DD.State.state === 'night') {
        this.checkMission();
      }
    },

    _buildPayload: function (kind) {
      var s = DD.State;
      var kills = s.stats.killsPlayer;
      var turretKills = s.stats.killsTurret;
      var accuracy = this._accuracy();
      var combo = s.stats.bestCombo;
      var turrets = s.turrets.length;
      var boss = this._isBossNight(s.day);
      var weapons = s.inv.guns.slice();
      return {
        kind: kind,
        day: s.day,
        hp: s.hp,
        maxHp: s.maxHp,
        houseHp: s.houseHp,
        houseMaxHp: s.houseMaxHp,
        heartHp: s.heartHp,
        coins: s.coins,
        kills: kills,
        turretKills: turretKills,
        accuracy: accuracy,
        combo: combo,
        turrets: turrets,
        expansion: s.expansion,
        weapon: s.weapon,
        weapons: weapons,
        boss: boss
      };
    },

    _accuracy: function () {
      var shots = DD.State.stats.shots || 0;
      var hits = DD.State.stats.hits || 0;
      if (shots <= 0) {
        return 0;
      }
      var acc = Math.round((hits / shots) * 100);
      if (acc < 0) acc = 0;
      if (acc > 100) acc = 100;
      return acc;
    },

    _isBossNight: function (day) {
      var d = DD.Data.days(day);
      return !!(d && d.boss);
    },

    _weaponsKey: function () {
      var guns = DD.State.inv.guns || [];
      return guns.join(',');
    },

    _weaponKills: function (weaponId) {
      if (!weaponId) {
        return 0;
      }
      var kills = 0;
      var zombies = DD.State.zombies || [];
      for (var i = 0; i < zombies.length; i++) {
        var z = zombies[i];
        if (z && z.killedBy === weaponId) {
          kills++;
        }
      }
      return kills;
    },

    _fetch: function (url, payload, cb) {
      var self = this;
      var controller = null;
      var timer = null;
      var done = false;

      function finish(ok, data) {
        if (done) return;
        done = true;
        if (timer) clearTimeout(timer);
        if (controller) {
          try { controller.abort(); } catch (e) {}
        }
        cb(ok, data);
      }

      try {
        controller = new AbortController();
      } catch (e) {
        controller = null;
      }

      timer = setTimeout(function () {
        finish(false, null);
      }, TIMEOUT_MS);

      var opts = {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      };
      if (controller) {
        opts.signal = controller.signal;
      }

      fetch(url, opts)
        .then(function (res) {
          if (res.status === 429) {
            finish(false, null);
            return null;
          }
          if (!res.ok) {
            finish(false, null);
            return null;
          }
          return res.json();
        })
        .then(function (data) {
          if (data && typeof data === 'object') {
            finish(true, data);
          } else {
            finish(false, null);
          }
        })
        .catch(function () {
          finish(false, null);
        });
    },

    _applyResponse: function (data, kind) {
      var title = data.title || '';
      var message = data.message || '';
      var tip = data.tip || '';
      var mission = data.mission || null;

      if (kind === 'briefing' && mission && mission.type && mission.type !== 'none') {
        DD.State.mission = mission;
        this._updateMissionDisplay();
      } else if (kind === 'gameover') {
        DD.State.mission = null;
        this._updateMissionDisplay();
      }

      this._showCard(title, message, tip, mission);
      DD.Bus.emit('ai:briefing', {
        title: title,
        message: message,
        tip: tip,
        mission: mission
      });
    },

    _applyFallback: function (kind, payload) {
      var day = payload.day;
      var kills = payload.kills;
      var houseHp = payload.houseHp;
      var heartHp = payload.heartHp;
      var coins = payload.coins;
      var turretKills = payload.turretKills;
      var weapon = payload.weapon;
      var boss = payload.boss;
      var exp = payload.expansion;
      var weapons = payload.weapons;
      var maxHp = payload.maxHp;
      var houseMax = payload.houseMaxHp;
      var heartMax = payload.heartMaxHp;
      var accuracy = payload.accuracy;
      var combo = payload.combo;
      var turrets = payload.turrets;

      var title, message, tip, mission;

      if (kind === 'gameover') {
        title = '다음에는 꼭 지켜!';
        message = this._goMessage(day, kills, houseHp, heartHp, coins, turretKills, weapon, boss, exp, weapons, maxHp, houseMax, heartMax, accuracy, combo, turrets);
        tip = this._goTip(day, kills, houseHp, heartHp, coins, turretKills, weapon, boss, exp, weapons, maxHp, houseMax, heartMax, accuracy, combo, turrets);
        mission = null;
      } else {
        title = this._briefTitle(day, kills, houseHp, heartHp, coins, turretKills, weapon, boss, exp, weapons, maxHp, houseMax, heartMax, accuracy, combo, turrets);
        message = this._briefMessage(day, kills, houseHp, heartHp, coins, turretKills, weapon, boss, exp, weapons, maxHp, houseMax, heartMax, accuracy, combo, turrets);
        tip = this._briefTip(day, kills, houseHp, heartHp, coins, turretKills, weapon, boss, exp, weapons, maxHp, houseMax, heartMax, accuracy, combo, turrets);
        mission = this._briefMission(day, kills, houseHp, heartHp, coins, turretKills, weapon, boss, exp, weapons, maxHp, houseMax, heartMax, accuracy, combo, turrets);
      }

      if (kind === 'briefing' && mission && mission.type && mission.type !== 'none') {
        DD.State.mission = mission;
        this._updateMissionDisplay();
      }

      this._showCard(title, message, tip, mission);
      DD.Bus.emit('ai:briefing', {
        title: title,
        message: message,
        tip: tip,
        mission: mission
      });
    },

    _briefTitle: function (day, kills, houseHp, heartHp, coins, turretKills, weapon, boss, exp, weapons, maxHp, houseMax, heartMax, accuracy, combo, turrets) {
      if (boss) {
        return '보스 밤, 잘 버텼군!';
      }
      if (day === 1) {
        return '첫 밤, 잘 버텼군!';
      }
      if (kills >= 20) {
        return '오늘은 꽤 많이 잡았어!';
      }
      if (houseHp < houseMax * 0.5) {
        return '집이 좀 많이 다쳤군...';
      }
      return '오늘 밤도 잘 지켰어!';
    },

    _briefMessage: function (day, kills, houseHp, heartHp, coins, turretKills, weapon, boss, exp, weapons, maxHp, houseMax, heartMax, accuracy, combo, turrets) {
      var parts = [];
      parts.push('오늘 ' + kills + '마리를 처치했어.');
      if (turretKills > 0) {
        parts.push('터렛이 ' + turretKills + '마리를 도와줬지.');
      }
      if (houseHp < houseMax * 0.5) {
        parts.push('집 내구도가 많이 줄었으니 수리해.');
      }
      if (boss) {
        parts.push('보스 밤이었으니 더 힘들었겠지.');
      }
      return parts.join(' ');
    },

    _briefTip: function (day, kills, houseHp, heartHp, coins, turretKills, weapon, boss, exp, weapons, maxHp, houseMax, heartMax, accuracy, combo, turrets) {
      if (turrets < 2) {
        return '터렛을 지붕에 설치하면 사거리가 길어져.';
      }
      if (accuracy < 50) {
        return '조준경 파츠가 명중률을 올려줘.';
      }
      if (houseHp < houseMax * 0.5) {
        return '낮에 벽을 수리하면 밤이 편해져.';
      }
      if (boss) {
        return '빙결 터렛이 보스를 정지시킬 수 있어.';
      }
      return '콤보를 유지하면 보너스 코인이 많아져.';
    },

    _briefMission: function (day, kills, houseHp, heartHp, coins, turretKills, weapon, boss, exp, weapons, maxHp, houseMax, heartMax, accuracy, combo, turrets) {
      var target = 10 + 4 * day;
      var reward = Math.min(40 + 15 * day, MAX_REWARD);
      var label = '내일 밤 ' + target + '마리 처치';
      return {
        type: 'kills',
        target: target,
        reward: reward,
        weapon: null,
        label: label
      };
    },

    _goMessage: function (day, kills, houseHp, heartHp, coins, turretKills, weapon, boss, exp, weapons, maxHp, houseMax, heartMax, accuracy, combo, turrets) {
      var parts = [];
      parts.push(day + '일차까지 버텼어.');
      if (kills > 0) {
        parts.push('오늘 ' + kills + '마리를 잡았지.');
      }
      if (houseHp <= 0) {
        parts.push('집이 무너졌어...');
      }
      if (heartHp <= 0) {
        parts.push('금고까지 깨졌구나.');
      }
      return parts.join(' ');
    },

    _goTip: function (day, kills, houseHp, heartHp, coins, turretKills, weapon, boss, exp, weapons, maxHp, houseMax, heartMax, accuracy, combo, turrets) {
      if (turrets < 2) {
        return '터렛을 더 설치하면 밤이 훨씬 편해져.';
      }
      if (houseHp < houseMax * 0.5) {
        return '낮에 수리를 충분히 해두면 밤이 안전해.';
      }
      return '다음에는 더 강한 무기로 도전해봐!';
    },

    _showCard: function (title, message, tip, mission) {
      var card = document.getElementById('ai-card');
      if (!card) {
        return;
      }
      var titleEl = card.querySelector('.ai-title');
      var msgEl = card.querySelector('.ai-message');
      var tipEl = card.querySelector('.ai-tip');
      var missionEl = card.querySelector('.ai-mission');

      if (titleEl) titleEl.textContent = title;
      if (msgEl) msgEl.textContent = message;
      if (tipEl) tipEl.textContent = tip;

      if (missionEl) {
        if (mission && mission.label) {
          missionEl.textContent = mission.label;
          missionEl.style.display = '';
        } else {
          missionEl.textContent = '';
          missionEl.style.display = 'none';
        }
      }

      card.style.display = 'block';
      this._cardVisible = true;
      this._cardTimer = CARD_MS / 1000;
    },

    _hideCard: function () {
      var card = document.getElementById('ai-card');
      if (card) {
        card.style.display = 'none';
      }
      this._cardVisible = false;
      this._cardTimer = 0;
    },

    _toast: function (text) {
      DD.Bus.emit('toast', { text: text, duration: 3 });
    },

    _updateMissionDisplay: function () {
      var el = document.getElementById('mission-display');
      if (!el) {
        return;
      }
      var m = DD.State.mission;
      if (m && m.label) {
        el.textContent = m.label;
        el.style.display = '';
      } else {
        el.textContent = '';
        el.style.display = 'none';
      }
    },

    _emitProgress: function (m) {
      var progress = 0;
      var target = m.target || 1;
      if (m.type === 'kills') {
        progress = Math.min(DD.State.kills, target);
      } else if (m.type === 'noBreach') {
        progress = DD.State.stats.breaches === 0 ? 1 : 0;
      } else if (m.type === 'combo') {
        progress = Math.min(DD.State.stats.bestCombo, target);
      } else if (m.type === 'weapon') {
        progress = Math.min(this._weaponKills(m.weapon), target);
      } else if (m.type === 'turretKills') {
        progress = Math.min(DD.State.stats.killsTurret, target);
      }
      DD.Bus.emit('ai:missionProgress', {
        type: m.type,
        progress: progress,
        target: target
      });
    }
  };

  window.DD = window.DD || {};
  window.DD.AI = AI;
})();
