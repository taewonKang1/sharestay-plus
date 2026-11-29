# 좀비 하우스 3D — 외부 자원 출처와 라이선스

게임에 들어간 외부 코드·모델·텍스처는 모두 아래에 적었다. 전부 같은 출처(이 저장소)에서 서빙되며 외부 URL 을 부르지 않는다.

## 코드

| 파일 | 출처 | 라이선스 |
|---|---|---|
| `js/vendor/three/three.module.min.js` | three.js r170 (0.170.0), https://github.com/mrdoob/three.js | MIT (`js/vendor/three/LICENSE`) |
| `js/vendor/three/GLTFLoader.js`, `SkeletonUtils.js`, `BufferGeometryUtils.js` | three.js r170 `examples/jsm` (import 경로만 `./three.module.min.js` 로 바꿈) | MIT |
| `js/vendor/cannon-es.js` | cannon-es 0.20.0 (`dist/cannon-es.js`, 고치지 않음), https://github.com/pmndrs/cannon-es — 3부 건물 무너짐 파편만(js/r3d/act3_3d.js 가 처음 무너질 때 불러옴) | MIT (`js/vendor/cannon-es.LICENSE`) |

## 3D 모델 (`assets/3d/*.glb`)

모두 Quaternius(https://quaternius.com) 의 CC0 1.0 (퍼블릭 도메인) 모델. 받은 곳: https://github.com/beep2bleep/FreeAssetsByKenneyNLandQuaternius 의 `FreeModels by Quaternius[Patreon]/` (Quaternius 원본 묶음 재배포, CC0).
Blender 5.3 으로 재질 색을 정점 색으로 굽고(알파 = 재질 역할), 쓰는 애니메이션만 남기고, 텍스처 없이 GLB 로 내보냄.

| 파일 | 원본 | 쓰임 |
|---|---|---|
| `man_casual.glb` | Animated Men Characters (Feb 2019) — Male_Casual (Man_Walk/Run/Punch/Death/Idle/SwordSlash 동작 포함) | 러너 로이, 스피드 데몬(보스). 사람 좀비 모두의 동작 원본 |
| `man_suit.glb` | Animated Men Characters (Feb 2019) — Male_Suit | 탱커 톰, 하이브리드(보스) |
| `man_long.glb` | Animated Men Characters (Feb 2019) — Male_LongSleeve | 리모컨 리 |
| `man_shirt.glb` | Animated Men Characters (Feb 2019) — Male_Shirt | 스플래터 |
| `woman.glb` | Animated Women Characters (Feb 2019) — Female_Casual | 반짝이 베티 |
| `zombie.glb` | Zombie Animated (Jan 2018) — ZombieWalk/Run/Bite/Idle | 슬로우 짐, 거인 그랜트(보스) |
| `gun_pistol.glb`, `gun_rifle.glb`, `gun_shotgun.glb`, `gun_sniperrifle.glb` | Animated FPS Guns (Jun 2018) — gun_Pistol/Rifle/Shotgun/SniperRifle (Fire/Reload 동작) | 글록 17, AK-47, 레밍턴 870, AWM 1인칭 모델 |

MP5·RPG-7(PG-7 탄두)·터렛 7종·금고·철문·함정·장식·가구는 `js/r3d/*.js` 에서 코드로 만든 기하(외부 자원 없음).
⭐ 전설 무기 5정(M134 미니건·AA-12·바렛 M82A1·M32 MGL·TR-7 테슬라 레일건)과 40mm 유탄도 `js/r3d/view3d.js`·`js/r3d/fx3d.js` 에서 코드로 만든 기하(외부 자원 없음, 실제 총 생김새를 참고해 상자·원기둥으로 만듦).

## 총·탄약 그림 (`assets/weapon_g_*.png`, `assets/icon_a_*.png`)

예전 2D 만화 그림을 지우고, 게임 안 3D 1인칭 모델(위 Quaternius CC0 GLB 와 코드로 만든 총)을 three.js 로 같은 각도·조명에서 투명 PNG(160px)로 렌더했다.
`weapon_g_*_op.png` 는 전설 초대용량 탄창을 끼운 모습, `weapon_g_<전설 무기>_<파츠 id>.png` 는 그 전설 파츠를 단 모습. 탄약 아이콘은 코드로 만든 탄(탄피·탄두·산탄·PG-7·40mm·에너지 셀)을 같은 방법으로 렌더. 새 외부 자원 없음.

## 텍스처 (`assets/tex/*.jpg`)

모두 Poly Haven(https://polyhaven.com) CC0 1.0. 512px(잔디만 1024px)로 줄여 JPG 로 저장, `_diff` = 색, `_nor` = OpenGL 노멀 맵.

aerial_grass_rock, asphalt_02, park_dirt, brown_planks_03, red_brick_03, metal_plate, blue_metal_plate, beige_wall_001,
laminate_floor_02, herringbone_parquet, interior_tiles, roof_tiles, bark_brown_01, concrete_floor_02, dark_wooden_planks

실내 벽지·천장·벽 그림·러그·핏자국·불꽃 등은 기존 `js/gfx.js` 와 `js/r3d/tex3d.js` 가 캔버스에 직접 그린다.
요새화 단계(`js/r3d/fort3d.js`)의 모래주머니 천, 노랑·검정 경고 줄무늬, 단계별 문짝 그림, 투광등 빛 원뿔도 캔버스에 직접 그린 것(외부 자원 추가 없음). 콘크리트·강판은 위 Poly Haven concrete_floor_02, metal_plate 을 다시 씀.

## 참고한 기법(코드 복사 아님)

- 자동 품질 단계: Babylon.js SceneOptimizer 의 단계식 해상도 낮춤 개념(Apache-2.0) — 이미 `js/main.js` 에 있던 것을 픽셀 비율·그림자에 연결.
- 비례 항법 유도(js/missiles.js, 게임 쪽 코드).
