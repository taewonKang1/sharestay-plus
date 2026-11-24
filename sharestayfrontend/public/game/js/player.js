(function () {
  'use strict';

  var DD = window.DD;
  if (!DD) {
    return;
  }

  var Player = {};
  var RADIUS = 0.25;
  var BASE_SPEED = 3.0;
  var RUN_MUL = 1.5;
  var DASH_MUL = 3.0;
  var DASH_TIME = 0.2;
  var DASH_CD = 2.0;
  var LOOK_SENS = 0.0025;
  var TURN_SPEED = 2.6;
  var HEAL_PER_SEC = 5.0;
  var INTERACT_RANGE = 1.2;
  var MAX_HP = 100;

  var bob = 0;
  var bobPhase = 0;
  var hurtT = 0;
  var dashT = 0;
  var dashCd = 0;
  var dead = false;
  var healAcc = 0;
  var interactHeld = false;
  var lastInteract = null;
  var lastMove = { x: 0, y: 0 };
  var lastLook = { dx: 0, dy: 0 };

  function clamp(v, a, b) {
    if (v < a) {
      return a;
    }
    if (v > b) {
      return b;
    }
    return v;
  }

  function dist(x1, y1, x2, y2) {
    var dx = x2 - x1;
    var dy = y2 - y1;
    return Math.sqrt(dx * dx + dy * dy);
  }

  function normalizeAngle(a) {
    while (a > Math.PI) {
      a -= Math.PI * 2;
    }
    while (a < -Math.PI) {
      a += Math.PI * 2;
    }
    return a;
  }

  function solidAt(x, y) {
    var map = DD.Map;
    if (!map || typeof map.isSolid !== 'function') {
      return false;
    }
    return map.isSolid(x, y, 'player');
  }

  function moveAxis(axis, amount) {
    if (amount === 0) {
      return;
    }
    var px = DD.State.px;
    var py = DD.State.py;
    var nx = px;
    var ny = py;
    if (axis === 'x') {
      nx = px + amount;
    } else {
      ny = py + amount;
    }
    var minX = Math.floor(nx - RADIUS);
    var maxX = Math.floor(nx + RADIUS);
    var minY = Math.floor(ny - RADIUS);
    var maxY = Math.floor(ny + RADIUS);
    var blocked = false;
    for (var cx = minX; cx <= maxX; cx++) {
      for (var cy = minY; cy <= maxY; cy++) {
        if (solidAt(cx, cy)) {
          blocked = true;
          break;
        }
      }
      if (blocked) {
        break;
      }
    }
    if (!blocked) {
      if (axis === 'x') {
        DD.State.px = nx;
      } else {
        DD.State.py = ny;
      }
    }
  }

  function updateMovement(dt) {
    var input = DD.Input;
    var move = input.getMovement();
    var look = input.getLook();
    lastMove = move;
    lastLook = look;

    var dx = look.dx || 0;
    if (dx !== 0) {
      DD.State.dir += dx * LOOK_SENS;
    }

    var turn = look.turn || 0;
    if (turn !== 0) {
      DD.State.dir += turn * TURN_SPEED * dt;
    }

    DD.State.dir = normalizeAngle(DD.State.dir);

    var mx = move.x || 0;
    var my = move.y || 0;
    var len = Math.sqrt(mx * mx + my * my);
    if (len > 1) {
      mx = mx / len;
      my = my / len;
    }

    var speed = BASE_SPEED;
    if (input.run()) {
      speed = speed * RUN_MUL;
    }
    var stats = null;
    if (DD.Weapons && typeof DD.Weapons.getStats === 'function') {
      stats = DD.Weapons.getStats();
    }
    if (stats && stats.move) {
      speed = speed * (1 + stats.move);
    }
    if (dashT > 0) {
      speed = speed * DASH_MUL;
    }

    var dir = DD.State.dir;
    var fwdX = Math.cos(dir);
    var fwdY = Math.sin(dir);
    var rightX = -Math.sin(dir);
    var rightY = Math.cos(dir);
    var vx = (fwdX * (-my) + rightX * mx) * speed * dt;
    var vy = (fwdY * (-my) + rightY * mx) * speed * dt;

    moveAxis('x', vx);
    moveAxis('y', vy);

    var moving = (mx !== 0 || my !== 0) && dashT <= 0;
    if (moving) {
      bobPhase += dt * 10;
      bob = Math.sin(bobPhase) * 0.05;
    } else {
      bobPhase += dt * 2;
      bob = Math.sin(bobPhase) * 0.01;
    }
  }

  function updateDash(dt) {
    if (dashT > 0) {
      dashT -= dt;
      if (dashT < 0) {
        dashT = 0;
      }
    }
    if (dashCd > 0) {
      dashCd -= dt;
      if (dashCd < 0) {
        dashCd = 0;
      }
    }
    var input = DD.Input;
    if (input.dash() && dashCd <= 0 && dashT <= 0) {
      dashT = DASH_TIME;
      dashCd = DASH_CD;
    }
  }

  function updateHeal(dt) {
    if (DD.State.phase !== 'day') {
      return;
    }
    if (dead) {
      return;
    }
    if (DD.State.hp >= DD.State.maxHp) {
      return;
    }
    healAcc += HEAL_PER_SEC * dt;
    if (healAcc >= 1) {
      var amt = Math.floor(healAcc);
      healAcc -= amt;
      Player.heal(amt);
    }
  }

  function findInteractTarget() {
    var px = DD.State.px;
    var py = DD.State.py;
    var best = null;
    var bestD = INTERACT_RANGE;

    var mounts = DD.Maps && DD.Maps.stages;
    if (mounts && mounts[DD.State.expansion]) {
      var stage = mounts[DD.State.expansion];
      var list = stage.mounts || [];
      for (var i = 0; i < list.length; i++) {
        var m = list[i];
        var d = dist(px, py, m.x + 0.5, m.y + 0.5);
        if (d < bestD) {
          bestD = d;
          best = { kind: 'mount', id: m.id };
        }
      }
    }

    var segs = DD.State.segments || [];
    for (var j = 0; j < segs.length; j++) {
      var s = segs[j];
      if (s.hp >= s.maxHp) {
        continue;
      }
      var cells = s.cells || [];
      for (var k = 0; k < cells.length; k++) {
        var c = cells[k];
        var d2 = dist(px, py, c[0] + 0.5, c[1] + 0.5);
        if (d2 < bestD) {
          bestD = d2;
          best = { kind: 'segment', id: s.id };
        }
      }
    }
    return best;
  }

  function updateInteract(dt) {
    var input = DD.Input;
    var held = input.isInteracting();
    if (held && !interactHeld) {
      var target = findInteractTarget();
      if (target) {
        if (target.kind === 'mount') {
          DD.Bus.emit('mount:select', { mountId: target.id });
        } else if (target.kind === 'segment') {
          DD.House.repairSegment(target.id);
          DD.Bus.emit('toast', { text: '수리 완료', duration: 1.5 });
        }
      }
    }
    interactHeld = held;
  }

  function updateHurt(dt) {
    if (hurtT > 0) {
      hurtT -= dt;
      if (hurtT < 0) {
        hurtT = 0;
      }
    }
  }

  function update(dt) {
    if (DD.State.state === 'menu' || DD.State.state === 'gameover' || DD.State.state === 'ending') {
      return;
    }
    if (DD.State.state === 'paused') {
      return;
    }
    if (DD.State.state === 'shop' || DD.State.state === 'house') {
      return;
    }
    if (dead) {
      updateHurt(dt);
      return;
    }

    updateMovement(dt);
    updateDash(dt);
    updateHeal(dt);
    updateInteract(dt);
    updateHurt(dt);
  }

  function init() {
    var stage = DD.Maps.stages[DD.State.expansion];
    var start = stage.playerStart;
    DD.State.px = start[0] + 0.5;
    DD.State.py = start[1] + 0.5;
    DD.State.dir = start[2];
    DD.State.maxHp = MAX_HP;
    DD.State.hp = MAX_HP;
    dead = false;
    bob = 0;
    bobPhase = 0;
    hurtT = 0;
    dashT = 0;
    dashCd = 0;
    healAcc = 0;
    interactHeld = false;
    lastInteract = null;
  }

  function takeDamage(dmg) {
    if (dead) {
      return;
    }
    DD.State.hp -= dmg;
    if (DD.State.hp < 0) {
      DD.State.hp = 0;
    }
    hurtT = 0.5;
    DD.Bus.emit('player:hurt', { damage: dmg, source: 'zombie' });
    if (DD.State.hp <= 0) {
      Player.die();
    }
  }

  function heal(amount) {
    if (dead) {
      return;
    }
    DD.State.hp += amount;
    if (DD.State.hp > DD.State.maxHp) {
      DD.State.hp = DD.State.maxHp;
    }
  }

  function die() {
    if (dead) {
      return;
    }
    dead = true;
    DD.State.hp = 0;
    DD.Bus.emit('player:down', {});
  }

  function revive() {
    dead = false;
    DD.State.hp = DD.State.maxHp;
    DD.State.px = DD.Maps.stages[DD.State.expansion].playerStart[0] + 0.5;
    DD.State.py = DD.Maps.stages[DD.State.expansion].playerStart[1] + 0.5;
    DD.State.dir = DD.Maps.stages[DD.State.expansion].playerStart[2];
    DD.Bus.emit('player:revive', {});
  }

  Player.init = init;
  Player.update = update;
  Player.takeDamage = takeDamage;
  Player.heal = heal;
  Player.die = die;
  Player.revive = revive;

  DD.State.bob = 0;
  DD.State.hurtT = 0;
  Object.defineProperty(DD.State, 'bob', {
    get: function () {
      return bob;
    },
    set: function (v) {
      bob = v;
    }
  });
  Object.defineProperty(DD.State, 'hurtT', {
    get: function () {
      return hurtT;
    },
    set: function (v) {
      hurtT = v;
    }
  });

  DD.Player = Player;
})();
