(function () {
    'use strict';

    var DD = window.DD = window.DD || {};
    var S = DD.State;
    var MAX_DT = 0.05;
    var INIT_ORDER = [
        'Map', 'Input', 'Audio', 'Player', 'Weapons', 'Zombies',
        'Turrets', 'House', 'Economy', 'DayNight', 'AI', 'Render', 'UI'
    ];
    var UPD = {
        menu:     ['Input', 'Render', 'UI'],
        day:      ['Input', 'Player', 'Weapons', 'DayNight', 'Turrets', 'House', 'FX', 'Render', 'UI'],
        night:    ['Input', 'Player', 'Weapons', 'DayNight', 'Zombies', 'Turrets', 'House', 'AI', 'FX', 'Render', 'UI'],
        shop:     ['Input', 'DayNight', 'FX', 'Render', 'UI'],
        house:    ['Input', 'DayNight', 'FX', 'Render', 'UI'],
        paused:   ['Input', 'Render', 'UI'],
        gameover: ['Input', 'AI', 'Render', 'UI'],
        ending:   ['Input', 'Render', 'UI']
    };
    var ZH_KEYS = [
        'state', 'day', 'phase', 'timeLeft', 'coins', 'hp', 'maxHp',
        'houseHp', 'houseMaxHp', 'heartHp', 'zombies', 'turrets',
        'expansion', 'weapon', 'ammo', 'reserve', 'px', 'py', 'dir', 'fps', 'mission'
    ];

    function safeCall(mod, fn) {
        var args = Array.prototype.slice.call(arguments, 2);
        var m = DD[mod];
        if (m && typeof m[fn] === 'function') {
            return m[fn].apply(m, args);
        }
    }

    function logOnce(err) {
        if (typeof err === 'string') {
            if (window.__zhErr === err) { return; }
            window.__zhErr = err;
        } else {
            if (window.__zhErrObj === err) { return; }
            window.__zhErrObj = err;
        }
        console.error('[ZombieHouse]', err);
    }

    function buildZh() {
        var zh = {};
        for (var i = 0; i < ZH_KEYS.length; i++) {
            (function (k) {
                Object.defineProperty(zh, k, {
                    enumerable: true,
                    get: function () {
                        if (k === 'zombies') { return S.zombies ? S.zombies.length : 0; }
                        if (k === 'turrets') { return S.turrets ? S.turrets.length : 0; }
                        return S[k];
                    }
                });
            })(ZH_KEYS[i]);
        }
        return zh;
    }

    function buildTest() {
        return {
            giveCoins: function (n) { safeCall('Economy', 'add', n); },
            setDay: function (n) { S.day = n; },
            skipPhase: function () {
                if (S.phase === 'day') { safeCall('DayNight', 'startNight', false); }
                else { safeCall('DayNight', 'endNight'); }
            },
            killAll: function () {
                var zs = S.zombies || [];
                for (var i = zs.length - 1; i >= 0; i--) {
                    safeCall('Zombies', 'damage', zs[i].id, 99999, 'test');
                }
            },
            buy: function (id) { safeCall('Economy', 'buy', id); },
            placeTurret: function (tid, idx) {
                var m = DD.Maps && DD.Maps.stages ? DD.Maps.stages[S.expansion] : null;
                if (m && m.mounts && m.mounts[idx]) {
                    safeCall('Turrets', 'place', tid, m.mounts[idx].id);
                }
            },
            damageHouse: function (n) {
                var segs = S.segments || [];
                for (var i = 0; i < segs.length && n > 0; i++) {
                    safeCall('House', 'damageSegment', segs[i].id, n);
                }
            },
            give: function (gid) {
                if (S.inv && S.inv.guns && S.inv.guns.indexOf(gid) === -1) {
                    S.inv.guns.push(gid);
                    safeCall('Economy', 'equipWeapon', gid);
                }
            }
        };
    }

    function initAll() {
        for (var i = 0; i < INIT_ORDER.length; i++) {
            safeCall(INIT_ORDER[i], 'init');
        }
    }

    function preload() {
        var bar = document.getElementById('preload-bar');
        var fill = document.getElementById('preload-fill');
        var label = document.getElementById('preload-label');
        function show(p) {
            if (fill) { fill.style.width = Math.round(p * 100) + '%'; }
            if (label) { label.textContent = Math.round(p * 100) + '%'; }
        }
        show(0);
        var done = false;
        function finish() {
            if (done) { return; }
            done = true;
            if (bar) { bar.style.display = 'none'; }
            S.state = 'menu';
            DD.Main.start();
        }
        if (DD.Assets && typeof DD.Assets.preload === 'function') {
            var r = DD.Assets.preload(function (p) { show(p); });
            if (r && typeof r.then === 'function') {
                r.then(finish).catch(function (e) { logOnce(e); finish(); });
            } else {
                finish();
            }
        } else {
            finish();
        }
    }

    function loop(ts) {
        requestAnimationFrame(loop);
        var now = ts || performance.now();
        var dt = (now - DD.Main._last) / 1000;
        DD.Main._last = now;
        if (dt > MAX_DT) { dt = MAX_DT; }
        if (dt < 0) { dt = 0; }
        DD.Main._acc += dt;
        DD.Main._frames++;
        if (DD.Main._acc >= 1) {
            S.fps = Math.round(DD.Main._frames / DD.Main._acc);
            DD.Main._frames = 0;
            DD.Main._acc = 0;
        }
        // 배속: 낮·밤에는 같은 dt 로 시뮬레이션 update 를 N 번 돌린다(dt 를 곱하지 않음 → 충돌·관통·밸런스는 1배속과 같음).
        // UI 는 한 번(실제 시간). 한 프레임 예산(SPEED_BUDGET ms)을 넘으면 남은 단계는 버림(느린 폰: 실제 배속이 낮아짐).
        var want = (S.state === 'day' || S.state === 'night') ? (S.speed || 1) : 1;
        DD.Main.turnScale = 1 / want;
        var t0 = performance.now(), steps = 0;
        for (var k = 0; k < want; k++) {
            var list = UPD[S.state] || UPD.menu;
            for (var i = 0; i < list.length; i++) {
                var mod = list[i];
                if (k > 0 && mod === 'UI') continue;
                try {
                    safeCall(mod, 'update', dt);
                } catch (e) {
                    var msg = mod + ': ' + (e && e.message ? e.message : String(e));
                    if (e && e.stack) {
                        var lines = e.stack.split('\n');
                        msg += ' @ ' + (lines[1] ? lines[1].trim() : lines[0].trim());
                    }
                    logOnce(msg);
                }
            }
            steps++;
            if (!(S.state === 'day' || S.state === 'night')) break;   // 밤 끝·게임 오버·상점 등: 그 프레임은 여기까지
            if (performance.now() - t0 > DD.Main.speedBudget) break;
        }
        // 실제로 돈 배속(지수 평균) — HUD 표시용
        DD.Main.effSpeed = want > 1 ? DD.Main.effSpeed + (steps - DD.Main.effSpeed) * 0.1 : 1;
        if (want <= 1) DD.Main.effSpeed = 1;
        updateSpeedHud(want);
        try {
            safeCall('Render', 'draw');
        } catch (e) {
            var msg = 'Render.draw: ' + (e && e.message ? e.message : String(e));
            if (e && e.stack) {
                var lines = e.stack.split('\n');
                msg += ' @ ' + (lines[1] ? lines[1].trim() : lines[0].trim());
            }
            logOnce(msg);
        }
    }

    // ---- 배속 ----
    var SPEEDS = [1, 2, 3, 5, 10];
    var SPEED_BUDGET = 10;      // ms: 한 프레임에 시뮬레이션에 쓸 최대 시간(그리기는 별도)
    var speedHud = { k: '', el: null };
    function setSpeed(n) {
        if (SPEEDS.indexOf(n) < 0) n = 1;
        S.speed = n;
        DD.Main.effSpeed = n;
        updateSpeedHud(n);
        if (DD.Bus) DD.Bus.emit('speed:change', { speed: n });
    }
    function cycleSpeed() {
        if (!(S.state === 'day' || S.state === 'night' || S.state === 'paused' || S.state === 'shop' || S.state === 'house')) return;
        var i = SPEEDS.indexOf(S.speed || 1);
        setSpeed(SPEEDS[(i + 1) % SPEEDS.length]);
    }
    function updateSpeedHud(want) {
        var el = speedHud.el || (speedHud.el = document.getElementById('btn-speed'));
        if (!el) return;
        var sp = S.speed || 1, eff = Math.round(DD.Main.effSpeed * 10) / 10;
        var slow = sp > 1 && want > 1 && eff < sp * 0.85;
        var txt = '⏩ 배속 x' + sp + (slow ? ' · 실제 x' + eff.toFixed(1) : '');
        var show = S.state === 'day' || S.state === 'night' || S.state === 'paused' || S.state === 'shop' || S.state === 'house';
        var key = txt + show;
        if (key === speedHud.k) return;
        speedHud.k = key;
        el.textContent = txt;
        el.classList.toggle('on', sp > 1);
        el.classList.toggle('show', show);
    }
    function bindSpeedButton() {
        var el = document.getElementById('btn-speed');
        if (!el) return;
        var lastTouch = 0;
        el.addEventListener('touchstart', function (e) { e.preventDefault(); e.stopPropagation(); lastTouch = Date.now(); cycleSpeed(); }, { passive: false });
        el.addEventListener('mousedown', function (e) { e.stopPropagation(); });
        el.addEventListener('click', function (e) { e.preventDefault(); e.stopPropagation(); if (Date.now() - lastTouch < 600) return; cycleSpeed(); el.blur(); });
    }

    // 탭이 정말로 숨겨졌을 때만 일시정지(클릭·창 전환 순간 잠깐 hidden 이 됐다가 바로 돌아오는 경우는 무시)
    var visTimer = 0;
    function onVis() {
        if (visTimer) { clearTimeout(visTimer); visTimer = 0; }
        if (!document.hidden) { return; }
        visTimer = setTimeout(function () {
            visTimer = 0;
            if (document.hidden && (S.state === 'day' || S.state === 'night')) {
                safeCall('UI', 'togglePause');
            }
        }, 400);
    }

    DD.Main = {
        _last: 0,
        _acc: 0,
        _frames: 0,
        effSpeed: 1,
        speedBudget: SPEED_BUDGET,
        turnScale: 1,
        setSpeed: setSpeed,
        cycleSpeed: cycleSpeed,
        speeds: SPEEDS,
        init: function () {
            initAll();
            bindSpeedButton();
            document.addEventListener('visibilitychange', onVis);
            preload();
        },
        start: function () {
            if (DD.Main._running) { return; }
            DD.Main._running = true;
            DD.Main._last = performance.now();
            requestAnimationFrame(loop);
        },
        loop: loop
    };

    window.__zh = buildZh();
    if (/[?&]test=1/.test(location.search)) {
        window.__zh.test = buildTest();
    }

    document.addEventListener('DOMContentLoaded', function () {
        DD.Main.init();
    });
})();
