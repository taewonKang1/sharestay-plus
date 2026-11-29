// 좀비 하우스 3D — 지상 마을(js/world.js)의 그림. 집·마당은 world3d.js 가 그리고, 여기서는 집 지도 밖만.
// 휴대폰 발열을 먼저 생각한 구성:
//  - 땅: 재료별(아스팔트·인도·잔디·흙·광장·다리) 줄 단위로 합친 메시 하나씩 + 물 하나 + 노면 표시 하나
//  - 건물·담·생울타리·소품: 48×48칸 덩어리마다 재료 하나(아틀라스 + 정점 색)로 합친 메시, 가까운 것(hi)·먼 것(lo, 상자만) 두 벌.
//    덩어리는 카메라에서 멀면(안개 밖) 끄고, 화면 밖은 three 의 절두체 컬링이 끔
//  - 반복 소품(차·나무·가로등·자판기·보급 상자)은 InstancedMesh 하나씩
//  - 마을 밖 원경(아파트 스카이라인·산·한빛제약 공장·고속도로)은 싼 상자 메시 둘
//  - 밤 창문 빛·간판·가로등은 발광 지도/재료만(진짜 빛 없음). 가장 가까운 가로등 하나만 기존 점광원 풀(main3d placeLamps)
// 지도 정의가 바뀌면(DD.World.gridVer) 통째로 다시 만들고 이전 기하·텍스처를 해제(메모리 평평).
import * as THREE from '../vendor/three/three.module.min.js';
import { FH, rng, boxGeo, cylGeo } from './geo3d.js';
import * as T from './tex3d.js';

const DD = window.DD;
const S = DD.State;
const CHUNK = 48;
const TW = 128, ACOLS = 8, AW = 1024, AH = 512;   // 아틀라스: 128px 타일 8×4
const TILE = { villaA: 0, villaB: 1, brickA: 2, brickB: 3, aptA: 4, aptB: 5, shop: 6, schoolA: 7, schoolB: 8, mart: 9, officeA: 10, officeB: 11,
    houseA: 12, houseB: 13, plain: 14, brickwall: 15, roof: 16, hedge: 17, white: 18, posters: 19, rock: 20, shutter: 21, factory: 22, tileF: 23, wood: 24, conc: 25 };
const CAR_COLS = [0xd8d8d8, 0x2a2e36, 0x8a1c1c, 0x2a4a8a, 0xe8e4d8, 0x6a6e74, 0x3a5a3a, 0xc8a040];
const WALK = { '_': 1, '=': 1, 'g': 1, 'd': 1, 'p': 1, 'b': 1, 'i': 1 };

function tileUV(t, inset) {
    const c = t % ACOLS, r = (t / ACOLS) | 0, e = inset == null ? 3 : inset;
    const u0 = (c * TW + e) / AW, u1 = ((c + 1) * TW - e) / AW;
    const vt = 1 - (r * TW + e) / AH, vb = 1 - ((r + 1) * TW - e) / AH;
    return [u0, vb, u1, vt];
}
function hex(c) { const k = new THREE.Color(c); return [k.r, k.g, k.b]; }

// 정점 색 + UV 를 직접 주는 기하 빌더(재료 하나 = 그리기 호출 하나)
class AB {
    constructor() { this.p = []; this.n = []; this.u = []; this.c = []; this.i = []; this.v = 0; }
    quad(a, b, c, d, uv, col) {
        const ax = b[0] - a[0], ay = b[1] - a[1], az = b[2] - a[2], bx = d[0] - a[0], by = d[1] - a[1], bz = d[2] - a[2];
        let nx = ay * bz - az * by, ny = az * bx - ax * bz, nz = ax * by - ay * bx;
        const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
        const U = [[uv[0], uv[1]], [uv[2], uv[1]], [uv[2], uv[3]], [uv[0], uv[3]]];
        const ps = [a, b, c, d];
        for (let k = 0; k < 4; k++) {
            this.p.push(ps[k][0], ps[k][1], ps[k][2]); this.n.push(nx, ny, nz); this.u.push(U[k][0], U[k][1]); this.c.push(col[0], col[1], col[2]);
        }
        const v = this.v; this.i.push(v, v + 1, v + 2, v, v + 2, v + 3); this.v += 4;
    }
    tri(a, b, c, uv, col) {
        const ax = b[0] - a[0], ay = b[1] - a[1], az = b[2] - a[2], bx = c[0] - a[0], by = c[1] - a[1], bz = c[2] - a[2];
        let nx = ay * bz - az * by, ny = az * bx - ax * bz, nz = ax * by - ay * bx;
        const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
        const um = (uv[0] + uv[2]) / 2, vm = (uv[1] + uv[3]) / 2;
        for (const q of [a, b, c]) { this.p.push(q[0], q[1], q[2]); this.n.push(nx, ny, nz); this.u.push(um, vm); this.c.push(col[0], col[1], col[2]); }
        const v = this.v; this.i.push(v, v + 1, v + 2); this.v += 3;
    }
    // 축 정렬 상자(바닥 면 없음). uvSide/uvTop: 면 UV, col
    box(x0, y0, z0, x1, y1, z1, uvSide, uvTop, col, noBottom) {
        this.quad([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], uvSide, col);
        this.quad([x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0], uvSide, col);
        this.quad([x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], uvSide, col);
        this.quad([x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], uvSide, col);
        this.quad([x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0], uvTop || uvSide, col);
        if (!noBottom) this.quad([x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], uvSide, col);
    }
    // 정점 색이 있는 기하(boxGeo 등)를 한 점 UV 로 붙인다
    geo(g, uv) {
        const P = g.attributes.position, N = g.attributes.normal, Cc = g.attributes.color, I = g.index;
        const um = (uv[0] + uv[2]) / 2, vm = (uv[1] + uv[3]) / 2, v0 = this.v;
        for (let k = 0; k < P.count; k++) {
            this.p.push(P.getX(k), P.getY(k), P.getZ(k));
            if (N) this.n.push(N.getX(k), N.getY(k), N.getZ(k)); else this.n.push(0, 1, 0);
            this.u.push(um, vm);
            if (Cc) this.c.push(Cc.getX(k), Cc.getY(k), Cc.getZ(k)); else this.c.push(1, 1, 1);
        }
        if (I) for (let k = 0; k < I.count; k++) this.i.push(v0 + I.getX(k));
        else for (let k = 0; k < P.count; k++) this.i.push(v0 + k);
        this.v += P.count;
        g.dispose();
    }
    get empty() { return this.v === 0; }
    geometry() {
        const g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
        g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3));
        g.setAttribute('uv', new THREE.Float32BufferAttribute(this.u, 2));
        g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3));
        g.setIndex(this.v > 65000 ? new THREE.Uint32BufferAttribute(this.i, 1) : new THREE.Uint16BufferAttribute(this.i, 1));
        g.computeBoundingSphere();
        this.p = this.n = this.u = this.c = this.i = null;
        return g;
    }
}

