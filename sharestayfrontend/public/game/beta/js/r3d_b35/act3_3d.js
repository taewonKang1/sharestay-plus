// 좀비 하우스 3D — 3부(js/act3.js): 지하 2층 미사일 연구소 · 옥상 발사대(3단계) · 날아가는 미사일(종류마다 모양·궤적·연기) ·
// 만화풍 폭발(불덩이·충격파 고리, 풀) · 무너지는 건물 파편(cannon-es, 처음 무너질 때 불러옴, 몸체 40개까지·4초 뒤 치움) ·
// 둥지 표시(빨간 신호등) · 잔해 더미/부품 상자 · 강 건너 한빛제약 공장(굴뚝 연기) · 미사일 따라가기 카메라 · ICBM 연출(건너뛰기).
// 휴대폰: 정적인 것은 정점 색 한 덩어리, 움직이는 것은 InstancedMesh 몇 개(그리기 호출 ≈10).
import * as THREE from '../vendor/three/three.module.min.js';
import { mergeGeometries } from '../vendor/three/BufferGeometryUtils.js';
import { FH, boxGeo, cylGeo, sphGeo } from './geo3d.js';
import * as T from './tex3d.js';

const DD = window.DD, S = DD.State;
const SMOKE_N = 260, BALL_N = 64, RING_N = 10, MARK_N = 16, PILE_N = 48, DEB_N = 40;
// 폭발·발사 효과 풀(휴대폰: 그리기 호출은 늘 같은 몇 개, 개수 상한)
const SOFT_N = 520, SPARK_N = 420, CHUNK_N = 100, DOME_N = 6, FLARE_N = 4;
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _s = new THREE.Vector3(), _p = new THREE.Vector3(), _c = new THREE.Color(), _up = new THREE.Vector3(0, 1, 0), _d = new THREE.Vector3();
const _v2 = new THREE.Vector3(), _v3 = new THREE.Vector3(), _x = new THREE.Vector3(1, 0, 0), _zA = new THREE.Vector3(0, 0, 1), _qr = new THREE.Quaternion(), _c2 = new THREE.Color();
const FIRE = new THREE.Color(1.0, 0.5, 0.16);
const rr = Math.random;
const sstep = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

