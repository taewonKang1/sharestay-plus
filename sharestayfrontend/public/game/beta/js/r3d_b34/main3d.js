// 좀비 하우스 3D 렌더러 — DD.Render (three.js WebGL)
// 예전 레이캐스터(js/render.js)와 같은 공개 API 를 낸다: init/update/draw/setQuality/quality/setResolution/project/size/…
// 게임 논리(판정·길찾기)는 그대로, 그림만 3D. 시뮬레이션 스텝마다 update(dt) 가 불리고 화면마다 draw() 한 번.
// 모듈 스크립트(defer)라 classic 스크립트(main.js 등) 다음, DOMContentLoaded(Main.init) 전에 실행된다.
import * as THREE from '../vendor/three/three.module.min.js';
import { FH, EYE, zH } from './geo3d.js';
import * as T from './tex3d.js';
import { World } from './world3d.js';
import { Town } from './town3d.js';
import { Actors } from './actors3d.js';
import { Effects } from './fx3d.js';
import { ViewModel } from './view3d.js';
import { Hud } from './hud2d.js';
import { underground, restoreAmb } from './act2_3d.js';
import { Roof3D } from './roof3d.js';
import { Act3D } from './act3_3d.js';

const DD = window.DD;
const S = DD.State;
const TAU = Math.PI * 2;
const PITCH_MAX = 0.62, PITCH_MIN_UP = 0.85;
const HUD_H = 360;                         // 덮개(HUD) 논리 높이 — 예전 화면 높이와 같아 판정 여유(px)가 그대로
const BASE_TAN = 0.5;                      // 세로 시야 절반의 tan (예전 FOCAL = H 와 같음, 약 53°)

const isTouch = ('ontouchstart' in window) || (navigator.maxTouchPoints > 0);
const DPR = Math.min(3, window.devicePixelRatio || 1);
// 품질 단계 → 픽셀 비율·그림자·효과 양. 휴대폰은 픽셀 비율 상한을 낮게(발열)
const QUAL = [
    { pr: 0.6, shadow: false, parts: 0.4, lights: 1, anim: 3 },
    { pr: 0.75, shadow: false, parts: 0.6, lights: 2, anim: 2 },
    { pr: 1.0, shadow: false, parts: 0.85, lights: 3, anim: 1 },
    { pr: isTouch ? Math.min(DPR, 1.5) : Math.min(DPR, 2), shadow: true, parts: 1, lights: 3, anim: 1 }
];

const C = {                                // 모듈끼리 나누는 맥락
    THREE, scene: null, camera: null, renderer: null,
    time: 0, simT: 0, frame: 0, nightT: 0, q: 3, Q: QUAL[3], isTouch,
    viewer: { x: 16, y: 16, z: 0, fl: 0, inside: false, dir: 0 },
    hud: null, world: null, actors: null, fx: null, view: null,
    W: 640, H: HUD_H, focal: HUD_H, zoom: 1
};
window.__r3d = C;                          // 시험·디버그용

let ok = false, failed = false, canvas = null, hudCanvas = null;
let hemi, sun, amb, flash, sky, skyMat, pool = [];
let qLevel = 3, pendingDt = 0, phaseT = 10, lastPhase = '', menuT = 0, shakeT = 0, downT = 0;
// 큰 흔들림(미사일 발사·폭발): act3:shake {t, a} — a 는 세계 단위 흔들림 크기, 거리로 줄여서 보냄
let quakeT = 0, quakeT0 = 1, quakeA = 0;
// 폭발 빛(밤에도 잠깐 낮처럼): C.blastLight({k, over, dur, x, z, col}) — k 1 = 낮만큼, over > 0 = 낮보다 더 하얗게(ICBM)
// 빛 개수는 늘리지 않음(셰이더 재컴파일 없음): 해·하늘빛·안개·노출만 낮 쪽으로 섞었다가 줄어듦
const blasts = [];
let phaseLen = 90;
const tmpV = new THREE.Vector3(), tmpV2 = new THREE.Vector3();
const frustum = new THREE.Frustum(), projM = new THREE.Matrix4();
C.frustum = frustum;

function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }
function lerp(a, b, t) { return a + (b - a) * t; }

