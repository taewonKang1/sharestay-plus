// 좀비 하우스 3D — 🏙️ 옥상(js/roof.js): 평평한 옥상 바닥·난간(요새 3단계 전), 뚜껑·사다리, 터렛 받침, 기관총 진지(+서치라이트),
// 물탱크 텃밭, 보급 상자(낙하산), 조명탄, 기관총 궤적. 정적인 것은 정점 색 한 덩어리(그리기 1번), 움직이는 것만 따로.
import * as THREE from '../vendor/three/three.module.min.js';
import { mergeGeometries } from '../vendor/three/BufferGeometryUtils.js';
import { FH, RAIL, boxGeo, cylGeo, sphGeo } from './geo3d.js';
import * as T from './tex3d.js';

const DD = window.DD, S = DD.State;
const TR_N = 24;

export class Roof3D {
    constructor(C) {
        this.C = C;
        this.root = new THREE.Group();
        this.root.name = 'roof3d';
        C.scene.add(this.root);
        this.stat = null;
        this.key = '';
        this.mat = T.vcol(0.8, 0.05);
        // 기관총(움직임)
        this.gun = new THREE.Group();
        this.gun.rotation.order = 'YXZ';
        const g = [
            boxGeo(0.42, 0.12, 0.12, 0.05, 0, 0, 0x6a717a),          // 몸통(밝은 총색: 1인칭에서 검은 덩어리로 안 보이게)
            boxGeo(0.3, 0.02, 0.04, 0.08, 0.07, 0, 0x8a929c),         // 위 덮개 줄
            cylGeo(0.026, 0.026, 0.62, 8, 0.56, 0.01, 0, 0x4a5058, 0, Math.PI / 2),   // 총열
            cylGeo(0.045, 0.045, 0.24, 8, 0.36, 0.01, 0, 0x7a828c, 0, Math.PI / 2),   // 총열 덮개
            boxGeo(0.02, 0.05, 0.02, 0.82, 0.05, 0, 0xffd23f),        // 가늠쇠
            boxGeo(0.1, 0.08, 0.2, -0.14, -0.02, 0, 0x5a6068),        // 손잡이 받침
            boxGeo(0.03, 0.12, 0.03, -0.2, -0.06, 0.09, 0x3a3020), boxGeo(0.03, 0.12, 0.03, -0.2, -0.06, -0.09, 0x3a3020),
            boxGeo(0.12, 0.1, 0.14, 0.02, -0.1, 0.12, 0x6b7d4a),       // 탄통
            cylGeo(0.07, 0.085, 0.18, 10, 0.08, 0.02, -0.17, 0x8a929c, 0, Math.PI / 2),   // 서치라이트(왼쪽 옆)
            cylGeo(0.066, 0.066, 0.01, 10, 0.175, 0.02, -0.17, 0xfff6c8, 0, Math.PI / 2)
        ];
        this.gun.add(new THREE.Mesh(mergeGeometries(g), this.mat));
        this.root.add(this.gun);
        // 서치라이트 빛줄기(밤)
        const cone = new THREE.ConeGeometry(2.4, 16, 20, 1, true);
        cone.translate(0, -8, 0); cone.rotateZ(Math.PI / 2);   // 꼭짓점이 원점, +X 로 퍼짐
        this.beam = new THREE.Mesh(cone, new THREE.MeshBasicMaterial({ color: 0xfff0c0, transparent: true, opacity: 0.1, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false }));
        this.beam.position.set(0.18, 0.02, -0.17);
        this.gun.add(this.beam);
        // 보급 상자·조명탄
        this.crateGeo = mergeGeometries([boxGeo(0.46, 0.34, 0.46, 0, 0.17, 0, 0x8a6a3c), boxGeo(0.48, 0.05, 0.1, 0, 0.2, 0, 0x2b6bd6), boxGeo(0.1, 0.05, 0.48, 0, 0.2, 0, 0x2b6bd6)]);
        const ch = new THREE.SphereGeometry(0.75, 12, 6, 0, Math.PI * 2, 0, Math.PI / 2);
        ch.translate(0, 1.15, 0);
        this.chuteGeo = ch;
        this.chuteMat = new THREE.MeshStandardMaterial({ color: 0xf4f0e6, roughness: 0.9, side: THREE.DoubleSide });
        this.crates = [];
        this.flareMat = new THREE.MeshBasicMaterial({ color: 0xff4a2a, fog: false });
        this.glowMat = new THREE.MeshBasicMaterial({ color: 0xff6a3a, transparent: true, opacity: 0.35, depthWrite: false, blending: THREE.AdditiveBlending, fog: false });
        this.flares = [];
        // 기관총 궤적(선분 묶음)
        const tg = new THREE.BufferGeometry();
        tg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(TR_N * 6), 3));
        this.trLine = new THREE.LineSegments(tg, new THREE.LineBasicMaterial({ color: 0xffd27a, transparent: true, opacity: 0.9, fog: false }));
        this.trLine.frustumCulled = false;
        this.root.add(this.trLine);
        this.tr = [];
        DD.Bus.on('roof:mgfire', (p) => this.shot(p));
    }

    // ---------------------------------------------------------------- 정적(공사가 바뀌면 다시)
    build(L, r) {
        if (this.stat) { this.root.remove(this.stat); this.stat.geometry.dispose(); this.stat = null; }
        const tier = DD.Fort ? DD.Fort.tier() : 0;
        const fp = L.fp, y0 = 3 * FH, gs = [];
        const rx0 = fp[0] + 0.5, rz0 = fp[1] + 0.5, rx1 = fp[2] + 0.5, rz1 = fp[3] + 0.5;
        const top = tier >= 3 ? y0 + 0.1 : y0 + 0.01;
        const B = (x0, ya, z0, x1, yb, z1, col) => { if (x1 > x0 && yb > ya && z1 > z0) gs.push(boxGeo(x1 - x0, yb - ya, z1 - z0, (x0 + x1) / 2, (ya + yb) / 2, (z0 + z1) / 2, col)); };
        const hx = L.hatch.x, hz = L.hatch.y;
        if (tier < 3) {
            // 평평한 옥상 바닥(뚜껑 칸은 비움) + 처마 띠 + 난간
            const o = 0.32, X0 = rx0 - 0.1 - o, X1 = rx1 + 0.1 + o, Z0 = rz0 - 0.1 - o, Z1 = rz1 + 0.1 + o, col = 0x8f9294;
            B(X0, y0 - 0.1, Z0, X1, top, hz, col); B(X0, y0 - 0.1, hz + 1, X1, top, Z1, col);
            B(X0, y0 - 0.1, hz, hx, top, hz + 1, col); B(hx + 1, y0 - 0.1, hz, X1, top, hz + 1, col);
            B(X0 - 0.02, y0 - 0.12, Z0 - 0.02, X1 + 0.02, y0 - 0.02, Z0 + 0.04, 0xefece4); B(X0 - 0.02, y0 - 0.12, Z1 - 0.04, X1 + 0.02, y0 - 0.02, Z1 + 0.02, 0xefece4);
            B(X0 - 0.02, y0 - 0.12, Z0, X0 + 0.04, y0 - 0.02, Z1, 0xefece4); B(X1 - 0.04, y0 - 0.12, Z0, X1 + 0.02, y0 - 0.02, Z1, 0xefece4);
            const RH = RAIL * FH, rc = 0x5a5f66, t = 0.025;
            for (const [ax, az, bx, bz] of [[rx0, rz0, rx1, rz0], [rx0, rz1, rx1, rz1], [rx0, rz0, rx0, rz1], [rx1, rz0, rx1, rz1]]) {
                const n = Math.max(1, Math.round(Math.hypot(bx - ax, bz - az)));
                for (let i = 0; i <= n; i++) { const px = ax + (bx - ax) * i / n, pz = az + (bz - az) * i / n; B(px - t, top, pz - t, px + t, top + RH, pz + t, rc); }
                for (const hh of [RH, RH * 0.5]) B(Math.min(ax, bx) - t, top + hh - t, Math.min(az, bz) - t, Math.max(ax, bx) + t, top + hh + t, Math.max(az, bz) + t, rc);
            }
        }
        // 뚜껑 테두리 + 열린 덮개
        const fc = 0x3d4248;
        B(hx + 0.08, top, hz + 0.08, hx + 0.92, top + 0.08, hz + 0.16, fc); B(hx + 0.08, top, hz + 0.84, hx + 0.92, top + 0.08, hz + 0.92, fc);
        B(hx + 0.08, top, hz + 0.16, hx + 0.16, top + 0.08, hz + 0.84, fc); B(hx + 0.84, top, hz + 0.16, hx + 0.92, top + 0.08, hz + 0.84, fc);
        B(hx + 0.16, top + 0.08, hz + 0.84, hx + 0.84, top + 0.7, hz + 0.88, 0x50565c);
        if (tier >= 3) B(hx + 0.16, top - 0.005, hz + 0.16, hx + 0.84, top + 0.004, hz + 0.84, 0x0c0c0c);   // 요새 지붕판 위: 구멍처럼 어둡게
        // 사다리(3층 바닥 → 옥상)
        const lz = hz + 0.5, lc = 0x9aa0a6;
        for (const sx of [-0.2, 0.2]) B(hx + 0.5 + sx - 0.02, 2 * FH, lz + 0.26, hx + 0.5 + sx + 0.02, top + 0.5, lz + 0.3, lc);
        for (let y = 2 * FH + 0.2; y < top + 0.4; y += 0.24) B(hx + 0.3, y, lz + 0.26, hx + 0.7, y + 0.03, lz + 0.3, lc);
        // 터렛 받침
        const ms = (DD.Map.getMounts ? DD.Map.getMounts() : []).filter(m => m.type === 'm_rooftop');
        for (const m of ms) { B(m.x + 0.08, top, m.y + 0.08, m.x + 0.92, top + 0.05, m.y + 0.92, 0x6b7380); B(m.x + 0.12, top + 0.05, m.y + 0.12, m.x + 0.88, top + 0.06, m.y + 0.88, 0xd8b23a); }
        // 기관총 진지: 모래주머니 반원 + 받침대
        this.pivot = null;
        if (this.post) this.post.visible = false;
        if (r.nest) {
            const px = L.nest.x + 0.5, pz = L.nest.y + 0.5, out = L.nest.y === fp[3] - 1 ? 1 : -1;
            for (let i = 0; i < 7; i++) {
                const a = Math.PI * (i / 6), sx = Math.cos(a) * 0.62, sz = Math.sin(a) * 0.62 * out;
                for (let k = 0; k < 2; k++) gs.push(boxGeo(0.3, 0.13, 0.18, px + sx, top + 0.07 + k * 0.13, pz + sz, k ? 0xb59a6a : 0xa48a5c));
            }
            // 높은 받침대(철탑 기둥 + 세 다리) — 아래 마당까지 내리꽂아 쏨
            const post = mergeGeometries([cylGeo(0.05, 0.08, 0.95, 8, px, top + 0.48, pz, 0x4a5058),
                ...[0, 2.09, 4.19].map(t => cylGeo(0.025, 0.03, 0.62, 6, px + Math.cos(t) * 0.16, top + 0.3, pz + Math.sin(t) * 0.16, 0x3d4248))]);
            if (this.post) { this.root.remove(this.post); this.post.geometry.dispose(); }
            this.post = new THREE.Mesh(post, this.mat); this.root.add(this.post);
            gs.push(cylGeo(0.22, 0.26, 0.05, 10, px, top + 0.025, pz, 0x3d4248));
            this.pivot = { x: px, y: top + 1.0, z: pz, out };
        }
        // 물탱크 텃밭
        if (r.tank) {
            const tx = L.tank.x + 0.5, tz = L.tank.y + 0.5;
            for (const [a, b] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) B(tx + a * 0.26 - 0.02, top, tz + b * 0.26 - 0.02, tx + a * 0.26 + 0.02, top + 0.3, tz + b * 0.26 + 0.02, 0x5a5f66);
            gs.push(cylGeo(0.36, 0.36, 0.7, 14, tx, top + 0.65, tz, 0x4f86a8));
            gs.push(cylGeo(0.38, 0.38, 0.04, 14, tx, top + 1.0, tz, 0x3c6884));
            const sx = L.tank.x === fp[0] + 1 ? 1 : -1;
            B(tx + sx * 0.55 - 0.18, top, tz - 0.4, tx + sx * 0.55 + 0.18, top + 0.2, tz + 0.4, 0x6b4a2b);
            for (let i = 0; i < 4; i++) gs.push(sphGeo(0.09, tx + sx * 0.55, top + 0.26, tz - 0.3 + i * 0.2, i % 2 ? 0x4caf50 : 0x6fcf5a, 6, 4));
        }
        if (!gs.length) return;
        this.stat = new THREE.Mesh(mergeGeometries(gs), this.mat);
        this.stat.castShadow = false; this.stat.receiveShadow = true;
        this.root.add(this.stat);
    }

    shot(p) {
        const pv = this.pivot; if (!pv || !p) return;
        const pt = +S.pitch || 0, cp = Math.cos(pt);
        const dx = Math.cos(p.a) * cp, dy = Math.sin(pt), dz = Math.sin(p.a) * cp;
        const gp = this.gun.position, sx = gp.x + dx * 0.85, sy = gp.y + 0.01 + dy * 0.85, sz = gp.z + dz * 0.85;
        if (p.to) {   // 내리꽂는 사격: 총구 → 맞은 좀비 몸통
            const ty = (p.to.fl || 0) * FH + 0.45 * FH;
            this.tr.push({ a: [sx, sy, sz], b: [p.to.x + (Math.random() - 0.5) * 0.2, ty, p.to.y + (Math.random() - 0.5) * 0.2], t: 0 });
        } else {
            const L = Math.max(1, Math.min(40, p.len || 12));
            const l = L * (0.85 + Math.random() * 0.15);
            this.tr.push({ a: [sx, sy, sz], b: [gp.x + dx * l, gp.y + dy * l, gp.z + dz * l], t: 0 });
        }
        if (this.tr.length > TR_N) this.tr.shift();
        this.flashT = 0.05;
    }

    update(dt, nightT) {
        const R = DD.Roof, r = R && R.isOpen() ? R.state() : null, L = r ? R.layout() : null;
        if (!r || !L || !(DD.Map.topFloor && DD.Map.topFloor() >= 3)) { this.root.visible = false; return; }
        this.root.visible = true;
        const key = (S.expansion | 0) + ':' + (DD.Fort ? DD.Fort.tier() : 0) + ':' + R.uiKey() + ':' + JSON.stringify((DD.Map.getMounts() || []).filter(m => m.fl === 3).map(m => m.x + ',' + m.y));
        if (key !== this.key) { this.key = key; this.build(L, r); }
        // 기관총: 잡으면 내 시선, 아니면 바깥쪽을 천천히 훑음
        const pv = this.pivot;
        this.gun.visible = !!pv;
        if (pv) {
            this.gun.position.set(pv.x, pv.y, pv.z);
            let yaw, pitch;
            if (R.manning()) {
                // 1인칭 거치 기관총: 카메라 기준 아래쪽·앞(조준선 아래에 몸통, 총열이 화면 가운데로 뻗음)
                yaw = S.dir || 0; pitch = +S.pitch || 0;
                const cam = this.C.camera;
                this._f = this._f || new THREE.Vector3(); this._u = this._u || new THREE.Vector3(); this._r = this._r || new THREE.Vector3();
                this._f.set(0, 0, -1).applyQuaternion(cam.quaternion); this._u.set(0, 1, 0).applyQuaternion(cam.quaternion); this._r.set(1, 0, 0).applyQuaternion(cam.quaternion);
                this.gun.position.copy(cam.position).addScaledVector(this._f, 0.34).addScaledVector(this._u, -0.27).addScaledVector(this._r, 0.06);
            } else { this.idle = (this.idle || 0) + dt * 0.4; yaw = (pv.out > 0 ? Math.PI / 2 : -Math.PI / 2) + Math.sin(this.idle) * 0.9; pitch = -0.2; }
            this.gun.rotation.set(0, -yaw, pitch, 'YXZ');
            this.post.visible = !R.manning();
            this.beam.visible = nightT > 0.3;
            this.beam.material.opacity = 0.09 * nightT * (R.manning() ? 1.3 : 0.8);
        }
        // 궤적
        const pos = this.trLine.geometry.attributes.position, arr = pos.array;
        let n = 0;
        for (let i = this.tr.length - 1; i >= 0; i--) { const q = this.tr[i]; q.t += dt; if (q.t > 0.06) this.tr.splice(i, 1); }
        for (const q of this.tr) { arr.set(q.a, n * 6); arr.set(q.b, n * 6 + 3); n++; }
        for (let i = n * 6; i < TR_N * 6; i++) arr[i] = 0;
        pos.needsUpdate = true;
        this.trLine.visible = n > 0;
        // 보급 상자(낙하산)
        const cs = R.crates();
        while (this.crates.length < cs.length) {
            const g = new THREE.Group(), box = new THREE.Mesh(this.crateGeo, this.mat), chute = new THREE.Mesh(this.chuteGeo, this.chuteMat);
            g.add(box, chute); this.root.add(g); this.crates.push({ g, chute });
        }
        for (let i = 0; i < this.crates.length; i++) {
            const o = this.crates[i], c = cs[i];
            o.g.visible = !!c; if (!c) continue;
            const air = c.alt > 3.001;
            o.g.position.set(c.x, c.alt * FH + (DD.Fort && DD.Fort.tier() >= 3 ? 0.1 : 0.01), c.y);
            o.chute.visible = air;
            o.g.rotation.y = air ? Math.sin(performance.now() / 700 + i) * 0.2 : 0.3;
        }
        // 조명탄: 위로 솟았다가 천천히 떨어지며 빨갛게 빛남
        const fs = R.flares();
        while (this.flares.length < fs.length) {
            const g = new THREE.Group();
            g.add(new THREE.Mesh(new THREE.SphereGeometry(0.08, 8, 6), this.flareMat), new THREE.Mesh(new THREE.SphereGeometry(0.5, 10, 8), this.glowMat));
            this.root.add(g); this.flares.push(g);
        }
        for (let i = 0; i < this.flares.length; i++) {
            const g = this.flares[i], f = fs[i];
            g.visible = !!f; if (!f) continue;
            const up = Math.min(1, f.t / 1.2), h = 3 * FH + 0.6 + up * 9 - Math.max(0, f.t - 1.2) * 0.8;
            g.position.set(f.x + f.t * 0.15, h, f.y);
            g.children[1].scale.setScalar(1 + Math.sin(f.t * 30) * 0.15 + (f.t > 1.2 ? 1.2 : 0));
        }
    }
}
