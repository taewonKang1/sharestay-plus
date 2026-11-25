(function () {
  'use strict';

  var DD = window.DD;
  if (!DD) { return; }

  var canvas = document.getElementById('game-canvas');
  var ctx = canvas ? canvas.getContext('2d') : null;

  var lastTs = 0;
  var fpsFrames = 0;
  var fpsAccum = 0;
  var rafId = 0;
  var running = false;
  var errors = {};
  var hiddenAt = 0;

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
  }

  function resume() {
    if (DD.State.phase !== 'paused') { return; }
    lastTs = 0;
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

  function loop(ts) {
    rafId = requestAnimationFrame(loop);
    if (!lastTs) { lastTs = ts; }
    var dt = (ts - lastTs) / 1000;
    lastTs = ts;
    if (dt > 0.05) { dt = 0.05; }
    if (dt < 0) { dt = 0; }

    fpsFrames++;
    fpsAccum += dt;
    if (fpsAccum >= 1) {
      DD.State.fps = Math.round(fpsFrames / fpsAccum);
      fpsFrames = 0;
      fpsAccum = 0;
    }

    update(dt);

    if (ctx) {
      safeCall('Render.draw', function () {
        DD.Render.draw(ctx);
      });
    }
  }

  function startLoop() {
    if (running) { return; }
    running = true;
    lastTs = 0;
    rafId = requestAnimationFrame(loop);
  }

  function stopLoop() {
    running = false;
    if (rafId) {
      cancelAnimationFrame(rafId);
      rafId = 0;
    }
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
    } else {
      hiddenAt = 0;
    }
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
      }
    };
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
    }
    return hook;
  }

  function init() {
    initModules();
    call('Bus', 'on', ['assets:ready', function () {
      setState('menu');
      startLoop();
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
    togglePause: togglePause
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
