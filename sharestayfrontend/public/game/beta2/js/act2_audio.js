/* 좀비 하우스 2부 소리 — 파일 없이 audio.js 합성기(DD.Audio.synth)로 만든다.
 * 라디오 지직·목소리 삑삑, 샘플 줍기, 상자 열기, 쪽지, 송신기 부품, 통로 개척(우르르), 연구소 공사(뚝딱), 연구 완료,
 * 최 부장 「야근이다!」(모음 필터 목소리), 회수반 헬기 회전날개(가까울수록 크게), 다트·가스통, 순찰대 경보, 방송탑 복구, 백신탄 Zzz.
 */
(function () {
  'use strict';
  var DD = window.DD = window.DD || {};
  function A() { return DD.Audio; }
  function Y() { return A() && A().synth; }
  function ok(name, gap) { var y = Y(); return !!(y && y.running() && y.canPlay(name, gap)); }
  function sp(x, y2) { var y = Y(); return y && typeof x === 'number' ? y.spatial(x, y2, 26) : { gain: 1, pan: 0 }; }

  // 라디오: 지직(잡음) + 주파수 맞추는 휘파람 + 목소리 삑삑(줄 수만큼)
  function radio(lines) {
    if (!ok('a2radio', 0.6)) return;
    var y = Y(), t = y.now();
    y.noise({ t: t, dur: 0.35, peak: 0.08, type: 'bandpass', freq: 2400, q: 0.6 });
    y.tone({ t: t + 0.05, type: 'sine', freq: 1800, freqEnd: 900, dur: 0.25, peak: 0.03 });
    var n = Math.max(3, Math.min(9, (lines | 0) * 3 || 6));
    for (var i = 0; i < n; i++) {
      var f = 380 + ((i * 7919) % 5) * 45;
      y.tone({ t: t + 0.42 + i * 0.09, type: 'square', freq: f, freqEnd: f * 0.92, dur: 0.05, peak: 0.035, filter: { type: 'bandpass', freq: 1200, q: 1.2 } });
    }
    y.noise({ t: t + 0.42 + n * 0.09, dur: 0.15, peak: 0.05, type: 'bandpass', freq: 3000, q: 0.8 });
  }
  function pickupNote() {
    if (!ok('a2note', 0.3)) return;
    var y = Y(), t = y.now();
    y.noise({ t: t, dur: 0.12, peak: 0.12, type: 'highpass', freq: 3500 });      // 종이 바스락
    y.noise({ t: t + 0.09, dur: 0.1, peak: 0.08, type: 'highpass', freq: 4500 });
    y.chime([880, 1175], 0.09, 0.06, 'sine');
  }
  function sample(p) {
    if (p && p.bought) { if (ok('a2buy', 0.2)) Y().chime([523, 784, 1047], 0.06, 0.08, 'triangle'); return; }
    if (!ok('a2smp', 0.12)) return;
    var y = Y(), s = sp(p && p.x, p && p.y), t = y.now();
    y.tone({ t: t, type: 'sine', freq: 1400, freqEnd: 2200, dur: 0.12, peak: 0.09 * s.gain + 0.03, pan: s.pan });   // 유리병 퐁
    y.tone({ t: t + 0.07, type: 'triangle', freq: 2600, dur: 0.1, peak: 0.05 * s.gain + 0.02, pan: s.pan, verb: 0.3 });
  }
  function loot(p) {
    if (p && /^n\d+$/.test(p.id)) { pickupNote(); return; }
    if (!ok('a2crate', 0.2)) return;
    var y = Y(), t = y.now();
    if (p && p.part) {     // 송신기 부품: 전자음 삐빅
      y.tone({ t: t, type: 'square', freq: 990, dur: 0.06, peak: 0.06 });
      y.tone({ t: t + 0.09, type: 'square', freq: 1480, dur: 0.08, peak: 0.06 });
      y.noise({ t: t + 0.2, dur: 0.2, peak: 0.05, type: 'bandpass', freq: 2200 });
      return;
    }
    y.noise({ t: t, dur: 0.08, peak: 0.3, type: 'lowpass', freq: 600 });         // 뚜껑 덜컥
    y.tone({ t: t, type: 'sine', freq: 140, freqEnd: 70, dur: 0.12, peak: 0.2 });
    y.noise({ t: t + 0.08, dur: 0.18, peak: 0.12, type: 'bandpass', freq: 1400, q: 1.5 });   // 나무 끼익
    y.chime([784, 988, 1319], 0.07, 0.08, 'triangle');
  }
  function tunnel() {
    if (!ok('a2tun', 0.5)) return;
    var y = Y(), t = y.now();
    y.noise({ t: t, dur: 1.2, peak: 0.35, attack: 0.08, type: 'lowpass', freq: 260, freqEnd: 90 });   // 우르르
    for (var i = 0; i < 6; i++) y.noise({ t: t + 0.15 + i * 0.13, dur: 0.07, peak: 0.12, type: 'bandpass', freq: 700 + (i % 3) * 400, q: 2 });   // 돌 굴러감
    y.tone({ t: t + 1.1, type: 'sine', freq: 70, freqEnd: 40, dur: 0.5, peak: 0.2, verb: 0.5 });
  }
  function labBuild() {
    if (!ok('a2lab', 0.5)) return;
    var y = Y(), t = y.now();
    for (var i = 0; i < 4; i++) {   // 망치 뚝딱
      y.noise({ t: t + i * 0.16, dur: 0.05, peak: 0.25, type: 'bandpass', freq: 1800, q: 3 });
      y.tone({ t: t + i * 0.16, type: 'sine', freq: 320, freqEnd: 180, dur: 0.06, peak: 0.12 });
    }
    y.tone({ t: t + 0.7, type: 'sawtooth', freq: 140, freqEnd: 420, dur: 0.45, peak: 0.05, filter: { type: 'lowpass', freq: 1800 } });   // 드릴
    y.chime([523, 659, 784, 1047], 0.1, 0.09, 'triangle');
  }
  // 「야근이다!」: 4음절 — 모음 필터(야·그·니·다) + 낮은 톱니 목소리 + 끝을 올려 외침
  var VOW = [[800, 1200], [450, 1600], [300, 2300], [750, 1150]];
  function overtime(p) {
    if (!ok('a2ot', 2)) return;
    var y = Y(), s = sp(p && p.x, p && p.y), t = y.now(), g = 0.22 * s.gain + 0.05;
    for (var i = 0; i < 4; i++) {
      var st = t + i * 0.17, dur = i === 3 ? 0.32 : 0.13, f0 = 120 + i * 6 + (i === 3 ? 30 : 0);
      for (var k = 0; k < 2; k++) y.tone({ t: st, type: 'sawtooth', freq: f0, freqEnd: i === 3 ? f0 * 1.25 : f0 * 0.95, dur: dur, peak: g * (k ? 0.6 : 1), pan: s.pan, filter: { type: 'bandpass', freq: VOW[i][k], q: 5 }, verb: 0.25 });
      if (i === 0 || i === 3) y.noise({ t: st, dur: 0.03, peak: g * 0.4, type: 'bandpass', freq: 3000, pan: s.pan });
    }
    y.tone({ t: t + 0.75, type: 'sine', freq: 90, freqEnd: 60, dur: 0.4, peak: 0.12 * s.gain, verb: 0.5 });
  }
  function dart(p) { if (!ok('a2dart', 0.2)) return; var y = Y(), s = sp(p && p.x, p && p.y); y.noise({ dur: 0.12, peak: 0.12 * s.gain, type: 'bandpass', freq: 2600, freqEnd: 900, q: 2, pan: s.pan }); }
  function bomb(p) { if (!ok('a2can', 0.3)) return; var y = Y(), s = sp(p && p.x0, p && p.y0); y.tone({ type: 'sine', freq: 900, freqEnd: 300, dur: 0.6, peak: 0.06 * s.gain, pan: s.pan }); }
  function alarm() {
    if (!ok('a2alarm', 2)) return;
    var y = Y(), t = y.now();
    for (var i = 0; i < 3; i++) y.tone({ t: t + i * 0.45, type: 'square', freq: 660, freqEnd: 990, dur: 0.38, peak: 0.06, filter: { type: 'lowpass', freq: 2500 } });
  }
  function tower() {
    if (!ok('a2tower', 1)) return;
    var y = Y(), t = y.now();
    y.noise({ t: t, dur: 0.5, peak: 0.08, type: 'bandpass', freq: 2000 });
    y.tone({ t: t + 0.2, type: 'sine', freq: 300, freqEnd: 1200, dur: 0.8, peak: 0.06, vib: { rate: 7, depth: 12 } });
    y.chime([523, 659, 784, 1047, 1319], 0.12, 0.1, 'triangle');
  }
  function zzz(p) { if (!ok('a2zzz', 0.25)) return; var y = Y(), s = sp(p && p.x, p && p.y); y.tone({ type: 'sine', freq: 660, freqEnd: 330, dur: 0.35, peak: 0.07 * s.gain + 0.02, pan: s.pan, vib: { rate: 5, depth: 20 } }); }
  function heliIn() {
    if (!ok('a2heli', 3)) return;
    var y = Y(); y.tone({ type: 'sawtooth', freq: 220, freqEnd: 440, dur: 1.2, peak: 0.05, filter: { type: 'lowpass', freq: 900 } });
  }
  // 회전날개: 헬기가 살아 있는 동안 0.1초마다 '툭툭' 낮은 잡음(빠르게 반복 → 두두두). 거리·좌우 반영
  var rotorT = 0;
  function rotorTick() {
    var y = Y(); if (!y || !y.running()) return;
    var S = DD.State, zs = (S && S.zombies) || [], h = null;
    for (var i = 0; i < zs.length; i++) if (zs[i].fly && zs[i].state !== 'dying') { h = zs[i]; break; }
    if (!h || (S.floor | 0) < 0 || S.state !== 'night') return;
    var s = y.spatial(h.x, h.y, 40), t = y.now();
    if (s.gain <= 0.01) return;
    for (var k = 0; k < 2; k++) y.noise({ t: t + k * 0.05, dur: 0.035, peak: 0.16 * s.gain, attack: 0.004, type: 'lowpass', freq: 320 + 200 * s.gain, pan: s.pan });
    rotorT++;
    if (rotorT % 6 === 0) y.tone({ type: 'sawtooth', freq: 55, dur: 0.5, peak: 0.03 * s.gain, filter: { type: 'lowpass', freq: 200 }, pan: s.pan });
  }

  function init() {
    var Au = A(); if (!Au || !Au.register) return;
    Au.register('radio', function (n) { radio(n); });
    Au.register('pickup', pickupNote);
    Au.register('a2tower', tower);
    var B = DD.Bus; if (!B) return;
    B.on('act2:sample', sample);
    B.on('act2:loot', loot);
    B.on('act2:tunnel', tunnel);
    B.on('act2:lab', labBuild);
    B.on('act2:overtime', overtime);
    B.on('act2:dart', dart);
    B.on('act2:heliBomb', bomb);
    B.on('act2:alarm', alarm);
    B.on('act2:tower', tower);
    B.on('act2:zzz', zzz);
    B.on('act2:heli', heliIn);
    setInterval(function () { try { rotorTick(); } catch (e) { } }, 100);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
