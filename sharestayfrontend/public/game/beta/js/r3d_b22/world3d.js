// 좀비 하우스 3D — 정적 세계: 땅·길·울타리·나무·집(벽·문·창·층 바닥·천장·계단 경사로·발코니·지붕)·주변 풍경
// 맵 자료(DD.Map: 1층 격자, 2·3층 격자, 구간 segments, 얇은 벽 thinBoxes, 경사로 stairGeoms)에서 만든다.
// 재료별로 기하를 합쳐 그리기 호출을 줄인다(정적 부분 ≈ 25개). 1층 벽은 구간마다 따로(부서짐·바리케이드·금 상태가 바뀌면 그 구간만 다시 만듦).
import * as THREE from '../vendor/three/three.module.min.js';
import { mergeGeometries } from '../vendor/three/BufferGeometryUtils.js';
import { FH, THIN, RAIL, GB, GBSet, rng, boxGeo, cylGeo, sphGeo, paint } from './geo3d.js';
import * as T from './tex3d.js';
import { Basement, placeGhost } from './act2_3d.js';
import { Fort, fortTier } from './fort3d.js';

const DD = window.DD;
const S = DD.State;

const DOOR_W = 0.56, DOOR_H = 0.72, WIN_W = 0.56, WIN_Y0 = 0.3, WIN_Y1 = 0.72;

export class World {
    constructor(C) {
        this.C = C;
        this.root = new THREE.Group();
        this.root.name = 'world';
        C.scene.add(this.root);
        this.key = '';
        this.loadN = 0;
        this.segs = {};          // id → {group, key}
        this.doors = [];         // {pivot, x, y, open, axis}
        this.lamps = [];         // 정적 등불 자리 {x, y, z(세계), kind}
        this.ceilLamps = [[], [], []];
        this.glassLit = null;
        this.lampMat = null;
        this.mats = {};
        DD.Bus.on('map:loaded', () => { this.loadN++; });
        this.initMats();
        this.fort = new Fort(this);   // 요새화 단계(js/r3d/fort3d.js)
    }

    initMats() {
        const M = this.mats;
        M.grass = T.photo('grass', { color: 0x9fb37a, rough: 1, ns: 0.8 });
        M.asphalt = T.photo('asphalt', { color: 0x8a8a8a, rough: 0.95 });
        M.dirt = T.photo('dirt', { color: 0xa08a70, rough: 1 });
        M.fence = T.photo('planks', { color: 0xb8a088, rough: 0.9 });
        M.bark = T.photo('bark', { rough: 1 });
        M.leaf = new THREE.MeshStandardMaterial({ color: 0x3f6a2c, roughness: 0.95, flatShading: true });
        M.up = T.photo('plaster', { color: 0xf1e9dc, rough: 0.95, ns: 1.5 });
        M.trim = T.plain(0xefece4, 0.55);
        M.trimDark = T.plain(0x3b2a1e, 0.6);
        M.concrete = T.photo('concrete', { color: 0xb9b4aa, rough: 0.95 });
        M.roof = T.photo('roof', { color: 0x9a6b55, rough: 0.85, ns: 1.2 });
        M.ceil = T.plain(0xf4efe6, 0.95);
        M.floor0 = T.photo('laminate', { color: 0xd8b48a, rough: 0.6 });
        M.tile = T.photo('tiles', { rough: 0.35 });
        M.floor1 = T.photo('laminate', { color: 0xf4e4c8, rough: 0.6 });
        M.floor2 = T.photo('parquet', { color: 0xa87a58, rough: 0.5 });
        M.tread = T.photo('planks', { color: 0xc89870, rough: 0.6 });
        // 문짝: 어두운 판재 사진에 진한 갈색까지 곱해 낮엔 거의 새까맸다 → 밝은 따뜻한 색만 살짝
        M.door = T.photo('darkwood', { color: 0xffe6cc, rough: 0.55 });
        M.barricade = T.photo('planks', { color: 0xc9a27a, rough: 0.9 });
        M.vcol = T.vcol(0.75, 0);
        M.metalV = T.vcol(0.45, 0.6);
        M.glass = new THREE.MeshStandardMaterial({ color: 0x8fa9bd, roughness: 0.06, metalness: 0.2, transparent: true, opacity: 0.35, depthWrite: false,
            emissive: 0xffb15a, emissiveIntensity: 0 });
        M.glassUp = new THREE.MeshStandardMaterial({ color: 0x8fa9bd, roughness: 0.06, metalness: 0.2, transparent: true, opacity: 0.4, depthWrite: false,
            emissive: 0xffb15a, emissiveIntensity: 0 });
        M.lamp = new THREE.MeshStandardMaterial({ color: 0xfff4dc, emissive: 0xffd9a0, emissiveIntensity: 0.2, roughness: 0.4 });
        // 실내 벽지: gfx.js 층별 테마 그림(민무늬)을 칸 하나 × 층 높이로 반복
        M.int = [0, 1, 2].map(i => {
            const t = T.canvasTex(128, 192, (g, w, h) => DD.Gfx.inWall(i, 'plain')(g, w, h), true, true);
            t.repeat.set(1.5, 1);
            return new THREE.MeshStandardMaterial({ map: t, roughness: 0.92 });
        });
        M.ceilF = ['beams', 'plaster', 'coffer'].map(n => new THREE.MeshStandardMaterial({ map: T.canvasTex(128, 128, DD.Gfx.ceil(n, false), true, true), roughness: 0.95 }));
        M.beam = T.photo('planks', { color: 0x8a6040, rough: 0.8 });
        M.crack = [null, 1, 2].map(l => l ? new THREE.MeshStandardMaterial({ map: T.crackTex(l), transparent: true, depthWrite: false, roughness: 1,
            polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }) : null);
        M.spawn = new THREE.MeshBasicMaterial({ map: T.splatTex('scorch'), transparent: true, depthWrite: false, color: 0x2a1c10, opacity: 0.85,
            polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 });
        this.glassLit = [M.glass, M.glassUp];
        this.lampMat = M.lamp;
    }

    extMat() {
        const r = S.reinforce || 'r_wood';
        const M = this.mats;
        if (r === 'r_brick') return M.brick || (M.brick = T.photo('brick', { rough: 0.9 }));
        if (r === 'r_steel') return M.steel || (M.steel = T.photo('steel', { color: 0xb8b8b8, rough: 0.45, metal: 0.65 }));
        if (r === 'r_titanium') return M.titan || (M.titan = T.photo('titan', { color: 0xdfe6ee, rough: 0.35, metal: 0.75 }));
        return M.wood || (M.wood = T.photo('planks', { color: 0xe2c9a6, rough: 0.85 }));
    }

    insideRect(x, y) { return this.fp && x > this.rx0 && x < this.rx1 && y > this.rz0 && y < this.rz1; }

    ready() {
        const m = DD.Map;
        return !!(m && m.cell && m.footprint && m.footprint()[2] >= m.footprint()[0]);
    }

    // 다시 만들어야 하나(단계·불러오기)
    ensure() {
        if (!this.ready()) return false;
        const key = (DD.Map.getStageIndex ? DD.Map.getStageIndex() : 0) + ':' + this.loadN + ':' + fortTier() + (S.reinforce || '');
        if (key !== this.key) { this.key = key; this.build(); }
        this.syncSegments();
        return true;
    }

    clear() {
        const kill = (o) => { o.traverse(c => { if (c.geometry) c.geometry.dispose(); if (c.isInstancedMesh) c.dispose(); }); };
        for (const c of this.root.children.slice()) { kill(c); this.root.remove(c); }
        this.segs = {};
        this.doors = [];
        this.lamps = [];
        this.ceilLamps = [[], [], []];
        if (this.basement) { this.basement.dispose(); this.basement = null; }
        // 이 판에서 만든 텍스처·재료(아틀라스·러그) 해제
        for (const m of (this.owned || [])) { if (m.map) m.map.dispose(); m.dispose(); }
        this.owned = [];
    }

    add(objs) { for (const o of objs) this.root.add(o); }

    build() {
        this.clear();
        const M = DD.Map;
        this.fp = M.footprint().slice();
        const fp = this.fp;
        this.cx = (fp[0] + fp[2] + 1) / 2; this.cz = (fp[1] + fp[3] + 1) / 2;
        // 얇은 벽 사각형(벽 가운데 선)
        this.rx0 = fp[0] + 0.5; this.rz0 = fp[1] + 0.5; this.rx1 = fp[2] + 0.5; this.rz1 = fp[3] + 0.5;
        try {
            this.design = DD.Gfx.design(fp, 32, (x, y, fl) => M.cell(x, y, fl), M.getStairs ? M.getStairs() : [], M.getHeart ? M.getHeart() : null,
                M.getHeartFloor ? M.getHeartFloor() : 0, M.getMounts ? M.getMounts() : []);
        } catch (e) { this.design = { walls: [{}, {}, {}], props: [], floor: [{}, {}, {}], ceil: [{}, {}, {}] }; }
        this.fort.begin();
        this.buildAtlas();
        this.buildGround();
        this.buildFences();
        this.buildInterior();
        this.buildHouseStatic();
        this.buildStairs();
        this.buildRoof();
        this.buildScenery();
        this.fort.build();
        // 2부 지하층(js/r3d/act2_3d.js)
        if (M.hasBasement && M.hasBasement()) { this.basement = new Basement(this); this.basement.build(); }
        this.syncSegments(true);
    }

