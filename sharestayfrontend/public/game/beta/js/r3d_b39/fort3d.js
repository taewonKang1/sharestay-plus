// 좀비 하우스 3D — 요새화(2026-11): 집을 업그레이드할수록 집이 통째로 요새로 바뀐다.
// 단계(tier) = [0,1,1,2,2,3,3,4][증축 단계(0–4) + 강화 순서(나무 0·벽돌 1·강철 2·티타늄 3)]
//   0 평범한 집 → 1 판자 댄 집 → 2 모래주머니 진지 → 3 콘크리트 벙커 → 4 요새
// 1층 벽 재질은 예전처럼 강화 재질(HP 를 보여 줌). 나머지 외벽·창·문·지붕·울타리·마당·설치대·조명이 단계로 바뀐다.
// 게임 규칙은 그대로: 새 기하는 이미 막힌 칸(울타리 F, 벽 칸, 설치대 칸) 안이나 지도 밖에만 놓는다(길찾기·충돌·미니맵 같음).
// 성능: 재료 공유(모듈 한 번), 재료별로 합친 정적 기하, 모래주머니·철조망·흉벽·고슴도치는 InstancedMesh, 투광등은 진짜 빛 없이 발광 + 가산 원뿔.
// 외부 자원 없음(텍스처는 캔버스에 직접 그림).
import * as THREE from '../vendor/three/three.module.min.js';
import { mergeGeometries } from '../vendor/three/BufferGeometryUtils.js';
import { FH, THIN, RAIL, GBSet, rng } from './geo3d.js';
import * as T from './tex3d.js';

const DD = window.DD;
const S = DD.State;
const ORDER = ['r_wood', 'r_brick', 'r_steel', 'r_titanium'];
const TIER_OF = [0, 1, 1, 2, 2, 3, 3, 4];
export const TIER_NAMES = ['평범한 집', '판자 댄 집', '모래주머니 진지', '콘크리트 벙커', '요새'];
const TIER_DESC = ['', '덧문·높은 판자벽', '모래주머니·철조망·창살·투광등', '콘크리트 벽·총안·평지붕 감시탑', '성벽·탑·흉벽·방폭문'];

export function fortTier(exp, rf) {
    const e = exp == null ? (S.expansion | 0) : exp;
    const r = Math.max(0, ORDER.indexOf(rf == null ? (S.reinforce || 'r_wood') : rf));
    return TIER_OF[Math.max(0, Math.min(7, e + r))];
}
DD.Fort = { tier: fortTier, names: TIER_NAMES };

// 단계가 오르면 알려 준다(구매 이벤트 때만 — 불러오기·새 게임은 조용히)
let knownTier = -1;
function onUpgrade() {
    const t = fortTier();
    if (knownTier >= 0 && t > knownTier) {
        DD.Bus.emit('toast', { text: '🏰 요새 ' + t + '단계 — ' + TIER_NAMES[t] + ' (' + TIER_DESC[t] + ')', duration: 3200 });
    }
    knownTier = t;
}
DD.Bus.on('purchase', (p) => { if (p && p.type === 'reinforce') onUpgrade(); });
DD.Bus.on('expansion:done', onUpgrade);

// ---------------------------------------------------------------- 재료·텍스처(한 번만 만들고 계속 씀)
let MT = null;
function hazardTex() {
    const t = T.canvasTex(64, 64, (g, w, h) => {
        g.fillStyle = '#e8b818'; g.fillRect(0, 0, w, h);
        g.fillStyle = '#1c1c1c';
        for (let k = -2; k < 3; k++) { g.beginPath(); g.moveTo(k * 32, 0); g.lineTo(k * 32 + 16, 0); g.lineTo(k * 32 + 16 + 64, h); g.lineTo(k * 32 + 64, h); g.closePath(); g.fill(); }
        const r = rng(5); for (let i = 0; i < 160; i++) { g.fillStyle = 'rgba(60,40,20,' + (r() * 0.25) + ')'; g.fillRect(r() * w, r() * h, 2, 2); }
    }, true, true);
    return t;
}
function burlapTex() {
    return T.canvasTex(64, 32, (g, w, h) => {
        g.fillStyle = '#a89470'; g.fillRect(0, 0, w, h);
        const r = rng(11);
        for (let y = 0; y < h; y += 2) { g.fillStyle = 'rgba(70,55,35,' + (0.1 + r() * 0.12) + ')'; g.fillRect(0, y, w, 1); }
        for (let x = 0; x < w; x += 2) { g.fillStyle = 'rgba(255,240,210,' + (r() * 0.08) + ')'; g.fillRect(x, 0, 1, h); }
        for (let i = 0; i < 90; i++) { g.fillStyle = 'rgba(40,30,18,' + (r() * 0.25) + ')'; g.fillRect(r() * w, r() * h, 3, 2); }
        g.fillStyle = 'rgba(50,38,24,0.5)'; g.fillRect(w - 6, 0, 2, h);   // 꿰맨 자리
    }, true, false);
}
function coneTex() {
    return T.canvasTex(8, 64, (g, w, h) => {
        const gr = g.createLinearGradient(0, 0, 0, h);
        gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.35, 'rgba(255,255,255,0.45)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
        g.fillStyle = gr; g.fillRect(0, 0, w, h);
    }, true, false);
}
// 문짝 그림(단계마다). 낮에 벽 옆에서 또렷이 보이게 밝은 중간 톤(예전 어두운 판재 사진 × 갈색은 거의 검게 보였다)
function doorTex(tier) {
    return T.canvasTex(128, 256, (g, w, h) => {
        const r = rng(31 + tier);
        const noise = (n, a) => { for (let i = 0; i < n; i++) { g.fillStyle = 'rgba(0,0,0,' + (r() * a) + ')'; g.fillRect(r() * w, r() * h, 2, 2); } };
        const bolt = (x, y, s) => { g.fillStyle = 'rgba(30,30,30,0.7)'; g.beginPath(); g.arc(x + 1, y + 1, s, 0, 7); g.fill(); g.fillStyle = 'rgba(230,230,225,0.9)'; g.beginPath(); g.arc(x, y, s * 0.8, 0, 7); g.fill(); };
        if (tier === 0) {
            // 칠한 4판 나무문(붉은 갈색) + 밝은 테두리
            g.fillStyle = '#b4583a'; g.fillRect(0, 0, w, h);
            for (let x = 0; x < w; x += 3) { g.fillStyle = 'rgba(80,30,15,' + (r() * 0.12) + ')'; g.fillRect(x, 0, 1, h); }
            const pan = [[14, 16, 46, 96], [68, 16, 46, 96], [14, 132, 46, 108], [68, 132, 46, 108]];
            for (const p of pan) {
                g.fillStyle = 'rgba(255,220,190,0.28)'; g.fillRect(p[0], p[1], p[2], 4); g.fillRect(p[0], p[1], 4, p[3]);
                g.fillStyle = 'rgba(60,20,10,0.4)'; g.fillRect(p[0], p[1] + p[3] - 4, p[2], 4); g.fillRect(p[0] + p[2] - 4, p[1], 4, p[3]);
            }
            g.fillStyle = '#d6b45a'; g.fillRect(44, 118, 40, 7);   // 우편 구멍
        } else if (tier === 1) {
            // 밝은 판자문 + 쇠띠 두 줄 + 못
            g.fillStyle = '#c4935f'; g.fillRect(0, 0, w, h);
            for (let x = 0; x < w; x += 21) { g.fillStyle = 'rgba(70,40,20,0.45)'; g.fillRect(x, 0, 2, h); }
            noise(400, 0.15);
            for (const y of [40, 200]) {
                g.fillStyle = '#4a4c50'; g.fillRect(0, y, w, 18);
                g.fillStyle = 'rgba(255,255,255,0.18)'; g.fillRect(0, y, w, 3);
                for (let x = 10; x < w; x += 26) bolt(x, y + 9, 3);
            }
            g.fillStyle = '#4a4c50'; g.save(); g.translate(0, 58); g.rotate(1.0); g.fillRect(0, -6, 190, 12); g.restore();
        } else if (tier === 2) {
            // 함석·강판 덧댄 문: 밝은 회색 + Z 버팀 + 리벳
            g.fillStyle = '#b3b8bc'; g.fillRect(0, 0, w, h);
            for (let y = 0; y < h; y += 4) { g.fillStyle = 'rgba(0,0,0,' + (0.03 + r() * 0.04) + ')'; g.fillRect(0, y, w, 2); }
            g.fillStyle = '#8a9095'; g.fillRect(0, 20, w, 14); g.fillRect(0, 222, w, 14);
            g.save(); g.translate(8, 34); g.rotate(Math.atan2(188, 112)); g.fillRect(0, -7, 220, 14); g.restore();
            for (let x = 8; x < w; x += 20) { bolt(x, 27, 2.5); bolt(x, 229, 2.5); }
            noise(300, 0.12);
        } else if (tier === 3) {
            // 장갑문: 국방색 회색 강판, 리벳 격자, 관측 틈, 노란 손잡이
            g.fillStyle = '#939b86'; g.fillRect(0, 0, w, h);
            g.strokeStyle = 'rgba(40,44,36,0.6)'; g.lineWidth = 3; g.strokeRect(8, 8, w - 16, h - 16); g.strokeRect(8, 8, w - 16, (h - 16) / 2);
            for (let y = 16; y < h - 8; y += 24) for (let x = 16; x < w - 8; x += 24) bolt(x, y, 2.2);
            g.fillStyle = '#141414'; g.fillRect(34, 56, 60, 10);
            g.fillStyle = '#e8b818'; g.fillRect(100, 120, 10, 34);
            noise(500, 0.12);
        } else {
            // 방폭문: 밝은 강철 + 가운데 노랑·검정 줄 띠 + 큰 바퀴 손잡이
            g.fillStyle = '#a7adb2'; g.fillRect(0, 0, w, h);
            for (let y = 0; y < h; y += 3) { g.fillStyle = 'rgba(255,255,255,' + (r() * 0.05) + ')'; g.fillRect(0, y, w, 1); }
            g.fillStyle = '#e8b818'; g.fillRect(0, 150, w, 34);
            g.fillStyle = '#1c1c1c'; for (let k = -2; k < 8; k++) { g.beginPath(); g.moveTo(k * 24, 150); g.lineTo(k * 24 + 12, 150); g.lineTo(k * 24 + 46, 184); g.lineTo(k * 24 + 34, 184); g.closePath(); g.fill(); }
            g.strokeStyle = '#3a3e42'; g.lineWidth = 7; g.beginPath(); g.arc(64, 90, 30, 0, 7); g.stroke();
            g.beginPath(); g.moveTo(34, 90); g.lineTo(94, 90); g.moveTo(64, 60); g.lineTo(64, 120); g.stroke();
            g.strokeStyle = 'rgba(30,30,30,0.6)'; g.lineWidth = 4; g.strokeRect(5, 5, w - 10, h - 10);
            for (let y = 14; y < h; y += 28) { bolt(12, y, 3); bolt(w - 12, y, 3); }
            noise(300, 0.1);
        }
    }, true, false);
}

