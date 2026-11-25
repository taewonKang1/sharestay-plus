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

  var guns = {
    g_pistol: {
      name: '피스타치오 권총', kind: 'pistol', ammo: 'a_pistol', dmg: 10,
      pellets: 1, rof: 4, mag: 12, reload: 1.5, spread: 5, range: 8,
      price: 0, unlockDay: 1,
      desc: '시작 무기. 10피해, 4발/초, 탄창 12, 무제한 탄약',
      icon: 'weapon_g_pistol'
    },
    g_smg: {
      name: '버터비 스매셔', kind: 'smg', ammo: 'a_rifle', dmg: 8,
      pellets: 1, rof: 12, mag: 30, reload: 2.0, spread: 12, range: 8,
      price: 400, unlockDay: 2,
      desc: '기관단총. 8피해, 12발/초, 탄창 30, 400코인',
      icon: 'weapon_g_smg'
    },
    g_shotgun: {
      name: '팝콘 블라스터', kind: 'shotgun', ammo: 'a_shotgun', dmg: 8,
      pellets: 5, rof: 1.5, mag: 6, reload: 2.5, spread: 40, range: 4,
      price: 600, unlockDay: 3,
      desc: '샷건. 8x5피해, 1.5발/초, 탄창 6, 600코인',
      icon: 'weapon_g_shotgun'
    },
    g_assault: {
      name: '스파게티 런처', kind: 'assault', ammo: 'a_rifle', dmg: 10,
      pellets: 1, rof: 8, mag: 30, reload: 2.0, spread: 10, range: 10,
      price: 1000, unlockDay: 4,
      desc: '돌격소총. 10피해, 8발/초, 탄창 30, 1000코인',
      icon: 'weapon_g_assault'
    },
    g_sniper: {
      name: '레이저 포인터', kind: 'sniper', ammo: 'a_sniper', dmg: 60,
      pellets: 1, rof: 1, mag: 5, reload: 3.0, spread: 1, range: 20,
      price: 1800, unlockDay: 5,
      desc: '저격총. 60피해, 1발/초, 탄창 5, 1800코인',
      icon: 'weapon_g_sniper'
    },
    g_rocket: {
      name: '바나나 캐논', kind: 'rocket', ammo: 'a_rocket', dmg: 40,
      pellets: 1, rof: 0.5, mag: 4, reload: 3.5, spread: 0, range: 12,
      price: 2500, unlockDay: 6,
      desc: '유탄 발사기. 40폭발피해, 0.5발/초, 탄창 4, 2500코인',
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
      name: '바나나 캐논 탄', price: 120, packSize: 4, guns: ['g_rocket'],
      effect: null, splash: { r: 2, dmg: 20 }, unlockDay: 6,
      desc: '바나나 캐논 전용 탄. 폭발 반경 2칸, 4발 120코인',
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

  var turrets = {
    t_minigun: {
      name: '미니건', range: 7, rof: 7, dmg: 6, pellets: 1, rotSpeed: 180,
      targetRule: 'nearest', effect: null, chain: 0, pierce: 0, splash: 0,
      price: 300, unlockDay: 1,
      desc: '기관총. 6피해, 7발/초, 사거리 7, 300코인',
      icon: 'turret_t_minigun'
    },
    t_shotgun: {
      name: '산탄 포', range: 5, rof: 1, dmg: 15, pellets: 5, rotSpeed: 90,
      targetRule: 'nearest', effect: null, chain: 0, pierce: 0, splash: 0,
      price: 900, unlockDay: 3,
      desc: '산탄. 15x5피해, 1발/초, 사거리 5, 900코인',
      icon: 'turret_t_shotgun'
    },
    t_freeze: {
      name: '빙결 터렛', range: 6, rof: 0.5, dmg: 7.5, pellets: 1, rotSpeed: 120,
      targetRule: 'slowest', effect: { freeze: { t: 1 } }, chain: 0, pierce: 0, splash: 0,
      price: 1100, unlockDay: 5,
      desc: '빙결. 7.5피해+1초 정지, 0.5발/초, 1100코인',
      icon: 'turret_t_freeze'
    },
    t_rocket: {
      name: '로켓 터렛', range: 10, rof: 0.3, dmg: 60, pellets: 1, rotSpeed: 60,
      targetRule: 'strongest', effect: null, chain: 0, pierce: 0, splash: 30,
      price: 1600, unlockDay: 6,
      desc: '로켓. 60폭발피해, 0.3발/초, 1600코인',
      icon: 'turret_t_rocket'
    },
    t_tesla: {
      name: '테슬라 터렛', range: 4, rof: 2, dmg: 12, pellets: 1, rotSpeed: 360,
      targetRule: 'nearest', effect: null, chain: 2, pierce: 0, splash: 0,
      price: 2000, unlockDay: 7,
      desc: '전기. 12체인피해, 2발/초, 2마리 추가, 2000코인',
      icon: 'turret_t_tesla'
    },
    t_sniper: {
      name: '저격 터렛', range: 22, rof: 0.6, dmg: 180, pellets: 1, rotSpeed: 90,
      targetRule: 'sniper', effect: null, chain: 0, pierce: 3, splash: 0,
      lvDmgMul: 1.3, lvPierce: 1,
      price: 2400, unlockDay: 7,
      desc: '저격. 180피해, 0.6발/초, 사거리 22, 3마리 관통, 집에 가까운·강한 적 먼저, 레벨마다 피해 +30%·관통 +1, 2400코인',
      icon: 'turret_t_sniper'
    },
    t_sticky: {
      name: '끈끈이 터렛', range: 6, rof: 1, dmg: 3, pellets: 1, rotSpeed: 180,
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
    // 2층 발코니 설치대(type m_indoor, id in0..in3): 4면 사격 발코니 끝 난간 위. 마당 + 2층(계단으로 올라온 좀비)을 함께 쏜다
    m_indoor: {
      name: '발코니', slots: 4, indoor: true,
      bonus: { range: 2, dmgMul: 0, rofMul: 0, rotMul: 0.2 },
      price: 0,
      desc: '2층 발코니 난간: 마당 + 발코니, 사거리 +2 · 회전 +20%',
      icon: 'icon_mount'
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

  var Data = {
    zombies: zombies,
    guns: guns,
    ammo: ammo,
    mags: mags,
    parts: parts,
    turrets: turrets,
    turretUpgrades: turretUpgrades,
    mounts: mounts,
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
