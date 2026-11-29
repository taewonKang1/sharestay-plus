// 좀비 하우스 — 지상 마을 「한빛동」 지도 정의(데이터). 엔진은 js/world.js.
// 좌표 = 게임 칸(집 지도 0..31 그대로). 마을 범위 x,y -80..111 (192×192칸 = 집 지도의 36배).
// 바람개비 4조각(북·동·남·서)은 서로 이어지지 않고 각자 집 입구 골목 2개로만 집과 닿는다 → 방향별 공격 규칙 유지.
// 집 둘레 6칸(apron 'a')은 막힌 풀밭: 요새 단계의 지도 밖 장식(고슴도치·철조망, js/r3d/fort3d.js)이 여기 놓인다.
// 입구 골목(x/y 4..6, 25..27)은 fort3d 의 '좀비 길'과 같은 자리 = 울타리 틈·문루와 이어진다.
(function () {
  'use strict';
  var DD = window.DD;
  if (!DD || !DD.World) return;

  // 차 색(0..7 은 town3d 팔레트)
  function build(c) {
    var f = c.fill, bld = c.bld, car = c.car, tree = c.tree, prop = c.prop, vend = c.vend;
    var x, y, i;
    // ---- 집 둘레 막힌 풀밭(6칸) + 입구 골목 8개
    f(-6, -6, 37, -1, 'a'); f(-6, 32, 37, 37, 'a'); f(-6, 0, -1, 31, 'a'); f(32, 0, 37, 31, 'a');
    f(4, -6, 6, -1, '='); f(25, -6, 27, -1, '=');          // 북
    f(4, 32, 6, 37, '='); f(25, 32, 27, 37, '=');          // 남
    f(-6, 4, -1, 6, '='); f(-6, 25, -1, 27, '=');          // 서
    f(32, 4, 37, 6, '='); f(32, 25, 37, 27, '=');          // 동
    c.barricade('gN', 4, -3, 6, -3, { district: 'n1', style: 'junk', under: '=' });
    c.barricade('gN', 25, -3, 27, -3, { district: 'n1', style: 'junk', under: '=' });
    c.barricade('gS', 4, 34, 6, 34, { district: 's1', style: 'junk', under: '=' });
    c.barricade('gS', 25, 34, 27, 34, { district: 's1', style: 'junk', under: '=' });
    c.barricade('gW', -3, 4, -3, 6, { district: 'w1', style: 'junk', under: '=' });
    c.barricade('gW', -3, 25, -3, 27, { district: 'w1', style: 'junk', under: '=' });
    c.barricade('gE', 34, 4, 34, 6, { district: 'e1', style: 'junk', under: '=' });
    c.barricade('gE', 34, 25, 34, 27, { district: 'e1', style: 'junk', under: '=' });

    // ================================================================ 북: 주택가 골목(n1) · 한빛초등학교(n2)
    f(-30, -10, 30, -7, '_'); f(-30, -11, 30, -11, '=');
    bld(-28, -22, -21, -13, { style: 'villa', floors: 3, name: '한빛빌라', color: 0xd9cbb4 });
    bld(-18, -21, -12, -13, { style: 'house', floors: 2, color: 0xc9b9a6, roof: 0x6b4a3a });
    f(-10, -24, -9, -12, '=');
    bld(-7, -21, -2, -14, { style: 'house', floors: 2, color: 0xe0d6c2, roof: 0x4a5a6a });
    f(0, -22, 10, -13, 'g'); f(0, -12, 10, -12, 'h'); f(5, -12, 5, -12, '=');
    bld(2, -20, 8, -16, { style: 'house', floors: 2, name: '박 할머니네', color: 0xe8dcc4, roof: 0x7a3a2a, id: 'neighbor' });
    tree(1, -21); tree(9, -21); tree(9, -15);
    f(13, -24, 14, -12, '=');
    bld(16, -22, 23, -13, { style: 'villa', floors: 4, name: '새벽빌라', color: 0xcfd6dc });
    bld(25, -21, 30, -13, { style: 'shop', floors: 2, name: '깨끗 세탁소', sign: '깨끗 세탁소', color: 0xd8d0c0 });
    bld(-58, -22, -50, -13, { style: 'villa', floors: 3, color: 0xd4c4ae });
    bld(-47, -21, -40, -13, { style: 'house', floors: 2, color: 0xcab8a0, roof: 0x5a3a2a });
    bld(-37, -22, -32, -14, { style: 'house', floors: 2, color: 0xe2d8c8, roof: 0x3a4a5a });
    f(-60, -28, 30, -25, '_'); f(-60, -24, 30, -24, '='); f(-60, -29, 30, -29, '=');
    // 2번 길 남쪽 집들(북쪽 끝): 길가 막힘
    car(-20, -8, true, 0); car(11, -10, true, 3); car(-2, -27, true, 5); car(22, -26, true, 1); car(-45, -26, true, 6);
    vend(-11, -23, 'e'); vend(15, -13, 'w');
    prop('pole', -14, -11, { solid: false }); prop('pole', 9, -11, { solid: false }); prop('pole', -40, -24, { solid: false });
    // 학교 가는 길 + 바리케이드
    f(8, -35, 11, -30, '_');
    c.barricade('bN2', 8, -32, 11, -32, { district: 'n2', style: 'tape', under: '_' });
    f(-28, -36, 30, -36, 'h'); f(8, -36, 11, -36, '=');
    f(-26, -51, 28, -37, 'd');
    f(-20, -53, 24, -52, 'p');
    bld(-18, -62, 22, -54, { style: 'school', floors: 3, name: '한빛초등학교', sign: '한빛초등학교', color: 0xe8e0d0, id: 'school' });
    bld(25, -51, 29, -46, { style: 'shed', floors: 1, name: '관리실', color: 0xb8b0a0 });
    prop('goal', -25, -45, { w: 1, h: 3 }); prop('goal', 27, -45, { w: 1, h: 3, rot: Math.PI });
    prop('podium', 0, -51, { w: 3, h: 1 });
    for (x = -24; x <= 26; x += 6) tree(x, -37, 0.9);
    // 아파트 단지
    f(-60, -65, -30, -33, 'p');
    bld(-58, -63, -50, -49, { style: 'apt', floors: 10, name: '한빛아파트 101동', sign: '101', color: 0xe6e2da });
    bld(-44, -63, -36, -49, { style: 'apt', floors: 10, name: '한빛아파트 102동', sign: '102', color: 0xe2ded4 });
    bld(-44, -43, -34, -37, { style: 'apt', floors: 6, name: '한빛아파트 103동', sign: '103', color: 0xdcd6cc });
    bld(-58, -43, -51, -36, { style: 'shop', floors: 1, name: '관리사무소', sign: '관리사무소', color: 0xc8c0b0 });
    f(-29, -45, -27, -43, '=');
    car(-48, -60, false, 2); car(-47, -56, false, 4); car(-33, -58, false, 0); car(-33, -52, false, 7); car(-48, -44, false, 1); car(-40, -46, true, 5);
    // 3부 출구: 철길 굴(닫힘)
    f(-60, -66, -30, -66, 'h');
    c.gate('exit_rail', -48, -66, -45, -66, { style: 'rail', label: '한빛역 철길 — 굳게 잠긴 철문 (아직 갈 수 없어요)' });
    c.woods(-80, -80, 111, -67, 0.12);
    c.woods(-80, -35, -61, -1, 0.3);

    // ================================================================ 동: 상가 거리(e1) · 의원·시장(e2)
    f(38, -13, 41, 30, '_'); f(42, -8, 42, 30, '=');
    bld(43, -3, 48, 3, { style: 'shop', floors: 2, name: '잠깨24', sign: '잠깨24', color: 0xf0f0ec, face: 'w', id: 'conv' });
    bld(43, 25, 48, 30, { style: 'shop', floors: 2, name: '한빛분식', sign: '한빛분식', color: 0xf2e2c8, face: 'w' });
    f(43, 5, 52, 23, 'p');
    bld(53, 3, 71, 27, { style: 'mart', floors: 2, name: '한빛마트', sign: '한빛마트', color: 0xeeeae2, face: 'w', id: 'mart' });
    vend(52, 8, 'w'); vend(52, 9, 'w'); vend(52, 19, 'w');
    prop('shelter', 43, 14, { w: 1, h: 3, face: 'w' });
    car(45, 7, false, 1); car(48, 7, false, 4); car(45, 12, false, 6); car(50, 15, false, 0); car(46, 19, false, 2); car(49, 20, false, 3);
    prop('carts', 51, 12, { w: 1, h: 2 });
    f(38, -13, 97, -10, '_'); f(38, -14, 97, -14, '='); f(43, -9, 97, -9, '=');
    car(39, 2, false, 5); car(40, 22, false, 7);
    c.barricade('bE2', 57, -14, 57, -9, { district: 'e2', style: 'cars', under: '_' });
    f(81, -65, 84, 30, '_'); f(80, -65, 80, 30, '='); f(85, -65, 85, 30, '=');
    f(80, -13, 85, -10, '_');
    bld(61, -25, 71, -17, { style: 'clinic', floors: 3, name: '우리동네 의원', sign: '우리동네 의원', color: 0xf4f4f0, id: 'clinic' });
    bld(73, -25, 78, -17, { style: 'shop', floors: 2, name: '온누리약국', sign: '온누리약국', color: 0xe8f0e8 });
    f(61, -16, 79, -15, 'p');
    f(59, -37, 79, -31, 'p');
    bld(59, -45, 79, -39, { style: 'shop', floors: 2, name: '한빛시장', sign: '한빛시장', color: 0xd8c8b0 });
    for (x = 61; x <= 77; x += 4) prop('stall', x, -34, { w: 2, h: 1 });
    vend(79, -38, 's');
    bld(87, -63, 97, -49, { style: 'apt', floors: 12, name: '한빛 센트럴', color: 0xe4e0d8 });
    bld(87, -41, 97, -27, { style: 'apt', floors: 9, color: 0xdedad2 });
    bld(87, -5, 97, 9, { style: 'apt', floors: 8, color: 0xe2ddd2 });
    bld(87, 13, 97, 27, { style: 'office', floors: 4, name: '한빛제약 영업소', sign: '한빛제약', color: 0xcfd8e0 });
    bld(73, -5, 78, 10, { style: 'shop', floors: 3, name: '모텔 새벽', sign: '모텔 새벽', color: 0xe0c8c8 });
    car(82, -30, false, 3); car(83, -2, false, 0); car(66, -12, true, 2); car(90, -12, true, 6);
    // 3부 출구: 고속도로 진입로(닫힘)
    c.gate('exit_highway', 81, -66, 84, -66, { style: 'highway', label: '고속도로 진입로 — 군 바리케이드로 막혔어요 (아직 갈 수 없어요)' });
    c.woods(98, -80, 111, 31, 0.2);

    // ================================================================ 남: 큰길·주차장(s1) · 한빛천 다리(s2)
    f(1, 38, 62, 41, '_'); f(1, 42, 62, 42, '=');
    f(14, 43, 17, 47, '_'); f(40, 43, 43, 47, '_');
    bld(1, 43, 12, 47, { style: 'shop', floors: 2, name: '한빛철물', sign: '한빛철물', color: 0xd8d0c0, face: 'n' });
    bld(19, 43, 27, 47, { style: 'house', floors: 2, color: 0xd4c8b4, roof: 0x6a4030 });
    bld(29, 43, 38, 47, { style: 'shop', floors: 2, name: '별빛 PC방', sign: '별빛 PC방', color: 0xc8ccd8, face: 'n' });
    bld(45, 43, 62, 47, { style: 'shop', floors: 3, name: '한빛상가', sign: '한빛상가', color: 0xdcd4c4, face: 'n' });
    f(1, 48, 97, 48, '='); f(1, 49, 97, 56, '_'); f(1, 57, 97, 57, '=');
    prop('shelter', 30, 48, { w: 3, h: 1, face: 's' });
    car(8, 50, true, 0, 0.3); car(22, 53, true, 4, -0.5); car(34, 50, true, 6, 0.1); car(52, 54, true, 2, 0.6); car(61, 50, true, 7, -0.2);
    car(70, 53, true, 1, 0.9); car(84, 50, true, 5, 0.2); car(92, 54, true, 3, -0.4);
    f(64, 38, 92, 47, 'p');
    prop('bus', 67, 39, { w: 6, h: 2 }); prop('bus', 67, 43, { w: 6, h: 2 }); prop('bus', 76, 39, { w: 6, h: 2 });
    f(63, 38, 63, 47, 'h');
    f(2, 58, 26, 70, 'p');
    for (y = 59; y <= 69; y += 5) for (x = 3; x <= 24; x += 3) if ((x * 3 + y) % 4 !== 1) car(x, y, false, (x + y) % 8);
    prop('booth', 25, 58, { w: 1, h: 1 });
    f(40, 58, 45, 77, '_');
    c.barricade('bS2', 40, 65, 45, 65, { district: 's2', style: 'chain', under: '_' });
    bld(50, 59, 70, 69, { style: 'office', floors: 4, name: '한빛제약 물류센터', sign: '한빛 물류', color: 0xc8d0d8 });
    bld(74, 59, 92, 69, { style: 'apt', floors: 6, color: 0xe0dace });
    vend(13, 47, 'e'); vend(39, 58, 'e');
    // 한빛천
    f(1, 72, 97, 77, 'g');
    for (x = 3; x <= 95; x += 6) if (x < 38 || x > 47) tree(x, 72, 1.1);
    f(46, 74, 103, 76, '_');
    c.gate('exit_bridge', 104, 74, 104, 76, { style: 'highway', label: '국도 다리 — 무너진 차들로 막혔어요 (아직 갈 수 없어요)' });
    f(0, 78, 111, 86, 'w');
    f(40, 78, 45, 86, 'b'); f(39, 78, 39, 86, 'h'); f(46, 78, 46, 86, 'h');
    f(1, 87, 97, 89, 'g');
    f(28, 90, 58, 98, 'p');
    bld(50, 93, 53, 96, { style: 'booth', floors: 1, name: '경비실', color: 0xd8d8d0 });
    f(1, 99, 97, 99, 'h');
    c.gate('lab_gate', 38, 99, 47, 99, { style: 'factory', label: '한빛제약 정문 — 굳게 닫혔어요' });
    // 한빛제약 본사 공장(강 건너, 3부 ICBM 표적). 그림은 act3_3d.js 가 그림(hidden), 칸만 막음. 미사일 피해 없음(armored)
    bld(28, 101, 58, 110, { style: 'factory', floors: 6, name: '한빛제약 본사 공장', id: 'factory', hidden: true, armored: true, nest: false });
    prop('flag', 33, 97, { w: 1, h: 1 }); prop('flag', 52, 97, { w: 1, h: 1 });
    c.woods(0, 100, 111, 111, 0.05);

    // ================================================================ 서: 어린이공원(w1) · 뒷산 방송탑(w2)
    f(-10, 1, -7, 67, '_'); f(-11, 1, -11, 67, '=');
    f(-35, 3, -13, 28, 'g'); f(-12, 3, -12, 28, 'h'); f(-12, 8, -12, 9, '='); f(-12, 22, -12, 23, '=');
    f(-33, 15, -13, 16, 'd'); f(-25, 4, -24, 27, 'd');
    f(-33, 4, -27, 12, 'd');
    prop('slide', -31, 6, { w: 2, h: 1 }); prop('swing', -29, 10, { w: 2, h: 1 }); prop('jungle', -33, 8, { w: 1, h: 2 });
    prop('bench', -19, 14, { w: 2, h: 1 }); prop('bench', -17, 18, { w: 2, h: 1 }); prop('bench', -30, 17, { w: 2, h: 1 });
    bld(-35, 21, -30, 27, { style: 'house', floors: 1, name: '한빛 경로당', sign: '경로당', color: 0xe8dcc8, roof: 0x3a5a3a });
    f(-33, 29, -33, 29, 'd');   // 경로당 앞 큰길로 나가는 샛길
    tree(-15, 5); tree(-17, 25); tree(-34, 19); tree(-22, 24); tree(-14, 27); tree(-20, 8); tree(-28, 20); tree(-15, 12); tree(-34, 14); tree(-21, 4);
    f(-39, 30, -12, 33, '_');
    c.barricade('bW2', -39, 30, -39, 33, { district: 'w2', style: 'gate', under: 'd' });
    bld(-35, 36, -25, 45, { style: 'villa', floors: 3, name: '언덕빌라', color: 0xd6ccbc });
    bld(-23, 36, -13, 45, { style: 'house', floors: 2, color: 0xcfc2ae, roof: 0x5a3a2a });
    bld(-35, 49, -25, 57, { style: 'house', floors: 2, color: 0xdfd4c0, roof: 0x7a4a2a });
    bld(-23, 49, -13, 59, { style: 'villa', floors: 3, color: 0xd2d8dc });
    f(-24, 34, -24, 59, '=');
    car(-9, 18, false, 2); car(-8, 40, false, 5); car(-10, 55, false, 0);
    vend(-14, 29, 's');
    // 뒷산(바위) + 등산로 + 방송탑
    f(-79, 1, -40, 111, 'R');
    f(-49, 30, -40, 33, 'd'); f(-49, 33, -46, 50, 'd'); f(-57, 47, -46, 51, 'd'); f(-57, 51, -54, 62, 'd');
    f(-63, 62, -47, 75, 'p');
    bld(-57, 67, -53, 71, { style: 'tower', floors: 2, name: '새벽 방송 탑', color: 0xc8ccd0, id: 'tower' });
    c.gate('tower_door', -56, 66, -54, 66, { style: 'door', label: '새벽 방송 탑 — 문이 잠겼어요 (2부 원정에서 열 수 있어요)' });
    prop('lookout', -49, 63, { w: 2, h: 2 });
    prop('bench', -61, 73, { w: 2, h: 1 });
    vend(-62, 63, 'e');
    c.woods(-38, 60, -12, 111, 0.3);
    c.woods(-79, 1, -40, 111, 0.06);
    c.autoLamps = true;
  }

  DD.World.define({
    id: 'hanbit',
    name: '한빛동',
    bounds: [-80, -80, 111, 111],
    regions: [
      { side: 'n', rect: [-80, -80, 31, -1] },
      { side: 'e', rect: [32, -80, 111, 31] },
      { side: 's', rect: [0, 32, 111, 111] },
      { side: 'w', rect: [-80, 0, -1, 111] }
    ],
    items: { cutter: '절단기', keys: '열쇠꾸러미' },
    // tier 1 = 가까운 구역(집 입구 골목), 2 = 먼 구역(가까운 구역 안 바리케이드)
    districts: [
      { id: 'n1', name: '주택가 골목', side: 'n', tier: 1, day: 4, cost: 400, rects: [[-62, -30, 30, -7], [4, -6, 6, -1], [25, -6, 27, -1]], label: [-30, -26, 30, -8],
        blurb: '이웃집과 빌라가 모인 골목. 박 할머니네가 보여요',
        spawns: [[-6, -9], [14, -20]], sleepers: [['z_slow', -24, -9], ['z_slow', 8, -14], ['z_slow', -10, -20]],
        daily: [[-26, -11], [12, -9], [-9, -18], [0, -26], [-44, -24]], dailyAmmo: ['a_rifle', 30] },
      { id: 'e1', name: '상가 거리', side: 'e', tier: 1, day: 5, cost: 700, rects: [[38, -14, 56, 31], [57, -8, 72, 31], [32, 4, 37, 6], [32, 25, 37, 27]], label: [38, -12, 72, 30],
        blurb: '편의점 「잠깨24」과 한빛마트 정문. 자판기마다 NIGHT ON 이에요',
        spawns: [[39, -11], [48, 18]], sleepers: [['z_slow', 46, 10], ['z_slow', 42, 20], ['z_runner', 50, 22]],
        daily: [[42, -6], [44, 9], [51, 21], [40, 28], [47, -12]], dailyAmmo: ['a_shotgun', 12] },
      { id: 'w1', name: '어린이공원', side: 'w', tier: 1, day: 6, cost: 900, rects: [[-38, 1, -7, 111], [-6, 4, -1, 6], [-6, 25, -1, 27]], label: [-35, 3, -8, 28],
        blurb: '미끄럼틀과 그네가 그대로예요. 경로당도 있어요',
        spawns: [[-9, 37], [-16, 9]], sleepers: [['z_slow', -26, 9], ['z_slow', -18, 16], ['z_slow', -28, 24]],
        daily: [[-14, 16], [-28, 26], [-9, 30], [-24, 40], [-20, 31]], dailyAmmo: ['a_rifle', 30] },
      { id: 's1', name: '큰길·주차장', side: 's', tier: 1, day: 7, cost: 1200, rects: [[1, 38, 111, 64], [1, 65, 39, 71], [46, 65, 111, 71], [4, 32, 6, 37], [25, 32, 27, 37]], label: [1, 38, 97, 66],
        blurb: '4차선 한빛로와 공영 주차장. 버려진 차가 가득해요',
        spawns: [[40, 40], [15, 46]], sleepers: [['z_slow', 18, 62], ['z_slow', 34, 51], ['z_tank', 78, 45]],
        daily: [[10, 61], [24, 69], [36, 48], [70, 46], [58, 40]], dailyAmmo: ['a_rifle', 40] },
      { id: 'n2', name: '한빛초등학교', side: 'n', tier: 2, day: 9, cost: 2000, need: 'n1', rects: [[-62, -80, 30, -31]], label: [-26, -51, 28, -37],
        blurb: '운동장 너머 학교와 아파트 단지. 관리실을 찾아보세요',
        spawns: [[10, -44]], sleepers: [['z_slow', -18, -40], ['z_runner', 4, -48], ['z_slow', -40, -36], ['z_tank', 22, -44]],
        daily: [[-12, -46], [18, -40], [-46, -46], [-32, -56], [20, -52]], dailyAmmo: ['a_shotgun', 16] },
      { id: 'e2', name: '의원·시장', side: 'e', tier: 2, day: 10, cost: 2500, need: 'e1', rects: [[58, -80, 111, -9], [72, -8, 111, 31]], label: [58, -45, 97, -15],
        blurb: '우리동네 의원과 한빛시장. 북쪽 끝은 고속도로 진입로예요',
        spawns: [[62, -12]], sleepers: [['z_slow', 64, -16], ['z_runner', 68, -33], ['z_runner', 82, -22], ['z_splatter', 76, -16]],
        daily: [[63, -32], [78, -32], [80, -50], [84, 12], [70, -12]], dailyAmmo: ['a_sniper', 6] },
      { id: 'w2', name: '뒷산 방송탑', side: 'w', tier: 2, day: 12, cost: 3500, need: 'w1', tool: 'keys', toolHint: '한빛초등학교 관리실', rects: [[-80, 1, -39, 111]], label: [-63, 40, -40, 75],
        blurb: '등산로 끝 언덕 위에 새벽 방송 탑이 서 있어요',
        spawns: [[-46, 31]], sleepers: [['z_tank', -47, 45], ['z_runner', -55, 56], ['z_slow', -52, 66], ['z_slow', -58, 72]],
        daily: [[-44, 31], [-48, 40], [-56, 49], [-50, 72], [-62, 68]], dailyAmmo: ['a_rifle', 60] },
      { id: 's2', name: '한빛천 다리', side: 's', tier: 2, day: 14, cost: 4500, need: 's1', tool: 'cutter', toolHint: '공영 주차장', rects: [[40, 65, 45, 71], [1, 72, 111, 111]], label: [1, 72, 97, 98],
        blurb: '둑방과 다리 건너 한빛제약 정문. 굴뚝이 밤새 연기를 뿜어요',
        spawns: [[42, 70]], sleepers: [['z_tank', 42, 88], ['z_tank', 30, 92], ['z_runner', 20, 75], ['z_slow', 56, 91]],
        daily: [[10, 75], [60, 75], [34, 88], [56, 96], [80, 88]], dailyAmmo: ['a_rocket', 2] }
    ],
    // 한 번뿐인 보급 상자
    loot: [
      { id: 'L_n1a', district: 'n1', x: 8, y: -14, coins: 250 },
      { id: 'L_n1b', district: 'n1', x: -10, y: -22, ammo: { a_rifle: 60 } },
      { id: 'L_n1c', district: 'n1', x: -24, y: -11, coins: 150 },
      { id: 'L_e1a', district: 'e1', x: 42, y: 0, coins: 250 },
      { id: 'L_e1b', district: 'e1', x: 48, y: 10, ammo: { a_rifle: 60 } },
      { id: 'L_e1c', district: 'e1', x: 42, y: 20, coins: 200, ammo: { a_shotgun: 12 } },
      { id: 'L_w1a', district: 'w1', x: -25, y: 8, coins: 300 },
      { id: 'L_w1b', district: 'w1', x: -28, y: 25, ammo: { a_shotgun: 16 } },
      { id: 'L_w1c', district: 'w1', x: -18, y: 16, coins: 250 },
      { id: 'L_s1a', district: 's1', x: 20, y: 65, coins: 200, item: 'cutter', itemUse: '한빛천 다리 쇠사슬을 끊을 수 있어요' },
      { id: 'L_s1b', district: 's1', x: 35, y: 52, coins: 400 },
      { id: 'L_s1c', district: 's1', x: 80, y: 42, ammo: { a_rocket: 3 } },
      { id: 'L_n2a', district: 'n2', x: -20, y: -40, coins: 600 },
      { id: 'L_n2b', district: 'n2', x: 0, y: -52, ammo: { a_shotgun: 24 } },
      { id: 'L_n2c', district: 'n2', x: -40, y: -34, coins: 500 },
      { id: 'L_n2k', district: 'n2', x: 24, y: -48, item: 'keys', itemUse: '뒷산 등산로 철문을 열 수 있어요' },
      { id: 'L_e2a', district: 'e2', x: 65, y: -16, coins: 800 },
      { id: 'L_e2b', district: 'e2', x: 66, y: -32, coins: 600 },
      { id: 'L_e2c', district: 'e2', x: 75, y: -16, ammo: { a_sniper: 10 } },
      { id: 'L_w2a', district: 'w2', x: -50, y: 64, coins: 1200 },
      { id: 'L_w2b', district: 'w2', x: -48, y: 45, ammo: { a_rifle: 80 } },
      { id: 'L_w2c', district: 'w2', x: -60, y: 72, coins: 800 },
      { id: 'L_s2a', district: 's2', x: 35, y: 95, coins: 1500 },
      { id: 'L_s2b', district: 's2', x: 20, y: 74, coins: 600 },
      { id: 'L_s2c', district: 's2', x: 48, y: 88, ammo: { a_sniper: 10, a_rocket: 3 } }
    ],
    // 기록(주우면 카드, 지도에서 다시 읽기)
    notes: [
      { id: 'w_n1a', district: 'n1', x: 3, y: -14, title: '박 할머니의 쪽지',
        text: '현우네 손주 보렴. 밤마다 너희 마당에 발소리가 많더구나. 나는 지하실 문 잠그고 잘 지낸다. 김치는 냉장고에 있다.' },
      { id: 'w_n1b', district: 'n1', x: -12, y: -11, title: '반상회 포스터',
        text: '【반상회】 한빛제약 「NIGHT ON」 무료 시음회! 많이 와 주세요. (시음회 다음 날부터 반상회는 무기한 연기되었습니다)' },
      { id: 'w_e1a', district: 'e1', x: 46, y: 6, title: '한빛마트 전단',
        text: '오늘만 특가! 「NIGHT ON」 1+1 — 야근도, 시험도, 밤샘도 거뜬! ※ 반품 문의는 받지 않습니다.' },
      { id: 'w_e1b', district: 'e1', x: 42, y: 16, title: '버스 정류장 안내문',
        text: '【운행 중단】 한빛운수 7번 버스는 기사님들이 잠을 못 자서 당분간 쉽니다. 걸어서 귀가하세요.' },
      { id: 'w_w1a', district: 'w1', x: -28, y: 5, title: '놀이터 낙서',
        text: '(크레용 글씨) 우리 아빠는 밤에 안 자고 공원을 빙빙 돌아요. 아빠 업어 주세요. 그러면 잘 거예요.' },
      { id: 'w_w1b', district: 'w1', x: -29, y: 24, title: '경로당 회의록',
        text: '화투는 낮에만. 밤에 문 두드리는 사람은 열어 주지 말 것. 도 박사네 손주가 그 집을 지킨다니 든든하다.' },
      { id: 'w_s1a', district: 's1', x: 25, y: 48, title: '교통 통제 안내',
        text: '한빛로 전 구간 통제 — 「한빛제약 회수반」 차량 외 통행 금지. 노란 옷 입은 사람이 다가오면 길을 비켜 주세요.' },
      { id: 'w_s1b', district: 's1', x: 60, y: 52, title: '블랙박스 메모',
        text: '새벽 3시. 사람들이 줄지어 다리 쪽으로 걸어간다. 경적을 울려도 아무도 안 돌아본다. 차는 두고 간다.' },
      { id: 'w_n2a', district: 'n2', x: 5, y: -52, title: '가정통신문',
        text: '학부모님께. 아이가 밤에 잠을 안 자고 운동장을 걷는다면… 학교에 보내지 마세요. 교문은 잠급니다. — 교감' },
      { id: 'w_n2b', district: 'n2', x: -47, y: -46, title: '경비 아저씨 일지',
        text: '사흘째. 주민들이 밤새 주차장을 돈다. 다들 「NIGHT ON」 상자를 들고 있다. 나는 커피만 마셨다. 다행이다.' },
      { id: 'w_e2a', district: 'e2', x: 63, y: -15, title: '의원 진료 기록',
        text: '공통 증상: 불면, 눈 반짝임, 밤마다 한빛제약 쪽으로 걸음. 수면제 효과 없음. 그런데 나도 사흘째 졸리지 않다…?' },
      { id: 'w_e2b', district: 'e2', x: 70, y: -33, title: '상인회 공지',
        text: '밤 장사 금지! 손님이 계산은 안 하고 가게 안을 계속 걷기만 함. 낮에만 여세요. 문 꼭 닫으세요.' },
      { id: 'w_w2a', district: 'w2', x: -58, y: 64, title: '방송탑 관리 일지',
        text: '송신기 정상, 비상 전원 있음. 누군가 꼭대기에서 마을 전체에 무언가를 뿌릴 수 있다면… 백신이면 좋겠다.' },
      { id: 'w_w2b', district: 'w2', x: -47, y: 36, title: '등산객의 쪽지',
        text: '정상에서 보니 마을 불은 다 꺼졌는데 한빛제약 굴뚝만 밤새 연기를 뿜는다. 저 공장만 깨어 있다.' },
      { id: 'w_s2a', district: 's2', x: 43, y: 97, title: '한빛제약 정문 공고',
        text: '본사는 「프로젝트 불면」과 무관합니다. 정문은 당분간 닫습니다. 회수반이 모든 캔을 거둬 갑니다. 마시지 마세요(이제 와서).' },
      { id: 'w_s2b', district: 's2', x: 15, y: 75, title: '낚시꾼의 쪽지',
        text: '한빛천 물고기가 밤새 안 자고 뛴다. 공장 배수구에서 초록 물이 흘러나온다. 낚시는 내일 그만둔다.' }
    ],
    // 다른 이야기(2부·3부)가 걸 수 있는 지상 장소. gate = 잠긴 문 id(DD.World.setGate 로 엶)
    places: {
      neighbor: { x: 5, y: -17, district: 'n1', label: '박 할머니네' },
      conv: { x: 45, y: 0, district: 'e1', label: '잠깨24' },
      mart: { x: 62, y: 15, district: 'e1', label: '한빛마트' },
      busstop: { x: 43, y: 15, district: 'e1', label: '버스 정류장' },
      park: { x: -24, y: 15, district: 'w1', label: '어린이공원' },
      parking: { x: 14, y: 64, district: 's1', label: '공영 주차장' },
      school: { x: 2, y: -58, district: 'n2', label: '한빛초등학교' },
      clinic: { x: 66, y: -21, district: 'e2', label: '우리동네 의원' },
      market: { x: 69, y: -34, district: 'e2', label: '한빛시장' },
      tower: { x: -55, y: 69, district: 'w2', label: '새벽 방송 탑', gate: 'tower_door' },
      bridge: { x: 42, y: 82, district: 's2', label: '한빛천 다리' },
      lab_gate: { x: 42, y: 99, district: 's2', label: '한빛제약 정문', gate: 'lab_gate', exit: true },
      exit_highway: { x: 82, y: -66, district: 'e2', label: '고속도로', gate: 'exit_highway', exit: true },
      exit_rail: { x: -46, y: -66, district: 'n2', label: '한빛역 철길', gate: 'exit_rail', exit: true },
      exit_bridge: { x: 104, y: 75, district: 's2', label: '국도 다리', gate: 'exit_bridge', exit: true }
    },
    // 원경(그림만): 마을 밖 멀리 보이는 것
    // 들어갈 수 있는 1층(world.js buildRooms): rect 는 bld 와 같은 칸. 문은 길 쪽 벽 가운데(face 먼저)
    rooms: [
      { id: 'neighbor', kind: 'house', rect: [2, -20, 8, -16], name: '박 할머니네', face: 's', loot: { coins: 300 },
        note: { title: '박 할머니의 메모', text: '지하실 보일러실 문은 옆집 하수 통로랑 이어져 있단다. 밤엔 꼭 잠가라. 냄새나는 손님이 올라온다니까.' } },
      { id: 'laundry', kind: 'laundry', rect: [25, -21, 30, -13], name: '깨끗 세탁소', loot: { coins: 250 }, prize: { coins: 100000000, label: '🎟 1억 원 당첨 복권! 세탁기 뒤에 꽂혀 있었어요' }, sleepers: [['z_slow', 1, 1]] },
      { id: 'shed', kind: 'shed', rect: [25, -51, 29, -46], name: '관리실', loot: { ammo: { a_rifle: 40 } } },
      { id: 'conv', kind: 'conv', rect: [43, -3, 48, 3], name: '잠깨24', face: 'w', loot: { coins: 350 },
        note: { title: '편의점 알바 일지', text: '「NIGHT ON」 또 다 팔림. 사장님 말로는 한빛제약 트럭이 새벽마다 채워 준대. 근데 마신 손님들 눈이 왜 다 빨갛지?' } },
      { id: 'mart', kind: 'mart', rect: [53, 3, 71, 27], name: '한빛마트', face: 'w', loot: { coins: 600, ammo: { a_shotgun: 16 } }, sleepers: [['z_slow', -3, 4], ['z_runner', 5, -6]] },
      { id: 'clinic', kind: 'clinic', rect: [61, -25, 71, -17], name: '우리동네 의원', loot: { coins: 500 } },
      { id: 'hardware', kind: 'hardware', rect: [1, 43, 12, 47], name: '한빛철물', face: 'n', loot: { coins: 400, ammo: { a_rifle: 40 } } },
      { id: 'logi', kind: 'logi', rect: [50, 59, 70, 69], name: '한빛제약 물류센터', loot: { coins: 800 }, sleepers: [['z_hazmat', 3, 1], ['z_slow', -4, -2]],
        note: { title: '물류센터 화물 승강기 안내', text: '화물 승강기 B3 → 연구동 직통. 「관계자 외 탑승 금지」 아래에 누가 크레용으로 「진짜 금지」라고 써 놨다.' } },
      { id: 'senior', kind: 'senior', rect: [-35, 21, -30, 27], name: '한빛 경로당', loot: { coins: 300 } },
      { id: 'tower', kind: 'tower', rect: [-57, 67, -53, 71], name: '새벽 방송 탑 송출실', face: 's' }
    ],
    // 지하(2부 32×32 지하 격자) 통로 끝 ↔ 지상 건물 안. under = 지하 격자 칸, room = 위 rooms id. 3부는 여기 줄을 더하면 됨
    links: [
      { id: 'lk_n', tun: 'n', under: [15, 2], room: 'neighbor', name: '박 할머니네 지하실 계단' },
      { id: 'lk_e', tun: 'e', under: [29, 12], room: 'mart', name: '한빛마트 창고 사다리' },
      { id: 'lk_s', tun: 's', under: [18, 30], room: 'logi', name: '한빛제약 화물 승강기' },
      { id: 'lk_w', tun: 'w', under: [2, 7], room: 'tower', name: '방송 탑 지하 계단' }
    ],
    // 2부 방송탑 원정을 지상 탑 광장(w2)으로 옮긴다: DD.Act2.setTowerSite(이 표). 송신 제어반 = 탑 서쪽 벽(막힌 칸)
    act2Tower: { fl: 0, name: '새벽 방송 탑', console: { x: -57, y: 69, r: 1.35 },
      parts: { ant1: [-55, 58], ant2: [-62, 74], ant3: [-48, 68] }, spawns: [[-55, 59], [-47, 75]],
      sleepers: [['z_hazmat', -60.5, 65.5], ['z_lab', -49.5, 70.5], ['z_slow', -55.5, 60.5]],
      rect: [-63, 62, -47, 75], reg: [-64, 56, -44, 76], district: 'w2' },
    skyline: { chimneys: [[30, 118], [52, 116], [64, 121]], highway: [[60, -90], [130, -60]], city: true },
    build: build
  });
})();