// ---------------------------------------------------------------- 캔버스 그림(아틀라스·발광·간판)
function drawAtlas(g, e) {
    const R = rng(4242);
    g.fillStyle = '#000'; e.fillStyle = '#000'; e.fillRect(0, 0, AW, AH);
    const at = (t) => [(t % ACOLS) * TW, ((t / ACOLS) | 0) * TW];
    const noise = (x, y, w, h, base, amt) => {
        g.fillStyle = base; g.fillRect(x, y, w, h);
        for (let i = 0; i < 160; i++) { const a = R() * amt; g.fillStyle = R() < 0.5 ? `rgba(0,0,0,${a})` : `rgba(255,255,255,${a})`; g.fillRect(x + R() * w, y + R() * h, 1 + R() * 3, 1 + R() * 3); }
    };
    const win = (t, x, y, w, h, lit, frame) => {
        const [ox, oy] = at(t);
        g.fillStyle = frame || '#e8e4dc'; g.fillRect(ox + x - 3, oy + y - 3, w + 6, h + 6);
        const gr = g.createLinearGradient(0, oy + y, 0, oy + y + h);
        gr.addColorStop(0, '#5a7088'); gr.addColorStop(1, '#2a3444');
        g.fillStyle = gr; g.fillRect(ox + x, oy + y, w, h);
        g.fillStyle = 'rgba(255,255,255,0.18)'; g.fillRect(ox + x + 2, oy + y + 2, w * 0.35, h - 4);
        g.fillStyle = frame || '#e8e4dc'; g.fillRect(ox + x + w / 2 - 1.5, oy + y, 3, h);
        if (lit) { e.fillStyle = lit === 2 ? '#ffe0a8' : '#ffc070'; e.fillRect(ox + x, oy + y, w, h); e.fillStyle = 'rgba(0,0,0,0.35)'; e.fillRect(ox + x + w / 2 - 1.5, oy + y, 3, h); }
    };
    // 빌라(타일 벽) A·B
    for (const [t, lit] of [[TILE.villaA, [1, 0]], [TILE.villaB, [0, 2]]]) {
        const [ox, oy] = at(t); noise(ox, oy, TW, TW, '#f2ece2', 0.06);
        g.strokeStyle = 'rgba(0,0,0,0.07)'; for (let y = 0; y < TW; y += 16) { g.beginPath(); g.moveTo(ox, oy + y); g.lineTo(ox + TW, oy + y); g.stroke(); }
        win(t, 14, 30, 42, 52, lit[0]); win(t, 72, 30, 42, 52, lit[1]);
        g.fillStyle = '#6a6e74'; g.fillRect(ox + 10, oy + 84, 50, 4); g.fillRect(ox + 68, oy + 84, 50, 4);
        g.fillStyle = '#d8d4cc'; g.fillRect(ox, oy + 122, TW, 6);
    }
    // 벽돌 A·B
    for (const [t, lit] of [[TILE.brickA, 1], [TILE.brickB, 0]]) {
        const [ox, oy] = at(t); g.fillStyle = '#b8684c'; g.fillRect(ox, oy, TW, TW);
        for (let y = 0; y < TW; y += 8) for (let x = (y / 8) % 2 ? -8 : 0; x < TW; x += 16) { g.fillStyle = `rgb(${170 + R() * 40 | 0},${90 + R() * 25 | 0},${66 + R() * 20 | 0})`; g.fillRect(ox + x + 1, oy + y + 1, 14, 6); }
        win(t, 34, 28, 60, 58, lit, '#efe8dc');
    }
    // 아파트 A·B
    for (const [t, lit] of [[TILE.aptA, [2, 0]], [TILE.aptB, [0, 1]]]) {
        const [ox, oy] = at(t); noise(ox, oy, TW, TW, '#f4f2ee', 0.05);
        win(t, 10, 24, 50, 60, lit[0], '#d0d0cc'); win(t, 70, 34, 46, 40, lit[1], '#d0d0cc');
        g.fillStyle = '#9aa0a8'; g.fillRect(ox + 6, oy + 84, 58, 10); g.fillStyle = '#c8ccd0'; for (let x = 8; x < 62; x += 6) g.fillRect(ox + x, oy + 74, 2, 12);
    }
    // 가게 앞면(유리 + 셔터 박스)
    {
        const t = TILE.shop, [ox, oy] = at(t); g.fillStyle = '#3a3e44'; g.fillRect(ox, oy, TW, TW);
        g.fillStyle = '#8a8e94'; g.fillRect(ox, oy, TW, 22);
        g.fillStyle = '#5a6068'; for (let y = 4; y < 20; y += 4) g.fillRect(ox, oy + y, TW, 1);
        const gr = g.createLinearGradient(0, oy + 26, 0, oy + TW); gr.addColorStop(0, '#6a8aa0'); gr.addColorStop(1, '#2a3440');
        g.fillStyle = gr; g.fillRect(ox + 6, oy + 26, TW - 12, TW - 30);
        g.fillStyle = 'rgba(255,255,255,0.2)'; g.fillRect(ox + 12, oy + 30, 24, TW - 40);
        g.fillStyle = '#2a2e34'; g.fillRect(ox + TW / 2 - 2, oy + 26, 4, TW - 30);
        e.fillStyle = '#ffe8c0'; e.fillRect(ox + 6, oy + 26, TW - 12, TW - 30);
    }
    // 학교 A·B (넓은 창 띠)
    for (const [t, lit] of [[TILE.schoolA, 1], [TILE.schoolB, 0]]) {
        const [ox, oy] = at(t); noise(ox, oy, TW, TW, '#f0e8d8', 0.05);
        g.fillStyle = '#c8b898'; g.fillRect(ox, oy + 100, TW, 28);
        win(t, 6, 28, 116, 54, lit, '#7a8a6a');
    }
    // 마트 앞(유리문)
    {
        const t = TILE.mart, [ox, oy] = at(t); g.fillStyle = '#e8e8e4'; g.fillRect(ox, oy, TW, TW);
        g.fillStyle = '#ff8a2a'; g.fillRect(ox, oy, TW, 16);
        const gr = g.createLinearGradient(0, oy + 20, 0, oy + TW); gr.addColorStop(0, '#7a9ab0'); gr.addColorStop(1, '#3a4a58');
        g.fillStyle = gr; g.fillRect(ox + 4, oy + 20, TW - 8, TW - 22);
        g.fillStyle = '#c8ccd0'; g.fillRect(ox + TW / 2 - 3, oy + 20, 6, TW - 22); g.fillRect(ox + 4, oy + 70, TW - 8, 3);
        e.fillStyle = '#fff4d8'; e.fillRect(ox + 4, oy + 20, TW - 8, TW - 22);
    }
    // 사무실 A·B(파란 유리 격자)
    for (const [t, lit] of [[TILE.officeA, 1], [TILE.officeB, 0]]) {
        const [ox, oy] = at(t); g.fillStyle = '#4a6a8a'; g.fillRect(ox, oy, TW, TW);
        for (let y = 0; y < TW; y += 32) for (let x = 0; x < TW; x += 32) {
            g.fillStyle = `rgb(${60 + R() * 30 | 0},${90 + R() * 30 | 0},${120 + R() * 30 | 0})`; g.fillRect(ox + x + 2, oy + y + 2, 28, 28);
            if (lit && R() < 0.45) { e.fillStyle = '#d8e8ff'; e.fillRect(ox + x + 2, oy + y + 2, 28, 28); }
        }
        g.fillStyle = '#c8ccd4'; g.fillRect(ox, oy + 120, TW, 8);
    }
    // 주택 A·B(회벽 + 작은 창 + 덧문)
    for (const [t, lit] of [[TILE.houseA, 2], [TILE.houseB, 0]]) {
        const [ox, oy] = at(t); noise(ox, oy, TW, TW, '#efe6d6', 0.07);
        win(t, 40, 34, 48, 50, lit, '#f8f4ec');
        g.fillStyle = '#7a5a3a'; g.fillRect(ox + 26, oy + 32, 12, 54); g.fillRect(ox + 90, oy + 32, 12, 54);
    }
    { const [ox, oy] = at(TILE.plain); noise(ox, oy, TW, TW, '#d8d4cc', 0.09); }
    {
        const [ox, oy] = at(TILE.brickwall); g.fillStyle = '#9a6a54'; g.fillRect(ox, oy, TW, TW);
        for (let y = 0; y < TW; y += 10) for (let x = (y / 10) % 2 ? -10 : 0; x < TW; x += 20) { g.fillStyle = `rgb(${150 + R() * 40 | 0},${96 + R() * 25 | 0},${76 + R() * 20 | 0})`; g.fillRect(ox + x + 1, oy + y + 1, 18, 8); }
        g.fillStyle = '#c8c0b4'; g.fillRect(ox, oy, TW, 10);
    }
    { const [ox, oy] = at(TILE.roof); noise(ox, oy, TW, TW, '#a8a49c', 0.12); g.fillStyle = 'rgba(40,60,40,0.15)'; g.fillRect(ox + 20, oy + 70, 50, 30); }
    {
        const [ox, oy] = at(TILE.hedge); g.fillStyle = '#2f5a24'; g.fillRect(ox, oy, TW, TW);
        for (let i = 0; i < 500; i++) { g.fillStyle = `rgb(${30 + R() * 50 | 0},${70 + R() * 60 | 0},${20 + R() * 30 | 0})`; g.beginPath(); g.arc(ox + R() * TW, oy + R() * TW, 2 + R() * 4, 0, 6.3); g.fill(); }
    }
    { const [ox, oy] = at(TILE.white); g.fillStyle = '#ffffff'; g.fillRect(ox, oy, TW, TW); }
    // 포스터 4장(2×2): 불면 음료, 고양이 찾음, 반상회, 한빛제약 채용
    {
        const [ox, oy] = at(TILE.posters), P = [
            ['#1a1a3a', '#7cff6a', 'NIGHT ON', '잠들지 마!'], ['#f4f0e4', '#c03030', '고양이 찾아요', '흰 고양이 「솜이」'],
            ['#fff6d8', '#2a4a8a', '반상회', '시음회 무료!'], ['#e8f0f8', '#1a5aa0', '한빛제약', '야간 연구원 모집']];
        for (let k = 0; k < 4; k++) {
            const x = ox + (k % 2) * 64, y = oy + ((k / 2) | 0) * 64, p = P[k];
            g.fillStyle = p[0]; g.fillRect(x + 4, y + 2, 56, 60);
            g.fillStyle = p[1]; g.font = 'bold 11px sans-serif'; g.textAlign = 'center'; g.fillText(p[2], x + 32, y + 18);
            g.font = '8px sans-serif'; g.fillText(p[3], x + 32, y + 54);
            if (k === 0) { g.fillStyle = '#7cff6a'; g.fillRect(x + 24, y + 24, 16, 22); g.fillStyle = '#1a1a3a'; g.fillRect(x + 26, y + 30, 12, 3); e.fillStyle = '#3a8a2a'; e.fillRect(x + 24, y + 24, 16, 22); }
            if (k === 1) { g.fillStyle = '#ffffff'; g.beginPath(); g.arc(x + 32, y + 36, 9, 0, 6.3); g.fill(); g.strokeStyle = '#333'; g.stroke(); }
        }
    }
    {   // 바닥: 타일·나무·콘크리트
        let [ox, oy] = at(TILE.tileF); g.fillStyle = '#e8e6e0'; g.fillRect(ox, oy, TW, TW); g.fillStyle = '#c8c4bc';
        for (let k = 0; k <= TW; k += 32) { g.fillRect(ox + k - 1, oy, 2, TW); g.fillRect(ox, oy + k - 1, TW, 2); }
        [ox, oy] = at(TILE.wood); g.fillStyle = '#b08458'; g.fillRect(ox, oy, TW, TW);
        for (let k = 0; k < TW; k += 16) { g.fillStyle = `rgb(${150 + R() * 40 | 0},${105 + R() * 25 | 0},${66 + R() * 20 | 0})`; g.fillRect(ox, oy + k + 1, TW, 14); g.fillStyle = '#7a5a3a'; g.fillRect(ox + (R() * TW | 0), oy + k, 2, 16); }
        [ox, oy] = at(TILE.conc); noise(ox, oy, TW, TW, '#a8a8a4', 0.08); g.fillStyle = '#e8c020'; g.fillRect(ox, oy + TW - 8, TW, 4);
    }
    { const [ox, oy] = at(TILE.rock); noise(ox, oy, TW, TW, '#8a8274', 0.2); }
    {
        const [ox, oy] = at(TILE.shutter); g.fillStyle = '#9aa0a8'; g.fillRect(ox, oy, TW, TW);
        g.fillStyle = '#7a8088'; for (let y = 0; y < TW; y += 6) g.fillRect(ox, oy + y, TW, 2);
    }
    {
        const [ox, oy] = at(TILE.factory); g.fillStyle = '#8a96a0'; g.fillRect(ox, oy, TW, TW);
        for (let x = 0; x < TW; x += 8) { g.fillStyle = (x / 8) % 2 ? '#7a8690' : '#98a4ae'; g.fillRect(ox + x, oy, 8, TW); }
        win(TILE.factory, 20, 20, 88, 22, 1, '#5a646c');
    }
}
// 간판(한 줄 = 64px). 반환: 텍스트별 [u0,v0,u1,v1]
function drawSigns(list) {
    const H = 64, N = Math.max(1, list.length), CH = Math.min(2048, Math.pow(2, Math.ceil(Math.log2(N * H))));
    const c = document.createElement('canvas'); c.width = 1024; c.height = Math.max(64, CH);
    const g = c.getContext('2d');
    const e = document.createElement('canvas'); e.width = c.width; e.height = c.height;
    const ge = e.getContext('2d'); ge.fillStyle = '#000'; ge.fillRect(0, 0, e.width, e.height);
    const PAL = [['#ff8a2a', '#ffffff'], ['#1a5aa0', '#ffffff'], ['#2a8a4a', '#ffffff'], ['#f4f0e4', '#c02a2a'], ['#ffd23f', '#3a2a00'], ['#3a2a5a', '#ffd8f0'], ['#c02a2a', '#ffffff']];
    const out = [];
    list.forEach((s, i) => {
        const y = i * H, w = Math.min(1024, Math.max(128, Math.round(H * s.aspect)));
        const p = s.pal != null ? PAL[s.pal % PAL.length] : PAL[i % PAL.length];
        g.fillStyle = p[0]; g.fillRect(0, y, w, H);
        g.fillStyle = 'rgba(0,0,0,0.25)'; g.fillRect(0, y + H - 5, w, 5);
        g.fillStyle = p[1]; g.textAlign = 'center'; g.textBaseline = 'middle';
        let fs = 42; g.font = `900 ${fs}px sans-serif`;
        while (fs > 14 && g.measureText(s.text).width > w - 16) { fs -= 2; g.font = `900 ${fs}px sans-serif`; }
        g.fillText(s.text, w / 2, y + H / 2 + 1);
        ge.fillStyle = p[0]; ge.globalAlpha = 0.35; ge.fillRect(0, y, w, H); ge.globalAlpha = 1;
        ge.fillStyle = p[1]; ge.textAlign = 'center'; ge.textBaseline = 'middle'; ge.font = g.font; ge.fillText(s.text, w / 2, y + H / 2 + 1);
        out.push([1 / 1024, 1 - (y + H - 1) / c.height, (w - 1) / 1024, 1 - (y + 1) / c.height]);
    });
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
    const te = new THREE.CanvasTexture(e); te.colorSpace = THREE.SRGBColorSpace;
    return { uvs: out, map: t, emap: te };
}

export class Town {
    constructor(C) {
        this.C = C;
        this.root = new THREE.Group(); this.root.name = 'town';
        C.scene.add(this.root);
        this.gridVer = -1; this.dynKey = ''; this.lootKey = '';
        this.chunks = []; this.lamps = []; this.owned = []; this.dyn = null;
        this.t = 0;
    }
    ready() { return !!(DD.World && DD.World.ready); }

    dispose() {
        this.root.traverse(o => { if (o.geometry) o.geometry.dispose(); if (o.isInstancedMesh) o.dispose(); });
        for (const c of this.root.children.slice()) this.root.remove(c);
        for (const m of this.owned) { if (m.map) m.map.dispose(); if (m.emissiveMap && m.emissiveMap !== m.map) m.emissiveMap.dispose(); m.dispose(); }
        this.owned = []; this.chunks = []; this.lamps = []; this.dyn = null; this.loot = null; this.signMesh = null; this.signMat = null; this.smokes = [];
    }

