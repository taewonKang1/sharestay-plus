// 좀비 하우스 3D — 움직이는 것들: 좀비 9종(보스 3 포함, 뼈대 애니메이션), 터렛 7종, 금고, 계단 철문, 함정, 장식, 메뉴 배경 좀비
// 모델: Quaternius(CC0) 사람·좀비 GLB(정점 색, 텍스처 없음) — 종류마다 옷·피부 색을 바꾸고 소품(리모컨·뿔·가시·종기)을 뼈에 붙임.
// 키(층 단위)는 geo3d.ZH 와 같아 사격 판정(weapons.js)과 그림이 일치. 머리 비율은 모델의 목 뼈 높이에서 잼.
import * as THREE from '../vendor/three/three.module.min.js';
import { GLTFLoader } from '../vendor/three/GLTFLoader.js';
import * as SkeletonUtils from '../vendor/three/SkeletonUtils.js';
import { mergeGeometries } from '../vendor/three/BufferGeometryUtils.js';
import { FH, RAIL, zH, boxGeo, cylGeo, sphGeo, paint } from './geo3d.js';
import * as T from './tex3d.js';
import { SkyFx } from './act2_3d.js';   // 2부: 회수반 헬기(나는 보스)·백신탄 Zzz

const DD = window.DD;
const S = DD.State;
const TAU = Math.PI * 2;
function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }
function lerpAng(a, b, t) { let d = b - a; while (d > Math.PI) d -= TAU; while (d < -Math.PI) d += TAU; return a + d * t; }

// 역할(정점 색 알파): 0 피부 1 윗옷 2 바지 3 머리카락 4 신발 5 눈 6 양말 7 기타
const TYPES = {
    z_slow: { src: 'zombie', anim: 'zombie', walk: 'walk', tint: '#8fae7e' },
    z_runner: { src: 'man_casual', anim: 'human', walk: 'run', pal: ['#8ea46c', '#9c3426', '#34425e', '#2a2018', '#2c2622', '#d8e0a0', '#6a6a6a', '#6a3a2a'], arms: 0.5 },
    z_tank: { src: 'man_suit', anim: 'human', walk: 'walk', pal: ['#7a8c5a', '#2b2d36', '#24252c', '#1a1814', '#151515', '#e0e8a0', '#444', '#702a22'], sx: 1.42, arms: 0.9 },
    z_splatter: { src: 'man_shirt', anim: 'human', walk: 'walk', pal: ['#a9b44c', '#cfc79a', '#5a4a30', '#3a3020', '#2b241c', '#f0ff80', '#777', '#8a9a30'], sx: 1.3, arms: 0.8, boils: true },
    z_remote: { src: 'man_long', anim: 'human', walk: 'walk', pal: ['#8b9b72', '#3f5f80', '#383838', '#5a4632', '#202020', '#e0e8a0', '#666', '#40506a'], arms: 0.6, remote: true },
    z_sparkle: { src: 'woman', anim: 'human', walk: 'run', pal: ['#b4bc94', '#e266c2', '#7a3a8a', '#e8d060', '#c040a0', '#ffffff', '#ddd', '#ffd0f0'], arms: 0.4, sparkle: true },
    z_boss_grant: { src: 'zombie', anim: 'zombie', walk: 'walk', tint: '#6e7a62', boss: true },
    z_boss_demon: { src: 'man_casual', anim: 'human', walk: 'run', pal: ['#a8301e', '#1a1010', '#2a0c0c', '#120606', '#0c0c0c', '#ffd000', '#222', '#ff5a1a'], sx: 1.05, horns: true, boss: true, arms: 0.3 },
    z_boss_hybrid: { src: 'man_suit', anim: 'human', walk: 'walk', pal: ['#6a5a8c', '#3a5a2a', '#4a2a5a', '#1c1426', '#141414', '#ff3a3a', '#444', '#9a3ad0'], sx: 1.5, spikes: true, boss: true, arms: 1.0 },
    // 2부(js/act2.js): 탈출 실험체(하늘색 환자복) · 회수반(노란 방호복) · 0번 환자 최 부장(낡은 회색 정장·빨간 넥타이)
    z_lab: { src: 'man_shirt', anim: 'human', walk: 'run', pal: ['#a8c094', '#a8d4e4', '#a8d4e4', '#3a3a34', '#d8d8d0', '#ff9a3a', '#d8d8d0', '#f4f4f0'], arms: 0.5 },
    z_hazmat: { src: 'man_long', anim: 'human', walk: 'walk', pal: ['#9aa880', '#f0c418', '#e8b810', '#202020', '#2a2a2a', '#40e0ff', '#2a2a2a', '#1a1a1a'], sx: 1.15, arms: 0.8 },
    // 3부(js/act3.js): 부품 운반 좀비(주황 작업복·파란 가방 색) · 둥지 여왕(보라 거구, 가시)
    z_courier: { src: 'man_long', anim: 'human', walk: 'run', pal: ['#94a874', '#e07a28', '#3a4a6a', '#2a2018', '#202020', '#e0e8a0', '#555', '#2b6bd6'], sx: 1.1, arms: 0.6 },
    z_queen: { src: 'zombie', anim: 'zombie', walk: 'walk', tint: '#8a5aa8', boss: true },
    z_boss_choi: { src: 'man_suit', anim: 'human', walk: 'walk', pal: ['#8a9a6e', '#5a5e68', '#44484f', '#2a2a2a', '#111111', '#ffcc00', '#333', '#c02020'], sx: 1.6, boss: true, arms: 1.0 }
};
const FILES = ['man_casual', 'man_suit', 'man_long', 'man_shirt', 'woman', 'zombie'];

const _v = new THREE.Vector3(), _v2 = new THREE.Vector3(), _q = new THREE.Quaternion(), _e = new THREE.Euler();
const _sphere = new THREE.Sphere();

export class Actors {
    constructor(C) {
        this.C = C;
        this.root = new THREE.Group(); this.root.name = 'actors';
        C.scene.add(this.root);
        this.gltf = {};
        this.tpl = {};          // 종류 → 준비된 본보기
        this.inst = new Map();  // 좀비 id → 인스턴스
        this.corpses = [];
        this.turrets = new Map();
        this.flashT = {};
        this.decorLamps = [];
        this.loaded = false;
        this.menuZ = null;
        this.static = new THREE.Group(); this.static.name = 'props';
        this.root.add(this.static);
        this.propKey = '';
        this.zmat = T.vcol(0.78, 0.0);
        this.load();
        DD.Bus.on('turret:fired', (p) => { if (p) this.flashT[p.tid + ':' + (p.mountId || '')] = 0.08; this.lastTurretFire = p; });
        DD.Bus.on('heart:hit', () => { this.heartFlash = 0.15; });
        DD.Bus.on('gate:hit', (p) => { const gm = p && this.gateMeshes && this.gateMeshes[p.gate]; if (gm) gm.shake = 0.2; });
    }

