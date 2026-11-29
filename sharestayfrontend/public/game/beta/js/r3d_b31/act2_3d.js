// 좀비 하우스 3D — 2부 지하층(fl = -1): 바위벽·바닥·천장, 구역별 재질(연구실·통로·옆집 지하실·마트 창고·한빛 연구동),
// 공사 단계 소품(먼지 덮인 상자 → 연구 장비 → 격리실), 무너진 통로 흙더미, 천장등, 표지판, 줍는 상자·쪽지(깜빡이는 표시).
// 정적인 부분은 World.build 때 한 번(재료별로 합쳐 그리기 호출 ≈ 12), 상자·쪽지는 2부 상태가 바뀔 때만 다시 만든다.
// 땅속이라 위에서는 안 보이므로 플레이어가 지하에 있거나 지하 계단 가까이 있을 때만 그린다.
import * as THREE from '../vendor/three/three.module.min.js';
import { mergeGeometries } from '../vendor/three/BufferGeometryUtils.js';
import { FH, GBSet, rng, boxGeo, cylGeo, sphGeo } from './geo3d.js';
import * as T from './tex3d.js';

const DD = window.DD;
const S = DD.State;
const Y0 = -FH, YC = -0.03;          // 지하 바닥·천장 높이(세계)

let M = null;
function mats() {
    if (M) return M;
    M = {
        labF: T.photo('tiles', { color: 0xc8d2d6, rough: 0.4 }),
        labW: T.photo('concrete', { color: 0xa9b6bc, rough: 0.9 }),
        tunF: T.photo('concrete', { color: 0x7a746a, rough: 1 }),
        tunW: T.photo('brick', { color: 0x8a6a5a, rough: 0.95 }),
        aF: T.photo('planks', { color: 0xa08060, rough: 0.9 }),
        aW: T.photo('plaster', { color: 0xc8b89a, rough: 0.95 }),
        mF: T.photo('concrete', { color: 0x9aa0a6, rough: 0.9 }),
        mW: T.photo('concrete', { color: 0x8a96a8, rough: 0.9 }),
        hF: T.photo('tiles', { color: 0xe8f0ec, rough: 0.3 }),
        hW: T.photo('plaster', { color: 0xd8e8e0, rough: 0.8 }),
        rF: T.photo('tiles', { color: 0x8a7ea0, rough: 0.5 }),       // 방송국 지하: 보라 타일 + 방음벽
        rW: T.photo('plaster', { color: 0x6a6280, rough: 0.95 }),
        dF: T.photo('concrete', { color: 0x5a564e, rough: 1 }),       // 불 꺼진 구간
        dW: T.photo('brick', { color: 0x5a4a40, rough: 1 }),
        ceil: T.photo('concrete', { color: 0x8a8e92, rough: 0.95 }),
        rubble: T.photo('dirt', { color: 0x8a7258, rough: 1 }),
        vcol: T.vcol(0.75, 0.05),
        metal: T.vcol(0.4, 0.55),
        glow: new THREE.MeshStandardMaterial({ vertexColors: true, emissive: 0xffffff, emissiveIntensity: 0.9, roughness: 0.5 }),
        glass: new THREE.MeshStandardMaterial({ color: 0x9fd8e0, roughness: 0.05, metalness: 0.1, transparent: true, opacity: 0.28, depthWrite: false }),
        beacon: new THREE.MeshBasicMaterial({ color: 0xfff080, transparent: true, opacity: 0.5, depthWrite: false })
    };
    return M;
}

const ZONE_MAT = { i: ['labF', 'labW'], t: ['tunF', 'tunW'], a: ['aF', 'aW'], m: ['mF', 'mW'], h: ['hF', 'hW'], r: ['rF', 'rW'], d: ['dF', 'dW'] };
function zoneOf(x, y) {
    const X = DD.Act2, A = X && X.AREAS;
    const site = X && X.TOWER_SITE;
    if (A) for (const k in A) {
        if (site && k === site.area && site.fl >= 0) continue;     // 방송탑이 지상으로 옮겨 가면 지하 D 는 보통 통로
        const r = A[k].rect; if (x >= r[0] && x <= r[2] && y >= r[1] && y <= r[3]) return { L: 'i', A: 'a', B: 'm', C: 'h', D: 'r' }[k];
    }
    return X && X.isDark && X.isDark(x, y) ? 'd' : 't';
}
// 지역(통로 방향)별로 그물을 나눠 화면 밖 지역은 그리지 않게(frustum culling)
function regOf(x, y) {
    const A = DD.Act2 && DD.Act2.AREAS;
    if (A) for (const k in A) { const r = A[k].reg || A[k].rect; if (x >= r[0] && x <= r[2] && y >= r[1] && y <= r[3]) return k; }
    return 'L';
}
const isOpen = (c) => c && c !== '#';

// 글자 표지판(캔버스)
function signTex(text, bg, fg) {
    return T.canvasTex(256, 64, (g, w, h) => {
        g.fillStyle = bg; g.fillRect(0, 0, w, h);
        g.strokeStyle = fg; g.lineWidth = 4; g.strokeRect(4, 4, w - 8, h - 8);
        g.fillStyle = fg; g.font = 'bold 30px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
        g.fillText(text, w / 2, h / 2 + 2);
    }, true, false);
}

