// 좀비 하우스 3D — 1인칭 총(뷰 모델): 총마다 Quaternius(CC0) GLB, 쏘기·장전 동작(GLB 애니메이션), 흔들림·반동·바꾸기는 Weapons.getViewModel()
// 별도 장면 + 카메라(시야 60°)를 깊이만 지우고 위에 그림 → 벽에 파묻히지 않음. 손·소매는 간단한 기하.
import * as THREE from '../vendor/three/three.module.min.js';
import { GLTFLoader } from '../vendor/three/GLTFLoader.js';
import { mergeGeometries } from '../vendor/three/BufferGeometryUtils.js';
import { boxGeo, cylGeo, sphGeo } from './geo3d.js';
import * as T from './tex3d.js';

const DD = window.DD;
const S = DD.State;
// 총 → 파일, 길이(뷰 단위), 놓는 자리, 모델 방향 보정(총구가 -Z 로 가게 하는 회전), 쏘기·장전 클립
const GUNS = {
    g_pistol: { file: 'gun_pistol', len: 0.16, pos: [0.12, -0.11, -0.36], fire: 'Fire', reload: 'Reload', metal: 0x45484e, other: 0x3a3a3a },
    g_smg: { proc: 'mp5', file: null, len: 0.36, pos: [0.12, -0.12, -0.34], fire: 'Fire', reload: 'Reload', metal: 0x404348, other: 0x30343a },
    g_shotgun: { file: 'gun_shotgun', len: 0.62, pos: [0.13, -0.13, -0.36], fire: 'FireWBullet', reload: 'Reload', metal: 0x45484e, other: 0x6a4428 },
    g_assault: { file: 'gun_rifle', len: 0.58, pos: [0.13, -0.13, -0.36], fire: 'FireWBullet', reload: 'Reload', metal: 0x45484e, other: 0x7a4a26 },
    g_sniper: { file: 'gun_sniperrifle', len: 0.72, pos: [0.13, -0.12, -0.4], fire: 'FireWBullet', reload: 'Reload', metal: 0x3c4046, other: 0x3a4a34 },
    g_rocket: { proc: 'rpg7', file: null, len: 0.85, pos: [0.19, -0.15, -0.42], fire: null, reload: null, metal: 0x3a3f3a, other: 0x7a4a26 }
};
const PX = 0.0011;   // 덮개 1px → 뷰 단위

export class ViewModel {
    constructor(C) {
        this.C = C;
        this.scene = new THREE.Scene();
        this.camera = new THREE.PerspectiveCamera(62, 16 / 9, 0.01, 10);
        this.hemi = new THREE.HemisphereLight(0xdde8ff, 0x403830, 1.2);
        this.dir = new THREE.DirectionalLight(0xfff0d8, 1.6);
        this.dir.position.set(-0.4, 1, 0.5);
        this.flashL = new THREE.PointLight(0xffc070, 0, 2, 1.5);
        this.flashL.position.set(0.1, -0.05, -0.7);
        this.scene.add(this.hemi, this.dir, this.flashL, this.camera);
        this.rig = new THREE.Group();
        this.camera.add(this.rig);
        this.guns = {};
        this.cur = null;
        this.files = {};
        this.loadedN = 0;
        this.kick = 0;
        this.muzzle = new THREE.Mesh(new THREE.PlaneGeometry(0.16, 0.16), new THREE.MeshBasicMaterial({ map: T.flashTex(), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, color: 0xffe0a0 }));
        this.muzzle.visible = false;
        this.muzzleT = 0;
        this.load();
        DD.Bus.on('weapon:fired', (p) => { this.muzzleT = 0.05; this.playFire(p && p.gid); });
        DD.Bus.on('weapon:reload', (p) => this.playReload(p && p.gid, p && p.time));
    }
    resize(aspect) { this.camera.aspect = aspect; this.camera.updateProjectionMatrix(); }
    ready() { return this.loadedN > 0; }

