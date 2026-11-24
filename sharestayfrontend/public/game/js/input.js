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
    var interactQueued = false;
    var interactCooldown = 0;
    var wheelCooldown = 0;
    var weaponQueued = -1;
    var shopQueued = false;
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
            var raw = localStorage.getItem('zh_settings_v1');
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
            var raw = localStorage.getItem('zh_settings_v1');
            var obj = {};
            if (raw) {
                obj = JSON.parse(raw) || {};
            }
            obj[MOUSE_SENS_KEY] = sensitivity;
            localStorage.setItem('zh_settings_v1', JSON.stringify(obj));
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
            pauseQueued = true;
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
        if (code === 'Space') {
            dashQueued = true;
        }
        if (code === 'Digit1') weaponQueued = 1;
        if (code === 'Digit2') weaponQueued = 2;
        if (code === 'Digit3') weaponQueued = 3;
        if (code === 'Digit4') weaponQueued = 4;
        if (code === 'Digit5') weaponQueued = 5;
        if (code === 'Digit6') weaponQueued = 6;
    }

    function onKeyUp(e) {
        keys[e.code] = false;
    }

    function onMouseDown(e) {
        if (isTouchDevice) return;
        if (e.button !== 0) return;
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
        if (isTouchDevice) return;
        if (e.button !== 0) return;
        mouse.down = false;
        mouse.dragging = false;
    }

    function onMouseMove(e) {
        if (isTouchDevice) return;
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
        if (isTouchDevice) return;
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
        if (!isTouchDevice) return;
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

        if (fireTouch.active) return;
        if (lookTouch.active) return;
        if (joy.active) return;

        if (isOverButton(t.target)) {
            return;
        }

        if (x < w * 0.45) {
            joy.active = true;
            joy.id = id;
            joy.baseX = x;
            joy.baseY = y;
            joy.x = 0;
            joy.y = 0;
            positionJoystick(x, y);
            return;
        }

        if (x >= w * 0.55) {
            lookTouch.active = true;
            lookTouch.id = id;
            lookTouch.lastX = x;
            lookTouch.lastY = y;
            return;
        }
    }

    function onTouchMove(e) {
        if (!isTouchDevice) return;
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
            var fdx = x - lookTouch.lastX;
            var fdy = y - lookTouch.lastY;
            lookTouch.lastX = x;
            lookTouch.lastY = y;
            look.dx += fdx * sensitivity * LOOK_DRAG_MULTIPLIER * MOBILE_LOOK_SENS_MUL;
            look.dy += fdy * sensitivity * LOOK_DRAG_MULTIPLIER;
            return;
        }
    }

    function onTouchEnd(e) {
        if (!isTouchDevice) return;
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

    function positionJoystick(x, y) {
        if (!el.joystick) return;
        el.joystick.style.display = 'block';
        el.joystick.style.left = (x - JOY_RADIUS) + 'px';
        el.joystick.style.top = (y - JOY_RADIUS) + 'px';
        updateJoystickKnob(0, 0);
    }

    function updateJoystickKnob(dx, dy) {
        if (!joyKnob) return;
        joyKnob.style.transform = 'translate(' + dx + 'px,' + dy + 'px)';
    }

    function hideJoystick() {
        if (!el.joystick) return;
        el.joystick.style.display = 'none';
        el.joystick.style.left = joyDefaultLeft;
        el.joystick.style.top = joyDefaultTop;
        updateJoystickKnob(0, 0);
    }

    function bindButton(id, onDown, onUp) {
        var btn = document.getElementById(id);
        if (!btn) return;
        btn.addEventListener('touchstart', function (e) {
            e.preventDefault();
            if (DD.Audio && typeof DD.Audio.resume === 'function') {
                DD.Audio.resume();
            }
            if (onDown) onDown();
        }, { passive: false });
        btn.addEventListener('touchend', function (e) {
            e.preventDefault();
            if (onUp) onUp();
        }, { passive: false });
        btn.addEventListener('touchcancel', function (e) {
            e.preventDefault();
            if (onUp) onUp();
        }, { passive: false });
        btn.addEventListener('mousedown', function (e) {
            e.preventDefault();
            if (onDown) onDown();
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
        bindButton('btn-fire', function () {
            fireTouch.active = true;
            fireTouch.id = null;
            lookTouch.lastX = 0;
            lookTouch.lastY = 0;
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
        bindButton('btn-shop', function () {
            shopQueued = true;
        }, null);
        bindButton('btn-house', function () {
            houseQueued = true;
        }, null);
        bindButton('btn-use', function () {
            interactQueued = true;
        }, null);
        bindButton('btn-night', function () {
            nightQueued = true;
        }, null);
    }

    function cacheDom() {
        el.canvas = document.getElementById('game-canvas');
        el.joystick = document.getElementById('joystick');
        if (el.joystick) {
            joyBase = el.joystick;
            joyKnob = el.joystick.querySelector('.joy-knob')
                || el.joystick.querySelector('div');
            joyDefaultLeft = el.joystick.style.left || '20px';
            joyDefaultTop = el.joystick.style.top || '20px';
            el.joystick.style.display = 'none';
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
        if (isTouchDevice) {
            var mc = document.getElementById('mobile-controls');
            if (mc) mc.style.display = 'block';
        }
    }

    function update(dt) {
        if (dashTimer > 0) dashTimer -= dt;
        if (dashCooldown > 0) dashCooldown -= dt;
        if (interactCooldown > 0) interactCooldown -= dt;
        if (wheelCooldown > 0) wheelCooldown -= dt;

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

        if (interactQueued) {
            interactQueued = false;
            if (isGameplay() && interactCooldown <= 0) {
                interactCooldown = INTERACT_COOLDOWN;
                tryInteract();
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
        if (isDay()) {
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
        if (isDay()) {
            if (DD.UI && typeof DD.UI.openHouse === 'function') {
                DD.UI.openHouse();
            }
        }
    }

    function handlePauseKey() {
        if (isPaused()) {
            if (DD.UI && typeof DD.UI.togglePause === 'function') {
                DD.UI.togglePause();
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

    function tryInteract() {
        if (!DD.State) return;
        var px = DD.State.px;
        var py = DD.State.py;
        var mounts = DD.Maps && DD.Maps.stages
            && DD.Maps.stages[DD.State.expansion]
            ? DD.Maps.stages[DD.State.expansion].mounts
            : [];
        for (var i = 0; i < mounts.length; i++) {
            var m = mounts[i];
            var mx = m.x + 0.5;
            var my = m.y + 0.5;
            var d = Math.sqrt((mx - px) * (mx - px) + (my - py) * (my - py));
            if (d <= INTERACT_RANGE) {
                if (DD.UI && typeof DD.UI.openMount === 'function') {
                    DD.UI.openMount(m.id);
                }
                return;
            }
        }
        if (DD.Map && typeof DD.Map.segmentAt === 'function') {
            var segId = DD.Map.segmentAt(Math.floor(px), Math.floor(py));
            if (segId && DD.House && typeof DD.House.repairSegment === 'function') {
                DD.House.repairSegment(segId);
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
        if (isTouchDevice) return fireTouch.active;
        return mouse.down;
    }

    function isReloading() {
        return reloadTouch;
    }

    function isInteracting() {
        return interactQueued || interactTouch;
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

        window.addEventListener('keydown', onKeyDown);
        window.addEventListener('keyup', onKeyUp);

        if (!isTouchDevice) {
            window.addEventListener('mousedown', onMouseDown);
            window.addEventListener('mouseup', onMouseUp);
            window.addEventListener('mousemove', onMouseMove);
            window.addEventListener('wheel', onWheel, { passive: true });
            window.addEventListener('contextmenu', onContextMenu);
        }

        if (isTouchDevice) {
            window.addEventListener('touchstart', onTouchStart, { passive: false });
            window.addEventListener('touchmove', onTouchMove, { passive: false });
            window.addEventListener('touchend', onTouchEnd, { passive: false });
            window.addEventListener('touchcancel', onTouchEnd, { passive: false });
            bindMobileButtons();
        }

        if (el.canvas && !isTouchDevice) {
            el.canvas.addEventListener('click', function () {
                if (isGameplay() && !pointerLocked) {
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
        getPointerLocked: getPointerLocked,
        requestPointerLock: requestPointerLock,
        releasePointerLock: releasePointerLock,
        setSensitivity: setSensitivity,
        getSensitivity: getSensitivity,
        adjustSensitivity: adjustSensitivity
    };
})();