// ---------------------------------------------------------------- 만들기
function makeRenderer() {
    canvas = document.getElementById('game-canvas');
    if (!canvas) return false;
    let r;
    try {
        r = new THREE.WebGLRenderer({ canvas, antialias: !isTouch, alpha: false, powerPreference: isTouch ? 'low-power' : 'high-performance',
            stencil: false, depth: true, preserveDrawingBuffer: /[?&]test=1/.test(location.search) });
    } catch (e) {
        try { r = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: false, stencil: false }); }
        catch (e2) { return false; }
    }
    if (!r || !r.getContext()) return false;
    r.outputColorSpace = THREE.SRGBColorSpace;
    r.toneMapping = THREE.ACESFilmicToneMapping;
    r.toneMappingExposure = 1.0;
    r.shadowMap.enabled = false;
    r.shadowMap.type = THREE.PCFSoftShadowMap;
    r.info.autoReset = false;
    T.setAniso(r.capabilities.getMaxAnisotropy());
    canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); C.lost = true; }, false);
    canvas.addEventListener('webglcontextrestored', () => { C.lost = false; }, false);
    C.renderer = r;
    return true;
}

function showNoGL() {
    failed = true;
    const d = document.createElement('div');
    d.id = 'nogl';
    d.className = 'nogl';
    d.innerHTML = '<div class="nogl-card"><b>3D 그래픽을 켤 수 없어요</b><p>이 기기나 브라우저에서 WebGL 을 쓸 수 없습니다.<br>' +
        '브라우저를 최신으로 업데이트하거나, 설정에서 하드웨어 가속을 켠 뒤 다시 열어 주세요.<br>' +
        '(Chrome·Safari·Edge·삼성 인터넷 최신 버전에서 됩니다)</p></div>';
    document.body.appendChild(d);
}

function makeScene() {
    const scene = new THREE.Scene();
    C.scene = scene;
    scene.fog = new THREE.Fog(0xc7d8e6, 30, 110);
    const cam = new THREE.PerspectiveCamera(53.13, 16 / 9, 0.04, 220);
    cam.rotation.order = 'YXZ';
    C.camera = cam;
    scene.add(cam);
    hemi = new THREE.HemisphereLight(0xcfe3ff, 0x5b4b36, 1.2);
    scene.add(hemi);
    amb = new THREE.AmbientLight(0xffd9a8, 0);
    scene.add(amb);
    sun = new THREE.DirectionalLight(0xfff0d8, 2.6);
    sun.position.set(-14, 26, -10);
    sun.target.position.set(16, 0, 16);
    sun.shadow.mapSize.set(isTouch ? 1024 : 2048, isTouch ? 1024 : 2048);
    const sc = sun.shadow.camera;
    sc.left = -22; sc.right = 22; sc.top = 22; sc.bottom = -22; sc.near = 1; sc.far = 80;
    sun.shadow.bias = -0.0006;
    sun.shadow.normalBias = 0.03;
    scene.add(sun, sun.target);
    // 손전등(밤): 카메라에 붙음. 낮에는 세기 0 — 빛 개수를 늘 같게 해 셰이더 재컴파일을 막음
    flash = new THREE.SpotLight(0xfff2d6, 0, 26, 0.5, 0.55, 1.4);
    flash.position.set(0.12, -0.1, 0);
    flash.target.position.set(0, -0.6, -6);
    cam.add(flash, flash.target);
    // 점광원 풀: 0 총구, 1·2 폭발·터렛, 3 가까운 등불
    for (let i = 0; i < 4; i++) {
        const p = new THREE.PointLight(0xffc070, 0, 7, 1.6);
        p.position.set(0, -50, 0);
        scene.add(p);
        pool.push(p);
    }
    C.pool = pool;
    // 하늘
    skyMat = T.skyMaterial();
    sky = new THREE.Mesh(new THREE.SphereGeometry(180, 24, 12), skyMat);
    sky.frustumCulled = false;
    sky.renderOrder = -10;
    scene.add(sky);
    // 주변광 반사(IBL): 하늘 그라데이션을 PMREM 으로 한 번 구움 — 금속(금고·터렛·총)이 검게 보이지 않게
    try {
        const pm = new THREE.PMREMGenerator(C.renderer);
        const es = new THREE.Scene();
        const eg = new THREE.SphereGeometry(10, 16, 8);
        const cols = [], pos = eg.attributes.position;
        for (let i = 0; i < pos.count; i++) {
            const y = pos.getY(i) / 10;
            const c = y > 0 ? new THREE.Color(0xa8c8ee).lerp(new THREE.Color(0x5a88c8), y) : new THREE.Color(0x8a7a62).lerp(new THREE.Color(0x3a3228), -y);
            cols.push(c.r, c.g, c.b);
        }
        eg.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
        es.add(new THREE.Mesh(eg, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide })));
        scene.environment = pm.fromScene(es, 0.04).texture;
        pm.dispose();
    } catch (e) { }
    // 달
    const moon = new THREE.Mesh(new THREE.CircleGeometry(4.5, 24), new THREE.MeshBasicMaterial({ color: 0xe8ecff, fog: false, transparent: true, opacity: 0 }));
    moon.name = 'moon';
    scene.add(moon);
    C.moon = moon;
}

