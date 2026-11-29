/* 좀비 하우스 3부 「새벽별 작전」 — 2부 엔딩 다음 날부터(chapter:end act 2, 또는 이미 끝난 저장이면 그다음 아침).
 *
 * - 마을 건물 가운데 「둥지」(좀비가 들끓는 큰 건물들)가 밤마다 좀비를 내보낸다. 둥지를 미사일로 무너뜨리면 그쪽 길로 오는 무리가 줄어든다.
 * - 지하 2층(fl = -2): 지하 1층 연구실의 화물 승강기 → 미사일 연구소(공사 M1~M4, 코인). 조립대에서 부품 → 미사일.
 * - 옥상(fl 3, js/roof.js 뚜껑 필요): 발사대 R1 단발 레일 → R2 4셀 수직 발사대 → R3 ICBM 기립 발사대.
 * - 부품 6종: 동체·연료·탄두·유도칩(+ICBM 전용 재진입체·초열압 코어). 주로 밖에서 모은다(무너진 건물 잔해 더미·마을 보급 상자·
 *   부품 운반 좀비·옥상 보급 상자·둥지 여왕). 전부 코인으로도 살 수 있다(늘 더 비쌈).
 * - 미사일 6종: 소형 로켓 · 순항 미사일 · 벙커버스터 · 집속 미사일 · 열압력탄 · ICBM 「새벽별」(구역 하나를 통째로).
 * - 목표: 둥지 전부 + 강 건너 한빛제약 본사 공장(ICBM 만) → 3부 엔딩 → 무한 모드.
 * 상태: DD.State.act3 (progress.chapters.act3). 화면 js/act3_ui.js, 그림 js/r3d/act3_3d.js, 지하 2층 격자 → map.js b2For 훅.
 * 마을 건물 API(js/world.js): buildings()/building(id)/damageBuilding/destroyBuilding/'world:ruin'. 없으면 반경 안 좀비만 쓰러뜨림.
 */
