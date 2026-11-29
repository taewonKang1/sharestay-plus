(function () {
    'use strict';

    // ============================================================
    // Zombie House — assets.js
    // 역할: 이미지 비동기 로드 + 코드 대체 그림(캔버스) + 픽셀 캐시
    // 규칙: get(key) 절대 null 금지. preload(onProgress) → Promise(8초).
    // ============================================================

    var DD = window.DD = window.DD || {};

    // ---------- 캔버스/2d 컨텍스트 헬퍼 ----------
    function makeCanvas(w, h) {
        var c = document.createElement('canvas');
        c.width = w;
        c.height = h;
        return c;
    }
    function ctx2d(c) {
        return c.getContext('2d');
    }
    function roundRect(g, x, y, w, h, r) {
        r = Math.min(r, w / 2, h / 2);
        g.beginPath();
        g.moveTo(x + r, y);
        g.arcTo(x + w, y, x + w, y + h, r);
        g.arcTo(x + w, y + h, x, y + h, r);
        g.arcTo(x, y + h, x, y, r);
        g.arcTo(x, y, x + w, y, r);
        g.closePath();
    }
    function fillCircle(g, x, y, r, color) {
        g.fillStyle = color;
        g.beginPath();
        g.arc(x, y, r, 0, Math.PI * 2);
        g.fill();
    }
    function fillRect(g, x, y, w, h, color) {
        g.fillStyle = color;
        g.fillRect(x, y, w, h);
    }
    function strokeRect(g, x, y, w, h, color, lw) {
        g.strokeStyle = color;
        g.lineWidth = lw || 2;
        g.strokeRect(x, y, w, h);
    }
    function drawStar(g, cx, cy, r, color) {
        g.fillStyle = color;
        g.beginPath();
        for (var i = 0; i < 8; i++) {
            var rr = (i % 2 === 0) ? r : r * 0.4;
            var a = (i / 8) * Math.PI * 2 - Math.PI / 2;
            var px = cx + Math.cos(a) * rr;
            var py = cy + Math.sin(a) * rr;
            if (i === 0) { g.moveTo(px, py); } else { g.lineTo(px, py); }
        }
        g.closePath();
        g.fill();
    }
    function drawText(g, txt, x, y, size, color, align) {
        g.fillStyle = color;
        g.font = 'bold ' + size + 'px sans-serif';
        g.textAlign = align || 'center';
        g.textBaseline = 'middle';
        g.fillText(txt, x, y);
    }
    function shade(hex, amt) {
        var n = parseInt(hex.slice(1), 16);
        var r = (n >> 16) & 255, gg = (n >> 8) & 255, b = n & 255;
        r = Math.max(0, Math.min(255, r + amt));
        gg = Math.max(0, Math.min(255, gg + amt));
        b = Math.max(0, Math.min(255, b + amt));
        return 'rgb(' + r + ',' + gg + ',' + b + ')';
    }

    // ---------- 키 파싱 ----------
    // zombie_<id>_0..3 / _hit ; boss_<id>_0..3 / _hit ; weapon_<gid>[_fire]
    // turret_<tid> ; icon_<id> ; tex_* ; sky ; coin ; projectile_* ; icon
    function parseKey(key) {
        if (key === 'sky') return { kind: 'sky' };
        if (key === 'coin') return { kind: 'coin' };
        if (key === 'icon') return { kind: 'icon' };
        if (key.indexOf('projectile_') === 0) {
            return { kind: 'projectile', sub: key.slice(11) };
        }
        if (key.indexOf('tex_') === 0) {
            return { kind: 'tex', sub: key.slice(4) };
        }
        if (key.indexOf('icon_') === 0) {
            return { kind: 'icon', sub: key.slice(5) };
        }
        if (key.indexOf('turret_') === 0) {
            return { kind: 'turret', sub: key.slice(7) };
        }
        if (key.indexOf('weapon_') === 0) {
            var rest = key.slice(7);
            if (rest.slice(-5) === '_fire') {
                return { kind: 'weapon', sub: rest.slice(0, -5), fire: true };
            }
            return { kind: 'weapon', sub: rest, fire: false };
        }
        if (key.indexOf('boss_') === 0) {
            var b = key.slice(5);
            if (b.slice(-4) === '_hit') {
                return { kind: 'zombie', sub: b.slice(0, -4), hit: true, boss: true };
            }
            var m = b.match(/_(\d)$/);
            if (m) {
                return { kind: 'zombie', sub: b.slice(0, -2), frame: +m[1], boss: true };
            }
            return { kind: 'zombie', sub: b, frame: 0, boss: true };
        }
        if (key.indexOf('zombie_') === 0) {
            var z = key.slice(7);
            if (z.slice(-4) === '_hit') {
                return { kind: 'zombie', sub: z.slice(0, -4), hit: true, boss: false };
            }
            var m2 = z.match(/_(\d)$/);
            if (m2) {
                return { kind: 'zombie', sub: z.slice(0, -2), frame: +m2[1], boss: false };
            }
            return { kind: 'zombie', sub: z, frame: 0, boss: false };
        }
        return { kind: 'unknown', raw: key };
    }

    // ---------- 좀비 외형 데이터 (코드 대체 그림용) ----------
    var ZOMBIE_STYLE = {
        z_slow:      { skin: '#7cb342', shirt: '#8d6e63', size: 1.0,  acc: 'plant' },
        z_runner:    { skin: '#66bb6a', shirt: '#e53935', size: 0.95, acc: 'banana' },
        z_tank:      { skin: '#558b2f', shirt: '#4e342e', size: 1.35, acc: 'dumbbell' },
        z_splatter:  { skin: '#9ccc65', shirt: '#fdd835', size: 1.05, acc: 'bucket' },
        z_remote:    { skin: '#8bc34a', shirt: '#9e9e9e', size: 1.0,  acc: 'remote' },
        z_sparkle:   { skin: '#aed581', shirt: '#ec407a', size: 0.95, acc: 'disco' },
        z_boss_grant:  { skin: '#558b2f', shirt: '#37474f', size: 1.0,  acc: 'tie' },
        z_boss_demon:  { skin: '#66bb6a', shirt: '#212121', size: 0.95, acc: 'helmet' },
        z_boss_hybrid: { skin: '#7cb342', shirt: '#4527a0', size: 1.0,  acc: 'hybrid' }
    };

    // ---------- 좀비 스프라이트 그리기 ----------
    function drawZombie(g, W, H, info) {
        var st = ZOMBIE_STYLE[info.sub] || ZOMBIE_STYLE.z_slow;
        var cx = W / 2;
        var groundY = H - 6;
        var scale = st.size;
        var bodyH = H * 0.52 * scale;
        var bodyW = W * 0.42 * scale;
        var bodyTop = groundY - bodyH;
        var headR = W * 0.16 * scale;
        var headY = bodyTop - headR * 0.6;
        var frame = info.frame || 0;
        var step = Math.sin(frame * Math.PI / 2) * W * 0.05;

        // 그림자
        g.fillStyle = 'rgba(0,0,0,0.25)';
        g.beginPath();
        g.ellipse(cx, groundY, bodyW * 0.7, bodyW * 0.22, 0, 0, Math.PI * 2);
        g.fill();

        // 다리 (걷기 애니메이션)
        g.fillStyle = shade(st.shirt, -30);
        var legW = bodyW * 0.28;
        g.fillRect(cx - bodyW * 0.32 - step, groundY - bodyH * 0.35, legW, bodyH * 0.35);
        g.fillRect(cx + bodyW * 0.32 + step - legW, groundY - bodyH * 0.35, legW, bodyH * 0.35);

        // 몸통 (초록 피부 실루엣 + 옷 색)
        g.fillStyle = st.skin;
        roundRect(g, cx - bodyW / 2, bodyTop, bodyW, bodyH, bodyW * 0.3);
        g.fill();
        // 옷
        g.fillStyle = st.shirt;
        roundRect(g, cx - bodyW * 0.42, bodyTop + bodyH * 0.18, bodyW * 0.84, bodyH * 0.6, bodyW * 0.2);
        g.fill();

        // 팔
        g.fillStyle = st.skin;
        var armW = bodyW * 0.22;
        g.fillRect(cx - bodyW * 0.62, bodyTop + bodyH * 0.2, armW, bodyH * 0.5);
        g.fillRect(cx + bodyW * 0.62 - armW, bodyTop + bodyH * 0.2, armW, bodyH * 0.5);

        // 머리
        fillCircle(g, cx, headY, headR, st.skin);
        // 눈
        g.fillStyle = '#fff';
        fillCircle(g, cx - headR * 0.4, headY - headR * 0.1, headR * 0.28, '#fff');
        fillCircle(g, cx + headR * 0.4, headY - headR * 0.1, headR * 0.28, '#fff');
        g.fillStyle = '#111';
        fillCircle(g, cx - headR * 0.4, headY - headR * 0.05, headR * 0.12, '#111');
        fillCircle(g, cx + headR * 0.4, headY - headR * 0.05, headR * 0.12, '#111');
        // 입
        g.strokeStyle = '#111';
        g.lineWidth = 2;
        g.beginPath();
        g.arc(cx, headY + headR * 0.4, headR * 0.3, 0.1, Math.PI - 0.1);
        g.stroke();

        // 종류별 소품
        drawZombieAcc(g, st.acc, cx, headY, headR, bodyTop, bodyH, bodyW);

        // 피격 플래시
        if (info.hit) {
            g.fillStyle = 'rgba(255,60,60,0.55)';
            roundRect(g, cx - bodyW / 2, bodyTop, bodyW, bodyH, bodyW * 0.3);
            g.fill();
            fillCircle(g, cx, headY, headR, 'rgba(255,60,60,0.55)');
            // 빨간 점
            g.fillStyle = '#ff5252';
            fillCircle(g, cx + bodyW * 0.3, bodyTop + bodyH * 0.3, W * 0.04, '#ff5252');
        }
    }

    function drawZombieAcc(g, acc, cx, headY, headR, bodyTop, bodyH, bodyW) {
        var ax = cx + bodyW * 0.55;
        var ay = bodyTop + bodyH * 0.35;
        switch (acc) {
            case 'plant':
                fillRect(g, ax - 6, ay, 12, 14, '#8d6e63');
                fillCircle(g, ax, ay - 4, 8, '#4caf50');
                break;
            case 'banana':
                g.fillStyle = '#ffeb3b';
                g.beginPath();
                g.arc(ax, ay, 8, 0.2, Math.PI - 0.2);
                g.fill();
                break;
            case 'dumbbell':
                fillRect(g, ax - 14, ay - 3, 28, 6, '#424242');
                fillCircle(g, ax - 14, ay, 7, '#616161');
                fillCircle(g, ax + 14, ay, 7, '#616161');
                break;
            case 'bucket':
                fillRect(g, ax - 10, ay - 4, 20, 18, '#fdd835');
                fillCircle(g, ax, ay - 4, 10, '#9ccc65');
                break;
            case 'remote':
                fillRect(g, ax - 5, ay - 12, 10, 22, '#616161');
                fillCircle(g, ax, ay - 6, 2, '#f44336');
                break;
            case 'disco':
                fillCircle(g, ax, ay - 6, 9, '#e0e0e0');
                drawStar(g, ax, ay - 6, 5, '#fff');
                break;
            case 'tie':
                g.fillStyle = '#c62828';
                g.beginPath();
                g.moveTo(cx, bodyTop + 4);
                g.lineTo(cx - 6, bodyTop + 20);
                g.lineTo(cx, bodyTop + 34);
                g.lineTo(cx + 6, bodyTop + 20);
                g.closePath();
                g.fill();
                break;
            case 'helmet':
                g.fillStyle = '#f44336';
                g.beginPath();
                g.arc(cx, headY, headR * 1.05, Math.PI, 0);
                g.fill();
                break;
            case 'hybrid':
                g.fillStyle = '#f44336';
                g.beginPath();
                g.arc(cx, headY, headR * 1.05, Math.PI, 0);
                g.fill();
                g.fillStyle = '#c62828';
                g.fillRect(cx - 4, bodyTop + 4, 8, 20);
                break;
        }
    }

    // ---------- 1인칭 총 그리기 ----------
    var WEAPON_STYLE = {
        g_pistol:  { color: '#4caf50', w: 0.5,  h: 0.35, barrel: 0.3 },
        g_smg:     { color: '#ffeb3b', w: 0.6,  h: 0.3,  barrel: 0.4 },
        g_shotgun: { color: '#ff9800', w: 0.7,  h: 0.45, barrel: 0.5 },
        g_assault: { color: '#2196f3', w: 0.75, h: 0.3,  barrel: 0.5 },
        g_sniper:  { color: '#9c27b0', w: 0.95, h: 0.25, barrel: 0.7 },
        g_rocket:  { color: '#f44336', w: 0.8,  h: 0.5,  barrel: 0.5 }
    };

    function drawWeapon(g, W, H, info) {
        var st = WEAPON_STYLE[info.sub] || WEAPON_STYLE.g_pistol;
        var cx = W / 2;
        var gy = H - 10;
        var bw = W * st.w;
        var bh = H * st.h;
        var by = gy - bh;

        // 손 (양쪽)
        g.fillStyle = '#ffcc80';
        fillCircle(g, cx - bw * 0.3, gy - bh * 0.2, W * 0.06, '#ffcc80');
        fillCircle(g, cx + bw * 0.3, gy - bh * 0.2, W * 0.06, '#ffcc80');

        // 총 몸통
        g.fillStyle = st.color;
        roundRect(g, cx - bw / 2, by, bw, bh, bh * 0.3);
        g.fill();
        // 총구 (화면 가운데 방향 = 위)
        var barrelW = bw * 0.3;
        var barrelH = H * st.barrel;
        g.fillStyle = shade(st.color, -40);
        g.fillRect(cx - barrelW / 2, by - barrelH, barrelW, barrelH);
        // 총구 끝
        g.fillStyle = '#212121';
        g.fillRect(cx - barrelW / 2 - 3, by - barrelH - 6, barrelW + 6, 6);

        // 발사 프레임: 탄환
        if (info.fire) {
            g.fillStyle = '#ffeb3b';
            var n = (info.sub === 'g_shotgun') ? 5 : 1;
            for (var i = 0; i < n; i++) {
                var ox = (i - (n - 1) / 2) * barrelW * 0.8;
                fillCircle(g, cx + ox, by - barrelH - 14, W * 0.03, '#ffeb3b');
            }
            // 폭발 느낌
            g.fillStyle = 'rgba(255,193,7,0.6)';
            fillCircle(g, cx, by - barrelH - 14, W * 0.06, 'rgba(255,193,7,0.6)');
        }
    }

    // ---------- 터렛 그리기 ----------
    var TURRET_STYLE = {
        t_minigun: { color: '#9e9e9e', acc: 'minigun' },
        t_shotgun: { color: '#ff9800', acc: 'shotgun' },
        t_freeze:  { color: '#4fc3f7', acc: 'frost' },
        t_rocket:  { color: '#f44336', acc: 'rocket' },
        t_tesla:   { color: '#9c27b0', acc: 'tesla' },
        t_sniper:  { color: '#7e57c2', acc: 'sniper' },
        t_sticky:  { color: '#8bc34a', acc: 'sticky' }
    };

    function drawTurret(g, W, H, info) {
        var st = TURRET_STYLE[info.sub] || TURRET_STYLE.t_minigun;
        var cx = W / 2;
        var cy = H / 2;
        var baseR = W * 0.32;

        // 받침
        g.fillStyle = '#616161';
        g.beginPath();
        g.ellipse(cx, cy + baseR * 0.7, baseR * 1.1, baseR * 0.4, 0, 0, Math.PI * 2);
        g.fill();
        // 기둥
        g.fillStyle = '#757575';
        g.fillRect(cx - baseR * 0.25, cy - baseR * 0.2, baseR * 0.5, baseR * 0.9);

        // 포신 (몸통)
        fillCircle(g, cx, cy - baseR * 0.3, baseR * 0.8, st.color);
        g.strokeStyle = shade(st.color, -50);
        g.lineWidth = 3;
        g.beginPath();
        g.arc(cx, cy - baseR * 0.3, baseR * 0.8, 0, Math.PI * 2);
        g.stroke();

        // 종류별 포신/소품
        var py = cy - baseR * 0.3;
        switch (st.acc) {
            case 'minigun':
                g.fillStyle = '#424242';
                for (var i = -1; i <= 1; i++) {
                    g.fillRect(cx - 4, py - baseR * 1.2, 8, baseR * 0.9);
                }
                break;
            case 'shotgun':
                g.fillStyle = '#424242';
                g.fillRect(cx - 6, py - baseR * 1.3, 12, baseR);
                break;
            case 'frost':
                drawStar(g, cx, py - baseR * 0.9, baseR * 0.5, '#e1f5fe');
                break;
            case 'rocket':
                g.fillStyle = '#424242';
                g.fillRect(cx - 7, py - baseR * 1.2, 14, baseR * 0.8);
                fillCircle(g, cx, py - baseR * 1.2, 8, '#ffeb3b');
                break;
            case 'tesla':
                g.strokeStyle = '#ffeb3b';
                g.lineWidth = 2;
                g.beginPath();
                g.moveTo(cx, py - baseR * 0.5);
                g.lineTo(cx - 8, py - baseR * 1.0);
                g.lineTo(cx + 4, py - baseR * 1.2);
                g.stroke();
                break;
            case 'sniper':
                g.fillStyle = '#424242';
                g.fillRect(cx - 5, py - baseR * 1.6, 10, baseR * 1.3);
                fillCircle(g, cx, py - baseR * 1.6, 6, '#212121');
                break;
            case 'sticky':
                g.fillStyle = '#cddc39';
                fillCircle(g, cx, py - baseR * 0.8, baseR * 0.4, '#cddc39');
                break;
        }
    }

    // ---------- 아이콘 그리기 ----------
    function iconColorFor(id) {
        var map = {
            a_pistol: '#4caf50', a_rifle: '#2196f3', a_shotgun: '#ff9800',
            a_sniper: '#9c27b0', a_rocket: '#f44336', a_sticky: '#8bc34a',
            a_freeze: '#4fc3f7', a_piercing: '#bdbdbd',
            m_ext_mag: '#9e9e9e', m_drum_mag: '#9e9e9e', m_adv_mag: '#7e57c2',
            p_scope: '#212121', p_laser: '#f44336', p_grip: '#8d6e63',
            p_stock: '#8d6e63', p_muzzle: '#9e9e9e', p_fast_reload: '#ffeb3b',
            tr_sticky: '#8bc34a', tr_electric: '#ffeb3b', tr_popcorn: '#fafafa',
            d_lamp: '#ffeb3b', d_plant: '#4caf50', d_flag: '#f44336', d_paint: '#2196f3',
            repair: '#8d6e63', expand: '#2196f3', wall: '#9e9e9e',
            mount: '#9e9e9e', heart: '#f44336'
        };
        return map[id] || '#9e9e9e';
    }
    function iconLetterFor(id) {
        var map = {
            a_pistol: 'P', a_rifle: 'R', a_shotgun: 'S', a_sniper: 'N',
            a_rocket: 'K', a_sticky: 'T', a_freeze: 'F', a_piercing: 'X',
            m_ext_mag: 'E', m_drum_mag: 'D', m_adv_mag: 'A',
            p_scope: 'O', p_laser: 'L', p_grip: 'G', p_stock: 'S',
            p_muzzle: 'M', p_fast_reload: 'F',
            tr_sticky: 'S', tr_electric: 'E', tr_popcorn: 'P',
            d_lamp: 'L', d_plant: 'P', d_flag: 'F', d_paint: 'P',
            repair: '+', expand: '>', wall: 'W', mount: 'M', heart: 'H'
        };
        return map[id] || String(id || '?').charAt(0).toUpperCase();
    }
    function drawIcon(g, W, H, info) {
        var id = info.sub;
        var color = iconColorFor(id);
        var cx = W / 2, cy = H / 2;
        // 배경 원
        g.fillStyle = 'rgba(255,255,255,0.15)';
        g.beginPath();
        g.arc(cx, cy, W * 0.45, 0, Math.PI * 2);
        g.fill();
        // 색 원
        fillCircle(g, cx, cy, W * 0.34, color);
        // 글자 1자
        drawText(g, iconLetterFor(id), cx, cy, W * 0.34, '#fff', 'center');
    }

    // ---------- 텍스처 그리기 (무늬) ----------
    function drawTexture(g, W, H, sub) {
        switch (sub) {
            case 'wood':
                fillRect(g, 0, 0, W, H, '#a1887f');
                g.strokeStyle = '#6d4c41';
                g.lineWidth = 2;
                for (var y = 0; y < H; y += H / 4) {
                    g.beginPath(); g.moveTo(0, y); g.lineTo(W, y); g.stroke();
                }
                g.beginPath(); g.moveTo(W / 2, 0); g.lineTo(W / 2, H); g.stroke();
                break;
            case 'brick':
                fillRect(g, 0, 0, W, H, '#b71c1c');
                g.strokeStyle = '#795548';
                g.lineWidth = 2;
                for (var by = 0; by < H; by += H / 4) {
                    g.beginPath(); g.moveTo(0, by); g.lineTo(W, by); g.stroke();
                    var off = (by / (H / 4)) % 2 === 0 ? 0 : W / 4;
                    for (var bx = off; bx < W; bx += W / 2) {
                        g.beginPath(); g.moveTo(bx, by); g.lineTo(bx, by + H / 4); g.stroke();
                    }
                }
                break;
            case 'steel':
                fillRect(g, 0, 0, W, H, '#9e9e9e');
                g.fillStyle = '#616161';
                for (var ry = 8; ry < H; ry += 16) {
                    for (var rx = 8; rx < W; rx += 16) {
                        fillCircle(g, rx, ry, 2, '#616161');
                    }
                }
                break;
            case 'titanium':
                fillRect(g, 0, 0, W, H, '#cfd8dc');
                g.strokeStyle = '#90a4ae';
                g.lineWidth = 2;
                for (var py = 0; py < H; py += H / 2) {
                    g.beginPath(); g.moveTo(0, py); g.lineTo(W, py); g.stroke();
                }
                g.beginPath(); g.moveTo(W / 2, 0); g.lineTo(W / 2, H); g.stroke();
                g.fillStyle = '#eceff1';
                g.fillRect(4, 4, W - 8, 4);
                break;
            case 'door':
                fillRect(g, 0, 0, W, H, '#8d6e63');
                g.strokeStyle = '#5d4037';
                g.lineWidth = 3;
                g.strokeRect(4, 4, W - 8, H - 8);
                fillCircle(g, W * 0.75, H * 0.5, 4, '#ffd54f');
                break;
            case 'window':
                fillRect(g, 0, 0, W, H, '#90caf9');
                g.strokeStyle = '#5d4037';
                g.lineWidth = 3;
                g.strokeRect(2, 2, W - 4, H - 4);
                g.beginPath(); g.moveTo(W / 2, 0); g.lineTo(W / 2, H); g.stroke();
                g.beginPath(); g.moveTo(0, H / 2); g.lineTo(W, H / 2); g.stroke();
                break;
            case 'barricade':
                fillRect(g, 0, 0, W, H, '#a1887f');
                g.strokeStyle = '#6d4c41';
                g.lineWidth = 2;
                for (var ly = 0; ly < H; ly += H / 3) {
                    g.beginPath(); g.moveTo(0, ly); g.lineTo(W, ly); g.stroke();
                }
                g.fillStyle = '#424242';
                fillCircle(g, W * 0.2, H * 0.5, 2, '#424242');
                fillCircle(g, W * 0.8, H * 0.5, 2, '#424242');
                break;
            case 'grass':
                fillRect(g, 0, 0, W, H, '#7cb342');
                g.strokeStyle = '#558b2f';
                g.lineWidth = 1;
                for (var gy = 0; gy < H; gy += 6) {
                    for (var gx = 0; gx < W; gx += 6) {
                        g.beginPath();
                        g.moveTo(gx, gy + 6);
                        g.lineTo(gx + 2, gy);
                        g.stroke();
                    }
                }
                break;
            case 'road':
                fillRect(g, 0, 0, W, H, '#757575');
                g.strokeStyle = '#424242';
                g.lineWidth = 1;
                g.beginPath(); g.moveTo(0, H * 0.3); g.lineTo(W * 0.4, H * 0.5); g.stroke();
                g.beginPath(); g.moveTo(W * 0.6, H * 0.2); g.lineTo(W, H * 0.6); g.stroke();
                break;
            case 'fence':
                fillRect(g, 0, 0, W, H, '#8d6e63');
                g.fillStyle = '#6d4c41';
                for (var fx = 0; fx < W; fx += W / 4) {
                    g.fillRect(fx, 0, 4, H);
                }
                g.fillRect(0, H * 0.3, W, 4);
                g.fillRect(0, H * 0.7, W, 4);
                break;
            case 'floor':
                fillRect(g, 0, 0, W, H, '#bcaaa4');
                g.strokeStyle = '#8d6e63';
                g.lineWidth = 1;
                for (var fy = 0; fy < H; fy += H / 4) {
                    g.beginPath(); g.moveTo(0, fy); g.lineTo(W, fy); g.stroke();
                }
                break;
            case 'ceiling':
                fillRect(g, 0, 0, W, H, '#eceff1');
                g.strokeStyle = '#cfd8dc';
                g.lineWidth = 1;
                for (var cy2 = 0; cy2 < H; cy2 += H / 4) {
                    g.beginPath(); g.moveTo(0, cy2); g.lineTo(W, cy2); g.stroke();
                }
                break;
            case 'tree':
                fillRect(g, 0, 0, W, H, '#7cb342');
                fillCircle(g, W / 2, H / 2, W * 0.4, '#558b2f');
                fillCircle(g, W * 0.3, H * 0.4, W * 0.2, '#689f38');
                fillCircle(g, W * 0.7, H * 0.6, W * 0.2, '#689f38');
                break;
            case 'rubble':
                fillRect(g, 0, 0, W, H, '#616161');
                g.fillStyle = '#424242';
                for (var i = 0; i < 8; i++) {
                    var rx = (i * 37) % W;
                    var ry = (i * 53) % H;
                    g.fillRect(rx, ry, 6, 6);
                }
                break;
            default:
                fillRect(g, 0, 0, W, H, '#9e9e9e');
                drawText(g, sub, W / 2, H / 2, 10, '#fff', 'center');
        }
    }

    // ---------- 하늘 파노라마 ----------
    function drawSky(g, W, H) {
        var grad = g.createLinearGradient(0, 0, 0, H);
        grad.addColorStop(0, '#1a237e');
        grad.addColorStop(1, '#3949ab');
        g.fillStyle = grad;
        g.fillRect(0, 0, W, H);
        // 별
        g.fillStyle = '#fff';
        for (var i = 0; i < 40; i++) {
            var sx = (i * 73) % W;
            var sy = (i * 41) % (H * 0.6);
            g.fillRect(sx, sy, 2, 2);
        }
        // 달
        fillCircle(g, W * 0.8, H * 0.3, H * 0.2, '#fff9c4');
    }

    // ---------- 코인 ----------
    function drawCoin(g, W, H) {
        var cx = W / 2, cy = H / 2;
        fillCircle(g, cx, cy, W * 0.4, '#ffd54f');
        g.strokeStyle = '#f9a825';
        g.lineWidth = 3;
        g.beginPath(); g.arc(cx, cy, W * 0.4, 0, Math.PI * 2); g.stroke();
        drawText(g, '$', cx, cy, W * 0.4, '#f57f17', 'center');
    }

    // ---------- 투사체 ----------
    function drawProjectile(g, W, H, sub) {
        var cx = W / 2, cy = H / 2;
        if (sub === 'slime') {
            fillCircle(g, cx, cy, W * 0.35, '#8bc34a');
            fillCircle(g, cx - 4, cy - 4, W * 0.1, '#cddc39');
        } else {
            fillCircle(g, cx, cy, W * 0.35, '#f44336');
            fillCircle(g, cx - 4, cy - 4, W * 0.1, '#ff8a65');
        }
    }

    // ---------- 게임 아이콘 (초록 집) ----------
    function drawGameIcon(g, W, H) {
        var cx = W / 2, cy = H / 2;
        // 집 몸통
        g.fillStyle = '#66bb6a';
        g.fillRect(cx - W * 0.3, cy - H * 0.1, W * 0.6, H * 0.4);
        // 지붕
        g.fillStyle = '#43a047';
        g.beginPath();
        g.moveTo(cx - W * 0.4, cy - H * 0.1);
        g.lineTo(cx, cy - H * 0.4);
        g.lineTo(cx + W * 0.4, cy - H * 0.1);
        g.closePath();
        g.fill();
        // 문
        g.fillStyle = '#33691e';
        g.fillRect(cx - W * 0.08, cy + H * 0.05, W * 0.16, H * 0.25);
    }

    // ---------- 코드 대체 그림 분기 ----------
    function makeFallback(info) {
        var W, H;
        switch (info.kind) {
            case 'zombie':
                W = info.boss ? 512 : 256;
                H = W;
                var c = makeCanvas(W, H);
                drawZombie(ctx2d(c), W, H, info);
                return c;
            case 'weapon':
                W = 512; H = 512;
                var cw = makeCanvas(W, H);
                drawWeapon(ctx2d(cw), W, H, info);
                return cw;
            case 'turret':
                W = 256; H = 256;
                var ct = makeCanvas(W, H);
                drawTurret(ctx2d(ct), W, H, info);
                return ct;
            case 'icon':
                W = 64; H = 64;
                var ci = makeCanvas(W, H);
                drawIcon(ctx2d(ci), W, H, info);
                return ci;
            case 'tex':
                W = 64; H = 64;
                var cx = makeCanvas(W, H);
                drawTexture(ctx2d(cx), W, H, info.sub);
                return cx;
            case 'sky':
                W = 128; H = 64;
                var cs = makeCanvas(W, H);
                drawSky(ctx2d(cs), W, H);
                return cs;
            case 'coin':
                W = 32; H = 32;
                var cc = makeCanvas(W, H);
                drawCoin(ctx2d(cc), W, H);
                return cc;
            case 'projectile':
                W = 32; H = 32;
                var cp = makeCanvas(W, H);
                drawProjectile(ctx2d(cp), W, H, info.sub);
                return cp;
            case 'icon':
                W = 64; H = 64;
                var cg = makeCanvas(W, H);
                drawGameIcon(ctx2d(cg), W, H);
                return cg;
            default:
                W = 64; H = 64;
                var cu = makeCanvas(W, H);
                var gu = ctx2d(cu);
                fillRect(gu, 0, 0, W, H, '#9e9e9e');
                drawText(gu, '?', W / 2, H / 2, 24, '#fff', 'center');
                return cu;
        }
    }

    // ---------- 에셋 로더 ----------
    var imageCache = {};   // key -> HTMLImageElement
    var pixelCache = {};   // key -> {w,h,data:Uint32Array}
    var loading = {};      // key -> Promise
    var loadedCount = 0;
    var totalKeys = 0;

    function buildKeyList() {
        var keys = [];
        var zombies = ['z_slow', 'z_runner', 'z_tank', 'z_splatter', 'z_remote', 'z_sparkle'];
        var bosses = ['z_boss_grant', 'z_boss_demon', 'z_boss_hybrid'];
        // 총 그림(weapon_g_*)은 상점·HUD 가 <img> 로 그때 불러온다(3D 모델을 렌더한 작은 아이콘). 예전 2D 1인칭 그림(_fire 포함)은 지움 → 미리 받지 않음
        var guns = [];
        var turrets = ['t_minigun', 't_shotgun', 't_freeze', 't_rocket', 't_tesla', 't_sniper', 't_sticky'];
        var icons = [
            'a_rifle', 'a_shotgun', 'a_sniper', 'a_rocket', 'a_sticky', 'a_freeze', 'a_piercing',
            'a_belt', 'a_dragon', 'a_50bmg', 'a_40mm', 'a_cell',
            'm_ext_mag', 'm_drum_mag', 'm_adv_mag',
            'p_scope', 'p_laser', 'p_grip', 'p_stock', 'p_muzzle', 'p_fast_reload',
            'tr_sticky', 'tr_electric', 'tr_popcorn',
            'd_lamp', 'd_plant', 'd_flag', 'd_paint',
            'repair', 'expand', 'wall', 'mount', 'heart'
        ];
        var texs = [
            'tex_wood', 'tex_brick', 'tex_steel', 'tex_titanium',
            'tex_door', 'tex_window', 'tex_barricade',
            'tex_grass', 'tex_road', 'tex_fence',
            'tex_floor', 'tex_ceiling', 'tex_tree', 'tex_rubble'
        ];

        zombies.forEach(function (z) {
            for (var f = 0; f < 4; f++) keys.push('zombie_' + z + '_' + f);
            keys.push('zombie_' + z + '_hit');
        });
        bosses.forEach(function (b) {
            for (var f = 0; f < 4; f++) keys.push('boss_' + b + '_' + f);
            keys.push('boss_' + b + '_hit');
        });
        guns.forEach(function (g) {
            keys.push('weapon_' + g);
            keys.push('weapon_' + g + '_fire');
        });
        turrets.forEach(function (t) { keys.push('turret_' + t); });
        icons.forEach(function (i) { keys.push('icon_' + i); });
        texs.forEach(function (t) { keys.push(t); });
        keys.push('sky');
        keys.push('coin');
        keys.push('projectile_slime');
        keys.push('projectile_grenade');
        keys.push('icon');
        return keys;
    }

    var ALL_KEYS = buildKeyList();
    totalKeys = ALL_KEYS.length;

    function loadImage(key) {
        if (imageCache[key]) return Promise.resolve(imageCache[key]);
        if (loading[key]) return loading[key];
        var p = new Promise(function (resolve) {
            var img = new Image();
            img.onload = function () {
                imageCache[key] = img;
                loadedCount++;
                resolve(img);
            };
            img.onerror = function () {
                // 실패 → 코드 대체 그림
                var fb = makeFallback(parseKey(key));
                imageCache[key] = fb;
                loadedCount++;
                resolve(fb);
            };
            img.src = 'assets/' + key + '.png';
        });
        loading[key] = p;
        return p;
    }

    // ---------- 픽셀 캐시 (바닥/천장/하늘용) ----------
    function ensurePixels(key) {
        var img = imageCache[key];
        // 대체 그림으로 만든 캐시는 진짜 이미지가 오면 다시 만든다
        if (pixelCache[key] && pixelCache[key].src === img) return pixelCache[key];
        if (!img) {
            img = makeFallback(parseKey(key));
            imageCache[key] = img;
        }
        var w = img.width || 64;
        var h = img.height || 64;
        var c = makeCanvas(w, h);
        var g = ctx2d(c);
        g.clearRect(0, 0, w, h);
        g.drawImage(img, 0, 0, w, h);
        var data;
        try {
            data = g.getImageData(0, 0, w, h).data;
        } catch (e) {
            data = new Uint8ClampedArray(w * h * 4);
        }
        var u32 = new Uint32Array(w * h);
        for (var i = 0; i < w * h; i++) {
            var r = data[i * 4];
            var gg = data[i * 4 + 1];
            var b = data[i * 4 + 2];
            var a = data[i * 4 + 3];
            // little-endian ABGR
            u32[i] = (a << 24) | (b << 16) | (gg << 8) | r;
        }
        pixelCache[key] = { w: w, h: h, data: u32, src: img };
        return pixelCache[key];
    }

    // ---------- 공개 API ----------
    DD.Assets = {
        // 절대 null 금지. 로딩 중/실패 시 코드 대체 그림 즉시 반환.
        get: function (key) {
            if (imageCache[key]) return imageCache[key];
            // 아직 로딩 중이면 즉시 대체 그림
            var fb = makeFallback(parseKey(key));
            imageCache[key] = fb;
            // 백그라운드에서 실제 이미지 로딩 시도 (성공 시 교체)
            loadImage(key).then(function (img) {
                imageCache[key] = img;
            });
            return fb;
        },

        // {w,h,data:Uint32Array} 캐시
        texPixels: function (key) {
            return ensurePixels(key);
        },

        // Promise, 최대 8초 후 무조건 resolve
        preload: function (onProgress) {
            var self = this;
            return new Promise(function (resolve) {
                var timer = setTimeout(function () {
                    resolve();
                }, 8000);
                var done = 0;
                var total = ALL_KEYS.length;
                var finished = false;
                function finish() {
                    if (finished) return;
                    finished = true;
                    clearTimeout(timer);
                    resolve();
                }
                var pending = 0;
                ALL_KEYS.forEach(function (key) {
                    pending++;
                    loadImage(key).then(function () {
                        done++;
                        pending--;
                        if (typeof onProgress === 'function') {
                            onProgress(done, total);
                        }
                        if (pending === 0) finish();
                    });
                });
                if (pending === 0) finish();
            });
        },

        // 사운드 버퍼 (이 파일은 이미지만 담당, null 반환 허용 — audio.js 가 합성)
        getSound: function (name) {
            return null;
        },

        // 좀비 프레임 도우미: 이미지 반환 (보스면 boss_ 키)
        zombieFrame: function (type, frameIndex, hit) {
            var isBoss = (type.indexOf('z_boss_') === 0);
            var prefix = isBoss ? 'boss_' : 'zombie_';
            var key;
            if (hit) {
                key = prefix + type + '_hit';
            } else {
                var f = Math.max(0, Math.min(3, frameIndex | 0));
                key = prefix + type + '_' + f;
            }
            return this.get(key);
        }
    };

    // 초기화: 전체 키 목록을 백그라운드에서 미리 로딩 시작 (즉시 호출)
    (function kick() {
        ALL_KEYS.forEach(function (key) {
            loadImage(key);
        });
    })();

})();