function mats(world) {
    if (MT) return MT;
    const wm = world.mats;
    MT = {
        conc: T.photo('concrete', { color: 0xd2cdc3, rough: 0.95 }),
        concD: T.photo('concrete', { color: 0xa9a49a, rough: 0.95, ns: 1.4 }),
        steel: T.photo('steel', { color: 0xc3c8cc, rough: 0.5, metal: 0.3 }),
        steelD: T.photo('steel', { color: 0x80878c, rough: 0.55, metal: 0.35 }),
        wood: T.photo('planks', { color: 0xd8bd98, rough: 0.9 }),
        haz: new THREE.MeshStandardMaterial({ map: hazardTex(), roughness: 0.6 }),
        bag: new THREE.MeshStandardMaterial({ map: burlapTex(), roughness: 1 }),
        wire: T.plain(0x9a9da0, 0.35, 0.7),
        hedge: T.plain(0x5e4a3a, 0.7, 0.5),
        dark: T.plain(0x121212, 1, 0),
        vcol: wm.vcol,
        flood: new THREE.MeshStandardMaterial({ color: 0xfff6e0, emissive: 0xfff1d0, emissiveIntensity: 0.25, roughness: 0.3 }),
        warn: new THREE.MeshStandardMaterial({ color: 0xff3020, emissive: 0xff2010, emissiveIntensity: 0.4, roughness: 0.4 }),
        cone: new THREE.MeshBasicMaterial({ map: coneTex(), color: 0xfff0c8, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }),
        pool: new THREE.MeshBasicMaterial({ map: T.softDot(), color: 0xffe8b8, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false,
            polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }),
        flag: T.plain(0x7a1e1e, 0.9, 0, { side: THREE.DoubleSide }),
        doors: []
    };
    MT.stV = MT.steel.clone(); MT.stV.vertexColors = true;
    MT.ccV = MT.conc.clone(); MT.ccV.vertexColors = true;
    MT.wdV = MT.wood.clone(); MT.wdV.vertexColors = true;
    return MT;
}

// ---------------------------------------------------------------- 공용 기하(복제해서 씀: 메시마다 자기 것을 해제)
let BASE = null;
function baseGeo() {
    if (BASE) return BASE;
    const bag = new THREE.SphereGeometry(1, 6, 4);
    const p = bag.attributes.position;
    for (let i = 0; i < p.count; i++) {
        let y = p.getY(i); if (y < -0.55) y = -0.55;
        p.setXYZ(i, p.getX(i) * 0.17 * (1 - 0.15 * Math.abs(y)), y * 0.06, p.getZ(i) * 0.095);
    }
    bag.computeVertexNormals();
    // 윤형 철조망: 길이 1(+x) 나선 관
    class Helix extends THREE.Curve {
        getPoint(t, o) { const a = t * 4 * Math.PI * 2; return (o || new THREE.Vector3()).set(t, Math.sin(a) * 0.11, Math.cos(a) * 0.11); }
    }
    const coil = new THREE.TubeGeometry(new Helix(), 20, 0.008, 3, false);
    const merlon = new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0);
    // 체코 고슴도치: 세 축 모서리로 엇갈린 앵글 셋
    const hb = [];
    for (let k = 0; k < 3; k++) {
        const g = new THREE.BoxGeometry(0.07, 0.07, 0.95);
        if (k === 0) g.rotateY(Math.PI / 4).rotateX(0.62);
        if (k === 1) g.rotateY(-Math.PI / 4).rotateX(0.62);
        if (k === 2) g.rotateX(Math.PI / 2).rotateZ(0.62);
        hb.push(g);
    }
    const hedge = mergeGeometries(hb).translate(0, 0.3, 0);
    BASE = { bag, coil, merlon, hedge };
    return BASE;
}

// 같은 재질의 밝기 변형(강철/짙은 강철, 콘크리트/짙은 콘크리트)을 정점 색으로 한 메시에 — 그리기 호출을 줄인다
const TINT = { f_steel: ['f_st', [1, 1, 1]], f_steelD: ['f_st', [0.62, 0.66, 0.69]], f_conc: ['f_cc', [1, 1, 1]], f_concD: ['f_cc', [0.8, 0.79, 0.77]] };
class TintGB {
    constructor(gb, col) { this.g = gb; this.col = col; }
    box(x0, y0, z0, x1, y1, z1, ts) { this.g.box(x0, y0, z0, x1, y1, z1, ts, null, this.col); }
    quad(p0, p1, p2, p3, ts, uvs) { this.g.quad(p0, p1, p2, p3, ts, uvs, this.col); }
    tri(p0, p1, p2, ts) { this.g.tri(p0, p1, p2, ts, this.col); }
}
class FSet {
    constructor() { this.s = new GBSet(); this.t = {}; }
    get(k) {
        const m = TINT[k];
        if (!m) return this.s.get(k);
        return this.t[k] || (this.t[k] = new TintGB(this.s.get(m[0], true), m[1]));
    }
    // 아무 색으로 칠한 판(같은 재료 한 메시): 'f_wd' 나무, 'f_st' 강철
    tint(key, col) { return new TintGB(this.s.get(key, true), col); }
    meshes(mats, opts) { return this.s.meshes(mats, opts); }
}

// 인스턴스 모음
class Inst {
    constructor() { this.list = []; }
    add(x, y, z, yaw, sx, sy, sz, col, pitch) { this.list.push([x, y, z, yaw || 0, sx || 1, sy || 1, sz || 1, col, pitch || 0]); }
    mesh(geo, mat, cast) {
        if (!this.list.length) return null;
        const m = new THREE.InstancedMesh(geo.clone(), mat, this.list.length);
        const o = new THREE.Object3D(), c = new THREE.Color();
        this.list.forEach((a, i) => {
            o.position.set(a[0], a[1], a[2]); o.rotation.set(a[8], a[3], 0, 'YXZ'); o.scale.set(a[4], a[5], a[6]); o.updateMatrix();
            m.setMatrixAt(i, o.matrix);
            if (a[7] != null) { c.setScalar(a[7]); m.setColorAt(i, c); }
        });
        m.instanceMatrix.needsUpdate = true;
        m.computeBoundingSphere();
        m.castShadow = !!cast; m.receiveShadow = true;
        m.matrixAutoUpdate = false; m.updateMatrix();
        return m;
    }
}
const yawOf = (dx, dz) => -Math.atan2(dz, dx);

// 앞에서 볼 때 want 방향을 보도록 사각형을 넣는다
function quadTo(gb, p0, p1, p2, p3, want, ts) {
    const ax = p1[0] - p0[0], ay = p1[1] - p0[1], az = p1[2] - p0[2], bx = p3[0] - p0[0], by = p3[1] - p0[1], bz = p3[2] - p0[2];
    const nx = ay * bz - az * by, ny = az * bx - ax * bz, nz = ax * by - ay * bx;
    if (nx * want[0] + ny * want[1] + nz * want[2] >= 0) gb.quad(p0, p1, p2, p3, ts || 1);
    else gb.quad(p0, p3, p2, p1, ts || 1);
}

// 평면 안에서 비스듬한 판자: P(a, h, d) → 세계 점. (a0,h0)→(a1,h1) 가운데 선, 반폭 hw, 두께 d0..d1, out = d 가 커지는 쪽 세계 방향
function slantBoard(g, P, a0, h0, a1, h1, hw, d0, d1, out) {
    const la = a1 - a0, lh = h1 - h0, l = Math.hypot(la, lh) || 1, na = -lh / l * hw, nh = la / l * hw;
    const c = [[a0 - na, h0 - nh], [a1 - na, h1 - nh], [a1 + na, h1 + nh], [a0 + na, h0 + nh]];
    const F = (d) => c.map(q => P(q[0], q[1], d));
    const f1 = F(d1), f0 = F(d0), q0 = P(a0, h0, d0), q1 = P(a0, h0, d1);
    out = [q1[0] - q0[0], q1[1] - q0[1], q1[2] - q0[2]];   // d1 쪽 면이 바깥(d 부호와 상관없이)
    const inv = [-out[0], -out[1], -out[2]];
    quadTo(g, f1[0], f1[1], f1[2], f1[3], out, 0.6);
    quadTo(g, f0[0], f0[1], f0[2], f0[3], inv, 0.6);
    for (let i = 0; i < 4; i++) {
        const j = (i + 1) % 4, mid = [(c[i][0] + c[j][0]) / 2 - (a0 + a1) / 2, (c[i][1] + c[j][1]) / 2 - (h0 + h1) / 2];
        const pc = P((a0 + a1) / 2 + mid[0], (h0 + h1) / 2 + mid[1], (d0 + d1) / 2), pm = P((a0 + a1) / 2, (h0 + h1) / 2, (d0 + d1) / 2);
        quadTo(g, f0[i], f0[j], f1[j], f1[i], [pc[0] - pm[0], pc[1] - pm[1], pc[2] - pm[2]], 0.6);
    }
}
// 벽 판 기준 점 함수(wbox 와 같은 좌표: a 벽 따라, h 높이, d 바깥 면에서 바깥쪽)
function wallP(info) {
    const s = info.outSign, tO = s > 0 ? info.t1 : info.t0;
    return { P: (a, h, d) => info.horiz ? [a, h, tO + s * d] : [tO + s * d, h, a], out: info.horiz ? [0, 0, s] : [s, 0, 0] };
}

