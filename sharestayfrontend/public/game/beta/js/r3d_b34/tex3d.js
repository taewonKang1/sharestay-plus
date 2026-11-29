// 좀비 하우스 3D — 텍스처·재료 모음
// 사진 텍스처는 Poly Haven(CC0) 512px(잔디 1024px) JPG — assets/tex, 출처는 CREDITS.md.
// 나머지(유리·천장 조명·러그·그림 등)는 캔버스로 직접 그림(외부 자원 없음, CSP 안전).
import * as THREE from '../vendor/three/three.module.min.js';

const BASE = 'assets/tex/';
const loader = new THREE.TextureLoader();
const cache = new Map();
let maxAniso = 1;

export function setAniso(n) { maxAniso = n; }

function load(name, srgb) {
    const key = name + (srgb ? ':s' : ':l');
    let t = cache.get(key);
    if (t) return t;
    t = loader.load(BASE + name);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    t.anisotropy = Math.min(4, maxAniso);
    cache.set(key, t);
    return t;
}

// 사진 재료: base 이름(…_diff.jpg / …_nor.jpg)
const PH = {
    grass: 'aerial_grass_rock', asphalt: 'asphalt_02', dirt: 'park_dirt', planks: 'brown_planks_03', brick: 'red_brick_03',
    steel: 'metal_plate', titan: 'blue_metal_plate', plaster: 'beige_wall_001', laminate: 'laminate_floor_02',
    parquet: 'herringbone_parquet', tiles: 'interior_tiles', roof: 'roof_tiles', bark: 'bark_brown_01',
    concrete: 'concrete_floor_02', darkwood: 'dark_wooden_planks'
};

const mats = new Map();
export function photo(kind, opts) {
    opts = opts || {};
    const key = kind + JSON.stringify(opts);
    let m = mats.get(key);
    if (m) return m;
    const b = PH[kind];
    const p = {
        map: load(b + '_diff.jpg', true),
        roughness: opts.rough != null ? opts.rough : 0.9,
        metalness: opts.metal || 0
    };
    if (opts.normal !== false) { p.normalMap = load(b + '_nor.jpg', false); p.normalScale = new THREE.Vector2(opts.ns || 1, opts.ns || 1); }
    if (opts.color != null) p.color = new THREE.Color(opts.color);
    m = new THREE.MeshStandardMaterial(p);
    if (opts.side) m.side = opts.side;
    mats.set(key, m);
    return m;
}

export function plain(color, rough, metal, extra) {
    const key = 'plain:' + color + ':' + rough + ':' + metal + ':' + JSON.stringify(extra || {});
    let m = mats.get(key);
    if (m) return m;
    m = new THREE.MeshStandardMaterial(Object.assign({ color: color, roughness: rough == null ? 0.8 : rough, metalness: metal || 0 }, extra || {}));
    mats.set(key, m);
    return m;
}
// 정점 색 재료(소품·터렛 등 합친 기하)
export function vcol(rough, metal, extra) {
    const key = 'vcol:' + rough + ':' + metal + ':' + JSON.stringify(extra || {});
    let m = mats.get(key);
    if (m) return m;
    m = new THREE.MeshStandardMaterial(Object.assign({ vertexColors: true, roughness: rough == null ? 0.7 : rough, metalness: metal || 0 }, extra || {}));
    mats.set(key, m);
    return m;
}

// ---------- 캔버스 텍스처 ----------
export function canvasTex(w, h, draw, srgb, repeat) {
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    draw(c.getContext('2d'), w, h);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = srgb === false ? THREE.NoColorSpace : THREE.SRGBColorSpace;
    if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = Math.min(4, maxAniso);
    return t;
}

function rnd(seed) { let s = seed; return () => { s = (s * 16807) % 2147483647; return (s - 1) / 2147483646; }; }