(function () {
  'use strict';
  var DD = window.DD = window.DD || {};
  function S() { return DD.State; }
  function emit(n, p) { if (DD.Bus) DD.Bus.emit(n, p); }
  function toast(t, ms) { emit('toast', { text: t, duration: ms || 2600 }); }
  function banner(t, k, ms) { if (DD.UI && DD.UI.showBanner) DD.UI.showBanner(t, k || 'info', ms || 3000); else toast(t, ms); }
  function fmt(n) { return Math.floor(n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ','); }
  function W() { var w = DD.World; return w && w.ready ? w : null; }
  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  function rnd(n) { return Math.floor(Math.random() * n); }
  // 가격: 상점처럼 관리자 가격 배수(shopPrice)를 곱함 — 배수 값 자체는 건드리지 않음
  function price(p) { var m = DD.Cfg && DD.Cfg.get ? (DD.Cfg.get('shopPrice') || 1) : 1; return Math.max(1, Math.round(p * m)); }

  var TITLE = '3부 — 새벽별 작전';
  var QUEEN_K = [5, 10];          // 3부 며칠째 밤에 둥지 여왕(둥지가 남아 있으면)

  // ---------------------------------------------------------------- 자료
  var PARTS = {
    frame: { name: '동체', icon: '🛢', buy: 500, desc: '미사일 몸통. 무너진 건물 잔해에서 가장 흔해요' },
    fuel: { name: '고체 연료', icon: '⛽', buy: 600, desc: '주유소·마트·물류 창고 잔해, 마을 보급 상자' },
    war: { name: '탄두', icon: '🧨', buy: 800, desc: '철물점·높은 건물 잔해, 부품 운반 좀비' },
    chip: { name: '유도 칩', icon: '💾', buy: 1400, desc: '둥지·사무실·의원 잔해, 옥상 보급 상자' },
    rv: { name: '재진입체', icon: '🛰', buy: 9000, icbm: 1, desc: 'ICBM 전용. 아파트 둥지 잔해 · 둥지 여왕' },
    core: { name: '초열압 코어', icon: '☀', buy: 12000, icbm: 1, desc: 'ICBM 전용(방사능 없음!). 한빛제약 건물 잔해 · 둥지 여왕' }
  };
  var PK = ['frame', 'fuel', 'war', 'chip', 'rv', 'core'];
  // 미사일: need = 부품, fee = 조립비, lab = 필요한 연구소 단계, rail = 필요한 발사대 단계
  // dmg = 건물 피해, r = 폭발 반경(칸, 좀비), br = 건물 피해 반경, apex = 궤적 꼭대기(층), spd = 칸/초
  var MIS = [
    { id: 'rocket', name: '소형 로켓 「잠꼬대」', icon: '🚀', lab: 2, rail: 1, fee: 150, need: { frame: 1, fuel: 1, war: 1 },
      dmg: 900, r: 4, br: 1, apex: 7, spd: 34, desc: '싸고 빨라요. 작은 가게 하나 · 거리 좀비 청소' },
    { id: 'cruise', name: '순항 미사일 「자장가」', icon: '🛩', lab: 2, rail: 1, fee: 300, need: { frame: 1, fuel: 2, war: 1, chip: 1 },
      dmg: 1900, r: 5, br: 1, apex: 4, spd: 26, homing: 1, desc: '낮게 깔려 날아가 건물 한가운데에 꽂혀요(유도)' },
    { id: 'bunker', name: '벙커버스터 「베개 폭탄」', icon: '🔩', lab: 3, rail: 2, fee: 600, need: { frame: 2, fuel: 2, war: 2, chip: 1 },
      dmg: 6500, r: 4, br: 1, apex: 26, spd: 30, tall: 1.5, desc: '하늘 높이 올라가 수직으로 꽂혀요 · 높은 건물(4층~) 피해 ×1.5 — 둥지 잡이' },
    { id: 'cluster', name: '집속 미사일 「별사탕」', icon: '🎆', lab: 3, rail: 2, fee: 600, need: { frame: 2, fuel: 2, war: 3, chip: 1 },
      dmg: 900, r: 3.5, br: 14, apex: 15, spd: 30, bomblets: 10, desc: '목표 위에서 작은 폭탄 10개로 갈라져 넓은 곳(반경 14칸)을 쓸어요' },
    { id: 'thermo', name: '열압력탄 「찜질방」', icon: '🔥', lab: 3, rail: 2, fee: 900, need: { frame: 2, fuel: 3, war: 3, chip: 2 },
      dmg: 5200, r: 11, br: 11, apex: 18, spd: 28, desc: '큰 불덩이 — 반경 11칸 안 모든 건물·좀비' },
    { id: 'icbm', name: 'ICBM 「새벽별」 대륙간 탄도미사일', icon: '☄', lab: 4, rail: 3, fee: 3000, need: { frame: 4, fuel: 6, war: 4, chip: 3, rv: 1, core: 1 },
      dmg: 1e9, r: 40, br: 0, apex: 260, dur: 13, district: 1, desc: '우주까지 올라갔다 떨어져요. 구역 하나를 통째로 + 백신 안개 · 강 건너 공장은 이것만 · 하루 한 발' }
  ];
  var LAB = [
    { id: 'M1', name: '지하 2층 굴착 · 화물 승강기', price: 4000, icon: '⛏', desc: '지하 연구실 북서쪽에 화물 승강기를 놓고 한 층 더 파 내려가요. 할아버지 노트에 적힌 「불꽃놀이 연구소」 자리예요' },
    { id: 'M2', name: '미사일 조립대', price: 5000, icon: '🛠', desc: '소형 로켓·순항 미사일을 조립해요 (조립대에서 E 또는 🚀 버튼)' },
    { id: 'M3', name: '탄두 연구실', price: 9000, icon: '🧪', desc: '벙커버스터·집속 미사일·열압력탄 설계도' },
    { id: 'M4', name: 'ICBM 격납고', price: 16000, icon: '🛰', desc: '대륙간 탄도미사일 「새벽별」 조립 · 재진입체·초열압 코어가 필요해요' }
  ];
  var RAIL = [
    { id: 'R1', name: '단발 레일 발사대', price: 2500, icon: '🛤', cd: 25, desc: '옥상 가운데 발사 레일 하나 · 소형 로켓·순항 미사일 · 재장전 25초' },
    { id: 'R2', name: '4셀 수직 발사대(VLS)', price: 7000, icon: '🗄', cd: 9, desc: '네 칸 수직 발사관 · 무거운 미사일까지 · 재장전 9초' },
    { id: 'R3', name: 'ICBM 기립 발사대', price: 15000, icon: '🗼', cd: 9, desc: '옥상이 열리고 ICBM 이 일어서요 · ICBM 은 하루 한 발' }
  ];
  // 둥지가 아닌 건물(이야기 장소)
  var NOT_NEST = { tower: 1, neighbor: 1, factory: 1 };
  var NEST_MAX = 12;
  // 강 건너 한빛제약 본사 공장(마을 지도 밖 숲, ICBM 만) — world 브랜치에 건물이 생기면 그 id 를 쓴다(FACTORY.id)
  var FACTORY = { id: 'factory', name: '한빛제약 본사 공장', rect: [28, 101, 58, 110], cx: 43.5, cy: 106 };
  // 둥지 여왕
  (function addZombies() {
    var Z = DD.Data && DD.Data.zombies; if (!Z) return;
    Z.z_courier = { name: '부품 운반 좀비', hp: 95, speed: 1.15, dmgHouse: 12, dmgHeart: 10, dmgPlayer: 12, reward: 55, isBoss: false, size: 1,
      atkRate: 1.2, aggro: 8, desc: '등에 미사일 부품 가방을 멘 좀비. 쓰러뜨리면 부품을 떨어뜨려요', icon: 'zombie_z_runner_0' };
    Z.z_queen = { name: '둥지 여왕', hp: 5200, speed: 0.7, dmgHouse: 80, dmgHeart: 36, dmgPlayer: 26, reward: 2200, isBoss: true, size: 1.9,
      atkRate: 1.8, aggro: 5, siege: true, slam: { every: 8, windup: 1.1, r: 2.6, dmgHouse: 100, dmgPlayer: 25 },
      summon: { every: 16, type: 'z_courier', n: 2 }, desc: '둥지에서 태어난 거대한 좀비. 부품 운반 좀비를 불러요 · 재진입체와 초열압 코어를 떨어뜨려요', icon: 'boss_z_boss_hybrid_0' };
  })();

  // ---------------------------------------------------------------- 상태
  function st() { return S().act3 || null; }
  function active() { return !!st(); }
  function zparts() { var o = {}; for (var i = 0; i < PK.length; i++) o[PK[i]] = 0; return o; }
  function zmis() { var o = {}; for (var i = 0; i < MIS.length; i++) o[MIS[i].id] = 0; return o; }
  function fresh(day) {
    return { v: 1, start: day, lab: 0, rail: 0, parts: zparts(), mis: zmis(), nests: [], dead: {}, ruined: 0, bhp: {}, salv: [], crates: [], crateDay: -1,
      cd: 0, icbmDay: -1, factory: 0, ended: false, radio: -1, queen: 0, seen: {}, stats: { fired: 0, bld: 0, kills: 0 }, follow: 1, drip: 0, notes: [] };
  }
  function sanitize(o) {
    if (!o || typeof o !== 'object') return null;
    var a = fresh(Math.max(1, o.start | 0 || 1));
    a.lab = clamp(o.lab | 0, 0, LAB.length);
    a.rail = clamp(o.rail | 0, 0, RAIL.length);
    for (var i = 0; i < PK.length; i++) a.parts[PK[i]] = clamp((o.parts && o.parts[PK[i]]) | 0, 0, 999);
    for (var j = 0; j < MIS.length; j++) a.mis[MIS[j].id] = clamp((o.mis && o.mis[MIS[j].id]) | 0, 0, 99);
    if (Array.isArray(o.nests)) a.nests = o.nests.filter(function (x) { return typeof x === 'string'; }).slice(0, NEST_MAX + 2);
    if (o.dead && typeof o.dead === 'object') for (var k in o.dead) if (o.dead[k]) a.dead[k] = 1;
    a.ruined = Math.max(0, o.ruined | 0);
    if (o.bhp && typeof o.bhp === 'object') for (var b in o.bhp) if (typeof o.bhp[b] === 'number') a.bhp[b] = Math.max(1, o.bhp[b] | 0);
    if (Array.isArray(o.salv)) a.salv = o.salv.filter(function (p) { return p && typeof p.x === 'number' && typeof p.y === 'number'; }).slice(0, 40).map(cleanPile);
    if (Array.isArray(o.crates)) a.crates = o.crates.filter(function (p) { return p && typeof p.x === 'number'; }).slice(0, 8).map(cleanPile);
    a.crateDay = o.crateDay | 0;
    a.cd = 0;
    a.icbmDay = typeof o.icbmDay === 'number' ? o.icbmDay : -1;
    a.factory = o.factory ? 1 : 0;
    a.ended = !!o.ended;
    a.radio = typeof o.radio === 'number' ? o.radio : -1;
    a.queen = Math.max(0, o.queen | 0);
    if (o.seen && typeof o.seen === 'object') for (var sk in o.seen) if (o.seen[sk]) a.seen[sk] = 1;
    if (o.stats) { a.stats.fired = o.stats.fired | 0; a.stats.bld = o.stats.bld | 0; a.stats.kills = o.stats.kills | 0; }
    a.follow = o.follow === 0 ? 0 : 1;
    a.drip = Math.max(0, o.drip | 0);
    if (Array.isArray(o.notes)) a.notes = o.notes.filter(function (n) { return NOTES[n]; });
    return a;
  }
  function cleanPile(p) {
    var q = { id: String(p.id || ('p' + rnd(1e6))), x: +p.x, y: +p.y, coins: Math.max(0, p.coins | 0), parts: {}, name: typeof p.name === 'string' ? p.name.slice(0, 30) : '', note: typeof p.note === 'string' && NOTES[p.note] ? p.note : '' };
    for (var i = 0; i < PK.length; i++) { var n = (p.parts && p.parts[PK[i]]) | 0; if (n > 0) q.parts[PK[i]] = Math.min(20, n); }
    return q;
  }
  if (DD.Chapters && DD.Chapters.register) DD.Chapters.register('act3', { sanitize: sanitize });
  var ver = 0;
  function bump() { ver++; }
  function kDay(day) { var a = st(); return a ? (day == null ? S().day : day) - a.start : -1; }
  function saveSoon() { var t = S().state; if ((t === 'day' || t === 'house' || t === 'shop') && DD.Save && DD.Save.save) { try { DD.Save.save(); } catch (e) { } } }
  function canPay(c) { return (S().coins || 0) >= c; }
  function pay(c) { if (DD.Economy && DD.Economy.spend) DD.Economy.spend(c); else S().coins -= c; }
  function earn(c) {
    c = Math.round(c * (DD.Cfg && DD.Cfg.get ? (DD.Cfg.get('coinReward') || 1) : 1));
    S().coins = (S().coins || 0) + c; emit('coins:changed', { amount: c, total: S().coins }); return c;
  }
  function misById(id) { for (var i = 0; i < MIS.length; i++) if (MIS[i].id === id) return MIS[i]; return null; }
  function nightNo() { return S().phase === 'night' ? { ok: false, reason: '밤에는 공사할 수 없어요' } : null; }

  // ---------------------------------------------------------------- 쪽지·라디오(짧게)
  var NOTES = {
    q1: { title: '할아버지의 두 번째 메모', lines: ['지하실 밑에 한 층이 더 있다. 한빛그룹이 「불꽃놀이 연구소」라 부르던 곳.', '회장 한기선은 거기서 마을을 지울 로켓을 만들려 했다. 나는 설계도만 훔쳐 나왔다.', '손주야, 그 로켓으로 지울 건 마을이 아니라 둥지다. — 도현우'] },
    q2: { title: '둥지 관찰 일지(회수반)', lines: ['큰 건물마다 「둥지」가 생겼다. 안에서 좀비가 밤새 회의를 한다(?).', '둥지 하나가 무너지면 그 길로 오는 무리가 확 준다.', '본부 지시: 둥지를 보호할 것. …왜?'] },
    q3: { title: '한빛제약 공장 출하 지시서', lines: ['「NO-SLEEP 24」 2차분 40만 캔 · 강 건너 본사 공장 → 전국.', '공장장 메모: 공장 둘레는 숲과 강 — 미사일 말고는 못 들어온다(하하).', '회장님 결재: 「잠은 사치입니다.」'] },
    q4: { title: '새벽별 설계도 뒷면', lines: ['ICBM 「새벽별」: 탄두에 초열압 코어 + 백신 안개 통.', '터지면 불꽃이 하늘을 덮고, 안개가 내려앉아 모두 잠든다. 방사능 없음, 낮잠 있음.', '— 재진입체는 높은 아파트 둥지 안에, 코어는 한빛제약 건물 안에.'] }
  };
  var RADIO = [
    function (a) { return ['📻 새벽 방송입니다. 마을이 잠들었는데… 밤마다 큰 건물 안에서 불빛이 깜빡여요.', '회수반이 「둥지」라고 부르는 곳이래요. 둥지에서 좀비가 계속 쏟아져 나온대요.', '지하 연구실 밑에 한 층이 더 있다는 소문, 들어 보셨어요?']; },
    ['📻 둥지는 총으로는 안 무너져요. 그런데 도 박사님 집 지하에 「불꽃놀이 연구소」가 있다던데요…', '집 관리가 아니라 🚀 미사일 기지 단추를 눌러 보세요. 옥상에 발사대를 세울 수 있대요.'],
    ['📻 미사일 부품은 밖에 널렸어요! 무너진 건물 잔해 더미, 거리의 보급 상자, 등에 가방 멘 「부품 운반 좀비」.', '급하면 고물상 무전으로 사도 돼요. 조금 비싸지만요.'],
    ['📻 둥지 하나 무너질 때마다 그쪽 길이 조용해진대요. 북·동·남·서, 방향마다 둥지가 있어요.', '높은 아파트 둥지는 벙커버스터가 아니면 잘 안 무너진대요.'],
    ['📻 한빛그룹 한기선 회장의 방송이 끼어들었어요: "둥지는 그룹의 자산입니다. 건드리지 마세요."', '…건드리라는 말로 들리네요.'],
    function (a) { return remaining() > 0 ? ['📻 긴급! 둥지에서 거대한 좀비가 깨어났어요. 「둥지 여왕」이래요. 오늘 밤 조심!', '여왕이 재진입체와 코어를 품고 있대요. ICBM 부품이요!'] : ['📻 둥지가 다 무너져서 여왕도 나올 데가 없대요! 이제 강 건너 공장만 남았어요.']; },
    ['📻 강 건너 한빛제약 본사 공장 굴뚝에서 노란 연기가 더 진해졌어요. 2차분 40만 캔을 만들고 있대요.', '공장 둘레는 숲과 강. 거기까지 닿는 건… 대륙간 탄도미사일뿐이에요.'],
    ['📻 ICBM 「새벽별」에는 백신 안개 통이 들어간대요. 터지면 그 동네가 통째로 잠든대요.', '재진입체 · 초열압 코어 · 그리고 옥상 ICBM 기립 발사대. 준비되면 쏘세요!']
  ];
  var DRIP = [
    '공장 굴뚝이 멈췄어요. 한빛시에서 첫 코골이 소리가 들렸대요.',
    '한기선 회장이 회의 도중 잠들었대요. 사흘 만에요. 비서들이 담요를 덮어 줬대요.',
    '무너진 둥지 자리에 생존자 모임이 텃밭을 만든대요. 첫 작물은 상추래요.',
    '미사일 연구소 이야기를 들은 꼬마들이 종이 로켓 대회를 연대요. 1등 상품은 낮잠 쿠폰.',
    '아직 깨어 있는 무리가 와요. 둥지 없는 떠돌이들이에요. 오늘도 무사히!'
  ];

  // ---------------------------------------------------------------- 3부 시작
  function start(day, carry) {
    var s = S();
    if (st()) return st();
    s.act3 = fresh(day || s.day);
    pickNests();
    addNote('q1');
    bump(); saveSoon();
    emit('act3:start', { day: s.act3.start, carry: carry || null });
    banner('🚀 ' + TITLE + ' — 둥지를 미사일로 무너뜨려 마을을 청소하세요', 'info', 4200);
    return s.act3;
  }
  function pickNests() {
    var a = st(), w = W(); if (!a || !w || !w.buildings) return;
    if (a.nests.length) return;
    var bs = w.buildings().filter(function (b) { return !NOT_NEST[b.id] && b.state !== 'ruined'; });
    var byD = {}, pick = {};
    bs.forEach(function (b) { var d = b.district || '?'; if (!byD[d] || b.maxHp > byD[d].maxHp) byD[d] = b; });
    for (var d in byD) pick[byD[d].id] = 1;
    bs.slice().sort(function (p, q) { return q.maxHp - p.maxHp; }).forEach(function (b) {
      if (Object.keys(pick).length >= NEST_MAX) return;
      if (b.floors >= 4 || /한빛제약/.test(b.name || '')) pick[b.id] = 1;
    });
    a.nests = Object.keys(pick);
  }
  function nests() {
    var a = st(), w = W(); if (!a) return [];
    if (!a.nests.length) pickNests();
    var out = [];
    for (var i = 0; i < a.nests.length; i++) {
      var id = a.nests[i], b = w && w.building ? w.building(id) : null;
      out.push({ id: id, name: b ? bname(b) : id, b: b, dead: !!a.dead[id] || !!(b && b.state === 'ruined'), cx: b ? b.cx : 0, cy: b ? b.cy : 0, district: b ? b.district : null });
    }
    return out;
  }
  // 이름 없는 건물: 「구역 + 종류 + 번호」(예: 상가 거리 상가 3호) — 같은 구역·종류 안에서 id 순서로 번호
  var STYLE_KO = { apt: '아파트', villa: '빌라', shop: '상가', office: '사무동', house: '주택', mart: '마트', clinic: '의원', school: '학교', shed: '창고', booth: '초소', tower: '탑', factory: '공장' };
  var nameCache = {};
  function bname(b) {
    if (!b) return '건물';
    if (b.name) return b.name;
    if (nameCache[b.id]) return nameCache[b.id];
    var w = W(), all = w && w.buildings ? w.buildings() : [];
    var same = all.filter(function (q) { return !q.name && q.style === b.style && q.district === b.district; }).map(function (q) { return q.id; }).sort(function (p, q) { return (parseInt(p.replace(/\D/g, ''), 10) || 0) - (parseInt(q.replace(/\D/g, ''), 10) || 0); });
    var d = b.district && w && w.district ? w.district(b.district) : null, ko = STYLE_KO[b.style] || '건물';
    return (nameCache[b.id] = (d && d.name ? d.name + ' ' : '') + ko + ' ' + (same.indexOf(b.id) + 1) + (b.style === 'apt' ? '동' : '호'));
  }
  function remaining() { var n = nests(), c = 0; for (var i = 0; i < n.length; i++) if (!n[i].dead) c++; return c; }
  function isNest(id) { var a = st(); return !!(a && a.nests.indexOf(id) >= 0); }
  function addNote(id) { var a = st(); if (a && NOTES[id] && a.notes.indexOf(id) < 0) { a.notes.push(id); bump(); later(1.2, function () { showNote(id); }); } }
  function showNote(id) { var N = NOTES[id]; if (N && DD.Act2UI && DD.Act2UI.showRadio) DD.Act2UI.showRadio(N.lines, null, null, '📄 ' + N.title); }

  // ---------------------------------------------------------------- 지하 2층 격자(map.js load → b2For)
  var LIFT = [11, 12], LIFT_LAND = [12, 12];
  var BENCH = { asm: [[15, 10], [16, 10], [17, 10]], res: [[20, 10], [21, 10]], war: [[27, 14], [27, 17]], icbm: [[16, 23], [16, 24], [16, 25]] };
  function b2For(si, stage) {
    var a = st(); if (!a || a.lab < 1) return null;
    var rows = [], x, y;
    for (y = 0; y < 32; y++) { var r = []; for (x = 0; x < 32; x++) r.push('#'); rows.push(r); }
    var fill = function (x0, y0, x1, y1, c) { for (var yy = y0; yy <= y1; yy++) for (var xx = x0; xx <= x1; xx++) rows[yy][xx] = c; };
    fill(9, 10, 22, 21, 'i');                       // 큰 홀
    if (a.lab >= 3) { fill(23, 15, 23, 16, 'i'); fill(24, 13, 28, 18, 'i'); }   // 동쪽 탄두 연구실
    if (a.lab >= 4) { fill(15, 22, 17, 22, 'i'); fill(13, 23, 19, 27, 'i'); }   // 남쪽 ICBM 격납고
    rows[LIFT[1]][LIFT[0]] = 'Y';
    var K = function (list) { list.forEach(function (c) { rows[c[1]][c[0]] = 'K'; }); };
    if (a.lab >= 2) K(BENCH.asm);
    if (a.lab >= 3) { K(BENCH.res); K(BENCH.war); }
    if (a.lab >= 4) K(BENCH.icbm);
    return {
      grid: rows.map(function (r) { return r.join(''); }),
      lift: LIFT.slice(0),
      stairs: [{ fl: -1, x: LIFT[0], y: LIFT[1], to: -2, land: LIFT_LAND.slice(0) }, { fl: -2, x: LIFT[0], y: LIFT[1], to: -1, land: LIFT_LAND.slice(0) }]
    };
  }
  function reserved(x, y, fl) { var a = st(); return !!(a && a.lab >= 1 && (fl | 0) === -1 && ((x === LIFT[0] && y === LIFT[1]) || (x === LIFT_LAND[0] && y === LIFT_LAND[1]))); }
  var builtKey = '';
  function mapKey() { var a = st(); return a ? a.lab + '' : ''; }
  function reloadMap() {
    if (DD.Act2 && DD.Act2.reloadMap) DD.Act2.reloadMap();
    else if (DD.Map && DD.Map.load) DD.Map.load(S().expansion || 0);
    builtKey = mapKey(); bump();
  }

  // ---------------------------------------------------------------- 옥상 발사대 자리
  function launcherSpot() {
    var L = DD.Roof && DD.Roof.layout ? DD.Roof.layout() : null;
    if (!L) return null;
    var f = L.fp, cx = Math.floor((f[0] + f[2]) / 2), cy = Math.floor((f[1] + f[3]) / 2);
    var taken = {}, put = function (p) { if (p) taken[p.x + ',' + p.y] = 1; };
    put(L.hatch); put({ x: L.hatch.lx, y: L.hatch.ly }); put(L.nest); put({ x: L.nest.x + 1, y: L.nest.y }); put(L.tank); (L.pads || []).forEach(put);
    var best = null, bd = 1e9;
    for (var y = f[1] + 2; y <= f[3] - 2; y++) for (var x = f[0] + 2; x <= f[2] - 2; x++) {
      if (taken[x + ',' + y]) continue;
      var d = Math.abs(x - cx) + Math.abs(y - cy);
      if (d < bd) { bd = d; best = { x: x, y: y }; }
    }
    return best;
  }
  function roofOpen() { return !!(DD.Roof && DD.Roof.isOpen && DD.Roof.isOpen()); }

  // ---------------------------------------------------------------- 행동
  function buildLab() {
    var n = nightNo(); if (n) return n;
    var a = st(); if (!a) return { ok: false, reason: '3부가 아직 아니에요' };
    var L = LAB[a.lab]; if (!L) return { ok: false, reason: '공사를 다 마쳤어요' };
    var A2 = DD.Act2 && DD.Act2.state ? DD.Act2.state() : null;
    if (!A2 || A2.lab < 1) return { ok: false, reason: '지하 1층 연구소(2부)가 먼저 필요해요' };
    var p = price(L.price); if (!canPay(p)) return { ok: false, reason: '코인이 부족해요' };
    pay(p); a.lab++;
    reloadMap();
    emit('act3:lab', { lab: a.lab });
    saveSoon();
    var msg = L.name + ' 완료!';
    if (a.lab === 1) msg += ' 지하 연구실 북서쪽 화물 승강기로 내려가 보세요';
    return { ok: true, msg: msg };
  }
  function buildRail() {
    var n = nightNo(); if (n) return n;
    var a = st(); if (!a) return { ok: false, reason: '3부가 아직 아니에요' };
    if (!roofOpen()) return { ok: false, reason: '옥상 뚜껑 공사가 먼저예요 (집 관리 › 🏙️ 옥상)' };
    if (!launcherSpot()) return { ok: false, reason: '옥상에 자리가 없어요' };
    var R = RAIL[a.rail]; if (!R) return { ok: false, reason: '발사대를 다 지었어요' };
    if (a.rail >= 2 && a.lab < 4) return { ok: false, reason: LAB[3].name + ' 먼저' };
    var p = price(R.price); if (!canPay(p)) return { ok: false, reason: '코인이 부족해요' };
    pay(p); a.rail++; bump(); saveSoon();
    if (DD.Roof && DD.Roof.reloadMap) DD.Roof.reloadMap();   // 발사대 칸을 옥상 지도에서 막음(K)
    emit('act3:rail', { rail: a.rail });
    return { ok: true, msg: '🚀 ' + R.name + ' 완성! 옥상에서 E · 🚀 미사일 기지 › 발사' };
  }
  function buyPart(k, n) {
    var a = st(), P = PARTS[k]; if (!a || !P) return { ok: false, reason: '없는 부품이에요' };
    n = Math.max(1, Math.min(10, n | 0 || 1));
    var c = price(P.buy) * n;
    if (!canPay(c)) return { ok: false, reason: '코인이 부족해요 (' + P.icon + ' ' + fmt(price(P.buy)) + ')' };
    pay(c); a.parts[k] += n; bump(); saveSoon();
    emit('act3:part', { k: k, n: n, bought: true });
    return { ok: true, msg: P.icon + ' ' + P.name + ' ' + n + '개를 고물상 무전으로 샀어요 (보유 ' + a.parts[k] + ')' };
  }
  function missing(M) {
    var a = st(), out = [];
    for (var k in M.need) if (a.parts[k] < M.need[k]) out.push(PARTS[k].icon + (M.need[k] - a.parts[k]));
    return out;
  }
  function canBuild(M) {
    var a = st(); if (!a) return '3부가 아니에요';
    if (a.lab < M.lab) return LAB[M.lab - 1].name + ' 필요';
    if (missing(M).length) return '부품 부족: ' + missing(M).join(' ');
    if (!canPay(price(M.fee))) return '조립비 🪙' + fmt(price(M.fee));
    return '';
  }
  function assemble(id) {
    var a = st(), M = misById(id); if (!a || !M) return { ok: false, reason: '없는 미사일이에요' };
    var why = canBuild(M); if (why) return { ok: false, reason: why };
    for (var k in M.need) a.parts[k] -= M.need[k];
    pay(price(M.fee)); a.mis[id]++; bump(); saveSoon();
    emit('act3:assemble', { id: id });
    return { ok: true, msg: M.icon + ' ' + M.name + ' 조립 완료! (보유 ' + a.mis[id] + ')' };
  }
  function act(what, arg) {
    if (what === 'lab') return buildLab();
    if (what === 'rail') return buildRail();
    if (what === 'buy') { var p = String(arg || '').split(':'); return buyPart(p[0], +p[1] || 1); }
    if (what === 'asm') return assemble(arg);
    if (what === 'follow') { var a = st(); if (a) { a.follow = a.follow ? 0 : 1; bump(); return { ok: true, msg: a.follow ? '🎥 미사일 따라가기 켬' : '🎥 미사일 따라가기 끔' }; } }
    return { ok: false, reason: '알 수 없어요' };
  }

  // ---------------------------------------------------------------- 표적
  function homeNear(x, y) { return x > -10 && y > -10 && x < 42 && y < 42; }
  // 발사할 수 있나(종류 · 표적). tgt = { x, y, bid?, district?, factory? }
  function fireCheck(id, tgt) {
    var a = st(), M = misById(id);
    if (!a || !M) return '없는 미사일이에요';
    if (!a.rail) return '옥상 발사대가 없어요';
    if (a.rail < M.rail) return RAIL[M.rail - 1].name + ' 필요';
    if (a.mis[id] <= 0) return '조립된 ' + M.name + '이(가) 없어요';
    if (a.cd > 0) return '재장전 중 (' + Math.ceil(a.cd) + '초)';
    if (!tgt || typeof tgt !== 'object') return '표적을 고르세요';
    if (!tgt.factory) {
      var w = W(), bb = w && w.bounds ? w.bounds() : null;
      if (!isFinite(tgt.x) || !isFinite(tgt.y)) return '표적 자리가 이상해요';
      if (bb && (tgt.x < bb.x0 || tgt.y < bb.y0 || tgt.x >= bb.x0 + bb.w || tgt.y >= bb.y0 + bb.h)) return '마을 밖이에요';
      if (tgt.bid != null) { var tb = w && w.building ? w.building(tgt.bid) : null; if (!tb) return '없는 건물이에요'; if (tb.state === 'ruined') return '이미 무너진 건물이에요'; if (tb.id === FACTORY.id && id !== 'icbm') return '공장은 ICBM 만 닿아요'; }
    }
    if (tgt.factory) { if (id !== 'icbm') return '공장은 강 건너 숲 속 — ICBM 만 닿아요'; if (a.factory) return '공장은 이미 무너졌어요'; }
    else if (homeNear(tgt.x, tgt.y)) return '우리 집에 너무 가까워요';
    if (id === 'icbm' && a.icbmDay === S().day) return 'ICBM 은 하루 한 발 (내일 다시)';
    if (flying.some(function (f) { return f.id === 'icbm'; })) return 'ICBM 이 날아가는 중이에요';
    return '';
  }
  var flying = [], nextFid = 1;
  function fire(id, tgt) {
    if (tgt && tgt.bid === FACTORY.id) tgt = { factory: true, label: FACTORY.name };
    var why = fireCheck(id, tgt);
    if (why) return { ok: false, reason: why };
    var a = st(), M = misById(id), sp = launcherSpot();
    var sx = sp ? sp.x + 0.5 : 16, sy = sp ? sp.y + 0.5 : 16, sz = 3.4;
    var tx = tgt.x, ty = tgt.y;
    if (tgt.factory) { tx = FACTORY.cx; ty = FACTORY.cy; }
    var d = Math.hypot(tx - sx, ty - sy);
    var dur = M.dur || Math.max(2.2, d / M.spd + M.apex / 30);
    if (!isFinite(dur) || dur <= 0) return { ok: false, reason: '표적 자리가 이상해요' };
    a.mis[id]--; a.stats.fired++;
    a.cd = RAIL[Math.max(0, a.rail - 1)].cd * (id === 'icbm' ? 1.5 : 1);
    if (id === 'icbm') a.icbmDay = S().day;
    var f = { fid: nextFid++, id: id, sx: sx, sy: sy, sz: sz, tx: tx, ty: ty, t: 0, dur: dur, apex: M.apex, bid: tgt.bid || null, district: tgt.district || null, factory: !!tgt.factory, wob: Math.random() * 6.28, split: false };
    flying.push(f);
    bump(); saveSoon();
    emit('act3:launch', { fid: f.fid, id: id, x: sx, y: sy, z: sz, tx: tx, ty: ty, dur: dur, follow: !!a.follow });
    if (id === 'icbm') banner('☄ 「새벽별」 발사! 우주까지 올라갔다 떨어져요 — 화면을 누르면 건너뛰기', 'danger', 3500);
    return { ok: true, msg: M.icon + ' 발사! → ' + (tgt.label || '표적') };
  }
  // 궤적(층 단위 z): 순항은 낮게 깔림, 나머지는 포물선(ICBM 은 위로 곧게 → 우주 → 수직 낙하)
  function pathAt(f, u) {
    u = clamp(u, 0, 1);
    var x = f.sx + (f.tx - f.sx) * u, y = f.sy + (f.ty - f.sy) * u, z;
    if (f.id === 'cruise') {
      var climb = clamp(u / 0.12, 0, 1), dive = clamp((u - 0.9) / 0.1, 0, 1);
      z = f.sz + (f.apex - f.sz) * Math.sin(climb * Math.PI / 2);
      z = z * (1 - dive) + 0 * dive;
      var side = Math.sin(u * 9 + f.wob) * 1.2 * (1 - dive) * climb, ang = Math.atan2(f.ty - f.sy, f.tx - f.sx);
      x += -Math.sin(ang) * side; y += Math.cos(ang) * side;
    } else if (f.id === 'icbm') {
      // 0~0.45 오름(처음엔 거의 수직) · 0.45~0.55 우주 · 0.55~1 낙하(마지막엔 수직)
      var h = u < 0.5 ? Math.sin(u / 0.5 * Math.PI / 2) : Math.cos((u - 0.5) / 0.5 * Math.PI / 2);
      z = f.sz * (1 - u) + f.apex * Math.pow(h, 0.6);
      var e = u < 0.3 ? 0 : u > 0.85 ? 1 : (u - 0.3) / 0.55;
      e = e * e * (3 - 2 * e);
      x = f.sx + (f.tx - f.sx) * e; y = f.sy + (f.ty - f.sy) * e;
    } else {
      var hb = 4 * u * (1 - u);
      z = f.sz * (1 - u) + f.apex * hb;
      if (f.id === 'bunker') {
        // 높이 솟아(가로 90%까지) 꼭대기에서 거의 수직으로 꽂힘
        if (u < 0.55) { var e1 = u / 0.55 * 0.9; x = f.sx + (f.tx - f.sx) * e1; y = f.sy + (f.ty - f.sy) * e1; z = f.sz + (f.apex - f.sz) * Math.sin(u / 0.55 * Math.PI / 2); }
        else { var k = (u - 0.55) / 0.45, e2 = 0.9 + 0.1 * Math.sin(k * Math.PI / 2); x = f.sx + (f.tx - f.sx) * e2; y = f.sy + (f.ty - f.sy) * e2; z = f.apex * (1 - k * k); }
      }
    }
    return { x: x, y: y, z: Math.max(0, z) };
  }
  function skipIcbm() {
    for (var i = 0; i < flying.length; i++) if (flying[i].id === 'icbm' && flying[i].t < flying[i].dur * 0.9) { flying[i].t = flying[i].dur * 0.9; emit('act3:skip', { fid: flying[i].fid }); return true; }
    return false;
  }
  function stepFlying(dt) {
    for (var i = flying.length - 1; i >= 0; i--) {
      var f = flying[i];
      f.t += dt;
      var u = f.t / f.dur;
      if (f.id === 'cluster' && !f.split && u >= 0.82) { f.split = true; splitCluster(f); flying.splice(i, 1); continue; }
      if (u >= 1) { flying.splice(i, 1); impact(f); }
    }
    for (var j = bomblets.length - 1; j >= 0; j--) {
      var b = bomblets[j]; b.t += dt;
      if (b.t >= b.dur) { bomblets.splice(j, 1); blast(b.x, b.y, misById('cluster'), null, true); }
    }
  }
  var bomblets = [];
  function splitCluster(f) {
    var M = misById('cluster'), p = pathAt(f, 0.82);
    emit('act3:split', { fid: f.fid, x: p.x, y: p.y, z: p.z, tx: f.tx, ty: f.ty });
    for (var i = 0; i < M.bomblets; i++) {
      var a = i / M.bomblets * 6.283 + Math.random() * 0.5, r = i === 0 ? 0 : 3 + Math.random() * (M.br - 3);
      var bx = f.tx + Math.cos(a) * r, by = f.ty + Math.sin(a) * r;
      var b = { x: bx, y: by, sx: p.x, sy: p.y, sz: p.z, t: 0, dur: 0.7 + Math.random() * 0.6 };
      bomblets.push(b);
      emit('act3:bomblet', b);
    }
  }

  // ---------------------------------------------------------------- 폭발
  function killZ(x, y, r, src) {
    var zs = (S().zombies || []).slice(), n = 0;
    for (var i = 0; i < zs.length; i++) {
      var z = zs[i];
      if (z.state === 'dying' || (z.fl | 0) !== 0) continue;
      if (Math.hypot(z.x - x, z.y - y) <= r) { if (DD.Zombies && DD.Zombies.damage) { DD.Zombies.damage(z.id, 1e6, src || 'missile3'); n++; } }
    }
    return n;
  }
  function hitBuilding(id, dmg, x, y) {
    var w = W(); if (!w || !w.damageBuilding) return;
    var b = w.building ? w.building(id) : null;
    if (!b || b.state === 'ruined') return;
    if (id === FACTORY.id) return;   // 공장은 ICBM 만(icbmImpact). 건물 체력은 world 가 저장
    w.damageBuilding(id, dmg, x, y, { source: 'missile3' });
  }
  function bldNear(x, y, r) {
    var w = W(); if (!w || !w.buildings) return [];
    return w.buildings().filter(function (b) {
      if (b.state === 'ruined') return false;
      var R = b.rect, nx = clamp(x, R[0], R[2] + 1), ny = clamp(y, R[1], R[3] + 1);
      return Math.hypot(nx - x, ny - y) <= r;
    });
  }
  function blast(x, y, M, f, small) {
    var a = st(), w = W();
    var kills = killZ(x, y, M.r, 'missile3');
    emit('act3:boom', { id: M.id, x: x, y: y, r: M.r, small: !!small, fid: f ? f.fid : 0 });
    if (!w || !w.damageBuilding) { if (a) a.stats.kills += kills; return; }   // 마을 API 가 없으면 좀비만
    if (M.id === 'cluster') { bldNear(x, y, 1.5).forEach(function (b) { hitBuilding(b.id, M.dmg, x, y); }); }
    else if (M.br > 1) {
      bldNear(x, y, M.br).forEach(function (b) { var d = Math.hypot(b.cx - x, b.cy - y), k = d < M.br * 0.5 ? 1 : 0.6; hitBuilding(b.id, M.dmg * k, x, y); });
    } else {
      var bid = (f && f.bid) || (w.buildingAt ? w.buildingAt(x, y) : null);
      var list = bid ? [w.building(bid)] : bldNear(x, y, 1.2);
      list.forEach(function (b) { if (!b) return; var mul = M.tall && b.floors >= 4 ? M.tall : 1; hitBuilding(b.id, M.dmg * mul, x, y); });
    }
    if (a) a.stats.kills += kills;
  }
  function impact(f) {
    var M = misById(f.id), a = st();
    if (f.id === 'icbm') return icbmImpact(f);
    // 순항(유도): 늘 표적 건물 한가운데. 나머지: 표적 둘레로 조금 흩어짐
    var x = f.tx, y = f.ty;
    if (!M.homing && f.id !== 'bunker') { x += (Math.random() - 0.5) * 1.2; y += (Math.random() - 0.5) * 1.2; }
    blast(x, y, M, f);
    bump();
    if (a) saveSoon();
  }
  function icbmImpact(f) {
    var a = st(), w = W(), M = misById('icbm');
    emit('act3:boom', { id: 'icbm', x: f.tx, y: f.ty, r: M.r, fid: f.fid, factory: f.factory });
    emit('act3:shake', { t: 2.2 });
    if (f.factory) {
      a.factory = 1;
      killZ(f.tx, f.ty, 30, 'missile3');
      if (w && w.building && w.building(FACTORY.id) && w.destroyBuilding) w.destroyBuilding(FACTORY.id, { source: 'missile3' });
      emit('act3:factory', {});
      banner('☄ 한빛제약 본사 공장이 무너졌어요! 굴뚝이 멈췄어요', 'info', 4000);
      checkEnd();
      bump(); saveSoon();
      return;
    }
    var did = f.district || (w && w.districtAt ? (w.districtAt(f.tx, f.ty) || {}).id : null), n = 0;
    if (w && w.buildings) w.buildings().forEach(function (b) {
      if (b.state === 'ruined' || NOT_NEST[b.id]) return;
      if ((did && b.district === did) || Math.hypot(b.cx - f.tx, b.cy - f.ty) < 18) { w.destroyBuilding(b.id, { source: 'missile3' }); n++; }
    });
    // 그 구역 좀비 전부(백신 안개로 잠듦)
    var zs = (S().zombies || []).slice(), k = 0;
    for (var i = 0; i < zs.length; i++) {
      var z = zs[i]; if (z.state === 'dying' || (z.fl | 0) !== 0) continue;
      var zd = w && w.districtAt ? w.districtAt(z.x, z.y) : null;
      if ((did && zd && zd.id === did) || Math.hypot(z.x - f.tx, z.y - f.ty) < M.r) { DD.Zombies.damage(z.id, 1e6, 'missile3'); k++; }
    }
    a.stats.kills += k;
    var dn = did && w && w.district ? (w.district(did) || {}).name : '';
    banner('☄ 「새벽별」 명중! ' + (dn ? dn + ' ' : '') + '건물 ' + n + '채 · 좀비 ' + k + '마리 — 백신 안개로 그 동네가 잠들었어요', 'info', 4200);
    bump(); saveSoon();
  }

  // ---------------------------------------------------------------- 무너짐 보상·잔해 더미
  function onRuin(p) {
    var a = st(); if (!a || !p || !p.id) return;
    var w = W(), b = w && w.building ? w.building(p.id) : null;
    a.ruined++; a.stats.bld++;
    var nest = isNest(p.id) && !a.dead[p.id];
    if (nest) a.dead[p.id] = 1;
    var fl = b ? b.floors : Math.max(1, Math.round((p.height || 3) / 1.5));
    var nm = b ? bname(b) : '';
    var pile = { id: 'sv_' + p.id, x: p.x, y: p.y, coins: 60 * fl + (nest ? 500 : 0), parts: {}, name: nm };
    var add = function (k, n) { if (n > 0) pile.parts[k] = (pile.parts[k] || 0) + n; };
    add('frame', 1 + (fl >= 3 ? 1 : 0) + (nest ? 1 : 0));
    add('fuel', (Math.random() < 0.6 ? 1 : 0) + (/마트|물류|주차|주유/.test(nm) ? 2 : 0) + (nest ? 1 : 0));
    add('war', (fl >= 4 ? 1 : 0) + (/철물|시장|상가/.test(nm) ? 2 : 0) + (nest && Math.random() < 0.6 ? 1 : 0));
    add('chip', (nest ? 1 : 0) + ((b && /office|clinic|school/.test(b.style)) || /PC|의원|약국/.test(nm) ? 1 : 0));
    if (nest && b && b.style === 'apt' && fl >= 6) add('rv', 1);
    if (/한빛제약/.test(nm)) add('core', 1);
    if (nest && remaining() <= 0) add('core', a.parts.core + countPile('core') > 0 ? 0 : 1);
    if (nest && !a.notes.length) addNote('q2');
    if (nest && a.notes.indexOf('q2') < 0) pile.note = 'q2';
    else if (/한빛제약/.test(nm) && a.notes.indexOf('q3') < 0) pile.note = 'q3';
    else if (pile.parts.rv && a.notes.indexOf('q4') < 0) pile.note = 'q4';
    var w0 = findWalk(p.x, p.y);
    pile.x = w0[0] + 0.5; pile.y = w0[1] + 0.5;
    a.salv = a.salv.filter(function (q) { return q.id !== pile.id; });
    a.salv.push(pile);
    if (a.salv.length > 40) a.salv.shift();
    if (nest) {
      var left = remaining();
      banner('🏚 둥지 「' + nm + '」 붕괴! 남은 둥지 ' + left + '/' + a.nests.length + ' · 잔해 더미에서 부품을 주워요', 'info', 3600);
      if (left === 0) later(2, function () { banner('🎯 마을의 둥지를 모두 무너뜨렸어요! 이제 강 건너 공장 — ICBM 「새벽별」', 'info', 4500); });
      checkEnd();
    } else toast('🏚 ' + (nm || '건물') + ' 붕괴 · 잔해 더미(🧰)에 부품이 있어요', 2600);
    bump(); saveSoon();
  }
  function countPile(k) { var a = st(), n = 0; a.salv.forEach(function (q) { n += q.parts[k] || 0; }); return n; }
  function findWalk(x, y) {
    var w = W(), cx = Math.floor(x), cy = Math.floor(y);
    if (!w || !w.walkable) return [cx, cy];
    for (var r = 0; r <= 8; r++) for (var dy = -r; dy <= r; dy++) for (var dx = -r; dx <= r; dx++) {
      if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
      if (w.walkable(cx + dx, cy + dy)) return [cx + dx, cy + dy];
    }
    return [cx, cy];
  }
  function grant(parts, coins, why) {
    var a = st(), got = [];
    for (var k in parts) if (parts[k] > 0 && PARTS[k]) { a.parts[k] += parts[k]; got.push(PARTS[k].icon + parts[k]); }
    var c = coins > 0 ? earn(coins) : 0;
    if (got.length || c) { toast((why || '🧰 부품') + ' ' + got.join(' ') + (c ? ' · 🪙' + fmt(c) : ''), 2600); emit('act3:part', { got: got.length, coins: c }); }
    bump();
  }
  // 마을 보급 상자: 아침마다 거리 3곳(열린 구역의 길가), 안 주운 건 6개까지 남음
  function dailyCrates() {
    var a = st(), w = W(); if (!a || !w || !w.spawnPoints) return;
    if (a.crateDay === S().day) return;
    a.crateDay = S().day;
    var pts = w.spawnPoints(90) || [];
    if (!pts.length) return;
    for (var i = 0; i < 3 && a.crates.length < 6; i++) {
      var p = pts[rnd(pts.length)];
      var c = { id: 'cr' + S().day + '_' + i, x: p.x + 0.5, y: p.y + 0.5, coins: 0, parts: {} };
      var roll = ['frame', 'fuel', 'war', 'frame', 'fuel', 'war', 'chip'];
      c.parts[roll[rnd(roll.length)]] = 1;
      var k2 = roll[rnd(roll.length)]; if (Math.random() < 0.5) c.parts[k2] = (c.parts[k2] || 0) + 1;
      a.crates.push(c);
    }
    bump();
  }
  var pickT = 0;
  function pickups(dt) {
    pickT -= dt; if (pickT > 0) return; pickT = 0.2;
    var a = st(), s = S(); if (!a || (s.floor | 0) !== 0) return;
    var lists = [a.salv, a.crates];
    for (var L = 0; L < 2; L++) {
      var list = lists[L];
      for (var i = list.length - 1; i >= 0; i--) {
        var q = list[i];
        if (Math.hypot(q.x - s.px, q.y - s.py) > 1.3) continue;
        list.splice(i, 1);
        grant(q.parts, q.coins, L === 0 ? '🧰 ' + (q.name ? q.name + ' 잔해' : '잔해 더미') : '📦 부품 상자');
        if (q.note) addNote(q.note);
        emit('act3:pick', { x: q.x, y: q.y, kind: L ? 'crate' : 'salv' });
        saveSoon();
      }
    }
  }

  // ---------------------------------------------------------------- 밤 무리: 둥지가 줄면 덜 옴 · 둥지 다 무너진 방향은 마을 길에서 안 옴
  function nestFrac() { var a = st(); if (!a || !a.nests.length) return 1; return remaining() / a.nests.length; }
  (function wrapData() {
    var D = DD.Data; if (!D || !D.spawn) return;
    var baseTotal = D.spawn.total, baseMix = D.spawn.mix, baseDays = D.days;
    D.spawn.total = function (day) {
      var n = baseTotal.call(D.spawn, day), a = st();
      if (!a || day < a.start) return n;
      return Math.max(10, Math.round(n * (a.ended ? 0.55 : 0.4 + 0.75 * nestFrac())));
    };
    D.spawn.mix = function (day) {
      var m = baseMix(day), a = st();
      if (!a || day < a.start) return m;
      m = Object.assign({}, m); m.z_courier = 0.06;
      return m;
    };
    D.days = function (day) {
      var r = baseDays(day), a = st();
      if (!a || day < a.start || a.ended) return r;
      var k = day - a.start;
      if (QUEEN_K.indexOf(k) >= 0 && remaining() > 0) r = Object.assign({}, r, { boss: 'z_queen' });
      else if (r.boss === 'z_boss_choi' || r.boss === 'z_heli') r = Object.assign({}, r, { boss: k % 2 ? r.boss : null });
      return r;
    };
  })();
  var spawnWrapped = false;
  function wrapSpawn() {
    var w = W(); if (spawnWrapped || !w || !w.spawnList) return;
    spawnWrapped = true;
    var base = w.spawnList;
    w.spawnList = function (orig) {
      var out = base.call(w, orig), a = st();
      if (!a || !a.nests.length) return out;
      var alive = {}, ns = nests();
      for (var i = 0; i < ns.length; i++) if (!ns[i].dead && ns[i].district) { var d = w.district(ns[i].district); if (d && d.side) alive[d.side] = 1; }
      var f = out.filter(function (p) { return !(p && p.length >= 3 && typeof p[2] === 'string' && !alive[p[2]]); });
      return f.length ? f : out;
    };
  }

  // ---------------------------------------------------------------- 하루 흐름
  function onChapterEnd(p) { if (p && p.act === 2 && !st()) { start(S().day, p.carry); onDayStart(); } }
  var radioDone = -1;
  function onDayStart() {
    var s = S(), A2 = DD.Act2 && DD.Act2.state ? DD.Act2.state() : null;
    // 옛 저장(2부를 이미 끝냄): 엔딩 화면이 떠 있지 않으면 이 아침에 3부를 켬(엔딩 화면이면 chapter:end 가 켬)
    if (!st() && A2 && A2.ended) { later(1.5, function () { if (!st() && S().state !== 'ending') { start(S().day, DD.Act2.carry ? DD.Act2.carry() : null); onDayStart(); } }); return; }
    var a = st(); if (!a) return;
    wrapSpawn();
    pickNests();
    dailyCrates();
    if (a.radio !== s.day) {
      a.radio = s.day;
      var k = kDay(), lines = RADIO[k] || null;
      if (typeof lines === 'function') lines = lines(a);
      if (!lines && a.ended) lines = ['📻 ' + (a.drip < DRIP.length ? DRIP[a.drip] : DRIP[DRIP.length - 1])], a.drip++;
      else if (!lines) lines = ['📻 남은 둥지 ' + remaining() + '곳' + (a.factory ? '' : ' · 강 건너 공장 굴뚝은 아직 연기를 뿜어요') + '. 오늘도 부품을 모아 봐요!'];
      var extra = [];
      if (a.crates.length) extra.push('📦 마을 길가에 부품 상자 ' + a.crates.length + '개(미니맵 주황 점)');
      if (a.salv.length) extra.push('🧰 안 주운 잔해 더미 ' + a.salv.length + '곳');
      later(2.2, function () { if (DD.Act2UI && DD.Act2UI.showRadio) DD.Act2UI.showRadio(lines, extra, goal(), '📻 새벽 방송 · ' + s.day + '일차 아침 (3부 ' + (k + 1) + '일째)'); });
    }
    bump();
  }
  function onKilled(p) {
    var a = st(); if (!a || !p) return;
    if (p.type === 'z_courier') { var pk = ['frame', 'fuel', 'war', 'war', 'chip'][rnd(5)]; var o = {}; o[pk] = 1; grant(o, 0, '🎒 운반 좀비 가방'); }
    else if (p.type === 'z_queen') { a.queen++; grant({ rv: 1, core: 1, chip: 2 }, 0, '👑 둥지 여왕을 쓰러뜨렸어요!'); }
    else if (Math.random() < 0.015 && S().phase === 'night') { var k2 = ['frame', 'fuel', 'war'][rnd(3)], o2 = {}; o2[k2] = 1; grant(o2, 0, '🔧 부품 하나'); }
  }
  function onRoofGrab() { var a = st(); if (a && Math.random() < 0.6) { var o = {}; o[Math.random() < 0.5 ? 'chip' : 'war'] = 1; grant(o, 0, '🪂 보급 상자 속 부품'); } }
  function checkEnd() {
    var a = st(); if (!a || a.ended) return;
    if (remaining() === 0 && a.factory) {
      a.ended = true; bump(); saveSoon();
      later(3, function () { if (DD.Act3UI && DD.Act3UI.showEnding) DD.Act3UI.showEnding(); });
    }
  }
  var timers = [];
  function later(sec, fn) { timers.push({ t: sec, fn: fn }); }
  function update(dt) {
    for (var i = timers.length - 1; i >= 0; i--) { timers[i].t -= dt; if (timers[i].t <= 0) { var f = timers[i].fn; timers.splice(i, 1); try { f(); } catch (e) { if (window.console) console.warn('[act3]', e); } } }
    var a = st(); if (!a) return;
    if (!spawnWrapped) wrapSpawn();
    if (a.cd > 0) a.cd = Math.max(0, a.cd - dt);
    stepFlying(dt);
    pickups(dt);
    if (builtKey !== mapKey() && DD.Map && DD.Map.hasBasement && DD.Map.hasBasement()) { builtKey = mapKey(); if (a.lab >= 1 && !(DD.Map.hasB2 && DD.Map.hasB2())) reloadMap(); }
    if ((S().floor | 0) === -2 && !a.seen.B2) { a.seen.B2 = 1; bump(); toast('🚀 지하 2층 미사일 연구소 — 할아버지가 훔쳐 온 「새벽별」 설계도가 벽에 붙어 있어요', 3400); }
    if ((S().floor | 0) === 3 && a.rail && !a.seen.R) { a.seen.R = 1; toast('🚀 발사대 앞에서 E — 마을 지도에서 건물을 눌러 쏴요', 3000); }
  }

  // ---------------------------------------------------------------- E 상호작용(player.js 훅)
  function interactTarget(px, py) {
    var a = st(), s = S(); if (!a) return null;
    var fl = s.floor | 0;
    if (fl === -2 && a.lab >= 2) {
      var all = BENCH.asm.concat(a.lab >= 3 ? BENCH.res.concat(BENCH.war) : []).concat(a.lab >= 4 ? BENCH.icbm : []);
      for (var i = 0; i < all.length; i++) { var d = Math.hypot(all[i][0] + 0.5 - px, all[i][1] + 0.5 - py); if (d < 1.6) return { kind: 'act3', what: 'bench', d: d - 0.2 }; }
    }
    if (fl === 3 && a.rail) { var sp = launcherSpot(); if (sp) { var d2 = Math.hypot(sp.x + 0.5 - px, sp.y + 0.5 - py); if (d2 < 1.8) return { kind: 'act3', what: 'launch', d: d2 - 0.3 }; } }
    return null;
  }
  function interact(t) {
    if (!t || !DD.Act3UI) return;
    if (t.what === 'bench') DD.Act3UI.open('build'); else DD.Act3UI.openTarget();
  }

  // ---------------------------------------------------------------- HUD·목표
  function dayLabel(day) { var a = st(); if (!a || a.ended || day < a.start) return null; return '3부 ' + day + '일차'; }
  function goal() {
    var a = st(); if (!a) return '';
    if (a.ended) return '🌅 3부 완료 — 무한 모드';
    if (a.lab < 1) return '⛏ 🚀 미사일 기지 › 「지하 2층 굴착」';
    if (!a.seen.B2) return '⬇ 지하 연구실 북서쪽 화물 승강기로 지하 2층에';
    if (a.lab < 2) return '🛠 「미사일 조립대」 공사';
    if (!roofOpen()) return '🏙️ 집 관리 › 옥상 뚜껑 공사 → 발사대 자리';
    if (!a.rail) return '🛤 옥상 「단발 레일 발사대」';
    var tot = 0; for (var k in a.mis) tot += a.mis[k];
    var left = remaining();
    if (!a.stats.fired && !tot) return '🛠 조립대에서 소형 로켓 조립 (부품: 잔해·상자·운반 좀비)';
    if (left > 0) return '🏚 둥지 ' + left + '/' + a.nests.length + ' 남음 · 옥상 발사대에서 E' + (a.rail < 2 && a.lab >= 3 ? ' · 4셀 발사대' : '');
    if (a.lab < 4) return '🛰 「ICBM 격납고」 공사';
    if (a.rail < 3) return '🗼 옥상 「ICBM 기립 발사대」';
    if (!a.mis.icbm) return '☄ ICBM 조립 (🛰재진입체 · ☀초열압 코어)';
    return '☄ 강 건너 한빛제약 공장에 「새벽별」 발사!';
  }
  function hud() {
    var a = st(); if (!a) return '';
    var tot = 0; for (var k in a.mis) tot += a.mis[k];
    return '🚀' + tot + ' · 🏚' + remaining() + ' · ' + goal();
  }
  function minimapColor(c) { return c === 'i' ? '#3e4652' : c === 'K' ? '#c8a040' : c === 'Y' ? '#ffffff' : null; }

  function init() {
    var B = DD.Bus; if (!B) return;
    B.on('chapter:end', onChapterEnd);
    B.on('day:start', onDayStart);
    B.on('zombie:killed', onKilled);
    B.on('world:ruin', onRuin);
    B.on('roof:grab', onRoofGrab);
    B.on('game:reset', function () { flying.length = 0; bomblets.length = 0; timers.length = 0; });
    B.on('map:loaded', function () { builtKey = mapKey(); });
  }
  init();

  DD.Act3 = {
    TITLE: TITLE, PARTS: PARTS, PK: PK, MIS: MIS, LAB: LAB, RAIL: RAIL, NOTES: NOTES, FACTORY: FACTORY, LIFT: LIFT, BENCH: BENCH,
    active: active, state: st, sanitize: sanitize, start: start, act: act, price: price, canBuild: canBuild, missing: missing,
    nests: nests, remaining: remaining, isNest: isNest, fire: fire, fireCheck: fireCheck, flying: function () { return flying; }, bomblets: function () { return bomblets; },
    pathAt: pathAt, skipIcbm: skipIcbm, launcherSpot: launcherSpot, roofOpen: roofOpen, b2For: b2For, reserved: reserved,
    interactTarget: interactTarget, interact: interact, update: update, dayLabel: dayLabel, goal: goal, hud: hud, minimapColor: minimapColor,
    kDay: kDay, ver: function () { return ver; }, uiKey: function () { var a = st(); return ver + ':' + (a ? a.cd > 0 ? Math.ceil(a.cd) : 0 : ''); },
    grant: grant, showNote: showNote, bname: bname,
    _fresh: fresh
  };
})();
