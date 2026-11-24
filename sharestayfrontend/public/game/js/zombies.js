(function () {
  'use strict';

  var DD = window.DD;
  if (!DD) { DD = window.DD = {}; }
  if (!DD.State) { DD.State = {}; }
  if (!DD.State.zombies) { DD.State.zombies = []; }
  if (!DD.State.effects) { DD.State.effects = []; }
  if (!DD.State.projectiles) { DD.State.projectiles = []; }
  if (!DD.State.stats) { DD.State.stats = {}; }
  if (!DD.State.stats.killsPlayer) { DD.State.stats.killsPlayer = 0; }
  if (!DD.State.stats.killsTurret) { DD.State.stats.killsTurret = 0; }
  if (!DD.State.stats.bestCombo) { DD.State.stats.bestCombo = 0; }
  if (!DD.State.combo) { DD.State.combo = 0; }
  if (!DD.State.kills) { DD.State.kills = 0; }
  if (!DD.State.hp) { DD.State.hp = 100; }
  if (!DD.State.maxHp) { DD.State.maxHp = 100; }

  var Z = {
    _nextId: 1,
    _comboTimer: 0,
    _lastKillTime: -999,
    _time: 0,
    _flowTimer: 0,
    _remoteReloadBonus: 0,
    _turretSlowUntil: 0,
    _turretSlowMul: 1.0,
    _nanErrorLogged: false
  };

  function clamp(v, a, b) {
    if (v < a) { return a; }
    if (v > b) { return b; }
    return v;
  }

  function dist(x1, y1, x2, y2) {
    var dx = x2 - x1;
    var dy = y2 - y1;
    return Math.sqrt(dx * dx + dy * dy);
  }

  function rand(min, max) {
    return min + Math.random() * (max - min);
  }

  function getSpawnPoint() {
    var map = DD.Map;
    if (map && map._spawns && map._spawns.length) {
      var s = map._spawns;
      var p = s[Math.floor(Math.random() * s.length)];
      return { x: p[0] + 0.5 + rand(-0.3, 0.3), y: p[1] + 0.5 + rand(-0.3, 0.3) };
    }
    return { x: 1.5, y: 1.5 };
  }

  function isPlayerAlive() {
    return DD.State.hp > 0;
  }

  function hasLineOfSight(x1, y1, x2, y2) {
    var map = DD.Map;
    if (!map || !map.castRay) { return true; }
    var dx = x2 - x1;
    var dy = y2 - y1;
    var d = Math.sqrt(dx * dx + dy * dy);
    if (d < 0.01) { return true; }
    var angle = Math.atan2(dy, dx);
    var ray = map.castRay(x1, y1, angle, d);
    if (!ray) { return true; }
    return ray.dist >= d - 0.2;
  }

  function getTarget(z) {
    var map = DD.Map;
    if (!map) { return null; }

    if (isPlayerAlive()) {
      var pd = dist(z.x, z.y, DD.State.px, DD.State.py);
      if (pd <= 1.2 && hasLineOfSight(z.x, z.y, DD.State.px, DD.State.py)) {
        return { kind: 'player', id: 'player' };
      }
    }

    if (map.targetNear) {
      return map.targetNear(z.x, z.y);
    }

    var cx = Math.floor(z.x);
    var cy = Math.floor(z.y);
    var dirs = [[1, 0], [-1, 0], [0, 1], [0, -1]];
    for (var i = 0; i < 4; i++) {
      var nx = cx + dirs[i][0];
      var ny = cy + dirs[i][1];
      var segId = map.segmentAt(nx, ny);
      if (segId) {
        var seg = null;
        if (DD.State.segments) {
          for (var s = 0; s < DD.State.segments.length; s++) {
            if (DD.State.segments[s].id === segId) {
              seg = DD.State.segments[s];
              break;
            }
          }
        }
        if (seg && !seg.broken) {
          return { kind: 'segment', id: segId };
        }
      }
      var cell = map.cell(nx, ny);
      if (cell === 'H') {
        return { kind: 'heart', id: 'heart' };
      }
    }
    return null;
  }

  function moveZombie(z, dt) {
    var map = DD.Map;
    if (!map) { return; }

    var speed = z.speed * z.slowMul;
    if (z.freezeT > 0) { speed = 0; }
    if (speed <= 0) { return; }

    var step = speed * dt;
    var remaining = step;
    var iterations = 0;
    var prevX = z.x;
    var prevY = z.y;

    while (remaining > 0.001 && iterations < 10) {
      iterations++;
      var nextCell = null;
      if (map.nextStep) {
        nextCell = map.nextStep(z.x, z.y);
      }

      if (!nextCell) {
        var cx = Math.floor(z.x);
        var cy = Math.floor(z.y);
        var dirs = [[1, 0], [-1, 0], [0, 1], [0, -1]];
        var bestDir = null;
        var bestFlow = Infinity;
        for (var i = 0; i < 4; i++) {
          var nx = cx + dirs[i][0];
          var ny = cy + dirs[i][1];
          if (map.isSolid(nx, ny, 'zombie')) { continue; }
          var f = map.flowAt(nx, ny);
          if (f < bestFlow) {
            bestFlow = f;
            bestDir = dirs[i];
          }
        }
        if (bestDir) {
          nextCell = { x: cx + bestDir[0] + 0.5, y: cy + bestDir[1] + 0.5 };
        }
      }

      if (!nextCell) { break; }

      var tx = nextCell.x;
      var ty = nextCell.y;
      var d = dist(z.x, z.y, tx, ty);

      if (d <= 0.05) {
        z.x = tx;
        z.y = ty;
        continue;
      }

      var move = Math.min(remaining, d);
      var dx = tx - z.x;
      var dy = ty - z.y;
      z.x += (dx / d) * move;
      z.y += (dy / d) * move;
      remaining -= move;
    }

    if (!isFinite(z.x) || !isFinite(z.y)) {
      z.x = prevX;
      z.y = prevY;
      if (!Z._nanErrorLogged) {
        console.error('Zombie NaN position detected, reverted to previous position');
        Z._nanErrorLogged = true;
      }
    }
  }

  function separateZombies() {
    var zs = DD.State.zombies;
    var n = zs.length;
    for (var i = 0; i < n; i++) {
      var a = zs[i];
      if (a.state === 'dying') { continue; }
      for (var j = i + 1; j < n; j++) {
        var b = zs[j];
        if (b.state === 'dying') { continue; }
        var dx = b.x - a.x;
        var dy = b.y - a.y;
        var d = Math.sqrt(dx * dx + dy * dy);
        if (d < 0.3 && d > 0.001) {
          var push = (0.3 - d) * 0.5;
          var nx = dx / d;
          var ny = dy / d;
          a.x -= nx * push;
          a.y -= ny * push;
          b.x += nx * push;
          b.y += ny * push;
        }
      }
    }
  }

  function updateAnimation(z, dt) {
    if (z.state === 'attack') {
      z.frame = 3;
      return;
    }
    if (z.state === 'dying') { return; }

    var speed = z.speed * z.slowMul;
    if (z.freezeT > 0) { speed = 0; }
    if (speed <= 0) {
      z.frame = 0;
      return;
    }

    var frameSpeed = 4 + speed * 4;
    z.frameT += dt * frameSpeed;
    if (z.frameT >= 1) {
      z.frameT -= 1;
      z.frame = (z.frame + 1) % 4;
    }
  }

  function updateSpecialAbilities(z, dt) {
    var type = z.type;
    if (type === 'z_boss_grant') {
      if (!z._grantCd) { z._grantCd = 0; }
      z._grantCd -= dt;
      if (z._grantCd <= 0) {
        z._grantCd = 3;
        var map = DD.Map;
        if (map) {
          var cx = Math.floor(z.x);
          var cy = Math.floor(z.y);
          var dirs = [[1, 0], [-1, 0], [0, 1], [0, -1]];
          for (var i = 0; i < 4; i++) {
            var nx = cx + dirs[i][0];
            var ny = cy + dirs[i][1];
            var segId = map.segmentAt(nx, ny);
            if (segId) {
              if (DD.House) { DD.House.damageSegment(segId, 999); }
              break;
            }
          }
        }
      }
    } else if (type === 'z_boss_hybrid') {
      if (!z._hybridCd) { z._hybridCd = 0; }
      z._hybridCd -= dt;
      if (z._hybridCd <= 0) {
        z._hybridCd = 5;
        Z._turretSlowUntil = Z._time + 3;
        Z._turretSlowMul = 0.5;
        if (DD.FX) {
          DD.FX.effect('slime', z.x, z.y, { life: 1.0, color: '#88ff88' });
        }
      }
    } else if (type === 'z_sparkle') {
      if (!z._sparkleCd) { z._sparkleCd = 0; }
      z._sparkleCd -= dt;
      if (z._sparkleCd <= 0) {
        z._sparkleCd = 3;
        z._transparent = 1.0;
      }
      if (z._transparent > 0) {
        z._transparent -= dt;
        if (z._transparent < 0) { z._transparent = 0; }
      }
    }
  }

  function onKilled(z, by) {
    var type = z.type;
    if (type === 'z_boss_demon') {
      for (var i = 0; i < 5; i++) {
        var angle = (i / 5) * Math.PI * 2;
        var sx = z.x + Math.cos(angle) * 0.5;
        var sy = z.y + Math.sin(angle) * 0.5;
        var map = DD.Map;
        if (map && map.isSolid(Math.floor(sx), Math.floor(sy), 'zombie')) {
          sx = z.x;
          sy = z.y;
        }
        spawnAt('z_slow', sx, sy);
      }
    } else if (type === 'z_splatter') {
      if (DD.FX) {
        DD.FX.effect('slime', z.x, z.y, { life: 2.0, color: '#44cc44' });
      }
    }
  }

  function spawnAt(type, x, y) {
    var data = DD.Data;
    if (!data || !data.zombies || !data.zombies[type]) { return null; }

    var zdef = data.zombies[type];
    var hp = 30;
    if (data.zombieHp) {
      hp = data.zombieHp(type, DD.State.day || 1);
    } else {
      hp = zdef.hp * (1 + 0.2 * ((DD.State.day || 1) - 1));
      if (zdef.isBoss) { hp *= 2.5; }
    }

    var reward = 10;
    if (data.zombieReward) {
      reward = data.zombieReward(type);
    } else {
      reward = zdef.reward * 0.8;
    }

    var atkRate = 1.0;
    if (zdef.atkRate) { atkRate = zdef.atkRate; }

    var z = {
      id: Z._nextId++,
      type: type,
      x: x,
      y: y,
      hp: hp,
      maxHp: hp,
      speed: zdef.speed || 1.0,
      boss: !!zdef.isBoss,
      state: 'walk',
      target: null,
      attackCd: 0,
      slowT: 0,
      slowMul: 1.0,
      freezeT: 0,
      frame: 0,
      frameT: 0,
      hitFlash: 0,
      dyingT: 0,
      reward: reward,
      dmgHouse: zdef.dmgHouse || 10,
      dmgPlayer: zdef.dmgPlayer || 10,
      atkRate: atkRate,
      _targetCheckTimer: 0
    };

    DD.State.zombies.push(z);
    if (DD.Bus) {
      DD.Bus.emit('zombie:spawn', { id: z.id, x: z.x, y: z.y, type: type });
    }
    return z;
  }

  function killZombie(z, by) {
    z.state = 'dying';
    z.dyingT = 0.5;
    z.hp = 0;

    if (DD.FX) {
      DD.FX.effect('smoke', z.x, z.y, { life: 0.8, color: '#aaaaaa' });
    }

    if (by === 'player') {
      DD.State.stats.killsPlayer++;
    } else if (by === 'turret') {
      DD.State.stats.killsTurret++;
    }
    DD.State.kills++;

    if (Z._time - Z._lastKillTime <= 2.0) {
      DD.State.combo++;
    } else {
      DD.State.combo = 1;
    }
    Z._lastKillTime = Z._time;
    if (DD.State.combo > DD.State.stats.bestCombo) {
      DD.State.stats.bestCombo = DD.State.combo;
    }

    onKilled(z, by);

    if (DD.Bus) {
      DD.Bus.emit('zombie:killed', {
        id: z.id,
        type: z.type,
        by: by,
        reward: z.reward,
        x: z.x,
        y: z.y
      });
    }
  }

  function update(dt) {
    if (DD.State.state !== 'night') { return; }

    Z._time += dt;
    Z._flowTimer -= dt;
    if (Z._flowTimer <= 0) {
      Z._flowTimer = 0.25;
      if (DD.Map && DD.Map.refreshFlow) {
        DD.Map.refreshFlow();
      }
    }

    if (Z._turretSlowUntil > 0) {
      if (Z._time >= Z._turretSlowUntil) {
        Z._turretSlowUntil = 0;
        Z._turretSlowMul = 1.0;
      }
    }

    if (DD.State.combo > 0) {
      Z._comboTimer += dt;
      if (Z._comboTimer > 2.0) {
        DD.State.combo = 0;
        Z._comboTimer = 0;
      }
    }

    var zs = DD.State.zombies;
    var toRemove = [];

    for (var i = 0; i < zs.length; i++) {
      var z = zs[i];

      if (z.state === 'dying') {
        z.dyingT -= dt;
        if (z.dyingT <= 0) {
          toRemove.push(z.id);
        }
        continue;
      }

      if (z.hitFlash > 0) { z.hitFlash -= dt; }
      if (z.slowT > 0) {
        z.slowT -= dt;
        if (z.slowT <= 0) { z.slowMul = 1.0; }
      }
      if (z.freezeT > 0) { z.freezeT -= dt; }
      if (z.attackCd > 0) { z.attackCd -= dt; }

      updateSpecialAbilities(z, dt);

      if (z.state === 'attack') {
        z._targetCheckTimer -= dt;
        if (z._targetCheckTimer <= 0) {
          z._targetCheckTimer = 0.3;
          var newTarget = getTarget(z);
          z.target = newTarget;
          if (!newTarget) {
            z.state = 'walk';
          }
        }
      } else {
        z.target = getTarget(z);
      }

      var target = z.target;

      if (target) {
        z.state = 'attack';
        if (z.attackCd <= 0) {
          z.attackCd = z.atkRate || 1.0;
          if (target.kind === 'player') {
            if (DD.Player) { DD.Player.takeDamage(z.dmgPlayer); }
          } else if (target.kind === 'segment') {
            if (DD.House) { DD.House.damageSegment(target.id, z.dmgHouse); }
          } else if (target.kind === 'heart') {
            if (DD.House) { DD.House.damageHeart(z.dmgHouse); }
          }
        }
      } else {
        z.state = 'walk';
        moveZombie(z, dt);
      }

      updateAnimation(z, dt);
    }

    separateZombies();

    if (toRemove.length) {
      var removeSet = {};
      for (var r = 0; r < toRemove.length; r++) {
        removeSet[toRemove[r]] = true;
      }
      var newZs = [];
      for (var k = 0; k < zs.length; k++) {
        if (!removeSet[zs[k].id]) {
          newZs.push(zs[k]);
        }
      }
      DD.State.zombies = newZs;
    }
  }

  function init() {
    Z._nextId = 1;
    Z._comboTimer = 0;
    Z._lastKillTime = -999;
    Z._time = 0;
    Z._flowTimer = 0;
    Z._remoteReloadBonus = 0;
    Z._turretSlowUntil = 0;
    Z._turretSlowMul = 1.0;
    Z._nanErrorLogged = false;
    DD.State.zombies = [];
    DD.State.combo = 0;
    DD.State.kills = 0;
    DD.State.stats.killsPlayer = 0;
    DD.State.stats.killsTurret = 0;
    DD.State.stats.bestCombo = 0;
  }

  function spawn(type) {
    if (DD.State.zombies.length >= 40) { return null; }
    var sp = getSpawnPoint();
    return spawnAt(type, sp.x, sp.y);
  }

  function damage(id, n, source) {
    var zs = DD.State.zombies;
    for (var i = 0; i < zs.length; i++) {
      var z = zs[i];
      if (z.id === id) {
        if (z.state === 'dying') { return; }
        z.hp -= n;
        z.hitFlash = 0.12;
        if (DD.FX) {
          DD.FX.effect('slime', z.x, z.y, { life: 0.3, color: '#66ff66' });
        }
        if (DD.Bus) {
          DD.Bus.emit('zombie:hit', { id: id, damage: n, source: source });
        }
        if (z.hp <= 0) {
          killZombie(z, source);
        }
        return;
      }
    }
  }

  function damageArea(x, y, r, dmg, source) {
    var zs = DD.State.zombies;
    for (var i = 0; i < zs.length; i++) {
      var z = zs[i];
      if (z.state === 'dying') { continue; }
      var d = dist(x, y, z.x, z.y);
      if (d <= r) {
        damage(z.id, dmg, source);
      }
    }
  }

  function applyEffect(id, effect, duration) {
    var zs = DD.State.zombies;
    for (var i = 0; i < zs.length; i++) {
      var z = zs[i];
      if (z.id === id) {
        if (z.state === 'dying') { return; }
        if (effect === 'slow') {
          z.slowT = duration;
          z.slowMul = 0.5;
        } else if (effect === 'freeze') {
          z.freezeT = duration;
        }
        return;
      }
    }
  }

  function getAliveCount() {
    var count = 0;
    var zs = DD.State.zombies;
    for (var i = 0; i < zs.length; i++) {
      if (zs[i].state !== 'dying') { count++; }
    }
    return count;
  }

  function getTurretSlowMul() {
    return Z._turretSlowMul;
  }

  function getRemoteReloadBonus() {
    return Z._remoteReloadBonus;
  }

  DD.Zombies = {
    init: init,
    update: update,
    spawn: spawn,
    damage: damage,
    damageArea: damageArea,
    applyEffect: applyEffect,
    getAliveCount: getAliveCount,
    getTurretSlowMul: getTurretSlowMul,
    getRemoteReloadBonus: getRemoteReloadBonus
  };

})();
