// 좀비 하우스 3D — 효과: 입자(피·흙·연기·불꽃), 폭발 불덩이, 번개, 바닥 자국(데칼), 총알 궤적, 투사체(유도 미사일·바나나·점액·수류탄) 와 꼬리
// 입자는 THREE.Points 두 개(보통·더하기 섞기) — 몇 개든 그리기 호출 2. 데칼은 InstancedMesh 하나.
import * as THREE from '../vendor/three/three.module.min.js';
import { FH, zH } from './geo3d.js';
import * as T from './tex3d.js';
import { mergeGeometries } from '../vendor/three/BufferGeometryUtils.js';
import { boxGeo, cylGeo, sphGeo, paint } from './geo3d.js';

const DD = window.DD;
const S = DD.State;
const TAU = Math.PI * 2;
const MAXP = 900;
function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }
let seed = 1234567;
function rr() { seed ^= seed << 13; seed ^= seed >>> 17; seed ^= seed << 5; return (seed >>> 0) / 4294967296; }

// 점 입자 셰이더: 크기는 거리 감쇠, 색·투명도는 정점마다
function pointsMat(additive, tex) {
    return new THREE.ShaderMaterial({
        uniforms: { map: { value: tex }, scale: { value: 400 }, fogColor: { value: new THREE.Color() }, fogNear: { value: 10 }, fogFar: { value: 100 } },
        vertexShader: [
            'attribute float size; attribute vec4 rgba; varying vec4 vC; varying float vFog;',
            'uniform float scale;',
            'void main(){ vC = rgba; vec4 mv = modelViewMatrix * vec4(position,1.0); gl_PointSize = size * scale / max(0.1, -mv.z); gl_Position = projectionMatrix * mv; vFog = -mv.z; }'
        ].join('\n'),
        fragmentShader: [
            'uniform sampler2D map; uniform vec3 fogColor; uniform float fogNear; uniform float fogFar; varying vec4 vC; varying float vFog;',
            'void main(){ vec4 t = texture2D(map, gl_PointCoord); float f = smoothstep(fogNear, fogFar, vFog);',
            additive ? ' gl_FragColor = vec4(vC.rgb * t.a * vC.a * (1.0 - f), 1.0);' : ' gl_FragColor = vec4(mix(vC.rgb, fogColor, f), t.a * vC.a); if (gl_FragColor.a < 0.01) discard;',
            '}'
        ].join('\n'),
        transparent: true, depthWrite: false,
        blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending
    });
}

class PointPool {
    constructor(scene, additive, tex) {
        this.n = 0;
        this.pos = new Float32Array(MAXP * 3);
        this.col = new Float32Array(MAXP * 4);
        this.size = new Float32Array(MAXP);
        const g = new THREE.BufferGeometry();
        this.aPos = new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage);
        this.aCol = new THREE.BufferAttribute(this.col, 4).setUsage(THREE.DynamicDrawUsage);
        this.aSize = new THREE.BufferAttribute(this.size, 1).setUsage(THREE.DynamicDrawUsage);
        g.setAttribute('position', this.aPos); g.setAttribute('rgba', this.aCol); g.setAttribute('size', this.aSize);
        g.setDrawRange(0, 0);
        this.mat = pointsMat(additive, tex);
        this.obj = new THREE.Points(g, this.mat);
        this.obj.frustumCulled = false;
        this.obj.renderOrder = additive ? 6 : 5;
        this.g = g;
        scene.add(this.obj);
    }
    begin() { this.n = 0; }
    push(x, y, z, size, r, g, b, a) {
        if (this.n >= MAXP) return;
        const i = this.n++;
        this.pos[i * 3] = x; this.pos[i * 3 + 1] = y; this.pos[i * 3 + 2] = z;
        this.col[i * 4] = r; this.col[i * 4 + 1] = g; this.col[i * 4 + 2] = b; this.col[i * 4 + 3] = a;
        this.size[i] = size;
    }
    end(C) {
        this.g.setDrawRange(0, this.n);
        this.aPos.needsUpdate = true; this.aCol.needsUpdate = true; this.aSize.needsUpdate = true;
        this.aPos.clearUpdateRanges(); this.aPos.addUpdateRange(0, this.n * 3);
        this.aCol.clearUpdateRanges(); this.aCol.addUpdateRange(0, this.n * 4);
        this.aSize.clearUpdateRanges(); this.aSize.addUpdateRange(0, this.n);
        const u = this.mat.uniforms;
        // 화면 높이(픽셀)·시야 → 크기 1 이 거리 1 에서 몇 픽셀인가
        const h = C.renderer.domElement.height;
        u.scale.value = h / (2 * Math.tan(C.camera.fov * Math.PI / 360));
        u.fogColor.value.copy(C.scene.fog.color); u.fogNear.value = C.scene.fog.near; u.fogFar.value = C.scene.fog.far;
        this.obj.visible = this.n > 0;
    }
}