    // ---------------------------------------------------------------- 불러오기
    load() {
        const loader = new GLTFLoader();
        let left = FILES.length;
        for (const f of FILES) {
            loader.load('assets/3d/' + f + '.glb', (g) => {
                this.gltf[f] = g;
                if (--left === 0) this.prepare();
            }, undefined, (err) => {
                console.warn('[3d] model load failed', f, err && err.message);
                if (--left === 0) this.prepare();
            });
        }
    }
    prepare() {
        const H = this.gltf.man_casual, Z = this.gltf.zombie;
        const clipsH = {}, clipsZ = {};
        if (H) for (const c of H.animations) {
            const n = c.name.split('|').pop();
            if (n === 'Man_Walk') clipsH.walk = c; else if (n === 'Man_Run') clipsH.run = c; else if (n === 'Man_Punch') clipsH.attack = c;
            else if (n === 'Man_Death') clipsH.death = c; else if (n === 'Man_Idle') clipsH.idle = c; else if (n === 'Man_SwordSlash') clipsH.slam = c;
        }
        if (Z) for (const c of Z.animations) {
            const n = c.name.split('|').pop();
            if (n === 'ZombieWalk') clipsZ.walk = c; else if (n === 'ZombieRun') clipsZ.run = c; else if (n === 'ZombieBite') clipsZ.attack = c; else if (n === 'ZombieIdle') clipsZ.idle = c;
        }
        // 사람 애니메이션 길에서 뿌리 이동(앞으로 나아감) 빼기: 'Bone'/'Body' 위치 트랙의 가로 성분 고정
        for (const k in clipsH) clipsH[k] = stripRoot(clipsH[k]);
        for (const k in clipsZ) clipsZ[k] = stripRoot(clipsZ[k]);
        this.clips = { human: clipsH, zombie: clipsZ };
        for (const type in TYPES) {
            const def = TYPES[type];
            const g = this.gltf[def.src];
            if (!g) continue;
            try { this.tpl[type] = this.makeTemplate(type, def, g); } catch (e) { console.warn('[3d] template', type, e); }
        }
        this.loaded = true;
        // 이미 만든 자리표시 인스턴스는 다시 만들게
        for (const [id, it] of this.inst) { this.root.remove(it.obj); }
        this.inst.clear();
    }
    makeTemplate(type, def, g) {
        const scene = g.scene;
        // 색 바꾸기: 정점 색(RGBA, 알파=역할) → RGB 새로
        let geo = null, skinned = null;
        scene.traverse(o => { if (o.isSkinnedMesh && !skinned) skinned = o; });
        if (!skinned) throw new Error('no skinned mesh');
        const src = skinned.geometry;
        geo = src.clone();
        const col = src.getAttribute('color');
        const n = col.count, out = new Float32Array(n * 3);
        const pal = def.pal ? def.pal.map(h => new THREE.Color(h)) : null;
        const tint = def.tint ? new THREE.Color(def.tint) : null;
        const rnd = mulberry(type.length * 97 + 13);
        for (let i = 0; i < n; i++) {
            let r = col.getX(i), gg = col.getY(i), b = col.getZ(i);
            if (col.normalized === false && r > 1.5) { r /= 255; gg /= 255; b /= 255; }
            const a = col.itemSize === 4 ? col.getW(i) : 1;
            const role = Math.max(0, Math.min(7, Math.floor(a * 8)));
            if (pal) {
                const c = pal[role];
                // 원래 밝기 차이를 조금 살림(음영)
                const l0 = (r + gg + b) / 3, k = 0.75 + 0.5 * Math.min(1, l0 * 1.6);
                r = c.r * k; gg = c.g * k; b = c.b * k;
                if (role === 1 || role === 2) { const dirt = 0.8 + rnd() * 0.25; r *= dirt; gg *= dirt; b *= dirt; }
            } else if (tint) { r *= tint.r * 1.2; gg *= tint.g * 1.2; b *= tint.b * 1.2; }
            out[i * 3] = r; out[i * 3 + 1] = gg; out[i * 3 + 2] = b;
        }
        geo.setAttribute('color', new THREE.BufferAttribute(out, 3));
        // 본보기 장면 복제 → 원래 기하를 새 기하로
        const proto = SkeletonUtils.clone(scene);
        proto.traverse(o => { if (o.isSkinnedMesh) { o.geometry = geo; o.material = this.zmat; } });
        // 크기 재기(가만히 선 자세)
        const clips = this.clips[def.anim];
        const mixer = new THREE.AnimationMixer(proto);
        if (clips.idle) { mixer.clipAction(clips.idle).play(); mixer.update(0.01); }
        proto.updateMatrixWorld(true);
        const box = new THREE.Box3().setFromObject(proto, true);
        const hgt = Math.max(0.01, box.max.y - box.min.y);
        let neckY = null, headBone = null, handBone = null, spineBone = null;
        proto.traverse(o => {
            if (!o.isBone) return;
            const nm = o.name.toLowerCase();
            if (nm === 'neck') { o.getWorldPosition(_v); neckY = _v.y; }
            if (nm === 'head') headBone = o.name;
            if (!handBone && (nm === 'palmr' || nm === 'palm_r' || nm === 'righthand')) handBone = o.name;
            if (!spineBone && (nm === 'torso' || nm === 'spine2')) spineBone = o.name;
        });
        const headFrac = neckY != null ? clamp((box.max.y - neckY) / hgt, 0.12, 0.3) : 0.2;
        const width = Math.max(box.max.x - box.min.x, box.max.z - box.min.z) / hgt;
        mixer.stopAllAction();
        // 모델이 앞으로 보는 방향: 대부분 +Z
        return { type, def, proto, clips, hgt, minY: box.min.y, headFrac, width, headBone, handBone, spineBone, footOff: box.min.y };
    }

    headFrac(z) { const t = this.tpl[z && z.type]; return t ? t.headFrac : 0.2; }
    halfWidth(z) {
        if (z && z.fly) return 0.95;           // 2부 헬기 몸통
        const h = zH(z) * FH, t = this.tpl[z && z.type];
        const sx = t && t.def.sx ? t.def.sx : 1;
        // 몸통 반폭(어깨 너비의 0.75): 사람 키의 약 0.13 × 가로 배율
        return h * 0.13 * sx * 0.75 + 0.06;
    }