export class Basement {
    constructor(world) {
        this.world = world;
        this.group = new THREE.Group(); this.group.name = 'basement';
        this.dyn = new THREE.Group(); this.dyn.name = 'basementPickups';
        this.group.add(this.dyn);
        this.owned = [];
        this.lamps = [];
        this.beacons = [];
        this.dynKey = '';
        this.stair = null;
        this.t = 0;
    }
    build() {
        const Map = DD.Map, mt = mats(), set = new GBSet();
        const cell = (x, y) => (x < 0 || y < 0 || x > 31 || y > 31) ? '#' : Map.cell(x, y, -1);
        const gs = Map.stairGeoms ? Map.stairGeoms() : [];
        const sg = gs.find(g => g.fl === -1);
        this.stair = sg ? { x: sg.x + 0.5, y: sg.y + 0.5 } : null;
        const holeAt = (x, y) => sg && ((x === sg.x && y === sg.y) || (x === sg.ex && y === sg.ey));
        const parts = [], metal = [], glow = [];
        const r = rng(4242);
        const a0 = DD.Act2 && DD.Act2.state ? DD.Act2.state() : null, lab3 = !!(a0 && a0.lab >= 3);
        for (let y = 0; y < 32; y++) for (let x = 0; x < 32; x++) {
            const c = cell(x, y);
            if (!isOpen(c)) continue;
            const z = zoneOf(x, y), zm = ZONE_MAT[z], rg = '@' + regOf(x, y);
            set.get(zm[0] + rg).quad([x, Y0 + 0.005, y + 1], [x + 1, Y0 + 0.005, y + 1], [x + 1, Y0 + 0.005, y], [x, Y0 + 0.005, y], 2);
            if (!holeAt(x, y)) set.get('ceil' + rg).quad([x, YC, y], [x + 1, YC, y], [x + 1, YC, y + 1], [x, YC, y + 1], 2);
            // 바위와 맞닿은 변에 벽(안쪽을 봄)
            const W = set.get(zm[1] + rg);
            if (!isOpen(cell(x, y - 1))) W.quad([x, Y0, y], [x + 1, Y0, y], [x + 1, YC, y], [x, YC, y], 1.5);
            if (!isOpen(cell(x, y + 1))) W.quad([x + 1, Y0, y + 1], [x, Y0, y + 1], [x, YC, y + 1], [x + 1, YC, y + 1], 1.5);
            if (!isOpen(cell(x - 1, y))) W.quad([x, Y0, y + 1], [x, Y0, y], [x, YC, y], [x, YC, y + 1], 1.5);
            if (!isOpen(cell(x + 1, y))) W.quad([x + 1, Y0, y], [x + 1, Y0, y + 1], [x + 1, YC, y + 1], [x + 1, YC, y], 1.5);
            // 벽 아래 걸레받이 띠(구역 색)
            if (c === 'X') this.rubble(set, x, y, r);
            else if (c === 'K' && !(lab3 && x >= 20 && x <= 21 && y >= 18 && y <= 19)) this.prop(parts, metal, glow, x, y, z, r);   // 격리실 자리는 아래에서 따로
        }
        // 연구실 공사 단계: 1단계 = 먼지 덮인 상자·옛 책상(쪽지), 3단계 격리실 유리
        const a = DD.Act2 && DD.Act2.state ? DD.Act2.state() : null, lab = a ? a.lab : 0;
        if (lab < 2) {
            for (const [x, y] of [[12, 11], [13, 11], [18, 11], [19, 11]]) {
                parts.push(boxGeo(0.8, 0.5, 0.6, x + 0.5, Y0 + 0.25, y + 0.4, 0x8a8478));
                parts.push(boxGeo(0.86, 0.06, 0.66, x + 0.5, Y0 + 0.52, y + 0.4, 0xd8d0c0));   // 덮개 천
            }
        }
        // 옛 책상(할아버지의 메모 자리 옆) + 칠판
        parts.push(boxGeo(1.2, 0.05, 0.5, 20.6, Y0 + 0.5, 11.35, 0x6a4a30), boxGeo(0.06, 0.5, 0.06, 20.05, Y0 + 0.25, 11.15, 0x4a3420), boxGeo(0.06, 0.5, 0.06, 21.15, Y0 + 0.25, 11.15, 0x4a3420));
        parts.push(boxGeo(2.2, 0.8, 0.04, 16, Y0 + 0.95, 11.03, 0x2c4a38), boxGeo(2.3, 0.06, 0.06, 16, Y0 + 0.53, 11.05, 0x8a6a40));
        if (lab >= 3) {
            // 격리실: 금속 틀 + 유리 + 안에 웅크린 실험체 그림자 + 빨간 경고등
            const gx0 = 20, gz0 = 18, gx1 = 22, gz1 = 20;
            for (const [px, pz] of [[gx0, gz0], [gx1, gz0], [gx0, gz1], [gx1, gz1]]) metal.push(boxGeo(0.08, FH - 0.05, 0.08, px, Y0 + (FH - 0.05) / 2, pz, 0x6a7078));
            metal.push(boxGeo(2.08, 0.08, 2.08, 21, YC - 0.06, 19, 0x6a7078), boxGeo(2.08, 0.1, 2.08, 21, Y0 + 0.05, 19, 0x5a6068));
            const gl = new THREE.Mesh(new THREE.BoxGeometry(1.96, FH - 0.2, 1.96), mt.glass);
            gl.position.set(21, Y0 + FH / 2, 19); gl.renderOrder = 2;
            this.group.add(gl); this.owned.push(gl.geometry);
            parts.push(boxGeo(0.7, 0.25, 0.5, 21.2, Y0 + 0.22, 19.3, 0x9fc7d8), sphGeo(0.14, 21.0, Y0 + 0.42, 19.2, 0xa8c094));
            glow.push(boxGeo(0.12, 0.08, 0.06, 20.2, YC - 0.15, 17.95, 0xff3020));
            for (const [x, y] of [[20, 17], [21, 17]]) metal.push(boxGeo(0.9, 0.08, 0.04, x + 0.5, Y0 + 0.6, y + 0.97, 0xe0c020));
        }
        // 표지판
        this.sign('제3연구실 · 도현우', '#2b3a40', '#d8f0e8', 17.4, Y0 + 1.15, 20.97, Math.PI);
        if (a && a.tun) {
            if (a.tun.n) this.sign('↑ 박 할머니네', '#5a4632', '#ffe8c0', 13.8, Y0 + 1.1, 11.03, 0);
            if (a.tun.e) this.sign('한빛마트 창고 →', '#20406a', '#ffffff', 21.97, Y0 + 1.1, 13.8, -Math.PI / 2);
            if (a.tun.s) this.sign('↓ 한빛제약 B3', '#d8e0e0', '#1a6a3a', 17.9, Y0 + 1.15, 20.97, Math.PI);
            if (a.tun.w) this.sign('← 한빛역 · 방송국', '#3a2a5a', '#ffe060', 10.03, Y0 + 1.1, 13.8, Math.PI / 2);
            if (a.tun.w) this.sign('새벽 FM 송출실', '#2a1e44', '#ffd0ff', 2.5, Y0 + 1.25, 8.97, Math.PI);
            if (a.tun.n) this.sign('펌프실', '#2a3a40', '#c0f0ff', 21.5, Y0 + 1.15, 6.97, Math.PI);
            if (a.tun.e) this.sign('냉동 창고', '#204060', '#c8f0ff', 26.5, Y0 + 1.15, 28.97, Math.PI);
        }
        // 천장등: 구역마다 몇 칸 걸러
        const lampGeo = [];
        for (let y = 0; y < 32; y++) for (let x = 0; x < 32; x++) {
            const c = cell(x, y);
            if (!isOpen(c) || c === 'X' || holeAt(x, y)) continue;
            const z = zoneOf(x, y);
            if (z === 'd') continue;                       // 불 꺼진 구간: 손전등만
            if ((z === 't' && (x + y) % 3 === 0) || (z !== 't' && x % 3 === 1 && y % 3 === 1)) {
                if (z === 'i' || z === 'h' || z === 'r') lampGeo.push(boxGeo(0.7, 0.04, 0.12, x + 0.5, YC - 0.04, y + 0.5, z === 'h' ? 0xd8fff0 : 0xe8f4ff));
                else lampGeo.push(sphGeo(0.07, x + 0.5, YC - 0.12, y + 0.5, 0xffd890, 8, 6), cylGeo(0.008, 0.008, 0.1, 4, x + 0.5, YC - 0.05, y + 0.5, 0x222222));
                this.lamps.push({ x: x + 0.5, y: y + 0.5, z: YC - 0.2, zone: z });
            }
        }
        const mm = set.meshes(k => mt[k.split('@')[0]] || null, { shadows: true, cast: false });
        for (const m of mm) this.group.add(m);
        const addMerged = (list, mat, cast) => {
            if (!list.length) return;
            const g = mergeGeometries(list); for (const q of list) q.dispose();
            const m = new THREE.Mesh(g, mat); m.castShadow = !!cast; m.receiveShadow = true; m.matrixAutoUpdate = false; m.updateMatrix();
            this.group.add(m);
        };
        addMerged(parts, mt.vcol, true);
        addMerged(metal, mt.metal, true);
        addMerged(glow.concat(lampGeo), mt.glow, false);
        this.world.root.add(this.group);
        this.dynKey = '';
    }
    rubble(set, x, y, r) {
        const g = set.get('rubble');
        // 흙더미(낮은 상자 여러 개) — 통로를 막아 뒤가 안 보이게 천장까지
        g.box(x + 0.02, Y0, y + 0.02, x + 0.98, YC, y + 0.98, 1, f => f === 'ny' ? null : g);
        for (let i = 0; i < 4; i++) {
            const cx = x + 0.2 + r() * 0.6, cz = y + 0.2 + r() * 0.6, s = 0.12 + r() * 0.15;
            g.box(cx - s, Y0, cz - s, cx + s, Y0 + s * 1.5, cz + s, 1);
        }
    }
    prop(parts, metal, glow, x, y, z, r) {
        const cx = x + 0.5, cz = y + 0.5;
        if (z === 'i') {
            // 연구 장비: 작업대 + 모니터(초록 화면) / 원심분리기·서버 선반
            if (x < 16) {
                parts.push(boxGeo(0.95, 0.06, 0.6, cx, Y0 + 0.48, cz - 0.1, 0xd0d4d8), boxGeo(0.9, 0.44, 0.55, cx, Y0 + 0.23, cz - 0.1, 0x8a949e));
                metal.push(boxGeo(0.45, 0.32, 0.05, cx, Y0 + 0.72, cz - 0.3, 0x2a2e34));
                glow.push(boxGeo(0.4, 0.26, 0.01, cx, Y0 + 0.72, cz - 0.27, 0x40ff90));
                parts.push(cylGeo(0.04, 0.05, 0.14, 8, cx + 0.3, Y0 + 0.58, cz, 0x80c0ff));
            } else {
                metal.push(boxGeo(0.8, 1.2, 0.6, cx, Y0 + 0.6, cz - 0.12, 0x4a525c));
                for (let k = 0; k < 4; k++) glow.push(boxGeo(0.05, 0.03, 0.01, cx - 0.25 + k * 0.08, Y0 + 0.9 + (k % 2) * 0.2, cz + 0.19, k % 2 ? 0xff5040 : 0x40ff60));
                metal.push(cylGeo(0.22, 0.24, 0.3, 14, cx, Y0 + 1.35, cz - 0.1, 0xc0c8d0));
            }
        } else if (z === 'a') {
            // 옛 지하실: 나무 선반 + 병조림 / 낡은 보일러
            if (y <= 2) {
                parts.push(boxGeo(0.9, 1.1, 0.35, cx, Y0 + 0.55, cz - 0.3, 0x6a4a30));
                for (let k = 0; k < 6; k++) parts.push(cylGeo(0.06, 0.06, 0.14, 8, cx - 0.3 + (k % 3) * 0.3, Y0 + 0.45 + Math.floor(k / 3) * 0.4, cz - 0.3, [0xd08030, 0xc03020, 0x80a040][k % 3]));
            } else {
                metal.push(cylGeo(0.35, 0.35, 1.0, 14, cx, Y0 + 0.5, cz, 0x6a5a4a), cylGeo(0.06, 0.06, 0.6, 6, cx + 0.2, Y0 + 1.15, cz, 0x4a4a4a));
                glow.push(boxGeo(0.1, 0.06, 0.01, cx, Y0 + 0.35, cz + 0.36, 0xff8030));
            }
        } else if (z === 'm') {
            // 마트 창고 선반: 금속 틀 + 알록달록 상자
            metal.push(boxGeo(0.95, 0.04, 0.9, cx, Y0 + 0.35, cz, 0x7a8894), boxGeo(0.95, 0.04, 0.9, cx, Y0 + 0.8, cz, 0x7a8894), boxGeo(0.95, 0.04, 0.9, cx, Y0 + 1.25, cz, 0x7a8894));
            for (const [px, pz] of [[-0.45, -0.42], [0.45, -0.42], [-0.45, 0.42], [0.45, 0.42]]) metal.push(boxGeo(0.04, 1.3, 0.04, cx + px, Y0 + 0.65, cz + pz, 0x5a6874));
            for (let s = 0; s < 3; s++) for (let k = 0; k < 3; k++) {
                if (r() < 0.25) continue;
                const h = 0.18 + r() * 0.18;
                parts.push(boxGeo(0.26, h, 0.36, cx - 0.3 + k * 0.3, Y0 + 0.37 + s * 0.45 + h / 2, cz + (r() - 0.5) * 0.3, [0xd04030, 0xe0b020, 0x3080d0, 0x40a050, 0xe8e0d0][Math.floor(r() * 5)]));
            }
        } else if (z === 'h') {
            // 한빛 연구동 실험대: 흰 상판 + 시험관 + 노랑 경고 띠
            parts.push(boxGeo(0.98, 0.06, 0.7, cx, Y0 + 0.5, cz, 0xf0f4f4), boxGeo(0.94, 0.46, 0.64, cx, Y0 + 0.24, cz, 0x9aa4a8));
            metal.push(boxGeo(0.94, 0.04, 0.02, cx, Y0 + 0.1, cz + 0.33, 0xe0c020));
            for (let k = 0; k < 4; k++) glow.push(cylGeo(0.025, 0.025, 0.14, 6, cx - 0.3 + k * 0.2, Y0 + 0.6, cz + (r() - 0.5) * 0.3, [0x60ff80, 0x60c0ff, 0xffe060, 0xff70d0][k]));
        } else if (z === 'r') {
            // 방송국 지하: 송신 제어반(깜빡이는 계기판) · 송신기 랙 · DJ 부스 책상
            const site = DD.Act2 && DD.Act2.TOWER_SITE, con = site && site.console;
            if (con && con.x === x && con.y === y) {
                metal.push(boxGeo(0.9, 1.1, 0.5, cx, Y0 + 0.55, cz - 0.2, 0x3a3a50), boxGeo(0.9, 0.08, 0.6, cx, Y0 + 0.75, cz + 0.05, 0x55556a));
                for (let k = 0; k < 6; k++) glow.push(boxGeo(0.08, 0.05, 0.02, cx - 0.3 + (k % 3) * 0.3, Y0 + 0.85 + Math.floor(k / 3) * 0.16, cz + 0.06, [0xff4040, 0x40ff80, 0xffd040][k % 3]));
                for (let k = 0; k < 3; k++) metal.push(boxGeo(0.12, 0.08, 0.06, cx - 0.25 + k * 0.25, Y0 + 0.4, cz + 0.08, 0x202028));   // 부품 꽂는 자리
            } else if (y === 1) {
                metal.push(boxGeo(0.8, 1.35, 0.6, cx, Y0 + 0.68, cz - 0.12, 0x2a2a38));
                for (let k = 0; k < 5; k++) glow.push(boxGeo(0.5, 0.02, 0.01, cx, Y0 + 0.4 + k * 0.2, cz + 0.19, k % 2 ? 0xff60c0 : 0x60c0ff));
            } else {
                parts.push(boxGeo(1.0, 0.06, 0.6, cx, Y0 + 0.5, cz, 0x5a3a6a), boxGeo(0.9, 0.44, 0.5, cx, Y0 + 0.23, cz, 0x3a2a44));
                metal.push(cylGeo(0.03, 0.03, 0.3, 6, cx - 0.2, Y0 + 0.68, cz, 0x202020), sphGeo(0.07, cx - 0.2, Y0 + 0.86, cz, 0x404040));   // 마이크
                glow.push(boxGeo(0.3, 0.12, 0.01, cx + 0.2, Y0 + 0.6, cz - 0.25, 0xff3060));   // ON AIR
            }
        } else {
            // 통로 잔해: 무너진 천장 돌무더기 + 휜 배관(통로를 한 칸으로 좁힘)
            for (let k = 0; k < 5; k++) {
                const s = 0.18 + r() * 0.2, px = cx + (r() - 0.5) * 0.5, pz = cz + (r() - 0.5) * 0.5;
                parts.push(boxGeo(s * 2, s * 1.4, s * 2, px, Y0 + s * 0.7 + (k > 2 ? s : 0), pz, [0x6a5a4a, 0x7a6a58, 0x5a4c40][k % 3]));
            }
            metal.push(cylGeo(0.05, 0.05, 1.1, 6, cx, Y0 + 0.9, cz, 0x6a6058, 0.6, 0.3));
            parts.push(boxGeo(0.06, 1.3, 0.06, cx + 0.35, Y0 + 0.65, cz - 0.3, 0x5a4a30));   // 버팀목
        }
    }
    sign(text, bg, fg, x, y, z, rotY) {
        const tex = signTex(text, bg, fg);
        const mat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.7, emissive: 0xffffff, emissiveMap: tex, emissiveIntensity: 0.25 });
        const m = new THREE.Mesh(new THREE.PlaneGeometry(1.1, 0.28), mat);
        m.position.set(x, y, z); m.rotation.y = rotY;
        this.group.add(m);
        this.owned.push(m.geometry, tex, mat);
    }
    // 상자·쪽지(아직 안 주운 것, 열린 구역만)
    syncPickups() {
        const A = DD.Act2, a = A && A.state ? A.state() : null;
        const key = a ? A.ver() : 'none';
        if (key === this.dynKey) return;
        this.dynKey = key;
        for (const c of this.dyn.children.slice()) { if (c.geometry) c.geometry.dispose(); this.dyn.remove(c); }
        this.beacons = [];
        if (!a) return;
        const crate = [], paper = [];
        const open = (area) => A.areaOpen ? A.areaOpen(area) : (area === 'L' || (a.tun && a.tun[A.AREAS[area].tun]));
        for (const id in A.CRATES) {
            const c = A.CRATES[id];
            if (a.got[id] || !open(c.area) || (c.fl != null && c.fl !== -1)) continue;
            const x = c.x + 0.5, y = c.y + 0.5;
            if (c.part) {
                // 송신기 부품: 작은 장치 + 안테나 + 빨간 불
                crate.push(boxGeo(0.34, 0.22, 0.26, x, Y0 + 0.11, y, 0x4a4a5a), cylGeo(0.012, 0.012, 0.4, 4, x + 0.1, Y0 + 0.42, y, 0xc0c0c8), sphGeo(0.04, x + 0.1, Y0 + 0.63, y, 0xff3030, 6, 4));
                this.beacons.push({ x, y, col: 0xff80ff });
                continue;
            }
            crate.push(boxGeo(0.5, 0.36, 0.4, x, Y0 + 0.18, y, 0x9a6a3a), boxGeo(0.52, 0.06, 0.42, x, Y0 + 0.3, y, 0xe0b020), boxGeo(0.06, 0.37, 0.42, x, Y0 + 0.185, y, 0x6a4420));
            this.beacons.push({ x, y, col: 0xffe060 });
        }
        for (const id in A.NOTES) {
            const n = A.NOTES[id];
            if (!n.at || a.got[id]) continue;
            if (n.lab && a.lab < n.lab) continue;
            if (n.area && !open(n.area)) continue;
            const x = n.at[0] + 0.5, y = n.at[1] + 0.5;
            paper.push(boxGeo(0.26, 0.012, 0.34, x, Y0 + 0.02, y, 0xf4ecd8), boxGeo(0.18, 0.014, 0.02, x, Y0 + 0.025, y - 0.08, 0x5a6a8a), boxGeo(0.14, 0.014, 0.02, x, Y0 + 0.025, y, 0x5a6a8a));
            this.beacons.push({ x, y, col: 0x90d8ff });
        }
        const mt = mats();
        if (crate.length || paper.length) {
            const g = mergeGeometries(crate.concat(paper)); for (const q of crate.concat(paper)) q.dispose();
            const m = new THREE.Mesh(g, mt.vcol); m.castShadow = true; this.dyn.add(m);
        }
        // 위로 솟은 빛기둥(멀리서도 보이게)
        for (const b of this.beacons) {
            const bm = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.18, FH - 0.1, 10, 1, true), mt.beacon);
            bm.position.set(b.x, Y0 + FH / 2, b.y); bm.renderOrder = 3;
            this.dyn.add(bm); b.mesh = bm;
        }
    }
    update(dt, viewer) {
        this.t += dt;
        let vis = false;
        if (viewer) {
            if (viewer.fl < 0 || viewer.z < -0.05) vis = true;
            else if (this.stair && viewer.z < 0.6 && Math.hypot(viewer.x - this.stair.x, viewer.y - this.stair.y) < 4.5) vis = true;
        }
        this.group.visible = vis;
        if (!vis) return;
        this.syncPickups();
        mats().beacon.opacity = 0.28 + 0.18 * Math.sin(this.t * 3);
    }
    dispose() {
        for (const o of this.owned) o.dispose();
        this.owned = [];
        for (const c of this.dyn.children.slice()) { if (c.geometry) c.geometry.dispose(); }
    }
}