// ---------------------------------------------------------------- 크기·품질
function resize() {
    if (!C.renderer) return;
    const iw = Math.max(1, window.innerWidth || 1280), ih = Math.max(1, window.innerHeight || 720);
    const pr = C.Q.pr;
    C.renderer.setPixelRatio(pr);
    C.renderer.setSize(iw, ih, false);
    C.camera.aspect = iw / ih;
    C.camera.updateProjectionMatrix();
    C.W = Math.round(HUD_H * iw / ih);
    C.H = HUD_H;
    if (C.hud) C.hud.resize(iw, ih, C.W, C.H);
    if (C.view) C.view.resize(iw / ih);
}
function setQuality(lv) {
    lv = clamp(lv | 0, 0, 3);
    if (lv === qLevel && C.renderer && C._qApplied) return;
    qLevel = lv; C.q = lv; C.Q = QUAL[lv]; C._qApplied = true;
    if (!C.renderer) return;
    const sh = !!C.Q.shadow;
    if (C.renderer.shadowMap.enabled !== sh) {
        C.renderer.shadowMap.enabled = sh;
        sun.castShadow = sh;
        C.scene.traverse(o => { if (o.material) { const ms = Array.isArray(o.material) ? o.material : [o.material]; for (const m of ms) m.needsUpdate = true; } });
    }
    resize();
}
function setZoom(zm) {
    if (zm === C.zoom) return;
    C.zoom = zm;
    C.camera.fov = 2 * Math.atan(BASE_TAN / zm) * 180 / Math.PI;
    C.camera.updateProjectionMatrix();
}

// ---------------------------------------------------------------- 공개 도우미
function feetZ() { return (typeof S.pz === 'number' && isFinite(S.pz)) ? S.pz : (S.floor | 0); }
function project(wx, wy, wz) {
    if (!ok) return null;
    const cam = C.camera;
    const cs = Math.cos(C.viewer.dir), sn = Math.sin(C.viewer.dir);
    const depth = (wx - cam.position.x) * cs + (wy - cam.position.z) * sn;
    if (depth <= 0.05) return null;
    tmpV.set(wx, (wz || 0) * FH, wy).project(cam);
    if (tmpV.z > 1) return null;
    return { x: (tmpV.x + 1) * 0.5 * C.W, y: (1 - tmpV.y) * 0.5 * C.H, scale: C.H * C.zoom / depth, depth };
}
C.project = project;

// ---------------------------------------------------------------- 사건
function onEvents() {
    const B = DD.Bus;
    B.on('player:down', () => { downT = 999; });
    B.on('player:revive', () => { downT = 0; });
    B.on('game:over', () => { downT = 999; });
    // 같은 때로 다시 시작(새 게임·불러오기)이면 전환 효과 없이 바로
    B.on('night:start', () => { phaseT = lastPhase === 'night' ? 999 : 0; lastPhase = 'night'; phaseLen = Math.max(20, S.timeLeft || 90); });
    B.on('day:start', () => { phaseT = lastPhase === 'day' ? 999 : 0; lastPhase = 'day'; phaseLen = Math.max(20, S.timeLeft || 90); });
    B.on('weapon:fired', (p) => { if (p && (p.gid === 'g_rocket' || p.gid === 'g_shotgun')) shakeT = Math.max(shakeT, p.gid === 'g_rocket' ? 0.2 : 0.1); });
    B.on('boss:slam', () => { shakeT = Math.max(shakeT, 0.45); });
    B.on('act3:shake', (p) => {
        shakeT = Math.max(shakeT, (p && p.t) || 0.4);
        if (p && p.a > 0) {
            const cur = quakeT > 0 ? quakeA * Math.pow(quakeT / quakeT0, 1.3) : 0;
            if (p.a >= cur) { quakeA = Math.min(1.2, p.a); quakeT = quakeT0 = Math.max(0.1, p.t || 0.6); }
        }
    });
    B.on('game:reset', () => { blasts.length = 0; quakeT = 0; });
}