// 금 간 벽(피해 단계): 투명 바탕에 검은 균열
export function crackTex(level) {
    return canvasTex(256, 256, (g, w, h) => {
        g.clearRect(0, 0, w, h);
        const r = rnd(77 + level * 13);
        g.strokeStyle = 'rgba(20,14,10,0.85)';
        g.lineCap = 'round';
        const n = level === 1 ? 3 : 7;
        for (let i = 0; i < n; i++) {
            let x = w * (0.2 + r() * 0.6), y = h * (0.15 + r() * 0.6), a = r() * Math.PI * 2;
            g.lineWidth = 1.5 + r() * 2.5;
            g.beginPath(); g.moveTo(x, y);
            const L = 6 + (r() * 10 | 0);
            for (let k = 0; k < L; k++) {
                a += (r() - 0.5) * 1.2; x += Math.cos(a) * 14; y += Math.sin(a) * 14;
                g.lineTo(x, y);
                if (r() < 0.25) { g.stroke(); g.lineWidth = Math.max(0.8, g.lineWidth * 0.7); g.beginPath(); g.moveTo(x, y); }
            }
            g.stroke();
        }
        if (level >= 2) {
            // 떨어져 나간 자국
            for (let i = 0; i < 5; i++) {
                const x = w * (0.15 + r() * 0.7), y = h * (0.15 + r() * 0.7), s = 10 + r() * 22;
                g.fillStyle = 'rgba(40,30,22,0.55)';
                g.beginPath();
                for (let k = 0; k < 7; k++) { const a = k / 7 * Math.PI * 2, rr = s * (0.6 + r() * 0.5); g.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr); }
                g.closePath(); g.fill();
            }
        }
    });
}

// 부드러운 원(입자·빛 번짐)
export function softDot() {
    return canvasTex(64, 64, (g, w, h) => {
        const gr = g.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
        gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.35, 'rgba(255,255,255,0.6)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
        g.fillStyle = gr; g.fillRect(0, 0, w, h);
    });
}
// 총구 불꽃(별 모양)
export function flashTex() {
    return canvasTex(128, 128, (g, w, h) => {
        g.translate(w / 2, h / 2);
        const gr = g.createRadialGradient(0, 0, 0, 0, 0, w / 2);
        gr.addColorStop(0, 'rgba(255,255,230,1)'); gr.addColorStop(0.2, 'rgba(255,220,120,0.95)'); gr.addColorStop(0.55, 'rgba(255,140,40,0.35)'); gr.addColorStop(1, 'rgba(255,90,20,0)');
        g.fillStyle = gr;
        for (let i = 0; i < 7; i++) {
            g.rotate(Math.PI * 2 / 7);
            g.beginPath(); g.moveTo(-6, 0); g.lineTo(0, -w * 0.48 * (i % 2 ? 0.7 : 1)); g.lineTo(6, 0); g.closePath(); g.fill();
        }
        g.beginPath(); g.arc(0, 0, w * 0.22, 0, Math.PI * 2); g.fill();
    });
}
// 핏자국·그을음 데칼
export function splatTex(kind) {
    return canvasTex(128, 128, (g, w, h) => {
        const r = rnd(kind === 'scorch' ? 5 : 11);
        g.clearRect(0, 0, w, h);
        const col = kind === 'scorch' ? [20, 18, 16] : kind === 'slime' ? [110, 190, 40] : [70, 10, 8];
        for (let i = 0; i < (kind === 'scorch' ? 1 : 9); i++) {
            const x = kind === 'scorch' ? w / 2 : w * (0.25 + r() * 0.5), y = kind === 'scorch' ? h / 2 : h * (0.25 + r() * 0.5);
            const rad = kind === 'scorch' ? w * 0.48 : 6 + r() * 22;
            const gr = g.createRadialGradient(x, y, 0, x, y, rad);
            gr.addColorStop(0, `rgba(${col[0]},${col[1]},${col[2]},0.9)`);
            gr.addColorStop(0.7, `rgba(${col[0]},${col[1]},${col[2]},0.6)`);
            gr.addColorStop(1, `rgba(${col[0]},${col[1]},${col[2]},0)`);
            g.fillStyle = gr; g.beginPath(); g.arc(x, y, rad, 0, Math.PI * 2); g.fill();
        }
    });
}