// 땅속 조명: 해·하늘빛을 끄고 차가운 형광등 + 가까운 천장등(점광원 풀 3번) + 짙은 안개
const UC = { hs: new THREE.Color(0x8a9aa8), hg: new THREE.Color(0x3a342c), fog: new THREE.Color(0x14181c), amb: new THREE.Color(0xdce8f0) };
export function underground(C, L) {
    const v = C.viewer, n = C.nightT;
    L.sun.intensity = 0;
    L.hemi.color.copy(UC.hs); L.hemi.groundColor.copy(UC.hg);
    // 불 꺼진 통로(DARK): 주변광을 확 낮추고 손전등을 세게 — 손전등 빛만 길을 비춤
    const X = DD.Act2, dark = !!(X && X.isDark && X.isDark(Math.floor(v.x), Math.floor(v.y)));
    C._a2dark = (C._a2dark || 0) + ((dark ? 1 : 0) - (C._a2dark || 0)) * 0.08;
    const dk = C._a2dark;
    L.hemi.intensity = (0.55 - 0.2 * n) * (1 - 0.75 * dk);
    L.amb.color.copy(UC.amb);
    L.amb.intensity = (0.55 - 0.2 * n) * (1 - 0.8 * dk);
    C.scene.fog.color.copy(UC.fog);
    C.scene.fog.near = 7; C.scene.fog.far = 30 - 13 * (C._a2dark || 0);
    L.flash.intensity = 10 + 14 * n + 16 * dk;
    C.renderer.toneMappingExposure = 1.1;
    C.scene.environmentIntensity = 0.18;
    // 가까운 천장등
    const b = C.world && C.world.basement;
    const p3 = C.pool[3];
    let best = null, bd = 1e9;
    if (b) for (const q of b.lamps) { const d = (q.x - v.x) * (q.x - v.x) + (q.y - v.y) * (q.y - v.y); if (d < bd) { bd = d; best = q; } }
    if (best && C.Q.lights >= 2) {
        p3.position.set(best.x, best.z, best.y);
        p3.color.setHex(best.zone === 'i' || best.zone === 'h' ? 0xdff0ff : 0xffd8a0);
        p3.distance = 7; p3.intensity = 5;
        return true;
    }
    return false;
}
export function restoreAmb(L) { L.amb.color.setHex(0xffd9a8); }