// ---------------------------------------------------------------- 매 스텝
function update(dt) {
    if (!ok) return;
    dt = dt || 0;
    C.simT += dt;
    pendingDt += dt;
    phaseT += dt;
    if (S.phase && S.phase !== lastPhase) { phaseT = lastPhase === '' ? 999 : 0; lastPhase = S.phase; }
    shakeT = Math.max(0, shakeT - dt);
    quakeT = Math.max(0, quakeT - dt);
    for (let i = blasts.length - 1; i >= 0; i--) { blasts[i].t += dt; if (blasts[i].t >= blasts[i].dur) blasts.splice(i, 1); }
    if (S.state !== 'gameover' && S.state !== 'ending' && downT < 900) downT = Math.max(0, downT - dt);
    if (S.state === 'day' && downT > 900 && (S.hp || 0) > 0) downT = 0;
    if (S.state === 'menu') menuT += dt;
    if (C.fx) C.fx.step(dt);
    if (C.hud) C.hud.step(dt);
}

// ---------------------------------------------------------------- 빛·하늘
const DAY = { hs: new THREE.Color(0xcfe3ff), hg: new THREE.Color(0x6b5a40), sun: new THREE.Color(0xfff0d8), fog: new THREE.Color(0xc9d9e6),
    top: new THREE.Color(0x3d7fd6), mid: new THREE.Color(0xa9d0f0), bot: new THREE.Color(0xd9e5ec) };
const DUSK = { sun: new THREE.Color(0xffb070), fog: new THREE.Color(0xd8b8a0), top: new THREE.Color(0x4a5fa8), mid: new THREE.Color(0xf0b890) };
const NIGHT = { hs: new THREE.Color(0x30406e), hg: new THREE.Color(0x0b0d14), sun: new THREE.Color(0x9fb4ff), fog: new THREE.Color(0x0b1122),
    top: new THREE.Color(0x02040c), mid: new THREE.Color(0x0e1830), bot: new THREE.Color(0x0a0f1c) };
const cA = new THREE.Color(), cB = new THREE.Color();

function lighting(isMenu) {
    const n = C.nightT, inside = C.viewer.inside;
    // 해 높이: 낮 동안 아침 → 저녁, 밤에는 달
    const prog = clamp(1 - (S.timeLeft || 0) / phaseLen, 0, 1);
    let az, el;
    if (isMenu) { az = 2.3; el = 0.5; }
    else if (S.phase === 'night') { az = 1.2 + prog * 1.4; el = 0.55 + 0.25 * Math.sin(prog * Math.PI); }
    else { az = 0.35 + prog * 2.4; el = 0.35 + 0.65 * Math.sin(0.15 + prog * 0.85 * Math.PI); }
    const dusk = S.phase === 'night' || isMenu ? 0 : clamp((prog - 0.72) / 0.28, 0, 1);
    const ce = Math.cos(el);
    const sd = tmpV2.set(Math.cos(az) * ce, Math.sin(el), Math.sin(az) * ce);
    sun.position.set(16 + sd.x * 40, sd.y * 40, 16 + sd.z * 40);
    sun.target.position.set(16, 0, 16);
    // 색
    cA.copy(DAY.sun).lerp(DUSK.sun, dusk);
    sun.color.copy(cA).lerp(NIGHT.sun, n);
    sun.intensity = lerp(lerp(2.7, 1.6, dusk), 0.32, n) * (inside ? 0.55 : 1);
    hemi.color.copy(DAY.hs).lerp(NIGHT.hs, n);
    hemi.groundColor.copy(DAY.hg).lerp(NIGHT.hg, n);
    hemi.intensity = lerp(1.15, 0.45, n) * (inside ? 0.7 : 1);
    // 실내: 따뜻한 조명(밤엔 천장등이 켜짐)
    amb.intensity = inside ? lerp(0.35, 0.75, n) : lerp(0, 0.04, n);
    const fogC = cA.copy(DAY.fog).lerp(DUSK.fog, dusk * 0.6).lerp(NIGHT.fog, n);
    C.scene.fog.color.copy(fogC);
    C.scene.fog.near = lerp(32, 10, n);
    C.scene.fog.far = lerp(120, 48, n);
    S.fogFar = C.scene.fog.far;   // turrets.js: 안개 너머(안 보이는 곳) 좀비는 노리지 않음
    const u = skyMat.uniforms;
    u.top.value.copy(DAY.top).lerp(DUSK.top, dusk).lerp(NIGHT.top, n);
    u.mid.value.copy(DAY.mid).lerp(DUSK.mid, dusk).lerp(NIGHT.mid, n);
    u.bot.value.copy(fogC);
    u.sunDir.value.copy(sd);
    u.sunCol.value.copy(sun.color).multiplyScalar(lerp(1, 0.0, n));
    u.glow.value = lerp(0.35, 0.0, n) + dusk * 0.5;
    u.stars.value = n;
    // 달(밤): 해 방향 반대편 높이
    const moon = C.moon;
    moon.material.opacity = n;
    moon.visible = n > 0.02;
    moon.position.set(C.camera.position.x + sd.x * 150, C.camera.position.y + sd.y * 150, C.camera.position.z + sd.z * 150);
    moon.lookAt(C.camera.position);
    // 손전등
    flash.intensity = isMenu ? 0 : n * 24;
    C.renderer.toneMappingExposure = lerp(1.0, 1.25, n);
    C.scene.environmentIntensity = lerp(0.55, 0.08, n) * (inside ? 0.6 : 1);
    applyBlast(isMenu, inside);
    // 2부 지하(땅속): 해·하늘빛 끄고 형광등
    C.under = !isMenu && C.viewer.fl < 0;
    if (C.under) underground(C, { sun, hemi, amb, flash }); else restoreAmb({ amb });
}