// 실내 벽지(층마다 색) 위에 걸레받이·몰딩 — 세로 1층 높이 = 텍스처 한 장
export function interiorWallTex(theme) {
    const T = [
        { base: '#e9dcc3', wain: '#b98d5e', trim: '#f6f0e4', stripe: 'rgba(160,120,80,0.10)' },
        { base: '#d7e1e6', wain: '#8fa6b3', trim: '#f3f6f7', stripe: 'rgba(60,90,110,0.08)' },
        { base: '#7c2f2f', wain: '#3f2617', trim: '#d8b36a', stripe: 'rgba(230,190,110,0.10)' }
    ][theme] || null;
    return canvasTex(256, 384, (g, w, h) => {
        g.fillStyle = T.base; g.fillRect(0, 0, w, h);
        g.fillStyle = T.stripe;
        for (let x = 0; x < w; x += 32) g.fillRect(x, 0, 12, h);
        const r = rnd(31 + theme);
        for (let i = 0; i < 1600; i++) { g.fillStyle = `rgba(0,0,0,${r() * 0.035})`; g.fillRect(r() * w, r() * h, 2, 2); }
        // 징두리(아래 1/3) + 띠
        g.fillStyle = T.wain; g.fillRect(0, h * 0.68, w, h * 0.32);
        g.fillStyle = 'rgba(0,0,0,0.18)';
        for (let x = 0; x < w; x += 64) { g.fillRect(x + 4, h * 0.71, 2, h * 0.24); g.fillRect(x + 58, h * 0.71, 2, h * 0.24); }
        g.fillStyle = T.trim; g.fillRect(0, h * 0.665, w, 8); g.fillRect(0, 0, w, 10);
        g.fillStyle = '#2b1d12'; g.fillRect(0, h - 14, w, 14);
    }, true, true);
}

// 유리(밤에 불 켜진 창은 emissive 로)
export function glassMat(lit) {
    const key = 'glass:' + lit;
    let m = mats.get(key);
    if (m) return m;
    m = new THREE.MeshStandardMaterial({ color: lit ? 0xffd59a : 0x9fb6c8, roughness: 0.08, metalness: 0.1, transparent: true, opacity: 0.32, depthWrite: false,
        emissive: lit ? 0xffb35c : 0x000000, emissiveIntensity: lit ? 0.0 : 0 });
    mats.set(key, m);
    return m;
}

// 하늘 셰이더(그라데이션 + 해/달 번짐) — 텍스처 없음
export function skyMaterial() {
    return new THREE.ShaderMaterial({
        side: THREE.BackSide, depthWrite: false, fog: false,
        uniforms: {
            top: { value: new THREE.Color(0x3d7fd6) }, mid: { value: new THREE.Color(0xa9d0f0) }, bot: { value: new THREE.Color(0xd8e6ee) },
            sunDir: { value: new THREE.Vector3(0.4, 0.6, 0.3) }, sunCol: { value: new THREE.Color(0xfff1cc) }, sunSize: { value: 0.9995 },
            glow: { value: 0.35 }, stars: { value: 0 }
        },
        vertexShader: 'varying vec3 vDir; void main(){ vDir = normalize(position); vec4 p = modelViewMatrix * vec4(position,1.0); gl_Position = projectionMatrix * p; gl_Position.z = gl_Position.w; }',
        fragmentShader: [
            'uniform vec3 top; uniform vec3 mid; uniform vec3 bot; uniform vec3 sunDir; uniform vec3 sunCol; uniform float sunSize; uniform float glow; uniform float stars;',
            'varying vec3 vDir;',
            'float h(vec3 p){ return fract(sin(dot(p, vec3(12.9898,78.233,45.164))) * 43758.5453); }',
            'void main(){',
            ' vec3 d = normalize(vDir); float y = d.y;',
            ' vec3 c = y > 0.0 ? mix(mid, top, pow(clamp(y,0.0,1.0), 0.55)) : mix(mid, bot, clamp(-y*4.0,0.0,1.0));',
            ' float sd = dot(d, normalize(sunDir));',
            ' c += sunCol * (smoothstep(sunSize, 1.0, sd) * 4.0 + pow(max(sd,0.0), 12.0) * glow);',
            ' if (stars > 0.0 && y > 0.05) { vec3 q = floor(d * 380.0); float s = step(0.9975, h(q)); c += vec3(s * stars * (0.6 + 0.4*h(q+1.0))); }',
            ' gl_FragColor = vec4(c, 1.0);',
            ' #include <tonemapping_fragment>',
            ' #include <colorspace_fragment>',
            '}'
        ].join('\n')
    });
}
