(function () {
    'use strict';

    var DD = window.DD = window.DD || {};

    var SENS_DEFAULT = 1.0;
    var SENS_MIN = 0.3;
    var SENS_MAX = 3.0;
    var SENS_STEP = 0.1;
    var LOOK_DRAG_MULTIPLIER = 1.5;
    var TURN_SPEED = 2.6;
    var JOY_RADIUS = 55;
    var JOY_DEADZONE_PX = 8;
    var DASH_COOLDOWN = 1.5;
    var DASH_SPEED = 10;
    var DASH_TIME = 0.18;
    var DASH_RANGE = 3.0;
    var DASH_RADIUS = 0.35;
    var INTERACT_RANGE = 1.2;
    var INTERACT_COOLDOWN = 0.25;
    var WHEEL_COOLDOWN = 0.15;
    var MOUSE_SENS_KEY = 'sens';
    var MOBILE_LOOK_SENS_MUL = 1.2;

    var keys = {};
    var mouse = {
        down: false,
        x: 0,
        y: 0,
        dragging: false,
        lastX: 0,
        lastY: 0
    };
    var look = { dx: 0, dy: 0 };
    var pointerLocked = false;
    var pointerLockSupported = false;
    var pointerLockFailed = false;
    var sensitivity = SENS_DEFAULT;

    var isTouchDevice = false;
    var joy = {
        active: false,
        id: null,
        baseX: 0,
        baseY: 0,
        x: 0,
        y: 0
    };
    var lookTouch = {
        active: false,
        id: null,
        lastX: 0,
        lastY: 0
    };
    var fireTouch = { active: false, id: null };
    var reloadTouch = false;
    var interactTouch = false;
    var nightTouch = false;

    var dashTimer = 0;
    var dashCooldown = 0;
    var dashQueued = false;
    var jumpQueued = false;
    var interactQueued = false;
    var interactPulse = false;
    var interactCooldown = 0;
    var wheelCooldown = 0;
    var weaponQueued = -1;
    var shopQueued = false;
    var escFloat = false;
    var houseQueued = false;
    var pauseQueued = false;
    var nightQueued = false;

    var el = {};
    var joyKnob = null;
    var joyBase = null;
    var joyDefaultLeft = '20px';
    var joyDefaultTop = '20px';

    function clamp(v, a, b) {
        if (v < a) return a;
        if (v > b) return b;
        return v;
    }

    function readSettings() {
        try {
            var raw = localStorage.getItem('zhbeta_settings_v1');
            if (!raw) return;
            var obj = JSON.parse(raw);
            if (obj && typeof obj[MOUSE_SENS_KEY] === 'number') {
                var val = obj[MOUSE_SENS_KEY];
                if (val < 0.1) {
                    sensitivity = SENS_DEFAULT;
                } else {
                    sensitivity = clamp(val, SENS_MIN, SENS_MAX);
                }
            }
        } catch (e) {
            sensitivity = SENS_DEFAULT;
        }
    }

    function writeSettings() {
        try {
            var raw = localStorage.getItem('zhbeta_settings_v1');
            var obj = {};
            if (raw) {
                obj = JSON.parse(raw) || {};
            }
            obj[MOUSE_SENS_KEY] = sensitivity;
            localStorage.setItem('zhbeta_settings_v1', JSON.stringify(obj));
        } catch (e) {
            // 사생활 모드 등 저장 실패 시 무시
        }
    }

    function getState() {
        return DD.State ? DD.State.state : 'menu';
    }

    function isOverlayOpen() {
        var s = getState();
        return s === 'shop' || s === 'house' || s === 'paused';
    }

    function isGameplay() {
        var s = getState();
        return s === 'day' || s === 'night';
    }

    function isDay() {
        return getState() === 'day';
    }

    function isNight() {
        return getState() === 'night';
    }

    function isMenu() {
        return getState() === 'menu';
    }

    function isGameOver() {
        return getState() === 'gameover';
    }

    function isEnding() {
        return getState() === 'ending';
    }

    function isPaused() {
        return getState() === 'paused';
    }

    function isShop() {
        return getState() === 'shop';
    }

    function isHouse() {
        return getState() === 'house';
    }

    function tryLockPointer() {
        if (!pointerLockSupported) return;
        var canvas = el.canvas;
        if (!canvas) return;
        try {
            var ret = canvas.requestPointerLock
                ? canvas.requestPointerLock()
                : null;
            if (ret && typeof ret.catch === 'function') {
                ret.catch(function () {
                    pointerLockFailed = true;
                    pointerLocked = false;
                });
            }
        } catch (e) {
            pointerLockFailed = true;
            pointerLocked = false;
        }
    }

    function exitPointerLock() {
        if (!pointerLockSupported) return;
        try {
            if (document.exitPointerLock) {
                document.exitPointerLock();
            }
        } catch (e) {
            // 무시
        }
    }

    function onPointerLockChange() {
        pointerLocked = document.pointerLockElement === el.canvas;
        if (pointerLocked) {
            pointerLockFailed = false;
        }
    }

    function onPointerLockError() {
        pointerLocked = false;
        pointerLockFailed = true;
    }

    function onKeyDown(e) {
        var code = e.code;
        if (code === 'Tab') {
            e.preventDefault();
        }
        if (keys[code]) {
            return;
        }
        keys[code] = true;

        if (code === 'KeyB') {
            shopQueued = true;
        }
        if (code === 'Tab') {
            houseQueued = true;
        }
        if (code === 'Escape') {
            // 떠 있는 창(미사일 기지·표적 지도·마을 지도)이 열려 있으면 그 창만 닫힘 — 일시정지로 안 넘김(창은 같은 keydown 에서 먼저 닫혀 큐 처리 땐 이미 없음)
            if (!escFloat) pauseQueued = true;
            escFloat = false;
        }
        if (code === 'KeyR') {
            reloadTouch = true;
        }
        if (code === 'KeyE') {
            interactQueued = true;
        }
        if (code === 'KeyN') {
            nightQueued = true;
        }
        if (code === 'KeyT') {
            if (DD.Main && DD.Main.cycleSpeed) DD.Main.cycleSpeed();
        }
        // 2026-11: Space = 점프, Q = 대시(예전 Space)
        if (code === 'Space') {
            e.preventDefault();
            jumpQueued = isGameplay();
        }
        if (code === 'KeyQ') {
            dashQueued = true;
        }
        if (code === 'Digit1') weaponQueued = 1;
        if (code === 'Digit2') weaponQueued = 2;
        if (code === 'Digit3') weaponQueued = 3;
        if (code === 'Digit4') weaponQueued = 4;
        if (code === 'Digit5') weaponQueued = 5;
        if (code === 'Digit6') weaponQueued = 6;
        // 전설 무기까지 총이 최대 11정: 7·8·9·0(10번)·-(11번)
        if (code === 'Digit7') weaponQueued = 7;
        if (code === 'Digit8') weaponQueued = 8;
        if (code === 'Digit9') weaponQueued = 9;
        if (code === 'Digit0') weaponQueued = 10;
        if (code === 'Minus') weaponQueued = 11;
    }

    function onKeyUp(e) {
        keys[e.code] = false;
    }

    var lastTouchAt = 0;
    function recentTouch() {
        return Date.now() - lastTouchAt < 1000;
    }

    // 저격 조준경: PC 오른쪽 버튼(누르는 동안)·Z 키(누르는 동안), 모바일 🔭 버튼(켜고 끄기)
    var zoomRmb = false, zoomToggle = false;
    function zoomWanted() { return isGameplay() && (zoomRmb || !!keys['KeyZ'] || zoomToggle); }
    function clearZoom() { zoomRmb = false; zoomToggle = false; keys['KeyZ'] = false; }

    function onMouseDown(e) {
        if (recentTouch()) return;
        if (e.button === 2) { if (isGameplay()) zoomRmb = true; return; }
        if (e.button !== 0) return;
        if (isOverUi(e.target) || isOverButton(e.target)) return;
        mouse.down = true;
        mouse.x = e.clientX;
        mouse.y = e.clientY;
        if (isGameplay() && !pointerLocked) {
            mouse.dragging = true;
            mouse.lastX = e.clientX;
            mouse.lastY = e.clientY;
        }
    }

    function onMouseUp(e) {
        if (recentTouch()) return;
        if (e.button === 2) { zoomRmb = false; return; }
        if (e.button !== 0) return;
        mouse.down = false;
        mouse.dragging = false;
    }

    function onMouseMove(e) {
        if (recentTouch()) return;
        mouse.x = e.clientX;
        mouse.y = e.clientY;
        if (pointerLocked && isGameplay()) {
            look.dx += e.movementX * sensitivity;
            look.dy += e.movementY * sensitivity;
        } else if (mouse.dragging && isGameplay()) {
            var dx = e.clientX - mouse.lastX;
            var dy = e.clientY - mouse.lastY;
            mouse.lastX = e.clientX;
            mouse.lastY = e.clientY;
            look.dx += dx * sensitivity * LOOK_DRAG_MULTIPLIER;
            look.dy += dy * sensitivity * LOOK_DRAG_MULTIPLIER;
        }
    }

    function onWheel(e) {
        if (!isGameplay()) return;
        if (wheelCooldown > 0) return;
        wheelCooldown = WHEEL_COOLDOWN;
        var dir = e.deltaY > 0 ? 1 : -1;
        if (DD.Weapons && typeof DD.Weapons.cycle === 'function') {
            DD.Weapons.cycle(dir);
        }
    }

    function onContextMenu(e) {
        e.preventDefault();
    }

    function isOverButton(target) {
        if (!target) return false;
        var node = target;
        while (node) {
            if (node.nodeType === 1 && node.tagName === 'BUTTON') {
                return true;
            }
            node = node.parentNode;
        }
        return false;
    }

    function onTouchStart(e) {
        lastTouchAt = Date.now();
        mouse.down = false;
        if (!isTouchDevice) {
            isTouchDevice = true;
        }
        if (DD.Audio && typeof DD.Audio.resume === 'function') {
            DD.Audio.resume();
        }
        var touches = e.changedTouches;
        for (var i = 0; i < touches.length; i++) {
            var t = touches[i];
            handleTouchStart(t);
        }
    }

    function handleTouchStart(t) {
        var id = t.identifier;
        var x = t.clientX;
        var y = t.clientY;
        var w = window.innerWidth || document.documentElement.clientWidth;
        var h = window.innerHeight || document.documentElement.clientHeight;

        if (!isGameplay()) return;
        if (isOverButton(t.target)) {
            return;
        }
        if (isOverUi(t.target)) {
            return;
        }

        if (x < w * 0.45) {
            if (joy.active) return;
            joy.active = true;
            joy.id = id;
            joy.baseX = x;
            joy.baseY = y;
            joy.x = 0;
            joy.y = 0;
            positionJoystick(x, y);
            return;
        }

        if (x >= w * 0.45) {
            if (lookTouch.active) return;
            lookTouch.active = true;
            lookTouch.id = id;
            lookTouch.lastX = x;
            lookTouch.lastY = y;
            return;
        }
    }

    function onTouchMove(e) {
        lastTouchAt = Date.now();
        var touches = e.changedTouches;
        for (var i = 0; i < touches.length; i++) {
            var t = touches[i];
            handleTouchMove(t);
        }
    }

    function handleTouchMove(t) {
        var id = t.identifier;
        var x = t.clientX;
        var y = t.clientY;

        if (joy.active && joy.id === id) {
            var dx = x - joy.baseX;
            var dy = y - joy.baseY;
            var len = Math.sqrt(dx * dx + dy * dy);
            if (len > JOY_RADIUS) {
                var scale = JOY_RADIUS / len;
                dx *= scale;
                dy *= scale;
                len = JOY_RADIUS;
            }
            joy.x = dx;
            joy.y = dy;
            updateJoystickKnob(dx, dy);
            return;
        }

        if (lookTouch.active && lookTouch.id === id) {
            var mdx = x - lookTouch.lastX;
            var mdy = y - lookTouch.lastY;
            lookTouch.lastX = x;
            lookTouch.lastY = y;
            look.dx += mdx * sensitivity * LOOK_DRAG_MULTIPLIER * MOBILE_LOOK_SENS_MUL;
            look.dy += mdy * sensitivity * LOOK_DRAG_MULTIPLIER;
            return;
        }

        if (fireTouch.active && fireTouch.id === id) {
            var fdx = x - fireTouch.lastX;
            var fdy = y - fireTouch.lastY;
            fireTouch.lastX = x;
            fireTouch.lastY = y;
            look.dx += fdx * sensitivity * LOOK_DRAG_MULTIPLIER * MOBILE_LOOK_SENS_MUL;
            look.dy += fdy * sensitivity * LOOK_DRAG_MULTIPLIER;
            return;
        }
    }

    function onTouchEnd(e) {
        lastTouchAt = Date.now();
        var touches = e.changedTouches;
        for (var i = 0; i < touches.length; i++) {
            var t = touches[i];
            handleTouchEnd(t);
        }
    }

    function handleTouchEnd(t) {
        var id = t.identifier;
        if (joy.active && joy.id === id) {
            joy.active = false;
            joy.id = null;
            joy.x = 0;
            joy.y = 0;
            hideJoystick();
            return;
        }
        if (lookTouch.active && lookTouch.id === id) {
            lookTouch.active = false;
            lookTouch.id = null;
            return;
        }
        if (fireTouch.active && fireTouch.id === id) {
            fireTouch.active = false;
            fireTouch.id = null;
            return;
        }
    }

    // 조이스틱은 항상 왼쪽 아래에 보이고, 누른 곳으로 따라왔다가 놓으면 제자리로 돌아간다
    function positionJoystick(x, y) {
        if (!el.joystick) return;
        var half = (el.joystick.offsetWidth || 124) / 2;
        el.joystick.style.left = (x - half) + 'px';
        el.joystick.style.top = (y - half) + 'px';
        el.joystick.style.bottom = 'auto';
        el.joystick.classList.add('active');
        updateJoystickKnob(0, 0);
    }

    function updateJoystickKnob(dx, dy) {
        if (!joyKnob) return;
        joyKnob.style.transform = 'translate(' + dx + 'px,' + dy + 'px)';
    }

    function hideJoystick() {
        if (!el.joystick) return;
        el.joystick.style.left = '';
        el.joystick.style.top = '';
        el.joystick.style.bottom = '';
        el.joystick.classList.remove('active');
        updateJoystickKnob(0, 0);
    }

    // 화면 위 창(3부 미사일 기지·표적 지도, 마을 지도, 2부 카드, 자리 고르기): 여기 닿은 손가락·클릭은 게임 조작(이동·시점·사격)으로 안 넘김
    var UI_IDS = { 'a3-panel': 1, 'a3-target': 1, 'a3-ending': 1, 'world-map': 1, 'a2-card': 1, 'dd-place': 1, 'a3-cam': 1, 'btn-act3': 1 };
    function isOverUi(target) {
        var node = target;
        while (node && node.nodeType === 1) {
            if (node.id === 'top-center' || node.id === 'm-topbar' || UI_IDS[node.id] || (node.classList && (node.classList.contains('overlay') || node.classList.contains('screen')))) {
                return true;
            }
            node = node.parentNode;
        }
        return false;
    }

    function bindButton(id, onDown, onUp) {
        var btn = document.getElementById(id);
        if (!btn) return;
        btn.addEventListener('touchstart', function (e) {
            e.preventDefault();
            lastTouchAt = Date.now();
            btn.classList.add('pressed');
            if (DD.Audio && typeof DD.Audio.resume === 'function') {
                DD.Audio.resume();
            }
            if (onDown) onDown(e);
        }, { passive: false });
        btn.addEventListener('touchend', function (e) {
            e.preventDefault();
            btn.classList.remove('pressed');
            if (onUp) onUp(e);
        }, { passive: false });
        btn.addEventListener('touchcancel', function (e) {
            e.preventDefault();
            btn.classList.remove('pressed');
            if (onUp) onUp(e);
        }, { passive: false });
        btn.addEventListener('mousedown', function (e) {
            e.preventDefault();
            e.stopPropagation();
            if (recentTouch()) return;
            if (onDown) onDown(e);
        });
        btn.addEventListener('mouseup', function (e) {
            e.preventDefault();
            if (onUp) onUp();
        });
        btn.addEventListener('mouseleave', function (e) {
            if (onUp) onUp();
        });
    }

    function bindMobileButtons() {
        bindButton('btn-fire', function (e) {
            fireTouch.active = true;
            fireTouch.id = null;
            var t = e && e.changedTouches && e.changedTouches[0];
            if (t) {
                fireTouch.id = t.identifier;
                fireTouch.lastX = t.clientX;
                fireTouch.lastY = t.clientY;
            }
        }, function () {
            fireTouch.active = false;
            fireTouch.id = null;
        });
        bindButton('btn-reload', function () {
            reloadTouch = true;
        }, null);
        bindButton('btn-weapon', function () {
            if (DD.Weapons && typeof DD.Weapons.cycle === 'function') {
                DD.Weapons.cycle(1);
            }
        }, null);
        bindButton('btn-use', function () {
            interactQueued = true;
        }, null);
        bindButton('btn-zoom', function () {
            if (isGameplay()) zoomToggle = !zoomToggle;
        }, null);
        bindButton('btn-jump', function () {
            if (isGameplay()) jumpQueued = true;
        }, null);
        bindButton('btn-stairs', function () {
            if (isGameplay() && DD.Player && DD.Player.useStair) DD.Player.useStair();
        }, null);
    }

    function cacheDom() {
        el.canvas = document.getElementById('game-canvas');
        el.joystick = document.getElementById('joystick');
        if (el.joystick) {
            joyBase = el.joystick;
            joyKnob = el.joystick.querySelector('.joy-knob')
                || el.joystick.querySelector('div');

        }
    }

    function detectTouch() {
        try {
            isTouchDevice = ('ontouchstart' in window)
                || (navigator.maxTouchPoints > 0)
                || (window.matchMedia && window.matchMedia('(pointer: coarse)').matches);
        } catch (e) {
            isTouchDevice = false;
        }

    }

    function update(dt) {
        if (dashTimer > 0) dashTimer -= dt;
        if (dashCooldown > 0) dashCooldown -= dt;
        if (interactCooldown > 0) interactCooldown -= dt;
        if (wheelCooldown > 0) wheelCooldown -= dt;

        if (!isGameplay()) { zoomRmb = false; zoomToggle = false; }
        if (dashTimer <= 0) dashTimer = 0;
        if (dashCooldown <= 0) dashCooldown = 0;
        if (interactCooldown <= 0) interactCooldown = 0;
        if (wheelCooldown <= 0) wheelCooldown = 0;

        if (dashQueued) {
            dashQueued = false;
            if (isGameplay() && dashCooldown <= 0 && dashTimer <= 0) {
                dashTimer = DASH_TIME;
                dashCooldown = DASH_COOLDOWN;
            }
        }

        // E(상호작용) 는 player.js 한 곳에서 처리한다: 여기서는 한 프레임짜리 신호만 만든다.
        interactPulse = false;
        if (interactQueued) {
            interactQueued = false;
            if (isGameplay() && interactCooldown <= 0) {
                interactCooldown = INTERACT_COOLDOWN;
                interactPulse = true;
            }
        }

        if (shopQueued) {
            shopQueued = false;
            handleShopKey();
        }

        if (houseQueued) {
            houseQueued = false;
            handleHouseKey();
        }

        if (pauseQueued) {
            pauseQueued = false;
            handlePauseKey();
        }

        if (nightQueued) {
            nightQueued = false;
            handleNightKey();
        }

        if (weaponQueued !== -1) {
            var idx = weaponQueued;
            weaponQueued = -1;
            handleWeaponKey(idx);
        }

        if (reloadTouch) {
            reloadTouch = false;
            if (isGameplay() && DD.Weapons && typeof DD.Weapons.reload === 'function') {
                DD.Weapons.reload();
            }
        }
    }

    function handleShopKey() {
        if (isShop()) {
            if (DD.UI && typeof DD.UI.closeOverlay === 'function') {
                DD.UI.closeOverlay();
            }
            return;
        }
        if (isDay() || isHouse()) { // 집 관리에서 B → 바로 상점으로
            if (DD.UI && typeof DD.UI.openShop === 'function') {
                DD.UI.openShop();
            }
        }
    }

    function handleHouseKey() {
        if (isHouse()) {
            if (DD.UI && typeof DD.UI.closeOverlay === 'function') {
                DD.UI.closeOverlay();
            }
            return;
        }
        if (isDay() || isShop()) { // 상점에서 Tab → 바로 집 관리로
            if (DD.UI && typeof DD.UI.openHouse === 'function') {
                DD.UI.openHouse();
            }
        }
    }

    function handlePauseKey() {
        if (DD.UI && DD.UI.floatOpen && DD.UI.floatOpen()) return;   // Esc 는 떠 있는 창만 닫음(act3_ui·world 가 처리) — 일시정지 아님
        if (isPaused()) {
            if (DD.UI && typeof DD.UI.togglePause === 'function') {
                DD.UI.togglePause();
            }
            return;
        }
        if (isShop() || isHouse()) {
            if (DD.UI && typeof DD.UI.closeOverlay === 'function') {
                DD.UI.closeOverlay();
            }
            return;
        }
        if (isGameplay()) {
            if (DD.UI && typeof DD.UI.togglePause === 'function') {
                DD.UI.togglePause();
            }
        }
    }

    function handleNightKey() {
        if (isDay() && DD.DayNight && typeof DD.DayNight.startNight === 'function') {
            DD.DayNight.startNight(true);
        }
    }

    function handleWeaponKey(idx) {
        if (!isGameplay()) return;
        if (DD.Weapons && typeof DD.Weapons.switchToIndex === 'function') {
            DD.Weapons.switchToIndex(idx);
        } else if (DD.Weapons && typeof DD.Weapons.switchTo === 'function') {
            var guns = DD.State.inv && DD.State.inv.guns;
            if (guns && guns[idx - 1]) {
                DD.Weapons.switchTo(guns[idx - 1]);
            }
        }
    }

    function getMovement() {
        var x = 0;
        var y = 0;
        if (keys['KeyW'] || keys['ArrowUp']) y -= 1;
        if (keys['KeyS'] || keys['ArrowDown']) y += 1;
        if (keys['KeyA']) x -= 1;
        if (keys['KeyD']) x += 1;

        if (joy.active) {
            var len = Math.sqrt(joy.x * joy.x + joy.y * joy.y);
            if (len > JOY_DEADZONE_PX) {
                var nx = joy.x / JOY_RADIUS;
                var ny = joy.y / JOY_RADIUS;
                x = nx;
                y = ny;
            }
        }

        var mlen = Math.sqrt(x * x + y * y);
        if (mlen > 1) {
            x /= mlen;
            y /= mlen;
        }
        return { x: x, y: y };
    }

    function getLook() {
        var turn = 0;
        if (keys['ArrowLeft']) turn -= 1;
        if (keys['ArrowRight']) turn += 1;

        var res = {
            dx: look.dx,
            dy: look.dy,
            turn: turn
        };
        look.dx = 0;
        look.dy = 0;
        return res;
    }

    function isFiring() {
        if (!isGameplay()) return false;
        return fireTouch.active || (mouse.down && !recentTouch());
    }

    function isReloading() {
        return reloadTouch;
    }

    function isInteracting() {
        return interactPulse || interactTouch;
    }

    function isShopOpen() {
        return isShop();
    }

    function isHouseOpen() {
        return isHouse();
    }

    function isPauseOpen() {
        return isPaused();
    }

    function switchWeapon(index) {
        if (!isGameplay()) return;
        handleWeaponKey(index);
    }

    function dash() {
        if (!isGameplay()) return false;
        if (dashCooldown > 0 || dashTimer > 0) return false;
        dashTimer = DASH_TIME;
        dashCooldown = DASH_COOLDOWN;
        return true;
    }

    function run() {
        return !!(keys['ShiftLeft'] || keys['ShiftRight']);
    }

    function consumeJump() {
        var j = jumpQueued;
        jumpQueued = false;
        return j && isGameplay();
    }

    function getDashState() {
        return {
            active: dashTimer > 0,
            cooldown: dashCooldown,
            speed: DASH_SPEED,
            range: DASH_RANGE,
            radius: DASH_RADIUS
        };
    }

    function getPointerLocked() {
        return pointerLocked;
    }

    function requestPointerLock() {
        tryLockPointer();
    }

    function releasePointerLock() {
        exitPointerLock();
    }

    function setSensitivity(v) {
        sensitivity = clamp(v, SENS_MIN, SENS_MAX);
        writeSettings();
    }

    function getSensitivity() {
        return sensitivity;
    }

    function adjustSensitivity(delta) {
        setSensitivity(sensitivity + delta);
    }

    function init() {
        readSettings();
        detectTouch();
        cacheDom();

        pointerLockSupported = !!(document.body && document.body.requestPointerLock);

        if (pointerLockSupported) {
            document.addEventListener('pointerlockchange', onPointerLockChange);
            document.addEventListener('pointerlockerror', onPointerLockError);
        }

        // 캡처 단계(어떤 창 닫기보다 먼저): Esc 를 눌렀을 때 떠 있는 창이 있었는지 기억
        window.addEventListener('keydown', function (e) { if (e.code === 'Escape') escFloat = !!(DD.UI && DD.UI.floatOpen && DD.UI.floatOpen()); }, true);
        window.addEventListener('keydown', onKeyDown);
        window.addEventListener('keyup', onKeyUp);

        // 마우스와 터치를 모두 받는다 (터치 노트북·태블릿 겸용). 터치 직후 1초간 흉내 마우스 이벤트는 무시.
        window.addEventListener('mousedown', onMouseDown);
        window.addEventListener('mouseup', onMouseUp);
        window.addEventListener('mousemove', onMouseMove);
        window.addEventListener('wheel', onWheel, { passive: true });
        window.addEventListener('contextmenu', onContextMenu);
        window.addEventListener('touchstart', onTouchStart, { passive: false });
        window.addEventListener('touchmove', onTouchMove, { passive: false });
        window.addEventListener('touchend', onTouchEnd, { passive: false });
        window.addEventListener('touchcancel', onTouchEnd, { passive: false });
        window.addEventListener('blur', function () {
            keys = {};
            mouse.down = false;
            fireTouch.active = false;
        });
        bindMobileButtons();

        if (el.canvas) {
            el.canvas.addEventListener('click', function () {
                if (isGameplay() && !pointerLocked && !recentTouch()) {
                    tryLockPointer();
                }
            });
        }
    }

    DD.Input = {
        init: init,
        update: update,
        getMovement: getMovement,
        getLook: getLook,
        zoomWanted: zoomWanted,
        clearZoom: clearZoom,
        isFiring: isFiring,
        isReloading: isReloading,
        isInteracting: isInteracting,
        isShopOpen: isShopOpen,
        isHouseOpen: isHouseOpen,
        isPaused: isPauseOpen,
        switchWeapon: switchWeapon,
        dash: dash,
        run: run,
        getDashState: getDashState,
        consumeJump: consumeJump,
        getPointerLocked: getPointerLocked,
        requestPointerLock: requestPointerLock,
        releasePointerLock: releasePointerLock,
        setSensitivity: setSensitivity,
        getSensitivity: getSensitivity,
        adjustSensitivity: adjustSensitivity,
        isTouch: function () { return isTouchDevice || recentTouch(); }
    };
})();