// ---------------------------------------------------------------- 폭발 빛(밤에도 낮처럼, 1~2.5초에 걸쳐 원래대로)
function blastLight(o) {
    if (!o || !(o.k > 0)) return;
    if (blasts.length >= 10) blasts.shift();
    blasts.push({ k: o.k, over: o.over || 0, dur: Math.max(0.2, o.dur || 1.5), att: Math.max(0.01, o.att || 0.05), x: +o.x || 16, z: +o.z || 16,
        col: new THREE.Color(o.col == null ? 0xffe0b0 : o.col), t: 0 });
}
C.blastLight = blastLight;
C.blastK = 0;
const cBl = new THREE.Color(), cW = new THREE.Color(0xffffff);
function applyBlast(isMenu, inside) {
    let inv = 1, over = 0, best = null, bl = 0;
    for (const b of blasts) {
        const hold = b.att + (b.dur - b.att) * 0.5, L = b.t < b.att ? b.t / b.att : b.t < hold ? 1 : (function (u) { u = Math.min(1, u); return 1 - u * u * (3 - 2 * u); })((b.t - hold) / Math.max(0.05, b.dur - hold));   // 켜짐 → 절반 동안 낮 유지 → 부드럽게 밤으로
        const l = Math.min(1, b.k * L);
        inv *= 1 - l; over = Math.max(over, b.over * L);
        if (l > bl) { bl = l; best = b; }
    }
    const k = 1 - inv;
    C.blastK = k + over;
    if (k < 0.002 || isMenu || !best || C.viewer.fl < 0) return;
    const col = best.col, ow = Math.min(1, over);
    // 해(밤엔 달) 방향을 폭발 쪽으로: 그림자가 폭발 반대로 길게
    let dx = best.x - 16, dz = best.z - 16;
    const dl = Math.hypot(dx, dz);
    if (dl > 1) {
        dx /= dl; dz /= dl;
        tmpV.set(16 + dx * 30, 26, 16 + dz * 30);
        sun.position.lerp(tmpV, k);
    }
    // 진짜 낮 값(DAY · 낮 세기)으로 섞음 — 색 입힌 빛이 아니라 건물이 낮 색·음영 그대로 보이게(폭발 색은 아주 조금만)
    cBl.copy(DAY.sun).lerp(col, 0.08).lerp(cW, ow * 0.6);
    sun.color.lerp(cBl, k);
    sun.intensity = lerp(sun.intensity, 2.7 * (inside ? 0.55 : 1), k) + over * 2.2;
    cBl.copy(DAY.hs).lerp(cW, ow * 0.7);
    hemi.color.lerp(cBl, k);
    cBl.copy(DAY.hg).lerp(cW, ow * 0.4);
    hemi.groundColor.lerp(cBl, k);
    hemi.intensity = lerp(hemi.intensity, 1.15 * (inside ? 0.7 : 1), k) + over * 1.4;
    if (!inside) amb.intensity = lerp(amb.intensity, 0, k) + over * 0.5;
    const fog = C.scene.fog;
    cBl.copy(DAY.fog).lerp(col, 0.06).lerp(cW, ow * 0.7);
    fog.color.lerp(cBl, k);
    // 안개를 낮보다도 멀리 밀어 먼 마을 건물까지 보이게(카메라 끝 220 안) — S.fogFar(터렛 판정)는 위에서 이미 정함, 그대로
    fog.near = lerp(fog.near, 45, k); fog.far = lerp(fog.far, 175, k);
    const u = skyMat.uniforms;
    cBl.copy(DAY.top).lerp(cW, ow * 0.5);
    u.top.value.lerp(cBl, k);
    cBl.copy(DAY.mid).lerp(cW, ow * 0.6);
    u.mid.value.lerp(cBl, k);
    u.bot.value.copy(fog.color);
    u.stars.value *= 1 - k;
    C.moon.material.opacity *= 1 - k;
    flash.intensity *= 1 - k;
    C.renderer.toneMappingExposure = lerp(C.renderer.toneMappingExposure, 1.0, k) + over * 0.55;
    C.scene.environmentIntensity = lerp(C.scene.environmentIntensity, 0.55 * (inside ? 0.6 : 1), k) + over * 0.3;
}

