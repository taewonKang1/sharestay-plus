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
  var FINAL_K = 9;               // 2부 시작일 + 9 = 마지막 밤(보통 25일차, 백신 + 방송탑이면 엔딩)
  var HELI_K = 7;                // 2부 시작일 + 7 = 회수반 헬기(보통 23일차)
  // 샘플 드롭(밸런스: ACT2/design.md §6 — 보통 플레이어 기준 백신 ≈ 23일차, 연구 전부 ≈ 25~28일차)
  var DROP = { night: 0.05, day: 0.1, act2: 0.15, choi: 6, heli: 8, boss: 3, spin: 0.5 };
  var VAM = { rounds: 40, s: 1, c: 200, cap: 2000 };   // 백신탄 한 묶음

  // ---------------------------------------------------------------- 자료
  var LAB = [
    { id: 'L1', name: '지하 계단 공사', price: 1500, icon: '⛏', desc: '1층 남서쪽 구석 바닥을 뚫고 지하로 내려가는 계단을 놓아요. 할아버지가 봉인한 옛 연구실이 나와요 · 샘플 모으기 시작' },
    { id: 'L2', name: '연구 장비 복구', price: 3000, icon: '🔬', desc: '먼지 쌓인 장비를 고쳐 연구를 시작해요 · 지하 설치대(실내 터렛)·지하 방폭문을 갖출 수 있어요' },
    { id: 'L3', name: '격리 실험실', price: 5000, icon: '🧫', desc: '유리 격리실과 2단계 연구 · 연구대가 하나 더(하루 두 연구) · 표본을 가둬 아침마다 샘플 +2(대신 가끔 탈출해요)' }
  ];
  var TUNNELS = {
    n: { name: '북쪽 하수 통로', price: 1000, lab: 1, area: 'A', cells: [[15, 10], [16, 10]], desc: '무너진 하수 통로를 치우면 구불구불한 하수도 끝에 옆집 박 할머니네 지하실이 있어요(펌프실·불 꺼진 구간)' },
    e: { name: '동쪽 배관 터널', price: 2000, lab: 2, area: 'B', cells: [[22, 15], [22, 16]], desc: '긴 배관 터널 너머 한빛마트 지하 창고 — 냉동 창고 곁방도 있어요. 생존자들이 물건을 두고 갔대요' },
    s: { name: '남쪽 비상 통로', price: 3500, lab: 3, area: 'C', key: 'card', cells: [[15, 21], [16, 21]], desc: '한빛제약 지하 연구동으로 가는 비상 통로. 잠긴 문을 열려면 출입카드가 필요해요' },
    w: { name: '서쪽 지하철 통로', price: 2500, lab: 3, area: 'D', key: 'badge', cells: [[9, 15], [9, 16]], desc: '옛 한빛역 연결 통로 끝은 새벽 방송국 지하. 한빛그룹 건물이라 최 부장의 사원증으로 문이 열려요' }
  };
  // rect = 구역 방(재질·이름), reg = 통로까지 포함한 그 방향 전체(처음 들어서면 이름 띄우고 잠든 좀비를 깨움), spawns = 밤 침입 지점(통로 맨 끝)
  var AREAS = {
    L: { name: '지하 연구소', rect: [10, 11, 21, 20] },
    A: { name: '옆집 지하실', full: '옆집 박 할머니네 지하실', path: '북쪽 하수 통로', rect: [10, 1, 16, 5], reg: [10, 0, 31, 9], tun: 'n', spawns: [[10, 2], [16, 4]],
      sleepers: [['z_slow', 18.5, 7.5], ['z_runner', 27.5, 1.5], ['z_slow', 13.5, 3.5]] },
    B: { name: '마트 지하 창고', full: '한빛마트 지하 창고', path: '동쪽 배관 터널', rect: [24, 10, 30, 13], reg: [22, 10, 31, 31], tun: 'e', spawns: [[30, 11], [24, 13]],
      sleepers: [['z_slow', 24.5, 22.5], ['z_runner', 29.5, 16.5], ['z_hazmat', 27.5, 12.5]] },
    C: { name: '한빛 연구동', full: '한빛제약 지하 연구동 B3', path: '남쪽 비상 통로', rect: [11, 27, 19, 30], reg: [0, 21, 21, 31], tun: 's', spawns: [[11, 30], [19, 28]],
      sleepers: [['z_hazmat', 8.5, 23.5], ['z_lab', 3.5, 29.5], ['z_hazmat', 15.5, 29.5], ['z_slow', 19.5, 24.5]] },
    // 방송탑 원정: 송신기 부품 3개를 모아 송신 제어반에 꽂으면 방송탑이 살아난다(2부 엔딩 조건)
    D: { name: '방송국 지하', full: '새벽 방송국 지하 송출실', path: '서쪽 지하철 통로', rect: [1, 1, 4, 8], reg: [0, 0, 9, 20], tun: 'w', spawns: [[1, 8], [3, 1]],
      sleepers: [['z_hazmat', 6.5, 6.5], ['z_lab', 1.5, 12.5], ['z_hazmat', 3.5, 19.5], ['z_slow', 2.5, 4.5]] }
  };
  // 방송탑 원정 자리(한 표): 지금은 지하 서쪽 통로 끝 '방송국 지하'(fl -1). 지상 마을(world 브랜치)에 방송탑 자리가 생기면
  // DD.Act2.setTowerSite({ fl: 0, console: {x,y}, parts: {ant1:[x,y],…}, spawns: [[x,y]…], sleepers: [...], open: fn(a) }) 로 옮긴다.
  var TOWER_SITE = {
    fl: -1, area: 'D', name: '새벽 방송국 지하 송출실',
    console: { x: 2, y: 1, r: 1.35 },                         // 송신 제어반(막힌 칸, 다가가면 작동)
    parts: { ant1: [5, 19], ant2: [7, 3], ant3: [4, 8] },    // 송신기 부품 3개: 매표소 곁방 · 불 꺼진 승강장 끝 · 송출실
    spawns: [[1, 8], [3, 1]],                                // 두 번째 부품을 주우면 회수반 순찰대가 나오는 곳
    open: function (a) { return !!a.tun.w; }                  // 갈 수 있는가
  };
  var PARTS = ['ant1', 'ant2', 'ant3'];
  // 방송탑 위치를 가리지 않는 말: 지하(옛 지하철 통로) · 지상(마을 광장 탑)
  function towerWhere() { return TOWER_SITE.fl < 0 ? '서쪽 옛 지하철 통로 끝, ' + TOWER_SITE.name + '로' : '마을의 「' + TOWER_SITE.name + '」으로'; }
  function setTowerSite(o) {
    if (!o || typeof o !== 'object') return TOWER_SITE;
    ['fl', 'area', 'name', 'console', 'spawns', 'open'].forEach(function (k) { if (o[k] != null) TOWER_SITE[k] = o[k]; });
    if (o.parts) for (var k in o.parts) if (TOWER_SITE.parts[k]) TOWER_SITE.parts[k] = o.parts[k].slice(0);
    if (o.sleepers && AREAS[TOWER_SITE.area]) AREAS[TOWER_SITE.area].sleepers = o.sleepers;
    if (o.rect && AREAS[TOWER_SITE.area]) AREAS[TOWER_SITE.area].rect = o.rect.slice(0);
    if (o.reg && AREAS[TOWER_SITE.area]) AREAS[TOWER_SITE.area].reg = o.reg.slice(0);
    if (o.notes) for (var nk in o.notes) if (NOTES[nk] && NOTES[nk].area === TOWER_SITE.area) NOTES[nk].at = o.notes[nk].slice(0);
    syncParts();
    bump();
    return TOWER_SITE;
  }
  function syncParts() { for (var k in TOWER_SITE.parts) if (CRATES[k]) { CRATES[k].x = TOWER_SITE.parts[k][0]; CRATES[k].y = TOWER_SITE.parts[k][1]; CRATES[k].fl = TOWER_SITE.fl; } }
  // 상자(한 번만): 다가가면 자동으로 주움
  var CRATES = {
    cA: { area: 'A', x: 14, y: 2, coins: 600, samples: 3, ammo: { a_rifle: 60 } },
    cA2: { area: 'A', x: 24, y: 4, coins: 400, samples: 1 },                 // 펌프실 곁방
    cB1: { area: 'B', x: 30, y: 10, coins: 700, samples: 2, ammo: { a_rocket: 4 } },
    cB2: { area: 'B', x: 24, y: 10, coins: 500, item: 'card' },
    cB3: { area: 'B', x: 27, y: 30, coins: 500, samples: 2, item: 'truckKey' },   // 냉동 창고 곁방 · 3부로 넘어가는 트럭 열쇠
    cC1: { area: 'C', x: 19, y: 27, coins: 1200, samples: 4 },
    cC2: { area: 'C', x: 19, y: 30, coins: 1300, samples: 4 },
    cC3: { area: 'C', x: 21, y: 25, coins: 400, samples: 2 },                // B3 계단실 곁방
    cD1: { area: 'D', x: 1, y: 20, coins: 900, samples: 3 },                 // 매표소 곁방
    cD2: { area: 'D', x: 4, y: 4, coins: 600, vam: 40 },
    ant1: { area: 'D', x: 5, y: 19, item: 'ant1', part: 1 },
    ant2: { area: 'D', x: 7, y: 3, item: 'ant2', part: 1 },
    ant3: { area: 'D', x: 4, y: 8, item: 'ant3', part: 1 }
  };
 var ITEMS = { card: '🪪 한빛 출입카드', badge: '👔 최 부장의 사원증', pass: '🎫 한빛그룹 출입증(복제)', formula: '🧾 시음회 원액 기록', truckKey: '🔑 냉동 트럭 열쇠', ant1: '📡 안테나 증폭기', ant2: '📡 송신 진공관', ant3: '📡 접시 모터' };
  // 쪽지: 짧게(2~4줄). at = 떨어진 자리(지하), 없으면 사건으로 얻음
  var NOTES = {
    n1: { title: '할아버지의 메모', at: [20, 12], lab: 1, lines: ['이 문을 연 게 너라면, 미안하다.', '한빛제약 「프로젝트 불면」 — 잠을 없애는 약. 마신 사람은 다시는 잠들지 못한다.', '좀비들은 금고 속 내 연구 기록 냄새를 따라온다. 해독제는… 거의 다 됐었다.', '— 도현우'] },
    n2: { title: '박 할머니의 일기', at: [16, 5], area: 'A', lines: ['밤마다 땅속에서 발소리가 난다. 옆집 도 박사가 막아 둔 그 통로 쪽이다.', '한빛마트 사람들은 동쪽 터널로 짐을 옮겼다고 했다.', '나는 손녀네로 간다. 통조림은 두고 간다.'] },
    n3: { title: '마트 점장의 메모', at: [25, 13], area: 'B', lines: ['생존자 모임은 방송국으로 간다. DJ 새벽이 우리를 부른다.', '창고 구석에 한빛제약 출입카드를 두고 간다 — 회수반한테서 주운 거다.', '노란 방호복이 보이면 불부터 꺼라.'] },
    n4: { title: '프로젝트 불면 보고서', at: [12, 27], area: 'C', lines: ['[대외비] 시제품 「NO-SLEEP 24」 첫 시음회: 직원 40명.', '부작용: 영구적인 불면, 야간 배회, 강한 귀소 본능. 0번 피험자: 최○○ 부장.', '조치: 회수반 투입, 시제품 회수, 연구원 도현우 해고.'] },
    n5: { title: '도 박사의 마지막 녹음', at: [16, 30], area: 'C', lines: ['…해독제는 「잠」을 되돌린다. 원료는 0번 피험자의 샘플.', '최 부장의 사원증 칩에 시음회 원액 기록이 있다. 그걸로 백신을 완성할 수 있어.', '방송탑에서 안개로 뿌리면 마을 전체가 한 번에 잠들 거야.'] },
    n6: { title: '회수반 무전 기록', lines: ['— 본부, 제3연구실 봉인 확인. 도 박사 집 지하입니다.', '— 샘플을 회수해라. 목격자는… 재워라.', '— 본부? 본부, 응답 바람. 다들 눈이… 안 감겨요.'] },
    n7: { title: '최 부장의 사원증', lines: ['한빛제약 영업본부 부장 최○○ · 사번 0000.', '뒷면 메모: 「오늘도 야근. 잠은 죽어서 자자 ^^」', '칩에 시음회 원액 기록이 들어 있다 — 백신 연구에 쓸 수 있다.', '한빛그룹 출입 등급: 부장. 그룹 건물 문은 거의 다 열린다.'] },
    // 세계관 더하기(짧게): 한빛제약·프로젝트 불면·생존자·마을
    n8: { title: 'DJ 새벽의 쪽지', at: [3, 6], area: 'D', lines: ['송신기가 또 나갔다. 부품 세 개를 지하에 숨겨 뒀다 — 회수반이 뜯어 가지 못하게.', '안테나 증폭기는 남쪽 끝, 진공관은 동쪽 벽, 접시 모터는 서쪽 선반.', '모으면 맨 북쪽 제어반에 꽂아 줘. 나는 탑 꼭대기에서 기다릴게.'] },
    n9: { title: '새벽 방송국 일지', at: [1, 3], area: 'D', lines: ['1일째: 한빛그룹이 "방송 중단"을 지시. 무시하고 켰다.', '5일째: 청취자 엽서 대신 무전이 온다. 다들 아직 살아 있다.', '9일째: 마을 사람들이 잠들 수 있게, 매일 새벽 자장가를 튼다.'] },
    n10: { title: '한빛동 반상회 회보', at: [13, 4], area: 'A', lines: ['이달의 소식: 한빛제약 신제품 「NO-SLEEP 24」 무료 시음회! (마을 회관, 선착순)', '도현우 박사님 댁 공사 소음 양해 부탁드립니다. — 반장 박순자', '분리수거는 목요일. 밤에 돌아다니는 분들, 제발 좀 주무세요.'] },
    n11: { title: '마트 생존자 명단', at: [27, 10], area: 'B', lines: ['점장 · 계산대 민지 · 배달 기사 형 · 꼬마 둘 · 강아지 콩이 — 모두 무사.', '방송국 옥상으로 옮김. 통조림 41개, 건전지 많음.', '도 박사 손주에게: 네 집 불빛이 매일 밤 보여. 덕분에 버틴다.'] },
    n12: { title: '한빛제약 회사 소개', at: [15, 27], area: 'C', lines: ['한빛그룹 계열사 · "잠보다 빠른 내일" · 직원 1,200명.', '대표 제품: 피로싹 드링크, 눈번쩍 캔디, 그리고 비밀 사업 「프로젝트 불면」.', '목표: 사람이 잠을 안 자면 하루가 24시간 다 일하는 시간이 된다(?!)'] },
    n13: { title: '오래된 사진 뒷면', at: [21, 14], lab: 2, lines: ['한빛제약 제3연구실 개소 기념. 앞줄 가운데 도현우, 그 옆 최 대리.', '— 최는 그때만 해도 6시 칼퇴하던 사람이었다.', '불면을 막지 못한 건 내 잘못이다. 손주야, 이 연구실을 부탁한다.'] },
    n16: { title: '배관공의 낙서', at: [27, 21], area: 'B', lines: ['여기서부터 무너짐. 더 파지 말 것!', '밤마다 저 안쪽에서 "회의 시작합니다" 소리가 들린다. 아무도 없는데.', '— 한빛시설관리 김 반장. 퇴근합니다.'] },
    n17: { title: '물류 트럭 배차표', at: [25, 30], area: 'B', lines: ['한빛마트 → 한빛시 본사 공장 · 냉동 트럭 3호.', '실을 것: 「NO-SLEEP 24」 2차분 40만 캔(!) · 강 건너 다리 검문소 경유.', '기사 메모: 열쇠는 냉동 창고 상자에. 이 트럭 엔진은 절대 안 꺼져요.'] },
    n14: { title: '헬기 블랙박스', lines: ['— 잠자리 1호, 도 박사 집 상공. 지하에서 신호 확인.', '— 회장님 지시: 연구 기록 회수, 방송탑 파괴.', '— 기장? 기장! …조종사가 안 자요. 사흘째 안 자요. 아, 나도 눈이…'] },
    n15: { title: '새벽의 마지막 원고', lines: ['마을이 잠들었다. 오늘 아침엔 새소리가 들린다.', '그래도 잠 못 드는 몇몇이 아직 밤을 걷는다. 그들도 언젠가 잠들 거다.', '그때까지 이 방송은 꺼지지 않는다. — DJ 새벽'] }
  };
  // 연구: 낮에 시작 → 다음 아침 완료. t = 필요한 공사 단계
  var RESEARCH = [
    { id: 'serum', t: 2, name: '각성 혈청', s: 4, c: 400, icon: '💪', desc: '최대 체력 +30' },
    { id: 'weak', t: 2, name: '약점 분석', s: 6, c: 700, icon: '🎯', desc: '모든 좀비에게 주는 피해 +15%' },
    { id: 'spin', t: 2, name: '원심분리기', s: 5, c: 500, icon: '🌀', desc: '샘플이 떨어질 때 절반은 +1개 더(보스는 +50%)' },
    { id: 'lure', t: 2, name: '초음파 유인기', s: 8, c: 800, icon: '📡', desc: '통로로 오는 좀비 절반' },
    { id: 'tur', t: 3, name: '신경 교란 회로', s: 10, c: 1100, icon: '⚡', desc: '터렛 피해 +20%' },
    { id: 'scent', t: 3, name: '냄새 차단제', s: 12, c: 1200, icon: '🧴', desc: '금고가 받는 피해 -25%' },
    { id: 'auto', t: 3, name: '실험체 해부', s: 10, c: 1000, icon: '🔍', desc: '2부 좀비(실험체·회수반·보스)에게 피해 +35%' },
    { id: 'vax', t: 3, name: '프로토 백신', s: 20, c: 2000, need: 'badge', icon: '💉', desc: '최 부장의 사원증이 필요 · 방송탑까지 살리고 마지막 밤을 버티면 2부 엔딩 · 백신탄을 만들 수 있어요' }
  ];
  // 아침 라디오(2부 며칠째 k). 두세 줄
  var RADIO = [
    ['📻 새벽 방송입니다. 15일 밤을 버틴 집이 있다고요? 대단해요.', '그런데 요즘 밤마다 땅 밑에서 쿵쿵 소리가 난다는 제보가 이어져요. 집 지하를 한번 살펴보세요.'],
    ['📻 노란 방호복의 「한빛 회수반」을 보면 문을 열어 주지 마세요.', '그 사람들도 이제… 잠을 못 자요. 오늘 밤부터 섞여 올 거예요.'],
    ['📻 마트 생존자 모임에서 소식이 왔어요. 동쪽 배관 터널 너머 마트 창고에 물건이 남아 있대요.', '병원 격리동에서 도망친 「실험체」도 보였대요. 환자복을 입었으니 금방 알아볼 거예요.'],
    ['📻 한빛 본사의 최 부장… 첫 시음회에서 제일 많이 마신 사람이에요.', '그가 이쪽으로 오고 있대요. 내일 밤이 고비예요. 지하 방폭문을 꼭 달아 두세요.'],
    ['📻 긴급! 0번 환자 최 부장이 마을에 나타났어요. 오늘 밤 큰 게 옵니다.', '"야근이다!" 소리가 들리면 주변 좀비가 빨라져요. 부장부터 쓰러뜨리세요!'],
    function (a) {
      return a.items.badge ? ['📻 최 부장을 쓰러뜨렸다고요?! 그 사원증 칩에 시음회 원액 기록이 있대요 — 백신 연구에 쓰세요.', '그리고… 사원증이면 한빛그룹 건물 문이 다 열려요. 저희 방송국도요.', a.tower ? '송신기를 살려 줘서 고마워요 — 아침마다 밤 예보를 보내 드릴게요.' : '송신기가 망가졌어요. ' + towerWhere() + ' 와 줄래요?']
        : ['📻 최 부장이 아직 살아 있대요. 그가 떨어뜨릴 사원증이 있어야 백신을 만들어요.', '부장은 다시 올 거예요. 그때까지 연구소를 키워 두세요.'];
    },
    function (a) {
      return a.tower ? ['📻 송신기가 살아나니 마을 끝까지 들린대요! 고마워요.', '도현우 박사… 그분이 해독제를 거의 완성했었대요. 남쪽 연구동에 기록이 남아 있을지도.']
        : ['📻 송신기 부품 세 개가 ' + TOWER_SITE.name + ' 주변에 흩어져 있어요. 회수반이 지키니 조심!', '부품을 모아 맨 북쪽 송신 제어반에 꽂아 주세요. 백신 안개는 방송탑으로만 뿌릴 수 있어요.'];
    },
    ['📻 큰일! 회수반 헬기 「잠자리 1호」가 떴어요. 오늘 밤엔 하늘을 보세요.', '위층 창가나 발코니에서 쏘면 잘 맞아요. 줄 타고 내려오는 회수반도 있어요.'],
    ['📻 헬기까지 버텼다니! 회수반 본대가 몰려온대요. 조금만 더 버텨 주세요.', '백신과 방송탑만 준비되면 내일 밤이 마지막이에요.'],
    ['📻 오늘 밤이 마지막이에요. 새벽이 오면 방송탑에서 백신 안개를 뿌릴게요.', '최 부장이 다시 일어났대요. 모두 집 안으로!']
  ];
  // 2부 엔딩 뒤(무한 모드): 아침마다 한 줄씩 — 마을과 사람들의 뒷이야기
  var DRIP = [
    '마을 회관 시계가 다시 가요. 누가 밤새 태엽을 감았대요. 잠 못 드는 분이 아직 있나 봐요.',
    '마트 생존자 모임 소식: 꼬마 둘이 강아지 콩이랑 낮잠을 잤대요. 열하루 만의 낮잠이래요.',
    '한빛제약 본사 불이 아직 켜져 있어요. 회장실만요. 저 사람은 언제 자는 걸까요?',
    '박 할머니가 손녀네서 무사하대요. 두고 간 통조림, 맛있게 드셨냐고 물어보시네요.',
    '「NO-SLEEP 24」를 안 마신 사람은 다 멀쩡해요. 역시 수상한 공짜 음료는 마시면 안 돼요.',
    '오늘의 사연: "밤마다 우리 집 앞을 걷는 아저씨, 넥타이가 최 부장님이랑 똑같아요." …무섭네요.',
    '방송탑 꼭대기에서 보니 집집마다 불이 꺼져 있어요. 다들 자요. 정말 오랜만이에요.',
    '회수반 사람들 몇 명이 깨어났대요. 방호복을 벗고 제일 먼저 한 말: "퇴근해도 돼요?"',
    '도현우 박사님 이야기를 들었어요. 회사에서 쫓겨난 뒤에도 매일 밤 연구했대요. 손주 생각하면서요.',
    '오늘 밤도 깨어 있는 무리가 와요. 전보다는 적지만, 백신이 안 닿은 골목에서 나온대요.',
    '마트 점장님이 그러는데, 한빛그룹이 "방송 중단"을 또 지시했대요. 물론 안 들었죠.',
    '잠든 사람들이 깨어나면 다들 똑같은 꿈을 꿨대요. 끝없이 이어지는 회의 꿈이요.',
    '꼬마 청취자 질문: "좀비도 꿈을 꿔요?" …아마 야근 꿈을 꾸지 않을까요?',
    '프로젝트 불면 피험자 40명 가운데 37명이 잠들었어요. 남은 셋 가운데 한 명은… 최 부장이에요.',
    '방송국 옥상 텃밭에 상추가 났어요. 생존자 모임이 첫 수확을 집집마다 나눠 준대요.',
    '오늘 새벽 자장가 신청곡: 「섬집 아기」. 좀비 여러분도 같이 들어요.',
    '한빛역 지하철이 다시 다닐 거래요. 언젠가는요. 그때까지 통로는 우리 거예요.',
    '회장실 불이 꺼졌어요! …아니, 정전이었대요. 아쉽다.',
    '도 박사님 연구 노트 마지막 장: "잠은 낭비가 아니다. 내일을 만드는 시간이다." 멋진 말이죠.',
    '오늘도 무사히 아침을 맞은 집, 그 집 덕분에 마을이 버텨요. 고마워요.',
    '방송탑 꼭대기에서 강 건너를 보면, 한빛시 본사 공장 굴뚝에서 노란 연기가 나요. 밤에도요.',
    '다리 검문소에 회수반 트럭이 줄지어 서 있대요. 실은 건… 「NO-SLEEP 24」 2차분이래요.',
    '백신은 우리 마을만 재웠어요. 강 건너 한빛시는 아직 아무도 못 자요.',
    '마트 창고 냉동 트럭, 열쇠만 있으면 아직 굴러간대요. 백신을 싣고 다리를 건널 수 있을까요?',
    '회장의 목소리가 한빛시 방송에서 나와요: "잠은 사치입니다." …우리 방송이 이길 거예요.'
  ];
  var DRIP_LOOP = [
    '새벽 방송입니다. 마을은 잠들었지만 깨어 있는 무리가 아직 남았어요. 오늘도 무사히!',
    '청취자 여러분, 물 많이 드시고 밤엔 꼭 주무세요. 좀비 말고요, 여러분이요.',
    '오늘의 날씨: 낮엔 맑고, 밤엔 좀비 조금. 우산 대신 탄창 챙기세요.',
    '방송탑은 오늘도 켜져 있어요. 자장가도 계속 나갑니다.'
  ];
  var ACT2_TYPES = { z_lab: 1, z_hazmat: 1, z_boss_choi: 1, z_heli: 1 };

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
    // 회수반 헬기: 집 둘레를 날며 진정제 다트·수면가스 통을 쏘고 회수반을 줄로 내린다(js/act2.js flyStep, 그림 js/r3d/act2_3d.js)
    Z.z_heli = { name: '회수반 헬기 「잠자리 1호」', hp: 2400, speed: 1.1, dmgHouse: 0, dmgHeart: 0, dmgPlayer: 0, reward: 1600, isBoss: true, size: 2.2,
      atkRate: 1, aggro: 0, fly: { alt: 1.95, low: 1.5, gap: 4.6, dart: 2.4, bomb: 11, drop: 16, dmgDart: 8, dmgBomb: 70, troops: 12 },
      desc: '노란 회수반 헬기. 하늘을 돌며 다트를 쏘고 회수반을 내려요 — 위층 창가·발코니에서 노리세요', icon: 'boss_z_boss_demon_0' };
  })();

  // ---------------------------------------------------------------- 상태
  function st() { return S().act2 || null; }
  function active() { return !!st(); }
  function fresh(day) {
    return { v: 1, start: day, lab: 0, tun: {}, samples: 0, res: { cur: null, done: {} }, got: {}, notes: [], items: {}, captive: false,
      seen: {}, boss: 0, ended: false, radio: -1, nightSamples: 0, newNotes: 0, tower: 0, vam: 0, vOn: true, drip: 0, heli: 0, bm: [] };
  }
  function sanitize(o) {
    if (!o || typeof o !== 'object') return null;
    var a = fresh(typeof o.start === 'number' ? Math.max(START_DAY, o.start | 0) : START_DAY);
    a.lab = Math.max(0, Math.min(3, o.lab | 0));
    if (o.tun && typeof o.tun === 'object') for (var k in TUNNELS) if (o.tun[k]) a.tun[k] = 1;
    a.samples = Math.max(0, Math.min(9999, +o.samples || 0)) | 0;
    if (o.res && typeof o.res === 'object') {
      if (typeof o.res.cur === 'string' && resById(o.res.cur)) a.res.cur = o.res.cur;
      if (typeof o.res.cur2 === 'string' && resById(o.res.cur2) && o.res.cur2 !== a.res.cur) a.res.cur2 = o.res.cur2;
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
    a.tower = o.tower ? 1 : 0;
    a.vam = Math.max(0, Math.min(VAM.cap, o.vam | 0));
    a.vOn = o.vOn !== false;
    a.drip = Math.max(0, o.drip | 0);
    a.heli = Math.max(0, o.heli | 0);
    if (Array.isArray(o.bm)) {
      var seenId = {};
      a.bm = o.bm.filter(function (m) { var ok = m && /^ib\d$/.test(m.id) && !seenId[m.id] && (m.x | 0) >= 1 && (m.x | 0) <= 30 && (m.y | 0) >= 1 && (m.y | 0) <= 30; if (ok) seenId[m.id] = 1; return ok; })
        .slice(0, BM_MAX).map(function (m) { return { id: m.id, x: m.x | 0, y: m.y | 0 }; });
    }
    return a;
  }
  // 연구대: 장비 복구(L2) 뒤 1곳, 격리 실험실(L3) 뒤 2곳 — 한 곳에 하나씩, 다음 아침 완료
  function benchFree(a) { return !a.res.cur || (a.lab >= 3 && !a.res.cur2); }
  function going(a, id) { return a.res.cur === id || a.res.cur2 === id; }
  function resById(id) { for (var i = 0; i < RESEARCH.length; i++) if (RESEARCH[i].id === id) return RESEARCH[i]; return null; }
  function done(id) { var a = st(); return !!(a && a.res.done[id]); }
  function kDay(day) { var a = st(); return a ? (day == null ? S().day : day) - a.start : -1; }
  function saveSoon() { var t = S().state; if ((t === 'day' || t === 'house' || t === 'shop') && DD.Save && DD.Save.save) { try { DD.Save.save(); } catch (e) { } } }
  var ver = 0;
  function bump() { ver++; }

  // ---------------------------------------------------------------- 지하 격자
  function fill(rows, x0, y0, x1, y1, ch) { for (var y = y0; y <= y1; y++) for (var x = x0; x <= x1; x++) rows[y][x] = ch; }
  // 지하층 밑그림(32×32): 가운데 연구실(i), 바람개비처럼 네 방향으로 구불구불한 긴 통로(t) — 곁방·갈림길·무너진 곳(K 잔해로 좁아짐)·
  // 불 꺼진 구간(DARK, 손전등만) — 그 끝에 옆집 지하실(a)·마트 창고(m)·한빛 B3(h)·방송국 지하(r → 바닥 글자 m). K = 가구·잔해(막힘)
  // (만든 곳: ACT2/carve.py — 모든 상자·쪽지·잠든 좀비 자리가 연구실에서 이어지는지 검사함)
  var BTPL = [
    '################################',
    '#rKrK#####KKaaaaattttttttttttt##',
    '#rrrrrtt##aaaaaaattttttttttttt##',
    '#rrrr#tt##aaaaaaa###########tt##',
    '#rrrr#tt##aaaaaaa##Kttttt###Kt##',
    '#Krrr#tt##aaKaaaa##tttttt###tt##',
    '#rrrr#tt#############t######tt##',
    '#rrrr#tt#######ttttttttttttttt##',
    '#rrrr#tt#######ttttttttttttttt##',
    '######tt#######tt###############',
    '######tt#######tt#######mmmmmmm#',
    '#ttttttt##iiiiiiiiiiii##mKKmKKm#',
    '#ttttttt##iiiiiiiiiiii##mmmmmmm#',
    '#tK#######iiiiiiiiiiii##mmmmmmm#',
    '#tt#######iiiiiiiiiiii#######tt#',
    '##ttttttttiiiiiiiiiiiitttt###tt#',
    '##ttttttttiiiiiiiiiiiitttt###tt#',
    '#tt#######iiiiiiiiiiii##tt###tt#',
    '#ttKtt####iiiiiiiiiiii##tt###tt#',
    '#ttttt####iiiiiiiiiiii##tt###Kt#',
    '#ttttt####iiiiiiiiiiii##tt###tt#',
    '###############tt#######tttt#tt#',
    '###############tt#######tt###tt#',
    '###ttttttttttttttttttK##tt###tt#',
    '###ttttttttttttttttttt##tt###tt#',
    '###tt############ttttt##tt###tt#',
    '###tt###################ttttttt#',
    '###Kt######hhhhhhhhh####ttttttt#',
    '###tt######hhKKhhKKh####tt######',
    '###tttttttthhhhhhhhh###ttttt####',
    '###tttttttthhhhhhhhh###Ktttt####',
    '################################'
  ];
  // 불 꺼진 구간(천장등 없음, 더 어두움): [x0, y0, x1, y1]
  var DARK = [[18, 1, 27, 2], [24, 19, 25, 25], [5, 23, 12, 24], [6, 3, 7, 9]];
  function isDark(x, y) { for (var i = 0; i < DARK.length; i++) { var r = DARK[i]; if (x >= r[0] && x <= r[2] && y >= r[1] && y <= r[3]) return true; } return false; }
  function buildGrid(a, stage) {
    var rows = [], y;
    for (y = 0; y < 32; y++) rows.push(BTPL[y].replace(/r/g, 'm').split(''));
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
  // 지하 설치대는 자유 배치(a.bm = [{id:'ib0', x, y}, …]): 지하 어느 바닥 칸이든(계단·통로 입구·상자 자리·길을 막는 칸 제외)
  var BM_MAX = 8, BM_PRICE = 600;
  function bmList() { var a = st(); if (!a) return []; if (!Array.isArray(a.bm) || !a.bm.length) a.bm = [{ id: MOUNT.id, x: MOUNT.x, y: MOUNT.y }]; return a.bm; }
  function syncStageMounts() {
    var stages = DD.Maps && DD.Maps.stages, want = !!(st() && st().lab >= 2), list = want ? bmList() : [];
    if (!stages) return;
    for (var i = 0; i < stages.length; i++) {
      var ms = stages[i].mounts || (stages[i].mounts = []);
      for (var j = ms.length - 1; j >= 0; j--) if (/^ib\d+$/.test(ms[j].id)) ms.splice(j, 1);
      for (var q = 0; q < list.length; q++) ms.push({ id: list[q].id, type: MOUNT.type, x: list[q].x, y: list[q].y, fl: -1, inner: true });
    }
    var IM = DD.Data && DD.Data.indoor && DD.Data.indoor.mounts, o = S().indoor;
    for (var k = 0; k < list.length; k++) {
      var id = list[k].id;
      if (IM && !IM[id]) IM[id] = { name: k ? '지하 설치대 ' + (k + 1) : '지하 연구소 설치대', fl: -1, price: 0, unlockDay: START_DAY, desc: '지하에 내가 고른 자리. 지하로 들어온 좀비만 쏴요' };
      if (o && Array.isArray(o.mounts) && o.mounts.indexOf(id) < 0) o.mounts.push(id);
    }
  }
  // ---- 배치 모드: 플레이어 앞 칸에 유령 상자(초록 = 놓을 수 있음, 빨강 = 안 됨) → 「설치」/「취소」
  var placing = null;     // { id: 옮길 설치대 id 또는 null(새 자리), x, y, ok, why }
  function walkB(c) { return c === 'i' || c === 't' || c === 'a' || c === 'm' || c === 'h'; }
  function blockedSet(skipId) {
    var out = {}, list = bmList();
    for (var i = 0; i < list.length; i++) if (list[i].id !== skipId) out[list[i].x + ',' + list[i].y] = 1;
    return out;
  }
  function placeCheck(x, y, skipId) {
    var s = S(), M = DD.Map, a = st();
    if ((s.floor | 0) !== -1) return '지하로 내려가서 골라요';
    if (x < 1 || y < 1 || x > 30 || y > 30 || !walkB(M.cell(x, y, -1))) return '바닥이 아니에요';
    if (Math.floor(s.px) === x && Math.floor(s.py) === y) return '내가 서 있는 칸이에요';
    var sp = stairSpot(DD.Maps.stages[s.expansion || 0]);
    var near = [sp.u, sp.land, sp.e, sp.foot];
    for (var i = 0; i < near.length; i++) if (Math.abs(near[i][0] - x) + Math.abs(near[i][1] - y) <= 1) return '계단 앞은 비워 둬요';
    for (var k in TUNNELS) for (var j = 0; j < TUNNELS[k].cells.length; j++) { var c = TUNNELS[k].cells[j]; if (Math.abs(c[0] - x) + Math.abs(c[1] - y) <= 1) return '통로 입구는 막을 수 없어요'; }
    for (var cid in CRATES) if (!a.got[cid] && CRATES[cid].x === x && CRATES[cid].y === y && (CRATES[cid].fl == null ? -1 : CRATES[cid].fl) === -1) return '상자 자리예요';
    for (var nid in NOTES) if (NOTES[nid].at && !a.got[nid] && NOTES[nid].at[0] === x && NOTES[nid].at[1] === y) return '쪽지 자리예요';
    var bl = blockedSet(skipId);
    if (bl[x + ',' + y]) return '이미 설치대가 있어요';
    if (M.turretAt && M.turretAt(x, y, -1)) return '터렛이 있어요';
    // 길을 끊지 않는가: 이 칸과 다른 설치대를 막고도 모든 지하 바닥이 이어져야 함
    bl[x + ',' + y] = 1;
    var start = sp.foot, total = 0, seen = {}, q = [start], n = 0;
    for (var yy = 0; yy < 32; yy++) for (var xx = 0; xx < 32; xx++) if (walkB(M.cell(xx, yy, -1)) && !bl[xx + ',' + yy]) total++;
    seen[start[0] + ',' + start[1]] = 1;
    while (q.length) {
      var p = q.pop(); n++;
      var nb = [[p[0] + 1, p[1]], [p[0] - 1, p[1]], [p[0], p[1] + 1], [p[0], p[1] - 1]];
      for (var t = 0; t < 4; t++) {
        var key = nb[t][0] + ',' + nb[t][1];
        if (seen[key] || bl[key]) continue;
        var ch = M.cell(nb[t][0], nb[t][1], -1);
        if (!walkB(ch) && ch !== 'U') continue;
        seen[key] = 1; q.push(nb[t]);
      }
    }
    if (n - 1 < total - 1) return '길을 막아요';   // U 칸 하나 차이 허용
    return '';
  }
  function placeUpdate() {
    if (!placing) return;
    var s = S();
    if (s.state !== 'day') { placeCancel(); return; }
    var tx = Math.floor(s.px + Math.cos(s.dir) * 1.3), ty = Math.floor(s.py + Math.sin(s.dir) * 1.3);
    if (tx === placing.x && ty === placing.y && placing._f === (s.floor | 0) && placing._v === ver) return;
    placing.x = tx; placing.y = ty; placing._f = s.floor | 0; placing._v = ver;
    placing.why = placeCheck(tx, ty, placing.id);
    placing.ok = !placing.why;
  }
  function placeStart(id) {
    var n = nightNo(); if (n) return n;
    var a = st(); if (!a || a.lab < 2) return { ok: false, reason: LAB[1].name + ' 먼저' };
    if (!id && bmList().length >= BM_MAX) return { ok: false, reason: '지하 설치대는 ' + BM_MAX + '곳까지예요' };
    if (!id && !canPay(BM_PRICE)) return { ok: false, reason: '코인이 부족해요' };
    placing = { id: id || null, x: -1, y: -1, ok: false, why: '' };
    if (DD.UI && DD.UI.closeOverlay) DD.UI.closeOverlay();
    emit('act2:place', { on: true });
    return { ok: true, msg: (S().floor | 0) === -1 ? '바라보는 칸에 놓아요 — 초록이면 「설치」' : '지하로 내려가 바라보는 칸에 놓아요' };
  }
  function placeCancel() { if (!placing) return; placing = null; emit('act2:place', { on: false }); }
  function placeConfirm() {
    if (!placing) return { ok: false };
    placing._v = -1; placeUpdate();
    if (!placing || !placing.ok) return { ok: false, reason: placing ? placing.why : '' };
    var list = bmList(), id = placing.id, msg;
    if (id) { for (var i = 0; i < list.length; i++) if (list[i].id === id) { list[i].x = placing.x; list[i].y = placing.y; } msg = '설치대를 옮겼어요'; }
    else {
      if (!canPay(BM_PRICE)) { placeCancel(); return { ok: false, reason: '코인이 부족해요' }; }
      pay(BM_PRICE);
      var used = {}; for (var j = 0; j < list.length; j++) used[list[j].id] = 1;
      var nid = 0; while (used['ib' + nid]) nid++;
      list.push({ id: 'ib' + nid, x: placing.x, y: placing.y });
      msg = '지하 설치대 완성! 집 관리 › 지하 연구소에서 터렛을 올려요';
    }
    placing = null;
    syncStageMounts(); reloadMap(); saveSoon();
    emit('act2:place', { on: false, done: true });
    emit('purchase', { id: 'ibmount', type: 'indoor', price: id ? 0 : BM_PRICE });
    return { ok: true, msg: msg };
  }
  function removeMount(id) {
    var n = nightNo(); if (n) return n;
    var list = bmList(), ts = S().turrets || [];
    for (var i = 0; i < ts.length; i++) if (ts[i].mountId === id) return { ok: false, reason: '터렛을 먼저 팔아요' };
    if (list.length <= 1) return { ok: false, reason: '하나는 남겨 둬요(옮기기는 돼요)' };
    for (var j = list.length - 1; j >= 0; j--) if (list[j].id === id) list.splice(j, 1);
    syncStageMounts(); reloadMap(); saveSoon();
    return { ok: true, msg: '설치대를 치웠어요' };
  }

  // ---- 돈으로 뭐든(부자 플레이어의 지름길 — 샘플·탐사 쪽이 늘 더 쌈). 값: ACT2/design.md §6
  var BUY = { sample: 450, rushBase: 1000, card: 2500, pass: 6000, formula: 10000, part: 2500, remote: 3000 };
  function buySamples(n) {
    var no = nightNo(); if (no) return no;
    var a = st(); if (!a || a.lab < 1) return { ok: false, reason: LAB[0].name + ' 먼저' };
    n = Math.max(1, Math.min(50, n | 0 || 1));
    n = Math.min(n, Math.floor((S().coins || 0) / BUY.sample));
    if (n <= 0) return { ok: false, reason: '코인이 부족해요 (샘플 1개 🪙' + fmt(BUY.sample) + ')' };
    pay(BUY.sample * n); a.samples += n; bump(); saveSoon();
    emit('act2:sample', { n: n, total: a.samples, bought: true });
    return { ok: true, msg: '🧪 샘플 ' + n + '개를 샀어요 (마트 생존자 모임 암시장) — 보유 ' + a.samples };
  }
  function rushPrice(id) { var R = id ? resById(id) : null; return R ? BUY.rushBase + R.c : 0; }
  function rush(id) {
    var no = nightNo(); if (no) return no;
    var a = st(); if (!a || !id || (a.res.cur !== id && a.res.cur2 !== id)) return { ok: false, reason: '진행 중인 연구가 아니에요' };
    var c = rushPrice(id); if (!canPay(c)) return { ok: false, reason: '코인이 부족해요' };
    pay(c);
    var R = resById(id);
    a.res.done[id] = 1;
    if (a.res.cur === id) a.res.cur = null; else a.res.cur2 = null;
    applyStats(); bump(); saveSoon();
    emit('act2:research', { id: R.id, rushed: true });
    return { ok: true, msg: '⚡ 야간 근무 연구원 고용! ' + R.icon + ' ' + R.name + ' 바로 완료 — 오늘 하나 더 시작할 수 있어요' };
  }
  function buyItem(id) {
    var no = nightNo(); if (no) return no;
    var a = st(); if (!a) return { ok: false, reason: '없어요' };
    var price = 0, msg = '';
    if (id === 'card') { if (a.items.card) return { ok: false, reason: '이미 있어요' }; price = BUY.card; msg = '🪪 마트 생존자에게서 출입카드를 샀어요'; }
    else if (id === 'pass') { if (a.items.badge || a.items.pass) return { ok: false, reason: '이미 있어요' }; price = BUY.pass; msg = '🎫 한빛그룹 출입증 복제 — 서쪽 지하철 통로 문이 열려요'; }
    else if (id === 'formula') { if (a.items.badge || a.items.formula) return { ok: false, reason: '이미 있어요' }; price = BUY.formula; msg = '🧾 회수반 탈영병에게서 시음회 원액 기록을 샀어요 — 프로토 백신 연구 가능'; }
    else if (PARTS.indexOf(id) >= 0) { if (a.items[id]) return { ok: false, reason: '이미 있어요' }; price = BUY.part; msg = ITEMS[id] + ' — 고물상 무전으로 샀어요(' + (partsHave(a) + 1) + '/3)'; }
    else if (id === 'remote') {
      if (a.tower) return { ok: false, reason: '이미 살아났어요' };
      if (partsHave(a) < 3) return { ok: false, reason: '송신기 부품 3개가 먼저 필요해요' };
      if (!canPay(BUY.remote)) return { ok: false, reason: '코인이 부족해요' };
      pay(BUY.remote); a.tower = 1; bump(); saveSoon();
      emit('act2:tower', { remote: true });
      return { ok: true, msg: '📡 수리 기사를 보내 방송탑 송신기를 살렸어요!' };
    } else return { ok: false, reason: '없는 물건이에요' };
    if (!canPay(price)) return { ok: false, reason: '코인이 부족해요' };
    pay(price); a.items[id] = 1; bump(); saveSoon();
    emit('act2:buy', { id: id });
    return { ok: true, msg: msg };
  }
  function hasKey(a, k) { return !!(a.items[k] || (k === 'badge' && a.items.pass)); }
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
    if (T.key && !hasKey(a, T.key)) return { ok: false, reason: ITEMS[T.key] + ' 필요' + (T.key === 'card' ? '(코인으로도 살 수 있어요)' : '(또는 출입증 복제)') };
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
    if (a.res.cur === id || a.res.cur2 === id) return { ok: false, reason: '연구 중이에요' };
    if (!benchFree(a)) return { ok: false, reason: a.lab >= 3 ? '연구대 두 곳이 다 쓰이는 중이에요(아침에 끝나요)' : '진행 중인 연구가 있어요(격리 실험실을 지으면 연구대가 하나 더)' };
    if (a.lab < R.t) return { ok: false, reason: LAB[R.t - 1].name + ' 먼저' };
    if (R.need && !a.items[R.need] && !(R.need === 'badge' && a.items.formula)) return { ok: false, reason: ITEMS[R.need] + ' 필요(또는 원액 기록 사기)' };
    if (a.samples < R.s) return { ok: false, reason: '샘플이 ' + (R.s - a.samples) + '개 모자라요' };
    if (!canPay(R.c)) return { ok: false, reason: '코인이 부족해요' };
    pay(R.c);
    a.samples -= R.s;
    if (!a.res.cur) a.res.cur = id; else a.res.cur2 = id;
    bump();
    saveSoon();
    return { ok: true, msg: R.name + ' 연구 시작 — 내일 아침에 끝나요' };
  }
  function gateB() {
    var n = nightNo(); if (n) return n;
    var a = st(), I = DD.Indoor;
    if (!a || a.lab < 2 || !I) return { ok: false, reason: LAB[1].name + ' 먼저' };
    if (I.gate(-1)) return { ok: false, reason: '이미 있어요' };
    var price = GATE_PRICE;
    if (!canPay(price)) return { ok: false, reason: '코인이 부족해요' };
    pay(price);
    I.state().gates[-1] = { hp: I.gateMax(-1) };
    emit('indoor:bought', { kind: 'gate', id: -1 });
    emit('purchase', { id: 'gate-1', type: 'indoor', price: price });
    bump();
    return { ok: true, msg: '지하 방폭문 설치! (체력 ' + fmt(I.gateMax(-1)) + ') — 지하에서 올라오는 좀비를 막아요' };
  }
  var GATE_PRICE = 1000;
  // 백신탄: 프로토 백신을 마친 뒤 연구소에서 묶음으로 만든다(🧪1 + 🪙200 = 40발). 내 총알에만 적용
  function makeVam(n) {
    var no = nightNo(); if (no) return no;
    var a = st(); if (!a || !a.res.done.vax) return { ok: false, reason: '「프로토 백신」 연구 먼저' };
    n = Math.max(1, Math.min(20, n | 0 || 1));
    var room = Math.floor((VAM.cap - a.vam) / VAM.rounds);
    if (room <= 0) return { ok: false, reason: '백신탄이 가득해요' };
    n = Math.min(n, room, Math.floor(a.samples / VAM.s), Math.floor((S().coins || 0) / VAM.c));
    if (n <= 0) return { ok: false, reason: a.samples < VAM.s ? '샘플이 모자라요' : '코인이 부족해요' };
    pay(VAM.c * n);
    a.samples -= VAM.s * n;
    a.vam += VAM.rounds * n;
    a.vOn = true;
    bump(); saveSoon();
    emit('act2:vam', { n: n });
    return { ok: true, msg: '💉 백신탄 ' + VAM.rounds * n + '발 완성! (보유 ' + a.vam + '발) — 내 총알이 좀비를 재워요' };
  }
  function vamActive() { var a = st(); return !!(a && a.vOn && a.vam > 0); }
  function onFired() {
    var a = st(); if (!a || !a.vOn || a.vam <= 0) return;
    a.vam--;
    if (a.vam === 0) { toast('💉 백신탄을 다 썼어요 — 집 관리 › 지하 연구소에서 더 만들어요', 2600); bump(); }
    else if (a.vam % 10 === 0) bump();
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
    if (what === 'vam') return makeVam(arg);
    if (what === 'place') return placeStart(arg || null);
    if (what === 'placeOk') return placeConfirm();
    if (what === 'placeNo') { placeCancel(); return { ok: true, msg: '배치를 그만뒀어요' }; }
    if (what === 'unmount') return removeMount(arg);
    if (what === 'buySmp') return buySamples(arg);
    if (what === 'rush') return rush(arg);
    if (what === 'buy') return buyItem(arg);
    if (what === 'vamOn') { var a = st(); if (!a) return { ok: false, reason: '없어요' }; a.vOn = !a.vOn; bump(); saveSoon(); return { ok: true, msg: a.vOn ? '💉 백신탄 장전' : '보통 탄으로 바꿨어요' }; }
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
    // 백신탄(내 총알): 피해 +25%(2부 좀비·보스 +60%), 체력 30% 아래인 보통 좀비는 한 방에 곯아떨어짐
    if (source === 'player' && vamActive()) {
      if (!z.boss && z.hp < z.maxHp * 0.3) { z._zzz = 1; m *= 50; }
      else m *= (ACT2_TYPES[z.type] || z.boss) ? 1.6 : 1.25;
    }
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
      else if (k === HELI_K) r.boss = 'z_heli';
      else if (r.boss && k < FINAL_K) r.boss = null;     // 2부 초반에는 옛 보스 순환 대신 최 부장·헬기만
      else if (r.boss && k > FINAL_K) r.boss = [r.boss, 'z_heli', 'z_boss_choi'][Math.floor(day / 5) % 3];   // 무한 모드: 2부 보스도 돌아가며
      return r;
    };
  })();
  // 마지막 밤: 2부 9일째 이후, 백신이 완성되고 방송탑이 살아난 첫 밤
  function isFinale(day) {
    var a = st(); if (!a || a.ended) return false;
    return (day - a.start) >= FINAL_K && !!a.res.done.vax && !!a.tower;
  }

  // 통로로 들어오는 좀비: 열린 통로마다 무리의 12%(초음파 유인기 = 절반)
  function tunnelFrac() {
    var a = st(); if (!a || !DD.Map || !DD.Map.hasBasement || !DD.Map.hasBasement()) return 0;
    var n = 0; for (var k in a.tun) if (a.tun[k]) n++;
    return Math.min(0.36, n * 0.12) * (a.res.done.lure ? 0.5 : 1);   // 통로 4개를 다 열어도 무리의 36%까지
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
      n = DROP.choi;
      if (!a.items.badge) { a.items.badge = 1; addNote('n7'); later(1.5, function () { if (DD.Act2UI) DD.Act2UI.showNote('n7'); }); }
      a.boss++;
    } else if (p.type === 'z_heli') {
      n = DROP.heli;
      a.heli++;
      if (a.notes.indexOf('n14') < 0) { addNote('n14'); later(2.5, function () { if (DD.Act2UI) DD.Act2UI.showNote('n14'); }); }
    } else if (p.boss) n = DROP.boss;
    else {
      var ch = ACT2_TYPES[p.type] ? DROP.act2 : (night ? DROP.night : DROP.day);
      if (Math.random() < ch) n = 1;
      if (p.type === 'z_hazmat' && !a.got.n6 && kDay() >= 1 && Math.random() < 0.35) { a.got.n6 = 1; addNote('n6'); toast('📄 회수반 무전기를 주웠어요 — 집 관리 › 지하 연구소 › 기록', 3000); }
    }
    // 원심분리기: 보통 좀비는 절반 확률로 +1, 보스는 +50%
    if (n && a.res.done.spin) n += p.boss ? Math.max(1, Math.floor(n / 2)) : (Math.random() < DROP.spin ? 1 : 0);
    if (p.by === 'player' && vamActive() && !p.boss) emit('act2:zzz', { x: p.x, y: p.y, fl: p.fl | 0 });
    if (!n) return;
    a.samples += n;
    if (night) a.nightSamples += n; else a.daySamples = (a.daySamples || 0) + n;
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
      if (typeof lines === 'function') lines = lines(a);
      if (k === FINAL_K && !isFinale(s.day)) lines = null;    // 아직 준비가 안 됐으면 아래 안내
      if (!lines && k >= FINAL_K && a.ended) lines = dripLine(a);
      else if (!lines && k >= FINAL_K && !a.res.done.vax) lines = ['📻 백신이 없으면 안개를 뿌릴 수 없어요. 「프로토 백신」 연구를 마치면 그다음 밤이 마지막이에요.'];
      else if (!lines && k >= FINAL_K && !a.tower) lines = ['📻 백신은 있는데 방송탑이 꺼져 있어요. ' + towerWhere() + ' 가서 송신기를 살려 주세요.', '송신기만 살아나면 그다음 밤이 마지막이에요.'];
      else if (!lines && isFinale(s.day)) lines = RADIO[FINAL_K];
      var extra = morningNews.splice(0, morningNews.length);
      if (a.tower && !a.ended) extra.push(forecast(s.day));
      if (lines || extra.length) later(0.9, function () { if (DD.Act2UI) DD.Act2UI.showRadio(lines || [], extra, goal()); });
    }
    syncStageMounts();
    bump();
  }
  var morningNews = [];
  // 엔딩 뒤 라디오: 하루 한 줄씩 뒷이야기(다 들으면 짧은 인사 돌림)
  function dripLine(a) {
    var t = a.drip < DRIP.length ? DRIP[a.drip] : DRIP_LOOP[(a.drip - DRIP.length) % DRIP_LOOP.length];
    a.drip++;
    if (a.drip === 6 && a.notes.indexOf('n15') < 0) { addNote('n15'); t += ' (📄 새 기록: 새벽의 마지막 원고)'; }
    return ['📻 ' + t];
  }
  // 방송탑이 살아나면 아침마다 밤 예보
  function forecast(day) {
    var D = DD.Data, n = D.spawn && D.spawn.total ? D.spawn.total(day) : 0, b = D.days(day).boss;
    var bn = b && D.zombies[b] ? D.zombies[b].name : '';
    return '📡 오늘 밤 예보: 좀비 약 ' + n + '마리' + (bn ? ' · ⚠ ' + bn : '') + (tunnelFrac() > 0 ? ' · 지하 통로로 ' + Math.round(tunnelFrac() * 100) + '%' : '');
  }
  function onNightEnd() {
    var a = st(); if (!a) return;
    // 연구 완료
    [a.res.cur, a.res.cur2].forEach(function (cid) {
      if (!cid) return;
      var R = resById(cid);
      a.res.done[cid] = 1;
      if (R) morningNews.push('🧪 연구 완료: ' + R.icon + ' ' + R.name + ' — ' + R.desc);
    });
    a.res.cur = null; a.res.cur2 = null;
    if (a.captive && a.lab >= 3) { var g = 2; a.samples += g; morningNews.push('🧫 격리실 표본에서 샘플 +' + g); }
    var dsm = a.daySamples || 0;
    if (a.nightSamples > 0 || dsm > 0) morningNews.push('🧪 지난밤 샘플 ' + a.nightSamples + '개' + (dsm ? ' · 어제 낮 탐사 ' + dsm + '개' : '') + ' (보유 ' + a.samples + ')');
    a.daySamples = 0;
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
    if ((s.floor | 0) < 0 && (s.state === 'day' || s.state === 'night') && !a.seen.B1) {
      a.seen.B1 = 1; bump(); if (a.lab >= 1) later(0.3, function () { toast('🧪 지하 연구소 — 할아버지가 봉인한 옛 한빛제약 연구실이에요', 3200); });
    }
    if (placing) placeUpdate();
    if (s.state === 'day' || s.state === 'night') {
      pickT -= dt;
      if (pickT <= 0) { pickT = 0.15; pickups(); if ((s.floor | 0) < 0 || TOWER_SITE.fl >= 0) areaCheck(); towerCheck(); }
    }
  }
  function inRect(r, x, y) { return x >= r[0] && x < r[2] + 1 && y >= r[1] && y < r[3] + 1; }
  function areaFl(k) { return k === TOWER_SITE.area ? TOWER_SITE.fl : -1; }
  function areaAt(x, y, fl, room) { for (var k in AREAS) { var A = AREAS[k]; if ((fl == null || areaFl(k) === fl) && inRect(room ? A.rect : (A.reg || A.rect), x, y)) return k; } return null; }
  function areaCheck() {
    var a = st(), s = S(), fl = s.floor | 0, k = areaAt(s.px, s.py, fl);
    if (!k || k === 'L' || !areaOpen(a, k)) return;
    var A = AREAS[k];
    // 통로 끝 방에 닿음
    if (!a.seen['r' + k] && areaAt(s.px, s.py, fl, true) === k) {
      a.seen['r' + k] = 1; bump();
      if (DD.UI && DD.UI.showBanner) DD.UI.showBanner('📍 ' + A.full + ' — 상자와 쪽지를 찾아보세요', 'info', 2800);
      emit('act2:area', { id: k, room: true });
    }
    if (a.seen[k]) return;
    a.seen[k] = 1;
    bump();
    if (DD.UI && DD.UI.showBanner) DD.UI.showBanner('🕳 ' + (A.path || A.full) + ' — 길이 구불구불해요. 불 꺼진 곳은 손전등으로', 'info', 2800);
    emit('act2:area', { id: k, room: false });
    // 처음 들어서면 잠든 좀비(낮에만, 한 번): 가까이 가면 깸
    if (s.state === 'day' && !a.got['sl_' + k]) {
      a.got['sl_' + k] = 1;
      for (var i = 0; i < A.sleepers.length; i++) {
        var q = A.sleepers[i], z = DD.Zombies.spawnAt(q[0], q[1], q[2], { fl: areaFl(k), instant: true });
        if (z) { z.guard = true; z.aggro = 6; z.reward = z.reward * 0.5; }
      }
    }
  }
  function pickups() {
    var a = st(), s = S();
    var fl = s.floor | 0;
    for (var id in CRATES) {
      if (a.got[id]) continue;
      var c = CRATES[id];
      if (!crateOpen(a, c) || (c.fl == null ? -1 : c.fl) !== fl) continue;
      if (Math.hypot(c.x + 0.5 - s.px, c.y + 0.5 - s.py) > 0.95) continue;
      a.got[id] = 1;
      var parts = [];
      if (c.coins) { if (DD.Economy) DD.Economy.add(c.coins); parts.push('🪙 ' + fmt(c.coins)); }
      if (c.samples) { a.samples += c.samples; if (s.state === 'night') a.nightSamples = (a.nightSamples || 0) + c.samples; else a.daySamples = (a.daySamples || 0) + c.samples; parts.push('🧪 ' + c.samples); }
      if (c.ammo) for (var am in c.ammo) {
        if (DD.Weapons && DD.Weapons.addAmmo) { try { DD.Weapons.addAmmo(am, c.ammo[am]); } catch (e) { } }
        else { var inv = s.inv; inv.ammo[am] = (inv.ammo[am] || 0) + c.ammo[am]; }
        var ad = DD.Data.ammo[am]; parts.push((ad ? ad.name : am) + ' ' + c.ammo[am]);
        emit('inventory:changed', {});
      }
      if (c.vam) { a.vam = Math.min(VAM.cap, a.vam + c.vam); parts.push('💉 백신탄 ' + c.vam + '발'); }
      if (c.item) { a.items[c.item] = 1; parts.push(ITEMS[c.item]); }
      bump(); saveSoon();
      emit('act2:loot', { id: id, x: c.x + 0.5, y: c.y + 0.5, fl: fl, part: !!c.part });
      if (c.part) {
        var have = partsHave(a);
        if (DD.UI && DD.UI.showBanner) DD.UI.showBanner('📡 송신기 부품 ' + have + '/3: ' + ITEMS[c.item] + (have >= 3 ? ' — 맨 북쪽 송신 제어반으로!' : ''), 'info', 3000);
        if (have === 2 && !a.got.sl_alarm) { a.got.sl_alarm = 1; patrol(); }
      } else if (DD.UI && DD.UI.showBanner) DD.UI.showBanner('📦 보급 상자: ' + parts.join(' · '), 'info', 3000);
    }
    for (var nid in NOTES) {
      var N = NOTES[nid];
      if (!N.at || a.got[nid]) continue;
      if (N.lab && a.lab < N.lab) continue;
      if (a.lab < 1) continue;
      if (N.area && !areaOpen(a, N.area)) continue;
      if ((N.area ? areaFl(N.area) : -1) !== fl) continue;
      if (Math.hypot(N.at[0] + 0.5 - s.px, N.at[1] + 0.5 - s.py) > 0.95) continue;
      a.got[nid] = 1;
      addNote(nid);
      saveSoon();
      emit('act2:loot', { id: nid, x: N.at[0] + 0.5, y: N.at[1] + 0.5 });
      if (DD.Act2UI) DD.Act2UI.showNote(nid);
    }
  }
  function areaOpen(a, k) { return k === 'L' || (k === TOWER_SITE.area ? !!TOWER_SITE.open(a) : !!a.tun[AREAS[k].tun]); }
  function crateOpen(a, c) { return a.lab >= 1 && areaOpen(a, c.area); }
  function partsHave(a) { var n = 0; for (var i = 0; i < PARTS.length; i++) if (a.items[PARTS[i]]) n++; return n; }
  // 두 번째 부품을 주우면: 회수반 순찰대 3명이 눈치챈다(낮에도 쫓아옴)
  function patrol() {
    var sp = TOWER_SITE.spawns || [];
    for (var i = 0; i < 3 && sp.length; i++) {
      var p = sp[i % sp.length], z = DD.Zombies.spawnAt('z_hazmat', p[0] + 0.3 + Math.random() * 0.4, p[1] + 0.3 + Math.random() * 0.4, { fl: TOWER_SITE.fl });
      if (z) { z.tunnel = true; z.reward *= 0.5; }
    }
    if (DD.UI && DD.UI.showBanner) DD.UI.showBanner('🚨 회수반 순찰대가 눈치챘어요! 노란 방호복 3명', 'danger', 3000);
    emit('act2:alarm', {});
  }
  // 송신 제어반: 부품 3개를 들고 다가가면 방송탑이 살아난다
  var consoleHintT = 0;
  function towerCheck() {
    var a = st(), s = S();
    if (!a || a.tower || !TOWER_SITE.open(a) || (s.floor | 0) !== TOWER_SITE.fl) return;
    var c = TOWER_SITE.console;
    if (Math.hypot(c.x + 0.5 - s.px, c.y + 0.5 - s.py) > (c.r || 1.35)) { consoleHintT = 0; return; }
    var have = partsHave(a);
    if (have < 3) {
      if (consoleHintT <= 0 && DD.UI && DD.UI.showBanner) DD.UI.showBanner('📡 송신 제어반 — 부품 ' + have + '/3. ' + (TOWER_SITE.fl < 0 ? '방송국 지하' : TOWER_SITE.name + ' 주변') + ' 곳곳을 뒤져 보세요', 'info', 2400);
      consoleHintT = 1;
      return;
    }
    a.tower = 1;
    bump(); saveSoon();
    emit('act2:tower', { x: c.x + 0.5, y: c.y + 0.5, fl: TOWER_SITE.fl });
    if (DD.UI && DD.UI.showBanner) DD.UI.showBanner('📡 방송탑 송신기 복구! 새벽 방송이 마을 끝까지 닿아요', 'info', 3600);
    later(1.2, function () {
      if (DD.Act2UI) DD.Act2UI.showRadio(['(지직…) 들려요? 들려요! 송신기가 살아났어요!', '고마워요. 이제 백신만 있으면 방송탑에서 안개를 뿌릴 수 있어요. 아침마다 밤 예보도 해 줄게요.'], [], goal(), '📻 새벽 방송 · 생방송');
    });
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
  // 3부로 넘길 것(3부 js/act3.js 가 읽음): 백신·방송탑·열쇠·연구·통계
  function carry() {
    var a = st(); if (!a) return null;
    return { ended: !!a.ended, vaccine: !!a.res.done.vax, tower: !!a.tower, vam: a.vam, samples: a.samples,
      items: Object.keys(a.items).filter(function (k) { return a.items[k]; }), research: Object.keys(a.res.done), notes: a.notes.slice(0), boss: a.boss, heli: a.heli, start: a.start };
  }
  // 위 HUD 날짜: 2부 진행 중엔 「2부 16일차」, 엔딩 뒤엔 예전처럼 「무한 N일」(3부가 생기면 그쪽이 덮어씀)
  function dayLabel(day) {
    var a = st(); if (!a || a.ended || day < a.start) return null;
    return '2부 ' + day + '일차';
  }
  function goal() {
    var a = st(); if (!a) return '';
    var s = S(), k = kDay();
    if (a.ended) return '🌅 2부 완료 — 무한 모드: 오래 버티기';
    if (a.lab < 1) return '🧪 집 관리 › 지하 연구소 › 「지하 계단 공사」';
    if (!a.seen.B1) return '⬇ 1층 남서쪽 구석 계단으로 지하에 내려가 보세요';
    if (a.lab < 2) return '🔬 「연구 장비 복구」로 연구를 시작하세요';
    if (!a.res.cur && !a.res.cur2 && !Object.keys(a.res.done).length) return '🧪 샘플로 첫 연구를 시작하세요 (보유 ' + a.samples + ')';
    if (!a.tun.n) return '⛏ 북쪽 하수 통로 개척 → 옆집 지하실 탐사';
    if (k < BOSS_K && !a.boss) return '👔 ' + (a.start + BOSS_K) + '일차 밤: 0번 환자 최 부장이 와요 — 지하 방폭문·터렛';
    if (a.lab < 3) return '🧫 「격리 실험실」 공사 — 2단계 연구';
    if (!a.boss) return '👔 0번 환자 최 부장을 쓰러뜨리세요 (사원증)';
    // 사원증 뒤: 방송탑 원정과 백신(순서 자유) — 진행 중인 쪽을 먼저 보여 줌
    var tw = null;
    if (!a.tower) {
      if (!TOWER_SITE.open(a)) tw = '📡 「서쪽 지하철 통로」 개척 → 방송탑 원정 (사원증)';
      else tw = '📡 방송탑 원정: ' + TOWER_SITE.name + ' — 송신기 부품 ' + partsHave(a) + '/3' + (partsHave(a) >= 3 ? ' → 송신 제어반' : '');
    }
    var vx = null;
    var vGo = a.res.cur === 'vax' || a.res.cur2 === 'vax';
    if (!a.res.done.vax) vx = vGo ? '💉 백신 연구 중 — 내일 아침 완성' : '💉 「프로토 백신」 연구 (사원증 + 🧪20)';
    if (vx && (vGo || !tw || TOWER_SITE.open(a) && partsHave(a) === 0 && a.samples >= 20)) return vx;
    if (tw) return tw;
    if (vx) return vx;
    if (k < HELI_K && !a.heli) return '🚁 ' + (a.start + HELI_K) + '일차 밤: 회수반 헬기 — 위층 창가에서 쏘세요 · 💉 백신탄';
    return '🌅 ' + Math.max(s.day, a.start + FINAL_K) + '일차 밤을 버티면 마을이 잠들어요';
  }

  // ---------------------------------------------------------------- 미니맵 색
  var MM = { i: '#4a5560', t: '#3b4148', a: '#5a4632', m: '#3e4a5a', h: '#b8c4cc', K: '#20262c', X: '#6a5040', U: '#ffffff' };
  function minimapColor(c, x, y) {
    if (c === 'm' && x != null && TOWER_SITE.fl < 0 && inRect(AREAS[TOWER_SITE.area].rect, x, y)) return '#4a3a5e';   // 방송국 지하
    if (c === 't' && x != null && isDark(x, y)) return '#262a30';
    return MM[c] || null;
  }

  // ---------------------------------------------------------------- 연결
  // ---------------------------------------------------------------- 회수반 헬기(하늘을 나는 보스)
  // zombies.js updateZombie 가 z.fly 면 이것만 부른다(길찾기·벽 치기·밀치기 없음). 높이는 z.climbZ(층 단위) — 사격 판정이 그대로 씀.
  function clampN(v, a, b) { return v < a ? a : v > b ? b : v; }
  function onSpawn(p) {
    if (!p || p.type !== 'z_heli') return;
    var zs = S().zombies || [];
    for (var i = zs.length - 1; i >= 0; i--) if (zs[i].id === p.id) {
      var z = zs[i];
      z.fly = true; z.state = 'walk'; z.spawnT = 1; z.climbZ = 3.4; z._inH = true;
      if (DD.UI && DD.UI.showBanner) DD.UI.showBanner('🚁 회수반 헬기 「잠자리 1호」 출현! 위층 창가·발코니에서 노리세요', 'danger', 3600);
      emit('act2:heli', { id: z.id, on: true });
      break;
    }
  }
  function nearestSeg(x, y, maxD) {
    var segs = S().segments || [], best = null, bd = maxD;
    for (var i = 0; i < segs.length; i++) {
      if (segs[i].broken) continue;
      var cs = segs[i].cells || [];
      for (var j = 0; j < cs.length; j++) { var d = Math.hypot(cs[j][0] + 0.5 - x, cs[j][1] + 0.5 - y); if (d < bd) { bd = d; best = { id: segs[i].id, x: cs[j][0] + 0.5, y: cs[j][1] + 0.5 }; } }
    }
    return best;
  }
  var rappelToast = false;
  function flyStep(z, dt) {
    var F = DD.Data.zombies.z_heli.fly, s = S();
    var f = DD.Map && DD.Map.footprint ? DD.Map.footprint() : [12, 12, 19, 19];
    var cx = (f[0] + f[2] + 1) / 2, cy = (f[1] + f[3] + 1) / 2;
    var R = Math.max(f[2] - f[0] + 1, f[3] - f[1] + 1) / 2 + F.gap;
    if (!z._h) z._h = { a: Math.atan2(z.y - cy, z.x - cx), r: Math.max(R, Math.hypot(z.x - cx, z.y - cy)), dir: Math.random() < 0.5 ? 1 : -1, dart: 3, bomb: 7, drop: 6, troops: 0, flip: 14 };
    var h = z._h, low = z.hp < z.maxHp * 0.5;
    h.r += (R - h.r) * Math.min(1, dt * 0.35);
    h.a += h.dir * z.speed * (low ? 1.25 : 1) / Math.max(4, h.r) * dt;
    h.flip -= dt; if (h.flip <= 0) { h.flip = 10 + Math.random() * 8; h.dir = -h.dir; }
    z.climbZ += ((low ? F.low : F.alt) - z.climbZ) * Math.min(1, dt * 0.8);
    z.lastX = z.x; z.lastY = z.y;
    z.x = clampN(cx + Math.cos(h.a) * h.r, 1.2, 30.8);
    z.y = clampN(cy + Math.sin(h.a) * h.r, 1.2, 30.8);
    z.dir = Math.atan2(cy - z.y, cx - z.x);
    z.state = 'walk'; z.frame = 0; z.freezeT = 0;
    if (s.hp <= 0) return;
    // 진정제 다트: 플레이어가 땅 위(어느 층이든)에 있고 가까우면
    h.dart -= dt;
    var pd = Math.hypot(s.px - z.x, s.py - z.y);
    if (h.dart <= 0) {
      h.dart = F.dart * (low ? 0.75 : 1);
      if ((s.floor | 0) >= 0 && pd < 16 && pd > 0.5) {
        var sp = 7, ang = Math.atan2(s.py - z.y, s.px - z.x) + (Math.random() - 0.5) * 0.12;
        s.enemyShots.push({ x: z.x + Math.cos(ang) * 0.6, y: z.y + Math.sin(ang) * 0.6, vx: Math.cos(ang) * sp, vy: Math.sin(ang) * sp,
          life: (pd + 2) / sp, dmg: F.dmgDart * (z.dmgMul || 1), kind: 'spit', trailT: 0, from: z.id, fl: s.floor | 0 });
        emit('act2:dart', { id: z.id, x: z.x, y: z.y });
      }
    }
    // 수면가스 통: 가까운 바깥벽에 떨어뜨림(0.7초 뒤 터짐)
    h.bomb -= dt;
    if (h.bomb <= 0) {
      h.bomb = F.bomb * (low ? 0.7 : 1);
      var sg = nearestSeg(z.x, z.y, R + 3);
      if (sg) {
        var dmg = F.dmgBomb * (z.dmgMul || 1);
        emit('act2:heliBomb', { x0: z.x, y0: z.y, z0: z.climbZ, x: sg.x, y: sg.y, t: 0.7 });
        later(0.7, function () {
          if (S().state !== 'night') return;
          if (DD.House && DD.House.damageSegment) DD.House.damageSegment(sg.id, dmg);
          emit('house:hit', { segId: sg.id, x: sg.x, y: sg.y, damage: dmg, zx: sg.x, zy: sg.y, zid: -1, type: 'z_heli' });
          emit('missile:explode', { id: -1, type: 'gas', owner: 'heli', x: sg.x, y: sg.y, z: 0.4, fl: 0, r: 1.4, hit: [] });
          var t = S();
          if ((t.floor | 0) === 0 && Math.hypot(t.px - sg.x, t.py - sg.y) < 1.6 && DD.Player && DD.Player.takeDamage) DD.Player.takeDamage(Math.round(12 * (z.dmgMul || 1)), { kind: 'zombie', type: 'z_heli', x: sg.x, y: sg.y });
        });
      }
    }
    // 회수반 줄 타고 내리기
    h.drop -= dt;
    if (h.drop <= 0) {
      h.drop = F.drop * (low ? 0.65 : 1);
      if (h.troops < F.troops && (s.zombies || []).length < 38 && DD.Map && !DD.Map.isSolid(z.x, z.y, 'zombie', 0) && !(DD.Map.isInside && DD.Map.isInside(z.x, z.y, 0))) {
        for (var i = 0; i < 2; i++) {
          var q = DD.Zombies.spawnAt('z_hazmat', z.x + (i ? 0.35 : -0.35), z.y, { fl: 0, instant: true });
          if (q) h.troops++;
        }
        emit('act2:rappel', { x: z.x, y: z.y, z0: z.climbZ });
        if (!rappelToast) { rappelToast = true; toast('🪢 헬기에서 회수반이 줄을 타고 내려와요!', 2200); }
      }
    }
  }

  // 상점 › 탄약: 백신 연구를 마치면 전설 탄 옆에 백신탄 카드(economy.js buildAmmo 가 부름, 사면 act('vam'))
  function shopItem(makeItem, canAfford) {
    var a = st(); if (!a || !a.res.done.vax) return null;
    var ok = canAfford(VAM.c) && a.samples >= VAM.s && a.vam + VAM.rounds <= VAM.cap;
    var why = a.samples < VAM.s ? '🧪 샘플이 모자라요' : (!canAfford(VAM.c) ? '코인이 부족해요' : (ok ? '' : '가득 찼어요'));
    var it = makeItem('a_vaccine', 'ammo', VAM.c, false, false, ok, why, '💉 백신탄',
      VAM.rounds + '발 🪙' + VAM.c + ' + 🧪' + VAM.s + ' · 모든 총에 덧씌움(피해 +25%, 2부 좀비 +60%, 약해진 좀비는 한 방에 재움) · 보유 ' + a.vam + '발', START_DAY, 'icon_a_freeze');
    it.consumable = true; it.op = true; it.badge = '💉 2부 백신탄';
    return it;
  }

  function init() {
    var B = DD.Bus; if (!B) return;
    syncParts();
    B.on('zombie:spawn', onSpawn);
    B.on('weapon:fired', onFired);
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
    // 2부 확장: 방송탑 원정 자리(지상 마을이 생기면 옮김) · 헬기 · 백신탄
    TOWER_SITE: TOWER_SITE, PARTS: PARTS, DROP: DROP, VAM: VAM, setTowerSite: setTowerSite, partsHave: function () { var a = st(); return a ? partsHave(a) : 0; },
    dayLabel: dayLabel, carry: carry, CHAPTER: { no: 2, key: 'act2', next: 'act3' }, benchFree: function () { var a = st(); return !!(a && benchFree(a)); }, placing: function () { return placing; }, bmList: bmList, BM_MAX: BM_MAX, BM_PRICE: BM_PRICE, BUY: BUY, rushPrice: rushPrice, hasKey: function (k) { var a = st(); return !!(a && hasKey(a, k)); },
    isDark: isDark, DARK: DARK,
    areaOpen: function (k) { var a = st(); return !!(a && areaOpen(a, k)); }, flyStep: flyStep, shopItem: shopItem, vamActive: vamActive, GATE_PRICE: GATE_PRICE,
    // 시험용
    _fresh: fresh
  };
})();
