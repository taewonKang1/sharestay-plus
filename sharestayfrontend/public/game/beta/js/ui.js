/* 좀비 하우스 — UI (HUD, 상점, 집 관리, 메뉴, 일시정지, 게임오버/엔딩, 안내, 모바일 배치)
 * 공개 API: DD.UI.{init, update, openShop, openHouse, openMount, closeOverlay, togglePause,
 *               showToast, showBanner, showAI, coach, ownsMinimap}
 */
(function () {
  'use strict';

  var DD = window.DD = window.DD || {};
  var UI = {};
  DD.UI = UI;
  UI.ownsMinimap = true; // render.js 는 미니맵·안내 화살표를 그리지 않는다 (coord/contract.md)

  var State = DD.State;
  var Bus = DD.Bus;

  // ---------------------------------------------------------------- 도구
  function $(id) { return document.getElementById(id); }
  function D() { return DD.Data || {}; }
  function fmt(n) {
    if (n === Infinity) return '∞';
    if (typeof n !== 'number' || isNaN(n)) return '0';
    return Math.floor(n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  }
  function mk(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }
  function now() { return (window.performance && performance.now) ? performance.now() : Date.now(); }
  function lsGet(k) { try { var r = localStorage.getItem(k); return r ? JSON.parse(r) : null; } catch (e) { return null; } }
  function lsSet(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { } }
  function ssGet(k) { try { return sessionStorage.getItem(k); } catch (e) { return null; } }
  function ssSet(k, v) { try { if (v == null) sessionStorage.removeItem(k); else sessionStorage.setItem(k, v); } catch (e) { } }

  var FALLBACK = { g_: '🔫', a_: '🧃', m_: '📦', p_: '🔧', t_: '🛡️', tr: '🪤', d_: '🌼', x: '🏗️', r_: '🧱' };
  function fallbackEmoji(id) {
    id = id || '';
    if (id.indexOf('tr_') === 0) return FALLBACK.tr;
    var k = id.slice(0, 2);
    if (FALLBACK[k]) return FALLBACK[k];
    if (/^x\d/.test(id)) return FALLBACK.x;
    return '❔';
  }
  var CROP = {};
  function cropIcon(img, key) {
    if (CROP[key] || !img.naturalWidth) return;
    try {
      var w = img.naturalWidth, h = img.naturalHeight;
      var c = document.createElement('canvas'); c.width = w; c.height = h;
      var g = c.getContext('2d'); g.drawImage(img, 0, 0);
      var d = g.getImageData(0, 0, w, h).data;
      var x0 = w, y0 = h, x1 = -1, y1 = -1;
      for (var y = 0; y < h; y++) for (var x = 0; x < w; x++) {
        if (d[(y * w + x) * 4 + 3] > 160) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
      }
      if (x1 < 0) return;
      var bw = x1 - x0 + 1, bh = y1 - y0 + 1;
      if (bw > w * 0.8 && bh > h * 0.8) { CROP[key] = img.src; return; }
      var o = document.createElement('canvas'); o.width = bw; o.height = bh;
      o.getContext('2d').drawImage(c, x0, y0, bw, bh, 0, 0, bw, bh);
      CROP[key] = o.toDataURL();
      img.onload = null;
      img.src = CROP[key];
    } catch (e) { /* file:// 등에서 캔버스가 막히면 원본 유지 */ }
  }
  function iconBox(key, id) {
    var box = mk('div', 'ic');
    if (key) {
      var img = new Image();
      img.alt = '';
      img.onerror = function () { box.textContent = fallbackEmoji(id); };
      if (/^weapon_|^icon_a_/.test(key)) img.className = 'r3d';   // 3D 모델을 렌더한 그림: 부드럽게 줄임
      if (/^weapon_/.test(key)) {
        // 1인칭 무기 그림은 화면 오른쪽 아래에 작게 그려져 있어 그대로 넣으면 빈 칸처럼 보인다 → 그림 영역만 잘라 쓴다
        img.onload = function () { cropIcon(img, key); };
      }
      img.src = CROP[key] || ('assets/' + key + '.png');
      box.appendChild(img);
    } else {
      box.textContent = fallbackEmoji(id);
    }
    return box;
  }

  function isTouch() { return document.body.classList.contains('touch'); }
  function inGame() {
    var s = State.state;
    return s === 'day' || s === 'night' || s === 'shop' || s === 'house' || s === 'paused';
  }

  // 터치 버튼: touchend 에서 한 번 실행하고 기본 동작(뒤따르는 click)을 막는다. 마우스는 click.
  function tap(elm, fn) {
    if (!elm) return;
    var lastTouch = 0;
    elm.addEventListener('touchstart', function (e) { elm.classList.add('pressed'); e.stopPropagation(); }, { passive: true });
    elm.addEventListener('touchend', function (e) {
      elm.classList.remove('pressed');
      if (e.cancelable) e.preventDefault();
      e.stopPropagation();
      lastTouch = now();
      fn(e);
    }, { passive: false });
    elm.addEventListener('touchcancel', function () { elm.classList.remove('pressed'); });
    elm.addEventListener('click', function (e) {
      if (now() - lastTouch < 700) return; // 터치 뒤 따라오는 click 무시
      fn(e);
    });
  }

  function pointerLock(on) {
    if (isTouch()) return;
    var I = DD.Input;
    try {
      if (on) { if (I && I.requestPointerLock) I.requestPointerLock(); }
      else if (I && I.releasePointerLock) I.releasePointerLock();
      else if (document.exitPointerLock) document.exitPointerLock();
    } catch (e) { }
  }

  // ---------------------------------------------------------------- 터치 감지 / 세로 화면
  function detectTouch() {
    var coarse = false, fine = false;
    try {
      coarse = window.matchMedia('(pointer: coarse)').matches;
      fine = window.matchMedia('(any-pointer: fine)').matches;
    } catch (e) { }
    var tp = (navigator.maxTouchPoints || 0) > 0 || ('ontouchstart' in window);
    return coarse || (tp && !fine);
  }
  function setTouch(on) {
    document.body.classList.toggle('touch', !!on);
    updateRotate();
  }
  function updateRotate() {
    var ro = $('rotate-overlay');
    if (!ro) return;
    var portrait = window.innerHeight > window.innerWidth * 1.05;
    var show = isTouch() && portrait;
    ro.classList.toggle('show', show);
    // 세로로 돌리면 화면이 가려지므로 게임도 멈춤(예전엔 밤이 그대로 흘러 안 보이는 채로 좀비에게 맞았다). 다시 가로로 돌리면 일시정지 창에서 이어서.
    if (show && (State.state === 'day' || State.state === 'night') && !overlayOpen()) togglePause();
  }

  // ---------------------------------------------------------------- 토스트 (아래 가운데, 짧게, 같은 문구 하나)
  var toasts = []; // {text, el, timer}
  var MAX_TOASTS = 2;
  function normMs(d) {
    if (typeof d !== 'number' || !(d > 0)) return 2200;
    if (d < 50) d = d * 1000; // 초 단위로 보낸 경우
    return Math.max(1200, Math.min(3000, d));
  }
  // 미사일 카메라 중(body.a3cam)엔 알림을 미뤘다가 카메라가 끝나면 차례로(최대 4개, 착탄 결과 우선)
  var camQ = [];
  var WAVE_RE = /몰려온다|몰려와|웨이브/;
  function flushToasts() {
    // 배너(명중·공장·미션)를 먼저: 착탄 결과가 있으면 그것, 없으면 마지막 것 하나
    var bq = camBan; camBan = [];
    var pick = bq.filter(function (q) { return /명중|무너|붕괴|공장/.test(q[0]); }).pop() || bq[bq.length - 1];
    var delay0 = 0;
    if (pick) { showBanner(pick[0], pick[1], pick[2]); delay0 = 1200; }
    var q = camQ; camQ = [];
    var lastWave = null;   // 지난 웨이브 안내는 마지막 것 하나만
    q = q.filter(function (t) { if (WAVE_RE.test(t[0])) { lastWave = t; return false; } return true; });
    if (lastWave) q.push(lastWave);
    q.sort(function (a, b) { return (/명중|붕괴|잔해|발사/.test(b[0]) ? 1 : 0) - (/명중|붕괴|잔해|발사/.test(a[0]) ? 1 : 0); });
    q.slice(0, 4).forEach(function (t, i) { setTimeout(function () { showToast(t[0], t[1], t[2]); }, 250 + delay0 + i * 1500); });
  }
  function showToast(text, duration, kind) {
    if (!text) return;
    text = String(text);
    if (document.body.classList.contains('a3cam')) { if (!camQ.some(function (t) { return t[0] === text; })) camQ.push([text, duration, kind]); if (camQ.length > 12) camQ.shift(); return; }
    // 안내 카드가 같은 내용을 보여 주는 동안 '🚪 문 밖…' 류 토스트는 생략 (중복 방지)
    if (coachId && /^🚪|문 밖/.test(text)) return;
    if (overlayOpen()) { setFoot(text, kind === 'bad' || /부족|없어요|못|닫혀|열려요/.test(text) ? 'bad' : 'ok'); return; }
    var c = $('toast-container');
    if (!c) return;
    var ms = normMs(duration);
    for (var i = 0; i < toasts.length; i++) {
      if (toasts[i].text === text) {
        clearTimeout(toasts[i].timer);
        toasts[i].timer = setTimeout(removeToast.bind(null, toasts[i]), ms);
        return;
      }
    }
    var maxT = isTouch() ? 1 : MAX_TOASTS; // 작은 화면은 한 줄만(총·버튼 가림 방지)
    while (toasts.length >= maxT) removeToast(toasts[0]);
    var t = { text: text, el: mk('div', 'toast' + (kind === 'bad' ? ' bad' : ''), text) };
    c.appendChild(t.el);
    t.timer = setTimeout(removeToast.bind(null, t), ms);
    toasts.push(t);
  }
  function removeToast(t) {
    clearTimeout(t.timer);
    var i = toasts.indexOf(t);
    if (i !== -1) toasts.splice(i, 1);
    if (t.el && t.el.parentNode) t.el.parentNode.removeChild(t.el);
  }
  function clearToasts() { while (toasts.length) removeToast(toasts[0]); }

  // ---------------------------------------------------------------- 배너 (위 가운데, 큰 글씨)
  var bannerTimer = null;
  var camBan = [];
  function showBanner(text, type, ms) {
    var b = $('banner');
    if (!b || !text) return;
    if (document.body.classList.contains('a3cam')) { camBan = camBan.filter(function (q) { return q[0] !== text; }); camBan.push([String(text), type, ms]); if (camBan.length > 3) camBan.shift(); return; }
    b.textContent = text;
    b.className = 'on ' + (type || 'info');
    clearTimeout(bannerTimer);
    bannerTimer = setTimeout(function () { b.className = ''; }, Math.min(normMs(ms || 2500), 3000));
  }

  // ---------------------------------------------------------------- 처음 하는 사람 안내 (coach)
  var TUT_KEY = 'zhbeta_tut_v1';
  var tut = lsGet(TUT_KEY) || {};
  var coachId = null, coachTimer = null;
  function coach(id, title, sub, ms, opts) {
    opts = opts || {};
    if (!opts.always && tut[id]) return false;
    tut[id] = 1; lsSet(TUT_KEY, tut);
    var c = $('coach');
    if (!c) return false;
    $('coach-t').textContent = title || '';
    $('coach-s').textContent = sub || '';
    c.classList.add('on');
    coachId = id;
    clearTimeout(coachTimer);
    coachTimer = setTimeout(function () { hideCoach(id); }, ms || 9000);
    return true;
  }
  function hideCoach(id) {
    if (id && coachId !== id) return;
    var c = $('coach');
    if (c) c.classList.remove('on');
    coachId = null;
    clearTimeout(coachTimer);
  }
  UI.coach = coach;

  // 1일차에 지금 살 수 있는 추천 상품 (가장 싼 터렛 → 없으면 null)
  function recommendItem() {
    var T = D().turrets || {}, best = null;
    for (var k in T) {
      if (!T.hasOwnProperty(k)) continue;
      var t = T[k];
      if ((t.unlockDay || 1) > State.day) continue;
      if (t.price > State.coins) continue;
      if (!best || t.price < T[best].price) best = k;
    }
    if (best && DD.Economy && DD.Economy.emptyMountCount && DD.Economy.emptyMountCount() <= 0) best = null;
    return best ? { id: best, tab: 'turrets', name: T[best].name, price: T[best].price } : null;
  }

  function dayCoach() {
    var touch = isTouch();
    if (State.day === 1) {
      var rec = recommendItem();
      var how = touch ? '위의 🛒 상점' : '🛒 상점(B)';
      var sub = rec
        ? how + ' → 터렛 탭에서 「' + rec.name + '」(' + fmt(rec.price) + '코인)' + DD.josa(rec.name, '을/를').slice(rec.name.length) + ' 사면 집에 자동 설치돼요. 준비가 끝나면 「🌙 밤 시작」!'
        : how + '에서 터렛·무기를 사고, ' + (touch ? '🏠 집' : '🏠 집 관리(Tab)') + '에서 벽을 강화하세요. 준비가 끝나면 「🌙 밤 시작」!';
      if (touch) sub += ' 왼쪽 아래 원으로 이동, 오른쪽 화면을 끌어 둘러봐요.';
      coach('day1', '☀ 낮은 준비 시간 (' + Math.round(State.timeLeft || 90) + '초)', sub, 14000);
    }
  }
  function nightCoach(data) {
    if (State.day === 1) {
      coach('night1', '🌙 좀비가 몰려와요!',
        '벽 너머는 못 맞혀요. 문 밖으로 나가 노란 화살표를 따라가거나 창문·문으로 쏘세요. 금고(💰)가 0이 되면 끝!', 9000);
    } else if (data && data.isBoss) {
      coach('boss', '👹 보스 밤', '보스는 체력이 많아요. 터렛 근처에서 함께 싸우고 금고를 지키세요.', 6000);
    }
  }

  // ---------------------------------------------------------------- AI 관리인 카드
  var aiTimer = null, aiPending = null;
  function aiOpen() { var c = $('ai-card'); return !!(c && c.classList.contains('on')); }
  function flushAI() { if (aiPending && !aiOpen()) { var p = aiPending; aiPending = null; showAI(p); } }
  function showAI(card) {
    if (!card) return;
    // 한 번에 한 장: 2부 라디오·쪽지 카드가 떠 있으면 그게 닫힌 뒤에(새 카드가 옛 카드를 대신)
    if (State.state !== 'gameover' && DD.Act2UI && DD.Act2UI.cardOpen && DD.Act2UI.cardOpen()) { aiPending = card; return; }
    if (State.state === 'gameover') {
      var g = $('gameover-ai');
      if (g) g.textContent = [card.message, card.tip].filter(Boolean).join(' ');
      return;
    }
    if (State.state === 'ending' || State.state === 'menu') return; // 엔딩 화면 위에 카드가 겹치지 않게
    var c = $('ai-card');
    if (!c) return;
    $('ai-title').textContent = card.title || '관리인 무전';
    $('ai-msg').textContent = card.message || '';
    $('ai-tip').textContent = card.tip ? '💡 ' + card.tip : '';
    $('ai-tip').style.display = card.tip ? '' : 'none';
    var m = card.mission;
    $('ai-mission').textContent = (m && m.label && m.type !== 'none') ? '🎯 오늘 밤 미션: ' + m.label + (m.reward ? ' (+' + fmt(m.reward) + '코인)' : '') : '';
    var sEl = $('ai-stats');
    if (sEl) {
      var ns = card.kind === 'briefing' ? card.stats : null;
      sEl.innerHTML = '';
      if (ns) {
        var parts = [['처치', fmt(ns.kills || 0)], ['헤드샷', fmt(ns.headshots || 0)], ['터렛 처치', fmt(ns.turretKills || 0)], ['명중률', (ns.shots > 0 ? ns.accuracy + '%' : '-')]];
        for (var pi = 0; pi < parts.length; pi++) {
          var it = mk('span', pi === 1 ? 'hs' : null, parts[pi][0] + ' '); it.appendChild(mk('b', null, parts[pi][1])); sEl.appendChild(it);
        }
      }
      sEl.style.display = ns ? '' : 'none';
    }
    c.classList.add('on');
    document.body.classList.add('ai-on');
    clearTimeout(aiTimer);
    aiTimer = setTimeout(hideAI, 12000);
  }
  function hideAI() {
    var c = $('ai-card');
    if (c) c.classList.remove('on');
    document.body.classList.remove('ai-on');
    clearTimeout(aiTimer);
    if (DD.Act2UI && DD.Act2UI.flush) setTimeout(function () { DD.Act2UI.flush(); }, 250);
  }

  // ---------------------------------------------------------------- HUD
  var hudCache = {};
  function setText(id, txt) {
    if (hudCache[id] === txt) return;
    hudCache[id] = txt;
    var e = $(id);
    if (e) e.textContent = txt;
  }
  function setBar(barId, txtId, cur, max, label) {
    var pct = max > 0 ? Math.max(0, Math.min(1, cur / max)) : 0;
    var key = barId + '_w';
    var w = Math.round(pct * 1000) / 10 + '%';
    if (hudCache[key] !== w) {
      hudCache[key] = w;
      var b = $(barId);
      if (b) {
        b.style.width = w;
        b.parentNode.classList.toggle('low', pct <= 0.3 && max > 0);
      }
    }
    setText(txtId, (label ? label + ' ' : '') + fmt(Math.max(0, Math.ceil(cur))) + ' / ' + fmt(max));
  }
  function mmss(t) {
    t = Math.max(0, Math.ceil(t));
    var m = Math.floor(t / 60), s = t % 60;
    return m + ':' + (s < 10 ? '0' : '') + s;
  }

  var lastKillAt = -1e9, coinPopTimer = null;
  function bossTonight() {
    try { var dd = D().days(State.day); return !!(dd && dd.boss); } catch (e) { return false; }
  }

  function updateHUD() {
    var st = State.state;
    var hud = $('hud-container');
    var show = st === 'day' || st === 'night' || st === 'shop' || st === 'house';
    if (hud && hud.classList.contains('show') !== show) hud.classList.toggle('show', show);
    var mc = $('mobile-controls');
    if (mc) {
      var mshow = st === 'day' || st === 'night';
      if (mc.classList.contains('show') !== mshow) mc.classList.toggle('show', mshow);
    }
    if (!show) return;

    setBar('hp-bar', 'hp-txt', State.hp, State.maxHp, '체력');
    setBar('house-hp-bar', 'house-txt', State.houseHp, State.houseMaxHp, '집');
    setBar('heart-hp-bar', 'heart-txt', State.heartHp, State.heartMaxHp, '금고');

    var night = State.phase === 'night';
    var dayLbl = State.day > 15 ? '무한 ' + State.day + '일' : State.day + '일차';
    if (State.day > 15 && DD.Act2 && DD.Act2.dayLabel) dayLbl = DD.Act2.dayLabel(State.day) || dayLbl;   // 2부 진행 중: 「2부 16일차」
    if (State.day > 15 && DD.Act3 && DD.Act3.dayLabel) dayLbl = DD.Act3.dayLabel(State.day) || dayLbl;   // 3부 진행 중: 「3부 27일차」
    var sc = $('status-chip');
    if (sc && sc.classList.contains('night') !== night) sc.classList.toggle('night', night);
    var wv = '';
    if (night && State.wavesTotal > 0) wv = ' · 무리 ' + Math.max(0, State.wavesTotal - (State.wavesLeft || 0)) + '/' + State.wavesTotal;
    setText('phase-display', (night ? (bossTonight() ? '👹 ' : '🌙 ') + dayLbl + ' 밤' : '☀ ' + dayLbl + ' 낮') + wv);
    setText('time-display', mmss(State.timeLeft));
    // 쓰러짐 → 부활 카운트다운
    var rv = State.reviveT > 0 && night;
    if (rv) setText('revive-display', '💀 쓰러졌어요 · 부활까지 ' + Math.ceil(State.reviveT) + '초');
    var rvEl = $('revive-display');
    if (rvEl && rvEl.classList.contains('on') !== rv) rvEl.classList.toggle('on', rv);
    var tdEl = $('time-display');
    var warn = State.timeLeft <= 10;
    if (tdEl && tdEl.classList.contains('warn') !== warn) tdEl.classList.toggle('warn', warn);
    setText('coin-display', fmt(State.coins));

    // 콤보: 마지막 처치 후 2.5초 동안만
    var cb = $('combo-badge');
    var comboOn = State.combo >= 2 && (now() - lastKillAt) < 2500 && night;
    if (cb) {
      if (comboOn) setText('combo-badge', '🔥 ' + State.combo + ' 콤보');
      if (cb.classList.contains('on') !== comboOn) cb.classList.toggle('on', comboOn);
    }

    // 미션
    var m = State.mission;
    var md = $('mission-display');
    var mOn = !!(m && m.type && m.type !== 'none' && m.label);
    if (mOn) {
      var prog = missionProg && missionProg.type === m.type ? ' ' + missionProg.progress + '/' + missionProg.target : '';
      setText('mission-display', '🎯 ' + m.label + prog);
    }
    if (md && md.classList.contains('on') !== mOn) md.classList.toggle('on', mOn);

    // 무기
    var gd = (D().guns || {})[State.weapon] || {};
    setText('w-name', '🔫 ' + (gd.name || ''));
    var ammoTxt, empty = false;
    if (reloadUntil > now()) ammoTxt = '장전 중…';
    else if (State.weapon === 'g_pistol' || State.reserve === Infinity) ammoTxt = State.ammo + ' / ∞';
    else {
      ammoTxt = State.ammo + ' / ' + fmt(State.reserve || 0);
      empty = State.ammo <= 0 && !(State.reserve > 0);
    }
    // 옥상 기관총을 잡은 동안: 진지 기관총 이름·열(과열) 표시(탄은 무한)
    var RF = DD.Roof && DD.Roof.manning && DD.Roof.manning() ? DD.Roof : null;
    if (RF) {
      var rh = Math.round(RF.heat() * 100), lv = (RF.state() || {}).nest || 1;
      setText('w-name', '🔫 옥상 기관총 Lv' + lv);
      ammoTxt = RF.over() ? '🔥 과열 ' + rh + '%' : '∞ · 열 ' + rh + '%';
    }
    setText('w-ammo', ammoTxt);
    var wa = $('w-ammo');
    if (wa && wa.classList.contains('empty') !== empty) wa.classList.toggle('empty', empty);
    var guns = (State.inv && State.inv.guns) || [];
    var oneGun = guns.length <= 1;
    if (hudCache.oneGun !== oneGun) { hudCache.oneGun = oneGun; document.body.classList.toggle('one-gun', oneGun); }
    var keyRange = guns.length <= 9 ? '1-' + guns.length : (guns.length === 10 ? '1-9·0' : '1-9·0·-');
    setText('w-sub', empty ? '탄 없음 · 상점에서 구매' : (guns.length > 1 && !isTouch() ? (guns.indexOf(State.weapon) + 1) + '/' + guns.length + ' (' + keyRange + '·휠)' : ''));
    // 들고 있는 총 그림(3D 모델을 렌더한 아이콘)
    var wimg = $('w-img');
    if (wimg && hudCache.wImg !== State.weapon) {
      hudCache.wImg = State.weapon;
      var ik = gd.icon || ('weapon_' + State.weapon);
      wimg.onerror = function () { wimg.style.display = 'none'; };
      wimg.style.display = '';
      wimg.src = 'assets/' + ik + '.png';
    }

    // 밤 시작 버튼
    var nb = $('btn-night'), mnb = $('btn-mnight'), bs = $('btn-shop'), bh = $('btn-house');
    var isDay = st === 'day';
    if (hudCache.isDay !== isDay) {
      hudCache.isDay = isDay;
      if (nb) nb.style.display = isDay ? '' : 'none';
      if (mnb) mnb.style.display = isDay ? '' : 'none';
      if (bs) bs.style.display = isDay ? '' : 'none';
      if (bh) bh.style.display = isDay ? '' : 'none';
      var ch = $('crosshair');
      if (ch) ch.style.display = (st === 'day' || st === 'night') ? '' : 'none';
    }
    if (isDay) {
      var eb = ((D().economy || {}).earlyBonus || 0) * Math.floor(State.timeLeft);
      setText('night-bonus', eb > 0 ? '지금 시작 +' + fmt(eb) + '코인' : '');
    }
    var ch2 = $('crosshair');
    var chOn = st === 'day' || st === 'night';
    if (ch2 && hudCache.ch !== chOn) { hudCache.ch = chOn; ch2.style.display = chOn ? '' : 'none'; }

    // E 버튼: 설치대 근처면 강조
    var ub = $('btn-use');
    if (ub) {
      var near = !!nearMount();
      if (hudCache.near !== near) { hudCache.near = near; ub.classList.toggle('near', near); }
    }
    // 층 표시 + 계단 안내(PC: E 안내 글, 터치: 계단 버튼)
    var fl = State.floor | 0;
    if (hudCache.fl !== fl) {
      hudCache.fl = fl;
      var fc = $('floor-chip');
      if (fc) { fc.textContent = flLabel(fl); fc.classList.toggle('up', fl > 0); fc.classList.toggle('under', fl < 0); }
    }
    var sn = null;
    if ((st === 'day' || st === 'night') && DD.Player && DD.Player.stairNearby && !(State.hp <= 0)) { try { sn = DD.Player.stairNearby(); } catch (e) { sn = null; } }
    var skey = sn ? sn.fl + '>' + sn.to : '';
    if (hudCache.stair !== skey) {
      hudCache.stair = skey;
      var arrow = sn ? (sn.to > sn.fl ? '⬆' : '⬇') : '';
      var sh = $('stair-hint');
      if (sh) { sh.classList.toggle('on', !!sn); sh.innerHTML = sn ? '<b>E</b> 또는 계단으로 걸어가기 — ' + arrow + ' ' + flLabel(sn.to) : ''; }
      var sb = $('btn-stairs');
      if (sb) { sb.classList.toggle('show', !!sn); sb.innerHTML = sn ? arrow + '<br><small>' + flLabel(sn.to) + '</small>' : ''; }
    }
    // 저격총이면 모바일 조준경 버튼
    var scope = (st === 'day' || st === 'night') && DD.Weapons && DD.Weapons.isScopeGun && DD.Weapons.isScopeGun();
    var zkey = (scope ? 1 : 0) + ':' + ((State.zoom || 1) > 1 ? 1 : 0);
    if (hudCache.zoom !== zkey) {
      hudCache.zoom = zkey;
      var zb = $('btn-zoom');
      if (zb) { zb.classList.toggle('show', !!scope); zb.classList.toggle('on', (State.zoom || 1) > 1); }
      var zh = $('zoom-hint');
      if (zh) zh.classList.toggle('on', !!scope && (State.zoom || 1) <= 1);
    }
  }

  function stageMounts() {
    var st = DD.Maps && DD.Maps.stages && DD.Maps.stages[State.expansion || 0];
    return (st && st.mounts) || [];
  }
  // 층 이름(2부 지하층 = -1)
  function flLabel(f) { return f < -1 ? '지하2' : f < 0 ? '지하' : f >= 3 ? '옥상' : (f + 1) + '층'; }
  function nearMount() {
    var ms = DD.Map && DD.Map.getMounts ? DD.Map.getMounts() : stageMounts();
    for (var i = 0; i < ms.length; i++) {
      if ((ms[i].fl | 0) !== (State.floor | 0)) continue;
      var dx = ms[i].x + 0.5 - State.px, dy = ms[i].y + 0.5 - State.py;
      if (dx * dx + dy * dy <= 1.44) return ms[i];
    }
    return null;
  }

  // ---------------------------------------------------------------- 미니맵 (DOM 캔버스, 북쪽 위)
  var mmCtx = null, mmBase = null, mmBaseKey = '', mmTimer = 0;
  var MAPN = 32;
  function mapBaseKey() {
    var segs = State.segments || [], k = (State.expansion || 0) + ':' + (State.floor | 0) + ':' + (DD.Act2 && DD.Act2.mapVer ? DD.Act2.mapVer() : '') + ':' + (DD.Roof ? DD.Roof.uiKey() : '') + ':';
    for (var i = 0; i < segs.length; i++) k += segs[i].broken ? 'b' : (segs[i].hp < segs[i].maxHp * 0.5 ? 'h' : 'o');
    return k;
  }
  function buildMapBase() {
    if (!DD.Map || !DD.Map.cell) return null;
    var c = document.createElement('canvas');
    c.width = MAPN; c.height = MAPN;
    var x = c.getContext('2d');
    var segAt = {};
    var segs = State.segments || [];
    for (var i = 0; i < segs.length; i++) {
      var sg = segs[i];
      for (var j = 0; j < (sg.cells || []).length; j++) segAt[sg.cells[j][0] + ',' + sg.cells[j][1]] = sg;
    }
    var vfl = State.floor | 0;
    for (var cy = 0; cy < MAPN; cy++) {
      for (var cx = 0; cx < MAPN; cx++) {
        var ch = DD.Map.cell(cx, cy), col = null;
        if (vfl < 0) {
          // 2부 지하: 지하 격자(연구실·통로·새 구역), 땅 위는 그리지 않음
          col = vfl < -1 ? (DD.Act3 && DD.Act3.minimapColor ? DD.Act3.minimapColor(DD.Map.cell(cx, cy, vfl)) : null)
            : DD.Act2 && DD.Act2.minimapColor ? DD.Act2.minimapColor(DD.Map.cell(cx, cy, -1), cx, cy) : null;
          if (col) { x.fillStyle = col; x.fillRect(cx, cy, 1, 1); }
          continue;
        }
        if (vfl > 0) {
          // 위층: 집 밖은 마당을 어둡게, 집 안은 위층 칸
          var uc = DD.Map.cell(cx, cy, vfl);
          if (uc !== ' ') {
            col = (uc === 'W' || uc === 'R') ? '#e8d9b8' : uc === 'O' ? '#7cc6ff' : uc === 'H' ? '#ffd23f' : (uc === 'U' || uc === 'L' || uc === 'Y') ? '#ffffff' : uc === 'K' ? '#4aa3c8' : uc === 'B' ? '#c98a44' : '#6b4a2b';
            x.fillStyle = col; x.fillRect(cx, cy, 1, 1);
            continue;
          }
          if (ch === 'F' || ch === 'T') col = '#3d424a';
          else if (ch === 'S') col = '#3a1520';
          else if (ch === '.' || ch === ',') col = ch === '.' ? '#1d3a17' : '#182214';
          if (col) { x.fillStyle = col; x.fillRect(cx, cy, 1, 1); }
          continue;
        }
        var sgg = segAt[cx + ',' + cy];
        if (sgg) col = sgg.broken ? '#ff3b3b' : (sgg.hp < sgg.maxHp * 0.5 ? '#ffb02e' : (sgg.type === 'wall' ? '#e8d9b8' : '#c9a36b'));
        else if (ch === 'F' || ch === 'T') col = '#6d7480';
        else if (ch === 'i' || ch === 'P' || ch === 'I') col = '#6b4a2b';
        else if (ch === 'U') col = '#ffffff';
        else if (ch === 'W' || ch === 'N') col = '#e8d9b8';
        else if (ch === 'H') col = '#ffd23f';
        else if (ch === 'S') col = '#5a1f2a';
        else if (ch === '.' || ch === ',') col = ch === '.' ? '#2d5a22' : '#24331f';
        if (col) { x.fillStyle = col; x.fillRect(cx, cy, 1, 1); }
      }
    }
    return c;
  }
  function drawMinimap(dt) {
    var cv = $('minimap');
    if (!cv) return;
    mmTimer -= dt;
    if (mmTimer > 0) return;
    mmTimer = 0.1;
    if (!mmCtx) { mmCtx = cv.getContext('2d'); }
    var key = mapBaseKey();
    if (key !== mmBaseKey || !mmBase) { mmBase = buildMapBase(); mmBaseKey = key; }
    var W = cv.width;
    // 보기 범위: 집 지도 안이면 예전처럼 32칸, 지상 마을(js/world.js)에 나가 있으면 플레이어 중심 64칸
    var TW = DD.World && DD.World.ready ? DD.World : null;
    var vw = TW ? TW.minimapView(State.px, State.py, State.floor | 0) : { x0: 0, y0: 0, n: MAPN, town: false };
    // 옥상(정찰): 집 둘레를 두 배로 넓게(마을이 있으면 마을 거리까지)
    if ((State.floor | 0) === 3 && TW && TW.bounds) vw = { x0: -16, y0: -16, n: 64, town: true };
    var sc = W / vw.n, ox = vw.x0, oy = vw.y0;
    var x = mmCtx;
    x.clearRect(0, 0, W, W);
    x.imageSmoothingEnabled = false;
    if (vw.town) {
      var tb = TW.minimapBase(), bb = TW.bounds();
      if (tb) x.drawImage(tb, ox - bb.x0, oy - bb.y0, vw.n, vw.n, 0, 0, W, W);
    }
    if (mmBase) x.drawImage(mmBase, -ox * sc, -oy * sc, MAPN * sc, MAPN * sc);
    var ts = State.turrets || [];
    var vf = State.floor | 0;
    for (var i = 0; i < ts.length; i++) {
      x.fillStyle = (ts[i].fl | 0) === vf ? '#5aa9ff' : 'rgba(90,169,255,0.45)';
      x.fillRect((ts[i].x - ox) * sc - 3, (ts[i].y - oy) * sc - 3, 6, 6);
    }
    var zs = State.zombies || [];
    var MP = DD.Map;
    for (var j = 0; j < zs.length; j++) {
      var z = zs[j];
      if (z.state === 'dying') continue;
      var boss = z.boss || z.isBoss || /boss/.test(z.type || '');
      // 지금 층에서 보이는 좀비는 진하게, 다른 층(위·아래) 좀비는 흐린 테두리로
      var vis = !MP || !MP.zVisible || MP.zVisible(vf, z);
      if (vis) {
        x.fillStyle = boss ? '#ff00ff' : '#ff3030';
        x.beginPath(); x.arc((z.x - ox) * sc, (z.y - oy) * sc, boss ? 4.5 : 2.6, 0, Math.PI * 2); x.fill();
      } else {
        x.strokeStyle = boss ? 'rgba(255,0,255,0.8)' : 'rgba(255,90,90,0.8)'; x.lineWidth = 1.2;
        x.beginPath(); x.arc((z.x - ox) * sc, (z.y - oy) * sc, boss ? 4 : 2.4, 0, Math.PI * 2); x.stroke();
      }
    }
    // 좀비가 들어온·올라온 곳: 주황 고리(2초). 다른 층이면 점선
    var tn = now();
    for (var fa = 0; fa < floorAlerts.length; fa++) {
      var al = floorAlerts[fa], age = tn - al.t;
      if (age > 2000 || State.state !== 'night') continue;
      x.strokeStyle = 'rgba(255,150,40,' + (1 - age / 2000).toFixed(2) + ')'; x.lineWidth = 2;
      if (x.setLineDash) x.setLineDash(al.fl === vf ? [] : [3, 2]);
      x.beginPath(); x.arc((al.x - ox) * sc, (al.y - oy) * sc, 4 + (age / 2000) * 7, 0, Math.PI * 2); x.stroke();
      if (x.setLineDash) x.setLineDash([]);
    }
    if (State.state === 'night' && now() - heartHitAt < 1600) {
      var hpp = heartPos();
      x.strokeStyle = '#ff2a2a'; x.lineWidth = 2.5;
      x.beginPath(); x.arc((hpp.x - ox) * sc, (hpp.y - oy) * sc, 6 + (Math.sin(now() / 90) + 1) * 3, 0, Math.PI * 2); x.stroke();
    }
    var g = State.guideTarget;
    if (g) {
      x.strokeStyle = '#ffd23f'; x.lineWidth = 2;
      x.beginPath(); x.arc((g.x - ox) * sc, (g.y - oy) * sc, 5 + (Math.sin(now() / 150) + 1) * 1.5, 0, Math.PI * 2); x.stroke();
    }
    if (TW && TW.drawMinimapOver) { try { TW.drawMinimapOver(x, vw, W, now()); } catch (e) { } }
    x.save();
    x.translate((State.px - ox) * sc, (State.py - oy) * sc);
    x.rotate(State.dir || 0);
    x.fillStyle = '#ffffff'; x.strokeStyle = '#000'; x.lineWidth = 1.5;
    x.beginPath(); x.moveTo(7, 0); x.lineTo(-4.5, -4.5); x.lineTo(-2, 0); x.lineTo(-4.5, 4.5); x.closePath();
    x.fill(); x.stroke();
    x.restore();
  }

  // ---------------------------------------------------------------- 화면 가장자리 화살표 (노랑=안내, 빨강=공격)
  var threats = {}; // key -> {x,y,label,t}
  var edgeEls = [];
  var ARROW_SVG = {
    guide: '<svg viewBox="0 0 40 40"><path d="M20 2 L37 30 L26 26 L26 38 L14 38 L14 26 L3 30 Z" fill="#FFD23F" stroke="#3a2a00" stroke-width="2.5" stroke-linejoin="round"/></svg>',
    danger: '<svg viewBox="0 0 40 40"><path d="M20 3 L36 34 L20 26 L4 34 Z" fill="#ff3b3b" stroke="#fff" stroke-width="2.5" stroke-linejoin="round"/></svg>'
  };
  function edgeEl(i, kind) {
    var e = edgeEls[i];
    if (!e) {
      e = { root: mk('div', 'edge'), ar: mk('div', 'ar'), lb: mk('div', 'lb'), kind: '' };
      e.root.appendChild(e.ar); e.root.appendChild(e.lb);
      var layer = $('edge-layer');
      if (layer) layer.appendChild(e.root);
      edgeEls[i] = e;
    }
    if (e.kind !== kind) { e.kind = kind; e.root.className = 'edge ' + kind; e.ar.innerHTML = ARROW_SVG[kind]; }
    e.root.style.display = '';
    return e;
  }
  function relAngle(tx, ty) {
    var a = Math.atan2(ty - State.py, tx - State.px) - (State.dir || 0);
    while (a > Math.PI) a -= 2 * Math.PI;
    while (a < -Math.PI) a += 2 * Math.PI;
    return a;
  }
  function placeEdge(e, rel, label, centerOk) {
    var w = window.innerWidth, h = window.innerHeight;
    var cx = w / 2, cy = h / 2;
    var ax, ay, rot = rel; // rel 0 = 정면(화면 위쪽 방향)
    if (centerOk && Math.abs(rel) < 0.4) {
      ax = cx + Math.sin(rel) * w * 0.35; ay = h * (isTouch() ? 0.36 : 0.3);
    } else {
      // 위쪽은 안내 카드·상단 버튼 아래, 아래쪽은 무기 칩 위까지
      var t = isTouch();
      var rx = w / 2 - (t ? 150 : 110);
      var ryUp = cy - (t ? 120 : 150), ryDown = h - cy - (t ? 80 : 110);
      var c = Math.cos(rel);
      ax = cx + Math.sin(rel) * rx; ay = cy - c * (c > 0 ? ryUp : ryDown);
    }
    e.root.style.transform = 'translate(' + Math.round(ax) + 'px,' + Math.round(ay) + 'px)';
    e.ar.style.transform = 'rotate(' + (rot * 180 / Math.PI).toFixed(1) + 'deg)';
    e.lb.textContent = label;
    var lx = -Math.sin(rel) * 44, ly = Math.cos(rel) * 44;
    e.lb.style.left = Math.round(lx) + 'px'; e.lb.style.top = Math.round(ly) + 'px';
  }
  function segCenter(id) {
    var segs = State.segments || [];
    for (var i = 0; i < segs.length; i++) {
      if (segs[i].id !== id) continue;
      var cs = segs[i].cells || [], sx = 0, sy = 0;
      for (var j = 0; j < cs.length; j++) { sx += cs[j][0] + 0.5; sy += cs[j][1] + 0.5; }
      if (!cs.length) return null;
      return { x: sx / cs.length, y: sy / cs.length, type: segs[i].type, broken: segs[i].broken };
    }
    return null;
  }
  function heartPos() {
    var st = DD.Maps && DD.Maps.stages && DD.Maps.stages[State.expansion || 0];
    var h = (st && st.heart) || [16, 16];
    return { x: h[0] + 0.5, y: h[1] + 0.5 };
  }
  function updateEdges() {
    var st = State.state;
    var n = 0;
    if (st === 'day' || st === 'night') {
      var t = now();
      var g = State.guideTarget;
      if (g && (st === 'night' || g.world)) {   // g.world: 지상 마을에서 집으로 안내(낮 끝 무렵에도)
        var d = Math.sqrt((g.x - State.px) * (g.x - State.px) + (g.y - State.py) * (g.y - State.py));
        if (d > 0.8) {
          var e0 = edgeEl(n++, 'guide');
          var zNear = false;
          var zs = State.zombies || [];
          for (var i = 0; i < zs.length; i++) if (Math.abs(zs[i].x - g.x) < 1 && Math.abs(zs[i].y - g.y) < 1) zNear = true;
          placeEdge(e0, relAngle(g.x, g.y), (zNear ? '좀비 ' : '이쪽으로 ') + Math.round(d) + 'm', true);
        }
      }
      var list = [];
      for (var k in threats) {
        if (!threats.hasOwnProperty(k)) continue;
        var th = threats[k];
        if (t - th.t > 2200) { delete threats[k]; continue; }
        th.d = Math.sqrt((th.x - State.px) * (th.x - State.px) + (th.y - State.py) * (th.y - State.py));
        list.push(th);
      }
      list.sort(function (a, b) { return (b.prio - a.prio) || (a.d - b.d); });
      var used = [];
      for (var q = 0; q < list.length && used.length < 3; q++) {
        var ra = relAngle(list[q].x, list[q].y), clash = false;
        // 같은 쪽을 가리키는 화살표는 겹쳐 보이므로 우선순위 높은 것 하나만
        for (var u = 0; u < used.length; u++) { var da = Math.abs(ra - used[u]); if (da > Math.PI) da = 2 * Math.PI - da; if (da < 0.45) clash = true; }
        if (clash) continue;
        used.push(ra);
        var ed = edgeEl(n++, 'danger');
        placeEdge(ed, ra, list[q].label + ' ' + Math.round(list[q].d) + 'm', false);
      }
    }
    for (var r = n; r < edgeEls.length; r++) edgeEls[r].root.style.display = 'none';
  }
  var SEG_NAMES = { wall: '벽', door: '문', window: '창문' };
  function onSegHit(p) {
    if (!p || State.state !== 'night') return;
    var c = segCenter(p.id);
    if (!c) return;
    threats['s' + p.id] = { x: c.x, y: c.y, label: (SEG_NAMES[c.type] || '벽') + ' 공격', t: now(), prio: 1 };
  }
  var SIDE_POS = { n: [16, 1], s: [16, 31], e: [31, 16], w: [1, 16] };
  var SIDE_KO = { n: '북쪽', s: '남쪽', e: '동쪽', w: '서쪽' };
  function onWaveIncoming(p) {
    if (!p || !p.sides) return;
    var hold = ((p.inSec || 3) * 1000) + 800;
    for (var i = 0; i < p.sides.length; i++) {
      var sd = SIDE_POS[p.sides[i]];
      if (!sd) continue;
      threats['w' + p.sides[i]] = { x: sd[0] + 0.5, y: sd[1] + 0.5, label: (p.boss ? '👹 ' : '⚠ ') + (SIDE_KO[p.sides[i]] || '') + ' 무리', t: now() + hold - 2200, prio: 3 };
    }
  }
  // 좀비 침입 알림: 집 안(1층)에 들어옴 / 2층으로 올라옴 / 3층(금고 층)으로 올라옴 → 알림 + 미니맵 고리 + (같은 층이면) 화살표
  var floorAlerts = [];            // {x,y,fl,t} 미니맵 고리(실제 시간 2초)
  var floorToastAt = {};           // 종류별 마지막 알림 시각(너무 자주 뜨지 않게)
  var FLOOR_TOAST_GAP = { enter: 7000, f1: 5000, f2: 3500 };
  function zombiesOnFloor(fl) {
    var zs = State.zombies || [], n = 0;
    for (var i = 0; i < zs.length; i++) if (zs[i].state !== 'dying' && (zs[i].fl | 0) === fl) n++;
    return n;
  }
  function onZombieFloor(kind, p) {
    if (!p || State.state !== 'night') return;
    var MP = DD.Map;
    var hfl = MP && MP.getHeartFloor ? MP.getHeartFloor() : 2;
    var fl = kind === 'enter' ? 0 : (p.fl | 0);
    var ax = p.x, ay = p.y;
    if (fl === 3) {   // 옥상(js/roof.js 가 따로 알림): 미니맵 고리·화살표만
      floorAlerts.push({ x: ax, y: ay, fl: 3, t: now() });
      if ((State.floor | 0) === 3) threats.c3 = { x: ax, y: ay, label: '🧗 옥상 침입', t: now(), prio: 2 };
      return;
    }
    floorAlerts.push({ x: ax, y: ay, fl: fl, t: now() });
    if (floorAlerts.length > 8) floorAlerts.shift();
    var key = kind === 'enter' ? 'enter' : (fl >= hfl ? 'f2' : 'f1');
    var pfl = State.floor | 0;
    var label = kind === 'enter' ? '집 안 침입' : (fl + 1) + '층 침입';
    if (pfl === fl) threats['c' + fl] = { x: ax, y: ay, label: (fl >= hfl ? '🚨 ' : '⚠ ') + label, t: now(), prio: fl >= hfl ? 3 : 2 };
    var t = now();
    if (t - (floorToastAt[key] || -1e9) < FLOOR_TOAST_GAP[key]) return;
    floorToastAt[key] = t;
    var who = p.boss ? '보스가' : '좀비가';
    var text;
    if (kind === 'enter') text = '⚠️ ' + who + ' 1층 집 안으로 들어왔어요 — 계단을 지키세요!';
    else if (fl >= hfl) text = '🚨 ' + who + ' ' + (fl + 1) + '층 금고 층까지 올라왔어요! (' + zombiesOnFloor(fl) + '마리)';
    else text = '⚠️ ' + who + ' ' + (fl + 1) + '층으로 올라왔어요 (' + zombiesOnFloor(fl) + '마리)';
    showToast(text, fl >= hfl && kind !== 'enter' ? 2800 : 2200, fl >= hfl && kind !== 'enter' ? 'bad' : null);
  }
  var heartWarnAt = 0, heartHitAt = 0, vaultTimer = null;
  function heartAttacker(hp) {
    var zs = State.zombies || [], best = null, bd = 2.2;
    for (var i = 0; i < zs.length; i++) {
      var z = zs[i];
      if (z.state === 'dying') continue;
      var d = Math.sqrt((z.x - hp.x) * (z.x - hp.x) + (z.y - hp.y) * (z.y - hp.y));
      if (d < bd) { bd = d; best = z; }
    }
    return best;
  }
  function onHeartHit() {
    if (State.state !== 'night') return;
    var hp = heartPos();
    heartHitAt = now();
    var inside = DD.Map && DD.Map.isInside ? DD.Map.isInside(State.px, State.py, State.floor | 0) : false;
    var tgt = null, label = '💰 금고 공격!';
    var hfl = DD.Map && DD.Map.getHeartFloor ? DD.Map.getHeartFloor() : 0;
    var pfl = State.floor | 0;
    if (inside && pfl < hfl && DD.Map.getStairs) {
      // 금고는 위층: 이 층의 올라가는 계단을 가리킨다
      var sts = DD.Map.getStairs();
      for (var si = 0; si < sts.length; si++) if (sts[si].fl === pfl && sts[si].to === pfl + 1) tgt = { x: sts[si].x + 0.5, y: sts[si].y + 0.5 };
      if (tgt) label = '💰 ' + (hfl + 1) + '층 금고 공격! 계단으로';
    }
    if (!inside && DD.Player && DD.Player.findDoorOutside) {
      // 밖에 있으면 금고(벽 너머)가 아니라 들어갈 문을 가리킨다
      var od = null;
      try { od = DD.Player.findDoorOutside(State.px, State.py); } catch (e) { od = null; }
      if (od && od.doorX != null) { tgt = { x: od.doorX + 0.5, y: od.doorY + 0.5 }; label = '💰 금고 공격! 문으로'; }
    }
    if (!tgt) {
      var za = heartAttacker(hp);
      tgt = za ? { x: za.x, y: za.y } : hp;
      label = za ? '💰 금고 옆 좀비' : '💰 금고 공격!';
    }
    threats.heart = { x: tgt.x, y: tgt.y, label: label, t: now(), prio: 4 };
    document.body.classList.add('vault-alarm');
    clearTimeout(vaultTimer);
    vaultTimer = setTimeout(function () { document.body.classList.remove('vault-alarm'); }, 1400);
    if (now() - heartWarnAt > 8000) {
      heartWarnAt = now();
      var up = inside && pfl < hfl;
      if (!coach('heart1', '💰 ' + (hfl + 1) + '층 금고가 공격받고 있어요!', up ? '좀비가 계단으로 올라갔어요. 빨간 화살표를 따라 계단으로 올라가 금고 옆 좀비를 잡으세요.' : inside ? '금고 옆 좀비부터 잡으세요! (빨간 화살표)' : '좀비가 집 안 계단으로 3층 금고까지 올라갔어요. 문으로 들어가 계단을 오르세요.', 6000)) {
        showBanner(up ? '💰 금고가 공격받아요! 계단으로 올라가세요' : inside ? '💰 금고가 공격받아요! 금고 옆 좀비를 잡으세요' : '💰 금고가 공격받아요! 집 안으로!', 'danger', 2800);
      }
    }
  }

  // ---------------------------------------------------------------- 패널 공통
  var openPanel = null; // 'shop' | 'house' | 'mount'
  function overlayOpen() { return !!openPanel; }
  // 게임 위에 뜨는 창(3부 미사일 기지·표적 지도·엔딩, 마을 지도): 열 때 마우스 고정이 풀려도 일시정지로 보지 않음
  function floatOpen() { return !!document.querySelector('#a3-panel.on,#a3-target.on,#a3-ending.show,#world-map.on'); }
  function setFoot(text, kind) {
    var id = openPanel === 'shop' ? 'shop-foot' : openPanel === 'house' ? 'house-foot' : 'mount-foot';
    var f = $(id);
    if (!f) return;
    f.textContent = text;
    f.className = 'pfoot' + (kind ? ' ' + kind : '');
  }
  function showOverlay(id, on) {
    var e = $(id);
    if (e) e.classList.toggle('show', !!on);
  }
  function syncOverlayClass() {
    document.body.classList.toggle('overlay-open', overlayOpen());
  }

  // 클릭 위임: data-act 버튼
  function delegate(container, handler) {
    if (!container) return;
    var lastTouch = 0, startY = 0, moved = false;
    container.addEventListener('touchstart', function (e) {
      moved = false; startY = e.touches && e.touches[0] ? e.touches[0].clientY : 0;
    }, { passive: true });
    container.addEventListener('touchmove', function (e) {
      if (e.touches && e.touches[0] && Math.abs(e.touches[0].clientY - startY) > 8) moved = true;
    }, { passive: true });
    container.addEventListener('touchend', function (e) {
      var b = e.target && e.target.closest ? e.target.closest('[data-act]') : null;
      if (!b) return;
      if (e.cancelable) e.preventDefault();
      lastTouch = now();
      if (moved || b.disabled) return; // 스크롤 중엔 누르지 않음
      handler(b, b.getAttribute('data-act'), b.getAttribute('data-id'), b.getAttribute('data-arg'));
    }, { passive: false });
    container.addEventListener('click', function (e) {
      if (now() - lastTouch < 700) return;
      var b = e.target && e.target.closest ? e.target.closest('[data-act]') : null;
      if (!b || b.disabled) return;
      handler(b, b.getAttribute('data-act'), b.getAttribute('data-id'), b.getAttribute('data-arg'));
    });
  }
  function actBtn(label, cls, act, id, arg, disabled) {
    var b = mk('button', 'btn ' + (cls || 'green'), label);
    b.setAttribute('data-act', act);
    if (id != null) b.setAttribute('data-id', id);
    if (arg != null) b.setAttribute('data-arg', arg);
    if (disabled) b.disabled = true;
    return b;
  }
  function flashCard(container, id) {
    if (!container || !id) return;
    var c = container.querySelector('[data-card="' + id + '"]');
    if (c) { c.classList.remove('flash'); void c.offsetWidth; c.classList.add('flash'); }
  }
  var invVer = 0;

  // ---------------------------------------------------------------- 상점
  var SHOP_TABS = [
    { id: 'guns', label: '🔫 총' },
    { id: 'turrets', label: '🛡️ 터렛' },
    { id: 'ammo', label: '🧃 탄약' },
    { id: 'gear', label: '🔧 탄창·파츠' },
    { id: 'op', label: '⭐ 전설 파츠' },
    { id: 'house', label: '🏗️ 집·함정' },
    { id: 'decor', label: '🌼 꾸미기' }
  ];
  var shopTab = 'guns', shopKey = '', shopRec = null;
  function buildTabs(boxId, tabs, current, onPick) {
    var box = $(boxId);
    if (!box) return;
    box.innerHTML = '';
    for (var i = 0; i < tabs.length; i++) {
      var b = mk('button', 'tab' + (tabs[i].id === current ? ' on' : ''), tabs[i].label);
      b.setAttribute('data-act', 'tab');
      b.setAttribute('data-id', tabs[i].id);
      // 시험 스크립트용 고정 이름(예전 탭 이름·id)
      b.setAttribute('data-tab', tabs[i].id === 'gear' ? 'mods' : tabs[i].id);
      if (tabs[i].id === 'house' && boxId === 'shop-tabs') b.setAttribute('aria-label', '🏗️ 설치대·함정');
      box.appendChild(b);
    }
    delegate(box, function (b, act, id) { if (act === 'tab') onPick(id); });
  }
  function markTabs(boxId, current, dotIds) {
    var box = $(boxId);
    if (!box) return;
    var bs = box.querySelectorAll('.tab');
    for (var i = 0; i < bs.length; i++) {
      var id = bs[i].getAttribute('data-id');
      bs[i].classList.toggle('on', id === current);
      var dot = bs[i].querySelector('.dot');
      var want = dotIds && dotIds.indexOf(id) !== -1 && id !== current;
      if (want && !dot) bs[i].appendChild(mk('span', 'dot'));
      else if (!want && dot) bs[i].removeChild(dot);
    }
  }
  function pickShopTab(id) {
    shopTab = id; shopKey = '';
    markTabs('shop-tabs', shopTab, shopRec ? [shopRec.tab] : null);
    var b = $('shop-items'); if (b) b.scrollTop = 0;
    renderShop();
  }
  function renderShop() {
    var box = $('shop-items');
    if (!box) return;
    var key = shopTab + '|' + State.day + '|' + State.coins + '|' + invVer + '|' + State.expansion + '|' + (State.turrets || []).length + '|' + (shopRec ? shopRec.id : '') + '|' + opFilter;
    setText('shop-coins', fmt(State.coins));
    if (key === shopKey) return;
    shopKey = key;
    var items = [];
    try { items = (DD.Economy && DD.Economy.getShopItems(shopTab)) || []; } catch (e) { items = []; }
    var st = box.scrollTop;
    box.innerHTML = '';
    if (shopTab === 'op') items = opFilterBar(box, items);
    if (!items.length) { box.appendChild(mk('div', 'empty-msg', '아직 살 수 있는 상품이 없어요')); return; }
    // 살 수 있는 것 → 코인 부족 → 잠김 순
    var order = function (it) { return it.locked ? 2 : (it.owned && !it.consumable ? 3 : (it.canBuy ? 0 : 1)); };
    if (shopTab === 'op' && opFilter === 'all') {
      // 전체: 총별로 묶고(칩 순서) 그 안에서 해금 일차 순
      var gIdx = {}, gn = 0;
      for (var gi = 0; gi < items.length; gi++) if (items[gi].gun && !(items[gi].gun in gIdx)) gIdx[items[gi].gun] = gn++;
      var gOf = function (it) { return it.gun in gIdx ? gIdx[it.gun] : 999; };
      items = items.slice().sort(function (a, b) { return (gOf(a) - gOf(b)) || ((a.unlockDay || 1) - (b.unlockDay || 1)) || ((a.price || 0) - (b.price || 0)); });
    } else
    items = items.slice().sort(function (a, b) { return (order(a) - order(b)) || ((a.price || 0) - (b.price || 0)); });
    var grid = mk('div', 'grid');
    for (var i = 0; i < items.length; i++) grid.appendChild(shopCard(items[i]));
    box.appendChild(grid);
    box.scrollTop = st;
  }
  // 전설 파츠 탭(33장): 총마다 거르는 칩. 기본 = 가진 총 것만. 칩 줄은 옆으로 밀림(폰)
  var opFilter = 'mine';
  function opFilterBar(box, items) {
    var guns = (State.inv && State.inv.guns) || [], G = D().guns || {};
    var order = [], seen = {};
    for (var i = 0; i < items.length; i++) if (items[i].gun && !seen[items[i].gun]) { seen[items[i].gun] = 1; order.push(items[i].gun); }
    if (opFilter !== 'mine' && opFilter !== 'all' && !seen[opFilter]) opFilter = 'mine';
    var bar = mk('div', 'opchips');
    var chip = function (id, label, n) {
      var b = mk('button', 'opchip' + (opFilter === id ? ' on' : ''), label + (n != null ? ' ' + n : ''));
      b.setAttribute('data-opf', id);
      tap(b, function () { opFilter = id; shopKey = ''; box.scrollTop = 0; renderShop(); });
      bar.appendChild(b);
    };
    var cnt = function (f) { var n = 0; for (var k = 0; k < items.length; k++) if (f(items[k])) n++; return n; };
    chip('mine', '🔫 내 총', cnt(function (it) { return guns.indexOf(it.gun) !== -1; }));
    chip('all', '전체', items.length);
    for (var j = 0; j < order.length; j++) {
      var gd = G[order[j]] || {};
      chip(order[j], (gd.legend ? '⭐' : '') + (gd.name || order[j]).replace(/ .*$/, ''), null);
    }
    box.appendChild(bar);
    return items.filter(function (it) { return opFilter === 'all' ? true : opFilter === 'mine' ? guns.indexOf(it.gun) !== -1 : it.gun === opFilter; });
  }
  // 1,500,000 → '150만', 123,450,000 → '1억 2,345만', 124,000 → '12.4만'
  function fmtMan(n) {
    n = Math.round(n || 0);
    if (n < 10000) return fmt(n);
    var eok = Math.floor(n / 1e8), man = (n - eok * 1e8) / 1e4;
    var ms = man >= 100 || eok ? fmt(Math.round(man)) : String(Math.round(man * 10) / 10);
    return (eok ? fmt(eok) + '억' + (man >= 1 ? ' ' + ms + '만' : '') : ms + '만');
  }
  function shopCard(it) {
    var card = mk('div', 'card' + (it.locked ? ' locked' : '') + (it.op ? ' op' : '') + (it.ultra ? ' ultra' : '') + (shopRec && shopRec.id === it.id ? ' rec' : ''));
    card.setAttribute('data-card', it.id);
    if (it.badge) card.setAttribute('data-badge', it.badge);
    card.appendChild(iconBox(it.icon, it.id));
    var tx = mk('div', 'tx');
    tx.appendChild(mk('div', 'nm', it.name || '상품'));
    if (it.real) tx.appendChild(mk('div', 'rl', it.real));
    if (it.desc) tx.appendChild(mk('div', 'ds', it.desc));
    var lockTxt = '';
    if (it.locked) lockTxt = '🔒 ' + (it.reason || '아직 잠겨 있어요');
    else if (it.owned && !it.consumable) lockTxt = '';
    else if (!it.canBuy && it.reason) lockTxt = it.reason === '코인이 부족해요' ? '🪙 ' + fmt((it.price || 0) - State.coins) + '코인 더 필요' : it.reason;
    if (it.ultra) tx.appendChild(mk('div', 'pr ultra-pr', '💎 ' + fmtMan(it.price || 0) + ' 코인'));   // 전설 무기 파츠: 만/억 단위로 크게
    else if (it.price > 0 || !it.owned) tx.appendChild(mk('div', 'pr', '🪙 ' + fmt(it.price || 0) + '코인'));
    if (it.tab === 'turrets' && !it.locked) {
      var have = 0, tl = State.turrets || [];
      for (var q = 0; q < tl.length; q++) if (tl[q].tid === it.id || tl[q].type === it.id || tl[q].id === it.id) have++;
      var free = 0;
      try { free = DD.Economy && DD.Economy.emptyMountCount ? DD.Economy.emptyMountCount() : 0; } catch (e) { free = 0; }
      tx.appendChild(mk('div', 'ds', (have ? '✔ 설치됨 ' + have + '대 · ' : '') + '빈 설치대 ' + free + '곳'));
    }
    if (lockTxt) tx.appendChild(mk('div', 'why', lockTxt));
    card.appendChild(tx);
    var act = mk('div', 'act');
    if (it.owned && !it.consumable) act.appendChild(actBtn('✔ 보유', 'ghost', 'none', it.id, null, true));
    else if (it.locked) act.appendChild(actBtn('🔒 잠김', 'ghost', 'none', it.id, null, true));
    else if (it.tab === 'turrets' && it.full) {
      var fb = actBtn('설치대 가득', 'ghost dis', 'full', it.id, null, false);
      fb.setAttribute('aria-disabled', 'true');
      act.appendChild(fb);
    }
    else act.appendChild(actBtn(it.tab === 'turrets' ? '사서 설치' : '구매', it.canBuy ? 'green' : 'ghost', 'buy', it.id, null, !it.canBuy));
    if (it.tab === 'ammo' && !it.locked && it.price > 0) {
      var bulk = mk('div', 'bulk');
      var p10 = (it.price || 0) * 10;
      bulk.appendChild(actBtn('×10', p10 <= State.coins ? 'yellow' : 'ghost', 'bulk', it.id, '10', p10 > State.coins));
      bulk.appendChild(actBtn('최대', it.canBuy ? 'yellow' : 'ghost', 'bulk', it.id, 'max', !it.canBuy));
      act.appendChild(bulk);
    }
    card.appendChild(act);
    return card;
  }
  function doBuy(id, bulk) {
    if (!DD.Economy) return;
    var r;
    try { r = bulk && DD.Economy.buyAmmoBulk ? DD.Economy.buyAmmoBulk(id, bulk === 'max' ? 'max' : +bulk) : DD.Economy.buy(id); } catch (e) { r = { ok: false, reason: '구매하지 못했어요' }; }
    var d = (DD.Economy.dataOf && DD.Economy.dataOf(id)) || {};
    if (r && r.ok) {
      invVer++;
      setFoot('✅ ' + (r.msg || ((d.name || '상품') + ' 구매!')) + '  · 남은 코인 ' + fmt(State.coins), 'ok');
      shopKey = ''; renderShop();
      flashCard($('shop-items'), id);
      if (shopRec && shopRec.id === id) {
        shopRec = null; shopKey = ''; renderShop(); markTabs('shop-tabs', shopTab, null);
        if (State.day === 1) coach('bought1', '👍 좋아요! 준비 완료', (isTouch() ? '상점을 닫고 위의 「🌙 밤 시작」' : '상점을 닫고(B) 오른쪽 위 「🌙 밤 시작」') + '을 누르면 일찍 시작한 만큼 코인을 더 받아요.', 8000);
      }
      try { if (DD.Audio && DD.Audio.play) DD.Audio.play('buy'); } catch (e) { }
    } else {
      setFoot('⚠ ' + ((r && r.reason) || '구매하지 못했어요'), 'bad');
    }
  }
  function openShop() {
    if (State.state === 'house' && openPanel) { closeAllPanels(true); State.state = 'day'; }
    if (State.state !== 'day') {
      if (State.state === 'night') showToast('🌙 상점은 낮에만 열려요', 1800, 'bad');
      return;
    }
    closeAllPanels(true);
    State.state = 'shop';
    openPanel = 'shop';
    syncOverlayClass();
    shopRec = State.day === 1 ? recommendItem() : null;
    if (shopRec && !tut.shopRecShown) { tut.shopRecShown = 1; lsSet(TUT_KEY, tut); shopTab = shopRec.tab; }
    else if (shopRec && shopTab !== shopRec.tab) { /* 탭에 점 표시만 */ }
    markTabs('shop-tabs', shopTab, shopRec ? [shopRec.tab] : null);
    setFoot(shopRec ? '⭐ 추천: 「' + shopRec.name + '」 — 사면 집 설치대에 바로 설치돼요' : '상품을 누르면 바로 구매돼요 · 남은 코인 ' + fmt(State.coins), '');
    shopKey = '';
    showOverlay('shop-overlay', true);
    hideCoach('day1');
    pointerLock(false);
    renderShop();
  }

  // ---------------------------------------------------------------- 집 관리
  var HOUSE_TABS = [
    { id: 'wall', label: '🧱 수리' },
    { id: 'mounts', label: '🎯 터렛 배치' },
    { id: 'indoor', label: '🏠 실내 방어' },
    { id: 'roof', label: '🏙️ 옥상' },
    { id: 'reinforce', label: '🛡️ 벽 강화' },
    { id: 'expand', label: '🏠 증축' }
  ];
  var houseTab = 'wall', houseKey = '', labTabOn = false;
  // 2부: 🧪 지하 연구소 탭(js/act2_ui.js 가 그림) — 2부가 켜졌을 때만 탭이 생긴다
  function syncLabTab() {
    var want = !!(DD.Act2 && DD.Act2.active && DD.Act2.active());
    if (want === labTabOn) return;
    labTabOn = want;
    var tabs = HOUSE_TABS.slice(0);
    if (want) tabs.splice(1, 0, { id: 'lab', label: '🧪 지하 연구소' });
    else if (houseTab === 'lab') houseTab = 'wall';
    buildTabs('house-tabs', tabs, houseTab, pickHouseTab);
  }
  function pickHouseTab(id) {
    houseTab = id; houseKey = '';
    markTabs('house-tabs', houseTab, null);
    var b = $('house-content'); if (b) b.scrollTop = 0;
    renderHouse();
  }
  function segSig() {
    var segs = State.segments || [], s = '';
    for (var i = 0; i < segs.length; i++) s += Math.round(segs[i].hp) + ',';
    return s;
  }
  function renderHouse() {
    var box = $('house-content');
    if (!box) return;
    setText('house-coins', fmt(State.coins));
    var key = houseTab + '|' + State.coins + '|' + State.expansion + '|' + State.reinforce + '|' + Math.round(State.heartHp) + '|' + segSig() + '|' + JSON.stringify((State.turrets || []).map(function (t) { return t.mountId + t.tid + t.level; })) + '|' + State.day + '|' + JSON.stringify(State.indoor || null) + '|' + (DD.Act2 && DD.Act2.uiKey ? DD.Act2.uiKey() : '') + '|' + (DD.Roof ? DD.Roof.uiKey() : '');
    if (key === houseKey) return;
    houseKey = key;
    var st = box.scrollTop;
    box.innerHTML = '';
    var H = DD.House || {};
    var grid = mk('div', 'grid');
    if (houseTab === 'wall') {
      var segs = State.segments || [];
      var total = 0;
      var heartCost = 0;
      try { heartCost = H.getHeartRepairCost ? H.getHeartRepairCost() : 0; } catch (e) { }
      total += heartCost;
      var gateCost = 0, IDR = DD.Indoor;
      if (IDR) for (var gi = -1; gi < 2; gi++) gateCost += IDR.gateRepairCost(gi);
      total += gateCost;
      var dmg = [];
      for (var i = 0; i < segs.length; i++) {
        var c = 0;
        try { c = segs[i].hp < segs[i].maxHp ? H.getRepairCost(segs[i].id) : 0; } catch (e) { }
        if (c > 0) { total += c; dmg.push({ seg: segs[i], cost: c }); }
      }
      var top = mk('div', 'card');
      top.appendChild(iconBox('icon_repair', 'repair'));
      var tt = mk('div', 'tx');
      tt.appendChild(mk('div', 'nm', '전체 수리'));
      tt.appendChild(mk('div', 'ds', total > 0 ? '부서진 곳 ' + dmg.length + '곳' + (heartCost > 0 ? ' + 금고' : '') + ' · 돈이 모자라면 싼 곳부터 고쳐요' : '모든 벽과 금고가 멀쩡해요'));
      if (total > 0) tt.appendChild(mk('div', 'pr', '🪙 ' + fmt(total) + '코인'));
      top.appendChild(tt);
      var ta = mk('div', 'act');
      ta.appendChild(actBtn(total > 0 ? '전체 수리' : '이상 없음', total > 0 ? 'yellow' : 'ghost', 'repairAll', 'all', null, total <= 0 || State.coins < 5));
      top.appendChild(ta);
      grid.appendChild(top);

      // 금고
      var hc = mk('div', 'card'); hc.setAttribute('data-card', 'heart');
      hc.appendChild(iconBox('icon_heart', 'heart'));
      var htx = mk('div', 'tx');
      htx.appendChild(mk('div', 'nm', '💰 우리 집 금고'));
      htx.appendChild(mk('div', 'ds', fmt(Math.ceil(State.heartHp)) + ' / ' + fmt(State.heartMaxHp) + ' — 0이 되면 게임 오버'));
      var hb = mk('div', 'bar heart mini'); var hi = document.createElement('i');
      hi.style.width = (State.heartMaxHp > 0 ? Math.max(0, State.heartHp / State.heartMaxHp * 100) : 0) + '%';
      hb.appendChild(hi); htx.appendChild(hb);
      hc.appendChild(htx);
      var ha = mk('div', 'act');
      ha.appendChild(heartCost > 0 ? actBtn('수리 ' + fmt(heartCost), State.coins >= heartCost ? 'green' : 'ghost', 'repairHeart', 'heart', null, State.coins < heartCost)
        : actBtn('이상 없음', 'ghost', 'none', 'heart', null, true));
      hc.appendChild(ha);
      grid.appendChild(hc);

      for (var k = 0; k < segs.length; k++) grid.appendChild(segCard(segs[k], H));
    } else if (houseTab === 'mounts') {
      var ms = outdoorMounts();
      if (!ms.length) { box.appendChild(mk('div', 'empty-msg', '설치대가 없어요')); return; }
      var nIn = 0;
      for (var mi = 0; mi < ms.length; mi++) if (ms[mi].fl) nIn++;
      box.appendChild(mountMap(ms));
      box.appendChild(mk('div', 'sec', '설치대 ' + ms.length + '곳 — 바깥 ' + (ms.length - nIn) + ' · 2층 발코니 ' + nIn + ' (발코니 터렛은 마당과 계단으로 올라온 2층 좀비를 함께 쏴요)'));
      for (var m = 0; m < ms.length; m++) grid.appendChild(mountCard(ms[m], false, m + 1));
      box.appendChild(mk('div', 'sec', '집 안 설치대·계단 철문·금고 방어 장치는 🏠 실내 방어 탭에 있어요'));
    } else if (houseTab === 'roof' && DD.Roof) {
      DD.Roof.renderTab(box, grid, { mk: mk, actBtn: actBtn, fmt: fmt });
    } else if (houseTab === 'indoor') {
      renderIndoor(box, grid);
    } else if (houseTab === 'lab' && DD.Act2UI && DD.Act2UI.renderLab) {
      DD.Act2UI.renderLab(box, grid, { mk: mk, actBtn: actBtn, iconBox: iconBox, fmt: fmt, mountCard: mountCard, gateCard: gateCard });
    } else if (houseTab === 'reinforce') {
      var R = D().reinforce || {};
      var ord = ['r_wood', 'r_brick', 'r_steel', 'r_titanium'];
      var cur = ord.indexOf(State.reinforce);
      for (var r = 0; r < ord.length; r++) {
        var rf = R[ord[r]]; if (!rf) continue;
        var card = mk('div', 'card' + (r > cur + 1 ? ' locked' : '')); card.setAttribute('data-card', ord[r]);
        card.appendChild(iconBox(rf.icon || 'icon_wall', ord[r]));
        var tx = mk('div', 'tx');
        tx.appendChild(mk('div', 'nm', rf.name + (r === cur ? ' (지금)' : '')));
        tx.appendChild(mk('div', 'ds', '내구도: 벽 ' + fmt(rf.wallHp) + ' · 문 ' + fmt(rf.doorHp) + ' · 창 ' + fmt(rf.windowHp)));
        if (r > cur) tx.appendChild(mk('div', 'pr', '🪙 ' + fmt(rf.price) + '코인'));
        var unl = rf.unlockDay || 1;
        if (r > cur + 1) tx.appendChild(mk('div', 'why', '🔒 이전 단계 먼저'));
        else if (r === cur + 1 && unl > State.day) tx.appendChild(mk('div', 'why', '🔒 ' + unl + '일차에 열려요'));
        else if (r === cur + 1 && State.coins < rf.price) tx.appendChild(mk('div', 'why', '🪙 ' + fmt(rf.price - State.coins) + '코인 더 필요'));
        card.appendChild(tx);
        var a = mk('div', 'act');
        if (r <= cur) a.appendChild(actBtn('✔ 완료', 'ghost', 'none', ord[r], null, true));
        else {
          var can = r === cur + 1 && unl <= State.day && State.coins >= rf.price;
          a.appendChild(actBtn('강화', can ? 'green' : 'ghost', 'buyHouse', ord[r], null, !can));
        }
        card.appendChild(a);
        grid.appendChild(card);
      }
      box.appendChild(mk('div', 'sec', '강화하면 모든 벽·문·창문이 새 내구도로 가득 차요.'));
    } else if (houseTab === 'expand') {
      var X = D().expansions || {};
      for (var s = 1; s <= 4; s++) {
        var ex = X['x' + s]; if (!ex) continue;
        var owned = State.expansion >= s, next = State.expansion === s - 1;
        var unlockD = ex.unlockDay || unlockDayOf('x' + s);
        var ecard = mk('div', 'card' + (!owned && !next ? ' locked' : '')); ecard.setAttribute('data-card', 'x' + s);
        ecard.appendChild(iconBox(ex.icon || 'icon_expand', 'x' + s));
        var etx = mk('div', 'tx');
        etx.appendChild(mk('div', 'nm', ex.name + (owned ? ' ✔' : '')));
        etx.appendChild(mk('div', 'ds', (ex.desc ? ex.desc.replace(/\.?\s*\d[\d,]*코인\.?$/, '') + ' · ' : '') + '설치대 ' + ex.slots + '칸 · 금고 ' + fmt(ex.heartHp)));
        if (!owned) etx.appendChild(mk('div', 'pr', '🪙 ' + fmt(ex.price) + '코인'));
        if (!owned && !next) etx.appendChild(mk('div', 'why', '🔒 이전 단계 먼저'));
        else if (next && unlockD > State.day) etx.appendChild(mk('div', 'why', '🔒 ' + unlockD + '일차에 열려요'));
        else if (next && State.coins < ex.price) etx.appendChild(mk('div', 'why', '🪙 ' + fmt(ex.price - State.coins) + '코인 더 필요'));
        ecard.appendChild(etx);
        var ea = mk('div', 'act');
        if (owned) ea.appendChild(actBtn('✔ 완료', 'ghost', 'none', 'x' + s, null, true));
        else {
          var ecan = next && unlockD <= State.day && State.coins >= ex.price;
          ea.appendChild(actBtn('증축', ecan ? 'yellow' : 'ghost', 'buyHouse', 'x' + s, null, !ecan));
        }
        ecard.appendChild(ea);
        grid.appendChild(ecard);
      }
    }
    box.appendChild(grid);
    box.scrollTop = st;
  }
  // 바깥·발코니 설치대(실내 설치대 m_inner 는 실내 방어 탭)
  function outdoorMounts() {
    var ms = stageMounts(), out = [];
    for (var i = 0; i < ms.length; i++) if (!(DD.Indoor && DD.Indoor.isInnerMount(ms[i]))) out.push(ms[i]);
    return out;
  }
  // 실내 방어 탭: 층별(1·2·3층) 실내 설치대 + 계단 철문 + 금고 방어 장치
  function renderIndoor(box, grid) {
    var I = DD.Indoor;
    if (!I) { box.appendChild(mk('div', 'empty-msg', '실내 방어를 쓸 수 없어요')); return; }
    var night = State.phase === 'night';
    box.appendChild(mk('div', 'sec', '좀비는 벽을 뚫고 들어와 계단으로 1층→2층→3층 금고까지 올라와요. 바깥 터렛은 집 안을 못 쏴요.'));
    var ID = (D().indoor || {}), IM = ID.mounts || {};
    var ims = I.innerMounts();
    for (var fl = 0; fl < 3; fl++) {
      // 이 층: 실내 설치대(자유 배치 — 📍 옮기기 · 더 놓은 곳은 치우기 · ➕ 더 놓기, 층마다 n/최대)
      var fi = I.floorInfo ? I.floorInfo(fl) : null;
      if (fi) grid.appendChild(mk('div', 'sec', '🏠 ' + (fl + 1) + '층 설치대 ' + fi.n + '/' + fi.max + ' — 집 안 바닥 아무 칸(계단·문·창 앞·금고 옆·길 막는 칸 빼고)'));
      for (var i = 0; i < ims.length; i++) {
        if (ims[i].fl !== fl) continue;
        var im = ims[i], d = IM[im.id] || {};
        if (!im.unlocked) { grid.appendChild(lockedInnerCard(im.mount)); continue; }
        var mc = mountCard(im.mount, false, 0);
        if (DD.Place) {
          var row = mk('div', 'a2mrow');
          row.appendChild(actBtn('📍 옮기기', 'ghost', 'pick', 'in', im.id, night));
          if (/^ix\d+$/.test(im.id)) row.appendChild(actBtn('치우기', 'ghost', 'pick', 'in', 'del:' + im.id, night));
          var mact = mc.querySelector('.act'); (mact || mc).appendChild(row);
        }
        grid.appendChild(mc);
      }
      if (fi && DD.Place && fi.baseOk && fi.n < fi.max) {
        var ac = mk('div', 'card'); ac.setAttribute('data-card', 'in_add' + fl);
        ac.appendChild(iconBox('icon_mount', 't_'));
        var atx = mk('div', 'tx');
        atx.appendChild(mk('div', 'nm', '➕ ' + (fl + 1) + '층 설치대 더 놓기 (' + fi.n + '/' + fi.max + ')'));
        atx.appendChild(mk('div', 'ds', (fl + 1) + '층에서 바라보는 칸에 초록 상자가 뜨면 「설치」 · 놓을수록 값이 올라요'));
        atx.appendChild(mk('div', 'pr', '🪙 ' + fmt(fi.price) + '코인'));
        if (fi.why) atx.appendChild(mk('div', 'why', fi.why));
        ac.appendChild(atx);
        var aa = mk('div', 'act');
        aa.appendChild(actBtn('자리 고르기', fi.canAdd ? 'yellow' : 'ghost', 'pick', 'in', 'new:' + fl, !fi.canAdd));
        ac.appendChild(aa);
        grid.appendChild(ac);
      }
      // 이 층에서 올라가는 계단의 철문
      if (fl < 2 && I.gateStair(fl)) grid.appendChild(gateCard(fl));
    }
    grid.appendChild(vaultCard());
    void night;
  }
  function lockedInnerCard(mount) {
    var I = DD.Indoor, d = ((D().indoor || {}).mounts || {})[mount.id] || {};
    var unl = d.unlockDay || 1, can = unl <= State.day && State.coins >= d.price && State.phase !== 'night';
    var card = mk('div', 'card' + (unl > State.day ? ' locked' : '')); card.setAttribute('data-card', mount.id);
    card.appendChild(iconBox('icon_mount', 't_'));
    var tx = mk('div', 'tx');
    tx.appendChild(mk('div', 'nm', '🔒 ' + (d.name || '실내 설치대')));
    tx.appendChild(mk('div', 'ds', (d.desc || '') + ' · 공사하면 터렛을 놓을 수 있어요(회전 +50%)'));
    tx.appendChild(mk('div', 'pr', '🪙 ' + fmt(d.price) + '코인'));
    if (unl > State.day) tx.appendChild(mk('div', 'why', '🔒 ' + unl + '일차에 열려요'));
    else if (State.coins < d.price) tx.appendChild(mk('div', 'why', '🪙 ' + fmt(d.price - State.coins) + '코인 더 필요'));
    card.appendChild(tx);
    var a = mk('div', 'act');
    a.appendChild(actBtn('공사', can ? 'yellow' : 'ghost', 'indoorBuy', 'in_' + mount.id, null, !can));
    card.appendChild(a);
    void I;
    return card;
  }
  function gateCard(g) {
    var I = DD.Indoor, gd = (D().indoor || {}).gate || {}, o = I.gate(g), max = I.gateMax(g);
    var card = mk('div', 'card'); card.setAttribute('data-card', 'in_gate' + g);
    card.appendChild(iconBox('tex_door', 'r_'));
    var tx = mk('div', 'tx');
    tx.appendChild(mk('div', 'nm', I.gateName(g) + (o ? (o.hp <= 0 ? ' 💥 부서짐' : '') : '')));
    var a = mk('div', 'act'), night = State.phase === 'night';
    if (!o) {
      var unl = gd.unlockDay || 1, can = unl <= State.day && State.coins >= gd.price && !night;
      tx.appendChild(mk('div', 'ds', '계단 입구를 막아요 · 체력 ' + fmt(max) + '(벽 강화를 따라감) · 부술 때까지 못 올라와요'));
      tx.appendChild(mk('div', 'pr', '🪙 ' + fmt(gd.price) + '코인'));
      if (unl > State.day) tx.appendChild(mk('div', 'why', '🔒 ' + unl + '일차에 열려요'));
      a.appendChild(actBtn('설치', can ? 'yellow' : 'ghost', 'indoorBuy', 'in_gate' + g, null, !can));
    } else {
      tx.appendChild(mk('div', 'ds', fmt(Math.ceil(o.hp)) + ' / ' + fmt(max)));
      var b = mk('div', 'bar house mini'), bi = document.createElement('i');
      bi.style.width = (max > 0 ? Math.max(0, o.hp / max * 100) : 0) + '%';
      b.appendChild(bi); tx.appendChild(b);
      var c = I.gateRepairCost(g);
      if (c > 0) a.appendChild(actBtn('수리 ' + fmt(c), State.coins >= c && !night ? 'green' : 'ghost', 'gateRepair', String(g), null, State.coins < c || night));
      else a.appendChild(actBtn('멀쩡함', 'ghost', 'none', 'in_gate' + g, null, true));
    }
    card.appendChild(tx); card.appendChild(a);
    return card;
  }
  function vaultCard() {
    var I = DD.Indoor, vd = (D().indoor || {}).vault || {}, lv = I.state().vault, nx = I.vaultNext();
    var L = vd.levels || [], cur = lv ? L[lv - 1] : null;
    var card = mk('div', 'card'); card.setAttribute('data-card', 'in_vault');
    card.appendChild(iconBox('icon_heart', 'heart'));
    var tx = mk('div', 'tx');
    tx.appendChild(mk('div', 'nm', '⚡ 금고 방어 장치' + (lv ? ' Lv.' + lv : '')));
    tx.appendChild(mk('div', 'ds', cur ? '지금: 금고 옆 ' + cur.r + '칸 좀비에게 ' + cur.dmg + ' 피해 · ' + cur.every + '초마다' + (cur.stun ? ' · ' + cur.stun + '초 정지' : '') : '3층 금고에 붙은 좀비를 감전시켜요'));
    var a = mk('div', 'act'), night = State.phase === 'night';
    if (nx) {
      var unl = vd.unlockDay || 1, can = unl <= State.day && State.coins >= nx.price && !night;
      tx.appendChild(mk('div', 'pr', 'Lv.' + (lv + 1) + ': ' + nx.dmg + ' 피해 · ' + nx.every + '초 · 🪙 ' + fmt(nx.price)));
      if (unl > State.day) tx.appendChild(mk('div', 'why', '🔒 ' + unl + '일차에 열려요'));
      a.appendChild(actBtn(lv ? '업그레이드' : '설치', can ? 'yellow' : 'ghost', 'indoorBuy', 'in_vault', null, !can));
    } else a.appendChild(actBtn('최대 단계', 'ghost', 'none', 'in_vault', null, true));
    card.appendChild(tx); card.appendChild(a);
    return card;
  }
  function unlockDayOf(id) {
    var U = D().unlocks || {};
    for (var d in U) if (U.hasOwnProperty(d) && U[d].indexOf(id) !== -1) return parseInt(d, 10);
    return 1;
  }
  function segName(seg) {
    var c = segCenter(seg.id), hp = heartPos();
    var dir = '';
    if (c) {
      var dx = c.x - hp.x, dy = c.y - hp.y, ax = Math.abs(dx), ay = Math.abs(dy);
      var ns = dy > 0 ? '남' : '북', ew = dx > 0 ? '동' : '서';
      // 모서리를 감싸는 벽은 '남동쪽'처럼 8방향으로 (같은 이름 두 개 방지)
      if (Math.min(ax, ay) > 0.6 * Math.max(ax, ay)) dir = ns + ew + '쪽 ';
      else dir = (ax > ay ? ew : ns) + '쪽 ';
    }
    return dir + (SEG_NAMES[seg.type] || '벽');
  }
  function segCard(seg, H) {
    var card = mk('div', 'card'); card.setAttribute('data-card', seg.id);
    card.appendChild(iconBox(seg.type === 'door' ? 'tex_door' : seg.type === 'window' ? 'tex_window' : 'icon_wall', 'r_'));
    var tx = mk('div', 'tx');
    tx.appendChild(mk('div', 'nm', segName(seg) + (seg.broken ? ' 💥 뚫림' : '')));
    tx.appendChild(mk('div', 'ds', fmt(Math.ceil(seg.hp)) + ' / ' + fmt(seg.maxHp) + (seg.barricade > 0 ? ' · 바리케이드 ' + fmt(seg.barricade) : '')));
    var b = mk('div', 'bar house mini'); var i = document.createElement('i');
    i.style.width = (seg.maxHp > 0 ? Math.max(0, seg.hp / seg.maxHp * 100) : 0) + '%';
    b.appendChild(i); tx.appendChild(b);
    card.appendChild(tx);
    var a = mk('div', 'act');
    var cost = 0;
    try { cost = seg.hp < seg.maxHp ? H.getRepairCost(seg.id) : 0; } catch (e) { }
    if (cost > 0) a.appendChild(actBtn('수리 ' + fmt(cost), State.coins >= cost ? 'green' : 'ghost', 'repair', seg.id, null, State.coins < cost));
    else a.appendChild(actBtn('멀쩡함', 'ghost', 'none', seg.id, null, true));
    if ((seg.type === 'door' || seg.type === 'window') && !(seg.barricade > 0)) {
      var bp = barricadePrice();
      a.appendChild(actBtn('바리케이드 ' + fmt(bp), State.coins >= bp ? 'yellow' : 'ghost', 'barricade', seg.id, null, State.coins < bp));
    }
    card.appendChild(a);
    return card;
  }
  function barricadePrice() {
    var r = (D().reinforce || {})[State.reinforce];
    return (r && r.price) ? Math.round(r.price / 4) : 50; // house.js addBarricade 와 같은 계산
  }
  // 터렛 배치 지도: 1층 마당(바깥 설치대 ●)과 2층 발코니(◆). 번호는 아래 카드 번호와 같다
  function mountMap(ms) {
    var wrap = mk('div', 'mmap');
    wrap.style.cssText = 'display:flex;gap:10px;justify-content:center;flex-wrap:wrap;margin:2px 0 8px;';
    var st = DD.Maps && DD.Maps.stages && DD.Maps.stages[State.expansion || 0];
    if (!st || !DD.Map || !DD.Map.cell) return wrap;
    var fp = st.footprint || [10, 10, 21, 21];
    var pad = 3, x0 = fp[0] - pad, y0 = fp[1] - pad, w = fp[2] - fp[0] + 1 + pad * 2, h = fp[3] - fp[1] + 1 + pad * 2;
    var turretOn = {};
    var ts = State.turrets || [];
    for (var t = 0; t < ts.length; t++) turretOn[ts[t].mountId] = ts[t];
    var CS = 13;
    [0, 1].forEach(function (fl) {
      var box = mk('div', '');
      box.style.cssText = 'text-align:center;font-weight:900;font-size:12px;color:var(--dim);';
      var cv = document.createElement('canvas');
      cv.width = w * CS; cv.height = h * CS;
      cv.className = 'mount-map';
      cv.setAttribute('data-floor', String(fl));
      cv.style.cssText = 'width:' + (w * CS) + 'px;max-width:44vw;height:auto;border-radius:10px;border:2px solid rgba(0,0,0,.6);background:#1b2a16;display:block;';
      var g = cv.getContext('2d');
      for (var yy = 0; yy < h; yy++) {
        for (var xx = 0; xx < w; xx++) {
          var cx = x0 + xx, cy = y0 + yy, col = null;
          var ch = fl ? DD.Map.cell(cx, cy, fl) : DD.Map.cell(cx, cy);
          if (fl && ch === ' ') { var gc = DD.Map.cell(cx, cy); col = gc === 'F' ? '#3d424a' : gc === ',' ? '#182214' : '#1d3a17'; }
          else if (ch === 'W' || ch === 'D') col = ch === 'D' ? '#c9a36b' : '#e8d9b8';
          else if (ch === 'N' || ch === 'O') col = '#7cc6ff';
          else if (ch === 'i' || ch === 'P' || ch === 'I') col = '#6b4a2b';
          else if (ch === 'U' || ch === 'L') col = '#ffffff';
          else if (ch === 'H') col = '#ffd23f';
          else if (ch === 'B') col = '#b07a3e';
          else if (ch === 'G') col = '#8a6038';
          else if (ch === 'F') col = '#6d7480';
          else if (ch === '.') col = '#2d5a22';
          else if (ch === ',') col = '#24331f';
          if (col) { g.fillStyle = col; g.fillRect(xx * CS, yy * CS, CS, CS); }
        }
      }
      g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = 'bold 10px sans-serif';
      for (var i = 0; i < ms.length; i++) {
        var m = ms[i];
        if ((m.fl | 0) !== fl) continue;
        var px = (m.x - x0 + 0.5) * CS, py = (m.y - y0 + 0.5) * CS, on = !!turretOn[m.id];
        g.fillStyle = on ? '#7cff4f' : (fl ? '#2f8fe0' : '#e0304a');
        g.strokeStyle = '#000'; g.lineWidth = 2;
        g.beginPath();
        if (fl) { g.moveTo(px, py - 8); g.lineTo(px + 8, py); g.lineTo(px, py + 8); g.lineTo(px - 8, py); g.closePath(); }
        else g.arc(px, py, 7, 0, Math.PI * 2);
        g.fill(); g.stroke();
        g.fillStyle = on ? '#103000' : '#fff';
        g.fillText(String(i + 1), px, py + 0.5);
      }
      box.appendChild(cv);
      box.appendChild(mk('div', '', fl ? '2층 (◆ 발코니 설치대)' : '1층 마당 (● 바깥 설치대)'));
      wrap.appendChild(box);
    });
    return wrap;
  }
  function mountCard(mount, compact, num) {
    if (DD.Indoor && DD.Indoor.isInnerMount(mount) && !DD.Indoor.isUnlocked(mount.id)) return lockedInnerCard(mount);
    var md = (D().mounts || {})[mount.type] || {};
    var card = mk('div', 'card'); card.setAttribute('data-card', mount.id);
    var here = null, ts = State.turrets || [];
    for (var i = 0; i < ts.length; i++) if (ts[i].mountId === mount.id) here = ts[i];
    var td = here ? ((D().turrets || {})[here.tid] || {}) : null;
    card.appendChild(iconBox(here ? (td.icon || 'turret_' + here.tid) : 'icon_mount', here ? here.tid : 't_'));
    var tx = mk('div', 'tx');
    var mdir = '';
    try { mdir = DD.Economy && DD.Economy.mountDir ? DD.Economy.mountDir(mount) : ''; } catch (e) { mdir = ''; }
    var mname = md.name || '설치대';
    try { if (DD.Economy && DD.Economy.mountName) mname = DD.Economy.mountName(mount) || mname; } catch (e) { }
    tx.appendChild(mk('div', 'nm', (num ? num + '. ' : '') + mdir + mname + (here ? ' — ' + (td.name || here.tid) + ' Lv.' + here.level : ' — 비어 있음')));
    var b = md.bonus || {}, bs = [];
    if (b.range) bs.push('사거리 +' + b.range);
    if (b.dmgMul) bs.push('피해 +' + Math.round(b.dmgMul * 100) + '%');
    if (b.rofMul) bs.push('연사 +' + Math.round(b.rofMul * 100) + '%');
    if (b.rotMul) bs.push('회전 +' + Math.round(b.rotMul * 100) + '%');
    tx.appendChild(mk('div', 'ds', '설치대 보너스: ' + (bs.join(' · ') || '없음')));
    var a = mk('div', 'act');
    if (here) {
      var up = (D().turretUpgrades || {})[here.tid] || {};
      var cost = here.level === 1 ? up.lv2Price : here.level === 2 ? up.lv3Price : 0;
      var night = State.phase === 'night';
      if (here.level >= 3 || !cost) a.appendChild(actBtn('최대 레벨', 'ghost', 'none', mount.id, null, true));
      else {
        tx.appendChild(mk('div', 'pr', 'Lv.' + (here.level + 1) + ' 업그레이드 🪙 ' + fmt(cost)));
        a.appendChild(actBtn('업그레이드', State.coins >= cost && !night ? 'green' : 'ghost', 'upgrade', mount.id, null, State.coins < cost || night));
      }
      var refund = 0;
      try { refund = DD.Economy && DD.Economy.refundOf ? DD.Economy.refundOf(mount.id) : 0; } catch (e) { refund = 0; }
      var sb = actBtn('팔기 +' + fmt(refund), 'ghost sell', 'sell', mount.id, null, night);
      sb.title = '산 값·업그레이드 값의 50%를 돌려받아요';
      a.appendChild(sb);
      // 다른 터렛으로 교체 (기존 터렛 50% 환불, 차액만 낸다)
      var TT = D().turrets || {}, rrow = mk('div', 'tbtns'), rany = false;
      var rids = Object.keys(TT).sort(function (x, y) { return TT[x].price - TT[y].price; });
      for (var r = 0; r < rids.length; r++) {
        var rt = TT[rids[r]];
        if (rids[r] === here.tid || (rt.unlockDay || 1) > State.day) continue;
        var net = (rt.price || 0) - refund;
        var rok = !night && (net <= 0 || State.coins >= net);
        if (!rany) rrow.appendChild(mk('div', 'why', '↔ 교체 (지금 터렛은 50% 환불, 차액만):'));
        rany = true;
        rrow.appendChild(actBtn(rt.name + ' ' + (net >= 0 ? '🪙' + fmt(net) : '+' + fmt(-net)), rok ? 'yellow' : 'ghost', 'replace', rids[r], mount.id, !rok));
      }
      if (rany) tx.appendChild(rrow);
      card.appendChild(tx); card.appendChild(a);
      return card;
    }
    // 빈 설치대: 설치 가능한 터렛 버튼들
    var T = D().turrets || {}, row = mk('div', 'tbtns'), any = false;
    var ids = Object.keys(T).sort(function (x, y) { return T[x].price - T[y].price; });
    for (var k = 0; k < ids.length; k++) {
      var t = T[ids[k]];
      if ((t.unlockDay || 1) > State.day) continue;
      any = true;
      var ok = State.coins >= t.price && State.phase !== 'night';
      row.appendChild(actBtn(t.name + ' ' + fmt(t.price), ok ? 'green' : 'ghost', 'place', ids[k], mount.id, !ok));
    }
    if (!any) row.appendChild(mk('div', 'why', '🔒 터렛은 2일차부터'));
    tx.appendChild(row);
    card.appendChild(tx);
    return card;
  }
  function houseAction(b, act, id, arg) {
    var H = DD.House || {}, E = DD.Economy || {};
    var before = State.coins, ok = false, msg = '';
    try {
      if (act === 'repair') { H.repairSegment(id); ok = State.coins < before; msg = '🔧 수리 완료'; }
      else if (act === 'repairHeart') { H.repairHeart(); ok = State.coins < before; msg = '💰 금고 수리 완료'; }
      else if (act === 'repairAll') {
        if (H.repairAll) H.repairAll();
        ok = State.coins < before; msg = '🔧 수리 완료';
      } else if (act === 'barricade') { H.addBarricade(id); ok = State.coins < before; msg = '🪵 바리케이드 설치'; }
      else if (act === 'upgrade') {
        var T2 = DD.Turrets;
        ok = !!(T2 && T2.upgrade(id)); msg = '⬆ 터렛 업그레이드!';
        invVer++;
      } else if (act === 'place') {
        var r = E.placeTurret ? E.placeTurret(id, arg) : { ok: false, reason: '설치할 수 없어요' };
        ok = r.ok; msg = r.ok ? '✅ ' + r.msg : '⚠ ' + r.reason;
        invVer++;
        if (ok) id = arg;
      } else if (act === 'sell') {
        var rs = E.sellTurret ? E.sellTurret(id) : { ok: false, reason: '팔 수 없어요' };
        ok = rs.ok; msg = rs.ok ? '💸 ' + rs.msg : '⚠ ' + rs.reason;
        invVer++;
      } else if (act === 'replace') {
        var rr = E.replaceTurret ? E.replaceTurret(arg, id) : { ok: false, reason: '바꿀 수 없어요' };
        ok = rr.ok; msg = rr.ok ? '✅ ' + rr.msg : '⚠ ' + rr.reason;
        invVer++;
        if (ok) id = arg;
      } else if (act === 'indoorBuy') {
        var ri = E.buy ? E.buy(id) : { ok: false };
        ok = !!(ri && ri.ok); msg = ok ? '✅ ' + ri.msg : '⚠ ' + ((ri && ri.reason) || '할 수 없어요');
        invVer++;
      } else if (act === 'gateRepair') {
        var rg = DD.Indoor ? DD.Indoor.repairGate(parseInt(id, 10) || 0) : { ok: false };
        ok = !!(rg && rg.ok); msg = ok ? '🔧 ' + rg.msg : '⚠ ' + ((rg && rg.reason) || '할 수 없어요');
        id = 'in_gate' + id;
      } else if (act === 'pick' && DD.Place) {
        var rpl = DD.Place.act(id, arg);
        ok = !!(rpl && rpl.ok); msg = ok ? '✅ ' + (rpl.msg || '완료') : '⚠ ' + ((rpl && rpl.reason) || '할 수 없어요');
        invVer++;
      } else if (act === 'roof' && DD.Roof) {
        var rr = DD.Roof.act(id);
        ok = !!(rr && rr.ok); msg = ok ? '✅ ' + (rr.msg || '완료') : '⚠ ' + ((rr && rr.reason) || '할 수 없어요');
        invVer++;
      } else if (act === 'act2' && DD.Act2) {
        var r3 = DD.Act2.act(id, arg);
        ok = !!(r3 && r3.ok); msg = ok ? '✅ ' + (r3.msg || '완료') : '⚠ ' + ((r3 && r3.reason) || '할 수 없어요');
        invVer++;
      } else if (act === 'buyHouse') {
        var r2 = E.buy ? E.buy(id) : { ok: false };
        ok = r2 && r2.ok;
        var dd = (E.dataOf && E.dataOf(id)) || {};
        msg = ok ? '✅ ' + (dd.name || '') + (id.charAt(0) === 'x' ? ' 증축 완료! 설치대가 늘었어요' : ' 강화 완료!') : '⚠ ' + ((r2 && r2.reason) || '할 수 없어요');
      }
    } catch (e) { ok = false; }
    if (!msg) return;
    if (!ok && msg.charAt(0) !== '⚠') msg = '⚠ 코인이 부족해요';
    setFoot(msg + (ok ? ' · 남은 코인 ' + fmt(State.coins) : ''), ok ? 'ok' : 'bad');
    houseKey = ''; mountKey = '';
    if (openPanel === 'house') { renderHouse(); flashCard($('house-content'), id); }
    if (openPanel === 'mount') { renderMount(); flashCard($('mount-content'), id); }
  }
  function openHouse() {
    if (State.state === 'shop' && openPanel) { closeAllPanels(true); State.state = 'day'; }
    if (State.state !== 'day') {
      if (State.state === 'night') showToast('🌙 집 관리는 낮에만 돼요', 1800, 'bad');
      return;
    }
    closeAllPanels(true);
    State.state = 'house';
    openPanel = 'house';
    syncOverlayClass();
    syncLabTab();
    // 부서진 곳이 있으면 수리 탭부터
    markTabs('house-tabs', houseTab, null);
    setFoot('벽 수리 · 터렛 배치 · 강화 · 증축 · 실내 방어를 할 수 있어요', '');
    houseKey = '';
    showOverlay('house-overlay', true);
    pointerLock(false);
    renderHouse();
  }

  // ---------------------------------------------------------------- 설치대 (E)
  var mountId = null, mountKey = '';
  function openMount(id) {
    if (State.state !== 'day') {
      if (State.state === 'night') showToast('🌙 밤에는 설치대를 바꿀 수 없어요', 1800, 'bad');
      return;
    }
    var ms = stageMounts(), m = null;
    for (var i = 0; i < ms.length; i++) if (ms[i].id === id) m = ms[i];
    if (!m) return;
    closeAllPanels(true);
    mountId = id;
    State.state = 'house';
    openPanel = 'mount';
    syncOverlayClass();
    var md = (D().mounts || {})[m.type] || {};
    setText('mount-title', '🎯 ' + (md.name || '설치대'));
    setFoot('터렛을 골라 설치하세요', '');
    mountKey = '';
    showOverlay('mount-overlay', true);
    pointerLock(false);
    renderMount();
  }
  function renderMount() {
    var box = $('mount-content');
    if (!box || !mountId) return;
    setText('mount-coins', fmt(State.coins));
    var key = mountId + '|' + State.coins + '|' + invVer + '|' + (State.turrets || []).length;
    if (key === mountKey) return;
    mountKey = key;
    box.innerHTML = '';
    var ms = stageMounts();
    for (var i = 0; i < ms.length; i++) if (ms[i].id === mountId) box.appendChild(mountCard(ms[i], true));
  }

  function closeAllPanels(silent) {
    showOverlay('shop-overlay', false);
    showOverlay('house-overlay', false);
    showOverlay('mount-overlay', false);
    openPanel = null;
    mountId = null;
    syncOverlayClass();
  }
  function closeOverlay() {
    var was = openPanel;
    closeAllPanels();
    if (State.state === 'shop' || State.state === 'house') State.state = 'day';
    updateBodyClass();
    if (was) pointerLock(true);
  }

  // ---------------------------------------------------------------- 메뉴 / 게임 흐름
  var SAVE_KEY = 'zhbeta_save_v1';
  var gameStarted = false;
  function readSave() { var s = lsGet(SAVE_KEY); return s && s.progress ? s : null; }
  function hasSave() {
    try { return DD.Save && DD.Save.hasSave ? DD.Save.hasSave() : !!readSave(); } catch (e) { return false; }
  }
  function bestDay() {
    var b = lsGet('zhbeta_best_v1');
    if (typeof b === 'number') return b;
    if (b && typeof b.day === 'number') return b.day;
    return 0;
  }
  function updateBodyClass() {
    var b = document.body;
    var pl = inGame(), pa = State.state === 'paused';
    if (b.classList.contains('playing') !== pl) b.classList.toggle('playing', pl);
    if (b.classList.contains('paused') !== pa) b.classList.toggle('paused', pa);
  }
  function hideScreens() {
    ['menu-screen', 'pause-menu', 'gameover-screen', 'ending-screen'].forEach(function (id) {
      var e = $(id); if (e) e.classList.remove('show');
    });
  }
  function showScreen(id) {
    hideScreens();
    var e = $(id); if (e) e.classList.add('show');
  }
  function showMenu() {
    if (State.state !== 'menu') State.state = 'menu';
    closeAllPanels(true);
    hideAI(); hideCoach(); clearToasts();
    showScreen('menu-screen');
    updateBodyClass();
    var sv = hasSave() ? readSave() : null;
    var cb = $('btn-continue');
    if (cb) { cb.style.display = ''; cb.classList.toggle('nosave', !sv); }
    var cd = $('continue-day');
    if (cd) cd.textContent = sv && sv.progress && sv.progress.day ? '· ' + sv.progress.day + '일차' : '';
    var bd = bestDay(), br = $('best-record');
    if (br) { br.style.display = bd > 0 ? '' : 'none'; br.textContent = '🏆 최고 기록 ' + bd + '일차'; }
  }
  function reloadWith(action) {
    ssSet('zh_boot', action || null);
    try { location.reload(); } catch (e) { }
  }
  function startNewGame() {
    try { localStorage.removeItem(SAVE_KEY); } catch (e) { }
    var DN = DD.DayNight;
    if (gameStarted && !(DN && DN.newGame)) { reloadWith('new'); return; }
    gameStarted = true;
    hideScreens();
    try { if (DD.Audio && DD.Audio.resume) DD.Audio.resume(); } catch (e) { }
    if (DN && DN.newGame) DN.newGame(); else if (DN) DN.startDay();
    pointerLock(true);
  }
  function continueGame() {
    if (!hasSave()) { showToast('💾 저장된 게임이 없어요 — 「새 게임」으로 시작하세요', 2400); return; }
    if (gameStarted) { reloadWith('continue'); return; }
    gameStarted = true;
    hideScreens();
    try { if (DD.Audio && DD.Audio.resume) DD.Audio.resume(); } catch (e) { }
    var ok = false;
    try { ok = DD.Save && DD.Save.load(); } catch (e) { ok = false; }
    // 저장에는 체력이 없으므로 관리자 설정(playerHp 배율)대로 최대 체력을 다시 정한다
    try { var mh = Math.max(1, Math.round(100 * (DD.Cfg ? DD.Cfg.get('playerHp') : 1))); State.maxHp = mh; State.hp = mh; } catch (e) { }
    if (DD.DayNight) DD.DayNight.startDay();
    if (ok) showToast('💾 ' + State.day + '일차 아침부터 이어해요', 2500);
    pointerLock(true);
  }
  function goMenu() {
    if (gameStarted) { reloadWith(null); return; }
    showMenu();
  }

  var pausePrev = 'day', autoPausedAt = 0;
  function togglePause() {
    if (State.state === 'paused') {
      if (now() - autoPausedAt < 350) return; // 포인터락 해제 직후 같은 Esc 로 바로 풀리지 않게
      State.state = pausePrev || 'day';
      var p = $('pause-menu'); if (p) p.classList.remove('show');
      updateBodyClass();
      pointerLock(true);
    } else if (State.state === 'day' || State.state === 'night') {
      pausePrev = State.state;
      State.state = 'paused';
      syncSettingsUI();
      var p2 = $('pause-menu'); if (p2) p2.classList.add('show');
      updateBodyClass();
      pointerLock(false);
    } else if (State.state === 'shop' || State.state === 'house') {
      closeOverlay();
    }
  }
  // 포인터 잠금이 0.5초 넘게 유지되다가 풀렸을 때만(사용자가 Esc 등으로 푼 것) 일시정지.
  // 잠금이 거부되거나 곧바로 풀리면(브라우저·환경 문제) 멈추지 않고 '드래그로 보기'로 계속한다.
  var lockedAt = 0;
  function onPointerLockChange() {
    if (isTouch()) return;
    var locked = !!document.pointerLockElement;
    if (locked) { lockedAt = now(); return; }
    var held = lockedAt ? now() - lockedAt : 0;
    lockedAt = 0;
    if (held < 500) return;
    if ((State.state === 'day' || State.state === 'night') && !overlayOpen() && !floatOpen()) {
      togglePause();
      autoPausedAt = now();
    }
  }

  function statBox(label, val) {
    var d = mk('div'); d.appendChild(mk('span', null, label)); d.appendChild(mk('b', null, val)); return d;
  }
  function fillStats(boxId, extra) {
    var box = $(boxId); if (!box) return;
    box.innerHTML = '';
    var s = State.stats || {};
    var acc = s.shots > 0 ? Math.round(s.hits / s.shots * 100) + '%' : '-';
    box.appendChild(statBox('버틴 날', Math.min(State.day, extra ? 15 : State.day) + '일차'));
    box.appendChild(statBox('이번 판 처치', fmt(Math.max(State.totalKills || 0, State.kills || 0))));
    box.appendChild(statBox('최고 콤보', fmt(Math.max(s.bestCombo || 0, s.bestComboAll || 0))));
    box.appendChild(statBox('명중률', acc));
    box.appendChild(statBox('헤드샷', fmt(s.headshotsAll || 0)));
    if (Array.isArray(extra)) box.appendChild(statBox(extra[0], extra[1]));
  }
  function showGameOver(p) {
    State.state = 'gameover';
    closeAllPanels(true); hideAI(); hideCoach(); clearToasts();
    showScreen('gameover-screen');
    updateBodyClass();
    pointerLock(false);
    var bd = bestDay();
    var info = $('gameover-info');
    if (info) info.textContent = '우리 집 금고가 털렸어요… ' + State.day + '일차 밤' + (bd > 0 ? ' · 최고 기록 ' + bd + '일차' : '');
    fillStats('gameover-stats');
    var g = $('gameover-ai'); if (g) g.textContent = '무전 연결 중…';
    var rb = $('btn-retry'); if (rb) rb.style.display = hasSave() ? '' : 'none';
  }
  function showEnding() {
    State.state = 'ending';
    closeAllPanels(true); hideAI(); hideCoach(); clearToasts();
    showScreen('ending-screen');
    updateBodyClass();
    pointerLock(false);
    fillStats('ending-stats', true);
  }
  function continueEndless() {
    hideScreens();
    State.day = Math.max(16, State.day || 16); // daynight.js 가 15일차 밤 끝에 이미 16으로 올림
    if (DD.DayNight) DD.DayNight.startDay();
    showBanner(DD.Act2 && DD.Act2.active && DD.Act2.active() ? '🧪 2부 「잠들지 않는 마을」 시작!' : '♾ 무한 모드 시작!', 'info', 2500);
    pointerLock(true);
  }

  // ---------------------------------------------------------------- 조작법
  var HELP_ROWS = [
    ['hd', '', '컴퓨터'],
    ['pc', 'WASD', '이동 · Shift 달리기 · Space 점프 · Q 대시'],
    ['pc', '마우스', '보기 · 왼쪽 클릭 사격 · 휠/1-6 무기'],
    ['pc', 'R · E', '장전 · 벽 수리·설치대 (가까이 서서)'],
    ['pc', 'B · Tab', '상점 · 집 관리 (낮에만)'],
    ['pc', 'M · V', '마을 지도 · 🚀 미사일 기지 (3부)'],
    ['pc', 'N · Esc', '밤 바로 시작 · 일시정지/설정'],
    ['pc', 'T', '게임 배속 x1·x2·x3·x5·x10 (오른쪽 위 버튼도 됨)'],
    ['hd', '', '휴대폰 (가로)'],
    ['mo', '왼쪽 원', '끌어서 이동'],
    ['mo', '오른쪽 화면', '끌어서 보기'],
    ['mo', '빨간 버튼', '누르는 동안 사격 (누른 채 끌면 조준)'],
    ['mo', '위 버튼', '상점 · 집 · 밤 시작 · 일시정지'],
    ['mo', '⏩ 배속', '누를 때마다 x1→x2→x3→x5→x10']
  ];
  function fillHelp(boxId, both) {
    var box = $(boxId); if (!box) return;
    box.innerHTML = '';
    for (var i = 0; i < HELP_ROWS.length; i++) {
      var r = HELP_ROWS[i];
      if (r[0] === 'hd') { var h = mk('div', 'hd', r[2]); if (!both) h.className = 'hd ' + (i === 0 ? 'pc' : 'mo'); box.appendChild(h); continue; }
      var k = mk('b', both ? null : r[0], r[1]), v = mk('span', both ? null : r[0], r[2]);
      box.appendChild(k); box.appendChild(v);
    }
  }

  // ---------------------------------------------------------------- 설정 (감도·소리)
  var SET_KEY = 'zhbeta_settings_v1';
  function readSettings() {
    var s = lsGet(SET_KEY) || {};
    var sens = typeof s.sens === 'number' && s.sens >= 0.3 ? s.sens : 1;
    var vraw = typeof s.vol === 'number' ? s.vol : (typeof s.volume === 'number' ? s.volume : 0.7);
    var vol = Math.max(0, Math.min(1, vraw));
    return { sens: sens, vol: vol, power: s.power === true };
  }
  function writeSettings(patch) {
    var s = lsGet(SET_KEY) || {};
    for (var k in patch) if (patch.hasOwnProperty(k)) s[k] = patch[k];
    lsSet(SET_KEY, s);
  }
  function syncSettingsUI() {
    var s = readSettings();
    var I = DD.Input;
    if (I && I.getSensitivity) s.sens = I.getSensitivity();
    var se = $('set-sens'), ve = $('set-vol');
    if (se) se.value = s.sens;
    if (ve) ve.value = s.vol;
    setText('out-sens', (+s.sens).toFixed(1));
    setText('out-vol', Math.round(s.vol * 100) + '%');
    var pe = $('set-power');
    if (pe) pe.checked = !!s.power;
    refreshPowerNote();
  }
  // 절전 모드 안내: 배터리가 부족해 자동으로 켜졌을 때 한 줄 표시
  function refreshPowerNote() {
    var M = DD.Main, el = $('power-note');
    if (!el) return;
    var auto = !!(M && M.isBatteryLow && M.isBatteryLow());
    var userOn = !!readSettings().power;
    el.hidden = !(auto && !userOn);
    if (auto && !userOn) el.textContent = '🔋 배터리가 부족해 자동으로 절전 모드로 하고 있어요 (충전하면 돌아와요)';
  }
  function applyPower(on) {
    try { if (DD.Main && DD.Main.setPowerSave) DD.Main.setPowerSave(!!on); } catch (e) { }
  }
  function applyVolume(v) {
    try { if (DD.Audio && DD.Audio.setVolume) DD.Audio.setVolume(v); } catch (e) { }
  }

  // ---------------------------------------------------------------- 이벤트
  var missionProg = null, reloadUntil = 0, lastCoins = null;
  function wire() {
    tap($('btn-start'), startNewGame);
    tap($('btn-continue'), continueGame);
    tap($('btn-help'), function () {
      var hb = $('help-box'), on = !hb.classList.contains('on');
      hb.classList.toggle('on', on);
      $('menu-screen').classList.toggle('helpon', on);
      $('btn-help').textContent = on ? '조작법 ▴' : '조작법 ▾';
      $('btn-help').setAttribute('aria-expanded', on ? 'true' : 'false');
    });
    tap($('btn-night'), function () { if (State.state === 'day' && DD.DayNight) DD.DayNight.startNight(true); });
    tap($('btn-mnight'), function () { if (State.state === 'day' && DD.DayNight) DD.DayNight.startNight(true); });
    tap($('btn-shop'), function () { if (State.state === 'shop') closeOverlay(); else openShop(); });
    tap($('btn-house'), function () { if (State.state === 'house') closeOverlay(); else openHouse(); });
    tap($('btn-pause'), togglePause);
    tap($('shop-close'), closeOverlay);
    tap($('house-close'), closeOverlay);
    tap($('mount-close'), closeOverlay);
    tap($('btn-resume'), togglePause);
    tap($('btn-quit'), goMenu);
    tap($('btn-retry'), function () { reloadWith('continue'); });
    tap($('btn-newgame2'), startNewGame);
    tap($('btn-gomenu'), function () { reloadWith(null); });
    tap($('btn-continue-end'), continueEndless);
    tap($('btn-endmenu'), function () { reloadWith(null); });
    tap($('coach'), function () { hideCoach(); });
    tap($('ai-card'), hideAI);

    // 바깥(어두운 곳) 누르면 패널 닫기
    ['shop-overlay', 'house-overlay', 'mount-overlay'].forEach(function (id) {
      var o = $(id); if (!o) return;
      o.addEventListener('click', function (e) { if (e.target === o) closeOverlay(); });
    });

    buildTabs('shop-tabs', SHOP_TABS, shopTab, pickShopTab);
    buildTabs('house-tabs', HOUSE_TABS, houseTab, pickHouseTab);
    delegate($('shop-items'), function (b, act, id, arg) {
      if (act === 'buy') doBuy(id);
      else if (act === 'bulk') doBuy(id, arg);
      else if (act === 'full') {
        var fm = '설치대가 가득 찼어요 — 🏠 집 관리 › 🎯 터렛 배치에서 교체·판매(50% 환불)할 수 있어요';
        setFoot('⚠ ' + fm, 'bad');
        showToast('🎯 ' + fm, 2600, 'bad');
        try { if (DD.Audio && DD.Audio.play) DD.Audio.play('deny'); } catch (e) { }
      }
    });
    delegate($('house-content'), houseAction);
    delegate($('mount-content'), houseAction);

    var se = $('set-sens'), ve = $('set-vol'), pe = $('set-power');
    if (pe) pe.addEventListener('change', function () {
      writeSettings({ power: !!pe.checked });
      applyPower(pe.checked);
      refreshPowerNote();
    });
    if (se) se.addEventListener('input', function () {
      var v = parseFloat(se.value) || 1;
      if (DD.Input && DD.Input.setSensitivity) DD.Input.setSensitivity(v);
      writeSettings({ sens: v });
      setText('out-sens', v.toFixed(1));
    });
    if (ve) ve.addEventListener('input', function () {
      var v = parseFloat(ve.value);
      if (isNaN(v)) v = 0.7;
      applyVolume(v);
      writeSettings({ vol: v, volume: v });
      setText('out-vol', Math.round(v * 100) + '%');
    });

    document.addEventListener('pointerlockchange', onPointerLockChange);
    window.addEventListener('resize', updateRotate);
    window.addEventListener('orientationchange', function () { setTimeout(updateRotate, 250); });
    window.addEventListener('touchstart', function () { if (!isTouch()) { setTouch(true); fillHelp('pause-help', false); } }, { passive: true, capture: true });

    Bus.on('day:start', function (p) {
      closeAllPanels(true);
      hideScreens();
      threats = {};
      hudCache = {};
      invVer++;
      updateBodyClass();
      if (State.day > 1 && p && p.day > 1) showBanner('☀ ' + State.day + '일차 아침', 'info', 2200);
      setTimeout(dayCoach, 600);
    });
    Bus.on('night:start', function (p) {
      closeAllPanels(true);
      hudCache = {};
      threats = {};
      hideCoach();
      updateBodyClass();
      showBanner(p && p.isBoss ? '👹 보스가 오는 밤!' : '🌙 ' + State.day + '일차 밤', p && p.isBoss ? 'warning' : 'info', 2500);
      if (p && p.early && p.earlySeconds > 0) {
        var eb = ((D().economy || {}).earlyBonus || 0) * p.earlySeconds;
        if (eb > 0) showToast('⏩ 일찍 시작 보너스 +' + fmt(eb) + '코인', 2500);
      }
      nightCoach(p); // 동기: daynight 가 곧이어 보내는 같은 내용 토스트를 막기 위해
      pointerLock(true);
    });
    Bus.on('night:end', function (p) {
      var k = (p && p.kills) || 0;
      showToast('☀ 밤을 버텼어요! 처치 ' + k + '마리', 3000);
    });
    Bus.on('segment:broken', function (p) {
      var c = p ? segCenter(p.id) : null;
      if (c) threats['s' + p.id] = { x: c.x, y: c.y, label: (SEG_NAMES[c.type] || '벽') + ' 뚫림!', t: now() + 1500, prio: 1.5 };
    });
    Bus.on('segment:hit', onSegHit);
    Bus.on('heart:hit', onHeartHit);
    Bus.on('zombie:enter', function (p) { onZombieFloor('enter', p); });
    Bus.on('zombie:climb', function (p) { onZombieFloor('climb', p); });
    Bus.on('night:start', function () { floorAlerts.length = 0; });
    Bus.on('wave:incoming', onWaveIncoming);
    Bus.on('weapon:empty', function () {
      if (State.weapon !== 'g_pistol') showToast('탄이 떨어졌어요! 1번(권총)으로 바꾸거나 낮에 탄약을 사요', 2500, 'bad');
    });
    Bus.on('boss:slam', function () {
      var v = $('hit-vignette');
      if (!v) return;
      v.classList.add('on');
      setTimeout(function () { v.classList.remove('on'); }, 160);
    });
    Bus.on('player:down', function () {
      var nt = (State.turrets || []).length;
      showBanner('💀 쓰러졌어요! 8초 뒤 안전한 곳에서 다시 일어나요' + (nt ? ' · 그동안 터렛 ' + nt + '대가 지켜요' : ''), 'danger', 3000);
    });
    Bus.on('player:revive', function () {
      if (State.state === 'day' || State.state === 'night') showToast('💚 다시 일어났어요', 2000);
    });
    Bus.on('game:over', showGameOver);
    Bus.on('game:ending', showEnding);
    Bus.on('ai:briefing', showAI);
    Bus.on('ai:missionProgress', function (p) { missionProg = p; });
    Bus.on('night:start', function () { missionProg = null; });
    Bus.on('day:start', function () { missionProg = null; });
    Bus.on('ai:missionDone', function (p) { missionProg = null; showBanner('🎯 미션 달성! +' + fmt((p && p.reward) || 0) + '코인', 'info', 2500); });
    Bus.on('toast', function (p) { if (p) showToast(p.text, p.duration); });
    Bus.on('zombie:killed', function () { lastKillAt = now(); });
    Bus.on('weapon:reload', function (p) { reloadUntil = now() + (((p && p.time) || 1.5) * 1000); });
    Bus.on('weapon:switch', function () { reloadUntil = 0; });
    Bus.on('inventory:changed', function () { invVer++; });
    Bus.on('expansion:done', function () { invVer++; mmBaseKey = ''; });
    Bus.on('turret:placed', function () { invVer++; });
    Bus.on('turret:removed', function () { invVer++; });
    Bus.on('turret:upgraded', function () { invVer++; });
    Bus.on('coins:changed', function (p) {
      if (!p || !(p.amount > 0) || State.state !== 'night') return;
      var cp = $('coin-pop'); if (!cp) return;
      cp.textContent = '+' + fmt(p.amount);
      cp.classList.add('on');
      clearTimeout(coinPopTimer);
      coinPopTimer = setTimeout(function () { cp.classList.remove('on'); }, 700);
    });
    Bus.on('mount:select', function (p) { if (p && p.mountId) openMount(p.mountId); });
  }

  // ---------------------------------------------------------------- init / update
  var booted = false;
  function init() {
    setTouch(detectTouch());
    fillHelp('help-ctrl', !isTouch());
    fillHelp('pause-help', false);
    var s = readSettings();
    applyVolume(s.vol);
    applyPower(s.power);
    if (DD.Input && DD.Input.setSensitivity && s.sens) { try { DD.Input.setSensitivity(s.sens); } catch (e) { } }
    wire();
    showMenu();
  }

  function update(dt) {
    dt = dt || 0.016;
    // 새로고침 후 예약된 시작 (새 게임 / 이어하기)
    if (!booted && State.state === 'menu') {
      booted = true;
      var act = ssGet('zh_boot');
      ssSet('zh_boot', null);
      if (act === 'new') startNewGame();
      else if (act === 'continue' && hasSave()) continueGame();
    }
    updateBodyClass();
    updateHUD();
    if (State.state === 'day' || State.state === 'night' || State.state === 'shop' || State.state === 'house') {
      drawMinimap(dt);
      updateEdges();
    } else {
      updateEdges();
    }
    if (openPanel === 'shop') renderShop();
    else if (openPanel === 'house') renderHouse();
    else if (openPanel === 'mount') renderMount();
    // 다른 곳에서 상태를 바꿨는데 패널이 열려 있으면 닫기
    if (openPanel && State.state !== 'shop' && State.state !== 'house') closeAllPanels(true);
  }

  UI.init = init;
  UI.update = update;
  UI.openShop = openShop;
  UI.openHouse = openHouse;
  UI.openMount = openMount;
  UI.closeOverlay = closeOverlay;
  UI.togglePause = togglePause;
  UI.floatOpen = floatOpen;
  UI.flushToasts = flushToasts;
  UI.pointerLock = pointerLock;
  UI.refreshPowerNote = refreshPowerNote;
  UI.showToast = showToast;
  UI.showBanner = showBanner;
  UI.showAI = showAI; UI.aiOpen = aiOpen; UI.flushAI = flushAI;
  UI.hideAI = hideAI;
  UI.isTouch = isTouch;
})();