// 점광원 풀 배치: 총구(0), 효과(1,2), 가까운 등불(3)
function placeLamps() {
    const v = C.viewer, n = C.nightLook == null ? C.nightT : C.nightLook, w = C.world;
    const p3 = pool[3];
    if (C.under) return;     // 지하: underground() 가 천장등을 놓음
    let best = null, bd = 1e9;
    if (n > 0.05 && w) {
        const fl = v.inside ? v.fl : -1;
        const list = fl >= 0 ? w.ceilLamps[fl] : w.lamps.concat(C.actors ? C.actors.decorLamps : []);
        for (const L of list) {
            const d = (L.x - v.x) * (L.x - v.x) + (L.y - v.y) * (L.y - v.y);
            if (d < bd) { bd = d; best = L; }
        }
        if (fl < 0 && C.town && C.town.root.visible) { const t = C.town.nearestLamp(v.x, v.y); if (t && t.d < bd) { bd = t.d; best = t.L; } }
    }
    if (best && C.Q.lights >= 2) {
        p3.position.set(best.x, best.z, best.y);
        p3.color.setHex(0xffcf8a);
        p3.distance = v.inside ? 6 : 8;
        p3.intensity = n * (v.inside ? 5 : 4);
    } else p3.intensity = 0;
}

// ---------------------------------------------------------------- 카메라
function placeCamera(isMenu, vm) {
    const cam = C.camera, v = C.viewer;
    if (isMenu) {
        const a = menuT * 0.12;
        const w = C.world, cx = w && w.fp ? (w.fp[0] + w.fp[2] + 1) / 2 : 16, cz = w && w.fp ? (w.fp[1] + w.fp[3] + 1) / 2 : 16;
        cam.position.set(cx + Math.cos(a) * 12.5, 3.4, cz + Math.sin(a) * 12.5);
        cam.lookAt(cx, 2.0, cz);
        v.x = cam.position.x; v.y = cam.position.z; v.z = 0; v.fl = 0; v.inside = false;
        v.dir = Math.atan2(cz - cam.position.z, cx - cam.position.x);
        setZoom(1);
        return;
    }
    if (C.camOverride) {   // 시험용 자유 카메라 {x, y(칸), h(세계 높이), dir, pitch}
        const o = C.camOverride;
        cam.position.set(o.x, o.h, o.y);
        cam.rotation.set(o.pitch || 0, -o.dir - Math.PI / 2, 0, 'YXZ');
        quakeCam(cam, 1);
        v.x = o.x; v.y = o.y; v.z = o.h / FH; v.fl = clamp(Math.floor(o.h / FH), -1, 2); v.dir = o.dir;
        v.inside = !!(C.world && C.world.insideRect(o.x, o.y)) && o.h < 3 * FH;
        setZoom(1);
        return;
    }
    const fz = feetZ();
    v.x = S.px; v.y = S.py; v.z = fz; v.fl = clamp(S.floor | 0, -1, 3); v.dir = S.dir || 0;
    v.inside = (S.floor | 0) < 3 && !!(DD.Map && DD.Map.inFoot && DD.Map.inFoot(S.px, S.py)) && C.world && C.world.insideRect(S.px, S.py);
    const st = S.state;
    const zm = (st !== 'day' && st !== 'night') ? 1 : Math.max(1, +S.zoom || 1);
    setZoom(zm);
    const pmin = (S.floor | 0) > 0 ? -PITCH_MIN_UP : -PITCH_MAX;
    const pitch = clamp(+S.pitch || 0, pmin, PITCH_MAX);
    let ex = S.px, ey = (fz + EYE) * FH, ez = S.py;
    if (DD.Roof && DD.Roof.manning && DD.Roof.manning()) ey += 1.12;   // 높은 기관총 받침대: 총 뒤 눈높이로 올라섬
    const shake = Math.max((vm && vm.shake) ? vm.shake : 0, Math.min(1, shakeT * 2.2));
    if (shake > 0) { ex += (Math.random() - 0.5) * shake * 0.05; ey += (Math.random() - 0.5) * shake * 0.05; }
    // 위층 창가에서 내려다보면 몸을 창밖으로 내민다(카메라가 창 구멍을 지나 벽판 바깥까지) — 창턱·안벽에 마당이 가리지 않게
    const lt = (S.floor | 0) > 0 && (st === 'day' || st === 'night') ? windowLean(S.px, S.py, v.dir, S.floor | 0) * clamp((-pitch - 0.2) / 0.25, 0, 1) : 0;
    leanCur += (lt - leanCur) * Math.min(1, 0.25);
    if (leanCur < 0.005) leanCur = 0;
    S.camLean = leanCur;   // weapons.js traceShot: 조준 높이를 카메라 자리 기준으로
    if (leanCur > 0) { ex += Math.cos(v.dir) * leanCur; ez += Math.sin(v.dir) * leanCur; }
    cam.position.set(ex, ey, ez);
    cam.rotation.set(pitch, -v.dir - Math.PI / 2, 0, 'YXZ');
    quakeCam(cam, 0.6);
}
// 큰 흔들림: 부드러운 떨림(사인 몇 개) — 위치 + 조금 기울어짐. 보이는 것만(조준·판정은 그대로)
function quakeCam(cam, k) {
    if (quakeT <= 0 || quakeA <= 0) return;
    const q = quakeA * Math.pow(quakeT / quakeT0, 1.3) * k, t = C.time;
    const nx = Math.sin(t * 41.3) * 0.6 + Math.sin(t * 23.1 + 1.7) * 0.4, ny = Math.sin(t * 37.7 + 0.6) * 0.6 + Math.sin(t * 19.3 + 2.9) * 0.4, nz = Math.sin(t * 43.9 + 2.2) * 0.6 + Math.sin(t * 27.1 + 0.3) * 0.4;
    cam.position.x += nx * q; cam.position.y += ny * q * 0.8; cam.position.z += nz * q;
    cam.rotation.x += ny * q * 0.05; cam.rotation.z += nx * q * 0.04; cam.rotation.y += nz * q * 0.02;
}
let leanCur = 0;
// 바라보는 쪽 1칸 안에 위층 창('O')이 있으면: 벽판 바깥면까지 거리 + 조금(없으면 0)
function windowLean(x, y, dir, fl) {
    const M = DD.Map;
    if (!M || !M.cell) return 0;
    const dx = Math.cos(dir), dy = Math.sin(dir);
    for (let k = 0; k <= 1.0; k += 0.1) {
        const cx = Math.floor(x + dx * k), cy = Math.floor(y + dy * k);
        if (M.cell(cx, cy, fl) !== 'O') continue;
        let tE = -1;
        const bs = (M.thinBoxes && M.thinBoxes(cx, cy)) || [];
        for (const b of bs) {
            let t0 = -1e9, t1 = 1e9;
            if (Math.abs(dx) > 1e-9) { let a = (b[0] - x) / dx, c = (b[2] - x) / dx; if (a > c) [a, c] = [c, a]; t0 = Math.max(t0, a); t1 = Math.min(t1, c); } else if (x < b[0] || x > b[2]) continue;
            if (Math.abs(dy) > 1e-9) { let a = (b[1] - y) / dy, c = (b[3] - y) / dy; if (a > c) [a, c] = [c, a]; t0 = Math.max(t0, a); t1 = Math.min(t1, c); } else if (y < b[1] || y > b[3]) continue;
            if (t1 >= Math.max(t0, 0)) tE = Math.max(tE, t1);
        }
        if (tE < 0) {   // 판 정보가 없으면 칸 끝까지
            const ax = dx > 0 ? (cx + 1 - x) / dx : dx < 0 ? (cx - x) / dx : 1e9, ay = dy > 0 ? (cy + 1 - y) / dy : dy < 0 ? (cy - y) / dy : 1e9;
            tE = Math.min(ax, ay);
        }
        return clamp(tE + 0.14, 0, 1.2);
    }
    return 0;
}

