(function () {
    'use strict';

    // ============================================================
    // Zombie House — render.js (레이캐스터 + 픽셀 버퍼 스프라이트)
    // 모든 3D 장면(바닥·천장·하늘·벽·울타리/창문·좀비·터렛·입자)을
    // 하나의 픽셀 버퍼에 그린다. 픽셀마다 깊이(zpix)를 써서
    //  - 좀비가 벽/울타리 살 뒤에 있으면 그 부분만 가려지고
    //  - 땅에서 솟아오를 때 땅 아래 부분은 자연스럽게 잘린다.
    // 밤 어둡기·안개·등불·총구 불빛은 픽셀 단위 조명으로 처리 → 사각형 덮개 없음.
    // ============================================================

    var DD = window.DD = window.DD || {};
    var S = DD.State;

    var H = 360, W = 640;
    var FOCAL = H;                 // 세로 1칸(벽 높이 1) = 화면 높이 H (거리 1에서)
    var PLANE = W / (2 * FOCAL);   // 가로/세로 픽셀 비율이 같도록
    var POSZ = 0.5;                // 눈높이(절대 높이). 위층이면 층 + 0.5 — 층 하나 = 벽 높이 1
    var VFL = 0;                   // 지금 보는 층 (0 = 1층, 1 = 2층, 2 = 3층)
    var HOUSE_TOP = 3.0;           // 바깥에서 본 집 벽 높이(3층) — 그 위는 지붕(drawRoof)
    var HOR = 180;                 // 지평선 화면 행 = H/2 + 위아래 시점(pitch) 이동 (y-기울이기)
    var PITCH_MAX = 0.62;          // 약 ±35°
    var PITCH_MIN_UP = 0.85;       // 위층에서 아래로는 약 49°까지(창밖 마당을 내려다봄)
    var MAXD = 40;
    var MAXL = 4;                  // 한 열에서 겹쳐 그릴 반투명 층(울타리·창문) 최대 수
    var GW = 32, GH = 32;
    var SKY_W = 4096, SKY_H = 320;
    var LUTN = 41 * 16;            // 거리 0..40 을 1/16 단위
    var TAU = Math.PI * 2;

    var cv = null, ctx = null, imgData = null, buf8 = null, buf32 = null;
    var zpix = null;               // 픽셀 깊이
    var wTop = null, wBot = null;  // 열마다 불투명 벽이 차지한 행 범위
    var zcol = null;               // 열마다 불투명 벽까지 거리
    var colU = null;               // 열마다 하늘 파노라마 오프셋
    var skyRow = null;             // 행마다 하늘 텍스처 행
    var layD, layU, layK, laySide, layCell, layIn, layN; // 열별 반투명 층

    // 격자 (매 프레임 다시 만듦 — 32x32)
    var K_OUT = 0, K_ROAD = 1, K_SPAWN = 2, K_GRASS = 3, K_FLOOR = 4, K_HEART = 5, K_RUBBLE = 6;
    var K_WALL = 10, K_DOOR = 11, K_WIN = 12, K_FENCE = 13, K_TREE = 14, K_IWALL = 15;
    var K_STAIRU = 16, K_STAIRD = 17, K_LINTEL = 18;   // 계단(오름/내림), 뚫린 1층 칸 위의 2·3층 벽(바깥에서)
    var K_RAIL = 19;               // 2층 발코니 난간(반투명 층)
    var EDGE = new Uint8Array(GW * GH);   // 집 바깥벽 칸(얇은 벽: 칸 가운데 판)
    var BOOTH = new Uint8Array(GW * GH);  // 2층 사격 발코니 바닥 칸
    var TBX = new Float32Array(GW * GH * 8), TBN = new Uint8Array(GW * GH); // 칸마다 얇은 판 상자(최대 2개)
    var FX0 = 0, FY0 = 0, FX1 = -1, FY1 = -1;   // 벽 가운데 선으로 둘러싼 집 안 사각형
    var camIn = false;             // 카메라가 집 안(얇은 벽 안쪽)인가
    var RAIL_H = 0.34;             // 발코니 난간 높이
    var ZOOM = 1;                  // 저격 조준경 배율(시야 좁힘)
    var G = new Uint8Array(GW * GH);
    var FOOT = new Uint8Array(GW * GH);  // 집 바닥 영역(바깥벽 포함) — 위층·천장이 있는 칸
    var UP1 = new Uint8Array(GW * GH), UP2 = new Uint8Array(GW * GH); // 바깥에서 본 2·3층 칸: 1 벽, 2 창
    var GSEG = new Int16Array(GW * GH);
    var INDOOR = new Uint8Array(32);   // 실내 판정 (천장 + 따뜻한 조명)
    INDOOR[K_FLOOR] = 1; INDOOR[K_HEART] = 1;
    var CEIL = new Uint8Array(32);
    CEIL[K_FLOOR] = 1; CEIL[K_HEART] = 1; CEIL[K_WALL] = 1; CEIL[K_DOOR] = 1; CEIL[K_WIN] = 1; CEIL[K_IWALL] = 1;

    // 조명 LUT (거리별 곱셈 계수와 안개 더하기) — 실외/실내
    var LO = new Float32Array(LUTN * 6), LI = new Float32Array(LUTN * 6);
    var nightT = 0;                // 0 낮 .. 1 밤 (전환 2초)
    var lamps = [];                // {x,y}
    var lampVer = 0;
    var muzzleT = 0;

    // 상태/애니메이션
    var phaseT = 10, lastPhase = '';
    var weaponAnim = { recoil: 0, bob: 0, switchT: 0, fireT: 0, moveAmt: 0 };
    var lastPX = 0, lastPY = 0;
    var downT = 0;
    var segFlash = {};
    var heartFlash = 0;
    var turretFlash = {};
    var damageIndicators = [];
    var parts = [];                // 렌더 전용 입자
    var decals = [];               // 바닥 자국(좀비 잔해, 흙 더미)
    var facing = {};               // 좀비 id → {x,y,flip}
    var hpBars = [];
    var tintCache = {};
    var time = 0;
    var menuCam = 0;
    var shakeT = 0;

    var texCache = {};             // key → {lv:[{w,h,d}], src}
    var sprCache = {};             // key → sprite info
    var procCache = {};
    var skyNight = null, skyDay = null;
    var warmQueue = null;

    // 그리기 전용 난수(게임 난수 Math.random 을 건드리지 않음 → 그리는 횟수·배속과 무관하게 게임 진행이 같음)
    var rrndS = 0x1F123BB5;
    function rrnd() { rrndS ^= rrndS << 13; rrndS ^= rrndS >>> 17; rrndS ^= rrndS << 5; return (rrndS >>> 0) / 4294967296; }
    function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }
    function lerp(a, b, t) { return a + (b - a) * t; }
    function normAng(a) { while (a > Math.PI) a -= TAU; while (a < -Math.PI) a += TAU; return a; }

    // ------------------------------------------------------------------
    // 픽셀 자료 만들기
    // ------------------------------------------------------------------
    function canvasOf(w, h) { var c = document.createElement('canvas'); c.width = w; c.height = h; return c; }

    function pixelsOfCanvas(c) {
        var g = c.getContext('2d');
        var data;
        try { data = g.getImageData(0, 0, c.width, c.height).data; }
        catch (e) { data = new Uint8ClampedArray(c.width * c.height * 4); }
        return new Uint32Array(data.buffer.slice(0));
    }

    function imageToCanvas(img, w, h) {
        var c = canvasOf(w, h);
        var g = c.getContext('2d');
        g.imageSmoothingEnabled = true;
        g.imageSmoothingQuality = 'high';
        try { g.drawImage(img, 0, 0, w, h); } catch (e) { }
        return c;
    }

    // 알파 가중 평균으로 절반 크기 (투명 가장자리의 검은 테 방지)
    function mipDown(L) {
        var w2 = Math.max(1, L.w >> 1), h2 = Math.max(1, L.h >> 1);
        var d = L.d, o = new Uint32Array(w2 * h2), w = L.w;
        for (var y = 0; y < h2; y++) {
            for (var x = 0; x < w2; x++) {
                var i0 = (y * 2) * w + x * 2, i1 = i0 + 1, i2 = i0 + w, i3 = i2 + 1;
                var sa = 0, sr = 0, sg = 0, sb = 0, c, a;
                c = d[i0]; a = c >>> 24; sa += a; sr += (c & 255) * a; sg += ((c >>> 8) & 255) * a; sb += ((c >>> 16) & 255) * a;
                c = d[i1]; a = c >>> 24; sa += a; sr += (c & 255) * a; sg += ((c >>> 8) & 255) * a; sb += ((c >>> 16) & 255) * a;
                c = d[i2]; a = c >>> 24; sa += a; sr += (c & 255) * a; sg += ((c >>> 8) & 255) * a; sb += ((c >>> 16) & 255) * a;
                c = d[i3]; a = c >>> 24; sa += a; sr += (c & 255) * a; sg += ((c >>> 8) & 255) * a; sb += ((c >>> 16) & 255) * a;
                if (sa === 0) { o[y * w2 + x] = 0; continue; }
                o[y * w2 + x] = (((sa >> 2) << 24) | (((sb / sa) | 0) << 16) | (((sg / sa) | 0) << 8) | ((sr / sa) | 0)) >>> 0;
            }
        }
        return { w: w2, h: h2, d: o };
    }

    // 가까이서 크게 확대될 때 쓰는 쌍선형 샘플(굵은 픽셀 모자이크 방지). wrapX: 가로 반복 텍스처
    function bilerp(d, w, h, fu, fv, wrapX) {
        var x0, x1;
        if (wrapX) { fu = fu % w; if (fu < 0) fu += w; x0 = fu | 0; x1 = (x0 + 1) % w; }
        else { if (fu < 0) fu = 0; else if (fu > w - 1) fu = w - 1; x0 = fu | 0; x1 = x0 + 1 < w ? x0 + 1 : x0; }
        if (fv < 0) fv = 0; else if (fv > h - 1) fv = h - 1;
        var y0 = fv | 0, y1 = y0 + 1 < h ? y0 + 1 : y0;
        var ax = fu - x0, ay = fv - y0, bx = 1 - ax, by = 1 - ay;
        var c00 = d[y0 * w + x0], c10 = d[y0 * w + x1], c01 = d[y1 * w + x0], c11 = d[y1 * w + x1];
        var w00 = bx * by, w10 = ax * by, w01 = bx * ay, w11 = ax * ay;
        // 알파 가중(투명 텍셀의 검은 색이 번지지 않게)
        var a00 = (c00 >>> 24) * w00, a10 = (c10 >>> 24) * w10, a01 = (c01 >>> 24) * w01, a11 = (c11 >>> 24) * w11;
        var sa = a00 + a10 + a01 + a11;
        if (sa < 0.5) return 0;
        var r = ((c00 & 255) * a00 + (c10 & 255) * a10 + (c01 & 255) * a01 + (c11 & 255) * a11) / sa;
        var g = (((c00 >>> 8) & 255) * a00 + ((c10 >>> 8) & 255) * a10 + ((c01 >>> 8) & 255) * a01 + ((c11 >>> 8) & 255) * a11) / sa;
        var b = (((c00 >>> 16) & 255) * a00 + ((c10 >>> 16) & 255) * a10 + ((c01 >>> 16) & 255) * a01 + ((c11 >>> 16) & 255) * a11) / sa;
        return ((((sa + 0.5) | 0) << 24) | ((b | 0) << 16) | ((g | 0) << 8) | (r | 0)) >>> 0;
    }

    // 불투명 텍스처용(벽·지붕) 빠른 쌍선형: 가로 좌표는 열마다 한 번만 계산해 넘긴다
    function bilerpO(d, rowA, rowB, x0, x1, ax, ay) {
        var c00 = d[rowA + x0], c10 = d[rowA + x1], c01 = d[rowB + x0], c11 = d[rowB + x1];
        var bx = 1 - ax, by = 1 - ay;
        var r = ((c00 & 255) * bx + (c10 & 255) * ax) * by + ((c01 & 255) * bx + (c11 & 255) * ax) * ay;
        var g = (((c00 >>> 8) & 255) * bx + ((c10 >>> 8) & 255) * ax) * by + (((c01 >>> 8) & 255) * bx + ((c11 >>> 8) & 255) * ax) * ay;
        var b = (((c00 >>> 16) & 255) * bx + ((c10 >>> 16) & 255) * ax) * by + (((c01 >>> 16) & 255) * bx + ((c11 >>> 16) & 255) * ax) * ay;
        return (0xff000000 | ((b | 0) << 16) | ((g | 0) << 8) | (r | 0)) >>> 0;
    }

    function buildMips(d, w, h, minSize) {
        var lv = [{ w: w, h: h, d: d }];
        minSize = minSize || 8;
        while (lv[lv.length - 1].w > minSize && lv[lv.length - 1].h > minSize) lv.push(mipDown(lv[lv.length - 1]));
        return lv;
    }

    function isRealImage(img) {
        return !!(img && typeof HTMLImageElement !== 'undefined' && img instanceof HTMLImageElement && img.naturalWidth > 0);
    }

    // 벽/바닥 텍스처: 2의 거듭제곱 정사각형으로 맞춤
    function getTex(key, size, mod) {
        var img = DD.Assets && DD.Assets.get ? DD.Assets.get(key) : null;
        var c = texCache[key];
        if (c && (c.src === img || !isRealImage(img))) return c;
        size = size || 256;
        var cnv = imageToCanvas(img, size, size);
        if (mod) mod(cnv.getContext('2d'), size, size);
        var d = pixelsOfCanvas(cnv);
        // 벽/바닥은 불투명
        for (var i = 0; i < d.length; i++) d[i] = (d[i] | 0xff000000) >>> 0;
        c = { lv: buildMips(d, size, size, 4), src: img };
        texCache[key] = c;
        return c;
    }

    function procTex(name, w, h, draw, opaque) {
        var c = procCache[name];
        if (c) return c;
        var cnv = canvasOf(w, h);
        var g = cnv.getContext('2d');
        draw(g, w, h);
        var d = pixelsOfCanvas(cnv);
        if (opaque) for (var i = 0; i < d.length; i++) d[i] = (d[i] | 0xff000000) >>> 0;
        c = { lv: buildMips(d, w, h, 4), canvas: cnv };
        procCache[name] = c;
        return c;
    }

    // 스프라이트: 불투명 영역 상자(bbox) + 가장자리(rim) 마스크
    function makeSpriteInfo(d, w, h, src) {
        var x0 = w, y0 = h, x1 = -1, y1 = -1;
        for (var y = 0; y < h; y++) {
            var row = y * w;
            for (var x = 0; x < w; x++) {
                if ((d[row + x] >>> 24) > 40) {
                    if (x < x0) x0 = x; if (x > x1) x1 = x;
                    if (y < y0) y0 = y; if (y > y1) y1 = y;
                }
            }
        }
        if (x1 < 0) { x0 = 0; y0 = 0; x1 = w - 1; y1 = h - 1; }
        var lv = buildMips(d, w, h, 8);
        var rims = [];
        for (var l = 0; l < lv.length; l++) {
            var L = lv[l], m = new Uint8Array(L.w * L.h), ld = L.d, lw = L.w, lh = L.h;
            for (var yy = 0; yy < lh; yy++) {
                for (var xx = 0; xx < lw; xx++) {
                    var i = yy * lw + xx;
                    if ((ld[i] >>> 24) < 128) continue;
                    var edge = (xx === 0 || yy === 0 || xx === lw - 1 || yy === lh - 1) ||
                        (ld[i - 1] >>> 24) < 128 || (ld[i + 1] >>> 24) < 128 ||
                        (ld[i - lw] >>> 24) < 128 || (ld[i + lw] >>> 24) < 128;
                    if (edge) m[i] = 1;
                }
            }
            rims.push(m);
        }
        return { lv: lv, rim: rims, w: w, h: h, bx0: x0, by0: y0, bx1: x1 + 1, by1: y1 + 1, src: src };
    }

    function getSpr(key) {
        var img = DD.Assets && DD.Assets.get ? DD.Assets.get(key) : null;
        var c = sprCache[key];
        if (c && (c.src === img || !isRealImage(img))) return c;
        var w = (img && (img.naturalWidth || img.width)) || 64, h = (img && (img.naturalHeight || img.height)) || 64;
        var cnv = imageToCanvas(img, w, h);
        c = makeSpriteInfo(pixelsOfCanvas(cnv), w, h, img);
        sprCache[key] = c;
        return c;
    }

    function procSpr(name, w, h, draw) {
        var c = sprCache['#' + name];
        if (c) return c;
        var cnv = canvasOf(w, h);
        draw(cnv.getContext('2d'), w, h);
        c = makeSpriteInfo(pixelsOfCanvas(cnv), w, h, null);
        sprCache['#' + name] = c;
        return c;
    }

    // ------------------------------------------------------------------
    // 절차 텍스처 (울타리, 창문, 지붕 띠, 바리케이드, 금, 천장, 잔해)
    // ------------------------------------------------------------------
    // 2층 발코니 난간: 손잡이 + 아래 턱 + 살(나머지는 비침)
    function texRail() {
        // 흰 페인트 난간: 손잡이 + 아래 턱 + 둥근 난간동자(사이는 비침)
        return procTex('rail2', 128, 64, function (g, w, h) {
            g.clearRect(0, 0, w, h);
            g.fillStyle = '#9a8f7c'; g.fillRect(0, 0, w, 11);
            g.fillStyle = '#f6f1e6'; g.fillRect(0, 1, w, 8);
            g.fillStyle = '#ffffff'; g.fillRect(0, 2, w, 2);
            g.fillStyle = '#9a8f7c'; g.fillRect(0, h - 10, w, 10);
            g.fillStyle = '#ebe4d4'; g.fillRect(0, h - 9, w, 7);
            for (var i = 0; i < 6; i++) {
                var x = i * (w / 6) + w / 12 - 3;
                g.fillStyle = '#9a8f7c'; g.fillRect(x - 1, 10, 8, h - 20);
                g.fillStyle = '#f3eee2'; g.fillRect(x, 10, 6, h - 20);
                g.fillStyle = '#fffdf6'; g.fillRect(x + 1, 10, 2, h - 20);
                g.fillStyle = '#d8d0bf'; g.fillRect(x - 1, h * 0.45, 8, 4);
            }
        });
    }

    function layerWinTex(ext) {
        var nm = ext ? 'lwin_ext' : 'lwin_in';
        return procTex(nm, 128, 128, DD.Gfx.layerWindow(ext));
    }

    function texFence() {
        return procTex('fence', 256, 256, function (g, w, h) {
            g.clearRect(0, 0, w, h);
            g.scale(w / 128, h / 128); w = 128; h = 128;
            // 가로대 2개
            function rail(y) {
                g.fillStyle = '#2b2f36'; g.fillRect(0, y - 1, w, 10);
                g.fillStyle = '#e9edf2'; g.fillRect(0, y, w, 8);
                g.fillStyle = '#c4cbd6'; g.fillRect(0, y + 6, w, 2);
            }
            rail(74); rail(106);
            // 말뚝 4개 (끝이 뾰족)
            for (var i = 0; i < 4; i++) {
                var x = i * 32 + 6, pw = 20, top = 46;
                g.fillStyle = '#2b2f36';
                g.beginPath(); g.moveTo(x - 1, h); g.lineTo(x - 1, top + 9); g.lineTo(x + pw / 2, top - 2); g.lineTo(x + pw + 1, top + 9); g.lineTo(x + pw + 1, h); g.closePath(); g.fill();
                var gr = g.createLinearGradient(x, 0, x + pw, 0);
                gr.addColorStop(0, '#ffffff'); gr.addColorStop(0.7, '#e8ecf1'); gr.addColorStop(1, '#b9c2cf');
                g.fillStyle = gr;
                g.beginPath(); g.moveTo(x + 1, h); g.lineTo(x + 1, top + 10); g.lineTo(x + pw / 2, top + 1); g.lineTo(x + pw - 1, top + 10); g.lineTo(x + pw - 1, h); g.closePath(); g.fill();
                g.fillStyle = 'rgba(120,130,145,0.55)'; g.fillRect(x + pw - 5, top + 10, 3, h - top - 10);
                g.fillStyle = '#6b7380'; g.fillRect(x + pw / 2 - 1, 78, 2, 2); g.fillRect(x + pw / 2 - 1, 110, 2, 2);
            }
        });
    }

    function texWindow() {
        return procTex('window', 256, 256, function (g, w, h) {
            g.clearRect(0, 0, w, h);
            g.scale(w / 128, h / 128); w = 128; h = 128;
            var wood = DD.Assets.get('tex_wood');
            // 액자틀
            g.save();
            g.beginPath(); g.rect(0, 0, w, h); g.rect(14, 14, w - 28, h - 28); g.clip('evenodd');
            try { g.drawImage(wood, 0, 0, w, h); } catch (e) { g.fillStyle = '#8a5a2b'; g.fillRect(0, 0, w, h); }
            g.fillStyle = 'rgba(70,40,15,0.35)'; g.fillRect(0, 0, w, h);
            g.restore();
            g.strokeStyle = '#3a2410'; g.lineWidth = 3; g.strokeRect(1.5, 1.5, w - 3, h - 3); g.strokeRect(13.5, 13.5, w - 27, h - 27);
            // 유리 (반투명)
            var gr = g.createLinearGradient(0, 14, 0, h - 14);
            gr.addColorStop(0, 'rgba(150,200,240,0.30)'); gr.addColorStop(1, 'rgba(70,110,160,0.22)');
            g.fillStyle = gr; g.fillRect(15, 15, w - 30, h - 30);
            g.strokeStyle = 'rgba(255,255,255,0.28)'; g.lineWidth = 2;
            g.beginPath(); g.moveTo(24, 50); g.lineTo(46, 24); g.moveTo(30, 58); g.lineTo(54, 30); g.stroke();
            g.beginPath(); g.moveTo(74, 104); g.lineTo(98, 78); g.stroke();
            // 창살 십자
            g.fillStyle = '#5a3a1a'; g.fillRect(w / 2 - 4, 14, 8, h - 28); g.fillRect(14, h / 2 - 4, w - 28, 8);
            g.fillStyle = '#7a5230'; g.fillRect(w / 2 - 2, 14, 3, h - 28); g.fillRect(14, h / 2 - 2, w - 28, 3);
            // 창턱
            g.fillStyle = '#4a2e14'; g.fillRect(0, h - 10, w, 10);
        });
    }


    function texBarricade() {
        return procTex('barricade', 128, 128, function (g, w, h) {
            g.clearRect(0, 0, w, h);
            var wood = DD.Assets.get('tex_wood');
            function plank(x, y, len, ang, wd) {
                g.save(); g.translate(x, y); g.rotate(ang);
                g.fillStyle = '#2a1708'; g.fillRect(-len / 2 - 2, -wd / 2 - 2, len + 4, wd + 4);
                try { g.drawImage(wood, 0, 0, 120, 30, -len / 2, -wd / 2, len, wd); } catch (e) { g.fillStyle = '#9a6a3a'; g.fillRect(-len / 2, -wd / 2, len, wd); }
                g.fillStyle = 'rgba(110,60,20,0.35)'; g.fillRect(-len / 2, -wd / 2, len, wd);
                g.fillStyle = 'rgba(255,230,190,0.35)'; g.fillRect(-len / 2, -wd / 2, len, 3);
                g.fillStyle = '#c9c9c9'; g.fillRect(-len / 2 + 6, -2, 4, 4); g.fillRect(len / 2 - 10, -2, 4, 4);
                g.restore();
            }
            plank(64, 34, 140, -0.08, 22);
            plank(64, 96, 140, 0.06, 22);
            plank(64, 64, 170, 0.78, 20);
        });
    }

    function crackMasks() {
        if (procCache.cracks) return procCache.cracks;
        var out = [];
        var seed = 7;
        function rnd() { seed = (seed * 16807) % 2147483647; return (seed & 0xffff) / 65536; }
        var cnv = canvasOf(128, 128), g = cnv.getContext('2d');
        g.clearRect(0, 0, 128, 128);
        g.strokeStyle = '#000'; g.lineCap = 'round';
        for (var lvl = 1; lvl <= 3; lvl++) {
            var n = lvl === 1 ? 3 : (lvl === 2 ? 4 : 6);
            for (var k = 0; k < n; k++) {
                var x = 20 + rnd() * 88, y = 10 + rnd() * 100;
                g.lineWidth = lvl === 3 ? 1.6 : 1.1;
                g.beginPath(); g.moveTo(x, y);
                var a = rnd() * TAU;
                for (var s = 0; s < 7; s++) {
                    a += (rnd() - 0.5) * 1.4;
                    x += Math.cos(a) * 9; y += Math.sin(a) * 9;
                    g.lineTo(x, y);
                    if (rnd() < 0.3) { g.moveTo(x, y); }
                }
                g.stroke();
            }
            if (lvl === 3) {
                // 구멍
                for (var hcount = 0; hcount < 3; hcount++) {
                    var hx = 25 + rnd() * 78, hy = 25 + rnd() * 78, hs = 0.55;
                    g.fillStyle = '#000';
                    g.beginPath();
                    for (var p = 0; p < 9; p++) {
                        var aa = p / 9 * TAU, rr = (6 + rnd() * 7) * hs;
                        if (p === 0) g.moveTo(hx + Math.cos(aa) * rr, hy + Math.sin(aa) * rr); else g.lineTo(hx + Math.cos(aa) * rr, hy + Math.sin(aa) * rr);
                    }
                    g.closePath(); g.fill();
                }
            }
            var d = pixelsOfCanvas(cnv), m = new Uint8Array(128 * 128);
            for (var i = 0; i < m.length; i++) m[i] = d[i] >>> 24;
            out[lvl] = m;
        }
        procCache.cracks = out;
        return out;
    }

    function texCeiling() {
        return procTex('ceiling', 128, 128, function (g, w, h) {
            var img = DD.Assets && DD.Assets.get ? DD.Assets.get('tex_ceiling') : null;
            try { g.drawImage(img, 0, 0, w, h); } catch (e) { g.fillStyle = '#efe8d6'; g.fillRect(0, 0, w, h); }
            // 가장자리 들보 (칸 경계마다)
            g.fillStyle = '#6b4526'; g.fillRect(0, 0, w, 7); g.fillRect(0, 0, 7, h);
            g.fillStyle = '#8a5d35'; g.fillRect(0, 1, w, 3); g.fillRect(1, 0, 3, h);
            g.fillStyle = 'rgba(0,0,0,0.18)'; g.fillRect(7, 7, w - 7, 4); g.fillRect(7, 7, 4, h - 7);
            // 가운데 조명
            var gr = g.createRadialGradient(68, 68, 2, 68, 68, 26);
            gr.addColorStop(0, '#fffbe6'); gr.addColorStop(0.35, '#ffe9a8'); gr.addColorStop(1, 'rgba(255,233,168,0)');
            g.fillStyle = gr; g.fillRect(36, 36, 64, 64);
            g.fillStyle = '#d8d2c2'; g.beginPath(); g.arc(68, 68, 9, 0, TAU); g.fill();
            g.fillStyle = '#fffdf2'; g.beginPath(); g.arc(68, 68, 6, 0, TAU); g.fill();
        }, true);
    }

    function texInterior() {
        return procTex('iwall', 128, 128, function (g, w, h) {
            g.fillStyle = '#e9dcc0'; g.fillRect(0, 0, w, h);
            for (var i = 0; i < 8; i++) { g.fillStyle = i % 2 ? '#e2d2b2' : '#efe3c8'; g.fillRect(i * 16, 0, 16, h); }
            g.fillStyle = 'rgba(160,120,80,0.25)';
            for (var y = 10; y < 90; y += 20) for (var x = 4; x < w; x += 16) { g.beginPath(); g.arc(x + 4, y + ((x / 16) % 2) * 10, 2, 0, TAU); g.fill(); }
            g.fillStyle = '#7a5532'; g.fillRect(0, 96, w, 32);
            g.fillStyle = '#946a42'; g.fillRect(0, 98, w, 4);
            g.fillStyle = '#5a3c20'; g.fillRect(0, 124, w, 4);
        }, true);
    }

    function texTree() {
        return procTex('tree', 128, 128, function (g, w, h) {
            g.fillStyle = '#1f4d23'; g.fillRect(0, 0, w, h);
            for (var i = 0; i < 70; i++) {
                var x = (i * 37) % w, y = (i * 53) % h;
                g.fillStyle = i % 3 ? '#2f6e2f' : '#3f8a3a';
                g.beginPath(); g.arc(x, y, 10, 0, TAU); g.fill();
            }
        }, true);
    }

    function sprRubble() {
        return procSpr('rubble', 128, 64, function (g, w, h) {
            g.clearRect(0, 0, w, h);
            var cols = ['#7b5a3a', '#94704a', '#5e4128', '#a37b52', '#6f6a62', '#8c867c'];
            var seed = 3;
            function rnd() { seed = (seed * 16807) % 2147483647; return (seed & 0xffff) / 65536; }
            g.fillStyle = 'rgba(40,30,20,0.9)';
            g.beginPath(); g.ellipse(64, 58, 60, 7, 0, 0, TAU); g.fill();
            for (var i = 0; i < 26; i++) {
                var x = 10 + rnd() * 108, y = 30 + rnd() * 28, bw = 10 + rnd() * 26, bh = 5 + rnd() * 7;
                y = Math.min(y, 60 - bh / 2) - Math.max(0, 24 - Math.abs(x - 64) * 0.4) * rnd();
                g.save(); g.translate(x, y); g.rotate((rnd() - 0.5) * 1.6);
                g.fillStyle = '#21160c'; g.fillRect(-bw / 2 - 1, -bh / 2 - 1, bw + 2, bh + 2);
                g.fillStyle = cols[(rnd() * cols.length) | 0]; g.fillRect(-bw / 2, -bh / 2, bw, bh);
                g.fillStyle = 'rgba(255,255,255,0.18)'; g.fillRect(-bw / 2, -bh / 2, bw, 2);
                g.restore();
            }
        });
    }

    function sprLampGlow() {
        return procSpr('flare', 64, 64, function (g, w, h) {
            var gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
            gr.addColorStop(0, 'rgba(255,255,240,1)'); gr.addColorStop(0.25, 'rgba(255,220,140,0.85)'); gr.addColorStop(1, 'rgba(255,180,80,0)');
            g.fillStyle = gr; g.fillRect(0, 0, w, h);
        });
    }

    // ------------------------------------------------------------------
    // 하늘 (360° 파노라마, 가로로 끊김 없이 이어짐)
    // ------------------------------------------------------------------
    function wrapDraw(g, x, fn) { fn(x); fn(x - SKY_W); fn(x + SKY_W); }

    function periodicNoise(x, seeds) {
        var v = 0;
        for (var i = 0; i < seeds.length; i++) v += Math.sin(x * TAU * seeds[i][0] / SKY_W + seeds[i][1]) * seeds[i][2];
        return v;
    }

    function drawSkyline(g, color, baseY, amp, roofs) {
        g.fillStyle = color;
        g.beginPath(); g.moveTo(0, SKY_H);
        var seeds = [[3, 0.4, 0.5], [7, 1.3, 0.3], [13, 2.1, 0.2], [29, 0.7, 0.12], [61, 2.9, 0.06]];
        for (var x = 0; x <= SKY_W; x += 4) {
            var n = periodicNoise(x, seeds);
            g.lineTo(x, baseY - amp * (0.55 + n));
        }
        g.lineTo(SKY_W, SKY_H); g.closePath(); g.fill();
        if (roofs) {
            // 먼 집 지붕 실루엣
            for (var i = 0; i < 26; i++) {
                var hx = (i * 157 + (i * i * 37) % 90) % SKY_W, hw = 40 + (i * 23) % 50, hh = 16 + (i * 13) % 20;
                wrapDraw(g, hx, function (xx) {
                    g.fillRect(xx, baseY - hh, hw, hh + 40);
                    g.beginPath(); g.moveTo(xx - 6, baseY - hh); g.lineTo(xx + hw / 2, baseY - hh - 16); g.lineTo(xx + hw + 6, baseY - hh); g.closePath(); g.fill();
                });
                if (roofs === 'lit' && i % 2 === 0) {
                    g.fillStyle = 'rgba(255,214,120,0.9)';
                    wrapDraw(g, hx, function (xx) { g.fillRect(xx + 8, baseY - hh + 6, 5, 5); if (hw > 60) g.fillRect(xx + hw - 16, baseY - hh + 6, 5, 5); });
                    g.fillStyle = color;
                }
            }
        }
    }

    function buildSkyNight() {
        var c = canvasOf(SKY_W, SKY_H), g = c.getContext('2d');
        var gr = g.createLinearGradient(0, 0, 0, SKY_H);
        gr.addColorStop(0, '#04061a'); gr.addColorStop(0.55, '#121a44'); gr.addColorStop(0.92, '#26315f'); gr.addColorStop(1, '#2a3566');
        g.fillStyle = gr; g.fillRect(0, 0, SKY_W, SKY_H);
        var seed = 11;
        function rnd() { seed = (seed * 16807) % 2147483647; return (seed & 0xffff) / 65536; }
        for (var i = 0; i < 900; i++) {
            var sx = rnd() * SKY_W, sy = rnd() * SKY_H * 0.9, b = rnd();
            g.fillStyle = 'rgba(255,255,' + (220 + (b * 35 | 0)) + ',' + (0.35 + b * 0.65) + ')';
            g.fillRect(sx | 0, sy | 0, b > 0.93 ? 2 : 1, b > 0.93 ? 2 : 1);
        }
        // 달 (부드러운 빛무리)
        var mxp = SKY_W * 0.12, myp = 150, mr = 26;
        wrapDraw(g, mxp, function (x) {
            var halo = g.createRadialGradient(x, myp, mr * 0.9, x, myp, mr * 3.2);
            halo.addColorStop(0, 'rgba(255,250,215,0.32)'); halo.addColorStop(0.5, 'rgba(220,225,255,0.08)'); halo.addColorStop(1, 'rgba(200,210,255,0)');
            g.fillStyle = halo; g.beginPath(); g.arc(x, myp, mr * 3.2, 0, TAU); g.fill();
            var body = g.createRadialGradient(x - 8, myp - 8, 4, x, myp, mr);
            body.addColorStop(0, '#fffbe8'); body.addColorStop(1, '#f1e2a6');
            g.fillStyle = body; g.beginPath(); g.arc(x, myp, mr, 0, TAU); g.fill();
            g.fillStyle = 'rgba(200,180,120,0.35)';
            g.beginPath(); g.arc(x + 9, myp - 6, 6, 0, TAU); g.fill();
            g.beginPath(); g.arc(x - 10, myp + 9, 4, 0, TAU); g.fill();
            g.beginPath(); g.arc(x + 4, myp + 13, 3, 0, TAU); g.fill();
        });
        // 얇은 구름
        for (var k = 0; k < 10; k++) {
            var cx = (k * 397 + 900) % SKY_W, cy = 120 + (k * 37) % 130, cw = 260 + (k * 53) % 220;
            wrapDraw(g, cx, function (x) {
                g.save(); g.translate(x, cy); g.scale(1, 0.12);
                var cg = g.createRadialGradient(0, 0, 0, 0, 0, cw / 2);
                cg.addColorStop(0, 'rgba(70,82,135,0.55)'); cg.addColorStop(1, 'rgba(70,82,135,0)');
                g.fillStyle = cg; g.beginPath(); g.arc(0, 0, cw / 2, 0, TAU); g.fill(); g.restore();
            });
        }
        drawSkyline(g, '#141b3a', SKY_H - 14, 18, false);
        drawSkyline(g, '#0b1028', SKY_H - 4, 12, 'lit');
        return pixelsOfCanvas(c);
    }

    function buildSkyDay() {
        var c = canvasOf(SKY_W, SKY_H), g = c.getContext('2d');
        var gr = g.createLinearGradient(0, 0, 0, SKY_H);
        gr.addColorStop(0, '#3f97e8'); gr.addColorStop(0.6, '#86c4f5'); gr.addColorStop(1, '#cfe7fb');
        g.fillStyle = gr; g.fillRect(0, 0, SKY_W, SKY_H);
        // 해
        var sx = SKY_W * 0.62, sy = 130;
        wrapDraw(g, sx, function (x) {
            var halo = g.createRadialGradient(x, sy, 10, x, sy, 120);
            halo.addColorStop(0, 'rgba(255,250,210,0.85)'); halo.addColorStop(1, 'rgba(255,250,210,0)');
            g.fillStyle = halo; g.beginPath(); g.arc(x, sy, 120, 0, TAU); g.fill();
            g.fillStyle = '#fffbe0'; g.beginPath(); g.arc(x, sy, 20, 0, TAU); g.fill();
        });
        // 뭉게구름
        var seed = 5;
        function rnd() { seed = (seed * 16807) % 2147483647; return (seed & 0xffff) / 65536; }
        for (var k = 0; k < 22; k++) {
            var cx = rnd() * SKY_W, cy = 90 + rnd() * 150, s = 0.6 + rnd() * 0.9;
            wrapDraw(g, cx, function (x) {
                var blobs = [[0, 0, 26], [24, 6, 20], [-24, 6, 20], [12, -12, 18], [-10, -10, 16], [40, 12, 14], [-40, 12, 14]];
                g.fillStyle = 'rgba(160,190,220,0.55)';
                for (var b = 0; b < blobs.length; b++) { g.beginPath(); g.arc(x + blobs[b][0] * s, cy + 6 * s + blobs[b][1] * s, blobs[b][2] * s, 0, TAU); g.fill(); }
                g.fillStyle = '#ffffff';
                for (var b2 = 0; b2 < blobs.length; b2++) { g.beginPath(); g.arc(x + blobs[b2][0] * s, cy + blobs[b2][1] * s, blobs[b2][2] * s, 0, TAU); g.fill(); }
            });
        }
        drawSkyline(g, '#9cc3d8', SKY_H - 14, 20, false);
        drawSkyline(g, '#7fa9bf', SKY_H - 4, 12, true);
        return pixelsOfCanvas(c);
    }

    // ------------------------------------------------------------------
    // 초기화 / 크기
    // ------------------------------------------------------------------
    function init() {
        cv = document.getElementById('game-canvas');
        if (!cv) return;
        ctx = cv.getContext('2d', { alpha: false });   // 화면은 늘 불투명 → 합성 단계에서 섞지 않아도 됨
        resizeCanvas();
        window.addEventListener('resize', resizeCanvas);
        window.addEventListener('orientationchange', function () { setTimeout(resizeCanvas, 120); });

        DD.Bus.on('segment:hit', onSegHit);
        DD.Bus.on('segment:broken', onSegBroken);
        DD.Bus.on('heart:hit', function () { heartFlash = 0.15; addDamageIndicatorAt(heartXY()[0], heartXY()[1], true); });
        DD.Bus.on('player:down', function () { downT = 999; });
        DD.Bus.on('player:revive', function () { downT = 0; });
        DD.Bus.on('weapon:fired', function () { weaponAnim.fireT = 0.08; weaponAnim.recoil = 1; muzzleT = 0.07; });
        DD.Bus.on('weapon:switch', function () { weaponAnim.switchT = 0.3; });
        DD.Bus.on('night:start', function () { phaseT = 0; lastPhase = 'night'; });
        DD.Bus.on('day:start', function () { phaseT = 0; lastPhase = 'day'; decals.length = 0; });
        DD.Bus.on('game:over', function () { downT = 999; });
        DD.Bus.on('turret:fired', function (p) { if (p) turretFlash[p.tid] = 0.08; });
        DD.Bus.on('zombie:spawn', onZombieSpawn);
        DD.Bus.on('zombie:hit', onZombieHit);
        DD.Bus.on('zombie:killed', onZombieKilled);
        DD.Bus.on('weapon:hit', function (p) {
            if (!p || p.x == null) return;
            var hz = zombieById(p.zid), hfl = hz ? (hz.fl | 0) : 0;
            if (p.head) {
                burst(p.x, p.y, hz ? zombieHeight(hz) * 0.86 : 0.75, 7, [150, 240, 100], 1.6, 0.05, false, hfl);
            } else burst(p.x, p.y, 0.55, 3, [120, 220, 90], 1.2, 0.05, false, hfl);
        });
        DD.Bus.on('map:loaded', function () { facing = {}; });
        DD.Bus.on('boss:slam', function (p) {
            if (!p) return;
            shakeT = Math.max(shakeT, 0.45);
            burst(p.x, p.y, 0.05, 26, [110, 86, 60], 3.5, 0.08, false, p.fl | 0);
            burst(p.x, p.y, 0.1, 10, [150, 140, 120], 1.5, 0.6, true, p.fl | 0);
            decals.push({ x: p.x, y: p.y, r: Math.min(2.5, p.r || 1.5) * 0.6, t: 0, life: 4, cr: 40, cg: 30, cb: 20, a: 0.6, fl: p.fl | 0 });
        });
        DD.Bus.on('zombie:splat', function (p) {
            if (!p) return;
            burst(p.x, p.y, 0.4, 30, [150, 230, 60], 3.0, 0.08, false, p.fl | 0);
            decals.push({ x: p.x, y: p.y, r: Math.min(2, p.r || 1.2) * 0.8, t: 0, life: 6, cr: 110, cg: 200, cb: 40, a: 0.55, fl: p.fl | 0 });
        });
        DD.Bus.on('zombie:spit', function (p) { if (p) { var sz = zombieById(p.id); burst(p.x, p.y, 0.6, 5, [120, 230, 90], 1.0, 0.05, false, sz ? (sz.fl | 0) : 0); } });
        DD.Bus.on('zombie:climb', function (p) { if (p) burst(p.x, p.y, 0.1, 6, [150, 120, 90], 1.0, 0.3, true, p.fl | 0); });
        DD.Bus.on('weapon:fired', function (p) { if (p && (p.gid === 'g_rocket' || p.gid === 'g_shotgun')) shakeT = Math.max(shakeT, p.gid === 'g_rocket' ? 0.2 : 0.1); });
    }

    // 품질 단계(자동 조절, main.js): 그리는 해상도(세로) 360 → 300 → 252 → 216.
    // 캔버스 크기 자체를 줄이고 CSS 가 화면 크기로 늘린다(HEAD 와 같은 방식, 추가 복사 없음).
    // 무기·조준경은 화면 높이 비례라 크기가 그대로, 작은 글자·체력바는 조금 커지고 거칠어진다.
    // 단계 0 은 바닥·천장을 2열마다 한 번 계산(벽·스프라이트는 그대로).
    var QH = [216, 252, 300, 360];
    var qLevel = 3, halfFloor = false;
    var fullW = 640, fullH = 360;          // 최고 품질일 때의 크기
    function resizeCanvas() {
        var iw = window.innerWidth || 1280, ih = window.innerHeight || 720;
        var aspect = iw / Math.max(1, ih);
        var nh = 360;
        var nw = Math.round(nh * aspect);
        if (nw < 400) nw = 400;
        if (nw > 960) nw = 960;
        fullW = nw; fullH = nh;
        var rh = QH[qLevel] || 360;
        if (rh >= nh) setResolution(nw, nh);
        else setResolution(Math.round(nw * rh / nh), rh);
    }
    function setQuality(lv) {
        lv = Math.max(0, Math.min(QH.length - 1, lv | 0));
        if (lv === qLevel && cv && imgData) return;
        qLevel = lv;
        halfFloor = lv === 0;
        if (cv) resizeCanvas();
    }

    function calcColU() {
        for (var x = 0; x < W; x++) colU[x] = Math.atan((2 * (x + 0.5) / W - 1) * PLANE) / TAU * SKY_W;
    }
    // 저격 조준경: 시야를 zm 배 좁힘(초점거리 x zm). 판정(weapons)도 같은 FOCAL 을 씀
    function setZoom(zm) {
        ZOOM = zm;
        FOCAL = H * ZOOM;
        PLANE = W / (2 * FOCAL);
        if (colU) calcColU();
    }

    function setResolution(w, h) {
        W = w | 0; H = h | 0;
        FOCAL = H * ZOOM;
        PLANE = W / (2 * FOCAL);
        if (!cv) return;
        cv.width = W; cv.height = H;
        if (!ctx) ctx = cv.getContext('2d', { alpha: false });
        imgData = ctx.createImageData(W, H);
        buf8 = imgData.data;
        buf32 = new Uint32Array(buf8.buffer);
        buf32.fill(0xff000000);
        zpix = new Float32Array(W * H);
        wTop = new Int32Array(W); wBot = new Int32Array(W);
        zcol = new Float32Array(W);
        colU = new Float32Array(W);
        layD = new Float32Array(W * MAXL); layU = new Float32Array(W * MAXL);
        layK = new Uint8Array(W * MAXL); laySide = new Uint8Array(W * MAXL);
        layCell = new Int16Array(W * MAXL); layIn = new Uint8Array(W * MAXL); layN = new Uint8Array(W);
        calcColU();
        skyRow = new Int32Array(H);
        var half = H / 2;
        // 가로·세로 같은 각도 비율 (달이 찌그러지지 않게)
        for (var y = 0; y < H; y++) {
            var a = Math.atan((half - (y + 0.5)) / FOCAL);
            skyRow[y] = clamp((SKY_H - 1 - a * SKY_W / TAU) | 0, 0, SKY_H - 1);
        }
        ctx.imageSmoothingEnabled = false;
        tintCache = {};
    }

    // ------------------------------------------------------------------
    // 이벤트 → 효과
    // ------------------------------------------------------------------
    function segById(id) {
        var a = S.segments || [];
        for (var i = 0; i < a.length; i++) if (a[i].id === id) return a[i];
        return null;
    }
    function segCenter(seg) {
        var cx = 0, cy = 0, n = seg.cells.length || 1;
        for (var j = 0; j < seg.cells.length; j++) { cx += seg.cells[j][0] + 0.5; cy += seg.cells[j][1] + 0.5; }
        return [cx / n, cy / n];
    }
    function heartFl() { return DD.Map && DD.Map.getHeartFloor ? DD.Map.getHeartFloor() : 0; }
    function heartXY() {
        var h = DD.Map && DD.Map.getHeart ? DD.Map.getHeart() : [15, 15];
        return [h[0] + 0.5, h[1] + 0.5];
    }

    function onSegHit(p) {
        if (!p) return;
        segFlash[p.id] = 0.12;
        var seg = segById(p.id);
        if (!seg) return;
        var c = nearestSegCell(seg);
        burst(c[0], c[1], 0.5, 4, [150, 105, 60], 1.6, 0.05);
        addDamageIndicatorAt(c[0], c[1], false);
    }
    function onSegBroken(p) {
        if (!p) return;
        segFlash[p.id] = 0.2;
        var seg = segById(p.id);
        if (!seg) return;
        for (var j = 0; j < seg.cells.length; j++) {
            var cx = seg.cells[j][0] + 0.5, cy = seg.cells[j][1] + 0.5;
            burst(cx, cy, 0.5, 14, [140, 100, 60], 2.6, 0.07);
            burst(cx, cy, 0.4, 6, [170, 165, 155], 1.2, 0.5, true);
        }
        var c = segCenter(seg);
        addDamageIndicatorAt(c[0], c[1], true);
    }
    // 좀비가 때리는 칸: 좀비와 가장 가까운 구간 칸
    function nearestSegCell(seg) {
        var zs = S.zombies || [], best = null, bd = 1e9;
        for (var j = 0; j < seg.cells.length; j++) {
            var cx = seg.cells[j][0] + 0.5, cy = seg.cells[j][1] + 0.5;
            for (var i = 0; i < zs.length; i++) {
                var dx = zs[i].x - cx, dy = zs[i].y - cy, d = dx * dx + dy * dy;
                if (d < bd) { bd = d; best = [cx, cy]; }
            }
        }
        return best || segCenter(seg);
    }

    function onZombieSpawn(p) {
        if (!p) return;
        burst(p.x, p.y, 0.05, 10, [96, 72, 44], 1.4, 0.06, false, p.fl | 0);
        decals.push({ x: p.x, y: p.y, r: 0.42, t: 0, life: 3.0, cr: 50, cg: 36, cb: 22, a: 0.75, fl: p.fl | 0 });
    }
    function zombieById(id) {
        var zs = S.zombies || [];
        for (var i = 0; i < zs.length; i++) if (zs[i].id === id) return zs[i];
        return null;
    }
    function onZombieHit(p) {
        if (!p) return;
        var z = zombieById(p.id);
        if (!z) return;
        burst(z.x, z.y, zombieHeight(z) * 0.6, 4, [110, 200, 80], 1.5, 0.05, false, z.fl | 0);
    }
    function onZombieKilled(p) {
        if (!p) return;
        var big = p.type && p.type.indexOf('z_boss') === 0;
        var kf = p.fl | 0;
        burst(p.x, p.y, 0.45, big ? 40 : 18, [95, 190, 70], big ? 3.2 : 2.2, 0.07, false, kf);
        burst(p.x, p.y, 0.3, big ? 12 : 5, [190, 200, 180], 0.8, 0.4, true, kf);
        decals.push({ x: p.x, y: p.y, r: big ? 0.9 : 0.45, t: 0, life: 7, cr: 60, cg: 120, cb: 40, a: 0.7, fl: kf });
    }

    // 입자 터뜨리기: (x,y,높이z) 에서 n 개, 색, 속도, 크기; puff=연기(위로 떠오르며 커짐)
    function burst(x, y, z, n, col, spd, size, puff, fl) {
        if (parts.length > 400) return;
        for (var i = 0; i < n; i++) {
            var a = rrnd() * TAU, s = spd * (0.3 + rrnd() * 0.7);
            parts.push({
                x: x, y: y, z: z, b0: fl | 0,
                vx: Math.cos(a) * s * (puff ? 0.25 : 0.5), vy: Math.sin(a) * s * (puff ? 0.25 : 0.5),
                vz: puff ? 0.3 + rrnd() * 0.3 : 0.6 + rrnd() * s * 0.8,
                life: puff ? 0.9 + rrnd() * 0.5 : 0.45 + rrnd() * 0.4,
                t: 0, r: col[0], g: col[1], b: col[2],
                size: size * (puff ? 0.6 + rrnd() * 0.4 : 0.6 + rrnd() * 0.7),
                puff: !!puff, add: false
            });
        }
    }

    function addDamageIndicatorAt(x, y, strong) {
        var angle = Math.atan2(y - S.py, x - S.px);
        for (var k = 0; k < damageIndicators.length; k++) {
            if (Math.abs(normAng(angle - damageIndicators[k].angle)) < 0.45) {
                damageIndicators[k].time = 1.6; damageIndicators[k].angle = angle;
                damageIndicators[k].strong = damageIndicators[k].strong || strong;
                damageIndicators[k].x = x; damageIndicators[k].y = y;
                return;
            }
        }
        if (damageIndicators.length < 6) damageIndicators.push({ angle: angle, time: 1.6, strong: strong, x: x, y: y });
    }

    // ------------------------------------------------------------------
    // 갱신
    // ------------------------------------------------------------------
    function update(dt) {
        time += dt;
        phaseT += dt;
        // 게임을 막 시작한 첫 화면은 전환 효과 없이 바로 그 시간대로 (예전엔 새 게임 직후 2초쯤 밤처럼 보였다)
        if (S.phase && S.phase !== lastPhase) { phaseT = lastPhase === '' ? 999 : 0; lastPhase = S.phase; }
        weaponAnim.recoil = Math.max(0, weaponAnim.recoil - dt * 6);
        weaponAnim.fireT = Math.max(0, weaponAnim.fireT - dt);
        weaponAnim.switchT = Math.max(0, weaponAnim.switchT - dt);
        var mv = Math.sqrt((S.px - lastPX) * (S.px - lastPX) + (S.py - lastPY) * (S.py - lastPY));
        lastPX = S.px; lastPY = S.py;
        var moving = dt > 0 && mv / dt > 0.5 && mv < 1;
        weaponAnim.moveAmt = lerp(weaponAnim.moveAmt, moving ? 1 : 0, Math.min(1, dt * 8));
        weaponAnim.bob += dt * 9 * weaponAnim.moveAmt;
        muzzleT = Math.max(0, muzzleT - dt);
        shakeT = Math.max(0, shakeT - dt);
        if (S.state !== 'gameover' && S.state !== 'ending' && downT < 900) downT = Math.max(0, downT - dt);
        if (S.state === 'day' && downT > 900 && (S.hp || 0) > 0) downT = 0;
        var k;
        for (k in segFlash) { segFlash[k] -= dt; if (segFlash[k] <= 0) delete segFlash[k]; }
        for (k in turretFlash) { turretFlash[k] -= dt; if (turretFlash[k] <= 0) delete turretFlash[k]; }
        heartFlash = Math.max(0, heartFlash - dt);
        for (var i = damageIndicators.length - 1; i >= 0; i--) {
            damageIndicators[i].time -= dt;
            if (damageIndicators[i].time <= 0) damageIndicators.splice(i, 1);
        }
        var pn = 0;
        for (var p = 0; p < parts.length; p++) {
            var q = parts[p];
            q.t += dt;
            if (q.t >= q.life) continue;
            parts[pn++] = q;
            q.x += q.vx * dt; q.y += q.vy * dt; q.z += q.vz * dt;
            if (q.puff) { q.vz *= (1 - dt * 1.5); }
            else {
                q.vz -= 6 * dt;
                if (q.z < 0.02) { q.z = 0.02; q.vz = -q.vz * 0.3; q.vx *= 0.6; q.vy *= 0.6; }
            }
        }
        parts.length = pn;
        var dn = 0;
        for (var d = 0; d < decals.length; d++) {
            decals[d].t += dt;
            if (decals[d].t < decals[d].life) decals[dn++] = decals[d];
        }
        decals.length = dn;
        if (S.state === 'menu') menuCam += dt;   // 메뉴 카메라는 시뮬레이션 시간으로(화면 주사율과 무관)
        // 장식 등불 목록: 객체를 다시 쓰고, 바뀌었을 때만 lampVer 를 올린다(매 스텝 새 객체를 만들지 않음)
        var dec = S.decor || [], nl = 0;
        for (var j = 0; j < dec.length; j++) {
            if (dec[j].did !== 'd_lamp') continue;
            var lx = cpos(dec[j].x), ly = cpos(dec[j].y), L = lamps[nl];
            if (!L) { L = lamps[nl] = { x: lx, y: ly }; lampVer++; }
            else if (L.x !== lx || L.y !== ly) { L.x = lx; L.y = ly; lampVer++; }
            nl++;
        }
        if (lamps.length !== nl) { lamps.length = nl; lampVer++; }
    }

    function cpos(v) { return (v === (v | 0)) ? v + 0.5 : v; }

    // ------------------------------------------------------------------
    // 조명
    // ------------------------------------------------------------------
    function buildLUT() {
        var nt = nightT;
        var mz = muzzleT > 0 ? (muzzleT / 0.07) : 0;
        for (var i = 0; i < LUTN; i++) {
            var d = i / 16;
            // 실외
            var dayL = 1.0, dayFog = clamp((d - 11) / 26, 0, 0.6);
            var nl = 0.24 + 0.62 * Math.exp(-d * d / 26);
            var nightFog = clamp((d - 5) / 15, 0, 0.88);
            var L = lerp(dayL, nl, nt), fog = lerp(dayFog, nightFog, nt);
            var tr = lerp(1.04, 0.74, nt), tg = lerp(1.02, 0.84, nt), tb = lerp(0.97, 1.12, nt);
            var fr = lerp(198, 34, nt), fg = lerp(222, 42, nt), fb = lerp(244, 82, nt);
            var flash = mz * Math.max(0, 1 - d / 5) * 0.9;
            var o = i * 6;
            LO[o] = (L * tr + flash) * (1 - fog); LO[o + 1] = (L * tg + flash * 0.8) * (1 - fog); LO[o + 2] = (L * tb + flash * 0.45) * (1 - fog);
            LO[o + 3] = fr * fog; LO[o + 4] = fg * fog; LO[o + 5] = fb * fog;
            // 실내 (밤엔 따뜻한 전등)
            var iL = lerp(0.95, 0.86, nt), ifog = lerp(clamp((d - 14) / 30, 0, 0.3), clamp((d - 12) / 20, 0, 0.5), nt);
            var ir = lerp(1.0, 1.08, nt), ig = lerp(0.98, 0.93, nt), ib = lerp(0.94, 0.76, nt);
            LI[o] = (iL * ir + flash) * (1 - ifog); LI[o + 1] = (iL * ig + flash * 0.8) * (1 - ifog); LI[o + 2] = (iL * ib + flash * 0.45) * (1 - ifog);
            LI[o + 3] = fr * ifog; LI[o + 4] = fg * ifog; LI[o + 5] = fb * ifog;
        }
    }

    var LAMP_R = 3.8, LAMP_R2 = LAMP_R * LAMP_R;
    var LAMP_KR = 0.55, LAMP_KG = 0.42, LAMP_KB = 0.2;
    // 등불 밝기 (밤만): 0..1
    function lampAt(x, y) {
        if (nightT <= 0.01 || !lamps.length) return 0;
        var best = 0;
        for (var i = 0; i < lamps.length; i++) {
            var dx = x - lamps[i].x, dy = y - lamps[i].y, d2 = dx * dx + dy * dy;
            if (d2 < LAMP_R2) { var v = 1 - d2 / LAMP_R2; v *= v; if (v > best) best = v; }
        }
        return best * nightT;
    }

    // ------------------------------------------------------------------
    // 격자
    // ------------------------------------------------------------------
    function buildGrid() {
        var map = DD.Map;
        var segs = S.segments || [];
        ensureDesign();
        GSEG.fill(-1);
        FOOT.fill(0); UP1.fill(0); UP2.fill(0); EDGE.fill(0); BOOTH.fill(0); TBN.fill(0);
        var fp = map.footprint ? map.footprint() : null;
        FX0 = 0; FY0 = 0; FX1 = -1; FY1 = -1;
        if (fp) {
            FX0 = fp[0] + 0.5; FY0 = fp[1] + 0.5; FX1 = fp[2] + 0.5; FY1 = fp[3] + 0.5;
            for (var fy = Math.max(0, fp[1]); fy <= Math.min(GH - 1, fp[3]); fy++) {
                for (var fx = Math.max(0, fp[0]); fx <= Math.min(GW - 1, fp[2]); fx++) {
                    var fi = fy * GW + fx;
                    FOOT[fi] = 1;
                    var c1 = map.cell(fx, fy, 1), c2 = map.cell(fx, fy, 2);
                    UP1[fi] = c1 === 'O' ? 2 : c1 === 'G' ? 3 : 1; UP2[fi] = c2 === 'O' ? 2 : 1;
                    if (fx === fp[0] || fx === fp[2] || fy === fp[1] || fy === fp[3]) {
                        EDGE[fi] = 1;
                        var tb = map.thinBoxes ? map.thinBoxes(fx, fy) : null;
                        if (tb) {
                            TBN[fi] = tb.length;
                            for (var bq = 0; bq < tb.length; bq++) for (var bj = 0; bj < 4; bj++) TBX[fi * 8 + bq * 4 + bj] = tb[bq][bj];
                        }
                    }
                }
            }
            for (var by = 0; by < GH; by++) for (var bx = 0; bx < GW; bx++) { var bc = map.cell(bx, by, 1); if (bc === 'B') BOOTH[by * GW + bx] = 1; else if (bc === 'G') BOOTH[by * GW + bx] = 2; }
            // 발코니에 붙은 바깥벽 칸의 바깥 절반도 발코니 바닥(벽 판과 발코니 사이 틈 메움)
            for (var ey = 1; ey < GH - 1; ey++) for (var ex = 1; ex < GW - 1; ex++) {
                var ei = ey * GW + ex;
                if (!EDGE[ei] || BOOTH[ei]) continue;
                if (BOOTH[ei - 1] === 1 || BOOTH[ei + 1] === 1 || BOOTH[ei - GW] === 1 || BOOTH[ei + GW] === 1) BOOTH[ei] = 3;
            }
        }
        for (var s = 0; s < segs.length; s++) {
            var c = segs[s].cells || [];
            for (var j = 0; j < c.length; j++) {
                var cx = c[j][0], cy = c[j][1];
                if (cx >= 0 && cy >= 0 && cx < GW && cy < GH) GSEG[cy * GW + cx] = s;
            }
        }
        for (var y = 0; y < GH; y++) {
            for (var x = 0; x < GW; x++) {
                var ch = map.cell(x, y), k;
                switch (ch) {
                    case ',': k = K_ROAD; break;
                    case 'S': k = K_SPAWN; break;
                    case '.': k = K_GRASS; break;
                    case 'i': case 'P': k = K_FLOOR; break;
                    case 'H': k = K_HEART; break;
                    case 'W': k = K_WALL; break;
                    case 'D': k = K_DOOR; break;
                    case 'N': k = K_WIN; break;
                    case 'F': k = K_FENCE; break;
                    case 'T': k = K_TREE; break;
                    case 'I': k = K_IWALL; break;
                    case 'U': k = K_STAIRU; break;
                    default: k = K_GRASS;
                }
                var si = GSEG[y * GW + x];
                if (si >= 0 && segs[si].broken && k < 10) k = K_RUBBLE;
                var gi0 = y * GW + x;
                MG[gi0] = k === K_RUBBLE ? M_RUB : MG0[gi0];
                if (FOOT[gi0] && floorIds[VFL]) { MF[gi0] = floorIds[VFL][gi0]; MC[gi0] = ceilIds[VFL][gi0]; }
                if (VFL > 0 && FOOT[y * GW + x]) {
                    // 위층에서 보면 집 칸은 그 층의 칸
                    var uc = map.cell(x, y, VFL);
                    k = (uc === 'i' || uc === 'G') ? K_FLOOR : uc === 'O' ? K_WIN : uc === 'H' ? K_HEART : uc === 'U' ? K_STAIRU : uc === 'L' ? K_STAIRD : K_WALL;
                    GSEG[y * GW + x] = -1;
                }
                G[y * GW + x] = k;
            }
        }
    }

    function wallTexFor(k) {
        if (k === K_WALL) {
            var r = S.reinforce || 'r_wood';
            if (r === 'r_brick') return getTex('tex_brick');
            if (r === 'r_steel') return getTex('tex_steel');
            if (r === 'r_titanium') return getTex('tex_titanium');
            return getTex('tex_wood');
        }
        if (k === K_DOOR) return getTex('tex_door');
        if (k === K_IWALL) return texInterior();
        if (k === K_TREE) return texTree();
        if (k === K_FENCE) return texFence();
        if (k === K_WIN) return texWindow();
        if (k === K_STAIRU) return texStair(true, VFL + 1);
        if (k === K_STAIRD) return texStair(false, VFL - 1);
        return getTex('tex_wood');
    }

    // 계단 칸 텍스처: 어두운 계단실 + 계단 + 층 표지판 (to: 가는 층 0..2)
    function texStair(up, to) {
        var key = 'stair_' + (up ? 'u' : 'd') + to;
        return procTex(key, 128, 128, function (g, w, h) {
            var wood = DD.Assets.get('tex_wood');
            try { g.drawImage(wood, 0, 0, w, h); } catch (e) { g.fillStyle = '#8a5a2b'; g.fillRect(0, 0, w, h); }
            g.fillStyle = 'rgba(40,24,10,0.35)'; g.fillRect(0, 0, w, h);
            // 문틀 안 계단실
            var ox = 16, oy = 14, ow = w - 32, oh = h - 14;
            g.fillStyle = '#1a120c'; g.fillRect(ox, oy, ow, oh);
            var n = 7;
            for (var i = 0; i < n; i++) {
                var t = i / n;
                // 올라감: 아래(가까이)에서 위(멀리)로 좁아지는 계단 / 내려감: 아래쪽으로 꺼지는 계단
                var y0 = up ? oy + oh - (i + 1) * oh / (n + 0.5) : oy + 10 + i * (oh - 10) / (n + 0.5);
                var inset = up ? t * 18 : (1 - t) * 18;
                var lum = up ? 190 - i * 18 : 70 + i * 16;
                g.fillStyle = 'rgb(' + lum + ',' + ((lum * 0.72) | 0) + ',' + ((lum * 0.45) | 0) + ')';
                g.fillRect(ox + 6 + inset, y0, ow - 12 - inset * 2, oh / (n + 0.5) * 0.55);
                g.fillStyle = 'rgba(0,0,0,0.45)';
                g.fillRect(ox + 6 + inset, y0 + oh / (n + 0.5) * 0.55, ow - 12 - inset * 2, oh / (n + 0.5) * 0.45);
            }
            // 난간
            g.strokeStyle = '#c99a5a'; g.lineWidth = 3;
            g.beginPath();
            if (up) { g.moveTo(ox + 4, oy + oh - 4); g.lineTo(ox + 22, oy + 10); }
            else { g.moveTo(ox + 4, oy + 12); g.lineTo(ox + 22, oy + oh - 6); }
            g.stroke();
            g.strokeStyle = '#3a2410'; g.lineWidth = 3; g.strokeRect(ox - 1.5, oy - 1.5, ow + 3, oh + 3);
            // 표지판
            g.fillStyle = up ? '#ffd23f' : '#7cc6ff';
            g.fillRect(w / 2 - 34, 2, 68, 24);
            g.strokeStyle = '#000'; g.lineWidth = 2; g.strokeRect(w / 2 - 34, 2, 68, 24);
            g.fillStyle = '#1a1206';
            g.font = 'bold 17px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
            // 벽 텍스처 u 는 화면에서 좌우가 뒤집혀 찍히므로 글자를 미리 뒤집어 둔다
            g.save(); g.translate(w, 0); g.scale(-1, 1);
            g.fillText((up ? '▲ ' : '▼ ') + (to + 1) + '층', w / 2, 15);
            g.restore();
        }, true);
    }

    // ------------------------------------------------------------------
    // 재료(바닥·천장·실내 벽) 등록 + 집 꾸밈 + 빛 지도(lightmap) — 맵이 바뀔 때 한 번만 만든다
    // ------------------------------------------------------------------
    var MATS = [], MATID = {};             // id → {lv:[...]} , 이름 → id
    var MLD = [], MLW = [], MLN = [];      // id → 밉 단계별 픽셀/폭, 단계 수
    function matId(name, painter, size, isAsset) {
        var id = MATID[name];
        if (id != null) return id;
        var t = isAsset ? getTex(name) : procTex('m:' + name, size || 128, size || 128, painter, true);
        id = MATS.length; MATS.push(t); MATID[name] = id;
        MLD[id] = t.lv.map(function (l) { return l.d; }); MLW[id] = t.lv.map(function (l) { return l.w; }); MLN[id] = t.lv.length;
        return id;
    }
    // 자산(PNG)이 늦게 들어오면 바뀐 픽셀로 갱신
    function refreshAssetMats() {
        ['tex_grass', 'tex_road'].forEach(function (k) {
            var id = MATID[k]; if (id == null) return;
            var t = getTex(k);
            if (t !== MATS[id]) { MATS[id] = t; MLD[id] = t.lv.map(function (l) { return l.d; }); MLW[id] = t.lv.map(function (l) { return l.w; }); MLN[id] = t.lv.length; }
        });
    }
    function floorMatId(name) {
        if (name.indexOf('rug:') === 0) {
            var a = name.split(':');
            return matId(name, DD.Gfx.rugSlice(a[1], +a[2], +a[3], +a[4], +a[5], a[6].indexOf('rug') === 0 ? 'oak' : a[6]));
        }
        return matId('f:' + name, DD.Gfx.floor(name));
    }
    var MF = new Int16Array(GW * GH), MG = new Int16Array(GW * GH), MC = new Int16Array(GW * GH);
    var MG0 = new Int16Array(GW * GH);     // 마당 꾸밈(길·꽃밭·포치) — 부서짐 반영 전
    var M_GRASS = 0, M_ROAD = 0, M_SPAWN = 0, M_RUB = 0, M_DECK = 0;
    var houseDesign = null, designKey = '';
    var wallVar = [{}, {}, {}];            // 층별 'n'+ci → 재료 id(실내 벽)
    var floorIds = [null, null, null], ceilIds = [null, null, null];
    var housePropsList = [];
    var LMS = 8, LMW = GW * LMS;            // 빛 지도: 칸당 8 텍셀
    var LAO = null, LSH = null, LMF = null, LAMPF = null, lmfKey = -1, lampKey = '';
    var doorLamps = [];                    // 현관등 [{x,y,lx,ly}]

    function ensureDesign() {
        var map = DD.Map, fp = map.footprint ? map.footprint() : null;
        if (!fp || !DD.Gfx) return;
        var st = map.getStageIndex ? map.getStageIndex() : 0;
        var key = st + ':' + fp.join(',') + ':' + map.cell(1, 1);
        if (key === designKey) return;
        designKey = key;
        var hh = map.getHeart ? map.getHeart() : null;
        houseDesign = DD.Gfx.design(fp, GW, function (x, y, fl) { return map.cell(x, y, fl); }, map.getStairs ? map.getStairs() : [], hh, heartFl(), map.getMounts ? map.getMounts() : []);
        // 바닥·천장 재료
        for (var fl = 0; fl < 3; fl++) {
            var fm = houseDesign.floor[fl], cm = houseDesign.ceil[fl];
            var fid = new Int16Array(GW * GH), cid = new Int16Array(GW * GH);
            for (var k in fm) fid[+k] = floorMatId(fm[k]);
            for (var c in cm) { var nm = cm[c], lamp = nm.slice(-2) === '_l', base = lamp ? nm.slice(0, -2) : nm; cid[+c] = matId('c:' + nm, DD.Gfx.ceil(base, lamp)); }
            floorIds[fl] = fid; ceilIds[fl] = cid;
            var wv = {}, wsrc = houseDesign.walls[fl];
            for (var w in wsrc) wv[w] = matId('w:' + fl + ':' + wsrc[w], DD.Gfx.inWall(fl, wsrc[w]));
            wv.plain = matId('w:' + fl + ':plain', DD.Gfx.inWall(fl, 'plain'));
            wallVar[fl] = wv;
        }
        housePropsList = houseDesign.props;
        // 마당 꾸밈
        M_GRASS = matId('tex_grass', null, 256, true);
        M_ROAD = matId('tex_road', null, 256, true);
        M_SPAWN = matId('spawn', function (g, w, h) { var t = spawnTex(); g.drawImage(t.canvas, 0, 0, w, h); });
        M_RUB = matId('rubble', function (g, w, h) { var t = rubbleTex(); g.drawImage(t.canvas, 0, 0, w, h); });
        M_DECK = matId('deck', DD.Gfx.deck);
        var gv = [M_GRASS, matId('grass1', DD.Gfx.grass(1)), matId('grass2', DD.Gfx.grass(2)), matId('grass3', DD.Gfx.grass(3))];
        var mBed = matId('bed', DD.Gfx.bed), mPorch = matId('porch', DD.Gfx.porch), mPv = matId('path_v', DD.Gfx.path('v')), mPh = matId('path_h', DD.Gfx.path('h'));
        doorLamps = [];
        for (var y = 0; y < GH; y++) for (var x = 0; x < GW; x++) {
            var ch = map.cell(x, y), i = y * GW + x;
            if (ch === ',') MG0[i] = M_ROAD; else if (ch === 'S') MG0[i] = M_SPAWN;
            else { var hv = DD.Gfx.hash2(x, y, 3); MG0[i] = hv < 0.72 ? gv[0] : hv < 0.84 ? gv[1] : hv < 0.93 ? gv[2] : gv[3]; }
        }
        var yard = function (x, y) { var c = map.cell(x, y); return c === '.'; };
        // 집 둘레 꽃밭
        for (var bx = fp[0] - 1; bx <= fp[2] + 1; bx++) for (var by = fp[1] - 1; by <= fp[3] + 1; by++) {
            if (bx >= fp[0] && bx <= fp[2] && by >= fp[1] && by <= fp[3]) continue;
            if (yard(bx, by)) MG0[by * GW + bx] = mBed;
        }
        // 현관 포치 + 디딤돌 길
        for (var dx = fp[0]; dx <= fp[2]; dx++) {
            [[fp[1], -1], [fp[3], 1]].forEach(function (e) {
                if (map.cell(dx, e[0]) !== 'D') return;
                var py = e[0] + e[1];
                if (yard(dx, py)) MG0[py * GW + dx] = mPorch;
                doorLamps.push({ x: dx + 0.5, y: e[0] + 0.5 + e[1] * 0.12, side: e[1] });
                for (var s = 2; s < 9; s++) { var yy = e[0] + e[1] * s; if (!yard(dx, yy)) break; MG0[yy * GW + dx] = mPv; }
            });
        }
        for (var dy = fp[1]; dy <= fp[3]; dy++) {
            [[fp[0], -1], [fp[2], 1]].forEach(function (e) {
                if (map.cell(e[0], dy) !== 'D') return;
                var px = e[0] + e[1];
                if (yard(px, dy)) MG0[dy * GW + px] = mPorch;
                doorLamps.push({ x: e[0] + 0.5 + e[1] * 0.12, y: dy + 0.5, side: e[1] * 2 });
                for (var s = 2; s < 9; s++) { var xx = e[0] + e[1] * s; if (!yard(xx, dy)) break; MG0[dy * GW + xx] = mPh; }
            });
        }
        buildLightmap(fp);
        lmfKey = -1; lampKey = '';
    }

    // 빛 지도: 구석 그늘(AO) + 해 그림자(집·지붕·발코니·나무·울타리) + 실내 천장등 웅덩이
    var SUN_X = -0.62, SUN_Y = -0.78, SUN_TAN = 0.95;       // 해 쪽 방향(가로) · 높이 기울기
    function buildLightmap(fp) {
        var map = DD.Map, N = LMW * LMW;
        LAO = new Float32Array(N); LSH = new Float32Array(N); LMF = new Float32Array(N); LAMPF = new Float32Array(N);
        var x0 = fp[0] + 0.5, y0 = fp[1] + 0.5, x1 = fp[2] + 0.5, y1 = fp[3] + 0.5, T = 0.1;
        var occ = new Float32Array(GW * GH), tree = new Uint8Array(GW * GH), booth = new Uint8Array(GW * GH);
        for (var cy = 0; cy < GH; cy++) for (var cx = 0; cx < GW; cx++) {
            var c = map.cell(cx, cy), i = cy * GW + cx;
            if (c === 'T') { occ[i] = 1; tree[i] = 1; } else if (c === 'F') occ[i] = 0.45;
            var u = map.cell(cx, cy, 1); if (u === 'B') booth[i] = 1;
        }
        var ix0 = x0 + T, iy0 = y0 + T, ix1 = x1 - T, iy1 = y1 - T;
        function solidOut(px, py) {   // 마당 쪽에서 본 막힘
            if (px >= x0 - T && px <= x1 + T && py >= y0 - T && py <= y1 + T) return 1;
            var qx = Math.floor(px), qy = Math.floor(py);
            if (qx < 0 || qy < 0 || qx >= GW || qy >= GH) return 0;
            return occ[qy * GW + qx];
        }
        var dirs = 12, rads = [0.22, 0.45, 0.8];
        var lampsIn = [];
        var ixc0 = fp[0] + 1, iyc0 = fp[1] + 1;
        for (var ly = fp[1] + 1; ly < fp[3]; ly++) for (var lx = fp[0] + 1; lx < fp[2]; lx++) if ((lx - ixc0) % 3 === 1 && (ly - iyc0) % 3 === 1) lampsIn.push([lx + 0.5, ly + 0.5]);
        var EAVE_H = 3.0 + 0.09, RK = 0.8, OV = 0.32;
        for (var ty = 0; ty < LMW; ty++) {
            for (var tx = 0; tx < LMW; tx++) {
                var px = (tx + 0.5) / LMS, py = (ty + 0.5) / LMS, o = ty * LMW + tx;
                var inside = px > x0 && px < x1 && py > y0 && py < y1;
                var occSum = 0, n = 0;
                if (inside) {
                    for (var a = 0; a < dirs; a++) {
                        var ca = Math.cos(a / dirs * TAU), sa = Math.sin(a / dirs * TAU);
                        for (var r = 0; r < rads.length; r++) { var sx = px + ca * rads[r], sy = py + sa * rads[r]; occSum += (sx < ix0 || sx > ix1 || sy < iy0 || sy > iy1) ? (1 - r * 0.25) : 0; n++; }
                    }
                    var ao = 1 - 0.75 * occSum / n;
                    var pool = 0;
                    for (var li = 0; li < lampsIn.length; li++) { var ddx = px - lampsIn[li][0], ddy = py - lampsIn[li][1], d2 = ddx * ddx + ddy * ddy; if (d2 < 4) pool = Math.max(pool, (1 - d2 / 4) * (1 - d2 / 4)); }
                    LAO[o] = ao * (0.9 + 0.22 * pool);
                    LSH[o] = 1;
                } else {
                    for (var a2 = 0; a2 < dirs; a2++) {
                        var cb = Math.cos(a2 / dirs * TAU), sb = Math.sin(a2 / dirs * TAU);
                        for (var r2 = 0; r2 < rads.length; r2++) { occSum += solidOut(px + cb * rads[r2], py + sb * rads[r2]) * (1 - r2 * 0.25); n++; }
                    }
                    LAO[o] = 1 - 0.7 * occSum / n;
                    // 해 그림자: 해 쪽으로 걸어가며 높이 비교
                    var sh = 0;
                    for (var t = 0.06; t < 7.5 && sh < 1; t += 0.06) {
                        var qx = px + SUN_X * t, qy = py + SUN_Y * t, h = t * SUN_TAN;
                        if (qx > x0 - OV && qx < x1 + OV && qy > y0 - OV && qy < y1 + OV) {
                            var dd = Math.min(qx - (x0 - OV), (x1 + OV) - qx, qy - (y0 - OV), (y1 + OV) - qy);
                            var inWall = qx >= x0 - T && qx <= x1 + T && qy >= y0 - T && qy <= y1 + T;
                            var top = EAVE_H + RK * dd, bot = inWall ? 0 : 3.0;
                            if (h <= top && h >= bot) { sh = 1; break; }
                        }
                        var gx = Math.floor(qx), gy = Math.floor(qy);
                        if (gx < 0 || gy < 0 || gx >= GW || gy >= GH) break;
                        var gi = gy * GW + gx;
                        if (tree[gi] && h < 1.5) { sh = 1; break; }
                        if (booth[gi] && h > 0.95 && h < 1.36) { sh = 1; break; }
                        if (occ[gi] && !tree[gi] && h < 0.85) sh = Math.max(sh, 0.45);
                    }
                    LSH[o] = 1 - sh;
                }
            }
        }
        // 부드럽게(상자 흐림 2번)
        var tmp = new Float32Array(N);
        for (var pass = 0; pass < 2; pass++) {
            for (var yy = 0; yy < LMW; yy++) for (var xx = 0; xx < LMW; xx++) {
                var s = 0, m = 0;
                for (var oy = -1; oy <= 1; oy++) for (var ox = -1; ox <= 1; ox++) { var X = xx + ox, Y = yy + oy; if (X < 0 || Y < 0 || X >= LMW || Y >= LMW) continue; s += LSH[Y * LMW + X]; m++; }
                tmp[yy * LMW + xx] = s / m;
            }
            LSH.set(tmp);
        }
    }
    // 낮/밤 섞인 곱셈 지도 (nightT 가 바뀔 때만 다시 계산)
    function ensureLMF() {
        var q = Math.round(nightT * 16);
        if (q === lmfKey || !LAO) return;
        lmfKey = q;
        var nt = q / 16, shK = 0.45 * (1 - nt);
        for (var i = 0; i < LMF.length; i++) LMF[i] = LAO[i] * (1 - (1 - LSH[i]) * shK);
    }
    // 등불 지도(장식 등불 + 현관등) — 등불이 바뀔 때만
    function ensureLampMap() {
        if (!LAMPF) return;
        var key = lampVer * 1000 + doorLamps.length;
        if (key === lampKey) return;
        lampKey = key;
        LAMPF.fill(0);
        var all = lamps.map(function (l) { return [l.x, l.y, LAMP_R, 1]; }).concat(doorLamps.map(function (d) { return [d.x + (d.side === 2 ? 0.6 : d.side === -2 ? -0.6 : 0), d.y + (d.side === 1 ? 0.6 : d.side === -1 ? -0.6 : 0), 2.8, 1.1]; }));
        for (var k = 0; k < all.length; k++) {
            var L = all[k], R = L[2], R2 = R * R;
            var tx0 = Math.max(0, Math.floor((L[0] - R) * LMS)), tx1 = Math.min(LMW - 1, Math.ceil((L[0] + R) * LMS));
            var ty0 = Math.max(0, Math.floor((L[1] - R) * LMS)), ty1 = Math.min(LMW - 1, Math.ceil((L[1] + R) * LMS));
            for (var ty = ty0; ty <= ty1; ty++) for (var tx = tx0; tx <= tx1; tx++) {
                var dx = (tx + 0.5) / LMS - L[0], dy = (ty + 0.5) / LMS - L[1], d2 = dx * dx + dy * dy;
                if (d2 >= R2) continue;
                var v = 1 - d2 / R2; v = v * v * L[3];
                var o = ty * LMW + tx; if (v > LAMPF[o]) LAMPF[o] = v;
            }
        }
    }

    function crackLevel(seg) {
        if (!seg || seg.broken || !seg.maxHp) return 0;
        var r = seg.hp / seg.maxHp;
        if (r < 0.25) return 3;
        if (r < 0.5) return 2;
        if (r < 0.75) return 1;
        return 0;
    }

    // ------------------------------------------------------------------
    // 그리기
    // ------------------------------------------------------------------
    var cam = { x: 0, y: 0, dir: 0, dx: 1, dy: 0, plx: 0, ply: 1 };

    function setCam(x, y, dir) {
        cam.x = x; cam.y = y; cam.dir = dir;
        cam.dx = Math.cos(dir); cam.dy = Math.sin(dir);
        cam.plx = -cam.dy * PLANE; cam.ply = cam.dx * PLANE;
    }

    function mapReady() {
        if (!DD.Map || !DD.Map.cell) return false;
        var c = DD.Map.cell(1, 1);
        return c !== '#' && c != null;
    }

    function draw() {
        if (!ctx) return;
        if (!imgData || cv.width !== W) resizeCanvas();
        warmUp();
        var st = S.state;
        if (!mapReady()) {
            ctx.fillStyle = '#0b1026'; ctx.fillRect(0, 0, W, H);
            return;
        }
        var isMenu = (st === 'menu');
        if (isMenu) {
            var a = menuCam * 0.12;
            setCam(15.5 + Math.cos(a) * 9.5, 15.5 + Math.sin(a) * 9.5, a + Math.PI + 0.35);
            nightT = 0.85;
        } else {
            setCam(S.px, S.py, S.dir || 0);
            var fade = clamp(phaseT / 2, 0, 1);
            nightT = (S.phase === 'night') ? fade : 1 - fade;
            if (lastPhase === '' ) nightT = S.phase === 'night' ? 1 : 0;
        }

        VFL = isMenu ? 0 : Math.max(0, Math.min(2, S.floor | 0));
        POSZ = VFL + 0.5;
        var zm = (isMenu || (st !== 'day' && st !== 'night')) ? 1 : Math.max(1, +S.zoom || 1);
        if (zm !== ZOOM) setZoom(zm);
        var pitch = isMenu ? 0 : clamp(+S.pitch || 0, VFL > 0 ? -PITCH_MIN_UP : -PITCH_MAX, PITCH_MAX);
        HOR = Math.round(H / 2 + Math.tan(pitch) * FOCAL);

        PF = window.__rprof; pt = PF ? performance.now() : 0;
        buildGrid(); buildLUT(); pmark('grid');
        castWalls(); pmark('walls');
        drawFloorCeil(); pmark('floor');
        drawRoof(); pmark('roof');
        drawLayers(); pmark('layers');
        drawDecalsAndShadows(); pmark('decals');
        drawSprites(isMenu); pmark('sprites');
        drawParticles(); pmark('parts');

        var vm = (DD.Weapons && DD.Weapons.getViewModel) ? safeVM() : null;
        var shake = Math.max((vm && vm.shake) ? vm.shake : 0, Math.min(1, shakeT * 2.2));
        var sx = shake ? Math.round((rrnd() * 2 - 1) * shake * 3) : 0;
        var sy = shake ? Math.round((rrnd() * 2 - 1) * shake * 3) : 0;
        ctx.putImageData(imgData, sx, sy);
        pmark('put');
        drawOverlays(st, isMenu, vm);
        pmark('over');
    }
    var PF = null, pt = 0;
    function pmark(n) { if (PF) { var t = performance.now(); PF[n] = (PF[n] || 0) + t - pt; pt = t; } }

    function drawOverlays(st, isMenu, vm) {
        if (isMenu) { drawVignette(0.55); return; }
        drawHpBars();
        drawVignette(0.25 + 0.3 * nightT);
        if (st === 'gameover' || st === 'ending') {
            ctx.fillStyle = st === 'gameover' ? 'rgba(60,0,0,0.45)' : 'rgba(0,0,0,0.35)';
            ctx.fillRect(0, 0, W, H);
            return;
        }
        if (ZOOM > 1.01) drawScope();
        else drawWeapon(vm);
        // UI(DOM)가 가장자리 방향 화살표를 그리면 캔버스 쐐기는 생략(중복 방지)
        if (!(DD.UI && DD.UI.ownsMinimap)) drawDamageIndicators();
        else if (damageIndicators.length) drawEdgeGlow();
        if (DD.Weapons && DD.Weapons.drawOverlay) {
            try { DD.Weapons.drawOverlay(ctx, W, H); } catch (e) { logOnce(e); }
        }
        if (downT > 0) {
            ctx.fillStyle = 'rgba(70,70,80,0.5)';
            ctx.fillRect(0, 0, W, H);
        }
        if (!(DD.UI && DD.UI.ownsMinimap)) {
            drawMinimap();
            drawGuideArrow();
        }
    }

    // 조준경 화면: 둥근 시야 밖은 검게, 가는 십자선 + 눈금, 가운데 점
    function drawScope() {
        var cx = W / 2, cy = H / 2, r = H * 0.46;
        ctx.save();
        ctx.fillStyle = '#000';
        ctx.beginPath(); ctx.rect(0, 0, W, H); ctx.arc(cx, cy, r, 0, TAU, true); ctx.fill();
        var gr = ctx.createRadialGradient(cx, cy, r * 0.78, cx, cy, r);
        gr.addColorStop(0, 'rgba(0,0,0,0)'); gr.addColorStop(1, 'rgba(0,0,0,0.75)');
        ctx.fillStyle = gr; ctx.beginPath(); ctx.arc(cx, cy, r, 0, TAU); ctx.fill();
        ctx.strokeStyle = 'rgba(10,10,10,0.95)'; ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(cx - r, cy + 0.5); ctx.lineTo(cx - 6, cy + 0.5); ctx.moveTo(cx + 6, cy + 0.5); ctx.lineTo(cx + r, cy + 0.5);
        ctx.moveTo(cx + 0.5, cy - r); ctx.lineTo(cx + 0.5, cy - 6); ctx.moveTo(cx + 0.5, cy + 6); ctx.lineTo(cx + 0.5, cy + r);
        ctx.stroke();
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(cx - r, cy + 0.5); ctx.lineTo(cx - r * 0.55, cy + 0.5); ctx.moveTo(cx + r * 0.55, cy + 0.5); ctx.lineTo(cx + r, cy + 0.5);
        ctx.moveTo(cx + 0.5, cy + r * 0.55); ctx.lineTo(cx + 0.5, cy + r);
        ctx.stroke();
        ctx.lineWidth = 1;
        for (var i = 1; i <= 4; i++) {
            var m = i * r * 0.1;
            ctx.beginPath(); ctx.moveTo(cx - 3, cy + m + 0.5); ctx.lineTo(cx + 4, cy + m + 0.5); ctx.stroke();
        }
        ctx.fillStyle = '#ff3b30';
        ctx.fillRect(cx - 1, cy - 1, 2, 2);
        ctx.strokeStyle = 'rgba(255,255,255,0.18)'; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.arc(cx, cy, r - 1, 0, TAU); ctx.stroke();
        ctx.restore();
    }

    function safeVM() { try { return DD.Weapons.getViewModel(); } catch (e) { return null; } }
    var loggedErr = false;
    function logOnce(e) { if (!loggedErr) { loggedErr = true; if (window.console) console.warn('[render overlay]', e); } }

    // 처음 몇 프레임 동안 텍스처·스프라이트를 미리 준비 (첫 밤 끊김 방지)
    function warmUp() {
        if (!warmQueue) {
            warmQueue = [];
            var zt = ['z_slow', 'z_runner', 'z_tank', 'z_splatter', 'z_remote', 'z_sparkle'];
            var bt = ['z_boss_grant', 'z_boss_demon', 'z_boss_hybrid'];
            var tt = ['t_minigun', 't_shotgun', 't_freeze', 't_rocket', 't_tesla', 't_sniper', 't_sticky'];
            ['tex_wood', 'tex_door', 'tex_grass', 'tex_road', 'tex_floor', 'tex_brick', 'tex_steel', 'tex_titanium'].forEach(function (k) { warmQueue.push(['t', k]); });
            zt.forEach(function (z) { warmQueue.push(['s', 'zombie_' + z + '_0'], ['s', 'zombie_' + z + '_1'], ['s', 'zombie_' + z + '_2'], ['s', 'zombie_' + z + '_3']); });
            warmQueue.push(['s', 'icon_heart']);
            tt.forEach(function (t) { warmQueue.push(['s', 'turret_' + t]); });
            bt.forEach(function (b) { for (var f = 0; f < 4; f++) warmQueue.push(['s', 'boss_' + b + '_' + f]); });
        }
        if (!warmQueue.length) return;
        if (!(DD.Assets && DD.Assets.isReady ? DD.Assets.isReady() : S.state !== 'loading')) return;
        var t0 = performance.now();
        while (warmQueue.length && performance.now() - t0 < 6) {
            var it = warmQueue.shift();
            var img = DD.Assets.get(it[1]);
            if (!isRealImage(img)) continue;
            if (it[0] === 't') getTex(it[1]); else getSpr(it[1]);
        }
    }

    // 바깥에서 본 2·3층 칸 텍셀: 벽 텍스처 위에 (창이면) 창틀 + 어두운/불 켜진 유리

    // ---------- 벽 (열마다 DDA) ----------
    // 집 바깥벽은 '얇은 벽': 칸 가운데의 판(두께 Map.THIN)만 그린다(모서리는 ㄱ자). 창문·뚫린 곳 위 벽도 그 판 자리.
    // 높이: 집 안에서는 그 층 벽 VFL..VFL+1, 집 밖(마당·2층 발코니)에서 본 바깥벽은 0..3.3(1층 + 2·3층 + 지붕 띠),
    //       집 밖 물체(울타리 등)는 땅 0..1. 발코니 바깥 가장자리에는 난간 층(K_RAIL).
    var hitT = 0, hitSide = 0;
    // 광선과 칸 ci 의 얇은 판 교차(가장 가까운 것). 있으면 hitT/hitSide 를 채우고 true
    function rayThinCell(ci, px, py, rdx, rdy) {
        var n = TBN[ci], best = -1, bs = 0;
        for (var b = 0; b < n; b++) {
            var o = ci * 8 + b * 4;
            var x0 = TBX[o], y0 = TBX[o + 1], x1 = TBX[o + 2], y1 = TBX[o + 3];
            var t0 = -1e9, t1 = 1e9, s0 = 0, a, c, q;
            if (Math.abs(rdx) < 1e-9) { if (px < x0 || px > x1) continue; }
            else { a = (x0 - px) / rdx; c = (x1 - px) / rdx; if (a > c) { q = a; a = c; c = q; } if (a > t0) { t0 = a; s0 = 0; } if (c < t1) t1 = c; }
            if (Math.abs(rdy) < 1e-9) { if (py < y0 || py > y1) continue; }
            else { a = (y0 - py) / rdy; c = (y1 - py) / rdy; if (a > c) { q = a; a = c; c = q; } if (a > t0) { t0 = a; s0 = 1; } if (c < t1) t1 = c; }
            if (t0 < 0 || t1 < t0) continue;
            if (best < 0 || t0 < best) { best = t0; bs = s0; }
        }
        if (best < 0) return false;
        hitT = best; hitSide = bs;
        return true;
    }
    // 바깥벽 칸 가운데 선(창문·뚫린 곳 위 벽 판)과의 교차 거리. 범위 밖이면 -1
    function rayMidPlane(ci, px, py, rdx, rdy, dIn, dOut) {
        var cx = ci % GW, cy = (ci / GW) | 0, t;
        var horiz = (cy + 0.5 === FY0 || cy + 0.5 === FY1);
        if (horiz) { if (Math.abs(rdy) < 1e-9) return -1; t = (cy + 0.5 - py) / rdy; hitSide = 1; }
        else { if (Math.abs(rdx) < 1e-9) return -1; t = (cx + 0.5 - px) / rdx; hitSide = 0; }
        if (t < dIn - 1e-6 || t > dOut + 1e-6 || t < 0.02) return -1;
        return t;
    }

    function castWalls() {
        var px = cam.x, py = cam.y;
        var half = HOR;
        var segs = S.segments || [];
        var cracks = null;
        var barT = null;
        var mapX0 = Math.floor(px), mapY0 = Math.floor(py);
        var inB0 = mapX0 >= 0 && mapY0 >= 0 && mapX0 < GW && mapY0 < GH;
        var startCi = inB0 ? mapY0 * GW + mapX0 : -1;
        var startK = inB0 ? G[startCi] : K_OUT;
        camIn = inThin(px, py);

        for (var x = 0; x < W; x++) {
            var camX = 2 * (x + 0.5) / W - 1;
            var rdx = cam.dx + cam.plx * camX, rdy = cam.dy + cam.ply * camX;
            var mapX = mapX0, mapY = mapY0;
            var ddx = Math.abs(1 / (rdx || 1e-9)), ddy = Math.abs(1 / (rdy || 1e-9));
            var stepX, stepY, sdx, sdy;
            if (rdx < 0) { stepX = -1; sdx = (px - mapX) * ddx; } else { stepX = 1; sdx = (mapX + 1 - px) * ddx; }
            if (rdy < 0) { stepY = -1; sdy = (py - mapY) * ddy; } else { stepY = 1; sdy = (mapY + 1 - py) * ddy; }
            var side = 0, hitK = 0, perp = MAXD, prevK = startK, prevCi = startCi, nL = 0, hitCell = -1, guard = 0;
            var ci = startCi, k = startK, d = 0, thinHit = false;
            // 시작 칸(얇은 벽 칸 안쪽 절반에 서 있을 때)도 검사
            var first = inB0;
            while (guard++ < 96) {
                if (!first) {
                    if (sdx < sdy) { sdx += ddx; mapX += stepX; side = 0; } else { sdy += ddy; mapY += stepY; side = 1; }
                    d = side === 0 ? sdx - ddx : sdy - ddy;
                    if (d > MAXD) break;
                    if (mapX < 0 || mapY < 0 || mapX >= GW || mapY >= GH) {
                        if ((mapX < 0 && stepX < 0) || (mapX >= GW && stepX > 0) || (mapY < 0 && stepY < 0) || (mapY >= GH && stepY > 0)) break;
                        prevK = K_OUT; prevCi = -1;
                        continue;
                    }
                    ci = mapY * GW + mapX;
                    k = G[ci];
                }
                var dOut = sdx < sdy ? sdx : sdy;   // 이 칸을 나가는 거리
                // 발코니 바깥 가장자리 난간(칸 경계)
                if (!first && nL < MAXL && prevCi >= 0 && BOOTH[prevCi] !== BOOTH[ci] && !FOOT[BOOTH[ci] ? prevCi : ci]) {
                    var lr = x * MAXL + nL;
                    layD[lr] = d; laySide[lr] = side; layK[lr] = K_RAIL; layCell[lr] = BOOTH[ci] ? ci : prevCi; layIn[lr] = 0;
                    var wr = side === 0 ? py + d * rdy : px + d * rdx;
                    wr -= Math.floor(wr);
                    if ((side === 0 && rdx > 0) || (side === 1 && rdy < 0)) wr = 1 - wr;
                    layU[lr] = wr;
                    nL++;
                }
                first = false;
                if (EDGE[ci]) {
                    // 얇은 바깥벽 칸
                    if (k === K_WIN || (VFL === 0 && k === K_RUBBLE && !camIn)) {
                        var tm = rayMidPlane(ci, px, py, rdx, rdy, d, dOut);
                        if (tm >= 0 && nL < MAXL) {
                            var lm = x * MAXL + nL;
                            layD[lm] = tm; laySide[lm] = hitSide; layK[lm] = k === K_WIN ? K_WIN : K_LINTEL; layCell[lm] = ci;
                            layIn[lm] = camIn ? 1 : 0;
                            var wm = hitSide === 0 ? py + tm * rdy : px + tm * rdx;
                            wm -= Math.floor(wm);
                            if ((hitSide === 0 && rdx > 0) || (hitSide === 1 && rdy < 0)) wm = 1 - wm;
                            layU[lm] = wm;
                            nL++;
                        }
                    } else if (k >= 10 && k !== K_FENCE && TBN[ci] && rayThinCell(ci, px, py, rdx, rdy)) {
                        hitK = k; perp = hitT; hitCell = ci; side = hitSide; thinHit = true;
                        break;
                    }
                    prevK = k; prevCi = ci;
                    continue;
                }
                if (ci === startCi && d === 0) { prevK = k; prevCi = ci; continue; }
                if (k >= 10) {
                    if (k === K_WIN || k === K_FENCE) {
                        if (nL < MAXL) {
                            var li = x * MAXL + nL;
                            layD[li] = d; laySide[li] = side; layK[li] = k; layCell[li] = ci;
                            layIn[li] = INDOOR[prevK];
                            var wx = side === 0 ? py + d * rdy : px + d * rdx;
                            wx -= Math.floor(wx);
                            if ((side === 0 && rdx > 0) || (side === 1 && rdy < 0)) wx = 1 - wx;
                            layU[li] = wx;
                            nL++;
                        }
                        prevK = k; prevCi = ci;
                        continue;
                    }
                    hitK = k; perp = d; hitCell = ci;
                    break;
                }
                prevK = k; prevCi = ci;
            }
            layN[x] = nL;
            zcol[x] = perp;
            if (!hitK) { wTop[x] = 0; wBot[x] = 0; continue; }

            var sc = FOCAL / perp;
            var house = FOOT[hitCell] === 1;
            var indoorFace = house ? camIn : INDOOR[prevK] === 1;
            // 이 벽 면이 차지하는 높이
            var zb, zt, tall = false;
            if (house && EDGE[hitCell] && !camIn && (hitK === K_WALL || hitK === K_DOOR)) { zb = 0; zt = HOUSE_TOP; tall = true; }
            else if (house) { zb = VFL; zt = VFL + 1; }
            else { zb = 0; zt = 1; }
            var top = half - (zt - POSZ) * sc, bot = half + (POSZ - zb) * sc;
            var y0 = Math.max(0, Math.ceil(top - 0.5)), y1 = Math.min(H, Math.ceil(bot - 0.5));
            wTop[x] = y0; wBot[x] = y1;
            if (y1 <= y0) continue;

            var hxw = px + perp * rdx, hyw = py + perp * rdy;
            var u = side === 0 ? hyw : hxw;
            u -= Math.floor(u);
            if ((side === 0 && rdx > 0) || (side === 1 && rdy < 0)) u = 1 - u;

            var tex;
            if (hitK === K_DOOR) tex = doorTex();
            else if (house && camIn && hitK === K_WALL) tex = inWallTex(hitCell, side, hxw, hyw);
            else if (house && hitK === K_WALL) tex = facadeTex();
            else tex = wallTexFor(hitK);
            var lvl = 0, tpp = tex.lv[0].h / sc;
            while (tpp > 1.6 && lvl < tex.lv.length - 1) { tpp *= 0.5; lvl++; }
            var T = tex.lv[lvl], td = T.d, tw = T.w, th = T.h;
            var tx = Math.min(tw - 1, (u * tw) | 0);
            var smooth = lvl === 0 && tpp < 0.6;
            var fuT = u * tw - 0.5;
            if (fuT < 0) fuT = 0; else if (fuT > tw - 1) fuT = tw - 1;
            var bx0 = fuT | 0, bx1 = bx0 + 1 < tw ? bx0 + 1 : bx0, bax = fuT - bx0;
            var up1 = 0, up2 = 0, corner = false;
            if (tall) {
                facadeCol(u, lvl);
                up1 = UP1[hitCell]; up2 = UP2[hitCell];
                // 집 모서리 세로 몰딩(코너 보드)
                if (thinHit) corner = side === 0 ? Math.min(Math.abs(hyw - FY0), Math.abs(hyw - FY1)) < 0.17 : Math.min(Math.abs(hxw - FX0), Math.abs(hxw - FX1)) < 0.17;
            }

            var di = Math.min(LUTN - 1, (perp * 16) | 0) * 6;
            var Lt = indoorFace ? LI : LO;
            var shadeSide = side === 1 ? 0.84 : 1.0;
            var lmp = lampAt(hxw - rdx * 0.02, hyw - rdy * 0.02);
            var mr = Lt[di] * shadeSide + lmp * LAMP_KR, mg = Lt[di + 1] * shadeSide + lmp * LAMP_KG, mb = Lt[di + 2] * shadeSide + lmp * LAMP_KB;
            var fr = Lt[di + 3], fg = Lt[di + 4], fb = Lt[di + 5];
            // 실내 벽 세로 구석 그늘(모서리 가까이 어둡게)
            var colAO = 1;
            if (house && camIn) {
                var dc = side === 0 ? Math.min(hyw - FY0, FY1 - hyw) : Math.min(hxw - FX0, FX1 - hxw);
                if (dc < 0.55) colAO = 0.7 + 0.3 * Math.max(0, (dc - 0.1) / 0.45);
            }
            // 밤 창 불빛(스스로 빛남) 세기
            var emK = 0.3 + 0.75 * nightT;

            var si = GSEG[hitCell], seg = si >= 0 ? segs[si] : null;
            var cl = crackLevel(seg), cm = null;
            if (cl) { if (!cracks) cracks = crackMasks(); cm = cracks[cl]; }
            var flash = seg ? (segFlash[seg.id] || 0) * 6 : 0;
            if (flash > 1) flash = 1;
            var bar = seg && seg.barricade > 0;
            var B = null;
            if (bar) { if (!barT) barT = texBarricade(); B = barT.lv[Math.min(lvl, barT.lv.length - 1)]; }
            var hsh = (hitCell * 2654435761) >>> 0;
            var cu = (((hsh & 1) ? 1 - u : u) * 127) | 0, cvo = ((hsh >>> 3) & 127);
            // 얇은 판의 옆면(두께 면)은 조금 어둡게
            var hcx = hitCell % GW + 0.5, hcy = ((hitCell / GW) | 0) + 0.5;
            var hArm = hcy === FY0 || hcy === FY1, vArm = hcx === FX0 || hcx === FX1;
            var edgeFace = thinHit && hArm !== vArm && (hArm ? side === 0 : side === 1);

            var invSc = 1 / sc;
            for (var y = y0; y < y1; y++) {
                var z = POSZ + (half - (y + 0.5)) * invSc;
                var c, ao = colAO;
                var v;
                FEM = 0;
                if (tall && z > 1.0) {
                    c = facadeUpper(z, u, up1, up2);
                } else {
                    var zr = z - zb;
                    v = 1 - zr;
                    if (v < 0) v = 0;
                    if (smooth) {
                        var fvt = v * th - 0.5; if (fvt < 0) fvt = 0; else if (fvt > th - 1) fvt = th - 1;
                        var ty0 = fvt | 0, ty1 = ty0 + 1 < th ? ty0 + 1 : ty0;
                        c = bilerpO(td, ty0 * tw, ty1 * tw, bx0, bx1, bax, fvt - ty0);
                    }
                    else c = td[Math.min(th - 1, (v * th) | 0) * tw + tx];
                    if (tall) c = facadeLower(z, c, hitK === K_DOOR);
                    if (B) {
                        var bc = B.d[Math.min(B.h - 1, (v * B.h) | 0) * B.w + Math.min(B.w - 1, (u * B.w) | 0)];
                        if ((bc >>> 24) > 120) c = bc;
                    }
                    if (cm) {
                        var ca = cm[((((v * 128) | 0) + cvo) & 127) << 7 | cu];
                        if (ca) { var kf = 1 - ca / 255 * 0.45; c = (((c & 255) * kf) | 0) | ((((c >>> 8) & 255) * kf) << 8) | ((((c >>> 16) & 255) * kf) << 16); }
                    }
                    if (zr < 0.14) ao *= 0.62 + zr * 2.7;
                    else if (indoorFace && zr > 0.92) ao *= 0.85 + (1 - zr) * 1.8;
                }
                if (corner && z < 3.0) { c = FTRIM; FEM = 0; }
                if (edgeFace) ao *= 0.8;
                var o = y * W + x;
                var lr = mr, lg = mg, lb = mb;
                if (FEM) { if (lr < emK) lr = emK; if (lg < emK * 0.92) lg = emK * 0.92; if (lb < emK * 0.8) lb = emK * 0.8; ao = 1; }
                var r = (c & 255) * lr * ao + fr, gg = ((c >>> 8) & 255) * lg * ao + fg, b = ((c >>> 16) & 255) * lb * ao + fb;
                if (flash && z < 1.0) { r += (255 - r) * flash * 0.6; gg += (230 - gg) * flash * 0.6; b += (200 - b) * flash * 0.6; }
                if (r > 255) r = 255; if (gg > 255) gg = 255; if (b > 255) b = 255;
                buf32[o] = 0xff000000 | (b << 16) | (gg << 8) | r;
                zpix[o] = perp;
            }
        }
    }

    // ---------- 바깥벽(파사드) 조립 ----------
    // 층 띠(0..1 1층, 1..2 2층, 2..3 3층): 재료 벽 + 층 사이 흰 띠 몰딩 + 1층 아래 돌 기단 + 3층 위 프리즈
    // 위층 창 칸은 창 그림(덧문·창턱·2층 화분), 밤엔 불 켜진 창(FEM=1 → 스스로 빛남)
    var FEM = 0;
    var FTRIM = 0xffe6f1f6, FTRIM_D = 0xffaebfcf, FSTONE0 = 0xff7f8288, FSTONE1 = 0xff8d9094, FSTONE_T = 0xffb4b8bc;
    var fcT = null, fcW = 0, fcH = 0, fcX = 0, fwD = null, fwL = null, fwW = 0, fwH = 0, fwX = 0, fw2D = null, fw2L = null;
    function facadeTex() {
        var r = S.reinforce || 'r_wood';
        var mat = r === 'r_brick' ? 'brick' : r === 'r_steel' ? 'steel' : r === 'r_titanium' ? 'titanium' : 'wood';
        return MATS[matId('fac:' + mat, DD.Gfx.facade(mat))];
    }
    function doorTex() { return MATS[matId('door', DD.Gfx.door)]; }
    function inWallTex(ci, side, hx, hy) {
        var face = side === 0 ? (hx < (FX0 + FX1) / 2 ? 'w' : 'e') : (hy < (FY0 + FY1) / 2 ? 'n' : 's');
        var wv = wallVar[VFL] || wallVar[0];
        var id = wv[face + ci];
        if (id == null) id = wv.plain;
        return id == null ? wallTexFor(K_WALL) : MATS[id];
    }
    // 열마다 한 번: 이 열의 재료·창 텍셀 열(u) 준비
    function facadeCol(u, lvl) {
        var ft = facadeTex(), L = ft.lv[Math.min(lvl, ft.lv.length - 1)];
        fcT = L.d; fcW = L.w; fcH = L.h; fcX = Math.min(fcW - 1, (u * fcW) | 0);
        var lit = nightT > 0.45;
        var w2 = procTex(lit ? 'xwin2L' : 'xwin2', 128, 128, DD.Gfx.extWindow(lit, true)), w3 = procTex(lit ? 'xwin3L' : 'xwin3', 128, 128, DD.Gfx.extWindow(lit, false));
        var l2 = w2.lv[Math.min(lvl, w2.lv.length - 1)], l3 = w3.lv[Math.min(lvl, w3.lv.length - 1)];
        fwD = l2.d; fw2D = l3.d; fwW = l2.w; fwH = l2.h; fwX = Math.min(fwW - 1, (u * fwW) | 0);
        fwL = lit;
    }
    function facadeUpper(z, u, up1, up2) {
        var band = z >= 2 ? 2 : 1, zz = z - band, v = 1 - zz;
        if (z > 2.9) return zz > 2.97 - band ? FTRIM_D : FTRIM;          // 처마 밑 프리즈
        if (zz < 0.045) return zz < 0.012 ? FTRIM_D : FTRIM;            // 층 사이 띠
        var c = fcT[Math.min(fcH - 1, (v * fcH) | 0) * fcW + fcX];
        var kind = band === 2 ? up2 : up1;
        if (kind === 2) {
            var wd = band === 1 ? fwD : fw2D;
            var w = wd[Math.min(fwH - 1, (v * fwH) | 0) * fwW + fwX];
            if ((w >>> 24) > 110) {
                c = w;
                if (fwL && u > 0.29 && u < 0.71 && v > 0.2 && v < 0.66) FEM = 1;
            }
        } else if (kind === 3) {
            // 발코니 출입구(열린 프랑스식 문): 흰 문틀 + 안쪽(밤엔 실내등)
            if (v < 0.08 || u < 0.1 || u > 0.9) c = FTRIM;
            else if (v < 0.12 || u < 0.14 || u > 0.86) c = FTRIM_D;
            else {
                var dr = 70 + 150 * nightT, dg = 52 + 120 * nightT, db = 40 + 50 * nightT;
                if (u < 0.3 || u > 0.7) { dr *= 0.7; dg *= 0.75; db *= 0.85; }
                c = (0xff000000 | ((db | 0) << 16) | ((dg | 0) << 8) | (dr | 0)) >>> 0;
                if (nightT > 0.3) FEM = 1;
            }
        }
        return c;
    }
    // 1층 띠 바깥면: 돌 기단 + 위쪽 띠 아래 그림자
    function facadeLower(z, c, door) {
        if (z < 0.13 && !door) {
            if (z > 0.11) return FSTONE_T;
            return ((((z * 30) | 0) + ((fcX >> 3) & 1)) & 1) ? FSTONE0 : FSTONE1;
        }
        return c;
    }

    // ---------- 바닥 / 천장 / 하늘 ----------
    // 평면 여러 장: 1층 바닥(땅) z=0, 2층 바닥·발코니 z=1, 3층 바닥 z=2, 각 층 천장 = 바로 윗층 바닥.
    // 집 안(벽 가운데 선 안쪽)만 바닥판·천장이 있고, 2층 발코니(B 칸)는 지붕 없는 z=1 판.
    // 위층: 내 층 바닥판 → (3층이면) 발코니 판 → 땅 순서로 처음 만나는 판. 벽 열 안의 행도 판이 벽보다 가까우면 그린다(픽셀 깊이).
    // 칸마다 재료 id(MF 집 바닥, MG 마당, MC 천장) + 빛 지도(LMF: 구석 그늘·해 그림자, LAMPF: 등불) 한 번 읽기.
    // 픽셀은 32비트 한 번에 씀(밝기 255 넘으면 자름).
    var RD = [], RW = [], RD0 = [], RW0 = [], RDB = [], RWB = [];
    function rowMips(dst, dstW, wpp, lim) {
        // wpp: 이 행에서 화면 1픽셀이 덮는 세계 폭. 재료 크기마다 밉 단계 고름
        var n = MATS.length;
        for (var id = 0; id < n; id++) {
            var w0 = MLW[id][0], l = 0, tt = wpp * w0, nl = MLN[id];
            while (tt > lim && l < nl - 1) { tt *= 0.5; l++; }
            dst[id] = MLD[id][l]; dstW[id] = MLW[id][l];
        }
    }
    function drawFloorCeil() {
        var half = HOR;
        var px = cam.x, py = cam.y;
        var up = VFL > 0;
        refreshAssetMats();
        ensureLMF(); ensureLampMap();
        var lmf = LMF, lampF = LAMPF, LW = LMW, LS = LMS;
        var sky = getSky();
        var skyN = sky.n, skyD = sky.d, skyMix = sky.mix;
        var skyU0 = ((cam.dir / TAU) * SKY_W) % SKY_W; if (skyU0 < 0) skyU0 += SKY_W;
        var dirX = cam.dx, dirY = cam.dy, plX = cam.plx, plY = cam.ply;
        var lampsOn = nightT > 0.01 && (lamps.length > 0 || doorLamps.length > 0);
        var lampK = nightT;
        var fx0 = FX0, fy0 = FY0, fx1 = FX1, fy1 = FY1;
        var mDeck = M_DECK, mGrass = M_GRASS;
        var b32 = buf32, zp = zpix;
        var lastWpp = -1, lastWppG = -1, lastWppB = -1;
        var hf = halfFloor, lastX = -2;   // 품질 0: 홀수 열은 왼쪽 이웃 값을 그대로 씀

        for (var y = 0; y < H; y++) {
            var isFloor = y >= half;
            var dy = isFloor ? (y + 0.5 - half) : (half - (y + 0.5));
            var rowDist = (isFloor ? (POSZ - VFL) : (VFL + 1 - POSZ)) * FOCAL / dy;
            var stepX = rowDist * 2 * plX / W, stepY = rowDist * 2 * plY / W;
            var wx = px + rowDist * (dirX - plX) + stepX * 0.5, wy = py + rowDist * (dirY - plY) + stepY * 0.5;
            var di = Math.min(LUTN - 1, (rowDist * 16) | 0) * 6;
            var oR = LO[di], oG = LO[di + 1], oB = LO[di + 2], oFr = LO[di + 3], oFg = LO[di + 4], oFb = LO[di + 5];
            var iR = LI[di], iG = LI[di + 1], iB = LI[di + 2], iFr = LI[di + 3], iFg = LI[di + 4], iFb = LI[di + 5];
            var gDist = 0, gStepX = 0, gStepY = 0, gx = 0, gy = 0, gR = 0, gG = 0, gB = 0, gFr = 0, gFg = 0, gFb = 0;
            var bDist = 0, bStepX = 0, bStepY = 0, bx = 0, by = 0, bR = 0, bG = 0, bB = 0, bFr = 0, bFg = 0, bFb = 0;
            if (up && isFloor) {
                gDist = POSZ * FOCAL / dy;
                gStepX = gDist * 2 * plX / W; gStepY = gDist * 2 * plY / W;
                gx = px + gDist * (dirX - plX) + gStepX * 0.5; gy = py + gDist * (dirY - plY) + gStepY * 0.5;
                var gdi = Math.min(LUTN - 1, (gDist * 16) | 0) * 6;
                gR = LO[gdi]; gG = LO[gdi + 1]; gB = LO[gdi + 2]; gFr = LO[gdi + 3]; gFg = LO[gdi + 4]; gFb = LO[gdi + 5];
                var wg = gDist * 2 * PLANE / W; if (Math.abs(wg - lastWppG) > lastWppG * 0.2) { rowMips(RD0, RW0, wg, 1.2); lastWppG = wg; }
                if (VFL === 2) {
                    bDist = (POSZ - 1) * FOCAL / dy;
                    bStepX = bDist * 2 * plX / W; bStepY = bDist * 2 * plY / W;
                    bx = px + bDist * (dirX - plX) + bStepX * 0.5; by = py + bDist * (dirY - plY) + bStepY * 0.5;
                    var bdi = Math.min(LUTN - 1, (bDist * 16) | 0) * 6;
                    bR = LO[bdi]; bG = LO[bdi + 1]; bB = LO[bdi + 2]; bFr = LO[bdi + 3]; bFg = LO[bdi + 4]; bFb = LO[bdi + 5];
                    var wb = bDist * 2 * PLANE / W; if (Math.abs(wb - lastWppB) > lastWppB * 0.2) { rowMips(RDB, RWB, wb, 1.3); lastWppB = wb; }
                }
            }
            var wpp = rowDist * 2 * PLANE / W;
            // 밉 단계는 거리가 20% 넘게 바뀔 때만 다시 고름(행마다 재료 수만큼 반복하지 않게)
            if (Math.abs(wpp - lastWpp) > lastWpp * 0.2 || (lastWpp > 0 && (y === half))) { rowMips(RD, RW, wpp, isFloor ? 1.2 : 1.5); lastWpp = wpp; }
            var row = y * W;
            var skyRowOff = skyRowAt(y) * SKY_W;
            lastX = -2;
            for (var x = 0; x < W; x++, wx += stepX, wy += stepY, gx += gStepX, gy += gStepY, bx += bStepX, by += bStepY) {
                var inSpan = y >= wTop[x] && y < wBot[x];
                if (inSpan && isFloor && !up) continue;   // 1층: 벽 열의 바닥 행은 늘 벽 뒤
                var p = row + x;
                if (hf && (x & 1) && lastX === x - 1 && !inSpan) { b32[p] = b32[p - 1]; zp[p] = zp[p - 1]; continue; }
                var inT = wx >= fx0 && wx <= fx1 && wy >= fy0 && wy <= fy1;
                var cx = wx >= 0 ? wx | 0 : -1, cy = wy >= 0 ? wy | 0 : -1;
                var inb = cx < GW && cy < GH && cx >= 0 && cy >= 0;
                var ci = inb ? cy * GW + cx : 0;
                var m, mr, mg, mb, fr, fg, fb, lx = wx, ly = wy, dist = rowDist, d, tw, ux, uy;
                if (isFloor) {
                    if (inT) {
                        m = MF[ci]; d = RD[m]; tw = RW[m];
                        mr = iR; mg = iG; mb = iB; fr = iFr; fg = iFg; fb = iFb;
                    } else if (!up) {
                        m = inb ? MG[ci] : mGrass; d = RD[m]; tw = RW[m];
                        mr = oR; mg = oG; mb = oB; fr = oFr; fg = oFg; fb = oFb;
                        if (!inb) { mr *= 0.82; mg *= 0.82; mb *= 0.82; }
                    } else if (VFL === 1 && inb && BOOTH[ci] !== 0) {
                        m = mDeck; d = RD[m]; tw = RW[m];
                        mr = oR * 0.92; mg = oG * 0.92; mb = oB * 0.92; fr = oFr; fg = oFg; fb = oFb;
                    } else {
                        var bcx = bx >= 0 ? bx | 0 : -1, bcy = by >= 0 ? by | 0 : -1;
                        if (VFL === 2 && bcx >= 0 && bcy >= 0 && bcx < GW && bcy < GH && BOOTH[bcy * GW + bcx] && !(bx >= fx0 && bx <= fx1 && by >= fy0 && by <= fy1)) {
                            // 3층에서 내려다본 2층 발코니
                            m = mDeck; d = RDB[m]; tw = RWB[m];
                            mr = bR * 0.92; mg = bG * 0.92; mb = bB * 0.92; fr = bFr; fg = bFg; fb = bFb;
                            lx = bx; ly = by; dist = bDist;
                        } else {
                            // 아래 마당(땅)
                            var gcx = gx >= 0 ? gx | 0 : -1, gcy = gy >= 0 ? gy | 0 : -1;
                            var gin = gcx >= 0 && gcy >= 0 && gcx < GW && gcy < GH;
                            m = gin ? MG[gcy * GW + gcx] : mGrass; d = RD0[m]; tw = RW0[m];
                            mr = gR; mg = gG; mb = gB; fr = gFr; fg = gFg; fb = gFb;
                            if (!gin) { mr *= 0.82; mg *= 0.82; mb *= 0.82; }
                            lx = gx; ly = gy; dist = gDist;
                        }
                    }
                } else if (inT) {
                    m = MC[ci]; d = RD[m]; tw = RW[m];
                    if (camIn) { mr = iR; mg = iG; mb = iB; fr = iFr; fg = iFg; fb = iFb; }
                    else { mr = oR; mg = oG; mb = oB; fr = oFr; fg = oFg; fb = oFb; }
                } else if (VFL === 0 && inb && BOOTH[ci] !== 0) {
                    // 발코니 밑면
                    m = mDeck; d = RD[m]; tw = RW[m];
                    mr = oR * 0.55; mg = oG * 0.52; mb = oB * 0.5; fr = oFr; fg = oFg; fb = oFb;
                } else {
                    if (inSpan) continue;   // 하늘은 벽 뒤
                    var su = ((skyU0 + colU[x]) | 0) & (SKY_W - 1);
                    var sc2 = skyN[skyRowOff + su];
                    if (skyMix > 0 && skyMix < 1) {
                        var sd = skyD[skyRowOff + su], sm1 = 1 - skyMix;
                        b32[p] = 0xff000000 | ((((sc2 >>> 16) & 255) * skyMix + ((sd >>> 16) & 255) * sm1) << 16) | ((((sc2 >>> 8) & 255) * skyMix + ((sd >>> 8) & 255) * sm1) << 8) | ((sc2 & 255) * skyMix + (sd & 255) * sm1);
                    } else {
                        b32[p] = (skyMix <= 0 ? skyD[skyRowOff + su] : sc2) | 0xff000000;
                    }
                    zp[p] = 1e9;
                    lastX = x;
                    continue;
                }
                if (inSpan && dist >= zp[p]) continue;   // 벽이 더 가까움
                ux = lx - Math.floor(lx); uy = ly - Math.floor(ly);
                var c = d[((uy * tw) | 0) * tw + ((ux * tw) | 0)];
                // 빛 지도(칸당 8텍셀)
                var lmx = (lx * LS) | 0, lmy = (ly * LS) | 0;
                if (lmx >= 0 && lmy >= 0 && lmx < LW && lmy < LW) {
                    var li = lmy * LW + lmx, a = lmf[li];
                    mr *= a; mg *= a; mb *= a;
                    if (lampsOn) { var lp = lampF[li]; if (lp) { lp *= lampK; mr += lp * LAMP_KR; mg += lp * LAMP_KG; mb += lp * LAMP_KB; } }
                }
                var r = (c & 255) * mr + fr, g = ((c >>> 8) & 255) * mg + fg, b = ((c >>> 16) & 255) * mb + fb;
                if (r > 255) r = 255; if (g > 255) g = 255; if (b > 255) b = 255;
                b32[p] = 0xff000000 | (b << 16) | (g << 8) | r;
                zp[p] = dist;
                lastX = x;
            }
        }
    }

    // ---------- 지붕 (모임지붕, 열마다 해석적 광선 교차) ----------
    // 지붕 덩어리 = 처마 밑면(z=EAVE) 위, 경사면 z = EAVE+FASCIA + K·(사각형 가장자리까지 안쪽 거리) 아래.
    // 경사면 4장은 직선 제약이라 광선 z(t)=POSZ+s·t 와의 교차 구간이 t 에 대한 일차 부등식 몇 개로 끝난다.
    // 들어가는 점을 막는 제약이 무엇이냐로 면을 고름: 처마 밑면 / 앞 처마 띠(홈통) / 경사면 i.
    // 면마다 해·달 방향으로 램버트 음영(프레임당 4개 값). 픽셀 깊이로 벽·스프라이트와 가림 처리.
    var ROOF_OV = 0.32, ROOF_EAVE = 3.0, ROOF_FAS = 0.09, ROOF_K = 0.8;
    var roofSh = new Float32Array(4);
    function drawRoof() {
        if (camIn || FX1 < FX0) return;
        var px = cam.x, py = cam.y, half = HOR;
        var rx0 = FX0 - ROOF_OV, rx1 = FX1 + ROOF_OV, ry0 = FY0 - ROOF_OV, ry1 = FY1 + ROOF_OV;
        var E = ROOF_EAVE + ROOF_FAS, K = ROOF_K, ez = ROOF_EAVE - POSZ;
        if (ez <= 0) return;
        var shT = procTex('shingles', 128, 128, DD.Gfx.shingles, true), soT = procTex('soffit', 64, 64, DD.Gfx.soffit, true);
        // 면 음영: 법선 (-K,0,1),(K,0,1),(0,-K,1),(0,K,1) 정규화 · 빛
        var nz = 1 / Math.sqrt(1 + K * K), nk = K * nz;
        var sLx = SUN_X * 0.6, sLy = SUN_Y * 0.6, sLz = 0.8;          // 해(낮)
        var mLx = 0.6, mLy = 0.5, mLz = 0.62;                          // 달(밤)
        var nxs = [-nk, nk, 0, 0], nys = [0, 0, -nk, nk];
        for (var f = 0; f < 4; f++) {
            var dd = Math.max(0, nxs[f] * sLx + nys[f] * sLy + nz * sLz), dn = Math.max(0, nxs[f] * mLx + nys[f] * mLy + nz * mLz);
            roofSh[f] = lerp(0.5 + 0.62 * dd, 0.62 + 0.45 * dn, nightT);
        }
        var soffitSh = 0.62, fasC = FTRIM, gutC = FTRIM_D;
        for (var x = 0; x < W; x++) {
            var camX = 2 * (x + 0.5) / W - 1;
            var rdx = cam.dx + cam.plx * camX, rdy = cam.dy + cam.ply * camX;
            var tA = 0.05, tB = MAXD, t1, t2, q;
            if (Math.abs(rdx) < 1e-9) { if (px < rx0 || px > rx1) continue; }
            else { t1 = (rx0 - px) / rdx; t2 = (rx1 - px) / rdx; if (t1 > t2) { q = t1; t1 = t2; t2 = q; } if (t1 > tA) tA = t1; if (t2 < tB) tB = t2; }
            if (Math.abs(rdy) < 1e-9) { if (py < ry0 || py > ry1) continue; }
            else { t1 = (ry0 - py) / rdy; t2 = (ry1 - py) / rdy; if (t1 > t2) { q = t1; t1 = t2; t2 = q; } if (t1 > tA) tA = t1; if (t2 < tB) tB = t2; }
            if (tB <= tA) continue;
            // 가장자리까지 안쪽 거리 d_i(t) = a_i + b_i·t
            var a0 = px - rx0, b0 = rdx, a1 = rx1 - px, b1 = -rdx, a2 = py - ry0, b2 = rdy, a3 = ry1 - py, b3 = -rdy;
            var c0 = E + K * a0 - POSZ, c1 = E + K * a1 - POSZ, c2 = E + K * a2 - POSZ, c3 = E + K * a3 - POSZ;
            var k0 = K * b0, k1 = K * b1, k2 = K * b2, k3 = K * b3;
            var yStart = Math.min(H - 1, Math.floor(half - ez / tB * FOCAL));
            if (yStart < 0) continue;
            var hit = false;
            for (var y = yStart; y >= 0; y--) {
                var s = (half - (y + 0.5)) / FOCAL;
                if (s <= 0) continue;
                var lo = tA, which = -1, hi = tB, ts = ez / s;
                if (ts > lo) { lo = ts; which = 4; }
                var qq = s - k0; if (qq > 1e-9) { t1 = c0 / qq; if (t1 < hi) hi = t1; } else if (qq < -1e-9) { t1 = c0 / qq; if (t1 > lo) { lo = t1; which = 0; } } else if (c0 < 0) hi = -1;
                qq = s - k1; if (qq > 1e-9) { t1 = c1 / qq; if (t1 < hi) hi = t1; } else if (qq < -1e-9) { t1 = c1 / qq; if (t1 > lo) { lo = t1; which = 1; } } else if (c1 < 0) hi = -1;
                qq = s - k2; if (qq > 1e-9) { t1 = c2 / qq; if (t1 < hi) hi = t1; } else if (qq < -1e-9) { t1 = c2 / qq; if (t1 > lo) { lo = t1; which = 2; } } else if (c2 < 0) hi = -1;
                qq = s - k3; if (qq > 1e-9) { t1 = c3 / qq; if (t1 < hi) hi = t1; } else if (qq < -1e-9) { t1 = c3 / qq; if (t1 > lo) { lo = t1; which = 3; } } else if (c3 < 0) hi = -1;
                if (lo > hi) { if (hit) break; continue; }
                hit = true;
                var p = y * W + x, t = lo;
                if (t >= zpix[p]) continue;
                var hx = px + rdx * t, hy = py + rdy * t, c, shd;
                if (which === 4) {
                    var sl = soT.lv[t > 6 ? 1 : 0];
                    c = sl.d[(((hy - Math.floor(hy)) * sl.h) | 0) * sl.w + (((hx - Math.floor(hx)) * sl.w) | 0)];
                    shd = soffitSh;
                } else if (which < 0) {
                    var zf = POSZ + s * t - ROOF_EAVE;           // 처마 앞 띠: 위는 홈통(진한 선)
                    c = zf > ROOF_FAS * 0.7 ? gutC : fasC; shd = 0.95;
                } else {
                    var dIn = which === 0 ? a0 + b0 * t : which === 1 ? a1 + b1 * t : which === 2 ? a2 + b2 * t : a3 + b3 * t;
                    var al = which < 2 ? hy : hx;
                    var lvT = t > 9 ? 2 : t > 4.5 ? 1 : 0, L = shT.lv[lvT];
                    var vv = dIn * 1.12; vv -= Math.floor(vv); var uu = al - Math.floor(al);
                    c = L.d[((vv * L.h) | 0) * L.w + ((uu * L.w) | 0)];
                    shd = roofSh[which];
                    if (dIn < 0.06) shd *= 0.8;                  // 처마 끝 그림자 선
                }
                var di = Math.min(LUTN - 1, (t * 16) | 0) * 6;
                var mr = LO[di] * shd, mg = LO[di + 1] * shd, mb = LO[di + 2] * shd;
                var r = (c & 255) * mr + LO[di + 3], g = ((c >>> 8) & 255) * mg + LO[di + 4], b = ((c >>> 16) & 255) * mb + LO[di + 5];
                if (r > 255) r = 255; if (g > 255) g = 255; if (b > 255) b = 255;
                buf32[p] = 0xff000000 | (b << 16) | (g << 8) | r;
                zpix[p] = t;
            }
        }
    }

    function rubbleTex() {
        return procTex('rubfloor', 128, 128, function (g, w, h) {
            try { g.drawImage(DD.Assets.get('tex_road'), 0, 0, w, h); } catch (e) { g.fillStyle = '#666'; g.fillRect(0, 0, w, h); }
            g.fillStyle = 'rgba(90,60,30,0.55)'; g.fillRect(0, 0, w, h);
            for (var i = 0; i < 40; i++) { g.fillStyle = i % 2 ? 'rgba(60,40,20,0.6)' : 'rgba(170,130,90,0.5)'; g.fillRect((i * 29) % w, (i * 47) % h, 6 + i % 7, 3 + i % 4); }
        }, true);
    }
    function spawnTex() {
        return procTex('spawnfloor', 128, 128, function (g, w, h) {
            try { g.drawImage(DD.Assets.get('tex_road'), 0, 0, w, h); } catch (e) { g.fillStyle = '#666'; g.fillRect(0, 0, w, h); }
            // 무덤 흙더미 + 맨홀 느낌
            var gr = g.createRadialGradient(64, 64, 6, 64, 64, 56);
            gr.addColorStop(0, '#2a1a0e'); gr.addColorStop(0.6, '#4a3220'); gr.addColorStop(1, 'rgba(74,50,32,0)');
            g.fillStyle = gr; g.beginPath(); g.arc(64, 64, 56, 0, TAU); g.fill();
            g.strokeStyle = 'rgba(120,200,90,0.55)'; g.lineWidth = 3;
            g.beginPath(); g.moveTo(40, 60); g.lineTo(58, 70); g.lineTo(80, 52); g.lineTo(92, 74); g.stroke();
        }, true);
    }

    // 하늘 텍스처 행: 이 화면 행이 보는 위 각도. 파노라마 위끝(약 28°)보다 높으면
    // 맨 위 띠(별이 있는 짙은 하늘)를 위아래로 되풀이해 이어 붙인다.
    var SKY_TOPBAND = 110;
    function skyRowAt(y) {
        var a = Math.atan((HOR - (y + 0.5)) / FOCAL);
        var r = (SKY_H - 1 - a * SKY_W / TAU) | 0;
        if (r >= SKY_H) return SKY_H - 1;
        if (r < 0) {
            var q = (-r) % (SKY_TOPBAND * 2);
            r = q < SKY_TOPBAND ? q : SKY_TOPBAND * 2 - 1 - q;
        }
        return r;
    }

    function getSky() {
        var mix = nightT;
        if (!skyNight && mix > 0) skyNight = buildSkyNight();
        if (!skyDay && mix < 1) skyDay = buildSkyDay();
        return { n: skyNight || skyDay, d: skyDay || skyNight, mix: skyNight ? (skyDay ? mix : 1) : 0 };
    }

    // ---------- 반투명 층 (울타리, 창문) : 먼 것부터 ----------
    // 높이: 울타리 땅 0..1 / 창문: 위층이면 그 층, 1층 안쪽 면 0..1, 1층 바깥 면은 0..3.3(위는 2·3층 벽, 불투명)
    //       뚫린 벽 위(LINTEL): 1..3.3 만
    function drawLayers() {
        var half = HOR;
        var segs = S.segments || [];
        var fence = texFence(), winIn = layerWinTex(false), winEx = layerWinTex(true);
        var cracks = null, barT = null;
        var emK = 0.3 + 0.75 * nightT;
        for (var x = 0; x < W; x++) {
            var n = layN[x];
            if (!n) continue;
            for (var li = n - 1; li >= 0; li--) {
                var i = x * MAXL + li;
                var perp = layD[i];
                if (perp >= zcol[x]) continue;
                var k = layK[i];
                var sc = FOCAL / perp;
                var indoorFace = layIn[i] === 1;
                var ci = layCell[i];
                var zb = 0, zt = 1, tall = false;
                if (k === K_LINTEL) { zb = 1; zt = HOUSE_TOP; tall = true; }
                else if (k === K_RAIL) { zb = 1; zt = 1 + RAIL_H; }
                else if (k === K_WIN && FOOT[ci]) {
                    if (!camIn) { zt = HOUSE_TOP; tall = true; }
                    else { zb = VFL; zt = VFL + 1; }
                }
                var top = half - (zt - POSZ) * sc, bot = half + (POSZ - zb) * sc;
                var y0 = Math.max(0, Math.ceil(top - 0.5)), y1 = Math.min(H, Math.ceil(bot - 0.5));
                if (y1 <= y0) continue;
                var tex = k === K_FENCE ? fence : k === K_RAIL ? texRail() : (indoorFace || camIn) ? winIn : winEx;
                var lvl = 0, tpp = tex.lv[0].h / sc;
                while (tpp > 1.6 && lvl < tex.lv.length - 1) { tpp *= 0.5; lvl++; }
                var T = tex.lv[lvl], td = T.d, tw = T.w, th = T.h;
                var u = layU[i];
                var tx = Math.min(tw - 1, (u * tw) | 0);
                var smooth = lvl === 0 && tpp < 0.6 && k !== K_RAIL;
                var fuT = u * tw - 0.5;
                var up1 = 0, up2 = 0;
                if (tall) {
                    facadeCol(u, lvl);
                    up1 = UP1[ci]; up2 = UP2[ci];
                }
                var di = Math.min(LUTN - 1, (perp * 16) | 0) * 6;
                var Lt = indoorFace ? LI : LO;
                var sh = laySide[i] === 1 ? 0.86 : 1;
                var lmp = lampAt((ci % GW) + 0.5, ((ci / GW) | 0) + 0.5);
                var mr = Lt[di] * sh + lmp * LAMP_KR, mg = Lt[di + 1] * sh + lmp * LAMP_KG, mb = Lt[di + 2] * sh + lmp * LAMP_KB;
                var fr = Lt[di + 3], fg = Lt[di + 4], fb = Lt[di + 5];
                var si = GSEG[ci], seg = si >= 0 ? segs[si] : null;
                var cl = crackLevel(seg), cm = null;
                if (cl) { if (!cracks) cracks = crackMasks(); cm = cracks[cl]; }
                var flash = seg ? Math.min(1, (segFlash[seg.id] || 0) * 6) : 0;
                var B = null;
                if (seg && seg.barricade > 0) { if (!barT) barT = texBarricade(); B = barT.lv[Math.min(lvl, barT.lv.length - 1)]; }
                var hsh = (ci * 2654435761) >>> 0;
                var cu = (((hsh & 1) ? 1 - u : u) * 127) | 0, cvo = ((hsh >>> 3) & 127);
                var invSc = 1 / sc;
                for (var y = y0; y < y1; y++) {
                    var p = y * W + x;
                    if (zpix[p] <= perp) continue;
                    var z = POSZ + (half - (y + 0.5)) * invSc;
                    var c, a, zr = z - zb;
                    FEM = 0;
                    if (tall && z > 1.0) {
                        c = facadeUpper(z, u, up1, up2); a = 255;
                    } else {
                        if (k === K_LINTEL) continue;
                        var v = 1 - zr; if (v < 0) v = 0;
                        c = smooth ? bilerp(td, tw, th, fuT, v * th - 0.5, false) : td[Math.min(th - 1, (v * th) | 0) * tw + tx];
                        a = c >>> 24;
                        if (B) {
                            var bc = B.d[Math.min(B.h - 1, (v * B.h) | 0) * B.w + Math.min(B.w - 1, (u * B.w) | 0)];
                            if ((bc >>> 24) > 120) { c = bc; a = 255; }
                        }
                        if (cm && a > 0) {
                            var ca = cm[((((v * 128) | 0) + cvo) & 127) << 7 | cu];
                            if (ca) {
                                if (a < 200) { c = 0xffe8eef4; a = Math.max(a, ca); } // 유리 금 = 흰 선
                                else { var kf = 1 - ca / 255 * 0.5; c = (((c & 255) * kf) | 0) | ((((c >>> 8) & 255) * kf) << 8) | ((((c >>> 16) & 255) * kf) << 16); }
                            }
                        }
                    }
                    if (a < 8) continue;
                    var o = p << 2;
                    var lr = mr, lg = mg, lb = mb;
                    if (FEM) { if (lr < emK) lr = emK; if (lg < emK * 0.92) lg = emK * 0.92; if (lb < emK * 0.8) lb = emK * 0.8; }
                    var r = (c & 255) * lr + fr, g = ((c >>> 8) & 255) * lg + fg, b = ((c >>> 16) & 255) * lb + fb;
                    if (flash && z < 1.0) { r += (255 - r) * flash * 0.6; g += (230 - g) * flash * 0.6; b += (200 - b) * flash * 0.6; }
                    if (a >= 200) {
                        buf8[o] = r; buf8[o + 1] = g; buf8[o + 2] = b;
                        zpix[p] = perp;
                    } else {
                        var af = a / 255;
                        buf8[o] = buf8[o] * (1 - af) + r * af;
                        buf8[o + 1] = buf8[o + 1] * (1 - af) + g * af;
                        buf8[o + 2] = buf8[o + 2] * (1 - af) + b * af;
                    }
                }
            }
        }
    }

    // ---------- 투영 ----------
    var pj = { sx: 0, ty: 0, sc: 0 };
    function project(wx, wy) {
        var dx = wx - cam.x, dy = wy - cam.y;
        var inv = 1 / (cam.plx * cam.dy - cam.dx * cam.ply);
        var tX = inv * (cam.dy * dx - cam.dx * dy);
        var tY = inv * (-cam.ply * dx + cam.plx * dy);
        pj.ty = tY;
        if (tY <= 0.05) return false;
        pj.sx = W / 2 + (tX / tY) * (W / 2);
        pj.sc = FOCAL / tY;
        return true;
    }

    // ---------- 바닥 위 타원 (그림자, 잔해 자국) ----------
    function floorEllipse(wx, wy, rad, cr, cg, cb, alpha, soft, pl) {
        if (!project(wx, wy)) return;
        var tY = pj.ty;
        if (tY < 0.2) return;
        var half = HOR;
        var eh = POSZ - (pl || 0);           // 그 바닥면에서 눈까지 높이
        if (eh <= 0.05) return;
        var yNear = half + eh * FOCAL / Math.max(0.15, tY - rad);
        var yFar = half + eh * FOCAL / (tY + rad);
        var y0 = Math.max(0, Math.floor(yFar)), y1 = Math.min(H - 1, Math.ceil(yNear));
        var rx = rad * pj.sc * 1.1;
        var x0 = Math.max(0, Math.floor(pj.sx - rx)), x1 = Math.min(W - 1, Math.ceil(pj.sx + rx));
        if (x1 < x0 || y1 < y0) return;
        var plX = cam.plx, plY = cam.ply, dirX = cam.dx, dirY = cam.dy;
        var r2 = rad * rad;
        for (var y = y0; y <= y1; y++) {
            if (y + 0.5 <= half) continue;
            var rowDist = eh * FOCAL / (y + 0.5 - half);
            var stepX = rowDist * 2 * plX / W, stepY = rowDist * 2 * plY / W;
            var bx = cam.x + rowDist * (dirX - plX) + stepX * (x0 + 0.5);
            var by = cam.y + rowDist * (dirY - plY) + stepY * (x0 + 0.5);
            for (var x = x0; x <= x1; x++, bx += stepX, by += stepY) {
                var p = y * W + x;
                if (Math.abs(zpix[p] - rowDist) > 0.02) continue; // 바닥이 보이는 곳만
                var ex = bx - wx, ey = by - wy, e2 = ex * ex + ey * ey;
                if (e2 >= r2) continue;
                var a = alpha * (soft ? (1 - e2 / r2) : 1);
                var o = p << 2;
                buf8[o] = buf8[o] * (1 - a) + cr * a;
                buf8[o + 1] = buf8[o + 1] * (1 - a) + cg * a;
                buf8[o + 2] = buf8[o + 2] * (1 - a) + cb * a;
            }
        }
    }

    function drawDecalsAndShadows() {
        var i;
        for (i = 0; i < decals.length; i++) {
            var d = decals[i];
            var f = 1 - d.t / d.life;
            var lit = 0.35 + 0.65 * (1 - nightT * 0.6);
            floorEllipse(d.x, d.y, d.r * (d.cr === 50 ? 1 : (0.7 + 0.3 * Math.min(1, d.t * 3))), d.cr * lit, d.cg * lit, d.cb * lit, d.a * f, true, d.fl || 0);
        }
        var zs = S.zombies || [];
        for (i = 0; i < zs.length; i++) {
            var z = zs[i];
            var dx = z.x - cam.x, dy = z.y - cam.y;
            if (dx * dx + dy * dy > 400) continue;
            var a = 0.55;
            if (z.state === 'spawn') a *= clamp(z.spawnT || 0, 0, 1);
            if (z.state === 'dying') a *= clamp((z.dyingT || 0) / 0.5, 0, 1);
            floorEllipse(z.x, z.y, zombieRadius(z) * 0.9, 8, 10, 14, a, true, z.fl | 0);
        }
        var ts = S.turrets || [];
        for (i = 0; i < ts.length; i++) {
            if (ts[i].fl || turretElev(ts[i]) > 0.05) continue;
            floorEllipse(ts[i].x, ts[i].y, 0.42, 8, 10, 14, 0.5, true);
        }
        var h = heartXY();
        floorEllipse(h[0], h[1], 0.42, 20, 14, 10, 0.4, true, heartFl());
    }

    // ---------- 좀비 크기 ----------
    var ZH = {
        z_slow: 0.84, z_runner: 0.8, z_tank: 1.12, z_splatter: 0.88, z_remote: 0.84, z_sparkle: 0.82,
        z_boss_grant: 1.9, z_boss_demon: 1.95, z_boss_hybrid: 2.05
    };
    function zombieHeight(z) { return ZH[z && z.type] || 0.84; }
    function zombieRadius(z) { return zombieHeight(z) * 0.36; }
    // 몸통 반폭(세계 단위) — weapons.js 판정용 공개
    function zombieHalfWidth(z) {
        var key = zKey(z, 0);
        var info = sprCache[key];
        var h = zombieHeight(z);
        if (info) return h * (info.bx1 - info.bx0) / (info.by1 - info.by0) * 0.5 * 0.7;
        return h * 0.25;
    }
    function zKey(z, frame) {
        var boss = z.type && z.type.indexOf('z_boss') === 0;
        return (boss ? 'boss_' : 'zombie_') + z.type + '_' + (frame | 0);
    }

    function mountType(t) {
        var ms = DD.Map && DD.Map.getMounts ? DD.Map.getMounts() : [];
        for (var i = 0; i < ms.length; i++) if (ms[i].id === t.mountId) return ms[i].type;
        return null;
    }
    function turretElev(t) {
        if (mountType(t) === 'm_inner') return t.fl | 0;   // 실내 설치대: 그 층 바닥
        if (t.fl) return t.fl + RAIL_H;        // 2층 발코니 난간 모서리 위 터렛
        var mt = mountType(t);
        if (mt === 'm_roof' || mt === 'm_balcony') return 1.3;
        if (mt === 'm_attic') return 1.3;
        return 0;
    }
    // 지붕형 설치대는 옆 집 벽 위(지붕 끝)에 올려 그림
    var tpos = [0, 0];
    function inThin(x, y) { return x >= FX0 && x <= FX1 && y >= FY0 && y <= FY1; }
    function turretDrawPos(t) {
        tpos[0] = t.x; tpos[1] = t.y;
        if (t.fl && mountType(t) !== 'm_inner') {
            // 발코니 설치대: 발코니 끝 칸 바깥 난간 쪽
            var ms = DD.Map && DD.Map.getMounts ? DD.Map.getMounts() : [];
            for (var mi = 0; mi < ms.length; mi++) {
                if (ms[mi].id !== t.mountId) continue;
                var sd = ms[mi].side;
                var ox = sd === 'e' ? 1 : sd === 'w' ? -1 : 0, oy = sd === 's' ? 1 : sd === 'n' ? -1 : 0;
                tpos[0] = ms[mi].x + 0.5 + ox * 0.3; tpos[1] = ms[mi].y + 0.5 + oy * 0.3;
                break;
            }
            return tpos;
        }
        if (turretElev(t) <= 0) return tpos;
        var cx = Math.floor(t.x), cy = Math.floor(t.y), best = null, bd = 9;
        for (var dy = -1; dy <= 1; dy++) for (var dx = -1; dx <= 1; dx++) {
            var nx = cx + dx, ny = cy + dy;
            if (nx < 0 || ny < 0 || nx >= GW || ny >= GH) continue;
            var k = G[ny * GW + nx];
            if (k === K_WALL || k === K_DOOR || k === K_WIN) {
                var d = dx * dx + dy * dy;
                if (d < bd) { bd = d; best = [dx, dy]; }
            }
        }
        if (best) { tpos[0] = cx + 0.5 + best[0] * 0.62; tpos[1] = cy + 0.5 + best[1] * 0.62; }
        return tpos;
    }

    // ---------- 스프라이트 ----------
    var sprList = [], sprPool = [], sprN = 0;
    // 프레임마다 새 객체를 만들지 않도록 기록 객체를 다시 쓴다
    function pushSpr(t, o, d, seg) {
        var r = sprPool[sprN];
        if (!r) r = sprPool[sprN] = { t: '', o: null, d: 0, seg: null };
        sprN++;
        r.t = t; r.o = o; r.d = d; r.seg = seg || null;
        sprList.push(r);
    }
    function sprCmp(a, b) { return b.d - a.d; }
    function drawSprites(isMenu) {
        sprList.length = 0;
        sprN = 0;
        hpBars.length = 0;
        var i, z;
        var zs = S.zombies || [];
        if (isMenu) zs = menuZombies();
        for (i = 0; i < zs.length; i++) {
            z = zs[i];
            if (z.state === 'dying' && z.dyingT <= 0) continue;
            if (!project(z.x, z.y)) continue;
            if (pj.ty > MAXD) continue;
            pushSpr('z', z, pj.ty);
        }
        var ts = S.turrets || [];
        for (i = 0; i < ts.length; i++) {
            var tp0 = turretDrawPos(ts[i]);
            if (!project(tp0[0], tp0[1])) continue;
            pushSpr('t', ts[i], pj.ty);
        }
        var tr = S.traps || [];
        for (i = 0; i < tr.length; i++) {
            if (!project(cpos(tr[i].x), cpos(tr[i].y))) continue;
            pushSpr('trap', tr[i], pj.ty);
        }
        // 실내 방어(js/indoor.js): 계단 철문
        var dfs = DD.Indoor && DD.Indoor.getDefenses ? DD.Indoor.getDefenses() : [];
        for (i = 0; i < dfs.length; i++) {
            if (dfs[i].kind !== 'gate' || dfs[i].broken) continue;
            if (!project(dfs[i].x, dfs[i].y)) continue;
            pushSpr('gate', dfs[i], pj.ty);
        }
        var dc = S.decor || [];
        for (i = 0; i < dc.length; i++) {
            if (!project(cpos(dc[i].x), cpos(dc[i].y))) continue;
            pushSpr('decor', dc[i], pj.ty);
        }
        var pr = S.projectiles || [];
        for (i = 0; i < pr.length; i++) {
            if (!project(pr[i].x, pr[i].y)) continue;
            pushSpr('proj', pr[i], pj.ty);
        }
        var es = S.enemyShots || [];
        for (i = 0; i < es.length; i++) {
            if (!project(es[i].x, es[i].y)) continue;
            pushSpr('spit', es[i], pj.ty);
        }
        var h = heartXY();
        if (project(h[0], h[1])) pushSpr('heart', null, pj.ty);
        // 현관등(밤) · 집 안 구석 소품(지금 층)
        if (nightT > 0.05 && !camIn && VFL === 0) for (i = 0; i < doorLamps.length; i++) {
            var dl = doorLamps[i];
            if (project(dl.x + (dl.side === 1 ? 0.12 : dl.side === -1 ? -0.12 : 0) * 0 , dl.y + (dl.side === 1 ? 0.13 : dl.side === -1 ? -0.13 : 0))) pushSpr('dlamp', dl, pj.ty);
        }
        for (i = 0; i < housePropsList.length; i++) {
            var hp = housePropsList[i];
            if (hp.fl !== VFL) continue;
            if (project(hp.x, hp.y)) pushSpr('hprop', hp, pj.ty);
        }
        var segs = S.segments || [];
        for (i = 0; i < segs.length; i++) {
            if (!segs[i].broken) continue;
            var c = segs[i].cells;
            for (var j = 0; j < c.length; j++) {
                if (!project(c[j][0] + 0.5, c[j][1] + 0.5)) continue;
                pushSpr('rubble', c[j], pj.ty, segs[i]);
            }
        }
        sprList.sort(sprCmp);

        for (i = 0; i < sprList.length; i++) {
            var s = sprList[i];
            switch (s.t) {
                case 'z': drawZombie(s.o); break;
                case 't': drawTurret(s.o); break;
                case 'trap': drawWorldSprite(getSpr('icon_' + s.o.tid), cpos(s.o.x), cpos(s.o.y), s.o.fl | 0, 0.22, {}); break;
                case 'gate': drawGate(s.o); break;
                case 'decor': drawDecor(s.o); break;
                case 'proj': drawProjectile(s.o); break;
                case 'spit':
                    var rs = drawWorldSprite(getSpr('projectile_slime'), s.o.x, s.o.y, 0.45 + (s.o.fl | 0), 0.16, { minL: 0.9 });
                    if (rs) glow(rs.cx, rs.top + rs.h / 2, Math.max(4, rs.h), 90, 200, 60, pj.ty, 0.6);
                    break;
                case 'heart':
                    var hh = heartXY();
                    var hf = heartFlash > 0 ? heartFlash / 0.15 : 0;
                    var hr = drawWorldSprite(getSpr('icon_heart'), hh[0], hh[1], heartFl(), 0.5, { flash: hf * 0.7, fr: 255, fg: 80, fb: 80, minL: 0.4 });
                    // 금고 위치를 찾기 쉽게: 은은하게 맥박치는 금빛
                    if (hr) glow(hr.cx, hr.top + hr.h * 0.45, Math.max(8, hr.h * 1.1), 255, 205, 70, pj.ty, 0.22 + 0.12 * Math.sin(time * 3));
                    // 금고 방어 장치 감전(js/indoor.js)
                    var vz = DD.Indoor && DD.Indoor.getDefenses ? DD.Indoor.getDefenses() : null;
                    if (hr && vz) for (var vi = 0; vi < vz.length; vi++) if (vz[vi].kind === 'vault' && vz[vi].zapT > 0) glow(hr.cx, hr.top + hr.h * 0.5, Math.max(10, hr.h * 1.6), 140, 190, 255, pj.ty, Math.min(1, vz[vi].zapT * 4));
                    break;
                case 'dlamp':
                    var dlo = s.o, dsx = dlo.side === 1 ? 0.13 : dlo.side === -1 ? -0.13 : 0;
                    if (project(dlo.x, dlo.y + dsx)) {
                        var gy = HOR + (POSZ - 0.93) * pj.sc;
                        if (zpix[clamp(gy | 0, 0, H - 1) * W + clamp(pj.sx | 0, 0, W - 1)] > pj.ty - 0.3) glow(pj.sx, gy, Math.max(5, pj.sc * 0.22), 255, 200, 120, pj.ty, 0.9 * nightT);
                    }
                    break;
                case 'hprop':
                    var hk = s.o.kind, hgt2 = hk === 'lampstand' ? 0.78 : hk === 'candle' ? 0.6 : 0.5;
                    var hr2 = drawWorldSprite(procSpr('hp_' + hk, 64, 96, DD.Gfx.sprite(hk)), s.o.x, s.o.y, VFL, hgt2, { minL: 0.3 });
                    if (hr2 && hk === 'lampstand') glow(hr2.cx, hr2.top + hr2.h * 0.18, Math.max(5, hr2.h * 0.35), 255, 215, 140, pj.ty, 0.35 + 0.35 * nightT);
                    if (hr2 && hk === 'candle') glow(hr2.cx, hr2.top + hr2.h * 0.18, Math.max(4, hr2.h * 0.3), 255, 200, 110, pj.ty, 0.3 + 0.3 * nightT);
                    break;
                case 'rubble':
                    drawWorldSprite(sprRubble(), s.o[0] + 0.5, s.o[1] + 0.5, 0, 0.3, {});
                    break;
            }
        }
    }

    var menuZ = null;
    function menuZombies() {
        if (!menuZ) {
            menuZ = [];
            var types = ['z_slow', 'z_runner', 'z_tank', 'z_splatter', 'z_sparkle', 'z_remote'];
            for (var i = 0; i < 6; i++) {
                var a = i / 6 * TAU;
                menuZ.push({ id: -1 - i, type: types[i], x: 15.5 + Math.cos(a) * 6.2, y: 15.5 + Math.sin(a) * 6.2, state: 'walk', frame: i % 4, hp: 1, maxHp: 1, hitFlash: 0, spawnT: 1 });
            }
        }
        for (var j = 0; j < menuZ.length; j++) menuZ[j].frame = ((time * 4 + j) | 0) % 4;
        return menuZ;
    }

    function drawZombie(z) {
        var frame = z.frame | 0;
        if (z.state === 'attack') frame = 3;
        var info = getSpr(zKey(z, frame));
        var hgt = zombieHeight(z);
        var o = { minL: 0.5 + 0.28 * nightT, rim: nightT * 0.4, flip: false };
        var elev = 0;
        if (z.state === 'spawn') {
            var st = clamp(z.spawnT || 0, 0, 1);
            var e = 1 - Math.pow(1 - st, 2);
            elev = -(1 - e) * hgt * 1.02;
            o.wob = Math.sin(time * 40 + z.id) * (1 - st) * 0.04;
            if (rrnd() < 0.25 && st < 0.9) burst(z.x, z.y, 0.02, 1, [96, 72, 44], 1.0, 0.06, false, z.fl | 0);
        }
        if (z.alpha != null && z.alpha < 1) o.alpha = clamp(z.alpha, 0.05, 1);
        if (z.state === 'windup' || z.windupT > 0) {
            var pul = 0.5 + 0.5 * Math.sin(time * 30);
            o.flash = 0.25 + 0.35 * pul; o.fr = 255; o.fg = 40; o.fb = 30;
        }
        if (z.hitFlash > 0) { o.flash = clamp(z.hitFlash / 0.12, 0, 1) * 0.5; o.fr = 255; o.fg = 250; o.fb = 235; }
        if (z.freezeT > 0) { o.tr = 0.7; o.tg = 0.92; o.tb = 1.45; }
        else if (z.slowT > 0) { o.tr = 0.85; o.tg = 1.08; o.tb = 0.75; }
        if (z.state === 'dying') {
            var t = 1 - clamp((z.dyingT || 0) / 0.5, 0, 1);
            o.squash = 1 - 0.45 * t * t;
            o.shear = t * t * 0.9 * (z.id % 2 ? 1 : -1);
            o.alpha = (o.alpha == null ? 1 : o.alpha) * (1 - t * t);
            elev = -0.12 * t * hgt;
            o.tr = (o.tr || 1) * (1 - 0.35 * t); o.tg = (o.tg || 1) * (1 - 0.1 * t); o.tb = (o.tb || 1) * (1 - 0.35 * t);
            o.rim = 0;
        }
        // 바라보는 방향: 화면에서 옆으로 움직이는 쪽으로 (흔들림 방지 히스테리시스)
        var f = facing[z.id];
        if (!f) { f = facing[z.id] = { x: z.x, y: z.y, flip: (z.id % 2) === 0, seen: time }; }
        var mvx = z.x - f.x, mvy = z.y - f.y;
        if (z.dir != null && z.state !== 'dying') {
            var latd = Math.cos(z.dir) * cam.plx + Math.sin(z.dir) * cam.ply;
            if (latd > 0.15) f.flip = false; else if (latd < -0.15) f.flip = true;
        } else if (mvx * mvx + mvy * mvy > 0.0025) {
            var lat = mvx * cam.plx + mvy * cam.ply;
            if (lat > 0.02) f.flip = false; else if (lat < -0.02) f.flip = true;
            f.x = z.x; f.y = z.y;
        }
        f.seen = time;
        o.flip = f.flip;
        // 얇은 벽을 부수는 좀비는 판 바로 앞에 붙여 그림(칸 경계에서 멈춰 있어도 벽에 붙어 보이게)
        var zx = z.x, zy = z.y;
        if (z.state === 'attack' && z.mode === 'house' && !(z.fl | 0) && !inThin(zx, zy) && FX1 >= FX0) {
            var qx = clamp(zx, FX0, FX1), qy = clamp(zy, FY0, FY1), qd = Math.hypot(zx - qx, zy - qy);
            if (qd > 0.36 && qd < 1.0) { var qk = (qd - 0.36) / qd; zx -= (zx - qx) * qk; zy -= (zy - qy) * qk; }
        }
        // 계단을 오르는 중: 들어갈 때 살짝 올라가고 위층에선 계단에서 솟아 나옴(z.climbZ), 앞으로 조금 숙임
        if (z.climb) { elev += z.climbZ || 0; if (!o.shear) o.shear = (o.flip ? -0.12 : 0.12); }
        var shown = drawWorldSprite(info, zx, zy, elev + (z.fl | 0), hgt, o);
        if (shown && z.state !== 'dying' && z.state !== 'spawn' && z.hp < z.maxHp && pj.ty < 14 && z.maxHp > 0) {
            hpBars.push({ x: shown.cx, y: shown.top - 5, w: Math.max(14, Math.min(60, shown.w * 0.55)), f: clamp(z.hp / z.maxHp, 0, 1), boss: !!z.boss });
        }
    }

    function drawTurret(t) {
        var info = getSpr('turret_' + t.tid);
        var elev = turretElev(t);
        var o = { minL: 0.45, rim: nightT * 0.5 };
        // 목표 쪽을 보도록 좌우 뒤집기 (그림은 오른쪽을 봄)
        if (t.targetId !== -1 && t.targetId != null) {
            var tz = zombieById(t.targetId);
            if (tz) {
                var lat = (tz.x - t.x) * cam.plx + (tz.y - t.y) * cam.ply;
                t._flip = lat < 0;
            }
        } else if (t.angle != null) {
            t._flip = (Math.cos(t.angle) * cam.plx + Math.sin(t.angle) * cam.ply) < 0;
        }
        o.flip = !!t._flip;
        var fl = turretFlash[t.tid] || 0;
        if (fl > 0) { o.flash = 0.35; o.fr = 255; o.fg = 240; o.fb = 170; }
        var sz = 0.62 * (1 + 0.07 * ((t.level || 1) - 1));
        var tp = turretDrawPos(t);
        var r = drawWorldSprite(info, tp[0], tp[1], elev, sz, o);
        if (r && fl > 0) {
            // 총구 불빛
            var mx = r.cx + (o.flip ? -1 : 1) * r.w * 0.42, my = r.top + r.h * 0.32;
            glow(mx, my, Math.max(6, r.h * 0.35), 255, 220, 120, pj.ty, 1);
        }
        if (r && (t.level || 1) > 1) {
            hpBars.push({ x: r.cx, y: r.top - 4, lvl: t.level });
        }
    }

    // 계단 철문: 철창 문(체력이 줄면 붉게)
    function drawGate(g) {
        var info = procSpr('stair_gate', 64, 80, function (c, w, h) {
            c.fillStyle = '#5b6068'; c.fillRect(2, 2, w - 4, h - 4);
            c.fillStyle = '#9aa1ab';
            for (var x = 6; x < w - 4; x += 10) c.fillRect(x, 4, 4, h - 8);
            c.fillRect(2, 2, w - 4, 6); c.fillRect(2, h / 2 - 3, w - 4, 6); c.fillRect(2, h - 8, w - 4, 6);
            c.strokeStyle = '#2a2d33'; c.lineWidth = 3; c.strokeRect(2, 2, w - 4, h - 4);
        });
        var f = g.maxHp > 0 ? clamp(g.hp / g.maxHp, 0, 1) : 1;
        var o = { minL: 0.35 };
        if (f < 0.5) { o.tr = 1.2; o.tg = 0.75 + f * 0.5; o.tb = 0.75 + f * 0.5; }
        var r = drawWorldSprite(info, g.x, g.y, g.fl | 0, 0.82, o);
        if (r && f < 1 && pj.ty < 12) hpBars.push({ x: r.cx, y: r.top - 5, w: Math.max(14, Math.min(50, r.w * 0.6)), f: f, boss: false });
    }

    function drawDecor(d) {
        var x = cpos(d.x), y = cpos(d.y);
        var key = 'icon_' + d.did;
        var hgt = 0.45, elev = 0;
        if (d.did === 'd_lamp') hgt = 1.15;
        else if (d.did === 'd_flag') hgt = 0.95;
        else if (d.did === 'd_plant') hgt = 0.5;
        var r = drawWorldSprite(getSpr(key), x, y, elev, hgt, { minL: d.did === 'd_lamp' ? 0.8 : 0 });
        if (r && d.did === 'd_lamp' && nightT > 0.05) {
            glow(r.cx, r.top + r.h * 0.12, Math.max(5, r.h * 0.22), 255, 210, 130, pj.ty, nightT);
        }
    }

    function drawProjectile(p) {
        var key = p.kind === 'slime' ? 'projectile_slime' : 'projectile_grenade';
        // 유도 미사일은 실제 높이(p.z, 층 단위)에 그림
        var pz = p.homing ? p.z - 0.08 : 0.32 + (p.fl | 0);
        var r = drawWorldSprite(getSpr(key), p.x, p.y, pz, p.kind === 'slime' ? 0.2 : 0.16, { minL: 0.7 });
        if (r && p.kind !== 'slime') {
            glow(r.cx, r.top + r.h / 2, Math.max(4, r.h * 0.8), 255, 160, 60, pj.ty, 0.8);
            if (rrnd() < 0.5) burst(p.x, p.y, pz - (p.fl | 0), 1, [150, 150, 150], 0.3, 0.12, true, p.fl | 0);
        }
    }

    // 범용 월드 스프라이트 (픽셀 버퍼, 픽셀 깊이 판정)
    // o: flip, flash(0..1), fr/fg/fb(번쩍 색), tr/tg/tb(색조), minL(최소 밝기), rim(0..1), squash, shear, dissolve, wob
    function drawWorldSprite(info, wx, wy, elev, worldH, o) {
        if (!info || !project(wx, wy)) return null;
        var tY = pj.ty;
        if (tY < 0.2) return null;
        var sc = pj.sc;
        var bw = info.bx1 - info.bx0, bh = info.by1 - info.by0;
        var hScr = worldH * sc * (o.squash || 1);
        var wScr = worldH * sc * bw / bh;
        var half = HOR;
        var foot = half + (POSZ - elev) * sc;
        var top = foot - hScr;
        var cx = pj.sx + (o.wob ? o.wob * sc : 0);
        var left = cx - wScr / 2;
        if (left > W || left + wScr < 0 || foot < 0 || top > H) return null;
        // 밉 단계
        var lvl = 0, tpp = bh / (worldH * sc);
        while (tpp > 1.25 && lvl < info.lv.length - 1) { tpp *= 0.5; lvl++; }
        var L = info.lv[lvl], ld = L.d, lw = L.w, lh = L.h, rim = info.rim[lvl];
        var scale = 1 / (1 << lvl);
        var bx0 = info.bx0 * scale, by0 = info.by0 * scale, sbw = bw * scale, sbh = bh * scale;
        // 텍셀 좌표는 이 그림의 불투명 상자 안으로만(옆 픽셀·다른 그림 읽기 방지)
        var txMin = Math.max(0, Math.floor(bx0)), txMax = Math.min(lw - 1, Math.ceil(bx0 + sbw) - 1);
        var tyMin = Math.max(0, Math.floor(by0)), tyMax = Math.min(lh - 1, Math.ceil(by0 + sbh) - 1);
        var smooth = lvl === 0 && tpp < 0.6; // 아주 가까이서 크게 확대 → 쌍선형(굵은 픽셀 덩어리 방지)

        // 조명
        var cxI = Math.floor(wx), cyI = Math.floor(wy);
        var k = (cxI >= 0 && cyI >= 0 && cxI < GW && cyI < GH) ? G[cyI * GW + cxI] : K_OUT;
        var Lt = INDOOR[k] ? LI : LO;
        var di = Math.min(LUTN - 1, (tY * 16) | 0) * 6;
        var lm = lampAt(wx, wy);
        var fogK = Lt[di + 3] / lerp(198, 34, nightT);  // 0..1 안개 정도
        var keep = 1 - Math.min(0.9, fogK);
        var minL = (o.minL || 0) * keep;
        var mr = Math.max(Lt[di], minL) + lm * LAMP_KR, mg = Math.max(Lt[di + 1], minL) + lm * LAMP_KG, mb = Math.max(Lt[di + 2], minL * 1.05) + lm * LAMP_KB;
        var fr = Lt[di + 3], fg = Lt[di + 4], fb = Lt[di + 5];
        if (o.minL) { fr *= 0.6; fg *= 0.6; fb *= 0.6; }
        if (o.tr) { mr *= o.tr; mg *= o.tg; mb *= o.tb; }
        var flash = o.flash || 0, flr = o.fr || 255, flg = o.fg || 255, flb = o.fb || 255;
        var rimA = (o.rim || 0) * keep;
        var rimR = 90 * rimA, rimG = 200 * rimA, rimB = 80 * rimA;
        var alphaMul = o.alpha == null ? 1 : clamp(o.alpha, 0, 1);
        var shear = o.shear || 0;
        var flip = !!o.flip;

        var y0 = Math.max(0, Math.ceil(top - 0.5)), y1 = Math.min(H, Math.ceil(foot - 0.5));
        var invH = sbh / hScr, invW = sbw / wScr;
        var drawnPx = 0;
        for (var y = y0; y < y1; y++) {
            var vv = (y + 0.5 - top) * invH;
            var ty = (by0 + vv) | 0;
            if (ty < tyMin || ty > tyMax) continue;
            var fv = by0 + vv - 0.5;
            var rowOff = ty * lw;
            var hf = 1 - (y + 0.5 - top) / hScr; // 0 발 .. 1 머리
            var shx = shear ? shear * hf * hf * wScr * 0.9 : 0;
            var lx = left + shx;
            var x0 = Math.max(0, Math.ceil(lx - 0.5)), x1 = Math.min(W, Math.ceil(lx + wScr - 0.5));
            var base = y * W;
            for (var x = x0; x < x1; x++) {
                var p = base + x;
                if (zpix[p] <= tY) continue;
                var uu = (x + 0.5 - lx) * invW;
                var fu = flip ? bx0 + sbw - uu : bx0 + uu;
                var tx = fu | 0;
                if (tx < txMin || tx > txMax) continue;
                var c = smooth ? bilerp(ld, lw, lh, fu - 0.5, fv, false) : ld[rowOff + tx];
                var a = c >>> 24;
                if (a < 20) continue;
                if (alphaMul < 1) a = a * alphaMul;
                var r = (c & 255) * mr + fr, g = ((c >>> 8) & 255) * mg + fg, b = ((c >>> 16) & 255) * mb + fb;
                if (rimA && rim[rowOff + tx]) { r += rimR; g += rimG; b += rimB; }
                if (flash) { r += (flr - r) * flash; g += (flg - g) * flash; b += (flb - b) * flash; }
                var o4 = p << 2;
                drawnPx++;
                if (a >= 235) { buf8[o4] = r; buf8[o4 + 1] = g; buf8[o4 + 2] = b; zpix[p] = tY; }
                else {
                    var af = a / 255;
                    buf8[o4] = buf8[o4] * (1 - af) + r * af;
                    buf8[o4 + 1] = buf8[o4 + 1] * (1 - af) + g * af;
                    buf8[o4 + 2] = buf8[o4 + 2] * (1 - af) + b * af;
                }
            }
        }
        // 보이는지(가운데 열이 벽에 안 가려졌는지)
        var mcx = clamp(cx | 0, 0, W - 1), mcy = clamp(((top + foot) / 2) | 0, 0, H - 1);
        if (zcol[mcx] <= tY && zpix[mcy * W + mcx] <= tY) return null;
        if (!drawnPx) return null; // 다른 층 바닥·천장 등에 완전히 가려짐
        return { cx: cx, top: top, w: wScr, h: hScr };
    }

    // 원형 빛 (덧셈 합성, 깊이 판정)
    function glow(cx, cy, rad, r, g, b, depth, strength) {
        var x0 = Math.max(0, Math.floor(cx - rad)), x1 = Math.min(W - 1, Math.ceil(cx + rad));
        var y0 = Math.max(0, Math.floor(cy - rad)), y1 = Math.min(H - 1, Math.ceil(cy + rad));
        var r2 = rad * rad;
        for (var y = y0; y <= y1; y++) {
            for (var x = x0; x <= x1; x++) {
                var dx = x + 0.5 - cx, dy = y + 0.5 - cy, d2 = dx * dx + dy * dy;
                if (d2 >= r2) continue;
                var p = y * W + x;
                if (zpix[p] < depth - 0.3) continue;
                var f = (1 - d2 / r2); f = f * f * strength;
                var o = p << 2;
                buf8[o] = buf8[o] + r * f; buf8[o + 1] = buf8[o + 1] + g * f; buf8[o + 2] = buf8[o + 2] + b * f;
            }
        }
    }

    // ---------- 입자 ----------
    function parseHex(c, out) {
        if (typeof c !== 'string' || c.charAt(0) !== '#' || c.length < 7) { out[0] = 255; out[1] = 255; out[2] = 255; return out; }
        var n = parseInt(c.slice(1, 7), 16);
        out[0] = (n >> 16) & 255; out[1] = (n >> 8) & 255; out[2] = n & 255;
        return out;
    }
    var tmpC = [0, 0, 0];

    function drawParticle(x, y, z, size, r, g, b, alpha, additive, soft) {
        if (!project(x, y)) return;
        var tY = pj.ty;
        if (tY < 0.15 || tY > MAXD) return;
        var half = HOR;
        var sy = half + (POSZ - z) * pj.sc;
        var rad = Math.max(0.8, size * pj.sc * 0.5);
        var cx = pj.sx;
        var x0 = Math.max(0, Math.floor(cx - rad)), x1 = Math.min(W - 1, Math.ceil(cx + rad));
        var y0 = Math.max(0, Math.floor(sy - rad)), y1 = Math.min(H - 1, Math.ceil(sy + rad));
        var r2 = rad * rad;
        // 밤에는 조명 적용 (덧셈 입자는 스스로 빛남)
        var di = Math.min(LUTN - 1, (tY * 16) | 0) * 6;
        var lr = additive ? 1 : Math.max(0.45, LO[di]), lg = additive ? 1 : Math.max(0.45, LO[di + 1]), lb = additive ? 1 : Math.max(0.45, LO[di + 2]);
        for (var yy = y0; yy <= y1; yy++) {
            for (var xx = x0; xx <= x1; xx++) {
                var dx = xx + 0.5 - cx, dy = yy + 0.5 - sy, d2 = dx * dx + dy * dy;
                if (d2 >= r2) continue;
                var p = yy * W + xx;
                if (zpix[p] <= tY) continue;
                var a = soft ? alpha * (1 - d2 / r2) * (1 - d2 / r2) : alpha * (rad > 2 ? (1 - d2 / r2 * 0.6) : 1);
                var o = p << 2;
                if (additive) {
                    buf8[o] = buf8[o] + r * a; buf8[o + 1] = buf8[o + 1] + g * a; buf8[o + 2] = buf8[o + 2] + b * a;
                } else {
                    buf8[o] = buf8[o] * (1 - a) + r * lr * a;
                    buf8[o + 1] = buf8[o + 1] * (1 - a) + g * lg * a;
                    buf8[o + 2] = buf8[o + 2] * (1 - a) + b * lb * a;
                }
            }
        }
    }

    function drawParticles() {
        var i;
        for (i = 0; i < parts.length; i++) {
            var q = parts[i];
            var f = 1 - q.t / q.life;
            if (q.puff) drawParticle(q.x, q.y, q.z + q.b0, q.size * (1 + q.t * 1.2), q.r, q.g, q.b, 0.55 * f, false, true);
            else drawParticle(q.x, q.y, q.z + q.b0, q.size, q.r, q.g, q.b, Math.min(1, f * 1.5), false);
        }
        var ef = S.effects || [];
        for (i = 0; i < ef.length; i++) {
            var e = ef[i];
            var life = e.life || 0.5, t = clamp((e.t || 0) / life, 0, 1), fl = 1 - t;
            parseHex(e.color, tmpC);
            var z = e.z || 0;
            var efl = e.fl | 0;
            // 효과가 처음 보일 때 한 번: 연기·점액은 렌더 입자로 터뜨림 (큰 원판 대신)
            var fresh = !(e._rt > 0) || (e.t || 0) < e._rt - 1e-6;
            e._rt = (e.t || 0) + 1e-6;
            switch (e.kind) {
                case 'smoke':
                    if (fresh) burst(e.x, e.y, 0.3 + z, 4, [tmpC[0], tmpC[1], tmpC[2]], 0.8, 0.35, true, efl);
                    break;
                case 'slime':
                    if (fresh) {
                        burst(e.x, e.y, 0.15 + z, 5, [tmpC[0] * 0.7, tmpC[1] * 0.85, tmpC[2] * 0.6], 1.2, 0.05, false, efl);
                        if (z < 0.3 && decals.length < 40) decals.push({ x: e.x, y: e.y, r: 0.22, t: 0, life: Math.max(1.5, life), cr: tmpC[0] * 0.5, cg: tmpC[1] * 0.7, cb: tmpC[2] * 0.4, a: 0.5, fl: efl });
                    }
                    break;
                case 'spark':
                    drawParticle(e.x, e.y, 0.3 + z + efl, 0.12, tmpC[0], tmpC[1], tmpC[2], fl, true);
                    break;
                case 'explosion':
                    drawParticle(e.x, e.y, efl + 0.2 + z * 0.5 + t * 0.3, 0.22 + t * 0.35, 255, 150 - t * 80, 40, fl * 0.9, true);
                    if (t > 0.4) drawParticle(e.x, e.y, efl + 0.4 + t * 0.6, 0.3 + t * 0.5, 70, 64, 60, 0.35 * fl, false);
                    break;
                case 'lightning':
                    for (var s = 0; s < 4; s++) drawParticle(e.x + (rrnd() - 0.5) * 0.3, e.y + (rrnd() - 0.5) * 0.3, efl + 0.2 + s * 0.2, 0.18, 150, 190, 255, fl, true);
                    break;
                default:
                    drawParticle(e.x, e.y, 0.3 + z + efl, 0.18, tmpC[0], tmpC[1], tmpC[2], fl, true);
            }
        }
    }

    // ------------------------------------------------------------------
    // 2D 덮개 (캔버스) — 무기, 체력바, 비네트, 피해 방향
    // ------------------------------------------------------------------
    function tinted(img, key, lr, lg, lb) {
        var q = ((lr * 16) | 0) + '_' + ((lg * 16) | 0) + '_' + ((lb * 16) | 0);
        var ck = key + '|' + q;
        var c = tintCache[ck];
        if (c) return c;
        var w = img.naturalWidth || img.width, h = img.naturalHeight || img.height;
        c = canvasOf(w, h);
        var g = c.getContext('2d');
        g.drawImage(img, 0, 0);
        g.globalCompositeOperation = 'multiply';
        g.fillStyle = 'rgb(' + clamp((lr * 255) | 0, 0, 255) + ',' + clamp((lg * 255) | 0, 0, 255) + ',' + clamp((lb * 255) | 0, 0, 255) + ')';
        g.fillRect(0, 0, w, h);
        g.globalCompositeOperation = 'destination-in';
        g.drawImage(img, 0, 0);
        var keys = Object.keys(tintCache);
        if (keys.length > 40) delete tintCache[keys[0]];
        tintCache[ck] = c;
        return c;
    }

    function drawWeapon(vm) {
        var gid = S.weapon || 'g_pistol';
        var fire = vm ? !!vm.muzzle : weaponAnim.fireT > 0;
        var key = 'weapon_' + gid + (fire ? '_fire' : '');
        var img = DD.Assets.get(key);
        if (!img) return;
        var size = H * 0.82;
        var ox, oy;
        if (vm) { ox = vm.ox || 0; oy = vm.oy || 0; }
        else {
            ox = Math.sin(weaponAnim.bob) * 5 * weaponAnim.moveAmt + weaponAnim.recoil * 8;
            oy = Math.abs(Math.cos(weaponAnim.bob)) * 4 * weaponAnim.moveAmt + weaponAnim.recoil * 10 + weaponAnim.switchT * 120;
        }
        var touch = document.body && document.body.classList.contains('touch');
        // 터치: 오른쪽 아래 사격 버튼에 가리지 않게 가운데 쪽으로
        var x = (touch ? W * 0.5 - size * 0.12 : W - size * 0.98) + ox, y = H - size * (touch ? 0.8 : 0.86) + oy;
        // 주변 밝기에 맞춰 무기 색 (밤에 덜 튀게)
        var cxI = Math.floor(S.px), cyI = Math.floor(S.py);
        var k = (cxI >= 0 && cyI >= 0 && cxI < GW && cyI < GH) ? G[cyI * GW + cxI] : K_OUT;
        var Lt = INDOOR[k] ? LI : LO;
        var lr = Math.min(1, Lt[0] + 0.12), lg = Math.min(1, Lt[1] + 0.12), lb = Math.min(1, Lt[2] + 0.1);
        var lm = lampAt(S.px, S.py);
        lr = Math.min(1, lr + lm * 0.6); lg = Math.min(1, lg + lm * 0.5); lb = Math.min(1, lb + lm * 0.3);
        var src = img;
        if (!fire && (lr < 0.97 || lg < 0.97 || lb < 0.97)) src = tinted(img, key, lr, lg, lb);
        ctx.imageSmoothingEnabled = true;
        // 원본 그림 맨 위 몇 줄에 남은 잡티(하늘에 가는 선으로 보임)는 잘라서 그린다
        var sw = src.width || img.width, sh = src.height || img.height, cut = Math.max(2, Math.round(sh * 0.02));
        if (sw && sh) ctx.drawImage(src, 0, cut, sw, sh - cut, x, y + size * cut / sh, size, size * (sh - cut) / sh);
        else ctx.drawImage(src, x, y, size, size);
        ctx.imageSmoothingEnabled = false;
        if (fire) {
            ctx.save();
            ctx.globalCompositeOperation = 'lighter';
            var gx = x + size * 0.2, gy = y + size * 0.18;
            var gr = ctx.createRadialGradient(gx, gy, 2, gx, gy, size * 0.45);
            gr.addColorStop(0, 'rgba(255,230,160,0.55)'); gr.addColorStop(1, 'rgba(255,160,60,0)');
            ctx.fillStyle = gr;
            ctx.fillRect(gx - size * 0.45, gy - size * 0.45, size * 0.9, size * 0.9);
            ctx.restore();
        }
    }

    function drawHpBars() {
        for (var i = 0; i < hpBars.length; i++) {
            var b = hpBars[i];
            if (b.lvl) {
                ctx.font = 'bold 9px sans-serif'; ctx.textAlign = 'center';
                ctx.fillStyle = 'rgba(0,0,0,0.6)'; ctx.fillText('Lv' + b.lvl, b.x + 1, b.y + 1);
                ctx.fillStyle = '#9fe0ff'; ctx.fillText('Lv' + b.lvl, b.x, b.y);
                continue;
            }
            var w = b.w, h = b.boss ? 4 : 3;
            var x = Math.round(b.x - w / 2), y = Math.round(b.y);
            ctx.fillStyle = 'rgba(0,0,0,0.65)'; ctx.fillRect(x - 1, y - 1, w + 2, h + 2);
            ctx.fillStyle = b.f > 0.5 ? '#7be35a' : (b.f > 0.25 ? '#ffc93c' : '#ff4b3a');
            ctx.fillRect(x, y, Math.max(1, Math.round(w * b.f)), h);
        }
        ctx.textAlign = 'left';
    }

    var vigCache = { k: '', c: null };
    function drawVignette(strength) {
        var k = W + 'x' + H + ':' + ((strength * 20) | 0);
        if (vigCache.k !== k) {
            var c = canvasOf(W, H), g = c.getContext('2d');
            var gr = g.createRadialGradient(W / 2, H / 2, H * 0.35, W / 2, H / 2, Math.max(W, H) * 0.72);
            gr.addColorStop(0, 'rgba(0,0,0,0)'); gr.addColorStop(1, 'rgba(0,0,8,' + strength.toFixed(2) + ')');
            g.fillStyle = gr; g.fillRect(0, 0, W, H);
            vigCache = { k: k, c: c };
        }
        ctx.drawImage(vigCache.c, 0, 0);
    }

    // 집이 공격받는 방향: 화면 가장자리 빨간 쐐기 + 거리
    function drawDamageIndicators() {
        if (!damageIndicators.length) return;
        var cx = W / 2, cy = H / 2;
        var rx = W * 0.46, ry = H * 0.42;
        for (var i = 0; i < damageIndicators.length; i++) {
            var ind = damageIndicators[i];
            var rel = normAng(Math.atan2(ind.y - S.py, ind.x - S.px) - S.dir);
            var a = clamp(ind.time / 1.6, 0, 1);
            var pulse = 0.75 + 0.25 * Math.sin(time * 14);
            // 화면 각도: rel=0 → 위, 양수 → 오른쪽
            var sa = rel - Math.PI / 2;
            ctx.save();
            ctx.translate(cx, cy);
            ctx.scale(1, ry / rx);
            ctx.lineCap = 'round';
            ctx.strokeStyle = 'rgba(255,40,30,' + (0.85 * a * pulse).toFixed(3) + ')';
            ctx.lineWidth = ind.strong ? 16 : 11;
            ctx.beginPath(); ctx.arc(0, 0, rx, sa - 0.28, sa + 0.28); ctx.stroke();
            ctx.strokeStyle = 'rgba(255,200,120,' + (0.7 * a).toFixed(3) + ')';
            ctx.lineWidth = 3;
            ctx.beginPath(); ctx.arc(0, 0, rx - (ind.strong ? 10 : 7), sa - 0.2, sa + 0.2); ctx.stroke();
            ctx.restore();
            // 작은 집 표시 + 거리
            var tx = cx + Math.cos(sa) * (rx - 26), ty = cy + Math.sin(sa) * (ry - 22);
            ctx.globalAlpha = a;
            ctx.fillStyle = '#ff4030';
            ctx.beginPath(); ctx.moveTo(tx, ty - 8); ctx.lineTo(tx + 8, ty - 1); ctx.lineTo(tx + 5, ty - 1); ctx.lineTo(tx + 5, ty + 6); ctx.lineTo(tx - 5, ty + 6); ctx.lineTo(tx - 5, ty - 1); ctx.lineTo(tx - 8, ty - 1); ctx.closePath(); ctx.fill();
            var dist = Math.sqrt((ind.x - S.px) * (ind.x - S.px) + (ind.y - S.py) * (ind.y - S.py));
            ctx.font = 'bold 9px sans-serif'; ctx.textAlign = 'center';
            ctx.fillStyle = 'rgba(0,0,0,0.7)'; ctx.fillText(Math.round(dist) + 'm', tx + 1, ty + 17);
            ctx.fillStyle = '#ffd0c8'; ctx.fillText(Math.round(dist) + 'm', tx, ty + 16);
            ctx.globalAlpha = 1;
        }
        ctx.textAlign = 'left';
    }

    // 집이 맞는 쪽 화면 가장자리를 은은하게 붉게 (UI 화살표와 함께)
    function drawEdgeGlow() {
        for (var i = 0; i < damageIndicators.length; i++) {
            var ind = damageIndicators[i];
            var rel = normAng(Math.atan2(ind.y - S.py, ind.x - S.px) - S.dir);
            var a = clamp(ind.time / 1.6, 0, 1) * (ind.strong ? 0.55 : 0.35);
            var sx = Math.sin(rel), sy = -Math.cos(rel);
            var gx = W / 2 + sx * W * 0.55, gy = H / 2 + sy * H * 0.6;
            var gr = ctx.createRadialGradient(gx, gy, 0, gx, gy, H * 0.55);
            gr.addColorStop(0, 'rgba(255,30,20,' + a.toFixed(3) + ')'); gr.addColorStop(1, 'rgba(255,30,20,0)');
            ctx.fillStyle = gr;
            ctx.fillRect(0, 0, W, H);
        }
    }

    // (UI 가 미니맵을 그리지 않을 때만) 간단한 미니맵
    function drawMinimap() {
        if (document.body.classList.contains('touch')) return;
        var size = Math.floor(H * 0.28), x = 8, y = H - 46 - size, sc = size / GW;
        ctx.fillStyle = 'rgba(8,12,24,0.7)'; ctx.fillRect(x - 2, y - 2, size + 4, size + 4);
        for (var cy = 0; cy < GH; cy++) for (var cx = 0; cx < GW; cx++) {
            var k = G[cy * GW + cx], col = null;
            if (k === K_FENCE) col = '#8a93a6'; else if (k === K_ROAD || k === K_SPAWN) col = '#3b4150';
            else if (k === K_FLOOR || k === K_HEART) col = '#7a5634'; else if (k === K_RUBBLE) col = '#000';
            else if (k >= 10) { var si = GSEG[cy * GW + cx], sg = si >= 0 ? S.segments[si] : null; var f = sg ? sg.hp / sg.maxHp : 1; col = 'rgb(' + ((255 * (1 - f)) | 0) + ',' + ((220 * f) | 0) + ',60)'; }
            if (col) { ctx.fillStyle = col; ctx.fillRect(x + cx * sc, y + cy * sc, Math.ceil(sc), Math.ceil(sc)); }
        }
        var zs = S.zombies || [];
        ctx.fillStyle = '#ff3b30';
        for (var i = 0; i < zs.length; i++) ctx.fillRect(x + zs[i].x * sc - (zs[i].boss ? 2 : 1), y + zs[i].y * sc - (zs[i].boss ? 2 : 1), zs[i].boss ? 4 : 2, zs[i].boss ? 4 : 2);
        ctx.save(); ctx.translate(x + S.px * sc, y + S.py * sc); ctx.rotate(S.dir);
        ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.moveTo(5, 0); ctx.lineTo(-3, -3); ctx.lineTo(-3, 3); ctx.closePath(); ctx.fill(); ctx.restore();
    }

    function drawGuideArrow() {
        var gt = S.guideTarget;
        if (!gt) return;
        var rel = normAng(Math.atan2(gt.y - S.py, gt.x - S.px) - S.dir);
        var dist = Math.sqrt((gt.x - S.px) * (gt.x - S.px) + (gt.y - S.py) * (gt.y - S.py));
        var cx = W / 2, cy = H * 0.22, bob = Math.sin(time * 6) * 3;
        ctx.save(); ctx.translate(cx, cy + bob); ctx.rotate(rel);
        ctx.fillStyle = '#ffd400'; ctx.strokeStyle = '#3a2a00'; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.moveTo(0, -18); ctx.lineTo(14, 2); ctx.lineTo(5, 2); ctx.lineTo(5, 16); ctx.lineTo(-5, 16); ctx.lineTo(-5, 2); ctx.lineTo(-14, 2); ctx.closePath();
        ctx.fill(); ctx.stroke(); ctx.restore();
        ctx.font = 'bold 10px sans-serif'; ctx.textAlign = 'center';
        ctx.fillStyle = '#000'; ctx.fillText(dist.toFixed(0) + 'm', cx + 1, cy + 31);
        ctx.fillStyle = '#fff'; ctx.fillText(dist.toFixed(0) + 'm', cx, cy + 30);
        ctx.textAlign = 'left';
    }

    // 공개: 월드 좌표 → 캔버스 좌표 (데미지 숫자 등). 화면 뒤면 null
    function projectPublic(wx, wy, wz) {
        if (!project(wx, wy)) return null;
        return { x: pj.sx, y: HOR + (POSZ - (wz || 0)) * pj.sc, scale: pj.sc, depth: pj.ty };
    }

    DD.Render = {
        init: init,
        update: update,
        draw: draw,
        setResolution: setResolution,
        setQuality: setQuality,
        quality: function () { return qLevel; },
        project: projectPublic,
        zombieHeight: zombieHeight,
        zombieHalfWidth: zombieHalfWidth,
        // 깊이 1에서 화면 1픽셀의 세계 폭 — 판정 여유(±6px)는 품질 단계와 무관하게 세로 360 기준 화면 픽셀로 (난이도 그대로)
        pxToWorld: function () { return 1 / (FOCAL * fullH / H); },
        horizon: function () { return HOR; },              // 지금 지평선 화면 행 (pitch 반영)
        pitchMax: PITCH_MAX,
        size: function () { return { w: W, h: H, focal: FOCAL, plane: PLANE, zoom: ZOOM }; },
        zoom: function () { return ZOOM; },
        // 시험용: 화면 픽셀(캔버스 좌표)의 깊이(그 자리에 그려진 것까지 거리)
        depthAt: function (x, y) { x = x | 0; y = y | 0; if (!zpix || x < 0 || y < 0 || x >= W || y >= H) return -1; return zpix[y * W + x]; }
    };
})();
