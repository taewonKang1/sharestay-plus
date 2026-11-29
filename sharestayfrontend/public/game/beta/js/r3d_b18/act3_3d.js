// 좀비 하우스 3D — 3부(js/act3.js): 지하 2층 미사일 연구소 · 옥상 발사대(3단계) · 날아가는 미사일(종류마다 모양·궤적·연기) ·
// 만화풍 폭발(불덩이·충격파 고리, 풀) · 무너지는 건물 파편(cannon-es, 처음 무너질 때 불러옴, 몸체 40개까지·4초 뒤 치움) ·
// 둥지 표시(빨간 신호등) · 잔해 더미/부품 상자 · 강 건너 한빛제약 공장(굴뚝 연기) · 미사일 따라가기 카메라 · ICBM 연출(건너뛰기).
// 휴대폰: 정적인 것은 정점 색 한 덩어리, 움직이는 것은 InstancedMesh 몇 개(그리기 호출 ≈10).
import * as THREE from '../vendor/three/three.module.min.js';
import { mergeGeometries } from '../vendor/three/BufferGeometryUtils.js';
import { FH, boxGeo, cylGeo, sphGeo } from './geo3d.js';
import * as T from './tex3d.js';

const DD = window.DD, S = DD.State;
const SMOKE_N = 260, BALL_N = 36, RING_N = 6, MARK_N = 16, PILE_N = 48, DEB_N = 40;
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _s = new THREE.Vector3(), _p = new THREE.Vector3(), _c = new THREE.Color(), _up = new THREE.Vector3(0, 1, 0), _d = new THREE.Vector3();
const rr = Math.random;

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
        this.flame = new THREE.Mesh(new THREE.ConeGeometry(0.1, 0.5, 8).rotateZ(Math.PI / 2).translate(-0.25, 0, 0), new THREE.MeshBasicMaterial({ color: 0xffb040, transparent: true, opacity: 0.9, fog: false, blending: THREE.AdditiveBlending, depthWrite: false }));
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
        this.ring = new THREE.InstancedMesh(new THREE.RingGeometry(0.85, 1, 32).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xfff0c0, transparent: true, opacity: 0.6, fog: false, side: THREE.DoubleSide, depthWrite: false }), RING_N);
        this.ring.instanceMatrix.setUsage(THREE.DynamicDrawUsage); this.ring.frustumCulled = false; this.ring.count = 0;
        this.root.add(this.ring);
        this.rg = [];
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
        B2.on('act3:split', (p) => { if (!p) return; this.puff(p.x, p.z * FH, p.y, 14, 1.2, 0xffffff, 1.0); if (this.cam && this.cam.fid === p.fid) { this.cam.hold = 2.4; this.cam.lx = p.tx; this.cam.lz = p.ty; } });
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
    puff(x, y, z, n, size, col, life, vy) {
        const Q = this.C.Q && this.C.Q.parts != null ? this.C.Q.parts : 1;
        n = Math.max(1, Math.round(n * Math.max(0.4, Q)));
        for (let i = 0; i < n; i++) {
            if (this.sm.length >= SMOKE_N) this.sm.shift();
            this.sm.push({ x: x + (rr() - 0.5) * size, y: y + (rr() - 0.5) * size * 0.5, z: z + (rr() - 0.5) * size, vx: (rr() - 0.5) * size * 1.2, vy: (vy == null ? 0.6 : vy) + rr() * 0.6, vz: (rr() - 0.5) * size * 1.2,
                s: size * (0.5 + rr() * 0.6), t: 0, life: life * (0.7 + rr() * 0.6), c: col, rot: rr() * 6 });
        }
    }
    fireball(x, y, z, r, life, col) { if (this.bl.length >= BALL_N) this.bl.shift(); this.bl.push({ x, y, z, r, t: 0, life, c: col == null ? 0xffb040 : col, vy: r * 0.35 }); }
    shock(x, z, r, life) { if (this.rg.length >= RING_N) this.rg.shift(); this.rg.push({ x, z, r, t: 0, life }); }
    clearFx() { this.sm.length = 0; this.bl.length = 0; this.rg.length = 0; for (const o of this.bodies) this.phys && this.phys.world.removeBody(o.b); this.bodies.length = 0; }
    onBoom(p) {
        if (!p) return;
        const x = p.x, z = p.y, R = p.r || 3;
        if (p.id === 'icbm') {
            // 버섯… 아니고 만화 불꽃 기둥 + 큰 고리 + 하늘을 덮는 불꽃놀이
            for (let i = 0; i < 6; i++) this.fireball(x + (rr() - 0.5) * 8, 2 + i * 4, z + (rr() - 0.5) * 8, 7 + i * 1.5, 2.6 + i * 0.2, i < 2 ? 0xfff0a0 : 0xff9030);
            this.fireball(x, 28, z, 16, 3.2, 0xffd060);
            this.shock(x, z, 60, 2.2); this.shock(x, z, 35, 1.6);
            this.puff(x, 4, z, 40, 10, 0x9a8a7a, 4.5, 2.5);
            for (let i = 0; i < 24; i++) { const a = rr() * 6.28, d = 8 + rr() * 28; this.fireball(x + Math.cos(a) * d, 24 + rr() * 14, z + Math.sin(a) * d, 1.6, 1.4 + rr(), [0xff6ad0, 0x6ad0ff, 0xffe060, 0x8aff6a][i % 4]); }
            if (this.C.fx) this.C.fx.flashLight(x, 20, z, 0xffe0a0, 60, 140, 1.2);
            DD.Bus.emit('act3:flash', { t: 1.2 });
            if (this.cam) this.cam.hold = 3.2;
            return;
        }
        const big = p.id === 'thermo' ? 2.2 : p.id === 'bunker' ? 1.4 : p.small ? 0.55 : 1;
        this.fireball(x, 0.6 * big, z, R * 0.55 * big, 0.9 + big * 0.3, p.id === 'thermo' ? 0xff7020 : 0xffb040);
        this.fireball(x, 1.4 * big, z, R * 0.35 * big, 0.7, 0xfff0a0);
        if (!p.small) this.shock(x, z, R * 2.2 * big, 0.8);
        this.puff(x, 0.8, z, p.small ? 4 : 12 * big, 1.2 * big, 0x8a8478, 2.4, 1.0);
        if (p.id === 'bunker') this.puff(x, 0.5, z, 10, 0.8, 0x6a5a48, 1.6, 3.5);   // 흙기둥
        if (this.C.fx) { this.C.fx.flashLight(x, 3, z, 0xffa040, 30 * big, 22 * big, 0.5); if (Math.hypot(x - S.px, z - S.py) < 30) this.C.fx.boom(x, z, 0.2, Math.min(3, R * 0.4)); }
        const d = Math.hypot(x - S.px, z - S.py);
        if (d < 60 || (this.cam && this.cam.fid === p.fid)) DD.Bus.emit('act3:shake', { t: (p.small ? 0.15 : 0.4) * big * (this.cam ? 1.5 : Math.max(0.3, 1 - d / 60)) });
        if (this.cam && this.cam.fid === p.fid) this.cam.hold = 1.6;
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
        const sp = DD.Act3.launcherSpot();
        if (sp) { const x = sp.x + 0.5, z = sp.y + 0.5, y = 3 * FH + 0.5; this.puff(x, y, z, p.id === 'icbm' ? 24 : 8, p.id === 'icbm' ? 1.4 : 0.6, 0xe8e4dc, 1.8, 0.4); this.fireball(x, y, z, p.id === 'icbm' ? 1.6 : 0.6, 0.35, 0xffd060); }
        if (p.follow || p.id === 'icbm') this.cam = { fid: p.fid, id: p.id, hold: 0, t: 0, lx: 0, ly: 0, lz: 0, done: false };
    }
    camOff() { this.cam = null; this.C.camOverride = null; DD.Bus.emit('act3:cam', { on: false }); }
    updateCam(dt) {
        const c = this.cam; if (!c) return;
        c.t += dt;
        const X = DD.Act3, f = X.flying().find(q => q.fid === c.fid);
        let o = null;
        if (f) {
            const u = Math.min(0.999, f.t / f.dur), p = X.pathAt(f, u), q = X.pathAt(f, Math.min(1, u + 0.02));
            const px = p.x, py = p.z * FH, pz = p.y, dx = q.x - p.x, dy = (q.z - p.z) * FH, dz = q.y - p.y, L = Math.hypot(dx, dy, dz) || 1;
            const back = f.id === 'icbm' ? 7 : 3.2, upk = f.id === 'icbm' ? 2.5 : 1.1;
            let cx = px - dx / L * back, cy = py - dy / L * back + upk, cz = pz - dz / L * back;
            if (f.id === 'icbm' && (u > 0.86 || c.skipped)) { cx = f.tx + 32; cy = 22; cz = f.ty + 32; }   // 떨어지는 순간: 옆에서 크게
            cy = Math.max(cy, 1.2);
            const lx = f.id === 'icbm' && (u > 0.86 || c.skipped) ? f.tx : px, ly = f.id === 'icbm' && (u > 0.86 || c.skipped) ? 6 : py, lz = f.id === 'icbm' && (u > 0.86 || c.skipped) ? f.ty : pz;
            c.lx = lx; c.ly = ly; c.lz = lz; c.cx = cx; c.cy = cy; c.cz = cz;
            o = this.lookAt(cx, cy, cz, lx, ly, lz);
        } else if (c.hold > 0) {
            c.hold -= dt;
            if (c.id !== 'icbm') { c.cx = c.lx + 10; c.cy = 9; c.cz = c.lz + 10; c.ly = 1.5; }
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
        if (!a || isMenu) { this.root.visible = false; if (this.cam) this.camOff(); return; }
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
        // 날아가는 미사일
        const fl = X.flying(), seen = new Set();
        for (const f of fl) {
            seen.add(f.fid);
            let m = this.mobj.get(f.fid);
            if (!m) {
                if (!this.mgeo[f.id]) this.mgeo[f.id] = missileGeo(f.id);
                m = new THREE.Mesh(this.mgeo[f.id], this.nofog); m.frustumCulled = false;
                const fm = this.flame.clone(); fm.scale.setScalar(f.id === 'icbm' ? 4 : f.id === 'rocket' ? 0.8 : 1.2);
                const L = f.id === 'icbm' ? 2.1 : f.id === 'rocket' ? 0.45 : 0.75; fm.position.x = -L; m.add(fm);
                this.root.add(m); this.mobj.set(f.fid, m);
            }
            const u = f.t / f.dur, p = X.pathAt(f, u), q = X.pathAt(f, Math.min(1, u + 0.01));
            m.position.set(p.x, p.z * FH, p.y);
            _d.set(q.x - p.x, (q.z - p.z) * FH, q.y - p.y);
            if (_d.lengthSq() > 1e-8) { _d.normalize(); m.quaternion.setFromUnitVectors(_p.set(1, 0, 0), _d); }
            m.children[0].scale.x = (f.id === 'icbm' ? 4 : 1) * (0.8 + Math.sin(this.t * 40) * 0.2);
            if (rr() < (f.id === 'icbm' ? 1 : 0.7)) this.puff(p.x - _d.x * 0.6, p.z * FH - _d.y * 0.6, p.y - _d.z * 0.6, 1, f.id === 'icbm' ? 1.4 : 0.35, 0xf0ece4, f.id === 'icbm' ? 3.5 : 1.6, 0.1);
        }
        for (const [fid, m] of this.mobj) if (!seen.has(fid)) { this.root.remove(m); this.mobj.delete(fid); }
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
        // 연기
        let n = 0;
        for (let i = this.sm.length - 1; i >= 0; i--) { const s = this.sm[i]; s.t += dt; if (s.t >= s.life) this.sm.splice(i, 1); }
        for (const s of this.sm) {
            s.x += s.vx * dt; s.y += s.vy * dt; s.z += s.vz * dt; s.vx *= 0.97; s.vz *= 0.97;
            const k = s.t / s.life, sc = s.s * (0.6 + k * 1.2) * (k > 0.8 ? (1 - k) / 0.2 : 1);
            _p.set(s.x, s.y, s.z); _q.setFromAxisAngle(_up, s.rot + k); _s.setScalar(Math.max(0.01, sc));
            this.smoke.setMatrixAt(n, _m.compose(_p, _q, _s));
            this.smoke.setColorAt(n, _c.set(s.c).multiplyScalar(nightT > 0.5 ? 0.55 : 1)); n++;
        }
        this.smoke.count = n; this.smoke.instanceMatrix.needsUpdate = true; if (this.smoke.instanceColor) this.smoke.instanceColor.needsUpdate = true;
        n = 0;
        for (let i = this.bl.length - 1; i >= 0; i--) { const b = this.bl[i]; b.t += dt; if (b.t >= b.life) this.bl.splice(i, 1); }
        for (const b of this.bl) {
            const k = b.t / b.life, sc = b.r * (0.3 + Math.sqrt(k) * 0.9) * (k > 0.6 ? Math.max(0.05, (1 - k) / 0.4) : 1);
            _p.set(b.x, b.y + b.vy * b.t, b.z); _s.setScalar(sc);
            this.ball.setMatrixAt(n, _m.compose(_p, _q.identity(), _s));
            this.ball.setColorAt(n, _c.set(b.c).multiplyScalar(1 - k * 0.6)); n++;
        }
        this.ball.count = n; this.ball.instanceMatrix.needsUpdate = true; if (this.ball.instanceColor) this.ball.instanceColor.needsUpdate = true;
        n = 0;
        for (let i = this.rg.length - 1; i >= 0; i--) { const r = this.rg[i]; r.t += dt; if (r.t >= r.life) this.rg.splice(i, 1); }
        for (const r of this.rg) { const k = r.t / r.life; _p.set(r.x, 0.15, r.z); _s.set(r.r * k, 1, r.r * k); this.ring.setMatrixAt(n++, _m.compose(_p, _q.identity(), _s)); }
        this.ring.count = n; this.ring.instanceMatrix.needsUpdate = true;
        this.ring.material.opacity = 0.6;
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