// 벽 판 기준 상자: a(벽 따라), h(높이), d(바깥쪽으로 벽 바깥 면에서 떨어진 거리)
function wbox(gb, info, a0, a1, h0, h1, d0, d1, ts) {
    if (a1 - a0 < 1e-4 || h1 - h0 < 1e-4) return;
    const s = info.outSign, tO = s > 0 ? info.t1 : info.t0;
    const ta = tO + s * d0, tb = tO + s * d1, z0 = Math.min(ta, tb), z1 = Math.max(ta, tb);
    if (info.horiz) gb.box(a0, h0, z0, a1, h1, z1, ts || 1); else gb.box(z0, h0, a0, z1, h1, a1, ts || 1);
}
// 벽 판 상자 [x0,z0,x1,z1] → 판 정보(plate() 가 돌려주는 것과 같은 모양)
function boxInfo(b, cx, cz) {
    const horiz = (b[2] - b[0]) >= (b[3] - b[1]);
    const mx = (b[0] + b[2]) / 2, mz = (b[1] + b[3]) / 2;
    const outSign = horiz ? (mz > cz ? 1 : -1) : (mx > cx ? 1 : -1);
    return { horiz, outSign, t0: horiz ? b[1] : b[0], t1: horiz ? b[3] : b[2], a0: horiz ? b[0] : b[1], a1: horiz ? b[2] : b[3] };
}

export class Fort {
    constructor(world) {
        this.w = world;
        this.tier = 0;
        this.floodMeshes = [];
        this.warnT = 0;
    }
    // World.build() 처음에
    begin() {
        this.tier = fortTier();
        if (knownTier < 0 || !this._built) knownTier = this.tier;
        this._built = true;
        this.M = mats(this.w);
        this.G = baseGeo();
        this.set = new FSet();           // 정적: 재료 키별
        this.extra = {};                 // 키 → 회전된 THREE 기하(합칠 것)
        this.bags = new Inst(); this.coils = new Inst(); this.merlons = new Inst(); this.hedges = new Inst();
        this.cones = []; this.pools = [];
        this.floodMeshes = [];
    }
    mat(k) {
        const M = this.M;
        switch (k) {
            case 'f_st': return M.stV; case 'f_cc': return M.ccV; case 'f_wd': return M.wdV;
            case 'f_conc': return M.conc; case 'f_concD': return M.concD; case 'f_steel': return M.steel; case 'f_steelD': return M.steelD;
            case 'f_wood': return M.wood; case 'f_haz': return M.haz; case 'f_dark': return M.dark; case 'f_flood': return M.flood;
            case 'f_warn': return M.warn; case 'f_flag': return M.flag; case 'f_post': return this.w.mats.trimDark;
        }
        return null;
    }
    // ---- World 가 부르는 고리
    // 2·3층 바깥벽: 1층과 같은 강화 외벽(벽돌·강철·티타늄) — 예전엔 강철부터 콘크리트로 바뀌어 1층만 강화돼 보였다
    upMat() { const r = (DD.State && DD.State.reinforce) || 'r_wood'; return (r !== 'r_wood' || this.tier >= 2) ? this.w.extMat() : null; }
    beamMat() { return this.tier >= 3 ? this.M.steelD : null; }
    winKeys(keys) { if (this.tier >= 3) { keys.glass = 'noglass'; keys.noMull = true; } return keys; }
    doorMat() {
        const M = this.M, t = this.tier;
        if (!M.doors[t]) M.doors[t] = new THREE.MeshStandardMaterial({ map: doorTex(t), roughness: t >= 2 ? 0.5 : 0.65, metalness: t >= 2 ? 0.15 : 0 });
        return M.doors[t];
    }
    fenceStyled() { return this.tier >= 1; }
    newInst() { return new Inst(); }
    newSet() { return new FSet(); }

    // 위층 창·문 구멍(부서지지 않음): plate() 정보
    upperOpening(info, kind, fl) {
        if (!info || this.tier === 0) return;
        const yb = fl * FH;
        if (kind === 'win') this.shutter(this.set, info, yb, 0, false);
        else if (kind === 'door') this.doorFrame(this.set, info, false);
    }

    // 창 덧문·창살·총안 셔터(바깥 면). lvl: 금 단계(2 = 많이 상함: 셔터가 비틀려 떨어져 나감)
    shutter(set, info, yb, lvl, ground) {
        const t = this.tier, c = info.c, w = info.w, oy0 = info.oy0, oy1 = info.oy1;
        if (t === 1) {
            const g = set.get('f_wood');
            wbox(g, info, c - w - 0.02, c - w / 2 - 0.03, oy0, oy1 + 0.02, 0.006, 0.032, 0.6);
            wbox(g, info, c + w / 2 + 0.03, c + w + 0.02, oy0, oy1 + 0.02, 0.006, 0.032, 0.6);
            // 아래 절반에 판자 X 자(못 박음) + 가로 판 한 장. 눈높이 위쪽은 열어 둠
            const wp = wallP(info), hm = oy0 + (oy1 - oy0) * 0.5;
            const wd = set.tint ? set.tint('f_wd', [0.92, 0.82, 0.7]) : g, wd2 = set.tint ? set.tint('f_wd', [0.75, 0.62, 0.5]) : g;
            slantBoard(wd, wp.P, c - w / 2 - 0.05, oy0 - 0.02, c + w / 2 + 0.05, hm + 0.02, 0.035, 0.035, 0.06, wp.out);
            slantBoard(wd2, wp.P, c - w / 2 - 0.05, hm + 0.02, c + w / 2 + 0.05, oy0 - 0.02, 0.035, 0.06, 0.085, wp.out);
            wbox(wd, info, c - w / 2 - 0.06, c + w / 2 + 0.06, hm - 0.035, hm + 0.035, 0.032, 0.058, 0.6);
            const nl = set.get('f_post');
            for (const a of [c - w / 2 - 0.02, c + w / 2 + 0.02]) for (const h of [oy0 + 0.01, hm]) wbox(nl, info, a - 0.008, a + 0.008, h - 0.008, h + 0.008, 0.085, 0.092);
            return;
        }
        if (t === 2) {
            const g = set.get('f_steelD');
            if (ground) {   // 1층: 쇠창살
                for (let i = 1; i < 6; i++) { const x = c - w / 2 + i * w / 6; if (lvl >= 2 && i === 2) continue; wbox(g, info, x - 0.01, x + 0.01, oy0 - 0.02, oy1 + 0.02, 0.01, 0.03); }
                for (const y of [oy0 + 0.04, (oy0 + oy1) / 2, oy1 - 0.04]) wbox(g, info, c - w / 2 - 0.03, c + w / 2 + 0.03, y - 0.012, y + 0.012, 0.012, 0.028);
            } else {        // 위층: 아래 절반 강판
                wbox(set.get('f_steel'), info, c - w / 2 - 0.03, c + w / 2 + 0.03, oy0 - 0.02, oy0 + 0.45 * (oy1 - oy0), 0.006, 0.03, 0.5);
                wbox(g, info, c - w / 2 - 0.03, c + w / 2 + 0.03, oy0 + 0.45 * (oy1 - oy0), oy0 + 0.45 * (oy1 - oy0) + 0.025, 0.006, 0.04);
            }
            return;
        }
        // 3·4단계: 강철 셔터 + 가로 총안(눈높이 0.44–0.60층, 창 폭의 70%) — 위층 창은 예전처럼 총알이 지나감
        // 위층(2층·3층·다락) 창: 마당을 내려다보며 쏘게 총안을 눈높이(0.52층) 위아래로 넓게 — 아래 판은 낮은 턱만
        //  (창가에서 시점 -0.85 까지 내려다봐도 강판에 가리지 않음. 총알 판정은 칸('O')이라 그림과 상관없이 지나감)
        const s0 = ground ? Math.max(oy0 + 0.02, yb + 0.44 * FH) : Math.max(oy0 + 0.02, yb + 0.33 * FH);
        const s1 = ground ? Math.min(oy1 - 0.02, yb + 0.60 * FH) : Math.min(oy1 - 0.02, yb + 0.66 * FH);
        const half = w / 2 + 0.05, sw = ground ? w * 0.35 : w * 0.42;
        const P = set.get(t >= 4 ? 'f_steelD' : 'f_steel'), B = set.get('f_steelD');
        const pry = lvl >= 2 ? 0.035 : 0;   // 많이 상하면 셔터가 들뜸
        wbox(P, info, c - half, c + half, oy0 - 0.04, s0, 0.006 + pry, 0.04 + pry, 0.5);
        if (lvl >= 2) wbox(P, info, c - half, c, s1, oy1 + 0.04, 0.006, 0.04, 0.5);   // 오른쪽 위 조각이 떨어져 나감
        else wbox(P, info, c - half, c + half, s1, oy1 + 0.04, 0.006, 0.04, 0.5);
        wbox(P, info, c - half, c - sw, s0, s1, 0.006, 0.04, 0.5);
        wbox(P, info, c + sw, c + half, s0, s1, 0.006, 0.04, 0.5);
        // 총안 둘레 테(강철 앵글) + 볼트
        wbox(B, info, c - sw - 0.02, c + sw + 0.02, s0 - 0.02, s0, 0.04, 0.06);
        wbox(B, info, c - sw - 0.02, c + sw + 0.02, s1, s1 + 0.02, 0.04, 0.06);
        for (const x of [c - half + 0.04, c + half - 0.04]) for (const y of [oy0 - 0.0, oy1]) wbox(B, info, x - 0.012, x + 0.012, y - 0.012, y + 0.012, 0.04, 0.052);
        if (t >= 4) {
            const H = set.get('f_haz');
            wbox(H, info, c - half - 0.04, c - half, oy0 - 0.06, oy1 + 0.06, 0.004, 0.045, 0.3);
            wbox(H, info, c + half, c + half + 0.04, oy0 - 0.06, oy1 + 0.06, 0.004, 0.045, 0.3);
            wbox(B, info, c - half - 0.04, c + half + 0.04, oy1 + 0.04, oy1 + 0.09, 0.004, 0.07);   // 차양
        }
    }
    // 문틀(바깥): 2단계 강철 테, 3단계 + 줄무늬 기둥, 4단계 두꺼운 방폭 테 + 경광등
    doorFrame(set, info, ground) {
        const t = this.tier, c = info.c, w = info.w, oy0 = info.oy0, oy1 = info.oy1;
        if (t < 2) return;
        const F = set.get('f_steelD');
        const fw = t >= 4 ? 0.07 : 0.04, fd = t >= 4 ? 0.08 : 0.045;
        if (t >= 3) {
            const H = set.get('f_haz');
            wbox(H, info, c - w / 2 - fw, c - w / 2, oy0, oy1, 0.004, fd, 0.25);
            wbox(H, info, c + w / 2, c + w / 2 + fw, oy0, oy1, 0.004, fd, 0.25);
        } else {
            wbox(F, info, c - w / 2 - fw, c - w / 2, oy0, oy1, 0.004, fd);
            wbox(F, info, c + w / 2, c + w / 2 + fw, oy0, oy1, 0.004, fd);
        }
        wbox(F, info, c - w / 2 - fw, c + w / 2 + fw, oy1, oy1 + fw, 0.004, fd);
        if (t >= 4) {
            wbox(F, info, c - w / 2 - fw - 0.03, c + w / 2 + fw + 0.03, oy1 + fw, oy1 + fw + 0.04, 0.004, fd + 0.08);   // 차양
            if (ground) wbox(set.get('f_warn'), info, c - 0.03, c + 0.03, oy1 + fw + 0.04, oy1 + fw + 0.1, 0.02, 0.08);
        }
    }

