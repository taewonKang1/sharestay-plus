(function () {
  'use strict';

  var DD = window.DD = window.DD || {};

  // ---------------------------------------------------------------------------
  // 1. 전역 상태 (DD.State)
  // ---------------------------------------------------------------------------
  function freshState() {
    return {
      act2: null,
      world: null,       // 지상 마을(js/world.js): 열린 구역·주운 보급·기록. null = 아직 아무것도 안 열림
      state: 'menu',
      day: 1,
      phase: 'day',
      timeLeft: 90,
      coins: 0,
      hp: 100,
      maxHp: 100,
      houseHp: 0,
      houseMaxHp: 0,
      heartHp: 100,
      heartMaxHp: 100,
      zombies: [],
      turrets: [],
      expansion: 0,
      weapon: 'g_pistol',
      ammo: 17,
      reserve: 0,
      px: 0,
      py: 0,
      dir: 0,
      pitch: 0,
      zoom: 1,          // 저격 조준경 배율(1 = 없음)
      floor: 0,          // 플레이어가 있는 층 (0 = 1층, 1 = 2층, 2 = 3층)
      fps: 60,
      mission: null,
      guideTarget: null,
      combo: 0,
      kills: 0,
      inv: {
        guns: ['g_pistol'],
        ammo: { a_pistol: Infinity },
        special: {},
        loadedSpecial: {},
        mags: {},
        parts: {},
        magsOwned: [],
        partsOwned: [],
        opOwned: []
      },
      segments: [],
      traps: [],
      decor: [],
      indoor: { mounts: [], gates: {}, vault: 0 },   // 실내 방어(js/indoor.js): 공사한 실내 설치대 id·계단 철문 체력·금고 장치 단계
      reinforce: 'r_wood',
      speed: 1,              // 게임 배속(1·2·3·5·10). 저장 안 함 — 새 게임·이어하기는 1배속, 한 판 안에서는 낮·밤 넘어도 유지
      stats: {
        killsPlayer: 0,
        killsTurret: 0,
        shots: 0,
        hits: 0,
        bestCombo: 0,
        breaches: 0,
        headshots: 0,
        headshotsAll: 0
      },
      projectiles: [],
      effects: []
    };
  }

  DD.State = freshState();

  // 새 게임 초기 상태 (명세: 코인 0, g_pistol, 1일차, x0, r_wood)
  DD.State.reset = function (newGame) {
    var s = freshState();
    if (newGame) {
      s.state = 'day';
      s.phase = 'day';
      s.day = 1;
      s.timeLeft = 90;
      s.coins = 0;
      s.weapon = 'g_pistol';
      s.ammo = 17;
      s.reserve = 0;
      s.expansion = 0;
      s.reinforce = 'r_wood';
      s.heartHp = 100;
      s.heartMaxHp = 100;
      s.hp = 100;
      s.maxHp = 100;
      s.px = 0;
      s.py = 0;
      s.dir = 0;
      s.pitch = 0;
      s.floor = 0;
      s.mission = null;
      s.combo = 0;
      s.kills = 0;
      s.inv.guns = ['g_pistol'];
      s.inv.ammo = { a_pistol: Infinity };
      s.inv.special = {};
      s.inv.loadedSpecial = {};
      s.inv.mags = {};
      s.inv.parts = {};
      s.inv.magsOwned = [];
      s.inv.partsOwned = [];
      s.inv.opOwned = [];
      s.segments = [];
      s.traps = [];
      s.decor = [];
      s.stats.killsPlayer = 0;
      s.stats.killsTurret = 0;
      s.stats.shots = 0;
      s.stats.hits = 0;
      s.stats.bestCombo = 0;
      s.stats.breaches = 0;
      s.stats.bestComboAll = 0;
      s.stats.headshots = 0;
      s.stats.headshotsAll = 0;
      s.projectiles = [];
      s.effects = [];
    }
    // 기존 참조를 유지하면서 필드를 갱신 (다른 모듈이 DD.State 를 참조 중일 수 있음)
    var keys = Object.keys(s);
    for (var i = 0; i < keys.length; i++) {
      DD.State[keys[i]] = s[keys[i]];
    }
  };

  // ---------------------------------------------------------------------------
  // 2. 이벤트 버스 (DD.Bus)
  // ---------------------------------------------------------------------------
  var Bus = (function () {
    var handlers = {};

    function on(event, cb) {
      if (!cb) return;
      if (!handlers[event]) handlers[event] = [];
      handlers[event].push(cb);
    }

    function off(event, cb) {
      var list = handlers[event];
      if (!list) return;
      if (!cb) {
        handlers[event] = [];
        return;
      }
      for (var i = list.length - 1; i >= 0; i--) {
        if (list[i] === cb) {
          list.splice(i, 1);
        }
      }
    }

    function emit(event, payload) {
      var list = handlers[event];
      if (!list) return;
      // 복사해서 순회 (핸들러가 off 를 호출해도 안전)
      var copy = list.slice(0);
      for (var i = 0; i < copy.length; i++) {
        try {
          copy[i](payload);
        } catch (err) {
          console.error('[DD.Bus] handler error for "' + event + '":', err);
        }
      }
    }

    return { on: on, off: off, emit: emit };
  })();
  DD.Bus = Bus;

  // ---------------------------------------------------------------------------
  // 3. 유틸리티 (DD.Utils)
  // ---------------------------------------------------------------------------
  // 한국어 조사: 마지막 글자 받침에 따라 고른다. josa('권총', '으로/로') → '권총으로'
  // pair: '을/를', '이/가', '은/는', '과/와', '으로/로' (받침 있을 때/없을 때). ㄹ받침 + 으로/로 → 로
  function josa(word, pair) {
    word = String(word == null ? '' : word);
    var p = String(pair || '을/를').split('/'), withB = p[0], noB = p[1] || p[0];
    var t = word.replace(/[\s)」』"'\]]+$/, '');
    var code = t.length ? t.charCodeAt(t.length - 1) : 0;
    var hasB, rieul = false;
    if (code >= 0xAC00 && code <= 0xD7A3) {
      var jong = (code - 0xAC00) % 28;
      hasB = jong !== 0; rieul = jong === 8;
    } else if (/[0-9]$/.test(t)) {
      hasB = '013678'.indexOf(t.charAt(t.length - 1)) !== -1; rieul = /[178]$/.test(t);
    } else {
      hasB = /[lmnLMN]$/.test(t); rieul = /[lL]$/.test(t);
    }
    var pick = hasB ? withB : noB;
    if (withB === '으로' && rieul) pick = '로';
    return word + pick;
  }
  DD.josa = josa;

  DD.Utils = {
    clamp: function (val, min, max) {
      if (val < min) return min;
      if (val > max) return max;
      return val;
    },
    lerp: function (a, b, t) {
      return a + (b - a) * t;
    },
    dist: function (x1, y1, x2, y2) {
      var dx = x2 - x1;
      var dy = y2 - y1;
      return Math.sqrt(dx * dx + dy * dy);
    },
    angleTo: function (x1, y1, x2, y2) {
      return Math.atan2(y2 - y1, x2 - x1);
    },
    randInt: function (min, max) {
      min = Math.floor(min);
      max = Math.floor(max);
      return Math.floor(Math.random() * (max - min + 1)) + min;
    },
    randFloat: function (min, max) {
      return Math.random() * (max - min) + min;
    }
  };

  // ---------------------------------------------------------------------------
  // 4. 저장소 (DD.Save)
  // ---------------------------------------------------------------------------
  var SAVE_KEY = 'zhbeta_save_v1';
  var BEST_KEY = 'zhbeta_best_v1';
  var SETTINGS_KEY = 'zhbeta_settings_v1';
  var SAVE_VERSION = 1;

  function readLS(key) {
    try {
      var raw = window.localStorage.getItem(key);
      if (raw == null) return null;
      return JSON.parse(raw);
    } catch (e) {
      return null;
    }
  }

  function writeLS(key, val) {
    try {
      window.localStorage.setItem(key, JSON.stringify(val));
    } catch (e) {
      // 사생활 모드 등: 무시
    }
  }

  function pickProgress(s) {
    return {
      day: s.day,
      coins: s.coins,
      weapon: s.weapon,
      ammo: s.ammo,
      reserve: s.reserve,
      expansion: s.expansion,
      reinforce: s.reinforce,
      heartHp: s.heartHp,
      heartMaxHp: s.heartMaxHp,
      houseHp: s.houseHp,
      houseMaxHp: s.houseMaxHp,
      inv: {
        guns: s.inv.guns.slice(0),
        ammo: Object.assign({}, s.inv.ammo),
        special: Object.assign({}, s.inv.special),
        loadedSpecial: Object.assign({}, s.inv.loadedSpecial),
        mags: Object.assign({}, s.inv.mags),
        parts: Object.assign({}, s.inv.parts),
        magLeft: Object.assign({}, s.inv.magLeft || {}),   // 탄창 잔량(없으면 불러올 때 꽉 찬 탄창 = 공짜 재장전)
        magsOwned: s.inv.magsOwned.slice(0),
        partsOwned: s.inv.partsOwned.slice(0),
        opOwned: (s.inv.opOwned || []).slice(0)
      },
      turrets: s.turrets.map(function (t) {
        return {
          mountId: t.mountId,
          tid: t.tid,
          level: t.level,
          x: t.x,
          y: t.y,
          fl: t.fl || 0,
          angle: t.angle,
          cooldown: t.cooldown,
          targetId: t.targetId,
          kills: t.kills
        };
      }),
      segments: s.segments.map(function (seg) {
        return {
          id: seg.id,
          type: seg.type,
          cells: seg.cells.map(function (c) { return [c[0], c[1]]; }),
          hp: seg.hp,
          maxHp: seg.maxHp,
          broken: seg.broken,
          barricade: seg.barricade
        };
      }),
      traps: s.traps.map(function (t) {
        return { id: t.id, tid: t.tid, x: t.x, y: t.y, fl: t.fl || 0, cooldown: t.cooldown };
      }),
      indoor: JSON.parse(JSON.stringify(s.indoor || { mounts: [], gates: {}, vault: 0 })),
      decor: s.decor.map(function (d) {
        return { id: d.id, did: d.did, x: d.x, y: d.y };
      }),
      mission: s.mission,
      totalKills: s.totalKills || 0,
      act2: s.act2 ? JSON.parse(JSON.stringify(s.act2)) : null,   // 2부(js/act2.js), 없으면 null
      world: s.world ? JSON.parse(JSON.stringify(s.world)) : null, // 지상 마을(js/world.js), 없으면 null
      chapters: pickChapters(s)                                    // 3부부터: DD.Chapters.register('act3', …) 한 장들(없으면 {})
    };
  }

  // 이야기 장(3부·4부…) 저장 틀: 모듈이 DD.Chapters.register(key, { sanitize: fn }) 하면 progress.chapters[key] 로 저장·불러오기.
  // 상태는 DD.State[key](없으면 그 장이 아직 안 켜진 것). 2부는 예전 그대로 progress.act2(옛 저장 호환).
  var chapterDefs = {};
  DD.Chapters = {
    register: function (key, def) { if (key && key !== 'act2' && def) chapterDefs[key] = def; },
    keys: function () { return Object.keys(chapterDefs); }
  };
  function pickChapters(s) {
    var out = {};
    for (var k in chapterDefs) if (s[k]) { try { out[k] = JSON.parse(JSON.stringify(s[k])); } catch (e) { } }
    return out;
  }
  function applyChapters(p, s) {
    var ch = (p && p.chapters && typeof p.chapters === 'object') ? p.chapters : {};
    for (var k in chapterDefs) {
      var d = chapterDefs[k];
      try { s[k] = ch[k] ? (d.sanitize ? d.sanitize(ch[k]) : ch[k]) : null; } catch (e) { s[k] = null; }
    }
  }
  function applyProgress(p) {
    if (!p) return;
    var s = DD.State;
    applyChapters(p, s);
    s.act2 = (p.act2 && DD.Act2 && DD.Act2.sanitize) ? DD.Act2.sanitize(p.act2) : null;
    if (DD.Act2 && DD.Act2.syncMounts) DD.Act2.syncMounts();
    s.world = (p.world && DD.World && DD.World.sanitize) ? DD.World.sanitize(p.world) : null;
    if (typeof p.day === 'number') s.day = p.day;
    if (typeof p.coins === 'number') s.coins = p.coins;
    if (typeof p.weapon === 'string') s.weapon = p.weapon;
    if (typeof p.ammo === 'number') s.ammo = p.ammo;
    if (typeof p.reserve === 'number') s.reserve = p.reserve;
    if (typeof p.expansion === 'number') s.expansion = p.expansion;
    if (typeof p.reinforce === 'string') s.reinforce = p.reinforce;
    if (typeof p.heartHp === 'number') s.heartHp = p.heartHp;
    if (typeof p.heartMaxHp === 'number') s.heartMaxHp = p.heartMaxHp;
    if (typeof p.houseHp === 'number') s.houseHp = p.houseHp;
    if (typeof p.houseMaxHp === 'number') s.houseMaxHp = p.houseMaxHp;
    if (p.inv) {
      // 새 inv 객체: 무기 모듈이 '불러오기' 로 알아채고 탄창을 저장값으로 다시 읽음(같은 객체면 들고 있던 총의 탄을 엉뚱한 총에 옮겨 담았다)
      s.inv = Object.assign({}, s.inv);
      if (Array.isArray(p.inv.guns) && p.inv.guns.length) s.inv.guns = p.inv.guns.slice(0);
      if (p.inv.ammo) s.inv.ammo = Object.assign({}, p.inv.ammo);
      if (p.inv.special) s.inv.special = Object.assign({}, p.inv.special);
      if (p.inv.loadedSpecial) s.inv.loadedSpecial = Object.assign({}, p.inv.loadedSpecial);
      if (p.inv.mags) s.inv.mags = Object.assign({}, p.inv.mags);
      if (p.inv.parts) s.inv.parts = Object.assign({}, p.inv.parts);
      s.inv.magLeft = {};
      if (p.inv.magLeft && typeof p.inv.magLeft === 'object') for (var mk in p.inv.magLeft) {
        if (typeof p.inv.magLeft[mk] === 'number' && p.inv.magLeft[mk] >= 0) s.inv.magLeft[mk] = p.inv.magLeft[mk];
      }
      // 옛 저장(magLeft 없음): 들고 있던 총의 탄창만 ammo 로
      if (typeof p.weapon === 'string' && typeof p.ammo === 'number' && typeof s.inv.magLeft[p.weapon] !== 'number') s.inv.magLeft[p.weapon] = p.ammo;
      if (Array.isArray(p.inv.magsOwned)) s.inv.magsOwned = p.inv.magsOwned.slice(0);
      if (Array.isArray(p.inv.partsOwned)) s.inv.partsOwned = p.inv.partsOwned.slice(0);
      // 전설 파츠(예전 저장엔 없음 → 빈 목록). 없는 id 는 버림
      s.inv.opOwned = [];
      if (Array.isArray(p.inv.opOwned)) for (var oi = 0; oi < p.inv.opOwned.length; oi++) {
        var oid = p.inv.opOwned[oi];
        if (typeof oid === 'string' && DD.Data && DD.Data.opParts && DD.Data.opParts[oid] && s.inv.opOwned.indexOf(oid) === -1) s.inv.opOwned.push(oid);
      }
    }
    if (Array.isArray(p.turrets)) {
      s.turrets = p.turrets.slice(0);
      // 설치대 자리·층은 지도에서 다시 읽음(옛 저장: fl 없음, 2층 설치대가 벽 칸 → 발코니로 옮겨짐)
      var stg = DD.Maps && DD.Maps.stages && DD.Maps.stages[s.expansion || 0];
      if (stg && stg.mounts) s.turrets.forEach(function (t) {
        for (var i = 0; i < stg.mounts.length; i++) {
          var m = stg.mounts[i];
          if (m.id === t.mountId) { t.x = m.x + 0.5; t.y = m.y + 0.5; t.fl = m.fl || 0; break; }
        }
      });
    }
    if (Array.isArray(p.segments)) s.segments = p.segments.slice(0);
    if (Array.isArray(p.traps)) s.traps = p.traps.slice(0);
    if (Array.isArray(p.decor)) s.decor = p.decor.slice(0);
    // 실내 방어(없으면 옛 저장 → 아무것도 없음)
    s.indoor = { mounts: [], gates: {}, vault: 0 };
    if (p.indoor && typeof p.indoor === 'object') {
      if (Array.isArray(p.indoor.mounts)) s.indoor.mounts = p.indoor.mounts.filter(function (m) { return typeof m === 'string'; });
      if (p.indoor.gates && typeof p.indoor.gates === 'object') for (var gk in p.indoor.gates) {
        var gv = p.indoor.gates[gk];
        if (gv && typeof gv.hp === 'number') s.indoor.gates[gk] = { hp: Math.max(0, gv.hp) };
      }
      if (typeof p.indoor.vault === 'number') s.indoor.vault = Math.max(0, Math.min(3, p.indoor.vault | 0));
      // 자유 배치(js/indoor.js): 옮긴 기본 설치대 자리 pos{ih0~2} · 더 놓은 설치대 extra[ix*] (층마다 3곳까지)
      var okXY = function (q) { return q && (q.x | 0) >= 1 && (q.x | 0) <= 30 && (q.y | 0) >= 1 && (q.y | 0) <= 30; };
      if (p.indoor.pos && typeof p.indoor.pos === 'object') { s.indoor.pos = {}; for (var pk in p.indoor.pos) if (/^ih[0-2]$/.test(pk) && okXY(p.indoor.pos[pk])) s.indoor.pos[pk] = { x: p.indoor.pos[pk].x | 0, y: p.indoor.pos[pk].y | 0 }; }
      if (Array.isArray(p.indoor.extra)) {
        var exSeen = {}, exN = [0, 0, 0];
        s.indoor.extra = p.indoor.extra.filter(function (q) { var f = q ? q.fl | 0 : -1; var ok = q && /^ix\d+$/.test(q.id) && !exSeen[q.id] && f >= 0 && f <= 2 && exN[f] < 3 && okXY(q); if (ok) { exSeen[q.id] = 1; exN[f]++; } return ok; })
          .map(function (q) { var o = { id: q.id, fl: q.fl | 0, x: q.x | 0, y: q.y | 0 }; if (q.paid > 0) o.paid = q.paid | 0; return o; });
      }
    }
    if (p.mission) s.mission = p.mission;
    if (typeof p.totalKills === 'number') s.totalKills = p.totalKills;
  }

  DD.Save = {
    save: function () {
      var s = DD.State;
      var data = {
        version: SAVE_VERSION,
        progress: pickProgress(s)
      };
      writeLS(SAVE_KEY, data);
      // 최고 일차 기록
      try {
        var best = readLS(BEST_KEY);
        var bestDay = best && typeof best.day === 'number' ? best.day : 0;
        if (s.day > bestDay) {
          writeLS(BEST_KEY, { day: s.day });
        }
      } catch (e) {
        // ignore
      }
    },
    load: function () {
      var data = readLS(SAVE_KEY);
      if (!data) return false;
      if (data.version !== SAVE_VERSION) return false;
      if (!data.progress) return false;
      applyProgress(data.progress);
      return true;
    },
    hasSave: function () {
      var data = readLS(SAVE_KEY);
      return !!(data && data.version === SAVE_VERSION && data.progress);
    },
    loadSettings: function () {
      var s = readLS(SETTINGS_KEY);
      if (!s) return null;
      return s;
    },
    saveSettings: function (settings) {
      writeLS(SETTINGS_KEY, settings || {});
    },
    clear: function () {
      try {
        window.localStorage.removeItem(SAVE_KEY);
        window.localStorage.removeItem(BEST_KEY);
      } catch (e) {
        // ignore
      }
    }
  };

  // ---------------------------------------------------------------------------
  // 5. FX (DD.FX) — 투사체/효과 풀링
  // ---------------------------------------------------------------------------
  var MAX_PROJECTILES = 80;
  var MAX_EFFECTS = 400;
  var ZOMBIE_HIT_RADIUS = 0.35;
  var GRAVITY = 4.0; // z 단위 / 초^2 (효과용)

  var projPool = [];
  var effPool = [];
  var projIdCounter = 1;

  function newProjectile() {
    var p = projPool.pop();
    if (!p) {
      p = {};
    }
    p.id = projIdCounter++;
    p.owner = 'player';
    p.kind = 'grenade';
    p.x = 0;
    p.y = 0;
    p.vx = 0;
    p.vy = 0;
    p.dmg = 0;
    p.radius = 0;
    p.life = 0;
    p.effect = 'none';
    p.fl = 0;
    // 3D 상태(유도 미사일은 missiles.js 가 채움): 높이 z(층 단위), vz, 종류 type, 목표 targetId
    p.z = 0.32;
    p.vz = 0;
    p.type = '';
    p.targetId = -1;
    p.homing = false;
    return p;
  }

  function newEffect() {
    var e = effPool.pop();
    if (!e) {
      e = {};
    }
    e.kind = 'slime';
    e.x = 0;
    e.y = 0;
    e.z = 0;
    e.t = 0;
    e.life = 0;
    e.vx = 0;
    e.vy = 0;
    e.color = '#7CFC00';
    return e;
  }

  function isSolidAt(x, y, fl) {
    var Map = DD.Map;
    if (!Map || typeof Map.isSolid !== 'function') return false;
    var cx = Math.floor(x);
    var cy = Math.floor(y);
    try {
      return !!Map.isSolid(cx, cy, 'projectile', fl | 0);
    } catch (e) {
      return false;
    }
  }

  function damageZombiesAt(x, y, radius, dmg, source, fl) {
    var Z = DD.Zombies;
    if (!Z || typeof Z.damageArea !== 'function') return;
    try {
      Z.damageArea(x, y, radius, dmg, source, fl | 0);
    } catch (e) {
      // ignore
    }
  }

  function spawnExplosion(x, y, radius, fl) {
    var count = 14;
    // 위층에서 쏜 로켓이 창밖 마당에서 터지면 땅 높이에서 터진 것으로 그림
    var efl = fl | 0;
    if (efl && DD.Map && DD.Map.inFoot && !DD.Map.inFoot(x, y)) efl = 0;
    for (var i = 0; i < count; i++) {
      var ang = (i / count) * Math.PI * 2;
      var spd = DD.Utils.randFloat(1.0, 3.0);
      FX.effect('explosion', x, y, {
        fl: efl,
        z: 0.2,
        life: DD.Utils.randFloat(0.3, 0.6),
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd,
        color: '#FFA500'
      });
    }
    // 중심 밝은 점
    FX.effect('spark', x, y, { fl: efl, z: 0.3, life: 0.2, color: '#FFFF00' });
  }

  var FX = {
    projectile: function (obj) {
      var arr = DD.State.projectiles;
      if (arr.length >= MAX_PROJECTILES) return null;
      var p = newProjectile();
      if (obj) {
        if (obj.id != null) p.id = obj.id;
        if (obj.owner) p.owner = obj.owner;
        if (obj.kind) p.kind = obj.kind;
        if (obj.x != null) p.x = obj.x;
        if (obj.y != null) p.y = obj.y;
        if (obj.vx != null) p.vx = obj.vx;
        if (obj.vy != null) p.vy = obj.vy;
        if (obj.dmg != null) p.dmg = obj.dmg;
        if (obj.radius != null) p.radius = obj.radius;
        if (obj.life != null) p.life = obj.life;
        if (obj.effect) p.effect = obj.effect;
        if (obj.fl) p.fl = obj.fl | 0;
        p.z = obj.z != null ? obj.z : p.fl + 0.32;
        if (obj.vz != null) p.vz = obj.vz;
        p.type = obj.type || p.kind;
        if (obj.targetId != null) p.targetId = obj.targetId;
        p.homing = !!obj.homing;
      }
      arr.push(p);
      return p;
    },
    effect: function (kind, x, y, opts) {
      var arr = DD.State.effects;
      if (arr.length >= MAX_EFFECTS) return null;
      var e = newEffect();
      e.kind = kind || 'slime';
      e.x = x || 0;
      e.y = y || 0;
      e.z = 0;
      e.t = 0;
      e.life = 0.5;
      e.vx = 0;
      e.vy = 0;
      e.color = '#7CFC00';
      e.fl = 0;
      if (opts) {
        if (opts.fl) e.fl = opts.fl | 0;
        if (opts.z != null) e.z = opts.z;
        if (opts.life != null) e.life = opts.life;
        if (opts.vx != null) e.vx = opts.vx;
        if (opts.vy != null) e.vy = opts.vy;
        if (opts.color) e.color = opts.color;
      }
      arr.push(e);
      return e;
    },
    update: function (dt) {
      var s = DD.State;
      var i, p, e;

      // --- 투사체 ---
      var projs = s.projectiles;
      for (i = projs.length - 1; i >= 0; i--) {
        p = projs[i];
        // 유도 미사일: 3D 이동·유도·충돌·폭발은 missiles.js
        if (p.homing && DD.Missiles) {
          if (DD.Missiles.step(p, dt)) { projPool.push(p); projs.splice(i, 1); }
          continue;
        }
        p.life -= dt;
        if (p.life <= 0) {
          // 수명 종료: 폭발 또는 제거
          if (p.radius > 0) {
            damageZombiesAt(p.x, p.y, p.radius, p.dmg, p.owner, p.fl);
            spawnExplosion(p.x, p.y, p.radius, p.fl);
          }
          projPool.push(p);
          projs.splice(i, 1);
          continue;
        }
        // 이동
        p.x += p.vx * dt;
        p.y += p.vy * dt;

        // 벽 충돌
        if (isSolidAt(p.x, p.y, p.fl)) {
          if (p.radius > 0) {
            damageZombiesAt(p.x, p.y, p.radius, p.dmg, p.owner, p.fl);
            spawnExplosion(p.x, p.y, p.radius, p.fl);
          } else {
            FX.effect('spark', p.x, p.y, { z: 0.3, life: 0.15, color: '#FFFFFF' });
          }
          projPool.push(p);
          projs.splice(i, 1);
          continue;
        }

        // 좀비 충돌 (반경 0.35)
        var zombies = s.zombies;
        var hit = false;
        for (var j = 0; j < zombies.length; j++) {
          var z = zombies[j];
          if (!z || z.state === 'dying') continue;
          if (DD.Map && DD.Map.zVisible && !DD.Map.zVisible(p.fl, z)) continue;
          var dx = z.x - p.x;
          var dy = z.y - p.y;
          var d2 = dx * dx + dy * dy;
          if (d2 <= ZOMBIE_HIT_RADIUS * ZOMBIE_HIT_RADIUS) {
            hit = true;
            break;
          }
        }
        if (hit) {
          if (p.radius > 0) {
            damageZombiesAt(p.x, p.y, p.radius, p.dmg, p.owner, p.fl);
            spawnExplosion(p.x, p.y, p.radius, p.fl);
          } else {
            // 단일 피해: 가장 가까운 좀비
            var best = null;
            var bestD2 = Infinity;
            for (var k = 0; k < zombies.length; k++) {
              var zz = zombies[k];
              if (!zz || zz.state === 'dying') continue;
              if (DD.Map && DD.Map.zVisible && !DD.Map.zVisible(p.fl, zz)) continue;
              var ddx = zz.x - p.x;
              var ddy = zz.y - p.y;
              var dd2 = ddx * ddx + ddy * ddy;
              if (dd2 <= ZOMBIE_HIT_RADIUS * ZOMBIE_HIT_RADIUS && dd2 < bestD2) {
                bestD2 = dd2;
                best = zz;
              }
            }
            if (best) {
              var Z = DD.Zombies;
              if (Z && typeof Z.damage === 'function') {
                try {
                  Z.damage(best.id, p.dmg, p.owner);
                } catch (err) {
                  // ignore
                }
              }
              // 특수 효과
              if (p.effect === 'slow' && Z && typeof Z.applyEffect === 'function') {
                try { Z.applyEffect(best.id, 'slow', 2.0); } catch (err) {}
              } else if (p.effect === 'freeze' && Z && typeof Z.applyEffect === 'function') {
                try { Z.applyEffect(best.id, 'freeze', 1.0); } catch (err) {}
              }
              FX.effect('slime', best.x, best.y, { z: 0.4, life: 0.3, color: '#7CFC00' });
            }
          }
          projPool.push(p);
          projs.splice(i, 1);
        }
      }

      // --- 효과(파티클) ---
      var effs = s.effects;
      for (i = effs.length - 1; i >= 0; i--) {
        e = effs[i];
        e.t += dt;
        if (e.t >= e.life) {
          effPool.push(e);
          effs.splice(i, 1);
          continue;
        }
        // 이동
        if (e.vx !== 0 || e.vy !== 0) {
          e.x += e.vx * dt;
          e.y += e.vy * dt;
        }
        // 중력 (z)
        if (e.z > 0) {
          e.z -= GRAVITY * dt * dt;
          if (e.z < 0) e.z = 0;
        }
      }
    },
    clear: function () {
      var s = DD.State;
      for (var i = 0; i < s.projectiles.length; i++) projPool.push(s.projectiles[i]);
      for (var j = 0; j < s.effects.length; j++) effPool.push(s.effects[j]);
      s.projectiles.length = 0;
      s.effects.length = 0;
    }
  };
  DD.FX = FX;

  // ---------------------------------------------------------------------------
  // 6. 시험 훅 (window.__zh)
  // ---------------------------------------------------------------------------
  var zh = {
    get state() { return DD.State.state; },
    get day() { return DD.State.day; },
    get phase() { return DD.State.phase; },
    get timeLeft() { return DD.State.timeLeft; },
    get coins() { return DD.State.coins; },
    get hp() { return DD.State.hp; },
    get maxHp() { return DD.State.maxHp; },
    get houseHp() { return DD.State.houseHp; },
    get houseMaxHp() { return DD.State.houseMaxHp; },
    get heartHp() { return DD.State.heartHp; },
    get zombies() { return DD.State.zombies.length; },
    get turrets() { return DD.State.turrets.length; },
    get expansion() { return DD.State.expansion; },
    get weapon() { return DD.State.weapon; },
    get ammo() { return DD.State.ammo; },
    get reserve() { return DD.State.reserve; },
    get px() { return DD.State.px; },
    get py() { return DD.State.py; },
    get dir() { return DD.State.dir; },
    get pitch() { return DD.State.pitch || 0; },
    get fps() { return DD.State.fps; },
    get mission() { return DD.State.mission; }
  };
  window.__zh = zh;

  // ?test=1 일 때만 test 훅 추가
  (function () {
    try {
      var params = new URLSearchParams(window.location.search);
      if (params.get('test') !== '1') return;
    } catch (e) {
      return;
    }

    zh.test = {
      giveCoins: function (n) {
        DD.State.coins += n;
        DD.Bus.emit('coins:changed', { amount: n, total: DD.State.coins });
      },
      setDay: function (n) {
        DD.State.day = n;
      },
      skipPhase: function () {
        if (DD.State.phase === 'day') {
          DD.State.phase = 'night';
          DD.State.state = 'night';
          DD.Bus.emit('night:start', {
            day: DD.State.day,
            timeLeft: DD.State.timeLeft,
            isBoss: false,
            early: false
          });
        } else {
          DD.State.phase = 'day';
          DD.State.state = 'day';
          DD.State.day += 1;
          DD.Bus.emit('day:start', {
            day: DD.State.day,
            timeLeft: 90
          });
        }
      },
      killAll: function () {
        var Z = DD.Zombies;
        var zombies = DD.State.zombies.slice(0);
        for (var i = 0; i < zombies.length; i++) {
          if (Z && typeof Z.damage === 'function') {
            try {
              Z.damage(zombies[i].id, 99999, 'test');
            } catch (e) {
              // ignore
            }
          }
        }
      },
      buy: function (id) {
        var E = DD.Economy;
        if (E && typeof E.buy === 'function') {
          try {
            E.buy(id);
          } catch (e) {
            // ignore
          }
        }
      },
      placeTurret: function (tid, mountIndex) {
        var T = DD.Turrets;
        if (!T || typeof T.place !== 'function') return;
        // mountIndex 로 mountId 추정: mounts 배열이 없으면 skip
        // 실제 mountId 는 DD.Map 이나 DD.Maps 에서 가져와야 하지만
        // test 훅은 간단히: mountIndex 를 mountId 로 변환
        var mountId = 'm_roof';
        if (mountIndex === 1) mountId = 'm_window';
        if (mountIndex === 2) mountId = 'm_yard';
        if (mountIndex === 3) mountId = 'm_balcony';
        if (mountIndex === 4) mountId = 'm_attic';
        try {
          T.place(tid, mountId);
        } catch (e) {
          // ignore
        }
      },
      damageHouse: function (n) {
        var H = DD.House;
        if (!H || typeof H.damageHeart !== 'function') return;
        try {
          H.damageHeart(n);
        } catch (e) {
          // ignore
        }
      },
      give: function (gid) {
        var inv = DD.State.inv;
        if (inv.guns.indexOf(gid) === -1) {
          inv.guns.push(gid);
        }
        DD.Bus.emit('inventory:changed', {});
      }
    };
  })();

})();
