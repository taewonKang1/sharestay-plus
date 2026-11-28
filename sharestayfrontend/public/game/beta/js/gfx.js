(function () {
    'use strict';

    // ============================================================
    // Zombie House — gfx.js (집 그래픽 재료: 절차 텍스처 + 집 꾸밈 배치)
    // 모든 그림은 처음 쓸 때 한 번 캔버스로 그려 render.js 가 픽셀 배열(밉맵)로 바꿔 둔다.
    // 매 프레임 비용 없음. 외부 그림·글꼴 없음(CSP).
    //  - 바깥: 재료별(나무 사이딩/벽돌/강철/티타늄) 외벽, 창(덧문·창턱·화분), 현관문, 지붕 기와, 처마 밑
    //  - 안: 층마다 다른 벽지·징두리(웨인스코트)·걸레받이·몰딩, 벽 가구(부엌·벽난로·책장·침대·진열장 …),
    //        바닥(원목·타일·카펫·헤링본) + 여러 칸짜리 러그, 천장(들보·조명)
    // 기법: 값 잡음(value noise)으로 결·얼룩, 그림자/하이라이트 띠로 입체감(직접 작성).
    // ============================================================

    var DD = window.DD = window.DD || {};
    var TAU = Math.PI * 2;

    // ---------- 작은 도구 ----------
    function rng(seed) {
        var s = (seed | 0) % 2147483647; if (s <= 0) s += 2147483646;
        return function () { s = (s * 16807) % 2147483647; return (s - 1) / 2147483646; };
    }
    function hash2(x, y, s) {
        var h = (x * 374761393 + y * 668265263 + s * 2246822519) | 0;
        h = Math.imul(h ^ (h >>> 13), 1274126177);
        return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
    }
    // 주기적 값 잡음 (px 단위 칸 cw,ch; 텍스처 크기로 감싸서 이음매 없음)
    function vnoise(x, y, cw, ch, W, H, s) {
        var nx = Math.max(1, Math.round(W / cw)), ny = Math.max(1, Math.round(H / ch));
        var fx = x / W * nx, fy = y / H * ny;
        var x0 = Math.floor(fx), y0 = Math.floor(fy), ax = fx - x0, ay = fy - y0;
        ax = ax * ax * (3 - 2 * ax); ay = ay * ay * (3 - 2 * ay);
        var x1 = (x0 + 1) % nx, y1 = (y0 + 1) % ny; x0 %= nx; y0 %= ny;
        var a = hash2(x0, y0, s), b = hash2(x1, y0, s), c = hash2(x0, y1, s), d = hash2(x1, y1, s);
        return (a + (b - a) * ax) + ((c + (d - c) * ax) - (a + (b - a) * ax)) * ay;
    }
    // 캔버스 영역에 잡음 얼룩(밝기 ±amt) — 결(cw≫ch 면 가로결)
    function grain(g, x, y, w, h, amt, cw, ch, seed, W, H) {
        if (w <= 0 || h <= 0) return;
        W = W || g.canvas.width; H = H || g.canvas.height;
        var id = g.getImageData(x, y, w, h), d = id.data;
        for (var j = 0; j < h; j++) {
            for (var i = 0; i < w; i++) {
                var n = vnoise(x + i, y + j, cw, ch, W, H, seed) * 0.7 + vnoise(x + i, y + j, cw * 0.31, ch * 0.31, W, H, seed + 7) * 0.3;
                var k = (n - 0.5) * 2 * amt, o = (j * w + i) * 4;
                d[o] += k; d[o + 1] += k; d[o + 2] += k * 0.9;
            }
        }
        g.putImageData(id, x, y);
    }
    function rect(g, x, y, w, h, c) { g.fillStyle = c; g.fillRect(x, y, w, h); }
    function lin(g, x0, y0, x1, y1, stops) {
        var gr = g.createLinearGradient(x0, y0, x1, y1);
        for (var i = 0; i < stops.length; i += 2) gr.addColorStop(stops[i], stops[i + 1]);
        return gr;
    }
    function shade(hex, f) {
        var n = parseInt(hex.slice(1), 16), r = (n >> 16) & 255, gg = (n >> 8) & 255, b = n & 255;
        if (f < 0) { r *= 1 + f; gg *= 1 + f; b *= 1 + f; } else { r += (255 - r) * f; gg += (255 - gg) * f; b += (255 - b) * f; }
        return 'rgb(' + (r | 0) + ',' + (gg | 0) + ',' + (b | 0) + ')';
    }
    function rrect(g, x, y, w, h, r) {
        g.beginPath(); g.moveTo(x + r, y); g.lineTo(x + w - r, y); g.quadraticCurveTo(x + w, y, x + w, y + r);
        g.lineTo(x + w, y + h - r); g.quadraticCurveTo(x + w, y + h, x + w - r, y + h); g.lineTo(x + r, y + h);
        g.quadraticCurveTo(x, y + h, x, y + h - r); g.lineTo(x, y + r); g.quadraticCurveTo(x, y, x + r, y); g.closePath();
    }
    // 입체 상자(앞면 + 위 하이라이트 + 아래 그림자)
    function box(g, x, y, w, h, col, edge) {
        rect(g, x, y, w, h, edge || shade(col, -0.45));
        rect(g, x + 1, y + 1, w - 2, h - 2, col);
        rect(g, x + 1, y + 1, w - 2, Math.max(1, h * 0.08), shade(col, 0.25));
        rect(g, x + 1, y + h - 1 - Math.max(1, h * 0.06), w - 2, Math.max(1, h * 0.06), shade(col, -0.2));
    }

    // ============================================================
    // 바깥 재료
    // ============================================================
    var TRIM = '#f6f1e6', TRIM_D = '#cfc4ae', SHUT = '#2f6f73', SHUT_D = '#1d4a4d';

    // 외벽 한 층 한 칸(가로 1, 세로 1). mat: wood|brick|steel|titanium
    function paintFacade(mat) {
        return function (g, w, h) {
            if (mat === 'brick') {
                rect(g, 0, 0, w, h, '#d8cbb4');
                var r = rng(31), rows = 10, bh = h / rows;
                for (var row = 0; row < rows; row++) {
                    var off = (row % 2) ? w / 8 : 0;
                    for (var i = -1; i < 4; i++) {
                        var bx = i * w / 4 + off, by = row * bh;
                        var t = r(), base = t < 0.33 ? '#a84a35' : t < 0.66 ? '#b5563c' : '#97412f';
                        rect(g, bx + 1.5, by + 1.5, w / 4 - 3, bh - 3, base);
                        rect(g, bx + 1.5, by + 1.5, w / 4 - 3, 2, 'rgba(255,210,180,0.25)');
                        rect(g, bx + 1.5, by + bh - 3, w / 4 - 3, 1.5, 'rgba(40,10,5,0.3)');
                    }
                }
                grain(g, 0, 0, w, h, 14, 24, 12, 5);
            } else if (mat === 'steel') {
                rect(g, 0, 0, w, h, '#8f9ba8');
                g.fillStyle = lin(g, 0, 0, 0, h, [0, '#a9b4c0', 1, '#7c8794']); g.fillRect(0, 0, w, h);
                for (var p = 0; p < 2; p++) {
                    var px = p * w / 2;
                    rect(g, px, 0, 2, h, '#5b6571'); rect(g, px + 2, 0, 2, h, '#c6ced8');
                    for (var q = 0; q < 6; q++) { var ry = 10 + q * (h - 20) / 5; rect(g, px + 8, ry, 4, 4, '#5b6571'); rect(g, px + 8, ry, 2, 2, '#e4e9ef'); rect(g, px + w / 2 - 12, ry, 4, 4, '#5b6571'); rect(g, px + w / 2 - 12, ry, 2, 2, '#e4e9ef'); }
                }
                rect(g, 0, h / 2 - 1, w, 2, '#5b6571'); rect(g, 0, h / 2 + 1, w, 1, '#c6ced8');
                grain(g, 0, 0, w, h, 10, 64, 4, 9);
            } else if (mat === 'titanium') {
                rect(g, 0, 0, w, h, '#b8c8d6');
                var cw = w / 2, ch = h / 3;
                for (var yy = 0; yy < 3; yy++) for (var xx = 0; xx < 2; xx++) {
                    var x0 = xx * cw, y0 = yy * ch;
                    g.fillStyle = lin(g, x0, y0, x0 + cw, y0 + ch, [0, '#dbe6ee', 0.5, '#b2c3d1', 1, '#93a7b8']);
                    g.fillRect(x0 + 2, y0 + 2, cw - 4, ch - 4);
                    rect(g, x0 + 2, y0 + 2, cw - 4, 2, '#f3f8fb');
                    rect(g, x0 + 2, y0 + ch - 4, cw - 4, 2, '#6d8193');
                    rect(g, x0 + cw / 2 - 2, y0 + ch / 2 - 2, 4, 4, '#6d8193');
                }
                grain(g, 0, 0, w, h, 6, 32, 32, 13);
            } else {
                // 나무 사이딩(겹쳐 댄 판자, 크림색 페인트)
                var n = 8, bh2 = h / n;
                for (var b = 0; b < n; b++) {
                    var y = b * bh2;
                    g.fillStyle = lin(g, 0, y, 0, y + bh2, [0, '#efe0bd', 0.75, '#e6d3a9', 1, '#cdb688']);
                    g.fillRect(0, y, w, bh2);
                    rect(g, 0, y, w, 2, 'rgba(90,60,25,0.45)');
                    rect(g, 0, y + 2, w, 1, 'rgba(255,250,235,0.6)');
                }
                grain(g, 0, 0, w, h, 9, 90, 3, 21);
            }
        };
    }

    // 바깥에서 본 위층 창(불투명 그림): 창틀·덧문·창턱·(2층)화분. lit: 밤 불빛 버전
    function paintExtWindow(lit, flower) {
        return function (g, w, h) {
            g.clearRect(0, 0, w, h);
            var fx0 = w * 0.25, fx1 = w * 0.75, fy0 = h * 0.16, fy1 = h * 0.7;
            // 덧문
            for (var s = 0; s < 2; s++) {
                var sx = s ? fx1 + 2 : fx0 - w * 0.13 - 2, sw = w * 0.13;
                rect(g, sx, fy0, sw, fy1 - fy0, SHUT_D);
                rect(g, sx + 2, fy0 + 2, sw - 4, fy1 - fy0 - 4, SHUT);
                for (var l = 0; l < 9; l++) rect(g, sx + 3, fy0 + 6 + l * (fy1 - fy0 - 12) / 9, sw - 6, 2, SHUT_D);
            }
            // 틀
            rect(g, fx0 - 5, fy0 - 7, fx1 - fx0 + 10, fy1 - fy0 + 12, TRIM_D);
            rect(g, fx0 - 4, fy0 - 6, fx1 - fx0 + 8, fy1 - fy0 + 10, TRIM);
            // 유리
            var gx = fx0 + 4, gy = fy0 + 4, gw = fx1 - fx0 - 8, gh = fy1 - fy0 - 8;
            if (lit) {
                g.fillStyle = lin(g, 0, gy, 0, gy + gh, [0, '#ffe7a3', 0.6, '#ffc861', 1, '#f0a84a']);
                g.fillRect(gx, gy, gw, gh);
                // 커튼 실루엣
                g.fillStyle = 'rgba(190,90,60,0.85)';
                g.beginPath(); g.moveTo(gx, gy); g.lineTo(gx + gw * 0.28, gy); g.quadraticCurveTo(gx + gw * 0.12, gy + gh * 0.5, gx + gw * 0.2, gy + gh); g.lineTo(gx, gy + gh); g.closePath(); g.fill();
                g.beginPath(); g.moveTo(gx + gw, gy); g.lineTo(gx + gw * 0.72, gy); g.quadraticCurveTo(gx + gw * 0.88, gy + gh * 0.5, gx + gw * 0.8, gy + gh); g.lineTo(gx + gw, gy + gh); g.closePath(); g.fill();
                g.fillStyle = 'rgba(120,70,40,0.35)'; g.fillRect(gx + gw * 0.35, gy + gh * 0.62, gw * 0.3, gh * 0.38);
            } else {
                g.fillStyle = lin(g, 0, gy, 0, gy + gh, [0, '#8fc3e6', 0.55, '#4f7ea8', 1, '#2f4f73']);
                g.fillRect(gx, gy, gw, gh);
                g.fillStyle = 'rgba(240,200,170,0.55)';
                g.fillRect(gx, gy, gw * 0.18, gh); g.fillRect(gx + gw * 0.82, gy, gw * 0.18, gh);
                g.strokeStyle = 'rgba(255,255,255,0.55)'; g.lineWidth = 3;
                g.beginPath(); g.moveTo(gx + gw * 0.3, gy + gh * 0.45); g.lineTo(gx + gw * 0.55, gy + gh * 0.12); g.stroke();
                g.lineWidth = 1.5; g.beginPath(); g.moveTo(gx + gw * 0.4, gy + gh * 0.55); g.lineTo(gx + gw * 0.66, gy + gh * 0.22); g.stroke();
            }
            // 창살
            rect(g, gx + gw / 2 - 2, gy, 4, gh, TRIM); rect(g, gx, gy + gh * 0.45 - 2, gw, 4, TRIM);
            // 상인방(위 장식)
            rect(g, fx0 - 9, fy0 - 13, fx1 - fx0 + 18, 7, TRIM); rect(g, fx0 - 9, fy0 - 7, fx1 - fx0 + 18, 2, TRIM_D);
            // 창턱
            rect(g, fx0 - 9, fy1 + 4, fx1 - fx0 + 18, 6, TRIM); rect(g, fx0 - 9, fy1 + 10, fx1 - fx0 + 18, 3, 'rgba(60,40,20,0.45)');
            if (flower) {
                var by = fy1 + 13;
                box(g, fx0 - 4, by, fx1 - fx0 + 8, 16, '#8a5a35');
                var r = rng(lit ? 3 : 4), cols = ['#e8546a', '#f7c548', '#f08bd0', '#ffffff', '#ff8a3d'];
                for (var i = 0; i < 18; i++) {
                    var lx = fx0 + r() * (fx1 - fx0), ly = by - 2 - r() * 8;
                    g.fillStyle = '#3f8f3a'; g.beginPath(); g.arc(lx, ly + 3, 4, 0, TAU); g.fill();
                }
                for (var j = 0; j < 12; j++) {
                    var cx = fx0 + 3 + r() * (fx1 - fx0 - 6), cy = by - 3 - r() * 9;
                    g.fillStyle = cols[(r() * cols.length) | 0]; g.beginPath(); g.arc(cx, cy, 3, 0, TAU); g.fill();
                }
            }
        };
    }

    // 1층 창(반투명 층). ext: 바깥면(덧문·창턱), 안쪽면(커튼). 유리 부분은 반투명 — 시야·사격 넓이 유지
    function paintLayerWindow(ext) {
        return function (g, w, h) {
            g.clearRect(0, 0, w, h);
            var fx0 = w * 0.12, fx1 = w * 0.88, fy0 = h * 0.08, fy1 = h * 0.84;
            if (ext) {
                // 위·아래 벽은 그리지 않음(창 칸 전체가 유리/틀) — 틀 바깥 테두리만
                rect(g, 0, 0, w, fy0, TRIM_D); rect(g, 0, 0, w, fy0 - 2, TRIM);
                rect(g, 0, fy1, w, h - fy1, '#8a8780'); rect(g, 0, fy1, w, 6, TRIM); rect(g, 0, fy1 + 6, w, 3, 'rgba(40,30,20,0.5)');
                rect(g, 0, fy0, fx0, fy1 - fy0, SHUT_D); rect(g, 2, fy0 + 2, fx0 - 4, fy1 - fy0 - 4, SHUT);
                rect(g, fx1, fy0, w - fx1, fy1 - fy0, SHUT_D); rect(g, fx1 + 2, fy0 + 2, w - fx1 - 4, fy1 - fy0 - 4, SHUT);
                for (var l = 0; l < 12; l++) { var ly = fy0 + 6 + l * (fy1 - fy0 - 12) / 12; rect(g, 3, ly, fx0 - 6, 2, SHUT_D); rect(g, fx1 + 3, ly, w - fx1 - 6, 2, SHUT_D); }
            } else {
                rect(g, 0, 0, w, fy0, '#f3ede0'); rect(g, 0, fy0 - 3, w, 3, '#a8946f');
                rect(g, 0, fy1, w, h - fy1, '#f3ede0'); rect(g, 0, fy1, w, 5, '#fffaf0'); rect(g, 0, fy1 + 5, w, 3, 'rgba(60,40,20,0.4)');
                // 커튼(양옆)
                for (var s = 0; s < 2; s++) {
                    var x0 = s ? fx1 : 0, cw = s ? w - fx1 : fx0;
                    g.fillStyle = lin(g, x0, 0, x0 + cw, 0, [0, '#b6463f', 0.5, '#d8645a', 1, '#9a3832']); g.fillRect(x0, 0, cw, fy1);
                    for (var f = 1; f < 4; f++) rect(g, x0 + f * cw / 4, 0, 1.5, fy1, 'rgba(70,15,10,0.45)');
                }
                rect(g, 0, 1, w, 4, '#6b4a2a');
            }
            // 틀 + 유리
            var gx = fx0 + 5, gy = fy0 + 5, gw = fx1 - fx0 - 10, gh = fy1 - fy0 - 10;
            rect(g, fx0, fy0, fx1 - fx0, 5, TRIM); rect(g, fx0, fy1 - 5, fx1 - fx0, 5, TRIM);
            rect(g, fx0, fy0, 5, fy1 - fy0, TRIM); rect(g, fx1 - 5, fy0, 5, fy1 - fy0, TRIM);
            g.fillStyle = lin(g, 0, gy, 0, gy + gh, [0, 'rgba(170,215,245,0.30)', 1, 'rgba(90,130,175,0.20)']);
            g.fillRect(gx, gy, gw, gh);
            g.strokeStyle = 'rgba(255,255,255,0.35)'; g.lineWidth = 2;
            g.beginPath(); g.moveTo(gx + gw * 0.12, gy + gh * 0.3); g.lineTo(gx + gw * 0.32, gy + gh * 0.08); g.moveTo(gx + gw * 0.18, gy + gh * 0.38); g.lineTo(gx + gw * 0.4, gy + gh * 0.14); g.stroke();
            rect(g, gx + gw / 2 - 2, gy, 4, gh, TRIM); rect(g, gx, gy + gh * 0.42 - 2, gw, 4, TRIM);
        };
    }

    // 현관문(1층 문 칸). 바깥·안 같은 그림
    function paintDoor(g, w, h) {
        rect(g, 0, 0, w, h, '#e6d3a9');
        var dx0 = w * 0.2, dx1 = w * 0.8, dy0 = h * 0.06;
        rect(g, dx0 - 8, dy0 - 8, dx1 - dx0 + 16, h - dy0 + 8, TRIM_D);
        rect(g, dx0 - 7, dy0 - 7, dx1 - dx0 + 14, h - dy0 + 7, TRIM);
        // 문짝
        g.fillStyle = lin(g, dx0, 0, dx1, 0, [0, '#9c2f27', 0.5, '#b8382e', 1, '#8e2a23']); g.fillRect(dx0, dy0, dx1 - dx0, h - dy0);
        // 위 반원 유리
        var cx = (dx0 + dx1) / 2, rr = (dx1 - dx0) * 0.32;
        g.fillStyle = '#5a1813'; g.beginPath(); g.arc(cx, dy0 + rr + 8, rr + 3, Math.PI, 0); g.fill();
        g.fillStyle = lin(g, 0, dy0 + 8, 0, dy0 + rr + 8, [0, '#ffe7a3', 1, '#e6a94e']); g.beginPath(); g.arc(cx, dy0 + rr + 8, rr, Math.PI, 0); g.fill();
        rect(g, cx - 1, dy0 + 8, 2, rr, '#5a1813');
        // 판넬 4개
        var pw = (dx1 - dx0 - 18) / 2;
        for (var i = 0; i < 2; i++) for (var j = 0; j < 2; j++) {
            var px = dx0 + 6 + i * (pw + 6), py = dy0 + rr + 18 + j * (h * 0.36), ph = h * 0.3;
            rect(g, px, py, pw, ph, '#7a221c'); rect(g, px + 2, py + 2, pw - 4, ph - 4, '#c2443a'); rect(g, px + 2, py + 2, pw - 4, 2, '#d9665b');
        }
        // 손잡이·우편함
        g.fillStyle = '#f2c14e'; g.beginPath(); g.arc(dx1 - 10, h * 0.6, 4, 0, TAU); g.fill();
        g.fillStyle = '#fff3b0'; g.beginPath(); g.arc(dx1 - 11, h * 0.6 - 1, 1.5, 0, TAU); g.fill();
        rect(g, cx - 12, h * 0.5, 24, 5, '#c99a2e');
        // 문턱
        rect(g, dx0 - 10, h - 5, dx1 - dx0 + 20, 5, '#7d7a72');
        // 벽등(오른쪽)
        rect(g, w * 0.88, h * 0.32, 8, 16, '#2b2b2b'); rect(g, w * 0.885, h * 0.335, 6, 10, '#ffe08a');
        grain(g, 0, 0, w, h, 6, 4, 60, 77);
    }

    // 지붕 기와(행은 v 방향 — 처마에서 용마루로). 128x128 = 1x1 세계 단위
    function paintShingles(g, w, h) {
        rect(g, 0, 0, w, h, '#5e2a22');
        var rows = 6, rh = h / rows, r = rng(41);
        for (var row = 0; row < rows; row++) {
            var y = row * rh, off = (row % 2) * w / 8;
            for (var i = -1; i < 5; i++) {
                var x = i * w / 4 + off, t = r();
                var top = t < 0.3 ? '#b4513f' : t < 0.7 ? '#a3473a' : '#c25c44';
                g.fillStyle = lin(g, 0, y, 0, y + rh, [0, top, 1, shade(top, -0.35)]);
                g.beginPath(); g.moveTo(x + 1, y); g.lineTo(x + w / 4 - 1, y); g.lineTo(x + w / 4 - 1, y + rh * 0.8);
                g.quadraticCurveTo(x + w / 8, y + rh * 1.15, x + 1, y + rh * 0.8); g.closePath(); g.fill();
                rect(g, x + 2, y + 1, w / 4 - 4, 2, 'rgba(255,215,190,0.3)');
            }
        }
        grain(g, 0, 0, w, h, 10, 20, 20, 43);
    }
    // 처마 밑(흰 판자) + 홈통 쪽 띠
    function paintSoffit(g, w, h) {
        for (var i = 0; i < 8; i++) { rect(g, 0, i * h / 8, w, h / 8, i % 2 ? '#e9e2d2' : '#f2ecdf'); rect(g, 0, i * h / 8, w, 1, '#bdb29c'); }
        grain(g, 0, 0, w, h, 5, 64, 4, 51);
    }

    // ============================================================
    // 실내 재료 — 층 테마
    // ============================================================
    var THEMES = [
        // 1층: 따뜻한 크림 벽지 + 참나무 징두리, 원목 마루
        { wall: '#efe2c4', wall2: '#e6d4ae', pat: 'stripe', wains: '#a8743f', wainsH: 0.34, base: '#5a3a1e', crown: '#fbf4e4', trimGold: false },
        // 2층: 먼지 낀 하늘색 꽃무늬 벽지 + 흰 징두리, 밝은 단풍나무 마루
        { wall: '#bcd2e2', wall2: '#a9c3d8', pat: 'dots', wains: '#f4f0e6', wainsH: 0.3, base: '#d9d2c2', crown: '#ffffff', trimGold: false },
        // 3층(금고방): 짙은 청록 다마스크 + 호두나무 징두리 + 금색 몰딩
        { wall: '#2f6066', wall2: '#285257', pat: 'damask', wains: '#5a3824', wainsH: 0.36, base: '#2e1c10', crown: '#d4a645', trimGold: true }
    ];

    function wallBase(g, w, h, th) {
        rect(g, 0, 0, w, h, th.wall);
        if (th.pat === 'stripe') {
            for (var i = 0; i < 8; i++) { rect(g, i * w / 8, 0, w / 16, h, th.wall2); rect(g, i * w / 8 + w / 32 - 0.5, 0, 1, h, 'rgba(200,160,90,0.35)'); }
        } else if (th.pat === 'dots') {
            for (var y = 6; y < h; y += 16) for (var x = 4; x < w; x += 16) {
                var ox = ((y / 16) | 0) % 2 ? 8 : 0;
                g.fillStyle = 'rgba(255,255,255,0.55)';
                for (var p = 0; p < 4; p++) { g.beginPath(); g.arc(x + ox + Math.cos(p * TAU / 4) * 2.2, y + Math.sin(p * TAU / 4) * 2.2, 1.6, 0, TAU); g.fill(); }
                g.fillStyle = 'rgba(240,190,90,0.8)'; g.beginPath(); g.arc(x + ox, y, 1.2, 0, TAU); g.fill();
            }
        } else if (th.pat === 'damask') {
            for (var yy = 0; yy < h; yy += 32) for (var xx = 0; xx < w; xx += 32) {
                var o2 = ((yy / 32) | 0) % 2 ? 16 : 0, cx = xx + o2 + 8, cy = yy + 12;
                g.fillStyle = th.wall2;
                g.beginPath(); g.moveTo(cx, cy - 10); g.quadraticCurveTo(cx + 9, cy - 2, cx, cy + 10); g.quadraticCurveTo(cx - 9, cy - 2, cx, cy - 10); g.fill();
                g.fillStyle = 'rgba(212,166,69,0.25)'; g.beginPath(); g.arc(cx, cy, 2, 0, TAU); g.fill();
            }
        }
        grain(g, 0, 0, w, h, 5, 32, 32, 61);
    }
    // 징두리 + 걸레받이 + 위 몰딩. top: 몰딩까지 그릴지
    function wallTrim(g, w, h, th, noWains) {
        var wh = h * th.wainsH;
        if (!noWains) {
            rect(g, 0, h - wh, w, wh, th.wains);
            // 판넬
            for (var i = 0; i < 2; i++) {
                var px = i * w / 2 + 6, pw = w / 2 - 12, py = h - wh + 8, ph = wh - 22;
                rect(g, px, py, pw, ph, shade(th.wains, -0.18)); rect(g, px + 2, py + 2, pw - 4, ph - 4, shade(th.wains, 0.06));
                rect(g, px + 2, py + 2, pw - 4, 1.5, shade(th.wains, 0.25));
            }
            rect(g, 0, h - wh - 3, w, 5, th.trimGold ? '#d4a645' : shade(th.wains, 0.2));
            rect(g, 0, h - wh + 2, w, 2, 'rgba(0,0,0,0.25)');
            grain(g, 0, h - wh, w, wh, 6, 80, 3, 63);
        }
        rect(g, 0, h - 9, w, 9, th.base); rect(g, 0, h - 9, w, 2, shade(th.base, 0.3));
        rect(g, 0, 0, w, 7, th.crown); rect(g, 0, 7, w, 2, 'rgba(0,0,0,0.18)');
        if (th.trimGold) rect(g, 0, 3, w, 1.5, '#8a6a22');
    }
    function frame(g, x, y, w, h, gold) {
        rect(g, x - 1, y - 1, w + 2, h + 2, 'rgba(0,0,0,0.35)');
        rect(g, x, y, w, h, gold ? '#c9952f' : '#5a3a1e');
        rect(g, x + 1, y + 1, w - 2, 1.5, gold ? '#f3d27a' : '#8a5d35');
        rect(g, x + 4, y + 4, w - 8, h - 8, gold ? '#7a5512' : '#2e1d0e');
    }
    function landscape(g, x, y, w, h, seed) {
        var r = rng(seed);
        g.fillStyle = lin(g, 0, y, 0, y + h, [0, r() < 0.5 ? '#8fc6ea' : '#f4b27a', 1, '#f6e7c0']); g.fillRect(x, y, w, h);
        g.fillStyle = '#f9f3d6'; g.beginPath(); g.arc(x + w * (0.25 + r() * 0.5), y + h * 0.3, h * 0.1, 0, TAU); g.fill();
        g.fillStyle = '#6f9a5a'; g.beginPath(); g.moveTo(x, y + h * 0.7); g.quadraticCurveTo(x + w * 0.3, y + h * 0.35, x + w * 0.6, y + h * 0.65); g.quadraticCurveTo(x + w * 0.8, y + h * 0.5, x + w, y + h * 0.6); g.lineTo(x + w, y + h); g.lineTo(x, y + h); g.fill();
        g.fillStyle = '#4c7a43'; g.fillRect(x, y + h * 0.82, w, h * 0.18);
    }
    function books(g, x, y, w, h, seed) {
        var r = rng(seed), cx = x, cols = ['#b5443a', '#3f6fa0', '#e0b54a', '#4f8a5a', '#8a5aa0', '#d9824a', '#2f4f5f', '#efe6d0'];
        while (cx < x + w - 3) {
            var bw = 3 + r() * 4, bh = h * (0.7 + r() * 0.3);
            if (cx + bw > x + w) break;
            var c = cols[(r() * cols.length) | 0];
            if (r() < 0.12) { rect(g, cx, y + h - bw * 1.8, bh * 0.9 > w ? 10 : 10, bw, c); cx += 11; continue; }
            rect(g, cx, y + h - bh, bw, bh, c); rect(g, cx, y + h - bh + 3, bw, 1, 'rgba(255,255,255,0.4)'); rect(g, cx + bw - 1, y + h - bh, 1, bh, 'rgba(0,0,0,0.3)');
            cx += bw + 0.5;
        }
    }
    function plant(g, x, y, s) {
        box(g, x - 6 * s, y - 10 * s, 12 * s, 10 * s, '#c46a3c');
        g.fillStyle = '#3f8f3a';
        for (var i = 0; i < 7; i++) { var a = -Math.PI / 2 + (i - 3) * 0.42; g.beginPath(); g.ellipse(x + Math.cos(a) * 8 * s, y - 12 * s + Math.sin(a) * 8 * s, 6 * s, 2.6 * s, a, 0, TAU); g.fill(); }
        g.fillStyle = '#5bb04f'; g.beginPath(); g.ellipse(x, y - 18 * s, 2.5 * s, 7 * s, 0, 0, TAU); g.fill();
    }
    function sconce(g, x, y) {
        rect(g, x - 2, y, 4, 12, '#8a6a22');
        g.fillStyle = '#fff1c4'; g.beginPath(); g.moveTo(x - 8, y + 2); g.lineTo(x + 8, y + 2); g.lineTo(x + 5, y - 10); g.lineTo(x - 5, y - 10); g.closePath(); g.fill();
        g.fillStyle = 'rgba(255,220,140,0.35)'; g.beginPath(); g.arc(x, y - 10, 14, Math.PI, 0); g.fill();
    }

    // 벽 소품 그리기(v 0 = 천장, 1 = 바닥). 그림은 좌우 대칭이거나 뒤집혀도 무방한 것만
    var PROPS = {
        plain: function () { },
        picture: function (g, w, h, th, fl) { frame(g, w * 0.26, h * 0.2, w * 0.48, h * 0.32, th.trimGold); landscape(g, w * 0.26 + 4, h * 0.2 + 4, w * 0.48 - 8, h * 0.32 - 8, 11 + fl); },
        pictures2: function (g, w, h, th, fl) {
            frame(g, w * 0.12, h * 0.24, w * 0.3, h * 0.24, th.trimGold); landscape(g, w * 0.12 + 4, h * 0.24 + 4, w * 0.3 - 8, h * 0.24 - 8, 21 + fl);
            frame(g, w * 0.56, h * 0.16, w * 0.3, h * 0.36, th.trimGold); landscape(g, w * 0.56 + 4, h * 0.16 + 4, w * 0.3 - 8, h * 0.36 - 8, 29 + fl);
        },
        clock: function (g, w, h) {
            var cx = w / 2, cy = h * 0.32, r = w * 0.13;
            g.fillStyle = 'rgba(0,0,0,0.3)'; g.beginPath(); g.arc(cx + 2, cy + 2, r + 3, 0, TAU); g.fill();
            g.fillStyle = '#6b4526'; g.beginPath(); g.arc(cx, cy, r + 3, 0, TAU); g.fill();
            g.fillStyle = '#fbf6e8'; g.beginPath(); g.arc(cx, cy, r, 0, TAU); g.fill();
            for (var i = 0; i < 12; i++) { var a = i / 12 * TAU; rect(g, cx + Math.cos(a) * r * 0.8 - 1, cy + Math.sin(a) * r * 0.8 - 1, 2, 2, '#333'); }
            g.strokeStyle = '#222'; g.lineWidth = 2; g.beginPath(); g.moveTo(cx, cy); g.lineTo(cx, cy - r * 0.7); g.moveTo(cx, cy); g.lineTo(cx + r * 0.5, cy + r * 0.1); g.stroke();
            plant(g, w * 0.2, h * 0.9, 1.1);
        },
        shelf: function (g, w, h, th, fl) {
            box(g, w * 0.12, h * 0.42, w * 0.76, 5, '#7a5230');
            books(g, w * 0.16, h * 0.26, w * 0.45, h * 0.16, 5 + fl);
            plant(g, w * 0.74, h * 0.42, 0.8);
            sconce(g, w * 0.5, h * 0.16);
        },
        bookcase: function (g, w, h, th, fl) {
            var x0 = w * 0.1, x1 = w * 0.9, y0 = h * 0.1, y1 = h - 9;
            box(g, x0, y0, x1 - x0, y1 - y0, '#6e4527');
            var n = 4, sh = (y1 - y0 - 10) / n;
            for (var i = 0; i < n; i++) {
                var sy = y0 + 5 + i * sh;
                rect(g, x0 + 5, sy, x1 - x0 - 10, sh - 4, '#2e1d0e');
                books(g, x0 + 7, sy + 2, x1 - x0 - 14, sh - 6, 40 + i * 7 + fl);
                rect(g, x0 + 5, sy + sh - 4, x1 - x0 - 10, 4, '#8a5d35');
            }
        },
        sconces: function (g, w, h, th, fl) { sconce(g, w * 0.5, h * 0.3); frame(g, w * 0.3, h * 0.4, w * 0.4, h * 0.14, th.trimGold); landscape(g, w * 0.3 + 4, h * 0.4 + 4, w * 0.4 - 8, h * 0.14 - 8, 3 + fl); },
        // 1층 부엌
        counter: function (g, w, h) {
            // 위 수납장
            box(g, 2, h * 0.08, w - 4, h * 0.26, '#f3efe6');
            rect(g, w / 2 - 1, h * 0.09, 2, h * 0.24, '#b9b2a2');
            rect(g, w / 2 - 8, h * 0.27, 4, 6, '#9a9a9a'); rect(g, w / 2 + 4, h * 0.27, 4, 6, '#9a9a9a');
            // 타일 뒷벽
            for (var y = h * 0.36; y < h * 0.56; y += 8) for (var x = 0; x < w; x += 12) { rect(g, x, y, 11, 7, '#d6ebe7'); rect(g, x, y, 11, 1, '#ffffff'); }
            // 조리대 + 아래장
            rect(g, 0, h * 0.56, w, 6, '#4a4a52'); rect(g, 0, h * 0.56, w, 2, '#7a7a86');
            box(g, 2, h * 0.56 + 6, w - 4, h * 0.44 - 15, '#5aa39a');
            rect(g, w / 2 - 1, h * 0.6, 2, h * 0.3, '#3c7a72');
            rect(g, w / 2 - 10, h * 0.66, 6, 3, '#d9d9d9'); rect(g, w / 2 + 4, h * 0.66, 6, 3, '#d9d9d9');
            // 소품: 컵·병
            rect(g, w * 0.2, h * 0.5, 7, 9, '#e8546a'); rect(g, w * 0.7, h * 0.46, 5, 13, '#4f8a5a'); rect(g, w * 0.76, h * 0.49, 8, 10, '#f7c548');
        },
        stove: function (g, w, h) {
            // 후드
            g.fillStyle = '#c8ccd2'; g.beginPath(); g.moveTo(w * 0.3, h * 0.08); g.lineTo(w * 0.7, h * 0.08); g.lineTo(w * 0.86, h * 0.3); g.lineTo(w * 0.14, h * 0.3); g.closePath(); g.fill();
            rect(g, w * 0.14, h * 0.3, w * 0.72, 4, '#8a9098');
            for (var y = h * 0.36; y < h * 0.56; y += 8) for (var x = 0; x < w; x += 12) { rect(g, x, y, 11, 7, '#d6ebe7'); rect(g, x, y, 11, 1, '#ffffff'); }
            rect(g, 0, h * 0.56, w, 6, '#4a4a52');
            box(g, w * 0.1, h * 0.56 + 6, w * 0.8, h * 0.44 - 15, '#e9ecef');
            rect(g, w * 0.18, h * 0.66, w * 0.64, h * 0.2, '#2b2f36'); rect(g, w * 0.2, h * 0.67, w * 0.6, 3, '#ffb066');
            for (var k = 0; k < 4; k++) { g.fillStyle = '#333'; g.beginPath(); g.arc(w * (0.22 + k * 0.19), h * 0.61, 3, 0, TAU); g.fill(); }
            // 냄비
            box(g, w * 0.3, h * 0.47, w * 0.2, h * 0.09, '#d04a3a');
        },
        fridge: function (g, w, h) {
            box(g, w * 0.14, h * 0.08, w * 0.72, h - 17, '#eef2f5', '#9aa4ae');
            rect(g, w * 0.15, h * 0.4, w * 0.7, 2, '#9aa4ae');
            rect(g, w * 0.74, h * 0.2, 4, h * 0.14, '#b8c0c8'); rect(g, w * 0.74, h * 0.48, 4, h * 0.2, '#b8c0c8');
            rect(g, w * 0.3, h * 0.2, 10, 10, '#f7c548'); rect(g, w * 0.45, h * 0.24, 14, 9, '#e8546a'); rect(g, w * 0.32, h * 0.52, 18, 12, '#ffffff'); rect(g, w * 0.34, h * 0.54, 14, 2, '#5aa39a');
        },
        // 1층 거실
        fireplace: function (g, w, h) {
            var x0 = w * 0.08, x1 = w * 0.92, y0 = h * 0.44;
            box(g, x0, y0, x1 - x0, h - 9 - y0, '#b9a58a', '#6b5a45');
            for (var yy = y0 + 6; yy < h - 12; yy += 9) for (var xx = x0 + 2 + ((yy / 9 | 0) % 2) * 7; xx < x1 - 8; xx += 14) rect(g, xx, yy, 12, 7, '#a8937a');
            box(g, x0 - 4, y0 - 6, x1 - x0 + 8, 8, '#6e4527');
            var fx0 = w * 0.3, fx1 = w * 0.7, fy0 = h * 0.6;
            g.fillStyle = '#1b1210'; g.beginPath(); g.moveTo(fx0, h - 10); g.lineTo(fx0, fy0 + 8); g.quadraticCurveTo(w / 2, fy0 - 6, fx1, fy0 + 8); g.lineTo(fx1, h - 10); g.closePath(); g.fill();
            g.fillStyle = '#ff9a3d'; g.beginPath(); g.moveTo(w * 0.38, h - 12); g.quadraticCurveTo(w * 0.42, h * 0.72, w * 0.47, h * 0.68); g.quadraticCurveTo(w * 0.5, h * 0.78, w * 0.53, h * 0.66); g.quadraticCurveTo(w * 0.6, h * 0.76, w * 0.62, h - 12); g.closePath(); g.fill();
            g.fillStyle = '#ffe07a'; g.beginPath(); g.moveTo(w * 0.44, h - 12); g.quadraticCurveTo(w * 0.48, h * 0.78, w * 0.5, h * 0.74); g.quadraticCurveTo(w * 0.53, h * 0.8, w * 0.56, h - 12); g.closePath(); g.fill();
            rect(g, w * 0.36, h - 14, w * 0.28, 4, '#5a3a1e');
            // 벽난로 위: 거울/그림 + 촛대
            frame(g, w * 0.28, h * 0.12, w * 0.44, h * 0.24, true); landscape(g, w * 0.28 + 4, h * 0.12 + 4, w * 0.44 - 8, h * 0.24 - 8, 7);
            rect(g, w * 0.14, y0 - 16, 4, 10, '#fff3d6'); rect(g, w * 0.82, y0 - 16, 4, 10, '#fff3d6');
            g.fillStyle = '#ffcf5a'; g.beginPath(); g.arc(w * 0.14 + 2, y0 - 18, 2, 0, TAU); g.arc(w * 0.82 + 2, y0 - 18, 2, 0, TAU); g.fill();
        },
        tv: function (g, w, h) {
            box(g, w * 0.08, h * 0.66, w * 0.84, h * 0.34 - 9, '#7a5230');
            rect(g, w * 0.14, h * 0.74, w * 0.32, h * 0.12, '#5a3a1e'); rect(g, w * 0.54, h * 0.74, w * 0.32, h * 0.12, '#5a3a1e');
            rect(g, w * 0.16, h * 0.32, w * 0.68, h * 0.3, '#1b1d22'); rect(g, w * 0.18, h * 0.34, w * 0.64, h * 0.26, '#2c3e58');
            g.fillStyle = 'rgba(140,190,255,0.35)'; g.fillRect(w * 0.18, h * 0.34, w * 0.3, h * 0.26);
            rect(g, w * 0.46, h * 0.62, w * 0.08, h * 0.04, '#1b1d22');
            plant(g, w * 0.86, h * 0.66, 0.7);
        },
        // 2층
        bed: function (g, w, h) {
            // 머리판 + 베개 + 이불(벽에 붙은 침대 머리쪽)
            box(g, w * 0.06, h * 0.36, w * 0.88, h * 0.34, '#8a5d35');
            rect(g, w * 0.1, h * 0.4, w * 0.8, h * 0.08, '#a87a4c');
            box(g, w * 0.04, h * 0.62, w * 0.92, h * 0.38 - 9, '#5b7fb8');
            g.fillStyle = '#fbf7ee'; rrect(g, w * 0.12, h * 0.52, w * 0.34, h * 0.13, 6); g.fill(); rrect(g, w * 0.54, h * 0.52, w * 0.34, h * 0.13, 6); g.fill();
            rect(g, w * 0.04, h * 0.7, w * 0.92, 4, '#f4f0e6');
            for (var i = 0; i < 6; i++) rect(g, w * 0.08 + i * w * 0.15, h * 0.76, w * 0.08, h * 0.08, 'rgba(255,255,255,0.25)');
            sconce(g, w * 0.5, h * 0.22);
        },
        desk: function (g, w, h, th, fl) {
            box(g, w * 0.1, h * 0.58, w * 0.8, 6, '#9a6a3a');
            rect(g, w * 0.14, h * 0.58 + 6, 5, h * 0.42 - 15, '#6e4527'); rect(g, w * 0.82, h * 0.58 + 6, 5, h * 0.42 - 15, '#6e4527');
            box(g, w * 0.56, h * 0.62, w * 0.28, h * 0.2, '#9a6a3a');
            // 스탠드 + 책 + 지구본
            rect(g, w * 0.22, h * 0.48, 3, h * 0.1, '#333'); g.fillStyle = '#e8b84a'; g.beginPath(); g.moveTo(w * 0.16, h * 0.48); g.lineTo(w * 0.3, h * 0.48); g.lineTo(w * 0.26, h * 0.4); g.lineTo(w * 0.2, h * 0.4); g.closePath(); g.fill();
            books(g, w * 0.4, h * 0.5, w * 0.2, h * 0.08, 77 + fl);
            g.fillStyle = '#4f8fc0'; g.beginPath(); g.arc(w * 0.72, h * 0.5, 7, 0, TAU); g.fill(); g.fillStyle = '#6fb05a'; g.beginPath(); g.arc(w * 0.7, h * 0.49, 3, 0, TAU); g.fill();
            frame(g, w * 0.3, h * 0.14, w * 0.4, h * 0.22, th.trimGold); landscape(g, w * 0.3 + 4, h * 0.14 + 4, w * 0.4 - 8, h * 0.22 - 8, 51 + fl);
        },
        wardrobe: function (g, w, h) {
            box(g, w * 0.1, h * 0.12, w * 0.8, h * 0.88 - 9, '#b98a56');
            rect(g, w * 0.5 - 1, h * 0.14, 2, h * 0.84 - 13, '#6e4527');
            for (var i = 0; i < 2; i++) { var px = w * (0.14 + i * 0.38); rect(g, px, h * 0.18, w * 0.3, h * 0.3, '#a47645'); rect(g, px, h * 0.54, w * 0.3, h * 0.3, '#a47645'); }
            rect(g, w * 0.46, h * 0.5, 2, 8, '#f2c14e'); rect(g, w * 0.52, h * 0.5, 2, 8, '#f2c14e');
            box(g, w * 0.08, h * 0.1, w * 0.84, 6, '#8a5d35');
        },
        poster: function (g, w, h, th, fl) {
            var r = rng(90 + fl);
            rect(g, w * 0.28, h * 0.16, w * 0.44, h * 0.4, '#f8f4ea');
            rect(g, w * 0.31, h * 0.19, w * 0.38, h * 0.26, r() < 0.5 ? '#f2a65a' : '#7ec4cf');
            g.fillStyle = '#ffffff'; g.beginPath(); g.arc(w * 0.5, h * 0.3, h * 0.07, 0, TAU); g.fill();
            rect(g, w * 0.34, h * 0.48, w * 0.32, 3, '#555'); rect(g, w * 0.38, h * 0.52, w * 0.24, 2, '#888');
            rect(g, w * 0.48, h * 0.14, 4, 4, '#e8546a');
            plant(g, w * 0.5, h * 0.9, 1.0);
        },
        // 3층(금고방)
        display: function (g, w, h) {
            box(g, w * 0.12, h * 0.14, w * 0.76, h * 0.86 - 9, '#4a2c18');
            rect(g, w * 0.16, h * 0.18, w * 0.68, h * 0.5, '#20343a');
            g.fillStyle = 'rgba(170,220,235,0.22)'; g.fillRect(w * 0.16, h * 0.18, w * 0.68, h * 0.5);
            for (var s = 0; s < 2; s++) {
                var sy = h * (0.38 + s * 0.26);
                rect(g, w * 0.16, sy, w * 0.68, 3, '#d4a645');
                for (var c = 0; c < 5; c++) { g.fillStyle = c % 2 ? '#f2c14e' : '#ffd96b'; g.beginPath(); g.ellipse(w * (0.24 + c * 0.13), sy - 4, 5, 3, 0, 0, TAU); g.fill(); }
                g.fillStyle = '#e8c35a'; g.beginPath(); g.moveTo(w * 0.42, sy - 4); g.lineTo(w * 0.5, sy - 18); g.lineTo(w * 0.58, sy - 4); g.closePath(); g.fill();
            }
            g.strokeStyle = 'rgba(255,255,255,0.4)'; g.lineWidth = 2; g.beginPath(); g.moveTo(w * 0.22, h * 0.3); g.lineTo(w * 0.34, h * 0.2); g.stroke();
            rect(g, w * 0.12, h * 0.72, w * 0.76, 3, '#d4a645');
        },
        portrait: function (g, w, h) {
            frame(g, w * 0.3, h * 0.12, w * 0.4, h * 0.46, true);
            var x = w * 0.3 + 4, y = h * 0.12 + 4, pw = w * 0.4 - 8, ph = h * 0.46 - 8;
            g.fillStyle = lin(g, 0, y, 0, y + ph, [0, '#5a3a5a', 1, '#2a1a2a']); g.fillRect(x, y, pw, ph);
            g.fillStyle = '#e9c29a'; g.beginPath(); g.arc(x + pw / 2, y + ph * 0.38, pw * 0.2, 0, TAU); g.fill();
            g.fillStyle = '#3a2a1a'; g.beginPath(); g.arc(x + pw / 2, y + ph * 0.3, pw * 0.22, Math.PI, 0); g.fill();
            g.fillStyle = '#7a2230'; g.beginPath(); g.moveTo(x + pw * 0.15, y + ph); g.quadraticCurveTo(x + pw / 2, y + ph * 0.5, x + pw * 0.85, y + ph); g.fill();
            g.fillStyle = '#f2c14e'; g.beginPath(); g.moveTo(x + pw * 0.36, y + ph * 0.18); g.lineTo(x + pw * 0.4, y + ph * 0.08); g.lineTo(x + pw * 0.5, y + ph * 0.15); g.lineTo(x + pw * 0.6, y + ph * 0.08); g.lineTo(x + pw * 0.64, y + ph * 0.18); g.closePath(); g.fill();
            sconce(g, w * 0.16, h * 0.34); sconce(g, w * 0.84, h * 0.34);
        },
        banner: function (g, w, h) {
            var x0 = w * 0.32, x1 = w * 0.68;
            rect(g, x0 - 4, h * 0.1, x1 - x0 + 8, 4, '#d4a645');
            g.fillStyle = '#a3242f'; g.beginPath(); g.moveTo(x0, h * 0.12); g.lineTo(x1, h * 0.12); g.lineTo(x1, h * 0.6); g.lineTo(w / 2, h * 0.52); g.lineTo(x0, h * 0.6); g.closePath(); g.fill();
            rect(g, x0 + 3, h * 0.12, 2, h * 0.44, '#d4a645'); rect(g, x1 - 5, h * 0.12, 2, h * 0.44, '#d4a645');
            g.fillStyle = '#f2c14e'; g.beginPath(); g.arc(w / 2, h * 0.3, w * 0.08, 0, TAU); g.fill();
            g.fillStyle = '#a3242f'; g.beginPath(); g.arc(w / 2, h * 0.3, w * 0.05, 0, TAU); g.fill();
            box(g, w * 0.36, h * 0.76, w * 0.28, h * 0.24 - 9, '#5a3824');
            g.fillStyle = '#f2c14e'; g.beginPath(); g.moveTo(w * 0.42, h * 0.76); g.lineTo(w * 0.5, h * 0.64); g.lineTo(w * 0.58, h * 0.76); g.fill();
        }
    };
    // 벽(실내) 그림: 테마 + 소품
    function paintInWall(fl, prop) {
        var th = THEMES[fl] || THEMES[0];
        return function (g, w, h) {
            wallBase(g, w, h, th);
            var tall = prop === 'bookcase' || prop === 'wardrobe' || prop === 'fridge' || prop === 'display' || prop === 'counter' || prop === 'stove' || prop === 'fireplace';
            wallTrim(g, w, h, th, tall);
            // 바닥 쪽 그림자(가구 접지)
            (PROPS[prop] || PROPS.plain)(g, w, h, th, fl);
        };
    }

    // ---------- 바닥 ----------
    function planks(g, w, h, c0, c1, n, seed, dark) {
        var r = rng(seed), ph = h / n;
        for (var i = 0; i < n; i++) {
            var y = i * ph, off = r() * w;
            for (var k = -2; k < 2; k++) {
                var x = off + k * w * 0.67;
                var t = r(), col = t < 0.33 ? c0 : t < 0.66 ? c1 : shade(c0, -0.08);
                rect(g, x, y, w * 0.67, ph, col);
                rect(g, x, y, 1.5, ph, dark);
            }
            rect(g, 0, y, w, 1.5, dark);
            rect(g, 0, y + 1.5, w, 1, 'rgba(255,240,210,0.25)');
        }
        grain(g, 0, 0, w, h, 12, 70, 3, seed + 3);
    }
    var FLOORS = {
        oak: function (g, w, h) { planks(g, w, h, '#c48d52', '#b57f47', 5, 101, 'rgba(70,40,15,0.6)'); },
        maple: function (g, w, h) { planks(g, w, h, '#dcb784', '#d1aa74', 6, 107, 'rgba(110,70,30,0.45)'); },
        walnut: function (g, w, h) {
            // 바구니 짜임 쪽마루(2x2 블록, 가로·세로 번갈아) — 이음매 없이 반복
            var r = rng(113), B = w / 2, n = 4, cols = ['#7a4e2d', '#6e4527', '#855633', '#73492a'];
            for (var j = 0; j < 2; j++) for (var i = 0; i < 2; i++) {
                var hor = (i + j) % 2 === 0, x0 = i * B, y0 = j * B;
                for (var k = 0; k < n; k++) {
                    var col = cols[(r() * cols.length) | 0];
                    if (hor) { rect(g, x0, y0 + k * B / n, B, B / n, col); rect(g, x0, y0 + k * B / n, B, 1.5, 'rgba(30,15,5,0.7)'); rect(g, x0, y0 + k * B / n + 1.5, B, 1, 'rgba(255,220,180,0.18)'); }
                    else { rect(g, x0 + k * B / n, y0, B / n, B, col); rect(g, x0 + k * B / n, y0, 1.5, B, 'rgba(30,15,5,0.7)'); rect(g, x0 + k * B / n + 1.5, y0, 1, B, 'rgba(255,220,180,0.18)'); }
                }
                rect(g, x0, y0, B, 1.5, 'rgba(30,15,5,0.8)'); rect(g, x0, y0, 1.5, B, 'rgba(30,15,5,0.8)');
            }
            grain(g, 0, 0, w, h, 9, 40, 6, 117);
        },
        tile: function (g, w, h) {
            for (var y = 0; y < 4; y++) for (var x = 0; x < 4; x++) {
                var c = (x + y) % 2 ? '#5aa39a' : '#efe6d2';
                rect(g, x * w / 4, y * h / 4, w / 4, h / 4, '#b9b2a2');
                rect(g, x * w / 4 + 1, y * h / 4 + 1, w / 4 - 2, h / 4 - 2, c);
                rect(g, x * w / 4 + 1, y * h / 4 + 1, w / 4 - 2, 2, 'rgba(255,255,255,0.35)');
            }
            grain(g, 0, 0, w, h, 5, 16, 16, 121);
        },
        slate: function (g, w, h) {
            var r = rng(131);
            rect(g, 0, 0, w, h, '#5c5a57');
            for (var y = 0; y < 2; y++) for (var x = 0; x < 2; x++) { var c = ['#7d7a75', '#8a8781', '#716e69'][(r() * 3) | 0]; rect(g, x * w / 2 + 2, y * h / 2 + 2, w / 2 - 4, h / 2 - 4, c); }
            grain(g, 0, 0, w, h, 14, 20, 20, 133);
        },
        marble: function (g, w, h) {
            for (var y = 0; y < 2; y++) for (var x = 0; x < 2; x++) {
                var dark = (x + y) % 2 === 1;
                rect(g, x * w / 2, y * h / 2, w / 2, h / 2, dark ? '#2a2f3a' : '#ebe6dc');
            }
            grain(g, 0, 0, w, h, 12, 40, 12, 141);
            g.strokeStyle = 'rgba(212,166,69,0.9)'; g.lineWidth = 2; g.strokeRect(1, 1, w - 2, h - 2);
        },
        deck: function (g, w, h) {
            var n = 6, ph = h / n, r = rng(151);
            for (var i = 0; i < n; i++) { var c = r() < 0.5 ? '#a8774a' : '#9a6c41'; rect(g, 0, i * ph, w, ph, c); rect(g, 0, i * ph, w, 2, '#4a2e17'); rect(g, w * 0.15, i * ph + ph / 2 - 1, 2, 2, '#4a2e17'); rect(g, w * 0.85, i * ph + ph / 2 - 1, 2, 2, '#4a2e17'); }
            grain(g, 0, 0, w, h, 10, 80, 3, 153);
        }
    };
    // 러그(여러 칸): 한 장 캔버스에 그린 뒤 칸 단위로 자름. kind: red|navy|royal|runner|mat
    var rugCanvas = {};
    function rugImage(kind, cw, ch, base) {
        var key = kind + cw + 'x' + ch + base;
        if (rugCanvas[key]) return rugCanvas[key];
        var S = 128, c = document.createElement('canvas'); c.width = cw * S; c.height = ch * S;
        var g = c.getContext('2d');
        // 바닥 깔기(칸마다 같은 바닥 그림)
        var fc = document.createElement('canvas'); fc.width = S; fc.height = S;
        (FLOORS[base] || FLOORS.oak)(fc.getContext('2d'), S, S);
        for (var y = 0; y < ch; y++) for (var x = 0; x < cw; x++) g.drawImage(fc, x * S, y * S);
        var W = c.width, H = c.height, m = 22;
        var pal = kind === 'navy' ? ['#24395e', '#e2b04a', '#3b5a8a', '#f4efe2'] :
            kind === 'royal' ? ['#8e1f2a', '#e2b04a', '#5a1018', '#f2d27a'] :
                kind === 'runner' ? ['#a3242f', '#e2b04a', '#6a1219', '#f2d27a'] :
                    kind === 'mat' ? ['#6b4a2f', '#c9a36a', '#4a321f', '#e6cf9c'] : ['#b5493c', '#f0d9a8', '#7a2a22', '#3f6f73'];
        // 그림자
        g.fillStyle = 'rgba(0,0,0,0.25)'; rrect(g, m - 3, m + 4, W - 2 * m + 6, H - 2 * m + 2, 18); g.fill();
        g.fillStyle = pal[0]; rrect(g, m, m, W - 2 * m, H - 2 * m, 14); g.fill();
        g.strokeStyle = pal[1]; g.lineWidth = 7; rrect(g, m + 10, m + 10, W - 2 * m - 20, H - 2 * m - 20, 10); g.stroke();
        g.strokeStyle = pal[2]; g.lineWidth = 3; rrect(g, m + 22, m + 22, W - 2 * m - 44, H - 2 * m - 44, 8); g.stroke();
        if (kind !== 'mat') {
            // 가운데 무늬(마름모 + 꽃)
            var cx = W / 2, cy = H / 2, rx = Math.max(20, Math.min(W / 2 - m - 50, 70)), ry = Math.max(20, Math.min(H / 2 - m - 50, 52));
            if (kind === 'runner') { rx = W / 2 - m - 40; ry = Math.max(16, H / 2 - m - 34); }
            g.fillStyle = pal[2]; g.beginPath(); g.moveTo(cx, cy - ry); g.lineTo(cx + rx, cy); g.lineTo(cx, cy + ry); g.lineTo(cx - rx, cy); g.closePath(); g.fill();
            g.strokeStyle = pal[1]; g.lineWidth = 4; g.stroke();
            g.fillStyle = pal[3];
            for (var p = 0; p < 8; p++) { var a = p / 8 * TAU; g.beginPath(); g.ellipse(cx + Math.cos(a) * 16, cy + Math.sin(a) * 16, 10, 5, a, 0, TAU); g.fill(); }
            g.fillStyle = pal[1]; g.beginPath(); g.arc(cx, cy, 9, 0, TAU); g.fill();
            // 테두리 점무늬
            g.fillStyle = pal[3];
            for (var t = m + 34; t < W - m - 30; t += 22) { g.beginPath(); g.arc(t, m + 16, 3, 0, TAU); g.arc(t, H - m - 16, 3, 0, TAU); g.fill(); }
            for (var s = m + 34; s < H - m - 30; s += 22) { g.beginPath(); g.arc(m + 16, s, 3, 0, TAU); g.arc(W - m - 16, s, 3, 0, TAU); g.fill(); }
        } else {
            g.fillStyle = pal[3]; g.font = 'bold 22px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
            for (var q = 0; q < 6; q++) rect(g, m + 30, m + 30 + q * 10, W - 2 * m - 60, 3, pal[2]);
        }
        // 술(가장자리)
        g.fillStyle = pal[3];
        for (var f = m + 6; f < W - m - 4; f += 6) { rect(g, f, m - 6, 2, 6, pal[3]); rect(g, f, H - m, 2, 6, pal[3]); }
        grain(g, m, m, W - 2 * m, H - 2 * m, 7, 6, 6, 171, W, H);
        rugCanvas[key] = c;
        return c;
    }

    // ---------- 천장 ----------
    var CEILS = {
        beams: function (g, w, h, lamp) {
            rect(g, 0, 0, w, h, '#f1e7d2'); grain(g, 0, 0, w, h, 6, 24, 24, 181);
            rect(g, 0, h * 0.42, w, h * 0.16, '#7a5230'); rect(g, 0, h * 0.42, w, 3, '#9a6c41'); rect(g, 0, h * 0.58 - 3, w, 3, '#4a2e17');
            grain(g, 0, h * 0.42, w, h * 0.16, 10, 60, 3, 183);
            if (lamp) lampFix(g, w, h, '#2b2b2b');
        },
        plaster: function (g, w, h, lamp) {
            rect(g, 0, 0, w, h, '#f6f3ec'); grain(g, 0, 0, w, h, 5, 20, 20, 191);
            g.strokeStyle = 'rgba(180,170,150,0.35)'; g.lineWidth = 1; g.strokeRect(0.5, 0.5, w - 1, h - 1);
            if (lamp) {
                g.strokeStyle = 'rgba(200,190,170,0.8)'; g.lineWidth = 2; g.beginPath(); g.arc(w / 2, h / 2, 26, 0, TAU); g.stroke();
                lampFix(g, w, h, '#d9d2c2');
            }
        },
        coffer: function (g, w, h, lamp) {
            rect(g, 0, 0, w, h, '#4a2c18');
            rect(g, 10, 10, w - 20, h - 20, '#2a3f44'); rect(g, 10, 10, w - 20, 3, '#1a2a2e');
            g.strokeStyle = '#d4a645'; g.lineWidth = 2; g.strokeRect(14, 14, w - 28, h - 28);
            grain(g, 0, 0, w, h, 6, 20, 20, 197);
            if (lamp) {
                // 샹들리에(위에서 본 모양)
                g.fillStyle = 'rgba(255,220,130,0.35)'; g.beginPath(); g.arc(w / 2, h / 2, 34, 0, TAU); g.fill();
                g.fillStyle = '#d4a645'; g.beginPath(); g.arc(w / 2, h / 2, 14, 0, TAU); g.fill();
                for (var i = 0; i < 6; i++) { var a = i / 6 * TAU; g.fillStyle = '#fff4c8'; g.beginPath(); g.arc(w / 2 + Math.cos(a) * 22, h / 2 + Math.sin(a) * 22, 4, 0, TAU); g.fill(); }
                g.fillStyle = '#fff8dc'; g.beginPath(); g.arc(w / 2, h / 2, 6, 0, TAU); g.fill();
            }
        }
    };
    function lampFix(g, w, h, rim) {
        var gr = g.createRadialGradient(w / 2, h / 2, 2, w / 2, h / 2, 30);
        gr.addColorStop(0, 'rgba(255,246,210,1)'); gr.addColorStop(0.4, 'rgba(255,225,150,0.7)'); gr.addColorStop(1, 'rgba(255,225,150,0)');
        g.fillStyle = gr; g.fillRect(w / 2 - 30, h / 2 - 30, 60, 60);
        g.fillStyle = rim; g.beginPath(); g.arc(w / 2, h / 2, 10, 0, TAU); g.fill();
        g.fillStyle = '#fffbe8'; g.beginPath(); g.arc(w / 2, h / 2, 7, 0, TAU); g.fill();
    }

    // ---------- 마당 ----------
    function paintGrass(variant) {
        return function (g, w, h) {
            var base = DD.Assets && DD.Assets.get ? DD.Assets.get('tex_grass') : null;
            try { g.drawImage(base, 0, 0, w, h); } catch (e) { rect(g, 0, 0, w, h, '#4f9a3f'); }
            var r = rng(200 + variant);
            if (variant === 1) {
                // 들꽃
                var cols = ['#ffffff', '#f7d548', '#f59ac0', '#b9a6ff'];
                for (var i = 0; i < 14; i++) { var x = r() * w, y = r() * h; g.fillStyle = 'rgba(40,90,30,0.6)'; g.fillRect(x, y + 2, 1.5, 4); g.fillStyle = cols[(r() * 4) | 0]; g.beginPath(); g.arc(x, y, 2.4, 0, TAU); g.fill(); }
            } else if (variant === 2) {
                g.fillStyle = 'rgba(30,70,20,0.18)'; g.beginPath(); g.ellipse(w * 0.5, h * 0.5, w * 0.4, h * 0.3, 0.6, 0, TAU); g.fill();
                for (var k = 0; k < 6; k++) { g.fillStyle = 'rgba(130,120,100,0.8)'; g.beginPath(); g.ellipse(r() * w, r() * h, 3, 2, r() * 3, 0, TAU); g.fill(); }
            } else if (variant === 3) {
                g.fillStyle = 'rgba(200,230,120,0.18)'; g.beginPath(); g.ellipse(w * 0.4, h * 0.6, w * 0.45, h * 0.35, -0.4, 0, TAU); g.fill();
            }
        };
    }
    // 디딤돌 길(문에서 바깥으로). dir: 'v' 세로 길, 'h' 가로 길
    function paintPath(dir) {
        return function (g, w, h) {
            paintGrass(0)(g, w, h);
            var r = rng(dir === 'v' ? 211 : 213);
            for (var i = 0; i < 2; i++) {
                var cx = dir === 'v' ? w * (0.5 + (r() - 0.5) * 0.12) : w * (0.25 + i * 0.5), cy = dir === 'v' ? h * (0.25 + i * 0.5) : h * (0.5 + (r() - 0.5) * 0.12);
                var rx = w * 0.3, ry = h * 0.2; if (dir === 'h') { var q = rx; rx = ry; ry = q; }
                g.fillStyle = 'rgba(20,30,10,0.35)'; g.beginPath(); g.ellipse(cx + 2, cy + 3, rx, ry, 0, 0, TAU); g.fill();
                g.fillStyle = '#b9b2a2'; g.beginPath(); g.ellipse(cx, cy, rx, ry, 0, 0, TAU); g.fill();
                g.fillStyle = '#d4cdbd'; g.beginPath(); g.ellipse(cx - rx * 0.15, cy - ry * 0.2, rx * 0.7, ry * 0.55, 0, 0, TAU); g.fill();
            }
            grain(g, 0, 0, w, h, 6, 12, 12, 215);
        };
    }
    // 집 둘레 꽃밭(흙 + 꽃)
    function paintBed(g, w, h) {
        rect(g, 0, 0, w, h, '#5a3b22');
        grain(g, 0, 0, w, h, 14, 8, 8, 221);
        var r = rng(223), cols = ['#e8546a', '#f7c548', '#f08bd0', '#ffffff', '#ff8a3d', '#9b7bff'];
        for (var i = 0; i < 22; i++) {
            var x = 8 + r() * (w - 16), y = 8 + r() * (h - 16);
            g.fillStyle = '#3f8f3a'; g.beginPath(); g.arc(x, y, 7, 0, TAU); g.fill();
            g.fillStyle = '#5bb04f'; g.beginPath(); g.arc(x - 2, y - 2, 4, 0, TAU); g.fill();
            if (r() < 0.75) { g.fillStyle = cols[(r() * cols.length) | 0]; g.beginPath(); g.arc(x + 1, y - 1, 3.2, 0, TAU); g.fill(); g.fillStyle = '#ffe07a'; g.beginPath(); g.arc(x + 1, y - 1, 1, 0, TAU); g.fill(); }
        }
    }
    // 현관 매트(문 바로 앞 바깥 칸)
    function paintPorch(g, w, h) {
        // 돌 포치 + 매트
        for (var y = 0; y < 2; y++) for (var x = 0; x < 2; x++) { rect(g, x * w / 2, y * h / 2, w / 2, h / 2, '#6f6c66'); rect(g, x * w / 2 + 2, y * h / 2 + 2, w / 2 - 4, h / 2 - 4, (x + y) % 2 ? '#a8a296' : '#b6b0a3'); }
        grain(g, 0, 0, w, h, 10, 16, 16, 231);
        rect(g, w * 0.22, h * 0.3, w * 0.56, h * 0.4, '#4a321f'); rect(g, w * 0.25, h * 0.34, w * 0.5, h * 0.32, '#8a5a35');
        for (var i = 0; i < 6; i++) rect(g, w * 0.27, h * 0.36 + i * h * 0.05, w * 0.46, 2, '#6b4426');
    }

    // ============================================================
    // 집 꾸밈 배치 (층마다 벽 소품·바닥 재료·천장·세움 소품)
    // fp=[x0,y0,x1,y1] 바깥벽 칸 포함. 안쪽 칸 = fp 안쪽 1칸
    // cellAt(x,y,fl) → 문자. 반환: { wall: fn(fl, cx, cy, face) → prop, floor: Array(fl)[ci] → name, ceil: ..., props: [...] }
    // face: 'n'|'s'|'w'|'e' (벽이 방 안에서 볼 때 어느 쪽 벽인지)
    // ============================================================
    function design(fp, GW, cellAt, stairs, heart, heartFl, mounts) {
        var ix0 = fp[0] + 1, iy0 = fp[1] + 1, ix1 = fp[2] - 1, iy1 = fp[3] - 1;
        var iw = ix1 - ix0 + 1, ih = iy1 - iy0 + 1;
        var floorMat = [], ceilMat = [], walls = [{}, {}, {}], props = [];
        function stairCell(fl, x, y) { for (var i = 0; i < stairs.length; i++) if (stairs[i].fl === fl && stairs[i].x === x && stairs[i].y === y) return true; return false; }
        function busy(fl, x, y) {
            if (stairCell(fl, x, y)) return true;
            for (var i = 0; i < stairs.length; i++) if (stairs[i].fl === fl && stairs[i].land[0] === x && stairs[i].land[1] === y) return true;
            if (heart && fl === heartFl && Math.abs(heart[0] - x) <= 0 && Math.abs(heart[1] - y) <= 0) return true;
            var c = cellAt(x, y, fl); return c === 'U' || c === 'L' || c === 'H' || (fl === 0 && c === 'V');   // V: 2부 지하 계단 구멍
        }
        // 부엌: 1층 동쪽 두 줄
        var kx0 = ix1 - 1;
        for (var fl = 0; fl < 3; fl++) {
            var fm = {}, cm = {};
            for (var y = fp[1]; y <= fp[3]; y++) for (var x = fp[0]; x <= fp[2]; x++) {
                var k = y * GW + x;
                if (fl === 0) fm[k] = (x >= kx0 && x <= ix1) ? 'tile' : 'oak';
                else if (fl === 1) fm[k] = 'maple';
                else fm[k] = 'walnut';
                // 천장: 2칸마다 조명
                var lamp = ((x - ix0) % 3 === 1) && ((y - iy0) % 3 === 1);
                cm[k] = (fl === 0 ? 'beams' : fl === 1 ? 'plaster' : 'coffer') + (lamp ? '_l' : '');
            }
            floorMat.push(fm); ceilMat.push(cm);
        }
        // 러그
        function rug(fl, kind, x0, y0, w, h, base) {
            if (w < 1 || h < 1) return;
            for (var yy = 0; yy < h; yy++) for (var xx = 0; xx < w; xx++) floorMat[fl][(y0 + yy) * GW + x0 + xx] = 'rug:' + kind + ':' + w + ':' + h + ':' + xx + ':' + yy + ':' + base;
        }
        // 1층 거실 러그(부엌 제외 영역 가운데)
        var lw = Math.max(1, Math.min(4, kx0 - ix0 - 2)), lh = Math.max(1, Math.min(3, ih - 3));
        rug(0, 'red', ix0 + Math.max(1, ((kx0 - ix0 - lw) / 2) | 0), iy0 + Math.max(1, ((ih - lh) / 2) | 0), lw, lh, 'oak');
        // 2층 러그
        var mw = Math.max(1, Math.min(4, iw - 3)), mh = Math.max(1, Math.min(3, ih - 3));
        rug(1, 'navy', ix0 + (((iw - mw) / 2) | 0), iy0 + (((ih - mh) / 2) | 0), mw, mh, 'maple');
        // 3층: 금고 아래 러그 + 계단에서 금고까지 붉은 길
        if (heart) {
            var hx = heart[0], hy = heart[1];
            rug(2, 'royal', Math.max(ix0, hx - 1), Math.max(iy0, hy - 1), Math.min(3, ix1 - Math.max(ix0, hx - 1) + 1), Math.min(3, iy1 - Math.max(iy0, hy - 1) + 1), 'walnut');
        }
        // 문 안쪽 매트(1층 문 칸 바로 안쪽)
        for (var dx = fp[0]; dx <= fp[2]; dx++) {
            if (cellAt(dx, fp[1], 0) === 'D' && !busy(0, dx, fp[1] + 1)) floorMat[0][(fp[1] + 1) * GW + dx] = 'rug:mat:1:1:0:0:' + floorMat[0][(fp[1] + 1) * GW + dx];
            if (cellAt(dx, fp[3], 0) === 'D' && !busy(0, dx, fp[3] - 1)) floorMat[0][(fp[3] - 1) * GW + dx] = 'rug:mat:1:1:0:0:' + floorMat[0][(fp[3] - 1) * GW + dx];
        }
        // 벽 소품: 층마다 목록을 돌려 씀(창·문·계단 칸은 render 가 그림)
        var lists = [
            { n: ['picture', 'shelf', 'clock', 'pictures2'], s: ['tv', 'picture', 'bookcase', 'sconces'], w: ['fireplace', 'bookcase', 'pictures2', 'shelf'], e: ['counter', 'stove', 'counter', 'fridge'] },
            { n: ['wardrobe', 'poster', 'desk', 'shelf'], s: ['bed', 'picture', 'bookcase', 'poster'], w: ['desk', 'pictures2', 'wardrobe', 'clock'], e: ['bookcase', 'poster', 'bed', 'picture'] },
            { n: ['display', 'banner', 'portrait', 'display'], s: ['portrait', 'display', 'banner', 'bookcase'], w: ['banner', 'display', 'portrait', 'sconces'], e: ['display', 'portrait', 'banner', 'display'] }
        ];
        for (var f2 = 0; f2 < 3; f2++) {
            var L = lists[f2];
            var put = function (face, x, y, i, inKitchen) {
                var arr = L[face], p = arr[i % arr.length];
                if (f2 === 0 && inKitchen) p = (i % 3 === 1) ? 'stove' : (i % 3 === 2 ? 'fridge' : 'counter');
                else if (f2 === 0 && (p === 'counter' || p === 'stove' || p === 'fridge')) p = 'picture';
                walls[f2][face + (y * GW + x)] = p;
            };
            for (var xx2 = ix0; xx2 <= ix1; xx2++) { put('n', xx2, fp[1], xx2 - ix0, xx2 >= kx0); put('s', xx2, fp[3], xx2 - ix0 + 1, xx2 >= kx0); }
            for (var yy2 = iy0; yy2 <= iy1; yy2++) { put('w', fp[0], yy2, yy2 - iy0, false); put('e', fp[2], yy2, yy2 - iy0, true); }
            // 1층 벽난로는 서쪽 벽 가운데 한 곳만
            if (f2 === 0) {
                var mid = iy0 + ((ih / 2) | 0);
                for (var yy3 = iy0; yy3 <= iy1; yy3++) if (walls[0]['w' + (yy3 * GW + fp[0])] === 'fireplace' && yy3 !== mid) walls[0]['w' + (yy3 * GW + fp[0])] = 'bookcase';
                walls[0]['w' + (mid * GW + fp[0])] = 'fireplace';
            }
        }
        // 2부 지하 계단 구멍(1층 V·L) 옆 벽에는 소품을 두지 않음(구멍 위에 떠 보임)
        for (var hy = fp[1]; hy <= fp[3]; hy++) for (var hx = fp[0]; hx <= fp[2]; hx++) {
            var hc = cellAt(hx, hy, 0);
            if (hc !== 'V' && hc !== 'L') continue;
            if (hx === fp[0] + 1) delete walls[0]['w' + (hy * GW + fp[0])];
            if (hx === fp[2] - 1) delete walls[0]['e' + (hy * GW + fp[2])];
            if (hy === fp[1] + 1) delete walls[0]['n' + (fp[1] * GW + hx)];
            if (hy === fp[3] - 1) delete walls[0]['s' + (fp[3] * GW + hx)];
        }
        // 세움 소품(구석 — 플레이어가 닿지 않는 벽 가까이): 화분·스탠드·촛대
        var corners = [[ix0, iy0, 1, 1], [ix1, iy0, -1, 1], [ix0, iy1, 1, -1], [ix1, iy1, -1, -1]];
        var kinds = [['plant', 'lampstand', 'plant', 'plant'], ['plant', 'plant', 'lampstand', 'plant'], ['candle', 'plant', 'candle', 'candle']];
        for (var f3 = 0; f3 < 3; f3++) for (var c = 0; c < 4; c++) {
            var co = corners[c];
            if (busy(f3, co[0], co[1])) continue;
            var mx = co[0] + 0.5 - co[2] * 0.5 + co[2] * 0.3, my = co[1] + 0.5 - co[3] * 0.5 + co[3] * 0.3;
            var bad = false;
            for (var mi = 0; mi < (mounts || []).length; mi++) { var mt = mounts[mi]; if ((mt.fl | 0) === f3 && Math.abs(mt.x + 0.5 - mx) < 0.8 && Math.abs(mt.y + 0.5 - my) < 0.8) bad = true; }
            if (f3 === 0 && co[0] >= kx0) continue;   // 부엌 구석은 비움
            if (!bad) props.push({ fl: f3, x: mx, y: my, kind: kinds[f3][c] });
        }
        return { floor: floorMat, ceil: ceilMat, walls: walls, props: props };
    }

    // ---------- 세움 소품 스프라이트 ----------
    var SPR = {
        plant: function (g, w, h) {
            g.clearRect(0, 0, w, h);
            box(g, w * 0.3, h * 0.66, w * 0.4, h * 0.32, '#c46a3c');
            rect(g, w * 0.28, h * 0.66, w * 0.44, 5, '#d98457');
            var r = rng(5);
            for (var i = 0; i < 16; i++) {
                var a = -Math.PI / 2 + (r() - 0.5) * 2.4, L = h * (0.2 + r() * 0.3);
                var x = w / 2 + Math.cos(a) * L * 0.6, y = h * 0.64 + Math.sin(a) * L;
                g.fillStyle = r() < 0.5 ? '#3f8f3a' : '#5bb04f';
                g.beginPath(); g.ellipse(x, y, w * 0.08, h * 0.035, a, 0, TAU); g.fill();
            }
        },
        lampstand: function (g, w, h) {
            g.clearRect(0, 0, w, h);
            rect(g, w * 0.36, h * 0.95, w * 0.28, h * 0.05, '#3a2a1a');
            rect(g, w * 0.48, h * 0.25, w * 0.04, h * 0.7, '#4a3a2a');
            g.fillStyle = '#f6d58f'; g.beginPath(); g.moveTo(w * 0.3, h * 0.3); g.lineTo(w * 0.7, h * 0.3); g.lineTo(w * 0.6, h * 0.08); g.lineTo(w * 0.4, h * 0.08); g.closePath(); g.fill();
            g.fillStyle = 'rgba(255,255,255,0.4)'; g.fillRect(w * 0.42, h * 0.1, w * 0.05, h * 0.18);
        },
        candle: function (g, w, h) {
            g.clearRect(0, 0, w, h);
            rect(g, w * 0.34, h * 0.93, w * 0.32, h * 0.07, '#b8862a');
            rect(g, w * 0.46, h * 0.4, w * 0.08, h * 0.54, '#d4a645'); rect(g, w * 0.47, h * 0.4, w * 0.02, h * 0.54, '#f3d27a');
            rect(g, w * 0.26, h * 0.38, w * 0.48, h * 0.04, '#d4a645');
            for (var i = 0; i < 3; i++) { var x = w * (0.28 + i * 0.2); rect(g, x, h * 0.24, w * 0.06, h * 0.14, '#fff3d6'); g.fillStyle = '#ffcf5a'; g.beginPath(); g.ellipse(x + w * 0.03, h * 0.2, w * 0.035, h * 0.045, 0, 0, TAU); g.fill(); }
        }
    };

    DD.Gfx = {
        facade: paintFacade,
        extWindow: paintExtWindow,
        layerWindow: paintLayerWindow,
        door: paintDoor,
        shingles: paintShingles,
        soffit: paintSoffit,
        inWall: paintInWall,
        floor: function (name) { return FLOORS[name] || FLOORS.oak; },
        ceil: function (name, lamp) { var f = CEILS[name] || CEILS.plaster; return function (g, w, h) { f(g, w, h, lamp); }; },
        rugSlice: function (kind, cw, ch, xx, yy, base) {
            return function (g, w, h) { var c = rugImage(kind, cw, ch, base); g.drawImage(c, xx * 128, yy * 128, 128, 128, 0, 0, w, h); };
        },
        grass: paintGrass,
        path: paintPath,
        bed: paintBed,
        porch: paintPorch,
        deck: FLOORS.deck,
        sprite: function (kind) { return SPR[kind] || SPR.plant; },
        design: design,
        hash2: hash2
    };
})();