// ---------------------------------------------------------------- 하늘: 회수반 헬기 · 백신탄 Zzz · 수면가스 통 · 줄
// actors3d.js 가 만들고(new SkyFx(root)) 매 화면 update(dt, C) — 헬기(z.fly)는 뼈대 좀비 대신 여기서 그린다.
function heliGeo() {
    const p = [], m = [], g = [];
    p.push(sphGeo(0.55, 0, 0, 0.1, 0xf0c418, 14, 10));                      // 몸통(노랑)
    p.push(boxGeo(0.9, 0.5, 1.1, 0, -0.05, -0.15, 0xe8b810));
    g.push(sphGeo(0.36, 0, 0.08, 0.5, 0x203048, 12, 8));                    // 조종석 유리
    p.push(cylGeo(0.1, 0.16, 1.6, 8, 0, 0.12, -1.25, 0xe0b010, Math.PI / 2, 0));   // 꼬리
    p.push(boxGeo(0.06, 0.5, 0.36, 0, 0.38, -1.95, 0x2a2a2a), boxGeo(0.5, 0.05, 0.2, 0, 0.18, -1.9, 0x2a2a2a));
    p.push(boxGeo(0.06, 0.6, 0.06, 0, 0.6, 0, 0x2a2a2a));                   // 회전축
    m.push(boxGeo(0.06, 0.05, 1.5, -0.38, -0.62, 0.05, 0x303030), boxGeo(0.06, 0.05, 1.5, 0.38, -0.62, 0.05, 0x303030));   // 썰매
    m.push(boxGeo(0.05, 0.3, 0.05, -0.38, -0.47, 0.4, 0x303030), boxGeo(0.05, 0.3, 0.05, 0.38, -0.47, 0.4, 0x303030), boxGeo(0.05, 0.3, 0.05, -0.38, -0.47, -0.3, 0x303030), boxGeo(0.05, 0.3, 0.05, 0.38, -0.47, -0.3, 0x303030));
    p.push(boxGeo(0.92, 0.12, 0.3, 0, 0.0, -0.1, 0x1a1a1a));                // 검은 띠(회수반)
    const all = p.concat(m, g), geo = mergeGeometries(all); for (const q of all) q.dispose();
    return geo;
}
function zzzTex() {
    return T.canvasTex(128, 64, (c, w, h) => {
        c.clearRect(0, 0, w, h); c.font = 'bold 40px sans-serif'; c.textBaseline = 'middle';
        c.lineWidth = 6; c.strokeStyle = '#1a2a50'; c.fillStyle = '#bfe8ff';
        c.strokeText('Zzz', 14, h / 2); c.fillText('Zzz', 14, h / 2);
    }, true, false);
}
export class SkyFx {
    constructor(root) {
        this.root = new THREE.Group(); this.root.name = 'act2sky';
        root.add(this.root);
        this.helis = new Map(); this.fx = []; this.t = 0;
        this.mat = T.vcol(0.6, 0.2); this.mat.emissive = new THREE.Color(0, 0, 0);
        this.geo = null;
        this.beamMat = new THREE.MeshBasicMaterial({ color: 0xfff2b0, transparent: true, opacity: 0.12, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide });
        this.lineMat = new THREE.MeshBasicMaterial({ color: 0x222222 });
        this.canMat = new THREE.MeshStandardMaterial({ color: 0xe8c020, roughness: 0.5, emissive: 0x302000 });
        this.zMat = null;
        const B = DD.Bus;
        if (B) {
            B.on('act2:zzz', (p) => this.addZzz(p));
            B.on('act2:heliBomb', (p) => this.addCan(p));
            B.on('act2:rappel', (p) => this.addRope(p));
            B.on('zombie:killed', (p) => { if (p && p.type === 'z_heli') this.crash(p.id); });
        }
    }
    make() {
        if (!this.geo) this.geo = heliGeo();
        const o = new THREE.Group();
        const body = new THREE.Mesh(this.geo, this.mat); body.castShadow = true; o.add(body);
        const rot = new THREE.Group(); rot.position.y = 0.9;
        for (let i = 0; i < 2; i++) { const b = new THREE.Mesh(new THREE.BoxGeometry(3.0, 0.03, 0.14), this.lineMat); b.rotation.y = i * Math.PI / 2; rot.add(b); }
        o.add(rot);
        const tr = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.55, 0.08), this.lineMat); tr.position.set(0.08, 0.38, -1.95); o.add(tr);
        const beam = new THREE.Mesh(new THREE.ConeGeometry(1.4, 4.2, 16, 1, true), this.beamMat);
        beam.position.set(0, -2.2, 1.2); beam.rotation.x = -0.35; beam.renderOrder = 5; o.add(beam);
        o.scale.setScalar(0.85);
        this.root.add(o);
        return { o, rot, tr, beam, wobble: Math.random() * 10 };
    }
    crash(id) {
        const h = this.helis.get(id); if (!h) return;
        this.helis.delete(id);
        h.crash = 0; h.vy = 0;
        this.fx.push({ kind: 'wreck', h, t: 0 });
    }
    addZzz(p) {
        if (!p || this.fx.length > 30) return;
        if (!this.zMat) this.zMat = new THREE.SpriteMaterial({ map: zzzTex(), transparent: true, depthWrite: false });
        const sp = new THREE.Sprite(this.zMat.clone()); sp.scale.set(0.7, 0.35, 1);
        sp.position.set(p.x, ((p.fl | 0) * FH) + 0.8, p.y); this.root.add(sp);
        this.fx.push({ kind: 'zzz', o: sp, t: 0 });
    }
    addCan(p) {
        if (!p) return;
        const m = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 0.3, 8), this.canMat);
        this.root.add(m);
        this.fx.push({ kind: 'can', o: m, t: 0, p });
    }
    addRope(p) {
        if (!p) return;
        const hgt = Math.max(0.5, (p.z0 || 2) * FH);
        const m = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, hgt, 4), this.lineMat);
        m.position.set(p.x, hgt / 2, p.y); this.root.add(m);
        this.fx.push({ kind: 'rope', o: m, t: 0 });
    }
    update(dt, C) {
        this.t += dt;
        const zs = S.zombies || [], seen = new Set();
        const under = C.viewer && C.viewer.fl < 0;
        for (const z of zs) {
            if (!z.fly || z.state === 'dying') continue;
            seen.add(z.id);
            let h = this.helis.get(z.id);
            if (!h) { h = this.make(); this.helis.set(z.id, h); }
            const y = ((z.fl | 0) + (z.climbZ || 0)) * FH + 0.55 + Math.sin(this.t * 1.7 + h.wobble) * 0.06;
            h.o.position.set(z.x, y, z.y);
            h.o.rotation.set(0.12, Math.PI / 2 - (z.dir || 0), Math.sin(this.t * 0.9 + h.wobble) * 0.06);
            h.rot.rotation.y += dt * 38; h.tr.rotation.x += dt * 45;
            h.o.visible = !under;
            const f = z.hitFlash > 0 ? Math.min(1, z.hitFlash / 0.12) * 0.6 : 0;
            this.mat.emissive.setRGB(f, f, f);
            this.beamMat.opacity = 0.09 + 0.04 * Math.sin(this.t * 2.3);
            if (!under && z.hp < z.maxHp && C.project && C.hud && C.hud.bars) {
                const p = C.project(z.x, z.y, y / FH + 0.5);
                if (p) C.hud.bars.push({ x: p.x, y: p.y - 4, w: Math.max(30, Math.min(80, 220 / Math.max(1.5, p.depth))), f: Math.max(0, Math.min(1, z.hp / z.maxHp)), boss: true });
            }
        }
        for (const [id, h] of this.helis) if (!seen.has(id)) { this.root.remove(h.o); this.helis.delete(id); }
        for (let i = this.fx.length - 1; i >= 0; i--) {
            const e = this.fx[i]; e.t += dt;
            let done = false;
            if (e.kind === 'zzz') { e.o.position.y += dt * 0.6; e.o.material.opacity = Math.max(0, 1 - e.t / 1.6); done = e.t > 1.6; }
            else if (e.kind === 'rope') done = e.t > 1.8;
            else if (e.kind === 'can') {
                const p = e.p, u = Math.min(1, e.t / (p.t || 0.7));
                e.o.position.set(p.x0 + (p.x - p.x0) * u, ((p.z0 || 2) * FH + 0.3) * (1 - u * u) + 0.15, p.y0 + (p.y - p.y0) * u);
                e.o.rotation.x += dt * 8; done = u >= 1;
            } else if (e.kind === 'wreck') {
                const o = e.h.o; e.h.vy += dt * 9;
                o.position.y = Math.max(0.3, o.position.y - e.h.vy * dt); o.rotation.y += dt * 7; e.h.rot.rotation.y += dt * 10;
                if (o.position.y <= 0.31 && !e.boomed) { e.boomed = true; if (DD.Bus) DD.Bus.emit('missile:explode', { id: -1, type: 'gas', owner: 'heli', x: o.position.x, y: o.position.z, z: 0.3, fl: 0, r: 2.2, hit: [] }); }
                done = e.t > 3.2;
                if (done) this.root.remove(o);
            }
            if (done) {
                if (e.kind !== 'wreck') { this.root.remove(e.o); if (e.o.geometry) e.o.geometry.dispose(); if (e.kind === 'zzz') e.o.material.dispose(); }
                this.fx.splice(i, 1);
            }
        }
    }
}

