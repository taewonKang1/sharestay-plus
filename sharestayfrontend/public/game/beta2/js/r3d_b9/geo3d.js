// 좀비 하우스 3D — 공용 상수와 정적 기하 빌더
// 세계 좌표: 게임 칸 (x, y) → three (X = x, Z = y). 높이는 층 단위(1층 바닥 0, 2층 바닥 1 …) × FH.
// 한 칸 ≈ 2m, 한 층 ≈ 3m → FH = 1.5 (가로 칸 단위). 눈높이 0.52층 ≈ 1.56m.
import * as THREE from '../vendor/three/three.module.min.js';

export const FH = 1.5;          // 한 층 높이(세계 단위 = 칸)
export const EYE = 0.52;        // 눈높이(층 단위, 발 위)
export const THIN = 0.2;        // 바깥벽 두께(칸) — map.js THIN 과 같게
export const RAIL = 0.34;       // 발코니·계단 난간 높이(층 단위)
// 좀비 키(층 단위). weapons.js 판정이 Render.zombieHeight 로 이것을 쓴다(그림과 판정이 같은 크기).
export const ZH = {
    z_slow: 0.6, z_runner: 0.58, z_tank: 0.7, z_splatter: 0.6, z_remote: 0.6, z_sparkle: 0.57,
    z_boss_grant: 0.92, z_boss_demon: 0.72, z_boss_hybrid: 0.98,
    z_lab: 0.58, z_hazmat: 0.64, z_boss_choi: 1.0, z_heli: 0.75
};
export function zH(z) { return ZH[z && z.type] || 0.6; }

// 면 하나에 세계 좌표 투영 UV (ts = 텍스처 한 장이 덮는 세계 길이)
function projUV(p, n, ts, ou, ov) {
    const ax = Math.abs(n[0]), ay = Math.abs(n[1]), az = Math.abs(n[2]);
    let u, v;
    if (ay >= ax && ay >= az) { u = p[0]; v = p[2]; }
    else if (ax >= az) { u = n[0] > 0 ? -p[2] : p[2]; v = p[1]; }
    else { u = n[2] > 0 ? p[0] : -p[0]; v = p[1]; }
    return [u / ts + (ou || 0), v / ts + (ov || 0)];
}

// 재료(키)별로 삼각형을 모아 BufferGeometry 하나로 만든다 → 재료 하나 = 그리기 호출 하나
export class GB {
    constructor(color) { this.p = []; this.n = []; this.u = []; this.c = color ? [] : null; this.i = []; this.v = 0; }
    // p0..p3: 앞에서 볼 때 반시계 순서. ts: UV 크기(세계), uvs: 직접 준 UV(있으면)
    quad(p0, p1, p2, p3, ts, uvs, col) {
        const ax = p1[0] - p0[0], ay = p1[1] - p0[1], az = p1[2] - p0[2];
        const bx = p3[0] - p0[0], by = p3[1] - p0[1], bz = p3[2] - p0[2];
        let nx = ay * bz - az * by, ny = az * bx - ax * bz, nz = ax * by - ay * bx;
        const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
        const n = [nx, ny, nz], ps = [p0, p1, p2, p3];
        for (let k = 0; k < 4; k++) {
            const q = ps[k];
            this.p.push(q[0], q[1], q[2]); this.n.push(nx, ny, nz);
            const uv = uvs ? uvs[k] : projUV(q, n, ts || 1);
            this.u.push(uv[0], uv[1]);
            if (this.c) { const cc = col || [1, 1, 1]; this.c.push(cc[0], cc[1], cc[2]); }
        }
        const v = this.v; this.i.push(v, v + 1, v + 2, v, v + 2, v + 3); this.v += 4;
    }
    tri(p0, p1, p2, ts, col) {
        const ax = p1[0] - p0[0], ay = p1[1] - p0[1], az = p1[2] - p0[2];
        const bx = p2[0] - p0[0], by = p2[1] - p0[1], bz = p2[2] - p0[2];
        let nx = ay * bz - az * by, ny = az * bx - ax * bz, nz = ax * by - ay * bx;
        const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
        const n = [nx, ny, nz];
        for (const q of [p0, p1, p2]) {
            this.p.push(q[0], q[1], q[2]); this.n.push(nx, ny, nz);
            const uv = projUV(q, n, ts || 1); this.u.push(uv[0], uv[1]);
            if (this.c) { const cc = col || [1, 1, 1]; this.c.push(cc[0], cc[1], cc[2]); }
        }
        const v = this.v; this.i.push(v, v + 1, v + 2); this.v += 3;
    }
    // 축 정렬 상자. pick(face) → 그 면을 받을 GB(또는 null = 생략). face: 'px','nx','py','ny','pz','nz'
    box(x0, y0, z0, x1, y1, z1, ts, pick, col) {
        const F = {
            px: [[x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1]],
            nx: [[x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0]],
            py: [[x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0]],
            ny: [[x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]],
            pz: [[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]],
            nz: [[x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0]]
        };
        for (const f in F) {
            const g = pick ? pick(f) : this;
            if (!g) continue;
            const q = F[f];
            g.quad(q[0], q[1], q[2], q[3], ts, null, col);
        }
    }
    get empty() { return this.v === 0; }
    geometry() {
        const g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
        g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3));
        g.setAttribute('uv', new THREE.Float32BufferAttribute(this.u, 2));
        if (this.c) g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3));
        g.setIndex(this.v > 65000 ? new THREE.Uint32BufferAttribute(this.i, 1) : new THREE.Uint16BufferAttribute(this.i, 1));
        g.computeBoundingSphere();
        g.computeBoundingBox();
        return g;
    }
}