    load() {
        const loader = new GLTFLoader();
        for (const gid in GUNS) {
            const g = GUNS[gid];
            if (g.proc) { this.guns[gid] = this.build(gid, g, { scene: procGun(g.proc), animations: [] }); this.loadedN++; continue; }
            loader.load('assets/3d/' + g.file + '.glb', (gl) => { this.guns[gid] = this.build(gid, g, gl); this.loadedN++; },
                undefined, (e) => console.warn('[3d] gun load failed', g.file, e && e.message));
        }
    }
    build(gid, def, gl) {
        const root = new THREE.Group();
        const model = gl.scene;
        // 색: 정점 알파 역할 1 = 금속, 0 = 그 밖(나무·플라스틱) — 원래 밝기에 맞춰 종류별 색
        const mc = new THREE.Color(def.metal), oc = new THREE.Color(def.other);
        model.traverse(o => {
            if (!o.isMesh) return;
            const g = o.geometry.clone();
            const col = g.getAttribute('color');
            if (col) {
                const n = col.count, out = new Float32Array(n * 3);
                for (let i = 0; i < n; i++) {
                    const a = col.itemSize === 4 ? col.getW(i) : 0.5;
                    const role = Math.floor(a * 8);
                    let r = col.getX(i), gg = col.getY(i), b = col.getZ(i);
                    const l = (r + gg + b) / 3;
                    const base = def.banana ? (role === 1 ? mc : oc) : (role === 1 ? mc : null);
                    if (base) { const k = 0.6 + l * 1.2; r = base.r * k; gg = base.g * k; b = base.b * k; }
                    out[i * 3] = r; out[i * 3 + 1] = gg; out[i * 3 + 2] = b;
                }
                g.setAttribute('color', new THREE.BufferAttribute(out, 3));
            }
            o.geometry = g;
            o.material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.38, metalness: 0.5 });
            o.frustumCulled = false;
        });
        // 방향 맞추기: 가장 긴 가로축을 총열로 보고 -Z 로. 총구 쪽은 '단면이 작은 끝'
        model.updateMatrixWorld(true);
        const box = new THREE.Box3().setFromObject(model, true);
        const sz = box.getSize(new THREE.Vector3()), ctr = box.getCenter(new THREE.Vector3());
        const axis = sz.x >= sz.z ? (sz.x >= sz.y ? 'x' : 'y') : (sz.z >= sz.y ? 'z' : 'y');
        const holder = new THREE.Group();
        holder.add(model);
        model.position.sub(ctr);
        // 직접 만든 총(MP5·RPG-7)은 이미 총구가 -Z — 단면 추정(muzzleSign)은 개머리판 끝판·탄두를 총구로 착각해 거꾸로 돌렸다
        if (!def.proc) {
            const sign = muzzleSign(model, axis, ctr);
            if (axis === 'x') holder.rotation.y = sign > 0 ? Math.PI / 2 : -Math.PI / 2;
            else if (axis === 'y') holder.rotation.x = sign > 0 ? -Math.PI / 2 : Math.PI / 2;
            else holder.rotation.y = sign > 0 ? Math.PI : 0;
        }
        const L = Math.max(sz.x, sz.y, sz.z);
        const k = def.len / L;
        holder.scale.setScalar(k);
        root.add(holder);
        // 총구 자리(root 공간): 가장 앞(-Z) 3% 안 정점들의 가운데 — 총마다 총열 높이가 달라 불꽃을 거기에
        holder.updateMatrixWorld(true);
        const tip = muzzlePoint(holder);
        // 손·소매(오른손이 손잡이, 왼손은 앞쪽)
        const skin = 0xd6a47c, sleeve = 0x3a4a5a;
        const arm = [cylGeo(0.026, 0.032, 0.3, 10, 0, 0, 0, sleeve, Math.PI / 2), boxGeo(0.04, 0.03, 0.06, 0, 0, -0.17, skin), sphGeo(0.024, 0, 0, -0.15, skin)];
        const rArm = new THREE.Mesh(mergeGeometries(arm), T.vcol(0.8, 0));
        rArm.position.set(0.02, -0.06, def.len * 0.18 + 0.12);
        rArm.rotation.set(0.25, 0.12, 0);
        root.add(rArm);
        if (def.len > 0.3) {
            const lArm = new THREE.Mesh(mergeGeometries(arm), T.vcol(0.8, 0));
            lArm.position.set(-0.09, -0.07, -def.len * 0.1 + 0.12);
            lArm.rotation.set(0.25, -0.5, 0);
            root.add(lArm);
        }
        // 애니메이션
        let mixer = null, fire = null, reload = null;
        if (gl.animations && gl.animations.length) {
            mixer = new THREE.AnimationMixer(model);
            const find = (n) => gl.animations.find(a => a.name === n || a.name.endsWith('|' + n));
            const fc = def.fire && find(def.fire), rc = def.reload && find(def.reload);
            if (fc) { fire = mixer.clipAction(fc); fire.setLoop(THREE.LoopOnce, 1); fire.clampWhenFinished = false; }
            if (rc) { reload = mixer.clipAction(rc); reload.setLoop(THREE.LoopOnce, 1); }
        }
        root.visible = false;
        root.position.set(def.pos[0], def.pos[1], def.pos[2]);
        this.rig.add(root);
        let warhead = null; model.traverse(o => { if (o.name === 'warhead') warhead = o; });
        // 전설 초대용량 탄창(산 뒤에만 보임)
        const drum = opDrum(gid);
        if (drum) { drum.visible = false; root.add(drum); }
        return { root, holder, mixer, fire, reload, def, len: def.len, tip, warhead, drum };
    }
    playFire(gid) {
        const g = this.guns[gid || this.curGid];
        this.kick = 1;
        if (g && g.fire) { g.fire.stop(); g.fire.reset(); g.fire.timeScale = 2.2; g.fire.play(); }
    }
    playReload(gid, time) {
        const g = this.guns[gid || this.curGid];
        if (g && g.reload) { g.reload.stop(); g.reload.reset(); const d = g.reload.getClip().duration; g.reload.timeScale = time > 0 ? Math.max(0.5, d / time) : 1; g.reload.play(); }
    }
    update(dt, vm, C) {
        const gid = (vm && vm.gid) || (S.weapon) || 'g_pistol';
        this.curGid = gid;
        for (const k in this.guns) this.guns[k].root.visible = k === gid;
        const g = this.guns[gid] || this.guns.g_pistol;
        if (!g) return;
        if (g.mixer) g.mixer.update(dt);
        this.kick = Math.max(0, this.kick - dt * 9);
        const ox = vm ? vm.ox / (C.hud.k * 0 + 1) : 0, oy = vm ? vm.oy : 0;
        const sc = C.H / 360;
        const d = g.def;
        g.root.position.set(d.pos[0] + ox * PX / sc, d.pos[1] - oy * PX / sc, d.pos[2] + this.kick * 0.035);
        g.root.rotation.set(this.kick * 0.12 + (vm && vm.reload >= 0 ? 0.35 : 0), (vm ? vm.ox : 0) * 0.0015, (vm && vm.reload >= 0 ? -0.25 : 0));
        // RPG: 탄두는 장전돼 있을 때만(쏜 뒤 빈 발사관, 장전 절반쯤 다시 끼움)
        if (g.drum) g.drum.visible = hasOpMag(gid);
        if (g.warhead) g.warhead.visible = (S.ammo | 0) > 0 || (vm && vm.reload >= 0.5);
        // 총구 불꽃
        this.muzzleT = Math.max(0, this.muzzleT - dt);
        if (this.muzzle.parent !== g.root) g.root.add(this.muzzle);
        if (g.tip) this.muzzle.position.set(g.tip.x, g.tip.y, g.tip.z - 0.02); else this.muzzle.position.set(0, 0.015, -g.len * 0.55);
        this.muzzle.visible = this.muzzleT > 0 && !d.banana;
        if (this.muzzle.visible) { this.muzzle.rotation.z = Math.random() * 6.28; this.muzzle.scale.setScalar(0.8 + Math.random() * 0.6); }
        this.flashL.intensity = this.muzzleT > 0 ? 3 : 0;
        this.scene.environment = C.scene.environment;
        this.scene.environmentIntensity = C.scene.environmentIntensity * 1.4;
        // 큰 장면 빛에 맞춤(밤엔 어둡게, 실내는 따뜻하게)
        const n = C.nightT;
        this.hemi.intensity = (1.25 - n * 0.75) * (C.viewer.inside ? 0.85 : 1);
        this.dir.intensity = 1.6 - n * 1.2;
        this.hemi.color.setHSL(C.viewer.inside ? 0.09 : 0.6, C.viewer.inside ? 0.5 : 0.3, 0.85);
    }
}