    // ---------------------------------------------------------------- 땅
    buildGround() {
        const M = DD.Map, mats = this.mats, set = new GBSet();
        const g = set.get('grass');
        const R = (DD.World && DD.World.ready) ? 16 : 70;
        // 2부 지하 계단 구멍(1층 V·L 칸): 잔디에 네모 구멍
        let hb = null;
        if (M.hasBasement && M.hasBasement()) for (let y = 0; y < 32; y++) for (let x = 0; x < 32; x++) {
            const c = M.cell(x, y, 0);
            if (c !== 'V' && c !== 'L') continue;
            hb = hb ? [Math.min(hb[0], x), Math.min(hb[1], y), Math.max(hb[2], x + 1), Math.max(hb[3], y + 1)] : [x, y, x + 1, y + 1];
        }
        const gq = (x0, z0, x1, z1) => { if (x1 > x0 && z1 > z0) g.quad([x0, 0, z1], [x1, 0, z1], [x1, 0, z0], [x0, 0, z0], 5); };
        if (!hb) gq(16 - R, 16 - R, 16 + R, 16 + R);
        else {
            gq(16 - R, 16 - R, 16 + R, hb[1]); gq(16 - R, hb[3], 16 + R, 16 + R);
            gq(16 - R, hb[1], hb[0], hb[3]); gq(hb[2], hb[1], 16 + R, hb[3]);
        }
        const road = set.get('asphalt'), dirt = set.get('dirt'), sp = set.get('spawn');
        const isRoad = (x, y) => { const c = M.cell(x, y); return c === ',' || c === 'S'; };
        for (let y = 0; y < 32; y++) for (let x = 0; x < 32; x++) {
            const c = M.cell(x, y);
            if (c === ',' || c === 'S') {
                road.quad([x, 0.006, y + 1], [x + 1, 0.006, y + 1], [x + 1, 0.006, y], [x, 0.006, y], 3);
                // 길 바깥으로 한 칸 더(지도 가장자리)
                if (x === 0) road.quad([-1.2, 0.006, y + 1], [0, 0.006, y + 1], [0, 0.006, y], [-1.2, 0.006, y], 3);
                if (x === 31) road.quad([32, 0.006, y + 1], [33.2, 0.006, y + 1], [33.2, 0.006, y], [32, 0.006, y], 3);
                if (y === 0) road.quad([x, 0.006, 0], [x + 1, 0.006, 0], [x + 1, 0.006, -1.2], [x, 0.006, -1.2], 3);
                if (y === 31) road.quad([x, 0.006, 33.2], [x + 1, 0.006, 33.2], [x + 1, 0.006, 32], [x, 0.006, 32], 3);
            }
            if (c === 'S') {
                const r = 0.75;
                sp.quad([x + 0.5 - r, 0.012, y + 0.5 + r], [x + 0.5 + r, 0.012, y + 0.5 + r], [x + 0.5 + r, 0.012, y + 0.5 - r], [x + 0.5 - r, 0.012, y + 0.5 - r], 1,
                    [[0, 0], [1, 0], [1, 1], [0, 1]]);
            }
            // 집 둘레 흙길(현관 앞)
            if (c === '.' && !isRoad(x, y)) {
                let nearDoor = false;
                for (const [dx, dy] of [[0, 1], [0, -1], [1, 0], [-1, 0]]) if (M.cell(x + dx, y + dy) === 'D') nearDoor = true;
                if (nearDoor) dirt.quad([x + 0.1, 0.004, y + 0.9], [x + 0.9, 0.004, y + 0.9], [x + 0.9, 0.004, y + 0.1], [x + 0.1, 0.004, y + 0.1], 2);
            }
        }
        const meshes = set.meshes(k => k === 'grass' ? mats.grass : k === 'asphalt' ? mats.asphalt : k === 'dirt' ? mats.dirt : k === 'spawn' ? mats.spawn : null, { shadows: true, cast: false });
        for (const m of meshes) { if (m.name === 'spawn') { m.castShadow = false; m.receiveShadow = false; m.renderOrder = 1; } }
        this.add(meshes);
    }

    // ---------------------------------------------------------------- 울타리·나무
    buildFences() {
        const M = DD.Map, set = new GBSet(), H = 0.55 * FH, mats = this.mats;
        const isF = (x, y) => M.cell(x, y) === 'F';
        const f = set.get('fence'), post = set.get('post');
        const trees = [];
        for (let y = 0; y < 32; y++) for (let x = 0; x < 32; x++) {
            const c = M.cell(x, y);
            if (c === 'T') trees.push([x + 0.5, y + 0.5]);
            if (!isF(x, y) || this.fort.fenceStyled()) continue;   // 1단계부터 울타리는 fort3d 가 만든다
            const cx = x + 0.5, cz = y + 0.5;
            post.box(cx - 0.06, 0, cz - 0.06, cx + 0.06, H + 0.06, cz + 0.06, 1);
            // 판자 벽: 이웃 울타리 칸 쪽으로(가로·세로)
            if (isF(x + 1, y)) this.fencePanel(f, cx, cz, cx + 1, cz, H);
            if (isF(x, y + 1)) this.fencePanel(f, cx, cz, cx, cz + 1, H);
            // 끝 칸(이웃 없음): 반 칸짜리 판
            const nb = isF(x + 1, y) + isF(x - 1, y) + isF(x, y + 1) + isF(x, y - 1);
            if (nb === 0) this.fencePanel(f, cx - 0.45, cz, cx + 0.45, cz, H);
        }
        this.add(set.meshes(k => k === 'fence' ? mats.fence : mats.trimDark, { shadows: true }));
        if (trees.length) this.add(this.makeTrees(trees, 1, 99));
    }
    fencePanel(g, x0, z0, x1, z1, H) {
        const t = 0.04;
        if (z0 === z1) g.box(Math.min(x0, x1), 0.05, z0 - t, Math.max(x0, x1), H, z0 + t, 1.2);
        else g.box(x0 - t, 0.05, Math.min(z0, z1), x0 + t, H, Math.max(z0, z1), 1.2);
    }

