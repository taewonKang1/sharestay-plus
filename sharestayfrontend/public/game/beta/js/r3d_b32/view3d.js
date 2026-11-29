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
    g_rocket: { proc: 'rpg7', file: null, len: 0.85, pos: [0.19, -0.15, -0.42], fire: null, reload: null, metal: 0x3a3f3a, other: 0x7a4a26 },
    // ⭐ 전설 무기(코드로 만든 기하 — js/r3d/view3d.js legendGun). flash: 총구 불꽃 색·크기
    g_minigun: { proc: 'minigun', file: null, len: 0.62, pos: [0.15, -0.16, -0.4], fire: null, reload: null, flash: 0xffc070, flashK: 1.3 },
    g_aa12: { proc: 'aa12', file: null, len: 0.6, pos: [0.13, -0.14, -0.38], fire: null, reload: null, flash: 0xff8a30, flashK: 2.4 },
    g_barrett: { proc: 'barrett', file: null, len: 0.86, pos: [0.14, -0.14, -0.44], fire: null, reload: null, flash: 0xffd090, flashK: 2.2 },
    g_m32: { proc: 'm32', file: null, len: 0.6, pos: [0.15, -0.15, -0.38], fire: null, reload: null, flash: 0xffd8b0, flashK: 1.2 },
    g_tesla: { proc: 'tesla', file: null, len: 0.7, pos: [0.14, -0.14, -0.4], fire: null, reload: null, flash: 0x80c8ff, flashK: 1.8 }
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
            if (!o.isMesh || o.userData.keepMat) return;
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
        // 전설 무기 움직이는 부품(이름으로 찾음): barrels(회전 총열) · mag(탄창/드럼/셀) · cyl(회전 실린더) · bolt(뒤로 밀리는 총열) · coil(빛나는 코일)
        let leg = null;
        if (GUNS[gid] && /minigun|aa12|barrett|m32|tesla/.test(def.proc || '')) {
            leg = { kind: def.proc, fireT: 0, cylA: 0, cylTo: 0 };
            leg.ops = [];
            model.traverse(o => { if (/^(barrels|mag|cyl|bolt|coil)$/.test(o.name)) { leg[o.name] = o; o.userData.home = o.position.clone(); } if (o.name === 'op') leg.ops.push(o); });
        }
        // 전설 초대용량 탄창(산 뒤에만 보임)
        const drum = opDrum(gid);
        if (drum) { drum.visible = false; root.add(drum); }
        return { root, holder, mixer, fire, reload, def, len: def.len, tip, warhead, drum, leg };
    }
    playFire(gid) {
        const g = this.guns[gid || this.curGid];
        this.kick = g && g.def.proc === 'minigun' ? 0.35 : 1;
        if (g && g.leg) { g.leg.fireT = 1; if (g.leg.cyl) g.leg.cylTo += Math.PI / 3; }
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
        if (g.leg) legendAnim(g.leg, dt, vm);
        if (g.warhead) g.warhead.visible = (S.ammo | 0) > 0 || (vm && vm.reload >= 0.5);
        // 총구 불꽃
        this.muzzleT = Math.max(0, this.muzzleT - dt);
        if (this.muzzle.parent !== g.root) g.root.add(this.muzzle);
        if (g.tip) this.muzzle.position.set(g.tip.x, g.tip.y, g.tip.z - 0.02); else this.muzzle.position.set(0, 0.015, -g.len * 0.55);
        this.muzzle.visible = this.muzzleT > 0 && !d.banana;
        if (this.muzzle.visible) { this.muzzle.rotation.z = Math.random() * 6.28; this.muzzle.scale.setScalar((0.8 + Math.random() * 0.6) * (d.flashK || 1)); }
        this.muzzle.material.color.setHex(d.flash || 0xffe0a0);
        this.flashL.color.setHex(d.flash || 0xffc070);
        this.flashL.intensity = this.muzzleT > 0 ? 3 * Math.min(2, d.flashK || 1) : 0;
        this.scene.environment = C.scene.environment;
        this.scene.environmentIntensity = C.scene.environmentIntensity * 1.4;
        // 큰 장면 빛에 맞춤(밤엔 어둡게, 실내는 따뜻하게)
        const n = C.nightLook == null ? C.nightT : C.nightLook;   // 폭발 빛 동안은 낮처럼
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

// ⭐ 전설 무기 움직임: 총열 회전(미니건), 탄창이 내려갔다 올라옴(장전), 실린더 60° 회전(M32), 총열 후퇴(바렛), 코일 빛(테슬라)
function legendAnim(L, dt, vm) {
    L.fireT = Math.max(0, L.fireT - dt * 8);
    // 전설 파츠 모양: 산 것만 보이고, 기본 부품을 바꾸는 것(백팩 급탄기)은 그 부품을 숨김
    const owned = S.inv && S.inv.opOwned;
    L.magHidden = false;
    for (const o of (L.ops || [])) {
        o.visible = !!(owned && owned.indexOf(o.userData.opId) !== -1);
        if (o.visible && o.userData.replace === 'mag') L.magHidden = true;
    }
    const rl = vm && vm.reload >= 0 ? vm.reload : -1;
    if (L.barrels) L.barrels.rotation.z -= dt * ((vm && vm.spin) || 0) * 42;
    if (L.mag) {
        const h = L.mag.userData.home;
        let off = 0;
        if (rl >= 0 && L.kind !== 'm32') off = rl < 0.35 ? rl / 0.35 : (rl < 0.6 ? 1 : Math.max(0, 1 - (rl - 0.6) / 0.3));
        L.mag.position.set(h.x - off * 0.05, h.y - off * 0.32, h.z + off * 0.05);
        L.mag.visible = off < 0.95 && !L.magHidden;
    }
    if (L.cyl) {
        const h = L.cyl.userData.home;
        const open = rl >= 0 ? 1 : 0;
        L.cylOpen = (L.cylOpen || 0) + (open - (L.cylOpen || 0)) * Math.min(1, dt * 10);
        if (rl >= 0) L.cylTo += dt * 4;
        L.cylA += (L.cylTo - L.cylA) * Math.min(1, dt * 14);
        L.cyl.rotation.z = L.cylA;
        L.cyl.position.set(h.x + L.cylOpen * 0.09, h.y - L.cylOpen * 0.03, h.z);
    }
    if (L.bolt) { const h = L.bolt.userData.home; L.bolt.position.set(h.x, h.y, h.z + L.fireT * 0.09); }
    if (L.coil && L.coil.material && L.coil.material.color) {
        const k = 0.55 + 0.25 * Math.sin(performance.now() / 180) + L.fireT * 1.5;
        L.coil.material.color.setRGB(0.35 * k, 0.75 * k, 1.0 * k);
    }
}

// ⭐ 전설 무기 모양(정점 색, 총구 -Z, 대략 길이 1). 이름 붙은 부품은 legendAnim 이 움직임.
function legendGun(kind) {
    const P = [], sub = {};
    const blk = 0x1d1e20, dk = 0x2c2e31, gm = 0x45484d, ol = 0x4a5230, brass = 0xb8963a, cu = 0xb5683a;
    const RZ = Math.PI / 2;            // 원기둥 축을 Z(총열 방향)로: rotateX(PI/2)
    const add = (name, parts, mat) => { sub[name] = { parts, mat }; };
    if (kind === 'minigun') {
        P.push(boxGeo(0.16, 0.15, 0.32, 0, 0, 0.12, dk));                                   // 몸통(구동부)
        P.push(cylGeo(0.07, 0.07, 0.14, 16, 0, 0.01, 0.34, gm, RZ));                         // 뒤 모터
        P.push(boxGeo(0.03, 0.04, 0.26, 0, 0.12, 0.1, blk), boxGeo(0.03, 0.06, 0.03, 0, 0.09, -0.01, blk), boxGeo(0.03, 0.06, 0.03, 0, 0.09, 0.22, blk)); // 운반 손잡이
        const fg = boxGeo(0.035, 0.12, 0.045, 0, -0.13, -0.02, blk); P.push(fg);              // 앞 손잡이
        const pg = boxGeo(0.038, 0.12, 0.05, 0, -0.13, 0.22, blk); pg.rotateX(0.15); P.push(pg); // 뒤 손잡이
        P.push(boxGeo(0.05, 0.05, 0.12, -0.09, -0.02, 0.08, brass));                          // 탄띠 슈트
        const br = [];
        for (let i = 0; i < 6; i++) { const a = i / 6 * Math.PI * 2; br.push(cylGeo(0.016, 0.016, 0.66, 8, Math.cos(a) * 0.045, Math.sin(a) * 0.045, 0, gm, RZ)); }
        br.push(cylGeo(0.07, 0.07, 0.02, 14, 0, 0, -0.3, blk, RZ), cylGeo(0.07, 0.07, 0.025, 14, 0, 0, -0.05, blk, RZ), cylGeo(0.07, 0.07, 0.025, 14, 0, 0, 0.2, blk, RZ));
        br.push(cylGeo(0.012, 0.012, 0.67, 6, 0, 0, 0, blk, RZ));
        add('barrels', br, null);
        add('mag', [boxGeo(0.13, 0.15, 0.18, 0, 0, 0, ol), boxGeo(0.132, 0.02, 0.182, 0, 0.05, 0, 0xc8a530), boxGeo(0.06, 0.02, 0.04, 0, 0.085, 0, blk)], null);
    } else if (kind === 'aa12') {
        P.push(boxGeo(0.075, 0.12, 0.5, 0, 0, 0.02, 0x2b2d2a));                              // 몸통
        P.push(cylGeo(0.018, 0.018, 0.24, 10, 0, 0.02, -0.33, blk, RZ));                     // 총열
        P.push(boxGeo(0.07, 0.065, 0.16, 0, 0.02, -0.25, dk));                               // 방열 덮개
        for (let i = 0; i < 4; i++) P.push(boxGeo(0.072, 0.012, 0.016, 0, 0.035, -0.3 + i * 0.035, 0x151515));
        P.push(boxGeo(0.02, 0.03, 0.34, 0, 0.1, 0.02, blk), boxGeo(0.02, 0.05, 0.03, 0, 0.075, -0.13, blk), boxGeo(0.02, 0.05, 0.03, 0, 0.075, 0.16, blk)); // 운반 손잡이
        P.push(boxGeo(0.065, 0.11, 0.2, 0, -0.01, 0.36, 0x2b2d2a), boxGeo(0.07, 0.12, 0.02, 0, -0.01, 0.47, blk)); // 개머리
        const pg = boxGeo(0.04, 0.12, 0.05, 0, -0.11, 0.16, blk); pg.rotateX(0.2); P.push(pg);
        P.push(boxGeo(0.01, 0.03, 0.01, 0, 0.13, -0.18, blk));                               // 가늠쇠
        add('mag', [cylGeo(0.1, 0.1, 0.075, 20, 0, 0, 0, 0x1e1f1d, 0, RZ), cylGeo(0.07, 0.07, 0.078, 16, 0, 0, 0, 0xd05a1a, 0, RZ), cylGeo(0.03, 0.03, 0.08, 10, 0, 0, 0, blk, 0, RZ), boxGeo(0.06, 0.05, 0.06, 0, 0.09, 0, blk)], null);
    } else if (kind === 'barrett') {
        P.push(boxGeo(0.06, 0.07, 0.48, 0, 0, 0.06, 0x2e3032));                              // 윗몸통
        P.push(boxGeo(0.055, 0.06, 0.36, 0, -0.06, 0.08, 0x26282a));                         // 아랫몸통
        P.push(boxGeo(0.07, 0.065, 0.26, 0, 0.0, -0.3, dk));                                 // 구멍 뚫린 덮개
        for (let i = 0; i < 5; i++) P.push(boxGeo(0.072, 0.022, 0.022, 0, 0.0, -0.4 + i * 0.05, 0x111214));
        P.push(cylGeo(0.026, 0.026, 0.26, 14, 0, 0.085, 0.02, blk, RZ), cylGeo(0.036, 0.026, 0.06, 14, 0, 0.085, -0.13, blk, RZ), cylGeo(0.03, 0.03, 0.05, 14, 0, 0.085, 0.16, blk, RZ)); // 조준경
        P.push(boxGeo(0.02, 0.05, 0.02, 0, 0.05, -0.06, blk), boxGeo(0.02, 0.05, 0.02, 0, 0.05, 0.1, blk));
        P.push(boxGeo(0.012, 0.012, 0.22, 0.02, -0.05, -0.33, blk), boxGeo(0.012, 0.012, 0.22, -0.02, -0.05, -0.33, blk)); // 접힌 양각대
        const pg = boxGeo(0.04, 0.12, 0.05, 0, -0.13, 0.2, blk); pg.rotateX(0.2); P.push(pg);
        P.push(boxGeo(0.05, 0.1, 0.22, 0, -0.03, 0.4, 0x26282a), boxGeo(0.06, 0.13, 0.03, 0, -0.03, 0.52, blk), boxGeo(0.015, 0.08, 0.015, 0, -0.11, 0.42, blk)); // 개머리·외다리
        add('bolt', [cylGeo(0.02, 0.022, 0.62, 12, 0, 0, -0.5, 0x3a3c3f, RZ), boxGeo(0.07, 0.045, 0.1, 0, 0, -0.84, dk), boxGeo(0.074, 0.02, 0.02, 0, 0, -0.82, 0x0e0e0e), boxGeo(0.074, 0.02, 0.02, 0, 0, -0.86, 0x0e0e0e)], null);
        add('mag', [boxGeo(0.045, 0.11, 0.11, 0, 0, 0, 0x1c1d1f), boxGeo(0.047, 0.01, 0.112, 0, -0.05, 0, 0x3a3c3f)], null);
    } else if (kind === 'm32') {
        P.push(cylGeo(0.034, 0.034, 0.3, 14, 0, 0.0, -0.28, 0x34372e, RZ));                    // 40mm 총열
        for (let i = 0; i < 3; i++) P.push(cylGeo(0.037, 0.037, 0.015, 14, 0, 0.0, -0.2 - i * 0.08, blk, RZ));
        P.push(boxGeo(0.05, 0.02, 0.6, 0, 0.055, -0.02, blk), boxGeo(0.04, 0.012, 0.5, 0, 0.072, -0.02, 0x26282a)); // 윗 프레임 + 레일
        P.push(boxGeo(0.04, 0.035, 0.06, 0, 0.1, 0.02, blk), boxGeo(0.03, 0.025, 0.004, 0, 0.1, -0.012, 0xc04040)); // 도트 조준경
        P.push(boxGeo(0.012, 0.09, 0.012, 0.06, -0.04, -0.12, blk), boxGeo(0.012, 0.09, 0.012, -0.06, -0.04, -0.12, blk), boxGeo(0.12, 0.02, 0.02, 0, -0.085, -0.12, blk), boxGeo(0.12, 0.02, 0.02, 0, -0.085, 0.13, blk)); // 실린더 틀
        const fg = boxGeo(0.035, 0.12, 0.045, 0, -0.08, -0.3, blk); P.push(fg);
        P.push(boxGeo(0.07, 0.1, 0.2, 0, -0.03, 0.2, 0x2a2c26), boxGeo(0.03, 0.02, 0.3, 0, -0.148, 0.0, blk), boxGeo(0.02, 0.1, 0.02, 0, -0.1, 0.13, blk)); // 뒤 몸통 · 아래 틀
        const pg = boxGeo(0.04, 0.12, 0.05, 0, -0.13, 0.24, blk); pg.rotateX(0.2); P.push(pg);
        P.push(cylGeo(0.008, 0.008, 0.2, 6, 0.02, -0.02, 0.38, blk, RZ), cylGeo(0.008, 0.008, 0.2, 6, -0.02, -0.02, 0.38, blk, RZ), boxGeo(0.05, 0.12, 0.025, 0, -0.04, 0.48, blk)); // 접이 개머리
        const cy = [cylGeo(0.085, 0.085, 0.22, 18, 0, 0, 0, 0x3a3d33, RZ)];
        for (let i = 0; i < 6; i++) { const a = i / 6 * Math.PI * 2 + Math.PI / 2; cy.push(cylGeo(0.026, 0.026, 0.008, 10, Math.cos(a) * 0.052, Math.sin(a) * 0.052, -0.112, 0x5a6438, RZ), cylGeo(0.012, 0.012, 0.01, 8, Math.cos(a) * 0.052, Math.sin(a) * 0.052, -0.116, 0xd8c040, RZ)); }
        for (let i = 0; i < 6; i++) { const a = i / 6 * Math.PI * 2; cy.push(boxGeo(0.012, 0.012, 0.2, Math.cos(a) * 0.084, Math.sin(a) * 0.084, 0, 0x2a2c26)); }
        add('cyl', cy, null);
    } else if (kind === 'tesla') {
        P.push(boxGeo(0.085, 0.1, 0.42, 0, 0, 0.08, 0xc8ccd0));                              // 흰 몸통
        P.push(boxGeo(0.087, 0.04, 0.2, 0, 0.02, 0.1, 0x24282c), boxGeo(0.088, 0.015, 0.4, 0, -0.035, 0.08, 0xd8b020)); // 검은 판·노란 띠
        P.push(boxGeo(0.016, 0.022, 0.46, 0.032, 0.0, -0.33, cu), boxGeo(0.016, 0.022, 0.46, -0.032, 0.0, -0.33, cu)); // 가속 레일 2
        for (let i = 0; i < 3; i++) P.push(cylGeo(0.062, 0.062, 0.02, 18, 0, 0.0, -0.18 - i * 0.12, cu, RZ), cylGeo(0.05, 0.05, 0.022, 18, 0, 0.0, -0.18 - i * 0.12, 0x2a2420, RZ)); // 코일 고리
        P.push(boxGeo(0.06, 0.03, 0.05, 0, 0.065, 0.12, 0x24282c), boxGeo(0.045, 0.02, 0.003, 0, 0.068, 0.094, 0x40e0ff)); // 화면
        const pg = boxGeo(0.04, 0.12, 0.05, 0, -0.11, 0.2, 0x24282c); pg.rotateX(0.2); P.push(pg);
        P.push(boxGeo(0.02, 0.02, 0.2, 0, -0.02, 0.38, 0x24282c), boxGeo(0.02, 0.02, 0.2, 0, 0.04, 0.38, 0x24282c), boxGeo(0.05, 0.11, 0.02, 0, 0.0, 0.48, 0x24282c)); // 뼈대 개머리
        add('coil', [cylGeo(0.01, 0.01, 0.48, 8, 0, 0.0, -0.33, 0xffffff, RZ), sphGeo(0.018, 0, 0, -0.57, 0xffffff)], new THREE.MeshBasicMaterial({ color: 0x60c0ff }));
        add('mag', [boxGeo(0.05, 0.08, 0.1, 0, 0, 0, 0x24282c), boxGeo(0.052, 0.012, 0.102, 0, 0.02, 0, 0x40e0ff)], null);
    }
    // ⭐ 전설 무기 전용 전설 파츠 모양(산 뒤에만 보임). parent: 그 부품에 붙음(좌표는 그 부품 기준), replace: 기본 부품을 숨김
    const OPS = [];
    const op = (id, parts, parent, mat, replace) => OPS.push({ id, parts, parent, mat, replace });
    const red = 0xc82020, yel = 0xe0b020, wht = 0xeeeeee, cyan = 0x40e0ff;
    if (kind === 'minigun') {
        const ch = [];
        for (let i = 0; i < 5; i++) { const u = i / 4; ch.push(boxGeo(0.05, 0.045, 0.07, -0.1 - u * 0.03, -0.03 - u * 0.15, 0.1 + u * 0.26, brass)); }
        ch.push(cylGeo(0.035, 0.035, 0.2, 10, -0.12, -0.17, 0.32, 0x2a2a2a, 0.6));
        op('o_mini_pack', ch, null, null, 'mag');
        op('o_mini_he', [cylGeo(0.078, 0.078, 0.02, 16, 0, 0, -0.6, red, RZ), cylGeo(0.078, 0.078, 0.012, 16, 0, 0, -0.57, yel, RZ), cylGeo(0.078, 0.078, 0.02, 16, 0, 0, -0.12, red, RZ)]);
        const mo = [cylGeo(0.085, 0.085, 0.09, 18, 0, 0.01, 0.33, 0xd87a1a, RZ)];
        for (let i = 0; i < 4; i++) mo.push(cylGeo(0.092, 0.092, 0.008, 18, 0, 0.01, 0.295 + i * 0.022, 0x222222, RZ));
        op('o_mini_ins', mo);
    } else if (kind === 'aa12') {
        op('o_aa_drum', [cylGeo(0.1, 0.1, 0.075, 20, -0.08, 0, 0, 0x1e1f1d, 0, RZ), cylGeo(0.07, 0.07, 0.078, 16, -0.08, 0, 0, 0xd05a1a, 0, RZ), boxGeo(0.09, 0.04, 0.05, -0.04, 0.07, 0, blk)], 'mag');
        op('o_aa_wp', [cylGeo(0.102, 0.102, 0.02, 20, 0.0, 0, 0, wht, 0, RZ), cylGeo(0.085, 0.085, 0.08, 16, 0, 0, 0, 0x9aa0a0, 0, RZ)], 'mag');
        op('o_aa_frag', [boxGeo(0.06, 0.06, 0.08, 0, 0.02, -0.47, 0x2a2a2a), cylGeo(0.035, 0.035, 0.012, 12, 0, 0.02, -0.44, yel, RZ), cylGeo(0.035, 0.035, 0.012, 12, 0, 0.02, -0.5, yel, RZ)]);
    } else if (kind === 'barrett') {
        op('o_bar_he', [boxGeo(0.047, 0.03, 0.112, 0, 0.04, 0, red), boxGeo(0.047, 0.012, 0.112, 0, 0.02, 0, yel)], 'mag');
        op('o_bar_auto', [boxGeo(0.05, 0.22, 0.12, 0, -0.06, 0, 0x1c1d1f), boxGeo(0.052, 0.012, 0.122, 0, -0.16, 0, yel)], 'mag');
        op('o_bar_du', [cylGeo(0.03, 0.03, 0.3, 14, 0, 0, -0.55, 0xd0d4d8, RZ), cylGeo(0.032, 0.032, 0.02, 14, 0, 0, -0.42, 0x30a040, RZ), cylGeo(0.032, 0.032, 0.02, 14, 0, 0, -0.68, 0x30a040, RZ)], 'bolt');
    } else if (kind === 'm32') {
        const dr = [cylGeo(0.1, 0.1, 0.18, 20, 0, 0, 0.02, 0x3a3d33, RZ)];
        for (let i = 0; i < 3; i++) dr.push(cylGeo(0.103, 0.103, 0.012, 20, 0, 0, -0.06 + i * 0.07, yel, RZ));
        op('o_m32_drum', dr, 'cyl');
        const cl = [];
        for (let i = 0; i < 6; i++) { const a = i / 6 * Math.PI * 2 + Math.PI / 2; cl.push(cylGeo(0.022, 0.022, 0.008, 10, Math.cos(a) * 0.052, Math.sin(a) * 0.052, -0.118, red, RZ)); }
        op('o_m32_cluster', cl, 'cyl');
        op('o_m32_homing', [boxGeo(0.045, 0.04, 0.08, 0, 0.1, -0.12, 0x24282c), cylGeo(0.016, 0.016, 0.01, 10, 0, 0.1, -0.165, 0x3080ff, RZ), boxGeo(0.01, 0.04, 0.01, 0.02, 0.135, -0.1, blk)]);
    } else if (kind === 'tesla') {
        op('o_tes_cap', [cylGeo(0.028, 0.028, 0.24, 12, 0.065, -0.01, 0.06, wht, RZ), cylGeo(0.028, 0.028, 0.24, 12, -0.065, -0.01, 0.06, wht, RZ),
            cylGeo(0.03, 0.03, 0.03, 12, 0.065, -0.01, 0.0, cyan, RZ), cylGeo(0.03, 0.03, 0.03, 12, -0.065, -0.01, 0.0, cyan, RZ), cylGeo(0.03, 0.03, 0.03, 12, 0.065, -0.01, 0.12, cyan, RZ), cylGeo(0.03, 0.03, 0.03, 12, -0.065, -0.01, 0.12, cyan, RZ)]);
        op('o_tes_storm', [cylGeo(0.085, 0.085, 0.022, 20, 0, 0, -0.24, cu, RZ), cylGeo(0.085, 0.085, 0.022, 20, 0, 0, -0.36, cu, RZ), cylGeo(0.012, 0.012, 0.06, 8, 0, 0.07, -0.3, cu), sphGeo(0.03, 0, 0.11, -0.3, cu, 12, 10)]);
        op('o_tes_inf', [cylGeo(0.075, 0.075, 0.03, 20, 0, 0.0, 0.3, 0xffffff, RZ)], null, new THREE.MeshBasicMaterial({ color: 0x9a60ff }));
    }
    const rgba = (g) => {
        const c = g.getAttribute('color'), out = new Float32Array(c.count * 4);
        for (let i = 0; i < c.count; i++) { out[i * 4] = c.getX(i); out[i * 4 + 1] = c.getY(i); out[i * 4 + 2] = c.getZ(i); out[i * 4 + 3] = 0.9; }
        g.setAttribute('color', new THREE.BufferAttribute(out, 4));
        return g;
    };
    const root = new THREE.Group();
    root.add(new THREE.Mesh(rgba(mergeGeometries(P)), new THREE.MeshStandardMaterial({ vertexColors: true })));
    // 움직이는 부품: 기하는 회전축(원점) 기준, 자리는 mesh.position 으로
    const HOME = {
        minigun: { barrels: [0, 0.0, -0.33], mag: [-0.16, -0.05, 0.1] },
        aa12: { mag: [0, -0.15, -0.06] },
        barrett: { bolt: [0, 0, 0], mag: [0, -0.14, 0.0] },
        m32: { cyl: [0, -0.052, 0.0] },
        tesla: { coil: [0, 0, 0], mag: [0, -0.1, -0.04] }
    }[kind] || {};
    for (const name in sub) {
        const m = new THREE.Mesh(sub[name].mat ? mergeGeometries(sub[name].parts) : rgba(mergeGeometries(sub[name].parts)), sub[name].mat || new THREE.MeshStandardMaterial({ vertexColors: true }));
        if (sub[name].mat) m.userData.keepMat = true;
        m.name = name;
        const h = HOME[name] || [0, 0, 0];
        m.position.set(h[0], h[1], h[2]);
        root.add(m);
    }
    for (const o of OPS) {
        const m = new THREE.Mesh(o.mat ? mergeGeometries(o.parts) : rgba(mergeGeometries(o.parts)), o.mat || new THREE.MeshStandardMaterial({ vertexColors: true }));
        if (o.mat) m.userData.keepMat = true;
        m.name = 'op';
        m.userData.opId = o.id;
        m.userData.replace = o.replace || null;
        const par = o.parent && root.getObjectByName(o.parent);
        (par || root).add(m);
    }
    return root;
}

// 직접 만든 총(정점 색): MP5, RPG-7(PG-7 탄두 장전 상태). 총구는 -Z
export function procGun(kind) {
    if (/^(minigun|aa12|barrett|m32|tesla)$/.test(kind)) return legendGun(kind);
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
