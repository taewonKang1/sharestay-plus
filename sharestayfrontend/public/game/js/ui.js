(function () {
  'use strict';

  var DD = window.DD = window.DD || {};
  var State = DD.State;
  var Bus = DD.Bus;
  var Data = DD.Data;
  var Utils = DD.Utils;
  var Save = DD.Save;
  var Assets = DD.Assets;
  var Audio = DD.Audio;
  var Input = DD.Input;
  var Economy = DD.Economy;
  var House = DD.House;
  var Turrets = DD.Turrets;
  var DayNight = DD.DayNight;
  var AI = DD.AI;

  var UI = {};
  DD.UI = UI;

  var el = {};
  var shopTab = 'guns';
  var houseTab = 'wall';
  var aiTimer = 0;
  var aiVisible = false;
  var aiData = null;
  var bannerTimer = 0;
  var bannerText = '';
  var bannerType = '';
  var shakeEl = null;
  var shakeTimer = 0;
  var lastHud = {};
  var lastShopRender = '';
  var lastHouseRender = '';
  var lastMountRender = '';
  var mountOpenId = null;
  var isReloading = false;
  var reloadTimer = 0;
  var settings = { sensitivity: 1, volume: 0.5 };

  var dangerContainer = null;
  var dangerTimer = 0;
  var dangerInterval = 0.2;
  var dangerArrows = [];
  var heartBlink = false;

  function fmt(n) {
    if (n === Infinity) return '∞';
    return Math.floor(n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  }

  function getIcon(key, size) {
    var img = document.createElement('img');
    img.src = 'assets/' + key + '.png';
    img.alt = '';
    img.style.width = (size || 48) + 'px';
    img.style.height = (size || 48) + 'px';
    img.style.imageRendering = 'pixelated';
    img.onerror = function () {
      img.style.display = 'none';
    };
    return img;
  }

  function makeEl(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text) e.textContent = text;
    return e;
  }

  function setBar(barEl, current, max) {
    var pct = max > 0 ? Math.max(0, Math.min(1, current / max)) : 0;
    barEl.style.width = (pct * 100) + '%';
  }

  function show(elx, visible) {
    if (!elx) return;
    elx.classList.toggle('show', visible);
    elx.style.display = visible ? '' : 'none';
  }

  function requestPointerLock() {
    try {
      var canvas = document.getElementById('game-canvas');
      if (canvas && canvas.requestPointerLock) {
        var p = canvas.requestPointerLock();
        if (p && typeof p.catch === 'function') {
          p.catch(function () { });
        }
      }
    } catch (e) { }
  }

  function releasePointerLock() {
    try {
      if (document.exitPointerLock) document.exitPointerLock();
    } catch (e) { }
  }

  function updateBodyClass() {
    var st = State.state;
    var playing = (st === 'day' || st === 'night' || st === 'shop' || st === 'house' || st === 'paused');
    if (playing) {
      document.body.classList.add('playing');
    } else {
      document.body.classList.remove('playing');
    }
  }

  function showToast(text, duration) {
    var container = el.toastContainer;
    if (!container) return;
    var toast = makeEl('div', 'toast', text);
    container.appendChild(toast);
    while (container.children.length > 3) {
      container.removeChild(container.firstChild);
    }
    var dur = duration || 2200;
    setTimeout(function () {
      if (toast.parentNode) toast.parentNode.removeChild(toast);
    }, dur);
  }

  function showBanner(text, type, duration) {
    bannerText = text;
    bannerType = type || 'info';
    bannerTimer = duration || 3000;
    if (el.banner) {
      el.banner.textContent = text;
      el.banner.className = 'banner banner-' + bannerType;
      el.banner.style.display = '';
    }
  }

  function shakeElement(elem) {
    if (!elem) return;
    shakeEl = elem;
    shakeTimer = 0.5;
    elem.classList.add('shake');
    setTimeout(function () {
      if (elem) elem.classList.remove('shake');
    }, 500);
  }

  function updateDangerIndicators(dt) {
    if (!dangerContainer) return;

    var st = State.state;
    if (st !== 'night' && st !== 'day') {
      clearDangerArrows();
      return;
    }

    dangerTimer -= dt;
    if (dangerTimer > 0) return;
    dangerTimer = dangerInterval;

    clearDangerArrows();

    var threats = [];
    var px = State.px + 0.5;
    var py = State.py + 0.5;
    var playerDir = State.dir;

    var segs = State.segments || [];
    for (var i = 0; i < segs.length; i++) {
      var seg = segs[i];
      if (seg.broken && seg.cells && seg.cells.length > 0) {
        var cx = 0, cy = 0;
        for (var c = 0; c < seg.cells.length; c++) {
          cx += seg.cells[c][0] + 0.5;
          cy += seg.cells[c][1] + 0.5;
        }
        cx /= seg.cells.length;
        cy /= seg.cells.length;
        var dist = Math.sqrt((cx - px) * (cx - px) + (cy - py) * (cy - py));
        var angle = Math.atan2(cy - py, cx - px);
        threats.push({ x: cx, y: cy, dist: dist, angle: angle, type: 'segment' });
      }
    }

    var zombies = State.zombies || [];
    for (var j = 0; j < zombies.length; j++) {
      var z = zombies[j];
      if (z.state === 'attack' && z.target && z.target.kind === 'heart') {
        var zx = z.x + 0.5;
        var zy = z.y + 0.5;
        var zdist = Math.sqrt((zx - px) * (zx - px) * 1 + (zy - py) * (zy - py));
        var zangle = Math.atan2(zy - py, zx - px);
        threats.push({ x: zx, y: zy, dist: zdist, angle: zangle, type: 'heart' });
      }
    }

    threats.sort(function (a, b) {
      return a.dist - b.dist;
    });

    var maxArrows = 3;
    for (var k = 0; k < threats.length && k < maxArrows; k++) {
      var t = threats[k];
      var relAngle = t.angle - playerDir;
      while (relAngle > Math.PI) relAngle -= 2 * Math.PI;
      while (relAngle < -Math.PI) relAngle += 2 * Math.PI;

      var fov = Math.PI / 2;
      if (Math.abs(relAngle) > fov) continue;

      var arrow = makeEl('div', 'danger-arrow');
      arrow.style.position = 'absolute';
      arrow.style.color = '#ff3333';
      arrow.style.fontSize = '24px';
      arrow.style.textShadow = '0 0 8px #ff0000';
      arrow.style.pointerEvents = 'none';
      arrow.style.zIndex = '100';

      var distLabel = makeEl('span', 'danger-dist', Math.floor(t.dist) + 'm');
      distLabel.style.display = 'block';
      distLabel.style.fontSize = '12px';
      distLabel.style.textAlign = 'center';

      var tri = makeEl('span', 'danger-tri', '▲');
      tri.style.display = 'block';
      tri.style.textAlign = 'center';
      tri.style.transform = 'rotate(' + (relAngle * 180 / Math.PI + 90) + 'deg)';

      arrow.appendChild(tri);
      arrow.appendChild(distLabel);

      var canvas = document.getElementById('game-canvas');
      if (canvas) {
        var rect = canvas.getBoundingClientRect();
        var cx = rect.width / 2;
        var cy = rect.height / 2;
        var radius = Math.min(rect.width, rect.height) * 0.42;
        var ax = cx + Math.sin(relAngle) * radius;
        var ay = cy - Math.cos(relAngle) * radius;
        arrow.style.left = (ax - 20) + 'px';
        arrow.style.top = (ay - 20) + 'px';
      }

      dangerContainer.appendChild(arrow);
      dangerArrows.push(arrow);
    }
  }

  function clearDangerArrows() {
    if (!dangerContainer) return;
    while (dangerContainer.firstChild) {
      dangerContainer.removeChild(dangerContainer.firstChild);
    }
    dangerArrows = [];
  }

  function updateHeartBlink(dt) {
    if (!el.heartHpBar) return;
    var ratio = State.heartMaxHp > 0 ? State.heartHp / State.heartMaxHp : 1;
    if (ratio <= 0.3) {
      heartBlink = !heartBlink;
      el.heartHpBar.classList.toggle('blink', heartBlink);
      el.heartHpBar.style.background = heartBlink ? '#ff0000' : '#ff6666';
    } else {
      el.heartHpBar.classList.remove('blink');
      el.heartHpBar.style.background = '';
    }
  }

  function updateHUD() {
    var st = State.state;
    if (st === 'day' || st === 'night' || st === 'shop' || st === 'house') {
      show(el.hudContainer, true);
    } else {
      show(el.hudContainer, false);
      clearDangerArrows();
      return;
    }

    if (el.hpBar) {
      setBar(el.hpBar, State.hp, State.maxHp);
      var hpText = Math.floor(State.hp) + '/' + State.maxHp;
      if (lastHud.hp !== hpText) {
        lastHud.hp = hpText;
        if (el.hpText) el.hpText.textContent = hpText;
      }
    }

    if (el.houseHpBar) {
      setBar(el.houseHpBar, State.houseHp, State.houseMaxHp);
      var houseText = Math.floor(State.houseHp) + '/' + State.houseMaxHp;
      if (lastHud.house !== houseText) {
        lastHud.house = houseText;
        if (el.houseHpText) el.houseHpText.textContent = houseText;
      }
    }

    if (el.heartHpBar) {
      setBar(el.heartHpBar, State.heartHp, State.heartMaxHp);
      var heartText = Math.floor(State.heartHp) + '/' + State.heartMaxHp;
      if (lastHud.heart !== heartText) {
        lastHud.heart = heartText;
        if (el.heartHpText) el.heartHpText.textContent = heartText;
      }
    }

    if (el.timeDisplay) {
      var t = Math.max(0, Math.ceil(State.timeLeft));
      var tStr = t + '초';
      if (lastHud.time !== tStr) {
        lastHud.time = tStr;
        el.timeDisplay.textContent = tStr;
      }
    }

    if (el.phaseDisplay) {
      var phaseStr = State.phase === 'day' ? '☀ 낮' : '🌙 밤';
      var dayStr = 'D' + State.day;
      var fullPhase = phaseStr + ' ' + dayStr;
      if (lastHud.phase !== fullPhase) {
        lastHud.phase = fullPhase;
        el.phaseDisplay.textContent = fullPhase;
      }
    }

    if (el.coinDisplay) {
      var coinStr = fmt(State.coins);
      if (lastHud.coins !== coinStr) {
        lastHud.coins = coinStr;
        el.coinDisplay.textContent = coinStr;
      }
    }

    if (el.comboDisplay) {
      var comboStr = State.combo > 0 ? State.combo + ' 콤보!' : '';
      if (lastHud.combo !== comboStr) {
        lastHud.combo = comboStr;
        el.comboDisplay.textContent = comboStr;
        el.comboDisplay.style.display = State.combo > 0 ? '' : 'none';
      }
    }

    if (el.weaponDisplay) {
      var gunData = Data.guns[State.weapon];
      var gunName = gunData ? gunData.name : State.weapon;
      var ammoStr;
      if (isReloading) {
        ammoStr = '장전 중…';
      } else if (State.weapon === 'g_pistol') {
        ammoStr = State.ammo + ' / ∞';
      } else {
        ammoStr = State.ammo + ' / ' + fmt(State.reserve);
      }
      var weaponStr = gunName + ' ' + ammoStr;
      if (lastHud.weapon !== weaponStr) {
        lastHud.weapon = weaponStr;
        el.weaponDisplay.textContent = weaponStr;
      }
    }

    if (el.missionDisplay) {
      if (State.mission && State.mission.type !== 'none') {
        var mLabel = State.mission.label || '미션 진행 중';
        var mTarget = State.mission.target || 0;
        var mProgress = State.mission.progress || 0;
        var mStr = mLabel + ' ' + mProgress + '/' + mTarget;
        if (lastHud.mission !== mStr) {
          lastHud.mission = mStr;
          el.missionDisplay.textContent = mStr;
          el.missionDisplay.style.display = '';
        }
      } else {
        if (lastHud.mission !== null) {
          lastHud.mission = null;
          el.missionDisplay.style.display = 'none';
        }
      }
    }

    if (el.btnNight) {
      if (State.state === 'day') {
        var bonus = Math.floor(State.timeLeft);
        var btnText = '밤 시작 (' + bonus + ')';
        if (lastHud.nightBtn !== btnText) {
          lastHud.nightBtn = btnText;
          el.btnNight.textContent = btnText;
        }
        el.btnNight.style.display = '';
        if (el.nightBonusText) {
          var bonusText = '일찍 시작하면 +' + bonus + '코인';
          if (lastHud.nightBonus !== bonusText) {
            lastHud.nightBonus = bonusText;
            el.nightBonusText.textContent = bonusText;
          }
          el.nightBonusText.style.display = '';
        }
      } else {
        if (lastHud.nightBtn !== null) {
          lastHud.nightBtn = null;
          el.btnNight.style.display = 'none';
          if (el.nightBonusText) el.nightBonusText.style.display = 'none';
        }
      }
    }

    if (bannerTimer > 0 && el.banner) {
      bannerTimer -= 1 / 60;
      if (bannerTimer <= 0) {
        el.banner.style.display = 'none';
        bannerText = '';
      }
    }

    if (shakeTimer > 0) {
      shakeTimer -= 1 / 60;
    }
  }

  function buildShopTabs() {
    if (!el.shopTabs) return;
    el.shopTabs.innerHTML = '';
    var tabs = [
      { id: 'guns', label: '🔫 총' },
      { id: 'ammo', label: '🧃 탄약' },
      { id: 'gear', label: '🔧 탄창·파츠' },
      { id: 'turrets', label: '🛡️ 터렛' },
      { id: 'house', label: '🏗️ 설치대·함정' },
      { id: 'decor', label: '🌼 꾸미기' }
    ];
    for (var i = 0; i < tabs.length; i++) {
      var btn = makeEl('button', 'tab', tabs[i].label);
      btn.dataset.tab = tabs[i].id;
      if (tabs[i].id === shopTab) btn.classList.add('on');
      btn.addEventListener('click', (function (tabId, btnEl) {
        return function () {
          shopTab = tabId;
          lastShopRender = '';
          var allTabs = el.shopTabs.querySelectorAll('.tab');
          for (var j = 0; j < allTabs.length; j++) {
            allTabs[j].classList.remove('on');
          }
          btnEl.classList.add('on');
          renderShop();
        };
      })(tabs[i].id, btn));
      el.shopTabs.appendChild(btn);
    }
  }

  function buildHouseTabs() {
    if (!el.houseTabs) return;
    el.houseTabs.innerHTML = '';
    var tabs = [
      { id: 'wall', label: '🧱 외벽 수리' },
      { id: 'reinforce', label: '🛡️ 강화' },
      { id: 'expand', label: '🏠 증축' },
      { id: 'mounts', label: '🎯 터렛 배치' }
    ];
    for (var i = 0; i < tabs.length; i++) {
      var btn = makeEl('button', 'tab', tabs[i].label);
      btn.dataset.tab = tabs[i].id;
      if (tabs[i].id === houseTab) btn.classList.add('on');
      btn.addEventListener('click', (function (tabId, btnEl) {
        return function () {
          houseTab = tabId;
          lastHouseRender = '';
          var allTabs = el.houseTabs.querySelectorAll('.tab');
          for (var j = 0; j < allTabs.length; j++) {
            allTabs[j].classList.remove('on');
          }
          btnEl.classList.add('on');
          renderHouse();
        };
      })(tabs[i].id, btn));
      el.houseTabs.appendChild(btn);
    }
  }

  function renderShop() {
    var container = el.shopItems;
    if (!container) return;

    var renderKey = shopTab + '_' + State.day + '_' + State.coins;
    if (renderKey === lastShopRender) return;
    lastShopRender = renderKey;

    container.innerHTML = '';

    var items = [];
    if (Economy && typeof Economy.getShopItems === 'function') {
      try {
        items = Economy.getShopItems(shopTab) || [];
      } catch (e) {
        items = [];
      }
    }

    if (items.length === 0) {
      var empty = makeEl('div', 'empty-msg', '구매할 항목이 없습니다');
      container.appendChild(empty);
      return;
    }

    for (var n = 0; n < items.length; n++) {
      var item = items[n];
      var card = makeEl('div', 'card');

      var ic = makeEl('div', 'ic');
      var iconKey = item.icon || ('icon_' + item.id);
      ic.appendChild(getIcon(iconKey, 48));
      card.appendChild(ic);

      var tx = makeEl('div', 'tx');
      var nm = makeEl('div', 'nm', item.name || item.id);
      tx.appendChild(nm);
      var ds = makeEl('div', 'ds', item.desc || '');
      tx.appendChild(ds);
      var pr = makeEl('div', 'pr', fmt(item.price || 0) + ' 코인');
      tx.appendChild(pr);
      card.appendChild(tx);

      var buyBtn = makeEl('button', 'btn green buy');
      if (item.locked) {
        buyBtn.textContent = '🔒 ' + (item.unlockDay || 1) + '일차부터';
        buyBtn.disabled = true;
      } else if (item.owned) {
        buyBtn.textContent = '보유';
        buyBtn.disabled = true;
      } else if (State.coins < (item.price || 0)) {
        buyBtn.textContent = '코인 부족';
        buyBtn.disabled = true;
      } else {
        buyBtn.textContent = '구매';
        buyBtn.addEventListener('click', (function (itemId) {
          return function () {
            buyItem(itemId);
          };
        })(item.id));
      }
      card.appendChild(buyBtn);
      container.appendChild(card);
    }
  }

  function buyItem(id) {
    if (!Economy) return;
    var result = Economy.buy(id);
    if (result && result.ok) {
      showToast('구매 완료', 2000);
      Bus.emit('purchase', { id: id, type: 'item', price: 0 });
      lastShopRender = '';
      renderShop();
    } else {
      var reason = result ? result.reason : '구매 실패';
      if (reason === 'insufficient' || reason === 'not enough coins') {
        shakeElement(el.coinDisplay);
        showToast('코인 부족!', 2000);
      } else {
        showToast(reason, 2000);
      }
    }
  }

  function openShop() {
    if (State.state !== 'day') return;
    State.state = 'shop';
    show(el.shopOverlay, true);
    releasePointerLock();
    renderShop();
  }

  function renderHouse() {
    var container = el.houseContent;
    if (!container) return;

    var renderKey = houseTab + '_' + State.expansion + '_' + State.reinforce + '_' + State.coins + '_' + State.heartHp + '_' + State.houseHp;
    if (renderKey === lastHouseRender) return;
    lastHouseRender = renderKey;

    container.innerHTML = '';

    if (houseTab === 'wall') {
      var heartCard = makeEl('div', 'card');
      var heartIc = makeEl('div', 'ic');
      heartIc.appendChild(getIcon('icon_heart', 48));
      heartCard.appendChild(heartIc);
      var heartTx = makeEl('div', 'tx');
      var heartNm = makeEl('div', 'nm', '우리 집 금고');
      heartTx.appendChild(heartNm);
      var heartDs = makeEl('div', 'ds', 'HP ' + Math.floor(State.heartHp) + '/' + State.heartMaxHp);
      heartTx.appendChild(heartDs);
      var heartBar = makeEl('div', 'bar heart');
      var heartPct = State.heartMaxHp > 0 ? Math.floor((State.heartHp / State.heartMaxHp) * 100) : 0;
      var heartFill = document.createElement('i');
      heartFill.style.width = heartPct + '%';
      heartBar.appendChild(heartFill);
      heartTx.appendChild(heartBar);
      heartCard.appendChild(heartTx);

      var heartCost = 0;
      if (House && typeof House.getHeartRepairCost === 'function') {
        try { heartCost = House.getHeartRepairCost() || 0; } catch (e) { heartCost = 0; }
      }
      var heartBtn = makeEl('button', 'btn green buy');
      if (State.heartHp >= State.heartMaxHp) {
        heartBtn.textContent = '이상 없음';
        heartBtn.disabled = true;
      } else if (State.coins < heartCost) {
        heartBtn.textContent = '금고 수리 ' + fmt(heartCost) + '코인 (부족)';
        heartBtn.disabled = true;
      } else {
        heartBtn.textContent = '금고 수리 ' + fmt(heartCost) + '코인';
        heartBtn.addEventListener('click', function () {
          if (House && typeof House.repairHeart === 'function') {
            House.repairHeart();
          }
          lastHouseRender = '';
          renderHouse();
        });
      }
      heartCard.appendChild(heartBtn);
      container.appendChild(heartCard);

      var segs = State.segments || [];
      for (var i = 0; i < segs.length; i++) {
        var seg = segs[i];
        var card = makeEl('div', 'card');

        var ic = makeEl('div', 'ic');
        ic.appendChild(getIcon('icon_wall', 48));
        card.appendChild(ic);

        var tx = makeEl('div', 'tx');
        var typeNames = { wall: '벽', door: '문', window: '창문' };
        var nm = makeEl('div', 'nm', (typeNames[seg.type] || seg.type) + ' ' + seg.id);
        tx.appendChild(nm);

        var ds = makeEl('div', 'ds', 'HP ' + Math.floor(seg.hp) + '/' + seg.maxHp);
        tx.appendChild(ds);

        var bar = makeEl('div', 'bar house');
        var hpPct = seg.maxHp > 0 ? Math.floor((seg.hp / seg.maxHp) * 100) : 0;
        var barFill = document.createElement('i');
        barFill.style.width = hpPct + '%';
        bar.appendChild(barFill);
        tx.appendChild(bar);

        var pr = makeEl('div', 'pr');
        tx.appendChild(pr);
        card.appendChild(tx);

        var repairCost = 0;
        if (House && typeof House.getRepairCost === 'function') {
          try { repairCost = House.getRepairCost(seg.id) || 0; } catch (e) { repairCost = 0; }
        }

        var repairBtn = makeEl('button', 'btn green buy');
        if (seg.hp >= seg.maxHp) {
          repairBtn.textContent = '이상 없음';
          repairBtn.disabled = true;
        } else if (State.coins < repairCost) {
          repairBtn.textContent = '수리 ' + fmt(repairCost) + '코인 (부족)';
          repairBtn.disabled = true;
        } else {
          repairBtn.textContent = '수리 ' + fmt(repairCost) + '코인';
          repairBtn.addEventListener('click', (function (segId) {
            return function () {
              if (House) House.repairSegment(segId);
              lastHouseRender = '';
              renderHouse();
            };
          })(seg.id));
        }
        card.appendChild(repairBtn);

        if (seg.type === 'door' || seg.type === 'window') {
          var barricadeBtn = makeEl('button', 'btn yellow buy');
          if (seg.barricade > 0) {
            barricadeBtn.textContent = '바리케이드 있음';
            barricadeBtn.disabled = true;
          } else {
            barricadeBtn.textContent = '바리케이드 설치';
            barricadeBtn.addEventListener('click', (function (segId) {
              return function () {
                showToast('바리케이드 설치', 1500);
                lastHouseRender = '';
                renderHouse();
              };
            })(seg.id));
          }
          card.appendChild(barricadeBtn);
        }

        container.appendChild(card);
      }

      var totalCost = heartCost;
      for (var t = 0; t < segs.length; t++) {
        var segT = segs[t];
        var segCost = 0;
        if (House && typeof House.getRepairCost === 'function') {
          try { segCost = House.getRepairCost(segT.id) || 0; } catch (e) { segCost = 0; }
        }
        totalCost += segCost;
      }
      var totalBtn = makeEl('button', 'btn yellow buy');
      if (totalCost <= 0) {
        totalBtn.textContent = '전체 수리 (이상 없음)';
        totalBtn.disabled = true;
      } else if (State.coins < totalCost) {
        totalBtn.textContent = '전체 수리 ' + fmt(totalCost) + '코인 (부족)';
        totalBtn.disabled = true;
      } else {
        totalBtn.textContent = '전체 수리 ' + fmt(totalCost) + '코인';
        totalBtn.addEventListener('click', function () {
          if (House) {
            for (var r = 0; r < segs.length; r++) {
              House.repairSegment(segs[r].id);
            }
            if (typeof House.repairHeart === 'function') {
              House.repairHeart();
            }
          }
          lastHouseRender = '';
          renderHouse();
        });
      }
      container.appendChild(totalBtn);
    } else if (houseTab === 'reinforce') {
      var refIds = Object.keys(Data.reinforce);
      for (var i = 0; i < refIds.length; i++) {
        var rid = refIds[i];
        var rf = Data.reinforce[rid];
        var isCurrent = State.reinforce === rid;
        var card = makeEl('div', 'card');

        var ic = makeEl('div', 'ic');
        ic.appendChild(getIcon('icon_wall', 48));
        card.appendChild(ic);

        var tx = makeEl('div', 'tx');
        var nm = makeEl('div', 'nm', rf.name + (isCurrent ? ' (현재)' : ''));
        tx.appendChild(nm);
        var ds = makeEl('div', 'ds', '벽:' + rf.wallHp + ' 문:' + rf.doorHp + ' 창:' + rf.windowHp + ' 바리:' + rf.barricadeHp);
        tx.appendChild(ds);
        var pr = makeEl('div', 'pr', isCurrent ? '' : fmt(rf.price) + ' 코인');
        tx.appendChild(pr);
        card.appendChild(tx);

        if (!isCurrent) {
          var btn = makeEl('button', 'btn green buy');
          if (State.coins < rf.price) {
            btn.textContent = '코인 부족';
            btn.disabled = true;
          } else {
            btn.textContent = '강화';
            btn.addEventListener('click', (function (refId) {
              return function () {
                if (House) House.reinforce(refId);
                lastHouseRender = '';
                renderHouse();
                showToast('강화 완료', 2000);
              };
            })(rid));
          }
          card.appendChild(btn);
        }
        container.appendChild(card);
      }
    } else if (houseTab === 'expand') {
      var expIds = Object.keys(Data.expansions);
      for (var i = 0; i < expIds.length; i++) {
        var eid = expIds[i];
        var ex = Data.expansions[eid];
        var stage = parseInt(eid.replace('x', ''), 10);
        var isCurrent = State.expansion === stage;
        var isNext = State.expansion === stage - 1;
        var card = makeEl('div', 'card');

        var ic = makeEl('div', 'ic');
        ic.appendChild(getIcon('icon_expand', 48));
        card.appendChild(ic);

        var tx = makeEl('div', 'tx');
        var nm = makeEl('div', 'nm', ex.name + (isCurrent ? ' (현재)' : ''));
        tx.appendChild(nm);
        var ds = makeEl('div', 'ds', '슬롯:' + ex.slots + ' 구간:' + ex.segments + ' 심장HP:' + ex.heartHp);
        tx.appendChild(ds);
        var pr = makeEl('div', 'pr', isCurrent ? '' : fmt(ex.price) + ' 코인');
        tx.appendChild(pr);
        card.appendChild(tx);

        if (isNext) {
          var btn = makeEl('button', 'btn yellow buy');
          if (State.coins < ex.price) {
            btn.textContent = '코인 부족';
            btn.disabled = true;
          } else {
            btn.textContent = '증축 ' + fmt(ex.price) + '코인';
            btn.addEventListener('click', (function (expId) {
              return function () {
                if (House) House.expand(expId);
                lastHouseRender = '';
                renderHouse();
                showToast('증축 완료', 2000);
              };
            })(eid));
          }
          card.appendChild(btn);
        }
        container.appendChild(card);
      }
    } else if (houseTab === 'mounts') {
      var mounts = [];
      if (DD.Maps && DD.Maps.stages && DD.Maps.stages[State.expansion]) {
        mounts = DD.Maps.stages[State.expansion].mounts || [];
      }

      for (var i = 0; i < mounts.length; i++) {
        var mount = mounts[i];
        var card = makeEl('div', 'card');

        var ic = makeEl('div', 'ic');
        ic.appendChild(getIcon('icon_mount', 48));
        card.appendChild(ic);

        var tx = makeEl('div', 'tx');
        var mountData = Data.mounts[mount.type] || {};
        var nm = makeEl('div', 'nm', (mountData.name || mount.type) + ' (' + mount.id + ')');
        tx.appendChild(nm);

        var bonusStr = '';
        if (mountData.bonus) {
          var b = mountData.bonus;
          if (b.range) bonusStr += '사거리+' + b.range + ' ';
          if (b.dmgMul) bonusStr += '피해+' + Math.round((b.dmgMul - 1) * 100) + '% ';
          if (b.rofMul) bonusStr += '연사+' + Math.round((b.rofMul - 1) * 100) + '% ';
        }
        var ds = makeEl('div', 'ds', bonusStr || '보너스 없음');
        tx.appendChild(ds);

        var turretHere = null;
        for (var t = 0; t < State.turrets.length; t++) {
          if (State.turrets[t].mountId === mount.id) {
            turretHere = State.turrets[t];
            break;
          }
        }

        if (turretHere) {
          var td = Data.turrets[turretHere.tid] || {};
          var tInfo = makeEl('div', 'ds', (td.name || turretHere.tid) + ' Lv.' + turretHere.level);
          tx.appendChild(tInfo);

          var upBtn = makeEl('button', 'btn green buy');
          if (turretHere.level >= 3) {
            upBtn.textContent = '최대 레벨';
            upBtn.disabled = true;
          } else {
            var upCost = 0;
            if (Data.turretUpgrades && Data.turretUpgrades[turretHere.tid]) {
              upCost = turretHere.level === 1 ? Data.turretUpgrades[turretHere.tid].lv2Price : Data.turretUpgrades[turretHere.tid].lv3Price;
            }
            if (State.coins < upCost) {
              upBtn.textContent = '업그레이드 ' + fmt(upCost) + '코인 (부족)';
              upBtn.disabled = true;
            } else {
              upBtn.textContent = '업그레이드 ' + fmt(upCost) + '코인';
              upBtn.addEventListener('click', (function (mountId) {
                return function () {
                  if (Turrets) Turrets.upgrade(mountId);
                  lastHouseRender = '';
                  renderHouse();
                };
              })(mount.id));
            }
          }
          card.appendChild(upBtn);

          var removeBtn = makeEl('button', 'btn ghost buy');
          removeBtn.textContent = '회수';
          removeBtn.addEventListener('click', (function (mountId) {
            return function () {
              showToast('터렛 회수', 1500);
              lastHouseRender = '';
              renderHouse();
            };
          })(mount.id));
          card.appendChild(removeBtn);
        } else {
          var ds2 = makeEl('div', 'ds', '터렛 없음');
          tx.appendChild(ds2);

          var turretIds = Object.keys(Data.turrets);
          var btnRow = makeEl('div', 'row');
          btnRow.style.flexWrap = 'wrap';
          btnRow.style.gap = '6px';
          for (var ti = 0; ti < turretIds.length; ti++) {
            var tid = turretIds[ti];
            var tt = Data.turrets[tid];
            if (State.day >= (tt.unlockDay || 1)) {
              var installBtn = makeEl('button', 'btn green buy');
              installBtn.textContent = tt.name + ' ' + fmt(tt.price) + '코인';
              if (State.coins < tt.price) {
                installBtn.disabled = true;
              } else {
                installBtn.addEventListener('click', (function (tId, mId) {
                  return function () {
                    if (Turrets) Turrets.place(tId, mId);
                    lastHouseRender = '';
                    renderHouse();
                    showToast('터렛 설치', 2000);
                  };
                })(tid, mount.id));
              }
              btnRow.appendChild(installBtn);
            }
          }
          card.appendChild(btnRow);
        }

        card.appendChild(tx);
        container.appendChild(card);
      }
    }
  }

  function openHouse() {
    if (State.state !== 'day') return;
    State.state = 'house';
    show(el.houseOverlay, true);
    releasePointerLock();
    renderHouse();
  }

  function renderMount() {
    var container = el.mountContent;
    if (!container || !mountOpenId) return;

    var renderKey = mountOpenId + '_' + State.coins;
    if (renderKey === lastMountRender) return;
    lastMountRender = renderKey;

    container.innerHTML = '';

    var mountData = Data.mounts[mountOpenId] || {};
    var title = makeEl('h3', '', (mountData.name || mountOpenId) + ' 터렛 관리');
    container.appendChild(title);

    var turretHere = null;
    for (var i = 0; i < State.turrets.length; i++) {
      if (State.turrets[i].mountId === mountOpenId) {
        turretHere = State.turrets[i];
        break;
      }
    }

    if (turretHere) {
      var td = Data.turrets[turretHere.tid] || {};
      var info = makeEl('div', 'ds', (td.name || turretHere.tid) + ' Lv.' + turretHere.level);
      container.appendChild(info);

      var upBtn = makeEl('button', 'btn green');
      if (turretHere.level >= 3) {
        upBtn.textContent = '최대 레벨';
        upBtn.disabled = true;
      } else {
        var upCost = 0;
        if (Data.turretUpgrades && Data.turretUpgrades[turretHere.tid]) {
          upCost = turretHere.level === 1 ? Data.turretUpgrades[turretHere.tid].lv2Price : Data.turretUpgrades[turretHere.tid].lv3Price;
        }
        if (State.coins < upCost) {
          upBtn.textContent = '업그레이드 ' + fmt(upCost) + '코인 (부족)';
          upBtn.disabled = true;
        } else {
          upBtn.textContent = '업그레이드 ' + fmt(upCost) + '코인';
          upBtn.addEventListener('click', function () {
            if (Turrets) Turrets.upgrade(mountOpenId);
            lastMountRender = '';
            renderMount();
          });
        }
      }
      container.appendChild(upBtn);
    }

    var turretIds = Object.keys(Data.turrets);
    for (var i = 0; i < turretIds.length; i++) {
      var tid = turretIds[i];
      var tt = Data.turrets[tid];
      if (State.day >= (tt.unlockDay || 1)) {
        var row = makeEl('div', 'row');
        var nameEl = makeEl('span', 'pill', tt.name);
        row.appendChild(nameEl);
        var btn = makeEl('button', 'btn green');
        btn.textContent = '설치 ' + fmt(tt.price) + '코인';
        if (State.coins < tt.price) {
          btn.disabled = true;
        } else {
          btn.addEventListener('click', (function (tId) {
            return function () {
              if (Turrets) Turrets.place(tId, mountOpenId);
              lastMountRender = '';
              renderMount();
              showToast('터렛 설치', 2000);
            };
          })(tid));
        }
        row.appendChild(btn);
        container.appendChild(row);
      }
    }

    var closeBtn = makeEl('button', 'btn ghost');
    closeBtn.textContent = '닫기';
    closeBtn.addEventListener('click', function () {
      closeMount();
    });
    container.appendChild(closeBtn);
  }

  function openMount(mountId) {
    mountOpenId = mountId;
    show(el.mountOverlay, true);
    releasePointerLock();
    renderMount();
  }

  function closeMount() {
    mountOpenId = null;
    show(el.mountOverlay, false);
    requestPointerLock();
  }

  function showAI(card) {
    aiData = card;
    aiVisible = true;
    aiTimer = 10;
    if (el.aiCard) {
      el.aiCard.classList.add('show');
      el.aiCard.style.display = 'block';
      renderAICard();
    }
  }

  function renderAICard() {
    if (!el.aiCard || !aiData) return;

    el.aiCard.innerHTML = '';

    var head = makeEl('div', 'head');
    var rad = makeEl('div', 'rad');
    rad.appendChild(getIcon('icon', 32));
    head.appendChild(rad);
    var title = makeEl('b', '', aiData.title || '관리인');
    head.appendChild(title);
    el.aiCard.appendChild(head);

    var msg = makeEl('div', 'msg', aiData.message || '');
    el.aiCard.appendChild(msg);

    if (aiData.tip) {
      var tip = makeEl('div', 'tip', '💡 ' + aiData.tip);
      el.aiCard.appendChild(tip);
    }

    if (aiData.mission && aiData.mission.type !== 'none') {
      var mission = makeEl('div', 'mission', '🎯 ' + (aiData.mission.label || '미션'));
      el.aiCard.appendChild(mission);
    }
  }

  function hideAI() {
    aiVisible = false;
    if (el.aiCard) {
      el.aiCard.classList.remove('show');
      el.aiCard.style.display = 'none';
    }
  }

  function updateAICard(dt) {
    if (!aiVisible) return;
    aiTimer -= dt;
    if (aiTimer <= 0) {
      hideAI();
    }
  }

  function showMenu() {
    State.state = 'menu';
    show(el.menuScreen, true);
    show(el.hudContainer, false);
    show(el.shopOverlay, false);
    show(el.houseOverlay, false);
    show(el.mountOverlay, false);
    show(el.pauseMenu, false);
    show(el.gameoverScreen, false);
    show(el.endingScreen, false);
    hideAI();
    clearDangerArrows();
    updateBodyClass();

    var hasSave = false;
    try {
      hasSave = !!localStorage.getItem('zh_save_v1');
    } catch (e) { }
    show(el.btnContinue, hasSave);

    var bestDay = 0;
    try {
      var raw = localStorage.getItem('zh_best_v1');
      if (raw) {
        bestDay = parseInt(raw, 10) || 0;
      }
    } catch (e) { }

    if (el.bestRecord) {
      if (bestDay > 0) {
        el.bestRecord.textContent = '🏆 최고 기록 ' + bestDay + '일차';
        el.bestRecord.style.display = '';
      } else {
        el.bestRecord.style.display = 'none';
      }
    }
  }

  function startNewGame() {
    show(el.menuScreen, false);
    if (DayNight) DayNight.startDay();
    requestPointerLock();
  }

  function continueGame() {
    show(el.menuScreen, false);
    if (Save) Save.load();
    if (DayNight) DayNight.startDay();
    requestPointerLock();
  }

  function togglePause() {
    if (State.state === 'paused') {
      State.state = lastHud.prevState || 'day';
      show(el.pauseMenu, false);
      requestPointerLock();
    } else if (State.state === 'day' || State.state === 'night') {
      lastHud.prevState = State.state;
      State.state = 'paused';
      show(el.pauseMenu, true);
      releasePointerLock();
    }
    updateBodyClass();
  }

  function showGameOver(data) {
    State.state = 'gameover';
    show(el.gameoverScreen, true);
    show(el.hudContainer, false);
    show(el.shopOverlay, false);
    show(el.houseOverlay, false);
    show(el.mountOverlay, false);
    show(el.pauseMenu, false);
    show(el.menuScreen, false);
    hideAI();
    clearDangerArrows();
    updateBodyClass();

    if (el.gameoverScreen) {
      el.gameoverScreen.innerHTML = '';
      var title = makeEl('h2', '', '게임 오버');
      el.gameoverScreen.appendChild(title);

      var days = makeEl('div', '', '버틴 일수: ' + (data ? data.day : State.day));
      el.gameoverScreen.appendChild(days);

      var kills = makeEl('div', '', '총 처치: ' + fmt(State.stats ? State.stats.killsPlayer + State.stats.killsTurret : 0));
      el.gameoverScreen.appendChild(kills);

      var msg = makeEl('div', '', '관리인: "다음에는 더 강해져서 와!"');
      el.gameoverScreen.appendChild(msg);

      var btn = makeEl('button', 'btn green');
      btn.textContent = '다시 하기';
      btn.addEventListener('click', function () {
        show(el.gameoverScreen, false);
        showMenu();
      });
      el.gameoverScreen.appendChild(btn);
    }
  }

  function showEnding(data) {
    State.state = 'ending';
    show(el.endingScreen, true);
    show(el.hudContainer, false);
    show(el.shopOverlay, false);
    show(el.houseOverlay, false);
    show(el.mountOverlay, false);
    show(el.pauseMenu, false);
    show(el.menuScreen, false);
    hideAI();
    clearDangerArrows();
    updateBodyClass();

    if (el.endingScreen) {
      el.endingScreen.innerHTML = '';
      var title = makeEl('h2', '', '🎉 축하합니다!');
      el.endingScreen.appendChild(title);

      var sub = makeEl('div', '', '15일 동안 집을 사수했습니다!');
      el.endingScreen.appendChild(sub);

      var stats = makeEl('div', '', '총 처치: ' + fmt(State.stats ? State.stats.killsPlayer + State.stats.killsTurret : 0) +
        ' | 최고 콤보: ' + (State.stats ? State.stats.bestCombo : 0));
      el.endingScreen.appendChild(stats);

      var btn = makeEl('button', 'btn green');
      btn.textContent = '무한 모드 계속';
      btn.addEventListener('click', function () {
        show(el.endingScreen, false);
        if (DayNight) DayNight.startDay();
        requestPointerLock();
      });
      el.endingScreen.appendChild(btn);
    }
  }

  function setupEvents() {
    if (el.btnStart) {
      el.btnStart.addEventListener('click', startNewGame);
    }
    if (el.btnContinue) {
      el.btnContinue.addEventListener('click', continueGame);
    }

    if (el.btnHelp) {
      el.btnHelp.addEventListener('click', function () {
        if (el.helpDetails) {
          el.helpDetails.open = !el.helpDetails.open;
        }
      });
    }

    if (el.btnNight) {
      el.btnNight.addEventListener('click', function () {
        if (DayNight) DayNight.startNight(true);
      });
    }

    if (el.pauseMenu) {
      var resumeBtn = el.pauseMenu.querySelector('.pause-resume');
      if (resumeBtn) resumeBtn.addEventListener('click', togglePause);

      var menuBtn = el.pauseMenu.querySelector('.pause-menu-btn');
      if (menuBtn) menuBtn.addEventListener('click', function () {
        show(el.pauseMenu, false);
        showMenu();
      });

      var sensSlider = el.pauseMenu.querySelector('.pause-sens');
      if (sensSlider) {
        sensSlider.addEventListener('input', function () {
          settings.sensitivity = parseFloat(this.value);
          if (Save) Save.saveSettings();
        });
      }

      var volSlider = el.pauseMenu.querySelector('.pause-vol');
      if (volSlider) {
        volSlider.addEventListener('input', function () {
          settings.volume = parseFloat(this.value);
          if (Audio) Audio.setVolume(settings.volume);
          if (Save) Save.saveSettings();
        });
      }
    }

    if (el.aiCard) {
      el.aiCard.addEventListener('click', function () {
        if (aiVisible) {
          hideAI();
        }
      });
    }

    Bus.on('day:start', function (data) {
      lastHud = {};
      lastShopRender = '';
      lastHouseRender = '';
      lastMountRender = '';
      isReloading = false;
      reloadTimer = 0;
      dangerTimer = 0;
      clearDangerArrows();
      show(el.menuScreen, false);
      show(el.gameoverScreen, false);
      show(el.endingScreen, false);
      show(el.pauseMenu, false);
      show(el.shopOverlay, false);
      show(el.houseOverlay, false);
      show(el.mountOverlay, false);
      hideAI();
      aiData = null;
      updateBodyClass();
      requestPointerLock();
    });

    Bus.on('night:start', function (data) {
      lastHud = {};
      isReloading = false;
      reloadTimer = 0;
      dangerTimer = 0;
      show(el.shopOverlay, false);
      show(el.houseOverlay, false);
      show(el.mountOverlay, false);
      updateBodyClass();
      if (data.isBoss) {
        showBanner('⚠ 보스 등장! ⚠', 'warning', 5000);
      } else {
        showBanner('🌙 밤이 시작되었습니다', 'info', 3000);
      }
      requestPointerLock();
    });

    Bus.on('night:end', function (data) {
      showBanner('☀ 아침이 되었습니다', 'info', 3000);
    });

    Bus.on('segment:broken', function (data) {
      showBanner('⚠ 구간 파괴! ⚠', 'warning', 3000);
    });

    Bus.on('game:over', function (data) {
      showGameOver(data);
    });

    Bus.on('game:ending', function (data) {
      showEnding(data);
    });

    Bus.on('ai:briefing', function (data) {
      showAI(data);
    });

    Bus.on('ai:missionDone', function (data) {
      showToast('🎯 미션 달성! +' + fmt(data.reward) + '코인', 3000);
    });

    Bus.on('player:down', function () {
      showBanner('💀 쓰러졌습니다! 터렛이 방어합니다', 'warning', 4000);
    });

    Bus.on('player:revive', function () {
      showBanner('💚 부활했습니다!', 'info', 3000);
    });

    Bus.on('toast', function (data) {
      showToast(data.text, data.duration);
    });

    Bus.on('coins:changed', function () {
      lastHud.coins = null;
    });

    Bus.on('inventory:changed', function () {
      lastShopRender = '';
      lastHouseRender = '';
    });

    Bus.on('weapon:switch', function () {
      lastHud.weapon = null;
      isReloading = false;
      reloadTimer = 0;
    });

    Bus.on('weapon:reload', function (data) {
      lastHud.weapon = null;
      isReloading = true;
      reloadTimer = data.time || 1.5;
    });

    Bus.on('phase:tick', function () {
      lastHud.time = null;
      lastHud.nightBtn = null;
    });

    Bus.on('expansion:done', function () {
      lastHouseRender = '';
      lastShopRender = '';
    });

    Bus.on('turret:placed', function () {
      lastHouseRender = '';
      lastMountRender = '';
    });

    Bus.on('turret:upgraded', function () {
      lastHouseRender = '';
      lastMountRender = '';
    });

    Bus.on('mount:select', function (data) {
      UI.openMount(data.mountId);
    });
  }

  function init() {
    el.hudContainer = document.getElementById('hud-container');
    el.hpBar = document.getElementById('hp-bar');
    el.hpText = document.querySelector('#hp-bar .bar-text') || document.querySelector('#hp-bar span');
    el.houseHpBar = document.getElementById('house-hp-bar');
    el.houseHpText = document.querySelector('#house-hp-bar .bar-text') || document.querySelector('#house-hp-bar span');
    el.heartHpBar = document.getElementById('heart-hp-bar');
    el.heartHpText = document.querySelector('#heart-hp-bar .bar-text') || document.querySelector('#heart-hp-bar span');
    el.timeDisplay = document.getElementById('time-display');
    el.phaseDisplay = document.getElementById('phase-display');
    el.coinDisplay = document.getElementById('coin-display');
    el.comboDisplay = document.getElementById('combo-display');
    el.weaponDisplay = document.getElementById('weapon-display');
    el.missionDisplay = document.getElementById('mission-display');
    el.btnNight = document.getElementById('btn-night');
    el.nightBonusText = document.querySelector('.night-bonus-text');
    el.banner = document.querySelector('.banner') || document.createElement('div');
    if (el.banner.parentNode === null) {
      el.banner.className = 'banner';
      el.banner.style.display = 'none';
      document.body.appendChild(el.banner);
    }

    el.shopOverlay = document.getElementById('shop-overlay');
    el.shopTabs = document.getElementById('shop-tabs');
    el.shopItems = document.getElementById('shop-items');

    el.houseOverlay = document.getElementById('house-overlay');
    el.houseTabs = document.getElementById('house-tabs');
    el.houseContent = document.getElementById('house-content');

    el.mountOverlay = document.getElementById('mount-overlay');
    el.mountContent = document.getElementById('mount-content');

    el.aiCard = document.getElementById('ai-card');
    el.toastContainer = document.getElementById('toast-container');
    el.pauseMenu = document.getElementById('pause-menu');
    el.gameoverScreen = document.getElementById('gameover-screen');
    el.endingScreen = document.getElementById('ending-screen');
    el.menuScreen = document.getElementById('menu-screen');
    el.btnStart = document.getElementById('btn-start');
    el.btnContinue = document.getElementById('btn-continue');
    el.bestRecord = document.getElementById('best-record');
    el.btnHelp = document.getElementById('btn-help');
    el.helpDetails = document.getElementById('help-details');

    dangerContainer = document.createElement('div');
    dangerContainer.id = 'danger-indicators';
    dangerContainer.style.position = 'absolute';
    dangerContainer.style.top = '0';
    dangerContainer.style.left = '0';
    dangerContainer.style.width = '100%';
    dangerContainer.style.height = '100%';
    dangerContainer.style.pointerEvents = 'none';
    dangerContainer.style.zIndex = '99';
    var canvas = document.getElementById('game-canvas');
    if (canvas && canvas.parentNode) {
      canvas.parentNode.appendChild(dangerContainer);
    } else {
      document.body.appendChild(dangerContainer);
    }

    if (Save) {
      try {
        var saved = Save.loadSettings();
        if (saved) {
          settings.sensitivity = saved.sensitivity || 1;
          settings.volume = saved.volume || 0.5;
        }
      } catch (e) { }
    }

    buildShopTabs();
    buildHouseTabs();
    setupEvents();

    showMenu();

    if (el.pauseMenu) {
      var sensSlider = el.pauseMenu.querySelector('.pause-sens');
      if (sensSlider) sensSlider.value = settings.sensitivity;
      var volSlider = el.pauseMenu.querySelector('.pause-vol');
      if (volSlider) volSlider.value = settings.volume;
    }
  }

  function update(dt) {
    if (isReloading) {
      reloadTimer -= dt;
      if (reloadTimer <= 0) {
        isReloading = false;
        lastHud.weapon = null;
      }
    }

    updateBodyClass();
    updateHUD();
    updateAICard(dt);
    updateDangerIndicators(dt);
    updateHeartBlink(dt);

    if (State.state === 'shop') {
      renderShop();
    }
    if (State.state === 'house') {
      renderHouse();
    }
    if (mountOpenId) {
      renderMount();
    }
  }

  UI.init = init;
  UI.update = update;
  UI.openShop = openShop;
  UI.closeOverlay = function () {
    show(el.shopOverlay, false);
    show(el.houseOverlay, false);
    closeMount();
    State.state = 'day';
    updateBodyClass();
    requestPointerLock();
  };
  UI.openHouse = openHouse;
  UI.togglePause = togglePause;
  UI.showToast = showToast;
  UI.showAI = showAI;
  UI.openMount = openMount;

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }

})();