// 이름 붙은 GB 묶음
export class GBSet {
    constructor() { this.m = new Map(); }
    get(k, color) { let g = this.m.get(k); if (!g) { g = new GB(color); this.m.set(k, g); } return g; }
    // 면마다 pick(face) 이 고른 GB 로 상자
    box(x0, y0, z0, x1, y1, z1, ts, pick, col) { GB.prototype.box.call(this, x0, y0, z0, x1, y1, z1, ts, pick, col); }
    // mats: 키 → 재료. 비어 있지 않은 것만 Mesh 로
    meshes(mats, opts) {
        const out = [];
        for (const [k, g] of this.m) {
            if (g.empty) continue;
            const mat = mats(k);
            if (!mat) continue;
            const mesh = new THREE.Mesh(g.geometry(), mat);
            mesh.name = k;
            mesh.matrixAutoUpdate = false;
            mesh.updateMatrix();
            if (opts && opts.shadows) { mesh.castShadow = opts.cast !== false; mesh.receiveShadow = true; }
            out.push(mesh);
        }
        return out;
    }
}

// 정점 색 + 구부러짐 없는 간단 상자 기하(소품·터렛 부품용)
export function boxGeo(w, h, d, x, y, z, col) {
    const g = new THREE.BoxGeometry(w, h, d);
    g.translate(x || 0, y || 0, z || 0);
    return paint(g, col);
}
export function cylGeo(rt, rb, h, seg, x, y, z, col, rx, rz) {
    const g = new THREE.CylinderGeometry(rt, rb, h, seg || 10);
    if (rx) g.rotateX(rx);
    if (rz) g.rotateZ(rz);
    g.translate(x || 0, y || 0, z || 0);
    return paint(g, col);
}
export function sphGeo(r, x, y, z, col, ws, hs) {
    const g = new THREE.SphereGeometry(r, ws || 10, hs || 8);
    g.translate(x || 0, y || 0, z || 0);
    return paint(g, col);
}
export function paint(g, col) {
    g = g.index ? g.toNonIndexed() : g;
    const n = g.attributes.position.count, c = new Float32Array(n * 3);
    const cc = new THREE.Color(col == null ? 0xffffff : col);
    for (let i = 0; i < n; i++) { c[i * 3] = cc.r; c[i * 3 + 1] = cc.g; c[i * 3 + 2] = cc.b; }
    g.setAttribute('color', new THREE.BufferAttribute(c, 3));
    if (g.attributes.uv) g.deleteAttribute('uv');
    return g;
}

// 결정적 난수(그림 전용 — 게임 Math.random 을 건드리지 않음)
export function rng(seed) {
    let s = (seed | 0) % 2147483647; if (s <= 0) s += 2147483646;
    return function () { s = (s * 16807) % 2147483647; return (s - 1) / 2147483646; };
}