// 자유 배치 유령 상자(js/place.js 세션, 어느 층이든: 지하 -1 · 실내 0~2 · 옥상) — 초록 = 됨, 빨강 = 안 됨
let ghost = null, ghostT = 0;
// 한 칸 테두리 상자(모서리 선 + 옅은 채움, 바닥 위 낮게): 가까워도 화면 아래를 덮지 않고, 카펫 위에서도 선이 보임
export function placeGhost(world, dt) {
    const P = DD.Place && DD.Place.cur ? DD.Place.cur() : null;
    const on = !!(P && P.x >= 0 && (S.floor | 0) === P.fl);
    if (!on && !ghost) return;
    if (!ghost || ghost.parent !== world.root) {
        if (ghost) ghost.traverse(o => { if (o.geometry) o.geometry.dispose(); if (o.material) o.material.dispose(); });
        const H = 0.42, box = new THREE.BoxGeometry(0.92, H, 0.92);
        box.translate(0, H / 2, 0);
        ghost = new THREE.Group(); ghost.name = 'placeGhost';
        const fill = new THREE.Mesh(box, new THREE.MeshBasicMaterial({ color: 0x40ff60, transparent: true, opacity: 0.14, depthWrite: false, fog: false }));
        const edge = new THREE.LineSegments(new THREE.EdgesGeometry(box), new THREE.LineBasicMaterial({ color: 0x40ff60, fog: false }));
        // 바닥에 닿는 네모(두 겹 선: 굵어 보이게)
        const pad = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(0.84, 0.002, 0.84)), new THREE.LineBasicMaterial({ color: 0xffffff, fog: false }));
        pad.position.y = 0.015;
        fill.renderOrder = 4; edge.renderOrder = 5; pad.renderOrder = 5;
        ghost.add(fill, edge, pad);
        ghost.fill = fill; ghost.edge = edge;
        world.root.add(ghost);
    }
    ghost.visible = on;
    if (!on) return;
    ghostT += dt || 0;
    ghost.position.set(P.x + 0.5, P.fl * FH + (P.fl === 3 && DD.Fort && DD.Fort.tier() >= 3 ? 0.1 : 0.01), P.y + 0.5);
    const col = P.ok ? 0x40ff60 : 0xff4040;
    ghost.fill.material.color.setHex(col); ghost.edge.material.color.setHex(col);
    ghost.fill.material.opacity = 0.1 + 0.08 * (0.5 + 0.5 * Math.sin(ghostT * 6));
}
