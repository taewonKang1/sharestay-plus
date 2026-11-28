(function () {
  'use strict';

  var DD = window.DD;
  if (!DD) {
    return;
  }

  var state = {
    left: false,
    right: false,
    up: false,
    down: false,
    nitro: false
  };

  // 기울기 조향 (2026-11 R9): 화면 방향에 맞는 축을 고르고(가로 화면이면 beta), 출발할 때 0.3초 동안 잡은 각도를
  // 가운데로 삼는다. 3° 이하는 무시하고, 작은 기울기는 부드럽게(|v|^1.3), 80ms 저역 통과로 떨림을 줄인다.
  // 참고: MDN DeviceOrientationEvent 문서 (축과 screen.orientation.angle).
  var tilt = {
    enabled: false,
    steer: 0,
    deadzone: 3,
    maxAngle: 25,
    neutral: 0,
    calibUntil: 0,
    calibSum: 0,
    calibN: 0,
    smooth: 0,
    lastT: 0
  };

  var pauseCallback = null;
  var canvas = null;
  var touchLeft = false;
  var touchRight = false;
  var touchNitro = false;
  var touchBrake = false;
  var touchAccel = false;
  var touchIds = {};
  var tiltBeta = 0;
  var tiltGamma = 0;
  var tiltReady = false;
  var isMobile = false;
  var nitroBtn = null;
  var brakeBtn = null;
  var accelBtn = null;
  var tiltBtn = null;
  var settings = null;
  var touchMode = !!(window.matchMedia && matchMedia('(pointer:coarse)').matches) ||
    ('ontouchstart' in window && navigator.maxTouchPoints > 0);
  var lastPauseToggle = 0;
  var controlMode = 'auto';

  function loadSettings() {
    settings = null;
    if (DD.Save && typeof DD.Save.getSettings === 'function') {
      try {
        settings = DD.Save.getSettings();
      } catch (e) {
        settings = null;
      }
    }
    if (!settings) {
      try {
        var raw = window.localStorage.getItem('krbeta_settings_v1');
        if (raw) {
          settings = JSON.parse(raw);
        }
      } catch (e) {
        settings = null;
      }
    }
    if (!settings) {
      settings = {
        volume: 0.8,
        control: 'auto',
        graphics: 'high',
        tilt: false
      };
    }
    controlMode = settings.control || 'auto';
  }

  function saveSettings() {
    try {
      window.localStorage.setItem('krbeta_settings_v1', JSON.stringify(settings));
    } catch (e) {
      // ignore
    }
  }

  function detectMobile() {
    var ua = window.navigator.userAgent || '';
    var isTouch = 'ontouchstart' in window || window.navigator.maxTouchPoints > 0;
    var mobilePattern = /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i;
    return isTouch && mobilePattern.test(ua);
  }

  function getCanvas() {
    if (canvas) {
      return canvas;
    }
    canvas = document.getElementById('game-canvas');
    return canvas;
  }

  function getCanvasRect() {
    var c = getCanvas();
    if (!c) {
      return { left: 0, top: 0, width: 480, height: 270 };
    }
    var rect = c.getBoundingClientRect();
    return {
      left: rect.left,
      top: rect.top,
      width: rect.width,
      height: rect.height
    };
  }

  function isOverButton(touch, btn) {
    if (!btn) {
      return false;
    }
    var rect = btn.getBoundingClientRect();
    var x = touch.clientX;
    var y = touch.clientY;
    var pad = 8;
    return x >= rect.left - pad && x <= rect.right + pad &&
           y >= rect.top - pad && y <= rect.bottom + pad;
  }

  function isButtonTarget(target) {
    if (!target) {
      return false;
    }
    if (target.tagName === 'BUTTON') {
      return true;
    }
    if (target.classList && target.classList.contains('hud-btn')) {
      return true;
    }
    return false;
  }

  function screenAngle() {
    try {
      if (window.screen && screen.orientation && typeof screen.orientation.angle === 'number') return screen.orientation.angle;
    } catch (e) { /* 지원 안 함 */ }
    return typeof window.orientation === 'number' ? window.orientation : 0;
  }

  // 화면 방향 기준 '핸들 돌리기' 각도(도). 오른쪽으로 돌리면 +
  function rawTiltAngle() {
    var a = screenAngle();
    if (a === 90) return tiltBeta;
    if (a === -90 || a === 270) return -tiltBeta;
    if (a === 180) return -tiltGamma;
    return tiltGamma;
  }

  function tiltShape(angle) {
    var v = angle - tilt.neutral;
    var av = Math.abs(v);
    if (av < tilt.deadzone) return 0;
    var x = (av - tilt.deadzone) / (tilt.maxAngle - tilt.deadzone);
    if (x > 1) x = 1;
    x = Math.pow(x, 1.3);
    return v < 0 ? -x : x;
  }

  function getSteerFromTilt() {
    if (!tilt.enabled || !tiltReady) {
      return 0;
    }
    var v = tilt.smooth;
    if (v > 1) v = 1;
    if (v < -1) v = -1;
    return v;
  }

  // 출발 때 지금 잡고 있는 각도를 가운데로 (0.3초 평균)
  function calibrateTilt() {
    tilt.calibUntil = performance.now() + 300;
    tilt.calibSum = 0;
    tilt.calibN = 0;
  }

  function handleTouchStart(touch) {
    var id = touch.identifier;
    if (touchIds[id] !== undefined) {
      return;
    }
    var x = touch.clientX;
    var y = touch.clientY;

    if (isOverButton(touch, nitroBtn)) {
      touchIds[id] = 'nitro';
      touchNitro = true;
      return;
    }
    if (isOverButton(touch, brakeBtn)) {
      touchIds[id] = 'brake';
      touchBrake = true;
      return;
    }
    if (isOverButton(touch, accelBtn)) {
      touchIds[id] = 'accel';
      touchAccel = true;
      return;
    }

    var target = touch.target;
    if (target && target.id === 'touch-left') {
      touchIds[id] = 'left';
      touchLeft = true;
      return;
    }
    if (target && target.id === 'touch-right') {
      touchIds[id] = 'right';
      touchRight = true;
      return;
    }

    var rect = getCanvasRect();
    var relX = x - rect.left;
    var halfW = rect.width / 2;

    if (relX < halfW) {
      touchIds[id] = 'left';
      touchLeft = true;
    } else {
      touchIds[id] = 'right';
      touchRight = true;
    }
  }

  function handleTouchEnd(touch) {
    var id = touch.identifier;
    var zone = touchIds[id];
    delete touchIds[id];

    if (zone === 'nitro') {
      touchNitro = false;
    } else if (zone === 'brake') {
      touchBrake = false;
    } else if (zone === 'accel') {
      touchAccel = false;
    } else if (zone === 'left') {
      touchLeft = false;
    } else if (zone === 'right') {
      touchRight = false;
    }
  }

  function handleTouchMove(touch) {
    var id = touch.identifier;
    var zone = touchIds[id];
    if (!zone || zone === 'nitro' || zone === 'brake' || zone === 'accel') {
      return;
    }

    var target = touch.target;
    if (target && target.id === 'touch-left') {
      touchLeft = true;
      touchRight = false;
      touchIds[id] = 'left';
      return;
    }
    if (target && target.id === 'touch-right') {
      touchLeft = false;
      touchRight = true;
      touchIds[id] = 'right';
      return;
    }

    var rect = getCanvasRect();
    var relX = touch.clientX - rect.left;
    var halfW = rect.width / 2;

    if (relX < halfW) {
      touchLeft = true;
      touchRight = false;
      touchIds[id] = 'left';
    } else {
      touchLeft = false;
      touchRight = true;
      touchIds[id] = 'right';
    }
  }

  function attachButtonListeners(btn, onDown, onUp) {
    if (!btn) {
      return;
    }
    btn.addEventListener('touchstart', function (e) {
      e.preventDefault();
      touchMode = true;
      onDown();
    }, { passive: false });
    btn.addEventListener('touchend', function (e) {
      e.preventDefault();
      onUp();
    }, { passive: false });
    btn.addEventListener('touchcancel', function (e) {
      e.preventDefault();
      onUp();
    }, { passive: false });
    btn.addEventListener('pointerdown', function (e) {
      e.preventDefault();
      touchMode = true;
      onDown();
    }, false);
    btn.addEventListener('pointerup', function (e) {
      e.preventDefault();
      onUp();
    }, false);
    btn.addEventListener('pointercancel', function (e) {
      e.preventDefault();
      onUp();
    }, false);
  }

  function createMobileButtons() {
    var existingNitro = document.getElementById('btn-nitro-touch');
    var existingBrake = document.getElementById('btn-brake-touch');
    var existingAccel = document.getElementById('btn-accel-touch');
    var existingTilt = document.getElementById('btn-tilt-touch');

    nitroBtn = existingNitro;
    brakeBtn = existingBrake;
    accelBtn = existingAccel;
    tiltBtn = existingTilt;

    var hasExisting = !!(existingNitro && existingBrake);

    if (!hasExisting) {
      var container = document.createElement('div');
      container.id = 'mobile-controls';
      container.style.cssText =
        'position:fixed;bottom:0;left:0;right:0;height:120px;' +
        'pointer-events:none;z-index:100;display:none;';

      if (!accelBtn) {
        accelBtn = document.createElement('button');
        accelBtn.id = 'btn-accel';
        accelBtn.textContent = '▲';
        accelBtn.style.cssText =
          'position:absolute;left:10px;bottom:10px;width:60px;height:60px;' +
          'border-radius:50%;background:rgba(0,255,100,0.3);border:2px solid #0f0;' +
          'color:#fff;font-size:24px;pointer-events:auto;';
      }

      if (!brakeBtn) {
        brakeBtn = document.createElement('button');
        brakeBtn.id = 'btn-brake';
        brakeBtn.textContent = '▼';
        brakeBtn.style.cssText =
          'position:absolute;left:80px;bottom:10px;width:60px;height:60px;' +
          'border-radius:50%;background:rgba(255,100,0,0.3);border:2px solid #f80;' +
          'color:#fff;font-size:24px;pointer-events:auto;';
      }

      if (!nitroBtn) {
        nitroBtn = document.createElement('button');
        nitroBtn.id = 'btn-nitro';
        nitroBtn.textContent = 'N';
        nitroBtn.style.cssText =
          'position:absolute;right:10px;bottom:10px;width:70px;height:70px;' +
          'border-radius:50%;background:rgba(0,100,255,0.4);border:2px solid #08f;' +
          'color:#fff;font-size:28px;font-weight:bold;pointer-events:auto;';
      }

      if (!tiltBtn) {
        tiltBtn = document.createElement('button');
        tiltBtn.id = 'btn-tilt';
        tiltBtn.textContent = 'T';
        tiltBtn.style.cssText =
          'position:absolute;right:90px;bottom:10px;width:50px;height:50px;' +
          'border-radius:50%;background:rgba(255,255,0,0.3);border:2px solid #ff0;' +
          'color:#fff;font-size:20px;pointer-events:auto;';
      }

      container.appendChild(accelBtn);
      container.appendChild(brakeBtn);
      container.appendChild(nitroBtn);
      container.appendChild(tiltBtn);
      document.body.appendChild(container);

      if (isMobile) {
        container.style.display = 'block';
      }
    }

    attachButtonListeners(accelBtn, function () {
      touchAccel = true;
    }, function () {
      touchAccel = false;
    });

    attachButtonListeners(brakeBtn, function () {
      touchBrake = true;
    }, function () {
      touchBrake = false;
    });

    attachButtonListeners(nitroBtn, function () {
      touchNitro = true;
    }, function () {
      touchNitro = false;
    });

    attachButtonListeners(tiltBtn, function () {
      toggleTilt();
    }, function () {
      // no-op
    });
  }

  function toggleTilt() {
    tilt.enabled = !tilt.enabled;
    if (settings) {
      settings.tilt = tilt.enabled;
      saveSettings();
    }
    if (tilt.enabled) {
      requestTiltPermission();
    } else {
      tilt.steer = 0;
    }
  }

  function requestTiltPermission() {
    if (typeof DeviceOrientationEvent !== 'undefined' &&
        typeof DeviceOrientationEvent.requestPermission === 'function') {
      DeviceOrientationEvent.requestPermission().then(function (result) {
        if (result === 'granted') {
          window.addEventListener('deviceorientation', handleTilt, true);
        }
      }).catch(function () {
        tilt.enabled = false;
      });
    } else {
      window.addEventListener('deviceorientation', handleTilt, true);
    }
  }

  function handleTilt(e) {
    if (!tilt.enabled) {
      return;
    }
    tiltReady = true;
    tiltBeta = e.beta || 0;
    tiltGamma = e.gamma || 0;
    var now = performance.now();
    var raw = rawTiltAngle();
    if (now < tilt.calibUntil) {
      tilt.calibSum += raw;
      tilt.calibN++;
      tilt.neutral = tilt.calibSum / tilt.calibN;
      if (Math.abs(tilt.neutral) > 25) tilt.neutral = 0;   // 너무 기울여 잡았으면 무시
    }
    var target = tiltShape(raw);
    var dtt = tilt.lastT ? Math.min(0.2, (now - tilt.lastT) / 1000) : 0.016;
    tilt.lastT = now;
    var k = 1 - Math.exp(-dtt / 0.08);
    tilt.smooth += (target - tilt.smooth) * k;
    tilt.steer = getSteerFromTilt();
  }

  function handleKeyDown(e) {
    if (e.repeat) {
      return;
    }
    var key = e.key || '';
    var code = e.code || '';

    if (key === 'ArrowLeft' || key === 'a' || key === 'A' || code === 'KeyA') {
      state.left = true;
      touchMode = false;
      e.preventDefault();
    } else if (key === 'ArrowRight' || key === 'd' || key === 'D' || code === 'KeyD') {
      state.right = true;
      touchMode = false;
      e.preventDefault();
    } else if (key === 'ArrowUp' || key === 'w' || key === 'W' || code === 'KeyW') {
      state.up = true;
      touchMode = false;
      e.preventDefault();
    } else if (key === 'ArrowDown' || key === 's' || key === 'S' || code === 'KeyS') {
      state.down = true;
      touchMode = false;
      e.preventDefault();
    } else if (key === 'Shift' || key === ' ' || code === 'Space' || code === 'ShiftLeft' || code === 'ShiftRight') {
      state.nitro = true;
      touchMode = false;
      e.preventDefault();
    } else if (key === 'Escape' || key === 'p' || key === 'P' || code === 'KeyP') {
      if (pauseCallback) {
        pauseCallback();
      }
      e.preventDefault();
    }
  }

  function handleKeyUp(e) {
    var key = e.key || '';
    var code = e.code || '';

    if (key === 'ArrowLeft' || key === 'a' || key === 'A' || code === 'KeyA') {
      state.left = false;
    } else if (key === 'ArrowRight' || key === 'd' || key === 'D' || code === 'KeyD') {
      state.right = false;
    } else if (key === 'ArrowUp' || key === 'w' || key === 'W' || code === 'KeyW') {
      state.up = false;
    } else if (key === 'ArrowDown' || key === 's' || key === 'S' || code === 'KeyS') {
      state.down = false;
    } else if (key === 'Shift' || key === ' ' || code === 'Space' || code === 'ShiftLeft' || code === 'ShiftRight') {
      state.nitro = false;
    }
  }

  function handleTouchStartEvent(e) {
    if (isButtonTarget(e.target)) {
      return;
    }
    e.preventDefault();
    touchMode = true;
    var touches = e.changedTouches;
    for (var i = 0; i < touches.length; i++) {
      handleTouchStart(touches[i]);
    }
  }

  function handleTouchEndEvent(e) {
    if (isButtonTarget(e.target)) {
      return;
    }
    e.preventDefault();
    var touches = e.changedTouches;
    for (var i = 0; i < touches.length; i++) {
      handleTouchEnd(touches[i]);
    }
  }

  function handleTouchMoveEvent(e) {
    if (isButtonTarget(e.target)) {
      return;
    }
    e.preventDefault();
    var touches = e.changedTouches;
    for (var i = 0; i < touches.length; i++) {
      handleTouchMove(touches[i]);
    }
  }

  function handleTouchCancelEvent(e) {
    if (isButtonTarget(e.target)) {
      return;
    }
    e.preventDefault();
    var touches = e.changedTouches;
    for (var i = 0; i < touches.length; i++) {
      handleTouchEnd(touches[i]);
    }
  }

  function handlePausePointerUp(e) {
    var now = Date.now();
    if (now - lastPauseToggle < 300) {
      return;
    }
    lastPauseToggle = now;
    if (DD.Main && typeof DD.Main.togglePause === 'function') {
      DD.Main.togglePause();
    }
  }

  function init() {
    loadSettings();
    isMobile = detectMobile();

    if (settings && settings.tilt) {
      tilt.enabled = true;
    }

    createMobileButtons();

    window.addEventListener('keydown', handleKeyDown, false);
    window.addEventListener('keyup', handleKeyUp, false);

    document.addEventListener('touchstart', function () {
      touchMode = true;
    }, { passive: true, capture: true });

    document.addEventListener('touchstart', handleTouchStartEvent, { passive: false });
    document.addEventListener('touchend', handleTouchEndEvent, { passive: false });
    document.addEventListener('touchmove', handleTouchMoveEvent, { passive: false });
    document.addEventListener('touchcancel', handleTouchCancelEvent, { passive: false });

    var c = getCanvas();
    if (c) {
      c.addEventListener('touchstart', handleTouchStartEvent, { passive: false });
      c.addEventListener('touchend', handleTouchEndEvent, { passive: false });
      c.addEventListener('touchmove', handleTouchMoveEvent, { passive: false });
      c.addEventListener('touchcancel', handleTouchCancelEvent, { passive: false });
    }

    var touchLeftEl = document.getElementById('touch-left');
    if (touchLeftEl) {
      touchLeftEl.addEventListener('touchstart', handleTouchStartEvent, { passive: false });
      touchLeftEl.addEventListener('touchend', handleTouchEndEvent, { passive: false });
      touchLeftEl.addEventListener('touchmove', handleTouchMoveEvent, { passive: false });
      touchLeftEl.addEventListener('touchcancel', handleTouchCancelEvent, { passive: false });
    }

    var touchRightEl = document.getElementById('touch-right');
    if (touchRightEl) {
      touchRightEl.addEventListener('touchstart', handleTouchStartEvent, { passive: false });
      touchRightEl.addEventListener('touchend', handleTouchEndEvent, { passive: false });
      touchRightEl.addEventListener('touchmove', handleTouchMoveEvent, { passive: false });
      touchRightEl.addEventListener('touchcancel', handleTouchCancelEvent, { passive: false });
    }

    var pauseBtn = document.getElementById('btn-pause');
    if (pauseBtn) {
      pauseBtn.addEventListener('pointerup', handlePausePointerUp, false);
    }

    if (tilt.enabled) {
      requestTiltPermission();
    }

    if (DD.State) {
      DD.State.input = state;
    }
    if (DD.Bus) {
      DD.Bus.on('race:start', calibrateTilt);
      // 진동 (안드로이드 등 지원하는 기기만): 칼치기 짧게, 충돌 길게
      var canVibe = typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function' && (('ontouchstart' in window) || navigator.maxTouchPoints > 0);
      if (canVibe) {
        DD.Bus.on('pass:close', function (p) { try { navigator.vibrate(p && p.level === 'super' ? 22 : 12); } catch (e) { /* 무시 */ } });
        DD.Bus.on('crash', function (p) { try { navigator.vibrate(p && p.kind === 'major' ? 60 : 30); } catch (e) { /* 무시 */ } });
      }
    }
  }

  function getState() {
    var s = {
      left: state.left || touchLeft,
      right: state.right || touchRight,
      up: state.up || touchAccel || (touchMode && !touchBrake),
      down: state.down || touchBrake,
      nitro: state.nitro || touchNitro
    };

    if (tilt.enabled && tiltReady) {
      var tiltSteer = getSteerFromTilt();
      if (tiltSteer < 0) {
        s.left = true;
        s.right = false;
      } else if (tiltSteer > 0) {
        s.left = false;
        s.right = true;
      }
    }

    return s;
  }

  function getSteer() {
    var steer = 0;
    if (state.left || touchLeft) {
      steer -= 1;
    }
    if (state.right || touchRight) {
      steer += 1;
    }

    if (tilt.enabled && tiltReady) {
      var tiltSteer = getSteerFromTilt();
      if (Math.abs(tiltSteer) > Math.abs(steer)) {
        steer = tiltSteer;
      }
    }

    if (steer > 1) {
      steer = 1;
    }
    if (steer < -1) {
      steer = -1;
    }
    return steer;
  }

  function isAccel() {
    if (touchBrake) {
      return false;
    }
    return state.up || touchAccel || touchMode;
  }

  function isBrake() {
    return state.down || touchBrake;
  }

  function isNitro() {
    return state.nitro || touchNitro;
  }

  function onPause(cb) {
    pauseCallback = cb;
  }

  function setTilt(enabled) {
    tilt.enabled = !!enabled;
    if (settings) {
      settings.tilt = tilt.enabled;
      saveSettings();
    }
    if (tilt.enabled) {
      requestTiltPermission();
    } else {
      tilt.steer = 0;
    }
  }

  function isTiltEnabled() {
    return tilt.enabled;
  }

  function reset() {
    state.left = false;
    state.right = false;
    state.up = false;
    state.down = false;
    state.nitro = false;
    touchLeft = false;
    touchRight = false;
    touchNitro = false;
    touchBrake = false;
    touchAccel = false;
    touchIds = {};
    tilt.steer = 0;
  }

  DD.Input = {
    init: init,
    getState: getState,
    getSteer: getSteer,
    isAccel: isAccel,
    isBrake: isBrake,
    isNitro: isNitro,
    onPause: onPause,
    setTilt: setTilt,
    isTiltEnabled: isTiltEnabled,
    reset: reset
  };

})();
