/* 밸런스: 1일차 초보 생존, 15일차까지 완만한 상승, 이후 무한 모드. 웨이브는 spawn.* 참고 */
(function () {
  'use strict';

  window.DD = window.DD || {};

  // dmgHeart: 금고(H) 공격력(경제의 heartDmgMul 이 추가로 곱해짐). speed: 칸/초, aggro: 플레이어를 쫓기 시작하는 거리(칸), atkRate: 공격 간격(초)
  // siege: 공성형 — 플레이어를 쫓지 않고(붙으면 때림) 벽·계단·금고로만 간다
  var zombies = {
    z_slow: {
      name: '슬로우 짐', hp: 30, speed: 0.75, dmgHouse: 8, dmgHeart: 8, dmgPlayer: 8,
      reward: 15, isBoss: false, size: 1, atkRate: 1.5, aggro: 7,
      desc: '느릿느릿 걷는 평범한 이웃. 권총 3발이면 쓰러져요',
      icon: 'zombie_z_slow_0'
    },
    z_runner: {
      name: '러너 로이', hp: 22, speed: 1.85, dmgHouse: 6, dmgHeart: 6, dmgPlayer: 10,
      reward: 22, isBoss: false, size: 1, atkRate: 1.0, aggro: 10,
      desc: '운동화 신은 빠른 좀비. 지그재그로 달려와 사람을 노려요',
      icon: 'zombie_z_runner_0'
    },
    z_tank: {
      name: '탱커 톰', hp: 150, speed: 0.55, dmgHouse: 32, dmgHeart: 14, dmgPlayer: 22,
      reward: 45, isBoss: false, size: 1.2, atkRate: 2.2, aggro: 5, slowResist: 0.5, siege: true,
      desc: '두꺼운 코트를 입은 거구. 느리지만 벽을 한 번에 크게 부숴요',
      icon: 'zombie_z_tank_0'
    },
    z_splatter: {
      name: '스플래터', hp: 40, speed: 1.05, dmgHouse: 8, dmgHeart: 8, dmgPlayer: 8,
      reward: 30, isBoss: false, size: 1, atkRate: 1.5, aggro: 7,
      splash: { r: 1.7, dmgPlayer: 18, dmgHouse: 45 },
      desc: '점액이 가득한 좀비. 터지면 주변에 산성 점액이 튀어요 — 멀리서 쏘세요',
      icon: 'zombie_z_splatter_0'
    },
    z_remote: {
      name: '리모컨 리', hp: 45, speed: 0.85, dmgHouse: 10, dmgHeart: 8, dmgPlayer: 10,
      reward: 40, isBoss: false, size: 1, atkRate: 1.6, aggro: 9,
      ranged: { range: 6, cd: 2.6, dmg: 9, speed: 5.5 },
      desc: '리모컨을 든 좀비. 떨어진 곳에서 초록 침을 뱉어요',
      icon: 'zombie_z_remote_0'
    },
    z_sparkle: {
      name: '반짝이 베티', hp: 35, speed: 1.5, dmgHouse: 8, dmgHeart: 6, dmgPlayer: 6,
      reward: 50, isBoss: false, size: 1, atkRate: 1.0, aggro: 7,
      blink: { every: 4.5, dur: 1.6, speedMul: 1.7, dmgTaken: 0.5 },
      desc: '반짝이 옷의 좀비. 주기적으로 흐려지며 빨라져요 — 보일 때 쏘세요',
      icon: 'zombie_z_sparkle_0'
    },
    z_boss_grant: {
      name: '거인 그랜트', hp: 1400, speed: 0.7, dmgHouse: 60, dmgHeart: 30, dmgPlayer: 25,
      reward: 500, isBoss: true, size: 1.6, atkRate: 1.8, aggro: 4, siege: true,
      slam: { every: 5, windup: 0.9, r: 2.2, dmgHouse: 90, dmgPlayer: 25 },
      desc: '거대한 좀비. 땅을 내리쳐 주변 벽을 한꺼번에 부숴요',
      icon: 'boss_z_boss_grant_0'
    },
    z_boss_demon: {
      name: '스피드 데몬', hp: 1000, speed: 1.6, dmgHouse: 18, dmgHeart: 16, dmgPlayer: 20,
      reward: 450, isBoss: true, size: 1.2, atkRate: 1.2, aggro: 10,
      dash: { every: 6, windup: 0.7, dur: 1.1, speedMul: 3 },
      desc: '바이크 헬멧의 빠른 보스. 잠깐 멈췄다가 돌진해요. 쓰러지면 좀비 4마리가 나와요',
      icon: 'boss_z_boss_demon_0'
    },
    z_boss_hybrid: {
      name: '하이브리드', hp: 2400, speed: 0.95, dmgHouse: 50, dmgHeart: 30, dmgPlayer: 30,
      reward: 1000, isBoss: true, size: 1.6, atkRate: 1.6, aggro: 6, siege: true,
      slam: { every: 6, windup: 0.9, r: 2.4, dmgHouse: 80, dmgPlayer: 25 },
      summon: { every: 18, type: 'z_runner', n: 2 },
      desc: '그랜트의 몸 + 데몬의 부하들. 터렛을 잠시 느리게 만들어요',
      icon: 'boss_z_boss_hybrid_0'
    }
  };

  // 총: 실제 총기 이름과 실제에 가까운 상대 성능(연사 RPM·탄창·장전·거리별 피해·퍼짐·반동). id 는 예전 그대로(저장 호환).
  // rof = 발/초(RPM/60, 반자동·볼트액션은 실전 사격 속도), spread = 상점·파츠용 예전 퍼짐 값(파츠 % 보정의 기준).
  // acc: 명중 모델(도, 반각) — base 첫 발 퍼짐, perShot 연사할 때마다 더해지는 퍼짐, max 최대, decay 쉬면 줄어드는 속도(도/초), move 움직일 때 배수.
  // falloff: near 칸까지 100%, far 칸에서 min 배(그 사이 직선), 총알은 far 칸까지 날아감.
  // recoil.pattern: 연사 n 번째 발마다 시점이 움직이는 양 [좌우, 위](도, 패턴 끝나면 마지막 3발 반복), recover: 쉬면 돌아오는 빠르기(1/초).
  // 참고(아이디어만, 코드 복사 없음): 퍼짐 누적·감소와 발마다 반동 패턴 — COBRA-FPS-Feelkit(MIT, github.com/WynnSystems907/COBRA-FPS-Feelkit) weapon_config.gd 의 구조,
  //   거리별 피해 감소 개념 — 일반적인 FPS 의 near/far 선형 감쇠. 수치는 공개된 총기 제원(RPM·탄창)에서 상대값으로 잡음.
  var guns = {
    g_pistol: {
      name: '글록 17', real: '9×19mm 반자동 권총', kind: 'pistol', ammo: 'a_pistol', dmg: 10,
      pellets: 1, rof: 4, rpm: 240, mag: 17, reload: 1.6, spread: 5, range: 12,
      acc: { base: 1.0, perShot: 0.45, max: 2.4, decay: 7, move: 0.6 },
      falloff: { near: 12, far: 25, min: 0.45 },
      recoil: { pattern: [[0, 0.7], [0.15, 0.6], [-0.15, 0.6]], recover: 9 },
      price: 0, unlockDay: 1,
      desc: '시작 무기. 9mm 반자동, 10피해, 탄창 17, 무제한 탄약',
      icon: 'weapon_g_pistol'
    },
    g_smg: {
      name: 'MP5', real: '9×19mm 기관단총 · 800RPM', kind: 'smg', ammo: 'a_rifle', dmg: 7.5,
      pellets: 1, rof: 13, rpm: 780, mag: 30, reload: 2.2, spread: 12, range: 14,
      acc: { base: 1.6, perShot: 0.3, max: 5.6, decay: 9, move: 0.4 },
      falloff: { near: 14, far: 28, min: 0.4 },
      recoil: { pattern: [[0, 0.35], [0.1, 0.3], [-0.12, 0.3], [0.12, 0.25], [-0.1, 0.25], [0.08, 0.2]], recover: 10 },
      price: 400, unlockDay: 2,
      desc: '기관단총. 7.5피해, 780발/분, 탄창 30, 400코인',
      icon: 'weapon_g_smg'
    },
    g_shotgun: {
      name: '레밍턴 870', real: '12게이지 펌프 산탄총 · 00벅 8알', kind: 'shotgun', ammo: 'a_shotgun', dmg: 6,
      pellets: 8, rof: 1.25, rpm: 75, mag: 6, reload: 3.0, spread: 40, range: 6,
      acc: { base: 4.2, perShot: 0, max: 4.2, decay: 0, move: 0.2 },
      falloff: { near: 6, far: 12, min: 0.3 },
      recoil: { pattern: [[0, 3.0]], recover: 6 },
      price: 600, unlockDay: 3,
      desc: '펌프 산탄총. 6x8피해, 75발/분, 한 발씩 장전, 600코인',
      icon: 'weapon_g_shotgun'
    },
    g_assault: {
      name: 'AK-47', real: '7.62×39mm 돌격소총 · 600RPM', kind: 'assault', ammo: 'a_rifle', dmg: 9,
      pellets: 1, rof: 10, rpm: 600, mag: 30, reload: 2.4, spread: 10, range: 24,
      acc: { base: 1.3, perShot: 0.3, max: 4.8, decay: 7, move: 0.6 },
      falloff: { near: 24, far: 48, min: 0.55 },
      recoil: { pattern: [[0, 0.55], [0.05, 0.6], [-0.05, 0.6], [0.1, 0.55], [0.2, 0.45], [0.3, 0.35], [-0.35, 0.3], [-0.3, 0.25], [0.35, 0.25]], recover: 8 },
      price: 1000, unlockDay: 4,
      desc: '돌격소총. 9피해, 600발/분, 탄창 30, 위로 튀는 반동, 1000코인',
      icon: 'weapon_g_assault'
    },
    g_sniper: {
      name: 'AWM', real: '.338 라푸아 매그넘 볼트액션 저격총', kind: 'sniper', ammo: 'a_sniper', dmg: 75,
      pellets: 1, rof: 0.8, rpm: 48, mag: 5, reload: 3.3, spread: 1, range: 70,
      acc: { base: 0.15, perShot: 0, max: 0.15, decay: 0, move: 6 },
      falloff: { near: 70, far: 100, min: 0.9 },
      recoil: { pattern: [[0, 3.5]], recover: 4 },
      price: 1800, unlockDay: 5,
      desc: '저격총. 75피해, 볼트액션 48발/분, 탄창 5, 2마리 관통, 1800코인',
      icon: 'weapon_g_sniper'
    },
    g_rocket: {
      name: 'RPG-7', real: '대전차 로켓 발사기 (유도 개조)', kind: 'rocket', ammo: 'a_rocket', dmg: 40,
      pellets: 1, rof: 0.5, mag: 4, reload: 3.5, spread: 0, range: 30,
      price: 2500, unlockDay: 6,
      desc: '유도 로켓. 조준선 근처 좀비를 따라가 터짐, 40폭발피해, 탄창 4, 2500코인',
      icon: 'weapon_g_rocket'
    }
  };

  var ammo = {
    a_pistol: {
      name: '권총탄', price: 0, packSize: 10, guns: ['g_pistol'],
      effect: null, unlockDay: 1,
      desc: '권총 전용. 무제한 제공',
      icon: 'icon_a_pistol'
    },
    a_rifle: {
      name: '소총탄', price: 40, packSize: 30, guns: ['g_smg', 'g_assault'],
      effect: null, unlockDay: 2,
      desc: '소총탄. 30발 40코인',
      icon: 'icon_a_rifle'
    },
    a_shotgun: {
      name: '산탄', price: 60, packSize: 12, guns: ['g_shotgun'],
      effect: null, unlockDay: 3,
      desc: '산탄. 12발 60코인',
      icon: 'icon_a_shotgun'
    },
    a_sniper: {
      name: '저격탄', price: 120, packSize: 10, guns: ['g_sniper'],
      effect: null, unlockDay: 5,
      desc: '저격탄. 10발 120코인',
      icon: 'icon_a_sniper'
    },
    a_rocket: {
      name: 'RPG 로켓탄', price: 120, packSize: 4, guns: ['g_rocket'],
      effect: null, splash: { r: 2, dmg: 20 }, unlockDay: 6,
      desc: 'RPG-7 전용 로켓탄. 폭발 반경 2칸, 4발 120코인',
      icon: 'icon_a_rocket'
    },
    a_sticky: {
      name: '끈끈이탄', price: 100, packSize: 10, guns: 'all',
      effect: { slow: { mul: 0.5, t: 2 } }, unlockDay: 10,
      desc: '전 무기. 적 2초간 50% 슬로우, 10발 100코인',
      icon: 'icon_a_sticky'
    },
    a_freeze: {
      name: '빙결탄', price: 150, packSize: 10, guns: 'all',
      effect: { freeze: { t: 1 } }, unlockDay: 10,
      desc: '전 무기. 적 1초 정지, 10발 150코인',
      icon: 'icon_a_freeze'
    },
    a_piercing: {
      name: '관통탄', price: 130, packSize: 10, guns: ['g_assault', 'g_sniper'],
      effect: { pierce: 3 }, unlockDay: 10,
      desc: '소총/저격. 직선 3마리 관통, 10발 130코인',
      icon: 'icon_a_piercing'
    }
  };

  var mags = {
    m_ext_mag: {
      name: '확장 탄창', families: ['pistol', 'assault'], capMul: 1.5,
      price: 200, unlockDay: 4,
      desc: '권총/소총. 탄창 +50%, 200코인',
      icon: 'icon_m_ext_mag'
    },
    m_drum_mag: {
      name: '드럼 탄창', families: ['smg', 'shotgun'], capMul: 2.0,
      price: 350, unlockDay: 4,
      desc: '기관단총/샷건. 탄창 +100%, 350코인',
      icon: 'icon_m_drum_mag'
    },
    m_adv_mag: {
      name: '고급 탄창', families: ['sniper', 'rocket'], capMul: 1.25,
      price: 500, unlockDay: 12,
      desc: '저격/유탄. 탄창 +25%, 500코인',
      icon: 'icon_m_adv_mag'
    }
  };

  var parts = {
    p_scope: {
      name: '조준경', slot: 'optic',
      mods: { spread: -0.05, range: 2, rof: 0, reload: 0, move: 0 },
      price: 300, unlockDay: 4,
      desc: '광학. 퍼짐 -5%, 사거리 +2, 300코인',
      icon: 'icon_p_scope'
    },
    p_laser: {
      name: '레이저 사이트', slot: 'optic',
      mods: { spread: -0.10, range: 0, rof: -0.05, reload: 0, move: 0 },
      price: 450, unlockDay: 4,
      desc: '광학. 퍼짐 -10%, 연사력 -5%, 450코인',
      icon: 'icon_p_laser'
    },
    p_grip: {
      name: '손잡이', slot: 'grip',
      mods: { spread: -0.03, range: 0, rof: 0, reload: -0.10, move: 0 },
      price: 250, unlockDay: 4,
      desc: '그립. 장전 -10%, 퍼짐 -3%, 250코인',
      icon: 'icon_p_grip'
    },
    p_stock: {
      name: '개머리판', slot: 'stock',
      mods: { spread: -0.05, range: 0, rof: 0, reload: 0, move: -0.05 },
      price: 400, unlockDay: 4,
      desc: '스톡. 퍼짐 -5%, 이동 -5%, 400코인',
      icon: 'icon_p_stock'
    },
    p_muzzle: {
      name: '총구 보정기', slot: 'muzzle',
      mods: { spread: -0.08, range: 0, rof: 0.05, reload: 0, move: 0 },
      price: 500, unlockDay: 4,
      desc: '마그. 퍼짐 -8%, 연사력 +5%, 500코인',
      icon: 'icon_p_muzzle'
    },
    p_fast_reload: {
      name: '빠른 장전 장치', slot: 'mech',
      mods: { spread: 0, range: 0, rof: 0, reload: -0.20, move: 0 },
      price: 600, unlockDay: 4,
      desc: '메카닉. 장전 -20%, 600코인',
      icon: 'icon_p_fast_reload'
    }
  };

  // 전설(OP) 파츠: 일부러 밸런스를 깨는 후반 목표. 총마다 초대용량 탄창 + 2가지. 사면 그 총에 늘 적용(장착 불필요, 저장됨).
  // 가격 = 20라운드(낮+밤 20번) 치 수입. 1라운드 수입 I(d) 는 봇 측정(터렛만·직접 사격 평균): I(11)≈3,500, I(13)≈4,200, I(16)≈6,500
  //   → 탄창(11일차) 20×3,500 = 70,000 · 1단계(13일차) 20×4,200 ≈ 85,000 · 2단계(16일차, 무한 모드) 20×6,500 = 130,000
  // op 효과 키: mag(탄창 수 고정), dmgMul, rofMul, reloadMul, pellets, pierce(+관통), pierceKeep(관통 뒤 피해 유지 비율),
  //   wallPierce(벽 관통), noFalloff, steady(반동·퍼짐 제거, 남는 퍼짐 배수), twin(로켓 2발), cluster(자탄 n발)
  var OP_TIER = { mag: { day: 11, price: 70000 }, a: { day: 13, price: 85000 }, b: { day: 16, price: 130000 } };
  var opParts = {
    o_pistol_drum: { gun: 'g_pistol', tier: 'mag', name: '100발 드럼 탄창', real: 'KCI 9mm 100연발 드럼', op: { mag: 100 },
      fx: '탄창 17 → 100' },
    o_pistol_ap: { gun: 'g_pistol', tier: 'a', name: '9mm +P+ 철갑탄', real: '텅스텐 심 고압탄', op: { dmgMul: 2.5, pierce: 3, pierceKeep: 0.9, noFalloff: true },
      fx: '피해 ×2.5 · 4마리 관통 · 거리 감쇠 없음' },
    o_pistol_g18: { gun: 'g_pistol', tier: 'b', name: '글록 18 연사 개조', real: '셀렉터 교체 · 1200RPM 기관권총', op: { rofMul: 5, reloadMul: 0.5, steady: 0.5 },
      fx: '연사 240 → 1200발/분 · 반동 없음 · 장전 ×0.5' },
    o_smg_drum: { gun: 'g_smg', tier: 'mag', name: '200발 쌍 C-MAG', real: '베타 C-MAG 이중 드럼 2개 연결', op: { mag: 200 },
      fx: '탄창 30 → 200' },
    o_smg_laser: { gun: 'g_smg', tier: 'a', name: '자이로 레이저 안정기', real: 'PEQ-15 레이저 + 자이로 개머리판', op: { steady: 0.15, rofMul: 1.25 },
      fx: '반동·퍼짐 없음(레이저 직선) · 연사 +25%' },
    o_smg_ap: { gun: 'g_smg', tier: 'b', name: '9mm 텅스텐 철갑탄', real: 'AP 고속탄 · 탄띠 급탄', op: { dmgMul: 2.2, pierce: 4, pierceKeep: 0.9, noFalloff: true, reloadMul: 0.5 },
      fx: '피해 ×2.2 · 5마리 관통 · 감쇠 없음 · 장전 ×0.5' },
    o_shotgun_drum: { gun: 'g_shotgun', tier: 'mag', name: '40발 드럼 탄창', real: '870 DM 개조 + 사이가 드럼', op: { mag: 40, boxReload: true },
      fx: '탄창 6 → 40 · 한 번에 통째로 장전' },
    o_shotgun_flechette: { gun: 'g_shotgun', tier: 'a', name: '플레셰트 다트탄', real: '12게이지 강철 다트 20알', op: { pellets: 20, pierce: 2, pierceKeep: 0.85, noFalloff: true },
      fx: '알 8 → 20 · 3마리 관통 · 감쇠 없음' },
    o_shotgun_aa12: { gun: 'g_shotgun', tier: 'b', name: 'AA-12 자동 개조', real: '오픈볼트 자동 산탄 · 300RPM', op: { rofMul: 4, dmgMul: 1.5, steady: 0.7 },
      fx: '연사 75 → 300발/분 · 피해 ×1.5 · 반동 없음' },
    o_ak_drum: { gun: 'g_assault', tier: 'mag', name: '150발 쌍드럼 탄창', real: 'RPK 75연발 드럼 ×2', op: { mag: 150 },
      fx: '탄창 30 → 150' },
    o_ak_zero: { gun: 'g_assault', tier: 'a', name: '반동 제로 격발 개조', real: 'AK-12 격발기 + 자이로 보정기 · 900RPM', op: { rofMul: 1.5, steady: 0.15 },
      fx: '연사 600 → 900발/분 · 반동·퍼짐 없음' },
    o_ak_bz: { gun: 'g_assault', tier: 'b', name: '7.62mm 철갑소이탄', real: 'BZ 철갑소이탄', op: { dmgMul: 2.2, pierce: 4, pierceKeep: 0.9, noFalloff: true, wallPierce: true },
      fx: '피해 ×2.2 · 5마리 관통 · 벽 관통 · 감쇠 없음' },
    o_awm_mag: { gun: 'g_sniper', tier: 'mag', name: '30발 확장 탄창', real: '.338 라푸아 대용량 박스 탄창', op: { mag: 30 },
      fx: '탄창 5 → 30' },
    o_awm_semi: { gun: 'g_sniper', tier: 'a', name: '반자동 가스 작동 개조', real: '볼트액션 → 가스 피스톤 반자동', op: { rofMul: 4, reloadMul: 0.5, steady: 0.4 },
      fx: '연사 48 → 192발/분 · 반동 거의 없음 · 장전 ×0.5' },
    o_awm_pen: { gun: 'g_sniper', tier: 'b', name: '.338 텅스텐 관통탄', real: '열화우라늄급 관통자 · 벽 관통', op: { dmgMul: 1.6, pierce: 98, pierceKeep: 1, wallPierce: true, noFalloff: true },
      fx: '피해 ×1.6 · 줄에 선 좀비 전부 관통 · 벽 관통' },
    o_rpg_mag: { gun: 'g_rocket', tier: 'mag', name: '12연발 회전 탄창', real: 'RG-6식 리볼버 탄창 개조', op: { mag: 12, rofMul: 2 },
      fx: '탄창 4 → 12 · 연사 ×2' },
    o_rpg_twin: { gun: 'g_rocket', tier: 'a', name: '쌍발 탄두', real: '한 번에 로켓 2발(서로 다른 좀비 추적)', op: { twin: true },
      fx: '한 발 쏘면 로켓 2발 · 탄은 1발만 씀' },
    o_rpg_cluster: { gun: 'g_rocket', tier: 'b', name: '집속 서모바릭 탄두', real: '열압력 탄두 + 자탄 6발', op: { cluster: 6, dmgMul: 1.5 },
      fx: '피해 ×1.5 · 터지면 주변에 자탄 6발이 연쇄 폭발' }
  };
  // ⭐ 전설 무기 전용 전설 파츠(넘사급): 총마다 3개, 18·21·24일차. 💎 초고가 — 주인 요청: 보통 전설 파츠(20라운드 수입)의 약 3배 = 약 60라운드.
  //   가격 = rounds × I(해금일), 만 단위 반올림. rounds = 총마다 54(미니건) · 57(AA-12) · 60(바렛) · 63(M32) · 66(테슬라) — 3배(60) 둘레에서 총 등급만큼 올라감
  //   I(18)≈7,470 · I(21)≈8,790 · I(24)≈9,990 → 40만~66만 코인, 한 벌(15개) ≈ 787만 코인.
  //   (I(21)·I(24): 무한 모드 봇 3회 평균 — 21일차 8,601/8,767/9,008 · 24일차 9,584/10,278/10,102)
  // 새 op 키: noSpin(미니건 회전 없음), maxShots(한 스텝 최대 발수), he{r,k}(맞은 자리마다 폭발: 반경·피해 비율), burn{dps,t,spread}(불·옮겨 붙음),
  //   bossMul(보스에게 배수), homing(유도 유탄), radiusMul(폭발 반경), beamR(빔 굵기), chain{n,r,keep}, stun, infinite(탄 안 씀)
  //   (OP_TIER 의 la/lb/lc 가격은 rounds 가 없을 때만 쓰는 예비값)
  var LEG_INCOME = { 18: 7470, 21: 8790, 24: 9990 };   // 1라운드 수입 I(d) — 봇 측정 평균
  OP_TIER.la = { day: 18, price: 150000 };
  OP_TIER.lb = { day: 21, price: 175000 };
  OP_TIER.lc = { day: 24, price: 200000 };
  var LEGEND_OP = {
    o_mini_pack: { gun: 'g_minigun', tier: 'la', rounds: 54, name: '3,000발 백팩 급탄기', real: '등에 멘 탄약통 + 유연 급탄 슈트', op: { mag: 3000, reloadMul: 0.6 },
      fx: '탄띠 500 → 3,000발 · 장전 ×0.6' },
    o_mini_he: { gun: 'g_minigun', tier: 'lb', rounds: 54, name: '고폭 소이 예광탄', real: '7.62mm API-T · 맞으면 터짐', op: { dmgMul: 1.5, he: { r: 0.9, k: 0.6 } },
      fx: '피해 ×1.5 · 맞은 자리마다 작은 폭발(반경 0.9칸)' },
    o_mini_ins: { gun: 'g_minigun', tier: 'lc', rounds: 54, name: '즉시 회전 6,000RPM 모터', real: 'GAU 급 고속 구동기 · 예열 없음', op: { noSpin: true, rofMul: 2.5, maxShots: 8 },
      fx: '총열 예열 없음 · 2,400 → 6,000발/분' },
    o_aa_drum: { gun: 'g_aa12', tier: 'la', rounds: 57, name: '100발 쌍드럼', real: 'MPS 이중 드럼 개조', op: { mag: 100, reloadMul: 0.7 },
      fx: '탄창 32 → 100 · 장전 ×0.7' },
    o_aa_wp: { gun: 'g_aa12', tier: 'lb', rounds: 57, name: '백린 소이탄', real: '백린(WP) 충전 산탄 · 옮겨 붙는 불', op: { burn: { dps: 90, t: 6, spread: 1.8 } },
      fx: '불 피해 30 → 90/초 · 6초 · 1.8칸 안 좀비에게 옮겨 붙음' },
    o_aa_frag: { gun: 'g_aa12', tier: 'lc', rounds: 57, name: 'FRAG-12 고폭 슬러그', real: '12게이지 고폭 파편 슬러그', op: { dmgMul: 1.5, he: { r: 1.6, k: 0.8 } },
      fx: '피해 ×1.5 · 맞은 좀비마다 폭발(반경 1.6칸)' },
    o_bar_he: { gun: 'g_barrett', tier: 'la', rounds: 60, name: '.50 라우퍼스 HEIAP', real: 'Mk 211 고폭 소이 철갑탄', op: { he: { r: 1.8, k: 0.6 } },
      fx: '관통한 좀비마다 폭발(반경 1.8칸)' },
    o_bar_auto: { gun: 'g_barrett', tier: 'lb', rounds: 60, name: '자동 장전기 · 30발 탄창', real: '가스 보조 자동 + 대용량 탄창', op: { mag: 30, rofMul: 3.5, reloadMul: 0.6, steady: 0.3 },
      fx: '연사 ×3.5 · 탄창 10 → 30 · 반동 거의 없음' },
    o_bar_du: { gun: 'g_barrett', tier: 'lc', rounds: 60, name: '열화우라늄 관통자', real: 'DU 날개 안정 철갑탄', op: { dmgMul: 3, bossMul: 2 },
      fx: '피해 300 → 900 · 보스에게 ×2' },
    o_m32_drum: { gun: 'g_m32', tier: 'la', rounds: 63, name: '12연발 이중 실린더', real: '실린더 2개 연결 · 통째 장전', op: { mag: 12, rofMul: 2, boxReload: true },
      fx: '탄창 6 → 12 · 연사 ×2 · 한 번에 장전' },
    o_m32_cluster: { gun: 'g_m32', tier: 'lb', rounds: 63, name: '집속 네이팜 유탄', real: '자탄 6발 + 네이팜', op: { cluster: 6, dmgMul: 1.3, burn: { dps: 40, t: 4, spread: 0 } },
      fx: '피해 ×1.3 · 터지면 자탄 6발 연쇄 폭발 · 맞은 좀비 불탐' },
    o_m32_homing: { gun: 'g_m32', tier: 'lc', rounds: 63, name: '스마트 유도 유탄', real: '탐색 신관 · 좀비를 쫓아감', op: { homing: true, radiusMul: 1.4 },
      fx: '유탄이 조준선 근처 좀비를 쫓아감 · 폭발 반경 ×1.4' },
    o_tes_cap: { gun: 'g_tesla', tier: 'la', rounds: 66, name: '과충전 축전기', real: '초전도 축전기 뱅크', op: { dmgMul: 2.5, beamR: 0.45, wallPierce: true },
      fx: '피해 ×2.5 · 굵은 빔이 벽까지 뚫음' },
    o_tes_storm: { gun: 'g_tesla', tier: 'lb', rounds: 66, name: '연쇄 폭풍 코일', real: '3단 테슬라 코일', op: { chain: { n: 18, r: 6, keep: 0.9 }, stun: 1.5 },
      fx: '번개 6 → 18마리 · 6칸까지 튐 · 1.5초 감전' },
    o_tes_inf: { gun: 'g_tesla', tier: 'lc', rounds: 66, name: '영점 에너지 발전기', real: '연구소 금지 시제품 · 무한 충전', op: { infinite: true, rofMul: 2 },
      fx: '셀을 안 씀(무한) · 연사 ×2' }
  };
  for (var lk in LEGEND_OP) if (LEGEND_OP.hasOwnProperty(lk)) opParts[lk] = LEGEND_OP[lk];
  (function () {
    for (var k in opParts) {
      if (!opParts.hasOwnProperty(k)) { continue; }
      var o = opParts[k], t = OP_TIER[o.tier];
      o.price = t.price; o.unlockDay = t.day; o.icon = 'weapon_' + o.gun + (o.tier === 'mag' ? '_op' : (/^l/.test(o.tier) ? '_' + k : ''));   // 전설 무기 파츠는 그 부품을 단 총 그림   // 초대용량 탄창은 그 탄창을 끼운 총 그림
      o.desc = (guns[o.gun] ? guns[o.gun].name + ' 전용 · ' : '') + o.fx;
    }
  })();

  // ⭐ 전설 무기: 후반(12~18일차) 힘 판타지. 실제 총이 바탕이고 총마다 발사 방식·효과가 다르다. 전설 파츠는 기존 6정 전용(이 총들엔 필요 없음).
  // 가격 = 20라운드(낮+밤 20번) 치 수입 — 전설 파츠와 같은 원칙. 1라운드 수입 I(d) = 봇 측정 6회 평균(?cfg=off, 터렛만 3·직접 사격 3,
  //   그중 2회는 이번에 다시 잼): I(12)≈3,900 · I(13)≈4,470 · I(14)≈5,170 · I(16)≈6,800 · I(18)≈7,470
  //   → 미니건(12일차) 20×3,900 ≈ 75,000 · AA-12(13) 20×4,470 ≈ 90,000 · 바렛(14) 20×5,170 ≈ 105,000 · M32(16) 20×6,800 ≈ 135,000 · 테슬라(18) 20×7,470 ≈ 150,000
  // 전설 전용 키: legend, spinUp(총열 회전 시간), pierce(기본 관통 수), pierceKeep, wallPierce, noFalloff, burn{dps,t}(불붙음),
  //   grenade{r}(곡사 유탄 폭발 반경), chain{n,r,keep}(연쇄 번개), stun(초), scope(조준경), shellReload(한 발씩 장전), multi(한 프레임 여러 발)
  var LEGEND_GUNS = {
    g_minigun: {
      name: 'M134 미니건', real: '7.62×51mm 6연장 개틀링 · 2,400RPM (휴대 개조)', kind: 'minigun', ammo: 'a_belt', dmg: 11,
      pellets: 1, rof: 40, rpm: 2400, mag: 500, reload: 5.0, spread: 8, range: 30,
      acc: { base: 1.5, perShot: 0.03, max: 3.0, decay: 6, move: 0.5 },
      falloff: { near: 30, far: 60, min: 0.6 },
      spinUp: 0.45, pierce: 2, pierceKeep: 0.8,
      price: 75000, unlockDay: 12, legend: true,
      fx: '총열이 0.45초 돌고 초당 40발 · 2마리 관통 · 탄띠 500발',
      icon: 'weapon_g_minigun'
    },
    g_aa12: {
      name: 'AA-12 드래곤', real: '12게이지 자동 산탄총 · 32발 드럼 · 용의 숨결 소이탄', kind: 'aa12', ammo: 'a_dragon', dmg: 10,
      pellets: 9, rof: 5, rpm: 300, mag: 32, reload: 3.2, spread: 34, range: 8,
      acc: { base: 3.6, perShot: 0, max: 3.6, decay: 0, move: 0.2 },
      falloff: { near: 8, far: 14, min: 0.4 },
      recoil: { pattern: [[0, 1.1], [0.2, 0.9], [-0.2, 0.9]], recover: 9 },
      burn: { dps: 30, t: 3 },
      price: 90000, unlockDay: 13, legend: true,
      fx: '초당 5발 자동 산탄 · 맞은 좀비가 3초 동안 불탐(초당 30)',
      icon: 'weapon_g_aa12'
    },
    g_barrett: {
      name: '바렛 M82A1', real: '.50 BMG 반자동 대물 저격총 · 10발', kind: 'barrett', ammo: 'a_50bmg', dmg: 300,
      pellets: 1, rof: 1.6, rpm: 96, mag: 10, reload: 3.8, spread: 1, range: 110,
      acc: { base: 0.12, perShot: 0, max: 0.12, decay: 0, move: 5 },
      falloff: { near: 110, far: 110, min: 1 },
      recoil: { pattern: [[0, 5.5]], recover: 3.5 },
      pierce: 99, pierceKeep: 0.9, wallPierce: true, noFalloff: true, scope: true,
      price: 105000, unlockDay: 14, legend: true,
      fx: '300피해 · 줄에 선 좀비 전부 + 벽까지 관통 · 조준경',
      icon: 'weapon_g_barrett'
    },
    g_m32: {
      name: 'M32 MGL', real: '40mm 6연발 회전식 유탄 발사기', kind: 'm32', ammo: 'a_40mm', dmg: 150,
      pellets: 1, rof: 2.5, rpm: 150, mag: 6, reload: 4.2, spread: 0, range: 40,
      grenade: { r: 2.4 }, shellReload: true,
      price: 135000, unlockDay: 16, legend: true,
      fx: '곡사 고폭 유탄 150폭발피해 · 반경 2.4칸 · 6연발',
      icon: 'weapon_g_m32'
    },
    g_tesla: {
      name: 'TR-7 테슬라 레일건', real: '연구소 시제품 · 전자기 가속 + 고압 방전', kind: 'tesla', ammo: 'a_cell', dmg: 120,
      pellets: 1, rof: 2.5, rpm: 150, mag: 24, reload: 3.0, spread: 1, range: 45,
      acc: { base: 0.3, perShot: 0, max: 0.3, decay: 0, move: 1 },
      falloff: { near: 45, far: 45, min: 1 },
      pierce: 99, pierceKeep: 1, noFalloff: true,
      chain: { n: 6, r: 3.5, keep: 0.6 }, stun: 0.8,
      price: 150000, unlockDay: 18, legend: true,
      fx: '줄에 선 좀비 전부 관통 · 번개가 주변 6마리로 튐 · 0.8초 감전 정지',
      icon: 'weapon_g_tesla'
    }
  };
  var LEGEND_AMMO = {
    a_belt: { name: '7.62mm 탄띠', price: 350, packSize: 500, guns: ['g_minigun'], effect: null, unlockDay: 12, legend: true,
      desc: 'M134 미니건 전용 탄띠. 500발 350코인', icon: 'icon_a_belt' },
    a_dragon: { name: '용의 숨결탄', price: 240, packSize: 32, guns: ['g_aa12'], effect: null, unlockDay: 13, legend: true,
      desc: 'AA-12 전용 마그네슘 소이 산탄. 32발 240코인', icon: 'icon_a_dragon' },
    a_50bmg: { name: '.50 BMG 탄', price: 300, packSize: 10, guns: ['g_barrett'], effect: null, unlockDay: 14, legend: true,
      desc: '바렛 전용 12.7mm 철갑탄. 10발 300코인', icon: 'icon_a_50bmg' },
    a_40mm: { name: '40mm 고폭 유탄', price: 300, packSize: 6, guns: ['g_m32'], effect: null, splash: { r: 2.4, dmg: 150 }, unlockDay: 16, legend: true,
      desc: 'M32 전용 HE 유탄. 6발 300코인', icon: 'icon_a_40mm' },
    a_cell: { name: '고압 에너지 셀', price: 360, packSize: 24, guns: ['g_tesla'], effect: null, unlockDay: 18, legend: true,
      desc: '테슬라 레일건 전용 셀. 24발 360코인', icon: 'icon_a_cell' }
  };
  (function () {
    var k;
    for (k in LEGEND_GUNS) if (LEGEND_GUNS.hasOwnProperty(k)) {
      var g = LEGEND_GUNS[k];
      g.desc = '⭐ 전설 무기. ' + g.fx + ', ' + g.price.toLocaleString('ko-KR') + '코인';
      guns[k] = g;
    }
    for (k in LEGEND_AMMO) if (LEGEND_AMMO.hasOwnProperty(k)) ammo[k] = LEGEND_AMMO[k];
    for (k in LEGEND_OP) if (LEGEND_OP.hasOwnProperty(k)) {
      var lo = LEGEND_OP[k];
      lo.desc = guns[lo.gun].name + ' 전용 · ' + lo.fx;
      if (lo.rounds && LEG_INCOME[lo.unlockDay]) { lo.price = Math.round(lo.rounds * LEG_INCOME[lo.unlockDay] / 10000) * 10000; lo.ultra = true; }
    }
  })();

  var turrets = {
    t_minigun: {
      name: '미니건', range: 12, rof: 7, dmg: 6, pellets: 1, rotSpeed: 180,
      targetRule: 'nearest', effect: null, chain: 0, pierce: 0, splash: 0,
      price: 300, unlockDay: 1,
      desc: '기관총. 6피해, 7발/초, 사거리 7, 300코인',
      icon: 'turret_t_minigun'
    },
    t_shotgun: {
      name: '산탄 포', range: 6, rof: 1, dmg: 15, pellets: 5, rotSpeed: 90,
      targetRule: 'nearest', effect: null, chain: 0, pierce: 0, splash: 0,
      price: 900, unlockDay: 3,
      desc: '산탄. 15x5피해, 1발/초, 사거리 5, 900코인',
      icon: 'turret_t_shotgun'
    },
    t_freeze: {
      name: '빙결 터렛', range: 8, rof: 0.5, dmg: 7.5, pellets: 1, rotSpeed: 120,
      targetRule: 'slowest', effect: { freeze: { t: 1 } }, chain: 0, pierce: 0, splash: 0,
      price: 1100, unlockDay: 5,
      desc: '빙결. 7.5피해+1초 정지, 0.5발/초, 1100코인',
      icon: 'turret_t_freeze'
    },
    t_rocket: {
      name: '로켓 터렛', range: 20, rof: 0.3, dmg: 60, pellets: 1, rotSpeed: 60,
      targetRule: 'strongest', effect: null, chain: 0, pierce: 0, splash: 30,
      price: 1600, unlockDay: 6,
      desc: '로켓. 60폭발피해, 0.3발/초, 1600코인',
      icon: 'turret_t_rocket'
    },
    t_tesla: {
      name: '테슬라 터렛', range: 5, rof: 2, dmg: 12, pellets: 1, rotSpeed: 360,
      targetRule: 'nearest', effect: null, chain: 2, pierce: 0, splash: 0,
      price: 2000, unlockDay: 7,
      desc: '전기. 12체인피해, 2발/초, 2마리 추가, 2000코인',
      icon: 'turret_t_tesla'
    },
    t_sniper: {
      name: '저격 터렛', range: 50, rof: 0.6, dmg: 180, pellets: 1, rotSpeed: 90,
      targetRule: 'sniper', effect: null, chain: 0, pierce: 3, splash: 0,
      lvDmgMul: 1.3, lvPierce: 1,
      price: 2400, unlockDay: 7,
      desc: '저격. 180피해, 0.6발/초, 사거리 22, 3마리 관통, 집에 가까운·강한 적 먼저, 레벨마다 피해 +30%·관통 +1, 2400코인',
      icon: 'turret_t_sniper'
    },
    t_sticky: {
      name: '끈끈이 터렛', range: 8, rof: 1, dmg: 3, pellets: 1, rotSpeed: 180,
      targetRule: 'fastest', effect: { slow: { mul: 0.5, t: 2 } }, chain: 0, pierce: 0, splash: 0,
      price: 600, unlockDay: 4,
      desc: '점액. 3피해+50% 슬로우, 1발/초, 600코인',
      icon: 'turret_t_sticky'
    }
  };

  var turretUpgrades = {
    t_minigun: { lv2Price: 450, lv3Price: 800 },
    t_shotgun: { lv2Price: 1350, lv3Price: 2250 },
    t_freeze: { lv2Price: 1650, lv3Price: 2750 },
    t_rocket: { lv2Price: 2400, lv3Price: 4000 },
    t_tesla: { lv2Price: 3000, lv3Price: 5000 },
    t_sniper: { lv2Price: 3600, lv3Price: 6000 },
    t_sticky: { lv2Price: 900, lv3Price: 1500 }
  };

  var mounts = {
    m_roof: {
      name: '지붕', slots: 2,
      bonus: { range: 2, dmgMul: 0.10, rofMul: 0, rotMul: 0 },
      price: 500,
      desc: '사거리 +2, 피해 +10%, 500코인',
      icon: 'icon_mount'
    },
    m_window: {
      name: '창가', slots: 2,
      bonus: { range: 0, dmgMul: 0, rofMul: 0, rotMul: 0.20 },
      price: 300,
      desc: '회전 속도 +20%, 300코인',
      icon: 'icon_mount'
    },
    m_yard: {
      name: '앞마당', slots: 2,
      bonus: { range: 1, dmgMul: 0, rofMul: 0.10, rotMul: 0 },
      price: 400,
      desc: '사거리 +1, 연사력 +10%, 400코인',
      icon: 'icon_mount'
    },
    m_balcony: {
      name: '베란다', slots: 1,
      bonus: { range: 3, dmgMul: 0.15, rofMul: 0, rotMul: 0 },
      price: 600,
      desc: '사거리 +3, 피해 +15%, 600코인',
      icon: 'icon_mount'
    },
    m_attic: {
      name: '옥상', slots: 1,
      bonus: { range: 5, dmgMul: 0.20, rofMul: 0, rotMul: 0 },
      price: 1000,
      desc: '사거리 +5, 피해 +20%, 1000코인',
      icon: 'icon_mount'
    },
    // 옥상 터렛 받침(type m_rooftop, id rp0..rp3, fl 3 — js/roof.js 가 옥상을 열고 받침을 지으면 단계 자료에 넣음)
    m_rooftop: {
      name: '옥상 받침', slots: 4,
      bonus: { range: 3, dmgMul: 0, rofMul: 0, rotMul: 0.1 },
      price: 0,
      desc: '지붕 위: 마당·헬기·옥상에 올라온 좀비를 쏨, 사거리 +3',
      icon: 'icon_mount'
    },
    // 2층 발코니 설치대(type m_indoor, id in0..in3): 4면 사격 발코니 끝 난간 위. 마당 + 2층(계단으로 올라온 좀비)을 함께 쏜다
    m_indoor: {
      name: '발코니', slots: 4, indoor: true,
      bonus: { range: 2, dmgMul: 0, rofMul: 0, rotMul: 0.2 },
      price: 0,
      desc: '2층 발코니 난간: 마당 + 발코니, 사거리 +2 · 회전 +20%',
      icon: 'icon_mount'
    },
    // 실내 설치대(type m_inner, id ih0 1층 거실 · ih1 2층 계단참 · ih2 3층 금고방 — js/indoor.js 가 단계마다 자리를 고름).
    // 공사(indoor.mounts 가격)를 해야 쓸 수 있고, 자기 층 좀비만 쏜다. 좁은 방이라 회전이 빠름.
    m_inner: {
      name: '실내', slots: 1, inner: true,
      bonus: { range: 0, dmgMul: 0, rofMul: 0, rotMul: 0.5 },
      price: 0,
      desc: '집 안 설치대: 같은 층으로 올라온 좀비만 쏨 · 회전 +50%',
      icon: 'icon_mount'
    }
  };

  // 실내 방어(js/indoor.js): 실내 설치대 공사 · 계단 철문 · 금고 방어 장치
  var indoor = {
    mounts: {
      ih0: { name: '1층 거실 설치대', fl: 0, price: 700, unlockDay: 3, desc: '1층 집 안 구석. 뚫고 들어와 계단으로 가는 좀비를 쏴요' },
      ih1: { name: '2층 계단참 설치대', fl: 1, price: 1000, unlockDay: 4, desc: '2층 집 안. 계단으로 올라온 좀비를 3층 계단 앞에서 막아요' },
      ih2: { name: '3층 금고방 설치대', fl: 2, price: 1400, unlockDay: 5, desc: '3층 금고방. 금고에 붙은 좀비를 마지막으로 쏴요' }
    },
    gate: { price: 250, unlockDay: 2, hpMul: 2 },       // 계단 철문: 체력 = 지금 강화 단계 문 체력 × hpMul
    vault: {
      unlockDay: 4,
      levels: [
        { price: 900, dmg: 30, every: 2.5, r: 1.8, stun: 0 },
        { price: 1800, dmg: 50, every: 2.0, r: 2.0, stun: 0.3 },
        { price: 3200, dmg: 80, every: 1.5, r: 2.3, stun: 0.5 }
      ]
    }
  };

  var expansions = {
    x0: {
      name: '시작', slots: 7, outdoor: 3, indoor: 4, segments: 8, heartHp: 1500, price: 0,
      desc: '3층 집(금고는 3층). 설치대 바깥 3 + 2층 발코니 4, 구간 8, 금고 1500',
      icon: 'icon_expand'
    },
    x1: {
      name: '1층 확장', slots: 9, outdoor: 5, indoor: 4, segments: 12, heartHp: 1800, price: 800,
      desc: '서쪽 창가·앞마당 설치대 2곳 추가. 800코인',
      icon: 'icon_expand'
    },
    x2: {
      name: '2층 증축', slots: 10, outdoor: 6, indoor: 4, segments: 16, heartHp: 2200, price: 2000,
      desc: '집을 넓히고 베란다 1개 추가. 2000코인',
      icon: 'icon_expand'
    },
    x3: {
      name: '옥탑방', slots: 12, outdoor: 8, indoor: 4, segments: 20, heartHp: 2600, price: 4000,
      desc: '옥상 1개 추가. 4000코인',
      icon: 'icon_expand'
    },
    x4: {
      name: '성채', slots: 14, outdoor: 10, indoor: 4, segments: 24, heartHp: 3500, price: 8000,
      desc: '전면 마당 확장, 지붕 슬롯 2개 추가. 8000코인',
      icon: 'icon_expand'
    }
  };

  var reinforce = {
    r_wood: {
      name: '나무', wallHp: 300, doorHp: 180, windowHp: 120, barricadeHp: 60,
      price: 0,
      desc: '벽 300, 문 180, 창문 120, 바리케이드 60',
      icon: 'tex_wood'
    },
    r_brick: {
      name: '벽돌', wallHp: 600, doorHp: 360, windowHp: 240, barricadeHp: 120,
      price: 400,
      desc: '벽 600, 문 360, 창문 240, 바리케이드 120, 400코인',
      icon: 'tex_brick'
    },
    r_steel: {
      name: '강철', wallHp: 1200, doorHp: 720, windowHp: 480, barricadeHp: 240,
      price: 1200,
      desc: '벽 1200, 문 720, 창문 480, 바리케이드 240, 1200코인',
      icon: 'tex_steel'
    },
    r_titanium: {
      name: '티타늄', wallHp: 2400, doorHp: 1440, windowHp: 960, barricadeHp: 480,
      price: 3000,
      desc: '벽 2400, 문 1440, 창문 960, 바리케이드 480, 3000코인',
      icon: 'tex_titanium'
    }
  };

  var traps = {
    tr_sticky: {
      name: '끈끈이 매트',
      effect: { slow: { mul: 0.5, t: 5 } },
      cooldown: 5, price: 150, unlockDay: 8,
      desc: '적 50% 슬로우 5초, 150코인',
      icon: 'icon_tr_sticky'
    },
    tr_electric: {
      name: '감전 울타리',
      effect: { dmg: 10, stun: 1 },
      cooldown: 3, price: 400, unlockDay: 8,
      desc: '10피해, 1초 정지, 400코인',
      icon: 'icon_tr_electric'
    },
    tr_popcorn: {
      name: '팝콘 캐논',
      effect: { dmg: 20, splash: 20 },
      cooldown: 1, price: 600, unlockDay: 8,
      desc: '20피해, 2초 점액 폭발, 600코인',
      icon: 'icon_tr_popcorn'
    }
  };

  var decor = {
    d_lamp: {
      name: '조명등', bonus: { vision: 0.20 }, price: 100,
      desc: '밤 시야 +20%, 100코인',
      icon: 'icon_d_lamp'
    },
    d_plant: {
      name: '화분', bonus: { coinMul: 0.05 }, price: 200,
      desc: '코인 획득량 +5%, 200코인',
      icon: 'icon_d_plant'
    },
    d_flag: {
      name: '깃발', bonus: { comboMul: 0.10 }, price: 300,
      desc: '콤보 보너스 +10%, 300코인',
      icon: 'icon_d_flag'
    },
    d_paint: {
      name: '페인트', bonus: null, price: 50,
      desc: '색상 변경, 50코인',
      icon: 'icon_d_paint'
    }
  };

  var economy = {
    coinMultiplier: 0.8,
    comboBonus: 2,
    survivalBonus: 100,
    earlyBonus: 1,
    repairCostPerHp: 0.15,
    repairMinCost: 5,
    heartDmgMul: 0.35,
    startCoins: 300
  };

  // 웨이브: 밤마다 여러 무리(group)가 서로 다른 방향에서 몰려온다
  var spawn = {
    maxAlive: 40,
    activeFrac: 0.65,
    spawnMinDist: 9,
    warnTime: 3,
    total: function (day) {
      if (day <= 15) { return Math.round(6 + 2.4 * day + 0.22 * day * day); }
      return Math.round(6 + 36 + 49.5 + 4 * (day - 15));
    },
    waves: function (day) {
      if (day <= 1) { return 3; }
      return Math.min(9, 3 + Math.floor(day / 2));
    },
    sides: function (day) {
      if (day <= 3) { return 1; }
      if (day <= 9) { return 2; }
      return 3;
    },
    mix: function (day) {
      if (day <= 1) { return { z_slow: 1 }; }
      if (day <= 2) { return { z_slow: 0.75, z_runner: 0.25 }; }
      if (day <= 4) { return { z_slow: 0.7, z_runner: 0.2, z_splatter: 0.1 }; }
      if (day <= 6) { return { z_slow: 0.55, z_runner: 0.2, z_splatter: 0.1, z_tank: 0.08, z_remote: 0.07 }; }
      if (day <= 9) { return { z_slow: 0.45, z_runner: 0.2, z_splatter: 0.1, z_tank: 0.1, z_remote: 0.1, z_sparkle: 0.05 }; }
      if (day <= 14) { return { z_slow: 0.4, z_runner: 0.2, z_splatter: 0.12, z_tank: 0.08, z_remote: 0.1, z_sparkle: 0.1 }; }
      return { z_slow: 0.3, z_runner: 0.22, z_splatter: 0.12, z_tank: 0.14, z_remote: 0.11, z_sparkle: 0.11 };
    }
  };

  function hpScale(day) {
    if (day <= 15) { return 1 + 0.15 * (day - 1); }
    return 1 + 0.15 * 14 + 0.2 * (day - 15);
  }

  // 관리자 난이도 설정(js/config.js DD.Cfg) — 없으면 1
  function cfg(k) { return window.DD && window.DD.Cfg ? window.DD.Cfg.get(k) : 1; }

  function zombieHp(type, day) {
    var z = zombies[type];
    if (!z) { return 0; }
    return Math.max(1, Math.round(z.hp * hpScale(day || 1) * (z.isBoss ? cfg('bossHp') : cfg('zombieHp'))));
  }

  function zombieReward(type) {
    var z = zombies[type];
    if (!z) { return 0; }
    return z.reward * economy.coinMultiplier * cfg('coinReward');
  }

  var bossCycle = ['z_boss_grant', 'z_boss_demon', 'z_boss_hybrid'];

  // 밤 길이: 1일차 120초 → 15일차 270초, 무한 모드 280초. 낮 90초(1일차 120초)
  function days(day) {
    var r = daysBase(day);
    r.dayTime = Math.max(10, Math.round(r.dayTime * cfg('dayLength')));
    r.nightTime = Math.max(20, Math.round(r.nightTime * cfg('nightLength')));
    return r;
  }
  function daysBase(day) {
    var dayTime = day <= 1 ? 120 : 90;
    if (day >= 1 && day <= 15) {
      var nightTime = Math.min(270, 120 + 11 * (day - 1));
      var boss = null;
      if (day === 5) { boss = 'z_boss_grant'; }
      else if (day === 10) { boss = 'z_boss_demon'; }
      else if (day === 15) { boss = 'z_boss_hybrid'; }
      return { dayTime: dayTime, nightTime: nightTime, boss: boss };
    }
    var b = null;
    if (day % 5 === 0) { b = bossCycle[Math.floor((day - 20) / 5) % 3]; }
    return { dayTime: dayTime, nightTime: 280, boss: b, endless: true };
  }

  var unlocks = {
    1: ['g_pistol', 'a_pistol', 't_minigun'],
    2: ['g_smg', 'a_rifle'],
    3: ['g_shotgun', 'a_shotgun', 't_shotgun'],
    4: ['g_assault', 'm_ext_mag', 't_sticky', 'x1'],
    5: ['g_sniper', 'a_sniper', 't_freeze'],
    6: ['g_rocket', 'a_rocket', 't_rocket'],
    7: ['t_tesla', 't_sniper'],
    8: ['tr_sticky', 'tr_electric', 'tr_popcorn'],
    10: ['x2', 'a_sticky', 'a_freeze', 'a_piercing'],
    12: ['x3', 'm_adv_mag'],
    15: ['x4', 'r_titanium']
  };
  // 전설 무기 해금(가격·일차는 위 LEGEND_GUNS)
  unlocks[12].push('g_minigun', 'a_belt');
  unlocks[13] = ['g_aa12', 'a_dragon'];
  unlocks[14] = ['g_barrett', 'a_50bmg'];
  unlocks[16] = ['g_m32', 'a_40mm'];
  unlocks[18] = ['g_tesla', 'a_cell'];

  var Data = {
    zombies: zombies,
    guns: guns,
    ammo: ammo,
    mags: mags,
    parts: parts,
    opParts: opParts,
    opTier: OP_TIER,
    turrets: turrets,
    turretUpgrades: turretUpgrades,
    mounts: mounts,
    indoor: indoor,
    expansions: expansions,
    reinforce: reinforce,
    traps: traps,
    decor: decor,
    economy: economy,
    spawn: spawn,
    days: days,
    unlocks: unlocks,
    zombieHp: zombieHp,
    zombieReward: zombieReward,
    hpScale: hpScale,
    startCoins: economy.startCoins
  };

  function selfCheck() {
    var i, id, gid, aid;
    for (gid in guns) {
      if (!guns.hasOwnProperty(gid)) { continue; }
      aid = guns[gid].ammo;
      if (!ammo.hasOwnProperty(aid)) {
        console.error('DD.Data: 무기 ' + gid + ' 의 탄약 ' + aid + ' 이 ammo 에 없습니다.');
      }
    }
    for (id in unlocks) {
      if (!unlocks.hasOwnProperty(id)) { continue; }
      var list = unlocks[id];
      for (i = 0; i < list.length; i++) {
        var uid = list[i];
        var found =
          zombies.hasOwnProperty(uid) ||
          guns.hasOwnProperty(uid) ||
          ammo.hasOwnProperty(uid) ||
          mags.hasOwnProperty(uid) ||
          parts.hasOwnProperty(uid) ||
          opParts.hasOwnProperty(uid) ||
          turrets.hasOwnProperty(uid) ||
          mounts.hasOwnProperty(uid) ||
          expansions.hasOwnProperty(uid) ||
          reinforce.hasOwnProperty(uid) ||
          traps.hasOwnProperty(uid) ||
          decor.hasOwnProperty(uid);
        if (!found) {
          console.error('DD.Data: 해금 목록 ' + id + ' 일차의 ' + uid + ' 이 존재하지 않습니다.');
        }
      }
    }
  }

  selfCheck();

  window.DD.Data = Data;
  // 관리자 설정(가격 배수)이 먼저 와 있으면 가격표에 반영
  if (window.DD.Cfg && window.DD.Cfg.applyData) { window.DD.Cfg.applyData(); }
})();