    // 1층 구간 장식(구간 상태가 바뀌면 다시 만듦). ctx.fset(GBSet), ctx.fbags(Inst)
    segDecor(ctx, seg, kind, info, b, lvl, broken) {
        const t = this.tier;
        if (!t) return;
        const w = this.w;
        const bi = boxInfo(b, w.cx, w.cz);
        if (broken) {
            // 부서진 셔터·철판 조각
            if (t >= 2) {
                const r = rng(seg.id.charCodeAt(1) * 17 + b[0] * 3 + b[1]);
                const g = ctx.fset.get('f_steelD');
                for (let k = 0; k < 3; k++) {
                    const mx = (b[0] + b[2]) / 2 + (r() - 0.5) * 0.6, mz = (b[1] + b[3]) / 2 + (r() - 0.5) * 0.6, s = 0.08 + r() * 0.1;
                    g.box(mx - s, 0, mz - s * 0.7, mx + s, 0.02, mz + s * 0.7, 1);
                }
            }
            return;
        }
        // 3·4단계: 1층 벽 밑 경사 콘크리트 굽(글라시스) — 벽 바깥 면에서 0.18칸, 높이 0.3층. 문 구멍은 비움
        if (t >= 3) {
            const g = ctx.fset.get(t >= 4 ? 'f_concD' : 'f_conc');
            const spans = (kind === 'door' && info) ? [[bi.a0, info.c - info.w / 2 - 0.08], [info.c + info.w / 2 + 0.08, bi.a1]] : [[bi.a0, bi.a1]];
            for (const sp of spans) this.glacis(g, bi, sp[0], sp[1], lvl);
        } else if (t === 2 && kind !== 'win') {
            // 2단계: 벽 밑 모래주머니 두 줄(문 구멍은 비움)
            const spans = (kind === 'door' && info) ? [[bi.a0, info.c - info.w / 2 - 0.05], [info.c + info.w / 2 + 0.05, bi.a1]] : [[bi.a0, bi.a1]];
            for (const sp of spans) this.bagLine(ctx.fbags, bi, sp[0], sp[1], 0.11, 0, lvl >= 2 ? 1 : 2, seg.id.length + b[0] + b[1]);
        }
        if (kind === 'win' && info) this.shutter(ctx.fset, info, 0, lvl, true);
        if (kind === 'door' && info) this.doorFrame(ctx.fset, info, true);
    }
    glacis(g, bi, a0, a1, lvl) {
        if (a1 - a0 < 0.05) return;
        const s = bi.outSign, tO = s > 0 ? bi.t1 : bi.t0, hG = 0.3 * FH, dG = 0.18;
        const P = (a, d, y) => bi.horiz ? [a, y, tO + s * d] : [tO + s * d, y, a];
        const out = bi.horiz ? [0, 0.6, s] : [s, 0.6, 0];
        // 많이 상하면 굽 가운데가 깨져 나감
        const parts = lvl >= 2 && a1 - a0 > 0.5 ? [[a0, (a0 + a1) / 2 - 0.12], [(a0 + a1) / 2 + 0.12, a1]] : [[a0, a1]];
        for (const [p0, p1] of parts) {
            quadTo(g, P(p0, dG, 0.005), P(p1, dG, 0.005), P(p1, 0.0, hG), P(p0, 0.0, hG), out, 0.8);
            quadTo(g, P(p0, 0, hG), P(p1, 0, hG), P(p1, 0, hG + 0.03), P(p0, 0, hG + 0.03), bi.horiz ? [0, 0, s] : [s, 0, 0], 0.8);
            const e0 = bi.horiz ? [-1, 0, 0] : [0, 0, -1];
            g.tri(P(p0, 0, 0.005), P(p0, dG, 0.005), P(p0, 0, hG), 0.8);
            g.tri(P(p1, 0, 0.005), P(p1, 0, hG), P(p1, dG, 0.005), 0.8);
            void e0;
        }
    }
    // 벽(또는 난간) 따라 모래주머니 줄
    bagLine(inst, bi, a0, a1, d, y0, layers, seed) {
        const s = bi.outSign, tO = s > 0 ? bi.t1 : bi.t0, L = a1 - a0;
        if (L < 0.2) return;
        const n = Math.max(1, Math.round(L / 0.32)), step = L / n;
        const r = rng(seed * 7 + 3);
        for (let k = 0; k < layers; k++) for (let i = 0; i < n - (k ? 1 : 0); i++) {
            const a = a0 + step * (i + 0.5 + (k ? 0.5 : 0)), tt = tO + s * (d + (k ? 0.01 : 0));
            const y = y0 + 0.055 + k * 0.1;
            const x = bi.horiz ? a : tt, z = bi.horiz ? tt : a;
            inst.add(x, y, z, (bi.horiz ? 0 : -Math.PI / 2) + (r() - 0.5) * 0.12, step / 0.34, 1, 1, 0.85 + r() * 0.25);
        }
    }
    segMeshes(ctx, group) {
        const ms = ctx.fset.meshes(k => this.mat(k), { shadows: true });
        for (const m of ms) group.add(m);
        const bm = ctx.fbags.mesh(this.G.bag, this.M.bag, true);
        if (bm) group.add(bm);
    }

    // ---------------------------------------------------------------- 정적 부분(World.build 끝에)
    build() {
        if (this.tier >= 1) this.buildPerimeter();
        if (this.tier >= 2) { this.buildMounts(); this.buildBalconies(); }
        if (this.tier >= 3) this.buildOuter();
        if (this.tier >= 4) this.buildHouseArmor();
        this.flush();
    }
    flush() {
        const out = this.set.meshes(k => this.mat(k), { shadows: true });
        // 회전된 기하(투광등 머리·고슴도치 아닌 것)는 키별로 합침
        for (const k in this.extra) {
            const list = this.extra[k];
            if (!list.length) continue;
            const m = new THREE.Mesh(mergeGeometries(list), this.mat(k));
            list.forEach(g => g.dispose());
            m.castShadow = k !== 'f_flood'; m.receiveShadow = true; m.matrixAutoUpdate = false; m.updateMatrix();
            out.push(m);
        }
        const G = this.G, M = this.M;
        const add = (m) => { if (m) out.push(m); };
        add(this.bags.mesh(G.bag, M.bag, true));
        add(this.coils.mesh(G.coil, M.wire, false));
        add(this.merlons.mesh(G.merlon, this.tier >= 4 ? M.concD : M.conc, true));
        add(this.hedges.mesh(G.hedge, M.hedge, true));
        if (this.cones.length) {
            const cm = new THREE.Mesh(mergeGeometries(this.cones), M.cone);
            this.cones.forEach(g => g.dispose());
            cm.renderOrder = 3; cm.matrixAutoUpdate = false; cm.updateMatrix(); cm.visible = false; cm.frustumCulled = false;
            out.push(cm); this.floodMeshes.push(cm);
        }
        if (this.pools.length) {
            const pm = new THREE.Mesh(mergeGeometries(this.pools), M.pool);
            this.pools.forEach(g => g.dispose());
            pm.renderOrder = 2; pm.matrixAutoUpdate = false; pm.updateMatrix(); pm.visible = false;
            out.push(pm); this.floodMeshes.push(pm);
        }
        this.w.add(out);
    }
    ex(k, g) { (this.extra[k] || (this.extra[k] = [])).push(g); }