// 폭발 세기(종류마다): E 보이는 크기 · k 밤 밝히기(1 = 낮만큼) · over 낮보다 하얗게 · dur 빛이 줄어드는 시간 · rng 밝히는 거리 ·
// li/ld/ll 점광원(세기·거리·시간) · qa/qt 카메라 흔들림(크기·시간) · col 빛 색
const BX = {
    rocket: { E: 4, k: 0.6, over: 0, dur: 1.4, rng: 45, li: 260, ld: 32, ll: 0.9, qa: 0.16, qt: 0.6, col: 0xffd8a0 },
    cruise: { E: 5, k: 0.75, over: 0, dur: 1.7, rng: 55, li: 360, ld: 38, ll: 1.0, qa: 0.2, qt: 0.7, col: 0xffd8a0 },
    cluster: { E: 2.2, k: 0.14, over: 0, dur: 1.2, rng: 50, li: 140, ld: 22, ll: 0.6, qa: 0.08, qt: 0.4, col: 0xffe0b0 },
    bunker: { E: 5.5, k: 0.9, over: 0, dur: 2.3, rng: 75, li: 520, ld: 46, ll: 1.3, qa: 0.32, qt: 1.0, col: 0xffc890 },
    thermo: { E: 12, k: 1.0, over: 0.3, dur: 3.4, rng: 160, li: 950, ld: 72, ll: 1.8, qa: 0.5, qt: 1.5, col: 0xffb070, floor: 0.9 },
    icbm: { E: 40, k: 1.0, over: 1.0, dur: 4.2, rng: 1e9, li: 3200, ld: 170, ll: 2.4, qa: 0.75, qt: 2.6, col: 0xfff2dc, floor: 1 }
};
// 발사(종류마다): s 크기 · tail 꼬리 자리 · fl/fw 불꽃 길이·굵기 · rate 꼬리 연기(초당) · ts/tg/tl 연기 크기·커짐·수명 · li 엔진 빛 · ign 점화(느리게 뜨는) 시간
const LN = {
    rocket: { s: 0.7, tail: 0.45, fl: 1.0, fw: 0.24, rate: 42, ts: 0.28, tg: 4.5, tl: 2.8, li: 28, ign: 0.5 },
    cruise: { s: 0.8, tail: 0.75, fl: 1.2, fw: 0.28, rate: 40, ts: 0.3, tg: 4.5, tl: 2.6, li: 30, ign: 0.5 },
    bunker: { s: 1.1, tail: 0.75, fl: 1.7, fw: 0.34, rate: 50, ts: 0.36, tg: 5, tl: 3.6, li: 40, ign: 0.7 },
    cluster: { s: 1.1, tail: 0.75, fl: 1.7, fw: 0.34, rate: 50, ts: 0.36, tg: 5, tl: 3.6, li: 40, ign: 0.7 },
    thermo: { s: 1.2, tail: 0.75, fl: 1.8, fw: 0.36, rate: 52, ts: 0.38, tg: 5, tl: 3.8, li: 44, ign: 0.7 },
    icbm: { s: 3, tail: 2.1, fl: 7.5, fw: 1.15, rate: 70, ts: 1.0, tg: 6, tl: 8, li: 110, ign: 4.5 }
};
// 캔버스 텍스처: 부드러운 연기 덩어리 · 빛 번짐
let SMOKE_TEX = null, GLOW_TEX = null;
function smokeTex() {
    if (SMOKE_TEX) return SMOKE_TEX;
    SMOKE_TEX = T.canvasTex(128, 128, (g, w, h) => {
        g.clearRect(0, 0, w, h);
        const blob = (x, y, r, a) => { const gr = g.createRadialGradient(x, y, 0, x, y, r); gr.addColorStop(0, 'rgba(255,255,255,' + a + ')'); gr.addColorStop(0.55, 'rgba(255,255,255,' + (a * 0.5) + ')'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill(); };
        blob(64, 64, 56, 0.6);
        let sd = 7; const r = () => (sd = (sd * 16807) % 2147483647) / 2147483647;
        for (let i = 0; i < 10; i++) { const a = r() * 6.283, d = r() * 24; blob(64 + Math.cos(a) * d, 64 + Math.sin(a) * d, 16 + r() * 20, 0.32); }
    });
    return SMOKE_TEX;
}
function glowTex() {
    if (GLOW_TEX) return GLOW_TEX;
    GLOW_TEX = T.canvasTex(64, 64, (g, w, h) => {
        const gr = g.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
        gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.12, 'rgba(255,255,255,0.95)'); gr.addColorStop(0.35, 'rgba(255,255,255,0.4)'); gr.addColorStop(0.7, 'rgba(255,255,255,0.08)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
        g.fillStyle = gr; g.fillRect(0, 0, w, h);
    });
    return GLOW_TEX;
}

// 정점 색에 면 방향 음영을 굽는다(지하 2층: 조명 없이도 입체로 보이게 — MeshBasicMaterial)
function shade(g) {
    g.computeVertexNormals();
    const n = g.attributes.normal, c = g.attributes.color;
    for (let i = 0; i < n.count; i++) {
        const k = 0.62 + 0.38 * Math.max(0, n.getY(i) * 0.7 + n.getX(i) * 0.2 + n.getZ(i) * 0.35);
        c.setXYZ(i, c.getX(i) * k, c.getY(i) * k, c.getZ(i) * k);
    }
    return g;
}
function B(gs, x0, y0, z0, x1, y1, z1, col) { if (x1 > x0 && y1 > y0 && z1 > z0) gs.push(boxGeo(x1 - x0, y1 - y0, z1 - z0, (x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2, col)); }
// 미사일 모양(+X 가 앞, 길이 단위 칸)
function missileGeo(id) {
    const g = [], r90 = Math.PI / 2;
    const body = (len, rad, col, nose, fin) => {
        g.push(cylGeo(rad, rad, len, 10, 0, 0, 0, col, 0, r90));
        g.push(cylGeo(0.001, rad, rad * 2.6, 10, len / 2 + rad * 1.3, 0, 0, nose, 0, -r90));
        for (let i = 0; i < 4; i++) { const a = i * r90, fy = Math.cos(a) * rad * 1.5, fz = Math.sin(a) * rad * 1.5; g.push(boxGeo(rad * 2.2, Math.abs(fy) > 0.001 ? rad * 1.6 : 0.02, Math.abs(fz) > 0.001 ? rad * 1.6 : 0.02, -len / 2 + rad, fy, fz, fin)); }
    };
    if (id === 'rocket') body(0.9, 0.07, 0xf2f2ec, 0xe84a3a, 0xe84a3a);
    else if (id === 'cruise') { body(1.3, 0.08, 0xd8dde2, 0x3a4a5a, 0x3a4a5a); g.push(boxGeo(0.3, 0.02, 1.1, 0.05, 0, 0, 0x8a949e)); }
    else if (id === 'bunker') { body(1.6, 0.13, 0x5a6a4a, 0x2a2e30, 0x40482f); g.push(cylGeo(0.14, 0.14, 0.12, 10, 0.3, 0, 0, 0xf0c418, 0, r90)); }
    else if (id === 'cluster') { body(1.5, 0.12, 0xf0e6d0, 0xff7ab0, 0x7ac0ff); for (let i = 0; i < 4; i++) g.push(sphGeo(0.05, -0.2 + i * 0.25, 0.13, 0, [0xff5a5a, 0xffd23f, 0x6fcf5a, 0x5aa0ff][i], 6, 4)); }
    else if (id === 'thermo') { body(1.6, 0.15, 0xc84a2a, 0xffd23f, 0x8a2a1a); g.push(cylGeo(0.16, 0.16, 0.1, 10, -0.2, 0, 0, 0xffd23f, 0, r90)); }
    else if (id === 'icbm') { body(4.2, 0.32, 0xf4f4f0, 0x2a2a30, 0xd8402a); for (const x of [-1.2, 0.2, 1.2]) g.push(cylGeo(0.335, 0.335, 0.12, 14, x, 0, 0, 0x2a2a30, 0, r90)); g.push(boxGeo(0.6, 0.02, 0.4, 0.6, 0.33, 0, 0x3060c8)); }
    else g.push(sphGeo(0.08, 0, 0, 0, 0x333333, 6, 4));   // 작은 폭탄(집속)
    return mergeGeometries(g);
}

export class Act3D {
    constructor(C) {
        this.C = C;
        this.root = new THREE.Group(); this.root.name = 'act3';
        C.scene.add(this.root);
        this.basic = new THREE.MeshBasicMaterial({ vertexColors: true });
        this.vmat = T.vcol(0.7, 0.1);
        this.nofog = new THREE.MeshBasicMaterial({ vertexColors: true, fog: false });
        this.b2 = null; this.b2Key = '';
        this.lift = null;
        this.rail = null; this.railKey = '';
        this.fac = null; this.facKey = '';
        // 미사일 모양(종류마다 한 번)
        this.mgeo = {};
        this.mobj = new Map();   // fid → mesh
        // 엔진 불꽃: 바깥(주황) + 속(하양) 원뿔(길이 1, -X 쪽으로) + 빛 번짐 그림(모든 미사일이 함께 씀)
        this.flameGeo = new THREE.ConeGeometry(0.5, 1, 10, 1, true).rotateZ(Math.PI / 2).translate(-0.5, 0, 0);
        this.flameMat = new THREE.MeshBasicMaterial({ color: 0xff9a30, transparent: true, opacity: 0.85, fog: false, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
        this.coreMat = new THREE.MeshBasicMaterial({ color: 0xfff4d0, transparent: true, opacity: 1, fog: false, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
        this.engMat = new THREE.SpriteMaterial({ map: glowTex(), color: 0xffb060, transparent: true, fog: false, blending: THREE.AdditiveBlending, depthWrite: false });
        // 연기(만화풍 덩어리)
        const ico = new THREE.IcosahedronGeometry(0.5, 0);
        this.smoke = new THREE.InstancedMesh(ico, new THREE.MeshLambertMaterial({ color: 0xffffff, fog: true }), SMOKE_N);
        this.smoke.instanceMatrix.setUsage(THREE.DynamicDrawUsage); this.smoke.frustumCulled = false; this.smoke.count = 0;
        this.smoke.setColorAt(0, _c.set(0xffffff));
        this.root.add(this.smoke);
        this.sm = [];
        // 불덩이(덧셈 빛) · 충격파 고리
        this.ball = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 12, 8), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.85, fog: false, blending: THREE.AdditiveBlending, depthWrite: false }), BALL_N);
        this.ball.instanceMatrix.setUsage(THREE.DynamicDrawUsage); this.ball.frustumCulled = false; this.ball.count = 0; this.ball.setColorAt(0, _c.set(0xffffff));
        this.root.add(this.ball);
        this.bl = [];
        this.ring = new THREE.InstancedMesh(new THREE.RingGeometry(0.8, 1, 40).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.9, fog: false, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending }), RING_N);
        this.ring.instanceMatrix.setUsage(THREE.DynamicDrawUsage); this.ring.frustumCulled = false; this.ring.count = 0; this.ring.setColorAt(0, _c.set(0xffffff));
        this.root.add(this.ring);
        this.rg = [];
        // 충격파 반구(덧셈 빛, 색으로 사라짐)
        this.dome = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 20, 8, 0, Math.PI * 2, 0, Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.5, fog: false, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending }), DOME_N);
        this.dome.instanceMatrix.setUsage(THREE.DynamicDrawUsage); this.dome.frustumCulled = false; this.dome.count = 0; this.dome.setColorAt(0, _c.set(0xffffff));
        this.root.add(this.dome);
        this.dm = [];
        // 부드러운 연기(카메라를 보는 판, 하나마다 투명도 aA) — 꼬리 연기·발사 구름·버섯구름·폭발 연기
        const sg = new THREE.PlaneGeometry(1, 1);
        this.softA = new THREE.InstancedBufferAttribute(new Float32Array(SOFT_N), 1); this.softA.setUsage(THREE.DynamicDrawUsage);
        sg.setAttribute('aA', this.softA);
        const smat = new THREE.MeshBasicMaterial({ map: smokeTex(), transparent: true, depthWrite: false, fog: false });
        smat.onBeforeCompile = (sh) => {
            sh.vertexShader = 'attribute float aA;\nvarying float vA;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n\tvA = aA;');
            sh.fragmentShader = 'varying float vA;\n' + sh.fragmentShader.replace('#include <map_fragment>', '#include <map_fragment>\n\tdiffuseColor.a *= vA;');
        };
        smat.customProgramCacheKey = () => 'a3soft';
        this.softMesh = new THREE.InstancedMesh(sg, smat, SOFT_N);
        this.softMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage); this.softMesh.frustumCulled = false; this.softMesh.count = 0; this.softMesh.setColorAt(0, _c.set(0xffffff));
        this.root.add(this.softMesh);
        this.sf = [];
        // 불티(점, 덧셈 빛)
        const pg2 = new THREE.BufferGeometry();
        this.spkPos = new Float32Array(SPARK_N * 3); this.spkCol = new Float32Array(SPARK_N * 3);
        pg2.setAttribute('position', new THREE.BufferAttribute(this.spkPos, 3).setUsage(THREE.DynamicDrawUsage));
        pg2.setAttribute('color', new THREE.BufferAttribute(this.spkCol, 3).setUsage(THREE.DynamicDrawUsage));
        pg2.setDrawRange(0, 0);
        this.spark = new THREE.Points(pg2, new THREE.PointsMaterial({ size: 0.55, map: glowTex(), vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false, sizeAttenuation: true }));
        this.spark.frustumCulled = false;
        this.root.add(this.spark);
        this.sk = [];
        // 튀는 돌·흙 조각(물리 없이 포물선)
        this.chunk = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshLambertMaterial({ color: 0xffffff }), CHUNK_N);
        this.chunk.instanceMatrix.setUsage(THREE.DynamicDrawUsage); this.chunk.frustumCulled = false; this.chunk.count = 0; this.chunk.setColorAt(0, _c.set(0xffffff));
        this.root.add(this.chunk);
        this.ck = [];
        // 번쩍(빛 번짐 판) — 몇 개를 돌려 씀
        this.flares = [];
        for (let i = 0; i < FLARE_N; i++) {
            const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex(), color: 0xffffff, transparent: true, fog: false, blending: THREE.AdditiveBlending, depthWrite: false }));
            sp.visible = false; sp.frustumCulled = false; this.root.add(sp);
            this.flares.push({ sp, t: 1, life: 1, S: 1, c: new THREE.Color() });
        }
        this.fi = 0;
        this.emit = [];     // 발사대 연기 내뿜기(발사 뒤 몇 초)
        this.engOn = false;
        // 둥지 표시 · 잔해 더미/상자
        this.mark = new THREE.InstancedMesh(new THREE.OctahedronGeometry(0.9, 0), new THREE.MeshBasicMaterial({ color: 0xff3030, fog: false }), MARK_N);
        this.mark.frustumCulled = false; this.mark.count = 0; this.root.add(this.mark);
        this.beam = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.25, 0.25, 1, 6, 1, true).translate(0, 0.5, 0), new THREE.MeshBasicMaterial({ color: 0xff4040, transparent: true, opacity: 0.22, fog: false, blending: THREE.AdditiveBlending, depthWrite: false }), MARK_N);
        this.beam.frustumCulled = false; this.beam.count = 0; this.root.add(this.beam);
        const pg = mergeGeometries([boxGeo(0.5, 0.36, 0.5, 0, 0.18, 0, 0x8a6a3c), boxGeo(0.52, 0.06, 0.12, 0, 0.3, 0, 0xff8a1a), boxGeo(0.12, 0.06, 0.52, 0, 0.3, 0, 0xff8a1a)]);
        this.pile = new THREE.InstancedMesh(pg, this.vmat, PILE_N); this.pile.frustumCulled = false; this.pile.count = 0; this.root.add(this.pile);
        this.pbeam = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.08, 0.08, 1, 6, 1, true).translate(0, 0.5, 0), new THREE.MeshBasicMaterial({ color: 0xffb040, transparent: true, opacity: 0.5, fog: false, blending: THREE.AdditiveBlending, depthWrite: false }), PILE_N);
        this.pbeam.frustumCulled = false; this.pbeam.count = 0; this.root.add(this.pbeam);
        // 무너짐 파편(cannon-es)
        this.deb = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshLambertMaterial({ color: 0xffffff }), DEB_N);
        this.deb.instanceMatrix.setUsage(THREE.DynamicDrawUsage); this.deb.frustumCulled = false; this.deb.count = 0; this.deb.setColorAt(0, _c.set(0xffffff));
        this.root.add(this.deb);
        this.phys = null; this.physLoading = false; this.bodies = []; this.pendingRuin = [];
        // 카메라
        this.cam = null;      // { fid, hold, x, y, z }
        this.t = 0;
        const B2 = DD.Bus;
        B2.on('act3:launch', (p) => this.onLaunch(p));
        B2.on('act3:boom', (p) => this.onBoom(p));
        B2.on('act3:split', (p) => { if (!p) return; const sy = p.z * FH; this.puff(p.x, sy, p.y, 14, 1.2, 0xffffff, 1.0); this.flare(p.x, sy, p.y, 6, 0.35, 0xfff0d0); this.sparks(p.x, sy, p.y, 40, 9, 0.9, 0xffe0a0, -0.6); this.domeFx(p.x, sy - 0.5, p.y, 3, 0.3, 0xfff4e0); if (this.cam && this.cam.fid === p.fid) { this.cam.hold = 2.4; this.cam.lx = p.tx; this.cam.lz = p.ty; } });
        B2.on('act3:skip', () => { if (this.cam) this.cam.skipped = true; });
        B2.on('act3:camoff', () => this.camOff());
        B2.on('world:ruin', (p) => this.onRuin(p));
        B2.on('world:bdmg', (p) => { if (p && typeof p.x === 'number') this.puff(p.x, 1.0 + rr() * 2, p.y, 4, 0.8, 0x8a8478, 1.6); });
        B2.on('game:reset', () => { this.camOff(); this.clearFx(); });
    }

    // ---------------------------------------------------------------- 지하 2층(정점 색 한 덩어리, 조명 없이 굽은 음영)
    buildB2() {
        if (this.b2) { this.root.remove(this.b2); this.b2.geometry.dispose(); this.b2 = null; }
        const M = DD.Map, X = DD.Act3, a = X.state();
        if (!M.hasB2 || !M.hasB2() || !a) return;
        const Y0 = -2 * FH, YC = -FH - 0.04, gs = [];
        const cell = (x, y) => (x < 0 || y < 0 || x > 31 || y > 31) ? '#' : M.cell(x, y, -2);
        const open = (c) => c && c !== '#';
        for (let y = 0; y < 32; y++) for (let x = 0; x < 32; x++) {
            const c = cell(x, y); if (!open(c)) continue;
            const chk = (x + y) % 2 ? 0x5a626c : 0x535a63, east = x >= 23 && y >= 13 && y <= 18, south = y >= 22;
            B(gs, x, Y0 - 0.02, y, x + 1, Y0, y + 1, east ? ((x + y) % 2 ? 0x6a4a3a : 0x604236) : south ? ((x + y) % 2 ? 0x4a5662 : 0x44505a) : chk);
            B(gs, x, YC, y, x + 1, YC + 0.04, y + 1, 0x2e3238);
            // 바위와 닿은 변: 벽(아래 노랑·검정 띠)
            const wall = (x0, z0, x1, z1) => { B(gs, x0, Y0, z0, x1, YC, z1, east ? 0x7a5a44 : 0x6e7680); B(gs, x0 - 0.001, Y0, z0 - 0.001, x1 + 0.001, Y0 + 0.16, z1 + 0.001, 0xe0b020); };
            const t = 0.06;
            if (!open(cell(x, y - 1))) wall(x, y - t, x + 1, y);
            if (!open(cell(x, y + 1))) wall(x, y + 1, x + 1, y + 1 + t);
            if (!open(cell(x - 1, y))) wall(x - t, y, x, y + 1);
            if (!open(cell(x + 1, y))) wall(x + 1, y, x + 1 + t, y + 1);
            // 천장 형광등(두 칸마다)
            if (x % 3 === 0 && y % 3 === 0) B(gs, x + 0.2, YC - 0.05, y + 0.42, x + 0.8, YC, y + 0.58, 0xfffbe8);
        }
        const lab = a.lab, BN = X.BENCH;
        // 조립대: 작업대 + 반쯤 조립된 로켓 + 공구
        if (lab >= 2) {
            for (const [x, y] of BN.asm) { B(gs, x + 0.05, Y0, y + 0.1, x + 0.95, Y0 + 0.5, y + 0.9, 0x8a6a40); B(gs, x, Y0 + 0.5, y + 0.05, x + 1, Y0 + 0.56, y + 0.95, 0xb08850); }
            const cx = BN.asm[1][0] + 0.5, cz = BN.asm[1][1] + 0.5;
            const rg = missileGeo('rocket'); rg.scale(1.4, 1.4, 1.4); rg.translate(cx, Y0 + 0.72, cz); gs.push(rg);
            B(gs, BN.asm[0][0] + 0.2, Y0 + 0.56, BN.asm[0][1] + 0.3, BN.asm[0][0] + 0.5, Y0 + 0.7, BN.asm[0][1] + 0.6, 0xd04030);   // 공구함
            // 벽 설계도(새벽별)
            B(gs, 13, Y0 + 0.6, 10.0, 14.6, Y0 + 1.25, 10.04, 0x2a5aa8); B(gs, 13.6, Y0 + 0.7, 10.03, 13.75, Y0 + 1.15, 10.06, 0xf4f4f0);
        }
        if (lab >= 3) {
            for (const [x, y] of BN.res) { B(gs, x + 0.05, Y0, y + 0.1, x + 0.95, Y0 + 0.9, y + 0.9, 0x6a7480); B(gs, x + 0.15, Y0 + 0.55, y + 0.12, x + 0.85, Y0 + 0.8, y + 0.14, 0x40e0a0); }
            for (const [x, y] of BN.war) { B(gs, x + 0.1, Y0, y + 0.1, x + 0.9, Y0 + 1.1, y + 0.9, 0x4a4e54); for (let k = 0; k < 3; k++) gs.push(cylGeo(0.12, 0.12, 0.26, 8, x + 0.5, Y0 + 0.22 + k * 0.32, y + 0.5, [0xd84a2a, 0x5a6a4a, 0xf0c418][k], 0, Math.PI / 2)); }
        }
        if (lab >= 4) {
            // 격납고: ICBM 이 누워 있음 + 노란 크레인
            const ig = missileGeo('icbm'); ig.rotateY(Math.PI / 2); ig.translate(16.5, Y0 + 0.55, 24.5); gs.push(ig);
            for (const [x, y] of BN.icbm) B(gs, x + 0.2, Y0, y + 0.3, x + 0.8, Y0 + 0.22, y + 0.7, 0x3a3e44);
            B(gs, 13.2, Y0, 23.2, 13.4, YC, 23.4, 0xf0c418); B(gs, 19.6, Y0, 23.2, 19.8, YC, 23.4, 0xf0c418); B(gs, 13.2, YC - 0.2, 23.2, 19.8, YC - 0.05, 23.4, 0xf0c418);
        }
        // 승강기(지하 2층 칸)
        this.liftBox(gs, X.LIFT[0], X.LIFT[1], Y0, YC);
        const g = shade(mergeGeometries(gs));
        this.b2 = new THREE.Mesh(g, this.basic); this.b2.name = 'b2lab';
        this.root.add(this.b2);
    }
    liftBox(gs, x, y, Y0, YC) {
        const c = 0x8a929c, t = 0.05;
        B(gs, x + 0.05, Y0, y + 0.05, x + 0.95, Y0 + 0.06, y + 0.95, 0x2a2e34);
        for (const [px, pz] of [[x + 0.05, y + 0.05], [x + 0.95 - t, y + 0.05], [x + 0.05, y + 0.95 - t], [x + 0.95 - t, y + 0.95 - t]]) B(gs, px, Y0, pz, px + t, YC, pz + t, c);
        B(gs, x + 0.05, YC - 0.08, y + 0.05, x + 0.95, YC - 0.02, y + 0.95, 0xf0c418);
        for (let k = 1; k < 5; k++) B(gs, x + 0.05, Y0 + k * 0.28, y + 0.05, x + 0.07, Y0 + k * 0.28 + 0.03, y + 0.95, c);
        B(gs, x + 0.4, Y0 + 0.7, y + 0.93, x + 0.6, Y0 + 0.85, y + 0.96, 0x30ff60);   // 단추
    }
    buildLift() {
        if (this.lift) { this.root.remove(this.lift); this.lift.geometry.dispose(); this.lift = null; }
        const a = DD.Act3.state(); if (!a || a.lab < 1 || !DD.Map.hasB2 || !DD.Map.hasB2()) return;
        const gs = [], L = DD.Act3.LIFT;
        this.liftBox(gs, L[0], L[1], -FH, -0.04);
        this.lift = new THREE.Mesh(shade(mergeGeometries(gs)), this.basic);
        this.root.add(this.lift);
    }

    // ---------------------------------------------------------------- 옥상 발사대(단계: 레일 → 4셀 VLS → ICBM 기립대)
    buildRail(a) {
        if (this.rail) { this.root.remove(this.rail); this.rail.geometry.dispose(); this.rail = null; }
        const sp = DD.Act3.launcherSpot(); if (!sp || !a.rail || !DD.Act3.roofOpen()) return;
        const top = 3 * FH + ((DD.Fort && DD.Fort.tier() >= 3) ? 0.1 : 0.01), x = sp.x + 0.5, z = sp.y + 0.5, gs = [];
        gs.push(cylGeo(0.42, 0.46, 0.12, 14, x, top + 0.06, z, 0x4a4e54));
        // 레일(동쪽 위로 45°)
        const rail = [boxGeo(1.3, 0.05, 0.08, 0, 0.06, -0.06, 0x8a929c), boxGeo(1.3, 0.05, 0.08, 0, 0.06, 0.06, 0x8a929c), boxGeo(0.2, 0.3, 0.2, -0.4, -0.15, 0, 0x5a5f66)];
        if ((a.mis.rocket || 0) + (a.mis.cruise || 0) > 0) { const mg = missileGeo(a.mis.cruise > 0 ? 'cruise' : 'rocket'); mg.translate(0, 0.16, 0); rail.push(mg); }
        const rg = mergeGeometries(rail); rg.rotateZ(Math.PI / 4); rg.translate(x - 0.15, top + 0.55, z); gs.push(rg);
        gs.push(boxGeo(0.12, 0.5, 0.12, x - 0.35, top + 0.3, z, 0x5a5f66));
        if (a.rail >= 2) {
            // 4셀 수직 발사관(옆 칸) — 뚜껑 4개, 하나는 열림
            const vx = x + 1, vz = z;
            gs.push(boxGeo(0.9, 0.7, 0.9, vx, top + 0.35, vz, 0x5a6a4a));
            for (let i = 0; i < 4; i++) { const ox = (i % 2 ? 0.2 : -0.2), oz = (i < 2 ? -0.2 : 0.2); gs.push(boxGeo(0.34, 0.04, 0.34, vx + ox, top + 0.72 + (i === 3 ? 0.12 : 0), vz + oz, i === 3 ? 0xf0c418 : 0x3a4230)); }
        }
        if (a.rail >= 3) {
            // ICBM 기립대: 노란 탑 + 서 있는 새벽별(부품이 있을 때만 미사일)
            const ix = x - 1, iz = z;
            gs.push(boxGeo(1.0, 0.1, 1.0, ix, top + 0.05, iz, 0x3a3e44));
            for (const [ox, oz] of [[-0.42, -0.42], [0.42, -0.42], [-0.42, 0.42]]) gs.push(boxGeo(0.06, 5.0, 0.06, ix + ox, top + 2.5, iz + oz, 0xf0c418));
            for (let k = 1; k < 6; k++) gs.push(boxGeo(0.9, 0.04, 0.04, ix, top + k * 0.9, iz - 0.42, 0xf0c418));
            if (a.mis.icbm > 0) { const ig = missileGeo('icbm'); ig.rotateZ(Math.PI / 2); ig.translate(ix, top + 2.6, iz); gs.push(ig); }
        }
        this.rail = new THREE.Mesh(mergeGeometries(gs), this.vmat);
        this.rail.name = 'launcher';
        this.root.add(this.rail);
    }
    // ---------------------------------------------------------------- 강 건너 공장(마을 지도 밖 숲) — 무너지면 잔해
    buildFactory(dead) {
        if (this.fac) { this.root.remove(this.fac); this.fac.geometry.dispose(); this.fac = null; }
        const F = DD.Act3.FACTORY, r = F.rect, gs = [];
        if (DD.World && DD.World.building && DD.World.building(F.id)) return;   // world 가 진짜 건물을 그림
        const x0 = r[0], z0 = r[1], x1 = r[2] + 1, z1 = r[3] + 1;
        if (!dead) {
            B(gs, x0, 0, z0 + 2, x1, 6, z1, 0xb8b0a0);                    // 공장동
            B(gs, x0 + 1, 6, z0 + 3, x1 - 1, 6.4, z1 - 1, 0x7a7068);
            for (let i = 0; i < 6; i++) B(gs, x0 + 2 + i * 4.6, 6.4, z0 + 3, x0 + 4.4 + i * 4.6, 8, z1 - 1, i % 2 ? 0x8a7a6a : 0x9a8a7a);   // 톱니 지붕
            B(gs, x0 + 2, 0, z0, x0 + 12, 9, z0 + 2.2, 0xd8d4cc);          // 본사 사무동
            for (let k = 0; k < 4; k++) B(gs, x0 + 2.5, 1.5 + k * 2, z0 - 0.02, x0 + 11.5, 2.3 + k * 2, z0 + 0.02, 0x3a6a9a);
            B(gs, x0 + 3, 9, z0 + 0.4, x0 + 11, 10, z0 + 0.6, 0xf0c418);    // 간판(노랑)
            this.chim = [];
            for (let i = 0; i < 3; i++) { const cx = x1 - 4 - i * 5, cz = z0 + 5; gs.push(cylGeo(0.9, 1.2, 18, 10, cx, 9, cz, 0xa89888)); gs.push(cylGeo(0.95, 0.95, 0.8, 10, cx, 15, cz, 0xd84a2a)); this.chim.push([cx, 18, cz]); }
        } else {
            this.chim = [];
            for (let i = 0; i < 40; i++) { const x = x0 + rr() * (x1 - x0), z = z0 + rr() * (z1 - z0), s = 0.6 + rr() * 2; B(gs, x, 0, z, x + s, s * 0.5, z + s * 0.8, [0x8a8478, 0x6a645a, 0xa89888][i % 3]); }
            for (let i = 0; i < 3; i++) gs.push(cylGeo(0.9, 1.2, 2.5, 10, x1 - 4 - i * 5, 1.25, z0 + 5, 0x6a645a));
        }
        this.fac = new THREE.Mesh(mergeGeometries(gs), this.vmat); this.fac.name = 'factory';
        this.root.add(this.fac);
    }

    // ---------------------------------------------------------------- 연기·불덩이
    qn(n) { const Q = this.C.Q && this.C.Q.parts != null ? this.C.Q.parts : 1; return Math.max(1, Math.round(n * Math.max(0.35, Q))); }
    puff(x, y, z, n, size, col, life, vy) {
        const Q = this.C.Q && this.C.Q.parts != null ? this.C.Q.parts : 1;
        n = Math.max(1, Math.round(n * Math.max(0.4, Q)));
        for (let i = 0; i < n; i++) {
            if (this.sm.length >= SMOKE_N) this.sm.shift();
            this.sm.push({ x: x + (rr() - 0.5) * size, y: y + (rr() - 0.5) * size * 0.5, z: z + (rr() - 0.5) * size, vx: (rr() - 0.5) * size * 1.2, vy: (vy == null ? 0.6 : vy) + rr() * 0.6, vz: (rr() - 0.5) * size * 1.2,
                s: size * (0.5 + rr() * 0.6), t: 0, life: life * (0.7 + rr() * 0.6), c: col, rot: rr() * 6 });
        }
    }
    // 불덩이: c → c2 로 식으며 커졌다 사라짐
    fireball(x, y, z, r, life, col, c2, vy) {
        if (this.bl.length >= BALL_N) this.bl.shift();
        this.bl.push({ x, y, z, r, t: 0, life, c: new THREE.Color(col == null ? 0xffb040 : col), c2: new THREE.Color(c2 == null ? 0xa02808 : c2), vy: vy == null ? r * 0.35 : vy });
    }
    shock(x, z, r, life, col, y) { if (this.rg.length >= RING_N) this.rg.shift(); this.rg.push({ x, z, y: y == null ? 0.15 : y, r, t: 0, life, c: new THREE.Color(col == null ? 0xfff0c0 : col) }); }
    domeFx(x, y, z, r, life, col) { if (this.dm.length >= DOME_N) this.dm.shift(); this.dm.push({ x, y, z, r, t: 0, life, c: new THREE.Color(col == null ? 0xfff4e0 : col) }); }
    flare(x, y, z, S, life, col) {
        const f = this.flares[this.fi = (this.fi + 1) % FLARE_N];
        f.sp.position.set(x, y, z); f.S = S; f.t = 0; f.life = life; f.c.set(col == null ? 0xfff0d0 : col); f.sp.visible = true;
    }
    // 부드러운 연기 하나: o = {s1, drag, b(떠오름), top(버섯 갓 높이), cx, cz, hot(불빛 남는 비율), delay, a}
    soft(x, y, z, vx, vy, vz, s0, life, col, o) {
        if (this.sf.length >= SOFT_N) this.sf.shift();
        o = o || {};
        this.sf.push({ x, y, z, vx, vy, vz, s0, s1: o.s1 == null ? s0 * 3 : o.s1, t: -(o.delay || 0), life, c: col, drag: o.drag == null ? 0.8 : o.drag, b: o.b || 0,
            top: o.top || 0, cx: o.cx == null ? x : o.cx, cz: o.cz == null ? z : o.cz, hot: o.hot || 0, a: o.a == null ? 0.85 : o.a, rot: rr() * 6.283, vr: (rr() - 0.5) * 0.6 });
    }
    sparks(x, y, z, n, spd, life, col, up) {
        n = this.qn(n); const c = _c.set(col == null ? 0xffc060 : col);
        for (let i = 0; i < n; i++) {
            if (this.sk.length >= SPARK_N) this.sk.shift();
            const a = rr() * 6.283, e = (up == null ? 0.15 : up) + rr() * (1 - (up == null ? 0.15 : up)), v = spd * (0.35 + rr() * 0.65), ce = Math.sqrt(1 - e * e);
            this.sk.push({ x, y, z, vx: Math.cos(a) * ce * v, vy: e * v, vz: Math.sin(a) * ce * v, t: 0, life: life * (0.5 + rr() * 0.7), r: c.r, g: c.g, b: c.b });
        }
    }
    chunks(x, z, n, spd, size, y) {
        n = this.qn(n);
        for (let i = 0; i < n; i++) {
            if (this.ck.length >= CHUNK_N) this.ck.shift();
            const a = rr() * 6.283, v = spd * (0.4 + rr() * 0.6), sz = size * (0.4 + rr() * 0.8);
            this.ck.push({ x: x + Math.cos(a) * 0.5, y: (y || 0.4) + rr() * 0.5, z: z + Math.sin(a) * 0.5, vx: Math.cos(a) * v, vy: v * (0.8 + rr() * 1.2), vz: Math.sin(a) * v, sx: sz, sy: sz * (0.5 + rr() * 0.6), sz: sz * (0.6 + rr() * 0.6),
                q: new THREE.Quaternion().setFromAxisAngle(_v3.set(rr() - 0.5, rr() - 0.5, rr() - 0.5).normalize(), rr() * 6), w: new THREE.Vector3((rr() - 0.5) * 10, (rr() - 0.5) * 10, (rr() - 0.5) * 10),
                t: 0, life: 2.2 + rr() * 1.6, c: [0x4a4440, 0x6a645a, 0x8a7a66, 0x2a2622][i % 4] });
        }
    }
    clearFx() {
        this.sm.length = 0; this.bl.length = 0; this.rg.length = 0; this.dm.length = 0; this.sf.length = 0; this.sk.length = 0; this.ck.length = 0; this.emit.length = 0;
        for (const f of this.flares) { f.t = f.life; f.sp.visible = false; }
        for (const o of this.bodies) this.phys && this.phys.world.removeBody(o.b); this.bodies.length = 0;
    }
    // 밤을 낮처럼(main3d) + 점광원 + 카메라 흔들림 — 보는 자리에서 먼 만큼 줄임
    blastEnv(x, y, z, B, follow) {
        const C = this.C, v = C.viewer, d = Math.hypot(x - v.x, z - v.y);
        const fd = follow ? 1 : Math.max(B.floor || 0, Math.pow(Math.max(0, 1 - d / B.rng), 0.6));
        if (C.blastLight && fd > 0) C.blastLight({ k: B.k * fd, over: B.over * fd, dur: B.dur, x, z, col: B.col });
        if (C.fx) C.fx.flashLight(x, y, z, B.col, B.li, B.ld, B.ll);
        const qd = follow ? 0.9 : Math.max(0, 1 - d / (B.rng * 0.9));
        if (qd > 0.02) DD.Bus.emit('act3:shake', { t: B.qt * (0.6 + qd * 0.4), a: B.qa * qd });
    }
    // 땅에서 퍼지는 먼지 고리 · 피어오르는 연기 · 버섯구름(top = 갓 높이)
    baseSurge(x, z, n, spd, s0, s1, life, col, y) {
        n = this.qn(n);
        for (let i = 0; i < n; i++) { const a = i / n * 6.283 + rr() * 0.3, v = spd * (0.7 + rr() * 0.5); this.soft(x + Math.cos(a) * s0 * 0.5, (y || 0) + s0 * 0.35 + rr() * s0 * 0.3, z + Math.sin(a) * s0 * 0.5, Math.cos(a) * v, rr() * 0.6, Math.sin(a) * v, s0, life * (0.8 + rr() * 0.4), col, { s1, drag: 1.1, b: 0.25, a: 0.75 }); }
    }
    mushroom(x, z, top, w, n, life, col) {
        const ns = this.qn(n), nc = this.qn(Math.round(n * 1.2));
        for (let i = 0; i < ns; i++) {
            const k = i / ns, rad = w * 0.18 * rr();
            this.soft(x + (rr() - 0.5) * rad, 0.5 + k * w * 0.3, z + (rr() - 0.5) * rad, (rr() - 0.5) * 0.6, top * (0.55 + rr() * 0.5), (rr() - 0.5) * 0.6, w * 0.12, life * (0.8 + rr() * 0.4), col,
                { s1: w * 0.32, drag: 0.55, b: 0.2, top, cx: x, cz: z, hot: 0.22, delay: k * 0.6, a: 0.9 });
        }
        for (let i = 0; i < nc; i++) {
            const a = rr() * 6.283, v = w * (0.12 + rr() * 0.22);
            this.soft(x + Math.cos(a) * w * 0.05, top * (0.92 + rr() * 0.18), z + Math.sin(a) * w * 0.05, Math.cos(a) * v, top * 0.05 + rr() * top * 0.06, Math.sin(a) * v, w * 0.22, life * (0.8 + rr() * 0.4), col,
                { s1: w * 0.55, drag: 0.45, b: 0.05, hot: 0.3, delay: 0.7 + rr() * 1.0, a: 0.92 });
        }
        // 기둥 꼭대기에서 솟는 불덩이(갓 속이 빛남)
        this.fireball(x, top * 0.25, z, w * 0.32, 2.4, 0xfff0c0, 0xc03010, top * 0.32);
        this.fireball(x, top * 0.12, z, w * 0.22, 1.8, 0xffe0a0, 0x902008, top * 0.36);
    }
    onBoom(p) {
        if (!p) return;
        const x = p.x, z = p.y, follow = !!(this.cam && this.cam.fid === p.fid);
        if (p.id === 'icbm') {
            const B = BX.icbm;
            this.blastEnv(x, 20, z, B, true);
            this.flare(x, 14, z, 170, 1.8, 0xfff8ec);
            this.flare(x, 4, z, 80, 2.6, 0xffd090);
            this.domeFx(x, 0, z, 95, 1.3, 0xfff0d8);
            this.domeFx(x, 0, z, 55, 0.8, 0xffffff);
            this.shock(x, z, 130, 2.6, 0xffe8c0); this.shock(x, z, 75, 1.7, 0xfff4e0); this.shock(x, z, 40, 1.1, 0xffffff, 0.4);
            this.fireball(x, 3, z, 26, 2.8, 0xffffff, 0xc03a0c, 2);
            for (let i = 0; i < 6; i++) this.fireball(x + (rr() - 0.5) * 10, 2 + i * 4, z + (rr() - 0.5) * 10, 8 + i * 1.6, 2.6 + i * 0.25, i < 2 ? 0xfff4c0 : 0xffa040, 0x8a1c06);
            this.fireball(x, 28, z, 17, 3.4, 0xffe8a0, 0xa02808);
            this.mushroom(x, z, 58, 46, 40, 10, 0x8a7a6c);
            this.baseSurge(x, z, 42, 26, 6, 16, 6.5, 0xa89a88);
            this.sparks(x, 6, z, 220, 46, 3.2, 0xffd080, 0.3);
            this.chunks(x, z, 40, 18, 1.6);
            this.puff(x, 4, z, 24, 10, 0x9a8a7a, 4.5, 2.5);
            if (this.C.fx && this.C.fx.addDecal) this.C.fx.addDecal(x, z, 30, 0x14100c, 60, 0);
            DD.Bus.emit('act3:flash', { t: 1.2 });
            if (this.cam) this.cam.hold = 4.4;
            return;
        }
        const id = BX[p.id] ? p.id : 'rocket', B = p.small ? BX.cluster : BX[id], E = B.E, hot = id === 'thermo' ? 0xff6a18 : 0xffa040;
        this.blastEnv(x, 1 + E * 0.25, z, B, follow);
        // 번쩍 + 불덩이(하얀 속 → 주황 → 검붉게)
        this.flare(x, 0.8 + E * 0.15, z, E * 3.6, 0.32 + E * 0.03, 0xfff0d0);
        this.fireball(x, 0.4 + E * 0.1, z, E * 0.36, 0.45 + E * 0.02, 0xffffff, 0xffc060, 0.5);
        this.fireball(x, 0.5 + E * 0.12, z, E * 0.62, 0.9 + E * 0.05, hot, 0x901c06, E * 0.25);
        const nb = p.small ? 1 : id === 'thermo' ? 6 : 3;
        for (let i = 0; i < nb; i++) { const a = rr() * 6.283, d = E * (0.25 + rr() * 0.35); this.fireball(x + Math.cos(a) * d, 0.5 + rr() * E * 0.3, z + Math.sin(a) * d, E * (0.22 + rr() * 0.16), 0.7 + rr() * 0.5 + E * 0.03, 0xffd070, 0x801804, E * 0.2); }
        // 충격파(반구 + 땅 고리)
        this.domeFx(x, 0, z, E * 1.9, 0.38 + E * 0.02, 0xfff0d8);
        if (!p.small) { this.shock(x, z, E * 2.8, 0.85 + E * 0.03); if (E > 5) this.shock(x, z, E * 1.6, 0.55, 0xffffff, 0.3); }
        // 불티·튀는 조각
        this.sparks(x, 0.6, z, Math.min(140, 16 + E * 9), 5 + E * 1.4, 1.1 + E * 0.04, 0xffc060, 0.2);
        this.chunks(x, z, Math.min(30, 4 + E * 2), 3 + E * 0.8, 0.12 + E * 0.03);
        // 연기: 불빛 남은 덩어리 + 땅 먼지 고리
        const ns = this.qn(Math.min(40, 6 + E * 2.5));
        for (let i = 0; i < ns; i++) { const a = rr() * 6.283, d = rr() * E * 0.4; this.soft(x + Math.cos(a) * d, 0.6 + rr() * E * 0.35, z + Math.sin(a) * d, Math.cos(a) * E * 0.25, 0.8 + rr() * E * 0.2, Math.sin(a) * E * 0.25, E * 0.35, 3.2 + rr() * 2 + E * 0.15, 0x6a625a, { s1: E * 1.1, drag: 0.8, b: 0.35, hot: 0.25, a: 0.85 }); }
        if (!p.small) this.baseSurge(x, z, 10 + E * 1.5, E * 1.3, E * 0.25, E * 0.9, 2.6 + E * 0.1, 0x9a8e7e);
        this.puff(x, 0.8, z, p.small ? 2 : 6, 1.0 * E * 0.3, 0x8a8478, 2.2, 1.0);
        if (id === 'bunker') {   // 흙기둥: 위로 솟구치는 흙·돌
            for (let i = 0; i < this.qn(16); i++) this.soft(x + (rr() - 0.5) * 1.2, 0.5, z + (rr() - 0.5) * 1.2, (rr() - 0.5) * 1.2, 9 + rr() * 8, (rr() - 0.5) * 1.2, 0.9, 3.2 + rr() * 1.5, 0x5a4a3a, { s1: 3.2, drag: 1.4, b: -0.5, a: 0.9, delay: rr() * 0.15 });
            this.chunks(x, z, 14, 6, 0.3);
            this.puff(x, 0.5, z, 10, 0.8, 0x6a5a48, 1.6, 3.5);
        }
        if (id === 'thermo') this.mushroom(x, z, 20, 16, 22, 7, 0x6e6258);
        if (this.C.fx) {
            if (this.C.fx.addDecal) this.C.fx.addDecal(x, z, E * (p.small ? 0.8 : 0.65), 0x14100c, 30, 0);
            if (Math.hypot(x - S.px, z - S.py) < 30) this.C.fx.boom(x, z, 0.2, Math.min(3, (p.r || 3) * 0.4));
        }
        if (follow) this.cam.hold = id === 'thermo' ? 3.0 : 2.0;
    }

    // ---------------------------------------------------------------- 무너짐 파편(cannon-es, 휴대폰: 몸체 ≤ 40, 4초)
    onRuin(p) {
        if (!p || !p.rect) return;
        if (Math.hypot(p.x - S.px, p.y - S.py) > 120 && !this.cam) return;
        this.puff(p.x, 1, p.y, 22, Math.max(2, (p.rect[2] - p.rect[0]) * 0.35), 0xa89a86, 3.5, 1.4);
        if (this.phys) this.spawnDebris(p);
        else { this.pendingRuin.push(p); this.loadPhys(); }
    }
    loadPhys() {
        if (this.physLoading) return;
        this.physLoading = true;
        import('../vendor/cannon-es.js').then((CANNON) => {
            const world = new CANNON.World({ gravity: new CANNON.Vec3(0, -14, 0) });
            world.allowSleep = true;
            world.broadphase = new CANNON.SAPBroadphase(world);
            world.defaultContactMaterial.friction = 0.5; world.defaultContactMaterial.restitution = 0.15;
            const ground = new CANNON.Body({ mass: 0, shape: new CANNON.Plane() });
            ground.quaternion.setFromEuler(-Math.PI / 2, 0, 0);
            world.addBody(ground);
            this.phys = { C: CANNON, world };
            for (const p of this.pendingRuin.splice(0)) this.spawnDebris(p);
        }).catch((e) => { console.warn('cannon-es', e); this.phys = null; });
    }
    spawnDebris(p) {
        const { C: CANNON, world } = this.phys, r = p.rect, h = Math.max(1.5, p.height || 3);
        const n = Math.min(14, Math.round(6 + (r[2] - r[0]) * 0.6));
        for (let i = 0; i < n; i++) {
            if (this.bodies.length >= DEB_N) { const o = this.bodies.shift(); world.removeBody(o.b); }
            const sx = 0.35 + rr() * 0.9, sy = 0.25 + rr() * 0.6, sz = 0.35 + rr() * 0.9;
            const b = new CANNON.Body({ mass: sx * sy * sz * 4, shape: new CANNON.Box(new CANNON.Vec3(sx / 2, sy / 2, sz / 2)), sleepSpeedLimit: 0.3, sleepTimeLimit: 0.6, linearDamping: 0.05, angularDamping: 0.2 });
            const x = r[0] + rr() * (r[2] - r[0] + 1), z = r[1] + rr() * (r[3] - r[1] + 1);
            b.position.set(x, h * (0.4 + rr() * 0.6), z);
            const dx = x - p.x, dz = z - p.y, L = Math.hypot(dx, dz) || 1;
            b.velocity.set(dx / L * (2 + rr() * 4), 3 + rr() * 6, dz / L * (2 + rr() * 4));
            b.angularVelocity.set((rr() - 0.5) * 8, (rr() - 0.5) * 8, (rr() - 0.5) * 8);
            world.addBody(b);
            this.bodies.push({ b, sx, sy, sz, t: 0, c: [0xa89a86, 0x8a8478, 0xc8bca8, 0x6a645a][i % 4] });
        }
    }
    stepPhys(dt) {
        if (!this.phys || !this.bodies.length) { this.deb.count = 0; return; }
        this.phys.world.step(1 / 60, Math.min(0.05, dt), 2);
        let n = 0;
        for (let i = this.bodies.length - 1; i >= 0; i--) {
            const o = this.bodies[i]; o.t += dt;
            if (o.t > 4.2) { this.phys.world.removeBody(o.b); this.bodies.splice(i, 1); }
        }
        for (const o of this.bodies) {
            const k = o.t > 3.4 ? Math.max(0.01, 1 - (o.t - 3.4) / 0.8) : 1;   // 끝에 작아지며 사라짐(땅속으로)
            _p.set(o.b.position.x, o.b.position.y - (1 - k) * 0.3, o.b.position.z); _q.set(o.b.quaternion.x, o.b.quaternion.y, o.b.quaternion.z, o.b.quaternion.w); _s.set(o.sx * k, o.sy * k, o.sz * k);
            this.deb.setMatrixAt(n, _m.compose(_p, _q, _s)); this.deb.setColorAt(n, _c.set(o.c)); n++;
        }
        this.deb.count = n; this.deb.instanceMatrix.needsUpdate = true; if (this.deb.instanceColor) this.deb.instanceColor.needsUpdate = true;
    }

    // ---------------------------------------------------------------- 미사일 따라가기 카메라
    onLaunch(p) {
        if (!p) return;
        const sp = DD.Act3.launcherSpot(), L = LN[p.id] || LN.rocket, s = L.s, icbm = p.id === 'icbm';
        const x = sp ? sp.x + 0.5 : p.x, z = sp ? sp.y + 0.5 : p.y, y = 3 * FH + 0.12;
        // 발사관 김 빼기(하얀 김이 옆으로 칙 — 점화 직전)
        const nv = this.qn(icbm ? 26 : 10 + s * 4);
        for (let i = 0; i < nv; i++) { const a = rr() * 6.283, v = (3 + rr() * 3) * (icbm ? 1.6 : 1); this.soft(x + Math.cos(a) * 0.3, y + 0.2 + rr() * 0.4, z + Math.sin(a) * 0.3, Math.cos(a) * v, 0.4 + rr() * 1.2, Math.sin(a) * v, 0.3 * s, 1.4 + rr() * 0.8, 0xf4f4f4, { s1: 1.6 * s, drag: 2.2, b: 0.6, a: 0.8 }); }
        // 점화: 번쩍 · 불덩이 · 옥상과 마당을 밝힘 · 흔들림
        this.flare(x, y + 0.6 * s, z, 5 * s, icbm ? 1.2 : 0.55, 0xfff0c8);
        this.fireball(x, y + 0.3, z, 0.7 * s, icbm ? 0.9 : 0.4, 0xffffff, 0xff7a20, 0.6);
        this.sparks(x, y + 0.3, z, icbm ? 90 : 18 + s * 10, (icbm ? 14 : 6) , icbm ? 1.6 : 0.8, 0xffd080, 0.05);
        const v = this.C.viewer, d = Math.hypot(x - v.x, z - v.y), fd = Math.max(0, 1 - d / (icbm ? 90 : 45));
        if (this.C.blastLight && fd > 0) this.C.blastLight({ k: (icbm ? 0.85 : 0.32 + s * 0.12) * Math.pow(fd, 0.6), over: 0, dur: icbm ? 2.4 : 0.9, att: icbm ? 0.25 : 0.05, x, z, col: 0xffc890 });
        if (this.C.fx) this.C.fx.flashLight(x, y + 1.2, z, 0xffc070, icbm ? 420 : 90 + s * 60, icbm ? 50 : 18 + s * 6, icbm ? 2.0 : 0.8);
        const qf = (p.follow || icbm) ? 1 : Math.max(0, 1 - d / 60);
        if (qf > 0.02) DD.Bus.emit('act3:shake', { t: icbm ? 3.6 : 0.6 + s * 0.3, a: (icbm ? 0.32 : 0.05 + s * 0.05) * qf });
        // 발사대 연기 구름(몇 초 동안 옥상 위로 굴러 퍼짐)
        if (this.emit.length >= 4) this.emit.shift();
        this.emit.push({ x, y, z, t: 0, dur: icbm ? 4.2 : 0.9 + s * 0.4, s, icbm, acc: 0 });
        if (icbm) {
            // 땅까지 내려앉는 큰 연기 고리(집 둘레) + 옥상 고리
            this.baseSurge(x, z, 36, 9, 2.2, 7, 7, 0xd8d4cc, 0);
            this.baseSurge(x, z, 22, 6, 1.4, 4.5, 5, 0xe8e4dc, y);
        }
        if (p.follow || icbm) this.cam = { fid: p.fid, id: p.id, hold: 0, t: 0, lx: 0, ly: 0, lz: 0, done: false };
    }
    // 보이는 미사일 자리(세계 좌표): 처음엔 천천히 떠오름(판정·도착 시간은 그대로 — 그림만)
    visPos(f, t, out) {
        const X = DD.Act3;
        let u = t / f.dur;
        if (f.id === 'icbm') {
            const p = X.pathAt(f, u); let y = p.z * FH;
            const w = sstep(1.6, 5.4, t);
            if (w < 1) { const yl = f.sz * FH + 2.2 * t * t; y = yl + (Math.max(y, yl) - yl) * w; }
            return out.set(p.x, y, p.y);
        }
        const u0 = Math.min(0.2, (f.id === 'rocket' || f.id === 'cruise' ? 0.32 : 0.5) / f.dur);
        if (u < u0) { const k = u / u0; u = u0 * k * k * (2 - k); }
        const p = X.pathAt(f, Math.min(1, u));
        return out.set(p.x, p.z * FH, p.y);
    }
    camOff() { this.cam = null; this.C.camOverride = null; DD.Bus.emit('act3:cam', { on: false }); }
    updateCam(dt) {
        const c = this.cam; if (!c) return;
        c.t += dt;
        const X = DD.Act3, f = X.flying().find(q => q.fid === c.fid);
        let o = null;
        if (f) {
            const u = Math.min(0.999, f.t / f.dur), p = this.visPos(f, Math.min(f.t, f.dur * 0.999), _v2), q = this.visPos(f, Math.min(f.dur, f.t + f.dur * 0.02), _v3);
            const px = p.x, py = p.y, pz = p.z, dx = q.x - p.x, dy = q.y - p.y, dz = q.z - p.z, L = Math.hypot(dx, dy, dz) || 1;
            const back = f.id === 'icbm' ? 7 : 3.2, upk = f.id === 'icbm' ? 2.5 : 1.1;
            let cx = px - dx / L * back, cy = py - dy / L * back + upk, cz = pz - dz / L * back;
            if (f.id === 'icbm' && !c.skipped && c.t < 3.9) {   // 발사 순간: 옆에서 올려다봄(연기 구름 · 불기둥) → 뒤따라가기로
                const w = sstep(2.7, 3.9, c.t), sx = f.sx + 10, sy = 3 * FH + 3.2, sz = f.sy + 12;
                cx = sx + (cx - sx) * w; cy = sy + (cy - sy) * w; cz = sz + (cz - sz) * w;
            }
            if (f.id === 'icbm' && (u > 0.86 || c.skipped)) { cx = f.tx + 32; cy = 22; cz = f.ty + 32; }   // 떨어지는 순간: 옆에서 크게
            cy = Math.max(cy, 1.2);
            const lx = f.id === 'icbm' && (u > 0.86 || c.skipped) ? f.tx : px, ly = f.id === 'icbm' && (u > 0.86 || c.skipped) ? 6 : py, lz = f.id === 'icbm' && (u > 0.86 || c.skipped) ? f.ty : pz;
            c.lx = lx; c.ly = ly; c.lz = lz; c.cx = cx; c.cy = cy; c.cz = cz;
            o = this.lookAt(cx, cy, cz, lx, ly, lz);
        } else if (c.hold > 0) {
            c.hold -= dt;
            if (c.id !== 'icbm') { c.cx = c.lx + 10; c.cy = 9; c.cz = c.lz + 10; c.ly = 1.5; }
            else {   // 버섯구름이 솟는 만큼 올려다보며 뒤로·위로 물러나 갓(높이 ~58)까지 화면에 담음
                c.ly = Math.min(46, (c.ly || 6) + dt * 12);
                const ddx = c.cx - c.lx, ddz = c.cz - c.lz, dd = Math.hypot(ddx, ddz) || 1, nd = Math.min(78, dd + dt * 12);
                c.cx = c.lx + ddx / dd * nd; c.cz = c.lz + ddz / dd * nd; c.cy = Math.min(24, c.cy + dt * 2);
            }
            o = this.lookAt(c.cx, c.cy, c.cz, c.lx, c.ly, c.lz);
        } else if (c.t > 1.5 || !f) { this.camOff(); return; }
        if (o) {
            this.C.camOverride = o;
            if (!c.sent) { c.sent = true; DD.Bus.emit('act3:cam', { on: true, icbm: c.id === 'icbm' }); }
            // 우주(높이)에서는 안개를 걷음 — lighting() 다음, 그리기 전
            const fog = this.C.scene.fog; if (fog && o.h > 40) { fog.near = 400; fog.far = 2000; }
        }
    }
    lookAt(cx, cy, cz, lx, ly, lz) {
        const dx = lx - cx, dy = ly - cy, dz = lz - cz, hd = Math.hypot(dx, dz) || 1e-3;
        return { x: cx, y: cz, h: cy, dir: Math.atan2(dz, dx), pitch: Math.atan2(dy, hd) };
    }

    // ---------------------------------------------------------------- 매 프레임
    update(dt, nightT, isMenu) {
        this.t += dt;
        const X = DD.Act3, a = X && X.state ? X.state() : null;
        if (!a || isMenu) { this.root.visible = false; if (this.cam) this.camOff(); if (this.engOn && this.C.pool) { this.C.pool[2].intensity = 0; this.engOn = false; } return; }
        this.root.visible = true;
        const v = this.C.viewer, under = v.fl < 0 || v.z < -0.3;
        // 정적: 지하 2층·승강기·발사대·공장
        const bk = (DD.Map.hasB2 && DD.Map.hasB2() ? 1 : 0) + ':' + a.lab + ':' + (S.expansion | 0);
        if (bk !== this.b2Key) { this.b2Key = bk; this.buildB2(); this.buildLift(); }
        if (this.b2) this.b2.visible = v.z < -1.2;
        if (this.lift) this.lift.visible = under;
        const rk = a.rail + ':' + (S.expansion | 0) + ':' + (X.roofOpen() ? 1 : 0) + ':' + (DD.Fort ? DD.Fort.tier() : 0) + ':' + (a.mis.rocket > 0) + (a.mis.cruise > 0) + (a.mis.icbm > 0);
        if (rk !== this.railKey) { this.railKey = rk; this.buildRail(a); }
        if (this.rail) this.rail.visible = !under;
        const fk = a.factory ? 'dead' : 'live';
        if (fk !== this.facKey) { this.facKey = fk; this.buildFactory(!!a.factory); }
        if (this.fac) this.fac.visible = !under;
        // 공장 굴뚝 노란 연기
        if (this.fac && !under && this.chim && this.chim.length && rr() < dt * 4) { const ch = this.chim[(rr() * this.chim.length) | 0]; this.puff(ch[0], ch[1], ch[2], 1, 1.4, 0xe8d060, 5, 1.2); }
        // 날아가는 미사일: 몸체 + 불꽃(바깥·속) + 빛 번짐 + 긴 꼬리 연기 + 엔진 빛(점광원 하나)
        const fl = X.flying(), seen = new Set(), Qp = Math.max(0.35, this.C.Q && this.C.Q.parts != null ? this.C.Q.parts : 1);
        let eng = null, engI = 0;
        for (const f of fl) {
            seen.add(f.fid);
            const L = LN[f.id] || LN.rocket;
            let m = this.mobj.get(f.fid);
            if (!m) {
                if (!this.mgeo[f.id]) this.mgeo[f.id] = missileGeo(f.id);
                m = new THREE.Mesh(this.mgeo[f.id], this.nofog); m.frustumCulled = false;
                const fm = new THREE.Mesh(this.flameGeo, this.flameMat), fc = new THREE.Mesh(this.flameGeo, this.coreMat), gl = new THREE.Sprite(this.engMat);
                fm.position.x = fc.position.x = -L.tail; gl.position.x = -L.tail - L.fw * 0.6;
                fm.frustumCulled = fc.frustumCulled = gl.frustumCulled = false;
                m.add(fm, fc, gl);
                m.userData = { last: null, acc: 0, d: new THREE.Vector3(0, 1, 0) };
                this.root.add(m); this.mobj.set(f.fid, m);
            }
            const ud = m.userData;
            this.visPos(f, f.t, _p); this.visPos(f, Math.min(f.dur, f.t + 0.04), _v2);
            m.position.copy(_p);
            _d.subVectors(_v2, _p);
            if (_d.lengthSq() > 1e-10) { _d.normalize(); ud.d.copy(_d); m.quaternion.setFromUnitVectors(_x, _d); } else _d.copy(ud.d);
            const ign = f.t < L.ign ? 1 + (1 - f.t / L.ign) * 0.9 : 1, fk = 0.85 + Math.sin(this.t * 43 + f.fid) * 0.08 + rr() * 0.14;
            const [fm, fc, gl] = m.children;
            fm.scale.set(L.fl * ign * fk, L.fw * ign, L.fw * ign);
            fc.scale.set(L.fl * 0.45 * ign * (0.9 + rr() * 0.2), L.fw * 0.5, L.fw * 0.5);
            gl.scale.setScalar(L.fw * (f.id === 'icbm' ? 9 : 6) * ign * fk);
            // 꼬리 연기(노즐 자리를 따라 빈틈 없이) — ICBM 은 우주(높이 200 위)에서는 연기 없음
            const tx = _p.x - _d.x * L.tail, ty = _p.y - _d.y * L.tail, tz = _p.z - _d.z * L.tail;
            if (!ud.last) ud.last = new THREE.Vector3(tx, ty, tz);
            const high = f.id === 'icbm' && ty > 200, lowI = f.id === 'icbm' ? (ty < 60 ? 1 : 0.35) : 1;
            if (!high) {
                ud.acc += dt * L.rate * Qp * lowI;
                const n = Math.min(10, ud.acc | 0); ud.acc -= n;
                for (let i = 0; i < n; i++) {
                    const a = (i + rr()) / n, x = ud.last.x + (tx - ud.last.x) * a, y = ud.last.y + (ty - ud.last.y) * a, z = ud.last.z + (tz - ud.last.z) * a;
                    const sz = L.ts * (f.id === 'icbm' && ty > 60 ? 1.8 : 1) * ign;
                    this.soft(x, y, z, -_d.x * 1.2 + (rr() - 0.5) * 0.5, -_d.y * 1.2 + (rr() - 0.5) * 0.5 + 0.1, -_d.z * 1.2 + (rr() - 0.5) * 0.5, sz, L.tl * (0.75 + rr() * 0.5), 0xeceae4,
                        { s1: sz * L.tg, drag: 1.2, b: 0.12, hot: 0.08, a: 0.7 });
                }
            } else ud.acc = 0;
            ud.last.set(tx, ty, tz);
            const ei = L.li * ign;
            if (ei > engI && ty < 250) { engI = ei; eng = { x: tx - _d.x * 0.6, y: ty - _d.y * 0.6, z: tz - _d.z * 0.6, d: f.id === 'icbm' ? 45 : 14 + L.s * 4 }; }
        }
        for (const [fid, m] of this.mobj) if (!seen.has(fid)) { this.root.remove(m); this.mobj.delete(fid); }
        // 엔진 빛: 점광원 풀 2번(효과 빛이 쓰는 중이면 양보) — 빛 개수는 그대로
        const pool = this.C.pool, fxBusy = this.C.fx && this.C.fx.lightT && this.C.fx.lightT[1] > 0;
        if (pool && pool[2] && !fxBusy && (this.C.Q.lights || 0) >= 1) {
            const Lp = pool[2];
            if (eng) { Lp.position.set(eng.x, eng.y, eng.z); Lp.color.setHex(0xffa850); Lp.distance = eng.d; Lp.intensity = eng.d > 30 ? engI * (0.9 + rr() * 0.2) : engI * (0.85 + rr() * 0.3); this.engOn = true; }
            else if (this.engOn) { Lp.intensity = 0; this.engOn = false; }
        } else if (fxBusy) this.engOn = false;
        // 발사대 연기 구름: 옥상 위로 굴러 퍼지고(ICBM 은 4초 넘게 짙게) 아래로 흘러내림
        for (let i = this.emit.length - 1; i >= 0; i--) {
            const e = this.emit[i]; e.t += dt;
            if (e.t >= e.dur) { this.emit.splice(i, 1); continue; }
            const k = 1 - e.t / e.dur;
            e.acc += dt * (e.icbm ? 34 : 16 + e.s * 8) * Qp * (0.4 + k * 0.6);
            const n = Math.min(8, e.acc | 0); e.acc -= n;
            for (let j = 0; j < n; j++) {
                const a = rr() * 6.283, v = (e.icbm ? 5 + rr() * 6 : 2 + rr() * 3) * (0.6 + k * 0.6), s0 = (e.icbm ? 1.6 : 0.5 * e.s) * (0.8 + rr() * 0.4);
                this.soft(e.x + Math.cos(a) * 0.4, e.y + 0.2 + rr() * 0.5, e.z + Math.sin(a) * 0.4, Math.cos(a) * v, 0.3 + rr() * (e.icbm ? 2.5 : 1.2), Math.sin(a) * v, s0, (e.icbm ? 6 : 3.2) * (0.8 + rr() * 0.4), 0xe2ded6,
                    { s1: s0 * (e.icbm ? 4.5 : 3.5), drag: 0.9, b: e.icbm ? 0.1 : 0.2, hot: 0.12, a: 0.85 });
            }
            if (e.icbm && rr() < dt * 10) this.fireball(e.x + (rr() - 0.5) * 1.5, e.y + 0.4, e.z + (rr() - 0.5) * 1.5, 1.2 + rr(), 0.35, 0xffe0a0, 0xff5a10, 0.5);
        }
        // 집속 작은 폭탄
        const bs = X.bomblets();
        if (!this.bgeo) this.bgeo = missileGeo('bomb');
        while ((this.bobj || (this.bobj = [])).length < bs.length) { const mm = new THREE.Mesh(this.bgeo, this.nofog); this.root.add(mm); this.bobj.push(mm); }
        for (let i = 0; i < this.bobj.length; i++) {
            const mm = this.bobj[i], b = bs[i];
            mm.visible = !!b;
            if (!b) continue;
            const u = b.t / b.dur, x = b.sx + (b.x - b.sx) * u, y = b.sy + (b.y - b.sy) * u, z = b.sz * (1 - u * u);
            mm.position.set(x, z * FH, y);
        }
        // 연기(만화 덩어리)
        const bK = Math.min(1, this.C.blastK || 0);
        let n = 0;
        for (let i = this.sm.length - 1; i >= 0; i--) { const s = this.sm[i]; s.t += dt; if (s.t >= s.life) this.sm.splice(i, 1); }
        const smk = (nightT > 0.5 ? 0.55 : 1) + (nightT > 0.5 ? 0.45 * bK : 0);
        for (const s of this.sm) {
            s.x += s.vx * dt; s.y += s.vy * dt; s.z += s.vz * dt; s.vx *= 0.97; s.vz *= 0.97;
            const k = s.t / s.life, sc = s.s * (0.6 + k * 1.2) * (k > 0.8 ? (1 - k) / 0.2 : 1);
            _p.set(s.x, s.y, s.z); _q.setFromAxisAngle(_up, s.rot + k); _s.setScalar(Math.max(0.01, sc));
            this.smoke.setMatrixAt(n, _m.compose(_p, _q, _s));
            this.smoke.setColorAt(n, _c.set(s.c).multiplyScalar(smk)); n++;
        }
        this.smoke.count = n; this.smoke.instanceMatrix.needsUpdate = true; if (this.smoke.instanceColor) this.smoke.instanceColor.needsUpdate = true;
        // 부드러운 연기(카메라를 봄): 밤엔 어둡게, 폭발 빛 동안 밝게, 갓 나온 것은 불빛
        const camQ = this.C.camera.quaternion, lit = (1 - 0.7 * nightT) + (1.05 - (1 - 0.7 * nightT)) * bK;
        {
            const sf = this.sf; let w = 0;
            for (let i = 0; i < sf.length; i++) { const s = sf[i]; s.t += dt; if (s.t < s.life) sf[w++] = s; }
            sf.length = w;
            const A = this.softA.array; n = 0;
            for (const s of sf) {
                if (s.t < 0) continue;
                const e = Math.exp(-s.drag * dt);
                s.vx *= e; s.vy *= e; s.vz *= e; s.vy += s.b * dt;
                if (s.top && s.y > s.top) {   // 버섯 갓: 더 못 오르고 옆으로 퍼짐
                    s.vy *= Math.exp(-3 * dt);
                    const ox = s.x - s.cx, oz = s.z - s.cz, ol = Math.hypot(ox, oz) || 1;
                    s.vx += ox / ol * s.top * 0.12 * dt; s.vz += oz / ol * s.top * 0.12 * dt;
                }
                s.x += s.vx * dt; s.y += s.vy * dt; s.z += s.vz * dt;
                if (s.y < s.s0 * 0.3) { s.y = s.s0 * 0.3; if (s.vy < 0) s.vy = 0; }
                const k = s.t / s.life, sz = s.s0 + (s.s1 - s.s0) * (1 - (1 - k) * (1 - k));
                const al = s.a * Math.min(1, s.t / 0.12) * (k < 0.5 ? 1 : (1 - k) / 0.5);
                _p.set(s.x, s.y, s.z); _q.copy(camQ).multiply(_qr.setFromAxisAngle(_zA, s.rot + s.vr * s.t)); _s.set(sz, sz, sz);
                this.softMesh.setMatrixAt(n, _m.compose(_p, _q, _s));
                _c.set(s.c).multiplyScalar(lit);
                if (s.hot > 0 && k < s.hot) { const h = 1 - k / s.hot; _c.lerp(_c2.copy(FIRE).multiplyScalar(2.2), h * h); }
                this.softMesh.setColorAt(n, _c); A[n] = al; n++;
            }
            this.softMesh.count = n; this.softMesh.instanceMatrix.needsUpdate = true; if (this.softMesh.instanceColor) this.softMesh.instanceColor.needsUpdate = true; this.softA.needsUpdate = true;
        }
        // 불덩이
        n = 0;
        for (let i = this.bl.length - 1; i >= 0; i--) { const b = this.bl[i]; b.t += dt; if (b.t >= b.life) this.bl.splice(i, 1); }
        for (const b of this.bl) {
            const k = b.t / b.life, sc = b.r * (0.3 + Math.sqrt(k) * 0.9) * (k > 0.6 ? Math.max(0.05, (1 - k) / 0.4) : 1);
            _p.set(b.x, b.y + b.vy * b.t * (1 - k * 0.4), b.z); _s.setScalar(sc);
            this.ball.setMatrixAt(n, _m.compose(_p, _q.identity(), _s));
            this.ball.setColorAt(n, _c.copy(b.c).lerp(b.c2, Math.min(1, k * 1.3)).multiplyScalar(1 - k * 0.55)); n++;
        }
        this.ball.count = n; this.ball.instanceMatrix.needsUpdate = true; if (this.ball.instanceColor) this.ball.instanceColor.needsUpdate = true;
        // 충격파 고리(땅) · 반구(공기)
        n = 0;
        for (let i = this.rg.length - 1; i >= 0; i--) { const r = this.rg[i]; r.t += dt; if (r.t >= r.life) this.rg.splice(i, 1); }
        for (const r of this.rg) {
            const k = r.t / r.life, rad = r.r * (1 - Math.pow(1 - k, 2.2));
            _p.set(r.x, r.y, r.z); _s.set(rad, 1, rad); this.ring.setMatrixAt(n, _m.compose(_p, _q.identity(), _s));
            this.ring.setColorAt(n, _c.copy(r.c).multiplyScalar(Math.pow(1 - k, 1.4))); n++;
        }
        this.ring.count = n; this.ring.instanceMatrix.needsUpdate = true; if (this.ring.instanceColor) this.ring.instanceColor.needsUpdate = true;
        n = 0;
        for (let i = this.dm.length - 1; i >= 0; i--) { const r = this.dm[i]; r.t += dt; if (r.t >= r.life) this.dm.splice(i, 1); }
        for (const r of this.dm) {
            const k = r.t / r.life, rad = r.r * (1 - Math.pow(1 - k, 3));
            _p.set(r.x, r.y, r.z); _s.set(rad, rad * 0.8, rad); this.dome.setMatrixAt(n, _m.compose(_p, _q.identity(), _s));
            this.dome.setColorAt(n, _c.copy(r.c).multiplyScalar(0.9 * (1 - k) * (1 - k))); n++;
        }
        this.dome.count = n; this.dome.instanceMatrix.needsUpdate = true; if (this.dome.instanceColor) this.dome.instanceColor.needsUpdate = true;
        // 불티(중력·공기 저항, 하양 → 주황 → 꺼짐)
        {
            const sk = this.sk; let w = 0;
            for (let i = 0; i < sk.length; i++) { const q = sk[i]; q.t += dt; if (q.t < q.life) sk[w++] = q; }
            sk.length = w;
            const P = this.spkPos, Cc = this.spkCol, e = Math.exp(-1.2 * dt);
            n = 0;
            for (const q of sk) {
                q.vx *= e; q.vz *= e; q.vy = q.vy * e - 9 * dt;
                q.x += q.vx * dt; q.y += q.vy * dt; q.z += q.vz * dt;
                if (q.y < 0.05) { q.y = 0.05; q.vy *= -0.3; q.vx *= 0.5; q.vz *= 0.5; }
                const k = q.t / q.life, f = (1 - k) * (1 - k) * 1.4, hk = Math.max(0, 1 - k * 3);
                P[n * 3] = q.x; P[n * 3 + 1] = q.y; P[n * 3 + 2] = q.z;
                Cc[n * 3] = (q.r + (1 - q.r) * hk) * f; Cc[n * 3 + 1] = (q.g * (1 - k * 0.5) + (1 - q.g) * hk) * f; Cc[n * 3 + 2] = (q.b * (1 - k) + (1 - q.b) * hk) * f;
                n++;
            }
            const g = this.spark.geometry; g.setDrawRange(0, n);
            if (n) { g.attributes.position.needsUpdate = true; g.attributes.color.needsUpdate = true; }
        }
        // 튀는 조각
        {
            const ck = this.ck; let w = 0;
            for (let i = 0; i < ck.length; i++) { const q = ck[i]; q.t += dt; if (q.t < q.life) ck[w++] = q; }
            ck.length = w; n = 0;
            for (const q of ck) {
                q.vy -= 14 * dt; q.x += q.vx * dt; q.y += q.vy * dt; q.z += q.vz * dt;
                const fl0 = q.sy * 0.5;
                if (q.y < fl0) { q.y = fl0; if (q.vy < 0) q.vy = -q.vy * 0.3; q.vx *= 0.55; q.vz *= 0.55; q.w.multiplyScalar(0.6); }
                _qr.setFromAxisAngle(_v3.copy(q.w).normalize(), q.w.length() * dt); if (q.w.lengthSq() > 1e-6) q.q.premultiply(_qr);
                const k = q.life - q.t < 0.6 ? Math.max(0.01, (q.life - q.t) / 0.6) : 1;
                _p.set(q.x, q.y - (1 - k) * 0.2, q.z); _s.set(q.sx * k, q.sy * k, q.sz * k);
                this.chunk.setMatrixAt(n, _m.compose(_p, q.q, _s)); this.chunk.setColorAt(n, _c.set(q.c)); n++;
            }
            this.chunk.count = n; this.chunk.instanceMatrix.needsUpdate = true; if (this.chunk.instanceColor) this.chunk.instanceColor.needsUpdate = true;
        }
        // 번쩍
        for (const f of this.flares) {
            if (!f.sp.visible) continue;
            f.t += dt;
            if (f.t >= f.life) { f.sp.visible = false; continue; }
            const k = f.t / f.life;
            f.sp.scale.setScalar(f.S * (0.55 + 0.45 * Math.sqrt(k)));
            f.sp.material.color.copy(f.c).multiplyScalar(Math.pow(1 - k, 1.8) * 1.6);
        }
        this.stepPhys(dt);
        // 둥지 표시(빨간 팔면체 + 빛기둥), 잔해 더미·상자(주황 빛줄기)
        n = 0;
        if (!under) {
            for (const ne of X.nests()) {
                if (ne.dead || !ne.b || n >= MARK_N) continue;
                const hgt = (ne.b.height || 3) + 1.2, bob = Math.sin(this.t * 2 + n) * 0.25;
                _p.set(ne.cx, hgt + 1.2 + bob, ne.cy); _q.setFromAxisAngle(_up, this.t * 1.5 + n); _s.setScalar(0.9 + Math.sin(this.t * 5 + n) * 0.08);
                this.mark.setMatrixAt(n, _m.compose(_p, _q, _s));
                _p.set(ne.cx, 0, ne.cy); _s.set(1, hgt + 1, 1); this.beam.setMatrixAt(n, _m.compose(_p, _q.identity(), _s));
                n++;
            }
        }
        this.mark.count = n; this.beam.count = n; this.mark.instanceMatrix.needsUpdate = true; this.beam.instanceMatrix.needsUpdate = true;
        n = 0;
        if (!under) for (const list of [a.salv, a.crates]) for (const q of list) {
            if (n >= PILE_N) break;
            _p.set(q.x, 0, q.y); _q.setFromAxisAngle(_up, n * 1.3); _s.setScalar(list === a.salv ? 1.3 : 1);
            this.pile.setMatrixAt(n, _m.compose(_p, _q, _s));
            _s.set(1, 6, 1); this.pbeam.setMatrixAt(n, _m.compose(_p, _q.identity(), _s));
            n++;
        }
        this.pile.count = n; this.pbeam.count = n; this.pile.instanceMatrix.needsUpdate = true; this.pbeam.instanceMatrix.needsUpdate = true;
        this.updateCam(dt);
    }
}
