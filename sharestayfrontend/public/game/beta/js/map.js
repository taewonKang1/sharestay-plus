(function () {
  'use strict';

  var DD = window.DD || (window.DD = {});
  var W = 32;
  var H = 32;
  var FLOW_INF = 32000;
  // 1층 흐름장 다시 계산: 벽 비용이 바뀌었을 때만(groundDirty), 시뮬레이션 시간으로 GROUND_MIN_GAP 초에 한 번까지.
  // 벽이 뚫리거나 고쳐지거나 터렛이 놓이면(길 모양이 바뀜) 다음 스텝에 바로(groundUrgent).
  var GROUND_MIN_GAP = 0.25;

  var Map = {};
  var grid = [];
  var segMap = {};
  var mounts = [];
  var heart = [16, 16];
  var spawns = [];
  var playerStart = [16, 16, 0];
  var flow = new Int16Array(W * H);
  // 층: 0 = 1층(grid), 1 = 2층, 2 = 3층 (floors). 위층은 부서지지 않는 벽(W)·창(O)·계단(U/L)·금고(H, 3층)
  var NFL = 3;
  var fgrid = [null, [], [], []];      // 위층 격자(문자열 행) · [3] = 옥상(js/roof.js, 열렸을 때만)
  var flows = [flow, new Int16Array(W * H), new Int16Array(W * H), new Int16Array(W * H)];
  flows[-1] = new Int16Array(W * H);
  // 방향별 1층 흐름장(2026-11): 좀비는 자기가 나온 쪽(n/e/s/w)의 흐름장을 따른다 → 그 쪽에서 곧장 금고로 가며 길을 막는 벽·창·문을 부순다.
  // 예전엔 흐름장이 하나뿐이라 모든 좀비가 HP 가 가장 낮은 창문 한 곳(또는 처음 뚫린 구멍)으로 몰려 늘 한쪽 벽만 맞았다.
  //  - 바깥 바닥 4, 집 안 바닥 1: 바깥에서 멀리 돌아가지 않고 자기 쪽 가장 가까운 벽으로(안에서 계단까지 거리는 덜 따짐)
  //  - 벽·문·창: 24 + 2×ceil(HP/150) — 거의 같아서 가는 길에 있는 걸 부수고(창·문은 바로 옆일 때만), 뚫린 곳(4)은 같은 면 5칸 안이면 새로 뚫지 않고 그리로
  //  - 다른 면의 벽: +60 (자기 쪽 벽을 두고 집을 빙 돌아가지 않게)
  var SIDES = ['n', 'e', 's', 'w'];
  var sideFlows = { n: new Int16Array(W * H), e: new Int16Array(W * H), s: new Int16Array(W * H), w: new Int16Array(W * H) };
  var sideOn = false;           // 지금 방향별 흐름장을 쓰는가(1~2일차·2층 금고 없음 등은 공용 흐름장)
  var costSide = null;          // flowFloor 가 쓰는 방향(null = 공용)
  var heartFl = 2;
  var stairs = [];                     // {fl,x,y,to,land:[x,y]}
  var foot = [0, 0, -1, -1];           // 집 바닥 영역 x0,y0,x1,y1 (바깥벽 포함)
  var groundDirty = true;
  var groundUrgent = true;
  var groundSince = 0;
  var seedCost1F = 20000;              // 1층 오름 계단 칸의 시작 비용(위층 흐름장에서, 불러올 때 한 번 계산)
  var segBand = {};                    // 구간 id → 마지막 1층 계산 때의 ceil((hp+barricade)/40)
  var refreshCount = { ground: 0, upper: 0 };
  var stageIndex = 0;
  var loaded = false;
  // 계단 = 진짜 경사로(2026-11 3D): 오름 계단 칸 U 와 그 앞 칸 E 두 칸에 걸친 경사로. 발치(foot) 칸에서 올라가
  // U 칸 안쪽 절반(꼭대기 평지)에서 위층 도착 칸(land)으로 나간다. 위층의 E 자리는 구멍(V, 난간).
  var STAIR_RUN = 1.5;                 // 경사로 길이(칸): 발치 가장자리에서 U 칸 가운데까지 → 한 층(높이 1)
  var stairGeo = [];                   // {fl,to,x,y,ex,ey,fx,fy,dx,dy,x0,y0,x1,y1,st}
  var stairRect = [null, null, null, null];  // 층별 Uint8Array: 그 층에서 경사로가 차지한 칸(U, E)
  // 2부 지하층(fl = -1, js/act2.js): 땅속 32×32 격자 한 장. 없으면 null(15일차 전·지하 공사 전 = 예전과 똑같음)
  var bgrid = null;
  // 3부 지하 2층(fl = -2, js/act3.js): 미사일 연구소 격자 한 장(플레이어만, 좀비 길찾기 없음). 없으면 null
  var b2grid = null;
  var MINF = 0;                        // 가장 낮은 층(지하가 있으면 -1)
  var BFLOOR = { i: 1, t: 1, a: 1, m: 1, h: 1 };   // 지하 바닥 글자: 연구실·통로·옆집·마트·한빛 연구동

  function idx(x, y) {
    return y * W + x;
  }

  function inBounds(x, y) {
    return x >= 0 && y >= 0 && x < W && y < H;
  }

  // 지상 마을(js/world.js): 집 지도 밖 1층 칸은 마을 격자가 맡는다(없으면 예전처럼 '#')
  function town() { var w = DD.World; return w && w.ready ? w : null; }
  function cell(x, y, fl) {
    if (!inBounds(x, y)) { var tw = !fl && town(); return tw ? tw.cellOut(x, y) : '#'; }
    if (fl < 0) {
      var br = fl < -1 ? (b2grid && b2grid[y]) : (bgrid && bgrid[y]);
      if (!br) return '#';
      var bc = br.charAt(x);
      return bc === '' ? '#' : bc;
    }
    if (fl > 0) {
      var ur = fgrid[fl] && fgrid[fl][y];
      if (!ur) return ' ';
      var uc = ur.charAt(x);
      return uc === '' ? ' ' : uc;
    }
    var row = grid[y];
    if (!row) return '#';
    var c = row.charAt(x);
    return c === '' ? '#' : c;
  }

  function isFloorChar(c) {
    return c === ',' || c === '.' || c === 'i' || c === 'S' || c === 'P';
  }

  function inFoot(x, y) {
    return x >= foot[0] && x <= foot[2] && y >= foot[1] && y <= foot[3];
  }

  // ---- 얇은 벽: 집 바깥벽은 칸 가운데의 얇은 판(두께 THIN)으로 보이고, 플레이어도 그 판까지 다가갈 수 있다.
  var THIN = 0.2;
  // 바깥벽 칸의 '판'의 안쪽 사각형(벽 가운데 선): 이 안이 집 안
  function inThinRect(x, y) {
    return x >= foot[0] + 0.5 && x <= foot[2] + 0.5 && y >= foot[1] + 0.5 && y <= foot[3] + 0.5;
  }
  function isEdgeCell(cx, cy) {
    return inFoot(cx, cy) && (cx === foot[0] || cx === foot[2] || cy === foot[1] || cy === foot[3]);
  }
  // 바깥벽 칸의 판(들): 세계 좌표 [x0,y0,x1,y1] 목록. 모서리 칸은 ㄱ자(판 2개).
  function thinBoxes(cx, cy) {
    if (!isEdgeCell(cx, cy)) return null;
    var h = THIN / 2, out = [];
    if (cy === foot[1] || cy === foot[3]) {
      out.push([cx + (cx === foot[0] ? 0.5 - h : 0), cy + 0.5 - h, cx + (cx === foot[2] ? 0.5 + h : 1), cy + 0.5 + h]);
    }
    if (cx === foot[0] || cx === foot[2]) {
      out.push([cx + 0.5 - h, cy + (cy === foot[1] ? 0.5 - h : 0), cx + 0.5 + h, cy + (cy === foot[3] ? 0.5 + h : 1)]);
    }
    return out;
  }
  // 2층 사격 발코니 칸(B)
  function isBooth(cx, cy) {
    return cell(cx, cy, 1) === 'B';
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

  // fl 층 (x,y) 칸에 놓인 터렛(1층 마당·실내, 2층 발코니, 2·3층 실내). 벽에 붙은 지붕형 설치대(1.3층 높이)는 바닥을 막지 않음.
  function turretAt(x, y, fl) {
    var arr = DD.State.turrets || [];
    fl = fl | 0;
    for (var i = 0; i < arr.length; i++) {
      var t = arr[i];
      if ((t.fl | 0) !== fl) continue;
      if (Math.floor(t.x) === x && Math.floor(t.y) === y) return t;
    }
    return null;
  }

  function isSolid(x, y, who, fl) {
    var cx = Math.floor(x);
    var cy = Math.floor(y);
    fl = fl | 0;
    if (!inBounds(cx, cy)) { var tw = !fl && town(); return tw ? tw.solid(cx, cy, who) : true; }
    var c = cell(cx, cy, fl);
    // 계단(경사로) 칸: 아래층의 계단 두 칸(U 와 그 앞 칸)은 플레이어·총알만 지나간다(좀비는 줄 서서 경사로를 오른다 — zombies.js).
    // 위층의 계단 구멍(V)은 난간: 사람·좀비는 막히고 총알·시야는 통과. 계단 꼭대기(L)는 플레이어만.
    if (stairRect[fl] && stairRect[fl][idx(cx, cy)]) return who === 'zombie';
    if (fl < 0) {
      // 지하: 바닥 글자만 지나감. 터렛 칸은 사람·좀비가 못 지나감. 무너진 통로(X)·장비(K)·바위(#)는 모두 막힘
      if (BFLOOR[c]) return (who === 'player' || who === 'zombie') && !!turretAt(cx, cy, fl);
      if (c === 'Y') return who === 'zombie';   // 3부 화물 승강기(지하 1층 ↔ 2층): 플레이어만
      return true;
    }
    // 1층의 지하 계단 구멍(V: 난간, 총알·시야는 통과)과 계단 꼭대기(L)
    if (fl === 0 && c === 'V') return who === 'player' || who === 'zombie';
    if (fl === 0 && c === 'L') return who === 'zombie';
    if (fl > 0) {
      // 위층 바닥·발코니: 터렛이 놓인 칸은 사람·좀비가 못 지나감(3D 에서 터렛 속을 걸어 들어가 화면이 터렛으로 가득 찼다)
      if (c === 'i' || c === 'B' || c === 'G') return (who === 'player' || who === 'zombie') && !!turretAt(cx, cy, fl);
      if (c === ' ' || c === 'O' || c === 'V') return who === 'player' || who === 'zombie';
      if (c === 'U' || c === 'Y') return who === 'zombie';   // Y: 3층 옥상 사다리 칸(좀비는 못 들어감)
      if (c === 'R' || c === 'K') return who === 'player' || who === 'zombie';   // 옥상 난간·물탱크(총알·시야는 통과)
      if (c === 'L') return who !== 'player' && who !== 'ray' && who !== 'projectile';
      return true;
    }
    if (c === 'U') return who === 'zombie';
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
    groundDirty = true; groundUrgent = true;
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
    groundDirty = true; groundUrgent = true;
    DD.Bus.emit('segment:repaired', { id: id, hp: hp });
  }

  function flowAt(x, y, fl) {
    var cx = Math.floor(x);
    var cy = Math.floor(y);
    if (!inBounds(cx, cy)) return FLOW_INF;
    return flows[fl | 0][idx(cx, cy)];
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
  // 구간이 놓인 면: 칸들이 한 줄(같은 y)이면 북/남, 아니면 서/동
  function segSideOf(seg) {
    if (seg._side && seg._sideSi === stageIndex) return seg._side;
    var cs = seg.cells || [], sd = '?';
    if (cs.length) {
      var y0 = cs[0][1], x0 = cs[0][0], sameY = true, sameX = true;
      for (var i = 1; i < cs.length; i++) { if (cs[i][1] !== y0) sameY = false; if (cs[i][0] !== x0) sameX = false; }
      if (sameY && !sameX) sd = y0 <= foot[1] ? 'n' : (y0 >= foot[3] ? 's' : '?');
      else if (sameX && !sameY) sd = x0 <= foot[0] ? 'w' : (x0 >= foot[2] ? 'e' : '?');
      else { var c = cs[0]; sd = c[1] === foot[1] ? 'n' : c[1] === foot[3] ? 's' : c[0] === foot[0] ? 'w' : c[0] === foot[2] ? 'e' : '?'; }
    }
    seg._side = sd; seg._sideSi = stageIndex;
    return sd;
  }
  // 바깥벽 칸 (x,y) 가 그 면(side)에 있나(모서리 칸은 두 면 모두). 구간은 ㄱ자로 두 면에 걸치기도 해서 칸으로 따진다
  function cellOnSide(x, y, side) {
    if (side === 'n') return y === foot[1];
    if (side === 's') return y === foot[3];
    if (side === 'w') return x === foot[0];
    if (side === 'e') return x === foot[2];
    return false;
  }
  function segCostSide(x, y, side) {
    var id = segMap[idx(x, y)];
    if (!id) return -1;
    var seg = findSegment(id);
    if (!seg || seg.broken) return cellOnSide(x, y, side) ? 4 : 44;   // 다른 면 구멍으로 빙 돌아가지 않게(자기 쪽에 뚫린 곳이 있으면 그리로)
    var hp = (seg.hp || 0) + (seg.barricade || 0);
    var c = 24 + 2 * Math.ceil(hp / 150);   // 가는 길에 있는 걸 부순다: 창·문 쪽으로는 반 칸쯤만 비켜 감
    if (!cellOnSide(x, y, side)) c += 60;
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

  function cellCost(x, y, fl) {
    if (!inBounds(x, y)) return -1;
    if (stairRect[fl] && stairRect[fl][idx(x, y)]) return -1;
    var c = cell(x, y, fl);
    if (fl < 0) return BFLOOR[c] && !turretAt(x, y, fl) ? 1 : -1;
    if (fl > 0) return (c === 'i' || c === 'U' || c === 'G' || c === 'B') && !turretAt(x, y, fl) ? 1 : -1;
    if (c === 'U') return 1;
    if (isFloorChar(c)) {
      if (turretAt(x, y)) return -1;
      if (costSide) return inFoot(x, y) ? 1 : 4;
      return 1;
    }
    if (isSegmentChar(c)) return costSide ? segCostSide(x, y, costSide) : segCost(x, y);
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

  function stairUp(fl) {
    for (var i = 0; i < stairs.length; i++) if (stairs[i].fl === fl && stairs[i].to === fl + 1) return stairs[i];
    return null;
  }

  // 한 층의 흐름장. seeds: [[k, d], ...]
  function flowFloor(fl, seeds, out) {
    var F = out || flows[fl];
    F.fill(FLOW_INF);
    heapK.length = 0;
    heapD.length = 0;
    var dirs = [[1, 0], [-1, 0], [0, 1], [0, -1]];
    for (var s0 = 0; s0 < seeds.length; s0++) {
      var k0 = seeds[s0][0], c0 = seeds[s0][1];
      if (c0 < F[k0]) { F[k0] = c0; heapPush(k0, c0); }
    }
    var guard = 0;
    while (heapK.length && guard++ < 20000) {
      var kd = heapD[0];
      var k = heapPop();
      if (kd > F[k]) continue;
      var cx = k % W;
      var cy = (k / W) | 0;
      for (var d3 = 0; d3 < 4; d3++) {
        var nx = cx + dirs[d3][0];
        var ny = cy + dirs[d3][1];
        var cc = cellCost(nx, ny, fl);
        if (cc < 0) continue;
        var nk = idx(nx, ny);
        var nd = kd + cc;
        if (nd > 30000) nd = 30000;
        if (nd < F[nk]) {
          F[nk] = nd;
          heapPush(nk, nd);
        }
      }
    }
  }

  // 3층 금고에서 시작해 계단을 거슬러 1층 바깥까지 퍼진다.
  // 위층(2·3층)은 벽이 부서지지 않고 실내 터렛도 길을 막지 않으므로 불러올 때 한 번만 계산한다(refreshUpper).
  // 1층은 벽·문·창문 HP 와 바깥 터렛에 따라 바뀌므로 바뀔 때만 다시 계산한다(refreshGround).
  function refreshUpper() {
    var dirs = [[1, 0], [-1, 0], [0, 1], [0, -1]];
    var hx = heart[0];
    var hy = heart[1];
    var top = heartFl;
    if (top <= 0) { seedCost1F = 0; refreshCount.upper++; return; }
    var seeds = [];
    for (var d0 = 0; d0 < 4; d0++) {
      var sx = hx + dirs[d0][0];
      var sy = hy + dirs[d0][1];
      var c0 = cellCost(sx, sy, top);
      if (c0 >= 0) seeds.push([idx(sx, sy), c0]);
    }
    flowFloor(top, seeds);
    for (var fl = top - 1; fl >= 1; fl--) {
      var st = stairUp(fl);
      if (!st) { flows[fl].fill(FLOW_INF); continue; }
      flowFloor(fl, [[stairSeedIdx(st), upSeed(fl)]]);
    }
    for (var f2 = top + 1; f2 < NFL; f2++) flows[f2].fill(FLOW_INF);
    seedCost1F = upSeed(0);
    refreshCount.upper++;
  }
  // 흐름장 시작 칸: 경사로 발치(없으면 예전처럼 계단 칸)
  function stairSeedIdx(st) {
    var g = geomOf(st);
    return g ? idx(g.fx, g.fy) : idx(st.x, st.y);
  }
  // fl 층 오름 계단 칸의 비용 = 위층 도착 칸의 비용 + 2
  function upSeed(fl) {
    var st = stairUp(fl);
    if (!st) return FLOW_INF;
    var above = flows[fl + 1][idx(st.land[0], st.land[1])];
    if (above >= FLOW_INF) above = 20000;
    return Math.min(29000, above + 2 + (geomOf(st) ? 3 : 0));
  }
  function refreshGround() {
    var segs = DD.State.segments || [];
    for (var i = 0; i < segs.length; i++) segBand[segs[i].id] = band(segs[i]);
    if (heartFl === 0) {
      var dirs = [[1, 0], [-1, 0], [0, 1], [0, -1]], seeds = [];
      for (var d0 = 0; d0 < 4; d0++) {
        var sx = heart[0] + dirs[d0][0], sy = heart[1] + dirs[d0][1], c0 = cellCost(sx, sy, 0);
        if (c0 >= 0) seeds.push([idx(sx, sy), c0]);
      }
      flowFloor(0, seeds);
    } else {
      // TODO(계단이 여러 개인 단계가 생기면): 계단마다 줄 선 좀비 수 × 2 를 시작 비용에 더해 다른 계단으로 나뉘게
      var st = stairUp(0);
      if (!st) flows[0].fill(FLOW_INF);
      else flowFloor(0, [[stairSeedIdx(st), seedCost1F]]);
      // 방향별: 1~2일차는 앞마당 벽만 치게 한 안내용 규칙(segCost)을 그대로 쓰려고 공용 흐름장만
      sideOn = !!st && (DD.State.day || 1) > 2 && foot[2] >= foot[0];
      if (sideOn) {
        for (var si = 0; si < SIDES.length; si++) {
          costSide = SIDES[si];
          try { flowFloor(0, [[stairSeedIdx(st), Math.min(20000, seedCost1F)]], sideFlows[costSide]); } finally { costSide = null; }
        }
      }
    }
    groundDirty = false;
    groundUrgent = false;
    groundSince = 0;
    refreshCount.ground++;
    refreshBasement();
  }
  // 지하: 지하 계단 발치에서 퍼짐. 시작 비용 = 1층 도착 칸 비용 + 계단(1층 흐름장이 바뀔 때마다 같이)
  function refreshBasement() {
    if (!bgrid) return;
    var st = stairUp(-1);
    if (!st) { flows[-1].fill(FLOW_INF); return; }
    flowFloor(-1, [[stairSeedIdx(st), upSeed(-1)]]);
  }
  function band(seg) {
    if (!seg || seg.broken) return -1;
    return Math.ceil(((seg.hp || 0) + (seg.barricade || 0)) / 40);
  }
  // 구간 HP·바리케이드가 바뀐 뒤 부른다: 길찾기 비용 단계(40 HP 마다)가 바뀌었을 때만 1층을 다시 계산하도록 표시
  function noteSegHp(id) {
    var b = band(findSegment(id));
    if (segBand[id] !== b) groundDirty = true;
  }
  // 매 시뮬레이션 스텝(밤, Zombies.update 에서): 바뀐 게 있으면 1층 흐름장을 다시 계산
  function tick(dt) {
    if (!loaded) return;
    groundSince += dt;
    if (groundDirty && (groundUrgent || groundSince >= GROUND_MIN_GAP)) refreshGround();
  }
  function refreshFlow() {
    refreshUpper();
    refreshGround();
  }

  // 다음 칸. 멀쩡한 구간 칸이면 seg 에 id 를 담아 준다(그 칸을 공격해야 함).
  // bias(0~3): 같은 비용이면 좀비마다 다른 칸을 골라 한 줄로 뭉치지 않게 한다.
  function nextStep(x, y, bias, fl, side) {
    fl = fl | 0;
    var flow = (fl === 0 && sideOn && side && sideFlows[side]) ? sideFlows[side] : flows[fl];
    var cx = Math.floor(x);
    var cy = Math.floor(y);
    if (!inBounds(cx, cy)) { var tw = fl === 0 && town(); return tw ? tw.nextStep(x, y, bias, side) : null; }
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
    var res = { x: bx + 0.5, y: by + 0.5, seg: null, heart: false, stair: null };
    if (cell(bx, by, fl) === 'U') res.stair = stairAt(bx, by, fl);
    var id = fl === 0 ? segMap[idx(bx, by)] : null;
    if (id) {
      var seg = findSegment(id);
      if (seg && !seg.broken) res.seg = id;
    }
    var here = flow[idx(cx, cy)];
    if (here < FLOW_INF && here <= best && !res.seg) {
      // 이미 금고 옆
      if (fl === heartFl && Math.abs(cx - heart[0]) + Math.abs(cy - heart[1]) === 1) res.heart = true;
    }
    return res;
  }

  function targetNear(x, y, fl) {
    fl = fl | 0;
    var cx = Math.floor(x);
    var cy = Math.floor(y);
    var dirs = [[1, 0], [-1, 0], [0, 1], [0, -1]];
    for (var i = 0; i < 4; i++) {
      var nx = cx + dirs[i][0];
      var ny = cy + dirs[i][1];
      if (!inBounds(nx, ny)) continue;
      var c = cell(nx, ny, fl);
      if (c === 'H' && fl === heartFl) return { kind: 'heart', id: 'heart', x: nx, y: ny };
      if (fl !== 0) continue;
      var id = segMap[idx(nx, ny)];
      if (id) {
        var seg = findSegment(id);
        if (seg && !seg.broken) return { kind: 'segment', id: id, x: nx, y: ny };
      }
    }
    return null;
  }

  // 집 안(실내 i 칸)인지
  function isInside(x, y, fl) {
    var cx = Math.floor(x), cy = Math.floor(y);
    if (fl < 0) return true;   // 지하는 모두 '안'
    if (fl > 2) return false;  // 옥상은 바깥
    if (fl > 0) return inFoot(cx, cy) || isBooth(cx, cy);
    // 바깥벽 칸(얇은 벽) 안쪽 절반에 선 경우
    if (isEdgeCell(cx, cy)) return inThinRect(x, y);
    var c = cell(cx, cy);
    return c === 'i' || c === 'P' || c === 'H' || c === 'I' || c === 'U';
  }

  // 계단 칸이면 계단 정보
  function stairAt(x, y, fl) {
    var cx = Math.floor(x), cy = Math.floor(y);
    fl = fl | 0;
    for (var i = 0; i < stairs.length; i++) {
      var s = stairs[i];
      if (s.fl === fl && s.x === cx && s.y === cy) return s;
    }
    return null;
  }

  // 가장 가까운 계단(같은 층) — r 칸 안
  function stairNear(x, y, fl, r) {
    var best = null, bd = r == null ? 1.6 : r;
    for (var i = 0; i < stairs.length; i++) {
      var s = stairs[i];
      if (s.fl !== (fl | 0)) continue;
      var dx = s.x + 0.5 - x, dy = s.y + 0.5 - y, d = Math.sqrt(dx * dx + dy * dy);
      if (d < bd) { bd = d; best = s; }
    }
    return best;
  }

  // viewFl 층에서 좀비 z 가 보이는가(쏘거나 겨눌 수 있는가):
  // - 같은 층이면 보인다(계단을 오르는 좀비는 앞 절반은 아래층, 뒤 절반은 위층에 있다: z.fl 이 중간에 바뀜).
  // - 집 안(얇은 벽 사각형 안)의 좀비는 다른 층에서 안 보인다(바닥·천장이 가림).
  // - 집 밖 좀비(마당·2층 발코니)는 다른 층에서도 보인다. 단 위층에서 볼 때 2층 발코니 바로 밑 마당은 발코니 바닥이 가린다.
  function zVisible(viewFl, z) {
    if (!z) return false;
    var zf = z.fl | 0;
    viewFl = viewFl | 0;
    if (zf === viewFl) return true;
    if (z.climb) return viewFl === z.climb.from || viewFl === z.climb.to;
    if (zf < 0 || viewFl < 0) return false;   // 땅속과 땅 위는 서로 안 보임
    if (inThinRect(z.x, z.y)) return false;
    if (zf === 0 && viewFl > 0) {
      var zc = cell(Math.floor(z.x), Math.floor(z.y), 1);
      return zc !== 'B' && zc !== 'G';
    }
    return true;
  }

  // 스폰 지점의 방향 이름(북/남/동/서)
  function spawnSide(s) {
    var x = s[0], y = s[1];
    if (s.length > 2 && s[2]) return s[2];                 // 마을 거리 스폰 [x, y, side]
    if (!inBounds(x, y) && town()) { var ts = town().sideAt(x, y); if (ts) return ts; }
    if (y === 0) return 'n';
    if (y === H - 1) return 's';
    if (x === 0) return 'w';
    if (x === W - 1) return 'e';
    var dx = x - heart[0], dy = y - heart[1];
    if (Math.abs(dx) > Math.abs(dy)) return dx > 0 ? 'e' : 'w';
    return dy > 0 ? 's' : 'n';
  }

  function castRay(x, y, angle, maxDist, fl) {
    if (maxDist == null) maxDist = 64;
    fl = fl | 0;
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
    var ch = cell(mapX, mapY, fl);
    var segId = fl || !inBounds(mapX, mapY) ? null : (segMap[idx(mapX, mapY)] || null);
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
      if (!inBounds(mapX, mapY) && !(fl === 0 && town() && town().inTown(mapX, mapY))) break;
      var c = cell(mapX, mapY, fl);
      if (isSolid(mapX, mapY, 'ray', fl)) {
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
        segId = fl || !inBounds(mapX, mapY) ? null : (segMap[idx(mapX, mapY)] || null);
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
    syncStageMounts();
    var mts = stage.mounts || [];
    for (i = 0; i < mts.length; i++) {
      var m = mts[i];
      mounts.push({ id: m.id, type: m.type, x: m.x, y: m.y, fl: m.fl || 0, side: m.side || null });
    }

    heart = stage.heart || [16, 16];
    heartFl = stage.heartFloor == null ? 0 : stage.heartFloor;
    fgrid = [null, [], [], []];
    var fls = stage.floors || [];
    for (i = 0; i < fls.length && i < NFL - 1; i++) fgrid[i + 1] = fls[i].slice(0);
    stairs = (stage.stairs || []).map(function (q) { return { fl: q.fl, x: q.x, y: q.y, to: q.to, land: q.land.slice(0) }; });
    // 옥상(js/roof.js): 열렸으면 옥상 격자 + 3층 구석 사다리(경사로 없는 계단 한 쌍, ladder)
    var rf = DD.Roof && DD.Roof.mapFor ? DD.Roof.mapFor(si) : null;
    if (rf) {
      fgrid[3] = rf.grid.slice(0);
      for (i = 0; i < rf.stairs.length; i++) { var q3 = rf.stairs[i]; stairs.push({ fl: q3.fl, x: q3.x, y: q3.y, to: q3.to, land: q3.land.slice(0), ladder: true }); }
      setCh(2, rf.ladder[0], rf.ladder[1], 'Y');
    }
    foot = stage.footprint ? stage.footprint.slice(0) : [0, 0, -1, -1];
    // 2부 지하층(js/act2.js): 지하 격자·지하 계단(1층 남서쪽 구석)·지하 설치대를 이 단계에 덧붙인다
    bgrid = null; b2grid = null; MINF = 0;
    var ax = DD.Act2 && DD.Act2.basementFor ? DD.Act2.basementFor(si, stage) : null;
    if (ax && ax.grid) {
      bgrid = ax.grid.slice(0);
      MINF = -1;
      for (i = 0; i < (ax.stairs || []).length; i++) { var q2 = ax.stairs[i]; stairs.push({ fl: q2.fl, x: q2.x, y: q2.y, to: q2.to, land: q2.land.slice(0), dir: q2.dir || null }); }
      for (i = 0; i < (ax.top || []).length; i++) setCh(0, ax.top[i][0], ax.top[i][1], ax.top[i][2]);
      for (i = 0; i < (ax.mounts || []).length; i++) { var am = ax.mounts[i]; mounts.push({ id: am.id, type: am.type, x: am.x, y: am.y, fl: am.fl, side: null }); }
      // 3부 지하 2층(js/act3.js): 화물 승강기(경사로 없는 계단 한 쌍, ladder) + 미사일 연구소 격자
      var a3 = DD.Act3 && DD.Act3.b2For ? DD.Act3.b2For(si, stage) : null;
      if (a3 && a3.grid) {
        b2grid = a3.grid.slice(0);
        MINF = -2;
        for (i = 0; i < a3.stairs.length; i++) { var q4 = a3.stairs[i]; stairs.push({ fl: q4.fl, x: q4.x, y: q4.y, to: q4.to, land: q4.land.slice(0), ladder: true }); }
        setCh(-1, a3.lift[0], a3.lift[1], 'Y');
      }
    }
    buildStairGeo();
    spawns = stage.spawns || [];
    playerStart = stage.playerStart || [16, 16, 0];
    stageIndex = si;
    loaded = true;
    loadedSig = mountSig(si);
    segBand = {};
    refreshFlow();

    DD.State.turrets = syncTurrets(prevTurrets);

    var px = playerStart[0] + 0.5;
    var py = playerStart[1] + 0.5;
    if (!isSolid(px, py, 'player')) {
      DD.State.px = px;
      DD.State.py = py;
      DD.State.dir = playerStart[2] || 0;
      DD.State.floor = 0;
    }

    DD.Bus.emit('map:loaded', { stage: si });
  }

  // 단계 자료에 덧붙는 설치대(2부 지하 ib*·옥상 rp*·실내 ih*/ix*)를 지금 저장 상태로 맞춘다
  function syncStageMounts() {
    if (DD.Act2 && DD.Act2.syncMounts) DD.Act2.syncMounts();   // 2부 지하 설치대를 단계 자료에 넣고 빼기
    if (DD.Roof && DD.Roof.syncMounts) DD.Roof.syncMounts();   // 옥상 터렛 받침
    if (DD.Indoor && DD.Indoor.syncMounts) DD.Indoor.syncMounts();   // 실내 설치대 자유 배치(옮긴 자리·더 놓은 곳)
  }
  // 불러온 지도가 지금 저장 상태와 같은가(설치대 목록 + 옥상·지하 유무). 다르면 아침에 다시 불러온다 —
  // 이어하기: 처음 화면에서 저장 전 상태로 지도를 읽어 두었다가 저장을 불러오면 옥상·실내 추가·지하 설치대가 지도에 없어서
  // resyncTurrets 가 그 터렛을 버리던 문제.
  var loadedSig = '';
  function mountSig(si) {
    var stg = DD.Maps && DD.Maps.stages && DD.Maps.stages[si];
    var ms = (stg && stg.mounts) || [];
    var k = ms.map(function (m) { return m.id + ':' + m.x + ',' + m.y + ',' + (m.fl | 0); }).join('|');
    var rf = DD.Roof && DD.Roof.mapFor ? DD.Roof.mapFor(si) : null;
    k += '|R' + (rf ? 1 + (rf.sig || '') : 0);
    return k;
  }
  function setCh(fl, x, y, ch) {
    if (fl < -1) { if (b2grid) { var r2 = b2grid[y] || ''; b2grid[y] = r2.substring(0, x) + ch + r2.substring(x + 1); } return; }
    if (fl < 0) { if (bgrid) { var rb = bgrid[y] || ''; bgrid[y] = rb.substring(0, x) + ch + rb.substring(x + 1); } return; }
    if (fl > 0) { var r = fgrid[fl][y] || ''; fgrid[fl][y] = r.substring(0, x) + ch + r.substring(x + 1); }
    else { var r0 = grid[y] || ''; grid[y] = r0.substring(0, x) + ch + r0.substring(x + 1); }
  }
  function walkableCh(c, fl) { return fl < 0 ? !!BFLOOR[c] : fl > 0 ? c === 'i' : (c === 'i' || c === 'P'); }
  // 오름 계단마다 경사로를 만든다: 도착 칸 방향과 직각인 쪽으로 '앞 칸(E)'과 '발치(foot)'가 아래층 바닥이어야 한다.
  function buildStairGeo() {
    stairGeo = [];
    stairRect = [new Uint8Array(W * H), new Uint8Array(W * H), new Uint8Array(W * H), new Uint8Array(W * H)];
    stairRect[-1] = new Uint8Array(W * H); stairRect[-2] = new Uint8Array(W * H);
    for (var i = 0; i < stairs.length; i++) {
      var st = stairs[i];
      if (!(st.to > st.fl) || st.ladder) continue;
      var lx = Math.sign(st.land[0] - st.x), ly = Math.sign(st.land[1] - st.y);
      var cands = st.dir ? [st.dir] : lx ? [[0, 1], [0, -1]] : [[1, 0], [-1, 0]];
      var pick = null;
      for (var c = 0; c < cands.length && !pick; c++) {
        var dx = cands[c][0], dy = cands[c][1];
        var ex = st.x + dx, ey = st.y + dy, fx = st.x + 2 * dx, fy = st.y + 2 * dy;
        if (!inBounds(fx, fy)) continue;
        var ec = cell(ex, ey, st.fl), fc = cell(fx, fy, st.fl);
        if ((walkableCh(ec, st.fl) || ec === 'I') && walkableCh(fc, st.fl) && cell(ex, ey, st.to) !== 'U' && cell(ex, ey, st.to) !== 'L') pick = [dx, dy, ex, ey, fx, fy];
      }
      if (!pick) continue;
      var g = { st: st, fl: st.fl, to: st.to, x: st.x, y: st.y, dx: pick[0], dy: pick[1], ex: pick[2], ey: pick[3], fx: pick[4], fy: pick[5],
        lx: lx, ly: ly, land: st.land };
      g.x0 = Math.min(g.x, g.ex); g.y0 = Math.min(g.y, g.ey); g.x1 = Math.max(g.x, g.ex) + 1; g.y1 = Math.max(g.y, g.ey) + 1;
      // 발치 가장자리 가운데(높이 0)와 오르는 방향(-d)
      g.bx = g.x + 0.5 + 1.5 * g.dx; g.by = g.y + 0.5 + 1.5 * g.dy;
      if (cell(g.ex, g.ey, g.fl) === 'I') setCh(g.fl, g.ex, g.ey, 'i');
      setCh(g.to, g.ex, g.ey, 'V');
      stairRect[g.fl][idx(g.x, g.y)] = 1; stairRect[g.fl][idx(g.ex, g.ey)] = 1;
      stairGeo.push(g);
    }
  }
  function geomOf(st) {
    for (var i = 0; i < stairGeo.length; i++) if (stairGeo[i].st === st) return stairGeo[i];
    // 내림 계단 기록(st.fl > st.to)은 같은 자리의 오름 경사로
    for (var j = 0; j < stairGeo.length; j++) { var g = stairGeo[j]; if (st.x === g.x && st.y === g.y && st.fl === g.to && st.to === g.fl) return g; }
    return null;
  }
  // 점(x,y)이 들어 있는 경사로(직사각형 두 칸)
  function stairGeomAt(x, y) {
    for (var i = 0; i < stairGeo.length; i++) {
      var g = stairGeo[i];
      if (x >= g.x0 && x < g.x1 && y >= g.y0 && y < g.y1) return g;
    }
    return null;
  }
  // 경사로 위 높이(층 단위, 절대): 발치 가장자리 g.fl → U 칸 가운데 g.to, 그 안쪽은 평평한 꼭대기
  function rampZ(g, x, y) {
    var s = -((x - g.bx) * g.dx + (y - g.by) * g.dy);
    var t = s / STAIR_RUN;
    if (t < 0) t = 0; else if (t > 1) t = 1;
    return g.fl + (g.to - g.fl) * t;
  }
  // 발치 칸에 있으면 그 계단(좀비가 오르기 시작하는 곳)
  function stairFootAt(x, y, fl) {
    var cx = Math.floor(x), cy = Math.floor(y);
    for (var i = 0; i < stairGeo.length; i++) { var g = stairGeo[i]; if (g.fl === (fl | 0) && g.fx === cx && g.fy === cy) return g; }
    return null;
  }

  // 터렛을 현재 단계 설치대 위치에 다시 고정한다.
  // 설치대 배치가 바뀐(옛 세이브) 경우: 같은 id 설치대로 옮기고, id 가 없거나 겹치면
  // 옛 위치에서 가장 가까운 빈 설치대로, 빈 곳이 없으면 산 값 전액을 돌려준다.
  function syncTurrets(list) {
    list = list || [];
    var byId = {};
    var out = [];
    var orphans = [];
    var i, j;
    for (i = 0; i < mounts.length; i++) byId[mounts[i].id] = mounts[i];
    var byIdAll = {};
    for (i = 0; i < mounts.length; i++) byIdAll[mounts[i].id] = mounts[i];
    var taken = {};
    function mk(m, pt) {
      taken[m.id] = true;
      return {
        mountId: m.id,
        tid: pt.tid,
        level: pt.level || 1,
        fl: m.fl || 0,
        x: m.x + 0.5,
        y: m.y + 0.5,
        angle: pt.angle || 0,
        cooldown: 0,
        targetId: -1,
        kills: pt.kills || 0
      };
    }
    for (i = 0; i < list.length; i++) {
      var pt = list[i];
      if (!pt || !pt.tid) continue;
      var m = byId[pt.mountId];
      if (m && !taken[m.id]) out.push(mk(m, pt));
      else orphans.push(pt);
    }
    var refund = 0;
    for (i = 0; i < orphans.length; i++) {
      var o = orphans[i], best = null, bd = 1e9;
      var ofl = 0;
      if (byIdAll[o.mountId]) ofl = byIdAll[o.mountId].fl || 0;
      var ox = typeof o.x === 'number' ? o.x : heart[0] + 0.5, oy = typeof o.y === 'number' ? o.y : heart[1] + 0.5;
      for (j = 0; j < mounts.length; j++) {
        if (taken[mounts[j].id]) continue;
        if ((mounts[j].fl || 0) !== ofl) continue; // 바깥 터렛은 바깥 설치대로만
        var dx = mounts[j].x + 0.5 - ox, dy = mounts[j].y + 0.5 - oy, d = dx * dx + dy * dy;
        if (d < bd) { bd = d; best = mounts[j]; }
      }
      if (best) out.push(mk(best, o));
      else if (DD.Turrets && DD.Turrets.refundValue) refund += DD.Turrets.refundValue(o) * 2;
    }
    if (refund > 0) {
      DD.State.coins = (DD.State.coins || 0) + refund;
      setTimeout(function () {
        if (DD.Bus) DD.Bus.emit('toast', { text: '설치대 자리가 바뀌어 터렛 값 ' + refund + '코인을 돌려받았어요', duration: 3000 });
      }, 600);
    }
    return out;
  }

  // 세이브를 불러온 뒤 등: 터렛 좌표를 설치대에 다시 맞춘다
  function resyncTurrets() {
    if (!loaded) return;
    var before = JSON.stringify((DD.State.turrets || []).map(function (t) { return [t.mountId, t.x, t.y, t.fl || 0]; }));
    var prev = DD.State.turrets || [];
    var next = syncTurrets(prev);
    // 위치·설치대가 같으면 기존 객체(쿨다운 등)를 유지
    var after = JSON.stringify(next.map(function (t) { return [t.mountId, t.x, t.y, t.fl || 0]; }));
    if (before === after) return;
    DD.State.turrets = next;
    refreshFlow();
  }

  function computeMaxHp(type) {
    var reinforce = DD.State.reinforce || 'r_wood';
    var data = DD.Data.reinforce[reinforce];
    if (!data) {
      data = DD.Data.reinforce.r_wood || { wallHp: 50, doorHp: 30, windowHp: 20 };
    }
    var mul = DD.Cfg ? DD.Cfg.get('houseHp') : 1;
    if (type === 'door') return Math.round(data.doorHp * mul);
    if (type === 'window') return Math.round(data.windowHp * mul);
    return Math.round(data.wallHp * mul);
  }

  function init() {
    // 길 모양이 바뀌는 일: 밤에는 다음 스텝에 1층만 다시 계산(tick), 낮·상점에서는 바로(밤 스텝이 돌지 않으므로)
    function groundChanged() {
      groundDirty = true; groundUrgent = true;
      if (DD.State.state !== 'night') refreshGround();
    }
    DD.Bus.on('segment:broken', groundChanged);
    DD.Bus.on('segment:repaired', groundChanged);   // 금고 수리·아침 보수도 이 이벤트
    // 터렛: 위층(실내 설치대) 칸도 막으므로 위층 흐름장도 다시
    function turretsChanged() { if (loaded) refreshUpper(); groundChanged(); }
    DD.Bus.on('turret:placed', turretsChanged);
    DD.Bus.on('turret:removed', turretsChanged);
    // 밤 시작: 1~2일차 앞벽 가중치(segCost)·낮 동안의 바리케이드·보강이 반영되게(위층은 불러온 터렛 자리 반영)
    DD.Bus.on('night:start', function () { if (loaded) refreshUpper(); groundDirty = true; groundUrgent = true; });
    DD.Bus.on('expansion:done', function (payload) {
      var stage = payload ? payload.stage : DD.State.expansion;
      load(stage);
    });
    DD.Bus.on('day:start', function () {
      var current = DD.State.expansion || 0;
      syncStageMounts();
      if (current !== stageIndex || (DD.Act2 && DD.Act2.needsReload && DD.Act2.needsReload()) || mountSig(current) !== loadedSig) {
        load(current);
      } else {
        resyncTurrets();
      }
    });
    load(DD.State.expansion || 0);
  }

  Map.init = init;
  Map.load = load;
  Map.resyncTurrets = resyncTurrets;
  Map.cell = cell;
  Map.isSolid = isSolid;
  Map.segmentAt = segmentAt;
  Map.breakSegment = breakSegment;
  Map.repairSegment = repairSegment;
  Map.flowAt = flowAt;
  Map.refreshFlow = refreshFlow;
  Map.refreshGround = refreshGround;
  Map.noteSegHp = noteSegHp;
  Map.tick = tick;
  Map._refreshCount = refreshCount;
  Map.isGroundDirty = function () { return groundDirty; };
  Map.castRay = castRay;
  Map.castColumn = castColumn;
  Map.nextStep = nextStep;
  Map.targetNear = targetNear;
  Map.getHeart = function () {
    return heart;
  };
  Map.getHeartFloor = function () { return heartFl; };
  Map.getStairs = function () { return stairs; };
  Map.stairAt = stairAt;
  Map.stairGeoms = function () { return stairGeo; };
  Map.stairGeomAt = stairGeomAt;
  Map.stairGeomOf = geomOf;
  Map.stairFootAt = stairFootAt;
  Map.rampZ = rampZ;
  Map.STAIR_RUN = STAIR_RUN;
  Map.stairNear = stairNear;
  Map.zVisible = zVisible;
  Map.inFoot = function (x, y) { return inFoot(Math.floor(x), Math.floor(y)); };
  Map.footprint = function () { return foot; };
  Map.thinBoxes = thinBoxes;
  Map.inThinRect = inThinRect;
  Map.isBooth = isBooth;
  Map.isEdgeCell = isEdgeCell;
  Map.THIN = THIN;
  Map.floors = function () { return NFL; };
  // 2부 지하층
  Map.minFloor = function () { return MINF; };
  Map.topFloor = function () { return fgrid[3] && fgrid[3].length ? 3 : 2; };
  Map.hasBasement = function () { return !!bgrid; };
  Map.basementRows = function (fl) { return fl < -1 ? b2grid : bgrid; };
  Map.hasB2 = function () { return !!b2grid; };
  // 지하 칸 바꾸기(통로 개척: 무너진 칸 X → 바닥). 길찾기를 다시 하고 알린다
  Map.setBasementCell = function (x, y, ch) {
    if (!bgrid || !inBounds(x, y)) return;
    setCh(-1, x, y, ch);
    refreshBasement();
    DD.Bus.emit('map:basement', { x: x, y: y, ch: ch });
  };
  // 높이 0 의 판(1층 바닥·땅)이 (x,y) 에 있나 — 지하 계단 구멍만 뚫림(미사일)
  Map.slabZeroAt = function (x, y) {
    var cx = Math.floor(x), cy = Math.floor(y);
    if (!bgrid) return true;
    var c = cell(cx, cy, 0);
    if (c === 'V' || c === 'L') return false;
    return true;
  };
  Map.getMounts = function () {
    return mounts;
  };
  Map.getSpawns = function () {
    // 열린 마을 구역이 있는 방향은 그 거리에서 나온다(js/world.js)
    var tw = town();
    return tw ? tw.spawnList(spawns) : spawns;
  };
  Map.inBounds = inBounds;
  Map.spawnSide = spawnSide;
  Map.segSide = function (id) { var sg = findSegment(id); return sg ? segSideOf(sg) : '?'; };
  Map.sideFlowOn = function () { return sideOn; };
  Map.isInside = isInside;
  Map.markDirty = function () { groundDirty = true; groundUrgent = true; };
  Map.getPlayerStart = function () {
    return playerStart;
  };
  Map.getStageIndex = function () {
    return stageIndex;
  };

  DD.Map = Map;
})();
