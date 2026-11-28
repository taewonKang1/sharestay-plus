(function () {
    'use strict';

    // 좀비 하우스 — 소리 (D 영역). 파일 없이 Web Audio 로 합성.
    // - 첫 사용자 입력(클릭/터치/키) 뒤에만 AudioContext 생성/재개. 막혀 있어도 오류 없이 무음.
    // - 총 6종 각각 다른 소리, 장전 단계음, 빈 탄창, 히트/처치 틱, 폭발
    // - 좀비 신음: 거리·방향(좌우 패닝, 뒤쪽은 먹먹하게), 집 피해 경보, 낮/밤 배경음악+환경음, UI 클릭
    // - 볼륨: setVolume(0..1) (설정 슬라이더), 저장된 설정(zh_settings_v1.volume) 자동 반영

    var DD = window.DD = window.DD || {};
    var AudioCtx = window.AudioContext || window.webkitAudioContext;

    function noop() {}
    if (!AudioCtx) {
        DD.Audio = {
            init: noop, play: noop, setVolume: noop, resume: noop, setMusicVolume: noop,
            setSfxVolume: noop, setMasterVolume: noop, setMuted: noop, update: noop,
            isMuted: function () { return true; }, isRunning: function () { return false; }
        };
        return;
    }

    var ctx = null;
    var failed = false;
    var masterGain = null, comp = null, musicGain = null, sfxGain = null, ambGain = null;
    var reverb = null, reverbSend = null;
    var noiseBuffer = null;
    var muted = false;
    var masterVol = 0.5;
    var musicVol = 0.55;
    var sfxVol = 1.0;
    var lastPlay = {};
    var voices = 0;
    var MAX_VOICES = 56;
    var tickTimer = null;
    var lastTickAt = 0;

    // 음악 스케줄러
    var music = { mode: null, nextT: 0, step: 0, drone: null, bpm: 90 };
    var groanNextAt = 0;
    var heartbeatNextAt = 0;
    var ambNextAt = 0;
    var alarmUntil = 0;

    // 소리 전용 난수(게임 난수 Math.random 을 쓰지 않음 → 소리가 몇 번 나든 게임 진행은 같음, 배속 결정성)
    var arndS = 0x2545F491;
    function arnd() { arndS ^= arndS << 13; arndS ^= arndS >>> 17; arndS ^= arndS << 5; return (arndS >>> 0) / 4294967296; }
    function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }
    function rand(a, b) { return a + arnd() * (b - a); }
    function S() { return DD.State || {}; }

    // ------------------------------------------------------------------
    // 컨텍스트
    // ------------------------------------------------------------------
    function readSavedVolume() {
        try {
            var raw = window.localStorage.getItem('zhbeta_settings_v1');
            if (!raw) return;
            var s = JSON.parse(raw);
            if (s && typeof s.volume === 'number' && isFinite(s.volume)) masterVol = clamp(s.volume, 0, 1);
            if (s && typeof s.muted === 'boolean') muted = s.muted;
        } catch (e) { /* 무시 */ }
    }

    function ensureCtx() {
        if (ctx || failed) return ctx;
        try {
            ctx = new AudioCtx();
        } catch (e) {
            failed = true;
            ctx = null;
            return null;
        }
        try {
            masterGain = ctx.createGain();
            comp = ctx.createDynamicsCompressor();
            comp.threshold.value = -14;
            comp.knee.value = 10;
            comp.ratio.value = 4;
            comp.attack.value = 0.003;
            comp.release.value = 0.2;
            masterGain.connect(comp);
            comp.connect(ctx.destination);
            musicGain = ctx.createGain();
            musicGain.connect(masterGain);
            ambGain = ctx.createGain();
            ambGain.connect(musicGain);
            sfxGain = ctx.createGain();
            sfxGain.connect(masterGain);
            buildNoise();
            buildReverb();
            applyVolumes();
        } catch (e2) {
            failed = true;
            ctx = null;
        }
        return ctx;
    }

    function running() {
        return !!(ctx && ctx.state === 'running');
    }

    function buildNoise() {
        var len = Math.floor(ctx.sampleRate * 2);
        noiseBuffer = ctx.createBuffer(1, len, ctx.sampleRate);
        var d = noiseBuffer.getChannelData(0);
        for (var i = 0; i < len; i++) d[i] = arnd() * 2 - 1;
    }

    function buildReverb() {
        try {
            reverb = ctx.createConvolver();
            var len = Math.floor(ctx.sampleRate * 1.6);
            var buf = ctx.createBuffer(2, len, ctx.sampleRate);
            for (var c = 0; c < 2; c++) {
                var d = buf.getChannelData(c);
                for (var i = 0; i < len; i++) {
                    d[i] = (arnd() * 2 - 1) * Math.pow(1 - i / len, 3);
                }
            }
            reverb.buffer = buf;
            reverbSend = ctx.createGain();
            reverbSend.gain.value = 0.35;
            reverbSend.connect(reverb);
            reverb.connect(sfxGain);
        } catch (e) {
            reverb = null;
            reverbSend = null;
        }
    }

    function applyVolumes() {
        if (!masterGain) return;
        var t = ctx.currentTime;
        var m = muted ? 0 : masterVol;
        try {
            masterGain.gain.cancelScheduledValues(t);
            masterGain.gain.setTargetAtTime(m, t, 0.03);
        } catch (e) { masterGain.gain.value = m; }
        if (musicGain) musicGain.gain.value = musicVol;
        if (sfxGain) sfxGain.gain.value = sfxVol;
        if (ambGain) ambGain.gain.value = 0.9;
    }

    function resume() {
        var c = ensureCtx();
        if (!c) return;
        if (c.state !== 'running') {
            try {
                var p = c.resume();
                if (p && typeof p.then === 'function') {
                    p.then(onRunning, function () { /* 브라우저가 막음: 다음 입력에 다시 시도 */ });
                } else {
                    onRunning();
                }
            } catch (e) { /* 무시 */ }
        } else {
            onRunning();
        }
    }

    function onRunning() {
        if (!running()) return;
        startTicker();
        syncMusicMode(true);
    }

    // 쉬는 화면(일시정지·게임 오버·숨긴 탭): 오디오 장치를 멈추고 100ms 타이머도 끈다 (Howler.js autoSuspend 개념, MIT)
    function suspend() {
        if (tickTimer) { clearInterval(tickTimer); tickTimer = null; }
        if (!ctx || ctx.state !== 'running') return;
        try { var p = ctx.suspend(); if (p && p.catch) p.catch(noop); } catch (e) { /* 무시 */ }
    }

    function gestureHandler() {
        resume();
        if (running()) {
            var evs = ['pointerdown', 'touchstart', 'keydown', 'mousedown', 'click'];
            for (var i = 0; i < evs.length; i++) {
                document.removeEventListener(evs[i], gestureHandler, true);
            }
            document.addEventListener('visibilitychange', onVisibility);
        }
    }

    function onVisibility() {
        if (!ctx) return;
        try {
            // 다시 보일 때 소리를 켤지는 main.js 가 정한다(일시정지·게임 오버 화면이면 끈 채로 둠)
            if (document.hidden) { suspend(); }
        } catch (e) { /* 무시 */ }
    }

    // ------------------------------------------------------------------
    // 기본 소리 만들기
    // ------------------------------------------------------------------
    function canPlay(name, minGap) {
        if (!running()) return false;
        if (voices > MAX_VOICES) return false;
        // 배속이면 같은 소리 간격을 늘리고 동시 소리 수를 줄임(10배속에 소리가 쌓이지 않게)
        var sp = S().speed || 1;
        if (sp > 1) { if (voices > MAX_VOICES / 2) return false; minGap = Math.max(minGap || 0, 0.035) * Math.min(3, 0.5 + sp * 0.25); }
        var t = ctx.currentTime;
        var last = lastPlay[name];
        if (last !== undefined && (t - last) < minGap) return false;
        lastPlay[name] = t;
        return true;
    }

    function track(node, stopAt) {
        voices++;
        node.onended = function () { voices = Math.max(0, voices - 1); };
        node.stop(stopAt);
    }

    // 출력 체인: [필터] → gain → [panner] → dest (+ reverb send)
    function outChain(opts, g) {
        var dest = opts.dest || sfxGain;
        var node = g;
        if (typeof opts.pan === 'number' && opts.pan !== 0 && ctx.createStereoPanner) {
            var p = ctx.createStereoPanner();
            p.pan.value = clamp(opts.pan, -1, 1);
            g.connect(p);
            node = p;
        }
        node.connect(dest);
        if (opts.verb && reverbSend) {
            var sg = ctx.createGain();
            sg.gain.value = opts.verb;
            node.connect(sg);
            sg.connect(reverbSend);
        }
    }

    function envelope(g, t, peak, attack, dur) {
        g.gain.setValueAtTime(0.0001, t);
        g.gain.linearRampToValueAtTime(Math.max(0.0002, peak), t + attack);
        g.gain.exponentialRampToValueAtTime(0.0001, t + attack + dur);
    }

    // opts: t, type, freq, freqEnd, dur, peak, attack, filter{type,freq,freqEnd,q}, pan, verb, dest, vib{rate,depth}
    function tone(o) {
        if (!ctx) return;
        var t = o.t || ctx.currentTime;
        var dur = o.dur || 0.15;
        var att = o.attack || 0.004;
        var osc = ctx.createOscillator();
        osc.type = o.type || 'sine';
        osc.frequency.setValueAtTime(o.freq || 440, t);
        if (o.freqEnd) osc.frequency.exponentialRampToValueAtTime(Math.max(1, o.freqEnd), t + att + dur);
        if (o.detune) osc.detune.value = o.detune;
        var g = ctx.createGain();
        envelope(g, t, o.peak || 0.2, att, dur);
        var src = osc;
        if (o.vib) {
            var lfo = ctx.createOscillator();
            var lg = ctx.createGain();
            lfo.frequency.value = o.vib.rate || 6;
            lg.gain.value = o.vib.depth || 5;
            lfo.connect(lg);
            lg.connect(osc.frequency);
            lfo.start(t);
            lfo.stop(t + att + dur + 0.05);
        }
        if (o.filter) {
            var f = ctx.createBiquadFilter();
            f.type = o.filter.type || 'lowpass';
            f.frequency.setValueAtTime(o.filter.freq || 1000, t);
            if (o.filter.freqEnd) f.frequency.exponentialRampToValueAtTime(Math.max(20, o.filter.freqEnd), t + att + dur);
            f.Q.value = o.filter.q || 0.8;
            src.connect(f);
            f.connect(g);
        } else {
            src.connect(g);
        }
        outChain(o, g);
        osc.start(t);
        track(osc, t + att + dur + 0.05);
    }

    // opts: t, dur, peak, attack, type('lowpass'...), freq, freqEnd, q, pan, verb, dest
    function noise(o) {
        if (!ctx || !noiseBuffer) return;
        var t = o.t || ctx.currentTime;
        var dur = o.dur || 0.1;
        var att = o.attack || 0.002;
        var src = ctx.createBufferSource();
        src.buffer = noiseBuffer;
        src.loop = true;
        var off = arnd() * 1.5;
        var g = ctx.createGain();
        envelope(g, t, o.peak || 0.2, att, dur);
        var f = ctx.createBiquadFilter();
        f.type = o.type || 'lowpass';
        f.frequency.setValueAtTime(o.freq || 2000, t);
        if (o.freqEnd) f.frequency.exponentialRampToValueAtTime(Math.max(20, o.freqEnd), t + att + dur);
        f.Q.value = o.q || 0.7;
        src.connect(f);
        f.connect(g);
        outChain(o, g);
        src.start(t, off);
        track(src, t + att + dur + 0.05);
    }

    // 플레이어 기준 위치 → {gain, pan, lp}
    function spatial(x, y, maxD) {
        var st = S();
        if (typeof x !== 'number' || typeof st.px !== 'number') return { gain: 1, pan: 0, lp: 20000, d: 0 };
        var dx = x - st.px;
        var dy = y - st.py;
        var d = Math.sqrt(dx * dx + dy * dy);
        var ang = Math.atan2(dy, dx) - (st.dir || 0);
        var side = Math.sin(ang);   // +: 오른쪽
        var front = Math.cos(ang);  // -: 뒤쪽
        var gain = 1 / (1 + d * 0.28);
        if (maxD && d > maxD) gain = 0;
        var lp = 9000 / (1 + d * 0.35);
        if (front < 0) lp *= 0.55 + 0.45 * (1 + front);
        return { gain: gain, pan: clamp(side * 0.85, -0.9, 0.9), lp: Math.max(250, lp), d: d };
    }

    // ------------------------------------------------------------------
    // 총소리 (총마다 다름)
    // ------------------------------------------------------------------
    // ⭐ 전설 무기 총소리(전부 합성 — 파일 없음)
    // 이 총에 산 전설 파츠 id 가 있나(소리를 더 크고 무겁게)
    function ownsOp(id) { var l = S().inv && S().inv.opOwned; return !!(l && l.indexOf(id) !== -1); }
    function playPop(a) {   // 고폭탄 작은 폭발(전설 파츠)
        if (!canPlay('pop', 0.06)) return;
        var sp = a && typeof a.x === 'number' ? spatial(a.x, a.y) : { gain: 1, pan: 0, lp: 6000 };
        var g = clamp(sp.gain * 1.4, 0.2, 0.9), big = a && a.r >= 1.5, t = ctx.currentTime;
        noise({ t: t, dur: big ? 0.6 : 0.22, peak: (big ? 0.7 : 0.45) * g, type: 'lowpass', freq: Math.min(big ? 1800 : 2600, sp.lp), freqEnd: 200, pan: sp.pan, verb: 0.3 });
        tone({ t: t, type: 'sine', freq: big ? 70 : 110, freqEnd: 30, dur: big ? 0.4 : 0.15, peak: (big ? 0.7 : 0.4) * g, pan: sp.pan * 0.5 });
    }
    function playLegendShoot(gid) {
        var t;
        t = ctx.currentTime;
        // 전설 파츠 소리 층: 과충전 테슬라 = 낮은 굉음, 열화우라늄 바렛 = 더 깊은 쿵, 미니건 6,000RPM = 높은 모터 울음
        if (gid === 'g_tesla' && ownsOp('o_tes_cap') && canPlay('legop', 0.2)) { tone({ t: t, type: 'sawtooth', freq: 45, freqEnd: 25, dur: 0.5, peak: 0.35, filter: { type: 'lowpass', freq: 300 } }); noise({ t: t, dur: 0.4, peak: 0.25, type: 'bandpass', freq: 6000, freqEnd: 1500, q: 0.6 }); }
        if (gid === 'g_barrett' && ownsOp('o_bar_du') && canPlay('legop', 0.2)) tone({ t: t, type: 'sine', freq: 48, freqEnd: 18, dur: 0.9, peak: 0.6 });
        if (gid === 'g_minigun' && ownsOp('o_mini_ins') && canPlay('legop', 0.25)) tone({ t: t, type: 'sawtooth', freq: 620, freqEnd: 580, dur: 0.25, peak: 0.05, filter: { type: 'bandpass', freq: 900 } });
        switch (gid) {
            case 'g_minigun':   // 초당 40발: 몇 발을 한 '부르르'로 묶음(소리 수 제한)
                if (!canPlay('minigun', 0.05)) return true;
                t = ctx.currentTime;
                noise({ t: t, dur: 0.06, peak: 0.42, type: 'bandpass', freq: 1500 * rand(0.94, 1.06), q: 0.7 });
                tone({ t: t, type: 'sawtooth', freq: 95, freqEnd: 60, dur: 0.06, peak: 0.16, filter: { type: 'lowpass', freq: 700 } });
                return true;
            case 'g_aa12':      // 굵은 산탄 + 불꽃 쉬익
                if (!canPlay('shoot', 0.035)) return true;
                t = ctx.currentTime;
                noise({ t: t, dur: 0.3, peak: 0.85, type: 'lowpass', freq: 2400, freqEnd: 400, q: 0.6, verb: 0.3 });
                tone({ t: t, type: 'sine', freq: 105, freqEnd: 36, dur: 0.24, peak: 0.8 });
                noise({ t: t + 0.02, dur: 0.45, peak: 0.18, type: 'bandpass', freq: 3200, freqEnd: 1200, q: 0.5 });
                return true;
            case 'g_barrett':   // .50 BMG: 아주 낮고 긴 폭음 + 메아리
                if (!canPlay('shoot', 0.035)) return true;
                t = ctx.currentTime;
                noise({ t: t, dur: 0.06, peak: 0.8, type: 'highpass', freq: 1800 });
                tone({ t: t, type: 'sine', freq: 70, freqEnd: 24, dur: 0.6, peak: 1.0 });
                noise({ t: t, dur: 1.3, peak: 0.35, type: 'lowpass', freq: 1200, freqEnd: 180, verb: 0.9 });
                noise({ t: t + 0.35, dur: 0.04, peak: 0.2, type: 'bandpass', freq: 1800, q: 3 });
                return true;
            case 'g_m32':       // 40mm '퉁' + 실린더 돌아가는 딸깍
                if (!canPlay('shoot', 0.035)) return true;
                t = ctx.currentTime;
                tone({ t: t, type: 'sine', freq: 140, freqEnd: 55, dur: 0.16, peak: 0.75 });
                noise({ t: t, dur: 0.12, peak: 0.4, type: 'lowpass', freq: 900, q: 0.8 });
                noise({ t: t + 0.18, dur: 0.03, peak: 0.2, type: 'bandpass', freq: 2600, q: 4 });
                return true;
            case 'g_tesla':     // 충전 윙 → 전기 방전 딱
                if (!canPlay('shoot', 0.035)) return true;
                t = ctx.currentTime;
                tone({ t: t, type: 'sawtooth', freq: 3200, freqEnd: 300, dur: 0.22, peak: 0.22, filter: { type: 'lowpass', freq: 5000, freqEnd: 900 } });
                noise({ t: t, dur: 0.16, peak: 0.45, type: 'highpass', freq: 4200 });
                tone({ t: t, type: 'square', freq: 60, freqEnd: 40, dur: 0.2, peak: 0.25, filter: { type: 'lowpass', freq: 400 } });
                tone({ t: t + 0.05, type: 'sine', freq: 1800, freqEnd: 2600, dur: 0.25, peak: 0.08, verb: 0.5 });
                return true;
        }
        return false;
    }
    // 미니건 총열 회전: 켜면 올라가는 윙, 끄면 내려가는 윙
    function playSpin(p) {
        if (!running() || !p || p.gid !== 'g_minigun' && S().weapon !== 'g_minigun') return;
        var t = ctx.currentTime;
        if (p.on) tone({ t: t, type: 'sawtooth', freq: 80, freqEnd: 420, dur: 0.5, peak: 0.12, filter: { type: 'lowpass', freq: 1400 } });
        else tone({ t: t, type: 'sawtooth', freq: 400, freqEnd: 60, dur: 0.9, peak: 0.1, filter: { type: 'lowpass', freq: 1200, freqEnd: 300 } });
    }

    function playShoot(gid) {
        if (playLegendShoot(gid)) return;
        if (!canPlay('shoot', 0.035)) return;
        var t = ctx.currentTime;
        var pv = rand(0.96, 1.04);
        switch (gid) {
            case 'g_smg':
                noise({ t: t, dur: 0.05, peak: 0.42, type: 'bandpass', freq: 3200 * pv, q: 0.9 });
                tone({ t: t, type: 'triangle', freq: 240 * pv, freqEnd: 90, dur: 0.06, peak: 0.32 });
                noise({ t: t, dur: 0.1, peak: 0.08, type: 'lowpass', freq: 1500, verb: 0.2 });
                break;
            case 'g_shotgun':
                noise({ t: t, dur: 0.34, peak: 0.85, type: 'lowpass', freq: 2600, freqEnd: 380, q: 0.6, verb: 0.35 });
                tone({ t: t, type: 'sine', freq: 115 * pv, freqEnd: 38, dur: 0.28, peak: 0.85 });
                noise({ t: t, dur: 0.02, peak: 0.35, type: 'highpass', freq: 4000 });
                // 펌프
                noise({ t: t + 0.36, dur: 0.035, peak: 0.25, type: 'bandpass', freq: 1700, q: 2 });
                noise({ t: t + 0.5, dur: 0.045, peak: 0.3, type: 'bandpass', freq: 1100, q: 2 });
                break;
            case 'g_assault':
                noise({ t: t, dur: 0.08, peak: 0.5, type: 'bandpass', freq: 2100 * pv, q: 0.8 });
                tone({ t: t, type: 'sine', freq: 160 * pv, freqEnd: 52, dur: 0.1, peak: 0.55 });
                tone({ t: t, type: 'square', freq: 420 * pv, freqEnd: 120, dur: 0.04, peak: 0.08 });
                noise({ t: t + 0.01, dur: 0.2, peak: 0.1, type: 'lowpass', freq: 1100, verb: 0.3 });
                break;
            case 'g_sniper':
                noise({ t: t, dur: 0.05, peak: 0.6, type: 'highpass', freq: 2600 });
                tone({ t: t, type: 'sine', freq: 95, freqEnd: 32, dur: 0.45, peak: 0.8 });
                noise({ t: t, dur: 0.9, peak: 0.22, type: 'lowpass', freq: 1500, freqEnd: 300, verb: 0.8 });
                // 볼트 조작
                noise({ t: t + 0.45, dur: 0.03, peak: 0.22, type: 'bandpass', freq: 2200, q: 3 });
                noise({ t: t + 0.62, dur: 0.04, peak: 0.25, type: 'bandpass', freq: 1400, q: 3 });
                break;
            case 'g_rocket':
                noise({ t: t, dur: 0.55, peak: 0.4, type: 'bandpass', freq: 500, freqEnd: 1800, q: 1.2, verb: 0.3 });
                tone({ t: t, type: 'sine', freq: 75, freqEnd: 40, dur: 0.22, peak: 0.6 });
                tone({ t: t, type: 'sawtooth', freq: 60, freqEnd: 120, dur: 0.4, peak: 0.06, filter: { type: 'lowpass', freq: 500 } });
                break;
            default: // 권총
                noise({ t: t, dur: 0.07, peak: 0.45, type: 'bandpass', freq: 2600 * pv, q: 0.8 });
                tone({ t: t, type: 'sine', freq: 190 * pv, freqEnd: 60, dur: 0.09, peak: 0.5 });
                tone({ t: t, type: 'square', freq: 1700, dur: 0.008, peak: 0.08 });
                noise({ t: t + 0.01, dur: 0.18, peak: 0.08, type: 'lowpass', freq: 900, verb: 0.25 });
        }
    }

    function playExplosion(pos) {
        if (!canPlay('explosion', 0.08)) return;
        var sp = pos ? spatial(pos.x, pos.y) : { gain: 1, pan: 0, lp: 6000 };
        var g = clamp(sp.gain * 1.6, 0.25, 1);
        var t = ctx.currentTime;
        noise({ t: t, dur: 1.1, peak: 0.9 * g, type: 'lowpass', freq: Math.min(2200, sp.lp), freqEnd: 160, pan: sp.pan, verb: 0.6 });
        tone({ t: t, type: 'sine', freq: 62, freqEnd: 24, dur: 0.8, peak: 0.9 * g, pan: sp.pan * 0.5 });
        noise({ t: t + 0.05, dur: 0.4, peak: 0.25 * g, type: 'bandpass', freq: 900, q: 0.5, pan: sp.pan });
    }

    function playMagOut(gid) {
        if (!canPlay('magout', 0.15)) return;
        var t = ctx.currentTime;
        if (gid === 'g_shotgun') {
            noise({ t: t, dur: 0.05, peak: 0.2, type: 'bandpass', freq: 1300, q: 2 });
            return;
        }
        noise({ t: t, dur: 0.03, peak: 0.28, type: 'bandpass', freq: 2400, q: 2.5 });
        tone({ t: t + 0.02, type: 'square', freq: 320, freqEnd: 180, dur: 0.05, peak: 0.07 });
        noise({ t: t + 0.12, dur: 0.09, peak: 0.1, type: 'lowpass', freq: 700 }); // 탄창 빠짐
    }
    function playMagIn() {
        if (!canPlay('magin', 0.15)) return;
        var t = ctx.currentTime;
        noise({ t: t, dur: 0.04, peak: 0.32, type: 'bandpass', freq: 1600, q: 2.5 });
        tone({ t: t, type: 'square', freq: 260, freqEnd: 200, dur: 0.04, peak: 0.08 });
    }
    function playRack(gid) {
        if (!canPlay('rack', 0.15)) return;
        var t = ctx.currentTime;
        var f = gid === 'g_shotgun' ? 1000 : 2000;
        noise({ t: t, dur: 0.035, peak: 0.3, type: 'bandpass', freq: f, q: 3 });
        noise({ t: t + 0.09, dur: 0.045, peak: 0.34, type: 'bandpass', freq: f * 0.7, q: 3 });
    }
    function playShell() {
        if (!canPlay('shell', 0.08)) return;
        var t = ctx.currentTime;
        noise({ t: t, dur: 0.04, peak: 0.25, type: 'bandpass', freq: 1500, q: 2 });
        tone({ t: t, type: 'triangle', freq: 520, freqEnd: 400, dur: 0.04, peak: 0.07 });
    }
    function playEmpty() {
        if (!canPlay('empty', 0.08)) return;
        var t = ctx.currentTime;
        tone({ t: t, type: 'square', freq: 2300, dur: 0.01, peak: 0.12 });
        noise({ t: t, dur: 0.02, peak: 0.2, type: 'highpass', freq: 3500 });
    }
    function playSwitch() {
        if (!canPlay('switch', 0.08)) return;
        var t = ctx.currentTime;
        noise({ t: t, dur: 0.12, peak: 0.12, type: 'lowpass', freq: 900 });
        noise({ t: t + 0.14, dur: 0.03, peak: 0.22, type: 'bandpass', freq: 2000, q: 3 });
    }
    function playHitmark(kill) {
        if (!canPlay(kill ? 'hmk' : 'hm', kill ? 0.05 : 0.03)) return;
        var t = ctx.currentTime;
        if (kill) {
            tone({ t: t, type: 'sine', freq: 1250, dur: 0.06, peak: 0.16 });
            tone({ t: t + 0.05, type: 'sine', freq: 1880, dur: 0.1, peak: 0.14 });
            noise({ t: t, dur: 0.14, peak: 0.3, type: 'lowpass', freq: 700 });
        } else {
            tone({ t: t, type: 'sine', freq: 1700, dur: 0.035, peak: 0.12 });
        }
    }
    // 헤드샷: 짧고 높은 금속성 '팅' 두 번 + 퍽
    function playHeadshot() {
        if (!canPlay('hs', 0.06)) return;
        var t = ctx.currentTime;
        tone({ t: t, type: 'triangle', freq: 2350, dur: 0.05, peak: 0.16 });
        tone({ t: t + 0.045, type: 'sine', freq: 3150, dur: 0.12, peak: 0.13 });
        noise({ t: t, dur: 0.06, peak: 0.22, type: 'bandpass', freq: 1800 });
    }
    function playZombieHit(p) {
        if (!canPlay('zhit', 0.04)) return;
        var z = p && findZombie(p.id);
        var sp = z ? spatial(z.x, z.y) : { gain: 0.8, pan: 0, lp: 3000 };
        noise({ dur: 0.07, peak: 0.3 * clamp(sp.gain * 1.5, 0.2, 1), type: 'lowpass', freq: Math.min(900, sp.lp), pan: sp.pan });
    }
    function playZombieDeath(p) {
        if (!canPlay('zdeath', 0.06)) return;
        var sp = p && typeof p.x === 'number' ? spatial(p.x, p.y) : { gain: 0.8, pan: 0, lp: 3000 };
        var g = clamp(sp.gain * 1.4, 0.15, 1);
        var boss = p && p.type && p.type.indexOf('z_boss') === 0;
        var t = ctx.currentTime;
        tone({ t: t, type: 'sawtooth', freq: boss ? 90 : rand(150, 190), freqEnd: boss ? 30 : 55, dur: boss ? 1.2 : 0.45, peak: 0.22 * g,
            filter: { type: 'lowpass', freq: Math.min(1200, sp.lp), q: 2 }, vib: { rate: 9, depth: 12 }, pan: sp.pan, verb: boss ? 0.6 : 0.1 });
        noise({ t: t, dur: 0.18, peak: 0.28 * g, type: 'lowpass', freq: 600, pan: sp.pan }); // 철퍼덕
    }

    // 좀비 신음(거리·방향)
    function groanAt(z, loud) {
        if (!running() || voices > MAX_VOICES - 6) return;
        var sp = spatial(z.x, z.y, 18);
        if (sp.gain <= 0.02) return;
        var boss = z.type && z.type.indexOf('z_boss') === 0;
        var tank = z.type === 'z_tank';
        var base = boss ? rand(45, 55) : tank ? rand(60, 75) : rand(80, 125);
        var dur = rand(0.6, 1.2) * (boss ? 1.6 : 1);
        var t = ctx.currentTime;
        var g = sp.gain * (loud ? 0.5 : 0.32) * (boss ? 1.6 : 1);
        tone({ t: t, type: 'sawtooth', freq: base, freqEnd: base * rand(0.7, 0.9), dur: dur, attack: 0.12, peak: g,
            filter: { type: 'bandpass', freq: Math.min(rand(450, 750), sp.lp), q: 2.5 }, vib: { rate: rand(4, 7), depth: base * 0.06 },
            pan: sp.pan, verb: 0.15 + sp.d * 0.02 });
        tone({ t: t + 0.03, type: 'sawtooth', freq: base * 1.5, freqEnd: base * 1.2, dur: dur * 0.8, attack: 0.15, peak: g * 0.4,
            filter: { type: 'lowpass', freq: Math.min(900, sp.lp), q: 1 }, pan: sp.pan });
    }

    function updateGroans() {
        var st = S();
        var zs = st.zombies || [];
        if (!zs.length || st.state === 'paused' || st.state === 'menu') return;
        var t = ctx.currentTime;
        if (t < groanNextAt) return;
        // 가까운 좀비가 더 자주 신음
        var cand = [];
        for (var i = 0; i < zs.length; i++) {
            var z = zs[i];
            if (!z || z.state === 'dying' || z.hp <= 0) continue;
            var dx = z.x - st.px;
            var dy = z.y - st.py;
            var d = Math.sqrt(dx * dx + dy * dy);
            if (d < 18) cand.push({ z: z, w: 1 / (1 + d * 0.4) });
        }
        groanNextAt = t + clamp(2.6 - zs.length * 0.12, 0.55, 2.6) * rand(0.6, 1.3);
        if (!cand.length) return;
        var sum = 0;
        for (var j = 0; j < cand.length; j++) sum += cand[j].w;
        var r = arnd() * sum;
        for (var k = 0; k < cand.length; k++) {
            r -= cand[k].w;
            if (r <= 0) { groanAt(cand[k].z, false); break; }
        }
    }

    function findZombie(id) {
        var zs = S().zombies || [];
        for (var i = 0; i < zs.length; i++) if (zs[i].id === id) return zs[i];
        return null;
    }

    // 플레이어
    function playPlayerHurt() {
        if (!canPlay('phurt', 0.18)) return;
        var t = ctx.currentTime;
        tone({ t: t, type: 'sawtooth', freq: rand(200, 240), freqEnd: 120, dur: 0.16, peak: 0.25, filter: { type: 'bandpass', freq: 900, q: 1.5 } });
        noise({ t: t, dur: 0.09, peak: 0.35, type: 'lowpass', freq: 500 });
    }
    function playPlayerDown() {
        if (!canPlay('pdown', 1.0)) return;
        var t = ctx.currentTime;
        tone({ t: t, type: 'sawtooth', freq: 220, freqEnd: 45, dur: 1.2, peak: 0.3, filter: { type: 'lowpass', freq: 900 }, verb: 0.5 });
        tone({ t: t + 0.1, type: 'sine', freq: 330, freqEnd: 80, dur: 1.3, peak: 0.15, verb: 0.5 });
    }
    function playPlayerRevive() {
        if (!canPlay('previve', 1.0)) return;
        chime([523, 659, 784, 1047], 0.09, 0.14);
    }
    function playDash() {
        if (!canPlay('dash', 0.2)) return;
        noise({ dur: 0.2, peak: 0.18, type: 'bandpass', freq: 600, freqEnd: 1800, q: 1 });
    }
    function playHeartbeat() {
        var t = ctx.currentTime;
        tone({ t: t, type: 'sine', freq: 60, freqEnd: 40, dur: 0.12, peak: 0.35, dest: sfxGain });
        tone({ t: t + 0.2, type: 'sine', freq: 55, freqEnd: 38, dur: 0.14, peak: 0.28, dest: sfxGain });
    }

    // 집
    function segPos(id) {
        var segs = S().segments || [];
        for (var i = 0; i < segs.length; i++) {
            if (segs[i].id === id && segs[i].cells && segs[i].cells.length) {
                var c = segs[i].cells[0];
                return { x: c[0] + 0.5, y: c[1] + 0.5 };
            }
        }
        return null;
    }
    function playWallHit(p) {
        if (!canPlay('whit', 0.12)) return;
        var pos = p && (typeof p.x === 'number' ? p : segPos(p.id || p.segId));
        var sp = pos ? spatial(pos.x, pos.y) : { gain: 0.6, pan: 0, lp: 3000 };
        var g = clamp(sp.gain * 1.6, 0.18, 0.9);
        var t = ctx.currentTime;
        tone({ t: t, type: 'sine', freq: 120, freqEnd: 55, dur: 0.14, peak: 0.45 * g, pan: sp.pan });
        noise({ t: t, dur: 0.1, peak: 0.3 * g, type: 'bandpass', freq: 700, q: 1.2, pan: sp.pan }); // 나무 쿵
        houseAlarmCheck();
    }
    function houseAlarmCheck() {
        var st = S();
        if (!(st.houseMaxHp > 0)) return;
        var ratio = st.houseHp / st.houseMaxHp;
        if (ratio < 0.5) alarm(ratio < 0.25 ? 3 : 2, 6);
    }
    function alarm(times, gap) {
        if (!canPlay('alarm', gap || 5)) return;
        var t = ctx.currentTime;
        for (var i = 0; i < times; i++) {
            tone({ t: t + i * 0.36, type: 'square', freq: 880, dur: 0.15, peak: 0.08, filter: { type: 'lowpass', freq: 2500 } });
            tone({ t: t + i * 0.36 + 0.17, type: 'square', freq: 660, dur: 0.15, peak: 0.08, filter: { type: 'lowpass', freq: 2500 } });
        }
        alarmUntil = t + times * 0.36;
    }
    function playSegmentBroken(p) {
        if (!canPlay('broken', 0.3)) return;
        var pos = p && segPos(p.id);
        var sp = pos ? spatial(pos.x, pos.y) : { gain: 0.8, pan: 0, lp: 4000 };
        var g = clamp(sp.gain * 1.5, 0.35, 1);
        var t = ctx.currentTime;
        noise({ t: t, dur: 0.6, peak: 0.6 * g, type: 'lowpass', freq: 1800, freqEnd: 300, pan: sp.pan, verb: 0.4 });
        for (var i = 0; i < 5; i++) {
            noise({ t: t + 0.05 + i * rand(0.04, 0.09), dur: 0.05, peak: 0.25 * g, type: 'bandpass', freq: rand(800, 2400), q: 3, pan: sp.pan });
        }
        lastPlay.alarm = undefined;
        alarm(3, 0);
    }
    // 좀비가 계단에 발을 디딤(나무 계단 쿵쿵) — 다른 층이면 먹먹하게
    function playStairStep(p) {
        if (!canPlay('stair', 0.3)) return;
        var st = S();
        var other = p && typeof p.fl === 'number' && (p.fl | 0) !== (st.floor | 0) && (p.to | 0) !== (st.floor | 0);
        var sp = p && typeof p.x === 'number' ? spatial(p.x, p.y) : { gain: 0.6, pan: 0, lp: 3000 };
        var g = clamp(sp.gain * 1.4, 0.15, 0.7) * (other ? 0.6 : 1);
        var lp = other ? 900 : Math.min(2400, sp.lp);
        var t = ctx.currentTime;
        for (var i = 0; i < 3; i++) {
            var ti = t + i * 0.17;
            tone({ t: ti, type: 'sine', freq: 95 - i * 6, freqEnd: 50, dur: 0.1, peak: 0.32 * g, pan: sp.pan, filter: { type: 'lowpass', freq: lp } });
            noise({ t: ti, dur: 0.06, peak: 0.16 * g, type: 'bandpass', freq: Math.min(lp, 600), q: 1.4, pan: sp.pan });
        }
    }
    // 좀비가 위층에 올라옴 / 집 안으로 들어옴: 짧은 경고음(금고 층이면 더 높고 두 번)
    function playFloorAlert(p, enter) {
        var hf = DD.Map && DD.Map.getHeartFloor ? DD.Map.getHeartFloor() : 2;
        var top = !enter && p && (p.fl | 0) >= hf;
        if (!canPlay(top ? 'fl_top' : 'fl_warn', top ? 1.2 : 2.5)) return;
        var t = ctx.currentTime;
        var n = top ? 2 : 1;
        for (var i = 0; i < n; i++) {
            tone({ t: t + i * 0.22, type: 'triangle', freq: top ? 740 : 520, freqEnd: top ? 980 : 620, dur: 0.12, peak: 0.1, filter: { type: 'lowpass', freq: 3000 } });
        }
    }
    function playHeartHit() {
        if (!canPlay('heart', 0.4)) return;
        var t = ctx.currentTime;
        tone({ t: t, type: 'sawtooth', freq: 420, freqEnd: 260, dur: 0.22, peak: 0.18, filter: { type: 'lowpass', freq: 1800 } });
        alarm(2, 3);
    }

    // 상점/알림
    function chime(notes, step, peak, type) {
        if (!running()) return;
        var t = ctx.currentTime;
        for (var i = 0; i < notes.length; i++) {
            tone({ t: t + i * step, type: type || 'sine', freq: notes[i], dur: 0.18, peak: peak || 0.12, verb: 0.2 });
        }
    }
    function playCoin() { if (canPlay('coin', 0.09)) chime([1320, 1760], 0.06, 0.07, 'triangle'); }
    function playPurchase() { if (canPlay('purchase', 0.25)) chime([660, 880, 1320], 0.07, 0.12, 'triangle'); }
    function playUi() {
        if (!canPlay('ui', 0.05)) return;
        tone({ type: 'sine', freq: 900, freqEnd: 1300, dur: 0.035, peak: 0.08 });
    }
    function playExpansion() { if (canPlay('expansion', 0.5)) chime([392, 523, 659, 784], 0.12, 0.13, 'triangle'); }
    function playDayStart() { if (canPlay('daystart', 1.0)) chime([784, 988, 1175, 1568], 0.12, 0.09); }
    function playNightStart() {
        if (!canPlay('nightstart', 1.0)) return;
        var t = ctx.currentTime;
        tone({ t: t, type: 'sawtooth', freq: 98, freqEnd: 92, dur: 2.2, attack: 0.3, peak: 0.16, filter: { type: 'lowpass', freq: 600 }, verb: 0.7 });
        tone({ t: t, type: 'sawtooth', freq: 104, freqEnd: 97, dur: 2.2, attack: 0.3, peak: 0.12, filter: { type: 'lowpass', freq: 600 }, verb: 0.7 });
        tone({ t: t + 0.4, type: 'sine', freq: 466, dur: 1.6, peak: 0.07, verb: 0.9 });
    }
    function playBossAppear() {
        if (!canPlay('boss', 1.0)) return;
        var t = ctx.currentTime;
        tone({ t: t, type: 'sawtooth', freq: 55, freqEnd: 40, dur: 2.0, attack: 0.2, peak: 0.35, filter: { type: 'lowpass', freq: 400 }, verb: 0.8 });
        noise({ t: t, dur: 1.4, peak: 0.3, type: 'lowpass', freq: 300, verb: 0.6 });
        tone({ t: t + 0.3, type: 'square', freq: 220, dur: 0.8, peak: 0.05, filter: { type: 'lowpass', freq: 900 } });
    }
    function playGameOver() {
        if (!canPlay('gameover', 1.0)) return;
        chime([392, 330, 262, 196], 0.32, 0.14, 'triangle');
    }
    function playEnding() { if (canPlay('ending', 1.0)) chime([523, 659, 784, 1047, 1319], 0.2, 0.14, 'triangle'); }
    function playElectric() {
        if (!canPlay('electric', 0.1)) return;
        tone({ type: 'sawtooth', freq: 2400, freqEnd: 700, dur: 0.14, peak: 0.14 });
        noise({ dur: 0.1, peak: 0.12, type: 'highpass', freq: 5000 });
    }
    function playFreeze() { if (canPlay('freeze', 0.2)) tone({ type: 'sine', freq: 1500, freqEnd: 3000, dur: 0.3, peak: 0.12, verb: 0.4 }); }
    function playTurretShoot(tid) {
        if (!canPlay('turret_' + tid, 0.07)) return;
        var g = 0.5; // 터렛은 플레이어 총보다 작게
        switch (tid) {
            case 't_shotgun': noise({ dur: 0.18, peak: 0.35 * g, type: 'lowpass', freq: 1400 }); break;
            case 't_freeze': tone({ type: 'sine', freq: 1200, freqEnd: 2000, dur: 0.2, peak: 0.12 * g }); break;
            case 't_rocket': noise({ dur: 0.3, peak: 0.3 * g, type: 'bandpass', freq: 600, freqEnd: 1500 }); break;
            case 't_tesla': playElectric(); break;
            case 't_sniper': noise({ dur: 0.05, peak: 0.4 * g, type: 'highpass', freq: 2500 }); tone({ type: 'sine', freq: 100, freqEnd: 40, dur: 0.25, peak: 0.4 * g }); break;
            case 't_sticky': tone({ type: 'sine', freq: 300, freqEnd: 150, dur: 0.15, peak: 0.12 * g }); break;
            default: noise({ dur: 0.04, peak: 0.3 * g, type: 'bandpass', freq: 2800 }); tone({ type: 'triangle', freq: 260, freqEnd: 100, dur: 0.05, peak: 0.25 * g });
        }
    }
    function playTrapTriggered(tid) {
        if (tid === 'tr_electric') playElectric();
        else if (tid === 'tr_popcorn') playExplosion(null);
        else playFreeze();
    }
    function playSegmentRepaired() {
        if (!canPlay('repaired', 0.4)) return;
        var t = ctx.currentTime;
        for (var i = 0; i < 3; i++) noise({ t: t + i * 0.11, dur: 0.04, peak: 0.25, type: 'bandpass', freq: 1200, q: 3 });
        chime([660, 990], 0.08, 0.08, 'triangle');
    }
    function playTurretPlaced() { if (canPlay('tplaced', 0.3)) { noise({ dur: 0.08, peak: 0.25, type: 'bandpass', freq: 900, q: 2 }); chime([520, 780], 0.08, 0.1, 'square'); } }
    function playTurretUpgraded() { if (canPlay('tupgraded', 0.3)) chime([600, 800, 1000, 1200], 0.07, 0.1, 'triangle'); }
    // 못 사요(코인 부족 등): 낮은 두 번 '삑'
    function playDeny() {
        if (!canPlay('deny', 0.25)) return;
        var t = ctx.currentTime;
        tone({ t: t, type: 'square', freq: 190, dur: 0.09, peak: 0.08 });
        tone({ t: t + 0.12, type: 'square', freq: 150, dur: 0.12, peak: 0.08 });
    }
    // 계단 철문: 쇠 울림(맞음) / 철커덩 무너짐(부서짐)
    function playGateHit(p) {
        if (!canPlay('gatehit', 0.14)) return;
        var sp = p ? spatial(p.x, p.y) : { gain: 0.7, pan: 0, lp: 5000 };
        var g = clamp(sp.gain * 1.6, 0.15, 0.9), t = ctx.currentTime;
        tone({ t: t, type: 'triangle', freq: rand(520, 600), freqEnd: 470, dur: 0.35, peak: 0.18 * g, pan: sp.pan, verb: 0.3 });
        tone({ t: t, type: 'sine', freq: rand(1300, 1500), dur: 0.22, peak: 0.07 * g, pan: sp.pan });
        noise({ t: t, dur: 0.06, peak: 0.25 * g, type: 'bandpass', freq: 2200, q: 1.5, pan: sp.pan });
    }
    function playGateBroken(p) {
        if (!canPlay('gatebroken', 0.4)) return;
        var sp = p ? spatial(p.x, p.y) : { gain: 0.8, pan: 0, lp: 5000 };
        var g = clamp(sp.gain * 1.5, 0.35, 1), t = ctx.currentTime;
        for (var i = 0; i < 4; i++) tone({ t: t + i * 0.07, type: 'triangle', freq: rand(300, 700), freqEnd: 200, dur: 0.3, peak: 0.16 * g, pan: sp.pan, verb: 0.4 });
        noise({ t: t, dur: 0.5, peak: 0.45 * g, type: 'lowpass', freq: 2500, freqEnd: 400, pan: sp.pan, verb: 0.4 });
        alarm(2, 0);
    }
    // 금고 방어 장치 방전 · 터렛 로켓 폭발 · 원거리 좀비 침 · 폭발 좀비 터짐 · 보스 기합/내려찍기
    function playVaultZap(p) {
        if (!canPlay('vzap', 0.15)) return;
        var sp = p ? spatial(p.x, p.y) : { gain: 0.8, pan: 0 };
        var g = clamp(sp.gain * 1.5, 0.2, 1), t = ctx.currentTime;
        tone({ t: t, type: 'sawtooth', freq: 1800, freqEnd: 400, dur: 0.22, peak: 0.14 * g, pan: sp.pan });
        noise({ t: t, dur: 0.18, peak: 0.16 * g, type: 'highpass', freq: 4000, pan: sp.pan });
    }
    function playSpit(p) {
        if (!canPlay('spit', 0.2)) return;
        var sp = p ? spatial(p.x, p.y, 22) : { gain: 0.6, pan: 0, lp: 3000 };
        if (!(sp.gain > 0)) return;
        var g = clamp(sp.gain * 1.4, 0.1, 0.8);
        noise({ dur: 0.16, peak: 0.22 * g, type: 'bandpass', freq: 1400, freqEnd: 500, q: 2, pan: sp.pan });
    }
    function playSplat(p) {
        if (!canPlay('splat', 0.12)) return;
        var sp = p ? spatial(p.x, p.y) : { gain: 0.8, pan: 0, lp: 3000 };
        var g = clamp(sp.gain * 1.5, 0.2, 1), t = ctx.currentTime;
        noise({ t: t, dur: 0.35, peak: 0.45 * g, type: 'lowpass', freq: 1200, freqEnd: 200, pan: sp.pan, verb: 0.3 });
        tone({ t: t, type: 'sine', freq: 90, freqEnd: 40, dur: 0.3, peak: 0.4 * g, pan: sp.pan });
    }
    function bossPos(p) { var z = p && findZombie(p.id); return z ? { x: z.x, y: z.y } : (p && typeof p.x === 'number' ? p : null); }
    function playBossWindup(p) {
        if (!canPlay('bwind', 0.5)) return;
        var pos = bossPos(p), sp = pos ? spatial(pos.x, pos.y) : { gain: 0.8, pan: 0 };
        var g = clamp(sp.gain * 1.6, 0.3, 1);
        tone({ type: 'sawtooth', freq: 70, freqEnd: 140, dur: Math.min(1.2, (p && p.t) || 0.8), peak: 0.22 * g, pan: sp.pan, verb: 0.5 });
    }
    function playBossSlam(p) {
        if (!canPlay('bslam', 0.3)) return;
        var sp = p ? spatial(p.x, p.y) : { gain: 0.8, pan: 0, lp: 3000 };
        var g = clamp(sp.gain * 1.6, 0.35, 1), t = ctx.currentTime;
        tone({ t: t, type: 'sine', freq: 55, freqEnd: 22, dur: 0.7, peak: 0.9 * g, pan: sp.pan * 0.5 });
        noise({ t: t, dur: 0.5, peak: 0.5 * g, type: 'lowpass', freq: 900, freqEnd: 150, pan: sp.pan, verb: 0.5 });
    }
    function playZombieSpawn(p) {
        if (!running() || !p) return;
        if (!canPlay('spawn', 0.7)) return;
        groanAt(p, true);
    }

    // ------------------------------------------------------------------
    // 배경음악·환경음 (낮: 밝은 패드+아르페지오+새소리 / 밤: 드론+맥박+귀뚜라미·바람)
    // ------------------------------------------------------------------
    var DAY_CHORDS = [[261.6, 329.6, 392.0], [220.0, 261.6, 329.6], [174.6, 220.0, 261.6], [196.0, 246.9, 293.7]];
    var NIGHT_NOTES = [110, 116.5, 130.8, 110, 103.8, 98];

    function wantedMode() {
        var st = S();
        if (st.state === 'gameover' || st.state === 'ending') return 'off';
        if (st.phase === 'night' || st.state === 'night') return 'night';
        return 'day';
    }

    function syncMusicMode(force) {
        if (!running()) return;
        var m = wantedMode();
        if (!force && m === music.mode) return;
        if (m === music.mode && music.mode) return;
        music.mode = m;
        music.step = 0;
        music.nextT = ctx.currentTime + 0.1;
        stopDrone();
        if (m === 'night') startDrone();
    }

    function startDrone() {
        if (!running() || music.drone) return;
        try {
            var t = ctx.currentTime;
            var g = ctx.createGain();
            g.gain.setValueAtTime(0.0001, t);
            g.gain.linearRampToValueAtTime(0.06, t + 3);
            var f = ctx.createBiquadFilter();
            f.type = 'lowpass';
            f.frequency.value = 260;
            f.Q.value = 3;
            var lfo = ctx.createOscillator();
            var lg = ctx.createGain();
            lfo.frequency.value = 0.07;
            lg.gain.value = 120;
            lfo.connect(lg);
            lg.connect(f.frequency);
            var o1 = ctx.createOscillator(); o1.type = 'sawtooth'; o1.frequency.value = 55;
            var o2 = ctx.createOscillator(); o2.type = 'sawtooth'; o2.frequency.value = 55.4;
            var o3 = ctx.createOscillator(); o3.type = 'sine'; o3.frequency.value = 82.4;
            var g3 = ctx.createGain(); g3.gain.value = 0.4;
            o1.connect(f); o2.connect(f); o3.connect(g3); g3.connect(f);
            f.connect(g);
            g.connect(ambGain);
            // 바람: 노이즈를 아주 천천히
            var ns = ctx.createBufferSource(); ns.buffer = noiseBuffer; ns.loop = true;
            var nf = ctx.createBiquadFilter(); nf.type = 'bandpass'; nf.frequency.value = 400; nf.Q.value = 0.6;
            var ng = ctx.createGain(); ng.gain.value = 0.0;
            var wl = ctx.createOscillator(); wl.frequency.value = 0.11;
            var wlg = ctx.createGain(); wlg.gain.value = 0.03;
            wl.connect(wlg); wlg.connect(ng.gain);
            ns.connect(nf); nf.connect(ng); ng.connect(g);
            o1.start(t); o2.start(t); o3.start(t); lfo.start(t); ns.start(t); wl.start(t);
            music.drone = { g: g, nodes: [o1, o2, o3, lfo, ns, wl] };
        } catch (e) {
            music.drone = null;
        }
    }

    function stopDrone() {
        var d = music.drone;
        if (!d || !ctx) return;
        music.drone = null;
        try {
            var t = ctx.currentTime;
            d.g.gain.cancelScheduledValues(t);
            d.g.gain.setValueAtTime(d.g.gain.value, t);
            d.g.gain.linearRampToValueAtTime(0.0001, t + 1.5);
            for (var i = 0; i < d.nodes.length; i++) d.nodes[i].stop(t + 1.6);
        } catch (e) { /* 무시 */ }
    }

    function scheduleMusic() {
        if (!running() || muted) return;
        var st = S();
        var quiet = st.state === 'paused';
        var mode = music.mode;
        if (!mode || mode === 'off') return;
        var ahead = ctx.currentTime + 0.35;
        var guard = 0;
        while (music.nextT < ahead && guard++ < 16) {
            var t = music.nextT;
            var i = music.step;
            if (mode === 'day') {
                var beat = 60 / 92 / 2; // 8분음표
                var chord = DAY_CHORDS[Math.floor(i / 16) % DAY_CHORDS.length];
                var vol = quiet ? 0.4 : 1;
                if (i % 16 === 0) {
                    for (var c = 0; c < chord.length; c++) {
                        tone({ t: t, type: 'triangle', freq: chord[c], dur: beat * 15, attack: 0.4, peak: 0.035 * vol,
                            filter: { type: 'lowpass', freq: 1400 }, dest: musicGain, verb: 0.3 });
                    }
                    tone({ t: t, type: 'sine', freq: chord[0] / 2, dur: beat * 7, attack: 0.05, peak: 0.07 * vol, dest: musicGain });
                }
                if (i % 16 === 8) tone({ t: t, type: 'sine', freq: chord[0] / 2, dur: beat * 6, attack: 0.05, peak: 0.06 * vol, dest: musicGain });
                var arp = [0, 1, 2, 1, 2, 0, 1, 2];
                if (i % 2 === 0 || arnd() < 0.3) {
                    var nf = chord[arp[i % 8]] * 2;
                    tone({ t: t, type: 'sine', freq: nf, dur: beat * 0.9, peak: 0.03 * vol, dest: musicGain, verb: 0.4 });
                }
                music.nextT += beat;
            } else {
                var nb = 60 / 70; // 4분음표
                var boss = false;
                var zs = st.zombies || [];
                for (var k = 0; k < zs.length; k++) { if (zs[k].type && zs[k].type.indexOf('z_boss') === 0) { boss = true; break; } }
                if (boss) nb = 60 / 110;
                var v2 = quiet ? 0.4 : 1;
                // 맥박 같은 베이스
                tone({ t: t, type: 'sine', freq: 55, freqEnd: 45, dur: 0.35, peak: (i % 4 === 0 ? 0.12 : 0.07) * v2, dest: musicGain });
                if (i % 8 === 0) {
                    var n = NIGHT_NOTES[Math.floor(i / 8) % NIGHT_NOTES.length];
                    tone({ t: t, type: 'triangle', freq: n * 2, dur: nb * 6, attack: 0.6, peak: 0.03 * v2, filter: { type: 'lowpass', freq: 900 }, dest: musicGain, verb: 0.6 });
                    tone({ t: t, type: 'triangle', freq: n * 2 * 1.189, dur: nb * 6, attack: 0.8, peak: 0.018 * v2, filter: { type: 'lowpass', freq: 900 }, dest: musicGain, verb: 0.6 });
                }
                if (i % 16 === 12 && arnd() < 0.6) {
                    tone({ t: t, type: 'sine', freq: rand(880, 990), dur: 1.4, peak: 0.025 * v2, dest: musicGain, verb: 0.9 });
                }
                music.nextT += nb;
            }
            music.step++;
        }
        if (music.nextT < ctx.currentTime - 1) music.nextT = ctx.currentTime + 0.05;
    }

    function updateAmbience() {
        var t = ctx.currentTime;
        if (t < ambNextAt || muted) return;
        var mode = music.mode;
        if (mode === 'day') {
            // 새소리
            ambNextAt = t + rand(2.5, 6);
            var base = rand(2400, 3800);
            var n = Math.floor(rand(2, 5));
            for (var i = 0; i < n; i++) {
                tone({ t: t + i * 0.11, type: 'sine', freq: base, freqEnd: base * rand(1.15, 1.4), dur: 0.07, peak: 0.022, dest: ambGain, pan: rand(-0.7, 0.7) });
            }
        } else if (mode === 'night') {
            // 귀뚜라미
            ambNextAt = t + rand(1.2, 3);
            var pan = rand(-0.8, 0.8);
            for (var j = 0; j < 4; j++) {
                tone({ t: t + j * 0.06, type: 'square', freq: 4300, dur: 0.025, peak: 0.009, dest: ambGain, pan: pan, filter: { type: 'bandpass', freq: 4300, q: 5 } });
            }
        } else {
            ambNextAt = t + 2;
        }
    }

    function updateHeartbeat() {
        var st = S();
        if (!(st.maxHp > 0) || !(st.hp > 0)) return;
        if (st.state === 'paused' || st.state === 'menu') return;
        if (st.hp / st.maxHp >= 0.3) return;
        var t = ctx.currentTime;
        if (t < heartbeatNextAt) return;
        heartbeatNextAt = t + 0.85;
        playHeartbeat();
    }

    function tick() {
        if (!running()) return;
        try {
            syncMusicMode(false);
            scheduleMusic();
            updateAmbience();
            updateGroans();
            updateHeartbeat();
        } catch (e) { /* 소리 문제로 게임 멈추지 않게 */ }
    }

    function startTicker() {
        if (tickTimer) return;
        tickTimer = setInterval(tick, 100);
    }

    // ------------------------------------------------------------------
    // 이벤트
    // ------------------------------------------------------------------
    function safe(fn) {
        return function (p) {
            if (!running()) return;
            try { fn(p); } catch (e) { /* 무시 */ }
        };
    }

    function init() {
        var bus = DD.Bus;
        if (!bus || init.done) return;
        init.done = true;
        readSavedVolume();
        bus.on('weapon:fired', safe(function (p) { playShoot(p && p.gid); }));
        bus.on('weapon:reload', safe(function (p) { playMagOut(p && p.gid); }));
        bus.on('weapon:switch', safe(function () { playSwitch(); }));
        bus.on('weapon:spin', safe(playSpin));
        bus.on('zombie:hit', safe(playZombieHit));
        bus.on('zombie:killed', safe(playZombieDeath));
        bus.on('zombie:spawn', safe(playZombieSpawn));
        bus.on('player:hurt', safe(playPlayerHurt));
        bus.on('player:down', safe(playPlayerDown));
        bus.on('player:revive', safe(playPlayerRevive));
        bus.on('segment:hit', safe(playWallHit));
        bus.on('segment:broken', safe(playSegmentBroken));
        bus.on('heart:hit', safe(playHeartHit));
        bus.on('zombie:climbstart', safe(playStairStep));
        bus.on('zombie:climb', safe(function (p) { playFloorAlert(p, false); }));
        bus.on('zombie:enter', safe(function (p) { playFloorAlert(p, true); }));
        bus.on('game:over', safe(function () { playGameOver(); syncMusicMode(true); }));
        bus.on('game:ending', safe(function () { playEnding(); syncMusicMode(true); }));
        bus.on('coins:changed', safe(function (p) { if (!p || p.amount > 0) playCoin(); }));
        bus.on('purchase', safe(playPurchase));
        bus.on('turret:placed', safe(playTurretPlaced));
        bus.on('turret:upgraded', safe(playTurretUpgraded));
        bus.on('turret:fired', safe(function (p) { playTurretShoot(p && p.tid); }));
        bus.on('expansion:done', safe(playExpansion));
        bus.on('day:start', safe(function () { playDayStart(); syncMusicMode(true); }));
        bus.on('night:start', safe(function (p) { playNightStart(); syncMusicMode(true); if (p && p.isBoss) playBossAppear(); }));
        bus.on('boss:spawn', safe(playBossAppear));
        bus.on('trap:triggered', safe(function (p) { playTrapTriggered(p && p.tid); }));
        bus.on('barricade:broken', safe(playSegmentBroken));
        bus.on('segment:repaired', safe(playSegmentRepaired));
        // 벽을 치는 소리는 house:hit(모든 타격) 기준 — segment:hit 은 일부만 와서 대부분 조용했다(canPlay 로 0.12초에 한 번)
        bus.on('house:hit', safe(function (p) { if (p && p.segId !== 'heart') playWallHit({ x: typeof p.x === 'number' ? p.x : p.zx, y: typeof p.y === 'number' ? p.y : p.zy }); }));
        bus.on('gate:hit', safe(playGateHit));
        bus.on('gate:broken', safe(playGateBroken));
        bus.on('vault:zap', safe(playVaultZap));
        // 터렛 로켓 폭발(플레이어 RPG 는 weapons.js 가 직접 울림)
        bus.on('missile:explode', safe(function (p) { if (p && p.owner !== 'player') playExplosion({ x: p.x, y: p.y }); }));
        bus.on('zombie:spit', safe(playSpit));
        bus.on('zombie:splat', safe(playSplat));
        bus.on('boss:windup', safe(playBossWindup));
        bus.on('boss:slam', safe(playBossSlam));
        bus.on('trap:placed', safe(playTurretPlaced));
    }

    var NAMED = {
        shoot: function (a) { playShoot(typeof a === 'string' ? a : S().weapon); },
        reload: function (a) { playMagOut(a); },
        mag_in: playMagIn,
        rack: function (a) { playRack(a); },
        shell: playShell,
        empty: playEmpty,
        groan: function () { var zs = S().zombies || []; if (zs.length) groanAt(zs[0], false); },
        hit: function () { playZombieHit(null); },
        hitmark: function () { playHitmark(false); },
        hitmark_kill: function () { playHitmark(true); },
        headshot: playHeadshot,
        death: function () { playZombieDeath(null); },
        phurt: playPlayerHurt,
        whit: function () { playWallHit(null); },
        broken: function () { playSegmentBroken(null); },
        heart: playHeartHit,
        pop: playPop,
        explosion: function (a) { playExplosion(a && typeof a.x === 'number' ? a : null); },
        electric: playElectric,
        freeze: playFreeze,
        coin: playCoin,
        purchase: playPurchase,
        buy: playPurchase,
        deny: playDeny,
        expansion: playExpansion,
        daystart: playDayStart,
        nightstart: playNightStart,
        boss: playBossAppear,
        gameover: playGameOver,
        ending: playEnding,
        'switch': playSwitch,
        tplaced: playTurretPlaced,
        tupgraded: playTurretUpgraded,
        pdown: playPlayerDown,
        previve: playPlayerRevive,
        repaired: playSegmentRepaired,
        spawn: function () { },
        dash: playDash,
        ui: playUi,
        click: playUi,
        alarm: function () { alarm(2, 0); }
    };

    function play(name, arg) {
        if (!running()) return;
        var fn = NAMED[name];
        if (!fn) return;
        try { fn(arg); } catch (e) { /* 무시 */ }
    }

    function setVolume(v) {
        if (typeof v !== 'number' || !isFinite(v)) return;
        masterVol = clamp(v, 0, 1);
        if (ctx) applyVolumes();
    }
    function setMusicVolume(v) { if (typeof v === 'number' && isFinite(v)) { musicVol = clamp(v, 0, 1); if (ctx) applyVolumes(); } }
    function setSfxVolume(v) { if (typeof v === 'number' && isFinite(v)) { sfxVol = clamp(v, 0, 1); if (ctx) applyVolumes(); } }
    function setMuted(m) {
        muted = !!m;
        if (ctx) applyVolumes();
        if (muted) stopDrone(); else syncMusicMode(true);
    }

    // UI 버튼 클릭음(모든 button / .btn / [data-sfx])
    function onUiClick(e) {
        if (!running()) return;
        var el = e.target;
        if (!el || !el.closest) return;
        var b = el.closest('button, .btn, [data-sfx], .tab, .shop-item, .menu-btn');
        if (b) playUi();
    }

    // 첫 사용자 입력 뒤 시작(여러 이벤트에서 재시도)
    (function bindGesture() {
        var evs = ['pointerdown', 'touchstart', 'keydown', 'mousedown', 'click'];
        for (var i = 0; i < evs.length; i++) {
            document.addEventListener(evs[i], gestureHandler, { capture: true, passive: true });
        }
        document.addEventListener('click', onUiClick, true);
    })();

    DD.Audio = {
        init: init,
        play: play,
        setVolume: setVolume,
        resume: resume,
        suspend: suspend,
        setMusicVolume: setMusicVolume,
        setSfxVolume: setSfxVolume,
        setMasterVolume: setVolume,
        setMuted: setMuted,
        isMuted: function () { return muted; },
        isRunning: running,
        getVolume: function () { return masterVol; },
        // 2부(js/act2_audio.js) 같은 확장이 같은 합성기로 소리를 더함: register(name, fn) → play(name)
        register: function (name, fn) { if (name && typeof fn === 'function' && !NAMED[name]) NAMED[name] = fn; },
        synth: { tone: tone, noise: noise, chime: chime, spatial: spatial, canPlay: canPlay, running: running, now: function () { return ctx ? ctx.currentTime : 0; } },
        // main.js 루프가 부르지 않아도 자체 타이머(100ms)로 돈다. 불러도 중복 없음.
        update: function () {
            if (!running()) return;
            var n = Date.now();
            if (n - lastTickAt < 90) return;
            lastTickAt = n;
        },
        _debug: function () {
            return { state: ctx ? ctx.state : 'none', voices: voices, mode: music.mode, vol: masterVol, muted: muted, drone: !!music.drone };
        }
    };
})();
