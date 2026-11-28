/* 좀비 하우스 2부 「잠들지 않는 마을」 — 16일차부터(15일 엔딩 뒤). 설계: ACT2/design.md
 *
 * - 지하층(fl = -1): 1층 남서쪽 구석의 지하 계단 → 할아버지가 봉인한 옛 한빛제약 연구실(12×10) + 통로 3개 + 새 구역 3곳.
 *   map.js load() 가 basementFor() 로 지하 격자·계단·설치대를 덧붙인다(2부 전·지하 공사 전에는 null → 예전과 똑같음).
 * - 연구소 공사 L1~L3(코인), 샘플(🧪, 2부 밤 처치 드롭·탐사 상자), 연구(낮에 시작 → 다음 아침 완료, 실제 효과).
 * - 길 개척: 무너진 통로(X)를 치우면 낮 탐사 구역(잠든 좀비·상자·쪽지). 열린 통로는 밤에 새 침입로(무리 일부가 그 구역에서 나옴).
 * - 세계관: 아침 라디오(2부 시작일 기준 대본) · 쪽지 · 목표 한 줄. 새 좀비 2종 + 보스 최 부장. 백신 → 2부 엔딩.
 * 상태(저장됨): DD.State.act2 (core.js pickProgress/applyProgress) — 없으면 2부가 아직 안 켜진 것.
 * 그림: js/r3d/act2_3d.js, 화면: js/act2_ui.js
 */