// 전설 파츠 '초대용량 탄창' 모양(총 root 공간 — 총구 -Z, 가운데가 원점): 드럼·쌍드럼·긴 상자·회전 탄창. 금색 띠 = 전설
const OP_MAG = { g_pistol: 'o_pistol_drum', g_smg: 'o_smg_drum', g_shotgun: 'o_shotgun_drum', g_assault: 'o_ak_drum', g_sniper: 'o_awm_mag', g_rocket: 'o_rpg_mag' };
function hasOpMag(gid) {
    const l = S.inv && S.inv.opOwned, id = OP_MAG[gid];
    return !!(l && id && l.indexOf(id) !== -1);
}
function opDrum(gid) {
    const dk = 0x26282c, gold = 0xc9a040, P = [];
    const RZ = Math.PI / 2;   // 원기둥 축을 X(옆)로
    const disc = (r, w, x, y, z) => { P.push(cylGeo(r, r, w, 18, x, y, z, dk, 0, RZ), cylGeo(r * 0.55, r * 0.55, w + 0.004, 12, x, y, z, gold, 0, RZ)); };
    if (gid === 'g_pistol') { disc(0.042, 0.032, -0.03, -0.06, 0.035); P.push(boxGeo(0.02, 0.04, 0.024, -0.008, -0.03, 0.035, dk)); }
    else if (gid === 'g_smg') { disc(0.05, 0.03, 0.05, -0.06, -0.06); disc(0.05, 0.03, -0.05, -0.06, -0.06); P.push(boxGeo(0.1, 0.03, 0.04, 0, -0.04, -0.06, dk)); }
    else if (gid === 'g_shotgun') { disc(0.072, 0.055, -0.035, -0.07, 0.0); P.push(boxGeo(0.04, 0.04, 0.05, -0.01, -0.03, 0.0, dk)); }
    else if (gid === 'g_assault') { disc(0.072, 0.05, -0.035, -0.075, -0.04); P.push(boxGeo(0.04, 0.04, 0.05, -0.01, -0.035, -0.04, dk)); }
    else if (gid === 'g_sniper') { P.push(boxGeo(0.04, 0.2, 0.07, -0.01, -0.11, 0.02, dk), boxGeo(0.042, 0.016, 0.072, -0.01, -0.2, 0.02, gold), boxGeo(0.042, 0.016, 0.072, -0.01, -0.06, 0.02, gold)); }
    else if (gid === 'g_rocket') {
        for (let i = 0; i < 6; i++) { const a = i / 6 * Math.PI * 2; P.push(cylGeo(0.018, 0.018, 0.13, 8, Math.cos(a) * 0.045, Math.sin(a) * 0.045, 0.2, dk, Math.PI / 2)); }
        P.push(cylGeo(0.05, 0.05, 0.02, 14, 0, 0, 0.14, gold, Math.PI / 2), cylGeo(0.05, 0.05, 0.02, 14, 0, 0, 0.26, gold, Math.PI / 2));
    } else return null;
    const m = new THREE.Mesh(mergeGeometries(P), T.vcol(0.4, 0.6));
    m.frustumCulled = false;
    return m;
}