// ---------------------------------------------------------------- 화면마다
let lastDrawAt = 0;
function draw() {
    if (!ok || C.lost) return;
    const r = C.renderer;
    const now = performance.now();
    const realDt = lastDrawAt ? Math.min(0.1, (now - lastDrawAt) / 1000) : 0;
    lastDrawAt = now;
    const dt = Math.min(0.25, pendingDt);
    pendingDt = 0;
    C.time += dt;
    C.frame++;
    C.realDt = realDt;
    const st = S.state, isMenu = st === 'menu';
    if (!C.world.ensure()) {
        r.setClearColor(0x0b1026, 1); r.clear();
        if (C.hud) C.hud.clear();
        return;
    }
    if (isMenu) C.nightT = 0.85;
    else {
        const fade = clamp(phaseT / 2, 0, 1);
        C.nightT = S.phase === 'night' ? fade : 1 - fade;
        if (lastPhase === '') C.nightT = S.phase === 'night' ? 1 : 0;
    }
    const vm = (DD.Weapons && DD.Weapons.getViewModel) ? safeVM() : null;
    placeCamera(isMenu, vm);
    C.camera.updateMatrixWorld();
    projM.multiplyMatrices(C.camera.projectionMatrix, C.camera.matrixWorldInverse);
    frustum.setFromProjectionMatrix(projM);
    sky.position.copy(C.camera.position);
    lighting(isMenu);
    // 폭발 빛 동안은 밤 전용 어둡힘(먼 건물 어두운 색·창 불빛·가로등 빛)도 낮 쪽으로: 건물이 낮 색 그대로
    const nLook = isMenu ? C.nightT : C.nightT * (1 - Math.min(1, C.blastK || 0));
    C.nightLook = nLook;
    C.world.update(dt, nLook, isMenu ? null : C.viewer);
    if (C.town) { try { C.town.update(dt, nLook, isMenu ? null : C.viewer); } catch (e) { console.warn("town3d", e); C.town.root.visible = false; C.town = null; } }
    C.actors.update(dt, isMenu);
    if (C.roof) { try { C.roof.update(dt, nLook); } catch (e) { console.warn('roof3d', e); C.roof.root.visible = false; C.roof = null; } }
    if (C.act3) { try { C.act3.update(dt, C.nightT, isMenu); } catch (e) { console.warn('act3_3d', e); C.act3.root.visible = false; C.act3 = null; C.camOverride = null; } }
    C.fx.update(dt);
    placeLamps();
    r.info.reset();
    r.autoClear = true;
    r.render(C.scene, C.camera);
    const showVM = !isMenu && (st === 'day' || st === 'night') && !(C.zoom > 1.01) && downT <= 0 && !(DD.Roof && DD.Roof.manning()) && !C.camOverride;
    if (showVM && C.view.ready()) {
        r.autoClear = false;
        r.clearDepth();
        C.view.update(dt, vm, C);
        r.render(C.view.scene, C.view.camera);
        r.autoClear = true;
    }
    C.stats = { calls: r.info.render.calls, tris: r.info.render.triangles, geo: r.info.memory.geometries, tex: r.info.memory.textures, prog: r.info.programs ? r.info.programs.length : 0 };
    C.hud.draw(st, isMenu, vm, downT, C.nightT);
}
function safeVM() { try { return DD.Weapons.getViewModel(); } catch (e) { return null; } }