    build() {
        const Wd = DD.World;
        this.dispose();
        this.gridVer = Wd.gridVer;
        const B = Wd.bounds(); this.B = B;
        const R = rng(777);
        // 재료
        const ac = document.createElement('canvas'); ac.width = AW; ac.height = AH;
        const ec = document.createElement('canvas'); ec.width = AW; ec.height = AH;
        drawAtlas(ac.getContext('2d'), ec.getContext('2d'));
        const amap = new THREE.CanvasTexture(ac); amap.colorSpace = THREE.SRGBColorSpace; amap.anisotropy = 4;
        const emap = new THREE.CanvasTexture(ec); emap.colorSpace = THREE.SRGBColorSpace;
        this.mat = new THREE.MeshStandardMaterial({ map: amap, emissiveMap: emap, emissive: 0xffffff, emissiveIntensity: 0, vertexColors: true, roughness: 0.88 });
        this.owned.push(this.mat);
        this.vcol = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9 });
        this.owned.push(this.vcol);
        this.groundMats = {
            asph: T.photo('asphalt', { color: 0x8a8a8a, rough: 0.95 }),
            side: T.photo('concrete', { color: 0xc8c2b6, rough: 0.95 }),
            grass: T.photo('grass', { color: 0x9fb37a, rough: 1, ns: 0.8 }),
            dirt: T.photo('dirt', { color: 0xa08a70, rough: 1 }),
            plaza: T.photo('concrete', { color: 0x9c988e, rough: 0.95 }),
            bridge: T.photo('concrete', { color: 0xb0aaa0, rough: 0.9 }),
            floor: T.photo('concrete', { color: 0xa88e70, rough: 0.8 })
        };
        this.cell = (x, y) => Wd.cell(x, y);
        this.hill = this.hillHeights();
        this.buildGround();
        this.buildMarks();
        this.buildWater();
        this.buildChunks(R);
        this.buildHill();
        this.buildInstanced(R);
        this.buildFar(R);
        this.buildBeacon();
        this.buildUnder();
        this.dynKey = ''; this.lootKey = '';
        this.syncDyn(true);
    }
    // 지하 통로 끝 사다리(지하에서만 보임; 마을 root 밖)
    buildUnder() {
        if (this.under) { this.under.geometry.dispose(); this.C.scene.remove(this.under); this.under = null; }
        const L = DD.World.links ? DD.World.links() : [];
        if (!L.length) return;
        const parts = [];
        for (const l of L) {
            const [x, z] = l.under, cx = x + 0.5, cz = z + 0.5, y0 = -FH;
            for (const sx of [-0.25, 0.25]) parts.push(boxGeo(0.06, FH, 0.06, cx + sx, y0 + FH / 2, cz, 0xc8a030));
            for (let k = 1; k < 6; k++) parts.push(boxGeo(0.5, 0.04, 0.04, cx, y0 + k * FH / 6, cz, 0xc8a030));
            parts.push(boxGeo(0.9, 0.04, 0.9, cx, -0.03, cz, 0x5a5a5e));
            parts.push(boxGeo(0.5, 0.02, 0.5, cx, -0.06, cz, 0xfff0b0));
        }
        this.underMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6, emissive: 0x3a2a00, emissiveIntensity: 0.8 });
        this.owned.push(this.underMat);
        this.under = new THREE.Mesh(mergeVcol(parts), this.underMat); this.under.name = 'town-under-ladders'; this.under.visible = false;
        this.under.matrixAutoUpdate = false; this.under.updateMatrix();
        this.C.scene.add(this.under);
    }

    // ---------------------------------------------------------------- 칸 도우미
    ground(x, y) {
        const c = this.cell(x, y);
        switch (c) {
            case '_': return 'asph';
            case '=': return 'side';
            case 'd': case 'R': return 'dirt';
            case 'p': case 'B': return 'plaza';
            case 'b': return 'bridge';
            case 'i': return 'floor';
            case 'w': return null;
            case 'o': case 'v': case 'c': case 'x': case 'G': {
                for (const [dx, dy] of [[0, 1], [0, -1], [1, 0], [-1, 0]]) { const n = this.cell(x + dx, y + dy); if (WALK[n] && n !== 'g') return this.ground(x + dx, y + dy); }
                return 'grass';
            }
            default: return 'grass';
        }
    }
    nearB(x, y) { for (let dy = -3; dy <= 4; dy++) for (let dx = -3; dx <= 4; dx++) { const c = this.cell(x + dx, y + dy); if (c === 'B' || c === 'r') return true; } return false; }
    walk(x, y) { return !!WALK[this.cell(x, y)]; }
    // 뒷산 높이(바위 칸만): 걸을 수 있는 곳에서 멀수록 높다
    hillHeights() {
        const B = this.B, N = B.w * B.h, H = new Float32Array(N), D = new Int16Array(N).fill(-1), q = [];
        const k = (x, y) => (y - B.y0) * B.w + (x - B.x0);
        for (let y = B.y0; y < B.y0 + B.h; y++) for (let x = B.x0; x < B.x0 + B.w; x++) {
            if (this.cell(x, y) !== 'R') continue;
            let edge = false;
            for (const [dx, dy] of [[0, 1], [0, -1], [1, 0], [-1, 0]]) { const n = this.cell(x + dx, y + dy); if (n !== 'R') edge = true; }
            if (edge) { D[k(x, y)] = 1; q.push(x, y); }
        }
        for (let qi = 0; qi < q.length; qi += 2) {
            const x = q[qi], y = q[qi + 1], d = D[k(x, y)];
            for (const [dx, dy] of [[0, 1], [0, -1], [1, 0], [-1, 0]]) {
                const nx = x + dx, ny = y + dy;
                if (nx < B.x0 || ny < B.y0 || nx >= B.x0 + B.w || ny >= B.y0 + B.h) continue;
                if (this.cell(nx, ny) !== 'R' || D[k(nx, ny)] >= 0) continue;
                D[k(nx, ny)] = d + 1; q.push(nx, ny);
            }
        }
        for (let i = 0; i < N; i++) if (D[i] > 0) { const x = i % B.w, y = (i / B.w) | 0; H[i] = Math.min(9, 0.9 + D[i] * 0.75) + Math.sin(x * 0.37) * Math.cos(y * 0.29) * 0.8; }
        this.hk = k;
        return H;
    }
    hillAt(x, y) {
        const B = this.B; const cx = Math.floor(x), cy = Math.floor(y);
        if (cx < B.x0 || cy < B.y0 || cx >= B.x0 + B.w || cy >= B.y0 + B.h) return 0;
        return this.hill[this.hk(cx, cy)];
    }

    // ---------------------------------------------------------------- 땅(줄 단위로 합침)
    buildGround() {
        const B = this.B, sets = {};
        const get = (k) => sets[k] || (sets[k] = new AB());
        const one = [1, 1, 1];
        for (let y = B.y0; y < B.y0 + B.h; y++) {
            let run = null, rx = 0;
            const flush = (xe) => {
                if (!run) return;
                const g = get(run), x0 = rx, x1 = xe;
                // 세계 좌표 UV(텍스처 반복): 3칸 = 한 장
                const ts = run === 'grass' ? 4 : 3;
                g.quad([x0, -0.006, y + 1], [x1, -0.006, y + 1], [x1, -0.006, y], [x0, -0.006, y], [x0 / ts, -(y + 1) / ts, x1 / ts, -y / ts], one);
            };
            for (let x = B.x0; x <= B.x0 + B.w; x++) {
                let k = null;
                if (x < B.x0 + B.w) k = (x >= 0 && y >= 0 && x < 32 && y < 32) ? 'home' : this.ground(x, y);
                if (k !== run) { flush(x); run = k === 'home' ? null : k; rx = x; }
            }
        }
        // 마을 밖 땅(멀리): 큰 잔디 판 네 장(마을 테두리 바깥)
        const g = get('grass'), E = 260, x0 = B.x0, y0 = B.y0, x1 = B.x0 + B.w, y1 = B.y0 + B.h;
        const q = (a, b, c, d) => g.quad([a, -0.02, d], [c, -0.02, d], [c, -0.02, b], [a, -0.02, b], [a / 4, -d / 4, c / 4, -b / 4], one);
        q(x0 - E, y0 - E, x1 + E, y0); q(x0 - E, y1, x1 + E, y1 + E); q(x0 - E, y0, x0, y1); q(x1, y0, x1 + E, y1);
        for (const k in sets) {
            const m = new THREE.Mesh(sets[k].geometry(), this.groundMats[k]);
            m.name = 'town-ground-' + k; m.matrixAutoUpdate = false; m.updateMatrix(); m.receiveShadow = true;
            this.root.add(m);
        }
    }
    // 노면 표시: 넓은 찻길 가운데 노란 점선, 입구 골목 앞 횡단보도
    buildMarks() {
        const B = this.B, g = new AB(), yel = hex(0xe8c040), wht = hex(0xf0f0f0), u = [0, 0, 1, 1];
        const vrun = (x, y) => { let a = y, b = y; while (this.cell(x, a - 1) === '_') a--; while (this.cell(x, b + 1) === '_') b++; return [a, b]; };
        const hrun = (x, y) => { let a = x, b = x; while (this.cell(a - 1, y) === '_') a--; while (this.cell(b + 1, y) === '_') b++; return [a, b]; };
        const Y = 0.012;
        for (let y = B.y0; y < B.y0 + B.h; y++) for (let x = B.x0; x < B.x0 + B.w; x++) {
            if (this.cell(x, y) !== '_') continue;
            const [va, vb] = vrun(x, y), [ha, hb] = hrun(x, y);
            const vl = vb - va + 1, hl = hb - ha + 1;
            if (y === va && vl >= 4 && vl <= 8 && hl > vl && (x & 3) < 2) {
                const zc = (va + vb + 1) / 2;
                g.quad([x, Y, zc + 0.05], [x + 1, Y, zc + 0.05], [x + 1, Y, zc - 0.05], [x, Y, zc - 0.05], u, yel);
            }
            if (x === ha && hl >= 4 && hl <= 8 && vl > hl && (y & 3) < 2) {
                const xc = (ha + hb + 1) / 2;
                g.quad([xc - 0.05, Y, y + 1], [xc + 0.05, Y, y + 1], [xc + 0.05, Y, y], [xc - 0.05, Y, y], u, yel);
            }
            // 횡단보도: 보도(=) 골목 입구 맞은편 찻길
            let zebra = false;
            for (const [dx, dy] of [[0, 1], [0, -1], [1, 0], [-1, 0]]) if (this.cell(x + dx, y + dy) === '=' && this.cell(x - dx, y - dy) === '_' && this.cell(x + 2 * dx, y + 2 * dy) === '=') zebra = true;
            if (zebra) for (let s = 0; s < 3; s++) {
                const o = 0.12 + s * 0.3;
                g.quad([x + o, Y, y + 0.9], [x + o + 0.16, Y, y + 0.9], [x + o + 0.16, Y, y + 0.1], [x + o, Y, y + 0.1], u, wht);
            }
        }
        for (const [gx, gz] of (DD.World.grates ? DD.World.grates() : [])) {
            const dk = hex(0x2a2a2c);
            g.quad([gx + 0.2, Y, gz + 0.8], [gx + 0.8, Y, gz + 0.8], [gx + 0.8, Y, gz + 0.2], [gx + 0.2, Y, gz + 0.2], u, dk);
            for (let k = 0; k < 4; k++) { const o = 0.28 + k * 0.14; g.quad([gx + o, Y + 0.002, gz + 0.74], [gx + o + 0.05, Y + 0.002, gz + 0.74], [gx + o + 0.05, Y + 0.002, gz + 0.26], [gx + o, Y + 0.002, gz + 0.26], u, hex(0x6a6a6e)); }
        }
        if (g.empty) return;
        const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
        this.owned.push(mat);
        const m = new THREE.Mesh(g.geometry(), mat); m.matrixAutoUpdate = false; m.updateMatrix(); m.renderOrder = 1; m.receiveShadow = true;
        this.root.add(m);
    }
    buildWater() {
        const B = this.B, g = new AB(), one = [1, 1, 1], u = [0, 0, 1, 1], bank = new AB(), bc = hex(0x7a6a52);
        for (let y = B.y0; y < B.y0 + B.h; y++) {
            let rx = null;
            for (let x = B.x0; x <= B.x0 + B.w; x++) {
                const w = x < B.x0 + B.w && this.cell(x, y) === 'w';
                if (w && rx == null) rx = x;
                if (!w && rx != null) { g.quad([rx, -0.16, y + 1], [x, -0.16, y + 1], [x, -0.16, y], [rx, -0.16, y], u, one); rx = null; }
                if (x < B.x0 + B.w && this.cell(x, y) === 'w') {
                    if (this.cell(x, y - 1) !== 'w') bank.quad([x + 1, -0.16, y], [x, -0.16, y], [x, 0, y], [x + 1, 0, y], u, bc);
                    if (this.cell(x, y + 1) !== 'w') bank.quad([x, -0.16, y + 1], [x + 1, -0.16, y + 1], [x + 1, 0, y + 1], [x, 0, y + 1], u, bc);
                }
            }
        }
        if (g.empty) return;
        this.waterMat = new THREE.MeshStandardMaterial({ color: 0x3e6e8a, roughness: 0.12, metalness: 0.25 });
        this.owned.push(this.waterMat);
        const m = new THREE.Mesh(g.geometry(), this.waterMat); m.matrixAutoUpdate = false; m.updateMatrix();
        this.root.add(m);
        if (!bank.empty) { const b = new THREE.Mesh(bank.geometry(), this.vcol); b.matrixAutoUpdate = false; b.updateMatrix(); this.root.add(b); }
    }

    // ---------------------------------------------------------------- 덩어리(건물·담·소품)
    chunkOf(x, y) {
        const B = this.B, cx = Math.floor((x - B.x0) / CHUNK), cy = Math.floor((y - B.y0) / CHUNK), nx = Math.ceil(B.w / CHUNK);
        return cy * nx + cx;
    }
    buildChunks(R) {
        const B = this.B;
        this.nx = Math.ceil(B.w / CHUNK); this.ny = Math.ceil(B.h / CHUNK);
        this.chunks = []; this.chunkSigns = [];
        this.ceilMat = new THREE.MeshBasicMaterial({ vertexColors: true });
        this.owned.push(this.ceilMat);
        for (let i = 0; i < this.nx * this.ny; i++) {
            const cx = B.x0 + (i % this.nx) * CHUNK, cy = B.y0 + ((i / this.nx) | 0) * CHUNK;
            const ch = { i, x0: cx, y0: cy, x1: cx + CHUNK, y1: cy + CHUNK, hi: null, lo: null, ceil: null };
            this.chunks.push(ch);
            this.makeChunk(ch);
        }
        this.makeSigns();
        this.ruinVer = DD.World.ruinVer || 0;
    }
    // 덩어리 하나(처음·건물이 무너졌을 때 그 덩어리만 다시)
    makeChunk(ch) {
        const Wd = DD.World, F = Wd.features(), B = this.B, R = rng(777 + ch.i * 131);
        for (const k of ['hi', 'lo', 'ceil']) if (ch[k]) { ch[k].geometry.dispose(); this.root.remove(ch[k]); ch[k] = null; }
        const hi = new AB(), lo = new AB(), cg = new AB(), signs = [];
        const mine = (x, y) => this.chunkOf(x, y) === ch.i;
        // 건물(무너진 것은 잔해)
        for (const b of F.buildings) {
            if (!mine((b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2)) continue;
            if (b.hidden) continue;   // 다른 그림(3부 공장)이 그림
            if (b.ruined) this.rubble(hi, lo, b, R); else this.building(hi, lo, b, signs, R);
        }
        // 담(마을 안 빈 땅 '~' 가 길에 닿는 칸)·생울타리(h)·풀밭 경계(a)
        const wallUV = tileUV(TILE.brickwall), plainUV = tileUV(TILE.plain), hedgeUV = tileUV(TILE.hedge), whiteUV = tileUV(TILE.white), postUV = tileUV(TILE.posters);
        const wallC = hex(0xffffff), hedgeC = hex(0xffffff), railC = hex(0x9aa0a8);
        for (let y = Math.max(B.y0, ch.y0); y < Math.min(B.y0 + B.h, ch.y1); y++) for (let x = Math.max(B.x0, ch.x0); x < Math.min(B.x0 + B.w, ch.x1); x++) {
            const c = this.cell(x, y);
            if (c !== '~' && c !== 'h' && c !== 'a') continue;
            if (x >= 0 && y >= 0 && x < 32 && y < 32) continue;
            let touch = false, water = false;
            for (const [dx, dy] of [[0, 1], [0, -1], [1, 0], [-1, 0]]) { const n = this.cell(x + dx, y + dy); if (WALK[n] || n === 'x' || n === 'G') touch = true; if (n === 'w' || n === 'b') water = true; }
            if (!touch) continue;
            const g = hi, gl = lo;
            if (c === 'h' && water) {
                // 다리 난간
                g.box(x + 0.4, 0, y, x + 0.6, 0.38 * FH, y + 1, whiteUV, whiteUV, railC);
                continue;
            }
            if (c === 'h' || c === 'a') {
                const h = (c === 'a' ? 0.36 : 0.5) * FH;
                g.box(x + 0.08, 0, y + 0.08, x + 0.92, h, y + 0.92, hedgeUV, hedgeUV, hedgeC, true);
                continue;
            }
            const h = (0.62 + ((x * 7 + y * 3) % 5 === 0 ? 0.25 : 0)) * FH;
            const uv = ((x >> 3) + (y >> 3)) % 3 === 0 ? plainUV : wallUV;
            g.box(x, 0, y, x + 1, h, y + 1, uv, plainUV, wallC, true);
            gl.box(x, 0, y, x + 1, h, y + 1, plainUV, plainUV, hex(0xc8b8a8), true);
            // 포스터(담에 가끔)
            if (R() < 0.05) {
                for (const [dx, dy] of [[0, 1], [0, -1], [1, 0], [-1, 0]]) {
                    if (!WALK[this.cell(x + dx, y + dy)]) continue;
                    const k = (R() * 4) | 0, pu = [postUV[0] + (k % 2) * (postUV[2] - postUV[0]) / 2, postUV[1] + (1 - ((k / 2) | 0)) * (postUV[3] - postUV[1]) / 2];
                    const uvq = [pu[0], pu[1], pu[0] + (postUV[2] - postUV[0]) / 2, pu[1] + (postUV[3] - postUV[1]) / 2];
                    const y0 = 0.16 * FH, y1 = 0.5 * FH, o = 0.012;
                    if (dy === 1) g.quad([x + 0.25, y0, y + 1 + o], [x + 0.75, y0, y + 1 + o], [x + 0.75, y1, y + 1 + o], [x + 0.25, y1, y + 1 + o], uvq, wallC);
                    else if (dy === -1) g.quad([x + 0.75, y0, y - o], [x + 0.25, y0, y - o], [x + 0.25, y1, y - o], [x + 0.75, y1, y - o], uvq, wallC);
                    else if (dx === 1) g.quad([x + 1 + o, y0, y + 0.75], [x + 1 + o, y0, y + 0.25], [x + 1 + o, y1, y + 0.25], [x + 1 + o, y1, y + 0.75], uvq, wallC);
                    else g.quad([x - o, y0, y + 0.25], [x - o, y0, y + 0.75], [x - o, y1, y + 0.75], [x - o, y1, y + 0.25], uvq, wallC);
                    break;
                }
            }
        }
        // 소품

        for (const p of F.props) if (mine(p.x + p.w / 2, p.y + p.h / 2)) this.prop(hi, p, whiteUV, signs);
        // 들어갈 수 있는 1층
        const linkTop = {};
        for (const l of (Wd.links ? Wd.links() : [])) linkTop[l.room] = l;
        for (const rm of (F.rooms || [])) if (!rm.ruined && mine(rm.cx + 0.5, rm.cy + 0.5)) this.room(hi, rm, linkTop[rm.id], cg);
        // 무너진 방의 맨홀은 잔해 위에 남김
        for (const rm of (F.rooms || [])) if (rm.ruined && linkTop[rm.id] && mine(rm.cx + 0.5, rm.cy + 0.5)) this.hatch(hi, linkTop[rm.id], whiteUV);
        this.chunkSigns[ch.i] = signs;
        if (!hi.empty) { ch.hi = new THREE.Mesh(hi.geometry(), this.mat); ch.hi.matrixAutoUpdate = false; ch.hi.updateMatrix(); ch.hi.name = 'town-chunk'; this.root.add(ch.hi); }
        if (!lo.empty) { ch.lo = new THREE.Mesh(lo.geometry(), this.mat); ch.lo.matrixAutoUpdate = false; ch.lo.updateMatrix(); ch.lo.visible = false; ch.lo.name = 'town-chunk-lo'; this.root.add(ch.lo); }
        if (!cg.empty) { ch.ceil = new THREE.Mesh(cg.geometry(), this.ceilMat); ch.ceil.matrixAutoUpdate = false; ch.ceil.updateMatrix(); ch.ceil.name = 'town-ceil'; this.root.add(ch.ceil); }
    }
    makeSigns() {
        if (this.signMesh) { this.signMesh.geometry.dispose(); this.root.remove(this.signMesh); this.signMesh = null; }
        if (this.signMat) { this.signMat.map.dispose(); this.signMat.emissiveMap.dispose(); this.signMat.dispose(); this.owned = this.owned.filter(m => m !== this.signMat); this.signMat = null; }
        const signs = [].concat(...this.chunkSigns.filter(Boolean));
        if (!signs.length) return;
        const SG = drawSigns(signs);
        this.signMat = new THREE.MeshStandardMaterial({ map: SG.map, emissiveMap: SG.emap, emissive: 0xffffff, emissiveIntensity: 0.05, roughness: 0.6 });
        this.owned.push(this.signMat);
        const sg = new AB();
        signs.forEach((s, i) => { const uv = SG.uvs[i]; sg.quad(s.q[0], s.q[1], s.q[2], s.q[3], uv, [1, 1, 1]); });
        const m = new THREE.Mesh(sg.geometry(), this.signMat); m.matrixAutoUpdate = false; m.updateMatrix(); m.name = 'town-signs';
        this.root.add(m); this.signMesh = m;
    }
    // 무너진 건물: 낮은 잔해 더미 + 부러진 벽 몇 개(건물 색)
    rubble(g, gl, b, R) {
        b._drawnRuin = true;
        const col = new THREE.Color(b.color || 0xe0d8c8), uv = tileUV(TILE.white), uvw = tileUV(TILE.plain);
        const dark = [col.r * 0.55, col.g * 0.55, col.b * 0.55], mid = [col.r * 0.8, col.g * 0.8, col.b * 0.8];
        const W2 = b.x1 - b.x0, D2 = b.y1 - b.y0, n = Math.min(90, Math.round(W2 * D2 * 0.5) + 6);
        for (let k = 0; k < n; k++) {
            const x = b.x0 + R() * W2, z = b.y0 + R() * D2, s = 0.25 + R() * 0.6, h = 0.1 + R() * 0.45;
            g.box(x - s / 2, 0, z - s / 2, x + s / 2, h, z + s / 2, uv, uv, R() < 0.4 ? dark : mid, true);
        }
        // 부러진 벽 그루터기(모서리)
        const H = Math.min(2.5, b.floors * 0.6);
        for (const [x, z] of [[b.x0, b.y0], [b.x1 - 0.3, b.y0], [b.x0, b.y1 - 0.3], [b.x1 - 0.3, b.y1 - 0.3]]) {
            if (R() < 0.3) continue;
            g.box(x, 0, z, x + 0.3, H * (0.4 + R() * 0.6), z + 0.3, uvw, uv, mid, true);
        }
        // 철근
        for (let k = 0; k < 6; k++) { const x = b.x0 + R() * W2, z = b.y0 + R() * D2; g.box(x, 0, z, x + 0.04, 0.5 + R() * 0.6, z + 0.04, uv, uv, [0.35, 0.28, 0.22], true); }
        gl.box(b.x0 + 0.2, 0, b.y0 + 0.2, b.x1 - 0.2, 0.4, b.y1 - 0.2, uv, uv, mid, true);
    }
    // 건물이 무너졌을 때: 바뀐 덩어리만 다시 + 연기
    syncRuins() {
        const v = DD.World.ruinVer || 0;
        if (v === this.ruinVer) return;
        this.ruinVer = v;
        const F = DD.World.features(), dirty = new Set();
        for (const b of F.buildings) if (b.ruined && !b._drawnRuin) { b._drawnRuin = true; dirty.add(this.chunkOf((b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2)); this.smokeAt(b); }
        for (const i of dirty) if (this.chunks[i]) this.makeChunk(this.chunks[i]);
        if (dirty.size) this.makeSigns();
    }
    smokeAt(b) {
        (this.smokes || (this.smokes = [])).push({ x: (b.x0 + b.x1) / 2, y: (b.y0 + b.y1) / 2, w: b.x1 - b.x0, d: b.y1 - b.y0, t: 0, life: 14 });
        if (this.smokes.length > 6) this.smokes.shift();
    }
    tickSmoke(dt) {
        if (!this.smokes || !this.smokes.length || !this.C.fx || !this.C.fx.burst) return;
        this._sm = (this._sm || 0) - dt;
        const go = this._sm <= 0; if (go) this._sm = 0.25;
        for (const s of this.smokes) {
            s.t += dt;
            if (go && s.t < s.life) {
                const x = s.x + (Math.random() - 0.5) * s.w * 0.8, y = s.y + (Math.random() - 0.5) * s.d * 0.8;
                const k = 1 - s.t / s.life;
                this.C.fx.burst(x, y, 0.3, Math.ceil(3 * k), 0x7a746c, 0.6, 0.9 + k, true, 0);
            }
        }
        this.smokes = this.smokes.filter(s => s.t < s.life);
    }
    building(g, gl, b, signs, R) {
        const fl = b.floors, H = fl * FH * (b.style === 'apt' ? 0.92 : 1), col = hex(b.color || 0xe0d8c8);
        const x0 = b.x0, z0 = b.y0, x1 = b.x1, z1 = b.y1;
        const st = b.style;
        const pick = (f, i, faceWalk, seed) => {
            const v = ((seed * 31 + f * 7 + i * 13) & 7) < 4;
            if (f === 0 && faceWalk && (st === 'shop' || st === 'clinic')) return TILE.shop;
            if (f === 0 && faceWalk && st === 'mart') return TILE.mart;
            if (st === 'mart') return f === 0 ? TILE.plain : TILE.officeB;
            if (st === 'villa') return (seed & 1) ? (v ? TILE.brickA : TILE.brickB) : (v ? TILE.villaA : TILE.villaB);
            if (st === 'apt') return v ? TILE.aptA : TILE.aptB;
            if (st === 'school') return v ? TILE.schoolA : TILE.schoolB;
            if (st === 'office' || st === 'clinic') return v ? TILE.officeA : TILE.officeB;
            if (st === 'shop') return v ? TILE.villaA : TILE.villaB;
            if (st === 'house' || st === 'shed' || st === 'booth') return v ? TILE.houseA : TILE.houseB;
            if (st === 'factory') return TILE.factory;
            return TILE.plain;
        };
        const seed = (x0 * 17 + z0 * 31) & 255;
        const faces = [
            { s: [x1, z0], d: [-1, 0], L: x1 - x0, out: [0, -1] },
            { s: [x0, z1], d: [1, 0], L: x1 - x0, out: [0, 1] },
            { s: [x0, z0], d: [0, 1], L: z1 - z0, out: [-1, 0] },
            { s: [x1, z1], d: [0, -1], L: z1 - z0, out: [1, 0] }
        ];
        const floorH = H / fl;
        let best = null, bestN = -1;
        for (const F of faces) {
            let nW = 0;
            const walkAt = [];
            for (let i = 0; i < F.L; i++) {
                const mx = F.s[0] + F.d[0] * (i + 0.5) + F.out[0] * 0.5, mz = F.s[1] + F.d[1] * (i + 0.5) + F.out[1] * 0.5;
                const w = this.walk(Math.floor(mx), Math.floor(mz)); walkAt.push(w); if (w) nW++;
            }
            if (nW > bestN) { bestN = nW; best = F; }
            const visible = nW > 0 || F.L > 0;
            if (!visible) continue;
            for (let f = 0; f < fl; f++) {
                const y0 = f * floorH, y1 = (f + 1) * floorH;
                for (let i = 0; i < F.L; i++) {
                    const ax = F.s[0] + F.d[0] * i, az = F.s[1] + F.d[1] * i, bx = ax + F.d[0], bz = az + F.d[1];
                    if (f === 0 && this.cell(Math.floor(ax + F.d[0] * 0.5 - F.out[0] * 0.5), Math.floor(az + F.d[1] * 0.5 - F.out[1] * 0.5)) === 'i') continue;   // 문
                    const t = pick(f, i, walkAt[i], seed + (F.out[0] + 2) * 3 + F.out[1]);
                    g.quad([ax, y0, az], [bx, y0, bz], [bx, y1, bz], [ax, y1, az], tileUV(t), col);
                }
            }
            // 먼 것: 면 하나
            gl.quad([F.s[0], 0, F.s[1]], [F.s[0] + F.d[0] * F.L, 0, F.s[1] + F.d[1] * F.L], [F.s[0] + F.d[0] * F.L, H, F.s[1] + F.d[1] * F.L], [F.s[0], H, F.s[1]], tileUV(TILE.plain, 40), col);
        }
        // 지붕
        const roofUV = tileUV(TILE.roof), whiteUV = tileUV(TILE.white);
        if (st === 'house' || st === 'shed' || st === 'booth') {
            const rc = hex(b.roof || 0x7a4a3a), o = 0.25, rh = Math.min(x1 - x0, z1 - z0) * 0.32 + 0.3;
            const a = [x0 - o, H, z0 - o], bb = [x1 + o, H, z0 - o], c = [x1 + o, H, z1 + o], d = [x0 - o, H, z1 + o];
            const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, hw = Math.max(0, (x1 - x0) / 2 - (z1 - z0) / 2), hz = Math.max(0, (z1 - z0) / 2 - (x1 - x0) / 2);
            const r0 = [cx - hw, H + rh, cz - hz], r1 = [cx + hw, H + rh, cz + hz];
            g.quad(bb, a, r0, r1, whiteUV, rc); g.quad(d, c, r1, r0, whiteUV, rc);
            g.tri(a, d, r0, whiteUV, rc); g.tri(c, bb, r1, whiteUV, rc);
            g.quad(a, bb, c, d, whiteUV, hex(0x5a4a3a));   // 처마 밑(아래를 봄)
            gl.quad(bb, a, r0, r1, whiteUV, rc); gl.quad(d, c, r1, r0, whiteUV, rc); gl.tri(a, d, r0, whiteUV, rc); gl.tri(c, bb, r1, whiteUV, rc);
        } else {
            g.quad([x0, H, z1], [x1, H, z1], [x1, H, z0], [x0, H, z0], roofUV, hex(0xd8d4cc));
            gl.quad([x0, H, z1], [x1, H, z1], [x1, H, z0], [x0, H, z0], roofUV, hex(0xd8d4cc));
            const p = 0.12, ph = 0.18 * FH, pc = hex(0xe8e4dc);
            g.box(x0, H, z0, x1, H + ph, z0 + p, whiteUV, whiteUV, pc, true);
            g.box(x0, H, z1 - p, x1, H + ph, z1, whiteUV, whiteUV, pc, true);
            g.box(x0, H, z0, x0 + p, H + ph, z1, whiteUV, whiteUV, pc, true);
            g.box(x1 - p, H, z0, x1, H + ph, z1, whiteUV, whiteUV, pc, true);
            // 옥상 물탱크·실외기
            if (st === 'villa' || st === 'apt' || st === 'shop') {
                const tx = x0 + 1 + R() * Math.max(0.1, x1 - x0 - 3), tz = z0 + 1 + R() * Math.max(0.1, z1 - z0 - 3);
                g.geo(cylGeo(0.45, 0.45, 0.5 * FH, 8, tx, H + 0.25 * FH, tz, st === 'apt' ? 0x9aa0a8 : 0x3a7ac8), whiteUV);
            }
        }
        if (st === 'tower') {
            // 새벽 방송 탑: 철골 탑(높이 26) + 접시 안테나
            const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, top = 26, tc = 0xd04030;
            for (let s = 0; s < 6; s++) {
                const y0 = H + s * (top - H) / 6, y1 = H + (s + 1) * (top - H) / 6, w0 = 1.6 - s * 0.22, w1 = 1.6 - (s + 1) * 0.22;
                const c = s % 2 ? 0xe8e8e8 : tc;
                for (const [sx, sz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
                    const a = [cx + sx * w0, y0, cz + sz * w0], b2 = [cx + sx * w1, y1, cz + sz * w1];
                    const geo = new THREE.CylinderGeometry(0.06, 0.07, Math.hypot(b2[0] - a[0], b2[1] - a[1], b2[2] - a[2]), 5);
                    const m4 = new THREE.Matrix4().lookAt(new THREE.Vector3(...a), new THREE.Vector3(...b2), new THREE.Vector3(0, 0, 1));
                    geo.rotateX(Math.PI / 2); geo.applyMatrix4(m4); geo.translate((a[0] + b2[0]) / 2, (a[1] + b2[1]) / 2, (a[2] + b2[2]) / 2);
                    g.geo(paintCol(geo, c), whiteUV);
                }
                g.box(cx - w1, y1 - 0.05, cz - w1, cx + w1, y1 + 0.05, cz + w1, whiteUV, whiteUV, hex(0x8a8e94));
            }
            g.geo(cylGeo(0.05, 0.05, 4, 5, cx, top + 2, cz, 0xe8e8e8), whiteUV);
            g.geo(cylGeo(0.7, 0.2, 0.3, 10, cx + 0.9, top - 3, cz, 0xf0f0f0, Math.PI / 2), whiteUV);
            this.redLights = this.redLights || [];
            this.redLights.push([cx, top + 4.1, cz]);
            gl.box(cx - 0.6, H, cz - 0.6, cx + 0.6, top, cz + 0.6, whiteUV, whiteUV, hex(0xc04030));
        }
        // 간판
        if (b.sign && best) {
            const F = best, L = F.L;
            const len = Math.min(L - 0.4, Math.max(2, b.sign.length * 0.55 + 1)), off = (L - len) / 2;
            const big = st === 'apt';
            const y0 = big ? H - 1.4 : Math.min(H - 0.2, floorH * 1.0 + 0.05), y1 = big ? H - 0.3 : y0 + Math.min(0.62, floorH * 0.42);
            const o = 0.06;
            const ax = F.s[0] + F.d[0] * off + F.out[0] * o, az = F.s[1] + F.d[1] * off + F.out[1] * o;
            const bx = ax + F.d[0] * (big ? Math.min(len, 3) : len), bz = az + F.d[1] * (big ? Math.min(len, 3) : len);
            signs.push({ text: b.sign, aspect: (big ? Math.min(len, 3) : len) / (y1 - y0), pal: st === 'mart' ? 0 : st === 'clinic' ? 2 : st === 'school' ? 1 : st === 'apt' ? 3 : null,
                q: [[ax, y0, az], [bx, y0, bz], [bx, y1, bz], [ax, y1, az]] });
        }
    }
    room(g, rm, link, cg) {
        const x0 = rm.x0, z0 = rm.y0, x1 = rm.x1, z1 = rm.y1, h = FH * 0.98;
        const WALLC = { mart: 0xf4f2ec, conv: 0xf4f2ec, clinic: 0xeef4f2, laundry: 0xdce8f0, hardware: 0xd8d4c8, logi: 0xc8ccd0, senior: 0xf0e0c8, house: 0xf0e4cc, tower: 0xc8ccd4, shed: 0xd0c8b8 };
        const FLOOR = { mart: TILE.tileF, conv: TILE.tileF, clinic: TILE.tileF, laundry: TILE.tileF, hardware: TILE.conc, logi: TILE.conc, shed: TILE.conc, senior: TILE.wood, house: TILE.wood, tower: TILE.wood };
        const wu = tileUV(TILE.plain), wc = hex(WALLC[rm.kind] || 0xe8dcc8), whiteUV = tileUV(TILE.white), fu = tileUV(FLOOR[rm.kind] == null ? TILE.wood : FLOOR[rm.kind]);
        const door = (x, z) => this.cell(x, z) === 'i';
        const q2 = (a, b, c, d, uv, col) => { g.quad(a, b, c, d, uv, col); g.quad(b, a, d, c, uv, col); };   // 양면(어느 쪽에서 봐도 보이게)
        // 벽: 북(z0)·남(z1)·서(x0)·동(x1)
        for (let x = x0; x < x1; x++) {
            if (!door(x, z0 - 1)) q2([x, 0, z0], [x + 1, 0, z0], [x + 1, h, z0], [x, h, z0], wu, wc);
            if (!door(x, z1)) q2([x + 1, 0, z1], [x, 0, z1], [x, h, z1], [x + 1, h, z1], wu, wc);
        }
        for (let z = z0; z < z1; z++) {
            if (!door(x0 - 1, z)) q2([x0, 0, z + 1], [x0, 0, z], [x0, h, z], [x0, h, z + 1], wu, wc);
            if (!door(x1, z)) q2([x1, 0, z], [x1, 0, z + 1], [x1, h, z + 1], [x1, h, z], wu, wc);
        }
        // 바닥(문 칸 포함)
        const one = [1, 1, 1], fy = 0.008;
        for (let z = z0; z < z1; z++) for (let x = x0; x < x1; x++) g.quad([x, fy, z + 1], [x + 1, fy, z + 1], [x + 1, fy, z], [x, fy, z], fu, one);
        { const [dx, dz] = rm.door; g.quad([dx, fy, dz + 1], [dx + 1, fy, dz + 1], [dx + 1, fy, dz], [dx, fy, dz], fu, one); }
        // 천장 + 조명판(빛 안 받는 재질: 늘 밝음)
        cg.quad([x0, h, z0], [x1, h, z0], [x1, h, z1], [x0, h, z1], whiteUV, hex(0xd8d6d0));
        const pc = hex(0xfffbea), ph = h - 0.012;
        for (let z = z0 + 1; z < z1 - 0.5; z += 3) for (let x = x0 + 1; x < x1 - 0.5; x += 3)
            cg.quad([x, ph, z], [x + 0.9, ph, z], [x + 0.9, ph, z + 0.45], [x, ph, z + 0.45], whiteUV, pc);
        // 문틀 안쪽 면(두께 1칸 벽 속)
        const [dx, dz] = rm.door, lc = hex(0x6a5a48);
        const alongZ = rm.out[0] === dx;
        if (alongZ) {
            q2([dx, 0, dz + 1], [dx, 0, dz], [dx, h, dz], [dx, h, dz + 1], whiteUV, lc);
            q2([dx + 1, 0, dz], [dx + 1, 0, dz + 1], [dx + 1, h, dz + 1], [dx + 1, h, dz], whiteUV, lc);
        } else {
            q2([dx + 1, 0, dz + 1], [dx, 0, dz + 1], [dx, h, dz + 1], [dx + 1, h, dz + 1], whiteUV, lc);
            q2([dx, 0, dz], [dx + 1, 0, dz], [dx + 1, h, dz], [dx, h, dz], whiteUV, lc);
        }
        g.quad([dx, h * 0.99, dz], [dx + 1, h * 0.99, dz], [dx + 1, h * 0.99, dz + 1], [dx, h * 0.99, dz + 1], whiteUV, lc);
        // 가구
        const R = rng((x0 * 31 + z0 * 17) & 0xffff);
        for (const it of (rm.items || [])) this.furn(g, it, whiteUV, R);
        // 지하로 가는 맨홀(뚜껑 + 노란 테)
        if (link) this.hatch(g, link, whiteUV);
    }
    hatch(g, link, whiteUV) {
        {
            const [tx, tz] = link.top;
            g.geo(cylGeo(0.42, 0.42, 0.03, 12, tx + 0.5, 0.015, tz + 0.5, 0xffc020), whiteUV);
            g.geo(cylGeo(0.34, 0.34, 0.04, 12, tx + 0.5, 0.03, tz + 0.5, 0x2a2a2a), whiteUV);
            for (const sx of [-0.3, 0.3]) g.geo(boxGeo(0.05, 0.9, 0.05, tx + 0.5 + sx, 0.45, tz + 0.08, 0xc8a030), whiteUV);
        }
    }
    // 가구 하나(벽에 붙은 것은 side 쪽 벽에 등을 댐)
    furn(g, it, uv, R) {
        const add = (geo) => g.geo(geo, uv);
        const GOODS = [0xd04040, 0x3a7ac8, 0xffd23f, 0x2a8a4a, 0xff8a2a, 0xf0f0f0, 0x8a3ac8, 0x7cff6a];
        const side = it.side;
        // 벽 기준 지역 좌표 → 세계: a = 벽을 따라(0..1), d = 벽에서 안쪽 거리
        const P = (a, d) => side === 'n' ? [it.x + a, it.y + d] : side === 's' ? [it.x + a, it.y + 1 - d] : side === 'w' ? [it.x + d, it.y + a] : side === 'e' ? [it.x + 1 - d, it.y + a] : [it.x + a, it.y + d];
        const horiz = !side || side === 'n' || side === 's';
        // 상자: 길이 L(벽을 따라)·깊이 D·높이 H, 가운데 (a, d), 바닥 y
        const box = (a, d, L, D, H, y, col) => { const p = P(a, d); add(boxGeo(horiz ? L : D, H, horiz ? D : L, p[0], y + H / 2, p[1], col)); };
        const goods = (a0, a1, d, D, y, H) => { for (let a = a0; a < a1 - 0.08; a += 0.17) box(a + 0.07, d, 0.13, D, H * (0.6 + R() * 0.4), y, GOODS[(R() * GOODS.length) | 0]); };
        switch (it.t) {
            case 'shelf': {
                if (it.solid) {   // 가운데 진열대(양면)
                    box(0.5, 0.5, 1.0, 0.2, 1.35, 0, 0x8a8e94); box(0.5, 0.5, 1.0, 0.7, 0.08, 0, 0x6a6e74);
                    for (let k = 0; k < 3; k++) { const y = 0.15 + k * 0.42; box(0.5, 0.5, 1.0, 0.72, 0.03, y, 0xb8bcc4); goods(0, 1, 0.3, 0.22, y + 0.03, 0.3); goods(0, 1, 0.7, 0.22, y + 0.03, 0.3); }
                } else {
                    box(0.5, 0.25, 1.0, 0.04, 1.4, 0, 0x8a8e94);
                    for (let k = 0; k < 3; k++) { const y = 0.15 + k * 0.42; box(0.5, 0.22, 1.0, 0.42, 0.03, y, 0xb8bcc4); goods(0, 1, 0.22, 0.3, y + 0.03, 0.3); }
                }
                break;
            }
            case 'fridge':
                box(0.5, 0.3, 0.98, 0.6, 1.45, 0, 0xe8ecf0);
                box(0.5, 0.61, 0.9, 0.02, 1.3, 0.08, 0x9ad0e8);
                for (let k = 0; k < 4; k++) goods(0.08, 0.92, 0.4, 0.2, 0.12 + k * 0.32, 0.22);
                box(0.5, 0.35, 0.98, 0.5, 0.06, 1.45, 0x2a8a4a);
                break;
            case 'rack': case 'pallet':
                if (it.t === 'pallet') { box(0.5, 0.5, 0.9, 0.9, 0.12, 0, 0xa8825a); for (let k = 0; k < 4; k++) box(0.28 + (k % 2) * 0.44, 0.28 + ((k / 2) | 0) * 0.44, 0.4, 0.4, 0.38, 0.12, 0xb08a5a); box(0.5, 0.5, 0.82, 0.82, 0.36, 0.5, 0xc8a070); break; }
                for (const a of [0.05, 0.95]) box(a, it.solid ? 0.5 : 0.3, 0.06, it.solid ? 0.8 : 0.5, 1.7, 0, 0x3a5a8a);
                for (let k = 0; k < 3; k++) {
                    const y = 0.1 + k * 0.55; box(0.5, it.solid ? 0.5 : 0.3, 1.0, it.solid ? 0.8 : 0.5, 0.05, y, 0xe08a20);
                    if (R() < 0.8) box(0.3 + R() * 0.4, it.solid ? 0.5 : 0.3, 0.38, 0.36, 0.3, y + 0.05, R() < 0.5 ? 0xb08a5a : 0x9a9ea4);
                }
                break;
            case 'washer': box(0.5, 0.3, 0.9, 0.6, 0.85, 0, 0xf0f2f4); box(0.5, 0.61, 0.42, 0.02, 0.42, 0.22, 0x3a4a5a); box(0.5, 0.61, 0.6, 0.02, 0.08, 0.72, 0x8a8e94); break;
            case 'bench': box(0.5, 0.5, 0.95, 0.4, 0.45, 0, 0x7a5a3a); break;
            case 'bed':
                box(0.5, 0.45, 1.0, 0.9, 0.45, 0, 0x9aa4b0); box(0.5, 0.45, 0.96, 0.86, 0.12, 0.45, 0xf4f4f4); box(0.5, 0.15, 0.5, 0.22, 0.1, 0.57, 0xffffff);
                box(0.0, 0.5, 0.03, 0.95, 1.6, 0, 0x8ac8b8);
                break;
            case 'cabinet': box(0.5, 0.25, 0.95, 0.45, 1.1, 0, 0x8a6a4a); box(0.5, 0.48, 0.02, 0.02, 0.9, 0.1, 0x3a2a1a); break;
            case 'tv': box(0.5, 0.25, 1.0, 0.4, 0.5, 0, 0x5a4a3a); box(0.5, 0.2, 1.1, 0.06, 0.62, 0.55, 0x1a1a1e); box(0.5, 0.235, 1.0, 0.01, 0.54, 0.59, 0x3a6a9a); break;
            case 'sofa': box(0.5, 0.4, 1.6, 0.75, 0.42, 0, 0x7a4a5a); box(0.5, 0.1, 1.6, 0.2, 0.8, 0, 0x6a3a4a); break;
            case 'console':
                box(0.5, 0.35, 1.0, 0.65, 0.78, 0, 0x5a5e64);
                for (let k = 0; k < 2; k++) box(0.27 + k * 0.46, 0.15, 0.4, 0.05, 0.3, 0.8, 0x1a1a1e);
                for (let k = 0; k < 5; k++) box(0.12 + k * 0.19, 0.5, 0.06, 0.06, 0.04, 0.78, [0x40ff80, 0xff4040, 0xffd23f][k % 3]);
                break;
            case 'desk': box(0.5, 0.5, 1.0, 0.65, 0.74, 0, 0x8a6a4a); box(0.5, 0.35, 0.45, 0.05, 0.32, 0.74, 0x1a1a1e); box(0.5, 0.8, 0.4, 0.4, 0.45, 0, 0x3a3a3e); break;
            case 'table': box(0.5, 0.5, 0.9, 0.9, 0.7, 0, 0xa8825a); box(0.5, 0.5, 0.4, 0.3, 0.06, 0.7, 0xf0f0f0); box(0.5, 0.0, 0.4, 0.3, 0.45, 0, 0x6a4a2a); box(0.5, 1.0, 0.4, 0.3, 0.45, 0, 0x6a4a2a); break;
            case 'counter': box(0.5, 0.5, 1.0, 0.6, 0.95, 0, 0xe8e4dc); box(0.5, 0.5, 1.02, 0.62, 0.05, 0.95, 0x3a7ac8); box(0.3, 0.5, 0.3, 0.25, 0.22, 1.0, 0x2a2a2e); break;
            default: box(0.5, 0.5, 0.8, 0.8, 0.8, 0, 0x8a7a6a);
        }
    }
    prop(g, p, wuv, signs) {
        const x = p.x, z = p.y, w = p.w, h = p.h, cx = x + w / 2, cz = z + h / 2;
        const add = (geo) => g.geo(geo, wuv);
        switch (p.kind) {
            case 'pole': {   // 전봇대 + 전단
                add(cylGeo(0.09, 0.11, 3.2 * FH / 1.5 * 1.5, 6, cx, 1.6 * 1.5, cz, 0x8a8478));
                add(boxGeo(0.9, 0.06, 0.06, cx, 2.9 * 1.5 * 0.66, cz, 0x5a5650));
                const pu = tileUV(TILE.posters);
                g.quad([cx - 0.12, 0.5, cz + 0.115], [cx + 0.12, 0.5, cz + 0.115], [cx + 0.12, 0.85, cz + 0.115], [cx - 0.12, 0.85, cz + 0.115], [pu[0], pu[1] + (pu[3] - pu[1]) / 2, pu[0] + (pu[2] - pu[0]) / 2, pu[3]], [1, 1, 1]);
                break;
            }
            case 'goal': add(boxGeo(0.08, 1.0, 0.08, cx, 0.5, z + 0.05, 0xf0f0f0)); add(boxGeo(0.08, 1.0, 0.08, cx, 0.5, z + h - 0.05, 0xf0f0f0)); add(boxGeo(0.08, 0.08, h, cx, 1.0, cz, 0xf0f0f0)); break;
            case 'podium': add(boxGeo(w, 0.5, h, cx, 0.25, cz, 0xb8a888)); add(boxGeo(w - 0.4, 0.15, h - 0.2, cx, 0.58, cz, 0xa89878)); break;
            case 'shelter': {
                const horiz = w >= h;
                add(boxGeo(w, 0.06, h, cx, 1.55, cz, 0x5a6a7a));
                add(boxGeo(horiz ? w : 0.05, 1.5, horiz ? 0.05 : h, horiz ? cx : x + (p.face === 'w' ? w - 0.05 : 0.05), 0.75, horiz ? z + (p.face === 's' ? 0.05 : h - 0.05) : cz, 0x9ab8c8));
                add(boxGeo(horiz ? w - 0.4 : 0.3, 0.08, horiz ? 0.3 : h - 0.4, cx, 0.45, cz, 0x7a5a3a));
                break;
            }
            case 'carts': for (let i = 0; i < 4; i++) add(boxGeo(0.45, 0.4, 0.3, cx, 0.4, z + 0.3 + i * 0.4, 0xb8bcc4)); break;
            case 'stall': add(boxGeo(w, 0.8, h * 0.8, cx, 0.4, cz, 0x8a6a4a)); add(boxGeo(w + 0.2, 0.06, h, cx, 1.6, cz, (x & 4) ? 0xd04040 : 0x3a7ac8));
                for (const sx of [-1, 1]) add(boxGeo(0.06, 1.6, 0.06, cx + sx * w * 0.45, 0.8, cz + h * 0.4, 0x5a5a5a));
                add(boxGeo(w * 0.8, 0.2, h * 0.5, cx, 0.9, cz, 0xe8a040)); break;
            case 'slide': add(boxGeo(0.6, 1.4, 0.6, x + 0.3, 0.7, cz, 0xd04040)); { const s = new THREE.BoxGeometry(1.4, 0.08, 0.5); s.rotateZ(-0.6); s.translate(x + 1.1, 0.75, cz); add(paintCol(s, 0xffd23f)); } break;
            case 'swing': for (const sx of [0.1, w - 0.1]) add(boxGeo(0.08, 1.6, 0.08, x + sx, 0.8, cz, 0x3a7ac8)); add(boxGeo(w, 0.08, 0.08, cx, 1.6, cz, 0x3a7ac8));
                for (const sx of [0.6, 1.4]) { add(boxGeo(0.02, 1.1, 0.02, x + sx, 1.05, cz, 0x333333)); add(boxGeo(0.35, 0.05, 0.25, x + sx, 0.5, cz, 0xd04040)); } break;
            case 'jungle': for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) add(boxGeo(0.05, 1.2, 0.05, x + 0.1 + i * 0.4, 0.6, z + 0.2 + j * 0.8, 0x3aa050));
                for (let k = 0; k < 3; k++) add(boxGeo(0.9, 0.05, 1.7, cx, 0.4 + k * 0.4, cz, 0x2a8a40)); break;
            case 'bench': add(boxGeo(w * 0.9, 0.08, 0.4, cx, 0.42, cz, 0x8a5a3a)); add(boxGeo(w * 0.9, 0.35, 0.06, cx, 0.65, cz - 0.18, 0x8a5a3a));
                for (const sx of [-1, 1]) add(boxGeo(0.06, 0.42, 0.4, cx + sx * w * 0.4, 0.21, cz, 0x3a3a3a)); break;
            case 'booth': add(boxGeo(0.9, 1.6, 0.9, cx, 0.8, cz, 0xe8e4dc)); add(boxGeo(1.0, 0.08, 1.0, cx, 1.62, cz, 0x5a6a7a)); add(boxGeo(0.92, 0.5, 0.6, cx, 1.1, cz, 0x5a7088)); break;
            case 'bus': {
                const horiz = w >= h, L = horiz ? w : h, Wd2 = horiz ? h : w;
                add(boxGeo(horiz ? L - 0.2 : Wd2 * 0.8, 1.9, horiz ? Wd2 * 0.8 : L - 0.2, cx, 1.15, cz, 0x2a8a5a));
                add(boxGeo(horiz ? L - 0.4 : Wd2 * 0.82, 0.55, horiz ? Wd2 * 0.82 : L - 0.4, cx, 1.55, cz, 0x2a3440));
                for (const t of [-0.35, 0.35]) for (const s of [-1, 1]) add(cylGeo(0.28, 0.28, 0.2, 10, horiz ? cx + t * L : cx + s * Wd2 * 0.4, 0.28, horiz ? cz + s * Wd2 * 0.4 : cz + t * L, 0x1a1a1a, horiz ? Math.PI / 2 : 0, horiz ? 0 : Math.PI / 2));
                break;
            }
            case 'lookout': add(boxGeo(w, 0.1, h, cx, 1.0, cz, 0x8a6a4a)); for (const [sx, sz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) add(boxGeo(0.1, 1.0, 0.1, cx + sx * (w / 2 - 0.1), 0.5, cz + sz * (h / 2 - 0.1), 0x6a4a2a));
                add(boxGeo(w, 0.4, 0.06, cx, 1.25, z + 0.03, 0x6a4a2a)); add(cylGeo(0.06, 0.06, 0.4, 6, cx + 0.3, 1.3, cz, 0x333333)); add(boxGeo(0.3, 0.18, 0.18, cx + 0.3, 1.55, cz, 0x2a2a2a)); break;
            case 'flag': add(cylGeo(0.05, 0.05, 4.5, 6, cx, 2.25, cz, 0xd8d8d8)); add(boxGeo(1.2, 0.7, 0.03, cx + 0.62, 4.0, cz, 0x2a6ab8)); break;
            default: add(boxGeo(w * 0.8, 0.8, h * 0.8, cx, 0.4, cz, 0x8a7a6a));
        }
    }
    buildHill() {
        // 뒷산: 바위 칸 위 높이 격자 하나(정점 색: 낮은 곳 풀, 높은 곳 바위)
        const B = this.B;
        let xa = 1e9, xb = -1e9, ya = 1e9, yb = -1e9;
        for (let y = B.y0; y < B.y0 + B.h; y++) for (let x = B.x0; x < B.x0 + B.w; x++) if (this.cell(x, y) === 'R') { xa = Math.min(xa, x); xb = Math.max(xb, x); ya = Math.min(ya, y); yb = Math.max(yb, y); }
        if (xa > xb) return;
        const nx = xb - xa + 2, ny = yb - ya + 2, pos = new Float32Array(nx * ny * 3), col = new Float32Array(nx * ny * 3), idx = [];
        const hAt = (x, y) => {   // 꼭짓점 높이 = 둘레 네 칸 중 가장 낮은 값(길 옆은 0)
            let m = 99;
            for (const [dx, dy] of [[-1, -1], [0, -1], [-1, 0], [0, 0]]) { const c = this.cell(x + dx, y + dy); m = Math.min(m, c === 'R' ? this.hillAt(x + dx, y + dy) : 0); }
            return m;
        };
        const cg = new THREE.Color(0x5a7a3a), cr = new THREE.Color(0x8a8072), tmp = new THREE.Color();
        for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
            const x = xa + i, y = ya + j, h = hAt(x, y), k = (j * nx + i) * 3;
            pos[k] = x; pos[k + 1] = h; pos[k + 2] = y;
            tmp.copy(cg).lerp(cr, Math.min(1, h / 4)); const sh = 0.85 + ((x * 13 + y * 7) % 5) * 0.04;
            col[k] = tmp.r * sh; col[k + 1] = tmp.g * sh; col[k + 2] = tmp.b * sh;
        }
        for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
            const x = xa + i, y = ya + j;
            if (this.cell(x, y) !== 'R') continue;
            const a = j * nx + i, b = a + 1, c = a + nx, d = c + 1;
            idx.push(a, c, b, b, c, d);
        }
        const g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
        g.setAttribute('color', new THREE.BufferAttribute(col, 3));
        g.setIndex(idx.length / 3 > 21000 ? new THREE.Uint32BufferAttribute(idx, 1) : new THREE.Uint16BufferAttribute(idx, 1));
        g.computeVertexNormals(); g.computeBoundingSphere();
        const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, flatShading: true }));
        this.owned.push(m.material);
        m.matrixAutoUpdate = false; m.updateMatrix(); m.name = 'town-hill';
        this.root.add(m);
    }

    // ---------------------------------------------------------------- InstancedMesh: 차·나무·가로등·자판기
    inst(geo, mat, list, place, name) {
        if (!list.length) { geo.dispose(); return null; }
        const m = new THREE.InstancedMesh(geo, mat, list.length);
        const o = new THREE.Object3D(), c = new THREE.Color();
        list.forEach((it, i) => { place(it, o, c); o.updateMatrix(); m.setMatrixAt(i, o.matrix); if (m.instanceColor || c._set) m.setColorAt(i, c); c._set = false; });
        m.instanceMatrix.needsUpdate = true;
        if (m.instanceColor) m.instanceColor.needsUpdate = true;
        m.computeBoundingSphere();
        m.name = name || 'town-inst';
        this.root.add(m);
        return m;
    }
    buildInstanced(R) {
        const F = DD.World.features(), B = this.B;
        // 차: 몸통·지붕(흰색 → 차마다 색), 바퀴·유리는 어둡게(정점 색)
        const carParts = [boxGeo(1.9, 0.42, 0.85, 0, 0.42, 0, 0xffffff), boxGeo(1.05, 0.36, 0.78, -0.1, 0.8, 0, 0x3a4450)];
        for (const sx of [-0.62, 0.62]) for (const sz of [-0.42, 0.42]) carParts.push(cylGeo(0.2, 0.2, 0.14, 10, sx, 0.2, sz, 0x1a1a1a, Math.PI / 2));
        carParts.push(boxGeo(0.04, 0.12, 0.6, 0.96, 0.5, 0, 0xfff4c8), boxGeo(0.04, 0.12, 0.6, -0.96, 0.5, 0, 0xc02020));
        const carGeo = mergeVcol(carParts);
        this.carMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.45, metalness: 0.35 });
        this.owned.push(this.carMat);
        this.inst(carGeo, this.carMat, F.cars, (it, o, c) => {
            o.position.set(it.x, 0, it.y); o.rotation.set(0, (it.horiz ? 0 : Math.PI / 2) + (it.rot || 0), 0); o.scale.set(1, 1, 1);
            c.setHex(CAR_COLS[(it.color < 0 ? (it.x * 3 + it.y) | 0 : it.color) & 7]); c._set = true;
        }, 'town-cars');
        // 나무(낱개 + 숲): 기둥 + 잎 둘
        const trees = F.trees.map(t => ({ x: t.x, y: t.y, s: t.s, z: 0 }));
        for (const W0 of F.woods) {
            const r = W0.r;
            for (let y = r[1]; y <= r[3]; y += 2) for (let x = r[0]; x <= r[2]; x += 2) {
                if (R() > W0.d) continue;
                const c = this.cell(x, y);
                if (c !== '~' && c !== 'R') continue;
                if (this.nearB(x, y)) continue;   // 건물(공장 등)에 붙은 나무는 안 심음
                if (x >= -7 && y >= -7 && x <= 38 && y <= 38) continue;
                trees.push({ x: x + 0.3 + R() * 1.4, y: y + 0.3 + R() * 1.4, s: 0.9 + R() * 0.9, z: c === 'R' ? this.hillAt(x, y) - 0.1 : 0 });
                if (trees.length > 1400) break;
            }
        }
        const tParts = [cylGeo(0.08, 0.13, 1.6, 6, 0, 0.8, 0, 0x6a4a2a)];
        const lg = new THREE.IcosahedronGeometry(0.8, 0); lg.translate(0, 1.85, 0); tParts.push(paintCol(lg, 0x3f6a2c));
        const lg2 = new THREE.IcosahedronGeometry(0.6, 0); lg2.translate(0.25, 2.45, 0.1); tParts.push(paintCol(lg2, 0x4a7a32));
        const treeGeo = mergeVcol(tParts);
        this.treeMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, flatShading: true });
        this.owned.push(this.treeMat);
        this.inst(treeGeo, this.treeMat, trees, (it, o, c) => {
            o.position.set(it.x, it.z, it.y); o.rotation.set(0, (it.x * 7.3 + it.y * 3.1) % 6.28, 0); o.scale.setScalar(it.s * 1.25);
            c.setHSL(0.24 + ((it.x * 13 + it.y * 7) % 10) * 0.006, 0.4, 0.5 + ((it.x * 3 + it.y) % 5) * 0.03); c._set = true;
        }, 'town-trees');
        // 가로등: 기둥(정점 색) + 머리(발광)
        const lamps = F.lamps;
        this.lamps = lamps.map(l => ({ x: l.x, y: l.y, z: 2.35 }));
        const poleGeo = mergeVcol([cylGeo(0.05, 0.07, 2.4, 6, 0, 1.2, 0, 0x5a5e64), boxGeo(0.6, 0.05, 0.05, 0.3, 2.38, 0, 0x5a5e64)]);
        this.inst(poleGeo, this.vcol, lamps, (it, o) => { o.position.set(it.x, 0, it.y); o.rotation.set(0, Math.atan2(16 - it.y, it.x - 16) * 0 + ((it.x + it.y) & 1 ? 0 : Math.PI), 0); o.scale.set(1, 1, 1); }, 'town-poles');
        const headGeo = new THREE.BoxGeometry(0.28, 0.08, 0.16); headGeo.translate(0.55, 2.32, 0);
        this.headMat = new THREE.MeshStandardMaterial({ color: 0xfff4dc, emissive: 0xffd9a0, emissiveIntensity: 0.2, roughness: 0.4 });
        this.owned.push(this.headMat);
        this.inst(headGeo, this.headMat, lamps, (it, o) => { o.position.set(it.x, 0, it.y); o.rotation.set(0, (it.x + it.y) & 1 ? 0 : Math.PI, 0); o.scale.set(1, 1, 1); }, 'town-lampheads');
        // 「NIGHT ON」 자판기: 몸통 + 발광 앞판
        const vc = document.createElement('canvas'); vc.width = 64; vc.height = 128;
        { const g = vc.getContext('2d'); g.fillStyle = '#10103a'; g.fillRect(0, 0, 64, 128); g.fillStyle = '#7cff6a'; g.font = 'bold 13px sans-serif'; g.textAlign = 'center'; g.fillText('NIGHT', 32, 20); g.fillText('ON', 32, 36);
            for (let i = 0; i < 3; i++) for (let j = 0; j < 2; j++) { g.fillStyle = '#7cff6a'; g.fillRect(8 + i * 18, 48 + j * 26, 12, 20); g.fillStyle = '#10103a'; g.fillRect(10 + i * 18, 54 + j * 26, 8, 3); }
            g.fillStyle = '#222'; g.fillRect(10, 104, 44, 14); }
        const vtex = new THREE.CanvasTexture(vc); vtex.colorSpace = THREE.SRGBColorSpace;
        this.vendMat = new THREE.MeshStandardMaterial({ map: vtex, emissiveMap: vtex, emissive: 0xffffff, emissiveIntensity: 0.25, roughness: 0.4 });
        this.owned.push(this.vendMat);
        const faceRot = { s: 0, n: Math.PI, e: Math.PI / 2, w: -Math.PI / 2 };
        this.inst(mergeVcol([boxGeo(0.5, 1.2, 0.42, 0, 0.6, 0, 0xe8e8ec), boxGeo(0.52, 0.08, 0.44, 0, 1.24, 0, 0x2a8a3a)]), this.vcol, F.vends,
            (it, o) => { o.position.set(it.x, 0, it.y); o.rotation.set(0, faceRot[it.face] || 0, 0); o.scale.set(1, 1, 1); }, 'town-vend');
        const front = new THREE.PlaneGeometry(0.42, 1.0); front.translate(0, 0.62, 0.215);
        this.inst(front, this.vendMat, F.vends, (it, o) => { o.position.set(it.x, 0, it.y); o.rotation.set(0, faceRot[it.face] || 0, 0); o.scale.set(1, 1, 1); }, 'town-vendfront');
    }

    // ---------------------------------------------------------------- 원경
    buildFar(R) {
        const B = this.B, sky = DD.World.def.skyline || {};
        const near = [], far = [];
        // 한빛제약 공장(남쪽 너머): 공장 동·굴뚝·간판
        if (sky.factory) {
            const [fx, fz] = sky.factory;
            near.push(boxGeo(40, 9, 16, fx, 4.5, fz + 10, 0x8a96a0), boxGeo(18, 14, 12, fx - 22, 7, fz + 18, 0x9aa4ac), boxGeo(24, 7, 10, fx + 26, 3.5, fz + 4, 0x7a8690));
            near.push(boxGeo(50, 2.6, 0.3, fx, 1.3, fz - 12, 0x5a5e64));   // 담
            near.push(boxGeo(14, 2.2, 0.4, fx, 10.5, fz + 1.8, 0x1a5aa0));  // 간판 판
            for (const [cx, cz] of (sky.chimneys || [])) { near.push(cylGeo(1.2, 1.6, 30, 10, cx, 15, cz, 0xc8c0b8)); near.push(cylGeo(1.25, 1.25, 1.2, 10, cx, 27, cz, 0xc04030)); this.redLights = this.redLights || []; this.redLights.push([cx, 30.6, cz]); }
        }
        // 고속도로(북동쪽 고가)
        if (sky.highway) {
            const [a, b] = sky.highway, dx = b[0] - a[0], dz = b[1] - a[1], L = Math.hypot(dx, dz), ang = Math.atan2(dz, dx);
            const deck = new THREE.BoxGeometry(L, 0.8, 7); deck.rotateY(-ang); deck.translate((a[0] + b[0]) / 2, 7, (a[1] + b[1]) / 2); near.push(paintCol(deck, 0x9a968e));
            const rail = new THREE.BoxGeometry(L, 0.6, 0.3); rail.rotateY(-ang); rail.translate((a[0] + b[0]) / 2 - Math.sin(ang) * 3.4, 7.7, (a[1] + b[1]) / 2 + Math.cos(ang) * 3.4); near.push(paintCol(rail, 0xb8b4ac));
            for (let t = 0; t <= 1.001; t += 0.1) near.push(boxGeo(1.2, 7, 1.2, a[0] + dx * t, 3.5, a[1] + dz * t, 0x8a867e));
            // 진입로 경사(고속도로 출구 문 → 고가)
            const ex = DD.World.place('exit_highway');
            if (ex) { const r2 = new THREE.BoxGeometry(5, 0.6, 26); r2.rotateX(-0.27); r2.translate(ex.x + 0.5, 3.4, ex.y - 13); near.push(paintCol(r2, 0x9a968e)); }
        }
        // 철길(북쪽): 낮은 둑 + 선로
        const rx = DD.World.place('exit_rail');
        if (rx) { near.push(boxGeo(220, 0.6, 4, 16, 0.3, rx.y - 7, 0x7a6a5a), boxGeo(220, 0.12, 0.12, 16, 0.66, rx.y - 7.6, 0x8a8e94), boxGeo(220, 0.12, 0.12, 16, 0.66, rx.y - 6.4, 0x8a8e94));
            near.push(boxGeo(10, 3, 3.2, rx.x - 30, 1.9, rx.y - 7, 0x2a6a9a), boxGeo(10, 3, 3.2, rx.x - 19.5, 1.9, rx.y - 7, 0x2a6a9a)); }
        // 국도 다리(남동쪽)
        const bx = DD.World.place('exit_bridge');
        if (bx) { near.push(boxGeo(40, 0.8, 6, bx.x + 22, 1.2, bx.y, 0xa8a49c)); for (let i = 0; i < 4; i++) near.push(boxGeo(1, 3, 1, bx.x + 6 + i * 11, -0.2, bx.y, 0x8a867e)); }
        // 먼 아파트 스카이라인(마을 둘레) + 서쪽 산
        const cx = B.x0 + B.w / 2, cz = B.y0 + B.h / 2, rad0 = Math.max(B.w, B.h) * 0.62 + 30;
        for (let i = 0; i < 70; i++) {
            const a = (i / 70) * Math.PI * 2 + R() * 0.04, d = rad0 + R() * 40, w = 6 + R() * 8, h = 10 + R() * 34;
            const x = cx + Math.cos(a) * d, z = cz + Math.sin(a) * d;
            if (Math.cos(a) < -0.55) continue;   // 서쪽은 산
            const c = new THREE.Color().setHSL(0.58 + R() * 0.05, 0.08, 0.62 + R() * 0.12);
            far.push(boxGeo(w, h, w * (0.6 + R() * 0.6), x, h / 2, z, c.getHex()));
        }
        for (let i = 0; i < 9; i++) {
            const a = Math.PI * (0.78 + i * 0.055), d = rad0 + 25 + R() * 30, r = 30 + R() * 30, h = 22 + R() * 26;
            const g = new THREE.ConeGeometry(r, h, 7, 1); g.translate(cx + Math.cos(a) * d, h / 2 - 1, cz + Math.sin(a) * d);
            far.push(paintCol(g, new THREE.Color().setHSL(0.3, 0.18, 0.32 + R() * 0.06).getHex()));
        }
        if (near.length) { const m = new THREE.Mesh(mergeVcol(near), this.vcol); m.matrixAutoUpdate = false; m.updateMatrix(); m.name = 'town-far-near'; this.root.add(m); }
        if (far.length) {
            this.farMat = new THREE.MeshBasicMaterial({ vertexColors: true, fog: false, color: 0xffffff });
            this.owned.push(this.farMat);
            const m = new THREE.Mesh(mergeVcol(far), this.farMat); m.matrixAutoUpdate = false; m.updateMatrix(); m.name = 'town-far'; m.renderOrder = -5;
            this.root.add(m);
        }
        // 빨간 항공 장애등(방송탑·굴뚝): 깜빡임
        if (this.redLights && this.redLights.length) {
            this.redMat = new THREE.MeshBasicMaterial({ color: 0xff3020, fog: false });
            this.owned.push(this.redMat);
            this.red = this.inst(new THREE.SphereGeometry(0.35, 8, 6), this.redMat, this.redLights, (p, o) => { o.position.set(p[0], p[1], p[2]); o.scale.set(1, 1, 1); }, 'town-red');
        }
    }
    // 집 위 빛기둥: 밖에 있을 때(저녁·밤) 집이 어디인지
    buildBeacon() {
        const g = new THREE.CylinderGeometry(0.7, 0.7, 60, 12, 1, true); g.translate(16, 30, 16);
        this.beaconMat = new THREE.MeshBasicMaterial({ color: 0x9fffb0, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, fog: false, side: THREE.DoubleSide });
        this.owned.push(this.beaconMat);
        this.beacon = new THREE.Mesh(g, this.beaconMat); this.beacon.name = 'town-beacon'; this.beacon.visible = false; this.beacon.renderOrder = 3;
        this.root.add(this.beacon);
    }

    // ---------------------------------------------------------------- 바뀌는 것: 바리케이드·문·보급 표시
    syncDyn(force) {
        const Wd = DD.World, bars = Wd.barriers();
        const key = bars.map(b => b.open ? 1 : 0).join('');
        if (force || key !== this.dynKey) {
            this.dynKey = key;
            if (this.dyn) { this.dyn.geometry.dispose(); this.root.remove(this.dyn); this.dyn = null; }
            const parts = [], R = rng(55);
            for (const b of bars) { if (b.open) continue; this.barrierGeo(b, parts, R); }
            if (parts.length) { this.dyn = new THREE.Mesh(mergeVcol(parts), this.vcol); this.dyn.matrixAutoUpdate = false; this.dyn.updateMatrix(); this.dyn.name = 'town-bars'; this.root.add(this.dyn); }
        }
        // 보급·기록·오늘의 보급
        const a = Wd.state(), list = [];
        for (const L of Wd.loot()) if (!L.hidden && !a.got[L.id] && a.open[L.district]) list.push({ x: L.x + 0.5, y: L.y + 0.5, k: 0 });
        for (const N of Wd.notes()) if (!a.got[N.id] && a.open[N.district]) list.push({ x: N.x + 0.5, y: N.y + 0.5, k: 1 });
        const D = a.daily && a.daily.day === S.day ? a.daily.spots : [];
        for (const q of D) list.push({ x: q.x + 0.5, y: q.y + 0.5, k: 2 });
        const lk = list.map(p => p.x + ',' + p.y + p.k).join('|');
        if (!force && lk === this.lootKey) return;
        this.lootKey = lk;
        if (this.loot) { for (const m of this.loot) { m.dispose(); this.root.remove(m); } this.loot = null; }
        if (!list.length) return;
        if (!this.lootGeo) {
            this.lootGeo = [
                mergeVcol([boxGeo(0.5, 0.36, 0.38, 0, 0.18, 0, 0x9a6a3a), boxGeo(0.52, 0.06, 0.4, 0, 0.38, 0, 0xffd23f), boxGeo(0.06, 0.37, 0.4, 0, 0.19, 0, 0x5a3a1a)]),
                mergeVcol([cylGeo(0.03, 0.03, 0.7, 5, 0, 0.35, 0, 0x6a5a4a), boxGeo(0.34, 0.44, 0.02, 0, 0.82, 0, 0xfaf6ea)]),
                mergeVcol([sphereVcol(0.22, 0, 0.22, 0, 0x5a8a3a), boxGeo(0.1, 0.1, 0.1, 0, 0.46, 0, 0x3a5a2a)])
            ];
            this.lootMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.7, emissive: 0x442a00, emissiveIntensity: 0.6 });
            this.owned.push(this.lootMat);
            const bg = new THREE.CylinderGeometry(0.12, 0.3, 7, 8, 1, true); bg.translate(0, 3.5, 0);
            this.beamGeo = bg;
            this.beamMat = new THREE.MeshBasicMaterial({ color: 0xffd23f, transparent: true, opacity: 0.22, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
            this.owned.push(this.beamMat);
        }
        this.loot = [];
        for (let k = 0; k < 3; k++) {
            const sub = list.filter(p => p.k === k);
            if (!sub.length) continue;
            const m = new THREE.InstancedMesh(this.lootGeo[k], this.lootMat, sub.length);
            const o = new THREE.Object3D();
            sub.forEach((p, i) => { o.position.set(p.x, 0, p.y); o.rotation.set(0, (p.x * 3 + p.y) % 6.28, 0); o.updateMatrix(); m.setMatrixAt(i, o.matrix); });
            m.instanceMatrix.needsUpdate = true; m.computeBoundingSphere(); m.name = 'town-loot';
            m.dispose = function () { this.dispatchEvent({ type: 'dispose' }); };   // 기하는 공유(다시 씀)
            this.root.add(m); this.loot.push(m);
        }
        const bm = new THREE.InstancedMesh(this.beamGeo, this.beamMat, list.length), o = new THREE.Object3D();
        list.forEach((p, i) => { o.position.set(p.x, 0, p.y); o.updateMatrix(); bm.setMatrixAt(i, o.matrix); });
        bm.instanceMatrix.needsUpdate = true; bm.computeBoundingSphere(); bm.name = 'town-beams'; bm.renderOrder = 2;
        bm.dispose = function () { this.dispatchEvent({ type: 'dispose' }); };
        this.root.add(bm); this.loot.push(bm);
    }
    barrierGeo(b, parts, R) {
        const r = b.rect, x0 = r[0], z0 = r[1], x1 = r[2] + 1, z1 = r[3] + 1, cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
        const horiz = (x1 - x0) >= (z1 - z0), L = horiz ? x1 - x0 : z1 - z0;
        const at = (t, off) => horiz ? [x0 + t, cz + (off || 0)] : [cx + (off || 0), z0 + t];
        const box = (w, h, d, t, y, off, col) => { const p = at(t, off); parts.push(boxGeo(horiz ? w : d, h, horiz ? d : w, p[0], y, p[1], col)); };
        switch (b.style) {
            case 'junk':   // 판자·상자·타이어·냉장고 더미
                for (let t = 0.2; t < L; t += 0.45) {
                    box(0.5, 0.5 + R() * 0.4, 0.5, t, 0.35, (R() - 0.5) * 0.3, [0x8a6a4a, 0x7a5a3a, 0x9a8a6a][(R() * 3) | 0]);
                    if (R() < 0.5) box(0.36, 0.36, 0.36, t, 0.95, (R() - 0.5) * 0.2, 0xb08a5a);
                }
                for (let k = 0; k < 3; k++) { const p = at(0.3 + R() * (L - 0.6), 0.25); parts.push(cylGeo(0.25, 0.25, 0.16, 10, p[0], 0.08 + k * 0.16, p[1], 0x1a1a1a)); }
                box(0.55, 1.15, 0.5, L * 0.7, 0.58, -0.1, 0xe8e8e4);
                box(L, 0.08, 0.06, L / 2, 1.0, 0.3, 0xc8a060);
                box(L, 0.08, 0.06, L / 2, 0.55, 0.3, 0xc8a060);
                break;
            case 'tape':   // 경찰 띠·라바콘·A형 바리케이드
                for (let t = 0.5; t < L; t += 1) { const p = at(t, 0); parts.push(cylGeo(0.02, 0.16, 0.5, 8, p[0], 0.25, p[1], 0xff7a1a)); }
                box(L, 0.06, 0.02, L / 2, 0.6, 0, 0xffd23f); box(L, 0.06, 0.02, L / 2, 0.9, 0, 0xffd23f);
                box(1.2, 0.3, 0.06, L * 0.3, 0.7, 0.2, 0xf0f0f0); box(1.2, 0.3, 0.06, L * 0.75, 0.7, 0.2, 0xf0f0f0);
                break;
            case 'cars': {   // 버려진 차 두 대(하나는 옆으로 누움)
                const p = at(L / 2, 0);
                parts.push(boxGeo(horiz ? 2 : 0.9, 0.8, horiz ? 0.9 : 2, p[0], 0.4, p[1] - (horiz ? 0 : 1.2), 0x8a1c1c), boxGeo(horiz ? 0.9 : 2, 0.9, horiz ? 2 : 0.9, p[0] + (horiz ? 0 : 0.2), 0.45, p[1] + (horiz ? 0 : 1.4), 0x2a4a8a));
                box(L, 0.08, 0.04, L / 2, 0.7, 0.55, 0xffd23f);
                break;
            }
            case 'chain':  // 쇠사슬 철망 문 + 자물쇠
                for (let t = 0; t <= L + 0.01; t += 1) box(0.08, 1.6, 0.08, t, 0.8, 0, 0x8a8e94);
                box(L, 1.4, 0.03, L / 2, 0.85, 0, 0xa8acb4);
                box(L, 0.05, 0.05, L / 2, 1.58, 0, 0x8a8e94);
                box(0.14, 0.2, 0.1, L / 2, 0.85, 0.06, 0xd8b030);
                box(1.4, 0.4, 0.04, L / 2, 1.2, 0.06, 0xd03020);
                break;
            case 'gate':   // 나무 철문(등산로) + '출입금지'
                box(0.16, 1.8, 0.16, 0, 0.9, 0, 0x6a4a2a); box(0.16, 1.8, 0.16, L, 0.9, 0, 0x6a4a2a);
                for (let t = 0.2; t < L; t += 0.3) box(0.12, 1.3, 0.05, t, 0.75, 0, 0x8a6a4a);
                box(L, 0.12, 0.07, L / 2, 1.2, 0.03, 0x5a3a1a); box(L, 0.12, 0.07, L / 2, 0.4, 0.03, 0x5a3a1a);
                box(1.0, 0.36, 0.04, L / 2, 1.55, 0.08, 0xd03020);
                break;
            case 'rail': case 'door': case 'factory': case 'highway':
            default: {
                // 굳게 닫힌 문: 철문 + 노랑·검정 띠(정문은 크게)
                const big = b.style === 'factory', h = big ? 2.6 : b.style === 'highway' ? 1.0 : 2.0;
                if (b.style === 'highway') {
                    for (let t = 0.5; t < L; t += 1.0) box(0.9, 0.9, 0.5, t, 0.45, 0, 0xc8c4bc);
                    box(L, 0.18, 0.52, L / 2, 0.75, 0, 0xd03020);
                    box(1.6, 0.6, 0.06, L / 2, 1.4, 0.2, 0x2a5a2a);
                } else {
                    box(L, h, 0.12, L / 2, h / 2, 0, b.style === 'door' ? 0x7a8088 : 0x5a6068);
                    for (let t = 0.25; t < L; t += 0.5) box(0.25, 0.2, 0.14, t, 0.3, 0, (Math.round(t * 2) % 2) ? 0x1a1a1a : 0xffc020);
                    box(0.16, h + 0.3, 0.2, 0, (h + 0.3) / 2, 0, 0x3a3e44); box(0.16, h + 0.3, 0.2, L, (h + 0.3) / 2, 0, 0x3a3e44);
                    if (big) box(4, 0.7, 0.05, L / 2, h + 0.6, 0.05, 0x1a5aa0);
                }
            }
        }
    }

    // ---------------------------------------------------------------- 매 화면
    nearestLamp(x, y) {
        let best = null, bd = 1e9;
        for (const L of this.lamps) { const d = (L.x - x) * (L.x - x) + (L.y - y) * (L.y - y); if (d < bd) { bd = d; best = L; } }
        return best ? { L: best, d: bd } : null;
    }
    update(dt, nightT, viewer) {
        if (!this.ready()) { this.root.visible = false; return; }
        const Wd = DD.World;
        if (this.gridVer !== Wd.gridVer) this.build();
        this.t += dt;
        if ((this.t * 4 | 0) !== this._lastSync) { this._lastSync = this.t * 4 | 0; this.syncDyn(false); }
        this.syncRuins();
        this.tickSmoke(dt);   // 4번/초까지만 비교
        const v = viewer || this.C.viewer;
        // 땅속(2부 지하)에서는 안 보임
        this.root.visible = !(v && v.fl < 0);
        if (this.under) this.under.visible = !!(v && v.fl < 0);
        if (!this.root.visible) return;
        const cam = this.C.camera.position, fog = this.C.scene.fog;
        const far = (fog ? fog.far : 120) + 14, HI = 30;
        for (const ch of this.chunks) {
            const dx = Math.max(ch.x0 - cam.x, 0, cam.x - ch.x1), dz = Math.max(ch.y0 - cam.z, 0, cam.z - ch.y1), d = Math.hypot(dx, dz);
            const hi = d < HI;
            if (ch.hi) ch.hi.visible = hi;
            if (ch.lo) ch.lo.visible = !hi && d < far;
            if (!ch.lo && ch.hi) ch.hi.visible = d < far;
        }
        const n = nightT || 0;
        this.mat.emissiveIntensity = n * 0.85;
        if (this.signMat) this.signMat.emissiveIntensity = 0.05 + n * 0.9;
        this.headMat.emissiveIntensity = 0.2 + 2.2 * n;
        this.vendMat.emissiveIntensity = 0.3 + 1.1 * n;
        if (this.lootMat) this.lootMat.emissiveIntensity = 0.4 + 0.8 * n;
        if (this.farMat) this.farMat.color.setRGB(1 - 0.85 * n, 1 - 0.82 * n, 1 - 0.75 * n);
        if (this.redMat) { const on = (this.t % 1.6) < 0.8; this.redMat.color.setHex(on ? 0xff3020 : 0x401008); }
        if (this.beamMat) this.beamMat.opacity = 0.16 + 0.12 * n + Math.sin(this.t * 3) * 0.04;
        // 집 빛기둥: 집 지도 밖에서, 저녁(낮 30초 남음)·밤
        const out = v && !Wd.inHome(v.x, v.y) && v.fl === 0 && S.state !== 'menu';
        const late = S.state === 'night' || (S.state === 'day' && (S.timeLeft || 99) < 30);
        this.beacon.visible = !!(out && late);
        if (this.beacon.visible) this.beaconMat.opacity = 0.18 + 0.08 * Math.sin(this.t * 2.4) + 0.12 * n;
    }
}