// 직접 만든 총(정점 색): MP5, RPG-7(PG-7 탄두 장전 상태). 총구는 -Z
export function procGun(kind) {
    const parts = [];
    let warhead = null;
    const blk = 0x1c1d1f, dk = 0x2c2e31;
    if (kind === 'mp5') {
        parts.push(boxGeo(0.05, 0.07, 0.32, 0, 0, 0, blk));                                  // 몸통
        parts.push(cylGeo(0.022, 0.022, 0.12, 10, 0, 0.005, -0.21, dk, Math.PI / 2));       // 손잡이 덮개
        parts.push(cylGeo(0.009, 0.009, 0.08, 8, 0, 0.01, -0.3, blk, Math.PI / 2));         // 총열
        parts.push(boxGeo(0.012, 0.035, 0.012, 0, 0.045, -0.26, blk));                     // 앞 가늠쇠
        parts.push(boxGeo(0.03, 0.02, 0.03, 0, 0.045, 0.1, blk));                          // 뒤 가늠자
        const mag = boxGeo(0.028, 0.15, 0.045, 0, -0.1, -0.08, blk); mag.rotateX(-0.25); parts.push(mag);  // 휜 탄창(기울임)
        const grip = boxGeo(0.034, 0.1, 0.045, 0, -0.08, 0.1, dk); grip.rotateX(0.2); parts.push(grip);
        parts.push(boxGeo(0.01, 0.012, 0.16, 0.02, -0.01, 0.24, blk), boxGeo(0.01, 0.012, 0.16, -0.02, -0.01, 0.24, blk), boxGeo(0.05, 0.06, 0.012, 0, -0.01, 0.32, blk)); // 접이 개머리
    } else {
        // RPG-7: 강철 관 + 나무 열 차단 덮개 + 손잡이 2 + 광학 조준경 + 앞에 PG-7 탄두(올리브색 원뿔·통)
        parts.push(cylGeo(0.028, 0.028, 0.95, 14, 0, 0, 0, 0x3a3f3a, Math.PI / 2));
        parts.push(cylGeo(0.036, 0.036, 0.26, 14, 0, 0, -0.02, 0x7a4a26, Math.PI / 2));
        parts.push(cylGeo(0.03, 0.05, 0.14, 14, 0, 0, 0.52, 0x34383a, Math.PI / 2));        // 뒤 나팔
        const g1 = boxGeo(0.026, 0.1, 0.04, 0, -0.07, -0.08, 0x4a3018); g1.rotateX(0.15); parts.push(g1);
        const g2 = boxGeo(0.026, 0.1, 0.04, 0, -0.07, 0.1, 0x4a3018); g2.rotateX(0.15); parts.push(g2);
        parts.push(boxGeo(0.022, 0.05, 0.12, 0.045, 0.045, 0.02, 0x22251f), cylGeo(0.016, 0.016, 0.03, 8, 0.045, 0.045, 0.09, 0x111111, Math.PI / 2));
        // PG-7 탄두(따로: 쏘면 사라지고 장전 끝 무렵 다시 보임)
        const wh = [];
        wh.push(cylGeo(0.022, 0.022, 0.1, 10, 0, 0, -0.52, 0x4a5a32, Math.PI / 2));
        wh.push(cylGeo(0.055, 0.03, 0.09, 14, 0, 0, -0.615, 0x55663a, Math.PI / 2));
        wh.push(cylGeo(0.035, 0.055, 0.12, 14, 0, 0, -0.72, 0x55663a, Math.PI / 2));
        wh.push(cylGeo(0.006, 0.035, 0.09, 10, 0, 0, -0.825, 0x4a5a32, Math.PI / 2));
        warhead = mergeGeometries(wh);
    }
    // 역할(알파) 0 = 그대로 쓰도록 RGBA 로
    const rgba = (g) => {
        const c = g.getAttribute('color'), out = new Float32Array(c.count * 4);
        for (let i = 0; i < c.count; i++) { out[i * 4] = c.getX(i); out[i * 4 + 1] = c.getY(i); out[i * 4 + 2] = c.getZ(i); out[i * 4 + 3] = 0.9; }
        g.setAttribute('color', new THREE.BufferAttribute(out, 4));
        return g;
    };
    const root = new THREE.Group();
    root.add(new THREE.Mesh(rgba(mergeGeometries(parts)), new THREE.MeshStandardMaterial({ vertexColors: true })));
    if (warhead) { const w = new THREE.Mesh(rgba(warhead), new THREE.MeshStandardMaterial({ vertexColors: true })); w.name = 'warhead'; root.add(w); }
    return root;
}

