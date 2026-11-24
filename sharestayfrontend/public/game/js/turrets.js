(function () {
    'use strict';

    var TURRETS = {};

    var MOVE_COST = 100;
    var MAX_LEVEL = 3;
    var AIM_TOLERANCE = 10 * Math.PI / 180;
    var HYBRID_SLOW_MUL = 0.5;
    var HYBRID_SLOW_TIME = 3;
    var SHOTGUN_PELLETS = 5;
    var SHOTGUN_SPREAD = 20 * Math.PI / 180;
    var SNIPER_PIERCE = 3;
    var TESLA_CHAIN = 2;
    var ROCKET_SPEED = 10;
    var ROCKET_RADIUS = 1.5;
    var ROCKET_SPLASH_DMG = 30;
    var STICKY_SLOW_MUL = 0.5;
    var STICKY_SLOW_TIME = 2;
    var FREEZE_TIME = 1;
    var IDLE_SWEEP_SPEED = 1.0;
    var IDLE_SWEEP_RANGE = 0.6;

    function degToRad(deg) {
        return deg * Math.PI / 180;
    }

    function getTurretData(tid) {
        return DD.Data.turrets[tid] || null;
    }

    function getMountData(mountId) {
        return DD.Data.mounts[mountId] || null;
    }

    function getUpgradeCost(tid, level) {
        var up = DD.Data.turretUpgrades[tid];
        if (!up) return 0;
        if (level === 1) return up.lv2Price;
        if (level === 2) return up.lv3Price;
        return 0;
    }

    function getTurretStats(t) {
        var data = getTurretData(t.tid);
        if (!data) return null;

        var dmg = data.dmg;
        var range = data.range;
        var rof = data.rof;
        var rotSpeed = data.rotSpeed;

        var levelMul = 1.0;
        var lvDmg = data.lvDmgMul || 1.2;
        for (var i = 1; i < t.level; i++) {
            levelMul *= lvDmg;
        }
        dmg *= levelMul;
        if (DD.Cfg) dmg *= DD.Cfg.get('turretDamage'); // 관리자 난이도 설정
        range *= Math.pow(1.1, t.level - 1);
        rof *= Math.pow(1.1, t.level - 1);

        var mountData = getMountData(mountTypeOf(t.mountId));
        if (mountData && mountData.bonus) {
            range += (mountData.bonus.range || 0);
            dmg *= 1 + (mountData.bonus.dmgMul || 0);
            rof *= 1 + (mountData.bonus.rofMul || 0);
            rotSpeed *= 1 + (mountData.bonus.rotMul || 0);
        }
        // 하이브리드 보스의 방해 전파: 잠시 연사 속도 저하
        if (DD.Zombies && DD.Zombies.getTurretSlowMul) {
            rof *= DD.Zombies.getTurretSlowMul();
        }

        return {
            dmg: dmg,
            range: range,
            rof: rof,
            rotSpeed: degToRad(rotSpeed),
            pellets: data.pellets || 1,
            pierce: (data.pierce || 0) + (data.lvPierce || 0) * ((t.level || 1) - 1),
            chain: data.chain || 0,
            splash: data.splash || null,
            effect: data.effect || null
        };
    }

    function mountTypeOf(mountId) {
        var stage = DD.Maps.stages[DD.State.expansion];
        var mounts = stage ? stage.mounts : [];
        for (var i = 0; i < mounts.length; i++) {
            if (mounts[i].id === mountId) return mounts[i].type;
        }
        return null;
    }

    // hitScan 은 좀비 id 배열을 돌려준다
    function zById(id) {
        var zs = DD.State.zombies;
        for (var i = 0; i < zs.length; i++) {
            if (zs[i].id === id) return zs[i];
        }
        return null;
    }

    function findTurretByMount(mountId) {
        var arr = DD.State.turrets;
        for (var i = 0; i < arr.length; i++) {
            if (arr[i].mountId === mountId) {
                return arr[i];
            }
        }
        return null;
    }

    function isMountEmpty(mountId) {
        return !findTurretByMount(mountId);
    }

    function getMountPosition(mountId) {
        var stages = DD.Maps.stages;
        var stage = stages[DD.State.expansion];
        if (!stage) return null;

        var mounts = stage.mounts;
        for (var i = 0; i < mounts.length; i++) {
            if (mounts[i].id === mountId) {
                return { x: mounts[i].x + 0.5, y: mounts[i].y + 0.5, fl: mounts[i].fl || 0 };
            }
        }
        return null;
    }

    function isNight() {
        return DD.State.phase === 'night';
    }

    function isPlayerDown() {
        return DD.State.hp <= 0;
    }

    function canFire(t) {
        if (!isNight()) return false;
        if (t.cooldown > 0) return false;
        return true;
    }

    function rotateTowards(current, target, maxDelta) {
        var diff = target - current;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;

        if (Math.abs(diff) <= maxDelta) {
            return target;
        }
        return current + (diff > 0 ? maxDelta : -maxDelta);
    }

    function hasLineOfSight(x1, y1, x2, y2, fl) {
        var dist = DD.Utils.dist(x1, y1, x2, y2);
        if (dist < 0.01) return true;

        var angle = DD.Utils.angleTo(x1, y1, x2, y2);
        var ray = DD.Map.castRay(x1, y1, angle, dist, fl | 0);
        return ray.dist >= dist - 0.1;
    }

    function getTarget(t) {
        var stats = getTurretStats(t);
        if (!stats) return null;

        var zombies = DD.State.zombies;
        var best = null;
        var bestScore = -Infinity;
        var data = getTurretData(t.tid);
        var rule = data.targetRule;

        for (var i = 0; i < zombies.length; i++) {
            var z = zombies[i];
            if (z.state === 'dying' || z.state === 'spawn') continue;
            // 2층 발코니 터렛: 2층 좀비와 마당 좀비(발코니 밑 제외). 바깥 터렛: 1층 높이 좀비만
            if (DD.Map.zVisible && !DD.Map.zVisible(t.fl | 0, z)) continue;

            var dist = DD.Utils.dist(t.x, t.y, z.x, z.y);
            if (dist > stats.range) continue;

            if (!hasLineOfSight(t.x, t.y, z.x, z.y, t.fl)) continue;

            var score = 0;
            if (rule === 'nearest') {
                score = -dist;
            } else if (rule === 'strongest') {
                score = z.hp;
            } else if (rule === 'slowest') {
                score = -z.speed;
            } else if (rule === 'fastest') {
                score = z.speed;
            } else if (rule === 'sniper') {
                // 저격: 강한 적(체력) + 집(금고)에 가까울수록 먼저. 보스는 늘 우선.
                var hx = heartX(), hy = heartY();
                var dh = DD.Utils.dist(hx, hy, z.x, z.y);
                score = Math.min(z.hp, stats.dmg * 2) + Math.max(0, 14 - dh) * 18 + (z.boss ? 400 : 0);
            }

            if (score > bestScore) {
                bestScore = score;
                best = z;
            }
        }

        return best;
    }

    function heartX() {
        var st = DD.Maps.stages[DD.State.expansion || 0];
        return st && st.heart ? st.heart[0] + 0.5 : 15.5;
    }
    function heartY() {
        var st = DD.Maps.stages[DD.State.expansion || 0];
        return st && st.heart ? st.heart[1] + 0.5 : 15.5;
    }

    function applyEffectToZombie(z, effect, stats) {
        if (!effect) return;

        if (effect.freeze) {
            DD.Zombies.applyEffect(z.id, 'freeze', effect.freeze.t || FREEZE_TIME);
        } else if (effect.slow) {
            DD.Zombies.applyEffect(z.id, 'slow', effect.slow.t || STICKY_SLOW_TIME);
        }
    }

    function fire(t, target) {
        var stats = getTurretStats(t);
        if (!stats) return;

        var angle = DD.Utils.angleTo(t.x, t.y, target.x, target.y);
        var tid = t.tid;

        DD.Bus.emit('turret:fired', { tid: tid, targetId: target.id });

        if (tid === 't_minigun') {
            var hits = DD.Weapons.hitScan(t.x, t.y, angle, stats.range, 0, t.fl);
            if (hits.length > 0) {
                var firstHit = zById(hits[0]);
                if (firstHit) {
                    DD.Zombies.damage(firstHit.id, stats.dmg, 'turret');
                    if (firstHit.hp <= 0) {
                        t.kills++;
                    }
                }
            }
            t.cooldown = 1.0 / stats.rof;
        } else if (tid === 't_sniper') {
            var np = stats.pierce || SNIPER_PIERCE;
            var pierceHits = DD.Weapons.hitScan(t.x, t.y, angle, stats.range, np, t.fl);
            for (var i = 0; i < pierceHits.length && i < np; i++) {
                var z = zById(pierceHits[i]);
                if (z) {
                    DD.Zombies.damage(z.id, stats.dmg, 'turret');
                    if (z.hp <= 0) {
                        t.kills++;
                    }
                }
            }
            t.cooldown = 1.0 / stats.rof;
        } else if (tid === 't_shotgun') {
            for (var p = 0; p < SHOTGUN_PELLETS; p++) {
                var spreadAngle = angle + (DD.Utils.randFloat(-1, 1) * SHOTGUN_SPREAD);
                var pelletHits = DD.Weapons.hitScan(t.x, t.y, spreadAngle, stats.range, 0, t.fl);
                if (pelletHits.length > 0) {
                    var pz = zById(pelletHits[0]);
                    if (pz) {
                        DD.Zombies.damage(pz.id, stats.dmg, 'turret');
                        if (pz.hp <= 0) {
                            t.kills++;
                        }
                    }
                }
            }
            t.cooldown = 1.0 / stats.rof;
        } else if (tid === 't_freeze') {
            var freezeHits = DD.Weapons.hitScan(t.x, t.y, angle, stats.range, 0, t.fl);
            if (freezeHits.length > 0) {
                var fz = zById(freezeHits[0]);
                if (fz) {
                    DD.Zombies.damage(fz.id, stats.dmg, 'turret');
                    applyEffectToZombie(fz, stats.effect, stats);
                    if (fz.hp <= 0) {
                        t.kills++;
                    }
                }
            }
            t.cooldown = 1.0 / stats.rof;
        } else if (tid === 't_rocket') {
            var dx = Math.cos(angle);
            var dy = Math.sin(angle);
            DD.FX.projectile({
                id: Date.now() + Math.random(),
                owner: 'turret',
                kind: 'rocket',
                x: t.x + (t.fl ? dx * 0.3 : 0), // 발코니 설치대: 난간 위 총구에서 출발
                y: t.y + (t.fl ? dy * 0.3 : 0),
                fl: t.fl | 0,
                vx: dx * ROCKET_SPEED,
                vy: dy * ROCKET_SPEED,
                dmg: stats.dmg,
                radius: ROCKET_RADIUS,
                life: stats.range / ROCKET_SPEED,
                effect: 'none'
            });
            t.cooldown = 1.0 / stats.rof;
        } else if (tid === 't_tesla') {
            var teslaHits = DD.Weapons.hitScan(t.x, t.y, angle, stats.range, 0, t.fl);
            if (teslaHits.length > 0) {
                var mainZ = zById(teslaHits[0]);
                if (mainZ) {
                    DD.Zombies.damage(mainZ.id, stats.dmg, 'turret');
                    if (mainZ.hp <= 0) {
                        t.kills++;
                    }

                    var chainCount = 0;
                    var zombies = DD.State.zombies;
                    for (var c = 0; c < zombies.length && chainCount < TESLA_CHAIN; c++) {
                        var cz = zombies[c];
                        if (cz.id === mainZ.id || cz.state === 'dying') continue;
                        if (DD.Map.zVisible && !DD.Map.zVisible(t.fl | 0, cz)) continue;
                        var cDist = DD.Utils.dist(mainZ.x, mainZ.y, cz.x, cz.y);
                        if (cDist < 3.0) {
                            DD.Zombies.damage(cz.id, stats.dmg, 'turret');
                            if (cz.hp <= 0) {
                                t.kills++;
                            }
                            DD.FX.effect('lightning', mainZ.x, mainZ.y, {
                                x2: cz.x,
                                y2: cz.y,
                                life: 0.2
                            });
                            chainCount++;
                        }
                    }
                }
            }
            t.cooldown = 1.0 / stats.rof;
        } else if (tid === 't_sticky') {
            var stickyHits = DD.Weapons.hitScan(t.x, t.y, angle, stats.range, 0, t.fl);
            if (stickyHits.length > 0) {
                var sz = zById(stickyHits[0]);
                if (sz) {
                    DD.Zombies.damage(sz.id, stats.dmg, 'turret');
                    applyEffectToZombie(sz, stats.effect, stats);
                    if (sz.hp <= 0) {
                        t.kills++;
                    }
                }
            }
            t.cooldown = 1.0 / stats.rof;
        }
    }

    function updateTurret(t, dt) {
        if (t.cooldown > 0) {
            t.cooldown -= dt;
        }

        if (!isNight()) {
            t.angle += IDLE_SWEEP_SPEED * dt;
            if (t.angle > IDLE_SWEEP_RANGE) {
                t.angle = IDLE_SWEEP_RANGE;
            } else if (t.angle < -IDLE_SWEEP_RANGE) {
                t.angle = -IDLE_SWEEP_RANGE;
            }
            return;
        }

        var target = getTarget(t);
        if (!target) {
            t.targetId = -1;
            t.angle += IDLE_SWEEP_SPEED * dt;
            if (t.angle > IDLE_SWEEP_RANGE) {
                t.angle = IDLE_SWEEP_RANGE;
            } else if (t.angle < -IDLE_SWEEP_RANGE) {
                t.angle = -IDLE_SWEEP_RANGE;
            }
            return;
        }

        t.targetId = target.id;
        var targetAngle = DD.Utils.angleTo(t.x, t.y, target.x, target.y);
        var stats = getTurretStats(t);
        var rotDelta = stats.rotSpeed * dt;

        t.angle = rotateTowards(t.angle, targetAngle, rotDelta);

        var diff = targetAngle - t.angle;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;

        if (Math.abs(diff) <= AIM_TOLERANCE && canFire(t)) {
            fire(t, target);
        }
    }

    function init() {
        DD.Bus.on('night:start', function () {
            var arr = DD.State.turrets;
            for (var i = 0; i < arr.length; i++) {
                arr[i].cooldown = 0;
                arr[i].targetId = -1;
            }
        });

    }

    function update(dt) {
        var arr = DD.State.turrets;
        for (var i = 0; i < arr.length; i++) {
            updateTurret(arr[i], dt);
        }
    }

    function place(tid, mountId) {
        if (isMountEmpty(mountId) === false) {
            return false;
        }

        var pos = getMountPosition(mountId);
        if (!pos) {
            return false;
        }

        var data = getTurretData(tid);
        if (!data) {
            return false;
        }

        var turret = {
            mountId: mountId,
            tid: tid,
            level: 1,
            fl: pos.fl || 0,
            x: pos.x,
            y: pos.y,
            angle: 0,
            cooldown: 0,
            targetId: -1,
            kills: 0
        };

        DD.State.turrets.push(turret);
        DD.Bus.emit('turret:placed', { tid: tid, mountId: mountId, level: 1 });
        return true;
    }

    function upgrade(mountId) {
        var t = findTurretByMount(mountId);
        if (!t) {
            return false;
        }

        if (t.level >= MAX_LEVEL) {
            return false;
        }

        var cost = getUpgradeCost(t.tid, t.level);
        if (!DD.Economy.canAfford(cost)) {
            return false;
        }

        DD.Economy.spend(cost);
        t.level++;
        DD.Bus.emit('turret:upgraded', { tid: t.tid, mountId: mountId, level: t.level });
        return true;
    }

    function move(fromMount, toMount) {
        var fromT = findTurretByMount(fromMount);
        if (!fromT) {
            return false;
        }

        if (!isMountEmpty(toMount)) {
            return false;
        }

        if (!DD.Economy.canAfford(MOVE_COST)) {
            return false;
        }

        DD.Economy.spend(MOVE_COST);

        var pos = getMountPosition(toMount);
        if (!pos) {
            return false;
        }

        fromT.mountId = toMount;
        fromT.x = pos.x;
        fromT.y = pos.y;
        fromT.fl = pos.fl || 0;
        fromT.cooldown = 0;
        fromT.targetId = -1;

        return true;
    }

    // 설치대에서 터렛을 뗀다 (판매·교체용). 뗀 터렛 객체를 돌려준다.
    function remove(mountId) {
        var arr = DD.State.turrets;
        for (var i = 0; i < arr.length; i++) {
            if (arr[i].mountId === mountId) {
                var t = arr.splice(i, 1)[0];
                DD.Bus.emit('turret:removed', { tid: t.tid, mountId: mountId, level: t.level });
                return t;
            }
        }
        return null;
    }

    // 판매 시 돌려받는 코인: 산 값 + 업그레이드에 쓴 값의 50%
    function refundValue(t) {
        if (!t) return 0;
        var data = getTurretData(t.tid);
        var spent = data ? (data.price || 0) : 0;
        for (var l = 1; l < (t.level || 1); l++) spent += getUpgradeCost(t.tid, l) || 0;
        return Math.floor(spent * 0.5);
    }

    TURRETS.remove = remove;
    TURRETS.refundValue = refundValue;
    TURRETS.findByMount = findTurretByMount;
    TURRETS.init = init;
    TURRETS.update = update;
    TURRETS.place = place;
    TURRETS.upgrade = upgrade;
    TURRETS.move = move;
    TURRETS.getTarget = getTarget;
    TURRETS.fire = fire;

    window.DD = window.DD || {};
    window.DD.Turrets = TURRETS;
})();