export class Effects {
    constructor(C) {
        this.C = C;
        const scene = C.scene;
        this.parts = [];
        this.soft = new PointPool(scene, false, T.softDot());
        this.glow = new PointPool(scene, true, T.softDot());
        this.flashTex = T.flashTex();
        // 데칼
        const dg = new THREE.PlaneGeometry(1, 1); dg.rotateX(-Math.PI / 2);
        this.decalMax = 64;
        this.decal = new THREE.InstancedMesh(dg, new THREE.MeshBasicMaterial({ map: T.splatTex('blood'), transparent: true, depthWrite: false, opacity: 0.85,
            polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, fog: true }), this.decalMax);
        this.decal.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
        this.decal.count = 0; this.decal.frustumCulled = false; this.decal.renderOrder = 2;
        this.decal.setColorAt(0, new THREE.Color(1, 1, 1));
        scene.add(this.decal);
        this.decals = [];
        // 총알 궤적·번개(선)
        this.lineMax = 160;
        this.linePos = new Float32Array(this.lineMax * 6);
        this.lineCol = new Float32Array(this.lineMax * 6);
        const lg = new THREE.BufferGeometry();
        lg.setAttribute('position', new THREE.BufferAttribute(this.linePos, 3).setUsage(THREE.DynamicDrawUsage));
        lg.setAttribute('color', new THREE.BufferAttribute(this.lineCol, 3).setUsage(THREE.DynamicDrawUsage));
        this.lines = new THREE.LineSegments(lg, new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
        this.lines.frustumCulled = false; this.lines.renderOrder = 7;
        scene.add(this.lines);
        this.tracers = [];
        this.bolts = [];
        // 투사체 모양(공유 기하, 정점 색)
        this.projMeshes = new Map();
        this.projGeo = this.makeProjGeos();
        this.projMat = T.vcol(0.5, 0.2, { emissive: 0x000000 });
        this.glowMat = new THREE.MeshBasicMaterial({ color: 0x9cff5a, transparent: true, opacity: 0.85 });
        this.muzzleT = 0;
        this.lightT = [0, 0];
        this.bindEvents();
    }

    makeProjGeos() {
        // 유도 미사일: 몸통 + 머리 + 날개 4 (+Z 가 앞)
        const rk = [];
        rk.push(cylGeo(0.035, 0.035, 0.34, 8, 0, 0, 0, 0xd8d8d0, Math.PI / 2));
        rk.push(cylGeo(0.0, 0.035, 0.09, 8, 0, 0, 0.215, 0xc8302a, Math.PI / 2));
        for (let i = 0; i < 4; i++) {
            const f = boxGeo(0.006, 0.07, 0.08, 0, 0.045, -0.13, 0x404448);
            f.rotateZ(i * Math.PI / 2);
            rk.push(f);
        }
        rk.push(cylGeo(0.03, 0.02, 0.03, 8, 0, 0, -0.185, 0x303030, Math.PI / 2));
        // RPG-7 PG-7 로켓(바나나 캐논 자리): 올리브색 탄두 + 몸통 + 꼬리 날개
        const ban = [];
        ban.push(cylGeo(0.02, 0.02, 0.16, 10, 0, 0, -0.02, 0x4a5a32, Math.PI / 2));
        ban.push(cylGeo(0.05, 0.028, 0.08, 12, 0, 0, 0.1, 0x55663a, Math.PI / 2));
        ban.push(cylGeo(0.03, 0.05, 0.1, 12, 0, 0, 0.19, 0x55663a, Math.PI / 2));
        ban.push(cylGeo(0.004, 0.03, 0.08, 10, 0, 0, 0.28, 0x4a5a32, Math.PI / 2));
        for (let i = 0; i < 4; i++) { const f = boxGeo(0.004, 0.06, 0.05, 0, 0.035, -0.12, 0x3a3a34); f.rotateZ(i * Math.PI / 2 + 0.4); ban.push(f); }
        const sl = [sphGeo(0.07, 0, 0, 0, 0x8fe04a, 10, 8)];
        const gr = [sphGeo(0.06, 0, 0, 0, 0x3d4a2a, 10, 8), cylGeo(0.02, 0.02, 0.04, 6, 0, 0.065, 0, 0x888888)];
        // ⭐ M32 40mm 유탄: 황동 탄피 바닥 + 올리브색 둥근 탄두(+Z 가 앞)
        const g40 = [cylGeo(0.034, 0.034, 0.05, 12, 0, 0, -0.03, 0xb8963a, Math.PI / 2), cylGeo(0.036, 0.036, 0.012, 12, 0, 0, -0.06, 0x8a6e2a, Math.PI / 2),
            cylGeo(0.034, 0.034, 0.04, 12, 0, 0, 0.015, 0x5a6438, Math.PI / 2), sphGeo(0.034, 0, 0, 0.035, 0x5a6438, 12, 8), cylGeo(0.036, 0.036, 0.008, 12, 0, 0, 0.0, 0xd8c040, Math.PI / 2)];
        return { rocket: mergeGeometries(rk), banana: mergeGeometries(ban), slime: mergeGeometries(sl), grenade: mergeGeometries(gr), g40: mergeGeometries(g40) };
    }

    // ---------------------------------------------------------------- 사건 → 효과
    bindEvents() {
        const B = DD.Bus;
        const zById = (id) => { for (const z of (S.zombies || [])) if (z.id === id) return z; return null; };
        B.on('zombie:spawn', (p) => { if (!p) return; this.burst(p.x, p.y, 0.02, 12, [96, 72, 44], 1.4, 0.06, false, p.fl | 0); this.addDecal(p.x, p.y, 0.5, 0x2a1c10, 3, p.fl | 0); });
        B.on('zombie:hit', (p) => { const z = p && zById(p.id); if (z) this.burst(z.x, z.y + 0, zH(z) * 0.6 + (z.climbZ || 0), 5, [120, 20, 16], 1.5, 0.05, false, z.fl | 0); });
        B.on('zombie:killed', (p) => {
            if (!p) return;
            const big = !!p.boss, kf = p.fl | 0;
            this.burst(p.x, p.y, 0.45, big ? 40 : 18, [110, 18, 14], big ? 3.2 : 2.2, 0.07, false, kf);
            this.burst(p.x, p.y, 0.3, big ? 12 : 5, [150, 150, 140], 0.8, 0.4, true, kf);
            this.addDecal(p.x, p.y, big ? 1.6 : 0.9, 0x5a0c08, 9, kf);
        });
        B.on('weapon:hit', (p) => {
            if (!p || p.x == null) return;
            const z = zById(p.zid), fl = z ? (z.fl | 0) : 0, base = z ? (z.climbZ || 0) : 0;
            if (p.head) this.burst(p.x, p.y, (z ? zH(z) * 0.9 : 0.55) + base, 9, [150, 16, 12], 1.6, 0.05, false, fl);
            else this.burst(p.x, p.y, 0.4 + base, 4, [130, 16, 12], 1.2, 0.05, false, fl);
        });
        // 좀비가 벽·문·창을 칠 때: 친 좀비 쪽 벽 면에 파편 + 먼지(예전: 구간 칸 중 '플레이어에게 가장 가까운' 칸 가운데, 판 속에 묻혀 안 보임)
        B.on('house:hit', (p) => {
            if (!p || p.segId === 'heart' || p.x == null) return;
            const zx = p.zx != null ? p.zx : p.x, zy = p.zy != null ? p.zy : p.y;
            let nx = zx - p.x, ny = zy - p.y;
            if (Math.abs(nx) >= Math.abs(ny)) { nx = Math.sign(nx) || 1; ny = 0; } else { ny = Math.sign(ny) || 1; nx = 0; }
            const k = 0.1 + 0.04, along = clamp((nx ? zy - p.y : zx - p.x), -0.4, 0.4);
            const hx = p.x + nx * k + (nx ? 0 : along), hy = p.y + ny * k + (ny ? 0 : along);
            const rf = S.reinforce || 'r_wood';
            const col = rf === 'r_steel' || rf === 'r_titanium' ? [150, 155, 165] : rf === 'r_brick' ? [150, 120, 100] : [150, 105, 60];
            const big = p.damage >= 20 ? 1.5 : 1;
            this.burst(hx, hy, 0.42, Math.round(8 * big), col, 1.8 * big, 0.05, false, 0, nx, ny);
            this.burst(hx, hy, 0.3, 2, [150, 140, 125], 0.6, 0.35, true, 0, nx, ny);
        });
        B.on('segment:broken', (p) => {
            const seg = this.seg(p); if (!seg) return;
            for (const c of seg.cells) { this.burst(c[0] + 0.5, c[1] + 0.5, 0.4, 14, [140, 100, 60], 2.6, 0.07, false, 0); this.burst(c[0] + 0.5, c[1] + 0.5, 0.3, 6, [170, 165, 155], 1.2, 0.5, true, 0); }
        });
        B.on('boss:slam', (p) => {
            if (!p) return;
            this.burst(p.x, p.y, 0.05, 26, [110, 86, 60], 3.5, 0.08, false, p.fl | 0);
            this.burst(p.x, p.y, 0.1, 10, [150, 140, 120], 1.5, 0.6, true, p.fl | 0);
            this.addDecal(p.x, p.y, Math.min(2.5, p.r || 1.5) * 1.2, 0x2a2016, 4, p.fl | 0, 'scorch');
        });
        B.on('zombie:splat', (p) => {
            if (!p) return;
            this.burst(p.x, p.y, 0.4, 30, [150, 230, 60], 3.0, 0.08, false, p.fl | 0);
            this.addDecal(p.x, p.y, Math.min(2, p.r || 1.2) * 1.4, 0x6ec828, 6, p.fl | 0);
        });
        B.on('zombie:spit', (p) => { if (p) { const z = zById(p.id); this.burst(p.x, p.y, 0.5, 5, [120, 230, 90], 1.0, 0.05, false, z ? (z.fl | 0) : 0); } });
        B.on('zombie:climb', (p) => { if (p) this.burst(p.x, p.y, 0.05, 6, [150, 120, 90], 1.0, 0.3, true, p.fl | 0); });
        B.on('weapon:fired', (p) => { this.muzzleT = 0.06; this.playerShot(p); });
        B.on('missile:explode', (p) => { if (p) this.boom(p.x, p.y, p.z, p.r || 1.2); });
        B.on('vault:zap', (p) => { if (p) for (let i = 0; i < 3; i++) this.bolt(p.x, p.y, (p.fl | 0) + 0.9, p.x + (rr() - 0.5) * 2, p.y + (rr() - 0.5) * 2, (p.fl | 0) + 0.2); });
        B.on('gate:hit', (p) => { if (p) this.burst(p.x, p.y, 0.4, 4, [200, 200, 210], 1.4, 0.04, false, p.fl | 0); });
        B.on('gate:broken', (p) => { if (p) this.burst(p.x, p.y, 0.4, 18, [120, 125, 135], 2.2, 0.06, false, p.fl | 0); });
        B.on('day:start', () => { this.decals.length = 0; });
        // ⭐ 전설 무기: 테슬라 연쇄 번개, AA-12 불붙은 좀비
        B.on('weapon:chain', (p) => { if (p && p.segs) for (const q of p.segs) { this.bolt(q[0], q[1], q[2], q[3], q[4], q[5]); this.burst(q[3], q[4], q[5] - Math.floor(q[5]), 4, [150, 200, 255], 1.4, 0.04, false, Math.floor(q[5])); } });
        B.on('zombie:burn', (p) => { if (p) this.flame(p.x, p.y, (p.fl | 0) + (p.z || 0), 3); });
        // ⭐ 전설 파츠: 고폭탄 작은 폭발, 옮겨 붙는 불길
        B.on('weapon:pop', (p) => { if (!p) return; if (p.r >= 1.5) this.boom(p.x, p.y, (p.fl | 0) + (p.z || 0) * 0.5, p.r * 0.7); else { this.burst(p.x, p.y, p.z || 0.4, 6, [255, 170, 60], 2.2, 0.06, false, p.fl | 0); this.parts.push({ x: p.x, y: p.y, z: ((p.fl | 0) + (p.z || 0.4)) * FH, vx: 0, vy: 0, vz: 0.2, floor: -99, life: 0.2, t: 0, r: 1, g: 0.7, b: 0.3, size: 0.7 * p.r, puff: true, add: true, grow: 2 }); } });
        B.on('weapon:chain', (p) => { if (p && p.fire) { const f = p.fire; for (let i = 0; i <= 4; i++) this.flame(f[0] + (f[2] - f[0]) * i / 4, f[1] + (f[3] - f[1]) * i / 4, f[4], 1); } });
    }
    seg(p) { if (!p) return null; for (const s of (S.segments || [])) if (s.id === p.id) return s; return null; }
    segCell(p) {
        const s = this.seg(p); if (!s) return null;
        let best = s.cells[0], bd = 1e9;
        for (const c of s.cells) { const d = Math.hypot(c[0] + 0.5 - S.px, c[1] + 0.5 - S.py); if (d < bd) { bd = d; best = c; } }
        return [best[0] + 0.5, best[1] + 0.5];
    }

    // 플레이어 총알 궤적: 총구에서 조준 방향으로(맞은 곳 또는 사거리)
    playerShot(p) {
        const gid = p && p.gid;
        if (gid === 'g_rocket' || gid === 'g_m32') return;
        if (gid === 'g_tesla' || gid === 'g_aa12' || gid === 'g_barrett' || gid === 'g_minigun') { this.legendShot(gid, (p && p.len) || 12); return; }
        const C = this.C, cam = C.camera;
        const dir = new THREE.Vector3(0, 0, -1).applyQuaternion(cam.quaternion);
        const start = cam.position.clone().addScaledVector(dir, 0.5);
        start.y -= 0.12;
        const right = new THREE.Vector3(1, 0, 0).applyQuaternion(cam.quaternion);
        start.addScaledVector(right, 0.1);
        const n = gid === 'g_shotgun' ? 5 : 1;
        for (let i = 0; i < n; i++) {
            const d = dir.clone();
            if (n > 1) { d.x += (rr() - 0.5) * 0.08; d.y += (rr() - 0.5) * 0.06; d.z += (rr() - 0.5) * 0.08; d.normalize(); }
            const len = 6 + rr() * 10;
            const end = start.clone().addScaledVector(d, len);
            this.tracers.push({ a: start.clone().addScaledVector(d, 0.6 + rr()), b: end, t: 0, life: 0.06, r: 1, g: 0.85, bl: 0.5 });
        }
    }

    // ⭐ 전설 무기 총알 그림: 미니건 붉은 예광탄, 바렛 굵고 긴 궤적 + 총구 폭풍, AA-12 불꽃 원뿔, 테슬라 파란 빔 + 방전
    legendShot(gid, len) {
        const C = this.C, cam = C.camera;
        const dir = new THREE.Vector3(0, 0, -1).applyQuaternion(cam.quaternion);
        const right = new THREE.Vector3(1, 0, 0).applyQuaternion(cam.quaternion);
        const start = cam.position.clone().addScaledVector(dir, 0.5).addScaledVector(right, 0.1);
        start.y -= 0.12;
        const L = Math.max(1, Math.min(26, len));
        if (gid === 'g_minigun') {
            const d = dir.clone(); d.x += (rr() - 0.5) * 0.03; d.y += (rr() - 0.5) * 0.03; d.z += (rr() - 0.5) * 0.03; d.normalize();
            const a = start.clone().addScaledVector(d, 0.4 + rr() * 2);
            this.tracers.push({ a, b: a.clone().addScaledVector(d, 2.5 + rr() * 2), t: 0, life: 0.05, r: 1, g: 0.45, bl: 0.2 });
        } else if (gid === 'g_barrett') {
            const up = new THREE.Vector3(0, 1, 0).applyQuaternion(cam.quaternion);
            for (let i = 0; i < 3; i++) {
                const o = (i - 1) * 0.012;
                const a = start.clone().addScaledVector(right, o).addScaledVector(up, o * 0.5).addScaledVector(dir, 0.3);
                this.tracers.push({ a, b: cam.position.clone().addScaledVector(dir, L), t: 0, life: 0.18, r: 1, g: 0.95, bl: 0.8 });
            }
            const m = start.clone().addScaledVector(dir, 0.6);
            this.parts.push({ x: m.x, y: m.z, z: m.y, vx: 0, vy: 0, vz: 0, floor: -99, life: 0.12, t: 0, r: 1, g: 0.8, b: 0.45, size: 0.9, puff: true, add: true, grow: 3 });
            for (let i = 0; i < 6; i++) { const a = rr() * TAU; this.parts.push({ x: m.x + right.x * Math.cos(a) * 0.2, y: m.z + right.z * Math.cos(a) * 0.2, z: m.y + Math.sin(a) * 0.15, vx: right.x * Math.cos(a) * 1.2, vy: right.z * Math.cos(a) * 1.2, vz: Math.sin(a) * 0.8, floor: -99, life: 0.7, t: 0, r: 0.75, g: 0.73, b: 0.7, size: 0.35, puff: true, add: false }); }
        } else if (gid === 'g_aa12') {
            for (let i = 0; i < 12; i++) {
                const d = dir.clone(); d.x += (rr() - 0.5) * 0.16; d.y += (rr() - 0.5) * 0.1; d.z += (rr() - 0.5) * 0.16; d.normalize();
                const sp = 6 + rr() * 6, a = start.clone().addScaledVector(d, 0.3);
                this.parts.push({ x: a.x, y: a.z, z: a.y, vx: d.x * sp, vy: d.z * sp, vz: d.y * sp + 0.3, floor: -99, life: 0.25 + rr() * 0.25, t: 0,
                    r: 1, g: 0.45 + rr() * 0.3, b: 0.12, size: 0.22 + rr() * 0.2, puff: true, add: true, grow: 2.2 });
            }
            for (let i = 0; i < 5; i++) {
                const d = dir.clone(); d.x += (rr() - 0.5) * 0.1; d.y += (rr() - 0.5) * 0.07; d.z += (rr() - 0.5) * 0.1; d.normalize();
                const a = start.clone().addScaledVector(d, 0.5 + rr());
                this.tracers.push({ a, b: a.clone().addScaledVector(d, 3 + rr() * 4), t: 0, life: 0.08, r: 1, g: 0.55, bl: 0.15 });
            }
        } else if (gid === 'g_tesla') {
            const end = cam.position.clone().addScaledVector(dir, L);
            for (let i = 0; i < 3; i++) this.tracers.push({ a: start.clone().addScaledVector(dir, 0.3), b: end.clone().addScaledVector(right, (rr() - 0.5) * 0.05), t: 0, life: 0.14, r: 0.45, g: 0.75, bl: 1 });
            // 빔을 따라 지글거리는 번개(세계 좌표: x, 높이/FH, y)
            const N = Math.max(1, Math.min(4, Math.round(L / 5)));
            for (let i = 0; i < N; i++) {
                const a = start.clone().lerp(end, i / N), b = start.clone().lerp(end, (i + 1) / N);
                this.bolt(a.x, a.z, a.y / FH, b.x, b.z, b.y / FH);
            }
            this.flashLight(end.x, end.y, end.z, 0x80b0ff, 14, 6, 0.15);
        }
    }
    // 불꽃(AA-12 용의 숨결에 탄 좀비): 위로 오르는 주황 불꽃 몇 개
    flame(x, y, zf, n) {
        if (this.parts.length > 700) return;
        for (let i = 0; i < n; i++) {
            this.parts.push({ x: x + (rr() - 0.5) * 0.35, y: y + (rr() - 0.5) * 0.35, z: (zf + 0.15 + rr() * 0.45) * FH, vx: (rr() - 0.5) * 0.2, vy: (rr() - 0.5) * 0.2, vz: 0.9 + rr() * 0.6,
                floor: -99, life: 0.35 + rr() * 0.3, t: 0, r: 1, g: 0.42 + rr() * 0.3, b: 0.1, size: 0.18 + rr() * 0.14, puff: true, add: true, grow: 0.6 });
        }
        if (rr() < 0.4) this.parts.push({ x, y, z: (zf + 0.6) * FH, vx: 0, vy: 0, vz: 0.6, floor: -99, life: 0.8, t: 0, r: 0.25, g: 0.23, b: 0.22, size: 0.25, puff: true, add: false });
    }

    // ---------------------------------------------------------------- 공개
    // (x, y) 칸 좌표, z 는 그 층 바닥 위 높이(층 단위), fl 은 층
    // bx·by: 있으면 그쪽 반평면으로만 튐(벽에서 튀어나오는 파편)
    burst(x, y, z, n, col, spd, size, puff, fl, bx, by) {
        if (this.parts.length > 700) return;
        n = Math.max(1, Math.round(n * (this.C.Q.parts || 1)));
        for (let i = 0; i < n; i++) {
            const a = rr() * TAU, s = spd * (0.3 + rr() * 0.7);
            let vx = Math.cos(a), vy = Math.sin(a);
            if (bx || by) { const dp = vx * bx + vy * by; if (dp < 0.2) { vx -= bx * (dp - 0.6); vy -= by * (dp - 0.6); } }
            this.parts.push({
                x, y, z: ((fl | 0) + z) * FH,
                vx: vx * s * (puff ? 0.25 : 0.5), vy: vy * s * (puff ? 0.25 : 0.5),
                vz: (puff ? 0.3 + rr() * 0.3 : 0.6 + rr() * s * 0.8) * FH * 0.8,
                floor: (fl | 0) * FH,
                life: puff ? 0.9 + rr() * 0.5 : 0.45 + rr() * 0.4, t: 0,
                r: col[0] / 255, g: col[1] / 255, b: col[2] / 255,
                size: size * 1.6 * (puff ? 0.6 + rr() * 0.4 : 0.6 + rr() * 0.7), puff: !!puff, add: false
            });
        }
    }
    addDecal(x, y, r, color, life, fl, kind) {
        if (this.decals.length >= this.decalMax) this.decals.shift();
        this.decals.push({ x, y, r, c: new THREE.Color(color), t: 0, life, fl: fl | 0, rot: rr() * TAU });
    }
    boom(x, y, zf, r) {
        // zf: 층 단위 절대 높이
        const fl = Math.floor(zf || 0), z = (zf || 0) - fl;
        this.burst(x, y, z, 16, [255, 170, 60], 3.2, 0.09, false, fl);
        this.burst(x, y, z, 10, [70, 66, 60], 1.4, 0.7, true, fl);
        this.parts.push({ x, y, z: (zf || 0) * FH + 0.1, vx: 0, vy: 0, vz: 0.4, floor: -99, life: 0.35, t: 0, r: 1, g: 0.75, b: 0.35, size: 1.6 * (r || 1.2), puff: true, add: true, grow: 2.2 });
        this.addDecal(x, y, (r || 1.2) * 1.3, 0x1a1612, 6, fl, 'scorch');
        this.flashLight(x, (zf || 0) * FH + 0.4, y, 0xffa040, 22, 9, 0.35);
    }
    bolt(x0, y0, z0, x1, y1, z1) {
        this.bolts.push({ x0, y0, z0: z0 * FH, x1, y1, z1: z1 * FH, t: 0, life: 0.12, seed: (rr() * 1e6) | 0 });
    }
    flashLight(x, y, z, col, inten, dist, life) {
        if ((this.C.Q.lights || 0) < 1) return;
        const k = this.lightT[0] <= this.lightT[1] ? 0 : 1;
        const L = this.C.pool[1 + k];
        L.position.set(x, y, z); L.color.setHex(col); L.distance = dist; L.userData.i0 = inten; L.intensity = inten;
        this.lightT[k] = life; L.userData.life = life;
    }

    // ---------------------------------------------------------------- 시뮬레이션 스텝(입자 물리)
    step(dt) {
        let n = 0;
        const P = this.parts;
        for (let i = 0; i < P.length; i++) {
            const q = P[i];
            q.t += dt;
            if (q.t >= q.life) continue;
            P[n++] = q;
            q.x += q.vx * dt; q.y += q.vy * dt; q.z += q.vz * dt;
            if (q.puff) q.vz *= (1 - dt * 1.5);
            else {
                q.vz -= 9 * dt;
                if (q.z < q.floor + 0.02) { q.z = q.floor + 0.02; q.vz = -q.vz * 0.3; q.vx *= 0.6; q.vy *= 0.6; }
            }
        }
        P.length = n;
        let dn = 0;
        for (const d of this.decals) { d.t += dt; if (d.t < d.life) this.decals[dn++] = d; }
        this.decals.length = dn;
        for (const t of this.tracers) t.t += dt;
        this.tracers = this.tracers.filter(t => t.t < t.life);
        for (const b of this.bolts) b.t += dt;
        this.bolts = this.bolts.filter(b => b.t < b.life);
        this.muzzleT = Math.max(0, this.muzzleT - dt);
        for (let k = 0; k < 2; k++) {
            if (this.lightT[k] > 0) {
                this.lightT[k] -= dt;
                const L = this.C.pool[1 + k];
                L.intensity = this.lightT[k] > 0 ? L.userData.i0 * (this.lightT[k] / L.userData.life) : 0;
            }
        }
        // 투사체 꼬리 연기(스텝마다: 배속과 무관하게 같은 밀도)
        for (const p of (S.projectiles || [])) {
            if (p.kind === 'slime') continue;
            if (p.owner === 'player' && p.homing && (p.age || 0) < 0.2) continue;   // 화면 속 발사관에서 나오는 동안(그림 보정 중)은 연기 없음
            if (rr() < 0.6) {
                const pz = p.homing ? p.z : (p.fl | 0) + 0.32;
                this.parts.push({ x: p.x - p.vx * 0.02, y: p.y - p.vy * 0.02, z: pz * FH, vx: 0, vy: 0, vz: 0.15, floor: -99, life: 0.55, t: 0,
                    r: 0.62, g: 0.62, b: 0.6, size: 0.16, puff: true, add: false });
                this.parts.push({ x: p.x, y: p.y, z: pz * FH, vx: 0, vy: 0, vz: 0, floor: -99, life: 0.08, t: 0, r: 1, g: 0.6, b: 0.2, size: 0.18, puff: true, add: true });
            }
        }
        // 게임 효과(S.effects): 처음 보일 때 한 번 입자로
        const ef = S.effects || [];
        for (const e of ef) {
            const fresh = !(e._rt > 0) || (e.t || 0) < e._rt - 1e-6;
            e._rt = (e.t || 0) + 1e-6;
            if (!fresh) continue;
            const c = hex(e.color);
            const z = e.z || 0, fl = e.fl | 0;
            switch (e.kind) {
                case 'smoke': this.burst(e.x, e.y, 0.3 + z, 4, c, 0.8, 0.35, true, fl); break;
                case 'slime':
                    this.burst(e.x, e.y, 0.15 + z, 5, [c[0] * 0.7, c[1] * 0.85, c[2] * 0.6], 1.2, 0.05, false, fl);
                    if (z < 0.3 && this.decals.length < 40) this.addDecal(e.x, e.y, 0.45, 0x5aa828, Math.max(1.5, e.life || 1), fl);
                    break;
                case 'explosion':
                    if (!this._boomAt || Math.hypot(this._boomAt[0] - e.x, this._boomAt[1] - e.y) > 0.6 || this.C.simT - this._boomAt[2] > 0.1) {
                        this._boomAt = [e.x, e.y, this.C.simT];
                        this.boom(e.x, e.y, fl + 0.2, 1.2);
                    }
                    break;
                case 'lightning':
                    this.bolt(e.x + (rr() - 0.5) * 0.3, e.y + (rr() - 0.5) * 0.3, fl + 1.1, e.x, e.y, fl + 0.3);
                    this.burst(e.x, e.y, 0.4, 3, [150, 190, 255], 1.2, 0.04, false, fl);
                    break;
                case 'spark': break;
                default: break;
            }
        }
    }

    // ---------------------------------------------------------------- 화면마다
    update(dt) {
        const C = this.C;
        const soft = this.soft, glow = this.glow;
        soft.begin(); glow.begin();
        for (const q of this.parts) {
            const f = 1 - q.t / q.life;
            if (q.add) glow.push(q.x, q.z, q.y, q.size * (1 + q.t * (q.grow || 1.2)), q.r, q.g, q.b, f);
            else if (q.puff) soft.push(q.x, q.z, q.y, q.size * (1 + q.t * 1.2), q.r, q.g, q.b, 0.55 * f);
            else soft.push(q.x, q.z, q.y, q.size, q.r, q.g, q.b, Math.min(1, f * 1.5));
        }
        // 게임 효과 중 지속형(불꽃·폭발 파편·번개 빛)
        for (const e of (S.effects || [])) {
            const life = e.life || 0.5, t = clamp((e.t || 0) / life, 0, 1), fl = 1 - t, z = ((e.fl | 0) + (e.z || 0)) * FH;
            if (e.kind === 'spark') { const c = hex(e.color); glow.push(e.x, z + 0.4, e.y, 0.2, c[0] / 255, c[1] / 255, c[2] / 255, fl); }
            else if (e.kind === 'explosion') glow.push(e.x, z + 0.3 + t * 0.4, e.y, 0.35 + t * 0.5, 1, 0.6 - t * 0.3, 0.16, fl * 0.8);
            else if (e.kind === 'lightning') glow.push(e.x, z + 0.4, e.y, 0.3, 0.6, 0.75, 1, fl);
            else if (e.kind !== 'smoke' && e.kind !== 'slime') { const c = hex(e.color); glow.push(e.x, z + 0.45, e.y, 0.2, c[0] / 255, c[1] / 255, c[2] / 255, fl); }
        }
        this.drawProjectiles(glow);
        soft.end(C); glow.end(C);
        // 데칼
        const m4 = new THREE.Matrix4(), q4 = new THREE.Quaternion(), s3 = new THREE.Vector3(), p3 = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
        let k = 0;
        for (const d of this.decals) {
            const a = clamp(d.t / 0.15, 0, 1) * clamp((d.life - d.t) / 1.2, 0, 1);
            const s = d.r * (0.6 + 0.4 * a);
            q4.setFromAxisAngle(up, d.rot);
            const fz = d.fl * FH + (d.fl ? 0.006 : 0.02) + k * 0.0004;
            p3.set(d.x, fz, d.y); s3.set(s, 1, s);
            m4.compose(p3, q4, s3);
            this.decal.setMatrixAt(k, m4);
            this.decal.setColorAt(k, d.c);
            k++;
        }
        this.decal.count = k;
        this.decal.instanceMatrix.needsUpdate = true;
        if (this.decal.instanceColor) this.decal.instanceColor.needsUpdate = true;
        // 선(궤적·번개)
        let li = 0;
        const LP = this.linePos, LC = this.lineCol;
        const line = (ax, ay, az, bx, by, bz, r, g, b) => {
            if (li >= this.lineMax) return;
            const o = li * 6;
            LP[o] = ax; LP[o + 1] = ay; LP[o + 2] = az; LP[o + 3] = bx; LP[o + 4] = by; LP[o + 5] = bz;
            LC[o] = r; LC[o + 1] = g; LC[o + 2] = b; LC[o + 3] = r * 0.3; LC[o + 4] = g * 0.3; LC[o + 5] = b * 0.3;
            li++;
        };
        for (const t of this.tracers) {
            const f = 1 - t.t / t.life;
            line(t.a.x, t.a.y, t.a.z, t.b.x, t.b.y, t.b.z, t.r * f, t.g * f, t.bl * f);
        }
        for (const b of this.bolts) {
            const f = 1 - b.t / b.life;
            let s = b.seed;
            const rnd = () => { s = (s * 16807) % 2147483647; return s / 2147483647 - 0.5; };
            let px = b.x0, py = b.z0, pz = b.y0;
            const N = 7;
            for (let i = 1; i <= N; i++) {
                const u = i / N;
                const j = i === N ? 0 : 0.25;
                const nx = b.x0 + (b.x1 - b.x0) * u + rnd() * j, ny = b.z0 + (b.z1 - b.z0) * u + rnd() * j * 0.5, nz = b.y0 + (b.y1 - b.y0) * u + rnd() * j;
                line(px, py, pz, nx, ny, nz, 0.6 * f, 0.8 * f, 1.0 * f);
                px = nx; py = ny; pz = nz;
            }
            glow.push(b.x1, b.z1, b.y1, 0.5, 0.5, 0.7, 1, f);
        }
        this.lines.geometry.setDrawRange(0, li * 2);
        this.lines.geometry.attributes.position.needsUpdate = true;
        this.lines.geometry.attributes.color.needsUpdate = true;
        this.lines.visible = li > 0;
        // 총구 빛(풀 0)
        const L0 = C.pool[0];
        if (this.muzzleT > 0 && C.Q.lights >= 1) {
            const cam = C.camera;
            L0.position.set(0, -0.05, -0.6).applyMatrix4(cam.matrixWorld);
            L0.color.setHex(0xffc070); L0.distance = 6; L0.intensity = 8 * (this.muzzleT / 0.06);
        } else L0.intensity = 0;
    }

    // 1인칭 총 끝(뷰 모델)이 화면에 보이는 자리 → 큰 장면에서 그 화면 점을 지나 (x,y,z) 보다 0.6칸 먼 점까지의 차이
    muzzleOffset(x, y, z) {
        const C = this.C, V = C.view;
        const g = V && V.guns && V.guns[V.curGid];
        if (!g || !g.tip || !g.root.visible) return null;
        g.root.updateMatrixWorld(true);
        const tip = g.tip.clone().applyMatrix4(g.root.matrixWorld).project(V.camera);
        if (!(Math.abs(tip.x) < 1.2 && Math.abs(tip.y) < 1.2)) return null;
        const cam = C.camera, dir = new THREE.Vector3(tip.x, tip.y, 0.5).unproject(cam).sub(cam.position).normalize();
        const d = Math.hypot(x - cam.position.x, y - cam.position.y, z - cam.position.z) + 0.6;
        const tx = cam.position.x + dir.x * d, ty = cam.position.y + dir.y * d, tz = cam.position.z + dir.z * d;
        return { x: tx - x, y: ty - y, z: tz - z };
    }
    drawProjectiles(glow) {
        const seen = new Set();
        const scene = this.C.scene;
        for (const p of (S.projectiles || [])) {
            seen.add(p.id);
            let m = this.projMeshes.get(p.id);
            const kind = p.kind === 'slime' ? 'slime' : (p.type === 'banana' ? 'banana' : (p.type === 'm32' || p.type === 'm32h') ? 'g40' : (p.kind === 'rocket' || p.homing) ? 'rocket' : 'grenade');
            if (!m || m.userData.kind !== kind) {
                if (m) scene.remove(m);
                m = new THREE.Mesh(this.projGeo[kind], this.projMat);
                m.userData.kind = kind;
                m.castShadow = false;
                scene.add(m);
                this.projMeshes.set(p.id, m);
            }
            const pz = p.homing ? p.z : (p.fl | 0) + (kind === 'slime' ? 0.3 : 0.32);
            // 플레이어 RPG 탄: 판정은 눈높이에서 나가지만, 그림은 화면 속 발사관 끝에서 나와 0.2초 동안 실제 길로 합류
            // (예전: 눈앞 0.3칸에서 커다랗게 생겨 화면 가운데 아래를 가림)
            if (p.owner === 'player' && p.homing && m.userData.off === undefined) m.userData.off = this.muzzleOffset(p.x, pz * FH, p.y);
            const off = m.userData.off, k = off ? Math.max(0, 1 - (p.age || 0) / 0.2) : 0;
            const ox = off ? off.x * k : 0, oy = off ? off.y * k : 0, oz = off ? off.z * k : 0;
            m.position.set(p.x + ox, pz * FH + oy, p.y + oz);
            const vx = p.vx || 0, vy = p.vy || 0, vz = (p.vz || 0) * FH;
            if (vx * vx + vy * vy + vz * vz > 1e-6) {
                m.lookAt(m.position.x + vx, m.position.y + vz, m.position.z + vy);
            }
            if (kind === 'banana') m.rotateZ(this.C.time * 9);   // PG-7 은 날개로 돌며 날아감
            if (kind === 'slime') glow.push(p.x, pz * FH, p.y, 0.35, 0.4, 0.9, 0.2, 0.7);
            else glow.push(p.x + ox - vx * 0.02, pz * FH + oy - vz * 0.02, p.y + oz - vy * 0.02, 0.32, 1, 0.65, 0.25, 0.9);
        }
        // 적 침(점액)
        let i = 0;
        for (const e of (S.enemyShots || [])) {
            const key = 'es' + i++;
            seen.add(key);
            let m = this.projMeshes.get(key);
            if (!m) { m = new THREE.Mesh(this.projGeo.slime, this.projMat); scene.add(m); this.projMeshes.set(key, m); }
            m.position.set(e.x, ((e.fl | 0) + 0.45) * FH, e.y);
            glow.push(e.x, ((e.fl | 0) + 0.45) * FH, e.y, 0.3, 0.35, 0.8, 0.2, 0.6);
        }
        for (const [id, m] of this.projMeshes) if (!seen.has(id)) { scene.remove(m); this.projMeshes.delete(id); }
    }
}

const hexCache = new Map();
function hex(c) {
    let v = hexCache.get(c);
    if (v) return v;
    v = [255, 255, 255];
    if (typeof c === 'string' && c[0] === '#') {
        const s = c.length === 4 ? c[1] + c[1] + c[2] + c[2] + c[3] + c[3] : c.slice(1, 7);
        const n = parseInt(s, 16);
        if (!isNaN(n)) v = [(n >> 16) & 255, (n >> 8) & 255, n & 255];
    }
    hexCache.set(c, v);
    return v;
}
