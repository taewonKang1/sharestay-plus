(function () {
  'use strict';

  var API_URL = 'https://api.sharestay.dpdns.org/api/game/ai/briefing';
  var FETCH_TIMEOUT_MS = 16000;
  var REWARD_COINS = 500;
  var TOAST_ID = 'ai-toast';
  var TOAST_SHOW_MS = 2600;

  var _challenge = null;
  var _active = false;
  var _completed = false;
  var _toastTimer = 0;
  var _lastErr = '';
  var _unsub = [];

  function logErr(msg) {
    if (msg && msg !== _lastErr) {
      _lastErr = msg;
      console.error('[ai.js] ' + msg);
    }
  }

  function todayKey() {
    var d = new Date();
    var y = d.getFullYear();
    var m = d.getMonth() + 1;
    var day = d.getDate();
    return y + '-' + (m < 10 ? '0' + m : m) + '-' + (day < 10 ? '0' + day : day);
  }

  function hashStr(s) {
    var h = 0;
    for (var i = 0; i < s.length; i++) {
      h = (h * 31 + s.charCodeAt(i)) | 0;
    }
    return Math.abs(h);
  }

  function pickFallback() {
    var list = (window.DD && DD.Data && DD.Data.DAILY_CHALLENGES) ? DD.Data.DAILY_CHALLENGES : [];
    if (!list || !list.length) {
      return {
        id: 'fallback',
        desc: '10km 주행',
        target: 10000,
        progress: 0,
        done: false,
        metric: 'distance'
      };
    }
    var idx = hashStr(todayKey()) % list.length;
    var c = list[idx];
    return {
      id: c.id || ('daily_' + idx),
      desc: c.desc || c.name || '일일 도전',
      target: c.target || 0,
      progress: 0,
      done: false,
      metric: c.metric || 'distance'
    };
  }

  function normalizeChallenge(raw) {
    if (!raw || typeof raw !== 'object') return null;
    var id = raw.id || raw.challengeId || 'daily';
    var desc = raw.desc || raw.description || '일일 도전';
    var target = Number(raw.target || raw.goal || 0);
    var metric = raw.metric || raw.type || 'distance';
    if (!isFinite(target) || target <= 0) return null;
    return {
      id: String(id),
      desc: String(desc),
      target: target,
      progress: 0,
      done: false,
      metric: String(metric)
    };
  }

  function readProgress() {
    var S = DD.State;
    var m = _challenge.metric;
    switch (m) {
      case 'distance':
        return S.distance;
      case 'closePasses':
      case 'close_passes':
      case 'passes':
        return S.closePasses;
      case 'coins':
        return S.coins;
      case 'maxCombo':
      case 'combo':
        return S.maxCombo;
      case 'crashes':
        return S.crashes;
      case 'nitro':
        return S.nitro;
      default:
        return S.distance;
    }
  }

  function showToast(text) {
    var el = document.getElementById(TOAST_ID);
    if (!el) {
      el = document.createElement('div');
      el.id = TOAST_ID;
      el.style.position = 'fixed';
      el.style.top = '12px';
      el.style.left = '50%';
      el.style.transform = 'translateX(-50%)';
      el.style.zIndex = '9999';
      el.style.padding = '8px 16px';
      el.style.background = 'rgba(20,20,30,0.9)';
      el.style.color = '#fff';
      el.style.border = '1px solid rgba(255,255,255,0.25)';
      el.style.borderRadius = '6px';
      el.style.fontFamily = 'sans-serif';
      el.style.fontSize = '14px';
      el.style.pointerEvents = 'none';
      el.style.opacity = '0';
      el.style.transition = 'opacity 0.25s';
      document.body.appendChild(el);
    }
    el.textContent = text;
    el.style.opacity = '1';
    if (_toastTimer) {
      clearTimeout(_toastTimer);
      _toastTimer = 0;
    }
    _toastTimer = setTimeout(function () {
      el.style.opacity = '0';
      _toastTimer = 0;
    }, TOAST_SHOW_MS);
  }

  function grantReward() {
    try {
      if (DD.Save && typeof DD.Save.save === 'function') {
        var save = DD.Save.load();
        if (save && typeof save.coins === 'number') {
          save.coins = Math.round(save.coins + REWARD_COINS);
          DD.Save.save();
        }
      }
    } catch (e) {
      logErr('reward save failed: ' + e.message);
    }
    try {
      if (DD.Bus && typeof DD.Bus.emit === 'function') {
        DD.Bus.emit('challenge:complete', { id: _challenge.id, reward: REWARD_COINS });
      }
    } catch (e) {
      logErr('challenge:complete emit failed: ' + e.message);
    }
    showToast('일일 도전 달성! +' + REWARD_COINS + ' 코인');
  }

  function onRaceStart() {
    _active = true;
    _completed = false;
    if (_challenge) {
      _challenge.progress = 0;
      _challenge.done = false;
      if (DD.State) DD.State.dailyChallenge = _challenge;
    }
  }

  function onRaceEnd() {
    _active = false;
  }

  function checkChallenge() {
    if (!_active || _completed || !_challenge) return;
    var S = DD.State;
    if (!S) return;
    var p = readProgress();
    if (!isFinite(p)) p = 0;
    _challenge.progress = p;
    S.dailyChallenge = _challenge;
    if (p >= _challenge.target) {
      _completed = true;
      _challenge.done = true;
      grantReward();
    }
  }

  function fetchDaily() {
    return new Promise(function (resolve) {
      var controller = new AbortController();
      var timer = setTimeout(function () {
        controller.abort();
      }, FETCH_TIMEOUT_MS);
      var body = JSON.stringify({ kind: 'race' });
      fetch(API_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: body,
        signal: controller.signal
      }).then(function (res) {
        if (!res.ok) throw new Error('http ' + res.status);
        return res.text();
      }).then(function (text) {
        clearTimeout(timer);
        try {
          var data = JSON.parse(text);
          var raw = data && (data.challenge || data.briefing || data);
          var c = normalizeChallenge(raw);
          if (c) resolve(c);
          else resolve(null);
        } catch (e) {
          resolve(null);
        }
      }).catch(function () {
        clearTimeout(timer);
        resolve(null);
      });
    });
  }

  function init() {
    if (_unsub.length) {
      _unsub.forEach(function (fn) { try { fn(); } catch (e) {} });
      _unsub = [];
    }
    if (DD.Bus && typeof DD.Bus.on === 'function') {
      _unsub.push(DD.Bus.on('race:start', onRaceStart));
      _unsub.push(DD.Bus.on('race:end', onRaceEnd));
    }
    _challenge = pickFallback();
    if (DD.State) DD.State.dailyChallenge = _challenge;
    fetchDaily().then(function (c) {
      if (c) {
        _challenge = c;
        if (DD.State) DD.State.dailyChallenge = _challenge;
      }
    }).catch(function () {});
  }

  function getDailyChallenge() {
    return fetchDaily().then(function (c) {
      if (c) {
        _challenge = c;
        if (DD.State) DD.State.dailyChallenge = _challenge;
      }
      return _challenge;
    }).catch(function () {
      return _challenge;
    });
  }

  window.DD = window.DD || {};
  DD.AI = {
    init: init,
    getDailyChallenge: getDailyChallenge,
    checkChallenge: checkChallenge
  };
})();
