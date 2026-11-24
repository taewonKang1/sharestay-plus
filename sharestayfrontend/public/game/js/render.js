(function () {
    'use strict';

    var DD = window.DD = window.DD || {};
    var S = DD.State;
    var W = 480;
    var H = 270;
    var TEX = 64;
    var MAXD = 24;
    var FOG_START = 6;
    var FOG_END = 12;
    var FOGA = 0.9;
    var NIGHT = [0.35, 0.42, 0.75];
    var DAY = [1.0, 1.0, 1.0];
    var FOV = 0.66;
    var PLANE = Math.tan(FOV / 2);
    var SKY_W = 512;
    var SKY_H = 128;

    var cv, ctx, imgData, buf, buf32;
    var zbuf = new Float32Array(W);
    var texCache = {};
    var texDataCache = {};
    var skyData = null;
    var phaseT = 0;
    var lastPhase = '';
    var weaponAnim = { recoil: 0, bob: 0, switchT: 0, fireT: 0 };
    var hurtT = 0;
    var downT = 0;
    var segFlash = {};
    var heartFlash = 0;
    var lampOn = false;
    var lampX = 0;
    var lampY = 0;
    var lampR = 4;
    var sprList = [];
    var heartPos = null;
    var turretFlash = {};

    function clamp(v, a, b) {
        return v < a ? a : (v > b ? b : v);
    }

    function lerp(a, b, t) {
        return a + (b - a) * t;
    }

    function getTex(key) {
        var c = texCache[key];
        if (c) return c;
        var img = DD.Assets.get(key);
        var tc = document.createElement('canvas');
        tc.width = TEX;
        tc.height = TEX;
        var tctx = tc.getContext('2d');
        tctx.imageSmoothingEnabled = false;
        if (img) {
            tctx.drawImage(img, 0, 0, TEX, TEX);
        } else {
            drawFallback(tctx, key);
        }
        texCache[key] = tc;
        return tc;
    }

    function getTexData(key) {
        var d = texDataCache[key];
        if (d) return d;
        var tc = getTex(key);
        var tctx = tc.getContext('2d');
        var data = tctx.getImageData(0, 0, TEX, TEX).data;
        texDataCache[key] = data;
        return data;
    }

    function drawFallback(ctx2, key) {
        var w = TEX, h = TEX;
        var colors = {
            tex_wood: '#8B5A2B', tex_brick: '#B22222', tex_steel: '#708090',
            tex_titanium: '#C0C0C0', tex_door: '#654321', tex_window: '#87CEEB',
            tex_barricade: '#8B4513', tex_grass: '#228B22', tex_road: '#555555',
            tex_fence: '#8B4513', tex_floor: '#D2B48C', tex_ceiling: '#F5F5DC',
            tex_tree: '#228B22', sky: '#87CEEB', coin: '#FFD700',
            projectile_slime: '#32CD32', projectile_grenade: '#FF4500',
            icon: '#32CD32', icon_heart: '#FF0000'
        };
        var col = colors[key] || '#888888';
        ctx2.fillStyle = col;
        ctx2.fillRect(0, 0, w, h);
        if (key === 'tex_wood') {
            ctx2.strokeStyle = '#6B4226';
            for (var i = 0; i < 4; i++) {
                ctx2.beginPath();
                ctx2.moveTo(0, i * 16 + 8);
                ctx2.lineTo(w, i * 16 + 8);
                ctx2.stroke();
            }
        } else if (key === 'tex_brick') {
            ctx2.strokeStyle = '#8B0000';
            for (var j = 0; j < 8; j++) {
                ctx2.beginPath();
                ctx2.moveTo(0, j * 8);
                ctx2.lineTo(w, j * 8);
                ctx2.stroke();
            }
            for (var k = 0; k < 4; k++) {
                ctx2.beginPath();
                ctx2.moveTo(k * 16 + 8, 0);
                ctx2.lineTo(k * 16 + 8, h);
                ctx2.stroke();
            }
        } else if (key === 'tex_steel') {
            ctx2.fillStyle = '#555555';
            for (var m = 0; m < 4; m++) {
                for (var n = 0; n < 4; n++) {
                    ctx2.beginPath();
                    ctx2.arc(m * 16 + 8, n * 16 + 8, 2, 0, Math.PI * 2);
                    ctx2.fill();
                }
            }
        } else if (key === 'tex_titanium') {
            ctx2.strokeStyle = '#A0A0A0';
            for (var p = 0; p < 4; p++) {
                ctx2.beginPath();
                ctx2.moveTo(p * 16, 0);
                ctx2.lineTo(p * 16, h);
                ctx2.stroke();
            }
        } else if (key === 'tex_door') {
            ctx2.fillStyle = '#4A2F1A';
            ctx2.fillRect(8, 8, w - 16, h - 16);
            ctx2.fillStyle = '#FFD700';
            ctx2.beginPath();
            ctx2.arc(w - 16, h / 2, 3, 0, Math.PI * 2);
            ctx2.fill();
        } else if (key === 'tex_window') {
            ctx2.fillStyle = '#4169E1';
            ctx2.fillRect(4, 4, w - 8, h - 8);
            ctx2.strokeStyle = '#FFFFFF';
            ctx2.strokeRect(4, 4, w - 8, h - 8);
            ctx2.beginPath();
            ctx2.moveTo(w / 2, 4);
            ctx2.lineTo(w / 2, h - 4);
            ctx2.stroke();
            ctx2.beginPath();
            ctx2.moveTo(4, h / 2);
            ctx2.lineTo(w - 4, h / 2);
            ctx2.stroke();
        } else if (key === 'tex_barricade') {
            ctx2.fillStyle = '#654321';
            for (var q = 0; q < 3; q++) {
                ctx2.fillRect(0, q * 21 + 2, w, 17);
            }
        } else if (key === 'tex_grass') {
            ctx2.fillStyle = '#006400';
            for (var r = 0; r < 20; r++) {
                var gx = Math.random() * w;
                var gy = Math.random() * h;
                ctx2.fillRect(gx, gy, 2, 4);
            }
        } else if (key === 'tex_road') {
            ctx2.fillStyle = '#333333';
            for (var s = 0; s < 10; s++) {
                var rx = Math.random() * w;
                var ry = Math.random() * h;
                ctx2.fillRect(rx, ry, 4, 2);
            }
        } else if (key === 'tex_fence') {
            ctx2.fillStyle = '#654321';
            for (var t = 0; t < 4; t++) {
                ctx2.fillRect(t * 16 + 4, 0, 8, h);
            }
        } else if (key === 'tex_floor') {
            ctx2.fillStyle = '#C19A6B';
            for (var u = 0; u < 4; u++) {
                for (var v = 0; v < 4; v++) {
                    ctx2.fillRect(u * 16 + 1, v * 16 + 1, 14, 14);
                }
            }
        } else if (key === 'tex_ceiling') {
            ctx2.fillStyle = '#E8E8D0';
            for (var w2 = 0; w2 < 4; w2++) {
                for (var x2 = 0; x2 < 4; x2++) {
                    ctx2.fillRect(w2 * 16 + 1, x2 * 16 + 1, 14, 14);
                }
            }
        } else if (key === 'tex_tree') {
            ctx2.fillStyle = '#228B22';
            ctx2.beginPath();
            ctx2.arc(w / 2, h / 2, w / 2 - 2, 0, Math.PI * 2);
            ctx2.fill();
            ctx2.fillStyle = '#8B4513';
            ctx2.fillRect(w / 2 - 4, h / 2, 8, h / 2);
        } else if (key === 'sky') {
            var grad = ctx2.createLinearGradient(0, 0, 0, h);
            grad.addColorStop(0, '#87CEEB');
            grad.addColorStop(1, '#E0F6FF');
            ctx2.fillStyle = grad;
            ctx2.fillRect(0, 0, w, h);
            ctx2.fillStyle = '#FFFFFF';
            for (var y2 = 0; y2 < 5; y2++) {
                var cx = Math.random() * w;
                var cy = Math.random() * h * 0.5;
                ctx2.beginPath();
                ctx2.arc(cx, cy, 10, 0, Math.PI * 2);
                ctx2.fill();
            }
        } else if (key === 'coin') {
            ctx2.fillStyle = '#FFD700';
            ctx2.beginPath();
            ctx2.arc(w / 2, h / 2, w / 2 - 4, 0, Math.PI * 2);
            ctx2.fill();
            ctx2.fillStyle = '#FFA500';
            ctx2.beginPath();
            ctx2.arc(w / 2, h / 2, w / 4, 0, Math.PI * 2);
            ctx2.fill();
        } else if (key === 'projectile_slime') {
            ctx2.fillStyle = '#32CD32';
            ctx2.beginPath();
            ctx2.arc(w / 2, h / 2, w / 2 - 4, 0, Math.PI * 2);
            ctx2.fill();
        } else if (key === 'projectile_grenade') {
            ctx2.fillStyle = '#FF4500';
            ctx2.beginPath();
            ctx2.arc(w / 2, h / 2, w / 2 - 4, 0, Math.PI * 2);
            ctx2.fill();
        } else if (key === 'icon_heart') {
            ctx2.fillStyle = '#FF0000';
            ctx2.beginPath();
            ctx2.moveTo(w / 2, h - 8);
            ctx2.bezierCurveTo(w / 2 - 20, h / 2, w / 2 - 20, 8, w / 2, 16);
            ctx2.bezierCurveTo(w / 2 + 20, 8, w / 2 + 20, h / 2, w / 2, h - 8);
            ctx2.fill();
        }
    }

    function getSkyData() {
        if (skyData) return skyData;
        var isNight = S.phase === 'night';
        var tc = document.createElement('canvas');
        tc.width = SKY_W;
        tc.height = SKY_H;
        var tctx = tc.getContext('2d');
        tctx.imageSmoothingEnabled = false;

        if (isNight) {
            var img = DD.Assets.get('sky');
            if (img) {
                tctx.drawImage(img, 0, 0, SKY_W, SKY_H);
            } else {
                var grad = tctx.createLinearGradient(0, 0, 0, SKY_H);
                grad.addColorStop(0, '#0B1026');
                grad.addColorStop(1, '#1B2238');
                tctx.fillStyle = grad;
                tctx.fillRect(0, 0, SKY_W, SKY_H);
                tctx.fillStyle = '#FFFFFF';
                for (var i = 0; i < 50; i++) {
                    var sx = Math.random() * SKY_W;
                    var sy = Math.random() * SKY_H * 0.6;
                    tctx.fillRect(sx, sy, 1, 1);
                }
                tctx.fillStyle = '#FFFFE0';
                tctx.beginPath();
                tctx.arc(SKY_W * 0.8, SKY_H * 0.2, 10, 0, Math.PI * 2);
                tctx.fill();
            }
        } else {
            var gradDay = tctx.createLinearGradient(0, 0, 0, SKY_H);
            gradDay.addColorStop(0, '#6EC6FF');
            gradDay.addColorStop(1, '#CDEFFF');
            tctx.fillStyle = gradDay;
            tctx.fillRect(0, 0, SKY_W, SKY_H);
            
            tctx.fillStyle = '#FFFFFF';
            var cloudSeeds = [
                [50, 20, 15], [150, 40, 20], [250, 10, 12], 
                [350, 30, 18], [450, 50, 14], [100, 60, 10]
            ];
            for (var c = 0; c < cloudSeeds.length; c++) {
                var cs = cloudSeeds[c];
                tctx.beginPath();
                tctx.arc(cs[0], cs[1], cs[2], 0, Math.PI * 2);
                tctx.fill();
                tctx.beginPath();
                tctx.arc(cs[0] + cs[2] * 0.8, cs[1] + 2, cs[2] * 0.8, 0, Math.PI * 2);
                tctx.fill();
                tctx.beginPath();
                tctx.arc(cs[0] - cs[2] * 0.8, cs[1] + 2, cs[2] * 0.8, 0, Math.PI * 2);
                tctx.fill();
            }
        }
        skyData = tctx.getImageData(0, 0, SKY_W, SKY_H).data;
        return skyData;
    }

    function getSprite(key) {
        var img = DD.Assets.get(key);
        if (img) return img;
        var tc = document.createElement('canvas');
        tc.width = 64;
        tc.height = 64;
        var tctx = tc.getContext('2d');
        tctx.imageSmoothingEnabled = false;
        drawSpriteFallback(tctx, key);
        return tc;
    }

    function drawSpriteFallback(ctx2, key) {
        var w = 64, h = 64;
        var base = key.split('_')[0];
        var id = key.split('_')[1] || '';
        var isHit = key.indexOf('_hit') !== -1;
        var col = '#32CD32';
        if (base === 'zombie') {
            if (id === 'z_runner') col = '#FF4500';
            else if (id === 'z_tank') col = '#8B4513';
            else if (id === 'z_splatter') col = '#FFD700';
            else if (id === 'z_remote') col = '#808080';
            else if (id === 'z_sparkle') col = '#FF69B4';
        } else if (base === 'boss') {
            if (id === 'z_boss_grant') col = '#32CD32';
            else if (id === 'z_boss_demon') col = '#FF4500';
            else if (id === 'z_boss_hybrid') col = '#FF69B4';
        } else if (base === 'turret') {
            if (id === 't_minigun') col = '#708090';
            else if (id === 't_shotgun') col = '#FF8C00';
            else if (id === 't_freeze') col = '#87CEEB';
            else if (id === 't_rocket') col = '#FF4500';
            else if (id === 't_tesla') col = '#9932CC';
            else if (id === 't_sniper') col = '#9932CC';
            else if (id === 't_sticky') col = '#32CD32';
        } else if (base === 'weapon') {
            if (id === 'g_pistol') col = '#32CD32';
            else if (id === 'g_smg') col = '#FFD700';
            else if (id === 'g_shotgun') col = '#FF8C00';
            else if (id === 'g_assault') col = '#4169E1';
            else if (id === 'g_sniper') col = '#9932CC';
            else if (id === 'g_rocket') col = '#FF4500';
        } else if (base === 'icon') {
            if (id === 'heart') col = '#FF0000';
            else col = '#FFD700';
        }
        ctx2.fillStyle = col;
        if (base === 'zombie' || base === 'boss') {
            ctx2.beginPath();
            ctx2.arc(w / 2, h / 2, w / 2 - 4, 0, Math.PI * 2);
            ctx2.fill();
            if (isHit) {
                ctx2.fillStyle = '#FF0000';
                ctx2.beginPath();
                ctx2.arc(w / 2, h / 2, w / 4, 0, Math.PI * 2);
                ctx2.fill();
            }
        } else if (base === 'turret') {
            ctx2.beginPath();
            ctx2.arc(w / 2, h / 2, w / 2 - 8, 0, Math.PI * 2);
            ctx2.fill();
            ctx2.fillStyle = '#000000';
            ctx2.fillRect(w / 2 - 2, h / 2 - 10, 4, 10);
        } else if (base === 'weapon') {
            ctx2.fillRect(w / 4, h / 2 - 4, w / 2, 8);
            if (key.indexOf('_fire') !== -1) {
                ctx2.fillStyle = '#FFFF00';
                ctx2.beginPath();
                ctx2.arc(w * 0.75, h / 2, 4, 0, Math.PI * 2);
                ctx2.fill();
            }
        } else if (base === 'icon') {
            ctx2.beginPath();
            ctx2.arc(w / 2, h / 2, w / 2 - 4, 0, Math.PI * 2);
            ctx2.fill();
        }
    }

    function init() {
        cv = document.getElementById('game-canvas');
        if (!cv) return;
        cv.width = W;
        cv.height = H;
        ctx = cv.getContext('2d');
        ctx.imageSmoothingEnabled = false;
        imgData = ctx.createImageData(W, H);
        buf = imgData.data;
        buf32 = new Uint32Array(buf.buffer);
        DD.Bus.on('segment:hit', onSegHit);
        DD.Bus.on('segment:broken', onSegBroken);
        DD.Bus.on('heart:hit', onHeartHit);
        DD.Bus.on('player:hurt', onPlayerHurt);
        DD.Bus.on('player:down', onPlayerDown);
        DD.Bus.on('weapon:fired', onWeaponFired);
        DD.Bus.on('weapon:switch', onWeaponSwitch);
        DD.Bus.on('phase:tick', onPhaseTick);
        DD.Bus.on('night:start', onNightStart);
        DD.Bus.on('day:start', onDayStart);
        DD.Bus.on('game:over', onGameOver);
        DD.Bus.on('game:ending', onEnding);
        DD.Bus.on('turret:fired', onTurretFired);
    }

    function onSegHit(p) {
        segFlash[p.id] = 0.1;
    }

    function onSegBroken(p) {
        segFlash[p.id] = 0.1;
    }

    function onHeartHit(p) {
        heartFlash = 0.1;
    }

    function onPlayerHurt(p) {
        hurtT = 0.2;
    }

    function onPlayerDown(p) {
        downT = 999;
    }

    function onWeaponFired(p) {
        weaponAnim.fireT = 0.1;
        weaponAnim.recoil = 1;
    }

    function onWeaponSwitch(p) {
        weaponAnim.switchT = 0.3;
    }

    function onPhaseTick(p) {
    }

    function onNightStart(p) {
        lastPhase = 'night';
        phaseT = 0;
        skyData = null;
    }

    function onDayStart(p) {
        lastPhase = 'day';
        phaseT = 0;
        skyData = null;
    }

    function onGameOver(p) {
        downT = 999;
    }

    function onEnding(p) {
    }

    function onTurretFired(p) {
        turretFlash[p.tid] = 0.06;
    }

    function update(dt) {
        if (S.state === 'menu' || S.state === 'gameover' || S.state === 'ending') return;
        phaseT += dt;
        if (S.phase !== lastPhase) {
            phaseT = 0;
            lastPhase = S.phase;
            skyData = null;
        }
        weaponAnim.recoil = Math.max(0, weaponAnim.recoil - dt * 5);
        weaponAnim.fireT = Math.max(0, weaponAnim.fireT - dt);
        weaponAnim.switchT = Math.max(0, weaponAnim.switchT - dt);
        weaponAnim.bob += dt * 8;
        hurtT = Math.max(0, hurtT - dt);
        if (S.state !== 'gameover' && S.state !== 'ending') {
            downT = Math.max(0, downT - dt);
        }
        for (var k in segFlash) {
            segFlash[k] -= dt;
            if (segFlash[k] <= 0) delete segFlash[k];
        }
        for (var tk in turretFlash) {
            turretFlash[tk] -= dt;
            if (turretFlash[tk] <= 0) delete turretFlash[tk];
        }
        heartFlash = Math.max(0, heartFlash - dt);
        updateLamps();
    }

    function updateLamps() {
        lampOn = false;
        if (S.decor && S.decor.length) {
            for (var i = 0; i < S.decor.length; i++) {
                if (S.decor[i].did === 'd_lamp') {
                    lampOn = true;
                    lampX = S.decor[i].x;
                    lampY = S.decor[i].y;
                    lampR = 4;
                    break;
                }
            }
        }
    }

    function draw() {
        if (!ctx) return;
        if (S.state === 'menu') {
            drawMenu();
            return;
        }
        if (S.state === 'gameover') {
            drawGameOver();
            return;
        }
        if (S.state === 'ending') {
            drawEnding();
            return;
        }
        
        var mapReady = false;
        if (DD.Map && DD.Map.cell) {
            var px = S.px;
            var py = S.py;
            var cx = Math.floor(px);
            var cy = Math.floor(py);
            var ch = DD.Map.cell(cx, cy);
            if (ch !== undefined && ch !== null && ch !== '#') {
                mapReady = true;
            }
            if (!mapReady && DD.Map.getStageIndex) {
                var idx = DD.Map.getStageIndex();
                if (idx !== null && idx !== undefined && idx >= 0) {
                    mapReady = true;
                }
            }
        }

        if (!mapReady) {
            ctx.fillStyle = '#87CEEB';
            ctx.fillRect(0, 0, W, H);
            return;
        }

        var px = S.px;
        var py = S.py;
        var dir = S.dir;
        var dirX = Math.cos(dir);
        var dirY = Math.sin(dir);
        var planeX = -dirY * PLANE;
        var planeY = dirX * PLANE;
        var isNight = S.phase === 'night';
        var fade = 1;
        if (phaseT < 2) fade = phaseT / 2;
        var rMul = lerp(DAY[0], NIGHT[0], isNight ? fade : 1 - fade);
        var gMul = lerp(DAY[1], NIGHT[1], isNight ? fade : 1 - fade);
        var bMul = lerp(DAY[2], NIGHT[2], isNight ? fade : 1 - fade);

        drawFloorCeiling(px, py, dir, dirX, dirY, planeX, planeY, isNight, fade, rMul, gMul, bMul);
        drawWalls(px, py, dirX, dirY, planeX, planeY, isNight, fade, rMul, gMul, bMul);
        drawSprites(px, py, dirX, dirY, planeX, planeY, isNight, fade, rMul, gMul, bMul);
        drawWeapon(isNight, fade);
        drawCrosshair();
        drawOverlays(isNight, fade);
    }

    function drawMenu() {
        ctx.fillStyle = '#1B2238';
        ctx.fillRect(0, 0, W, H);
        ctx.fillStyle = '#FFFFFF';
        ctx.font = '24px monospace';
        ctx.textAlign = 'center';
        ctx.fillText('Zombie House', W / 2, H / 2 - 20);
        ctx.font = '14px monospace';
        ctx.fillText('My Home Defense', W / 2, H / 2 + 10);
        ctx.textAlign = 'left';
    }

    function drawGameOver() {
        ctx.fillStyle = '#000000';
        ctx.fillRect(0, 0, W, H);
        ctx.fillStyle = '#FF0000';
        ctx.font = '28px monospace';
        ctx.textAlign = 'center';
        ctx.fillText('GAME OVER', W / 2, H / 2);
        ctx.textAlign = 'left';
    }

    function drawEnding() {
        ctx.fillStyle = '#000000';
        ctx.fillRect(0, 0, W, H);
        ctx.fillStyle = '#FFD700';
        ctx.font = '28px monospace';
        ctx.textAlign = 'center';
        ctx.fillText('ENDING', W / 2, H / 2);
        ctx.textAlign = 'left';
    }

    function drawFloorCeiling(px, py, dir, dirX, dirY, planeX, planeY, isNight, fade, rMul, gMul, bMul) {
        var map = DD.Map;
        var w = W;
        var h = H;
        var halfH = h / 2;
        var posZ = 0.5;
        
        var roadD = getTexData('tex_road');
        var grassD = getTexData('tex_grass');
        var floorD = getTexData('tex_floor');
        var ceilD = getTexData('tex_ceiling');
        var skyD = getSkyData();
        
        for (var y = Math.floor(halfH) + 1; y < h; y++) {
            var rowDist = (posZ * h) / (y - halfH);
            var stepX = rowDist * 2 * planeX / w;
            var stepY = rowDist * 2 * planeY / w;
            var posX = px + rowDist * (dirX - planeX);
            var posY = py + rowDist * (dirY - planeY);
            
            var fog = 1;
            if (isNight) {
                if (rowDist > FOG_START) {
                    fog = 1 - ((rowDist - FOG_START) / (FOG_END - FOG_START)) * FOGA;
                    if (fog < 0) fog = 0;
                }
                if (lampOn) {
                    var dx = S.px - lampX;
                    var dy = S.py - lampY;
                    var d = Math.sqrt(dx * dx + dy * dy);
                    if (d < lampR) {
                        var lf = 1 - (d / lampR) * 0.5;
                        if (lf > fog) fog = lf;
                    }
                }
            }
            
            var rF = rMul * fog;
            var gF = gMul * fog;
            var bF = bMul * fog;
            
            for (var x = 0; x < w; x++) {
                var cellX = Math.floor(posX);
                var cellY = Math.floor(posY);
                var ch = map.cell(cellX, cellY);
                
                var texD = null;
                var isWall = false;
                
                switch (ch) {
                    case ',':
                    case 'S':
                        texD = roadD;
                        break;
                    case '.':
                        texD = grassD;
                        break;
                    case 'i':
                    case 'P':
                        texD = floorD;
                        break;
                    case 'W':
                    case 'D':
                    case 'N':
                    case 'F':
                    case 'T':
                    case 'I':
                    case 'H':
                        isWall = true;
                        texD = roadD;
                        break;
                    default:
                        texD = roadD;
                        break;
                }
                
                if (texD) {
                    var texX = Math.floor((posX - cellX) * TEX) & (TEX - 1);
                    var texY = Math.floor((posY - cellY) * TEX) & (TEX - 1);
                    var idx = (y * w + x) * 4;
                    var tIdx = (texY * TEX + texX) * 4;
                    buf[idx] = texD[tIdx] * rF;
                    buf[idx + 1] = texD[tIdx + 1] * gF;
                    buf[idx + 2] = texD[tIdx + 2] * bF;
                    buf[idx + 3] = 255;
                }
                
                posX += stepX;
                posY += stepY;
            }
        }
        
        for (var yC = 0; yC < Math.ceil(halfH); yC++) {
            var rowDistC = (posZ * h) / (halfH - yC);
            var stepXC = rowDistC * 2 * planeX / w;
            var stepYC = rowDistC * 2 * planeY / w;
            var posXC = px + rowDistC * (dirX - planeX);
            var posYC = py + rowDistC * (dirY - planeY);
            
            var fogC = 1;
            if (isNight) {
                if (rowDistC > FOG_START) {
                    fogC = 1 - ((rowDistC - FOG_START) / (FOG_END - FOG_START)) * FOGA;
                    if (fogC < 0) fogC = 0;
                }
                if (lampOn) {
                    var dxC = S.px - lampX;
                    var dyC = S.py - lampY;
                    var dC = Math.sqrt(dxC * dxC + dyC * dyC);
                    if (dC < lampR) {
                        var lfC = 1 - (dC / lampR) * 0.5;
                        if (lfC > fogC) fogC = lfC;
                    }
                }
            }
            
            var rFC = rMul * fogC;
            var gFC = gMul * fogC;
            var bFC = bMul * fogC;
            
            for (var xC = 0; xC < w; xC++) {
                var cellXC = Math.floor(posXC);
                var cellYC = Math.floor(posYC);
                var chC = map.cell(cellXC, cellYC);
                
                var isIndoor = (chC === 'i' || chC === 'P' || chC === 'I' || chC === 'H');
                var idxC = (yC * w + xC) * 4;
                
                if (isIndoor) {
                    var texCX = Math.floor((posXC - cellXC) * TEX) & (TEX - 1);
                    var texCY = Math.floor((posYC - cellYC) * TEX) & (TEX - 1);
                    var tIdxC = (texCY * TEX + texCX) * 4;
                    buf[idxC] = ceilD[tIdxC] * rFC;
                    buf[idxC + 1] = ceilD[tIdxC + 1] * gFC;
                    buf[idxC + 2] = ceilD[tIdxC + 2] * bFC;
                    buf[idxC + 3] = 255;
                } else {
                    var a = dir + Math.atan((2 * xC / w - 1) * PLANE);
                    var u = ((a / (Math.PI * 2)) % 1 + 1) % 1;
                    var skyX = Math.floor((u * 4) * SKY_W) % SKY_W;
                    var skyY = Math.floor((yC / halfH) * SKY_H) % SKY_H;
                    var sIdx = (skyY * SKY_W + skyX) * 4;
                    buf[idxC] = skyD[sIdx] * rMul;
                    buf[idxC + 1] = skyD[sIdx + 1] * gMul;
                    buf[idxC + 2] = skyD[sIdx + 2] * bMul;
                    buf[idxC + 3] = 255;
                }
                
                posXC += stepXC;
                posYC += stepYC;
            }
        }
        
        ctx.putImageData(imgData, 0, 0);
    }

    function getFog(dist, isNight, fade) {
        if (!isNight) return 1;
        var fog = 1;
        if (dist > FOG_START) {
            fog = 1 - ((dist - FOG_START) / (FOG_END - FOG_START)) * FOGA;
            fog = Math.max(0, fog);
        }
        if (lampOn) {
            var dx = S.px - lampX;
            var dy = S.py - lampY;
            var d = Math.sqrt(dx * dx + dy * dy);
            if (d < lampR) {
                fog = Math.max(fog, 1 - (d / lampR) * 0.5);
            }
        }
        return fog;
    }

    function drawWalls(px, py, dirX, dirY, planeX, planeY, isNight, fade, rMul, gMul, bMul) {
        var map = DD.Map;
        var w = W;
        var h = H;
        var halfH = h / 2;
        var posZ = 0.5;
        for (var x = 0; x < w; x++) {
            var cameraX = 2 * x / w - 1;
            var rayDirX = dirX + planeX * cameraX;
            var rayDirY = dirY + planeY * cameraX;
            var res = map.castRay(px, py, Math.atan2(rayDirY, rayDirX), MAXD);
            var dist = res.dist;
            zbuf[x] = dist;
            var perpDist = dist * Math.cos(Math.atan2(rayDirY, rayDirX) - S.dir);
            if (perpDist < 0.01) perpDist = 0.01;
            var lineH = Math.floor(h / perpDist);
            var drawStart = Math.floor(-lineH / 2 + halfH);
            var drawEnd = Math.floor(lineH / 2 + halfH);
            var texKey = getWallTex(res.ch, res.side);
            var tex = getTex(texKey);
            var wallX = 0;
            if (res.side === 0) wallX = py + dist * rayDirY;
            else wallX = px + dist * rayDirX;
            wallX -= Math.floor(wallX);
            var texX = Math.floor(wallX * TEX);
            if ((res.side === 0 && rayDirX > 0) || (res.side === 1 && rayDirY < 0)) texX = TEX - texX - 1;
            var fog = getFog(perpDist, isNight, fade);
            var segId = map.segmentAt(res.cellX, res.cellY);
            var seg = null;
            if (segId) {
                for (var i = 0; i < S.segments.length; i++) {
                    if (S.segments[i].id === segId) {
                        seg = S.segments[i];
                        break;
                    }
                }
            }
            var hpRatio = 1;
            if (seg) hpRatio = seg.hp / seg.maxHp;
            var flash = segFlash[segId] || 0;
            
            ctx.drawImage(tex, texX, 0, 1, TEX, x, drawStart, 1, lineH);
            
            var overlayAlpha = 0;
            var overlayColor = '27, 34, 56';
            if (isNight) {
                var fogRatio = 0;
                if (perpDist > FOG_START) {
                    fogRatio = Math.min(1, (perpDist - FOG_START) / (FOG_END - FOG_START));
                }
                overlayAlpha = 0.62 + fogRatio * 0.3;
                if (overlayAlpha > 0.92) overlayAlpha = 0.92;
                if (lampOn) {
                    var dx = S.px - lampX;
                    var dy = S.py - lampY;
                    var d = Math.sqrt(dx * dx + dy * dy);
                    if (d < lampR) {
                        overlayAlpha *= 0.5;
                    }
                }
                overlayColor = '27, 34, 56';
            } else {
                var fogRatioDay = 0;
                if (perpDist > FOG_START) {
                    fogRatioDay = Math.min(1, (perpDist - FOG_START) / (FOG_END - FOG_START));
                }
                overlayAlpha = fogRatioDay * 0.25;
                overlayColor = '207, 232, 255';
            }
            
            if (overlayAlpha > 0) {
                ctx.fillStyle = 'rgba(' + overlayColor + ',' + overlayAlpha + ')';
                ctx.fillRect(x, drawStart, 1, lineH);
            }
            
            if (flash > 0) {
                ctx.fillStyle = 'rgba(255, 255, 255, ' + (flash * 10) + ')';
                ctx.fillRect(x, drawStart, 1, lineH);
            }

            if (seg && hpRatio < 0.66) {
                drawCracks(x, drawStart, drawEnd, lineH, hpRatio, fog);
            }
            if (seg && seg.barricade > 0) {
                drawBarricade(x, drawStart, drawEnd, lineH, fog);
            }
        }
    }

    function getWallTex(ch, side) {
        if (ch === 'W') {
            var r = S.reinforce || 'r_wood';
            if (r === 'r_wood') return 'tex_wood';
            if (r === 'r_brick') return 'tex_brick';
            if (r === 'r_steel') return 'tex_steel';
            if (r === 'r_titanium') return 'tex_titanium';
            return 'tex_wood';
        }
        if (ch === 'D') return 'tex_door';
        if (ch === 'N') return 'tex_window';
        if (ch === 'F') return 'tex_fence';
        if (ch === 'T') return 'tex_tree';
        if (ch === 'I') return 'tex_wood';
        if (ch === 'H') return 'tex_wood';
        return 'tex_wood';
    }

    function drawCracks(x, start, end, lineH, ratio, fog) {
        var h = H;
        var w = W;
        var cracks = ratio < 0.33 ? 5 : 3;
        for (var i = 0; i < cracks; i++) {
            var cy = start + Math.floor(Math.random() * lineH);
            if (cy < 0 || cy >= h) continue;
            ctx.fillStyle = 'rgba(255, 215, 0, 0.8)';
            ctx.fillRect(x, cy, 1, 1);
        }
    }

    function drawBarricade(x, start, end, lineH, fog) {
        var h = H;
        var w = W;
        var tex = getTex('tex_barricade');
        ctx.drawImage(tex, 0, 0, TEX, TEX, x, start, 1, lineH);
    }

    function drawSprites(px, py, dirX, dirY, planeX, planeY, isNight, fade, rMul, gMul, bMul) {
        sprList.length = 0;
        var zombies = S.zombies || [];
        for (var i = 0; i < zombies.length; i++) {
            var z = zombies[i];
            if (z.state === 'dying' && z.dyingT <= 0) continue;
            var dx = z.x - px;
            var dy = z.y - py;
            var dist = Math.sqrt(dx * dx + dy * dy);
            if (dist > MAXD) continue;
            var size = 1;
            if (z.type === 'z_boss_grant' || z.type === 'z_boss_hybrid') size = 1.6;
            else if (z.type === 'z_tank') size = 1.2;
            var key = 'zombie_' + z.type + '_' + z.frame;
            if (z.hitFlash > 0) key = 'zombie_' + z.type + '_hit';
            if (z.type.indexOf('z_boss') === 0) {
                key = 'boss_' + z.type + '_' + z.frame;
                if (z.hitFlash > 0) key = 'boss_' + z.type + '_hit';
            }
            sprList.push({ x: z.x, y: z.y, dist: dist, type: 'zombie', key: key, size: size, z: z });
        }
        var turrets = S.turrets || [];
        for (var j = 0; j < turrets.length; j++) {
            var t = turrets[j];
            var dx2 = t.x - px;
            var dy2 = t.y - py;
            var dist2 = Math.sqrt(dx2 * dx2 + dy2 * dy2);
            if (dist2 > MAXD) continue;
            var key2 = 'turret_' + t.tid;
            var yOffset = 0;
            if (t.mountId === 'm_roof' || t.mountId === 'm_attic' || t.mountId === 'm_balcony') {
                yOffset = 0.6;
            } else if (t.mountId === 'm_window') {
                yOffset = 0.25;
            }
            var flip = false;
            if (t.targetId !== -1 && t.targetId !== undefined) {
                var targetZ = null;
                for (var zi = 0; zi < zombies.length; zi++) {
                    if (zombies[zi].id === t.targetId) {
                        targetZ = zombies[zi];
                        break;
                    }
                }
                if (targetZ) {
                    var tx = targetZ.x - px;
                    var ty = targetZ.y - py;
                    var invDet = 1.0 / (planeX * dirY - dirX * planeY);
                    var transformX = invDet * (dirY * tx - dirX * ty);
                    if (transformX < 0) flip = true;
                }
            }
            sprList.push({ x: t.x, y: t.y, dist: dist2, type: 'turret', key: key2, size: 0.9, yOffset: yOffset, flip: flip, z: t });
        }
        var traps = S.traps || [];
        for (var k = 0; k < traps.length; k++) {
            var tr = traps[k];
            var dx3 = tr.x - px;
            var dy3 = tr.y - py;
            var dist3 = Math.sqrt(dx3 * dx3 + dy3 * dy3);
            if (dist3 > MAXD) continue;
            var key3 = 'icon_' + tr.tid;
            sprList.push({ x: tr.x, y: tr.y, dist: dist3, type: 'trap', key: key3, size: 0.3, yOffset: 0, z: tr });
        }
        var decor = S.decor || [];
        for (var m = 0; m < decor.length; m++) {
            var d = decor[m];
            var dx4 = d.x - px;
            var dy4 = d.y - py;
            var dist4 = Math.sqrt(dx4 * dx4 + dy4 * dy4);
            if (dist4 > MAXD) continue;
            var key4 = 'icon_' + d.did;
            var yOff4 = 0;
            if (d.did === 'd_lamp') yOff4 = 0.5;
            sprList.push({ x: d.x, y: d.y, dist: dist4, type: 'decor', key: key4, size: 0.4, yOffset: yOff4, z: d });
        }
        var projs = S.projectiles || [];
        for (var n = 0; n < projs.length; n++) {
            var p = projs[n];
            var dx5 = p.x - px;
            var dy5 = p.y - py;
            var dist5 = Math.sqrt(dx5 * dx5 + dy5 * dy5);
            if (dist5 > MAXD) continue;
            var key5 = p.kind === 'slime' ? 'projectile_slime' : 'projectile_grenade';
            sprList.push({ x: p.x, y: p.y, dist: dist5, type: 'proj', key: key5, size: 0.2, yOffset: 0.2, z: p });
        }
        var effects = S.effects || [];
        for (var o = 0; o < effects.length; o++) {
            var e = effects[o];
            var dx6 = e.x - px;
            var dy6 = e.y - py;
            var dist6 = Math.sqrt(dx6 * dx6 + dy6 * dy6);
            if (dist6 > MAXD) continue;
            var key6 = 'icon_' + e.kind;
            sprList.push({ x: e.x, y: e.y, dist: dist6, type: 'fx', key: key6, size: 0.3, yOffset: e.z || 0, z: e });
        }
        if (heartPos) {
            var dx7 = heartPos[0] - px;
            var dy7 = heartPos[1] - py;
            var dist7 = Math.sqrt(dx7 * dx7 + dy7 * dy7);
            if (dist7 < MAXD) {
                sprList.push({ x: heartPos[0], y: heartPos[1], dist: dist7, type: 'heart', key: 'icon_heart', size: 0.8, yOffset: 0, z: null });
            }
        }
        sprList.sort(function (a, b) { return b.dist - a.dist; });
        var w = W;
        var h = H;
        var halfH = h / 2;
        var invDet = 1.0 / (planeX * dirY - dirX * planeY);
        for (var s = 0; s < sprList.length; s++) {
            var sp = sprList[s];
            var sx = sp.x - px;
            var sy = sp.y - py;
            var transformX = invDet * (dirY * sx - dirX * sy);
            var transformY = invDet * (-planeY * sx + planeX * sy);
            if (transformY <= 0.1) continue;
            var screenX = Math.floor((w / 2) * (1 + transformX / transformY));
            var spriteH = Math.abs(Math.floor(h / transformY)) * sp.size;
            var spriteW = spriteH;
            var drawStartY = Math.floor(-spriteH / 2 + halfH + (sp.yOffset || 0) * spriteH);
            var drawEndY = Math.floor(spriteH / 2 + halfH + (sp.yOffset || 0) * spriteH);
            var drawStartX = Math.floor(-spriteW / 2 + screenX);
            var drawEndX = Math.floor(spriteW / 2 + screenX);
            var img = getSprite(sp.key);
            
            var visible = false;
            for (var x = Math.max(0, drawStartX); x < Math.min(w, drawEndX); x++) {
                if (transformY < zbuf[x]) {
                    visible = true;
                    break;
                }
            }
            if (!visible) continue;

            var texX = 0;
            if (sp.flip) {
                ctx.save();
                ctx.translate(screenX, 0);
                ctx.scale(-1, 1);
                ctx.drawImage(img, 0, 0, img.width, img.height, -spriteW / 2, drawStartY, spriteW, spriteH);
                ctx.restore();
            } else {
                ctx.drawImage(img, 0, 0, img.width, img.height, drawStartX, drawStartY, spriteW, spriteH);
            }
            
            var overlayAlpha = 0;
            var overlayColor = '27, 34, 56';
            if (isNight) {
                var fogRatio = 0;
                if (transformY > FOG_START) {
                    fogRatio = Math.min(1, (transformY - FOG_START) / (FOG_END - FOG_START));
                }
                overlayAlpha = 0.62 + fogRatio * 0.3;
                if (overlayAlpha > 0.92) overlayAlpha = 0.92;
                if (lampOn) {
                    var dx = S.px - lampX;
                    var dy = S.py - lampY;
                    var d = Math.sqrt(dx * dx + dy * dy);
                    if (d < lampR) {
                        overlayAlpha *= 0.5;
                    }
                }
                overlayColor = '27, 34, 56';
                overlayAlpha *= 0.8;
            } else {
                var fogRatioDay = 0;
                if (transformY > FOG_START) {
                    fogRatioDay = Math.min(1, (transformY - FOG_START) / (FOG_END - FOG_START));
                }
                overlayAlpha = fogRatioDay * 0.25;
                overlayColor = '207, 232, 255';
            }
            
            if (overlayAlpha > 0) {
                ctx.fillStyle = 'rgba(' + overlayColor + ',' + overlayAlpha + ')';
                ctx.fillRect(drawStartX, drawStartY, spriteW, spriteH);
            }
            
            if (sp.type === 'turret' && turretFlash[sp.z.tid] > 0) {
                var flashAlpha = turretFlash[sp.z.tid] / 0.06;
                ctx.fillStyle = 'rgba(255, 255, 150, ' + flashAlpha + ')';
                ctx.beginPath();
                ctx.arc(screenX, drawStartY + spriteH * 0.3, spriteH * 0.15, 0, Math.PI * 2);
                ctx.fill();
            }
        }
    }

    function drawWeapon(isNight, fade) {
        var gid = S.weapon || 'g_pistol';
        var key = 'weapon_' + gid;
        if (weaponAnim.fireT > 0) key += '_fire';
        var img = getSprite(key);
        var w = W;
        var h = H;
        var bobX = Math.sin(weaponAnim.bob) * 4;
        var bobY = Math.cos(weaponAnim.bob * 0.5) * 2;
        var recoilX = weaponAnim.recoil * 10;
        var recoilY = weaponAnim.recoil * 5;
        var switchY = weaponAnim.switchT * 50;
        var x = w - img.width * 0.6 + bobX + recoilX;
        var y = h - img.height * 0.5 + bobY + recoilY + switchY;
        ctx.globalAlpha = 1;
        ctx.drawImage(img, x, y, img.width * 0.6, img.height * 0.5);
        ctx.globalAlpha = 1;
    }

    function drawCrosshair() {
        var w = W;
        var h = H;
        var cx = w / 2;
        var cy = h / 2;
        ctx.strokeStyle = '#FFFFFF';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(cx - 5, cy);
        ctx.lineTo(cx + 5, cy);
        ctx.moveTo(cx, cy - 5);
        ctx.lineTo(cx, cy + 5);
        ctx.stroke();
        if (hurtT > 0) {
            ctx.strokeStyle = 'rgba(255,0,0,' + (hurtT * 5) + ')';
            ctx.lineWidth = 4;
            ctx.strokeRect(2, 2, w - 4, h - 4);
        }
        if (downT > 0) {
            ctx.fillStyle = 'rgba(128,128,128,0.5)';
            ctx.fillRect(0, 0, w, h);
        }
    }

    function drawOverlays(isNight, fade) {
        var w = W;
        var h = H;
        if (isNight) {
            ctx.fillStyle = 'rgba(27,34,56,' + (0.3 * fade) + ')';
            ctx.fillRect(0, 0, w, h);
        } else {
            ctx.fillStyle = 'rgba(255,200,100,' + (0.1 * (1 - fade)) + ')';
            ctx.fillRect(0, 0, w, h);
        }
    }

    function setResolution(w, h) {
        W = w;
        H = h;
        if (cv) {
            cv.width = w;
            cv.height = h;
            imgData = ctx.createImageData(w, h);
            buf = imgData.data;
            buf32 = new Uint32Array(buf.buffer);
            zbuf = new Float32Array(w);
        }
    }

    DD.Render = {
        init: init,
        update: update,
        draw: draw,
        setResolution: setResolution
    };
})();
