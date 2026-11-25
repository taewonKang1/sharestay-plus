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

  var ITEM_TABLE = [
    { type: 'item_coin', weight: 6 },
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

  function pickWeighted(items) {
    var total = 0;
    for (var i = 0; i < items.length; i++) {
      total += items[i].weight;
    }
    var r = Math.random() * total;
    for (var j = 0; j < items.length; j++) {
      r -= items[j].weight;
      if (r <= 0) return items[j];
    }
    return items[items.length - 1];
  }

  function pickNextRegion() {
    var idx = REGION_ORDER.indexOf(DD.State.region || 'city');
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

  function placeProps(seg, region) {
    seg.props = [];
    var table = PROP_TABLE[region] || PROP_TABLE.city;
    var maxProps = MAX_PROPS_PER_SEG;
    for (var i = 0; i < maxProps; i++) {
      if (Math.random() < 0.3) {
        var item = pickWeighted(table);
        var xLane = item.side * (currentLaneCount / 2 + 0.5 + Math.random() * 1.5);
        seg.props.push({
          type: item.type,
          x_lane: xLane,
          z: seg.z,
          active: true
        });
      }
    }
  }

  function placeItems(seg) {
    seg.items = [];
    var base = 0.045;   // 이제 실제로 먹을 수 있으므로 빈도를 낮췄다
    var rate = getItemRate();
    var p = base * rate;
    if (p > 0.9) p = 0.9;
    if (p < 0) p = 0;
    if (Math.random() < p) {
      var item = pickWeighted(ITEM_TABLE);
      var xLane = (Math.random() - 0.5) * (currentLaneCount - 1);
      seg.items.push({
        type: item.type,
        x_lane: xLane,
        z: seg.z,
        active: true,
        collected: false
      });
    }
  }

  function createSegment(index, z, region) {
    var seg = {
      index: index,
      z: z,
      curve: 0,
      props: [],
      items: [],
      color: '#333'
    };
    placeProps(seg, region);
    placeItems(seg);
    return seg;
  }

  function rebuildSegments(startZ) {
    segments = [];
    segIndex = 0;
    var region = DD.State ? (DD.State.region || 'city') : 'city';
    for (var i = 0; i < VIEW_SEGMENTS; i++) {
      var z = startZ + i * SEG_LEN;
      var seg = createSegment(segIndex, z, region);
      seg.curve = 0;
      segments.push(seg);
      segIndex++;
    }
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
      var lastZ = segments[segments.length - 1].z + SEG_LEN;
      var newSeg = createSegment(segIndex, lastZ, region);
      segments.push(newSeg);
      segIndex++;
    }

    // 카메라 뒤쪽이 비면(출발 직후) 화면 아래가 검게 비므로 뒤로도 채운다
    var guard = 0;
    while (segments.length && segments[0].z - SEG_LEN > playerZ - camBack && guard++ < 40) {
      var backSeg = createSegment(-1, segments[0].z - SEG_LEN, region);
      backSeg.curve = 0; backSeg.items = []; backSeg.props = [];
      segments.unshift(backSeg);
    }

    var needed = Math.ceil((playerZ + MAX_Z * SEG_LEN - (segments[segments.length - 1].z + SEG_LEN)) / SEG_LEN);
    for (var n = 0; n < needed; n++) {
      var lastZ2 = segments[segments.length - 1].z + SEG_LEN;
      var newSeg2 = createSegment(segIndex, lastZ2, region);
      segments.push(newSeg2);
      segIndex++;
    }

    lastPlayerZ = playerZ;

    var regionInterval = getRegionInterval();
    regionTimer += dt;
    if (regionTimer >= regionInterval) {
      regionTimer = 0;
      lastRegion = DD.State.region || 'city';
      nextRegion = pickNextRegion();
      regionTransition = 1.0;
      if (DD.Bus) {
        DD.Bus.emit('region:change', { region: nextRegion });
      }
    }

    if (regionTransition > 0) {
      regionTransition -= dt * 2;
      if (regionTransition <= 0) {
        regionTransition = 0;
        DD.State.region = nextRegion;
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

    for (var j = 0; j < segments.length; j++) {
      var seg = segments[j];
      var segRegion = DD.State.region || 'city';
      if (regionTransition > 0) {
        var t2 = 1.0 - regionTransition;
        if (Math.random() < t2) {
          segRegion = nextRegion;
        }
      }
      if (seg.props.length === 0 || Math.random() < 0.02) {
        placeProps(seg, segRegion);
      }
      if (seg.items.length === 0 && Math.random() < 0.01) {
        placeItems(seg);
      }
    }
  }

  function project(x_lane, y_m, z_m, curveOffset_m) {
    if (!DD.State) return null;

    var phys = getPhysics();
    var camZ = DD.State.playerZ - phys.CAM_BACK;
    var dz = z_m - camZ;
    if (dz <= 0.1) return null;

    var worldX_m = x_lane * phys.LANE_W;
    var camX_m = DD.State.playerX * phys.LANE_W;
    var offset = curveOffset_m || 0;
    var dx = worldX_m - camX_m - offset;

    var dy = y_m - phys.CAM_H;
    var scale = phys.D * (DD.State.fovScale || 1) / dz;   // 니트로 때 시야가 넓어진다 (render.js updateFx)

    var screenX = 240 + scale * dx * 240;
    var screenY = phys.HORIZON_Y - scale * dy * 240;
    var halfWidthLanes = DD.State.roadHalfWidthLanes || (DD.State.laneCount / 2);
    var w = halfWidthLanes * phys.LANE_W * scale * 240;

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

  function curveAt(z) {
    var segIdx = Math.floor(z / SEG_LEN);
    if (segIdx < 0 || segIdx >= segments.length) return 0;
    return segments[segIdx].curve;
  }

  function regionAt(z) {
    return DD.State.region || 'city';
  }

  function getCurveOffset(z) {
    var camZ = DD.State.playerZ - getPhysics().CAM_BACK;
    var dz = z - camZ;
    if (dz <= 0) return 0;
    var offset = 0;
    var segIdx = Math.floor(DD.State.playerZ / SEG_LEN);
    var endIdx = Math.floor(z / SEG_LEN);
    for (var i = segIdx; i <= endIdx && i < segments.length; i++) {
      offset += segments[i].curve * SEG_LEN;
    }
    return offset * 0.01;
  }

  DD.Road = {
    init: init,
    update: update,
    project: project,
    projectTo: projectTo,
    getSegments: getSegments,
    curveAt: curveAt,
    regionAt: regionAt,
    getCurveOffset: getCurveOffset
  };

})();