// ---------------------------------------------------------------- init
function init() {
    if (ok || failed) return;
    if (!makeRenderer()) { showNoGL(); return; }
    makeScene();
    hudCanvas = document.getElementById('hud-canvas');
    C.hud = new Hud(C, hudCanvas);
    C.world = new World(C);
    try { C.town = new Town(C); } catch (e) { console.warn('town3d', e); C.town = null; }
    C.fx = new Effects(C);
    try { C.roof = new Roof3D(C); } catch (e) { console.warn('roof3d', e); C.roof = null; }
    try { C.act3 = new Act3D(C); } catch (e) { console.warn('act3_3d', e); C.act3 = null; }
    C.actors = new Actors(C);
    C.view = new ViewModel(C);
    ok = true;
    setQuality(qLevel);
    C._qApplied = true;
    resize();
    window.addEventListener('resize', resize);
    window.addEventListener('orientationchange', () => setTimeout(resize, 150));
    onEvents();
}

const API = {
    init,
    update,
    draw,
    setResolution: function () { resize(); },
    setQuality,
    quality: () => qLevel,
    project,
    floorH: () => FH,
    zombieHeight: (z) => zH(z),
    zombieHalfWidth: (z) => (C.actors ? C.actors.halfWidth(z) : zH(z) * FH * 0.2),
    headFrac: (z) => (C.actors ? C.actors.headFrac(z) : 0.2),
    pxToWorld: () => 1 / (HUD_H * C.zoom),
    horizon: () => C.H / 2 + Math.tan(clamp(+S.pitch || 0, -PITCH_MIN_UP, PITCH_MAX)) * C.H * C.zoom,
    pitchMax: PITCH_MAX,
    size: () => ({ w: C.W, h: C.H, focal: C.H * C.zoom, plane: C.W / (2 * C.H * C.zoom), zoom: C.zoom }),
    zoom: () => C.zoom,
    depthAt: () => -1,
    stats: () => Object.assign({ q: qLevel, pr: C.renderer ? C.renderer.getPixelRatio() : 0, ok, failed }, C.stats || {}),
    is3D: true
};
DD.Render = API;
