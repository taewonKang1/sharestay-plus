(function () {
  'use strict';

  var DD = window.DD;
  if (!DD) { return; }

  var UI = {};
  var popups = [];
  var toastTimer = 0;
  var toastEl = null;
  var lastHud = {
    speed: -1, dist: -1, score: -1, combo: -1, coins: -1,
    nitro: -1, dur: -1, crash: -1
  };
  var lastPhase = '';
  var touchBound = false;
  var steerHintTimer = 0;
  var settings = { volume: 0.7, sfx: true, control: 'auto', graphics: 'mid', powerSave: false };

  var POPUP_SLOTS = [
    { top: '30%', used: false },
    { top: '36%', used: false },
    { top: '42%', used: false },
    { top: '48%', used: false },
    { top: '54%', used: false }
  ];

  function clamp(v, a, b) {
    if (DD.Utils && typeof DD.Utils.clamp === 'function') {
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

  function isTouch() {
    if (document.body && document.body.classList.contains('touch')) {
      return true;
    }
    if (window.matchMedia && window.matchMedia('(pointer:coarse)').matches) {
      return true;
    }
    return false;
  }

  function helpText() {
    if (isTouch()) {
      return '화면 왼쪽/오른쪽을 눌러 조향 · 자동 가속';
    }
    return '↑ 가속 · ←→ 조향 · Space 니트로 · ↓ 브레이크 · Esc 일시정지';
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

  function getBest() {
    if (DD.Save && typeof DD.Save.getBest === 'function') {
      var b = DD.Save.getBest();
      if (b && typeof b === 'object') { return b.score || 0; }
      if (typeof b === 'number') { return b; }
    }
    if (DD.State && DD.State.save && DD.State.save.highScores) {
      return DD.State.save.highScores.endless || 0;
    }
    return 0;
  }

  function setScreen(id, show) {
    var node = el(id);
    if (!node) { return; }
    node.classList.toggle('show', show);
    node.style.display = show ? '' : 'none';
  }

  function hideAllScreens() {
    var ids = ['screen-menu', 'screen-garage', 'screen-result', 'screen-pause', 'screen-settings'];
    for (var i = 0; i < ids.length; i++) {
      setScreen(ids[i], false);
    }
  }

  function clearPopups() {
    var layer = el('popup-layer');
    if (layer) {
      layer.innerHTML = '';
    }
    for (var i = 0; i < POPUP_SLOTS.length; i++) {
      POPUP_SLOTS[i].used = false;
    }
    popups = [];
  }

  function hideSteerHint() {
    var hint = el('steer-hint');
    if (hint) {
      hint.classList.toggle('show', false);
      hint.style.display = 'none';
    }
    steerHintTimer = 0;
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
      clearPopups();
      hideSteerHint();
      updateMenuInfo();
    }
    if (name === 'garage') {
      clearPopups();
      hideSteerHint();
      buildGarage();
      try { renderGarageProgress(); } catch (e) { console.error('[ui] garage progress', e); }
    }
    if (name === 'settings') {
      clearPopups();
      hideSteerHint();
      buildSettings();
    }
    if (name === 'pause') {
      clearPopups();
      hideSteerHint();
    }
    if (name === 'result') {
      clearPopups();
      hideSteerHint();
    }
  }

  function updateMenuInfo() {
    var stats = el('menu-stats');
    if (stats) {
      stats.textContent = '최고 기록 ' + getBest() + '점 · 보유 코인 ' + getCoins();
    }
    var help = el('menu-help');
    if (help) {
      help.textContent = helpText();
    }
  }

  function buildMenu() {
    var start = el('btn-start');
    var garage = el('btn-garage');
    var settingsBtn = el('btn-settings');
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
    if (settingsBtn) {
      settingsBtn.textContent = '⚙️ 설정';
      settingsBtn.onclick = function () {
        showScreen('settings');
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

  function statBar(label, valueText, pct, better) {
    var barColor = better === 'up' ? '#4ade80' : (better === 'down' ? '#f87171' : '#4ade80');
    var arrow = '';
    if (better === 'up') {
      arrow = '<span style="color:#4ade80;font-size:10px">▲</span>';
    } else if (better === 'down') {
      arrow = '<span style="color:#f87171;font-size:10px">▼</span>';
    }
    return '<div style="display:flex;align-items:center;gap:6px;font-size:11px;height:15px">' +
      '<span style="width:40px;text-align:left;color:#9fb0cc">' + label + '</span>' +
      '<span style="flex:1;height:6px;background:#333a48;border-radius:3px;overflow:hidden">' +
      '<span style="display:block;height:100%;width:' + pct + '%;background:' + barColor + '"></span></span>' +
      '<span style="width:46px;text-align:right">' + valueText + '</span>' +
      arrow +
      '</div>';
  }

  function getBaseCarStats(carId) {
    if (DD.Data && DD.Data.CARS) {
      for (var i = 0; i < DD.Data.CARS.length; i++) {
        if (DD.Data.CARS[i].id === carId) {
          return {
            maxSpeed: DD.Data.CARS[i].maxSpeed || 0,
            accel: DD.Data.CARS[i].accel || 0,
            handling: DD.Data.CARS[i].handling || 0,
            durability: DD.Data.CARS[i].durability || 0
          };
        }
      }
    }
    return { maxSpeed: 200, accel: 20, handling: 2.0, durability: 100 };
  }

  function getEffectiveStats(car) {
    var base = getBaseCarStats(car.id);
    var eff = {
      maxSpeed: base.maxSpeed,
      accel: base.accel,
      handling: base.handling,
      durability: base.durability
    };
    if (DD.Garage && typeof DD.Garage.getStats === 'function') {
      var gs = DD.Garage.getStats(car.id);
      if (gs) {
        if (gs.maxSpeed) { eff.maxSpeed = gs.maxSpeed; }
        if (gs.accel) { eff.accel = gs.accel; }
        if (gs.handling) { eff.handling = gs.handling; }
        if (gs.durability) { eff.durability = gs.durability; }
      }
    }
    return eff;
  }

  function getGlobalMaxStats() {
    var max = { maxSpeed: 0, accel: 0, handling: 0, durability: 0 };
    if (DD.Data && DD.Data.CARS) {
      for (var i = 0; i < DD.Data.CARS.length; i++) {
        var c = DD.Data.CARS[i];
        if ((c.maxSpeed || 0) > max.maxSpeed) { max.maxSpeed = c.maxSpeed; }
        if ((c.accel || 0) > max.accel) { max.accel = c.accel; }
        if ((c.handling || 0) > max.handling) { max.handling = c.handling; }
        if ((c.durability || 0) > max.durability) { max.durability = c.durability; }
      }
    }
    if (max.maxSpeed === 0) { max.maxSpeed = 350; }
    if (max.accel === 0) { max.accel = 60; }
    if (max.handling === 0) { max.handling = 4.0; }
    if (max.durability === 0) { max.durability = 100; }
    return max;
  }

  function compareStat(val, refVal) {
    if (val > refVal) { return 'up'; }
    if (val < refVal) { return 'down'; }
    return '';
  }

  function getSelectedCarId() {
    if (DD.Garage && typeof DD.Garage.getCars === 'function') {
      var cars = DD.Garage.getCars();
      if (cars) {
        for (var i = 0; i < cars.length; i++) {
          if (cars[i].selected) {
            return cars[i].id;
          }
        }
      }
    }
    return null;
  }

  function getSelectedCarStats() {
    if (DD.Garage && typeof DD.Garage.getCars === 'function') {
      var cars = DD.Garage.getCars();
      if (cars) {
        for (var i = 0; i < cars.length; i++) {
          if (cars[i].selected) {
            var car = cars[i];
            if (car.stats) {
              return {
                maxSpeed: car.stats.maxSpeed || 0,
                accel: car.stats.accel || 0,
                handling: car.stats.handling || 0,
                durability: car.stats.durability || 0
              };
            }
            return getBaseCarStats(car.id);
          }
        }
      }
    }
    return null;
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

    var selectedId = getSelectedCarId();
    var selectedStats = getSelectedCarStats();
    var globalMax = getGlobalMaxStats();

    for (var i = 0; i < cars.length; i++) {
      (function (car, idx) {
        var owned = car.owned || false;
        var selected = car.selected || false;
        var eff = getEffectiveStats(car);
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

        var rows = [
          { label: '최고속', val: eff.maxSpeed, max: globalMax.maxSpeed, ref: selectedStats ? selectedStats.maxSpeed : 0 },
          { label: '가속', val: eff.accel, max: globalMax.accel, ref: selectedStats ? selectedStats.accel : 0 },
          { label: '핸들링', val: eff.handling, max: globalMax.handling, ref: selectedStats ? selectedStats.handling : 0 },
          { label: '내구', val: eff.durability, max: globalMax.durability, ref: selectedStats ? selectedStats.durability : 0 }
        ];

        var html = '';
        for (var r = 0; r < rows.length; r++) {
          var row = rows[r];
          var pct = clamp(round((row.val / row.max) * 100), 0, 100);
          var better = '';
          if (selectedStats && car.id !== selectedId) {
            better = compareStat(row.val, row.ref);
          }
          var valText = row.val;
          html += statBar(row.label, valText, pct, better);
        }
        statsDiv.innerHTML = html;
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

    var garageScreen = el('screen-garage');
    if (garageScreen) {
      var panel = garageScreen.querySelector('.panel');
      if (panel) {
        panel.scrollTop = 0;
      }
    }
  }

  function buildUpgradePanel() {
    var panel = el('garage-upgrade');
    if (!panel) { return; }
    panel.innerHTML = '';

    var parts = ['engine', 'tires', 'nitro', 'aero'];
    var partNames = { engine: '엔진', tires: '타이어', nitro: '니트로', aero: '차체' };
    var effectTexts = {
      engine: '최고속 +5%/단계',
      tires: '핸들링 +10%/단계',
      nitro: '니트로 +10%/단계',
      aero: '내구 +10%/단계'
    };
    var coins = getCoins();

    for (var i = 0; i < parts.length; i++) {
      (function (part) {
        var level = DD.Garage ? DD.Garage.getUpgradeLevel(part) : 0;
        var row = document.createElement('div');
        row.className = 'upgrade-row';

        var label = document.createElement('span');
        label.className = 'upgrade-name';
        label.textContent = partNames[part] + ' Lv.' + level + '/5';
        row.appendChild(label);

        var effectSpan = document.createElement('span');
        effectSpan.style.fontSize = '11px';
        effectSpan.style.color = '#888';
        effectSpan.style.marginLeft = '4px';
        effectSpan.style.marginRight = '4px';
        var cumulative = '';
        if (level > 0) {
          if (part === 'engine') {
            cumulative = '지금 +' + (level * 5) + '%';
          } else if (part === 'tires') {
            cumulative = '지금 +' + (level * 10) + '%';
          } else if (part === 'nitro') {
            cumulative = '지금 +' + (level * 10) + '%';
          } else if (part === 'aero') {
            cumulative = '지금 +' + (level * 10) + '%';
          }
        }
        effectSpan.textContent = effectTexts[part] + (cumulative ? ' · ' + cumulative : '');
        row.appendChild(effectSpan);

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
          // 실제로 빠지는 금액(data.js 가격표)을 그대로 보여 준다
          var upDef = DD.Data && DD.Data.UPGRADES && DD.Data.UPGRADES[part];
          var cost = (upDef && upDef.levels && upDef.levels[level] && upDef.levels[level].cost) || (level + 1) * 100;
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

  function loadSettings() {
    if (DD.Save && typeof DD.Save.getSettings === 'function') {
      var s = DD.Save.getSettings();
      if (s && typeof s === 'object') {
        if (typeof s.volume === 'number') { settings.volume = s.volume; }
        if (typeof s.sfx === 'boolean') { settings.sfx = s.sfx; }
        if (s.control) { settings.control = s.control; }
        if (s.graphics) { settings.graphics = s.graphics; }
        if (typeof s.powerSave === 'boolean') { settings.powerSave = s.powerSave; }
      }
    }
  }

  function saveSettings(patch) {
    var merged = {};
    merged.volume = settings.volume;
    merged.sfx = settings.sfx;
    merged.control = settings.control;
    merged.graphics = settings.graphics;
    merged.powerSave = settings.powerSave;
    for (var k in patch) {
      if (patch.hasOwnProperty(k)) {
        merged[k] = patch[k];
        settings[k] = patch[k];
      }
    }
    if (DD.Save && typeof DD.Save.setSettings === 'function') {
      DD.Save.setSettings(merged);
    }
  }

  function applySettings() {
    if (DD.Audio && typeof DD.Audio.setVolume === 'function') {
      DD.Audio.setVolume(settings.volume);
    }
    if (DD.Audio && typeof DD.Audio.setMuted === 'function') {
      DD.Audio.setMuted(!settings.sfx);
    }
    if (DD.State) {
      if (!DD.State.settings) { DD.State.settings = {}; }
      DD.State.settings.graphics = settings.graphics;
    }
    applyPerfSettings();
  }

  // 그래픽: 낮음 = 최소 효과 고정, 자동 = 프레임 시간에 따라 자동 조절, 높음 = 최고 효과 고정. 절전 = 30fps + 가벼운 효과
  function applyPerfSettings() {
    if (DD.Main && typeof DD.Main.setQualityMode === 'function') {
      DD.Main.setQualityMode(settings.graphics);
    }
    if (DD.Main && typeof DD.Main.setPowerSave === 'function') {
      DD.Main.setPowerSave(!!settings.powerSave);
    }
    refreshPowerNote();
  }

  function refreshPowerNote() {
    var note = el('set-power-note');
    if (!note) { return; }
    var info = DD.Main && DD.Main.perfInfo ? DD.Main.perfInfo() : null;
    if (info && info.batteryLow && !info.powerSaveUser) {
      note.textContent = '배터리가 부족해 자동으로 절전 모드로 달립니다.';
      note.hidden = false;
    } else {
      note.textContent = '';
      note.hidden = true;
    }
  }

  function buildSettings() {
    loadSettings();

    var vol = el('set-volume');
    if (vol) {
      vol.value = Math.round(settings.volume * 100);
      vol.oninput = function () {
        var v = parseInt(vol.value, 10) / 100;
        settings.volume = v;
        saveSettings({ volume: v });
        if (DD.Audio && typeof DD.Audio.setVolume === 'function') {
          DD.Audio.setVolume(v);
        }
      };
    }
    var sfx = el('set-sfx');
    if (sfx) {
      sfx.checked = settings.sfx;
      sfx.onchange = function () {
        settings.sfx = sfx.checked;
        saveSettings({ sfx: sfx.checked });
        if (DD.Audio && typeof DD.Audio.setMuted === 'function') {
          DD.Audio.setMuted(!sfx.checked);
        }
      };
    }
    var control = el('set-control');
    if (control) {
      control.value = settings.control;
      control.onchange = function () {
        settings.control = control.value;
        saveSettings({ control: control.value });
      };
    }
    var graphics = el('set-graphics');
    if (graphics) {
      graphics.value = settings.graphics;
      graphics.onchange = function () {
        settings.graphics = graphics.value;
        saveSettings({ graphics: graphics.value });
        if (DD.State) {
          if (!DD.State.settings) { DD.State.settings = {}; }
          DD.State.settings.graphics = graphics.value;
        }
        applyPerfSettings();
      };
    }
    var ps = el('set-powersave');
    if (ps) {
      ps.checked = !!settings.powerSave;
      ps.onchange = function () {
        settings.powerSave = ps.checked;
        saveSettings({ powerSave: ps.checked });
        applyPerfSettings();
      };
    }
    refreshPowerNote();
    var back = el('btn-settings-back');
    if (back) {
      back.onclick = function () {
        showScreen('menu');
      };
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
    var nitro = round(S.nitro || 0);
    var maxDur = S.maxDurability > 0 ? S.maxDurability : 100;
    var dur = round((S.durability || 0) / maxDur * 100);
    dur = clamp(dur, 0, 100);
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
    // 콤보: 배수와 남은 시간 게이지 (줄어드는 막대). 콤보가 0 이면 숨긴다
    if (combo !== lastHud.combo) {
      var n4 = el('hud-combo');
      if (n4) { n4.classList.toggle('show', combo > 0); }
      var tx = el('hud-combo-txt');
      if (tx) {
        var mlt = combo <= 1 ? 1 : Math.min(8, 1 + 0.5 * (combo - 1));
        tx.textContent = combo + ' 콤보  ×' + (Math.round(mlt * 10) / 10);
      }
      lastHud.combo = combo;
    }
    if (combo > 0) {
      var ct = S.comboTime > 0 ? S.comboTime : 4;
      var pct = round(clamp((S.comboTimer || 0) / ct, 0, 1) * 100);
      if (pct !== lastHud.comboPct) {
        var gf = el('hud-combo-gauge-fill');
        if (gf) { gf.style.width = pct + '%'; }
        lastHud.comboPct = pct;
      }
    }
    if (coins !== lastHud.coins) {
      var n5 = el('hud-coins');
      if (n5) { n5.textContent = coins; }
      lastHud.coins = coins;
    }
    if (nitro !== lastHud.nitro) {
      var f = el('hud-nitro-fill');
      if (f) { f.style.width = clamp(nitro, 0, 100) + '%'; }
      var np = el('hud-nitro-pct');
      if (np) { np.textContent = nitro + '%'; }
      lastHud.nitro = nitro;
    }
    if (dur !== lastHud.dur) {
      var f2 = el('hud-durability-fill');
      if (f2) { f2.style.width = clamp(dur, 0, 100) + '%'; }
      var dp = el('hud-durability-pct');
      if (dp) { dp.textContent = dur + '%'; }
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

  function popup(text, level, side) {
    if (!DD.State || DD.State.phase !== 'playing') { return; }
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
    // 도로(가운데)를 가리지 않게 화면 가장자리에 띄운다. 지나간 차가 있던 쪽, 없으면 왼쪽.
    var onRight = side > 0;
    if (onRight) { node.style.right = '3%'; node.style.textAlign = 'right'; }
    else { node.style.left = '3%'; }
    node.style.transformOrigin = onRight ? 'right center' : 'left center';
    node.style.top = POPUP_SLOTS[slotIndex].top;
    node.style.font = '900 22px sans-serif';
    var small = window.innerHeight < 450 || window.innerWidth < 500;
    if (small) { node.style.fontSize = '16px'; }
    if (!onRight) {
      // 왼쪽 줄은 니트로·내구도 막대(와 % 글자) 아래에서 시작한다. 글자가 30px 떠오르므로 그만큼 더 띄운다
      var dw = el('hud-dur-wrap');
      var db = dw ? dw.getBoundingClientRect().bottom : 0;
      if (db > 0) {
        var lineH = small ? 22 : 30;
        var topPx = Math.round(db + 36 + slotIndex * lineH);
        var maxPx = Math.round(window.innerHeight * 0.78);
        if (topPx > maxPx) { topPx = maxPx; }
        node.style.top = topPx + 'px';
      }
    }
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
        var scale = 1 + t * 0.12;
        var opacity = 1 - t;
        var y = -30 * t;
        p.node.style.transform = 'translateY(' + y + 'px) scale(' + scale.toFixed(3) + ')';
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
    try { renderResultProgress(); } catch (e) { console.error('[ui] progress', e); }
  }

  // ----- 미션·오늘의 목표·내 기록 (R8) -----
  function progRow(box, text, right, done) {
    var r = document.createElement('div');
    r.className = 'pm' + (done ? ' done' : '');
    var a = document.createElement('span'); a.textContent = text;
    var b = document.createElement('span'); b.className = 'pr'; b.textContent = right;
    r.appendChild(a); r.appendChild(b);
    box.appendChild(r);
  }
  function progHead(box, text) {
    var h = document.createElement('div'); h.className = 'ph'; h.textContent = text; box.appendChild(h);
  }
  function fmtGoal(v, goal) {
    if (goal >= 1000 && goal % 1000 === 0 && goal < 100000) { return (v / 1000).toFixed(1) + '/' + (goal / 1000) + 'km'; }
    return Math.floor(v) + '/' + goal;
  }

  function renderResultProgress() {
    var box = el('result-missions'), rk = el('result-rank');
    if (box) { box.textContent = ''; }
    if (rk) { rk.textContent = ''; }
    var P = DD.Save && DD.Save.getProgress ? DD.Save.getProgress() : null;
    var last = P && P.last;
    if (!last) { return; }
    var done = 0;
    for (var i = 0; i < last.missions.length; i++) { if (last.missions[i].done) { done++; } }
    for (var j = 0; j < last.daily.length; j++) { if (last.daily[j].fresh) { done++; } }
    if (rk) {
      var t = last.rank ? '내 기록 ' + last.rank + '위' : '내 기록 TOP 10 밖';
      if (last.rank === 1 && last.prevBest > 0) { t += ' (최고 기록 경신!)'; }
      else if (last.rank !== 1) { t += ' · 1위까지 ' + Math.max(0, last.best - round(DD.State.score)).toLocaleString() + '점'; }
      if (done) { t += ' · 미션 ' + done + '개 +' + last.reward + 'C'; }
      rk.textContent = t;
    }
    if (!box) { return; }
    progHead(box, '미션');
    for (var a = 0; a < last.missions.length; a++) {
      var m = last.missions[a];
      progRow(box, (m.done ? '✔ ' : '') + m.text, m.done ? '+' + m.reward + 'C' : fmtGoal(m.value, m.goal), m.done);
    }
    if (last.daily.length) { progHead(box, '오늘의 목표'); }
    for (var b = 0; b < last.daily.length; b++) {
      var d = last.daily[b];
      progRow(box, (d.done ? '✔ ' : '') + d.text, d.fresh ? '+' + d.reward + 'C' : d.done ? '완료' : fmtGoal(d.value, d.goal), d.done);
    }
  }

  function renderGarageProgress() {
    var box = el('garage-missions');
    if (!box) { return; }
    box.textContent = '';
    var P = DD.Save && DD.Save.getProgress ? DD.Save.getProgress() : null;
    if (!P) { return; }
    var defs = (DD.Data && DD.Data.MISSIONS) || [], dd = (DD.Data && DD.Data.DAILY_GOALS) || [];
    var find = function (list, id) { for (var i = 0; i < list.length; i++) { if (list[i].id === id) { return list[i]; } } return null; };
    progHead(box, '미션 (한 판 기준)');
    for (var i = 0; i < P.missions.active.length; i++) {
      var m = find(defs, P.missions.active[i]);
      if (m) { progRow(box, m.text, '+' + m.reward + 'C', false); }
    }
    if (P.daily.ids.length) { progHead(box, '오늘의 목표'); }
    for (var j = 0; j < P.daily.ids.length; j++) {
      var d = find(dd, P.daily.ids[j]);
      if (d) { var ok = P.daily.done.indexOf(d.id) >= 0; progRow(box, (ok ? '✔ ' : '') + d.text, ok ? '완료' : '+' + d.reward + 'C', ok); }
    }
    if (P.runs.length) {
      progHead(box, '내 기록 TOP 3');
      for (var k = 0; k < Math.min(3, P.runs.length); k++) {
        var r = P.runs[k];
        progRow(box, (k + 1) + '위  ' + (r.dist / 1000).toFixed(1) + 'km · 콤보 ' + r.combo, r.score.toLocaleString() + '점', false);
      }
    }
  }

  function showPause() {
    showScreen('pause');
  }

  function showGarage() {
    showScreen('garage');
  }

  function startGame() {
    lastHud = {
      speed: -1, dist: -1, score: -1, combo: -1, coins: -1,
      nitro: -1, dur: -1, crash: -1
    };
    clearPopups();
    loadSettings();
    applySettings();
    steerHintTimer = 4.0;
    var hint = el('steer-hint');
    if (hint) {
      hint.textContent = helpText();
      hint.classList.toggle('show', true);
      hint.style.display = 'block';
    }
    if (DD.Bus) {
      DD.Bus.emit('race:start', null);
    }
    if (DD.Main) {
      DD.Main.startRun();
    }
  }

  function bindMobile() {
    var left = el('btn-mobile-left');
    var right = el('btn-mobile-right');
    var nitro = el('btn-mobile-nitro');
    var brake = el('btn-mobile-brake');

    if (left) {
      left.classList.toggle('show', isTouch());
      left.style.display = isTouch() ? '' : 'none';
      left.addEventListener('touchstart', function (e) { e.preventDefault(); DD.State.input.left = true; }, { passive: false });
      left.addEventListener('touchend', function (e) { e.preventDefault(); DD.State.input.left = false; }, { passive: false });
      left.addEventListener('touchcancel', function () { DD.State.input.left = false; });
    }
    if (right) {
      right.classList.toggle('show', isTouch());
      right.style.display = isTouch() ? '' : 'none';
      right.addEventListener('touchstart', function (e) { e.preventDefault(); DD.State.input.right = true; }, { passive: false });
      right.addEventListener('touchend', function (e) { e.preventDefault(); DD.State.input.right = false; }, { passive: false });
      right.addEventListener('touchcancel', function () { DD.State.input.right = false; });
    }
    if (nitro) {
      nitro.textContent = '니트로';
      nitro.classList.toggle('show', isTouch());
      nitro.style.display = isTouch() ? '' : 'none';
      nitro.addEventListener('touchstart', function (e) { e.preventDefault(); DD.State.input.nitro = true; }, { passive: false });
      nitro.addEventListener('touchend', function (e) { e.preventDefault(); DD.State.input.nitro = false; }, { passive: false });
      nitro.addEventListener('touchcancel', function () { DD.State.input.nitro = false; });
    }
    if (brake) {
      brake.textContent = '브레이크';
      brake.classList.toggle('show', isTouch());
      brake.style.display = isTouch() ? '' : 'none';
      brake.addEventListener('touchstart', function (e) { e.preventDefault(); DD.State.input.down = true; }, { passive: false });
      brake.addEventListener('touchend', function (e) { e.preventDefault(); DD.State.input.down = false; }, { passive: false });
      brake.addEventListener('touchcancel', function () { DD.State.input.down = false; });
    }
  }

  function bindTouchClass() {
    if (touchBound) { return; }
    touchBound = true;
    // 터치 기기(휴대폰·태블릿)는 처음부터 조작 버튼을 보여 준다. 첫 터치를 기다리지 않음.
    try {
      var coarse = window.matchMedia && window.matchMedia('(pointer: coarse)').matches;
      if (coarse && navigator.maxTouchPoints > 0) { document.body.classList.add('touch'); }
    } catch (e) { }
    document.body.addEventListener('touchstart', function () {
      document.body.classList.add('touch');
    }, { once: true });
  }

  function bindEvents() {
    var resume = el('btn-resume');
    if (resume) {
      resume.textContent = '계속';
      resume.onclick = function () {
        if (DD.Main) { DD.Main.resume(); }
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
        var pts = payload.score || (isSuper ? 500 : 150);
        var m = payload.mult || 1;
        var text = (isSuper ? '초근접 칼치기! +' : '칼치기! +') + pts + (m > 1 ? ' ×' + (Math.round(m * 10) / 10) : '');
        if (payload.slingshot) { text = '새총! ' + text; }
        popup(text, isSuper ? 'super' : 'close', payload.side || 0);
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
    hideSteerHint();
    loadSettings();
    applySettings();
    showScreen('menu');
  }

  function update(dt) {
    updatePopups();
    updateToast(dt);
    if (DD.State && DD.State.phase === 'playing') {
      updateHud();
      if (steerHintTimer > 0) {
        steerHintTimer -= dt;
        if (steerHintTimer <= 0) {
          hideSteerHint();
        }
      }
    }
    if (DD.State) {
      var phase = DD.State.phase;
      if (phase !== lastPhase) {
        lastPhase = phase;
        document.body.setAttribute('data-phase', phase);
      }
    }
  }

  UI.init = init;
  UI.update = update;
  UI.refreshPowerNote = refreshPowerNote;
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
