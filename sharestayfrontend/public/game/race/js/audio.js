(function () {
  'use strict';

  var DD = window.DD = window.DD || {};
  if (DD.Audio) { return; }

  var ctx = null;
  var masterGain = null;
  var sfxGain = null;
  var engineGain = null;
  var engineOsc = null;
  var engineOsc2 = null;
  var engineFilter = null;
  var engineOn = false;
  var engineSpeed = 0;
  var nitroOn = false;
  var nitroGain = null;
  var nitroOsc = null;
  var nitroFilter = null;
  var volume = 0.8;
  var muted = false;
  var started = false;
  var noiseBuffer = null;
  var lastErr = '';
  var _sfxCache = {};
  // 전력 관리: 쉬는 화면·일시정지·탭 숨김에서는 AudioContext 를 멈춘다 (Phaser WebAudioSoundManager, Howler autoSuspend 참고)
  var lastSoundAt = 0;
  var holdSuspended = false;     // 일시정지·숨김 동안 강제로 멈춤
  var engineTick = 0;

  function safe(fn) {
    try {
      fn();
    } catch (e) {
      if (lastErr !== String(e)) {
        lastErr = String(e);
        console.error('[audio]', e);
      }
    }
  }

  function ensureCtx() {
    if (ctx) { return true; }
    var AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) { return false; }
    ctx = new AC();
    masterGain = ctx.createGain();
    masterGain.gain.value = muted ? 0 : volume;
    masterGain.connect(ctx.destination);

    sfxGain = ctx.createGain();
    sfxGain.gain.value = 1.0;
    sfxGain.connect(masterGain);

    engineGain = ctx.createGain();
    engineGain.gain.value = 0;
    engineGain.connect(masterGain);

    noiseBuffer = makeNoise();
    return true;
  }

  function makeNoise() {
    var len = Math.floor(ctx.sampleRate * 1.5);
    var buf = ctx.createBuffer(1, len, ctx.sampleRate);
    var data = buf.getChannelData(0);
    var ns = 777;   // 자체 난수 (시뮬레이션 난수열을 건드리지 않게)
    for (var i = 0; i < len; i++) {
      ns = (Math.imul(ns, 1664525) + 1013904223) | 0;
      data[i] = ((ns >>> 0) / 4294967296) * 2 - 1;
    }
    return buf;
  }

  function resume() {
    holdSuspended = false;
    markSound();
  }

  function markSound() {
    lastSoundAt = Date.now();
    if (!holdSuspended && started && ctx && ctx.state === 'suspended') {
      ctx.resume().catch(function () {});
    }
  }

  function suspend() {
    holdSuspended = true;
    if (ctx && ctx.state === 'running') {
      ctx.suspend().catch(function () {});
    }
  }

  // 메인 루프 대신 저빈도 타이머에서 부른다: 소리 없는 쉬는 화면이 3초 넘으면 오디오 스레드를 멈춘다
  function idleCheck(phase) {
    if (!ctx || ctx.state !== 'running') { return; }
    if (phase === 'playing' && !holdSuspended) { return; }
    if (Date.now() - lastSoundAt > 3000) {
      ctx.suspend().catch(function () {});
    }
  }

  function state() {
    return ctx ? ctx.state : 'none';
  }

  // ===== 엔진음 (2026-11 R7): 속도 → 단수·RPM → 배음 합성 =====
  // 6단 변속을 흉내 낸다 (단마다 2500→7000rpm, 올려 넣을 때 0.15초 소리가 꺼지며 회전수가 떨어짐).
  // 기본음 = rpm/60 × 기통수/2. 톱니파(기본) + 사각파(반 옥타브 아래) + 톱니파(2배, 약하게)를 저역 통과 필터에 넣고,
  // 밟고 있을수록(부하) 필터가 열리고 약한 찌그러짐(waveshaper)과 흡기 잡음이 섞인다. 매개변수는 약 15Hz 로만 바꾼다.
  // 참고: engine-sound-generator(Antonio-R1, MIT)의 '회전수 → 폭발 주기' 아이디어. 코드는 새로 작성 (WebAudio 합성만).
  var GEAR_TOP = [0.17, 0.31, 0.47, 0.63, 0.81, 1.0];
  var RPM_IDLE = 900, RPM_LOW = 2500, RPM_RED = 7000;
  var CYL = { car_01: 4, car_02: 4, car_03: 4, car_04: 6, car_05: 6, car_06: 8, car_07: 8, car_08: 8 };
  var engineOsc3 = null, engineShaper = null, engineNoise = null, engineNoiseFilter = null, engineNoiseGain = null, engineMix = null;
  var gear = 0, rpm = RPM_IDLE, shiftDip = 0, lastEngSpeed = 0, lastEngT = 0, engineLoad = 0;

  function makeDriveCurve() {
    var n = 256, c = new Float32Array(n);
    for (var i = 0; i < n; i++) { var x = i / (n - 1) * 2 - 1; c[i] = Math.tanh(x * 2.2); }
    return c;
  }

  function startEngine() {
    if (engineOn || !ctx) { return; }
    var lite = !!(DD.Main && DD.Main.isPowerSave && DD.Main.isPowerSave());
    engineMix = ctx.createGain();
    engineMix.gain.value = 1;
    engineOsc = ctx.createOscillator();
    engineOsc.type = 'sawtooth';
    engineOsc.frequency.value = 40;
    engineOsc2 = ctx.createOscillator();
    engineOsc2.type = 'square';
    engineOsc2.frequency.value = 20;
    var g2 = ctx.createGain(); g2.gain.value = lite ? 0 : 0.45;
    engineFilter = ctx.createBiquadFilter();
    engineFilter.type = 'lowpass';
    engineFilter.frequency.value = 400;
    engineFilter.Q.value = 3;
    engineShaper = ctx.createWaveShaper();
    engineShaper.curve = makeDriveCurve();
    engineOsc.connect(engineMix);
    engineOsc2.connect(g2); g2.connect(engineMix);
    if (!lite) {
      engineOsc3 = ctx.createOscillator();
      engineOsc3.type = 'sawtooth';
      engineOsc3.frequency.value = 80;
      var g3 = ctx.createGain(); g3.gain.value = 0.18;
      engineOsc3.connect(g3); g3.connect(engineMix);
      // 흡기 잡음 (밟을 때만 들린다)
      if (noiseBuffer) {
        engineNoise = ctx.createBufferSource();
        engineNoise.buffer = noiseBuffer;
        engineNoise.loop = true;
        engineNoiseFilter = ctx.createBiquadFilter();
        engineNoiseFilter.type = 'bandpass';
        engineNoiseFilter.frequency.value = 600;
        engineNoiseFilter.Q.value = 1.5;
        engineNoiseGain = ctx.createGain();
        engineNoiseGain.gain.value = 0;
        engineNoise.connect(engineNoiseFilter);
        engineNoiseFilter.connect(engineNoiseGain);
        engineNoiseGain.connect(engineGain);
        engineNoise.start();
      }
    }
    engineMix.connect(engineShaper);
    engineShaper.connect(engineFilter);
    engineFilter.connect(engineGain);
    engineOsc.start();
    engineOsc2.start();
    if (engineOsc3) engineOsc3.start();
    gear = 0; rpm = RPM_IDLE; shiftDip = 0; lastEngSpeed = 0; lastEngT = ctx.currentTime;
    engineOn = true;
  }

  function stopEngine() {
    if (!engineOn) { return; }
    safe(function () {
      engineGain.gain.setTargetAtTime(0, ctx.currentTime, 0.1);
      var t = ctx.currentTime + 0.3;
      engineOsc.stop(t);
      engineOsc2.stop(t);
      if (engineOsc3) engineOsc3.stop(t);
      if (engineNoise) engineNoise.stop(t);
    });
    engineOn = false;
    engineOsc = null;
    engineOsc2 = null;
    engineOsc3 = null;
    engineNoise = null;
    engineNoiseFilter = null;
    engineNoiseGain = null;
    engineFilter = null;
    engineShaper = null;
    engineMix = null;
  }

  // 속도(km/h) → 단수와 회전수. 올려 넣으면 true
  function gearbox(speed, top) {
    var up = false;
    var g = gear;
    while (g < GEAR_TOP.length - 1 && speed > GEAR_TOP[g] * top * 0.98) { g++; }
    while (g > 0 && speed < GEAR_TOP[g - 1] * top * 0.88) { g--; }
    if (g > gear) up = true;
    gear = g;
    var lo = g === 0 ? 0 : GEAR_TOP[g - 1] * top;
    var hi = GEAR_TOP[g] * top;
    var t = (speed - lo) / Math.max(1, hi - lo);
    if (t < 0) t = 0;
    var r = g === 0 ? RPM_IDLE + t * (RPM_RED - RPM_IDLE) : RPM_LOW + t * (RPM_RED - RPM_LOW);
    if (r > RPM_RED * 1.08) r = RPM_RED * 1.08;   // 니트로로 최고속도를 넘으면 레드존 근처에서 머문다
    rpm = r;
    return up;
  }

  function updateEngine(speed) {
    if (!engineOn || !ctx) { return; }
    // 오토메이션 이벤트가 프레임마다 쌓이지 않도록 약 15Hz 로만 갱신
    if ((engineTick++ & 3) !== 0) { return; }
    var t = ctx.currentTime;
    var dtA = Math.max(0.001, t - lastEngT);
    lastEngT = t;
    var accel = (speed - lastEngSpeed) / dtA;     // km/h per s
    lastEngSpeed = speed;
    engineSpeed = speed;
    var load = accel > 3 ? 1 : accel < -3 ? 0 : 0.35;
    engineLoad += (load - engineLoad) * 0.4;
    var top = (DD.State && DD.State.carMaxSpeed) || 200;
    var up = gearbox(speed, top);
    var cyl = CYL[(DD.State && DD.State.carId) || 'car_01'] || 4;
    var f = rpm / 60 * cyl / 2;
    if (up) {
      // 변속: 잠깐 소리가 꺼지며 회전수가 떨어진다
      engineGain.gain.cancelScheduledValues(t);
      engineGain.gain.setValueAtTime(engineGain.gain.value, t);
      engineGain.gain.linearRampToValueAtTime(0.02, t + 0.05);
      shiftDip = t + 0.15;
    }
    engineOsc.frequency.setTargetAtTime(f, t, up ? 0.02 : 0.06);
    engineOsc2.frequency.setTargetAtTime(f / 2, t, up ? 0.02 : 0.06);
    if (engineOsc3) engineOsc3.frequency.setTargetAtTime(f * 2, t, 0.06);
    var rn = (rpm - RPM_IDLE) / (RPM_RED - RPM_IDLE);
    engineFilter.frequency.setTargetAtTime((250 + engineLoad * 1800 + rn * 1400) * (inTunnel ? 0.72 : 1), t, 0.08);
    var gainVal = speed < 1 ? 0.04 : 0.05 + rn * 0.05 + engineLoad * 0.04;
    if (t >= shiftDip) engineGain.gain.setTargetAtTime(gainVal, t, 0.06);
    else engineGain.gain.setTargetAtTime(gainVal, shiftDip, 0.05);
    if (engineNoiseGain) {
      engineNoiseFilter.frequency.setTargetAtTime(400 + f * 4, t, 0.1);
      engineNoiseGain.gain.setTargetAtTime(0.025 * engineLoad * (0.4 + rn), t, 0.1);
    }
  }

  function startNitro() {
    if (nitroOn || !ctx) { return; }
    nitroOsc = ctx.createOscillator();
    nitroOsc.type = 'sawtooth';
    nitroOsc.frequency.value = 80;

    nitroFilter = ctx.createBiquadFilter();
    nitroFilter.type = 'lowpass';
    nitroFilter.frequency.value = 600;

    nitroGain = ctx.createGain();
    nitroGain.gain.value = 0;

    nitroOsc.connect(nitroFilter);
    nitroFilter.connect(nitroGain);
    nitroGain.connect(masterGain);

    nitroOsc.start();
    var t = ctx.currentTime;
    nitroGain.gain.setTargetAtTime(0.15, t, 0.1);
    nitroFilter.frequency.setTargetAtTime(1500, t, 0.3);
    nitroOsc.frequency.setTargetAtTime(120, t, 0.5);
    nitroOn = true;
  }

  function stopNitro() {
    if (!nitroOn) { return; }
    safe(function () {
      var t = ctx.currentTime;
      nitroGain.gain.setTargetAtTime(0, t, 0.2);
      nitroOsc.stop(t + 0.5);
    });
    nitroOn = false;
    nitroOsc = null;
    nitroFilter = null;
    nitroGain = null;
  }

  function playSweep(dur, freqStart, freqEnd, vol) {
    if (!ctx) { return; }
    var t = ctx.currentTime;
    var osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(freqStart, t);
    osc.frequency.exponentialRampToValueAtTime(Math.max(1, freqEnd), t + dur);
    var g = ctx.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    osc.connect(g);
    g.connect(sfxGain);
    osc.start(t);
    osc.stop(t + dur + 0.05);
  }

  function playNoiseBurst(dur, vol, filterFreq) {
    if (!ctx || !noiseBuffer) { return; }
    var t = ctx.currentTime;
    var src = ctx.createBufferSource();
    src.buffer = noiseBuffer;
    var filt = ctx.createBiquadFilter();
    filt.type = 'lowpass';
    filt.frequency.value = filterFreq;
    var g = ctx.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    src.connect(filt);
    filt.connect(g);
    g.connect(sfxGain);
    src.start(t);
    src.stop(t + dur + 0.05);
  }

  function playCoin() {
    if (!ctx) { return; }
    var t = ctx.currentTime;
    var osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(1200, t);
    osc.frequency.setValueAtTime(1800, t + 0.05);
    var g = ctx.createGain();
    g.gain.setValueAtTime(0.15, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.15);
    osc.connect(g);
    g.connect(sfxGain);
    osc.start(t);
    osc.stop(t + 0.2);
  }

  function playClick() {
    if (!ctx) { return; }
    var t = ctx.currentTime;
    var osc = ctx.createOscillator();
    osc.type = 'square';
    osc.frequency.value = 800;
    var g = ctx.createGain();
    g.gain.setValueAtTime(0.1, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.05);
    osc.connect(g);
    g.connect(sfxGain);
    osc.start(t);
    osc.stop(t + 0.06);
  }

  // 지나간 차 쪽에서 들리게 좌우로 나눈다 (pan: -1 왼쪽 … 1 오른쪽)
  function playWhoosh(pan) {
    if (!ctx) { return; }
    var t = ctx.currentTime;
    var src = ctx.createBufferSource();
    src.buffer = noiseBuffer;
    var filt = ctx.createBiquadFilter();
    filt.type = 'bandpass';
    filt.frequency.setValueAtTime(400, t);
    filt.frequency.exponentialRampToValueAtTime(2000, t + 0.15);
    filt.Q.value = 3;
    var g = ctx.createGain();
    g.gain.setValueAtTime(0.2, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.2);
    src.connect(filt);
    filt.connect(g);
    if (pan && ctx.createStereoPanner) {
      var pn = ctx.createStereoPanner();
      pn.pan.value = pan;
      g.connect(pn);
      pn.connect(sfxGain);
    } else {
      g.connect(sfxGain);
    }
    src.start(t);
    src.stop(t + 0.25);
  }

  function playChing() {
    if (!ctx) { return; }
    var t = ctx.currentTime;
    var osc = ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(2500, t);
    osc.frequency.exponentialRampToValueAtTime(1000, t + 0.1);
    var g = ctx.createGain();
    g.gain.setValueAtTime(0.25, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.15);
    osc.connect(g);
    g.connect(sfxGain);
    osc.start(t);
    osc.stop(t + 0.2);
  }

  function playCrash() {
    if (!ctx) { return; }
    var t = ctx.currentTime;
    var src = ctx.createBufferSource();
    src.buffer = noiseBuffer;
    var filt = ctx.createBiquadFilter();
    filt.type = 'lowpass';
    filt.frequency.setValueAtTime(800, t);
    filt.frequency.exponentialRampToValueAtTime(100, t + 0.4);
    var g = ctx.createGain();
    g.gain.setValueAtTime(0.4, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.5);
    src.connect(filt);
    filt.connect(g);
    g.connect(sfxGain);
    src.start(t);
    src.stop(t + 0.6);

    var osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(60, t);
    osc.frequency.exponentialRampToValueAtTime(30, t + 0.3);
    var g2 = ctx.createGain();
    g2.gain.setValueAtTime(0.3, t);
    g2.gain.exponentialRampToValueAtTime(0.001, t + 0.4);
    osc.connect(g2);
    g2.connect(sfxGain);
    osc.start(t);
    osc.stop(t + 0.5);
  }

  function playGraze() {
    if (!ctx) { return; }
    var t = ctx.currentTime;
    var src = ctx.createBufferSource();
    src.buffer = noiseBuffer;
    var filt = ctx.createBiquadFilter();
    filt.type = 'lowpass';
    filt.frequency.value = 500;
    var g = ctx.createGain();
    g.gain.setValueAtTime(0.15, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.15);
    src.connect(filt);
    filt.connect(g);
    g.connect(sfxGain);
    src.start(t);
    src.stop(t + 0.2);
  }

  function playSFX(name) {
    safe(function () {
      if (!ctx || muted) { return; }
      markSound();
      switch (name) {
        case 'coin':
          playCoin();
          break;
        case 'click':
          playClick();
          break;
        case 'whoosh':
          playWhoosh();
          break;
        case 'ching':
          playChing();
          break;
        case 'crash':
          playCrash();
          break;
        case 'graze':
          playGraze();
          break;
        case 'nitro':
          startNitro();
          break;
        case 'nitro_end':
          stopNitro();
          break;
        default:
          break;
      }
    });
  }

  function playBGM(mood) {
    safe(function () {
      if (!ctx || muted) { return; }
      // BGM is handled by engine sound + ambient.
      // For now, engine sound serves as the primary audio feedback.
      // If mood changes, we could adjust engine character slightly.
      if (mood === 'night' || mood === 'rain') {
        if (engineFilter) {
          engineFilter.Q.value = 3;
        }
      } else {
        if (engineFilter) {
          engineFilter.Q.value = 2;
        }
      }
    });
  }

  function setVolume(v) {
    volume = Math.max(0, Math.min(1, v));
    if (masterGain) {
      masterGain.gain.value = muted ? 0 : volume;
    }
  }

  function onFirstInput() {
    if (started) { return; }
    started = true;
    safe(function () {
      ensureCtx();
      markSound();
    });
  }

  // 터널 울림: 엔진음을 짧은 되울림(지연 + 되먹임)으로 한 번 더 보낸다. 터널에 처음 들어갈 때 만들고(절전 모드면 안 만든다),
  // 바깥에서는 젖은 소리 크기를 0 으로 둔다. 엔진음도 조금 먹먹하게(저역 통과 주파수를 낮춤).
  var echoDelay = null, echoFb = null, echoWet = null, inTunnel = false;
  function tunnelSound(on) {
    inTunnel = on;
    if (!ctx || !engineGain) { return; }
    var lite = !!(DD.Main && DD.Main.isPowerSave && DD.Main.isPowerSave());
    if (on && !echoDelay && !lite) {
      echoDelay = ctx.createDelay(0.5);
      echoDelay.delayTime.value = 0.085;
      echoFb = ctx.createGain();
      echoFb.gain.value = 0.38;
      echoWet = ctx.createGain();
      echoWet.gain.value = 0;
      engineGain.connect(echoDelay);
      echoDelay.connect(echoFb);
      echoFb.connect(echoDelay);
      echoDelay.connect(echoWet);
      echoWet.connect(masterGain);
    }
    if (echoWet) { echoWet.gain.setTargetAtTime(on ? 0.55 : 0, ctx.currentTime, on ? 0.08 : 0.2); }
  }

  function onBusEvent(name, payload) {
    safe(function () {
      if (name === 'race:start') {
        onFirstInput();
        holdSuspended = false;
        markSound();
        // 엔진음은 달리는 동안에만 돌린다 (메뉴에서 소리 없이 발진기가 도는 일 방지, 두 번째 판부터 엔진음이 안 나던 문제도 해결)
        startEngine();
        if (engineOn) {
          engineGain.gain.setTargetAtTime(0.06, ctx.currentTime, 0.1);
        }
      } else if (name === 'race:end') {
        stopEngine();
        stopNitro();
      } else if (name === 'pass:close') {
        markSound();
        var pan = payload && payload.side ? payload.side * 0.7 : 0;
        playWhoosh(pan);
        if (payload && payload.level === 'super') {
          playChing();
        }
      } else if (name === 'crash') {
        markSound();
        if (payload && payload.kind === 'major') {
          playCrash();
        } else {
          playGraze();
        }
      } else if (name === 'item') {
        markSound();
        if (payload && payload.kind === 'coin') {
          playCoin();
        }
      } else if (name === 'nitro:start') {
        startNitro();
      } else if (name === 'nitro:end') {
        stopNitro();
      } else if (name === 'tunnel:enter' || name === 'tunnel:exit') {
        var on = name === 'tunnel:enter';
        if (DD.State && DD.State.phase === 'playing') {
          markSound();
          playWhoosh(0);
        }
        tunnelSound(on);
      } else if (name === 'mood:change') {
        if (payload && payload.mood) {
          playBGM(payload.mood);
        }
      }
    });
  }

  function update(dt) {
    safe(function () {
      if (!ctx || !engineOn) { return; }
      var speed = 0;
      if (DD.State && typeof DD.State.speed === 'number') {
        speed = DD.State.speed;
      }
      updateEngine(speed);
    });
  }

  function init() {
    safe(function () {
      ensureCtx();
      if (DD.Bus && typeof DD.Bus.on === 'function') {
        DD.Bus.on('race:start', onBusEvent);
        DD.Bus.on('race:end', onBusEvent);
        DD.Bus.on('pass:close', onBusEvent);
        DD.Bus.on('crash', onBusEvent);
        DD.Bus.on('item', onBusEvent);
        DD.Bus.on('nitro:start', onBusEvent);
        DD.Bus.on('nitro:end', onBusEvent);
        DD.Bus.on('mood:change', onBusEvent);
        DD.Bus.on('tunnel:enter', onBusEvent);
        DD.Bus.on('tunnel:exit', onBusEvent);
      }

      var onKey = function () { onFirstInput(); };
      var onTouch = function () { onFirstInput(); };
      window.addEventListener('keydown', onKey, { passive: true });
      window.addEventListener('touchstart', onTouch, { passive: true });
      window.addEventListener('mousedown', onKey, { passive: true });
    });
  }

  DD.Audio = {
    init: init,
    playBGM: playBGM,
    playSFX: playSFX,
    setVolume: setVolume,
    update: update,
    resume: resume,
    suspend: suspend,
    idleCheck: idleCheck,
    state: state
  };

})();