    // 나무: 줄기·잎 덩어리를 합친 기하 두 개(나무 수와 상관없이 그리기 호출 2)
    makeTrees(list, scale, seed) {
        const r = rng(seed);
        const trunks = [], leaves = [];
        for (const p of list) {
            const s = (scale || 1) * (0.8 + r() * 0.5);
            const h = 1.6 * s;
            const tg = new THREE.CylinderGeometry(0.06 * s, 0.11 * s, h, 7);
            tg.translate(p[0], h / 2, p[1]);
            trunks.push(tg);
            const n = 3 + (r() * 3 | 0);
            for (let i = 0; i < n; i++) {
                const lg = new THREE.IcosahedronGeometry((0.55 + r() * 0.35) * s, 1);
                const pos = lg.attributes.position;
                for (let k = 0; k < pos.count; k++) {
                    const j = 1 + (r() - 0.5) * 0.25;
                    pos.setXYZ(k, pos.getX(k) * j, pos.getY(k) * j * 0.85, pos.getZ(k) * j);
                }
                lg.computeVertexNormals();
                lg.translate(p[0] + (r() - 0.5) * 0.7 * s, h * (0.85 + r() * 0.35), p[1] + (r() - 0.5) * 0.7 * s);
                const col = new THREE.Color().setHSL(0.24 + r() * 0.07, 0.45, 0.2 + r() * 0.1);
                leaves.push(paintKeepUV(lg, col));
            }
        }
        const out = [];
        if (trunks.length) {
            const m = new THREE.Mesh(mergeGeometries(trunks.map(g => g.index ? g.toNonIndexed() : g)), this.mats.bark);
            m.castShadow = true; m.receiveShadow = true; out.push(m);
        }
        if (leaves.length) {
            const lm = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, flatShading: true });
            const m = new THREE.Mesh(mergeGeometries(leaves), lm);
            m.castShadow = true; m.receiveShadow = true; out.push(m);
        }
        for (const m of out) { m.matrixAutoUpdate = false; m.updateMatrix(); }
        return out;
    }

    // ---------------------------------------------------------------- 집
    // 판(얇은 벽 상자)의 면 → 재료 키: 바깥쪽 면 = ext, 안쪽 = int, 나머지 = trim
    wallBox(set, x0, y0, z0, x1, y1, z1, ext, int, trim) {
        const horiz = (x1 - x0) >= (z1 - z0);
        const mx = (x0 + x1) / 2, mz = (z0 + z1) / 2;
        const outPZ = mz > this.cz, outPX = mx > this.cx;
        set.get(ext);
        set.box(x0, y0, z0, x1, y1, z1, 0, null);
    }

    // 직선 판 하나(문·창 구멍 포함)를 넣는다. kind: 'wall'|'door'|'win'|'gap'|'header'
    plate(set, box, yb, kind, keys, lvl) {
        const [bx0, bz0, bx1, bz1] = box;
        const horiz = (bx1 - bx0) >= (bz1 - bz0);
        const y0 = yb, y1 = yb + FH;
        const mx = (bx0 + bx1) / 2, mz = (bz0 + bz1) / 2;
        const outSign = horiz ? (mz > this.cz ? 1 : -1) : (mx > this.cx ? 1 : -1);
        const pick = (f) => {
            if (horiz) { if (f === 'pz') return set.get(outSign > 0 ? keys.ext : keys.int); if (f === 'nz') return set.get(outSign < 0 ? keys.ext : keys.int); }
            else { if (f === 'px') return set.get(outSign > 0 ? keys.ext : keys.int); if (f === 'nx') return set.get(outSign < 0 ? keys.ext : keys.int); }
            if (f === 'ny') return null;
            return set.get(keys.trim);
        };
        const put = (a0, a1, h0, h1) => {
            if (a1 - a0 < 1e-4 || h1 - h0 < 1e-4) return;
            if (horiz) set.box(a0, h0, bz0, a1, h1, bz1, keys.ts || 1.5, pick);
            else set.box(bx0, h0, a0, bx1, h1, a1, keys.ts || 1.5, pick);
        };
        const A0 = horiz ? bx0 : bz0, A1 = horiz ? bx1 : bz1;
        const c = (A0 + A1) / 2;
        // 모서리 칸 판(반 칸)은 구멍 없이
        if (kind === 'wall' || (A1 - A0) < 0.9) { put(A0, A1, y0, y1); return null; }
        if (kind === 'gap') { put(A0, A1, y0 + 0.84 * FH, y1); return null; }
        const w = kind === 'door' ? DOOR_W : WIN_W;
        const oy0 = kind === 'door' ? y0 : y0 + WIN_Y0 * FH, oy1 = y0 + (kind === 'door' ? DOOR_H : WIN_Y1) * FH;
        put(A0, c - w / 2, y0, y1);
        put(c + w / 2, A1, y0, y1);
        put(c - w / 2, c + w / 2, y0, oy0);
        put(c - w / 2, c + w / 2, oy1, y1);
        // 문틀·창틀(안팎 양쪽 테두리) + 창턱
        const fr = set.get(keys.frame || 'trim');
        const t0 = horiz ? bz0 : bx0, t1 = horiz ? bz1 : bx1, ft = 0.035, fo = 0.025;
        const frameBox = (a0, a1, h0, h1, d0, d1) => { if (horiz) fr.box(a0, h0, d0, a1, h1, d1, 1); else fr.box(d0, h0, a0, d1, h1, a1, 1); };
        for (const side of [-1, 1]) {
            const d0 = side < 0 ? t0 - fo : t1, d1 = side < 0 ? t0 : t1 + fo;
            frameBox(c - w / 2 - ft, c - w / 2, oy0, oy1 + ft, d0, d1);
            frameBox(c + w / 2, c + w / 2 + ft, oy0, oy1 + ft, d0, d1);
            frameBox(c - w / 2 - ft, c + w / 2 + ft, oy1, oy1 + ft, d0, d1);
        }
        if (kind === 'win') {
            frameBox(c - w / 2 - 0.05, c + w / 2 + 0.05, oy0 - 0.03, oy0, t0 - 0.07, t1 + 0.07);   // 창턱
            // 유리 + 창살(십자)
            const gl = set.get(keys.glass || 'glass');
            const mid = (t0 + t1) / 2;
            if (horiz) {
                gl.quad([c - w / 2, oy0, mid], [c + w / 2, oy0, mid], [c + w / 2, oy1, mid], [c - w / 2, oy1, mid], 1);
                gl.quad([c + w / 2, oy0, mid], [c - w / 2, oy0, mid], [c - w / 2, oy1, mid], [c + w / 2, oy1, mid], 1);
            } else {
                gl.quad([mid, oy0, c + w / 2], [mid, oy0, c - w / 2], [mid, oy1, c - w / 2], [mid, oy1, c + w / 2], 1);
                gl.quad([mid, oy0, c - w / 2], [mid, oy0, c + w / 2], [mid, oy1, c + w / 2], [mid, oy1, c - w / 2], 1);
            }
            const mt = 0.012;
            if (!keys.noMull) {
                frameBox(c - mt, c + mt, oy0, oy1, mid - 0.02, mid + 0.02);
                frameBox(c - w / 2, c + w / 2, (oy0 + oy1) / 2 - mt, (oy0 + oy1) / 2 + mt, mid - 0.02, mid + 0.02);
            }
        }
        return { horiz, c, w, oy0, oy1, t0, t1, outSign };
    }

    // 2·3층 벽·창, 층 바닥·천장, 발코니, 토대(정적)
    buildHouseStatic() {
        const M = DD.Map, fp = this.fp, set = new GBSet(), mats = this.mats;
        const isEdge = (x, y) => x === fp[0] || x === fp[2] || y === fp[1] || y === fp[3];
        // 위층 벽
        for (let fl = 1; fl <= 2; fl++) {
            const yb = fl * FH;
            for (let y = fp[1]; y <= fp[3]; y++) for (let x = fp[0]; x <= fp[2]; x++) {
                if (!isEdge(x, y)) continue;
                const boxes = M.thinBoxes(x, y) || [];
                const ch = M.cell(x, y, fl);
                const kind = boxes.length > 1 ? 'wall' : (ch === 'O' ? 'win' : ch === 'G' ? 'door' : 'wall');
                const atl = kind === 'wall' && boxes.length === 1;
                for (const b of boxes) {
                    const info = this.plate(set, b, yb, kind, this.fort.winKeys({ ext: 'up', int: atl ? 'skip' : 'int' + fl, trim: 'trim', glass: 'glassUp' }));
                    this.fort.upperOpening(info, kind, fl);
                }
                if (atl) this.atlasFace(set, fl, x, y);
            }
        }
        // 층 바닥(위층 바닥 = 아래층 천장), 계단 구멍(V·L) 빼고
        const rx0 = this.rx0, rz0 = this.rz0, rx1 = this.rx1, rz1 = this.rz1;
        const kx0 = fp[2] - 2;  // 1층 동쪽 두 줄은 부엌 타일(gfx.js design 과 같게)
        for (let fl = 0; fl <= 3; fl++) {
            const ytop = fl * FH + (fl === 0 ? 0.012 : 0), ybot = fl * FH - 0.1;
            for (let y = fp[1]; y <= fp[3]; y++) for (let x = fp[0]; x <= fp[2]; x++) {
                const qx0 = Math.max(x, rx0), qx1 = Math.min(x + 1, rx1), qz0 = Math.max(y, rz0), qz1 = Math.min(y + 1, rz1);
                if (qx1 <= qx0 || qz1 <= qz0) continue;
                const hole = fl <= 2 ? (M.cell(x, y, fl) === 'V' || M.cell(x, y, fl) === 'L') : M.cell(x, y, 3) === 'U';   // fl 0: 2부 지하 계단 구멍 · fl 3: 옥상 뚜껑
                if (fl <= 2 && !hole) {
                    const key = fl === 0 ? (x >= kx0 ? 'tile' : 'floor0') : 'floor' + fl;
                    set.get(key).quad([qx0, ytop, qz1], [qx1, ytop, qz1], [qx1, ytop, qz0], [qx0, ytop, qz0], key === 'floor2' ? 1 : 1.5);
                }
                if (fl >= 1 && !hole) {
                    set.get('ceil' + (fl - 1)).quad([qx0, ybot, qz0], [qx1, ybot, qz0], [qx1, ybot, qz1], [qx0, ybot, qz1], 1);
                }
                if (hole) {
                    // 구멍 테두리 면
                    const tr = set.get('trim');
                    const nb = (dx, dy) => { const c = M.cell(x + dx, y + dy, fl); return c === 'V' || c === 'L' || (fl === 3 && c === 'U'); };
                    if (!nb(0, -1)) tr.quad([qx1, ybot, qz0], [qx0, ybot, qz0], [qx0, ytop, qz0], [qx1, ytop, qz0], 1);
                    if (!nb(0, 1)) tr.quad([qx0, ybot, qz1], [qx1, ybot, qz1], [qx1, ytop, qz1], [qx0, ytop, qz1], 1);
                    if (!nb(-1, 0)) tr.quad([qx0, ybot, qz0], [qx0, ybot, qz1], [qx0, ytop, qz1], [qx0, ytop, qz0], 1);
                    if (!nb(1, 0)) tr.quad([qx1, ybot, qz1], [qx1, ybot, qz0], [qx1, ytop, qz0], [qx1, ytop, qz1], 1);
                }
            }
        }
        // 천장 조명 자리(design 과 같은 규칙: 3칸마다)
        const ix0 = fp[0] + 1, iy0 = fp[1] + 1;
        const lampG = set.get('lamp');
        for (let fl = 0; fl < 3; fl++) {
            for (let y = fp[1] + 1; y < fp[3]; y++) for (let x = fp[0] + 1; x < fp[2]; x++) {
                if ((x - ix0) % 3 !== 1 || (y - iy0) % 3 !== 1) continue;
                const above = fl + 1 <= 2 ? M.cell(x, y, fl + 1) : 'i';
                if (above === 'V' || above === 'L') continue;
                const yy = (fl + 1) * FH - 0.1 - 0.03;
                lampG.box(x + 0.32, yy, y + 0.32, x + 0.68, yy + 0.03, y + 0.68, 1);
                this.ceilLamps[fl].push({ x: x + 0.5, y: y + 0.5, z: yy - 0.05 });
            }
        }
        // 발코니(2층 B 칸): 바닥 판 + 바깥 가장자리 난간
        const isB = (x, y) => M.cell(x, y, 1) === 'B';
        const rail = set.get('railV', true);
        const RH = RAIL * FH;
        for (let y = 0; y < 32; y++) for (let x = 0; x < 32; x++) {
            if (!isB(x, y)) continue;
            const yt = FH, yb = FH - 0.12;
            let x0 = x, x1 = x + 1, z0 = y, z1 = y + 1;
            // 벽 판까지 이어 붙임
            if (isEdge(x + 1, y) && M.inFoot(x + 1.5, y + 0.5)) x1 = x + 1 + 0.5 - THIN / 2;
            if (isEdge(x - 1, y) && M.inFoot(x - 0.5, y + 0.5)) x0 = x - 0.5 + THIN / 2;
            if (isEdge(x, y + 1) && M.inFoot(x + 0.5, y + 1.5)) z1 = y + 1 + 0.5 - THIN / 2;
            if (isEdge(x, y - 1) && M.inFoot(x + 0.5, y - 0.5)) z0 = y - 0.5 + THIN / 2;
            set.box(x0, yb, z0, x1, yt, z1, 2, f => set.get(f === 'py' ? 'deck' : 'balc'));
            const open = (dx, dy) => !isB(x + dx, y + dy) && !M.inFoot(x + dx + 0.5, y + dy + 0.5);
            const col = [0.16, 0.15, 0.14];
            const edgeRail = (ax0, az0, ax1, az1) => {
                rail.box(Math.min(ax0, ax1) - 0.025, yt + RH - 0.04, Math.min(az0, az1) - 0.025, Math.max(ax0, ax1) + 0.025, yt + RH, Math.max(az0, az1) + 0.025, 1, null, col);
                rail.box(Math.min(ax0, ax1) - 0.015, yt + 0.06, Math.min(az0, az1) - 0.015, Math.max(ax0, ax1) + 0.015, yt + 0.09, Math.max(az0, az1) + 0.015, 1, null, col);
                const n = 6;
                for (let i = 0; i <= n; i++) {
                    const px = ax0 + (ax1 - ax0) * i / n, pz = az0 + (az1 - az0) * i / n;
                    const t = i === 0 || i === n ? 0.03 : 0.012;
                    rail.box(px - t, yt, pz - t, px + t, yt + RH, pz + t, 1, null, col);
                }
            };
            if (open(0, -1)) edgeRail(x, y + 0.04, x + 1, y + 0.04);
            if (open(0, 1)) edgeRail(x, y + 0.96, x + 1, y + 0.96);
            if (open(-1, 0)) edgeRail(x + 0.04, y, x + 0.04, y + 1);
            if (open(1, 0)) edgeRail(x + 0.96, y, x + 0.96, y + 1);
            // 받침 기둥(바깥 모서리)
            if (open(0, -1) && open(-1, 0)) rail.box(x + 0.02, 0, y + 0.02, x + 0.1, yb, y + 0.1, 1, null, [0.85, 0.83, 0.8]);
            if (open(0, -1) && open(1, 0)) rail.box(x + 0.9, 0, y + 0.02, x + 0.98, yb, y + 0.1, 1, null, [0.85, 0.83, 0.8]);
            if (open(0, 1) && open(-1, 0)) rail.box(x + 0.02, 0, y + 0.9, x + 0.1, yb, y + 0.98, 1, null, [0.85, 0.83, 0.8]);
            if (open(0, 1) && open(1, 0)) rail.box(x + 0.9, 0, y + 0.9, x + 0.98, yb, y + 0.98, 1, null, [0.85, 0.83, 0.8]);
        }
        // 토대(집 둘레 낮은 콘크리트 띠)
        const ft = 0.07, fh = 0.06;
        set.box(rx0 - THIN / 2 - ft, 0, rz0 - THIN / 2 - ft, rx1 + THIN / 2 + ft, fh, rz0 - THIN / 2, 2, f => set.get('found'));
        set.box(rx0 - THIN / 2 - ft, 0, rz1 + THIN / 2, rx1 + THIN / 2 + ft, fh, rz1 + THIN / 2 + ft, 2, f => set.get('found'));
        set.box(rx0 - THIN / 2 - ft, 0, rz0 - THIN / 2, rx0 - THIN / 2, fh, rz1 + THIN / 2, 2, f => set.get('found'));
        set.box(rx1 + THIN / 2, 0, rz0 - THIN / 2, rx1 + THIN / 2 + ft, fh, rz1 + THIN / 2, 2, f => set.get('found'));
        // 층 사이 띠(바깥: 2층·3층 바닥 높이의 장식 띠)
        for (let fl = 1; fl <= 3; fl++) {
            const y0 = fl * FH - 0.06, y1 = fl * FH + 0.02, o = THIN / 2 + 0.03;
            set.box(rx0 - o, y0, rz0 - o, rx1 + o, y1, rz0 - THIN / 2, 1, f => set.get('trim'));
            set.box(rx0 - o, y0, rz1 + THIN / 2, rx1 + o, y1, rz1 + o, 1, f => set.get('trim'));
            set.box(rx0 - o, y0, rz0 - THIN / 2, rx0 - THIN / 2, y1, rz1 + THIN / 2, 1, f => set.get('trim'));
            set.box(rx1 + THIN / 2, y0, rz0 - THIN / 2, rx1 + o, y1, rz1 + THIN / 2, 1, f => set.get('trim'));
        }
        const mm = (k) => {
            const m = this.mats;
            if (k === 'up') return this.fort.upMat() || m.up;
            if (k === 'int1') return m.int[1];
            if (k === 'int2') return m.int[2];
            if (k === 'trim') return m.trim;
            if (k === 'glassUp') return m.glassUp;
            if (k === 'floor0') return m.floor0;
            if (k === 'floor1') return m.floor1;
            if (k === 'floor2') return m.floor2;
            if (k === 'tile') return m.tile;
            if (k === 'ceil') return m.ceil;
            if (k === 'lamp') return m.lamp;
            if (k === 'railV') return m.metalV;
            if (k === 'deck') return m.fence;
            if (k === 'balc' || k === 'found') return m.concrete;
            if (k === 'atlas1') return this.atlasMat[1];
            if (k === 'atlas2') return this.atlasMat[2];
            if (k === 'furn') return m.vcol;
            if (k.startsWith('ceil')) return m.ceilF[+k.slice(4)] || m.ceil;
            return null;
        };
        const meshes = set.meshes(mm, { shadows: true });
        for (const m of meshes) if (m.name === 'glassUp' || m.name === 'lamp') { m.castShadow = false; m.receiveShadow = false; }
        this.add(meshes);
    }

    // ---------------------------------------------------------------- 실내: 벽 그림 아틀라스(층마다 한 장 = 그리기 호출 1)
    buildAtlas() {
        this.atlasMat = [];
        this.atlasUV = [];
        const TW = 128, TH = 192, COLS = 8;
        for (let fl = 0; fl < 3; fl++) {
            const walls = (this.design && this.design.walls[fl]) || {};
            const names = ['plain'];
            for (const k in walls) if (names.indexOf(walls[k]) < 0) names.push(walls[k]);
            const rows = Math.ceil(names.length / COLS);
            const Wc = TW * COLS, Hc = TH * rows;
            const uv = {};
            const tex = T.canvasTex(Wc, Hc, (g) => {
                names.forEach((nm, i) => {
                    const cx = (i % COLS) * TW, cy = ((i / COLS) | 0) * TH;
                    const c = document.createElement('canvas'); c.width = TW; c.height = TH;
                    try { DD.Gfx.inWall(fl, nm)(c.getContext('2d'), TW, TH); } catch (e) { }
                    g.drawImage(c, cx, cy);
                    uv[nm] = [(cx + 0.5) / Wc, (cx + TW - 0.5) / Wc, 1 - (cy + TH - 0.5) / Hc, 1 - (cy + 0.5) / Hc];
                });
            }, true, false);
            this.atlasUV[fl] = uv;
            this.atlasMat[fl] = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.9 });
            this.owned.push(this.atlasMat[fl]);
        }
    }
    // 바깥벽 칸(모서리 아님)의 안쪽 면 하나: 그림 타일 + (키 큰 가구면) 앞에 입체 상자
    atlasFace(set, fl, x, y) {
        const fp = this.fp, GW = 32, h = THIN / 2;
        let face = null;
        if (y === fp[1]) face = 'n'; else if (y === fp[3]) face = 's'; else if (x === fp[0]) face = 'w'; else if (x === fp[2]) face = 'e';
        if (!face) return;
        const walls = (this.design && this.design.walls[fl]) || {};
        let prop = walls[face + (y * GW + x)] || 'plain';
        const y0 = fl * FH, y1 = (fl + 1) * FH - 0.1;
        const FUR = { bookcase: [0.78, 0x6a4428], wardrobe: [0.85, 0x8a6a48], fridge: [0.82, 0xe8ecef], display: [0.7, 0x4a2c18], counter: [0.42, 0xc8b89a], stove: [0.42, 0x9a9a9c], fireplace: [0.55, 0x8a8078], bed: [0.25, 0xd8d0e0], desk: [0.36, 0x7a5a3a], tv: [0.3, 0x6a4428] };
        const fur = FUR[prop];
        const uvs = this.atlasUV[fl][fur ? 'plain' : prop] || this.atlasUV[fl].plain;
        const [u0, u1, v0, v1] = uvs;
        const g = set.get('atlas' + fl);
        const A = [[u0, v0], [u1, v0], [u1, v1], [u0, v1]];
        let a0, a1, s;
        if (face === 'n' || face === 's') { a0 = Math.max(x, this.rx0 + h); a1 = Math.min(x + 1, this.rx1 - h); s = face === 'n' ? y + 0.5 + h : y + 0.5 - h; }
        else { a0 = Math.max(y, this.rz0 + h); a1 = Math.min(y + 1, this.rz1 - h); s = face === 'w' ? x + 0.5 + h : x + 0.5 - h; }
        if (face === 'n') g.quad([a0, y0, s], [a1, y0, s], [a1, y1, s], [a0, y1, s], 1, A);
        else if (face === 's') g.quad([a1, y0, s], [a0, y0, s], [a0, y1, s], [a1, y1, s], 1, A);
        else if (face === 'w') g.quad([s, y0, a1], [s, y0, a0], [s, y1, a0], [s, y1, a1], 1, A);
        else g.quad([s, y0, a0], [s, y0, a1], [s, y1, a1], [s, y1, a0], 1, A);
        if (!fur) return;
        // 입체 가구(벽에서 0.17칸, 플레이어 반지름 안쪽이라 겹치지 않음)
        const fg = set.get('furn', true);
        const D = 0.17, Hh = fur[0] * FH, c = new THREE.Color(fur[1]);
        const col = [c.r, c.g, c.b], dk = [c.r * 0.6, c.g * 0.6, c.b * 0.6];
        const m0 = a0 + 0.06, m1 = a1 - 0.06;
        const bx = (lo, hi, d0, d1, cc) => {
            if (face === 'n') fg.box(lo, y0 + d0, s, hi, y0 + d1, s + D, 1, null, cc);
            else if (face === 's') fg.box(lo, y0 + d0, s - D, hi, y0 + d1, s, 1, null, cc);
            else if (face === 'w') fg.box(s, y0 + d0, lo, s + D, y0 + d1, hi, 1, null, cc);
            else fg.box(s - D, y0 + d0, lo, s, y0 + d1, hi, 1, null, cc);
        };
        bx(m0, m1, 0, Hh, col);
        if (prop === 'bookcase' || prop === 'display') {
            for (let k = 1; k < 4; k++) bx(m0 + 0.03, m1 - 0.03, Hh * k / 4 - 0.015, Hh * k / 4 + 0.015, dk);
            const r = rng(x * 7 + y * 13 + fl);
            for (let k = 0; k < 4; k++) for (let b = 0; b < 6; b++) {
                const lo = m0 + 0.05 + b * (m1 - m0 - 0.1) / 6, hi = lo + (m1 - m0 - 0.1) / 6 * 0.8;
                const hb = Hh / 4 * (0.6 + r() * 0.3);
                const cc = new THREE.Color().setHSL(r(), 0.5, 0.35);
                if (face === 'n') fg.box(lo, y0 + Hh * k / 4 + 0.02, s + D, hi, y0 + Hh * k / 4 + hb, s + D + 0.01, 1, null, [cc.r, cc.g, cc.b]);
                else if (face === 's') fg.box(lo, y0 + Hh * k / 4 + 0.02, s - D - 0.01, hi, y0 + Hh * k / 4 + hb, s - D, 1, null, [cc.r, cc.g, cc.b]);
                else if (face === 'w') fg.box(s + D, y0 + Hh * k / 4 + 0.02, lo, s + D + 0.01, y0 + Hh * k / 4 + hb, hi, 1, null, [cc.r, cc.g, cc.b]);
                else fg.box(s - D - 0.01, y0 + Hh * k / 4 + 0.02, lo, s - D, y0 + Hh * k / 4 + hb, hi, 1, null, [cc.r, cc.g, cc.b]);
            }
        } else if (prop === 'counter' || prop === 'stove') {
            bx(m0 - 0.06, m1 + 0.06, Hh, Hh + 0.04, prop === 'stove' ? [0.15, 0.15, 0.15] : [0.85, 0.83, 0.78]);
        } else if (prop === 'fireplace') {
            bx(m0 + 0.12, m1 - 0.12, 0.02, Hh * 0.6, [0.08, 0.05, 0.04]);
            bx(m0 - 0.05, m1 + 0.05, Hh, Hh + 0.05, [0.35, 0.22, 0.14]);
            if (!this.lamps.some(L => L.kind === 'fire' && L.cell === fl + ':' + x + ':' + y)) this.lamps.push({ cell: fl + ':' + x + ':' + y, x: face === 'w' ? s + 0.3 : face === 'e' ? s - 0.3 : (a0 + a1) / 2, y: face === 'n' ? s + 0.3 : face === 's' ? s - 0.3 : (a0 + a1) / 2, z: y0 + 0.3, kind: 'fire' });
        } else if (prop === 'fridge') {
            bx(m1 - 0.08, m1 - 0.05, Hh * 0.45, Hh * 0.75, [0.5, 0.5, 0.5]);
        } else if (prop === 'wardrobe') {
            bx((m0 + m1) / 2 - 0.005, (m0 + m1) / 2 + 0.005, 0.05, Hh - 0.05, dk);
        }
    }
    // 실내 칸막이 벽(1층 'I'), 1층 천장 들보, 세움 소품(화분·스탠드·촛대), 러그
    buildInterior() {
        const M = DD.Map, fp = this.fp, set = new GBSet(), mats = this.mats;
        const isI = (x, y) => M.cell(x, y, 0) === 'I';
        for (let y = fp[1] + 1; y < fp[3]; y++) for (let x = fp[0] + 1; x < fp[2]; x++) {
            if (!isI(x, y)) continue;
            set.box(x, 0, y, x + 1, FH - 0.1, y + 1, 1.5, f => {
                if (f === 'ny' || f === 'py') return null;
                const n = f === 'px' ? [1, 0] : f === 'nx' ? [-1, 0] : f === 'pz' ? [0, 1] : [0, -1];
                return isI(x + n[0], y + n[1]) ? null : set.get('iw');
            });
            // 걸레받이
            set.box(x - 0.01, 0, y - 0.01, x + 1.01, 0.08, y + 1.01, 1, f => (f === 'py' || f === 'ny') ? null : set.get('base'));
        }
        // 1층 들보
        for (let x = fp[0] + 1; x <= fp[2]; x += 2) {
            set.box(x - 0.06, FH - 0.24, this.rz0, x + 0.06, FH - 0.1, this.rz1, 1, f => f === 'py' ? null : set.get('beam'));
        }
        // 세움 소품
        const parts = [], bulbs = [];
        for (const p of (this.design.props || [])) {
            const x = p.x, z = p.y, y0 = p.fl * FH;
            if (p.kind === 'plant') {
                parts.push(cylGeo(0.13, 0.1, 0.26, 10, x, y0 + 0.13, z, 0xb8603a));
                const r = rng((x * 100 + z * 7) | 0);
                for (let k = 0; k < 7; k++) parts.push(sphGeo(0.09 + r() * 0.06, x + (r() - 0.5) * 0.22, y0 + 0.36 + r() * 0.3, z + (r() - 0.5) * 0.22, new THREE.Color().setHSL(0.28 + r() * 0.06, 0.5, 0.25), 6, 5));
            } else if (p.kind === 'lampstand') {
                parts.push(cylGeo(0.012, 0.012, 1.05, 6, x, y0 + 0.52, z, 0x2a2a2a), cylGeo(0.1, 0.12, 0.03, 10, x, y0 + 0.015, z, 0x2a2a2a), cylGeo(0.09, 0.16, 0.2, 12, x, y0 + 1.1, z, 0xf2e6c8));
                bulbs.push([x, y0 + 1.05, z]);
                this.ceilLamps[p.fl].push({ x, y: z, z: y0 + 1.05 });
            } else if (p.kind === 'candle') {
                parts.push(cylGeo(0.03, 0.06, 0.7, 8, x, y0 + 0.35, z, 0xc9a24a), cylGeo(0.025, 0.025, 0.12, 6, x, y0 + 0.76, z, 0xf4eee0));
                bulbs.push([x, y0 + 0.84, z]);
            }
        }
        const out = set.meshes(k => k === 'iw' ? mats.int[0] : k === 'base' ? mats.trimDark : k === 'beam' ? (this.fort.beamMat() || mats.beam) : null, { shadows: true });
        if (parts.length) { const m = new THREE.Mesh(mergeGeometries(parts), mats.vcol); m.castShadow = true; m.receiveShadow = true; out.push(m); }
        if (bulbs.length) {
            const bg = mergeGeometries(bulbs.map(b => new THREE.SphereGeometry(0.035, 6, 4).translate(b[0], b[1], b[2])));
            out.push(new THREE.Mesh(bg, mats.lamp));
        }
        // 러그(그림 텍스처)
        out.push(...this.buildRugs());
        this.add(out);
    }
    buildRugs() {
        const out = [], fp = this.fp, GW = 32;
        const fm = (this.design && this.design.floor) || [];
        const COL = { red: ['#8a1e1e', '#d8b060', '#5a1010'], navy: ['#1e2e5a', '#c8c0a0', '#101a38'], royal: ['#5a1a6a', '#e0c060', '#3a0c48'], mat: ['#6a5a3a', '#3a3020', '#4a4030'], runner: ['#7a2020', '#c0a060', '#501010'] };
        for (let fl = 0; fl < 3; fl++) {
            const regions = {};
            for (const k in (fm[fl] || {})) {
                const v = fm[fl][k];
                if (typeof v !== 'string' || v.indexOf('rug:') !== 0) continue;
                const parts = v.split(':');
                const kind = parts[1], x = (+k) % GW, y = ((+k) / GW) | 0;
                const key = kind + ':' + (x - +parts[4]) + ':' + (y - +parts[5]);
                if (!regions[key]) regions[key] = { kind, x0: x - +parts[4], y0: y - +parts[5], w: +parts[2], h: +parts[3] };
            }
            for (const key in regions) {
                const r = regions[key], c = COL[r.kind] || COL.red;
                const tex = T.canvasTex(64 * r.w, 64 * r.h, (g, w, h) => {
                    g.fillStyle = c[2]; g.fillRect(0, 0, w, h);
                    g.fillStyle = c[0]; g.fillRect(6, 6, w - 12, h - 12);
                    g.strokeStyle = c[1]; g.lineWidth = 4; g.strokeRect(12, 12, w - 24, h - 24);
                    g.lineWidth = 2; g.strokeRect(20, 20, w - 40, h - 40);
                    if (r.kind !== 'mat') {
                        g.fillStyle = c[1];
                        for (let i = 0; i < 5; i++) { g.save(); g.translate(w / 2, h / 2); g.rotate(i * Math.PI / 5); g.fillRect(-w * 0.18, -3, w * 0.36, 6); g.restore(); }
                        g.beginPath(); g.arc(w / 2, h / 2, Math.min(w, h) * 0.12, 0, Math.PI * 2); g.fill();
                    }
                    const rr = rng(r.w * 9 + r.h);
                    for (let i = 0; i < 900; i++) { g.fillStyle = 'rgba(0,0,0,' + (rr() * 0.12) + ')'; g.fillRect(rr() * w, rr() * h, 2, 2); }
                }, true, false);
                const rm = new THREE.MeshStandardMaterial({ map: tex, roughness: 1, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 });
                this.owned.push(rm);
                const m = new THREE.Mesh(new THREE.PlaneGeometry(r.w - 0.1, r.h - 0.1).rotateX(-Math.PI / 2), rm);
                m.position.set(r.x0 + r.w / 2, fl * FH + 0.016, r.y0 + r.h / 2);
                m.receiveShadow = true;
                out.push(m);
            }
        }
        return out;
    }

    // ---------------------------------------------------------------- 계단(진짜 경사로)
    buildStairs() {
        const M = DD.Map, set = new GBSet(), fp = this.fp;
        const gs = M.stairGeoms ? M.stairGeoms() : [];
        const isEdge = (x, y) => x === fp[0] || x === fp[2] || y === fp[1] || y === fp[3];
        const N = 10, RUN = M.STAIR_RUN || 1.5, W = 0.42;
        for (const g of gs) {
            const ux = -g.dx, uz = -g.dy;          // 오르는 방향
            const px = -g.dy, pz = g.dx;           // 가로 방향
            const base = g.fl * FH, rise = (g.to - g.fl) * FH;
            // (s, l, h) → 세계 점
            const P = (s, l, h) => [g.bx + ux * s + px * l, h, g.by + uz * s + pz * l];
            // 축 정렬 상자(경사로 좌표계에서 s0..s1, l0..l1, h0..h1)
            const sbox = (s0, s1, l0, l1, h0, h1, pick) => {
                const a = P(s0, l0, h0), b = P(s1, l1, h1);
                set.box(Math.min(a[0], b[0]), h0, Math.min(a[2], b[2]), Math.max(a[0], b[0]), h1, Math.max(a[2], b[2]), 1, pick);
            };
            for (let i = 0; i < N; i++) {
                const s0 = i * RUN / N, s1 = (i + 1) * RUN / N, h1 = base + rise * (i + 1) / N;
                sbox(s0, s1 + (i === N - 1 ? 0 : 0.002), -W, W, base, h1, f => set.get(f === 'py' ? 'tread' : 'riser'));
            }
            // 꼭대기 평지(U 칸 안쪽 절반)
            sbox(RUN, 2.0, -W, W, base + rise - 0.12, base + rise, f => set.get(f === 'py' ? 'floorTop' + g.to : 'riser'));
            // 열린 옆(벽이 아닌 쪽)에 난간
            const sides = [];
            for (const sgn of [-1, 1]) {
                const nx = Math.floor(g.x + 0.5 + px * sgn), nz = Math.floor(g.y + 0.5 + pz * sgn);
                const ex = Math.floor(g.ex + 0.5 + px * sgn), ez = Math.floor(g.ey + 0.5 + pz * sgn);
                if (!isEdge(nx, nz) || !isEdge(ex, ez)) sides.push(sgn);
            }
            const rail = set.get('rail', true), col = [0.32, 0.2, 0.12], RH = RAIL * FH;
            for (const sgn of sides) {
                const l = sgn * (W - 0.03);
                // 기둥과 살
                for (let k = 0; k <= 10; k++) {
                    const s = 0.08 + k * (RUN - 0.08) / 10;
                    const hs = base + rise * Math.min(1, Math.ceil(s / (RUN / N)) / N);
                    const q = P(s, l, 0), t = k === 0 || k === 10 ? 0.03 : 0.012;
                    rail.box(q[0] - t, hs, q[2] - t, q[0] + t, hs + RH + (k === 0 || k === 10 ? 0.05 : 0), q[2] + t, 1, null, col);
                }
                // 기울어진 손잡이: 짧은 상자를 이어 붙임
                const segs = 8;
                for (let k = 0; k < segs; k++) {
                    const sA = 0.08 + k * (RUN - 0.08) / segs, sB = 0.08 + (k + 1) * (RUN - 0.08) / segs;
                    const hA = base + rise * sA / RUN + RH, hB = base + rise * sB / RUN + RH;
                    this.slantRail(rail, P(sA, l, hA), P(sB, l, hB), 0.025, col);
                }
            }
            // 위층 구멍(V 칸) 둘레 난간: 위층에서 걸을 수 있는 칸과 맞닿은 변
            const yt = g.to * FH;
            const vx = g.ex, vz = g.ey;
            const walk = (x, y) => { const c = M.cell(x, y, g.to); return c === 'i' || c === 'G' || c === 'B'; };
            const ed = [[0, -1, vx, vz, vx + 1, vz], [0, 1, vx, vz + 1, vx + 1, vz + 1], [-1, 0, vx, vz, vx, vz + 1], [1, 0, vx + 1, vz, vx + 1, vz + 1]];
            for (const e of ed) {
                if (!walk(vx + e[0], vz + e[1])) continue;
                const inset = 0.03;
                const ax0 = e[2] - e[0] * inset, az0 = e[3] - e[1] * inset, ax1 = e[4] - e[0] * inset, az1 = e[5] - e[1] * inset;
                rail.box(Math.min(ax0, ax1) - 0.025, yt + RH - 0.04, Math.min(az0, az1) - 0.025, Math.max(ax0, ax1) + 0.025, yt + RH, Math.max(az0, az1) + 0.025, 1, null, col);
                for (let i = 0; i <= 6; i++) {
                    const qx = ax0 + (ax1 - ax0) * i / 6, qz = az0 + (az1 - az0) * i / 6, t = i % 6 === 0 ? 0.03 : 0.012;
                    rail.box(qx - t, yt, qz - t, qx + t, yt + RH, qz + t, 1, null, col);
                }
            }
        }
        const mats = this.mats;
        this.add(set.meshes(k => k === 'tread' ? mats.tread : k === 'riser' ? mats.trim : k === 'rail' ? mats.vcol :
            k === 'floorTop0' ? mats.floor0 : k === 'floorTop1' ? mats.floor1 : k === 'floorTop2' ? mats.floor2 : null, { shadows: true }));
    }
    // 두 점 사이 기울어진 가는 막대(정점 색 GB 에 직접 사각기둥으로)
    slantRail(gb, a, b, t, col) {
        const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2];
        // 가로 방향(수평, 막대에 직각)
        let sx = -dz, sz = dx; const sl = Math.hypot(sx, sz) || 1; sx = sx / sl * t; sz = sz / sl * t;
        const up = [0, t, 0];
        const c = (p, a1, a2) => [p[0] + a1 * sx, p[1] + a2 * t, p[2] + a1 * sz];
        const A = [c(a, -1, -1), c(a, 1, -1), c(a, 1, 1), c(a, -1, 1)], B = [c(b, -1, -1), c(b, 1, -1), c(b, 1, 1), c(b, -1, 1)];
        for (let i = 0; i < 4; i++) { const j = (i + 1) % 4; gb.quad(A[i], A[j], B[j], B[i], 1, null, col); }
    }

    // ---------------------------------------------------------------- 지붕(모임지붕) + 처마·굴뚝
    buildRoof() {
        if (this.fort.tier >= 3) { this.add(this.fort.roof()); return; }   // 벙커·요새: 평지붕
        if (DD.Map.topFloor && DD.Map.topFloor() >= 3) return;   // 옥상이 열림: 평평한 옥상 바닥·난간은 roof3d.js
        const set = new GBSet();
        const o = 0.32, y0 = 3 * FH;
        const x0 = this.rx0 - THIN / 2 - o, x1 = this.rx1 + THIN / 2 + o, z0 = this.rz0 - THIN / 2 - o, z1 = this.rz1 + THIN / 2 + o;
        const w = x1 - x0, d = z1 - z0, rh = Math.min(w, d) * 0.36;
        const cz = (z0 + z1) / 2, cx = (x0 + x1) / 2;
        const r = set.get('roof');
        const slope = Math.hypot(Math.min(w, d) / 2, rh);
        if (w >= d) {
            const R1 = [x0 + d / 2, y0 + rh, cz], R2 = [x1 - d / 2, y0 + rh, cz];
            r.quad([x0, y0, z1], [x1, y0, z1], R2, R1, 1, [[0, 0], [w / 1.3, 0], [(w - d / 2) / 1.3, slope / 1.3], [(d / 2) / 1.3, slope / 1.3]]);
            r.quad([x1, y0, z0], [x0, y0, z0], R1, R2, 1, [[0, 0], [w / 1.3, 0], [(w - d / 2) / 1.3, slope / 1.3], [(d / 2) / 1.3, slope / 1.3]]);
            r.quad([x0, y0, z0], [x0, y0, z1], R1, R1, 1, [[0, 0], [d / 1.3, 0], [d / 2 / 1.3, slope / 1.3], [d / 2 / 1.3, slope / 1.3]]);
            r.quad([x1, y0, z1], [x1, y0, z0], R2, R2, 1, [[0, 0], [d / 1.3, 0], [d / 2 / 1.3, slope / 1.3], [d / 2 / 1.3, slope / 1.3]]);
        } else {
            const R1 = [cx, y0 + rh, z0 + w / 2], R2 = [cx, y0 + rh, z1 - w / 2];
            r.quad([x1, y0, z1], [x1, y0, z0], R1, R2, 1, [[0, 0], [d / 1.3, 0], [(d - w / 2) / 1.3, slope / 1.3], [(w / 2) / 1.3, slope / 1.3]]);
            r.quad([x0, y0, z0], [x0, y0, z1], R2, R1, 1, [[0, 0], [d / 1.3, 0], [(d - w / 2) / 1.3, slope / 1.3], [(w / 2) / 1.3, slope / 1.3]]);
            r.quad([x1, y0, z0], [x0, y0, z0], R1, R1, 1, [[0, 0], [w / 1.3, 0], [w / 2 / 1.3, slope / 1.3], [w / 2 / 1.3, slope / 1.3]]);
            r.quad([x0, y0, z1], [x1, y0, z1], R2, R2, 1, [[0, 0], [w / 1.3, 0], [w / 2 / 1.3, slope / 1.3], [w / 2 / 1.3, slope / 1.3]]);
        }
        // 처마 밑(아래를 보는 판) + 처마 끝 띠
        const s = set.get('soffit');
        s.quad([x0, y0 - 0.001, z0], [x1, y0 - 0.001, z0], [x1, y0 - 0.001, z1], [x0, y0 - 0.001, z1], 1);
        const fa = set.get('fascia');
        fa.box(x0 - 0.02, y0 - 0.08, z0 - 0.02, x1 + 0.02, y0 + 0.01, z0 + 0.03, 1);
        fa.box(x0 - 0.02, y0 - 0.08, z1 - 0.03, x1 + 0.02, y0 + 0.01, z1 + 0.02, 1);
        fa.box(x0 - 0.02, y0 - 0.08, z0, x0 + 0.03, y0 + 0.01, z1, 1);
        fa.box(x1 - 0.03, y0 - 0.08, z0, x1 + 0.02, y0 + 0.01, z1, 1);
        // 굴뚝(벽돌)
        const chx = x0 + w * 0.72, chz = z0 + d * 0.3;
        set.box(chx - 0.22, y0 + rh * 0.3, chz - 0.22, chx + 0.22, y0 + rh + 0.55, chz + 0.22, 0.8, f => f === 'ny' ? null : set.get('chim'));
        set.box(chx - 0.26, y0 + rh + 0.55, chz - 0.26, chx + 0.26, y0 + rh + 0.62, chz + 0.26, 1, f => set.get('fascia'));
        const mats = this.mats;
        const brick = mats.brick || (mats.brick = T.photo('brick', { rough: 0.9 }));
        this.add(set.meshes(k => k === 'roof' ? mats.roof : k === 'soffit' ? mats.trim : k === 'fascia' ? mats.trim : k === 'chim' ? brick : null, { shadows: true }));
    }

    // ---------------------------------------------------------------- 주변 풍경(지도 밖): 나무 숲 띠와 이웃집 실루엣
    buildScenery() {
        if (DD.World && DD.World.ready) return;   // 지상 마을이 있으면 town3d.js 가 그림
        const r = rng(1234);
        const trees = [];
        for (let i = 0; i < 70; i++) {
            const a = r() * Math.PI * 2, d = 24 + r() * 20;
            const x = 16 + Math.cos(a) * d, z = 16 + Math.sin(a) * d;
            if (x > -2 && x < 34 && z > -2 && z < 34) continue;
            trees.push([x, z]);
        }
        this.add(this.makeTrees(trees, 2.2, 77));
        // 이웃집(정점 색 상자 + 지붕)
        const parts = [];
        const spots = [[-9, 6], [-9, 24], [41, 9], [41, 25], [8, -9], [25, -10], [9, 41], [24, 42]];
        for (const [x, z] of spots) {
            const w = 4 + r() * 2, d = 4 + r() * 2, h = 2.2 + r() * 1.8;
            const wall = new THREE.Color().setHSL(0.08 + r() * 0.1, 0.25, 0.55 + r() * 0.2);
            parts.push(boxGeo(w, h, d, x, h / 2, z, wall));
            const roof = new THREE.ConeGeometry(Math.max(w, d) * 0.78, h * 0.5, 4, 1);
            roof.rotateY(Math.PI / 4);
            roof.translate(x, h + h * 0.25, z);
            parts.push(paint(roof, new THREE.Color().setHSL(0.02, 0.35, 0.25 + r() * 0.1)));
            // 창(어두운 사각형)
            for (let k = 0; k < 3; k++) parts.push(boxGeo(0.5, 0.6, d + 0.04, x - w / 3 + k * w / 3, h * 0.55, z, 0x2a3440));
        }
        const m = new THREE.Mesh(mergeGeometries(parts), this.mats.vcol);
        m.castShadow = false; m.receiveShadow = true;
        m.matrixAutoUpdate = false; m.updateMatrix();
        this.add([m]);
    }

    // ---------------------------------------------------------------- 1층 벽(구간별, 상태가 바뀌면 다시)
    segKey(seg) {
        const f = seg.maxHp > 0 ? seg.hp / seg.maxHp : 1;
        const lvl = seg.broken ? 0 : f < 0.45 ? 2 : f < 0.85 ? 1 : 0;
        return (seg.broken ? 'B' : 'o') + (seg.barricade > 0 ? 'b' : '') + lvl + (S.reinforce || 'r_wood');
    }
    // 1층 벽 전체를 한 묶음으로(재료별 메시 몇 개 = 그리기 호출 적음). 어느 구간 상태가 바뀌면 묶음 전체를 다시 만든다(드묾: 금 단계·부서짐·바리케이드)
    syncSegments(force) {
        const segs = S.segments || [];
        const key = segs.map(sg => sg.id + this.segKey(sg)).join('|');
        if (!force && key === this.segAllKey) return;
        this.segAllKey = key;
        if (this.segGroup) { this.segGroup.traverse(c => { if (c.geometry) c.geometry.dispose(); if (c.isInstancedMesh) c.dispose(); }); this.root.remove(this.segGroup); }
        this.doors = [];
        this.lamps = this.lamps.filter(L => L.kind !== 'porch');
        const group = new THREE.Group(); group.name = 'walls1F';
        const ctx = { set: new GBSet(), crack: [null, new GB(), new GB()], boards: [], rubble: [], group, fset: this.fort.newSet(), fbags: this.fort.newInst() };
        for (const seg of segs) this.buildSegment(seg, ctx);
        const mats = this.mats, ext = this.extMat();
        const meshes = ctx.set.meshes(k => k === 'ext' ? ext : k === 'int0' ? mats.int[0] : k === 'trim' ? mats.trim : k === 'glass' ? mats.glass :
            k === 'atlas0' ? this.atlasMat[0] : k === 'furn' ? mats.vcol : null, { shadows: true });
        for (const m of meshes) { if (m.name === 'glass') { m.castShadow = false; m.receiveShadow = false; } group.add(m); }
        for (const lvl of [1, 2]) if (!ctx.crack[lvl].empty) { const cm = new THREE.Mesh(ctx.crack[lvl].geometry(), mats.crack[lvl]); cm.renderOrder = 2; group.add(cm); }
        if (ctx.boards.length) { const bm = new THREE.Mesh(mergeGeometries(ctx.boards), mats.barricade); bm.castShadow = true; group.add(bm); }
        this.fort.segMeshes(ctx, group);
        if (ctx.rubble.length) { const rm = new THREE.Mesh(mergeGeometries(ctx.rubble), ext); rm.castShadow = true; rm.receiveShadow = true; group.add(rm); }
        this.root.add(group);
        this.segGroup = group;
    }
    buildSegment(seg, ctx) {
        const M = DD.Map, set = ctx.set, group = ctx.group;
        const broken = !!seg.broken;
        const f = seg.maxHp > 0 ? seg.hp / seg.maxHp : 1;
        const lvl = broken ? 0 : f < 0.45 ? 2 : f < 0.85 ? 1 : 0;
        const crackSet = lvl > 0 ? ctx.crack[lvl] : new GB();
        const barricade = !broken && seg.barricade > 0;
        const boards = ctx.boards;
        const rubble = ctx.rubble;
        const r = rng(seg.id.charCodeAt(1) * 31 + (seg.cells.length * 7));
        for (const cc of seg.cells) {
            const [x, y] = cc;
            const boxes = M.thinBoxes(x, y) || [[x + 0.4, y + 0.4, x + 0.6, y + 0.6]];
            const kind = broken ? 'gap' : boxes.length > 1 ? 'wall' : seg.type === 'door' ? 'door' : seg.type === 'window' ? 'win' : 'wall';
            const atl = !broken && kind === 'wall' && boxes.length === 1 && M.inFoot(x + 0.5, y + 0.5);
            if (atl) this.atlasFace(set, 0, x, y);
            for (const b of boxes) {
                const info = this.plate(set, b, 0, broken ? 'gap' : kind, this.fort.winKeys({ ext: 'ext', int: atl ? 'skip' : 'int0', trim: 'trim', glass: 'glass' }));
                this.fort.segDecor(ctx, seg, kind, info, b, lvl, broken);
                const horiz = (b[2] - b[0]) >= (b[3] - b[1]);
                const mx = (b[0] + b[2]) / 2, mz = (b[1] + b[3]) / 2;
                const outSign = horiz ? (mz > this.cz ? 1 : -1) : (mx > this.cx ? 1 : -1);
                // 문짝(경첩에서 돌아감): 플레이어가 가까이 오면 열림
                if (!broken && kind === 'door' && info) this.makeDoor(group, info, horiz, b, seg.id);
                // 금(바깥 면 데칼)
                if (lvl > 0) {
                    const off = 0.004, a0 = horiz ? b[0] : b[1], a1 = horiz ? b[2] : b[3];
                    const t = outSign > 0 ? (horiz ? b[3] : b[2]) + off : (horiz ? b[1] : b[0]) - off;
                    const y0 = 0.05, y1 = FH * 0.95;
                    if (horiz) {
                        if (outSign > 0) crackSet.quad([a0, y0, t], [a1, y0, t], [a1, y1, t], [a0, y1, t], 1, [[0, 0], [1, 0], [1, 1], [0, 1]]);
                        else crackSet.quad([a1, y0, t], [a0, y0, t], [a0, y1, t], [a1, y1, t], 1, [[0, 0], [1, 0], [1, 1], [0, 1]]);
                    } else {
                        if (outSign > 0) crackSet.quad([t, y0, a1], [t, y0, a0], [t, y1, a0], [t, y1, a1], 1, [[0, 0], [1, 0], [1, 1], [0, 1]]);
                        else crackSet.quad([t, y0, a0], [t, y0, a1], [t, y1, a1], [t, y1, a0], 1, [[0, 0], [1, 0], [1, 1], [0, 1]]);
                    }
                }
                // 바리케이드: 바깥 면에 비스듬한 판자 2~3장
                if (barricade) {
                    const a0 = horiz ? b[0] : b[1], a1 = horiz ? b[2] : b[3], len = a1 - a0;
                    const t = outSign > 0 ? (horiz ? b[3] : b[2]) + 0.035 : (horiz ? b[1] : b[0]) - 0.035;
                    for (let k = 0; k < 3; k++) {
                        const gb = new THREE.BoxGeometry(len * 1.15, 0.1, 0.03);
                        gb.rotateZ((k === 1 ? -1 : 1) * (0.22 + r() * 0.12));
                        gb.translate(0, FH * (0.25 + k * 0.22), 0);
                        if (!horiz) gb.rotateY(Math.PI / 2);
                        gb.translate(horiz ? (a0 + a1) / 2 : t, 0, horiz ? t : (a0 + a1) / 2);
                        boards.push(gb);
                    }
                }
                // 무너진 잔해
                if (broken) {
                    for (let k = 0; k < 7; k++) {
                        const s = 0.08 + r() * 0.16;
                        const gb = new THREE.BoxGeometry(s * (1 + r()), s * 0.6, s * (0.6 + r()));
                        gb.rotateY(r() * 3); gb.rotateX((r() - 0.5) * 0.8);
                        gb.translate(mx + (r() - 0.5) * 0.8 * (horiz ? 1 : 0.6) + (horiz ? 0 : outSign * r() * 0.3), s * 0.25, mz + (r() - 0.5) * 0.8 * (horiz ? 0.6 : 1) + (horiz ? outSign * r() * 0.3 : 0));
                        rubble.push(gb);
                    }
                }
            }
        }
    }
    makeDoor(group, info, horiz, b, segId) {
        const w = info.w, h = (info.oy1 - info.oy0) - 0.01;
        const geo = new THREE.BoxGeometry(w - 0.01, h, 0.045);
        geo.translate((w - 0.01) / 2, h / 2, 0);
        // 손잡이 쪽 문고리
        const knob = new THREE.SphereGeometry(0.022, 8, 6);
        const pivot = new THREE.Group();
        const leaf = new THREE.Mesh(geo, this.fort.doorMat());
        leaf.castShadow = true; leaf.receiveShadow = true;
        const kn = new THREE.Mesh(knob, T.plain(0xc9a24a, 0.3, 0.9));
        kn.position.set(w - 0.08, h * 0.48, 0.04);
        const kn2 = kn.clone(); kn2.position.z = -0.04;
        pivot.add(leaf, kn, kn2);
        const mid = (info.t0 + info.t1) / 2;
        if (horiz) { pivot.position.set(info.c - w / 2, info.oy0 + 0.005, mid); }
        else { pivot.position.set(mid, info.oy0 + 0.005, info.c - w / 2); pivot.rotation.y = -Math.PI / 2; }
        group.add(pivot);
        this.doors.push({ pivot, base: pivot.rotation.y, x: horiz ? info.c : mid, y: horiz ? mid : info.c, open: 0, seg: segId, outSign: info.outSign, horiz });
        // 현관등(바깥, 문 위)
        const lx = horiz ? info.c + w * 0.75 : mid + info.outSign * 0.12, lz = horiz ? mid + info.outSign * 0.12 : info.c + w * 0.75;
        const lamp = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.1, 0.06), this.mats.lamp);
        lamp.position.set(lx, 0.8 * FH, lz);
        group.add(lamp);
        this.lamps.push({ x: lx, y: lz, z: 0.8 * FH, kind: 'porch' });
    }

    // ---------------------------------------------------------------- 매 화면
    update(dt, nightT, viewer) {
        // 문: 플레이어가 1.4칸 안이면 열림(바깥으로)
        for (const d of this.doors) {
            const near = viewer && viewer.fl === 0 && Math.hypot(viewer.x - d.x, viewer.y - d.y) < 1.4;
            const tgt = near ? 1 : 0;
            d.open += (tgt - d.open) * Math.min(1, dt * 6);
            d.pivot.rotation.y = d.base - d.open * 1.75 * (d.horiz ? -d.outSign : d.outSign);
        }
        const e = nightT;
        const inn = viewer && viewer.inside ? 0.08 : 1;   // 안에서 보면 창이 빛나지 않음(바깥 어둠이 보여야)
        this.mats.glass.emissiveIntensity = 0.55 * e * inn;
        this.mats.glassUp.emissiveIntensity = 0.8 * e * inn;
        this.mats.lamp.emissiveIntensity = 0.3 + 2.2 * e;
        if (this.basement) this.basement.update(dt, viewer);
        placeGhost(this, dt);   // 자유 배치 유령 상자(js/place.js)
        this.fort.update(dt, e);
    }
}

function paintKeepUV(g, col) {
    g = g.index ? g.toNonIndexed() : g;
    const n = g.attributes.position.count, c = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { c[i * 3] = col.r; c[i * 3 + 1] = col.g; c[i * 3 + 2] = col.b; }
    g.setAttribute('color', new THREE.BufferAttribute(c, 3));
    if (g.attributes.uv) g.deleteAttribute('uv');
    return g;
}
