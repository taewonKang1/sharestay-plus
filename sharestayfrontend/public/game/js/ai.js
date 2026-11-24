/* 좀비 하우스 — AI 관리인 (밤 끝 브리핑 / 게임 오버 한마디 / 다음 밤 미션)
 * 서버 문구는 그대로 믿지 않는다: 내부 ID(g_·a_·t_ …) 제거·이름으로 바꾸기, 상품 가격은 DD.Data 값으로 고치기.
 * 서버가 안 되면 기본 문구(fallback)로 대신한다. 화면 표시는 ui.js 가 'ai:briefing' 을 받아서 한다.
 */
(function () {
  'use strict';

  var DD = window.DD = window.DD || {};
  var API_URL = 'https://api.sharestay.dpdns.org/api/game/ai/briefing';
  var TIMEOUT_MS = 16000;
  var MAX_REWARD = 300;
  var MISSION_TYPES = { kills: 1, noBreach: 1, combo: 1, weapon: 1, turretKills: 1 };

  // ------------------------------------------------------------ 상품 사전 (ID → 이름·가격)
  var TABLES = ['guns', 'ammo', 'mags', 'parts', 'turrets', 'traps', 'decor', 'expansions', 'reinforce', 'mounts', 'zombies'];
  function catalog() {
    var D = DD.Data || {}, out = {};
    for (var i = 0; i < TABLES.length; i++) {
      var t = D[TABLES[i]];
      if (!t) continue;
      for (var id in t) {
        if (t.hasOwnProperty(id) && t[id] && t[id].name) {
          out[id] = { name: t[id].name, price: typeof t[id].price === 'number' ? t[id].price : null, table: TABLES[i] };
        }
      }
    }
    return out;
  }

  function fmt(n) { return Math.floor(n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ','); }
  function escRe(s) { return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }

  // 서버 문구 정리
  function sanitize(text, maxLen) {
    if (typeof text !== 'string') return '';
    var s = text.replace(/[\r\n\t]+/g, ' ').replace(/<[^>]*>/g, '');
    var cat = catalog();
    // 1) 내부 ID: 뒤에 이름이 이미 붙어 있으면 ID만 지우고, 아니면 이름으로 바꾸고, 모르는 ID 는 지운다
    s = s.replace(/\b(?:g|a|t|m|p|tr|d|r|z|x)_[a-z0-9_]+\b/gi, function (id, off, all) {
      var c = cat[id.toLowerCase()];
      if (!c) return '';
      var after = all.slice(off + id.length, off + id.length + c.name.length + 3);
      if (after.indexOf(c.name) !== -1) return '';
      return c.name;
    });
    s = s.replace(/\bx[0-4]\b/g, function (id) { var c = cat[id]; return c ? c.name : ''; });
    // 2) 가격: 상품 이름 바로 뒤(20자 안)의 숫자를 실제 가격으로
    for (var id in cat) {
      if (!cat.hasOwnProperty(id) || cat[id].price == null || cat[id].table === 'zombies' || cat[id].table === 'mounts') continue;
      var name = cat[id].name;
      if (s.indexOf(name) === -1) continue;
      var re = new RegExp('(' + escRe(name) + '[^0-9]{0,12}?)([0-9][0-9,]*)(\\s*(?:코인|원|coin|C)|\\))', 'g');
      s = s.replace(re, function (m0, pre, num, post) {
        var v = parseInt(num.replace(/,/g, ''), 10);
        if (v === cat[id].price) return m0;
        return pre + fmt(cat[id].price) + post;
      });
    }
    // 3) 남은 찌꺼기 정리: 빈 따옴표·괄호, 중복 공백
    s = s.replace(/['"‘’“”「」]\s*['"‘’“”「」]/g, '').replace(/\(\s*\)/g, '').replace(/\s{2,}/g, ' ').replace(/\s+([,.!?])/g, '$1').trim();
    s = s.replace(/'\s+/g, "'").replace(/\s+'/g, " '");
    if (maxLen && s.length > maxLen) {
      var head = s.slice(0, maxLen), end = -1;
      for (var i = head.length - 1; i > 8; i--) {
        var ch = head.charAt(i);
        if (ch === '.' || ch === '!' || ch === '?' || ch === '~' || (ch === '요' && /[\s.!?]/.test(head.charAt(i + 1) || ' '))) { end = i + 1; break; }
      }
      s = end > 0 ? head.slice(0, end) : head.slice(0, maxLen - 1) + '…';
    }
    return s;
  }

  function missionLabel(m) {
    var guns = (DD.Data && DD.Data.guns) || {};
    if (m.type === 'kills') return '좀비 ' + m.target + '마리 처치';
    if (m.type === 'noBreach') return '벽이 한 곳도 안 뚫리게';
    if (m.type === 'combo') return m.target + '연속 처치';
    if (m.type === 'turretKills') return '터렛으로 ' + m.target + '마리';
    if (m.type === 'weapon') return DD.josa((guns[m.weapon] && guns[m.weapon].name) || '그 무기', '으로/로') + ' ' + m.target + '마리';
    return '';
  }

  // 처치 목표는 그 밤 나오는 좀비 수(보스 제외)의 60% 를 넘지 않게
  function killCap(day) {
    var sp = DD.Data && DD.Data.spawn;
    var total = sp && typeof sp.total === 'function' ? sp.total(day || DD.State.day || 1) : 20;
    return Math.max(3, Math.round(total * 0.6));
  }

  function cleanMission(m) {
    if (!m || typeof m !== 'object' || !MISSION_TYPES[m.type]) return null;
    var guns = (DD.Data && DD.Data.guns) || {};
    var owned = (DD.State.inv && DD.State.inv.guns) || [];
    var out = { type: m.type, target: 1, reward: 0, weapon: null, label: '' };
    if (m.type === 'weapon') {
      if (!guns[m.weapon] || owned.indexOf(m.weapon) === -1) return null;
      out.weapon = m.weapon;
    }
    var t = parseInt(m.target, 10);
    out.target = m.type === 'noBreach' ? 1 : Math.max(1, Math.min(killCap(DD.State.day), isNaN(t) ? 10 : t));
    if (m.type === 'combo') out.target = Math.min(out.target, Math.max(3, Math.round(killCap(DD.State.day) / 2)));
    var r = parseInt(m.reward, 10);
    out.reward = Math.max(0, Math.min(MAX_REWARD, isNaN(r) ? 50 : r));
    var lbl = sanitize(m.label || '', 30);
    // 라벨에 숫자가 있는데 목표와 다르면 우리 문구로
    var nums = lbl.match(/\d+/g);
    if (!lbl || (nums && out.type !== 'noBreach' && nums.indexOf(String(out.target)) === -1)) lbl = missionLabel(out);
    out.label = lbl;
    return out;
  }

  var AI = {
    init: function () {
      var self = this;
      this._lastNight = -1;
      this._goSent = false;
      this._weaponKills = 0;
      this._doneThisNight = false;
      DD.Bus.on('night:end', function (p) { self.onNightEnd(p || {}); });
      DD.Bus.on('game:over', function (p) { self.onGameOver(p || {}); });
      DD.Bus.on('day:start', function () { self._goSent = false; });
      DD.Bus.on('night:start', function () { self._weaponKills = 0; self._doneThisNight = false; });
      DD.Bus.on('zombie:killed', function (p) {
        var m = DD.State.mission;
        if (p && p.by !== 'turret' && m && m.type === 'weapon' && DD.State.weapon === m.weapon) self._weaponKills++;
      });
    },

    onNightEnd: function (p) {
      var day = p.day || DD.State.day;
      // 무피해 미션은 밤이 끝날 때 판정
      var m = DD.State.mission;
      if (m && m.type === 'noBreach' && !this._doneThisNight) {
        if ((DD.State.stats.breaches || 0) === 0) this._complete(m);
        else DD.State.mission = null;
      } else if (m && !this._doneThisNight) {
        DD.State.mission = null; // 못 이룬 미션은 밤과 함께 끝
      }
      if (this._lastNight === day) return;
      this._lastNight = day;
      this.request('briefing');
    },

    onGameOver: function () {
      if (this._goSent) return;
      this._goSent = true;
      DD.State.mission = null;
      this.request('gameover');
    },

    request: function (kind) {
      var self = this;
      var payload = this._buildPayload(kind);
      // 결과 카드에 보여 줄 이번 밤 기록(서버로는 보내지 않음)
      var st0 = DD.State.stats || {};
      var nightStats = { kills: payload.kills, turretKills: payload.turretKills, accuracy: payload.accuracy, headshots: st0.headshots || 0, shots: st0.shots || 0 };
      this._fetch(payload, function (ok, data) {
        var card = ok ? self._fromServer(data, kind) : null;
        if (!card || !card.message) card = self._fallback(kind, payload);
        if (kind === 'briefing' && card.mission) DD.State.mission = card.mission;
        card.kind = kind;
        card.stats = nightStats;
        DD.Bus.emit('ai:briefing', card);
      });
    },

    _fromServer: function (data, kind) {
      if (!data || typeof data !== 'object') return null;
      var card = {
        title: sanitize(data.title || '', 20) || (kind === 'gameover' ? '수고했어요!' : '오늘 밤도 무사히!'),
        message: sanitize(data.message || '', 110),
        tip: sanitize(data.tip || '', 80),
        mission: kind === 'briefing' ? cleanMission(data.mission) : null
      };
      if (kind === 'briefing' && !card.mission) card.mission = this._fallbackMission(DD.State.day);
      return card;
    },

    _complete: function (m) {
      if (this._doneThisNight) return;
      this._doneThisNight = true;
      var reward = Math.max(0, Math.min(MAX_REWARD, m.reward || 0));
      if (reward > 0 && DD.Economy && DD.Economy.add) DD.Economy.add(reward);
      DD.State.mission = null;
      DD.Bus.emit('ai:missionDone', { reward: reward, type: m.type });
    },

    _progress: function (m) {
      var s = DD.State, st = s.stats || {};
      if (m.type === 'kills') return s.kills || 0;
      if (m.type === 'combo') return st.bestCombo || 0;
      if (m.type === 'turretKills') return st.killsTurret || 0;
      if (m.type === 'weapon') return this._weaponKills;
      if (m.type === 'noBreach') return (st.breaches || 0) === 0 ? 0 : -1;
      return 0;
    },

    _progT: 0,
    update: function (dt) {
      if (DD.State.state !== 'night') return;
      var m = DD.State.mission;
      if (!m || !m.type || m.type === 'none' || this._doneThisNight) return;
      var p = this._progress(m);
      if (m.type === 'noBreach') {
        if (p < 0) { DD.State.mission = null; DD.Bus.emit('toast', { text: '🎯 미션 실패: 벽이 뚫렸어요', duration: 2500 }); }
        return;
      }
      if (p >= m.target) { this._complete(m); return; }
      this._progT -= dt || 0;
      if (this._progT <= 0) {
        this._progT = 0.25;
        DD.Bus.emit('ai:missionProgress', { type: m.type, progress: Math.min(p, m.target), target: m.target });
      }
    },

    // 예전 이름 호환
    checkMission: function () { this.update(0); },

    _buildPayload: function (kind) {
      var s = DD.State, st = s.stats || {};
      var shots = st.shots || 0, hits = st.hits || 0;
      var d = null;
      try { d = DD.Data.days(s.day); } catch (e) { d = null; }
      return {
        kind: kind,
        day: s.day,
        hp: Math.round(s.hp),
        maxHp: Math.round(s.maxHp),
        houseHp: Math.round(s.houseHp),
        houseMaxHp: Math.max(1, Math.round(s.houseMaxHp)),
        heartHp: Math.round(s.heartHp),
        coins: Math.round(s.coins),
        kills: st.killsPlayer || 0,
        turretKills: st.killsTurret || 0,
        accuracy: shots > 0 ? Math.max(0, Math.min(100, Math.round(hits / shots * 100))) : 0,
        combo: st.bestCombo || 0,
        turrets: (s.turrets || []).length,
        expansion: s.expansion || 0,
        weapon: s.weapon,
        weapons: ((s.inv && s.inv.guns) || ['g_pistol']).slice(),
        boss: !!(d && d.boss)
      };
    },

    _fetch: function (payload, cb) {
      var done = false, controller = null, timer = null;
      function finish(ok, data) {
        if (done) return;
        done = true;
        clearTimeout(timer);
        cb(ok, data);
      }
      try { controller = new AbortController(); } catch (e) { controller = null; }
      timer = setTimeout(function () {
        try { if (controller) controller.abort(); } catch (e) { }
        finish(false, null);
      }, TIMEOUT_MS);
      if (typeof fetch !== 'function' || (navigator && navigator.onLine === false)) { finish(false, null); return; }
      var opts = { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) };
      if (controller) opts.signal = controller.signal;
      try {
        fetch(API_URL, opts)
          .then(function (res) { return res && res.ok ? res.json() : null; })
          .then(function (data) { finish(!!(data && typeof data === 'object'), data); })
          .catch(function () { finish(false, null); });
      } catch (e) {
        finish(false, null);
      }
    },

    _fallbackMission: function (day) {
      var target = Math.min(killCap(day), 10 + 4 * day);
      var m = { type: 'kills', target: target, reward: Math.min(40 + 15 * day, MAX_REWARD), weapon: null, label: '' };
      m.label = missionLabel(m);
      return m;
    },

    _fallback: function (kind, p) {
      var guns = (DD.Data && DD.Data.guns) || {};
      var turrets = (DD.Data && DD.Data.turrets) || {};
      if (kind === 'gameover') {
        var tip = p.turrets < 2 ? '낮마다 터렛을 늘리면 밤이 훨씬 편해져요.'
          : (p.houseHp < p.houseMaxHp * 0.5 ? '낮에 벽을 수리·강화해 두면 금고까지 오기 어려워요.' : '금고 근처 좀비를 먼저 잡아 보세요.');
        return {
          title: '다음엔 꼭 지켜요!',
          message: p.day + '일차 밤까지 버텼어요. 좀비 ' + p.kills + '마리를 직접 잡았어요.',
          tip: tip, mission: null
        };
      }
      var title = p.boss ? '보스 밤을 버텼어요!' : (p.day === 1 ? '첫 밤, 잘 버텼어요!' : '오늘 밤도 무사히!');
      var msg = p.day + '일차 밤에 ' + p.kills + '마리를 잡았어요.' + (p.turretKills > 0 ? ' 터렛이 ' + p.turretKills + '마리를 도왔어요.' : '');
      var tipTxt;
      // 다음 날 열리는/살 수 있는 것을 실제 데이터로 추천
      var nextDay = p.day + 1, cheap = null;
      for (var id in turrets) {
        if (!turrets.hasOwnProperty(id)) continue;
        var t = turrets[id];
        if ((t.unlockDay || 1) <= nextDay && (!cheap || t.price < turrets[cheap].price)) cheap = id;
      }
      var weak = 0, segs = DD.State.segments || [];
      for (var si = 0; si < segs.length; si++) if (segs[si].broken || segs[si].hp < segs[si].maxHp * 0.5) weak++;
      if (weak > 0) tipTxt = '벽·문·창문 ' + weak + '곳이 약해요. 🏠 집 관리 → 🧱 수리에서 고치세요 (좀비는 약한 곳으로 들어와요).';
      else if (p.houseHp < p.houseMaxHp * 0.5) tipTxt = '벽이 많이 상했어요. 🏠 집 관리에서 수리부터 해요.';
      else if (p.turrets < 2 && cheap) tipTxt = (p.turrets >= 1 ? '터렛을 하나 더! 「' : '터렛 「') + turrets[cheap].name + '」(' + fmt(turrets[cheap].price) + '코인)' + DD.josa(turrets[cheap].name, '을/를').slice(turrets[cheap].name.length) + ' ' + (p.turrets >= 1 ? '빈 설치대에 두면 두 방향을 지켜요.' : '설치하면 밤이 편해져요.');
      else if (p.accuracy > 0 && p.accuracy < 40) tipTxt = '좀비 머리 쪽을 조준하고, 가까이 올 때 쏘면 잘 맞아요.';
      else {
        var newGun = null;
        for (var g in guns) if (guns.hasOwnProperty(g) && guns[g].unlockDay === nextDay) newGun = g;
        tipTxt = newGun ? '오늘 「' + guns[newGun].name + '」(' + fmt(guns[newGun].price) + '코인)' + DD.josa(guns[newGun].name, '이/가').slice(guns[newGun].name.length) + ' 열렸어요.' : '콤보를 이어 가면 보너스 코인이 쌓여요.';
      }
      return { title: title, message: msg, tip: tipTxt, mission: this._fallbackMission(p.day + 1) };
    }
  };

  AI.sanitize = sanitize;
  AI.cleanMission = cleanMission;
  DD.AI = AI;
})();