    // ---------------------------------------------------------------- 인스턴스
    makeInstance(z) {
        const t = this.tpl[z.type] || this.tpl.z_slow;
        const obj = new THREE.Group();
        obj.name = 'z' + z.id;
        if (!t) {
            // 모델이 아직 없음: 자리표시 상자
            const m = new THREE.Mesh(new THREE.CapsuleGeometry(0.18, 0.5, 4, 8), new THREE.MeshStandardMaterial({ color: 0x6a8a50 }));
            m.userData.ownGeo = true; m.userData.ownMat = true;
            m.position.y = 0.45;
            obj.add(m);
            this.root.add(obj);
            return { obj, t: null, z, placeholder: true };
        }
        const model = SkeletonUtils.clone(t.proto);
        const mat = this.zmat.clone();
        mat.emissive = new THREE.Color(0, 0, 0);
        let mesh = null;
        model.traverse(o => { if (o.isSkinnedMesh) { o.material = mat; o.frustumCulled = false; o.castShadow = true; o.receiveShadow = false; mesh = o; } });
        const def = t.def;
        const target = zH(z) * FH;
        const k = target / t.hgt;
        model.scale.set(k * (def.sx || 1), k, k * (def.sx || 1) * 0.92 + k * 0.08);
        model.position.y = -t.minY * k;
        obj.add(model);
        // 소품
        const bones = {};
        model.traverse(o => { if (o.isBone) bones[o.name] = o; });
        const attach = (boneName, geo, m, scaleFix) => {
            const b = bones[boneName];
            if (!b) return null;
            const mm = new THREE.Mesh(geo, m || T.vcol(0.6, 0.1));
            mm.userData.ownGeo = true;          // 좀비마다 새로 합친 소품 형상 → dispose 에서 해제
            if (m) mm.userData.ownMat = true;
            // 뼈 크기 비율을 상쇄(모델 축척 k 가 뼈 공간에 이미 곱해져 있음)
            const ws = 1 / k;
            mm.scale.setScalar(ws * (scaleFix || 1));
            mm.castShadow = true;
            b.add(mm);
            return mm;
        };
        if (def.remote && t.handBone) attach(t.handBone, mergeGeometries([boxGeo(0.05, 0.16, 0.025, 0, 0.06, 0, 0x1a1a1a), boxGeo(0.02, 0.02, 0.01, 0, 0.11, 0.015, 0xff2020), boxGeo(0.03, 0.03, 0.008, 0, 0.05, 0.014, 0x404040)]));
        if (def.horns && t.headBone) {
            const g = mergeGeometries([cylGeo(0, 0.035, 0.18, 6, 0.08, 0.2, 0, 0x2a1a10, 0, -0.5), cylGeo(0, 0.035, 0.18, 6, -0.08, 0.2, 0, 0x2a1a10, 0, 0.5)]);
            attach(t.headBone, g);
        }
        if (def.spikes && t.spineBone) {
            const parts = [];
            for (let i = 0; i < 6; i++) parts.push(cylGeo(0, 0.04, 0.2, 5, (i % 2 ? 0.08 : -0.08), 0.05 + i * 0.06, -0.12, 0x9a3ad0, -1.1, 0));
            attach(t.spineBone, mergeGeometries(parts));
        }
        if (def.boils && t.spineBone) {
            const parts = [];
            const r = mulberry(z.id * 7 + 3);
            for (let i = 0; i < 7; i++) parts.push(sphGeo(0.03 + r() * 0.035, (r() - 0.5) * 0.26, r() * 0.25, 0.1 + r() * 0.06, 0x9ad040, 6, 5));
            attach(t.spineBone, mergeGeometries(parts), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.3, emissive: 0x304010 }));
        }
        this.root.add(obj);
        const mixer = new THREE.AnimationMixer(model);
        const acts = {};
        for (const k2 in t.clips) acts[k2] = mixer.clipAction(t.clips[k2]);
        if (acts.death) { acts.death.setLoop(THREE.LoopOnce, 1); acts.death.clampWhenFinished = true; }
        if (acts.slam) { acts.slam.setLoop(THREE.LoopRepeat); }
        const it = { obj, model, mesh, mat, t, z, mixer, acts, cur: null, k, phase: Math.random() * 10, lastX: z.x, lastY: z.y, spd: 0, face: z.dir != null ? z.dir : 0,
            dead: false, deadT: 0, animAcc: 0, bones };
        this.play(it, 'walk', 0);
        return it;
    }
    play(it, name, fade) {
        const a = it.acts[name] || it.acts.walk;
        if (!a || it.cur === a) return;
        a.reset();
        a.play();
        if (it.cur && fade > 0) { a.crossFadeFrom(it.cur, fade, false); }
        else if (it.cur) it.cur.stop();
        a.time = it.phase % Math.max(0.1, a.getClip().duration);
        it.cur = a;
        it.curName = name;
    }
    // 좀비 하나를 치움: 장면에서 빼고 GPU 자원까지 해제(예전엔 뼈 텍스처·소품 형상이 남아 좀비 하나마다 텍스처 1개·형상 1개씩 쌓였다)
    dispose(it) {
        this.root.remove(it.obj);
        if (it.mat) it.mat.dispose();
        if (it.mixer) { it.mixer.stopAllAction(); if (it.model) it.mixer.uncacheRoot(it.model); }
        it.obj.traverse(o => {
            if (o.isSkinnedMesh && o.skeleton) o.skeleton.dispose();
            if (o.userData.ownGeo && o.geometry) o.geometry.dispose();
            if (o.userData.ownMat && o.material) o.material.dispose();
        });
    }

    // ---------------------------------------------------------------- 화면마다
    update(dt, isMenu) {
        const C = this.C;
        const zs = isMenu ? this.menuZombies(dt) : (S.zombies || []);
        const seen = new Set();
        const cam = C.camera.position;
        if (!isMenu) { if (!this.a2sky) this.a2sky = new SkyFx(this.root); this.a2sky.update(dt, C); }
        for (const z of zs) {
            if (z.fly) continue;               // 2부 헬기는 SkyFx 가 그림
            seen.add(z.id);
            let it = this.inst.get(z.id);
            if (it && it.placeholder && this.loaded) { this.dispose(it); it = null; }
            if (!it) { it = this.makeInstance(z); this.inst.set(z.id, it); }
            it.z = z;
            this.updateZombie(it, z, dt, cam);
        }
        // 사라진 좀비: 죽는 중이었으면 시체로 남김
        for (const [id, it] of this.inst) {
            if (seen.has(id)) continue;
            this.inst.delete(id);
            if (it.placeholder || isMenu || !it.wasDying) { this.dispose(it); continue; }
            it.dead = true; it.deadT = 0;
            this.corpses.push(it);
            if (this.corpses.length > 14) this.dispose(this.corpses.shift());
        }
        for (let i = this.corpses.length - 1; i >= 0; i--) {
            const it = this.corpses[i];
            it.deadT += dt;
            this.corpseStep(it, dt);
            if (it.deadT > 3.2) { this.dispose(it); this.corpses.splice(i, 1); }
        }
        if (!isMenu) { this.syncTurrets(dt); this.syncProps(dt); }
        else { for (const [k, o] of this.turrets) { this.root.remove(o.obj); freeObj(o.obj); } this.turrets.clear(); this.static.visible = false; }
        for (const k in this.flashT) { this.flashT[k] -= dt; if (this.flashT[k] <= 0) delete this.flashT[k]; }
        this.heartFlash = Math.max(0, (this.heartFlash || 0) - dt);
    }

    updateZombie(it, z, dt, cam) {
        const C = this.C;
        const obj = it.obj;
        const feet = ((z.fl | 0) + (z.climbZ || 0)) * FH;
        let x = z.x, y = z.y, elev = 0;
        // 얇은 벽을 부수는 좀비는 판 바로 앞에 붙여 그림
        const w = C.world;
        if (z.state === 'attack' && z.mode === 'house' && !(z.fl | 0) && w && w.fp && !w.insideRect(x, y)) {
            const qx = clamp(x, w.rx0, w.rx1), qy = clamp(y, w.rz0, w.rz1), qd = Math.hypot(x - qx, y - qy);
            if (qd > 0.3 && qd < 1.0) { const qk = (qd - 0.3) / qd; x -= (x - qx) * qk; y -= (y - qy) * qk; }
        }
        // 등장: 땅에서 솟아오름
        const hgt = zH(z) * FH;
        if (z.state === 'spawn') { const st = clamp(z.spawnT || 0, 0, 1); const e = 1 - Math.pow(1 - st, 2); elev = -(1 - e) * hgt * 1.02; }
        obj.position.set(x, feet + elev, y);
        // 속도(그림 기준)
        const mv = Math.hypot(z.x - it.lastX, z.y - it.lastY);
        it.lastX = z.x; it.lastY = z.y;
        if (dt > 0) it.spd += ((mv < 1 ? mv / dt : 0) - it.spd) * Math.min(1, dt * 8);
        // 방향
        let want = z.dir;
        if (want == null) want = it.face;
        it.face = lerpAng(it.face, want, Math.min(1, dt * 10));
        obj.rotation.y = Math.PI / 2 - it.face;
        if (it.placeholder) return;
        // 화면 밖·멀리: 애니메이션 덜 자주
        const dist = Math.hypot(x - cam.x, y - cam.z);
        _sphere.center.set(x, feet + hgt / 2, y); _sphere.radius = hgt;
        const inView = C.frustum.intersectsSphere(_sphere);
        obj.visible = inView || dist < 3;
        // 2부 지하: 땅 위·아래가 다르면 숨김(계단 근처만 보임)
        if (obj.visible && ((feet < -0.6 * FH) !== (C.viewer.fl < 0)) && dist > 4) obj.visible = false;
        // 상태 → 동작
        const st = z.state;
        let want2 = 'walk', ts = 1;
        const def = it.t.def;
        if (st === 'dying') { want2 = it.acts.death ? 'death' : 'idle'; it.wasDying = true; }
        // 벽·문·창·철문·금고를 칠 때(침 뱉는 리모컨 제외): 서서 두 팔을 들어 내리치는 동작(공격 간격에 맞춤 — pose)
        const pound = st === 'attack' && (z.mode === 'house' || z.mode === 'heart') && !it.t.def.remote && z.type !== 'z_remote';
        it.pound = pound;
        if (pound) want2 = 'idle';
        else if (st === 'attack' || st === 'windup') want2 = 'attack';
        else if (st === 'queue' || (st !== 'climb' && st !== 'spawn' && it.spd < 0.05)) want2 = 'idle';
        else if (st === 'spawn') want2 = 'idle';
        else want2 = def.walk === 'run' && it.acts.run ? 'run' : 'walk';
        if (z.boss && st === 'windup' && it.acts.slam) want2 = 'slam';
        this.play(it, want2, st === 'dying' ? 0.1 : 0.25);
        if (want2 === 'walk' || want2 === 'run') {
            // 걸음 속도에 맞춤(발 미끄러짐 줄임): 걷기 클립 자연 속도 ≈ 키의 0.55 / 초
            const nat = (want2 === 'run' ? 1.5 : 0.62) * hgt;
            ts = clamp(it.spd / nat, 0.35, 2.2);
            if (st === 'climb') ts = Math.max(ts, 0.8);
        } else if (want2 === 'attack') ts = z.boss ? 0.8 : 1.15;
        else if (want2 === 'death') ts = 1.8;
        if (it.cur) it.cur.timeScale = ts;
        // 애니메이션 단계(LOD): 멀거나 안 보이면 2~4 화면마다
        const every = !obj.visible ? 6 : dist > 22 ? 3 * (C.Q.anim || 1) : dist > 11 ? 2 * (C.Q.anim || 1) : (C.Q.anim > 2 ? 2 : 1);
        it.animAcc += dt;
        if (((C.frame + z.id) % every) === 0 || it.animAcc > 0.25) {
            it.mixer.update(it.animAcc);
            it.animAcc = 0;
            this.pose(it, z, st, def);
        }
        // 재질: 맞으면 번쩍, 얼면 파랗게, 투명(반짝이 깜빡임), 보스 준비는 붉게
        const m = it.mat;
        let er = 0, eg = 0, eb = 0;
        if (z.hitFlash > 0) { const f = clamp(z.hitFlash / 0.12, 0, 1) * 0.6; er = eg = eb = f; }
        if (z.state === 'windup' || z.windupT > 0) { const pul = 0.5 + 0.5 * Math.sin(C.time * 30); er = Math.max(er, 0.35 + 0.35 * pul); eg = Math.max(eg, 0.04); }
        if (def.sparkle) { const s = 0.5 + 0.5 * Math.sin(C.time * 9 + z.id); er += 0.18 * s; eg += 0.08 * s; eb += 0.2 * s; }
        if (def.boss && C.nightT > 0.5 && def.horns) { er += 0.08; }
        m.emissive.setRGB(er, eg, eb);
        if (z.freezeT > 0) m.color.setRGB(0.65, 0.85, 1.5);
        else if (z.slowT > 0) m.color.setRGB(0.85, 1.05, 0.7);
        else m.color.setRGB(1, 1, 1);
        let alpha = z.alpha != null ? clamp(z.alpha, 0.05, 1) : 1;
        if (st === 'dying') { const t = 1 - clamp((z.dyingT || 0) / 0.5, 0, 1); m.color.multiplyScalar(1 - 0.3 * t); }
        const tr = alpha < 0.99;
        if (m.transparent !== tr) { m.transparent = tr; m.depthWrite = !tr; m.needsUpdate = true; }
        m.opacity = alpha;
        it.mesh.castShadow = !tr;
        // 체력바
        if (obj.visible && st !== 'dying' && st !== 'spawn' && z.hp < z.maxHp && z.maxHp > 0 && dist < 16 && !this.menu) {
            const p = C.project(x, y, (feet + hgt) / FH + 0.06);
            if (p) C.hud.bars.push({ x: p.x, y: p.y - 4, w: Math.max(14, Math.min(60, 26 * (z.boss ? 2 : 1) * 4 / Math.max(1.5, p.depth) )), f: clamp(z.hp / z.maxHp, 0, 1), boss: !!z.boss });
        }
    }

    // 애니메이션 위에 덧입히는 자세: 좀비처럼 팔 앞으로, 고개 숙임, 맞으면 움찔, 계단에서 앞으로 숙임
    pose(it, z, st, def) {
        const b = it.bones;
        const hit = z.hitFlash > 0 ? clamp(z.hitFlash / 0.12, 0, 1) : 0;
        // 세계 기준 옆축(모델 +X) — 이 축으로 돌리면 앞뒤로 숙이거나 팔을 앞으로 듦
        _ax.set(1, 0, 0).applyQuaternion(it.obj.quaternion);
        if (it.t.def.anim === 'human') {
            const arms = (def.arms || 0) * (st === 'attack' || st === 'dying' ? 0 : 1);
            if (arms > 0) {
                worldRot(b.UpperArmL, _ax, -1.25 * arms);
                worldRot(b.UpperArmR, _ax, -1.25 * arms);
            }
            worldRot(b.Neck, _ax, 0.3 - hit * 0.5);
            if (st === 'climb') worldRot(b.Torso, _ax, 0.22);
            if (hit > 0) worldRot(b.Torso, _ax, -hit * 0.35);
        } else {
            if (hit > 0) worldRot(b.Spine2, _ax, -hit * 0.4);
            if (st === 'climb') worldRot(b.Spine, _ax, 0.2);
        }
        // 뼈대 없는 쓰러짐(좀비 GLB 에는 죽는 동작이 없음)
        if (it.pound) {
            // 내리치기: 맞히는 순간(attackCd 가 atkRate 로 돌아감) 팔이 앞 아래로, 그 사이 머리 위로 천천히 들어 올림
            const T = Math.max(0.4, z.atkRate || 1), ts = clamp(T - Math.max(0, z.attackCd || 0), 0, T);
            let a, lean;
            if (ts < 0.15) { a = 1.0 + 0.2 * ts / 0.15; lean = 0.32; }
            else if (ts < T - 0.14) { const u = (ts - 0.15) / Math.max(0.01, T - 0.29), e = u * u * (3 - 2 * u); a = 1.2 + 1.6 * e; lean = 0.32 - 0.45 * e; }
            else { const u = (ts - (T - 0.14)) / 0.14; a = 2.8 - 1.8 * u; lean = -0.13 + 0.45 * u; }
            if (it.t.def.anim === 'human') { worldRot(b.UpperArmL, _ax, -a); worldRot(b.UpperArmR, _ax, -a * 0.95); worldRot(b.Torso, _ax, lean * 0.7); }
            else { worldRot(b.LeftArm, _ax, -a); worldRot(b.RightArm, _ax, -a * 0.95); worldRot(b.Spine2, _ax, lean * 0.7); }
        }
        if (st === 'dying' && !it.acts.death) {
            const t = 1 - clamp((z.dyingT || 0) / 0.5, 0, 1);
            it.model.rotation.x = -t * t * 1.45;
        }
    }
    corpseStep(it, dt) {
        if (it.placeholder) return;
        const t = it.deadT;
        if (it.acts.death) {
            it.mixer.update(dt);
        } else {
            it.model.rotation.x = -1.45;
        }
        // 마지막 1초: 땅으로 가라앉음
        if (t > 2.2) it.obj.position.y -= dt * 0.35;
        it.mat.emissive.setRGB(0, 0, 0);
        it.mat.color.setRGB(0.7, 0.7, 0.7);
    }

    // 메뉴 배경: 집 둘레를 걷는 좀비 여섯
    menuZombies(dt) {
        if (!this.menuZ) {
            const types = ['z_slow', 'z_runner', 'z_tank', 'z_splatter', 'z_sparkle', 'z_remote', 'z_boss_grant'];
            this.menuZ = types.map((type, i) => ({ id: -1 - i, type, a: i / types.length * TAU, r: 6.4 + (i % 2) * 1.2, x: 0, y: 0, state: 'walk', hp: 1, maxHp: 1, hitFlash: 0, spawnT: 1, fl: 0, boss: type.indexOf('boss') > 0 }));
        }
        this.menu = true;
        const w = this.C.world, cx = w && w.fp ? (w.fp[0] + w.fp[2] + 1) / 2 : 16, cz = w && w.fp ? (w.fp[1] + w.fp[3] + 1) / 2 : 16;
        for (const z of this.menuZ) {
            const sp = (z.type === 'z_runner' || z.type === 'z_sparkle') ? 0.16 : 0.07;
            z.a += dt * sp;
            z.x = cx + Math.cos(z.a) * z.r; z.y = cz + Math.sin(z.a) * z.r;
            z.dir = z.a + Math.PI / 2;
        }
        return this.menuZ;
    }

    // ---------------------------------------------------------------- 터렛
    mountOf(t) {
        const ms = DD.Map && DD.Map.getMounts ? DD.Map.getMounts() : [];
        for (const m of ms) if (m.id === t.mountId) return m;
        return null;
    }
    turretPlace(t) {
        const m = this.mountOf(t), mt = m ? m.type : null, w = this.C.world;
        let x = t.x, y = t.y, elev = 0, pad = null;
        if (mt === 'm_inner') { elev = t.fl | 0; pad = 'floor'; }
        else if (t.fl) {
            elev = t.fl + RAIL * 0.15; pad = 'balcony';
            if (m && m.side) {
                const ox = m.side === 'e' ? 1 : m.side === 'w' ? -1 : 0, oy = m.side === 's' ? 1 : m.side === 'n' ? -1 : 0;
                x = m.x + 0.5 + ox * 0.18; y = m.y + 0.5 + oy * 0.18;
            }
        } else if (mt === 'm_roof' || mt === 'm_balcony' || mt === 'm_attic') {
            elev = mt === 'm_attic' ? 2.15 : 1.3; pad = 'bracket';
            // 옆 벽에 붙임
            if (w && w.fp) {
                const qx = clamp(x, w.rx0, w.rx1), qy = clamp(y, w.rz0, w.rz1);
                const dx = qx - x, dy = qy - y, d = Math.hypot(dx, dy);
                if (d > 0.01 && d < 1.6) { const k = (d - 0.5) / d; x += dx * k; y += dy * k; }
            }
        } else pad = 'ground';
        return { x, y, elev, pad, mt };
    }
    syncTurrets(dt) {
        const ts = S.turrets || [];
        const seen = new Set();
        for (const t of ts) {
            const key = t.mountId || (t.x + ',' + t.y);
            seen.add(key);
            let o = this.turrets.get(key);
            if (!o || o.tid !== t.tid || o.level !== (t.level || 1)) {
                if (o) { this.root.remove(o.obj); freeObj(o.obj); }
                o = this.makeTurret(t);
                this.turrets.set(key, o);
                this.root.add(o.obj);
            }
            const pl = this.turretPlace(t);
            o.obj.position.set(pl.x, pl.elev * FH, pl.y);
            o.pad.visible = pl.pad === 'bracket';
            // 겨냥: 목표가 있으면 그쪽(위아래 포함), 없으면 t.angle
            let yaw = t.angle != null ? t.angle : 0, pitch = 0;
            if (t.targetId != null && t.targetId !== -1) {
                for (const z of (S.zombies || [])) if (z.id === t.targetId) {
                    yaw = Math.atan2(z.y - pl.y, z.x - pl.x);
                    const dz = ((z.fl | 0) + (z.climbZ || 0) + zH(z) * 0.5) * FH - (pl.elev * FH + 0.35);
                    pitch = Math.atan2(dz, Math.hypot(z.x - pl.x, z.y - pl.y));
                    break;
                }
            }
            o.yaw = lerpAng(o.yaw, yaw, Math.min(1, dt * 12));
            o.pitch += (clamp(pitch, -0.8, 0.6) - o.pitch) * Math.min(1, dt * 10);
            o.head.rotation.y = Math.PI / 2 - o.yaw;
            o.gun.rotation.x = -o.pitch;
            if (t.tid === 't_minigun' && this.flashT[t.tid + ':' + (t.mountId || '')] > 0) o.spin += dt * 40;
            if (o.barrels) o.barrels.rotation.z = o.spin;
            const fl = this.flashT[t.tid + ':' + (t.mountId || '')] || 0;   // 이 터렛이 쏠 때만(예전엔 같은 종류 아무 터렛이 쏴도 다 번쩍였다)
            o.flash.visible = fl > 0;
            if (fl > 0) { o.flash.rotation.z = Math.random() * TAU; o.flash.scale.setScalar(0.8 + Math.random() * 0.5); }
            // 레벨 표시
            if ((t.level || 1) > 1) {
                const p = this.C.project(pl.x, pl.y, pl.elev + 0.5);
                if (p && p.depth < 14) this.C.hud.bars.push({ x: p.x, y: p.y - 4, lvl: t.level });
            }
        }
        for (const [k, o] of this.turrets) if (!seen.has(k)) { this.root.remove(o.obj); freeObj(o.obj); this.turrets.delete(k); }
    }
    makeTurret(t) {
        const tid = t.tid, lv = t.level || 1;
        const obj = new THREE.Group(), head = new THREE.Group(), gun = new THREE.Group();
        const metal = T.vcol(0.4, 0.7), paintM = T.vcol(0.55, 0.25);
        const accent = { t_minigun: 0x5a6a40, t_shotgun: 0x7a4a2a, t_freeze: 0x6ab8e8, t_rocket: 0x9a2a22, t_tesla: 0x4a4a9a, t_sniper: 0x3a4a3a, t_sticky: 0xb0a030 }[tid] || 0x667788;
        const dark = 0x2a2c30, steel = 0x8a9098;
        // 받침: 삼각대 + 회전판
        const base = [cylGeo(0.16, 0.2, 0.08, 12, 0, 0.04, 0, dark), cylGeo(0.05, 0.06, 0.2, 8, 0, 0.18, 0, steel)];
        for (let i = 0; i < 3; i++) { const g = boxGeo(0.04, 0.03, 0.26, 0, 0.03, 0.13, dark); g.rotateY(i * TAU / 3); base.push(g); }
        const baseMesh = new THREE.Mesh(mergeGeometries(base), metal);
        baseMesh.castShadow = true;
        obj.add(baseMesh);
        head.position.y = 0.3;
        obj.add(head);
        const hp = [];
        let barrels = null;
        hp.push(boxGeo(0.2, 0.14, 0.24, 0, 0.02, -0.02, accent));
        hp.push(boxGeo(0.22, 0.03, 0.2, 0, 0.1, -0.02, dark));
        const gp = [];
        if (tid === 't_minigun') {
            const bp = [];
            for (let i = 0; i < 6; i++) { const a = i / 6 * TAU; bp.push(cylGeo(0.014, 0.014, 0.42, 6, Math.cos(a) * 0.035, Math.sin(a) * 0.035, 0.26, steel, Math.PI / 2)); }
            bp.push(cylGeo(0.055, 0.055, 0.03, 10, 0, 0, 0.42, dark, Math.PI / 2));
            barrels = new THREE.Mesh(mergeGeometries(bp), metal); barrels.castShadow = true;
            gp.push(boxGeo(0.1, 0.1, 0.12, 0, 0, 0.06, dark));
            hp.push(boxGeo(0.08, 0.1, 0.12, 0.15, -0.02, -0.04, 0x6a5a30));   // 탄통
        } else if (tid === 't_shotgun') {
            gp.push(cylGeo(0.03, 0.03, 0.4, 8, 0.03, 0, 0.2, steel, Math.PI / 2), cylGeo(0.03, 0.03, 0.4, 8, -0.03, 0, 0.2, steel, Math.PI / 2), boxGeo(0.12, 0.08, 0.1, 0, -0.03, 0.02, 0x5a3a22));
        } else if (tid === 't_freeze') {
            gp.push(cylGeo(0.05, 0.08, 0.3, 10, 0, 0, 0.17, 0xd8eef8, Math.PI / 2), cylGeo(0.07, 0.07, 0.05, 10, 0, 0, 0.34, 0x8ad0f0, Math.PI / 2), sphGeo(0.08, 0, 0.12, -0.05, 0xa0e0ff));
        } else if (tid === 't_rocket') {
            for (let i = 0; i < 4; i++) gp.push(cylGeo(0.035, 0.035, 0.3, 8, (i % 2 ? 0.045 : -0.045), (i < 2 ? 0.045 : -0.045), 0.1, 0x3a3a3a, Math.PI / 2));
            gp.push(boxGeo(0.2, 0.2, 0.06, 0, 0, -0.06, accent));
        } else if (tid === 't_tesla') {
            gp.push(cylGeo(0.03, 0.05, 0.3, 8, 0, 0.18, 0, 0xb87333), sphGeo(0.07, 0, 0.36, 0, 0x9ab8ff), cylGeo(0.09, 0.09, 0.02, 12, 0, 0.12, 0, 0xb87333), cylGeo(0.075, 0.075, 0.02, 12, 0, 0.2, 0, 0xb87333));
        } else if (tid === 't_sniper') {
            gp.push(cylGeo(0.016, 0.02, 0.62, 8, 0, 0, 0.33, 0x202420, Math.PI / 2), cylGeo(0.025, 0.025, 0.16, 8, 0, 0.06, 0.06, 0x111111, Math.PI / 2), boxGeo(0.06, 0.08, 0.16, 0, -0.02, -0.02, accent));
        } else if (tid === 't_sticky') {
            gp.push(cylGeo(0.07, 0.05, 0.22, 10, 0, 0, 0.14, 0xd0c040, Math.PI / 2), sphGeo(0.1, 0, 0.1, -0.06, 0xe0d050));
        } else gp.push(cylGeo(0.03, 0.03, 0.35, 8, 0, 0, 0.18, steel, Math.PI / 2));
        // 레벨이 높으면 장갑판·띠
        if (lv >= 2) hp.push(boxGeo(0.26, 0.05, 0.05, 0, -0.03, 0.11, 0xd0b040));
        if (lv >= 3) { hp.push(boxGeo(0.04, 0.16, 0.22, 0.13, 0.02, -0.02, 0x30343a), boxGeo(0.04, 0.16, 0.22, -0.13, 0.02, -0.02, 0x30343a)); }
        const headMesh = new THREE.Mesh(mergeGeometries(hp), paintM); headMesh.castShadow = true;
        head.add(headMesh);
        gun.position.set(0, 0.03, 0.08);
        head.add(gun);
        const gunMesh = new THREE.Mesh(mergeGeometries(gp), metal); gunMesh.castShadow = true;
        gun.add(gunMesh);
        if (barrels) gun.add(barrels);
        // 총구 불꽃(번쩍일 때만)
        const flash = new THREE.Mesh(new THREE.PlaneGeometry(0.3, 0.3), own(new THREE.MeshBasicMaterial({ map: this.fTex || (this.fTex = T.flashTex()), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, color: tid === 't_freeze' ? 0x80d0ff : tid === 't_tesla' ? 0x9ab8ff : 0xffd080 })));
        flash.position.set(0, 0, tid === 't_sniper' ? 0.68 : tid === 't_tesla' ? 0 : 0.48);
        if (tid === 't_tesla') flash.position.set(0, 0.36, 0);
        flash.visible = false;
        gun.add(flash);
        const s = 1 + 0.07 * (lv - 1);
        obj.scale.setScalar(s * 1.25);
        // 벽 받침대(지붕형 설치대)
        const pad = new THREE.Mesh(mergeGeometries([boxGeo(0.5, 0.06, 0.5, 0, -0.03, 0, 0x8a8478), boxGeo(0.05, 0.3, 0.05, 0.2, -0.2, 0.2, 0x55524c), boxGeo(0.05, 0.3, 0.05, -0.2, -0.2, 0.2, 0x55524c)]), T.vcol(0.8, 0.1));
        pad.castShadow = true;
        obj.add(pad);
        return { obj, head, gun, barrels, flash, pad, tid, level: lv, yaw: t.angle || 0, pitch: 0, spin: 0 };
    }

    // ---------------------------------------------------------------- 금고·철문·함정·장식(바뀔 때만 다시)
    syncProps(dt) {
        const C = this.C;
        this.static.visible = true;
        const h = DD.Map && DD.Map.getHeart ? DD.Map.getHeart() : [15, 15];
        const hfl = DD.Map && DD.Map.getHeartFloor ? DD.Map.getHeartFloor() : 0;
        const defs = DD.Indoor && DD.Indoor.getDefenses ? DD.Indoor.getDefenses() : [];
        let vaultLv = 0, zap = 0;
        const gates = [];
        for (const d of defs) { if (d.kind === 'vault') { vaultLv = d.level; zap = d.zapT || 0; } else if (d.kind === 'gate') gates.push(d.gate + (d.broken ? 'x' : '')); }
        const tr = (S.traps || []).map(t => t.tid + '@' + t.x + ',' + t.y + ',' + (t.fl | 0)).join(';');
        const dc = (S.decor || []).map(d => d.did + '@' + d.x + ',' + d.y).join(';');
        const key = h.join(',') + ':' + hfl + ':' + vaultLv + ':' + gates.join(',') + ':' + tr + ':' + dc + ':' + (C.world ? C.world.key : '');
        if (key !== this.propKey) { this.propKey = key; this.buildProps(h, hfl, vaultLv, gates); }
        // 금고 빛(맥박) + 맞으면 붉게 + 감전
        if (this.vault) {
            const pulse = 0.5 + 0.5 * Math.sin(C.time * 3);
            const hf = this.heartFlash > 0 ? this.heartFlash / 0.15 : 0;
            this.vaultGlow.material.emissiveIntensity = 0.5 + 0.6 * pulse + hf * 2;
            this.vaultGlow.material.emissive.setRGB(1, 0.75 - hf * 0.6, 0.25 - hf * 0.2);
            if (zap > 0 && C.fx && Math.random() < 0.5) C.fx.bolt(h[0] + 0.5, h[1] + 0.5, hfl + 0.75, h[0] + 0.5 + (Math.random() - 0.5) * 1.6, h[1] + 0.5 + (Math.random() - 0.5) * 1.6, hfl + 0.1);
            if (C.fx) C.fx.glow.push(h[0] + 0.5, (hfl + 0.55) * FH, h[1] + 0.5, 0.9, 1, 0.78, 0.3, 0.12 + 0.08 * pulse);
        }
        // 철문: 체력 → 붉게·맞으면 흔들림, 플레이어가 다가가면 문짝이 바깥으로 열림(좀비는 못 지나감)
        for (const d of defs) {
            if (d.kind !== 'gate' || d.broken) continue;
            const gm = this.gateMeshes && this.gateMeshes[d.gate];
            if (!gm) continue;
            const f = d.maxHp > 0 ? clamp(d.hp / d.maxHp, 0, 1) : 1;
            gm.mat.color.setRGB(1, 0.55 + 0.45 * f, 0.55 + 0.45 * f);
            const pz = typeof S.pz === 'number' ? S.pz : (S.floor | 0);
            const near = pz > d.fl - 0.3 && pz < d.fl + 0.75 && Math.hypot(S.px - gm.obj.position.x, S.py - gm.obj.position.z) < 1.25;
            gm.open += ((near ? 1.45 : 0) - gm.open) * Math.min(1, dt * 7);
            gm.shake = Math.max(0, gm.shake - dt);
            gm.leaf.rotation.y = gm.open + Math.sin(C.time * 70) * 0.05 * (gm.shake / 0.2);
            if (f < 1) {
                const p = C.project(gm.obj.position.x, gm.obj.position.z, d.fl + 0.9);
                if (p && p.depth < 12) C.hud.bars.push({ x: p.x, y: p.y, w: 36, f, boss: false });
            }
        }
        // 깃발 펄럭임
        if (this.flags) for (const f of this.flags) f.rotation.y = Math.sin(C.time * 3 + f.userData.ph) * 0.35;
    }
    buildProps(h, hfl, vaultLv, gates) {
        for (const c of this.static.children.slice()) { this.static.remove(c); freeObj(c); }
        this.vault = null; this.gateMeshes = {}; this.flags = []; this.decorLamps = [];
        const C = this.C;
        // 금고: 강철 상자 + 다이얼 + 손잡이 + 금빛 띠
        const hx = h[0] + 0.5, hy = h[1] + 0.5, hz = hfl * FH;
        const vp = [boxGeo(0.62, 0.72, 0.56, 0, 0.36, 0, 0x76808c), boxGeo(0.66, 0.06, 0.6, 0, 0.03, 0, 0x3a3e44), boxGeo(0.5, 0.56, 0.02, 0, 0.38, 0.285, 0x8a94a0),
            cylGeo(0.08, 0.08, 0.03, 16, -0.1, 0.42, 0.3, 0xc0c4c8, Math.PI / 2), boxGeo(0.03, 0.16, 0.03, 0.15, 0.4, 0.31, 0xb0b4b8),
            boxGeo(0.04, 0.04, 0.04, 0.2, 0.08, 0.28, 0x22262a), boxGeo(0.04, 0.04, 0.04, -0.2, 0.08, 0.28, 0x22262a)];
        for (let i = 0; i < 12; i++) { const a = i / 12 * TAU; vp.push(boxGeo(0.01, 0.025, 0.01, -0.1 + Math.cos(a) * 0.065, 0.42 + Math.sin(a) * 0.065, 0.317, 0x202020)); }
        // 방어 장치(레벨): 구리 코일 기둥
        for (let i = 0; i < vaultLv; i++) {
            const a = i / 3 * TAU + 0.6;
            vp.push(cylGeo(0.03, 0.04, 0.7, 8, Math.cos(a) * 0.55, 0.35, Math.sin(a) * 0.55, 0xb87333), sphGeo(0.06, Math.cos(a) * 0.55, 0.74, Math.sin(a) * 0.55, 0x9ab8ff));
        }
        // 강철 금고: 덜 반짝이게(예전 0.35/0.75 는 실내에서 하늘 환경맵을 비춰 어떤 각도에선 하얀 상자로 보였다)
        const vault = new THREE.Mesh(mergeGeometries(vp), T.vcol(0.5, 0.3));
        vault.castShadow = true; vault.receiveShadow = true;
        vault.position.set(hx, hz, hy);
        // 앞면은 계단 쪽(가장 가까운 계단 착지 방향)을 봄
        vault.rotation.y = this.vaultFacing(h, hfl);
        this.static.add(vault);
        const glow = new THREE.Mesh(mergeGeometries([boxGeo(0.64, 0.035, 0.58, 0, 0.62, 0, 0xffffff), boxGeo(0.64, 0.035, 0.58, 0, 0.16, 0, 0xffffff)]),
            own(new THREE.MeshStandardMaterial({ color: 0x8a6a20, emissive: 0xffc040, emissiveIntensity: 0.8, metalness: 0.9, roughness: 0.3, vertexColors: true })));
        glow.position.copy(vault.position); glow.rotation.copy(vault.rotation);
        this.static.add(glow);
        this.vault = vault; this.vaultGlow = glow;
        // 계단 철문: 경사로 발치 가장자리를 가로질러(경사로 폭 전체) 세운 쇠창살 문. 기둥 둘 + 경첩에 달린 문짝(플레이어가 오면 열림).
        // 부서지면 문짝이 바깥 바닥에 쓰러져 있다.
        const gs = DD.Map.stairGeoms ? DD.Map.stairGeoms() : [];
        for (const gk of gates) {
            const broken = String(gk).slice(-1) === 'x', gi = parseInt(gk, 10);
            const g = gs.find(q => q.fl === gi && q.to > q.fl);
            if (!g) continue;
            const W = 0.5, Hh = 0.8 * FH, bar = 0x6f757e, dark = 0x3e434a;
            const mat = own(new THREE.MeshStandardMaterial({ vertexColors: true, metalness: 0.75, roughness: 0.38 }));
            const obj = new THREE.Group();
            // 기둥(벽·난간에 박힌 문틀) + 위 가로대
            const post = [boxGeo(0.08, Hh + 0.06, 0.08, -W - 0.02, (Hh + 0.06) / 2, 0, dark), boxGeo(0.08, Hh + 0.06, 0.08, W + 0.02, (Hh + 0.06) / 2, 0, dark),
                boxGeo(W * 2 + 0.12, 0.06, 0.08, 0, Hh + 0.06, 0, dark)];
            for (const sy of [0.2, Hh / 2, Hh - 0.2]) post.push(cylGeo(0.028, 0.028, 0.07, 8, -W + 0.02, sy, 0, 0x2a2d31));   // 경첩
            post.push(boxGeo(0.07, 0.12, 0.06, W - 0.01, Hh * 0.5, 0.0, 0x2a2d31));   // 자물쇠 받이
            const pm = new THREE.Mesh(mergeGeometries(post), mat); pm.castShadow = true; obj.add(pm);
            // 문짝(경첩 쪽 -W 가 원점): 테두리 + 세로 창살 + X 보강대 + 자물쇠
            const L = W * 2 - 0.02, lp = [boxGeo(L, 0.05, 0.045, L / 2, Hh - 0.04, 0, bar), boxGeo(L, 0.05, 0.045, L / 2, 0.06, 0, bar), boxGeo(L, 0.04, 0.04, L / 2, Hh * 0.5, 0, bar),
                boxGeo(0.05, Hh - 0.04, 0.045, 0.025, Hh / 2, 0, bar), boxGeo(0.05, Hh - 0.04, 0.045, L - 0.025, Hh / 2, 0, bar)];
            for (let i = 1; i < 9; i++) lp.push(cylGeo(0.014, 0.014, Hh - 0.08, 6, i * L / 9, Hh / 2, 0, 0x9aa1ab));
            const dg = Math.hypot(L, Hh * 0.5), da = Math.atan2(Hh * 0.5, L);
            for (const [cy, sgn] of [[Hh * 0.28, 1], [Hh * 0.72, -1]]) { const b = boxGeo(dg, 0.035, 0.03, 0, 0, 0, bar); b.rotateZ(sgn * da); b.translate(L / 2, cy, 0.0); lp.push(b); }
            lp.push(boxGeo(0.08, 0.1, 0.07, L - 0.06, Hh * 0.5, -0.03, 0x8a7020));   // 자물쇠(놋쇠)
            const leaf = new THREE.Group();
            const lm = new THREE.Mesh(mergeGeometries(lp), mat); lm.castShadow = true; leaf.add(lm);
            leaf.position.set(-W + 0.02, 0, 0);
            obj.add(leaf);
            if (broken) {
                // 바깥쪽 바닥에 쓰러진 문짝(로컬 -Z = 계단 바깥)
                leaf.position.set(-W + 0.06, 0.03, -0.1); leaf.rotation.set(-Math.PI / 2 + 0.06, 0.25, 0.04);
                mat.color.setRGB(0.55, 0.5, 0.48);
            }
            // 발치 가장자리 바로 바깥(경사로 면과 겹치지 않게), 문짝은 경사로 폭(가로 방향)으로
            obj.position.set(g.bx + g.dx * 0.05, g.fl * FH, g.by + g.dy * 0.05);
            obj.rotation.y = Math.atan2(-g.dx, -g.dy);
            this.static.add(obj);
            if (!broken) this.gateMeshes[gi] = { obj, leaf, mat, open: 0, shake: 0 };
        }
        // 함정
        const trapParts = [];
        for (const t of (S.traps || [])) {
            const x = (t.x === (t.x | 0) ? t.x + 0.5 : t.x), y = (t.y === (t.y | 0) ? t.y + 0.5 : t.y), z = (t.fl | 0) * FH;
            if (t.tid === 'tr_sticky') { const g = cylGeo(0.4, 0.42, 0.02, 16, x, z + 0.012, y, 0xc8a030); trapParts.push(g, sphGeo(0.06, x + 0.12, z + 0.02, y - 0.1, 0xe0c050, 6, 4)); }
            else if (t.tid === 'tr_electric') {
                for (const s of [-1, 1]) trapParts.push(cylGeo(0.025, 0.03, 0.5, 6, x + s * 0.38, z + 0.25, y, 0x4a4a4a));
                for (let k = 0; k < 3; k++) trapParts.push(boxGeo(0.76, 0.01, 0.01, x, z + 0.12 + k * 0.14, y, 0x9ab8ff));
                trapParts.push(boxGeo(0.12, 0.1, 0.08, x - 0.38, z + 0.05, y + 0.08, 0xd0c020));
            } else if (t.tid === 'tr_popcorn') {
                trapParts.push(boxGeo(0.3, 0.22, 0.3, x, z + 0.11, y, 0xd83030), boxGeo(0.32, 0.04, 0.32, x, z + 0.23, y, 0xf0f0f0), cylGeo(0.06, 0.08, 0.2, 8, x, z + 0.32, y, 0x404040));
            } else trapParts.push(cylGeo(0.3, 0.3, 0.03, 12, x, z + 0.015, y, 0x888888));
        }
        if (trapParts.length) { const m = new THREE.Mesh(mergeGeometries(trapParts), T.vcol(0.6, 0.2)); m.castShadow = true; this.static.add(m); }
        // 장식
        const decParts = [];
        for (const d of (S.decor || [])) {
            const x = (d.x === (d.x | 0) ? d.x + 0.5 : d.x), y = (d.y === (d.y | 0) ? d.y + 0.5 : d.y);
            if (d.did === 'd_lamp') {
                decParts.push(cylGeo(0.03, 0.04, 1.1, 8, x, 0.55, y, 0x2a2a2a), cylGeo(0.08, 0.1, 0.04, 10, x, 0.02, y, 0x2a2a2a), boxGeo(0.14, 0.18, 0.14, x, 1.2, y, 0x3a3a30));
                const bulb = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.13, 0.1), C.world.mats.lamp);
                bulb.position.set(x, 1.2, y); this.static.add(bulb);
                this.decorLamps.push({ x, y, z: 1.2 });
            } else if (d.did === 'd_plant') {
                decParts.push(cylGeo(0.14, 0.1, 0.24, 10, x, 0.12, y, 0xb8603a));
                const r = mulberry(d.x * 31 + d.y);
                for (let k = 0; k < 6; k++) decParts.push(sphGeo(0.1 + r() * 0.06, x + (r() - 0.5) * 0.2, 0.32 + r() * 0.2, y + (r() - 0.5) * 0.2, 0x3a7a30, 6, 5));
            } else if (d.did === 'd_flag') {
                decParts.push(cylGeo(0.02, 0.025, 1.9, 6, x, 0.95, y, 0xd0d0d0));
                const cloth = new THREE.Mesh(new THREE.PlaneGeometry(0.6, 0.38, 4, 1).translate(0.3, 0, 0), own(new THREE.MeshStandardMaterial({ color: 0xe03030, side: THREE.DoubleSide, roughness: 0.9 })));
                cloth.position.set(x, 1.7, y); cloth.userData.ph = x + y; cloth.castShadow = true;
                this.static.add(cloth); this.flags.push(cloth);
            } else if (d.did === 'd_paint') {
                decParts.push(cylGeo(0.09, 0.09, 0.14, 10, x, 0.07, y, 0x3a7ad0), cylGeo(0.092, 0.092, 0.02, 10, x, 0.13, y, 0xc0c0c0));
            }
        }
        if (decParts.length) { const m = new THREE.Mesh(mergeGeometries(decParts), T.vcol(0.7, 0.05)); m.castShadow = true; this.static.add(m); }
    }
    vaultFacing(h, hfl) {
        const gs = DD.Map.stairGeoms ? DD.Map.stairGeoms() : [];
        const g = gs.find(q => q.to === hfl);
        if (!g) return 0;
        const dx = (g.lx != null ? g.lx : g.x) - h[0], dy = (g.ly != null ? g.ly : g.y) - h[1];
        return Math.atan2(dx, dy);
    }
}

