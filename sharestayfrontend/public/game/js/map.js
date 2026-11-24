(function () {
  'use strict';

  var DD = window.DD || (window.DD = {});
  var W = 32;
  var H = 32;
  var FLOW_INF = 32000;
  var FLOW_TICK = 0.5;

  var Map = {};
  var grid = [];
  var segMap = {};
  var mounts = [];
  var heart = [16, 16];
  var spawns = [];
  var playerStart = [16, 16, 0];
  var flow = new Int16Array(W * H);
  var flowTimer = 0;
  var flowDirty = true;
  var stageIndex = 0;
  var loaded = false;

  function idx(x, y) {
    return y * W + x;
  }

  function inBounds(x, y) {
    return x >= 0 && y >= 0 && x < W && y < H;
  }

  function cell(x, y) {
    if (!inBounds(x, y)) return '#';
    var row = grid[y];
    if (!row) return '#';
    var c = row.charAt(x);
    return c === '' ? '#' : c;
  }

  function isFloorChar(c) {
    return c === ',' || c === '.' || c === 'i' || c === 'S' || c === 'P';
  }

  function isWallChar(c) {
    return c === 'F' || c === 'T' || c === 'I' || c === 'W' || c === 'N' || c === 'H' || c === '#';
  }

  function isSegmentChar(c) {
    return c === 'W' || c === 'D' || c === 'N';
  }

  function isBrokenCell(x, y) {
    var id = segMap[idx(x, y)];
    if (!id) return false;
    var seg = findSegment(id);
    return !!(seg && seg.broken);
  }

  function findSegment(id) {
    var arr = DD.State.segments || [];
    for (var i = 0; i < arr.length; i++) {
      if (arr[i].id === id) return arr[i];
    }
    return null;
  }

  function turretAt(x, y) {
    var arr = DD.State.turrets || [];
    for (var i = 0; i < arr.length; i++) {
      var t = arr[i];
      if (Math.floor(t.x) === x && Math.floor(t.y) === y) return t;
    }
    return null;
  }

  function isSolid(x, y, who) {
    var cx = Math.floor(x);
    var cy = Math.floor(y);
    if (!inBounds(cx, cy)) return true;
    var c = cell(cx, cy);
    if (isFloorChar(c)) {
      if (who === 'player' || who === 'zombie') {
        if (turretAt(cx, cy)) return true;
      }
      return false;
    }
    if (c === 'D') {
      return who !== 'player';
    }
    if (isWallChar(c)) {
      return true;
    }
    return true;
  }

  function segmentAt(x, y) {
    var cx = Math.floor(x);
    var cy = Math.floor(y);
    if (!inBounds(cx, cy)) return null;
    return segMap[idx(cx, cy)] || null;
  }

  function breakSegment(id) {
    var seg = findSegment(id);
    if (!seg) return;
    seg.broken = true;
    if (seg.hp > 0) seg.hp = 0;
    var cells = seg.cells || [];
    for (var i = 0; i < cells.length; i++) {
      var x = cells[i][0];
      var y = cells[i][1];
      if (inBounds(x, y)) {
        var row = grid[y];
        var arr = row.split('');
        arr[x] = '.';
        grid[y] = arr.join('');
      }
    }
    flowDirty = true;
    DD.Bus.emit('segment:broken', { id: id, type: seg.type });
  }

  function repairSegment(id, hp) {
    var seg = findSegment(id);
    if (!seg) return;
    seg.hp = hp;
    if (hp > 0) seg.broken = false;
    var cells = seg.cells || [];
    for (var i = 0; i < cells.length; i++) {
      var x = cells[i][0];
      var y = cells[i][1];
      if (!inBounds(x, y)) continue;
      var row = grid[y];
      var arr = row.split('');
      var ch = seg.type === 'door' ? 'D' : (seg.type === 'window' ? 'N' : 'W');
      arr[x] = ch;
      grid[y] = arr.join('');
    }
    flowDirty = true;
    DD.Bus.emit('segment:repaired', { id: id, hp: hp });
  }

  function flowAt(x, y) {
    var cx = Math.floor(x);
    var cy = Math.floor(y);
    if (!inBounds(cx, cy)) return FLOW_INF;
    return flow[idx(cx, cy)];
  }

  function refreshFlow() {
    flow.fill(FLOW_INF);
    var queue = [];
    var arr = DD.State.segments || [];
    var i, j, x, y, id, seg;
    var dirs = [[1, 0], [-1, 0], [0, 1], [0, -1]];

    function tryPush(x, y, d) {
      if (!inBounds(x, y)) return;
      var c = cell(x, y);
      if (!isFloorChar(c)) return;
      if (turretAt(x, y)) return;
      var k = idx(x, y);
      if (flow[k] !== FLOW_INF) return;
      flow[k] = d;
      queue.push(k);
    }

    for (i = 0; i < arr.length; i++) {
      seg = arr[i];
      if (seg.broken) continue;
      var cells = seg.cells || [];
      for (j = 0; j < cells.length; j++) {
        x = cells[j][0];
        y = cells[j][1];
        for (var d = 0; d < 4; d++) {
          tryPush(x + dirs[d][0], y + dirs[d][1], 1);
        }
      }
    }

    var hx = heart[0];
    var hy = heart[1];
    for (var d2 = 0; d2 < 4; d2++) {
      tryPush(hx + dirs[d2][0], hy + dirs[d2][1], 1);
    }

    var head = 0;
    while (head < queue.length) {
      var k = queue[head++];
      var cx = k % W;
      var cy = (k / W) | 0;
      var dist = flow[k];
      for (var d3 = 0; d3 < 4; d3++) {
        var nx = cx + dirs[d3][0];
        var ny = cy + dirs[d3][1];
        if (!inBounds(nx, ny)) continue;
        var c = cell(nx, ny);
        if (!isFloorChar(c)) continue;
        if (turretAt(nx, ny)) continue;
        var nk = idx(nx, ny);
        if (flow[nk] !== FLOW_INF) continue;
        flow[nk] = dist + 1;
        queue.push(nk);
      }
    }
    flowDirty = false;
  }

  function nextStep(x, y) {
    var cx = Math.floor(x);
    var cy = Math.floor(y);
    var best = FLOW_INF;
    var bx = cx;
    var by = cy;
    var dirs = [[1, 0], [-1, 0], [0, 1], [0, -1]];
    for (var i = 0; i < 4; i++) {
      var nx = cx + dirs[i][0];
      var ny = cy + dirs[i][1];
      if (!inBounds(nx, ny)) continue;
      var c = cell(nx, ny);
      if (!isFloorChar(c)) continue;
      if (turretAt(nx, ny)) continue;
      var f = flow[idx(nx, ny)];
      if (f < best) {
        best = f;
        bx = nx;
        by = ny;
      }
    }
    return { x: bx + 0.5, y: by + 0.5 };
  }

  function targetNear(x, y) {
    var cx = Math.floor(x);
    var cy = Math.floor(y);
    var dirs = [[1, 0], [-1, 0], [0, 1], [0, -1]];
    for (var i = 0; i < 4; i++) {
      var nx = cx + dirs[i][0];
      var ny = cy + dirs[i][1];
      if (!inBounds(nx, ny)) continue;
      var c = cell(nx, ny);
      if (c === 'H') return { kind: 'heart', id: 'heart' };
      var id = segMap[idx(nx, ny)];
      if (id) {
        var seg = findSegment(id);
        if (seg && !seg.broken) return { kind: 'segment', id: id };
      }
    }
    return null;
  }

  function castRay(x, y, angle, maxDist) {
    if (maxDist == null) maxDist = 64;
    var dirX = Math.cos(angle);
    var dirY = Math.sin(angle);
    var mapX = Math.floor(x);
    var mapY = Math.floor(y);
    var deltaX = Math.abs(1 / (dirX || 1e-9));
    var deltaY = Math.abs(1 / (dirY || 1e-9));
    var stepX;
    var stepY;
    var sideDistX;
    var sideDistY;
    if (dirX < 0) {
      stepX = -1;
      sideDistX = (x - mapX) * deltaX;
    } else {
      stepX = 1;
      sideDistX = (mapX + 1 - x) * deltaX;
    }
    if (dirY < 0) {
      stepY = -1;
      sideDistY = (y - mapY) * deltaY;
    } else {
      stepY = 1;
      sideDistY = (mapY + 1 - y) * deltaY;
    }
    var side = 0;
    var dist = maxDist;
    var cellX = mapX;
    var cellY = mapY;
    var ch = cell(mapX, mapY);
    var segId = segMap[idx(mapX, mapY)] || null;
    var texU = 0;
    var guard = 0;
    while (guard++ < 256) {
      if (sideDistX < sideDistY) {
        sideDistX += deltaX;
        mapX += stepX;
        side = 0;
      } else {
        sideDistY += deltaY;
        mapY += stepY;
        side = 1;
      }
      if (!inBounds(mapX, mapY)) break;
      var c = cell(mapX, mapY);
      if (isSolid(mapX, mapY, 'ray')) {
        if (side === 0) {
          dist = sideDistX - deltaX;
          texU = y + dist * dirY;
        } else {
          dist = sideDistY - deltaY;
          texU = x + dist * dirX;
        }
        texU = texU - Math.floor(texU);
        cellX = mapX;
        cellY = mapY;
        ch = c;
        segId = segMap[idx(mapX, mapY)] || null;
        break;
      }
      if (sideDistX > maxDist && sideDistY > maxDist) break;
    }
    if (dist > maxDist) dist = maxDist;
    return {
      dist: dist,
      cellX: cellX,
      cellY: cellY,
      side: side,
      ch: ch,
      segId: segId,
      texU: texU
    };
  }

  function castColumn(px, py, angle) {
    return castRay(px, py, angle, 64);
  }

  function load(stageIndexArg) {
    var stages = DD.Maps.stages;
    if (!stages || !stages.length) return;
    var si = stageIndexArg;
    if (si == null) si = DD.State.expansion || 0;
    si = Math.max(0, Math.min(stages.length - 1, si | 0));
    var stage = stages[si];
    if (!stage) return;

    var prevSegs = DD.State.segments || [];
    var prevTurrets = DD.State.turrets || [];
    var prevMap = {};
    var prevTurretMap = {};
    var i;
    for (i = 0; i < prevSegs.length; i++) {
      prevMap[prevSegs[i].id] = prevSegs[i];
    }
    for (i = 0; i < prevTurrets.length; i++) {
      prevTurretMap[prevTurrets[i].mountId] = prevTurrets[i];
    }

    grid = [];
    for (i = 0; i < H; i++) {
      grid.push(stage.grid[i] || '');
    }

    segMap = {};
    var newSegs = [];
    var segs = stage.segments || [];
    for (i = 0; i < segs.length; i++) {
      var s = segs[i];
      var id = s.id;
      var type = s.type;
      var cells = s.cells || [];
      var maxHp = 0;
      var hp = 0;
      var broken = false;
      var barricade = 0;
      var prev = prevMap[id];
      if (prev) {
        maxHp = prev.maxHp;
        hp = prev.hp;
        broken = prev.broken;
        barricade = prev.barricade || 0;
      } else {
        maxHp = computeMaxHp(type);
        hp = maxHp;
        broken = false;
      }
      var segObj = {
        id: id,
        type: type,
        cells: cells,
        hp: hp,
        maxHp: maxHp,
        broken: broken,
        barricade: barricade
      };
      newSegs.push(segObj);
      for (var j = 0; j < cells.length; j++) {
        segMap[idx(cells[j][0], cells[j][1])] = id;
      }
    }
    DD.State.segments = newSegs;

    mounts = [];
    var mts = stage.mounts || [];
    for (i = 0; i < mts.length; i++) {
      var m = mts[i];
      mounts.push({ id: m.id, type: m.type, x: m.x, y: m.y });
    }

    heart = stage.heart || [16, 16];
    spawns = stage.spawns || [];
    playerStart = stage.playerStart || [16, 16, 0];
    stageIndex = si;
    loaded = true;
    flowDirty = true;
    refreshFlow();

    var newTurrets = [];
    for (i = 0; i < mounts.length; i++) {
      var mount = mounts[i];
      var pt = prevTurretMap[mount.id];
      if (pt) {
        newTurrets.push({
          mountId: mount.id,
          tid: pt.tid,
          level: pt.level,
          x: mount.x + 0.5,
          y: mount.y + 0.5,
          angle: pt.angle || 0,
          cooldown: 0,
          targetId: -1,
          kills: pt.kills || 0
        });
      }
    }
    DD.State.turrets = newTurrets;

    var px = playerStart[0] + 0.5;
    var py = playerStart[1] + 0.5;
    if (!isSolid(px, py, 'player')) {
      DD.State.px = px;
      DD.State.py = py;
      DD.State.dir = playerStart[2] || 0;
    }

    DD.Bus.emit('map:loaded', { stage: si });
  }

  function computeMaxHp(type) {
    var reinforce = DD.State.reinforce || 'r_wood';
    var data = DD.Data.reinforce[reinforce];
    if (!data) {
      data = DD.Data.reinforce.r_wood || { wallHp: 50, doorHp: 30, windowHp: 20 };
    }
    if (type === 'door') return data.doorHp;
    if (type === 'window') return data.windowHp;
    return data.wallHp;
  }

  function update(dt) {
    if (!loaded) return;
    flowTimer += dt;
    if (flowDirty || flowTimer >= FLOW_TICK) {
      flowTimer = 0;
      refreshFlow();
    }
  }

  function init() {
    DD.Bus.on('segment:broken', function () {
      flowDirty = true;
      refreshFlow();
    });
    DD.Bus.on('segment:repaired', function () {
      flowDirty = true;
      refreshFlow();
    });
    DD.Bus.on('turret:placed', function () {
      flowDirty = true;
      refreshFlow();
    });
    DD.Bus.on('expansion:done', function (payload) {
      var stage = payload ? payload.stage : DD.State.expansion;
      load(stage);
    });
    DD.Bus.on('day:start', function () {
      var current = DD.State.expansion || 0;
      if (current !== stageIndex) {
        load(current);
      }
    });
    load(DD.State.expansion || 0);
  }

  Map.init = init;
  Map.load = load;
  Map.cell = cell;
  Map.isSolid = isSolid;
  Map.segmentAt = segmentAt;
  Map.breakSegment = breakSegment;
  Map.repairSegment = repairSegment;
  Map.flowAt = flowAt;
  Map.refreshFlow = refreshFlow;
  Map.castRay = castRay;
  Map.castColumn = castColumn;
  Map.nextStep = nextStep;
  Map.targetNear = targetNear;
  Map.update = update;
  Map.getHeart = function () {
    return heart;
  };
  Map.getMounts = function () {
    return mounts;
  };
  Map.getSpawns = function () {
    return spawns;
  };
  Map.getPlayerStart = function () {
    return playerStart;
  };
  Map.getStageIndex = function () {
    return stageIndex;
  };

  DD.Map = Map;
})();
