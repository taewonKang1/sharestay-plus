/* 좀비 하우스 3부 화면: 🚀 미사일 기지 창(공사·조립·부품·발사대), 표적 지도(마을 전체 — 건물을 눌러 쏨), 미사일 카메라 단추(건너뛰기·돌아가기),
 * ICBM 섬광, 3부 엔딩, 소리(audio.js 합성기). 상태·규칙은 js/act3.js. 휴대폰 가로(844×390 · 667×375)에 맞춤(css/act3.css).
 */
(function () {
  'use strict';
  var DD = window.DD = window.DD || {};
  function S() { return DD.State; }
  function X() { return DD.Act3; }
  function mk(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
  function fmt(n) { return Math.floor(n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ','); }
  function tapOn(el, fn) {
    var t0 = 0;
    el.addEventListener('touchend', function (e) { e.preventDefault(); e.stopPropagation(); t0 = Date.now(); fn(e); });
    el.addEventListener('click', function (e) { e.stopPropagation(); if (Date.now() - t0 > 400) fn(e); });
  }
  function say(r) { if (!r) return; DD.Bus.emit('toast', { text: r.ok ? '✅ ' + (r.msg || '완료') : '⚠ ' + (r.reason || '할 수 없어요'), duration: 2200 }); if (r.ok) snd('ok'); else snd('no'); }
  // 창에 닿은 터치·마우스는 창 안 단추가 먼저 받고, 창 밖(게임 조작)으로는 안 넘어감
  function guard(el) {
    ['touchstart', 'touchmove', 'touchend', 'mousedown', 'mouseup', 'pointerdown', 'wheel'].forEach(function (ev) {
      el.addEventListener(ev, function (e) { e.stopPropagation(); }, ev === 'touchmove' ? { passive: true } : false);
    });
  }
  function unlock() { if (document.exitPointerLock) { try { document.exitPointerLock(); } catch (e) { } } }

  // ---------------------------------------------------------------- 🚀 미사일 기지 창
  var panel = null, tab = 'build', key = '';
  function ensure() {
    if (panel) return panel;
    panel = mk('div', ''); panel.id = 'a3-panel';
    panel.innerHTML = '<div class="a3-card"><div class="a3-hd"><b>🚀 미사일 기지</b><span class="a3-coins"></span><span class="a3-tabs"></span><button class="btn a3-x" type="button">닫기</button></div><div class="a3-goal"></div><div class="a3-body"></div></div>';
    document.body.appendChild(panel); guard(panel);
    tapOn(panel.querySelector('.a3-x'), close);
    panel.addEventListener('click', function (e) { if (e.target === panel) close(); });
    var tabs = panel.querySelector('.a3-tabs');
    [['build', '🏗 공사'], ['asm', '🛠 조립'], ['parts', '🧰 부품'], ['fire', '🎯 발사']].forEach(function (t) {
      var b = mk('button', 'btn a3-tab', t[1]); b.setAttribute('data-t', t[0]);
      tapOn(b, function () { tab = t[0]; key = ''; render(); });
      tabs.appendChild(b);
    });
    panel.querySelector('.a3-body').addEventListener('click', onBody);
    return panel;
  }
  function onBody(e) {
    var b = e.target && e.target.closest ? e.target.closest('[data-a3]') : null;
    if (!b || b.disabled) return;
    var what = b.getAttribute('data-a3'), arg = b.getAttribute('data-arg');
    if (what === 'map') { openTarget(arg); return; }
    say(X().act(what, arg)); key = ''; render();
  }
  function open(t) {
    if (!X() || !X().active()) return;
    var st = S().state; if (st !== 'day' && st !== 'night') return;
    if (t) tab = t;
    ensure().classList.add('on'); key = ''; render(); unlock();
  }
  // 창을 닫고 게임으로 돌아오면 PC 는 마우스를 다시 고정(시점 조작) — 다른 창이 남아 있으면 그대로
  function relock() {
    setTimeout(function () {
      var st = S().state;
      if ((st === 'day' || st === 'night') && !isOpen() && !(tp && tp.classList.contains('on')) && DD.UI && DD.UI.pointerLock && !(DD.UI.floatOpen && DD.UI.floatOpen())) DD.UI.pointerLock(true);
    }, 30);
  }
  function close() { if (panel && panel.classList.contains('on')) { panel.classList.remove('on'); relock(); } }
  function isOpen() { return !!(panel && panel.classList.contains('on')); }
  function btn(label, what, arg, ok, cls) { var b = mk('button', 'btn ' + (ok ? (cls || 'yellow') : 'ghost'), label); b.setAttribute('data-a3', what); if (arg != null) b.setAttribute('data-arg', arg); if (!ok) b.disabled = true; return b; }
  function row(icon, name, desc, extra, btns, cls) {
    var c = mk('div', 'a3-row' + (cls ? ' ' + cls : ''));
    c.appendChild(mk('div', 'ic', icon));
    var t = mk('div', 'tx'); t.appendChild(mk('div', 'nm', name)); if (desc) t.appendChild(mk('div', 'ds', desc)); if (extra) t.appendChild(mk('div', 'pr', extra));
    c.appendChild(t);
    var a = mk('div', 'act'); (btns || []).forEach(function (b) { a.appendChild(b); }); c.appendChild(a);
    return c;
  }
  function partsLine(need) { var P = X().PARTS, out = []; for (var k in need) out.push(P[k].icon + need[k]); return out.join(' '); }
  function render() {
    if (!isOpen()) return;
    var A = X(), a = A.state(); if (!a) { close(); return; }
    var s = S(), night = s.phase === 'night', coins = s.coins || 0;
    var k = tab + '|' + A.uiKey() + '|' + coins + '|' + s.phase + '|' + (DD.Roof && DD.Roof.uiKey ? DD.Roof.uiKey() : '');
    if (k === key) return; key = k;
    panel.querySelector('.a3-coins').textContent = '🪙 ' + fmt(coins);
    panel.querySelector('.a3-goal').textContent = '🎯 ' + A.goal();
    [].forEach.call(panel.querySelectorAll('.a3-tab'), function (b) { b.classList.toggle('on', b.getAttribute('data-t') === tab); });
    var body = panel.querySelector('.a3-body'), sc = body.scrollTop;
    body.innerHTML = '';
    var P = A.PARTS, i;
    // 부품 띠(어느 탭이든 맨 위)
    var bar = mk('div', 'a3-bar');
    A.PK.forEach(function (pk) { var sp = mk('span', P[pk].icbm ? 'icbm' : '', P[pk].icon + ' ' + P[pk].name + ' ' + a.parts[pk]); bar.appendChild(sp); });
    body.appendChild(bar);
    if (tab === 'build') {
      body.appendChild(mk('div', 'a3-sec', '⬇ 지하 2층 미사일 연구소 (' + a.lab + '/' + A.LAB.length + ')' + (night ? ' · 🌙 밤엔 공사 못 해요' : '')));
      for (i = 0; i < A.LAB.length; i++) {
        var L = A.LAB[i], pr = A.price(L.price), done = a.lab > i, next = a.lab === i;
        body.appendChild(row(L.icon, L.name + (done ? ' ✅' : ''), L.desc, done ? '' : '🪙 ' + fmt(pr), done ? [] : [btn(next ? '공사' : '잠김', 'lab', null, next && !night && coins >= pr)], done ? 'done' : next ? 'rec' : 'lock'));
      }
      body.appendChild(mk('div', 'a3-sec', '🏙️ 옥상 발사대 (' + a.rail + '/' + A.RAIL.length + ')' + (A.roofOpen() ? '' : ' · 먼저 집 관리 › 🏙️ 옥상 뚜껑 공사')));
      for (i = 0; i < A.RAIL.length; i++) {
        var R = A.RAIL[i], pr2 = A.price(R.price), dn = a.rail > i, nx = a.rail === i, okR = nx && !night && coins >= pr2 && A.roofOpen() && !(i >= 2 && a.lab < 4);
        body.appendChild(row(R.icon, R.name + (dn ? ' ✅' : ''), R.desc + (i >= 2 ? ' · ICBM 격납고 필요' : ''), dn ? '' : '🪙 ' + fmt(pr2), dn ? [] : [btn(nx ? '건설' : '잠김', 'rail', null, okR)], dn ? 'done' : nx ? 'rec' : 'lock'));
      }
    } else if (tab === 'asm') {
      body.appendChild(mk('div', 'a3-sec', '🛠 조립대 — 부품 + 조립비 → 미사일 (보관 무제한)'));
      A.MIS.forEach(function (M) {
        var why = A.canBuild(M), have = a.mis[M.id];
        body.appendChild(row(M.icon, M.name + (have ? ' · 보유 ' + have : ''), M.desc, partsLine(M.need) + ' + 🪙' + fmt(A.price(M.fee)) + (why ? ' — ' + why : ''), [btn('조립', 'asm', M.id, !why)], a.lab < M.lab ? 'lock' : ''));
      });
    } else if (tab === 'parts') {
      body.appendChild(mk('div', 'a3-sec', '🧰 부품은 밖에서 모으면 공짜 — 무너진 건물 잔해 더미 · 마을 길가 보급 상자(아침마다 3개) · 부품 운반 좀비 · 옥상 보급 상자 · 둥지 여왕'));
      A.PK.forEach(function (pk) {
        var p = P[pk], c1 = A.price(p.buy);
        body.appendChild(row(p.icon, p.name + ' · 보유 ' + a.parts[pk], p.desc, '고물상 무전: 🪙' + fmt(c1) + ' / 개', [btn('+1', 'buy', pk + ':1', coins >= c1, 'ghost coin'), btn('+5', 'buy', pk + ':5', coins >= c1 * 5, 'ghost coin')]));
      });
    } else {
      body.appendChild(mk('div', 'a3-sec', a.rail ? '🎯 마을 지도에서 건물(둥지 = 빨강)을 누르고 발사 — 옥상 발사대 앞에서 E 로도 열려요' : '🎯 옥상 발사대가 먼저 필요해요 (🏗 공사 탭)'));
      var tot = 0; A.MIS.forEach(function (M) { tot += a.mis[M.id]; });
      body.appendChild(row('🗺', '표적 지도 열기', '남은 둥지 ' + A.remaining() + '/' + a.nests.length + (a.factory ? '' : ' · 강 건너 공장(ICBM 만)'), a.cd > 0 ? '재장전 ' + Math.ceil(a.cd) + '초' : '', [btn('지도', 'map', null, !!a.rail && tot > 0)], 'rec'));
      body.appendChild(row('🎥', '미사일 따라가기 ' + (a.follow ? '켬' : '끔'), '쏘면 카메라가 미사일을 따라가요(화면을 누르면 돌아옴) · ICBM 은 늘 연출', '', [btn(a.follow ? '끄기' : '켜기', 'follow', null, true, 'ghost')]));
      body.appendChild(mk('div', 'a3-sec', '📊 쏜 미사일 ' + a.stats.fired + ' · 무너뜨린 건물 ' + a.stats.bld + ' · 미사일로 잡은 좀비 ' + a.stats.kills));
    }
    body.scrollTop = sc;
  }

  // ---------------------------------------------------------------- 표적 지도
  var tp = null, sel = null, pickM = null, K = 3;
  function ensureT() {
    if (tp) return tp;
    tp = mk('div', ''); tp.id = 'a3-target';
    tp.innerHTML = '<div class="a3t-card"><div class="a3t-hd"><b>🎯 표적 지도</b><span class="a3t-cd"></span><button class="btn a3t-x" type="button">닫기</button></div>' +
      '<div class="a3t-body"><div class="a3t-cvw"><canvas class="a3t-cv"></canvas></div><div class="a3t-side"><div class="a3t-sel">건물을 누르세요</div><div class="a3t-mis"></div><button class="btn red a3t-go" type="button">🚀 발사</button></div></div></div>';
    document.body.appendChild(tp); guard(tp);
    tp.addEventListener('click', function (e) { if (e.target === tp) closeTarget(); });
    tapOn(tp.querySelector('.a3t-x'), closeTarget);
    tapOn(tp.querySelector('.a3t-go'), fireSel);
    var cv = tp.querySelector('.a3t-cv');
    var pick = function (cx, cy) {
      var r = cv.getBoundingClientRect(), b = bounds(); if (!b) return;
      var x = b.x0 + (cx - r.left) / r.width * b.w, y = b.y0 + (cy - r.top) / r.height * b.h;
      try { choose(x, y); } catch (er) { sel = null; if (window.console) console.warn('act3 표적 고르기', er); }
      if (sel) snd('pick');
      sideUI(true); draw();
    };
    cv.addEventListener('click', function (e) { pick(e.clientX, e.clientY); });
    cv.addEventListener('touchend', function (e) { if (e.changedTouches && e.changedTouches.length === 1) { e.preventDefault(); pick(e.changedTouches[0].clientX, e.changedTouches[0].clientY); } }, { passive: false });
    var misBox = tp.querySelector('.a3t-mis'), misT = 0;
    var misPick = function (e) {
      var g = e.target && e.target.closest ? e.target.closest('[data-asm]') : null;
      if (g) { closeTarget(); open('asm'); return; }
      var b = e.target && e.target.closest ? e.target.closest('[data-m]') : null; if (!b) return;
      var id = b.getAttribute('data-m'), A = X(), a = A.state(), M = A.MIS.filter(function (q) { return q.id === id; })[0];
      if (M && !(a.mis[id] > 0)) {
        var need = [];
        if (a.lab < M.lab) need.push('🏗 공사 탭 연구소 ' + M.lab + '단계');
        if (a.rail < M.rail) need.push('🏗 옥상 발사대 ' + M.rail + '단계');
        need.push('🛠 조립 탭에서 조립');
        say({ ok: false, reason: M.name.replace(/ 「.*/, '') + ' 0발 — ' + need.join(' → ') }); return;
      }
      pickM = id; snd('pick'); sideUI(true); draw();
    };
    misBox.addEventListener('touchend', function (e) { misT = Date.now(); e.preventDefault(); misPick(e); });
    misBox.addEventListener('click', function (e) { if (Date.now() - misT > 400) misPick(e); });
    return tp;
  }
  function bounds() { var w = DD.World; return w && w.ready && w.bounds ? w.bounds() : null; }
  function choose(x, y) {
    var w = DD.World, F = X().FACTORY, R = F.rect;
    if (x >= R[0] - 2 && x <= R[2] + 2 && y >= R[1] - 2 && y <= R[3] + 2) { sel = { factory: true, x: F.cx, y: F.cy, label: F.name }; if (X().state().mis.icbm) pickM = 'icbm'; return; }
    var bid = w.buildingAt ? w.buildingAt(x, y) : null, b = bid ? w.building(bid) : null;
    if (!b) { var best = null, bd = 3; w.buildings().forEach(function (q) { if (q.state === 'ruined') return; var R2 = q.rect, nx = Math.max(R2[0], Math.min(R2[2] + 1, x)), ny = Math.max(R2[1], Math.min(R2[3] + 1, y)), d = Math.hypot(nx - x, ny - y); if (d < bd) { bd = d; best = q; } }); b = best; }
    var d = w.districtAt ? w.districtAt(x, y) : null;
    if (b) sel = { bid: b.id, x: b.cx, y: b.cy, label: (X().isNest(b.id) ? '🔴 둥지 ' : '') + X().bname(b) + ' (' + b.floors + '층 · 체력 ' + fmt(b.hp) + '/' + fmt(b.maxHp) + ')', district: b.district };
    else sel = { x: x, y: y, label: (d ? d.name + ' ' : '') + '빈 땅 (' + Math.round(x) + ', ' + Math.round(y) + ')', district: d ? d.id : null };
  }
  function openTarget(pre) {
    if (!X() || !X().active()) return;
    if (!bounds()) { DD.Bus.emit('toast', { text: '⚠ 마을 지도가 아직 없어요', duration: 1800 }); return; }
    ensureT().classList.add('on'); close(); unlock();
    var a = X().state();
    if (!pickM || !a.mis[pickM]) { pickM = null; X().MIS.forEach(function (M) { if (!pickM && a.mis[M.id] > 0 && a.rail >= M.rail) pickM = M.id; }); }
    sideUI(); draw();
  }
  function closeTarget() { if (tp && tp.classList.contains('on')) { tp.classList.remove('on'); relock(); } }
  var misKey = '';
  function sideUI(force) {
    var A = X(), a = A.state(), box = tp.querySelector('.a3t-mis');
    var mk2 = pickM + '|' + a.rail + '|' + A.MIS.map(function (M) { return a.mis[M.id] || 0; }).join(',');
    if (force || mk2 !== misKey || !box.children.length) { misKey = mk2; box.innerHTML = '';
    box.appendChild(mk('div', 'a3t-empty', '① 미사일 고르기 ↓  ② 지도에서 건물 누르기  ③ 🚀 발사'));
    var any = false;
    A.MIS.forEach(function (M) {   // 6종 모두 보임 — 0발은 회색(누르면 조립 안내)
      var n = a.mis[M.id] || 0; if (n > 0) any = true;
      var b = mk('button', 'btn a3t-m' + (pickM === M.id ? ' on' : '') + (n <= 0 || a.rail < M.rail ? ' lock' : ''), M.icon + ' ' + M.name.replace(/ 「.*/, '') + (n > 0 ? ' ×' + n : ' · 0발'));
      b.setAttribute('data-m', M.id); box.appendChild(b);
    });
    if (!any) { var g = mk('button', 'btn yellow a3t-m', '🛠 미사일 조립하러 가기'); g.setAttribute('data-asm', '1'); box.appendChild(g); }
    }
    var why = pickM ? A.fireCheck(pickM, sel) : '미사일을 고르세요';
    tp.querySelector('.a3t-sel').textContent = sel ? '🎯 ' + sel.label + (pickM === 'icbm' && !sel.factory && sel.district && DD.World.district ? ' → 구역 「' + (DD.World.district(sel.district) || {}).name + '」 통째로' : '') : '건물을 누르세요 (빨강 = 둥지)';
    var go = tp.querySelector('.a3t-go');
    go.classList.toggle('no', !!why); var gt = why ? '⚠ ' + why : '🚀 발사!'; if (go.textContent !== gt) go.textContent = gt;
    tp.querySelector('.a3t-cd').textContent = a.cd > 0 ? ' · 재장전 ' + Math.ceil(a.cd) + '초' : '';
  }
  function fireSel() {
    if (!pickM) { say({ ok: false, reason: '오른쪽에서 미사일을 고르세요' }); return; }
    if (!sel) { say({ ok: false, reason: '지도에서 건물을 먼저 누르세요' }); return; }
    var r = X().fire(pickM, sel);
    say(r);
    if (r && r.ok) { closeTarget(); snd('launch', pickM); }
    else sideUI();
  }
  function draw() {
    if (!tp || !tp.classList.contains('on')) return;
    var b = bounds(), cv = tp.querySelector('.a3t-cv'), w = DD.World; if (!b) return;
    cv.width = b.w * K; cv.height = b.h * K;
    var box = cv.parentNode, bw = box.clientWidth, bh = box.clientHeight;   // 지도 칸 안에 통째로 맞춤(목록 칸을 밀어내지 않게)
    if (bw > 20 && bh > 20) { var f = Math.min(bw / b.w, bh / b.h); cv.style.width = Math.floor(b.w * f) + 'px'; cv.style.height = Math.floor(b.h * f) + 'px'; cv.style.margin = '0 auto'; }
    var g = cv.getContext('2d');
    g.imageSmoothingEnabled = false;
    g.fillStyle = '#0d120c'; g.fillRect(0, 0, cv.width, cv.height);
    var mb = w.minimapBase && w.minimapBase(); if (mb) g.drawImage(mb, 0, 0, b.w * K, b.h * K);
    var P = function (x, y) { return [(x - b.x0) * K, (y - b.y0) * K]; };
    // 집
    var h = P(0, 0); g.fillStyle = '#e8d9b8'; g.fillRect(h[0] + 12 * K, h[1] + 12 * K, 8 * K, 8 * K);
    g.strokeStyle = 'rgba(124,255,154,.6)'; g.lineWidth = 2; g.strokeRect(h[0] - 10 * K, h[1] - 10 * K, 52 * K, 52 * K);
    // 건물
    var A = X(), a = A.state();
    w.buildings().forEach(function (q) {
      var R = q.rect, p = P(R[0], R[1]), ww = (R[2] - R[0] + 1) * K, hh = (R[3] - R[1] + 1) * K, nest = A.isNest(q.id);
      if (q.state === 'ruined') { g.fillStyle = 'rgba(90,80,70,.85)'; g.fillRect(p[0], p[1], ww, hh); return; }
      g.fillStyle = nest ? 'rgba(255,60,60,.55)' : 'rgba(200,190,170,.35)'; g.fillRect(p[0], p[1], ww, hh);
      g.strokeStyle = nest ? '#ff4040' : '#c8bca8'; g.lineWidth = nest ? 3 : 1; g.strokeRect(p[0] + 0.5, p[1] + 0.5, ww - 1, hh - 1);
      if (q.state === 'damaged') { g.fillStyle = '#ffd23f'; g.fillRect(p[0], p[1] + hh - 4, ww * q.hp / q.maxHp, 4); }
    });
    // 공장
    var F = A.FACTORY, fp = P(F.rect[0], F.rect[1]);
    g.fillStyle = a.factory ? 'rgba(90,80,70,.85)' : 'rgba(180,90,255,.55)'; g.fillRect(fp[0], fp[1], (F.rect[2] - F.rect[0] + 1) * K, (F.rect[3] - F.rect[1] + 1) * K);
    g.font = 'bold ' + (5 * K) + 'px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#fff';
    g.fillText(a.factory ? '공장 잔해' : '🏭 한빛제약 공장', fp[0] + (F.rect[2] - F.rect[0]) * K / 2, fp[1] + (F.rect[3] - F.rect[1]) * K / 2);
    // 잔해 더미·상자
    a.salv.concat(a.crates).forEach(function (q) { var p = P(q.x, q.y); g.fillStyle = '#ff9a1a'; g.fillRect(p[0] - 4, p[1] - 4, 8, 8); });
    // 선택 + 반경
    if (sel) {
      var M = pickM ? A.MIS.filter(function (m) { return m.id === pickM; })[0] : null, sp = P(sel.x, sel.y);
      g.strokeStyle = '#ffffff'; g.lineWidth = 3;
      g.beginPath(); g.arc(sp[0], sp[1], Math.max(6, (M ? Math.max(M.r, M.br) : 4) * K), 0, 6.283); g.stroke();
      g.beginPath(); g.moveTo(sp[0] - 12, sp[1]); g.lineTo(sp[0] + 12, sp[1]); g.moveTo(sp[0], sp[1] - 12); g.lineTo(sp[0], sp[1] + 12); g.stroke();
      if (M && M.id === 'icbm' && sel.district && w.district) { var d = w.district(sel.district); if (d) (d.rects || []).forEach(function (r) { var q0 = P(r[0], r[1]); g.strokeStyle = '#ffd23f'; g.lineWidth = 3; g.strokeRect(q0[0], q0[1], (r[2] - r[0] + 1) * K, (r[3] - r[1] + 1) * K); }); }
    }
    sideUI();
  }

  // ---------------------------------------------------------------- 미사일 카메라 단추 · 섬광 · 무전
  var camBtn = null, flashEl = null, hudBtn = null;
  function ensureCam() {
    if (camBtn) return camBtn;
    camBtn = mk('button', 'btn a3-cam', '⏭ 돌아가기'); camBtn.id = 'a3-cam';
    tapOn(camBtn, function () { if (X().skipIcbm()) return; DD.Bus.emit('act3:camoff'); });
    document.body.appendChild(camBtn);
    return camBtn;
  }
  function onCam(p) {
    var b = ensureCam();
    b.classList.toggle('on', !!(p && p.on));
    var was = document.body.classList.contains('a3cam');
    document.body.classList.toggle('a3cam', !!(p && p.on));   // 미사일 카메라 중엔 HUD(좀비 방향·웨이브 안내)·알림·🚀 숨김
    if (was && !(p && p.on) && DD.UI && DD.UI.flushToasts) DD.UI.flushToasts();
    b.textContent = p && p.icbm ? '⏭ 건너뛰기' : '⏭ 돌아가기';
  }
  function flash(p) {
    if (!flashEl) { flashEl = mk('div', ''); flashEl.id = 'a3-flash'; document.body.appendChild(flashEl); }
    flashEl.classList.remove('on'); void flashEl.offsetWidth; flashEl.classList.add('on');
    snd('icbm');
  }
  function ensureHud() {
    if (hudBtn) return hudBtn;
    hudBtn = mk('button', 'a3-hudbtn', '🚀'); hudBtn.id = 'btn-act3'; hudBtn.title = '미사일 기지 (V)';
    tapOn(hudBtn, function () { if (isOpen()) close(); else open(); });
    document.body.appendChild(hudBtn);   // 위 막대에 넣으면 가로 폰에서 날짜 상자가 ⏸ 뒤로 밀림 → 오른쪽 단추 무리 옆(계단 단추 왼쪽)
    return hudBtn;
  }
  function tick() {
    var on = !!(X() && X().active()), st = S().state, play = st === 'day' || st === 'night';
    var hb = ensureHud();
    hb.style.display = on && play ? '' : 'none';   // 상점·집 관리 화면 위에는 안 띄움(겹침)
    var gl = document.getElementById('a2-goal'); if (gl && gl.classList.contains('a3') !== on) gl.classList.toggle('a3', on);
    if (!on) { close(); closeTarget(); return; }
    if (!play) { close(); closeTarget(); }
    render();
    if (tp && tp.classList.contains('on')) sideUI();
  }

  // ---------------------------------------------------------------- 3부 엔딩
  var endEl = null, prevState = 'day';
  function showEnding() {
    var s = S(), a = X().state();
    if (!endEl) {
      endEl = mk('div', 'screen dim'); endEl.id = 'a3-ending';
      var p = mk('div', 'panel2');
      p.appendChild(mk('div', 'logo', '☄ 새벽별이 떴어요'));
      p.appendChild(mk('div', 'sub a3e-sub', '마을의 둥지가 모두 무너지고, 강 건너 한빛제약 공장 굴뚝이 멈췄어요. 「새벽별」의 불꽃이 하늘을 덮고, 백신 안개가 한빛시까지 내려앉았어요. 사흘 만에, 한기선 회장도 회의 도중 곯아떨어졌대요.'));
      p.appendChild(mk('div', 'stats a3e-stats', ''));
      p.appendChild(mk('div', 'a2e-next', '♾ 무한 모드: 둥지 없는 떠돌이 무리가 계속 와요. 남은 미사일로 마을을 지켜요!'));
      var b = mk('button', 'btn green', '무한 모드 계속');
      tapOn(b, function () { endEl.classList.remove('show'); S().state = prevState === 'ending' ? 'day' : (prevState || 'day'); DD.Bus.emit('chapter:end', { act: 3, day: S().day }); });
      p.appendChild(b); endEl.appendChild(p); document.body.appendChild(endEl);
    }
    var stt = endEl.querySelector('.a3e-stats'); stt.innerHTML = '';
    [['📅 버틴 날', s.day + '일'], ['🚀 쏜 미사일', a.stats.fired + '발'], ['🏚 무너뜨린 건물', a.stats.bld + '채'], ['💀 미사일로 잡은 좀비', fmt(a.stats.kills)], ['👑 둥지 여왕', a.queen + '번']].forEach(function (r) {
      var d = mk('div', ''); d.appendChild(mk('b', '', r[1])); d.appendChild(mk('span', '', ' ' + r[0])); stt.appendChild(d);
    });
    close(); closeTarget();
    endEl.classList.add('show'); prevState = s.state; s.state = 'ending'; unlock();
    snd('end');
  }

  // ---------------------------------------------------------------- 소리(합성기, 파일 없음)
  function Y() { return DD.Audio && DD.Audio.synth; }
  function snd(kind, id) {
    var y = Y(); if (!y || !y.running || !y.running()) return;
    var t = y.now();
    try {
      if (kind === 'ok') { if (y.canPlay('a3ok', 0.15)) y.chime([660, 880], 0.06, 0.06, 'triangle'); }
      else if (kind === 'no') { if (y.canPlay('a3no', 0.2)) y.tone({ t: t, type: 'square', freq: 220, freqEnd: 180, dur: 0.12, peak: 0.04 }); }
      else if (kind === 'launch') {
        if (!y.canPlay('a3launch', 0.3)) return;
        var big = id === 'icbm' ? 2.6 : id === 'bunker' || id === 'thermo' || id === 'cluster' ? 1.4 : 1, ic = id === 'icbm';
        // 김 빼기(칙—) → 점화(쾅) → 굉음(낮게 오래) + 땅울림 + 타닥타닥 + 멀어지는 쉬익
        y.noise({ t: t, dur: 0.5 * big, peak: 0.09, attack: 0.02, type: 'highpass', freq: 3800, freqEnd: 1800 });
        y.noise({ t: t + 0.05, dur: 0.45, peak: 0.34, type: 'lowpass', freq: 2600, freqEnd: 300, verb: 0.4 });
        y.tone({ t: t + 0.05, type: 'sine', freq: 75, freqEnd: 28, dur: 0.7 * big, peak: 0.32 });
        y.noise({ t: t + 0.08, dur: 2.0 * big, peak: 0.26, attack: 0.18, type: 'lowpass', freq: 800, freqEnd: 180, q: 0.6, verb: 0.5 });
        y.tone({ t: t + 0.1, type: 'sawtooth', freq: 46, freqEnd: 30, dur: 2.4 * big, peak: ic ? 0.26 : 0.14, attack: 0.25, filter: { type: 'lowpass', freq: 170, q: 0.7 } });
        y.tone({ t: t + 0.1, type: 'sawtooth', freq: 110, freqEnd: 360 * Math.min(big, 1.6), dur: 1.1 * big, peak: 0.04, filter: { type: 'lowpass', freq: 1300, q: 0.8 } });
        for (var c = 0; c < (ic ? 14 : 6); c++) y.noise({ t: t + 0.15 + Math.random() * 1.2 * big, dur: 0.04, peak: 0.06, type: 'bandpass', freq: 900 + Math.random() * 1800, q: 2.5 });
        if (ic) { y.noise({ t: t + 0.3, dur: 5.5, peak: 0.22, attack: 0.6, type: 'lowpass', freq: 420, freqEnd: 90, verb: 0.6 }); y.tone({ t: t + 0.2, type: 'sine', freq: 34, freqEnd: 22, dur: 5.5, peak: 0.3, attack: 0.5 }); }
        if (id === 'cruise') y.tone({ t: t + 0.5, type: 'triangle', freq: 900, freqEnd: 700, dur: 1.4, peak: 0.03 });
      } else if (kind === 'boom') {
        var s = id && id.s ? id.s : { gain: 1, pan: 0 }, k = id && id.k || 1, g = 0.4 + s.gain * 0.6;
        // 터지는 소리(딱) + 몸통(쾅) + 저음(웅) + 길게 남는 땅울림 + 떨어지는 파편
        y.noise({ t: t, dur: 0.07, peak: 0.22 * g * Math.min(1.4, k), type: 'bandpass', freq: 2400, q: 0.8, pan: s.pan });
        y.noise({ t: t, dur: 0.7 + k * 0.6, peak: Math.min(0.42, 0.15 * k) * g, type: 'lowpass', freq: 800 + 300 * k, freqEnd: 90, pan: s.pan, verb: 0.5 });
        y.tone({ t: t, type: 'sine', freq: 82, freqEnd: 24, dur: 0.7 + k * 0.6, peak: Math.min(0.5, 0.14 + 0.14 * k) * g, pan: s.pan });
        if (k >= 1) {
          y.noise({ t: t + 0.1, dur: 1.6 + k * 1.4, peak: 0.1 * k * g, attack: 0.25, type: 'lowpass', freq: 280, freqEnd: 50, pan: s.pan * 0.5, verb: 0.7 });
          y.tone({ t: t + 0.05, type: 'sawtooth', freq: 40, freqEnd: 22, dur: 1.2 + k, peak: 0.08 * k * g, attack: 0.1, filter: { type: 'lowpass', freq: 140 } });
          for (var j = 0; j < 3 + k * 2; j++) y.noise({ t: t + 0.35 + Math.random() * (0.8 + k * 0.5), dur: 0.05, peak: 0.04 * g, type: 'bandpass', freq: 400 + Math.random() * 900, q: 2, pan: s.pan });
        }
      } else if (kind === 'icbm') {
        y.noise({ t: t, dur: 0.12, peak: 0.4, type: 'bandpass', freq: 2000, q: 0.7 });
        y.noise({ t: t, dur: 4.5, peak: 0.36, type: 'lowpass', freq: 1300, freqEnd: 70, verb: 0.8 });
        y.tone({ t: t, type: 'sine', freq: 66, freqEnd: 20, dur: 4.2, peak: 0.34 });
        y.tone({ t: t + 0.1, type: 'sawtooth', freq: 36, freqEnd: 20, dur: 6, peak: 0.2, attack: 0.4, filter: { type: 'lowpass', freq: 120 } });
        y.noise({ t: t + 0.4, dur: 7, peak: 0.18, attack: 1.0, type: 'lowpass', freq: 240, freqEnd: 40, verb: 0.9 });
        for (var r = 0; r < 12; r++) y.noise({ t: t + 0.8 + Math.random() * 4, dur: 0.06, peak: 0.05, type: 'bandpass', freq: 300 + Math.random() * 800, q: 2 });
      } else if (kind === 'pick') { if (y.canPlay('a3pick', 0.15)) y.chime([784, 988, 1319], 0.05, 0.07, 'square'); }
      else if (kind === 'collapse') { var s2 = id || { gain: 1, pan: 0 }; y.noise({ t: t, dur: 1.6, peak: 0.12 * (0.3 + s2.gain), type: 'lowpass', freq: 500, freqEnd: 90, pan: s2.pan }); for (var i = 0; i < 5; i++) y.noise({ t: t + 0.15 + i * 0.2, dur: 0.12, peak: 0.05 * (0.3 + s2.gain), type: 'bandpass', freq: 300 + i * 90, q: 1.4, pan: s2.pan }); }
      else if (kind === 'end') y.chime([392, 523, 659, 784, 1047], 0.22, 0.08, 'triangle');
    } catch (e) { }
  }
  function sp(x, y2) { var y = Y(); return y && y.spatial && typeof x === 'number' ? y.spatial(x, y2, 90) : { gain: 1, pan: 0 }; }

  function init() {
    setInterval(tick, 400);
    window.addEventListener('resize', function () { setTimeout(draw, 60); });
    var B = DD.Bus; if (!B) return;
    B.on('act3:cam', onCam);
    B.on('act3:flash', flash);
    B.on('act3:boom', function (p) { if (p && p.id !== 'icbm') snd('boom', { s: sp(p.x, p.y), k: p.small ? 0.5 : p.id === 'thermo' ? 2.2 : p.id === 'bunker' ? 1.5 : 1 }); });
    B.on('world:ruin', function (p) { if (p) snd('collapse', sp(p.x, p.y)); setTimeout(draw, 50); });
    B.on('act3:pick', function () { snd('pick'); });
    B.on('game:reset', function () { close(); closeTarget(); onCam({ on: false }); });
    window.addEventListener('keydown', function (e) {
      if (e.code === 'KeyV' && !e.repeat && X() && X().active()) { var st = S().state; if (st === 'day' || st === 'night') { if (isOpen()) close(); else open(); } }
      if (e.code === 'Escape') { close(); closeTarget(); }
    });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();

  DD.Act3UI = { open: open, close: close, isOpen: isOpen, openTarget: openTarget, closeTarget: closeTarget, showEnding: showEnding, render: render };
})();