const _ax = new THREE.Vector3(), _qa = new THREE.Quaternion(), _qp = new THREE.Quaternion(), _qi = new THREE.Quaternion();
// 뼈를 세계 축(axis) 둘레로 ang 만큼 더 돌림(애니메이션 위에 덧입힘)
function worldRot(bone, axis, ang) {
    if (!bone || !bone.parent || !ang) return;
    bone.parent.getWorldQuaternion(_qp);
    _qi.copy(_qp).invert();
    _qa.setFromAxisAngle(axis, ang);
    _q.copy(_qi).multiply(_qa).multiply(_qp);
    bone.quaternion.premultiply(_q);
}
function own(m) { m.userData.own = true; return m; }
function freeObj(o) { o.traverse(c => { if (c.geometry && !c.isSkinnedMesh) c.geometry.dispose(); if (c.material && c.material.userData && c.material.userData.own) c.material.dispose(); }); }
function rot(bone, x, y, z) {
    if (!bone) return;
    _e.set(x, y, z, 'XYZ');
    _q.setFromEuler(_e);
    bone.quaternion.multiply(_q);
}
function mulberry(a) { return function () { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
// 뿌리 뼈 위치 트랙의 가로 이동 제거(제자리 걸음으로)
function stripRoot(clip) {
    const c = clip.clone();
    for (const tr of c.tracks) {
        if (!tr.name.endsWith('.position')) continue;
        const nm = tr.name.split('.')[0];
        if (nm !== 'Bone' && nm !== 'Body' && nm !== 'Hips' && nm !== 'Root') continue;
        const v = tr.values;
        const x0 = v[0], z0 = v[2];
        for (let i = 0; i < v.length; i += 3) { v[i] = x0; v[i + 2] = z0; }
    }
    return c;
}
