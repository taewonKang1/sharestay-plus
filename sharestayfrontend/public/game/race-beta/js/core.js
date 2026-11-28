(function () {
  'use strict';

  window.DD = window.DD || {};

  var State = {
    phase: 'menu',
    time: 0,
    distance: 0,
    speed: 0,
    score: 0,
    coins: 0,
    combo: 0,
    maxCombo: 0,
    nitro: 0,
    durability: 100,
    crashes: 0,
    invincible: 0,
    playerX: 0,
    playerZ: 0,
    laneCount: 3,
    region: 'city',
    mood: 'day',
    fps: 60,
    closePasses: 0,
    trafficCount: 0,
    dailyChallenge: null,
    input: {
      left: false,
      right: false,
      up: false,
      down: false,
      nitro: false
    }
  };

  State.reset = function () {
    State.phase = 'menu';
    State.time = 0;
    State.distance = 0;
    State.speed = 0;
    State.score = 0;
    State.coins = 0;
    State.combo = 0;
    State.maxCombo = 0;
    State.nitro = 0;
    State.durability = 100;
    State.crashes = 0;
    State.invincible = 0;
    State.playerX = 0;
    State.playerZ = 0;
    State.laneCount = 3;
    State.region = 'city';
    State.mood = 'day';
    State.fps = 60;
    State.closePasses = 0;
    State.trafficCount = 0;
    State.dailyChallenge = null;
    State.input.left = false;
    State.input.right = false;
    State.input.up = false;
    State.input.down = false;
    State.input.nitro = false;
  };

  var listeners = {};

  var Bus = {
    on: function (name, fn) {
      if (!listeners[name]) {
        listeners[name] = [];
      }
      listeners[name].push(fn);
    },
    off: function (name, fn) {
      var arr = listeners[name];
      if (!arr) {
        return;
      }
      var i = arr.indexOf(fn);
      if (i !== -1) {
        arr.splice(i, 1);
      }
    },
    emit: function (name, payload) {
      var arr = listeners[name];
      if (!arr) {
        return;
      }
      for (var i = 0; i < arr.length; i++) {
        try {
          arr[i](payload);
        } catch (err) {
          console.error('Bus listener error for "' + name + '":', err);
        }
      }
    }
  };

  var Utils = {
    clamp: function (val, min, max) {
      return val < min ? min : (val > max ? max : val);
    },
    lerp: function (a, b, t) {
      return a + (b - a) * t;
    },
    rand: function (min, max) {
      return min + Math.random() * (max - min);
    },
    randInt: function (min, max) {
      return Math.floor(min + Math.random() * (max - min + 1));
    },
    pick: function (arr) {
      return arr[Math.floor(Math.random() * arr.length)];
    },
    fmt: function (n) {
      return Math.round(n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ',');
    },
    easeOut: function (t) {
      return 1 - (1 - t) * (1 - t);
    },
    dist2D: function (x1, y1, x2, y2) {
      var dx = x2 - x1;
      var dy = y2 - y1;
      return Math.sqrt(dx * dx + dy * dy);
    }
  };

  DD.State = State;
  DD.Bus = Bus;
  DD.Utils = Utils;

  DD.Core = {
    init: function () {
      State.reset();
    }
  };

})();
