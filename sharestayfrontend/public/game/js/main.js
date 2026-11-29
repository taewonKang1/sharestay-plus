(function () {
    'use strict';

    var DD = window.DD = window.DD || {};
    var S = DD.State;
    var INIT_ORDER = [
        'World', 'Map', 'Input', 'Audio', 'Player', 'Weapons', 'Zombies',
        'Turrets', 'House', 'Economy', 'DayNight', 'AI', 'Render', 'UI'
    ];
    var UPD = {
        menu:     ['Input', 'Render', 'UI'],
        day:      ['Input', 'Player', 'Weapons', 'Act2', 'Roof', 'Act3', 'World', 'DayNight', 'Turrets', 'House', 'FX', 'Render', 'UI'],
        night:    ['Input', 'Player', 'Weapons', 'DayNight', 'Zombies', 'Act2', 'Roof', 'Act3', 'World', 'Turrets', 'House', 'AI', 'FX', 'Render', 'UI'],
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

    // ===== 프레임 제한 + 고정 시간 간격 + 쉬기 (2026-11 발열·배터리 관리) =====
    // 참고(MIT): LittleJS src/engine.js 의 60Hz 고정 스텝 누적기, Phaser src/core/TimeStep.js 의 fps.limit,
    // PixiJS src/ticker/Ticker.ts 의 maxFPS. 코드는 칼치기 러시 main.js 를 이 게임에 맞게 옮긴 것.
    // 시뮬레이션은 언제나 1/60초 단위로만 진행 → 60/90/120/144Hz 화면·절전(30fps)에서 결과가 같다.
    // 배속 xN = 실제 1/60초마다 같은 1/60초 스텝을 N 번 (예전 규칙과 같음: dt 는 그대로, 횟수만 늘림).
    var STEP = 1 / 60;
    // 누적기 단위: 1/60000초 (dt[ms]×60). 스텝 하나 = 1000. 시각이 정수 ms 면 정수 연산이라 x1·x10 이 비트 단위로 같다.
    var STEP_U = 1000, SLACK_U = 120;          // 화면 간격 흔들림(16.5ms 등)에도 스텝이 0개/2개로 튀지 않게(2ms)
    var MAX_CATCHUP_MS = 100;                  // 한 화면에 최대 0.1초까지만 따라잡는다 (더 밀리면 버림)
    var FRAME_TOL = 1.5;
    var lp = {
        acc: 0, lastTs: 0, nextDue: 0, running: false, rafId: 0, frameTimer: 0, idleTimer: 0,
        settleUntil: 0, lastInputAt: Date.now(), lastState: '', calib: 0, lastReqDirect: false,
        vsyncEst: 1000 / 60, lastCbTs: 0, lastWasSkip: false, stallCount: 0, lastStallAt: -1e9, noSkip: false,
        simSteps: 0, stepLimit: 0, lastWork: 0, postWork: 0, workStart: 0, lastAudioCheck: 0, audioOffAt: 0, fpsT: 0, fpsN: 0
    };
    var powerSaveUser = false, batteryLow = false, isTouchDev = false;
    var TEST = /[?&]test=1/.test(location.search);

    // 자동 품질(그리는 해상도 단계). 1초 창으로 '놓친 프레임 비율'과 '프레임당 작업 시간'을 본다.
    // 나쁜 창 2번 연속 → 한 단계 내림. 좋은 상태가 raiseWait 초 이어지면 한 단계 올림.
    // 올리자마자 다시 내려가면 raiseWait 를 두 배로(최대 64초) — 오르내림 방지.
    // (Babylon.js SceneOptimizer 의 단계식 HardwareScaling 개념, Apache-2.0)
    var Q = {
        auto: true, level: 3, fixed: 3, max: 3, min: 0, pending: -1,
        n: 0, miss: 0, work: 0, t: 0, bad: 0, goodT: 0, raiseWait: 8,
        lastChange: -1e9, lastRaise: -1e9, log: [], lastWin: null
    };
    (function () {
        var m = /[?&]q=(auto|[0-3])/.exec(location.search);
        if (m) { if (m[1] === 'auto') Q.auto = true; else { Q.auto = false; Q.fixed = Q.level = +m[1]; } }
        else if (TEST) Q.auto = false;   // 시험 모드: 화면 픽셀 좌표를 쓰는 시험이 흔들리지 않게 최고 품질 고정 (&q=auto 로 켬)
    })();

    function isSim(st) { return st === 'day' || st === 'night'; }
    function isPowerSave() { return powerSaveUser || batteryLow; }

    function targetFps(st) {
        if (isSim(st)) return isPowerSave() ? 30 : 60;
        var settling = performance.now() < lp.settleUntil;
        if (st === 'menu') {
            if (Date.now() - lp.lastInputAt > 30000) return 10;     // 오래 손대지 않은 메뉴 배경은 아주 천천히
            return isPowerSave() ? 20 : 30;                          // 메뉴 뒤 도는 카메라는 30fps 면 충분
        }
        // 일시정지·상점·집 관리·게임 오버·엔딩: 화면이 덮여 있고 세상이 멈춰 있다.
        // 바뀐 직후(전환·버튼 반응)만 잠깐 그리고 멈춘다.
        return settling ? 30 : 0;
    }

    function applyQualityCaps() {
        // 터치 기기(휴대폰·태블릿)는 그림자가 켜지는 최고 화질을 쓰지 않는다 (발열)
        var coarse = false;
        try { coarse = navigator.maxTouchPoints > 0 && window.matchMedia && window.matchMedia('(pointer: coarse)').matches; } catch (e) { }
        Q.max = (isPowerSave() || coarse) ? 2 : 3;
        if (!Q.auto) Q.level = Q.fixed;
        if (Q.level > Q.max) Q.level = Q.max;
        if (Q.level < Q.min) Q.level = Q.min;
        setRenderQuality(Q.level);
    }
    function setRenderQuality(lv) {
        if (S.zoom > 1.01) { Q.pending = lv; return; }   // 조준경 중에는 바꾸지 않음
        Q.pending = -1;
        safeCall('Render', 'setQuality', lv);
    }
    function resetQualityWindow() { Q.n = 0; Q.miss = 0; Q.work = 0; Q.t = 0; }

    function adaptQuality(frameDt, workMs, fps) {
        if (Q.pending >= 0 && !(S.zoom > 1.01)) setRenderQuality(Q.pending);
        if (!Q.auto || !(isSim(S.state) || S.state === 'menu') || Q.min === Q.max) { resetQualityWindow(); return; }
        var target = 1000 / fps;
        Q.n++;
        Q.t += frameDt;
        Q.work += workMs;
        if (frameDt * 1000 > target * 1.45) Q.miss++;
        if (Q.t < 1) return;
        var missR = Q.miss / Q.n, avgWork = Q.work / Q.n;
        var now = performance.now() / 1000;
        var bad = missR > 0.12 || avgWork > target * 0.6;
        var good = missR < 0.04 && avgWork < target * 0.3;
        Q.bad = bad ? Q.bad + 1 : 0;
        Q.lastWin = [Math.round(missR * 100), +avgWork.toFixed(1), Q.n];
        if (good) Q.goodT += Q.t; else Q.goodT = 0;
        if (Q.bad >= 2 && Q.level > Q.min && now - Q.lastChange > 2) {
            Q.level--;
            Q.log.push('down ' + Q.level + ' miss' + Math.round(missR * 100) + '% work' + avgWork.toFixed(1) + 'ms');
            if (now - Q.lastRaise < 15) Q.raiseWait = Math.min(Q.raiseWait * 2, 64);
            Q.lastChange = now; Q.goodT = 0; Q.bad = 0;
            applyQualityCaps();
        } else if (Q.goodT >= Q.raiseWait && Q.level < Q.max) {
            Q.level++;
            Q.log.push('up ' + Q.level);
            Q.lastRaise = now; Q.lastChange = now; Q.goodT = 0;
            applyQualityCaps();
        }
        if (Q.log.length > 30) Q.log.splice(0, Q.log.length - 30);
        resetQualityWindow();
    }

    function runList(list, dt, skipUI) {
        for (var i = 0; i < list.length; i++) {
            var mod = list[i];
            if (skipUI && mod === 'UI') continue;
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
    }

    var noBudget = false;   // simulate(): 예산 끊기 없이(결정성 확인용)
    // 한 화면: 쌓인 시간만큼 1/60초 스텝을 돌리고 한 번 그린다. dtMs = 지난 그림 뒤 흐른 실제 시간
    function frame(ts) {
        var t0 = performance.now();
        var dtMs = lp.lastTs ? ts - lp.lastTs : 0;
        lp.lastTs = ts;
        if (dtMs > MAX_CATCHUP_MS) dtMs = MAX_CATCHUP_MS;
        if (dtMs < 0) dtMs = 0;
        var st0 = S.state;
        var want = isSim(st0) ? (S.speed || 1) : 1;
        DD.Main.turnScale = 1 / want;
        lp.acc += dtMs * 60 * want;
        var budget = DD.Main.speedBudget;
        if (isPowerSave()) budget = Math.min(budget, 4);
        var steps = 0, maxSteps = Math.ceil(MAX_CATCHUP_MS / (1000 / 60)) * want, cut = false;
        while (lp.acc >= STEP_U - SLACK_U && steps < maxSteps && !(lp.stepLimit && lp.simSteps >= lp.stepLimit)) {
            runList(UPD[S.state] || UPD.menu, STEP, true);
            lp.acc -= STEP_U;
            steps++;
            lp.simSteps++;
            if (S.state !== st0) { lp.acc = 0; break; }        // 밤 끝·게임 오버·상점 등: 그 화면은 여기까지
            if (want > 1 && !noBudget && performance.now() - t0 > budget) { lp.acc = 0; cut = true; break; }
        }
        if (steps >= maxSteps) lp.acc = 0;                   // 너무 밀렸으면 버린다(따라잡느라 더 느려지는 악순환 방지)
        // UI 는 그리는 화면마다 한 번(실제 시간)
        runList(['UI'], Math.min(0.1, dtMs / 1000), false);
        // 실제로 돈 배속(지수 평균) — HUD 표시용
        if (want > 1 && dtMs > 0) {
            var eff = steps * (1000 / 60) / dtMs;
            if (!cut && eff > want) eff = want;
            DD.Main.effSpeed += (Math.min(want, eff) - DD.Main.effSpeed) * 0.1;
        } else if (want <= 1) DD.Main.effSpeed = 1;
        updateSpeedHud(want);
        lp.fpsN++; lp.fpsT += dtMs;
        if (lp.fpsT >= 1000) { S.fps = Math.round(lp.fpsN * 1000 / lp.fpsT); lp.fpsN = 0; lp.fpsT = 0; }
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
        lp.lastWork = performance.now() - t0;
        // 그리기 결과(putImageData)는 콜백이 끝난 뒤 페인트·커밋 단계에서 처리되므로, 메시지를 하나 보내
        // 그 단계가 끝난 시각까지를 '프레임 작업 시간'으로 잰다
        if (workPort) { lp.workStart = t0; workPort.port2.postMessage(0); }
        return dtMs / 1000;
    }

    var workPort = null;
    try {
        workPort = new MessageChannel();
        workPort.port1.onmessage = function () { lp.postWork = performance.now() - lp.workStart; };
    } catch (e) { workPort = null; }

    function onStateChange(prev, st) {
        lp.settleUntil = Math.max(lp.settleUntil, performance.now() + (st === 'gameover' || st === 'ending' ? 1500 : 1000));
        lp.nextDue = 0;
        resetQualityWindow();
        if (isSim(st)) { lp.audioOffAt = 0; if (!document.hidden) safeCall('Audio', 'resume'); }
        else if (st === 'paused') { lp.audioOffAt = 0; safeCall('Audio', 'suspend'); }
        else if (st === 'gameover' || st === 'ending') lp.audioOffAt = Date.now() + 3000;   // 끝 효과음은 들려준 뒤 끔
    }
    function checkState() {
        var st = S.state;
        if (st !== lp.lastState) { var prev = lp.lastState; lp.lastState = st; onStateChange(prev, st); }
    }
    function audioCheck() {
        if (lp.audioOffAt && Date.now() >= lp.audioOffAt) {
            lp.audioOffAt = 0;
            if (S.state === 'gameover' || S.state === 'ending') safeCall('Audio', 'suspend');
        }
    }

    // 한 번의 rAF 콜백. ts = 그 vsync 시각. 'idle' = 쉬는 화면이라 멈춤, 'early' = 목표보다 이른 vsync 라 건너뜀, 'drawn' = 그림
    function tick(ts) {
        checkState();
        var fps = targetFps(S.state);
        if (fps <= 0) return 'idle';
        var interval = 1000 / fps;
        if (!lp.lastTs) lp.nextDue = ts;
        // 목표 시각에 가장 가까운 vsync 면 그린다 (90/144Hz 처럼 목표가 격자에 딱 안 맞아도 평균은 목표 fps)
        var tol = Math.max(FRAME_TOL, lp.vsyncEst / 2 + 0.5);
        if (!lp.noSkip && ts < lp.nextDue - tol) return 'early';
        lp.nextDue += interval;
        if (lp.nextDue < ts - interval) lp.nextDue = ts + interval;   // 크게 밀렸으면 다시 맞춘다
        var dt = frame(ts);
        checkState();
        adaptQuality(dt, Math.max(lp.lastWork, lp.postWork), fps);
        if (ts - lp.lastAudioCheck > 500) { lp.lastAudioCheck = ts; audioCheck(); }
        return 'drawn';
    }

    // 다음 화면 요청. 기본은 rAF 를 바로 건다. 목표까지 2.5 vsync 이상 남았을 때만(메뉴 10~30fps, 절전 30fps 를
    // 고주사율 화면에서) 타이머로 기다렸다가 목표 1.5 vsync 전부터 rAF 를 건다 → 빈 콜백으로 깨어나는 횟수가 줄어든다.
    function requestFrame() {
        if (!lp.running || lp.rafId || lp.frameTimer) return;
        var untilDue = lp.nextDue - performance.now();
        if (lp.noSkip || lp.calib > 0 || !lp.lastTs || untilDue < lp.vsyncEst * 2.5) {
            if (lp.calib > 0) lp.calib--;
            lp.lastReqDirect = true;
            lp.rafId = requestAnimationFrame(loop);
        } else {
            lp.lastReqDirect = false;
            lp.lastWasSkip = true;
            lp.frameTimer = setTimeout(onFrameTimer, Math.max(0, Math.floor(untilDue - lp.vsyncEst * 1.5)));
        }
    }
    function onFrameTimer() {
        lp.frameTimer = 0;
        if (lp.running && !lp.rafId) lp.rafId = requestAnimationFrame(loop);
    }

    function loop(ts) {
        if (!lp.running) {
            // 시험 스크립트가 rAF 를 막고 DD.Main.loop(t) 를 직접 부르는 경우: 한 번 그대로 처리
            if (typeof ts === 'number') tick(ts);
            return;
        }
        lp.rafId = 0;
        var gap = ts - lp.lastCbTs;
        // 바로 이어 요청한 콜백 사이 간격 = 화면 갱신 간격. 가장 작은 값을 vsync 추정치로(조금씩 다시 늘려 고착 방지)
        if (lp.lastReqDirect && lp.lastCbTs && gap > 3 && gap < 40) {
            lp.vsyncEst = Math.min(lp.vsyncEst * 1.02, gap);
            if (lp.vsyncEst > 1000 / 30) lp.vsyncEst = 1000 / 30;
        }
        // 일부 브라우저 창(화면 녹화·자동화 창 등)은 아무것도 안 그린 vsync 뒤에 rAF 를 ~1초씩 멈춘다.
        // 건너뛴 직후 그런 멈춤이 두 번 보이면 이 세션에서는 건너뛰기를 끄고 매 콜백 그린다(시뮬레이션은 그대로 고정 스텝).
        if (lp.lastWasSkip && lp.lastCbTs && gap > 800 && gap < 1300 && !document.hidden && !lp.noSkip) {
            if (ts - lp.lastStallAt > 20000) lp.stallCount = 0;
            lp.lastStallAt = ts;
            lp.stallCount++;
            if (lp.stallCount >= 2) lp.noSkip = true;
        }
        lp.lastCbTs = ts;
        var r = tick(ts);
        if (r === 'idle') { goIdle(); return; }
        lp.lastWasSkip = r === 'early';
        requestFrame();
    }

    // 쉬는 상태: rAF 를 완전히 멈추고 0.5초마다 UI(토스트·상점 표시)만 돌린다. 숨긴 탭에서는 이것도 멈춘다.
    function goIdle() {
        lp.running = false;
        if (lp.rafId) { cancelAnimationFrame(lp.rafId); lp.rafId = 0; }
        if (lp.frameTimer) { clearTimeout(lp.frameTimer); lp.frameTimer = 0; }
        scheduleIdleTick();
    }
    function scheduleIdleTick() {
        if (lp.idleTimer) { clearTimeout(lp.idleTimer); lp.idleTimer = 0; }
        if (document.hidden || !DD.Main._running) return;
        lp.idleTimer = setTimeout(idleTick, 500);
    }
    function idleTick() {
        lp.idleTimer = 0;
        if (lp.running) return;
        runList(['UI'], 0.5, false);
        checkState();
        audioCheck();
        if (targetFps(S.state) > 0) wake(0);
        else scheduleIdleTick();
    }
    function wake(settleMs) {
        if (settleMs) lp.settleUntil = Math.max(lp.settleUntil, performance.now() + settleMs);
        if (document.hidden || !DD.Main._running) return;
        if (lp.idleTimer) { clearTimeout(lp.idleTimer); lp.idleTimer = 0; }
        if (lp.running) return;
        lp.running = true;
        lp.lastTs = 0;
        lp.acc = STEP_U;      // 깨어난 첫 프레임에 한 스텝은 돌려서, 멈춰 있던 동안 눌린 키(Esc·B 등)를 바로 처리한다
        lp.calib = 3;
        requestFrame();
    }
    function stopLoop() {
        lp.running = false;
        if (lp.rafId) { cancelAnimationFrame(lp.rafId); lp.rafId = 0; }
        if (lp.frameTimer) { clearTimeout(lp.frameTimer); lp.frameTimer = 0; }
        if (lp.idleTimer) { clearTimeout(lp.idleTimer); lp.idleTimer = 0; }
    }
    // 목표 fps 가 바뀌었을 때: 기다리던 타이머를 버리고 곧바로 다음 화면을 잡는다
    function kickFrame() {
        lp.nextDue = 0;
        if (lp.frameTimer) {
            clearTimeout(lp.frameTimer); lp.frameTimer = 0;
            if (lp.running && !lp.rafId) lp.rafId = requestAnimationFrame(loop);
        }
    }

    function onUserInput(e) {
        lp.lastInputAt = Date.now();
        if (!lp.running) wake(e && (e.type === 'click' || e.type === 'keyup' || e.type === 'pointerup') ? 600 : 400);
        // 일시정지를 푼 클릭 등: 사용자 동작 안에서 소리를 다시 켠다(iOS 는 동작 밖 resume 을 막을 수 있음)
        if (isSim(S.state) && lp.lastState !== S.state) { checkState(); }
    }

    function setPowerSave(on) {
        var was = isPowerSave();
        powerSaveUser = !!on;
        if (was && !isPowerSave() && Q.auto) { Q.level = 3; Q.raiseWait = 8; }   // 절전을 끄면 최고 품질부터 다시(느리면 곧 내려감)
        applyQualityCaps();
        kickFrame();
        if (DD.UI && DD.UI.refreshPowerNote) DD.UI.refreshPowerNote();
    }

    // 배터리가 20% 이하이고 충전 중이 아니면 자동으로 절전 (크롬 계열만 지원, 없으면 무시)
    function watchBattery() {
        try {
            if (!navigator.getBattery) return;
            navigator.getBattery().then(function (b) {
                var upd = function () {
                    var low = !b.charging && b.level <= 0.2;
                    if (low !== batteryLow) {
                        batteryLow = low;
                        if (!low && !powerSaveUser && Q.auto) { Q.level = 3; Q.raiseWait = 8; }
                        applyQualityCaps();
                        kickFrame();
                        if (DD.UI && DD.UI.refreshPowerNote) DD.UI.refreshPowerNote();
                    }
                };
                upd();
                b.addEventListener('levelchange', upd);
                b.addEventListener('chargingchange', upd);
            }).catch(function () { });
        } catch (e) { /* 지원 안 함 */ }
    }

    function perfInfo() {
        return {
            q: Q.level, qAuto: Q.auto, qMax: Q.max, raiseWait: Q.raiseWait, qLog: Q.log.slice(-8), qWin: Q.lastWin,
            powerSave: isPowerSave(), powerSaveUser: powerSaveUser, batteryLow: batteryLow,
            targetFps: targetFps(S.state), looping: lp.running, idleTimer: !!lp.idleTimer,
            lastWorkMs: +lp.lastWork.toFixed(2), postWorkMs: +lp.postWork.toFixed(2),
            vsyncEst: +lp.vsyncEst.toFixed(2), noSkip: lp.noSkip, stalls: lp.stallCount,
            speedBudget: DD.Main.speedBudget, res: DD.Render && DD.Render.size ? DD.Render.size() : null
        };
    }

    // 시험용: 가짜 시각으로 hz 화면을 흉내 내며 seconds 초(밤 싸움)를 돌린다. 난수 고정, 입력 고정(사격 유지·회전).
    // 60/90/120/144Hz·절전에서 좀비 위치·집 체력·코인이 같은지 확인하는 데 쓴다. 배속(opts.speed)도 같이 쓸 수 있음.
    function simulate(seconds, hz, opts) {
        opts = opts || {};
        stopLoop();
        var realRandom = Math.random, seed = 12345;
        Math.random = function () { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
        var In = DD.Input, real = {}, frameNo = 0, nFrames = 0, step0 = 0, nSteps = 1;
        // 입력은 '몇 번째 시뮬레이션 스텝인가'로만 정한다(화면 수와 무관)
        var stubs = {
            getMovement: function () { return { x: 0, y: 0 }; },
            getLook: function () { var f = (lp.simSteps - step0) / nSteps; return { dx: 0, dy: 0, turn: f > 0.3 && f < 0.45 ? 1 : (f > 0.6 && f < 0.7 ? -1 : 0) }; },
            isFiring: function () { return true; }
        };
        for (var k in stubs) if (stubs.hasOwnProperty(k) && In) { real[k] = In[k]; In[k] = stubs[k]; }
        var savedPS = powerSaveUser, savedVs = lp.vsyncEst, savedNS = lp.noSkip, savedQ = Q.level, savedSp = S.speed;
        powerSaveUser = !!opts.powerSave;
        applyQualityCaps();
        var out = null;
        try {
            if (DD.DayNight && DD.DayNight.newGame) DD.DayNight.newGame();
            var T = window.__zh && window.__zh.test;
            if (T) { T.giveCoins(5000); T.placeTurret('t_minigun', 0); T.placeTurret('t_shotgun', 1); }
            S.hp = S.maxHp; S.floor = 1; S.px = 15.5; S.py = 20.6; S.dir = Math.PI / 2; S.pitch = 0;
            if (T) T.skipPhase();
            for (var i = 0; i < 16; i++) safeCall('Zombies', 'spawnAt', ['z_slow', 'z_runner', 'z_tank', 'z_splatter'][i % 4], 4 + (i % 8) * 3, i < 8 ? 26.5 : 6.5, {});
            setSpeed(opts.speed || 1);
            noBudget = true;
            lp.lastTs = 0; lp.acc = 0; lp.nextDue = 0; lp.noSkip = false;
            lp.vsyncEst = 1000 / hz;
            lp.lastState = S.state;
            var ts = 1000, rendered = 0;
            nFrames = Math.round(seconds * hz);
            step0 = lp.simSteps; nSteps = Math.max(1, Math.round(seconds * 60 * (opts.speed || 1)));
            lp.stepLimit = step0 + nSteps;      // 화면 수와 관계없이 정확히 같은 스텝 수에서 비교
            for (frameNo = 0; frameNo <= nFrames + hz && lp.simSteps < lp.stepLimit; frameNo++) {
                if (tick(ts) === 'drawn') rendered++;
                ts += 1000 / hz;
            }
            var zs = S.zombies || [];
            out = {
                hz: hz, powerSave: !!opts.powerSave, speed: opts.speed || 1, rendered: rendered, steps: lp.simSteps - step0, state: S.state,
                timeLeft: +(+S.timeLeft).toFixed(4), hp: +(+S.hp).toFixed(3), houseHp: +(+S.houseHp).toFixed(3), heartHp: +(+S.heartHp).toFixed(3),
                coins: S.coins, kills: S.kills, zombies: zs.length,
                zsum: +zs.reduce(function (a, z) { return a + z.x * 3 + z.y * 7 + z.hp; }, 0).toFixed(4),
                dir: +(+S.dir).toFixed(5), ammo: S.ammo
            };
        } finally {
            noBudget = false;
            lp.stepLimit = 0;
            Math.random = realRandom;
            for (var k2 in real) if (real.hasOwnProperty(k2)) In[k2] = real[k2];
            powerSaveUser = savedPS; lp.vsyncEst = savedVs; lp.noSkip = savedNS;
            Q.level = savedQ; applyQualityCaps();
            setSpeed(savedSp || 1);
            lp.lastTs = 0; lp.acc = 0;
            wake(1000);
        }
        return out;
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

    // 탭이 정말로 숨겨졌을 때만 일시정지(클릭·창 전환 순간 잠깐 hidden 이 됐다가 바로 돌아오는 경우는 무시).
    // 숨긴 탭에서는 그리기·타이머·소리를 곧바로 모두 멈춘다.
    var visTimer = 0;
    function onVis() {
        if (visTimer) { clearTimeout(visTimer); visTimer = 0; }
        if (!document.hidden) {
            lp.lastInputAt = Date.now();
            if (isSim(S.state) && !lp.audioOffAt) safeCall('Audio', 'resume');
            wake(1000);
            return;
        }
        stopLoop();
        safeCall('Audio', 'suspend');
        visTimer = setTimeout(function () {
            visTimer = 0;
            if (document.hidden && (S.state === 'day' || S.state === 'night')) {
                safeCall('UI', 'togglePause');
            }
        }, 400);
    }

    DD.Main = {
        _acc: 0,
        _frames: 0,
        effSpeed: 1,
        speedBudget: SPEED_BUDGET,
        turnScale: 1,
        setSpeed: setSpeed,
        cycleSpeed: cycleSpeed,
        speeds: SPEEDS,
        init: function () {
            isTouchDev = ('ontouchstart' in window) || (navigator.maxTouchPoints > 0);
            // 폰: 배속 시뮬레이션 예산을 줄여 한 화면이 길어지지 않게(실제 배속은 HUD 에 '실제 xN' 으로 보임)
            if (isTouchDev) DD.Main.speedBudget = 6;
            initAll();
            bindSpeedButton();
            document.addEventListener('visibilitychange', onVis);
            var evs = ['pointerdown', 'pointerup', 'keydown', 'keyup', 'touchstart', 'click', 'wheel'];
            for (var i = 0; i < evs.length; i++) window.addEventListener(evs[i], onUserInput, { passive: true });
            window.addEventListener('resize', function () { wake(500); });
            window.addEventListener('pagehide', function () { safeCall('Audio', 'suspend'); });
            applyQualityCaps();
            watchBattery();
            preload();
        },
        start: function () {
            if (DD.Main._running) { return; }
            DD.Main._running = true;
            lp.lastState = S.state;
            wake(1000);
        },
        loop: loop,
        tick: tick,
        wake: wake,
        setPowerSave: setPowerSave,
        isPowerSave: isPowerSave,
        isBatteryLow: function () { return batteryLow; },
        setQualityLevel: function (lv, auto) { Q.auto = !!auto; Q.fixed = Q.level = Math.max(0, Math.min(3, lv | 0)); Q.raiseWait = 8; applyQualityCaps(); wake(300); },
        setQualityAuto: function (on) { Q.auto = !!on; },
        perfInfo: perfInfo,
        simulate: simulate
    };
    // 예전 시험 스크립트 호환: DD.Main._last = t 로 다음 화면의 기준 시각을 정함
    Object.defineProperty(DD.Main, '_last', { get: function () { return lp.lastTs; }, set: function (v) { lp.lastTs = +v || 0; }, enumerable: true });

    window.__zh = buildZh();
    if (/[?&]test=1/.test(location.search)) {
        window.__zh.test = buildTest();
    }

    document.addEventListener('DOMContentLoaded', function () {
        DD.Main.init();
    });
})();
