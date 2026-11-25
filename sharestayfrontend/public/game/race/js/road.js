(function () {
  'use strict';

  var SEG_LEN = 2;
  var MAX_Z = 200;
  var VIEW_SEGMENTS = Math.ceil(MAX_Z / SEG_LEN) + 2;
  var REGION_ORDER = ['city', 'coast', 'mountain'];
  var MOOD_ORDER = ['day', 'dusk', 'night', 'rain'];
  var LANE_TRANSITION = 2;
  var LANE_WARN = 3;
  var MAX_PROPS_PER_SEG = 2;
  var MAX_ITEMS_PER_SEG = 2;

  var CURVE_STRENGTH = {
    city: 1.2,
    coast: 1.8,
    mountain: 3.2
  };

  var PROP_TABLE = {
    city: [
      { type: 'prop_building', side: -1, weight: 3 },
      { type: 'prop_building', side: 1, weight: 3 },
      { type: 'prop_lamp', side: -1, weight: 2 },
      { type: 'prop_lamp', side: 1, weight: 2 },
      { type: 'prop_sign', side: -1, weight: 1 },
      { type: 'prop_sign', side: 1, weight: 1 }
    ],
    coast: [
      { type: 'prop_palm', side: -1, weight: 3 },
      { type: 'prop_palm', side: 1, weight: 3 },
      { type: 'prop_sign', side: -1, weight: 1 },
      { type: 'prop_sign', side: 1, weight: 1 },
      { type: 'prop_rock', side: -1, weight: 1 },
      { type: 'prop_rock', side: 1, weight: 1 }
    ],
    mountain: [
      { type: 'prop_pine', side: -1, weight: 3 },
      { type: 'prop_pine', side: 1, weight: 3 },
      { type: 'prop_tree', side: -1, weight: 1 },
      { type: 'prop_tree', side: 1, weight: 1 },
      { type: 'prop_rock', side: -1, weight: 2 },
      { type: 'prop_rock', side: 1, weight: 2 },
      { type: 'prop_barrier', side: -1, weight: 1 },
      { type: 'prop_barrier', side: 1, weight: 1 }
    ]
  };

  var ITEM_TABLE_SINGLE = [
    { type: 'item_nitro', weight: 2 },
    { type: 'item_wrench', weight: 1 }
  ];

  var segments = [];
  var segIndex = 0;
  var regionIndex = 0;
  var moodIndex = 0;
  var regionTimer = 0;
  var moodTimer = 0;
  var currentLaneCount = 3;
  var targetLaneCount = 3;
  var laneTransition = 0;
  var regionTransition = 0;
  var moodTransition = 0;
  var nextRegion = 'city';
  var nextMood = 'day';
  var lastRegion = 'city';
  var lastMood = 'day';
  var lastLaneCount = 3;
  var lastPlayerZ = 0;
  var lastTime = 0;
  var lastLaneTime = 0;
  var curveOffset = 0;
  var laneWarned = false;

  var cfgLanes4At = 60;
  var cfgLanes5At = 150;
  var cfgRegionInterval = 60;
  var cfgItemRate = 1;

  function cfg(key, def) {
    if (DD.Cfg && typeof DD.Cfg.get === 'function') {
      var v = DD.Cfg.get(key);
      if (typeof v === 'number') return v;
    }
    return def;
  }

  function readCfg() {
    cfgLanes4At = cfg('lanes4At', 60);
    cfgLanes5At = cfg('lanes5At', 150);
    cfgRegionInterval = cfg('regionInterval', 60);
    cfgItemRate = cfg('itemRate', 1);
  }

  function getPhysics() {
    return DD.Data.PHYSICS;
  }

  function getLaneCountForTime(t) {
    if (t < cfgLanes4At) return 3;
    if (t < cfgLanes5At) return 4;
    return 5;
  }

  function getRegionInterval() {
    return cfgRegionInterval;
  }

  function getItemRate() {
    return cfgItemRate;
  }

  // ===== 고정 시드 내용물 (2026-11 품질 개선 R1) =====
  // 예전엔 매 프레임 주사위를 다시 굴려 길가 물체·아이템이 깜빡이며 자리를 바꿨다.
  // 이제 세그먼트가 만들어질 때 '판 시드 + 세그먼트 번호' 해시로 한 번만 정한다 (같은 판이면 언제 봐도 같다).
  var runSeed = 1;
  var buildRegion = 'city';     // 지금 새로 만드는 세그먼트의 지역 (지역 경계는 z 로 정해진다)
  var coinRun = { lane: 0, left: 0 };

  function h01(i, k) {
    var x = (Math.imul(i | 0, 374761393) + Math.imul(k | 0, 668265263) + runSeed) | 0;
    x = Math.imul(x ^ (x >>> 13), 1274126177);
    x ^= x >>> 16;
    return (x >>> 0) / 4294967296;
  }

  function pickWeightedR(items, r) {
    var total = 0;
    for (var i = 0; i < items.length; i++) total += items[i].weight;
    r *= total;
    for (var j = 0; j < items.length; j++) {
      r -= items[j].weight;
      if (r <= 0) return items[j];
    }
    return items[items.length - 1];
  }

  function pickNextRegion() {
    var idx = REGION_ORDER.indexOf(buildRegion || 'city');
    if (idx < 0) idx = 0;
    return REGION_ORDER[(idx + 1) % REGION_ORDER.length];
  }

  function pickNextMood() {
    var idx = MOOD_ORDER.indexOf(DD.State.mood || 'day');
    if (idx < 0) idx = 0;
    var next = MOOD_ORDER[(idx + 1) % MOOD_ORDER.length];
    if (next === 'rain' && Math.random() > 0.3) {
      next = 'day';
    }
    return next;
  }

  // side: -1 왼쪽, 1 오른쪽. off: 길 가장자리에서 바깥으로 몇 차선 떨어졌는지 (차선 수가 늘어도 길 위로 올라오지 않게)
  function addProp(seg, type, side, off) {
    seg.props.push({ type: type, side: side, off: off, x_lane: 0, z: seg.z, active: true });
  }

  function placeProps(seg, region) {
    seg.props = [];
    var i = seg.index;
    if (i < 0) return;
    if (region === 'city') {
      // 건물은 양쪽에 줄지어, 가로등은 30m 마다 엇갈려, 표지판은 가끔
      if (i % 3 === 0 && h01(i, 1) < 0.85) addProp(seg, 'prop_building', -1, 2.0 + h01(i, 2) * 1.6);
      if (i % 3 === 1 && h01(i, 3) < 0.85) addProp(seg, 'prop_building', 1, 2.0 + h01(i, 4) * 1.6);
      if (i % 15 === 0) addProp(seg, 'prop_lamp', -1, 0.35);
      if (i % 15 === 7) addProp(seg, 'prop_lamp', 1, 0.35);
      if (i % 140 === 70) addProp(seg, 'prop_sign', 1, 0.9);
    } else if (region === 'coast') {
      // 왼쪽은 야자수 무리, 오른쪽(바다 쪽)은 가로등과 바위
      var grove = h01((i / 20) | 0, 5) < 0.65;      // 20칸(40m) 단위로 숲/빈터
      if (grove && i % 4 === 0) addProp(seg, 'prop_palm', -1, 0.7 + h01(i, 6) * 2.2);
      if (grove && i % 9 === 4 && h01(i, 7) < 0.6) addProp(seg, 'prop_palm', 1, 1.0 + h01(i, 8) * 1.5);
      if (i % 20 === 10) addProp(seg, 'prop_lamp', 1, 0.35);
      if (h01(i, 9) < 0.05) addProp(seg, 'prop_rock', 1, 0.9 + h01(i, 10) * 2);
      if (i % 160 === 80) addProp(seg, 'prop_sign', -1, 0.9);
    } else {
      // 산: 빽빽한 침엽수, 바위
      if (h01(i, 11) < 0.32) addProp(seg, 'prop_pine', -1, 0.8 + h01(i, 12) * 3.2);
      if (h01(i, 13) < 0.32) addProp(seg, 'prop_pine', 1, 0.8 + h01(i, 14) * 3.2);
      if (h01(i, 15) < 0.05) addProp(seg, 'prop_tree', h01(i, 16) < 0.5 ? -1 : 1, 1.2 + h01(i, 17) * 2);
      if (h01(i, 18) < 0.04) addProp(seg, 'prop_rock', h01(i, 19) < 0.5 ? -1 : 1, 0.7 + h01(i, 20) * 2);
      if (i % 120 === 60) addProp(seg, 'prop_sign', -1, 0.9);
    }
    // 지난 최고 거리 지점의 깃발 (표지판에 '최고 기록')
    var gd = DD.State ? DD.State.ghostDist : 0;
    if (gd > 0 && i === Math.round(gd / SEG_LEN)) {
      seg.props.push({ type: 'prop_sign', side: 1, off: 0.6, x_lane: 0, z: seg.z, active: true, label: '최고 기록', label2: (gd / 1000).toFixed(1) + 'km' });
    }
    // 급한 굽은 길 바깥쪽에 경고판 (오른쪽으로 굽으면 왼쪽이 바깥)
    if (region !== 'city' && Math.abs(seg.curve) > 2.4 && i % 6 === 0) {
      addProp(seg, 'prop_barrier', seg.curve > 0 ? -1 : 1, 0.3);
    }
  }

  function placeItems(seg) {
    seg.items = [];
    var i = seg.index;
    if (i < 15) return;
    var p = 0.045 * getItemRate();   // 세그먼트(2m)당 기대 아이템 수 (예전과 같은 양)
    if (p > 0.9) p = 0.9;
    if (p <= 0) return;
    var lanes = currentLaneCount;
    if (coinRun.left > 0) {
      if (i % 3 === 0) {
        seg.items.push({ type: 'item_coin', x_lane: coinRun.lane, z: seg.z, active: true, collected: false });
        coinRun.left--;
      }
      return;
    }
    // 동전은 한 차선에 5개씩 줄지어(따라가며 먹는 맛), 니트로·렌치는 하나씩
    var r = h01(i, 30);
    if (r < p * 0.67 / 5) {
      coinRun.lane = Math.floor(h01(i, 31) * lanes) - (lanes - 1) / 2;
      coinRun.left = 5;
    } else if (r < p * 0.67 / 5 + p * 0.33) {
      var item = pickWeightedR(ITEM_TABLE_SINGLE, h01(i, 32));
      var lane = Math.floor(h01(i, 33) * lanes) - (lanes - 1) / 2;
      seg.items.push({ type: item.type, x_lane: lane, z: seg.z, active: true, collected: false });
    }
  }

  // ===== 굽은 길과 언덕 (2026-11 품질 개선 R2) =====
  // 참고(MIT): jakesgordon/javascript-racer 의 구간(들어감·유지·나감) + 2차 누적 곡선, easeInOut 언덕.
  // 코드는 이 게임에 맞게 새로 작성. 길은 판 시드로 정해지는 구간을 끝없이 이어 붙인다.
  // curve 1 = 반지름 약 900m, 6 = 약 150m (K_CURVE 참고). y 는 세계 높이(m).
  var K_CURVE = 0.0044;          // 세그먼트마다 옆 기울기(m)가 curve × 이만큼 늘어난다
  var START_STRAIGHT = 150;      // 출발 후 300m 는 곧고 평평하게
  var ROAD_STYLE = {
    city: { straightP: 0.55, cMin: 0.6, cMax: 2.0, enter: [25, 50], hold: [30, 90], leave: [25, 50], hill: 6, maxY: 10, flatP: 0.5, flip: 0.5 },
    coast: { straightP: 0.3, cMin: 1.5, cMax: 3.8, enter: [40, 70], hold: [50, 120], leave: [40, 70], hill: 18, maxY: 25, flatP: 0.3, flip: 0.55 },
    mountain: { straightP: 0.15, cMin: 2.5, cMax: 6.0, enter: [25, 45], hold: [30, 80], leave: [25, 45], hill: 30, maxY: 45, flatP: 0.15, flip: 0.75 }
  };
  var gen = { sec: 0, k: 0, n: 0, enter: 0, hold: 0, curve: 0, y0: 0, y1: 0, sign: 1, lastY: 0 };

  function easeInOut(t) { return -Math.cos(t * Math.PI) / 2 + 0.5; }

  function genReset() {
    gen.sec = 0; gen.k = 0; gen.n = 0; gen.enter = 0; gen.hold = 0;
    gen.curve = 0; gen.y0 = 0; gen.y1 = 0; gen.sign = 1; gen.lastY = 0;
  }

  function newSection(i) {
    var s = ++gen.sec;
    var R = ROAD_STYLE[buildRegion] || ROAD_STYLE.city;
    gen.k = 0;
    gen.y0 = gen.lastY;
    if (i < START_STRAIGHT) {
      gen.enter = 0; gen.hold = START_STRAIGHT - i; gen.n = gen.hold; gen.curve = 0; gen.y1 = gen.y0;
      return;
    }
    var span = function (a, k) { return Math.round(a[0] + h01(s, k) * (a[1] - a[0])); };
    gen.enter = span(R.enter, 41);
    gen.hold = span(R.hold, 42);
    gen.n = gen.enter + gen.hold + span(R.leave, 43);
    if (h01(s, 44) < R.straightP) {
      gen.curve = 0;
    } else {
      if (h01(s, 45) < R.flip) gen.sign = -gen.sign;
      gen.curve = gen.sign * (R.cMin + h01(s, 46) * (R.cMax - R.cMin));
    }
    if (h01(s, 47) < R.flatP) {
      gen.y1 = gen.y0;
    } else {
      var dy = (h01(s, 48) * 2 - 1) * R.hill;
      var maxDy = gen.n * SEG_LEN * 0.1;           // 평균 경사 10% 이하
      if (dy > maxDy) dy = maxDy;
      if (dy < -maxDy) dy = -maxDy;
      var y1 = gen.y0 + dy;
      if (y1 > R.maxY || y1 < -R.maxY) y1 = gen.y0 - dy;   // 너무 높거나 낮으면 반대로
      gen.y1 = y1;
    }
  }

  function genNext(seg) {
    if (gen.k >= gen.n) newSection(seg.index);
    var k = gen.k, c = gen.curve;
    if (c !== 0) {
      if (k < gen.enter) c *= easeInOut(k / gen.enter);
      else if (k >= gen.enter + gen.hold) c *= 1 - easeInOut((k - gen.enter - gen.hold) / (gen.n - gen.enter - gen.hold));
    }
    seg.curve = c;
    seg.y = gen.y0 + (gen.y1 - gen.y0) * easeInOut((k + 1) / gen.n);   // 세그먼트 앞쪽 끝(z+SEG_LEN)의 높이
    seg.y0 = gen.lastY;                                                  // 뒤쪽 끝(z)의 높이
    gen.lastY = seg.y;
    gen.k++;
  }

  function createSegment(index, z, region, back) {
    var seg = {
      index: index,
      z: z,
      curve: 0,
      y0: 0,
      y: 0,
      region: region,
      props: [],
      items: [],
      color: '#333'
    };
    if (!back) genNext(seg);
    placeProps(seg, region);
    placeItems(seg);
    return seg;
  }

  function rebuildSegments(startZ) {
    segments = [];
    buildRegion = DD.State ? (DD.State.region || 'city') : 'city';
    coinRun.left = 0;
    genReset();
    segIndex = Math.round(startZ / SEG_LEN);
    for (var i = 0; i < VIEW_SEGMENTS; i++) {
      var z = segIndex * SEG_LEN;
      segments.push(createSegment(segIndex, z, buildRegion));
      segIndex++;
    }
  }

  function newRunSeed() {
    runSeed = (Math.floor(Math.random() * 4294967296) | 0) || 1;
  }

  function init() {
    readCfg();

    regionIndex = 0;
    moodIndex = 0;
    regionTimer = 0;
    moodTimer = 0;
    currentLaneCount = 3;
    targetLaneCount = 3;
    laneTransition = 0;
    regionTransition = 0;
    moodTransition = 0;
    nextRegion = 'city';
    nextMood = 'day';
    lastRegion = 'city';
    lastMood = 'day';
    lastLaneCount = 3;
    lastPlayerZ = 0;
    lastTime = 0;
    lastLaneTime = 0;
    curveOffset = 0;
    laneWarned = false;

    newRunSeed();
    rebuildSegments(0);

    if (DD.State) {
      DD.State.laneCount = 3;
      DD.State.roadHalfWidthLanes = 1.5;
      DD.State.region = 'city';
      DD.State.mood = 'day';
    }

    if (DD.Bus) {
      DD.Bus.on('race:start', function () {
        readCfg();
        // 지난 최고 거리 (그 지점에 '최고 기록' 표지판). 길을 다시 만들기 전에 읽는다
        try {
          var bb = DD.Save && DD.Save.getBest ? DD.Save.getBest('endless') : null;
          DD.State.ghostDist = bb && bb.distance > 300 ? bb.distance : 0;
        } catch (e) { DD.State.ghostDist = 0; }
        regionTimer = 0;
        moodTimer = 0;
        currentLaneCount = 3;
        targetLaneCount = 3;
        laneTransition = 0;
        regionTransition = 0;
        moodTransition = 0;
        nextRegion = 'city';
        nextMood = 'day';
        lastRegion = 'city';
        lastMood = 'day';
        lastLaneCount = 3;
        lastPlayerZ = 0;
        lastTime = 0;
        lastLaneTime = 0;
        curveOffset = 0;
        laneWarned = false;
        if (DD.State) {
          DD.State.laneCount = 3;
          DD.State.roadHalfWidthLanes = 1.5;
          DD.State.region = 'city';
          DD.State.mood = 'day';
        }
        newRunSeed();
        rebuildSegments(0);
      });
    }
  }

  function update(dt) {
    if (!DD.State) return;

    var playerZ = DD.State.playerZ || 0;
    var time = DD.State.time || 0;
    var phys = getPhysics();
    var camBack = phys.CAM_BACK;
    var region = DD.State.region || 'city';

    while (segments.length && segments[0].z + SEG_LEN < playerZ - camBack) {
      segments.shift();
      segments.push(createSegment(segIndex, segIndex * SEG_LEN, buildRegion));
      segIndex++;
    }

    // 카메라 뒤쪽이 비면(출발 직후) 화면 아래가 검게 비므로 뒤로도 채운다
    var guard = 0;
    while (segments.length && segments[0].z - SEG_LEN > playerZ - camBack && guard++ < 40) {
      var backSeg = createSegment(segments[0].index - 1, segments[0].z - SEG_LEN, segments[0].region, true);
      backSeg.y = backSeg.y0 = segments[0].y0;
      backSeg.items = []; backSeg.props = [];
      segments.unshift(backSeg);
    }

    var needed = Math.ceil((playerZ + MAX_Z * SEG_LEN - (segments[segments.length - 1].z + SEG_LEN)) / SEG_LEN);
    for (var n = 0; n < needed; n++) {
      segments.push(createSegment(segIndex, segIndex * SEG_LEN, buildRegion));
      segIndex++;
    }

    lastPlayerZ = playerZ;

    var regionInterval = getRegionInterval();
    regionTimer += dt;
    if (regionTimer >= regionInterval) {
      // 이제부터 만드는 세그먼트(시야 끝 너머)가 다음 지역이 된다. 플레이어가 그 경계를 지날 때 지역이 바뀐다.
      regionTimer = 0;
      buildRegion = pickNextRegion();
    }
    var here = segmentAt(playerZ);
    if (here && here.region && here.region !== DD.State.region) {
      lastRegion = DD.State.region || 'city';
      DD.State.region = here.region;
      if (DD.Bus) {
        DD.Bus.emit('region:change', { region: here.region, from: lastRegion });
      }
    }

    moodTimer += dt;
    if (moodTimer >= regionInterval) {
      moodTimer = 0;
      lastMood = DD.State.mood || 'day';
      nextMood = pickNextMood();
      moodTransition = 1.0;
      if (DD.Bus) {
        DD.Bus.emit('mood:change', { mood: nextMood });
      }
    }

    if (moodTransition > 0) {
      moodTransition -= dt * 2;
      if (moodTransition <= 0) {
        moodTransition = 0;
        DD.State.mood = nextMood;
      }
    }

    var targetLanes = getLaneCountForTime(time);
    if (targetLanes !== currentLaneCount) {
      targetLaneCount = targetLanes;
      laneTransition = 1.0;
      DD.State.laneCount = targetLaneCount;
      lastLaneCount = currentLaneCount;
      currentLaneCount = targetLaneCount;
      laneWarned = false;
    }

    if (laneTransition > 0) {
      laneTransition -= dt / LANE_TRANSITION;
      if (laneTransition <= 0) {
        laneTransition = 0;
      }
    }

    var t = 1.0 - laneTransition;
    var halfWidth = DD.Utils.lerp(lastLaneCount / 2, targetLaneCount / 2, t);
    DD.State.roadHalfWidthLanes = halfWidth;

    if (laneTransition > 0 && !laneWarned) {
      var timeToChange = laneTransition * LANE_TRANSITION;
      if (timeToChange <= LANE_WARN) {
        laneWarned = true;
        if (DD.Bus) {
          DD.Bus.emit('lanes:change', { from: lastLaneCount, to: targetLaneCount });
        }
      }
    }

    if (laneTransition === 0) {
      DD.State.roadHalfWidthLanes = targetLaneCount / 2;
    }

  }

  // ===== 화면 투영표 (프레임마다 한 번, 가까운 곳 → 먼 곳) =====
  // 점 n = 보이는 n 번째 세그먼트의 뒤쪽 끝. vx/vy = 길 중심의 세계 좌표(m, 카메라 세그먼트 기준), sx/sy/sc/sw = 화면 값.
  // clip[n] = 세그먼트 n 보다 가까운 길이 화면에서 가린 높이(y). 그 아래로 내려간 물체는 언덕 뒤라 잘라서 그린다.
  var VMAX = 260;
  var vz = new Float64Array(VMAX), vx = new Float64Array(VMAX), vy = new Float64Array(VMAX);
  var vsx = new Float64Array(VMAX), vsy = new Float64Array(VMAX), vsc = new Float64Array(VMAX), vsw = new Float64Array(VMAX);
  var vclip = new Float64Array(VMAX);
  var vvis = new Uint8Array(VMAX);
  var vseg = new Array(VMAX);
  var view = { n: 0, k0: 0, camZ: 0, camY: 0, camX: 0, scaleK: 1, z0: 0, half: 1.5, x: vsx, y: vsy, sc: vsc, w: vsw, clip: vclip, vis: vvis, seg: vseg, wx: vx, wy: vy, wz: vz, drawn: 0 };

  function roadYAt(z) {
    var seg = segmentAt(z);
    if (!seg) return 0;
    var t = (z - seg.z) / SEG_LEN;
    if (t < 0) t = 0; else if (t > 1) t = 1;
    return seg.y0 + (seg.y - seg.y0) * t;
  }

  // maxSegs: 그릴 세그먼트 수 (품질 단계별 거리)
  function buildView(maxSegs) {
    var S = DD.State, phys = getPhysics();
    var n = 0;
    view.n = 0;
    if (!segments.length) return view;
    var camZ = S.playerZ - phys.CAM_BACK;
    var k0 = Math.floor((camZ - segments[0].z) / SEG_LEN);
    if (k0 < 0) k0 = 0;
    var base = segments[k0];
    var pct = (camZ - base.z) / SEG_LEN;
    var camY = phys.CAM_H + roadYAt(S.playerZ) + (S.camBob || 0);
    var camX = (S.playerX || 0) * phys.LANE_W;
    var sk = phys.D * (S.fovScale || 1) * 240;
    var half = S.roadHalfWidthLanes || ((S.laneCount || 3) / 2);
    var halfM = half * phys.LANE_W;
    var x = 0, dx = -(base.curve * K_CURVE * pct);
    var maxy = 1e9;
    var last = Math.min(segments.length - 1, k0 + Math.min(maxSegs || 200, VMAX - 2));
    for (var k = k0; k <= last; k++) {
      var seg = segments[k];
      vz[n] = seg.z; vx[n] = x; vy[n] = seg.y0; vseg[n] = seg;
      var dz = seg.z - camZ;
      if (dz > 0.05) {
        var sc = sk / dz;
        vsc[n] = sc;
        vsx[n] = 240 + sc * (x - camX);
        vsy[n] = phys.HORIZON_Y - sc * (seg.y0 - camY);
        vsw[n] = sc * halfM;
      } else {
        vsc[n] = 0; vsx[n] = 240; vsy[n] = 1e6; vsw[n] = 0;
      }
      x += dx;
      dx += seg.curve * K_CURVE;
      n++;
    }
    // 마지막 점(가장 먼 세그먼트의 앞쪽 끝)
    var lastSeg = segments[last];
    vz[n] = lastSeg.z + SEG_LEN; vx[n] = x; vy[n] = lastSeg.y; vseg[n] = null;
    var dzl = vz[n] - camZ;
    vsc[n] = sk / dzl; vsx[n] = 240 + vsc[n] * (x - camX); vsy[n] = phys.HORIZON_Y - vsc[n] * (lastSeg.y - camY); vsw[n] = vsc[n] * halfM;
    // 가림: 가까운 세그먼트부터 화면에서 가장 높이 올라간 길(maxy)을 기억한다
    var drawn = 0;
    for (var i = 0; i < n; i++) {
      vclip[i] = maxy;
      var ok = vsc[i] > 0 && vsy[i + 1] < vsy[i] && vsy[i + 1] < maxy;
      vvis[i] = ok ? 1 : 0;
      if (ok) { maxy = vsy[i + 1]; drawn++; }
    }
    vclip[n] = maxy;
    view.n = n; view.k0 = k0; view.camZ = camZ; view.camY = camY; view.camX = camX; view.scaleK = sk;
    view.z0 = vz[0]; view.half = half; view.drawn = drawn;
    return view;
  }

  // z 가 투영표의 몇 번째 세그먼트인지 (-1 = 표 밖)
  function viewIndex(z) {
    if (!view.n) return -1;
    var i = Math.floor((z - view.z0) / SEG_LEN);
    if (i < 0 || i >= view.n) return -1;
    return i;
  }

  // 길 위의 한 점(차선 x, 노면 위 높이 y, 거리 z)을 화면으로. 굽은 길·언덕을 따른다 (curveOffset 인자는 예전 호환용, 무시)
  function project(x_lane, y_m, z_m, curveOffset_m) {
    if (!DD.State) return null;
    var phys = getPhysics();
    var camZ = DD.State.playerZ - phys.CAM_BACK;
    var dz = z_m - camZ;
    if (dz <= 0.1) return null;
    var wx = 0, wy = 0, camY = phys.CAM_H, camX = DD.State.playerX * phys.LANE_W;
    var i = viewIndex(z_m);
    if (i >= 0) {
      var t = (z_m - vz[i]) / SEG_LEN;
      wx = vx[i] + (vx[i + 1] - vx[i]) * t;
      wy = vy[i] + (vy[i + 1] - vy[i]) * t;
      camY = view.camY; camX = view.camX;
    } else if (view.n) {
      var j = z_m < view.z0 ? 0 : view.n;
      wx = vx[j]; wy = vy[j]; camY = view.camY; camX = view.camX;
    }
    var scale = phys.D * (DD.State.fovScale || 1) / dz;
    var k = scale * 240;
    var screenX = 240 + k * (x_lane * phys.LANE_W + wx - camX);
    var screenY = phys.HORIZON_Y - k * (y_m + wy - camY);
    var halfWidthLanes = DD.State.roadHalfWidthLanes || (DD.State.laneCount / 2);
    var w = halfWidthLanes * phys.LANE_W * k;

    if (_projOut) {
      _projOut.x = screenX; _projOut.y = screenY; _projOut.w = w; _projOut.scale = scale;
      return _projOut;
    }
    return { x: screenX, y: screenY, w: w, scale: scale };
  }

  // 렌더러용: 결과를 새 객체 대신 out 에 써서 프레임마다 수백 개씩 생기던 쓰레기를 없앤다
  var _projOut = null;
  function projectTo(out, x_lane, y_m, z_m, curveOffset_m) {
    _projOut = out;
    var r = project(x_lane, y_m, z_m, curveOffset_m);
    _projOut = null;
    return r;
  }

  function getSegments() {
    return segments;
  }

  // 세그먼트 배열은 앞에서 빠지고 뒤에 붙으므로 z 로 바로 찾을 때는 첫 세그먼트의 z 를 기준으로 한다
  function segmentAt(z) {
    if (!segments.length) return null;
    var k = Math.floor((z - segments[0].z) / SEG_LEN);
    if (k < 0) k = 0;
    if (k >= segments.length) k = segments.length - 1;
    return segments[k];
  }

  function curveAt(z) {
    var seg = segmentAt(z);
    return seg ? seg.curve : 0;
  }

  function regionAt(z) {
    var seg = segmentAt(z);
    return (seg && seg.region) || DD.State.region || 'city';
  }

  function getCurveOffset(z) {
    if (!segments.length) return 0;
    var offset = 0;
    var k0 = Math.floor((DD.State.playerZ - segments[0].z) / SEG_LEN);
    var k1 = Math.floor((z - segments[0].z) / SEG_LEN);
    if (k0 < 0) k0 = 0;
    for (var i = k0; i <= k1 && i < segments.length; i++) {
      offset += segments[i].curve * SEG_LEN;
    }
    return offset * 0.01;
  }

  // 시험용: 앞으로의 길을 지금 당장 지정한 지역으로 바꾼다 (스크린샷·측정용)
  function forceRegion(r) {
    if (REGION_ORDER.indexOf(r) < 0) return;
    buildRegion = r;
    regionTimer = 0;
    for (var i = 0; i < segments.length; i++) {
      segments[i].region = r;
      placeProps(segments[i], r);
    }
    if (DD.State) DD.State.region = r;
  }

  DD.Road = {
    forceRegion: forceRegion,
    buildView: buildView,
    viewIndex: viewIndex,
    roadYAt: roadYAt,
    K_CURVE: K_CURVE,
    SEG_LEN: SEG_LEN,
    init: init,
    update: update,
    project: project,
    projectTo: projectTo,
    getSegments: getSegments,
    curveAt: curveAt,
    segmentAt: segmentAt,
    regionAt: regionAt,
    getCurveOffset: getCurveOffset
  };

})();
