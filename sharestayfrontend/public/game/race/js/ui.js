(function () {
  'use strict';

  var DD = window.DD;
  if (!DD) { return; }

  var UI = {};
  var popups = [];
  var toastTimer = 0;
  var toastEl = null;
  var isTouch = false;
  var lastHud = { speed: -1, dist: -1, score: -1, combo: -1, coins: -1, nitro: -1, dur: -1, crash: -1 };
  var lastDataPhase = '';
  var touchBound = false;

  var POPUP_SLOTS = [
    { top: '26%', used: false },
    { top: '33%', used: false },
    { top: '40%', used: false }
  ];

  function clamp(v, a, b) {
    if (typeof DD.Utils !== 'undefined' && DD.Utils.clamp) {
      return DD.Utils.clamp(v, a, b);
    }
    return v < a ? a : (v > b ? b : v);
  }

  function round(v) {
    return Math.round(v);
  }

  function el(id) {
    return document.getElementById(id);
  }

  function getCoins() {
    if (DD.Save && typeof DD.Save.getCoins === 'function') {
      return DD.Save.getCoins();
    }
    if (DD.Save && typeof DD.Save.load === 'function') {
      var data = DD.Save.load();
      if (data) { return data.coins || 0; }
    }
    if (DD.State && DD.State.save) {
      return DD.State.save.coins || 0;
    }
    return 0;
  }

  function getHighScore() {
    var hs = (DD.State && DD.State.save) ? DD.State.save.highScores : {};
    return hs.endless || 0;
  }

  function setScreen(id, show) {
    var node = el(id);
    if (!node) { return; }
    node.classList.toggle('show', show);
    node.style.display = show ? '' : 'none';
  }

  function hideAllScreens() {
    var ids = ['screen-menu', 'screen-garage', 'screen-result', 'screen-pause'];
    for (var i = 0; i < ids.length; i++) {
      setScreen(ids[i], false);
    }
  }

  function showScreen(name) {
    var menuBg = el('menu-bg');
    var showMenuBg = (name === 'menu' || name === 'garage');
    if (menuBg) {
      menuBg.classList.toggle('show', showMenuBg);
      menuBg.style.display = showMenuBg ? '' : 'none';
    }

    if (name === 'hud') {
      hideAllScreens();
      var hud = el('hud');
      if (hud) {
        hud.classList.toggle('show', true);
        hud.style.display = '';
      }
      return;
    }
    var domId = 'screen-' + name;
    hideAllScreens();
    setScreen(domId, true);
    var hud2 = el('hud');
    if (hud2) {
      hud2.classList.toggle('show', false);
      hud2.style.display = 'none';
    }

    if (name === 'menu') {
      updateMenuInfo();
    }
    if (name === 'garage') {
      buildGarage();
    }
  }

  function updateMenuInfo() {
    var info = el('menu-info');
    if (info) {
      info.textContent = '최고 기록 ' + getHighScore() + '점 · 보유 코인 ' + getCoins();
    }
  }

  function buildMenu() {
    var start = el('btn-start');
    var garage = el('btn-garage');
    var settings = el('btn-settings');
    var best = el('btn-best');
    var daily = el('btn-daily');

    if (start) {
      start.textContent = '🏁 출발';
      start.onclick = function () {
        UI.startGame();
      };
    }
    if (garage) {
      garage.textContent = '🚗 차고';
      garage.onclick = function () {
        if (DD.Main) { DD.Main.setState('garage'); }
      };
    }
    if (settings) {
      settings.textContent = '⚙️ 설정';
      settings.onclick = function () {
        var vol = 70;
        if (DD.Audio && typeof DD.Audio.getVolume === 'function') {
          vol = round(DD.Audio.getVolume() * 100);
        }
        UI.showToast('설정: 볼륨 ' + vol + '%');
      };
    }
    if (best) {
      best.textContent = '🏆 최고기록';
      best.onclick = function () {
        var hs = (DD.State && DD.State.save) ? DD.State.save.highScores : {};
        var e = hs.endless || 0;
        var d = hs.daily || 0;
        UI.showToast('최고 기록  Endless ' + e + ' / Daily ' + d);
      };
    }
    if (daily) {
      daily.textContent = '📅 오늘의 도전';
      daily.onclick = function () {
        var ch = DD.State && DD.State.dailyChallenge;
        if (ch && ch.desc) {
          UI.showToast('오늘의 도전: ' + ch.desc);
        } else {
          UI.showToast('오늘의 도전 준비 중...');
        }
      };
    }
    updateMenuInfo();
  }

  function statBar(value, max, cls) {
    var pct = clamp(round((value / max) * 100), 0, 100);
    return '<div class="hud-bar"><div class="hud-fill ' + cls + '" style="width:' + pct + '%"></div></div>';
  }

  function getCarImageSrc(car, idx) {
    var key = 'car_p' + (car.idx || (idx + 1));
    if (DD.Assets && typeof DD.Assets.get === 'function') {
      var asset = DD.Assets.get(key);
      if (asset) {
        if (asset.tagName === 'IMG') {
          return asset.src;
        }
        if (asset.tagName === 'CANVAS') {
          return asset.toDataURL();
        }
      }
    }
    return 'assets/' + key + '.png';
  }

  function getCarStats(car) {
    var stats = {};
    if (DD.Garage && typeof DD.Garage.getStats === 'function') {
      var gs = DD.Garage.getStats(car.id);
      if (gs) {
        stats.maxSpeed = gs.maxSpeed || 0;
        stats.accel = gs.accel || 0;
        stats.handling = gs.handling || 0;
        stats.nitroEff = gs.nitroEff || 0;
      }
    }
    if (!stats.maxSpeed && car.stats) {
      stats.maxSpeed = car.stats.maxSpeed || 0;
      stats.accel = car.stats.accel || 0;
      stats.handling = car.stats.handling || 0;
      stats.nitroEff = car.stats.nitroEff || 0;
    }
    if (!stats.maxSpeed && DD.Data && DD.Data.CARS) {
      for (var i = 0; i < DD.Data.CARS.length; i++) {
        if (DD.Data.CARS[i].id === car.id) {
          stats.maxSpeed = DD.Data.CARS[i].maxSpeed || 0;
          stats.accel = DD.Data.CARS[i].accel || 0;
          stats.handling = DD.Data.CARS[i].handling || 0;
          stats.nitroEff = DD.Data.CARS[i].nitroEff || 0;
          break;
        }
      }
    }
    return stats;
  }

  function buildGarage() {
    var list = el('garage-car-list');
    if (!list) { return; }
    list.innerHTML = '';

    var coins = getCoins();
    var coinLabel = el('garage-coins');
    if (coinLabel) {
      coinLabel.textContent = '보유 코인 ' + coins;
    }

    var cars = [];
    if (DD.Garage && typeof DD.Garage.getCars === 'function') {
      cars = DD.Garage.getCars() || [];
    } else if (DD.Data && DD.Data.CARS) {
      cars = DD.Data.CARS;
    }

    for (var i = 0; i < cars.length; i++) {
      (function (car, idx) {
        var owned = car.owned || false;
        var selected = car.selected || false;
        var stats = getCarStats(car);
        var maxSpeed = stats.maxSpeed || 200;
        var accel = stats.accel || 20;
        var handling = stats.handling || 2.0;
        var nitroEff = stats.nitroEff || 1.0;
        var price = car.price || 0;

        var item = document.createElement('div');
        item.className = 'garage-car-item' + (selected ? ' garage-car-selected' : '');
        item.setAttribute('data-car', car.id);

        var img = document.createElement('img');
        img.className = 'garage-car-img';
        img.src = getCarImageSrc(car, idx);
        img.alt = car.name;
        img.onerror = function () { img.style.display = 'none'; };
        item.appendChild(img);

        var name = document.createElement('div');
        name.className = 'garage-car-name';
        name.textContent = car.name;
        item.appendChild(name);

        var statsDiv = document.createElement('div');
        statsDiv.className = 'garage-car-stats';
        statsDiv.innerHTML =
          statBar(maxSpeed, 350, 'bar-speed') +
          statBar(accel, 60, 'bar-accel') +
          statBar(handling, 4.0, 'bar-handling') +
          statBar(nitroEff, 2.0, 'bar-nitro');
        item.appendChild(statsDiv);

        var action = document.createElement('button');
        action.className = 'btn ' + (owned ? 'btn-secondary' : 'btn-primary');

        if (owned) {
          action.textContent = selected ? '선택됨' : '선택';
          action.onclick = function () {
            var res = DD.Garage ? DD.Garage.selectCar(car.id) : { ok: false, reason: '차고 없음' };
            if (res && res.ok) {
              UI.showToast(car.name + ' 선택!');
              buildGarage();
            } else {
              UI.showToast((res && res.reason) || '선택 실패');
            }
          };
        } else {
          action.textContent = price + ' 코인 구매';
          if (coins < price) {
            action.disabled = true;
            action.classList.add('btn-disabled');
          }
          action.onclick = function () {
            var res = DD.Garage ? DD.Garage.buyCar(car.id) : { ok: false, reason: '차고 없음' };
            if (res && res.ok) {
              UI.showToast(car.name + ' 구매!');
              buildGarage();
            } else {
              UI.showToast((res && res.reason) || '구매 실패');
            }
          };
        }
        item.appendChild(action);
        list.appendChild(item);
      })(cars[i], i);
    }

    buildUpgradePanel();
  }

  function buildUpgradePanel() {
    var panel = el('garage-upgrade');
    if (!panel) { return; }
    panel.innerHTML = '';

    var parts = ['engine', 'tires', 'nitro', 'aero'];
    var partNames = { engine: '엔진', tires: '타이어', nitro: '니트로', aero: '차체' };

    var coins = getCoins();

    for (var i = 0; i < parts.length; i++) {
      (function (part) {
        var level = DD.Garage ? DD.Garage.getUpgradeLevel(part) : 0;
        var row = document.createElement('div');
        row.className = 'upgrade-row';

        var label = document.createElement('span');
        label.className = 'upgrade-name';
        label.textContent = partNames[part] + ' Lv.' + level;
        row.appendChild(label);

        var dots = document.createElement('span');
        dots.className = 'upgrade-dots';
        for (var d = 0; d < 5; d++) {
          var dot = document.createElement('i');
          dot.className = 'dot' + (d < level ? ' dot-on' : '');
          dots.appendChild(dot);
        }
        row.appendChild(dots);

        var btn = document.createElement('button');
        btn.className = 'btn btn-secondary upgrade-btn';
        if (level >= 5) {
          btn.textContent = 'MAX';
          btn.disabled = true;
        } else {
          var cost = (level + 1) * 100;
          btn.textContent = '강화 ' + cost + '코인';
          if (coins < cost) {
            btn.disabled = true;
            btn.classList.add('btn-disabled');
          }
          btn.onclick = function () {
            var res = DD.Garage ? DD.Garage.upgrade(part) : { ok: false, reason: '차고 없음' };
            if (res && res.ok) {
              UI.showToast(partNames[part] + ' 강화!');
              buildGarage();
            } else {
              UI.showToast((res && res.reason) || '강화 실패');
            }
          };
        }
        row.appendChild(btn);
        panel.appendChild(row);
      })(parts[i]);
    }
  }

  function updateHud() {
    var S = DD.State;
    if (!S) { return; }

    var speed = round(S.speed);
    var dist = round(S.distance);
    var score = round(S.score);
    var combo = S.combo;
    var coins = round(S.coins);
    var nitro = round(S.nitro);
    var dur = round(S.durability);
    var crash = S.crashes;

    if (speed !== lastHud.speed) {
      var n = el('hud-speed');
      if (n) { n.textContent = speed + ' km/h'; }
      lastHud.speed = speed;
    }
    if (dist !== lastHud.dist) {
      var n2 = el('hud-distance');
      if (n2) { n2.textContent = (dist / 1000).toFixed(1) + ' km'; }
      lastHud.dist = dist;
    }
    if (score !== lastHud.score) {
      var n3 = el('hud-score');
      if (n3) { n3.textContent = score; }
      lastHud.score = score;
    }
    if (combo !== lastHud.combo) {
      var n4 = el('hud-combo');
      if (n4) { n4.textContent = 'x' + combo; }
      lastHud.combo = combo;
    }
    if (coins !== lastHud.coins) {
      var n5 = el('hud-coins');
      if (n5) { n5.textContent = coins; }
      lastHud.coins = coins;
    }
    if (nitro !== lastHud.nitro) {
      var f = el('hud-nitro-fill');
      if (f) { f.style.width = clamp(nitro, 0, 100) + '%'; }
      lastHud.nitro = nitro;
    }
    if (dur !== lastHud.dur) {
      var f2 = el('hud-durability-fill');
      if (f2) { f2.style.width = clamp(dur, 0, 100) + '%'; }
      lastHud.dur = dur;
    }
    if (crash !== lastHud.crash) {
      var n6 = el('hud-crashes');
      if (n6) { n6.textContent = '충돌: ' + crash; }
      lastHud.crash = crash;
    }
  }

  function removePopup(entry) {
    if (entry.node && entry.node.parentNode) {
      entry.node.parentNode.removeChild(entry.node);
    }
    if (entry.slotIndex >= 0 && entry.slotIndex < POPUP_SLOTS.length) {
      POPUP_SLOTS[entry.slotIndex].used = false;
    }
    for (var i = 0; i < popups.length; i++) {
      if (popups[i] === entry) {
        popups.splice(i, 1);
        break;
      }
    }
  }

  function popup(text, level) {
    var layer = el('popup-layer');
    if (!layer) { return; }

    var slotIndex = -1;
    for (var i = 0; i < POPUP_SLOTS.length; i++) {
      if (!POPUP_SLOTS[i].used) {
        slotIndex = i;
        break;
      }
    }
    if (slotIndex === -1) {
      removePopup(popups[0]);
      for (var j = 0; j < POPUP_SLOTS.length; j++) {
        if (!POPUP_SLOTS[j].used) {
          slotIndex = j;
          break;
        }
      }
    }
    POPUP_SLOTS[slotIndex].used = true;

    var node = document.createElement('div');
    node.className = 'popup' + (level === 'super' ? ' super' : '');
    node.style.position = 'absolute';
    node.style.left = '50%';
    node.style.top = POPUP_SLOTS[slotIndex].top;
    node.style.transform = 'translateX(-50%)';
    node.style.font = '900 28px sans-serif';
    node.style.color = level === 'super' ? '#ffd84d' : '#fff';
    node.style.textShadow = '0 0 4px #000, 0 0 8px #000, 2px 2px 0 #000, -2px -2px 0 #000';
    node.style.pointerEvents = 'none';
    node.style.whiteSpace = 'nowrap';
    node.style.zIndex = '100';
    node.textContent = text;
    layer.appendChild(node);

    var entry = { node: node, start: performance.now(), slotIndex: slotIndex };
    popups.push(entry);
  }

  function updatePopups() {
    if (popups.length === 0) { return; }
    var now = performance.now();
    for (var i = popups.length - 1; i >= 0; i--) {
      var p = popups[i];
      var elapsed = now - p.start;
      if (elapsed >= 900) {
        removePopup(p);
      } else {
        var t = elapsed / 900;
        var scale = 1 + t * 0.25;
        var opacity = 1 - t;
        var y = -30 * t;
        p.node.style.transform = 'translateX(-50%) translateY(' + y + 'px) scale(' + scale.toFixed(3) + ')';
        p.node.style.opacity = opacity.toFixed(3);
      }
    }
  }

  function showToast(msg) {
    if (!toastEl) {
      toastEl = el('toast');
    }
    if (!toastEl) { return; }
    toastEl.textContent = msg;
    toastEl.classList.toggle('show', true);
    toastEl.style.display = '';
    toastTimer = 2.0;
  }

  function updateToast(dt) {
    if (toastTimer > 0) {
      toastTimer -= dt;
      if (toastTimer <= 0 && toastEl) {
        toastEl.classList.toggle('show', false);
        toastEl.style.display = 'none';
      }
    }
  }

  function showResult() {
    var S = DD.State;
    if (!S) { return; }
    showScreen('result');

    var score = round(S.score);
    var dist = round(S.distance);
    var coins = round(S.coins);
    var maxCombo = S.maxCombo;
    var closePasses = S.closePasses;
    var crashes = S.crashes;

    var title = el('result-title');
    if (title) { title.textContent = '게임 오버'; }

    var rScore = el('result-score');
    if (rScore) { rScore.textContent = score.toLocaleString(); }

    var rDist = el('result-distance');
    if (rDist) { rDist.textContent = (dist / 1000).toFixed(1) + ' km'; }

    var rCoins = el('result-coins');
    if (rCoins) { rCoins.textContent = '+' + coins; }

    var rCombo = el('result-combo');
    if (rCombo) { rCombo.textContent = 'x' + maxCombo; }

    var rPass = el('result-passes');
    if (rPass) { rPass.textContent = closePasses + '회'; }

    var rCrash = el('result-crashes');
    if (rCrash) { rCrash.textContent = crashes + '회'; }

    var newRecord = false;
    var hs = S.save ? S.save.highScores : {};
    if (hs.endless === undefined) { hs.endless = 0; }
    if (score > hs.endless) {
      hs.endless = score;
      newRecord = true;
      if (S.save) { S.save.highScores = hs; }
    }
    var rRecord = el('result-record');
    if (rRecord) {
      rRecord.textContent = newRecord ? '🏆 신기록!' : '최고: ' + hs.endless.toLocaleString();
      rRecord.classList.toggle('show', newRecord);
      rRecord.style.display = newRecord ? '' : 'none';
    }

    var rOwned = el('result-owned-coins');
    if (rOwned) {
      rOwned.textContent = '보유 코인 ' + getCoins();
    }
  }

  function showPause() {
    showScreen('pause');
  }

  function showGarage() {
    showScreen('garage');
  }

  function clearPopups() {
    for (var i = 0; i < popups.length; i++) {
      var p = popups[i];
      if (p.node && p.node.parentNode) {
        p.node.parentNode.removeChild(p.node);
      }
      if (p.slotIndex >= 0 && p.slotIndex < POPUP_SLOTS.length) {
        POPUP_SLOTS[p.slotIndex].used = false;
      }
    }
    popups = [];
  }

  function startGame() {
    lastHud = { speed: -1, dist: -1, score: -1, combo: -1, coins: -1, nitro: -1, dur: -1, crash: -1 };
    clearPopups();
    if (DD.Bus) {
      DD.Bus.emit('race:start', null);
    }
    if (DD.Main) {
      DD.Main.setState('playing');
    }
  }

  function bindMobile() {
    isTouch = ('ontouchstart' in window) || (navigator.maxTouchPoints > 0);
    var left = el('btn-mobile-left');
    var right = el('btn-mobile-right');
    var nitro = el('btn-mobile-nitro');
    var brake = el('btn-mobile-brake');

    if (left) {
      left.classList.toggle('show', isTouch);
      left.style.display = isTouch ? '' : 'none';
      left.addEventListener('touchstart', function (e) { e.preventDefault(); DD.State.input.left = true; }, { passive: false });
      left.addEventListener('touchend', function (e) { e.preventDefault(); DD.State.input.left = false; }, { passive: false });
      left.addEventListener('touchcancel', function () { DD.State.input.left = false; });
    }
    if (right) {
      right.classList.toggle('show', isTouch);
      right.style.display = isTouch ? '' : 'none';
      right.addEventListener('touchstart', function (e) { e.preventDefault(); DD.State.input.right = true; }, { passive: false });
      right.addEventListener('touchend', function (e) { e.preventDefault(); DD.State.input.right = false; }, { passive: false });
      right.addEventListener('touchcancel', function () { DD.State.input.right = false; });
    }
    if (nitro) {
      nitro.textContent = '니트로';
      nitro.classList.toggle('show', isTouch);
      nitro.style.display = isTouch ? '' : 'none';
      nitro.addEventListener('touchstart', function (e) { e.preventDefault(); DD.State.input.nitro = true; }, { passive: false });
      nitro.addEventListener('touchend', function (e) { e.preventDefault(); DD.State.input.nitro = false; }, { passive: false });
      nitro.addEventListener('touchcancel', function () { DD.State.input.nitro = false; });
    }
    if (brake) {
      brake.textContent = '브레이크';
      brake.classList.toggle('show', isTouch);
      brake.style.display = isTouch ? '' : 'none';
      brake.addEventListener('touchstart', function (e) { e.preventDefault(); DD.State.input.down = true; }, { passive: false });
      brake.addEventListener('touchend', function (e) { e.preventDefault(); DD.State.input.down = false; }, { passive: false });
      brake.addEventListener('touchcancel', function () { DD.State.input.down = false; });
    }
  }

  function bindTouchClass() {
    if (touchBound) { return; }
    touchBound = true;
    document.body.addEventListener('touchstart', function () {
      document.body.classList.add('touch');
    }, { once: true });
  }

  function bindEvents() {
    var resume = el('btn-resume');
    if (resume) {
      resume.textContent = '계속';
      resume.onclick = function () {
        if (DD.Main) { DD.Main.setState('playing'); }
      };
    }
    var quit = el('btn-quit');
    if (quit) {
      quit.textContent = '그만하기';
      quit.onclick = function () {
        if (DD.Main) { DD.Main.setState('menu'); }
      };
    }
    var retry = el('btn-retry');
    if (retry) {
      retry.textContent = '다시 달리기';
      retry.onclick = function () {
        UI.startGame();
      };
    }
    var menu = el('btn-menu');
    if (menu) {
      menu.textContent = '메뉴';
      menu.onclick = function () {
        if (DD.Main) { DD.Main.setState('menu'); }
      };
    }
    var back = el('btn-back-menu');
    if (back) {
      back.textContent = '← 뒤로';
      back.onclick = function () {
        if (DD.Main) { DD.Main.setState('menu'); }
      };
    }

    if (DD.Bus) {
      DD.Bus.on('pass:close', function (payload) {
        if (!payload) { return; }
        var isSuper = payload.level === 'super';
        var base = isSuper ? 'SUPER CLOSE!' : 'CLOSE!';
        var pts = payload.score || (isSuper ? 500 : 150);
        var text = base + ' +' + pts;
        popup(text, isSuper ? 'super' : 'close');
      });
      DD.Bus.on('crash', function (payload) {
        if (!payload) { return; }
        if (payload.kind === 'major') {
          popup('충돌!', 'close');
        }
      });
      DD.Bus.on('challenge:complete', function (payload) {
        if (payload && payload.reward) {
          UI.showToast('도전 달성! +' + payload.reward + 'C');
        }
      });
    }
  }

  function init() {
    buildMenu();
    bindEvents();
    bindMobile();
    bindTouchClass();
    showScreen('menu');
  }

  function update(dt) {
    updatePopups();
    updateToast(dt);
    if (DD.State && DD.State.phase === 'playing') {
      updateHud();
    }
    if (DD.State) {
      var phase = DD.State.phase;
      if (phase !== lastDataPhase) {
        lastDataPhase = phase;
        document.body.setAttribute('data-phase', phase);
      }
    }
  }

  UI.init = init;
  UI.update = update;
  UI.showScreen = showScreen;
  UI.startGame = startGame;
  UI.showResult = showResult;
  UI.showPause = showPause;
  UI.showGarage = showGarage;
  UI.showToast = showToast;
  UI.popup = popup;
  UI.buildMenu = buildMenu;
  UI.buildGarage = buildGarage;
  UI.updateHud = updateHud;

  DD.UI = UI;
})();