function paintCol(g, col) {
    g = g.index ? g.toNonIndexed() : g;
    const n = g.attributes.position.count, c = new Float32Array(n * 3), cc = new THREE.Color(col);
    for (let i = 0; i < n; i++) { c[i * 3] = cc.r; c[i * 3 + 1] = cc.g; c[i * 3 + 2] = cc.b; }
    g.setAttribute('color', new THREE.BufferAttribute(c, 3));
    if (g.attributes.uv) g.deleteAttribute('uv');
    return g;
}
function sphereVcol(r, x, y, z, col) { const g = new THREE.SphereGeometry(r, 8, 6); g.translate(x, y, z); return paintCol(g, col); }
// 정점 색 기하 여러 개 → 하나(위치·법선·색만)
function mergeVcol(list) {
    let n = 0;
    for (const g of list) n += g.attributes.position.count;
    const P = new Float32Array(n * 3), N = new Float32Array(n * 3), Cc = new Float32Array(n * 3);
    let o = 0;
    for (let g of list) {
        if (g.index) g = g.toNonIndexed();
        if (!g.attributes.normal) g.computeVertexNormals();
        const p = g.attributes.position, nn = g.attributes.normal, c = g.attributes.color;
        for (let i = 0; i < p.count; i++, o++) {
            P[o * 3] = p.getX(i); P[o * 3 + 1] = p.getY(i); P[o * 3 + 2] = p.getZ(i);
            N[o * 3] = nn.getX(i); N[o * 3 + 1] = nn.getY(i); N[o * 3 + 2] = nn.getZ(i);
            if (c) { Cc[o * 3] = c.getX(i); Cc[o * 3 + 1] = c.getY(i); Cc[o * 3 + 2] = c.getZ(i); } else { Cc[o * 3] = Cc[o * 3 + 1] = Cc[o * 3 + 2] = 1; }
        }
        g.dispose();
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(P, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(N, 3));
    g.setAttribute('color', new THREE.BufferAttribute(Cc, 3));
    g.computeBoundingSphere();
    return g;
}
