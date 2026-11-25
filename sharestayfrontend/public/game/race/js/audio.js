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
  var engineLfo = null;
  var engineLfoGain = null;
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
    for (var i = 0; i < len; i++) {
      data[i] = Math.random() * 2 - 1;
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

  function startEngine() {
    if (engineOn || !ctx) { return; }
    engineOsc = ctx.createOscillator();
    engineOsc.type = 'sawtooth';
    engineOsc.frequency.value = 60;

    engineOsc2 = ctx.createOscillator();
    engineOsc2.type = 'square';
    engineOsc2.frequency.value = 30;

    engineFilter = ctx.createBiquadFilter();
    engineFilter.type = 'lowpass';
    engineFilter.frequency.value = 400;
    engineFilter.Q.value = 2;

    engineLfo = ctx.createOscillator();
    engineLfo.type = 'sine';
    engineLfo.frequency.value = 8;
    engineLfoGain = ctx.createGain();
    engineLfoGain.gain.value = 15;

    engineLfo.connect(engineLfoGain);
    engineLfoGain.connect(engineOsc.frequency);

    engineOsc.connect(engineFilter);
    engineOsc2.connect(engineFilter);
    engineFilter.connect(engineGain);

    engineOsc.start();
    engineOsc2.start();
    engineLfo.start();
    engineOn = true;
  }

  function stopEngine() {
    if (!engineOn) { return; }
    safe(function () {
      engineGain.gain.setTargetAtTime(0, ctx.currentTime, 0.1);
      var t = ctx.currentTime + 0.3;
      engineOsc.stop(t);
      engineOsc2.stop(t);
      engineLfo.stop(t);
    });
    engineOn = false;
    engineOsc = null;
    engineOsc2 = null;
    engineFilter = null;
    engineLfo = null;
    engineLfoGain = null;
  }

  function updateEngine(speed) {
    if (!engineOn || !ctx) { return; }
    // 오토메이션 이벤트가 프레임마다 쌓이지 않도록 약 15Hz 로만 갱신
    if ((engineTick++ & 3) !== 0 && Math.abs(speed - engineSpeed) < 8) { return; }
    engineSpeed = speed;
    var t = ctx.currentTime;
    var norm = Math.min(1, speed / 350);
    var freq = 55 + norm * 220;
    var freq2 = 27 + norm * 110;
    var filterFreq = 300 + norm * 2500;
    var gainVal = 0.04 + norm * 0.12;

    engineOsc.frequency.setTargetAtTime(freq, t, 0.08);
    engineOsc2.frequency.setTargetAtTime(freq2, t, 0.08);
    engineFilter.frequency.setTargetAtTime(filterFreq, t, 0.1);
    engineGain.gain.setTargetAtTime(gainVal, t, 0.1);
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

  function playWhoosh() {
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
    g.connect(sfxGain);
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
        if (payload && payload.level === 'super') {
          playChing();
        } else {
          playWhoosh();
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