// holder(정렬·축척 끝난 총) 안에서 총구 점: 가장 앞(-Z) 끝 3% 안 정점의 x·y 가운데, z 는 맨 앞
function muzzlePoint(holder) {
    const v = new THREE.Vector3(), pts = [];
    let minZ = Infinity, maxZ = -Infinity;
    const inv = new THREE.Matrix4().copy(holder.matrixWorld).invert();
    holder.traverse(o => {
        if (!o.isMesh) return;
        const p = o.geometry.getAttribute('position');
        for (let i = 0; i < p.count; i++) {
            o.getVertexPosition(i, v); v.applyMatrix4(o.matrixWorld).applyMatrix4(inv).applyMatrix4(holder.matrix);
            pts.push(v.x, v.y, v.z);
            if (v.z < minZ) minZ = v.z; if (v.z > maxZ) maxZ = v.z;
        }
    });
    if (!pts.length) return null;
    const cut = minZ + (maxZ - minZ) * 0.03;
    let sx = 0, sy = 0, n = 0;
    for (let i = 0; i < pts.length; i += 3) if (pts[i + 2] <= cut) { sx += pts[i]; sy += pts[i + 1]; n++; }
    return new THREE.Vector3(sx / n, sy / n, minZ);
}
// 총구 쪽 부호: 축 끝 10% 안 정점 단면이 작은 쪽
function muzzleSign(model, axis, ctr) {
    const ai = axis === 'x' ? 0 : axis === 'y' ? 1 : 2;
    let minA = Infinity, maxA = -Infinity;
    const pts = [];
    const v = new THREE.Vector3();
    model.traverse(o => {
        if (!o.isMesh) return;
        const p = o.geometry.getAttribute('position');
        for (let i = 0; i < p.count; i += 3) {
            o.getVertexPosition(i, v); v.applyMatrix4(o.matrixWorld);
            const a = v.getComponent(ai);
            pts.push([a, v.getComponent((ai + 1) % 3), v.getComponent((ai + 2) % 3)]);
            if (a < minA) minA = a; if (a > maxA) maxA = a;
        }
    });
    const L = maxA - minA, cut = L * 0.12;
    const spread = (lo, hi) => {
        let b0 = Infinity, b1 = -Infinity, c0 = Infinity, c1 = -Infinity, n = 0;
        for (const p of pts) if (p[0] >= lo && p[0] <= hi) { n++; b0 = Math.min(b0, p[1]); b1 = Math.max(b1, p[1]); c0 = Math.min(c0, p[2]); c1 = Math.max(c1, p[2]); }
        return n ? (b1 - b0) * (c1 - c0) : Infinity;
    };
    const lo = spread(minA, minA + cut), hi = spread(maxA - cut, maxA);
    return hi < lo ? 1 : -1;     // +축 끝이 더 가늘면 총구는 +축
}
