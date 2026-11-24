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

  // 가중치 흐름장(다익스트라): 금고(H)에서 바깥으로 퍼진다.
  // 바닥 1, 멀쩡한 벽·문·창문 칸은 남은 HP 에 비례한 비용 → 좀비는 약한 곳(창문·문·뚫린 곳)으로 몰린다.
  // 울타리(F)·가구(I)·나무(T) 는 통과 불가 → 돌아간다.
  function segCost(x, y) {
    var id = segMap[idx(x, y)];
    if (!id) return -1;
    var seg = findSegment(id);
    if (!seg || seg.broken) return 1;
    var hp = (seg.hp || 0) + (seg.barricade || 0);
    var c = 3 + Math.ceil(hp / 40);
    // 1~2일차: 앞쪽(남쪽, 밤에 플레이어가 서는 앞마당) 벽으로만 오게 — 옆·뒤 벽과 약한 문은 피한다.
    // 앞마당은 플레이어 정면이고 첫 터렛(앞마당 설치대) 사거리 안이라 처음 하는 사람도 막을 수 있다
    if ((DD.State.day || 1) <= 2) {
      if (seg.type === 'door') c += 10;
      if (y < frontRowY()) c += 14; // 이 칸이 앞줄(남쪽 벽 줄)이 아니면 비싸게
    }
    return c;
  }
  function segMaxY(seg) {
    if (seg._maxY != null) return seg._maxY;
    var m = -1, cs = seg.cells || [];
    for (var i = 0; i < cs.length; i++) if (cs[i][1] > m) m = cs[i][1];
    seg._maxY = m;
    return m;
  }
  var frontRowCache = { si: -1, y: 0 };
  function frontRowY() {
    if (frontRowCache.si === stageIndex && frontRowCache.n === (DD.State.segments || []).length) return frontRowCache.y;
    var segs = DD.State.segments || [], m = -1;
    for (var i = 0; i < segs.length; i++) { var y = segMaxY(segs[i]); if (y > m) m = y; }
    frontRowCache = { si: stageIndex, n: segs.length, y: m };
    return m;
  }

  function cellCost(x, y) {
    if (!inBounds(x, y)) return -1;
    var c = cell(x, y);
    if (isFloorChar(c)) {
      if (turretAt(x, y)) return -1;
      return 1;
    }
    if (isSegmentChar(c)) return segCost(x, y);
    return -1;
  }

  var heapK = [];
  var heapD = [];
  function heapPush(k, d) {
    var i = heapK.length;
    heapK.push(k); heapD.push(d);
    while (i > 0) {
      var p = (i - 1) >> 1;
      if (heapD[p] <= d) break;
      heapK[i] = heapK[p]; heapD[i] = heapD[p];
      i = p;
    }
    heapK[i] = k; heapD[i] = d;
  }
  function heapPop() {
    var topK = heapK[0];
    var lastK = heapK.pop();
    var lastD = heapD.pop();
    var n = heapK.length;
    if (n > 0) {
      var i = 0;
      while (true) {
        var l = i * 2 + 1;
        if (l >= n) break;
        var r = l + 1;
        var m = (r < n && heapD[r] < heapD[l]) ? r : l;
        if (heapD[m] >= lastD) break;
        heapK[i] = heapK[m]; heapD[i] = heapD[m];
        i = m;
      }
      heapK[i] = lastK; heapD[i] = lastD;
    }
    return topK;
  }

  function refreshFlow() {
    flow.fill(FLOW_INF);
    heapK.length = 0;
    heapD.length = 0;
    var dirs = [[1, 0], [-1, 0], [0, 1], [0, -1]];
    var hx = heart[0];
    var hy = heart[1];
    for (var d0 = 0; d0 < 4; d0++) {
      var sx = hx + dirs[d0][0];
      var sy = hy + dirs[d0][1];
      var c0 = cellCost(sx, sy);
      if (c0 < 0) continue;
      var k0 = idx(sx, sy);
      if (c0 < flow[k0]) {
        flow[k0] = c0;
        heapPush(k0, c0);
      }
    }
    var guard = 0;
    while (heapK.length && guard++ < 20000) {
      var kd = heapD[0];
      var k = heapPop();
      if (kd > flow[k]) continue;
      var cx = k % W;
      var cy = (k / W) | 0;
      for (var d3 = 0; d3 < 4; d3++) {
        var nx = cx + dirs[d3][0];
        var ny = cy + dirs[d3][1];
        var cc = cellCost(nx, ny);
        if (cc < 0) continue;
        var nk = idx(nx, ny);
        var nd = kd + cc;
        if (nd > 30000) nd = 30000;
        if (nd < flow[nk]) {
          flow[nk] = nd;
          heapPush(nk, nd);
        }
      }
    }
    flowDirty = false;
  }

  // 다음 칸. 멀쩡한 구간 칸이면 seg 에 id 를 담아 준다(그 칸을 공격해야 함).
  // bias(0~3): 같은 비용이면 좀비마다 다른 칸을 골라 한 줄로 뭉치지 않게 한다.
  function nextStep(x, y, bias) {
    var cx = Math.floor(x);
    var cy = Math.floor(y);
    var best = FLOW_INF;
    var bx = cx;
    var by = cy;
    var found = false;
    var dirs = [[1, 0], [-1, 0], [0, 1], [0, -1]];
    var b = bias | 0;
    for (var j = 0; j < 4; j++) {
      var i = (j + b) % 4;
      var nx = cx + dirs[i][0];
      var ny = cy + dirs[i][1];
      if (!inBounds(nx, ny)) continue;
      var f = flow[idx(nx, ny)];
      if (f >= FLOW_INF) continue;
      if (f < best) {
        best = f;
        bx = nx;
        by = ny;
        found = true;
      }
    }
    if (!found) return null;
    var res = { x: bx + 0.5, y: by + 0.5, seg: null, heart: false };
    var id = segMap[idx(bx, by)];
    if (id) {
      var seg = findSegment(id);
      if (seg && !seg.broken) res.seg = id;
    }
    var here = flow[idx(cx, cy)];
    if (here < FLOW_INF && here <= best && !res.seg) {
      // 이미 금고 옆
      if (Math.abs(cx - heart[0]) + Math.abs(cy - heart[1]) === 1) res.heart = true;
    }
    return res;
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
      if (c === 'H') return { kind: 'heart', id: 'heart', x: nx, y: ny };
      var id = segMap[idx(nx, ny)];
      if (id) {
        var seg = findSegment(id);
        if (seg && !seg.broken) return { kind: 'segment', id: id, x: nx, y: ny };
      }
    }
    return null;
  }

  // 집 안(실내 i 칸)인지
  function isInside(x, y) {
    var c = cell(Math.floor(x), Math.floor(y));
    return c === 'i' || c === 'P' || c === 'H' || c === 'I';
  }

  // 스폰 지점의 방향 이름(북/남/동/서)
  function spawnSide(s) {
    var x = s[0], y = s[1];
    if (y === 0) return 'n';
    if (y === H - 1) return 's';
    if (x === 0) return 'w';
    if (x === W - 1) return 'e';
    var dx = x - heart[0], dy = y - heart[1];
    if (Math.abs(dx) > Math.abs(dy)) return dx > 0 ? 'e' : 'w';
    return dy > 0 ? 's' : 'n';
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
    DD.Bus.on('turret:removed', function () {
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
  Map.spawnSide = spawnSide;
  Map.isInside = isInside;
  Map.markDirty = function () { flowDirty = true; };
  Map.getPlayerStart = function () {
    return playerStart;
  };
  Map.getStageIndex = function () {
    return stageIndex;
  };

  DD.Map = Map;
})();