(function () {
  'use strict';

  var DD = window.DD = window.DD || {};
  function S() { return DD.State; }
  function emit(n, p) { if (DD.Bus) DD.Bus.emit(n, p); }
  function toast(t, ms) { emit('toast', { text: t, duration: ms || 2600 }); }
  function fmt(n) { return Math.floor(n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ','); }
  function cfg(k) { return DD.Cfg ? DD.Cfg.get(k) : 1; }

  var START_DAY = 16;            // 15일 엔딩 다음 날
  var BOSS_K = 4;                // 2부 시작일 + 4 = 최 부장(보통 20일차)
  var FINAL_K = 9;               // 2부 시작일 + 9 = 마지막 밤(보통 25일차, 백신이 있으면 엔딩)

  // ---------------------------------------------------------------- 자료
  var LAB = [
    { id: 'L1', name: '지하 계단 공사', price: 2500, icon: '⛏', desc: '1층 남서쪽 구석 바닥을 뚫고 지하로 내려가는 계단을 놓아요. 할아버지가 봉인한 옛 연구실이 나와요 · 샘플 모으기 시작' },
    { id: 'L2', name: '연구 장비 복구', price: 5000, icon: '🔬', desc: '먼지 쌓인 장비를 고쳐 연구를 시작해요 · 지하 설치대(실내 터렛)·지하 방폭문을 갖출 수 있어요' },
    { id: 'L3', name: '격리 실험실', price: 9000, icon: '🧫', desc: '유리 격리실과 2단계 연구 · 표본을 가둬 아침마다 샘플 +2(대신 가끔 탈출해요)' }
  ];
  var TUNNELS = {
    n: { name: '북쪽 하수 통로', price: 1500, lab: 1, area: 'A', cells: [[15, 9], [16, 9]], desc: '무너진 하수 통로를 치우면 옆집 박 할머니네 지하실로 이어져요' },
    e: { name: '동쪽 배관 터널', price: 3500, lab: 2, area: 'B', cells: [[23, 15], [23, 16]], desc: '배관 터널 너머는 한빛마트 지하 창고 — 생존자들이 물건을 두고 갔대요' },
    s: { name: '남쪽 비상 통로', price: 6000, lab: 3, area: 'C', key: 'card', cells: [[15, 22], [16, 22]], desc: '한빛제약 지하 연구동으로 가는 비상 통로. 잠긴 문을 열려면 출입카드가 필요해요' }
  };
  var AREAS = {
    L: { name: '지하 연구소', rect: [10, 11, 21, 20] },
    A: { name: '옆집 지하실', full: '옆집 박 할머니네 지하실', rect: [12, 1, 19, 5], tun: 'n', spawns: [[13, 2], [18, 4]],
      sleepers: [['z_slow', 13.5, 3.5], ['z_slow', 18.5, 4.5]] },
    B: { name: '마트 지하 창고', full: '한빛마트 지하 창고', rect: [26, 11, 30, 20], tun: 'e', spawns: [[30, 12], [30, 19]],
      sleepers: [['z_slow', 28.5, 12.5], ['z_runner', 28.5, 19.5], ['z_hazmat', 30.5, 16.5]] },
    C: { name: '한빛 연구동', full: '한빛제약 지하 연구동 B3', rect: [6, 25, 25, 30], tun: 's', spawns: [[7, 29], [24, 29]],
      sleepers: [['z_hazmat', 8.5, 27.5], ['z_hazmat', 23.5, 27.5], ['z_lab', 12.5, 29.5], ['z_slow', 19.5, 30.5]] }
  };
  // 상자(한 번만): 다가가면 자동으로 주움
  var CRATES = {
    cA: { area: 'A', x: 14, y: 2, coins: 600, samples: 3, ammo: { a_rifle: 60 } },
    cB1: { area: 'B', x: 30, y: 11, coins: 700, samples: 2, ammo: { a_rocket: 4 } },
    cB2: { area: 'B', x: 26, y: 20, coins: 500, item: 'card' },
    cC1: { area: 'C', x: 7, y: 26, coins: 1200, samples: 4 },
    cC2: { area: 'C', x: 24, y: 30, coins: 1300, samples: 4 }
  };
  var ITEMS = { card: '🪪 한빛 출입카드', badge: '👔 최 부장의 사원증' };
  // 쪽지: 짧게(2~4줄). at = 떨어진 자리(지하), 없으면 사건으로 얻음
  var NOTES = {
    n1: { title: '할아버지의 메모', at: [20, 12], lab: 1, lines: ['이 문을 연 게 너라면, 미안하다.', '한빛제약 「프로젝트 불면」 — 잠을 없애는 약. 마신 사람은 다시는 잠들지 못한다.', '좀비들은 금고 속 내 연구 기록 냄새를 따라온다. 해독제는… 거의 다 됐었다.', '— 도현우'] },
    n2: { title: '박 할머니의 일기', at: [19, 2], area: 'A', lines: ['밤마다 땅속에서 발소리가 난다. 옆집 도 박사가 막아 둔 그 통로 쪽이다.', '한빛마트 사람들은 동쪽 터널로 짐을 옮겼다고 했다.', '나는 손녀네로 간다. 통조림은 두고 간다.'] },
    n3: { title: '마트 점장의 메모', at: [26, 12], area: 'B', lines: ['생존자 모임은 방송국으로 간다. DJ 새벽이 우리를 부른다.', '창고 구석에 한빛제약 출입카드를 두고 간다 — 회수반한테서 주운 거다.', '노란 방호복이 보이면 불부터 꺼라.'] },
    n4: { title: '프로젝트 불면 보고서', at: [10, 30], area: 'C', lines: ['[대외비] 시제품 「NO-SLEEP 24」 첫 시음회: 직원 40명.', '부작용: 영구적인 불면, 야간 배회, 강한 귀소 본능. 0번 피험자: 최○○ 부장.', '조치: 회수반 투입, 시제품 회수, 연구원 도현우 해고.'] },
    n5: { title: '도 박사의 마지막 녹음', at: [16, 26], area: 'C', lines: ['…해독제는 「잠」을 되돌린다. 원료는 0번 피험자의 샘플.', '최 부장의 사원증 칩에 시음회 원액 기록이 있다. 그걸로 백신을 완성할 수 있어.', '방송탑에서 안개로 뿌리면 마을 전체가 한 번에 잠들 거야.'] },
    n6: { title: '회수반 무전 기록', lines: ['— 본부, 제3연구실 봉인 확인. 도 박사 집 지하입니다.', '— 샘플을 회수해라. 목격자는… 재워라.', '— 본부? 본부, 응답 바람. 다들 눈이… 안 감겨요.'] },
    n7: { title: '최 부장의 사원증', lines: ['한빛제약 영업본부 부장 최○○ · 사번 0000.', '뒷면 메모: 「오늘도 야근. 잠은 죽어서 자자 ^^」', '칩에 시음회 원액 기록이 들어 있다 — 백신 연구에 쓸 수 있다.'] }
  };
  // 연구: 낮에 시작 → 다음 아침 완료. t = 필요한 공사 단계
  var RESEARCH = [
    { id: 'serum', t: 2, name: '각성 혈청', s: 4, c: 800, icon: '💪', desc: '최대 체력 +30' },
    { id: 'weak', t: 2, name: '약점 분석', s: 6, c: 1200, icon: '🎯', desc: '모든 좀비에게 주는 피해 +15%' },
    { id: 'spin', t: 2, name: '원심분리기', s: 5, c: 1000, icon: '🌀', desc: '좀비가 샘플을 떨어뜨릴 때 +1개 더(보스는 +50%)' },
    { id: 'lure', t: 2, name: '초음파 유인기', s: 8, c: 1500, icon: '📡', desc: '통로로 오는 좀비 절반' },
    { id: 'tur', t: 3, name: '신경 교란 회로', s: 10, c: 2500, icon: '⚡', desc: '터렛 피해 +20%' },
    { id: 'scent', t: 3, name: '냄새 차단제', s: 12, c: 3000, icon: '🧴', desc: '금고가 받는 피해 -25%' },
    { id: 'auto', t: 3, name: '실험체 해부', s: 10, c: 2000, icon: '🔍', desc: '2부 좀비(실험체·회수반·보스)에게 피해 +35%' },
    { id: 'vax', t: 3, name: '프로토 백신', s: 20, c: 6000, need: 'badge', icon: '💉', desc: '최 부장의 사원증이 필요 · 완성하고 마지막 밤을 버티면 2부 엔딩' }
  ];
  // 아침 라디오(2부 며칠째 k). 두세 줄
  var RADIO = [
    ['📻 새벽 방송입니다. 15일 밤을 버틴 집이 있다고요? 대단해요.', '그런데 요즘 밤마다 땅 밑에서 쿵쿵 소리가 난다는 제보가 이어져요. 집 지하를 한번 살펴보세요.'],
    ['📻 노란 방호복의 「한빛 회수반」을 보면 문을 열어 주지 마세요.', '그 사람들도 이제… 잠을 못 자요. 오늘 밤부터 섞여 올 거예요.'],
    ['📻 마트 생존자 모임에서 소식이 왔어요. 동쪽 배관 터널 너머 마트 창고에 물건이 남아 있대요.', '병원 격리동에서 도망친 「실험체」도 보였대요. 환자복을 입었으니 금방 알아볼 거예요.'],
    ['📻 한빛 본사의 최 부장… 첫 시음회에서 제일 많이 마신 사람이에요.', '그가 이쪽으로 오고 있대요. 내일 밤이 고비예요. 지하 방폭문을 꼭 달아 두세요.'],
    ['📻 긴급! 0번 환자 최 부장이 마을에 나타났어요. 오늘 밤 큰 게 옵니다.', '"야근이다!" 소리가 들리면 주변 좀비가 빨라져요. 부장부터 쓰러뜨리세요!'],
    ['📻 최 부장을 쓰러뜨렸다고요?! 떨어뜨린 사원증 칩에 시음회 원액 기록이 있대요.', '그걸로 백신을 만들 수 있을지도 몰라요.'],
    ['📻 남쪽 비상 통로는 한빛제약 지하 연구동으로 이어진대요.', '도현우 박사… 그분이 해독제를 거의 완성했었다고 들었어요.'],
    ['📻 백신이 완성되면 신호를 주세요. 방송탑에서 안개로 뿌리면 마을 전체가 잠들 수 있어요.'],
    ['📻 회수반 본대가 몰려온대요. 조금만 더 버텨 주세요!'],
    ['📻 오늘 밤이 마지막이에요. 새벽이 오면 방송탑에서 백신 안개를 뿌릴게요.', '최 부장이 다시 일어났대요. 모두 집 안으로!']
  ];
  var ACT2_TYPES = { z_lab: 1, z_hazmat: 1, z_boss_choi: 1 };

  // 새 좀비(데이터는 늘 있지만 2부가 켜져야 나온다)
  (function addZombies() {
    var Z = DD.Data && DD.Data.zombies;
    if (!Z) return;
    Z.z_lab = { name: '탈출 실험체', hp: 70, speed: 1.35, dmgHouse: 10, dmgHeart: 10, dmgPlayer: 12, reward: 45, isBoss: false, size: 1,
      atkRate: 1.1, aggro: 9, regen: 0.04, desc: '환자복의 실험체. 빠르고, 2초 동안 안 맞으면 몸이 다시 붙어요', icon: 'zombie_z_runner_0' };
    Z.z_hazmat = { name: '회수반', hp: 130, speed: 0.8, dmgHouse: 20, dmgHeart: 12, dmgPlayer: 14, reward: 60, isBoss: false, size: 1.05,
      atkRate: 1.6, aggro: 7, suit: { above: 0.5, dmgTaken: 0.6 }, desc: '노란 방호복. 옷이 찢어지기 전(체력 절반)까진 피해 -40%·느려짐/얼음 무시', icon: 'zombie_z_tank_0' };
    Z.z_boss_choi = { name: '0번 환자 최 부장', hp: 3200, speed: 0.8, dmgHouse: 70, dmgHeart: 34, dmgPlayer: 28, reward: 1500, isBoss: true, size: 1.7,
      atkRate: 1.7, aggro: 5, siege: true, slam: { every: 7, windup: 1.0, r: 2.4, dmgHouse: 90, dmgPlayer: 25 },
      summon: { every: 20, type: 'z_lab', n: 2 }, overtime: { every: 12, r: 6, mul: 1.4, dur: 4 },
      desc: '첫 시음회의 주인공. "야근이다!" — 주변 좀비를 빠르게 만들고 실험체를 불러요', icon: 'boss_z_boss_hybrid_0' };
  })();

  // ---------------------------------------------------------------- 상태
  function st() { return S().act2 || null; }
  function active() { return !!st(); }
  function fresh(day) {
    return { v: 1, start: day, lab: 0, tun: {}, samples: 0, res: { cur: null, done: {} }, got: {}, notes: [], items: {}, captive: false,
      seen: {}, boss: 0, ended: false, radio: -1, nightSamples: 0, newNotes: 0 };
  }
  function sanitize(o) {
    if (!o || typeof o !== 'object') return null;
    var a = fresh(typeof o.start === 'number' ? Math.max(START_DAY, o.start | 0) : START_DAY);
    a.lab = Math.max(0, Math.min(3, o.lab | 0));
    if (o.tun && typeof o.tun === 'object') for (var k in TUNNELS) if (o.tun[k]) a.tun[k] = 1;
    a.samples = Math.max(0, Math.min(9999, +o.samples || 0)) | 0;
    if (o.res && typeof o.res === 'object') {
      if (typeof o.res.cur === 'string' && resById(o.res.cur)) a.res.cur = o.res.cur;
      if (o.res.done && typeof o.res.done === 'object') for (var i = 0; i < RESEARCH.length; i++) if (o.res.done[RESEARCH[i].id]) a.res.done[RESEARCH[i].id] = 1;
    }
    if (o.got && typeof o.got === 'object') for (var g in o.got) if ((CRATES[g] || NOTES[g] || g.indexOf('sl_') === 0) && o.got[g]) a.got[g] = 1;
    if (Array.isArray(o.notes)) a.notes = o.notes.filter(function (n) { return NOTES[n]; });
    if (o.items && typeof o.items === 'object') for (var it in ITEMS) if (o.items[it]) a.items[it] = 1;
    a.captive = !!o.captive && a.lab >= 3;
    if (o.seen && typeof o.seen === 'object') for (var sk in o.seen) if (o.seen[sk]) a.seen[sk] = 1;
    a.boss = Math.max(0, o.boss | 0);
    a.ended = !!o.ended;
    a.radio = typeof o.radio === 'number' ? o.radio : -1;
    return a;
  }
  function resById(id) { for (var i = 0; i < RESEARCH.length; i++) if (RESEARCH[i].id === id) return RESEARCH[i]; return null; }
  function done(id) { var a = st(); return !!(a && a.res.done[id]); }
  function kDay(day) { var a = st(); return a ? (day == null ? S().day : day) - a.start : -1; }
  function saveSoon() { var t = S().state; if ((t === 'day' || t === 'house' || t === 'shop') && DD.Save && DD.Save.save) { try { DD.Save.save(); } catch (e) { } } }
  var ver = 0;
  function bump() { ver++; }

  // ---------------------------------------------------------------- 지하 격자
  function fill(rows, x0, y0, x1, y1, ch) { for (var y = y0; y <= y1; y++) for (var x = x0; x <= x1; x++) rows[y][x] = ch; }
  function buildGrid(a, stage) {
    var rows = [], y, x;
    for (y = 0; y < 32; y++) { rows.push([]); for (x = 0; x < 32; x++) rows[y].push('#'); }
    fill(rows, 10, 11, 21, 20, 'i');                  // 연구실
    fill(rows, 15, 6, 16, 10, 't'); fill(rows, 12, 1, 19, 5, 'a');      // 북: 하수 통로 → 옆집 지하실
    fill(rows, 22, 15, 25, 16, 't'); fill(rows, 26, 11, 30, 20, 'm');   // 동: 배관 터널 → 마트 창고
    fill(rows, 15, 21, 16, 24, 't'); fill(rows, 6, 25, 25, 30, 'h');    // 남: 비상 통로 → 한빛 연구동
    // 구역 안 가구·기둥(막힘)
    [[17, 2], [18, 2], [12, 4]].forEach(function (c) { rows[c[1]][c[0]] = 'K'; });
    [[27, 13], [27, 14], [29, 13], [29, 14], [27, 17], [27, 18], [29, 17], [29, 18]].forEach(function (c) { rows[c[1]][c[0]] = 'K'; });
    [[9, 26], [10, 26], [11, 26], [14, 28], [15, 28], [18, 28], [19, 28], [20, 26], [21, 26], [22, 26]].forEach(function (c) { rows[c[1]][c[0]] = 'K'; });
    // 연구실 장비(공사 단계)
    if (a.lab >= 2) [[12, 11], [13, 11], [18, 11], [19, 11]].forEach(function (c) { rows[c[1]][c[0]] = 'K'; });
    if (a.lab >= 3) [[20, 18], [21, 18], [20, 19], [21, 19]].forEach(function (c) { rows[c[1]][c[0]] = 'K'; });
    // 아직 못 연 통로: 무너진 흙더미
    for (var k in TUNNELS) if (!a.tun[k]) TUNNELS[k].cells.forEach(function (c) { rows[c[1]][c[0]] = 'X'; });
    var sp = stairSpot(stage);
    rows[sp.u[1]][sp.u[0]] = 'U';
    return rows.map(function (r) { return r.join(''); });
  }
  // 지하 계단: 1층 남서쪽 안쪽 구석(경사로는 북쪽으로 내려감) — 증축 5단계 모두 같은 규칙
  function stairSpot(stage) {
    var f = stage.footprint;
    var u = [f[0] + 1, f[3] - 1];
    return { u: u, land: [u[0] + 1, u[1]], e: [u[0], u[1] - 1], foot: [u[0], u[1] - 2] };
  }
  var MOUNT = { id: 'ib0', type: 'm_inner', x: 16, y: 14, fl: -1, inner: true };
  // 정적 단계 자료의 설치대 목록에 지하 설치대를 넣고 빼기(상점·집 관리·저장이 단계 자료를 읽음)
  function syncStageMounts() {
    var stages = DD.Maps && DD.Maps.stages, want = !!(st() && st().lab >= 2);
    if (!stages) return;
    for (var i = 0; i < stages.length; i++) {
      var ms = stages[i].mounts || (stages[i].mounts = []), at = -1;
      for (var j = 0; j < ms.length; j++) if (ms[j].id === MOUNT.id) at = j;
      if (want && at < 0) ms.push({ id: MOUNT.id, type: MOUNT.type, x: MOUNT.x, y: MOUNT.y, fl: MOUNT.fl, inner: true });
      if (!want && at >= 0) ms.splice(at, 1);
    }
    var IM = DD.Data && DD.Data.indoor && DD.Data.indoor.mounts;
    if (IM && !IM.ib0) IM.ib0 = { name: '지하 연구소 설치대', fl: -1, price: 0, unlockDay: START_DAY, desc: '지하 연구실 한가운데. 지하로 들어온 좀비만 쏴요' };
    var o = S().indoor;
    if (want && o && Array.isArray(o.mounts) && o.mounts.indexOf(MOUNT.id) < 0) o.mounts.push(MOUNT.id);
  }
  var builtVer = '';
  function needsReload() { var a = st(); return (a ? a.lab + ':' + Object.keys(a.tun).sort().join('') : '') !== builtVer; }
  // map.js load() 가 부름: 지하가 있으면 {grid, stairs, top, mounts}
  function basementFor(si, stage) {
    var a = st();
    builtVer = a ? a.lab + ':' + Object.keys(a.tun).sort().join('') : '';
    if (!a || a.lab < 1 || !stage || !stage.footprint) return null;
    var sp = stairSpot(stage);
    return {
      grid: buildGrid(a, stage),
      stairs: [{ fl: -1, x: sp.u[0], y: sp.u[1], to: 0, land: sp.land, dir: [0, -1] }, { fl: 0, x: sp.u[0], y: sp.u[1], to: -1, land: sp.land }],
      top: [[sp.u[0], sp.u[1], 'L']],
      mounts: []    // 단계 자료(syncStageMounts)에 이미 들어 있음
    };
  }
  // 지도 다시 불러오기(지하 계단·장비가 바뀜) — 플레이어 자리는 그대로
  function reloadMap() {
    var s = S(), keep = { px: s.px, py: s.py, dir: s.dir, floor: s.floor, pz: s.pz };
    if (DD.Map && DD.Map.load) DD.Map.load(s.expansion || 0);
    if (DD.Map && !DD.Map.isSolid(keep.px, keep.py, 'player', keep.floor | 0) && (keep.floor | 0) >= DD.Map.minFloor()) {
      s.px = keep.px; s.py = keep.py; s.dir = keep.dir; s.floor = keep.floor; s.pz = keep.pz;
    }
    bump();
  }

  // ---------------------------------------------------------------- 행동(집 관리 › 연구소 탭)
  function nightNo() { return S().phase === 'night' ? { ok: false, reason: '밤에는 공사할 수 없어요' } : null; }
  function canPay(c) { return (S().coins || 0) >= c; }
  function pay(c) { if (DD.Economy && DD.Economy.spend) DD.Economy.spend(c); else S().coins -= c; }
  function buildLab() {
    var n = nightNo(); if (n) return n;
    var a = st(); if (!a) return { ok: false, reason: '아직 열리지 않았어요' };
    var L = LAB[a.lab]; if (!L) return { ok: false, reason: '공사를 다 마쳤어요' };
    if (!canPay(L.price)) return { ok: false, reason: '코인이 부족해요' };
    pay(L.price);
    a.lab++;
    syncStageMounts();
    if (a.lab >= 3 && !a.captive) a.captive = true;
    reloadMap();
    emit('act2:lab', { lab: a.lab });
    saveSoon();
    var msg = L.name + ' 완료!';
    if (a.lab === 1) msg += ' 1층 남서쪽 구석 계단으로 내려가 보세요';
    if (a.lab === 2) msg += ' 연구와 지하 설치대가 열렸어요';
    if (a.lab === 3) msg += ' 격리실에 표본을 가뒀어요(아침마다 🧪+2)';
    return { ok: true, msg: msg };
  }
  function openTunnel(k) {
    var n = nightNo(); if (n) return n;
    var a = st(), T = TUNNELS[k];
    if (!a || !T) return { ok: false, reason: '없는 통로예요' };
    if (a.tun[k]) return { ok: false, reason: '이미 열렸어요' };
    if (a.lab < T.lab) return { ok: false, reason: LAB[T.lab - 1].name + ' 먼저' };
    if (T.key && !a.items[T.key]) return { ok: false, reason: ITEMS[T.key] + '이 필요해요' };
    if (!canPay(T.price)) return { ok: false, reason: '코인이 부족해요' };
    pay(T.price);
    a.tun[k] = 1;
    for (var i = 0; i < T.cells.length; i++) if (DD.Map && DD.Map.setBasementCell) DD.Map.setBasementCell(T.cells[i][0], T.cells[i][1], 't');
    bump();
    emit('act2:tunnel', { id: k });
    saveSoon();
    return { ok: true, msg: T.name + ' 개척! ' + AREAS[T.area].full + '(으)로 가는 길이 열렸어요 — 밤에는 그쪽에서도 좀비가 와요' };
  }
  function startResearch(id) {
    var n = nightNo(); if (n) return n;
    var a = st(), R = resById(id);
    if (!a || !R) return { ok: false, reason: '없는 연구예요' };
    if (a.res.done[id]) return { ok: false, reason: '이미 끝났어요' };
    if (a.res.cur) return { ok: false, reason: '진행 중인 연구가 있어요(아침에 끝나요)' };
    if (a.lab < R.t) return { ok: false, reason: LAB[R.t - 1].name + ' 먼저' };
    if (R.need && !a.items[R.need]) return { ok: false, reason: ITEMS[R.need] + '이 필요해요' };
    if (a.samples < R.s) return { ok: false, reason: '샘플이 ' + (R.s - a.samples) + '개 모자라요' };
    if (!canPay(R.c)) return { ok: false, reason: '코인이 부족해요' };
    pay(R.c);
    a.samples -= R.s;
    a.res.cur = id;
    bump();
    saveSoon();
    return { ok: true, msg: R.name + ' 연구 시작 — 내일 아침에 끝나요' };
  }
  function gateB() {
    var n = nightNo(); if (n) return n;
    var a = st(), I = DD.Indoor;
    if (!a || a.lab < 2 || !I) return { ok: false, reason: LAB[1].name + ' 먼저' };
    if (I.gate(-1)) return { ok: false, reason: '이미 있어요' };
    var price = 1200;
    if (!canPay(price)) return { ok: false, reason: '코인이 부족해요' };
    pay(price);
    I.state().gates[-1] = { hp: I.gateMax(-1) };
    emit('indoor:bought', { kind: 'gate', id: -1 });
    emit('purchase', { id: 'gate-1', type: 'indoor', price: price });
    bump();
    return { ok: true, msg: '지하 방폭문 설치! (체력 ' + fmt(I.gateMax(-1)) + ') — 지하에서 올라오는 좀비를 막아요' };
  }
  function toggleCaptive() {
    var a = st(); if (!a || a.lab < 3) return { ok: false, reason: LAB[2].name + ' 먼저' };
    var n = nightNo(); if (n) return n;
    a.captive = !a.captive;
    bump(); saveSoon();
    return { ok: true, msg: a.captive ? '격리실에 새 표본을 가뒀어요(아침마다 🧪+2)' : '표본을 재웠어요 — 더는 탈출하지 않아요' };
  }
  function act(what, arg) {
    if (what === 'lab') return buildLab();
    if (what === 'tunnel') return openTunnel(arg);
    if (what === 'res') return startResearch(arg);
    if (what === 'gateB') return gateB();
    if (what === 'captive') return toggleCaptive();
    if (what === 'note') { if (DD.Act2UI) DD.Act2UI.showNote(arg); return { ok: true, msg: '기록을 펼쳤어요' }; }
    return { ok: false, reason: '할 수 없어요' };
  }

  // ---------------------------------------------------------------- 효과(연구)
  function dmgMul(z, source) {
    var a = st(); if (!a) return suitMul(z);
    var m = 1;
    if (a.res.done.weak) m *= 1.15;
    if (a.res.done.tur && source === 'turret') m *= 1.2;
    if (a.res.done.auto && ACT2_TYPES[z.type]) m *= 1.35;
    return m * suitMul(z);
  }
  function suitMul(z) {
    var d = DD.Data.zombies[z.type];
    if (d && d.suit && z.hp > z.maxHp * d.suit.above) return d.suit.dmgTaken;
    return 1;
  }
  function resist(z) {
    var d = DD.Data.zombies[z.type];
    if (d && d.suit && z.hp > z.maxHp * d.suit.above) return 1;
    return 0;
  }
  function heartMul() { return done('scent') ? 0.75 : 1; }
  function baseMaxHp() { return Math.max(1, Math.round(100 * cfg('playerHp'))); }
  function applyStats() {
    var s = S(), want = baseMaxHp() + (done('serum') ? 30 : 0);
    if (s.maxHp !== want) { var full = s.hp >= s.maxHp; s.maxHp = want; if (full || s.hp > want) s.hp = want; }
  }

  // ---------------------------------------------------------------- 밤: 데이터 감싸기(보스·섞임)
  (function wrapData() {
    var D = DD.Data; if (!D) return;
    var baseMix = D.spawn.mix, baseDays = D.days;
    D.spawn.mix = function (day) {
      var m = baseMix(day), a = st();
      if (!a || day < a.start) return m;
      m = Object.assign({}, m);
      var k = day - a.start;
      if (k >= 1) m.z_hazmat = 0.07;
      if (k >= 2) m.z_lab = 0.08;
      return m;
    };
    D.days = function (day) {
      var r = baseDays(day), a = st();
      if (!a || day < a.start) return r;
      var k = day - a.start;
      if (k === BOSS_K || isFinale(day)) r.boss = 'z_boss_choi';
      else if (r.boss && k < FINAL_K) r.boss = null;     // 2부 초반에는 옛 보스 순환 대신 최 부장만
      return r;
    };
  })();
  // 마지막 밤: 2부 9일째 이후, 백신이 완성된 첫 밤
  function isFinale(day) {
    var a = st(); if (!a || a.ended) return false;
    return (day - a.start) >= FINAL_K && !!a.res.done.vax;
  }

  // 통로로 들어오는 좀비: 열린 통로마다 무리의 12%(초음파 유인기 = 절반)
  function tunnelFrac() {
    var a = st(); if (!a || !DD.Map || !DD.Map.hasBasement || !DD.Map.hasBasement()) return 0;
    var n = 0; for (var k in a.tun) if (a.tun[k]) n++;
    return n * 0.12 * (a.res.done.lure ? 0.5 : 1);
  }
  function tunnelPoint() {
    var a = st(), pts = [];
    for (var k in TUNNELS) if (a.tun[k]) pts = pts.concat(AREAS[TUNNELS[k].area].spawns);
    if (!pts.length) return null;
    var s = S(), best = null, bd = -1;
    // 플레이어가 지하에 있으면 먼 쪽에서
    for (var i = 0; i < 3; i++) {
      var p = pts[Math.floor(Math.random() * pts.length)];
      var d = (s.floor | 0) < 0 ? Math.hypot(p[0] + 0.5 - s.px, p[1] + 0.5 - s.py) : Math.random();
      if (d > bd) { bd = d; best = p; }
    }
    return best;
  }
  (function wrapSpawn() {
    var Z = DD.Zombies; if (!Z || !Z.spawn) return;
    var orig = Z.spawn;
    Z.spawn = function (type, opts) {
      var d = DD.Data.zombies[type];
      if (S().state === 'night' && opts && opts.side && !(opts.fl) && d && !d.isBoss && Math.random() < tunnelFrac()) {
        var p = tunnelPoint();
        if (p) {
          var z = Z.spawnAt(type, p[0] + 0.3 + Math.random() * 0.4, p[1] + 0.3 + Math.random() * 0.4, { fl: -1 });
          if (z) { z.tunnel = true; tunnelNote(); }
          return z;
        }
      }
      return orig.apply(this, arguments);
    };
  })();
  var tunnelToastAt = -1e9;
  function tunnelNote() {
    var t = Date.now();
    if (t - tunnelToastAt < 15000) return;
    tunnelToastAt = t;
    toast('🕳 지하 통로에서도 좀비가 올라와요! 지하 방폭문·지하 터렛', 2600);
  }

  // ---------------------------------------------------------------- 샘플·처치
  function onKilled(p) {
    var a = st(); if (!a || !p || a.lab < 1) return;
    var night = S().state === 'night';
    var n = 0;
    if (p.type === 'z_boss_choi') {
      n = 6;
      if (!a.items.badge) { a.items.badge = 1; addNote('n7'); later(1.5, function () { if (DD.Act2UI) DD.Act2UI.showNote('n7'); }); }
      a.boss++;
    } else if (p.boss) n = 3;
    else {
      var ch = ACT2_TYPES[p.type] ? 0.16 : (night ? 0.04 : 0.1);
      if (Math.random() < ch) n = 1;
      if (p.type === 'z_hazmat' && !a.got.n6 && kDay() >= 1 && Math.random() < 0.35) { a.got.n6 = 1; addNote('n6'); toast('📄 회수반 무전기를 주웠어요 — 집 관리 › 지하 연구소 › 기록', 3000); }
    }
    if (n && a.res.done.spin) n += Math.max(1, Math.floor(n / 2));   // 원심분리기: +50%(최소 +1)
    if (!n) return;
    a.samples += n;
    a.nightSamples += n;
    bump();
    emit('act2:sample', { n: n, x: p.x, y: p.y, fl: p.fl | 0, total: a.samples });
  }
  function addNote(id) {
    var a = st(); if (!a || !NOTES[id]) return;
    if (a.notes.indexOf(id) < 0) { a.notes.push(id); a.newNotes = (a.newNotes || 0) + 1; bump(); }
  }

  // ---------------------------------------------------------------- 하루 흐름
  function onDayStart() {
    var s = S();
    if (!st() && s.day >= START_DAY && s.endless) {
      s.act2 = fresh(s.day);
      bump();
      syncStageMounts();
      saveSoon();
    }
    var a = st(); if (!a) return;
    a.nightSamples = 0;
    applyStats();
    // 대본: 2부 며칠째(하루에 한 번)
    var k = kDay();
    if (a.radio !== s.day) {
      a.radio = s.day;
      var lines = RADIO[k] || null;
      if (!lines && k > FINAL_K && a.ended) lines = ['📻 새벽 방송입니다. 마을은 잠들었지만 깨어 있는 무리가 아직 남았어요. 오늘도 무사히!'];
      else if (!lines && k > FINAL_K && !a.res.done.vax) lines = ['📻 백신이 없으면 안개를 뿌릴 수 없어요. 「프로토 백신」 연구를 마치면 그다음 밤이 마지막이에요.'];
      else if (!lines && isFinale(s.day)) lines = RADIO[FINAL_K];
      var extra = morningNews.splice(0, morningNews.length);
      if (lines || extra.length) later(0.9, function () { if (DD.Act2UI) DD.Act2UI.showRadio(lines || [], extra, goal()); });
    }
    syncStageMounts();
    bump();
  }
  var morningNews = [];
  function onNightEnd() {
    var a = st(); if (!a) return;
    // 연구 완료
    if (a.res.cur) {
      var R = resById(a.res.cur);
      a.res.done[a.res.cur] = 1;
      a.res.cur = null;
      if (R) morningNews.push('🧪 연구 완료: ' + R.icon + ' ' + R.name + ' — ' + R.desc);
    }
    if (a.captive && a.lab >= 3) { var g = 2; a.samples += g; morningNews.push('🧫 격리실 표본에서 샘플 +' + g); }
    if (a.nightSamples > 0) morningNews.push('🧪 지난밤 샘플 ' + a.nightSamples + '개 (보유 ' + a.samples + ')');
    // 2부 엔딩: 마지막 밤을 버팀
    if (isFinale(S().day) && S().heartHp > 0) { a.ended = true; endingPending = true; }
    bump();
  }
  var endingPending = false;
  function onDayStartLate() {
    if (!endingPending) return;
    endingPending = false;
    later(0.4, function () { if (DD.Act2UI) DD.Act2UI.showEnding(); });
  }
  // 밤 시작: 낮 탐사 좀비는 깨워서 보통 좀비로, 격리실 탈출 예약
  var breachAt = -1, overT = 0;
  function onNightStart() {
    var a = st(); if (!a) return;
    var zs = S().zombies || [];
    for (var i = 0; i < zs.length; i++) zs[i].guard = false;
    if (DD.Zombies && DD.Zombies.setDayRun) DD.Zombies.setDayRun(false);
    breachAt = (a.captive && a.lab >= 3 && Math.random() < 0.18) ? 25 + Math.random() * 40 : -1;
    nightT = 0;
  }
  var nightT = 0;
  function breach() {
    if (!DD.Map.hasBasement || !DD.Map.hasBasement()) return;
    for (var i = 0; i < 2; i++) { var z = DD.Zombies.spawnAt('z_lab', 19.5 + i * 0.6, 17.4, { fl: -1, instant: true }); if (z) z.tunnel = true; }
    if (DD.UI && DD.UI.showBanner) DD.UI.showBanner('🚨 격리실 탈출! 실험체 2마리가 지하 연구소에 풀렸어요', 'danger', 3200);
  }

  // 게임 시간 기준 예약(배속·일시정지를 따름)
  var timers = [];
  function later(sec, fn) { timers.push({ t: sec, fn: fn }); }
  function runTimers(dt) {
    for (var i = timers.length - 1; i >= 0; i--) {
      timers[i].t -= dt;
      if (timers[i].t <= 0) { var f = timers[i].fn; timers.splice(i, 1); try { f(); } catch (e) { if (window.console) console.warn('[act2]', e); } }
    }
  }

  // ---------------------------------------------------------------- 매 스텝(낮·밤)
  var pickT = 0;
  function update(dt) {
    runTimers(dt);
    var a = st(); if (!a) return;
    var s = S();
    if (s.state === 'night') {
      nightT += dt;
      if (breachAt > 0 && nightT >= breachAt) { breachAt = -1; breach(); }
      updateBoss(dt);
      updateRegen(dt);
    } else if (s.state === 'day') {
      updateRegen(dt);
      // 낮 탐사 좀비가 남아 있으면 좀비도 움직인다
      var any = false, zs = s.zombies || [];
      for (var i = 0; i < zs.length; i++) if (zs[i].state !== 'dying') { any = true; break; }
      if (DD.Zombies && DD.Zombies.setDayRun) DD.Zombies.setDayRun(any);
      if (any && DD.Zombies.update) DD.Zombies.update(dt);
    }
    if ((s.floor | 0) < 0 && (s.state === 'day' || s.state === 'night')) {
      if (!a.seen.B1) { a.seen.B1 = 1; bump(); if (a.lab >= 1) setTimeout(function () { toast('🧪 지하 연구소 — 할아버지가 봉인한 옛 한빛제약 연구실이에요', 3200); }, 300); }
      pickT -= dt;
      if (pickT <= 0) { pickT = 0.15; pickups(); areaCheck(); }
    }
  }
  function inRect(r, x, y) { return x >= r[0] && x < r[2] + 1 && y >= r[1] && y < r[3] + 1; }
  function areaAt(x, y) { for (var k in AREAS) if (inRect(AREAS[k].rect, x, y)) return k; return null; }
  function areaCheck() {
    var a = st(), s = S(), k = areaAt(s.px, s.py);
    if (!k || k === 'L' || a.seen[k]) return;
    a.seen[k] = 1;
    bump();
    var A = AREAS[k];
    if (DD.UI && DD.UI.showBanner) DD.UI.showBanner('📍 ' + A.full + ' — 상자와 쪽지를 찾아보세요', 'info', 2800);
    // 처음 들어오면 잠든 좀비(낮에만, 하루 한 번): 가까이 가면 깸
    if (s.state === 'day' && !a.got['sl_' + k]) {
      a.got['sl_' + k] = 1;
      for (var i = 0; i < A.sleepers.length; i++) {
        var q = A.sleepers[i], z = DD.Zombies.spawnAt(q[0], q[1], q[2], { fl: -1, instant: true });
        if (z) { z.guard = true; z.aggro = 6; z.reward = z.reward * 0.5; }
      }
    }
  }
  function pickups() {
    var a = st(), s = S();
    for (var id in CRATES) {
      if (a.got[id]) continue;
      var c = CRATES[id];
      if (a.lab < 1 || (c.area !== 'L' && !a.tun[AREAS[c.area].tun])) continue;
      if (Math.hypot(c.x + 0.5 - s.px, c.y + 0.5 - s.py) > 0.95) continue;
      a.got[id] = 1;
      var parts = [];
      if (c.coins) { if (DD.Economy) DD.Economy.add(c.coins); parts.push('🪙 ' + fmt(c.coins)); }
      if (c.samples) { a.samples += c.samples; parts.push('🧪 ' + c.samples); }
      if (c.ammo) for (var am in c.ammo) {
        if (DD.Weapons && DD.Weapons.addAmmo) { try { DD.Weapons.addAmmo(am, c.ammo[am]); } catch (e) { } }
        else { var inv = s.inv; inv.ammo[am] = (inv.ammo[am] || 0) + c.ammo[am]; }
        var ad = DD.Data.ammo[am]; parts.push((ad ? ad.name : am) + ' ' + c.ammo[am]);
        emit('inventory:changed', {});
      }
      if (c.item) { a.items[c.item] = 1; parts.push(ITEMS[c.item]); }
      bump(); saveSoon();
      emit('act2:loot', { id: id, x: c.x + 0.5, y: c.y + 0.5 });
      if (DD.UI && DD.UI.showBanner) DD.UI.showBanner('📦 보급 상자: ' + parts.join(' · '), 'info', 3000);
      if (DD.Audio && DD.Audio.play) { try { DD.Audio.play('buy'); } catch (e) { } }
    }
    for (var nid in NOTES) {
      var N = NOTES[nid];
      if (!N.at || a.got[nid]) continue;
      if (N.lab && a.lab < N.lab) continue;
      if (N.area && !a.tun[AREAS[N.area].tun]) continue;
      if (Math.hypot(N.at[0] + 0.5 - s.px, N.at[1] + 0.5 - s.py) > 0.95) continue;
      a.got[nid] = 1;
      addNote(nid);
      saveSoon();
      emit('act2:loot', { id: nid, x: N.at[0] + 0.5, y: N.at[1] + 0.5 });
      if (DD.Act2UI) DD.Act2UI.showNote(nid);
    }
  }
  // 탈출 실험체: 2초 동안 안 맞으면 초당 4% 회복
  function updateRegen(dt) {
    var zs = S().zombies || [], t = DD.Zombies && DD.Zombies.time ? DD.Zombies.time() : 0;
    for (var i = 0; i < zs.length; i++) {
      var z = zs[i];
      if (z.type !== 'z_lab' || z.state === 'dying' || z.hp >= z.maxHp) continue;
      if (t - (z._hitT || -99) < 2) continue;
      z.hp = Math.min(z.maxHp, z.hp + z.maxHp * 0.04 * dt);
    }
  }
  // 최 부장 '야근 명령': 12초마다 6칸 안 좀비 4초간 1.4배
  function updateBoss(dt) {
    var zs = S().zombies || [];
    for (var i = 0; i < zs.length; i++) {
      var b = zs[i];
      if (b.type !== 'z_boss_choi' || b.state === 'dying' || b.state === 'spawn') continue;
      b._ot = (b._ot == null ? 5 : b._ot) - dt;
      if (b._ot > 0) continue;
      var o = DD.Data.zombies.z_boss_choi.overtime;
      b._ot = o.every;
      var n = 0;
      for (var j = 0; j < zs.length; j++) {
        var z = zs[j];
        if (z === b || z.state === 'dying' || (z.fl | 0) !== (b.fl | 0)) continue;
        if (Math.hypot(z.x - b.x, z.y - b.y) > o.r) continue;
        z.buffT = o.dur; z.buffMul = o.mul; n++;
      }
      emit('act2:overtime', { id: b.id, x: b.x, y: b.y, fl: b.fl | 0, n: n });
      if ((S().floor | 0) === (b.fl | 0) && Math.hypot(S().px - b.x, S().py - b.y) < 14) toast('👔 "야근이다!" — 주변 좀비 ' + n + '마리가 빨라졌어요', 1800);
    }
  }

  // ---------------------------------------------------------------- 목표 한 줄
  function goal() {
    var a = st(); if (!a) return '';
    var s = S(), k = kDay();
    if (a.ended) return '🌅 2부 완료 — 무한 모드: 오래 버티기';
    if (a.lab < 1) return '🧪 집 관리 › 지하 연구소 › 「지하 계단 공사」';
    if (!a.seen.B1) return '⬇ 1층 남서쪽 구석 계단으로 지하에 내려가 보세요';
    if (a.lab < 2) return '🔬 「연구 장비 복구」로 연구를 시작하세요';
    if (!a.res.cur && !Object.keys(a.res.done).length) return '🧪 샘플로 첫 연구를 시작하세요 (보유 ' + a.samples + ')';
    if (!a.tun.n) return '⛏ 북쪽 하수 통로 개척 → 옆집 지하실 탐사';
    if (k < BOSS_K && !a.boss) return '👔 ' + (a.start + BOSS_K) + '일차 밤: 0번 환자 최 부장이 와요 — 지하 방폭문·터렛';
    if (a.lab < 3) return '🧫 「격리 실험실」 공사 — 2단계 연구';
    if (!a.tun.e) return '⛏ 동쪽 배관 터널 → 마트 창고 (출입카드)';
    if (!a.boss) return '👔 0번 환자 최 부장을 쓰러뜨리세요 (사원증)';
    if (!a.tun.s) return a.items.card ? '⛏ 남쪽 비상 통로 → 한빛제약 연구동' : '🪪 마트 창고에서 출입카드를 찾으세요';
    if (!a.res.done.vax) return a.res.cur === 'vax' ? '💉 백신 연구 중 — 내일 아침 완성' : '💉 「프로토 백신」 연구 (사원증 + 🧪20)';
    return '🌅 ' + Math.max(s.day, a.start + FINAL_K) + '일차 밤을 버티면 마을이 잠들어요';
  }

  // ---------------------------------------------------------------- 미니맵 색
  var MM = { i: '#4a5560', t: '#3b4148', a: '#5a4632', m: '#3e4a5a', h: '#b8c4cc', K: '#20262c', X: '#6a5040', U: '#ffffff' };
  function minimapColor(c) { return MM[c] || null; }

  // ---------------------------------------------------------------- 연결
  function init() {
    var B = DD.Bus; if (!B) return;
    B.on('day:start', onDayStart);
    B.on('day:start', onDayStartLate);
    B.on('night:end', onNightEnd);
    B.on('night:start', onNightStart);
    B.on('zombie:killed', onKilled);
  }
  init();

  DD.Act2 = {
    START_DAY: START_DAY, LAB: LAB, TUNNELS: TUNNELS, AREAS: AREAS, CRATES: CRATES, NOTES: NOTES, RESEARCH: RESEARCH, RADIO: RADIO, ITEMS: ITEMS, MOUNT: MOUNT,
    active: active, state: st, sanitize: sanitize, basementFor: basementFor, stairSpot: stairSpot,
    act: act, dmgMul: dmgMul, resist: resist, heartMul: heartMul, applyStats: applyStats,
    update: update, goal: goal, minimapColor: minimapColor, isFinale: isFinale, kDay: kDay, done: done,
    mapVer: function () { var a = st(); return a ? a.lab + ':' + Object.keys(a.tun).sort().join('') : ''; },
    uiKey: function () { return ver + ':' + (st() ? st().samples : ''); },
    ver: function () { return ver; },
    reloadMap: reloadMap, needsReload: needsReload, syncMounts: syncStageMounts,
    // 시험용
    _fresh: fresh
  };
})();
