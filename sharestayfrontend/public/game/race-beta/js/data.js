(function () {
  'use strict';

  window.DD = window.DD || {};
  DD.Data = {};

  // ============================================================
  // 물리 상수 (GDD 2.1 / 인터페이스 3.1)
  // ============================================================
  DD.Data.PHYSICS = {
    LANE_W: 3.5,
    CAM_H: 1.6,
    CAM_BACK: 4.0,
    FOV: 70,
    D: 1 / Math.tan((70 / 2) * Math.PI / 180),
    HORIZON_Y: 270 * 0.42,
    SEGMENT_LENGTH: 2,
    MAX_Z: 200
  };

  // ============================================================
  // 플레이어 차량 8종 (GDD 4.1)
  // ============================================================
  DD.Data.CARS = [
    {
      id: 'car_01', name: '스파크', sprite: 'car_p1',
      maxSpeed: 200, accel: 20, handling: 2.0, durability: 100, nitroEff: 1.0,
      price: 0, unlock: { type: 'default' }
    },
    {
      id: 'car_02', name: '바람개비', sprite: 'car_p2',
      maxSpeed: 220, accel: 25, handling: 2.2, durability: 90, nitroEff: 1.1,
      price: 500, unlock: { type: 'distance', car: 'car_01', km: 10 }
    },
    {
      id: 'car_03', name: '돌풍', sprite: 'car_p3',
      maxSpeed: 240, accel: 30, handling: 2.5, durability: 80, nitroEff: 1.2,
      price: 1500, unlock: { type: 'buy' }
    },
    {
      id: 'car_04', name: '번개', sprite: 'car_p4',
      maxSpeed: 260, accel: 35, handling: 2.8, durability: 70, nitroEff: 1.3,
      price: 3000, unlock: { type: 'buy' }
    },
    {
      id: 'car_05', name: '폭풍', sprite: 'car_p5',
      maxSpeed: 280, accel: 40, handling: 3.0, durability: 60, nitroEff: 1.4,
      price: 5000, unlock: { type: 'buy' }
    },
    {
      id: 'car_06', name: '광폭', sprite: 'car_p6',
      maxSpeed: 300, accel: 45, handling: 3.3, durability: 50, nitroEff: 1.5,
      price: 8000, unlock: { type: 'buy' }
    },
    {
      id: 'car_07', name: '초신성', sprite: 'car_p7',
      maxSpeed: 320, accel: 50, handling: 3.6, durability: 40, nitroEff: 1.6,
      price: 12000, unlock: { type: 'buy' }
    },
    {
      id: 'car_08', name: '무한', sprite: 'car_p8',
      maxSpeed: 350, accel: 60, handling: 4.0, durability: 30, nitroEff: 2.0,
      price: 20000, unlock: { type: 'daily', count: 5 }
    }
  ];

  // ============================================================
  // 업그레이드 4부위 x 5단계 (GDD 4.2)
  // ============================================================
  DD.Data.UPGRADES = {
    engine: {
      name: '엔진',
      maxLevel: 5,
      baseCost: 100,
      levels: [
        { cost: 100, maxSpeedPct: 5, accelPct: 0 },
        { cost: 200, maxSpeedPct: 5, accelPct: 0 },
        { cost: 300, maxSpeedPct: 5, accelPct: 5 },
        { cost: 400, maxSpeedPct: 5, accelPct: 5 },
        { cost: 500, maxSpeedPct: 5, accelPct: 5 }
      ]
    },
    tires: {
      name: '타이어',
      maxLevel: 5,
      baseCost: 100,
      levels: [
        { cost: 100, handlingPct: 10, durabilityPct: 0 },
        { cost: 200, handlingPct: 10, durabilityPct: 0 },
        { cost: 300, handlingPct: 10, durabilityPct: 5 },
        { cost: 400, handlingPct: 10, durabilityPct: 5 },
        { cost: 500, handlingPct: 10, durabilityPct: 5 }
      ]
    },
    aero: {
      name: '에어로',
      maxLevel: 5,
      baseCost: 150,
      levels: [
        { cost: 150, durabilityPct: 10, nitroEffPct: 0 },
        { cost: 300, durabilityPct: 10, nitroEffPct: 0 },
        { cost: 450, durabilityPct: 10, nitroEffPct: 5 },
        { cost: 600, durabilityPct: 10, nitroEffPct: 5 },
        { cost: 750, durabilityPct: 10, nitroEffPct: 5 }
      ]
    },
    nitro: {
      name: '니트로 탱크',
      maxLevel: 5,
      baseCost: 200,
      levels: [
        { cost: 200, chargePct: 10, durationSec: 0 },
        { cost: 400, chargePct: 10, durationSec: 0 },
        { cost: 600, chargePct: 10, durationSec: 0.5 },
        { cost: 800, chargePct: 10, durationSec: 0.5 },
        { cost: 1000, chargePct: 10, durationSec: 0.5 }
      ]
    }
  };

  // ============================================================
  // 교통 차량 8종 (크기 w/h 차선·m, 속도 비율, 차선 변경 습성, 스프라이트 키)
  // ============================================================
  DD.Data.TRAFFIC = [
    {
      type: 'sedan', sprite: 'traffic_sedan',
      width: 0.8, length: 4,
      speedMin: 0.60, speedMax: 0.75,
      laneChange: 0.3, weight: 30
    },
    {
      type: 'taxi', sprite: 'traffic_taxi',
      width: 0.8, length: 4,
      speedMin: 0.65, speedMax: 0.80,
      laneChange: 0.5, weight: 15
    },
    {
      type: 'van', sprite: 'traffic_van',
      width: 0.9, length: 5,
      speedMin: 0.60, speedMax: 0.72,
      laneChange: 0.2, weight: 12
    },
    {
      type: 'truck', sprite: 'traffic_truck',
      width: 1.0, length: 8,
      speedMin: 0.55, speedMax: 0.68,
      laneChange: 0.1, weight: 10
    },
    {
      type: 'bus', sprite: 'traffic_bus',
      width: 1.0, length: 10,
      speedMin: 0.50, speedMax: 0.65,
      laneChange: 0.05, weight: 8
    },
    {
      type: 'suv', sprite: 'traffic_suv',
      width: 0.9, length: 4.5,
      speedMin: 0.62, speedMax: 0.78,
      laneChange: 0.35, weight: 12
    },
    {
      type: 'mini', sprite: 'traffic_mini',
      width: 0.7, length: 3.5,
      speedMin: 0.68, speedMax: 0.85,
      laneChange: 0.6, weight: 8
    },
    {
      type: 'police', sprite: 'traffic_police',
      width: 0.8, length: 4,
      speedMin: 0.75, speedMax: 0.85,
      laneChange: 0.7, weight: 5
    }
  ];

  // ============================================================
  // 지역 3종 (GDD 7.1)
  // ============================================================
  DD.Data.REGIONS = [
    {
      id: 'city', name: '도시',
      bg: 'bg_city',
      laneMin: 3, laneMax: 4,
      props: ['prop_building', 'prop_sign', 'prop_lamp'],
      curveMin: -1, curveMax: 1
    },
    {
      id: 'coast', name: '해안',
      bg: 'bg_coast',
      laneMin: 4, laneMax: 5,
      props: ['prop_palm', 'prop_lamp', 'prop_sign'],
      curveMin: -2, curveMax: 2
    },
    {
      id: 'mountain', name: '산악',
      bg: 'bg_mountain',
      laneMin: 3, laneMax: 4,
      props: ['prop_pine', 'prop_tree', 'prop_rock'],
      curveMin: -4, curveMax: 4
    }
  ];

  // ============================================================
  // 분위기 4종 (색조·하늘색·안개) (GDD 7.1)
  // ============================================================
  DD.Data.MOODS = [
    {
      id: 'day', name: '낮',
      tint: 'rgba(255,255,255,0)',
      sky: '#87CEEB',
      fog: 'rgba(255,255,255,0.0)',
      fogDensity: 0.0,
      rain: false
    },
    {
      id: 'dusk', name: '저녁',
      tint: 'rgba(255,140,50,0.15)',
      sky: '#FF8C42',
      fog: 'rgba(255,140,50,0.05)',
      fogDensity: 0.05,
      rain: false
    },
    {
      id: 'night', name: '밤',
      tint: 'rgba(10,10,40,0.35)',
      sky: '#0A0A28',
      fog: 'rgba(10,10,40,0.1)',
      fogDensity: 0.1,
      rain: false
    },
    {
      id: 'rain', name: '비',
      tint: 'rgba(100,120,140,0.2)',
      sky: '#607080',
      fog: 'rgba(100,120,140,0.15)',
      fogDensity: 0.15,
      rain: true
    }
  ];

  // ============================================================
  // 밀도·차선 수 곡선 (시간·거리 함수) (GDD 3.2)
  // ============================================================
  DD.Data.CURVES = {
    // Density = min(0.8, 0.1 + (time / 60) * 0.03)
    density: function (timeSec) {
      return Math.min(0.8, 0.1 + (timeSec / 60) * 0.03);
    },
    // 0-60s: 3, 60-150s: 4, 150s+: 5
    lanes: function (timeSec) {
      if (timeSec < 60) return 3;
      if (timeSec < 150) return 4;
      return 5;
    },
    // 지역 전환 주기 (초)
    regionInterval: 60,
    // 분위기 전환 주기 (초)
    moodInterval: 60
  };

  // ============================================================
  // 칼치기·충돌 임계값 (GDD 3.3 / 3.4)
  // ============================================================
  DD.Data.PASS = {
    minDeltaV: 30,
    carWidth: 0.8,
    closeGapMin: 0.15,
    closeGapMax: 0.35,
    superGapMax: 0.15,
    closeScore: 100,
    superScore: 200,
    closeNitro: 5,
    superNitro: 10,
    closeCoins: 5,
    superCoins: 10
  };

  DD.Data.CRASH = {
    zOverlap: 2,
    xOverlap: 0.4,
    headOnZ: 0.5,
    headOnX: 0.2,
    grazeDurability: 10,
    grazeSpeedLoss: 20,
    majorDurability: 30,
    majorInvincible: 1.5,
    majorReaccelPct: 40,
    maxCrashes: 3
  };

  // ============================================================
  // 점수·콤보·니트로·코인 공식 상수 (GDD 3.5 / 5.1)
  // ============================================================
  DD.Data.SCORE = {
    comboMultiplierBase: 1.0,
    comboMultiplierStep: 0.1,
    comboMultiplierMax: 5.0,
    comboResetOnCrash: true
  };

  DD.Data.NITRO = {
    capacity: 100,
    naturalChargePerSec: 2,
    coinCharge: 1,
    boostSpeedPct: 50,
    boostDuration: 2.0,
    invincibleDuration: 1.0,
    drainPerSec: 50
  };

  DD.Data.COIN = {
    perKm: 10,
    noAccidentPerKm: 20,
    itemMin: 10,
    itemMax: 50,
    dailyReward: 500
  };

  // ============================================================
  // 아이템 확률 (GDD 7.3)
  // ============================================================
  DD.Data.ITEMS = {
    coin: {
      type: 'coin', sprite: 'item_coin',
      weight: 50,
      valueMin: 10, valueMax: 50
    },
    nitro: {
      type: 'nitro', sprite: 'item_nitro',
      weight: 20,
      value: 20
    },
    wrench: {
      type: 'wrench', sprite: 'item_wrench',
      weight: 15,
      value: 30
    },
    magnet: {
      type: 'magnet', sprite: 'item_magnet',
      weight: 10,
      duration: 5
    },
    shield: {
      type: 'shield', sprite: 'item_shield',
      weight: 5,
      charges: 1
    }
  };

  // ============================================================
  // 일일 도전 10개 (GDD 6.2)
  // ============================================================
  DD.Data.DAILY_CHALLENGES = [
    {
      id: 'pass_master',
      desc: '칼치기 마스터: 1판에 칼치기 50회 성공',
      target: 50,
      metric: 'closePasses'
    },
    {
      id: 'no_accident',
      desc: '무사고 달인: 10km 무사고 주행',
      target: 10000,
      metric: 'noAccidentDistance'
    },
    {
      id: 'nitro_lover',
      desc: '니트로 애호가: 1판에 니트로 5회 사용',
      target: 5,
      metric: 'nitroUses'
    },
    {
      id: 'combo_record',
      desc: '콤보 신기록: 콤보 20연속 달성',
      target: 20,
      metric: 'maxCombo'
    },
    {
      id: 'reverse_expert',
      desc: '역주행 전문가: 역주행 모드에서 5km 주행',
      target: 5000,
      metric: 'reverseDistance'
    },
    {
      id: 'rain_dance',
      desc: '비 오는 날의 춤: 비 날씨에서 15km 주행',
      target: 15000,
      metric: 'rainDistance'
    },
    {
      id: 'night_hunter',
      desc: '밤의 사냥꾼: 밤 시간대에 20km 주행',
      target: 20000,
      metric: 'nightDistance'
    },
    {
      id: 'construction',
      desc: '공사 구간 돌파: 공사 장애물 10개 회피',
      target: 10,
      metric: 'conesAvoided'
    },
    {
      id: 'coin_collector',
      desc: '코인 수집가: 1판에 코인 1,000개 획득',
      target: 1000,
      metric: 'coins'
    },
    {
      id: 'final_boss',
      desc: '최종 보스: 30km 주행 (고난도)',
      target: 30000,
      metric: 'distance'
    }
  ];

  // ============================================================
  // 업적 12개 (GDD 9.1)
  // ============================================================
  DD.Data.ACHIEVEMENTS = [
    { id: 'first_blood', desc: '첫 출발: 게임 1회 플레이', target: 1, metric: 'gamesPlayed' },
    { id: 'km_1', desc: '1km 달인: 1km 주행', target: 1000, metric: 'totalDistance' },
    { id: 'km_10', desc: '10km 달인: 10km 주행', target: 10000, metric: 'totalDistance' },
    { id: 'km_50', desc: '50km 달인: 50km 주행', target: 50000, metric: 'totalDistance' },
    { id: 'pass_100', desc: '칼치기 100회: 총 칼치기 100회', target: 100, metric: 'totalPasses' },
    { id: 'combo_10', desc: '콤보 10: 10연속 칼치기', target: 10, metric: 'maxCombo' },
    { id: 'combo_50', desc: '콤보 50: 50연속 칼치기', target: 50, metric: 'maxCombo' },
    { id: 'no_accident_10', desc: '무사고 10km: 10km 무사고', target: 10000, metric: 'noAccidentDistance' },
    { id: 'nitro_100', desc: '니트로 100회: 니트로 100회 사용', target: 100, metric: 'totalNitroUses' },
    { id: 'collector_5', desc: '차량 수집가: 차량 5대 소유', target: 5, metric: 'carsOwned' },
    { id: 'full_garage', desc: '완벽한 차고: 차량 8대 모두 소유', target: 8, metric: 'carsOwned' },
    { id: 'daily_champ', desc: '일일 챔피언: 일일 도전 10회 클리어', target: 10, metric: 'dailyClears' }
  ];

  // ============================================================
  // 장애물 정의 (GDD 7.2)
  // ============================================================
  DD.Data.OBSTACLES = {
    cone: {
      type: 'cone', sprite: 'prop_cone',
      width: 0.3, length: 0.5,
      speed: 0,
      damage: 15
    },
    cargo: {
      type: 'cargo', sprite: 'prop_barrier',
      width: 0.6, length: 1.0,
      speed: 0,
      damage: 20
    },
    oil: {
      type: 'oil', sprite: 'prop_oil',
      width: 1.0, length: 2.0,
      speed: 0,
      handlingPenalty: 50,
      duration: 3
    },
    ghost: {
      type: 'ghost', sprite: 'traffic_sedan',
      width: 0.8, length: 4,
      speedMin: 0.7, speedMax: 0.85,
      damage: 25,
      moods: ['night', 'rain']
    }
  };

  // ============================================================
  // 저장 키 (기술 추가 명세 F)
  // ============================================================
  DD.Data.STORAGE_KEYS = {
    save: 'krbeta_save_v1',
    best: 'krbeta_best_v1',
    settings: 'krbeta_settings_v1'
  };

  // ============================================================
  // 성능 상한 (기술 추가 명세 D)
  // ============================================================
  DD.Data.LIMITS = {
    maxTraffic: 30,
    maxPropsPerSegment: 2,
    maxParticles: 120
  };

  // ============================================================
  // 기본 저장 데이터
  // ============================================================
  DD.Data.DEFAULT_SAVE = {
    coins: 0,
    unlockedCars: ['car_01'],
    selectedCar: 'car_01',
    upgrades: {
      car_01: { engine: 0, tires: 0, aero: 0, nitro: 0 }
    },
    highScores: {
      endless: 0,
      daily: 0
    },
    achievements: [],
    totalDistance: 0,
    totalPasses: 0,
    totalNitroUses: 0,
    gamesPlayed: 0,
    dailyClears: 0
  };

  DD.Data.DEFAULT_SETTINGS = {
    volume: 0.8,
    controlScheme: 'keyboard',
    graphics: 'high'
  };

  // ============================================================
  // 미션 (2026-11 R8): 한 판 기준 목표. 차고에 3개가 걸려 있고, 달성하면 코인을 받고 새 미션으로 바뀐다.
  // stat: 한 판 동안 세는 값 (save.js 의 runStats), goal: 목표치, reward: 코인
  // ============================================================
  DD.Data.MISSIONS = [
    { id: 'm_pass10', text: '한 판에 칼치기 10회', stat: 'passes', goal: 10, reward: 60 },
    { id: 'm_pass25', text: '한 판에 칼치기 25회', stat: 'passes', goal: 25, reward: 150 },
    { id: 'm_pass50', text: '한 판에 칼치기 50회', stat: 'passes', goal: 50, reward: 320 },
    { id: 'm_super5', text: '초근접 칼치기 5회', stat: 'supers', goal: 5, reward: 80 },
    { id: 'm_super15', text: '초근접 칼치기 15회', stat: 'supers', goal: 15, reward: 220 },
    { id: 'm_combo5', text: '콤보 5 달성', stat: 'maxCombo', goal: 5, reward: 70 },
    { id: 'm_combo10', text: '콤보 10 달성', stat: 'maxCombo', goal: 10, reward: 180 },
    { id: 'm_combo20', text: '콤보 20 달성', stat: 'maxCombo', goal: 20, reward: 400 },
    { id: 'm_dist3', text: '한 판에 3km 달리기', stat: 'distance', goal: 3000, reward: 60 },
    { id: 'm_dist8', text: '한 판에 8km 달리기', stat: 'distance', goal: 8000, reward: 180 },
    { id: 'm_dist15', text: '한 판에 15km 달리기', stat: 'distance', goal: 15000, reward: 350 },
    { id: 'm_clean2', text: '무사고로 2km', stat: 'cleanDist', goal: 2000, reward: 90 },
    { id: 'm_clean5', text: '무사고로 5km', stat: 'cleanDist', goal: 5000, reward: 260 },
    { id: 'm_truck3', text: '트럭·버스 아슬아슬 3대', stat: 'heavyPasses', goal: 3, reward: 80 },
    { id: 'm_truck10', text: '트럭·버스 아슬아슬 10대', stat: 'heavyPasses', goal: 10, reward: 240 },
    { id: 'm_nitro5', text: '니트로 중 칼치기 5회', stat: 'nitroPasses', goal: 5, reward: 90 },
    { id: 'm_nitro15', text: '니트로 중 칼치기 15회', stat: 'nitroPasses', goal: 15, reward: 260 },
    { id: 'm_curve5', text: '급커브에서 칼치기 5회', stat: 'curvePasses', goal: 5, reward: 100 },
    { id: 'm_sling2', text: '슬립스트림 새총 2회', stat: 'slingshots', goal: 2, reward: 110 },
    { id: 'm_coin20', text: '길 위 코인 20개 줍기', stat: 'coinsPicked', goal: 20, reward: 70 },
    { id: 'm_score20k', text: '한 판에 20,000점', stat: 'score', goal: 20000, reward: 100 },
    { id: 'm_score80k', text: '한 판에 80,000점', stat: 'score', goal: 80000, reward: 300 }
  ];
  // 오늘의 목표: 날짜로 정해지는 2개 (서버 없이). 보상이 크다
  DD.Data.DAILY_GOALS = [
    { id: 'd_pass40', text: '오늘: 한 판에 칼치기 40회', stat: 'passes', goal: 40, reward: 400 },
    { id: 'd_combo15', text: '오늘: 콤보 15 달성', stat: 'maxCombo', goal: 15, reward: 400 },
    { id: 'd_dist12', text: '오늘: 한 판에 12km', stat: 'distance', goal: 12000, reward: 400 },
    { id: 'd_clean4', text: '오늘: 무사고로 4km', stat: 'cleanDist', goal: 4000, reward: 450 },
    { id: 'd_super12', text: '오늘: 초근접 칼치기 12회', stat: 'supers', goal: 12, reward: 450 },
    { id: 'd_truck8', text: '오늘: 트럭·버스 아슬아슬 8대', stat: 'heavyPasses', goal: 8, reward: 400 },
    { id: 'd_curve10', text: '오늘: 급커브 칼치기 10회', stat: 'curvePasses', goal: 10, reward: 450 },
    { id: 'd_score60k', text: '오늘: 한 판에 60,000점', stat: 'score', goal: 60000, reward: 400 }
  ];

})();
