(function () {
    'use strict';

    var DD = window.DD = window.DD || {};
    var AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) {
        DD.Audio = {
            play: function () {},
            setVolume: function () {},
            resume: function () {},
            setMusicVolume: function () {},
            setSfxVolume: function () {},
            setMasterVolume: function () {},
            setMuted: function () {},
            isMuted: function () { return true; }
        };
        return;
    }

    var ctx = null;
    var masterGain = null;
    var musicGain = null;
    var sfxGain = null;
    var noiseBuffer = null;
    var musicTimer = null;
    var musicStep = 0;
    var musicMode = 'day';
    var muted = false;
    var masterVol = 0.8;
    var musicVol = 0.35;
    var sfxVol = 0.9;
    var lastPlay = {};
    var lastGroan = 0;
    var groanTimer = 0;

    function clamp(v, a, b) {
        if (v < a) return a;
        if (v > b) return b;
        return v;
    }

    function rand(a, b) {
        return a + Math.random() * (b - a);
    }

    function applyVolumes() {
        if (!masterGain) return;
        var m = muted ? 0 : masterVol;
        masterGain.gain.value = m;
        if (musicGain) musicGain.gain.value = musicVol;
        if (sfxGain) sfxGain.gain.value = sfxVol;
    }

    function ensureCtx() {
        if (ctx) return ctx;
        ctx = new AudioCtx();
        masterGain = ctx.createGain();
        masterGain.connect(ctx.destination);
        musicGain = ctx.createGain();
        musicGain.connect(masterGain);
        sfxGain = ctx.createGain();
        sfxGain.connect(masterGain);
        applyVolumes();
        buildNoise();
        return ctx;
    }

    function buildNoise() {
        var len = Math.floor(ctx.sampleRate * 1.5);
        noiseBuffer = ctx.createBuffer(1, len, ctx.sampleRate);
        var data = noiseBuffer.getChannelData(0);
        for (var i = 0; i < len; i++) {
            data[i] = Math.random() * 2 - 1;
        }
    }

    function now() {
        return ctx ? ctx.currentTime : 0;
    }

    function makeNoise() {
        var src = ctx.createBufferSource();
        src.buffer = noiseBuffer;
        src.loop = true;
        return src;
    }

    function makeOsc(type, freq) {
        var o = ctx.createOscillator();
        o.type = type;
        o.frequency.value = freq;
        return o;
    }

    function makeGain(v) {
        var g = ctx.createGain();
        g.gain.value = v;
        return g;
    }

    function makeFilter(type, freq, q) {
        var f = ctx.createBiquadFilter();
        f.type = type;
        f.frequency.value = freq;
        f.Q.value = q || 1;
        return f;
    }

    function connectChain(nodes) {
        for (var i = 0; i < nodes.length - 1; i++) {
            nodes[i].connect(nodes[i + 1]);
        }
    }

    function env(g, t, peak, attack, decay) {
        g.gain.setValueAtTime(0.0001, t);
        g.gain.linearRampToValueAtTime(peak, t + attack);
        g.gain.exponentialRampToValueAtTime(0.0001, t + attack + decay);
    }

    function playTone(opts) {
        if (!ctx) return;
        var t = now();
        var osc = makeOsc(opts.type || 'sine', opts.freq || 440);
        var g = makeGain(0.0001);
        var peak = opts.peak || 0.3;
        var attack = opts.attack || 0.005;
        var decay = opts.decay || 0.2;
        var filter = null;
        if (opts.filterFreq) {
            filter = makeFilter(opts.filterType || 'lowpass', opts.filterFreq, opts.filterQ || 1);
        }
        if (opts.detune) {
            osc.detune.value = opts.detune;
        }
        if (opts.freqEnd) {
            osc.frequency.setValueAtTime(opts.freq, t);
            osc.frequency.exponentialRampToValueAtTime(Math.max(1, opts.freqEnd), t + attack + decay);
        }
        env(g, t, peak, attack, decay);
        if (filter) {
            osc.connect(filter);
            filter.connect(g);
        } else {
            osc.connect(g);
        }
        g.connect(sfxGain);
        osc.start(t);
        osc.stop(t + attack + decay + 0.05);
    }

    function playNoise(opts) {
        if (!ctx) return;
        var t = now();
        var src = makeNoise();
        var g = makeGain(0.0001);
        var peak = opts.peak || 0.3;
        var attack = opts.attack || 0.005;
        var decay = opts.decay || 0.2;
        var filter = null;
        if (opts.filterFreq) {
            filter = makeFilter(opts.filterType || 'lowpass', opts.filterFreq, opts.filterQ || 1);
        }
        env(g, t, peak, attack, decay);
        if (filter) {
            src.connect(filter);
            filter.connect(g);
        } else {
            src.connect(g);
        }
        g.connect(sfxGain);
        src.start(t);
        src.stop(t + attack + decay + 0.05);
    }

    function canPlay(name, minGap) {
        var t = now();
        var last = lastPlay[name];
        if (last && (t - last) < minGap) return false;
        lastPlay[name] = t;
        return true;
    }

    function playShoot(gid) {
        if (!canPlay('shoot_' + gid, 0.05)) return;
        if (gid === 'g_pistol') {
            playTone({ type: 'square', freq: 600, freqEnd: 200, peak: 0.25, attack: 0.003, decay: 0.12 });
            playNoise({ peak: 0.15, decay: 0.08, filterFreq: 3000, filterType: 'highpass' });
        } else if (gid === 'g_smg') {
            playTone({ type: 'sawtooth', freq: 500, freqEnd: 300, peak: 0.18, attack: 0.002, decay: 0.08 });
            playNoise({ peak: 0.12, decay: 0.06, filterFreq: 4000, filterType: 'highpass' });
        } else if (gid === 'g_shotgun') {
            playNoise({ peak: 0.4, decay: 0.2, filterFreq: 1500, filterType: 'lowpass' });
            playTone({ type: 'triangle', freq: 150, freqEnd: 80, peak: 0.3, attack: 0.005, decay: 0.15 });
        } else if (gid === 'g_assault') {
            playTone({ type: 'square', freq: 450, freqEnd: 250, peak: 0.2, attack: 0.003, decay: 0.1 });
            playNoise({ peak: 0.15, decay: 0.08, filterFreq: 3500, filterType: 'highpass' });
        } else if (gid === 'g_sniper') {
            playTone({ type: 'sawtooth', freq: 800, freqEnd: 100, peak: 0.35, attack: 0.005, decay: 0.3 });
            playNoise({ peak: 0.25, decay: 0.25, filterFreq: 2000, filterType: 'bandpass' });
        } else if (gid === 'g_rocket') {
            playNoise({ peak: 0.3, decay: 0.3, filterFreq: 800, filterType: 'lowpass' });
            playTone({ type: 'sine', freq: 100, freqEnd: 40, peak: 0.4, attack: 0.01, decay: 0.3 });
        }
    }

    function playTurretShoot(tid) {
        if (!canPlay('turret_' + tid, 0.05)) return;
        if (tid === 't_minigun') {
            playTone({ type: 'square', freq: 700, freqEnd: 400, peak: 0.12, attack: 0.002, decay: 0.05 });
        } else if (tid === 't_shotgun') {
            playNoise({ peak: 0.25, decay: 0.15, filterFreq: 1200, filterType: 'lowpass' });
        } else if (tid === 't_freeze') {
            playTone({ type: 'sine', freq: 1200, freqEnd: 2000, peak: 0.15, attack: 0.01, decay: 0.2 });
        } else if (tid === 't_rocket') {
            playNoise({ peak: 0.2, decay: 0.25, filterFreq: 600, filterType: 'lowpass' });
        } else if (tid === 't_tesla') {
            playTone({ type: 'sawtooth', freq: 2000, freqEnd: 500, peak: 0.15, attack: 0.005, decay: 0.1 });
            playNoise({ peak: 0.1, decay: 0.08, filterFreq: 5000, filterType: 'highpass' });
        } else if (tid === 't_sniper') {
            playTone({ type: 'sawtooth', freq: 900, freqEnd: 150, peak: 0.2, attack: 0.005, decay: 0.2 });
        } else if (tid === 't_sticky') {
            playTone({ type: 'sine', freq: 300, freqEnd: 150, peak: 0.15, attack: 0.01, decay: 0.15 });
        }
    }

    function playReload() {
        if (!canPlay('reload', 0.3)) return;
        playTone({ type: 'square', freq: 200, freqEnd: 400, peak: 0.15, attack: 0.01, decay: 0.1 });
        setTimeout(function () {
            playTone({ type: 'square', freq: 400, freqEnd: 600, peak: 0.15, attack: 0.01, decay: 0.1 });
        }, 200);
    }

    function playEmpty() {
        if (!canPlay('empty', 0.1)) return;
        playTone({ type: 'square', freq: 100, peak: 0.1, attack: 0.005, decay: 0.05 });
    }

    function playZombieGroan() {
        if (!canPlay('groan', 2.0)) return;
        var t = now();
        var osc = makeOsc('sawtooth', rand(80, 120));
        var g = makeGain(0.0001);
        var filter = makeFilter('lowpass', 300, 2);
        env(g, t, 0.15, 0.1, 0.5);
        osc.connect(filter);
        filter.connect(g);
        g.connect(sfxGain);
        osc.start(t);
        osc.stop(t + 0.6);
    }

    function playZombieHit() {
        if (!canPlay('zhit', 0.05)) return;
        playTone({ type: 'square', freq: 150, freqEnd: 80, peak: 0.2, attack: 0.005, decay: 0.1 });
        playNoise({ peak: 0.1, decay: 0.08, filterFreq: 800, filterType: 'lowpass' });
    }

    function playZombieDeath() {
        if (!canPlay('zdeath', 0.1)) return;
        playTone({ type: 'sine', freq: 200, freqEnd: 50, peak: 0.3, attack: 0.01, decay: 0.3 });
        playNoise({ peak: 0.2, decay: 0.2, filterFreq: 500, filterType: 'lowpass' });
    }

    function playPlayerHurt() {
        if (!canPlay('phurt', 0.2)) return;
        playTone({ type: 'sawtooth', freq: 300, freqEnd: 100, peak: 0.3, attack: 0.01, decay: 0.2 });
    }

    function playWallHit() {
        if (!canPlay('whit', 0.1)) return;
        playTone({ type: 'sine', freq: 100, freqEnd: 60, peak: 0.25, attack: 0.005, decay: 0.15 });
    }

    function playSegmentBroken() {
        if (!canPlay('broken', 0.3)) return;
        playNoise({ peak: 0.4, decay: 0.4, filterFreq: 1000, filterType: 'lowpass' });
        playTone({ type: 'square', freq: 200, freqEnd: 50, peak: 0.3, attack: 0.01, decay: 0.3 });
    }

    function playHeartHit() {
        if (!canPlay('heart', 0.2)) return;
        playTone({ type: 'sawtooth', freq: 400, freqEnd: 200, peak: 0.3, attack: 0.01, decay: 0.2 });
        playTone({ type: 'square', freq: 800, peak: 0.15, attack: 0.005, decay: 0.1 });
    }

    function playExplosion() {
        if (!canPlay('explosion', 0.2)) return;
        playNoise({ peak: 0.5, decay: 0.5, filterFreq: 800, filterType: 'lowpass' });
        playTone({ type: 'sine', freq: 80, freqEnd: 30, peak: 0.4, attack: 0.01, decay: 0.4 });
    }

    function playElectric() {
        if (!canPlay('electric', 0.1)) return;
        playTone({ type: 'sawtooth', freq: 3000, freqEnd: 1000, peak: 0.2, attack: 0.005, decay: 0.15 });
        playNoise({ peak: 0.15, decay: 0.1, filterFreq: 6000, filterType: 'highpass' });
    }

    function playFreeze() {
        if (!canPlay('freeze', 0.2)) return;
        playTone({ type: 'sine', freq: 1500, freqEnd: 3000, peak: 0.2, attack: 0.02, decay: 0.3 });
    }

    function playCoin() {
        if (!canPlay('coin', 0.1)) return;
        playTone({ type: 'sine', freq: 800, peak: 0.15, attack: 0.005, decay: 0.1 });
        setTimeout(function () {
            playTone({ type: 'sine', freq: 1200, peak: 0.15, attack: 0.005, decay: 0.15 });
        }, 80);
    }

    function playPurchase() {
        if (!canPlay('purchase', 0.3)) return;
        playTone({ type: 'sine', freq: 600, peak: 0.2, attack: 0.01, decay: 0.1 });
        setTimeout(function () {
            playTone({ type: 'sine', freq: 900, peak: 0.2, attack: 0.01, decay: 0.15 });
        }, 100);
    }

    function playExpansion() {
        if (!canPlay('expansion', 0.5)) return;
        playTone({ type: 'square', freq: 300, peak: 0.2, attack: 0.01, decay: 0.1 });
        setTimeout(function () {
            playTone({ type: 'square', freq: 400, peak: 0.2, attack: 0.01, decay: 0.1 });
        }, 150);
        setTimeout(function () {
            playTone({ type: 'square', freq: 500, peak: 0.2, attack: 0.01, decay: 0.15 });
        }, 300);
    }

    function playDayStart() {
        if (!canPlay('daystart', 1.0)) return;
        playTone({ type: 'sine', freq: 1000, peak: 0.1, attack: 0.01, decay: 0.1 });
        setTimeout(function () {
            playTone({ type: 'sine', freq: 1200, peak: 0.1, attack: 0.01, decay: 0.1 });
        }, 150);
        setTimeout(function () {
            playTone({ type: 'sine', freq: 1400, peak: 0.1, attack: 0.01, decay: 0.15 });
        }, 300);
    }

    function playNightStart() {
        if (!canPlay('nightstart', 1.0)) return;
        playTone({ type: 'sawtooth', freq: 200, freqEnd: 150, peak: 0.2, attack: 0.05, decay: 0.5 });
        setTimeout(function () {
            playTone({ type: 'sawtooth', freq: 180, freqEnd: 120, peak: 0.2, attack: 0.05, decay: 0.6 });
        }, 400);
    }

    function playBossAppear() {
        if (!canPlay('boss', 1.0)) return;
        playTone({ type: 'sawtooth', freq: 100, freqEnd: 50, peak: 0.4, attack: 0.1, decay: 0.8 });
        playNoise({ peak: 0.3, decay: 0.5, filterFreq: 400, filterType: 'lowpass' });
    }

    function playGameOver() {
        if (!canPlay('gameover', 1.0)) return;
        playTone({ type: 'sawtooth', freq: 300, freqEnd: 100, peak: 0.3, attack: 0.05, decay: 0.5 });
        setTimeout(function () {
            playTone({ type: 'sawtooth', freq: 200, freqEnd: 80, peak: 0.3, attack: 0.05, decay: 0.6 });
        }, 300);
        setTimeout(function () {
            playTone({ type: 'sawtooth', freq: 150, freqEnd: 50, peak: 0.3, attack: 0.05, decay: 0.8 });
        }, 600);
    }

    function playEnding() {
        if (!canPlay('ending', 1.0)) return;
        var notes = [523, 659, 784, 1047];
        for (var i = 0; i < notes.length; i++) {
            (function (f, delay) {
                setTimeout(function () {
                    playTone({ type: 'sine', freq: f, peak: 0.2, attack: 0.01, decay: 0.3 });
                }, delay);
            })(notes[i], i * 200);
        }
    }

    function playTrapTriggered(tid) {
        if (tid === 'tr_electric') {
            playElectric();
        } else if (tid === 'tr_popcorn') {
            playExplosion();
        } else {
            playFreeze();
        }
    }

    function playBarricadeBroken() {
        playSegmentBroken();
    }

    function playWeaponSwitch() {
        if (!canPlay('switch', 0.2)) return;
        playTone({ type: 'square', freq: 300, peak: 0.1, attack: 0.005, decay: 0.05 });
    }

    function playTurretPlaced() {
        if (!canPlay('tplaced', 0.3)) return;
        playTone({ type: 'square', freq: 400, peak: 0.15, attack: 0.01, decay: 0.1 });
        setTimeout(function () {
            playTone({ type: 'square', freq: 500, peak: 0.15, attack: 0.01, decay: 0.1 });
        }, 100);
    }

    function playTurretUpgraded() {
        if (!canPlay('tupgraded', 0.3)) return;
        playTone({ type: 'sine', freq: 600, peak: 0.15, attack: 0.01, decay: 0.1 });
        setTimeout(function () {
            playTone({ type: 'sine', freq: 800, peak: 0.15, attack: 0.01, decay: 0.1 });
        }, 100);
        setTimeout(function () {
            playTone({ type: 'sine', freq: 1000, peak: 0.15, attack: 0.01, decay: 0.15 });
        }, 200);
    }

    function playPlayerDown() {
        if (!canPlay('pdown', 1.0)) return;
        playTone({ type: 'sawtooth', freq: 200, freqEnd: 50, peak: 0.3, attack: 0.05, decay: 0.5 });
    }

    function playPlayerRevive() {
        if (!canPlay('previve', 1.0)) return;
        playTone({ type: 'sine', freq: 400, peak: 0.2, attack: 0.01, decay: 0.1 });
        setTimeout(function () {
            playTone({ type: 'sine', freq: 600, peak: 0.2, attack: 0.01, decay: 0.15 });
        }, 150);
    }

    function playSegmentRepaired() {
        if (!canPlay('repaired', 0.5)) return;
        playTone({ type: 'square', freq: 300, peak: 0.1, attack: 0.01, decay: 0.05 });
        setTimeout(function () {
            playTone({ type: 'square', freq: 400, peak: 0.1, attack: 0.01, decay: 0.05 });
        }, 100);
    }

    function playZombieSpawn() {
        if (!canPlay('spawn', 0.5)) return;
        playTone({ type: 'sine', freq: 100, freqEnd: 80, peak: 0.1, attack: 0.05, decay: 0.2 });
    }

    function startMusic(mode) {
        if (musicTimer) {
            clearInterval(musicTimer);
            musicTimer = null;
        }
        musicMode = mode;
        musicStep = 0;
        if (muted) return;
        var interval = mode === 'day' ? 250 : 300;
        musicTimer = setInterval(function () {
            playMusicStep();
        }, interval);
    }

    function playMusicStep() {
        if (!ctx || muted) return;
        var t = now();
        var scale;
        if (musicMode === 'day') {
            scale = [262, 330, 392, 523, 392, 330];
        } else {
            scale = [110, 131, 147, 165, 147, 131];
        }
        var freq = scale[musicStep % scale.length];
        var osc = makeOsc(musicMode === 'day' ? 'sine' : 'sawtooth', freq);
        var g = makeGain(0.0001);
        var filter = makeFilter('lowpass', musicMode === 'day' ? 2000 : 800, 1);
        var peak = musicMode === 'day' ? 0.08 : 0.1;
        var decay = musicMode === 'day' ? 0.2 : 0.3;
        env(g, t, peak, 0.05, decay);
        osc.connect(filter);
        filter.connect(g);
        g.connect(musicGain);
        osc.start(t);
        osc.stop(t + decay + 0.1);
        musicStep++;
    }

    function stopMusic() {
        if (musicTimer) {
            clearInterval(musicTimer);
            musicTimer = null;
        }
    }

    function onWeaponFired(payload) {
        playShoot(payload.gid);
    }

    function onWeaponReload() {
        playReload();
    }

    function onWeaponSwitch() {
        playWeaponSwitch();
    }

    function onZombieHit() {
        playZombieHit();
    }

    function onZombieKilled() {
        playZombieDeath();
    }

    function onZombieSpawn() {
        playZombieSpawn();
    }

    function onPlayerHurt() {
        playPlayerHurt();
    }

    function onPlayerDown() {
        playPlayerDown();
    }

    function onPlayerRevive() {
        playPlayerRevive();
    }

    function onSegmentHit() {
        playWallHit();
    }

    function onSegmentBroken() {
        playSegmentBroken();
    }

    function onHeartHit() {
        playHeartHit();
    }

    function onGameOver() {
        playGameOver();
    }

    function onGameEnding() {
        playEnding();
    }

    function onCoinsChanged() {
        playCoin();
    }

    function onPurchase() {
        playPurchase();
    }

    function onTurretPlaced() {
        playTurretPlaced();
    }

    function onTurretUpgraded() {
        playTurretUpgraded();
    }

    function onTurretFired(payload) {
        playTurretShoot(payload.tid);
    }

    function onExpansionDone() {
        playExpansion();
    }

    function onDayStart() {
        playDayStart();
        startMusic('day');
    }

    function onNightStart() {
        playNightStart();
        startMusic('night');
    }

    function onTrapTriggered(payload) {
        playTrapTriggered(payload.tid);
    }

    function onBarricadeBroken() {
        playBarricadeBroken();
    }

    function onSegmentRepaired() {
        playSegmentRepaired();
    }

    function onBossSpawn() {
        playBossAppear();
    }

    function onExplosion() {
        playExplosion();
    }

    function onElectric() {
        playElectric();
    }

    function onFreeze() {
        playFreeze();
    }

    function onEmpty() {
        playEmpty();
    }

    function updateGroan(dt) {
        if (!ctx) return;
        groanTimer += dt;
        if (groanTimer > 3) {
            groanTimer = 0;
            var zombies = DD.State.zombies;
            if (zombies && zombies.length > 0) {
                if (Math.random() < 0.3) {
                    playZombieGroan();
                }
            }
        }
    }

    function resume() {
        ensureCtx();
        if (ctx.state === 'suspended') {
            ctx.resume();
        }
    }

    function setVolume(v) {
        masterVol = clamp(v, 0, 1);
        applyVolumes();
    }

    function setMusicVolume(v) {
        musicVol = clamp(v, 0, 1);
        applyVolumes();
    }

    function setSfxVolume(v) {
        sfxVol = clamp(v, 0, 1);
        applyVolumes();
    }

    function setMasterVolume(v) {
        masterVol = clamp(v, 0, 1);
        applyVolumes();
    }

    function setMuted(m) {
        muted = !!m;
        applyVolumes();
        if (muted) {
            stopMusic();
        } else {
            startMusic(musicMode);
        }
    }

    function isMuted() {
        return muted;
    }

    function play(name) {
        if (!ctx) return;
        if (name === 'shoot') {
            playShoot(DD.State.weapon);
        } else if (name === 'reload') {
            playReload();
        } else if (name === 'empty') {
            playEmpty();
        } else if (name === 'groan') {
            playZombieGroan();
        } else if (name === 'hit') {
            playZombieHit();
        } else if (name === 'death') {
            playZombieDeath();
        } else if (name === 'phurt') {
            playPlayerHurt();
        } else if (name === 'whit') {
            playWallHit();
        } else if (name === 'broken') {
            playSegmentBroken();
        } else if (name === 'heart') {
            playHeartHit();
        } else if (name === 'explosion') {
            playExplosion();
        } else if (name === 'electric') {
            playElectric();
        } else if (name === 'freeze') {
            playFreeze();
        } else if (name === 'coin') {
            playCoin();
        } else if (name === 'purchase') {
            playPurchase();
        } else if (name === 'expansion') {
            playExpansion();
        } else if (name === 'daystart') {
            playDayStart();
        } else if (name === 'nightstart') {
            playNightStart();
        } else if (name === 'boss') {
            playBossAppear();
        } else if (name === 'gameover') {
            playGameOver();
        } else if (name === 'ending') {
            playEnding();
        } else if (name === 'switch') {
            playWeaponSwitch();
        } else if (name === 'tplaced') {
            playTurretPlaced();
        } else if (name === 'tupgraded') {
            playTurretUpgraded();
        } else if (name === 'pdown') {
            playPlayerDown();
        } else if (name === 'previve') {
            playPlayerRevive();
        } else if (name === 'repaired') {
            playSegmentRepaired();
        } else if (name === 'spawn') {
            playZombieSpawn();
        }
    }

    function init() {
        var bus = DD.Bus;
        if (!bus) return;
        bus.on('weapon:fired', onWeaponFired);
        bus.on('weapon:reload', onWeaponReload);
        bus.on('weapon:switch', onWeaponSwitch);
        bus.on('zombie:hit', onZombieHit);
        bus.on('zombie:killed', onZombieKilled);
        bus.on('zombie:spawn', onZombieSpawn);
        bus.on('player:hurt', onPlayerHurt);
        bus.on('player:down', onPlayerDown);
        bus.on('player:revive', onPlayerRevive);
        bus.on('segment:hit', onSegmentHit);
        bus.on('segment:broken', onSegmentBroken);
        bus.on('heart:hit', onHeartHit);
        bus.on('game:over', onGameOver);
        bus.on('game:ending', onGameEnding);
        bus.on('coins:changed', onCoinsChanged);
        bus.on('purchase', onPurchase);
        bus.on('turret:placed', onTurretPlaced);
        bus.on('turret:upgraded', onTurretUpgraded);
        bus.on('turret:fired', onTurretFired);
        bus.on('expansion:done', onExpansionDone);
        bus.on('day:start', onDayStart);
        bus.on('night:start', onNightStart);
        bus.on('trap:triggered', onTrapTriggered);
        bus.on('barricade:broken', onBarricadeBroken);
        bus.on('segment:repaired', onSegmentRepaired);
    }

    function update(dt) {
        updateGroan(dt);
    }

    DD.Audio = {
        init: init,
        play: play,
        setVolume: setVolume,
        resume: resume,
        setMusicVolume: setMusicVolume,
        setSfxVolume: setSfxVolume,
        setMasterVolume: setMasterVolume,
        setMuted: setMuted,
        isMuted: isMuted,
        update: update
    };

    document.addEventListener('click', function () {
        resume();
    }, { once: true });
    document.addEventListener('keydown', function () {
        resume();
    }, { once: true });

})();
