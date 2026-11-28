(function () {
  'use strict';

  var DD = window.DD;
  if (!DD) { return; }

  var canvas = document.getElementById('game-canvas');
  // 불투명 캔버스 (첫 getContext 호출의 옵션만 적용되므로 여기서도 같은 옵션을 준다)
  var ctx = canvas ? canvas.getContext('2d', { alpha: false }) : null;

  var lastTs = 0;
  var fpsFrames = 0;
  var fpsAccum = 0;
  var rafId = 0;
  var running = false;
  var errors = {};
  var hiddenAt = 0;

  // ===== 프레임 제한 + 고정 시간 간격 (2026-11 전력 관리) =====
  // 참고(MIT): LittleJS src/engine.js 의 60Hz 고정 스텝 누적기, Phaser src/core/TimeStep.js 의 fps.limit,
  // PixiJS src/ticker/Ticker.ts 의 maxFPS/minFPS. 코드는 이 게임에 맞게 새로 작성.
  // 물리는 언제나 1/60초 단위로만 진행하므로 30fps(절전)·60fps·120Hz 화면에서 결과가 같다.
  var STEP = 1 / 60;
  var MAX_STEPS = 6;            // 한 화면에 최대 0.1초까지만 따라잡는다 (그보다 느리면 슬로모션)
  var STEP_SLACK = 0.002;       // 화면 간격 흔들림(16.5ms 등)에도 스텝이 0개/2개로 튀지 않게
  var FRAME_TOL = 1.5;          // ms. 목표 간격보다 이만큼 이르게 와도 그린다
  var acc = 0;
  var nextDue = 0;
  var idleTimer = 0;
  var settleUntil = 0;          // 일시정지·결과 화면에서 이 시각까지만 계속 그린다
  var lastInputAt = Date.now();
  var lastAudioCheck = 0;
  var powerSaveUser = false;
  var batteryLow = false;
  var lastWork = 0;
  var frameTimer = 0;
  var calib = 0;              // 깨어난 직후 몇 프레임은 바로 이어 요청해 vsync 간격을 잰다
  var lastReqDirect = false;
  var vsyncEst = 1000 / 60;
  // 일부 브라우저(화면 녹화·가려진 창 등)는 그린 것 없이 지나간 프레임 뒤에 rAF 를 ~1초씩 멈춘다.
  // 건너뛴 직후 그런 멈춤이 두 번 보이면 그 세션에서는 건너뛰기를 끄고 매 콜백마다 그린다 (물리는 그대로 고정 스텝).
  var lastCbTs = 0;
  var lastWasSkip = false;
  var stallCount = 0;
  var lastStallAt = -1e9;
  var noSkipAt = 0;       // noSkip 을 켠 시각. 2분 뒤 다시 프레임 제한을 시도한다 (한 번의 끊김으로 절전이 영영 꺼지지 않게)
  var noSkip = false;     // 화면 한 번 갱신 간격 추정 (고주사율이면 'early' 콜백을 보고 줄인다)

  // 자동 품질: 1초 창으로 '놓친 프레임 비율'과 '프레임당 작업 시간'을 본다.
  // 나쁜 창이 2번 이어지면 한 단계 내리고, 좋은 상태가 raiseWait 초 이어지면 한 단계 올린다.
  // 올렸다가 곧 다시 내려가면 raiseWait 를 두 배로 늘려 오르내림을 막는다 (Babylon.js SceneOptimizer 의 단계식 최적화 개념, Apache-2.0).
  var Q = {
    mode: 'mid',            // low | mid(자동) | high
    level: 2, max: 2, min: 0,
    n: 0, miss: 0, work: 0, t: 0,
    bad: 0, goodT: 0, raiseWait: 8,
    lastChange: -1e9, lastRaise: -1e9,
    log: [], lastWin: null
  };

  var MODULES = [
    'Assets', 'Save', 'Input', 'Audio', 'FX',
    'Road', 'Traffic', 'Player', 'Render', 'UI', 'AI'
  ];

  function safeCall(name, fn) {
    try {
      fn();
    } catch (e) {
      if (!errors[name]) {
        errors[name] = true;
        console.error('[main] ' + name, e);
      }
    }
  }

  function call(name, method, args) {
    var mod = DD[name];
    if (mod && typeof mod[method] === 'function') {
      safeCall(name + '.' + method, function () {
        mod[method].apply(mod, args || []);
      });
    }
  }

  function initModules() {
    for (var i = 0; i < MODULES.length; i++) {
      call(MODULES[i], 'init', []);
    }
  }

  function getSelectedCarId() {
    var G = DD.Garage;
    if (G && typeof G.getCars === 'function') {
      var cars = G.getCars();
      if (cars && cars.length) {
        for (var i = 0; i < cars.length; i++) {
          if (cars[i] && cars[i].selected) {
            return cars[i].id;
          }
        }
      }
    }
    return 'car_01';
  }

  function resetRun() {
    var S = DD.State;
    slowDebt = 0;
    S.time = 0;
    S.frame = 0;
    S.distance = 0;
    S.speed = 0;
    S.score = 0;
    S.coins = 0;
    S.combo = 0;
    S.maxCombo = 0;
    S.nitro = 0;
    S.crashes = 0;
    S.invincible = 0;
    S.playerX = 0;
    S.playerZ = 0;
    S.laneCount = 3;
    S.region = 'city';
    S.mood = 'day';
    S.closePasses = 0;
    S.trafficCount = 0;

    var carId = getSelectedCarId();
    S.carId = carId;
    call('Player', 'setCarId', [carId]);

    call('Player', 'reset', []);
    call('Traffic', 'reset', []);
    call('Road', 'reset', []);
    call('FX', 'reset', []);
  }

  function setState(state) {
    var S = DD.State;
    var prev = S.phase;
    S.phase = state;
    if (Q.level !== undefined) { resetQualityWindow(); }
    // 화면이 바뀌면 1초 동안은 그려서 전환을 보여 주고, 쉬는 화면이면 그 뒤 멈춘다
    if (state !== prev) { kickFrame(); }
    wake(1000);
    if (state === 'playing') {
      if (prev === 'menu' || prev === 'result' || prev === 'garage') {
        resetRun();
      }
      call('UI', 'showScreen', ['hud']);
    } else if (state === 'menu') {
      call('UI', 'showScreen', ['menu']);
    } else if (state === 'garage') {
      call('UI', 'showScreen', ['garage']);
    } else if (state === 'paused') {
      call('UI', 'showScreen', ['pause']);
    } else if (state === 'result') {
      call('UI', 'showScreen', ['result']);
      call('UI', 'showResult', []);
    }
  }

  function startRun() {
    resetRun();
    setState('playing');
  }

  function pause() {
    if (DD.State.phase !== 'playing') { return; }
    setState('paused');
    call('Audio', 'suspend', []);
  }

  function resume() {
    if (DD.State.phase !== 'paused') { return; }
    lastTs = 0;
    acc = 0;
    setState('playing');
    call('Audio', 'resume', []);
  }

  function togglePause() {
    if (DD.State.phase === 'playing') {
      pause();
    } else if (DD.State.phase === 'paused') {
      resume();
    }
  }

  function updateDemo(dt) {
    var S = DD.State;
    S.time += dt;
    S.frame += 1;
    S.playerZ += (110 / 3.6) * dt;
    S.playerX = Math.sin(S.time * 0.4) * 0.8;
    S.invincible = 1;
    call('Input', 'getState', []);
    call('Road', 'update', [dt]);
    call('Traffic', 'update', [dt]);
    call('FX', 'update', [dt]);
    call('UI', 'update', [dt]);
  }

  function updatePlaying(dt) {
    var S = DD.State;
    S.time += dt;
    S.frame += 1;
    call('Input', 'getState', []);
    call('Player', 'update', [dt]);
    call('Road', 'update', [dt]);
    call('Traffic', 'update', [dt]);
    call('FX', 'update', [dt]);
    call('Audio', 'update', [dt]);
    call('UI', 'update', [dt]);
    call('AI', 'checkChallenge', []);
  }

  function updateResult(dt) {
    call('FX', 'update', [dt]);
    call('UI', 'update', [dt]);
  }

  function update(dt) {
    var phase = DD.State.phase;
    if (phase === 'menu' || phase === 'garage') {
      updateDemo(dt);
    } else if (phase === 'playing') {
      updatePlaying(dt);
    } else if (phase === 'result') {
      updateResult(dt);
    } else if (phase === 'paused') {
      call('UI', 'update', [dt]);
    }
  }

  function reduceMotionPref() {
    try { return !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches); } catch (e) { return false; }
  }

  function isPowerSave() {
    return powerSaveUser || batteryLow;
  }

  var testFrozen = false;      // 시험용: 화면 고정 (스크린샷·그리기 시간 측정 중 자체 루프가 끼어들지 않게)
  function targetFps(phase) {
    if (testFrozen) { return 0; }
    if (phase === 'playing') { return isPowerSave() ? 30 : 60; }
    if (phase === 'menu' || phase === 'garage') {
      if (Date.now() - lastInputAt > 30000) { return 10; }   // 오래 손대지 않은 메뉴는 아주 천천히
      return isPowerSave() ? 20 : 30;                        // 메뉴 뒤 배경 주행은 30fps 면 충분
    }
    // paused / result: 화면 전환이 끝날 때까지만 그리고 멈춘다
    return performance.now() < settleUntil ? 30 : 0;
  }

  function applyQualityCaps() {
    if (Q.mode === 'low') { Q.min = 0; Q.max = 0; }
    else if (Q.mode === 'high') { Q.min = 2; Q.max = 2; }
    else { Q.min = 0; Q.max = 2; }
    if (isPowerSave()) { Q.max = Math.min(Q.max, 1); Q.min = Math.min(Q.min, Q.max); }
    if (Q.level > Q.max) { Q.level = Q.max; }
    if (Q.level < Q.min) { Q.level = Q.min; }
    if (DD.Render && DD.Render.setFxLevel) { DD.Render.setFxLevel(Q.level); }
  }

  function resetQualityWindow() {
    Q.n = 0; Q.miss = 0; Q.work = 0; Q.t = 0;
  }

  function adaptQuality(frameDt, workMs, fps) {
    if (DD.State.phase !== 'playing' || Q.min === Q.max) { resetQualityWindow(); return; }
    var target = 1000 / fps;
    Q.n++;
    Q.t += frameDt;
    Q.work += workMs;
    if (frameDt * 1000 > target * 1.45) { Q.miss++; }
    if (Q.t < 1) { return; }
    var missR = Q.miss / Q.n;
    var avgWork = Q.work / Q.n;
    var now = performance.now() / 1000;
    var bad = missR > 0.12 || avgWork > target * 0.6;
    var good = missR < 0.04 && avgWork < target * 0.3;
    Q.bad = bad ? Q.bad + 1 : 0;
    Q.lastWin = [Math.round(missR * 100), +avgWork.toFixed(1), Q.n];
    if (good) { Q.goodT += Q.t; } else { Q.goodT = 0; }
    if (Q.bad >= 2 && Q.level > Q.min && now - Q.lastChange > 2) {
      Q.level--;
      Q.log.push('down ' + Q.level + ' miss' + Math.round(missR * 100) + '% work' + avgWork.toFixed(1) + 'ms');
      if (now - Q.lastRaise < 15) { Q.raiseWait = Math.min(Q.raiseWait * 2, 64); }
      Q.lastChange = now;
      Q.goodT = 0;
      Q.bad = 0;
      applyQualityCaps();
    } else if (Q.goodT >= Q.raiseWait && Q.level < Q.max) {
      Q.level++;
      Q.log.push('up ' + Q.level);
      Q.lastRaise = now;
      Q.lastChange = now;
      Q.goodT = 0;
      applyQualityCaps();
    }
    resetQualityWindow();
  }

  // 한 화면: 쌓인 시간만큼 1/60초 스텝을 돌리고 한 번 그린다
  // 초근접 칼치기 순간의 짧은 슬로 모션: 스텝 길이는 그대로 두고, 다음 스텝 몇 개 중 하나씩을 건너뛴다.
  // 건너뛰는 수를 스텝 단위로 정하므로 화면 주사율과 상관없이 결과가 같다.
  var slowDebt = 0, slowPhase = 0;
  function frame(ts) {
    var t0 = performance.now();
    var dt = lastTs ? (ts - lastTs) / 1000 : 0;
    lastTs = ts;
    if (dt > 0.1) { dt = 0.1; }
    if (dt < 0) { dt = 0; }

    acc += dt;
    var steps = 0;
    while (acc >= STEP - STEP_SLACK && steps < MAX_STEPS) {
      if (slowDebt > 0 && (slowPhase++ & 1)) {
        slowDebt--;
        acc -= STEP;
        continue;
      }
      update(STEP);
      acc -= STEP;
      steps++;
    }
    if (acc > STEP) { acc = 0; }   // 너무 밀렸으면 버린다 (따라잡느라 더 느려지는 악순환 방지)

    fpsFrames++;
    fpsAccum += dt;
    if (fpsAccum >= 1) {
      DD.State.fps = Math.round(fpsFrames / fpsAccum);
      fpsFrames = 0;
      fpsAccum = 0;
    }

    if (ctx) {
      var drawDt = DD.State.phase === 'paused' ? 0 : steps * STEP;
      safeCall('Render.draw', function () {
        DD.Render.draw(ctx, drawDt);
      });
    }
    lastWork = performance.now() - t0;
    // 그리기 명령은 콜백이 끝난 뒤 페인트·커밋 단계에서 실제로 처리되므로, 메시지 하나를 보내
    // 그 단계가 끝난 시각까지를 '프레임 작업 시간'으로 잰다 (JS 시간만 재면 밤 조명 비용이 안 보인다)
    if (workPort) {
      workStart = t0;
      workPort.port2.postMessage(0);
    }
    return dt;
  }

  var workPort = null;
  var workStart = 0;
  var postWork = 0;
  try {
    workPort = new MessageChannel();
    workPort.port1.onmessage = function () { postWork = performance.now() - workStart; };
  } catch (e) { workPort = null; }

  // 한 번의 rAF 콜백 처리. 'idle' = 쉬는 화면이라 멈춤, 'early' = 목표 간격보다 일러서 건너뜀, 'drawn' = 그림
  // 한 번의 rAF 콜백 처리. ts = rAF 타임스탬프(그 프레임의 vsync 시각). 판정과 dt 모두 이 vsync 격자 위에서 한다.
  // 'idle' = 쉬는 화면이라 멈춤, 'early' = 목표 시각보다 이른 vsync 라 건너뜀, 'drawn' = 그림
  // (PixiJS Ticker maxFPS / Phaser TimeStep fps.limit 과 같은 방식: 이른 콜백은 아무 일도 하지 않고 넘긴다)
  function tick(ts) {
    var fps = targetFps(DD.State.phase);
    if (fps <= 0) { return 'idle'; }
    var interval = 1000 / fps;
    if (!lastTs) { nextDue = ts; }
    // 목표 시각에 가장 가까운 vsync 면 그린다 (90/144Hz 처럼 목표가 vsync 격자에 딱 안 맞아도 평균은 목표 fps)
    var tol = Math.max(FRAME_TOL, vsyncEst / 2 + 0.5);
    if (!noSkip && ts < nextDue - tol) { return 'early'; }
    nextDue += interval;
    if (nextDue < ts - interval) { nextDue = ts + interval; }   // 크게 밀렸으면 다시 맞춘다
    var dt = frame(ts);
    adaptQuality(dt, Math.max(lastWork, postWork), fps);
    if (ts - lastAudioCheck > 1000) {
      lastAudioCheck = ts;
      call('Audio', 'idleCheck', [DD.State.phase]);
    }
    return 'drawn';
  }

  // 다음 화면 요청. 기본은 rAF 를 바로 건다(정확한 vsync 격자). 목표까지 2.5 vsync 이상 남았을 때만
  // (메뉴 10~30fps, 절전 30fps 를 고주사율 화면에서) 타이머로 기다렸다가 목표 1.5 vsync 전부터 다시 rAF 를 건다.
  // 그만큼 '아무것도 안 하는 콜백'으로 메인 스레드를 깨우는 횟수가 줄어든다.
  function requestFrame() {
    if (!running || rafId || frameTimer) { return; }
    var untilDue = nextDue - performance.now();
    if (noSkip || calib > 0 || !lastTs || untilDue < vsyncEst * 2.5) {
      if (calib > 0) { calib--; }
      lastReqDirect = true;
      rafId = requestAnimationFrame(loop);
    } else {
      lastReqDirect = false;
      lastWasSkip = true;
      frameTimer = setTimeout(onFrameTimer, Math.max(0, Math.floor(untilDue - vsyncEst * 1.5)));
    }
  }

  function onFrameTimer() {
    frameTimer = 0;
    if (running && !rafId) { rafId = requestAnimationFrame(loop); }
  }

  function loop(ts) {
    rafId = 0;
    if (!running) { return; }
    var gap = ts - lastCbTs;
    // 바로 이어 요청한 콜백 사이 간격 = 화면 갱신 간격(의 배수). 가장 작은 값을 vsync 추정치로 쓴다
    // (조금씩 다시 늘려서, 한 번 잘못 잰 값에 묶이지 않게 한다)
    if (lastReqDirect && lastCbTs && gap > 3 && gap < 40) {
      vsyncEst = Math.min(vsyncEst * 1.02, gap);
      if (vsyncEst > 1000 / 30) { vsyncEst = 1000 / 30; }
    }
    if (noSkip && ts - noSkipAt > 120000) { noSkip = false; stallCount = 0; }
    if (lastWasSkip && lastCbTs && gap > 800 && gap < 1300 && !document.hidden && !noSkip) {
      if (ts - lastStallAt > 20000) { stallCount = 0; }
      lastStallAt = ts;
      stallCount++;
      if (stallCount >= 2) { noSkip = true; noSkipAt = ts; }
    }
    lastCbTs = ts;
    var r = tick(ts);
    if (r === 'idle') {
      goIdle();
      return;
    }
    lastWasSkip = r === 'early';
    requestFrame();
  }

  // 쉬는 상태: rAF 를 완전히 멈추고 0.5초마다 UI(토스트 시간 등)만 돌린다. 숨긴 탭에서는 이것도 멈춘다.
  function goIdle() {
    running = false;
    if (rafId) { cancelAnimationFrame(rafId); rafId = 0; }
    if (frameTimer) { clearTimeout(frameTimer); frameTimer = 0; }
    scheduleIdleTick();
  }

  function scheduleIdleTick() {
    if (idleTimer) { clearTimeout(idleTimer); idleTimer = 0; }
    if (document.hidden) { return; }
    idleTimer = setTimeout(idleTick, 500);
  }

  function idleTick() {
    idleTimer = 0;
    if (running) { return; }
    call('UI', 'update', [0.5]);
    call('Audio', 'idleCheck', [DD.State.phase]);
    if (targetFps(DD.State.phase) > 0) {
      wake(0);
    } else {
      scheduleIdleTick();
    }
  }

  function wake(settleMs) {
    if (settleMs) { settleUntil = Math.max(settleUntil, performance.now() + settleMs); }
    if (document.hidden) { return; }
    if (idleTimer) { clearTimeout(idleTimer); idleTimer = 0; }
    if (running) { return; }
    running = true;
    lastTs = 0;
    acc = 0;
    calib = 3;
    requestFrame();
  }

  function startLoop() {
    wake(1000);
  }

  function stopLoop() {
    running = false;
    if (rafId) {
      cancelAnimationFrame(rafId);
      rafId = 0;
    }
    if (frameTimer) { clearTimeout(frameTimer); frameTimer = 0; }
    if (idleTimer) { clearTimeout(idleTimer); idleTimer = 0; }
  }

  function setPowerSave(on) {
    powerSaveUser = !!on;
    applyQualityCaps();
    kickFrame();
  }

  // 목표 fps 가 바뀌었을 때: 기다리던 타이머를 버리고 곧바로 다음 화면을 잡는다 (흐른 시간은 그대로 반영)
  function kickFrame() {
    nextDue = 0;
    if (frameTimer) {
      clearTimeout(frameTimer);
      frameTimer = 0;
      if (running && !rafId) { rafId = requestAnimationFrame(loop); }
    }
  }

  // 출발할 때마다 설정을 다시 적용하므로, 모드가 그대로면 자동 조절로 배운 단계를 유지한다
  function setQualityMode(mode) {
    mode = (mode === 'low' || mode === 'high') ? mode : 'mid';
    if (mode !== Q.mode) {
      Q.mode = mode;
      Q.level = mode === 'low' ? 0 : 2;
      Q.raiseWait = 8;
    }
    applyQualityCaps();
  }

  // 배터리가 20% 이하이고 충전 중이 아니면 자동으로 절전 (크롬 계열만 지원, 없으면 무시)
  function watchBattery() {
    try {
      if (!navigator.getBattery) { return; }
      navigator.getBattery().then(function (b) {
        var upd = function () {
          var low = !b.charging && b.level <= 0.2;
          if (low !== batteryLow) {
            batteryLow = low;
            applyQualityCaps();
            if (DD.UI && DD.UI.refreshPowerNote) { DD.UI.refreshPowerNote(); }
          }
        };
        upd();
        b.addEventListener('levelchange', upd);
        b.addEventListener('chargingchange', upd);
      }).catch(function () {});
    } catch (e) { /* 지원 안 함 */ }
  }

  function perfInfo() {
    return {
      fxLevel: Q.level, qMode: Q.mode, qMin: Q.min, qMax: Q.max, raiseWait: Q.raiseWait,
      powerSave: isPowerSave(), powerSaveUser: powerSaveUser, batteryLow: batteryLow,
      targetFps: targetFps(DD.State.phase), looping: running, idleTimer: !!idleTimer,
      lastWorkMs: +lastWork.toFixed(2), postWorkMs: +postWork.toFixed(2),
      vsyncEst: +vsyncEst.toFixed(2), noSkip: noSkip, stalls: stallCount,
      qLog: Q.log.slice(-8), qWin: Q.lastWin
    };
  }

  // 시험용: 가짜 시각으로 화면 주사율 fps 를 흉내 내며 seconds 초를 돌린다 (난수 고정, 가속 유지, 무적).
  // 30/60/120Hz 에서 속도·거리·점수가 같은지 확인하는 데 쓴다.
  function simulate(seconds, hz, opts) {
    opts = opts || {};
    var S = DD.State;
    stopLoop();
    var realRandom = Math.random;
    var seed = 12345;
    Math.random = function () {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 4294967296;
    };
    var In = DD.Input;
    var held = { left: false, right: false, up: true, down: false, nitro: false };
    var stubs = {
      getState: function () { return held; },
      isAccel: function () { return held.up; },
      isBrake: function () { return held.down; },
      getSteer: function () { return (held.right ? 1 : 0) - (held.left ? 1 : 0); },
      isNitro: function () { return held.nitro; }
    };
    var real = {};
    if (In) {
      for (var k in stubs) {
        if (stubs.hasOwnProperty(k)) { real[k] = In[k]; if (typeof In[k] === 'function') { In[k] = stubs[k]; } }
      }
      In.getState = stubs.getState;
    }
    var savedPS = powerSaveUser;
    var savedFrozen = testFrozen;
    testFrozen = false;
    var savedVs = 0;
    powerSaveUser = !!opts.powerSave;
    var out = null;
    try {
      call('Bus', 'emit', ['race:start', null]);   // 실제 출발 버튼과 같은 순서 (교통·점수 초기화)
      startRun();
      S.invincible = 9999;
      lastTs = 0; acc = 0; nextDue = 0;
      savedVs = vsyncEst;
      vsyncEst = 1000 / hz;          // 흉내 내는 화면의 vsync 간격
      var ts = 1000, rendered = 0, n = Math.round(seconds * hz);
      var t0 = S.time;
      for (var i = 0; i <= n; i++) {
        var before = fpsFrames;
        tick(ts);
        if (fpsFrames !== before) { rendered++; }
        if (i === Math.round(n / 2)) { held.right = true; }
        if (i === Math.round(n * 0.6)) { held.right = false; }
        if (i === Math.round(n * 0.7)) { held.nitro = true; }
        ts += 1000 / hz;
      }
      out = {
        hz: hz, powerSave: !!opts.powerSave, rendered: rendered,
        steps: Math.round((S.time - t0) / STEP), time: +S.time.toFixed(4),
        speed: +S.speed.toFixed(4), distance: +S.distance.toFixed(4),
        score: Math.round(S.score), playerX: +S.playerX.toFixed(4), nitro: +S.nitro.toFixed(3)
      };
    } finally {
      Math.random = realRandom;
      if (In) { for (var k2 in real) { if (real.hasOwnProperty(k2)) { In[k2] = real[k2]; } } }
      powerSaveUser = savedPS;
      testFrozen = savedFrozen;
      if (savedVs) { vsyncEst = savedVs; }
      S.invincible = 0;
      setState('menu');
      wake(1000);
    }
    return out;
  }

  function isTouchDevice() {
    return ('ontouchstart' in window) ||
      (navigator.maxTouchPoints > 0);
  }

  function onOrientation() {
    if (DD.State.phase !== 'playing') { return; }
    if (!isTouchDevice()) { return; }
    if (window.innerHeight > window.innerWidth) {
      pause();
    }
  }

  function onVisibility() {
    if (document.hidden) {
      hiddenAt = Date.now();
      if (DD.State.phase === 'playing') {
        pause();
      }
      // 숨긴 탭: rAF·타이머·오디오 모두 멈춘다
      stopLoop();
      call('Audio', 'suspend', []);
    } else {
      hiddenAt = 0;
      if (DD.State.phase !== 'paused') { call('Audio', 'resume', []); }
      lastInputAt = Date.now();
      wake(1000);
    }
  }

  function onUserInput() {
    lastInputAt = Date.now();
    if (!running) { wake(400); }
  }

  function addSavedCoins(n) {
    var amt = Math.round(n || 0);
    var Save = DD.Save;
    if (Save && typeof Save.addCoins === 'function') {
      Save.addCoins(amt);
      return;
    }
    if (DD.save && typeof DD.save.coins === 'number') {
      DD.save.coins = Math.round(DD.save.coins + amt);
      if (Save && typeof Save.save === 'function') { Save.save(); }
    }
  }

  function buildTest() {
    var S = DD.State;
    return {
      giveCoins: function (n) {
        if (S.phase === 'playing') {
          S.coins = Math.round(S.coins + (n || 0));
        } else {
          addSavedCoins(n);
        }
      },
      setDistance: function (m) {
        S.distance = m || 0;
      },
      spawnCar: function (laneX, dz) {
        call('Traffic', 'spawnCar', [laneX, dz]);
      },
      setSpeed: function (kmh) {
        S.speed = kmh || 0;
      },
      crash: function () {
        if (DD.Player && typeof DD.Player.onCrash === 'function') {
          DD.Player.onCrash({ kind: 'major' });
        } else {
          call('Bus', 'emit', ['crash', { kind: 'major' }]);
        }
      },
      god: function (on) {
        S.invincible = on ? 9999 : 0;
      },
      // 터널·다리 시험: 다음 터널/다리 입구 60m 앞으로 순간 이동 (옮긴 거리 m, 실패 -1)
      jumpTunnel: function () { return DD.Road && DD.Road.jumpToStructure ? DD.Road.jumpToStructure('tunnel') : -1; },
      jumpBridge: function () { return DD.Road && DD.Road.jumpToStructure ? DD.Road.jumpToStructure('bridge') : -1; },
      structures: function () { return DD.Road && DD.Road.structuresAhead ? DD.Road.structuresAhead() : []; },
      get inTunnel() { return !!S.inTunnel; },
      get onBridge() { return !!S.onBridge; }
    };
  }

  // ?test=1&jump=tunnel (또는 bridge): 판이 시작되고 0.8초 뒤 다음 터널/다리 앞으로 옮긴다
  function autoJump() {
    var m = /[?&]jump=(tunnel|bridge)/.exec(window.location.search);
    if (!m) { return; }
    var kind = m[1];
    call('Bus', 'on', ['race:start', function () {
      setTimeout(function () {
        if (DD.State.phase === 'playing' && DD.Road && DD.Road.jumpToStructure) { DD.Road.jumpToStructure(kind); }
      }, 800);
    }]);
  }

  function buildHook() {
    var S = DD.State;
    var hook = {
      get state() { return S.phase; },
      get speed() { return S.speed; },
      get distance() { return S.distance; },
      get score() { return S.score; },
      get combo() { return S.combo; },
      get coins() { return S.coins; },
      get nitro() { return S.nitro; },
      get durability() { return S.durability; },
      get crashes() { return S.crashes; },
      get lanes() { return S.laneCount; },
      get region() { return S.region; },
      get mood() { return S.mood; },
      get playerX() { return S.playerX; },
      get carId() { return DD.State.carId || 'car_01'; },
      get fps() { return S.fps; },
      get closePasses() { return S.closePasses; },
      get traffic() { return S.trafficCount; }
    };
    if (window.location.search.indexOf('test=1') !== -1) {
      hook.test = buildTest();
      autoJump();
    }
    return hook;
  }

  function init() {
    initModules();
    call('Bus', 'on', ['assets:ready', function () {
      setState('menu');
      startLoop();
    }]);
    call('Bus', 'on', ['pass:close', function (p) {
      var S = DD.State;
      if (p && p.level === 'super' && S.speed > (S.carMaxSpeed || 200) * 0.8 && !reduceMotionPref()) {
        slowDebt = 6; slowPhase = 0;      // 약 0.2초 동안 0.6배 속도
      }
    }]);
    call('Bus', 'on', ['race:end', function () {
      setState('result');
    }]);
    if (DD.Input && typeof DD.Input.onPause === 'function') {
      DD.Input.onPause(function () {
        DD.Main.togglePause();
      });
    }
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('pointerdown', onUserInput, { passive: true });
    window.addEventListener('keydown', onUserInput, { passive: true });
    window.addEventListener('touchstart', onUserInput, { passive: true });
    window.addEventListener('pagehide', function () { call('Audio', 'suspend', []); });
    applyQualityCaps();
    watchBattery();
    window.addEventListener('resize', onOrientation);
    window.addEventListener('orientationchange', onOrientation);
    window.__race = buildHook();
    if (DD.Assets && DD.Assets.ready) {
      setState('menu');
      startLoop();
    }
  }

  DD.Main = {
    init: init,
    setState: setState,
    loop: loop,
    startRun: startRun,
    pause: pause,
    resume: resume,
    togglePause: togglePause,
    setPowerSave: setPowerSave,
    isPowerSave: isPowerSave,
    setQualityMode: setQualityMode,
    perfInfo: perfInfo,
    simulate: simulate,
    freeze: function (on) { testFrozen = !!on; if (!on) { wake(1000); } },
    wake: wake
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