    // 투광등: 머리(x, y높이, z) → 땅 (tx, tz) 를 비춤
    flood(x, y, z, tx, tz, size) {
        size = size || 1;
        const dir = new THREE.Vector3(tx - x, -y, tz - z), L = dir.length(); dir.normalize();
        const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, -1, 0), dir);
        const yaw = Math.atan2(dir.x, dir.z);
        const hous = new THREE.BoxGeometry(0.2 * size, 0.15 * size, 0.1 * size).rotateY(yaw).translate(x, y, z);
        this.ex('f_steelD', hous);
        const lens = new THREE.BoxGeometry(0.17 * size, 0.12 * size, 0.02).translate(0, 0, 0.055 * size).rotateY(yaw).translate(x, y, z);
        this.ex('f_flood', lens);
        const cone = new THREE.CylinderGeometry(0.07 * size, L * 0.26, L, 14, 1, true).translate(0, -L / 2, 0);
        cone.applyQuaternion(q); cone.translate(x, y, z);
        this.cones.push(cone);
        const R = Math.min(4.5, L * 0.5);
        this.pools.push(new THREE.PlaneGeometry(R * 2, R * 2).rotateX(-Math.PI / 2).translate(tx, 0.03, tz));
        this.w.lamps.push({ x, y: z, z: y, kind: 'flood' });
    }
    // 강철 기둥(투광등 대)
    mast(x, z, h, lattice) {
        const g = this.set.get('f_steelD');
        if (!lattice) { g.box(x - 0.05, 0, z - 0.05, x + 0.05, h, z + 0.05, 1); g.box(x - 0.18, h, z - 0.04, x + 0.18, h + 0.05, z + 0.04, 1); return; }
        const b = 0.2;
        for (const sx of [-1, 1]) for (const sz of [-1, 1]) g.box(x + sx * b - 0.025, 0, z + sz * b - 0.025, x + sx * b + 0.025, h, z + sz * b + 0.025, 1);
        for (let y = 0.6; y < h; y += 0.7) {
            g.box(x - b, y, z - b - 0.015, x + b, y + 0.03, z - b + 0.015, 1); g.box(x - b, y, z + b - 0.015, x + b, y + 0.03, z + b + 0.015, 1);
            g.box(x - b - 0.015, y, z - b, x - b + 0.015, y + 0.03, z + b, 1); g.box(x + b - 0.015, y, z - b, x + b + 0.015, y + 0.03, z + b, 1);
        }
        g.box(x - 0.3, h, z - 0.3, x + 0.3, h + 0.05, z + 0.3, 1);
    }

    // ---- 울타리(F 칸) → 판자벽 / 철조망 / 콘크리트 T-벽 / 성벽
    buildPerimeter() {
        const M = DD.Map, t = this.tier, set = this.set;
        const isF = (x, y) => M.cell(x, y) === 'F';
        const cells = [];
        for (let y = 0; y < 32; y++) for (let x = 0; x < 32; x++) if (isF(x, y)) cells.push([x, y]);
        const H = t === 1 ? 0.68 * FH : t === 2 ? 0.75 * FH : t === 3 ? 0.95 * FH : 1.1 * FH;
        const r = rng(4242);
        const outward = (x, y, horiz) => horiz ? (y + 0.5 > 16 ? 1 : -1) : (x + 0.5 > 16 ? 1 : -1);
        const links = [];
        for (const [x, y] of cells) {
            if (isF(x + 1, y)) links.push([x + 0.5, y + 0.5, x + 1.5, y + 0.5, true, outward(x, y, true)]);
            if (isF(x, y + 1)) links.push([x + 0.5, y + 0.5, x + 0.5, y + 1.5, false, outward(x, y, false)]);
            const nb = isF(x + 1, y) + isF(x - 1, y) + isF(x, y + 1) + isF(x, y - 1);
            if (nb === 0) links.push([x + 0.05, y + 0.5, x + 0.95, y + 0.5, true, outward(x, y, true)]);
        }
        const nbOf = (x, y) => isF(x + 1, y) + isF(x - 1, y) + isF(x, y + 1) + isF(x, y - 1);
        const corner = (x, y) => (isF(x + 1, y) || isF(x - 1, y)) && (isF(x, y + 1) || isF(x, y - 1));
        const ends = cells.filter(([x, y]) => nbOf(x, y) === 1);
        // 가로·세로 상자(링크 따라)
        const lbox = (key, L, d0, d1, h0, h1, ts, trim) => {
            const [ax, az, bx, bz, horiz] = L, tr = trim || 0;
            if (horiz) set.get(key).box(Math.min(ax, bx) + tr, h0, az + d0, Math.max(ax, bx) - tr, h1, az + d1, ts || 1);
            else set.get(key).box(ax + d0, h0, Math.min(az, bz) + tr, ax + d1, h1, Math.max(az, bz) - tr, ts || 1);
        };
        if (t <= 2) {
            // 거친 높은 판자벽(약 2m): 세로 판자마다 높이·색이 다름(꼭대기 들쭉날쭉), 안쪽 가로 띠 두 줄 + 못 박은 X 버팀, 곳곳에 덧댄 녹슨 골함석
            const wcol = [[0.95, 0.85, 0.72], [0.78, 0.66, 0.52], [0.62, 0.52, 0.42], [0.88, 0.8, 0.7], [0.7, 0.6, 0.46], [0.55, 0.48, 0.4]];
            const P = (L, a, h, d) => L[4] ? [a, h, L[1] + d] : [L[0] + d, h, a];
            for (const L of links) {
                const o = L[5], a0 = L[4] ? Math.min(L[0], L[2]) : Math.min(L[1], L[3]), a1 = L[4] ? Math.max(L[0], L[2]) : Math.max(L[1], L[3]);
                const n = Math.max(2, Math.round((a1 - a0) / 0.15)), pw = (a1 - a0) / n;
                for (let i = 0; i < n; i++) {
                    const ph = H * (0.88 + r() * 0.22), dd = (r() - 0.5) * 0.012, col = wcol[(r() * wcol.length) | 0];
                    const g = set.tint('f_wd', col), b0 = a0 + i * pw + 0.006, b1 = a0 + (i + 1) * pw - 0.006;
                    const p0 = P(L, b0, 0.03, -0.028 + dd), p1 = P(L, b1, ph, 0.028 + dd);
                    g.box(Math.min(p0[0], p1[0]), 0.03, Math.min(p0[2], p1[2]), Math.max(p0[0], p1[0]), ph, Math.max(p0[2], p1[2]), 0.8);
                    // 뾰족하게 깎은 판자 몇 개
                    if (r() < 0.25) { const q0 = P(L, b0, ph, 0), q1 = P(L, b1, ph, 0), q2 = P(L, (b0 + b1) / 2, ph + 0.06, 0); g.tri(q0, q1, q2, 0.8); g.tri(q1, q0, q2, 0.8); }
                }
                const rail = set.tint('f_wd', [0.66, 0.55, 0.44]), di = -o * 0.045;   // 안쪽
                const PL = (a, h, d) => P(L, a, h, d + di);
                for (const hh of [H * 0.22, H * 0.74]) { const q0 = PL(a0, hh - 0.04, -0.018), q1 = PL(a1, hh + 0.04, 0.018); rail.box(Math.min(q0[0], q1[0]), hh - 0.04, Math.min(q0[2], q1[2]), Math.max(q0[0], q1[0]), hh + 0.04, Math.max(q0[2], q1[2]), 0.8); }
                const inV = L[4] ? [0, 0, -o] : [-o, 0, 0];
                slantBoard(rail, PL, a0 + 0.08, H * 0.22, a1 - 0.08, H * 0.74, 0.035, -0.017 * o, 0.017 * o - 0.0001 * o, inV);
                if (r() < 0.5) slantBoard(rail, PL, a0 + 0.08, H * 0.74, a1 - 0.08, H * 0.22, 0.03, 0.017 * o - 0.034 * o, -0.017 * o - 0.034 * o, inV);
                // 못(바깥 면, 가로 띠 높이)
                const nl = set.get('f_post');
                for (let i = 0; i < n; i += 2) for (const hh of [H * 0.22, H * 0.74]) { const q = P(L, a0 + (i + 0.5) * pw, hh, o * 0.03); nl.box(q[0] - 0.007, hh - 0.007, q[2] - 0.007, q[0] + 0.007, hh + 0.007, q[2] + 0.007, 1); }
                // 녹슨 골함석 판(바깥, 30%): 판 + 세로 골 다섯 줄
                if (r() < 0.3) {
                    const st = set.tint('f_st', r() < 0.5 ? [0.82, 0.62, 0.48] : [0.72, 0.74, 0.76]);
                    const s0 = a0 + 0.05 + r() * 0.2, s1 = Math.min(a1 - 0.03, s0 + 0.45 + r() * 0.25), sh0 = 0.08 + r() * 0.12, sh1 = H * (0.55 + r() * 0.3);
                    const q0 = P(L, s0, sh0, o * 0.03), q1 = P(L, s1, sh1, o * 0.042);
                    st.box(Math.min(q0[0], q1[0]), sh0, Math.min(q0[2], q1[2]), Math.max(q0[0], q1[0]), sh1, Math.max(q0[2], q1[2]), 0.6);
                    for (let k = 1; k < 6; k++) { const ak = s0 + (s1 - s0) * k / 6, u0 = P(L, ak - 0.012, sh0, o * 0.042), u1 = P(L, ak + 0.012, sh1, o * 0.052); st.box(Math.min(u0[0], u1[0]), sh0, Math.min(u0[2], u1[2]), Math.max(u0[0], u1[0]), sh1, Math.max(u0[2], u1[2]), 0.6); }
                }
            }
            const pg = set.get('f_post');
            for (const [x, y] of cells) pg.box(x + 0.44, 0, y + 0.44, x + 0.56, H * 1.06, y + 0.56, 1);
            // 입구(빈칸 8곳) 옆 끝 칸: 판자를 겹겹이 덧대 막은 자리 — 굵은 기둥 + 가로 판 여러 장 + X 판자(끝 칸 안에서만, 통로는 그대로)
            for (const [x, y] of ends) {
                const d = isF(x + 1, y) ? [-1, 0] : isF(x - 1, y) ? [1, 0] : isF(x, y + 1) ? [0, -1] : [0, 1];   // 빈칸 쪽
                const horiz = d[0] !== 0, cx = x + 0.5, cz = y + 0.5;
                const o = horiz ? (cz > 16 ? 1 : -1) : (cx > 16 ? 1 : -1);
                const sgn = horiz ? d[0] : d[1];
                const a0 = (horiz ? cx : cz) + Math.min(0, sgn * 0.48), a1 = (horiz ? cx : cz) + Math.max(0, sgn * 0.48);
                const PE = (a, h, dd) => horiz ? [a, h, cz + dd] : [cx + dd, h, a];
                pg.box(horiz ? cx + sgn * 0.42 - 0.07 : cx - 0.07, 0, horiz ? cz - 0.07 : cz + sgn * 0.42 - 0.07, horiz ? cx + sgn * 0.42 + 0.07 : cx + 0.07, H * 1.1, horiz ? cz + 0.07 : cz + sgn * 0.42 + 0.07, 1);
                for (let k = 0; k < 6; k++) {
                    const hh = 0.08 + k * H / 6.3, g = set.tint('f_wd', wcol[(r() * wcol.length) | 0]);
                    const q0 = PE(a0 - 0.02, hh, o * 0.03), q1 = PE(a1 + (k % 2 ? 0.01 : -0.03), hh + 0.1, o * 0.06);
                    g.box(Math.min(q0[0], q1[0]), hh, Math.min(q0[2], q1[2]), Math.max(q0[0], q1[0]), hh + 0.1, Math.max(q0[2], q1[2]), 0.8);
                }
                const outV = horiz ? [0, 0, o] : [o, 0, 0], xb = set.tint('f_wd', [0.6, 0.5, 0.4]);
                slantBoard(xb, PE, a0, 0.05, a1, H * 0.95, 0.04, o * 0.06, o * 0.085, outV);
                slantBoard(xb, PE, a0, H * 0.95, a1, 0.05, 0.04, o * 0.085, o * 0.11, outV);
            }
            if (t === 2) {
                for (const L of links) {
                    const len = Math.hypot(L[2] - L[0], L[3] - L[1]);
                    this.coils.add(L[0], H + 0.14, L[1], yawOf(L[2] - L[0], L[3] - L[1]), len, 1, 1);
                }
                // 울타리 끝(입구 옆)에 모래주머니 더미
                for (const [x, y] of ends) this.bagRing(x + 0.5, y + 0.5, 0.0, 0.3, 3, 9);
                // 투광등 나무 기둥 2(앞쪽 두 모서리)
                for (const [x, y] of cells.filter(([x, y]) => corner(x, y) && y > 16)) {
                    const px = x + 0.5, pz = y + 0.5, h = 2.3 * FH;
                    set.get('f_post').box(px - 0.06, 0, pz - 0.06, px + 0.06, h, pz + 0.06, 1);
                    this.flood(px, h, pz, px + (16 - px) * 0.35, pz + (16 - pz) * 0.35, 1.2);
                }
            }
            return;
        }
        if (t === 3) {
            // 콘크리트 T-벽(조각마다 이음매) + 위에 윤형 철조망 + 입구 기둥(줄무늬 띠)
            for (const L of links) {
                const len = Math.hypot(L[2] - L[0], L[3] - L[1]);
                lbox('f_conc', L, -0.07, 0.07, 0, H, 1.2, 0.012);
                lbox('f_conc', L, -0.17, 0.17, 0, 0.12, 1.2, 0.012);
                this.coils.add(L[0], H + 0.12, L[1], yawOf(L[2] - L[0], L[3] - L[1]), len, 1, 1);
            }
            for (const [x, y] of ends) {
                const px = x + 0.5, pz = y + 0.5;
                set.get('f_conc').box(px - 0.17, 0, pz - 0.17, px + 0.17, H + 0.15, pz + 0.17, 1);
                set.get('f_haz').box(px - 0.175, H * 0.45, pz - 0.175, px + 0.175, H * 0.62, pz + 0.175, 0.3);
            }
            // 모서리 투광등 철탑 4
            for (const [x, y] of cells.filter(([x, y]) => corner(x, y))) {
                const px = x + 0.5, pz = y + 0.5, h = 3.1 * FH;
                this.mast(px, pz, h, true);
                this.flood(px + Math.sign(16 - px) * 0.15, h + 0.15, pz + Math.sign(16 - pz) * 0.15, px + (16 - px) * 0.4, pz + (16 - pz) * 0.4, 1.4);
            }
            return;
        }
        // 4단계: 두꺼운 성벽 + 위 덮개 + 바깥 가장자리 흉벽(merlon) + 모서리 탑 + 입구 문루(기둥과 위 들보)
        for (const L of links) {
            const len = Math.hypot(L[2] - L[0], L[3] - L[1]), o = L[5];
            lbox('f_concD', L, -0.17, 0.17, 0, H, 1.2);
            lbox('f_conc', L, -0.2, 0.2, H, H + 0.05, 1.2);
            lbox('f_concD', L, -0.22, 0.22, 0, 0.1, 1.2);
            const n = Math.max(1, Math.round(len / 0.5));
            for (let i = 0; i < n; i++) {
                const f = (i + 0.5) / n, mx = L[0] + (L[2] - L[0]) * f, mz = L[1] + (L[3] - L[1]) * f;
                const ox = L[4] ? 0 : o * 0.15, oz = L[4] ? o * 0.15 : 0;
                this.merlons.add(mx + ox, H + 0.05, mz + oz, L[4] ? 0 : Math.PI / 2, 0.24, 0.2 * FH, 0.1);
            }
        }
        for (const [x, y] of cells.filter(([x, y]) => corner(x, y))) this.tower(x + 0.5, y + 0.5, 0, 2.5 * FH, 0.48, true);
        for (const [x, y] of ends) {
            const px = x + 0.5, pz = y + 0.5, ph = 1.55 * FH;
            set.get('f_concD').box(px - 0.26, 0, pz - 0.26, px + 0.26, ph, pz + 0.26, 1);
            set.get('f_conc').box(px - 0.3, ph, pz - 0.3, px + 0.3, ph + 0.06, pz + 0.3, 1);
            set.get('f_haz').box(px - 0.265, 0.25 * FH, pz - 0.265, px + 0.265, 0.42 * FH, pz + 0.265, 0.3);
        }
        // 문루 들보: 끝 칸에서 빈칸 쪽으로 5칸 안의 다른 끝 칸과 잇는다
        const endSet = new Set(ends.map(e => e[0] + ',' + e[1]));
        for (const [x, y] of ends) {
            const d = isF(x + 1, y) ? [-1, 0] : isF(x - 1, y) ? [1, 0] : isF(x, y + 1) ? [0, -1] : [0, 1];
            for (let k = 2; k <= 6; k++) {
                const ex = x + d[0] * k, ey = y + d[1] * k;
                if (!isF(ex, ey)) continue;
                if (endSet.has(ex + ',' + ey) && (d[0] > 0 || d[1] > 0)) {
                    const y0 = 1.55 * FH - 0.05, y1 = 1.55 * FH + 0.16;
                    const ax = Math.min(x, ex) + 0.5, bx = Math.max(x, ex) + 0.5, az = Math.min(y, ey) + 0.5, bz = Math.max(y, ey) + 0.5;
                    if (d[0]) { set.get('f_steelD').box(ax, y0, az - 0.12, bx, y1, az + 0.12, 1); set.get('f_haz').box(ax + 0.26, y0 - 0.06, az - 0.1, bx - 0.26, y0, az + 0.1, 0.3); }
                    else { set.get('f_steelD').box(ax - 0.12, y0, az, ax + 0.12, y1, bz, 1); set.get('f_haz').box(ax - 0.1, y0 - 0.06, az + 0.26, ax + 0.1, y0, bz - 0.26, 0.3); }
                    const mx = (ax + bx) / 2, mz = (az + bz) / 2;
                    this.flood(mx, y0 - 0.08, mz, mx + Math.sign(16 - mx) * 2.5 * (d[1] ? 1 : 0) + (d[1] ? 0 : 0), mz + Math.sign(16 - mz) * 2.5 * (d[0] ? 1 : 0), 0.9);
                }
                break;
            }
        }
    }
    // 네모 탑(밑동 y0, 높이 h, 반폭 hw): 흉벽 머리·어두운 총안·꼭대기 투광등
    tower(x, z, y0, h, hw, flood) {
        const set = this.set;
        set.get('f_concD').box(x - hw, y0, z - hw, x + hw, y0 + h, z + hw, 1.2);
        set.get('f_conc').box(x - hw - 0.06, y0 + h, z - hw - 0.06, x + hw + 0.06, y0 + h + 0.07, z + hw + 0.06, 1);
        const top = y0 + h + 0.07;
        for (let i = 0; i < 3; i++) {
            const f = -hw + (i + 0.5) * (2 * hw / 3);
            this.merlons.add(x + f, top, z - hw - 0.01, 0, 0.18, 0.16 * FH, 0.1);
            this.merlons.add(x + f, top, z + hw + 0.01, 0, 0.18, 0.16 * FH, 0.1);
            this.merlons.add(x - hw - 0.01, top, z + f, Math.PI / 2, 0.18, 0.16 * FH, 0.1);
            this.merlons.add(x + hw + 0.01, top, z + f, Math.PI / 2, 0.18, 0.16 * FH, 0.1);
        }
        // 총안(어두운 세로 틈), 바깥 네 면
        const dk = set.get('f_dark'), sy0 = y0 + h * 0.55, sy1 = y0 + h * 0.75, e = 0.004;
        dk.quad([x - 0.04, sy0, z + hw + e], [x + 0.04, sy0, z + hw + e], [x + 0.04, sy1, z + hw + e], [x - 0.04, sy1, z + hw + e], 1);
        dk.quad([x + 0.04, sy0, z - hw - e], [x - 0.04, sy0, z - hw - e], [x - 0.04, sy1, z - hw - e], [x + 0.04, sy1, z - hw - e], 1);
        dk.quad([x + hw + e, sy0, z + 0.04], [x + hw + e, sy0, z - 0.04], [x + hw + e, sy1, z - 0.04], [x + hw + e, sy1, z + 0.04], 1);
        dk.quad([x - hw - e, sy0, z - 0.04], [x - hw - e, sy0, z + 0.04], [x - hw - e, sy1, z + 0.04], [x - hw - e, sy1, z - 0.04], 1);
        if (flood) this.flood(x + Math.sign(16 - x) * 0.2, top + 0.2, z + Math.sign(16 - z) * 0.2, x + (16 - x) * 0.4, z + (16 - z) * 0.4, 1.5);
    }
    bagRing(cx, cz, y0, rad, layers, seed) {
        const r = rng(seed * 13 + Math.round(cx * 7 + cz * 3));
        for (let k = 0; k < layers; k++) {
            const R = rad - k * 0.02, n = Math.max(4, Math.round(Math.PI * 2 * R / 0.3));
            for (let i = 0; i < n; i++) {
                const a = (i + (k % 2) * 0.5) / n * Math.PI * 2;
                this.bags.add(cx + Math.cos(a) * R, y0 + 0.055 + k * 0.1, cz + Math.sin(a) * R, -a - Math.PI / 2 + (r() - 0.5) * 0.1, 1, 1, 1, 0.85 + r() * 0.25);
            }
        }
    }

    // ---- 설치대: 마당 받침 → 모래주머니 원(2) / 콘크리트 원형 진지(3+) / + 강철 방패(4). 벽 브래킷 → 강철 발판·난간(3+)
    buildMounts() {
        const ms = DD.Map.getMounts ? DD.Map.getMounts() : [];
        const w = this.w, t = this.tier, set = this.set;
        for (const m of ms) {
            if (m.fl) continue;
            const cx = m.x + 0.5, cz = m.y + 0.5;
            if (m.type === 'm_yard' || m.type === 'm_window') {
                if (t === 2) { this.bagRing(cx, cz, 0, 0.42, 2, m.x * 31 + m.y); continue; }
                // 콘크리트 원형 진지: 낮은 8각 벽(칸 안, 반지름 0.46)
                const ring = new THREE.CylinderGeometry(0.46, 0.48, 0.2 * FH, 10, 1, true).translate(cx, 0.1 * FH, cz);
                const inner = new THREE.CylinderGeometry(0.4, 0.4, 0.2 * FH, 10, 1, true).scale(-1, 1, 1).translate(cx, 0.1 * FH, cz);
                const cap = new THREE.RingGeometry(0.4, 0.48, 10, 1).rotateX(-Math.PI / 2).translate(cx, 0.2 * FH, cz);
                this.ex(t >= 4 ? 'f_concD' : 'f_conc', ring); this.ex(t >= 4 ? 'f_concD' : 'f_conc', inner); this.ex(t >= 4 ? 'f_concD' : 'f_conc', cap);
                this.bagRing(cx, cz, 0.2 * FH, 0.44, 1, m.x * 31 + m.y);
                if (t >= 4) {
                    // 집 바깥 쪽을 막는 강철 방패(반원 판 세 장)
                    const a0 = Math.atan2(cz - w.cz, cx - w.cx);
                    for (let k = -1; k <= 1; k++) {
                        const a = a0 + k * 0.6;
                        const g = new THREE.BoxGeometry(0.03, 0.22 * FH, 0.3).rotateY(-a).translate(cx + Math.cos(a) * 0.47, 0.2 * FH + 0.12 + 0.11 * FH, cz + Math.sin(a) * 0.47);
                        this.ex('f_steelD', g);
                    }
                }
            } else if (t >= 3 && (m.type === 'm_roof' || m.type === 'm_balcony' || m.type === 'm_attic')) {
                // actors3d.turretPlace 와 같은 자리: 벽 쪽으로 붙임
                let x = cx, y = cz;
                const qx = Math.min(Math.max(x, w.rx0), w.rx1), qy = Math.min(Math.max(y, w.rz0), w.rz1);
                const dx = qx - x, dy = qy - y, d = Math.hypot(dx, dy);
                if (d > 0.01 && d < 1.6) { const k = (d - 0.5) / d; x += dx * k; y += dy * k; }
                const e = (m.type === 'm_attic' ? 2.15 : 1.3) * FH - 0.07;
                const g = set.get('f_steelD');
                g.box(x - 0.31, e - 0.04, y - 0.31, x + 0.31, e, y + 0.31, 1);
                // 난간(벽 반대 세 변)
                const ux = d > 0.01 ? dx / d : 0, uy = d > 0.01 ? dy / d : 0;
                for (const [sx, sz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
                    if (sx === Math.round(ux) && sz === Math.round(uy) && (sx || sz)) continue;
                    const px = x + sx * 0.3, pz = y + sz * 0.3;
                    if (sx) g.box(px - 0.015, e, pz - 0.3, px + 0.015, e + 0.22, pz + 0.3, 1);
                    else g.box(px - 0.3, e, pz - 0.015, px + 0.3, e + 0.22, pz + 0.015, 1);
                }
                // 벽으로 비스듬한 버팀대(아래 상자 두 개로 근사)
                g.box(x - 0.03 + ux * 0.15, e - 0.45, y - 0.03 + uy * 0.15, x + 0.03 + ux * 0.15, e - 0.04, y + 0.03 + uy * 0.15, 1);
            }
        }
    }

    // ---- 발코니: 2단계 모래주머니 줄, 3단계+ 강판 흉벽(난간 높이까지)
    buildBalconies() {
        const M = DD.Map, t = this.tier, set = this.set;
        const isB = (x, y) => M.cell(x, y, 1) === 'B';
        const mountCells = new Set((M.getMounts ? M.getMounts() : []).filter(m => m.fl === 1).map(m => m.x + ',' + m.y));
        const RH = RAIL * FH, yt = FH;
        for (let y = 0; y < 32; y++) for (let x = 0; x < 32; x++) {
            if (!isB(x, y)) continue;
            const open = (dx, dy) => !isB(x + dx, y + dy) && !M.inFoot(x + dx + 0.5, y + dy + 0.5);
            const edges = [];
            if (open(0, -1)) edges.push([true, y + 0.04, -1]);
            if (open(0, 1)) edges.push([true, y + 0.96, 1]);
            if (open(-1, 0)) edges.push([false, x + 0.04, -1]);
            if (open(1, 0)) edges.push([false, x + 0.96, 1]);
            for (const [horiz, line, s] of edges) {
                const a0 = horiz ? x : y, a1 = a0 + 1;
                if (t === 2) {
                    if (mountCells.has(x + ',' + y)) continue;
                    const bi = { horiz, outSign: -s, t0: line, t1: line, a0, a1 };
                    this.bagLine(this.bags, bi, a0 + 0.04, a1 - 0.04, 0.1, yt, 2, x * 5 + y);
                } else {
                    const g = set.get(t >= 4 ? 'f_steelD' : 'f_steel'), i0 = line - s * 0.05, i1 = line - s * 0.075;
                    if (horiz) g.box(a0, yt, Math.min(i0, i1), a1, yt + RH - 0.05, Math.max(i0, i1), 0.6);
                    else g.box(Math.min(i0, i1), yt, a0, Math.max(i0, i1), yt + RH - 0.05, a1, 0.6);
                }
            }
        }
    }

    // ---- 지도 밖 방어선: 체코 고슴도치(3+), 윤형 철조망 줄(4). 좀비가 나오는 길(S 칸 줄)은 비움
    buildOuter() {
        const r = rng(9090), t = this.tier;
        const lanes = [5, 26];
        const nearLane = (v) => lanes.some(l => Math.abs(v - l - 0.5) < 2.2);
        for (let side = 0; side < 4; side++) {
            for (let i = 0; i < 12; i++) {
                const a = -2 + r() * 36;
                if (nearLane(a)) continue;
                const d = 2.4 + r() * 3.2;
                let x, z;
                if (side === 0) { x = a; z = -d; } else if (side === 1) { x = 32 + d; z = a; } else if (side === 2) { x = a; z = 32 + d; } else { x = -d; z = a; }
                this.hedges.add(x, 0, z, r() * 3, 1, 1, 1);
            }
            if (t >= 4) {
                for (let a = -3; a < 35; a += 1) {
                    if (nearLane(a + 0.5)) continue;
                    const d = 1.75;
                    if (side === 0) this.coils.add(a, 0.11, -d, 0, 1, 1, 1);
                    else if (side === 2) this.coils.add(a, 0.11, 32 + d, 0, 1, 1, 1);
                    else if (side === 1) this.coils.add(32 + d, 0.11, a, -Math.PI / 2, 1, 1, 1);
                    else this.coils.add(-d, 0.11, a, -Math.PI / 2, 1, 1, 1);
                }
            }
        }
    }

    // ---- 4단계: 위층 바깥 장갑 띠 + 모서리 강철 기둥
    buildHouseArmor() {
        const w = this.w, g = this.set.get('f_steelD'), o = THIN / 2 + 0.045;
        const x0 = w.rx0, x1 = w.rx1, z0 = w.rz0, z1 = w.rz1;
        for (const fl of [1, 2]) {
            const y0 = fl * FH + 0.5 * FH - 0.05, y1 = y0 + 0.07;
            g.box(x0 - o, y0, z0 - o, x1 + o, y1, z0 - THIN / 2, 1);
            g.box(x0 - o, y0, z1 + THIN / 2, x1 + o, y1, z1 + o, 1);
            g.box(x0 - o, y0, z0 - THIN / 2, x0 - THIN / 2, y1, z1 + THIN / 2, 1);
            g.box(x1 + THIN / 2, y0, z0 - THIN / 2, x1 + o, y1, z1 + THIN / 2, 1);
        }
        for (const [x, z] of [[x0, z0], [x1, z0], [x0, z1], [x1, z1]]) {
            const sx = x < w.cx ? -1 : 1, sz = z < w.cz ? -1 : 1;
            const ax = x + sx * (THIN / 2), az = z + sz * (THIN / 2);
            g.box(Math.min(ax, ax + sx * 0.1), 0.3 * FH, Math.min(az, az + sz * 0.1), Math.max(ax, ax + sx * 0.1), 3 * FH, Math.max(az, az + sz * 0.1), 1);
        }
    }

    // ---- 3단계+: 평지붕 콘크리트 판 + 난간벽(3) / 흉벽(4) + 감시탑(3) / 모서리 탑(4) + 투광등·깃발·안테나. 메시 목록을 돌려줌
    roof() {
        const w = this.w, t = this.tier, set = new FSet();
        const y0 = 3 * FH, o = 0.1;
        const x0 = w.rx0 - THIN / 2 - o, x1 = w.rx1 + THIN / 2 + o, z0 = w.rz0 - THIN / 2 - o, z1 = w.rz1 + THIN / 2 + o;
        const slab = t >= 4 ? 'f_concD' : 'f_conc';
        set.get(slab).box(x0, y0 - 0.1, z0, x1, y0 + 0.1, z1, 1.2);
        const ph = t >= 4 ? 0.24 * FH : 0.32 * FH, pt = 0.1, yp = y0 + 0.1;
        const P = set.get(slab);
        P.box(x0, yp, z0, x1, yp + ph, z0 + pt, 1.2); P.box(x0, yp, z1 - pt, x1, yp + ph, z1, 1.2);
        P.box(x0, yp, z0 + pt, x0 + pt, yp + ph, z1 - pt, 1.2); P.box(x1 - pt, yp, z0 + pt, x1, yp + ph, z1 - pt, 1.2);
        set.get('f_conc').box(x0 - 0.02, yp + ph, z0 - 0.02, x1 + 0.02, yp + ph + 0.03, z0 + pt + 0.02, 1);
        set.get('f_conc').box(x0 - 0.02, yp + ph, z1 - pt - 0.02, x1 + 0.02, yp + ph + 0.03, z1 + 0.02, 1);
        set.get('f_conc').box(x0 - 0.02, yp + ph, z0 + pt, x0 + pt + 0.02, yp + ph + 0.03, z1 - pt, 1);
        set.get('f_conc').box(x1 - pt - 0.02, yp + ph, z0 + pt, x1 + 0.02, yp + ph + 0.03, z1 - pt, 1);
        // 지붕 출입 뚜껑·환기구
        const hx = x0 + (x1 - x0) * 0.3, hz = z0 + (z1 - z0) * 0.62;
        set.get('f_steelD').box(hx - 0.25, yp, hz - 0.25, hx + 0.25, yp + 0.12, hz + 0.25, 1);
        set.get('f_steelD').box(x0 + (x1 - x0) * 0.7 - 0.12, yp, z0 + (z1 - z0) * 0.35 - 0.12, x0 + (x1 - x0) * 0.7 + 0.12, yp + 0.3, z0 + (z1 - z0) * 0.35 + 0.12, 1);
        const top = yp + ph + 0.03;
        const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
        // 이 메서드는 begin() 뒤 build() 앞에 불리므로 흉벽·투광등·모래주머니는 this 의 모음에 넣어 flush 때 같이 나간다
        if (t >= 4) {
            const n = (a, b) => Math.max(2, Math.round((b - a) / 0.45));
            const run = (ax, az, bx, bz, rot) => { const k = n(0, Math.hypot(bx - ax, bz - az)); for (let i = 0; i < k; i++) { const f = (i + 0.5) / k; this.merlons.add(ax + (bx - ax) * f, top, az + (bz - az) * f, rot, 0.22, 0.2 * FH, 0.1); } };
            run(x0 + 0.6, z0 + 0.05, x1 - 0.6, z0 + 0.05, 0); run(x0 + 0.6, z1 - 0.05, x1 - 0.6, z1 - 0.05, 0);
            run(x0 + 0.05, z0 + 0.6, x0 + 0.05, z1 - 0.6, Math.PI / 2); run(x1 - 0.05, z0 + 0.6, x1 - 0.05, z1 - 0.6, Math.PI / 2);
            // 모서리 탑 4(지붕 위로 0.85층), 앞쪽 둘에 투광등
            const tw = this.set; this.set = set;
            for (const [tx, tz] of [[x0 + 0.42, z0 + 0.42], [x1 - 0.42, z0 + 0.42], [x0 + 0.42, z1 - 0.42], [x1 - 0.42, z1 - 0.42]]) {
                this.tower(tx, tz, yp, 0.85 * FH, 0.42, false);
                this.flood(tx + Math.sign(tx - cx) * 0.25, yp + 0.85 * FH + 0.3, tz + Math.sign(tz - cz) * 0.25, tx + Math.sign(tx - cx) * 6, tz + Math.sign(tz - cz) * 6, 1.4);
            }
            this.set = tw;
            // 깃대 + 깃발, 안테나
            set.get('f_steelD').box(cx - 0.025, yp, cz - 0.025, cx + 0.025, yp + 2.2 * FH, cz + 0.025, 1);
            set.get('f_flag').box(cx + 0.03, yp + 2.2 * FH - 0.55, cz - 0.005, cx + 0.85, yp + 2.2 * FH - 0.05, cz + 0.005, 1);
            set.get('f_steelD').box(x1 - 1.2, yp, z0 + 1.0, x1 - 1.17, yp + 1.6 * FH, z0 + 1.03, 1);
        } else {
            // 3단계: 북동 모서리 감시탑(강철 다리 네 개 + 오두막 + 서치라이트), 나머지 모서리는 모래주머니 진지
            const tx = x1 - 0.75, tz = z0 + 0.75, lh = 1.0 * FH, hw = 0.5;
            const g = set.get('f_steelD');
            for (const sx of [-1, 1]) for (const sz of [-1, 1]) g.box(tx + sx * hw - 0.03, yp, tz + sz * hw - 0.03, tx + sx * hw + 0.03, yp + lh + 0.75 * FH, tz + sz * hw + 0.03, 1);
            g.box(tx - hw - 0.04, yp + lh - 0.05, tz - hw - 0.04, tx + hw + 0.04, yp + lh, tz + hw + 0.04, 1);
            const W = set.get('f_steel');
            W.box(tx - hw, yp + lh, tz - hw, tx + hw, yp + lh + 0.32 * FH, tz - hw + 0.03, 0.7); W.box(tx - hw, yp + lh, tz + hw - 0.03, tx + hw, yp + lh + 0.32 * FH, tz + hw, 0.7);
            W.box(tx - hw, yp + lh, tz - hw + 0.03, tx - hw + 0.03, yp + lh + 0.32 * FH, tz + hw - 0.03, 0.7); W.box(tx + hw - 0.03, yp + lh, tz - hw + 0.03, tx + hw, yp + lh + 0.32 * FH, tz + hw - 0.03, 0.7);
            g.box(tx - hw - 0.12, yp + lh + 0.75 * FH, tz - hw - 0.12, tx + hw + 0.12, yp + lh + 0.75 * FH + 0.05, tz + hw + 0.12, 1);
            // 사다리
            for (let k = 0; k < 6; k++) g.box(tx - 0.12, yp + 0.2 + k * 0.22, tz + hw + 0.03, tx + 0.12, yp + 0.22 + k * 0.22, tz + hw + 0.05, 1);
            this.flood(tx + 0.3, yp + lh + 0.45 * FH, tz + 0.3, cx + 1, z1 + 5, 1.5);
            this.flood(tx - 0.3, yp + lh + 0.45 * FH, tz - 0.3, x0 - 4, z0 - 4, 1.3);
            for (const [bx, bz] of [[x0 + 0.6, z0 + 0.6], [x0 + 0.6, z1 - 0.6], [x1 - 0.6, z1 - 0.6]]) this.bagRing(bx, bz, yp, 0.36, 2, Math.round(bx * 9 + bz));
            // 앞쪽 난간 모서리 투광등 2
            for (const fx of [x0 + 0.15, x1 - 0.15]) this.flood(fx, top + 0.15, z1 - 0.1, fx + (fx < cx ? -2 : 2), z1 + 6, 1.1);
        }
        return set.meshes(k => this.mat(k), { shadows: true });
    }

    // ---------------------------------------------------------------- 매 화면
    update(dt, nightT) {
        const M = this.M;
        if (!M) return;
        const n = nightT || 0;
        M.flood.emissiveIntensity = 0.25 + 3.2 * n;
        M.cone.opacity = 0.16 * n;
        M.pool.opacity = 0.45 * n;
        for (const m of this.floodMeshes) m.visible = n > 0.04;
        this.warnT += dt;
        M.warn.emissiveIntensity = 0.4 + (Math.sin(this.warnT * 5) > 0 ? 2.2 : 0.2) * (0.3 + n);
    }
}
