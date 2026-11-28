/* 좀비 하우스 2부 화면: 집 관리 › 🧪 지하 연구소 탭, 아침 라디오 카드, 쪽지 카드, 목표 한 줄(HUD), 2부 엔딩.
 * 상태·규칙은 js/act2.js. 글은 짧게(2~4줄), 휴대폰 가로(844×390)에서 넘치지 않게(css/act2.css).
 */
(function () {
  'use strict';
  var DD = window.DD = window.DD || {};
  function $(id) { return document.getElementById(id); }
  function S() { return DD.State; }
  function A() { return DD.Act2; }
  function mk(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
  function fmt(n) { return Math.floor(n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ','); }

  // ---------------------------------------------------------------- 연구소 탭
  function card(icon, name, desc, price, why, btns, cls) {
    var c = mk('div', 'card a2' + (cls ? ' ' + cls : ''));
    c.appendChild(mk('div', 'ic', icon));
    var tx = mk('div', 'tx');
    tx.appendChild(mk('div', 'nm', name));
    if (desc) tx.appendChild(mk('div', 'ds', desc));
    if (price) tx.appendChild(mk('div', 'pr', price));
    if (why) tx.appendChild(mk('div', 'why', why));
    c.appendChild(tx);
    var a = mk('div', 'act');
    for (var i = 0; i < btns.length; i++) a.appendChild(btns[i]);
    c.appendChild(a);
    return c;
  }
  function sec(grid, text) { grid.appendChild(mk('div', 'sec a2sec', text)); }
  function renderLab(box, grid, h) {
    var X = A(), a = X && X.state();
    if (!a) { box.appendChild(mk('div', 'empty-msg', '2부가 아직 열리지 않았어요')); return; }
    var s = S(), night = s.phase === 'night', coins = s.coins || 0;
    var btn = function (label, ok, what, arg) { return h.actBtn(label, ok ? 'yellow' : 'ghost', 'act2', what, arg == null ? null : arg, !ok); };
    // 머리: 샘플·연구·목표
    var head = mk('div', 'a2head');
    head.appendChild(mk('b', '', '🧪 샘플 ' + a.samples + '개'));
    var cur = a.res.cur ? X.RESEARCH.filter(function (r) { return r.id === a.res.cur; })[0] : null;
    head.appendChild(mk('span', '', cur ? ' · 🔬 연구 중: ' + cur.name + '(내일 아침 완료)' : ' · 🔬 진행 중인 연구 없음'));
    head.appendChild(mk('div', 'a2goal', X.goal()));
    box.appendChild(head);
    if (night) box.appendChild(mk('div', 'sec', '🌙 밤에는 공사·연구를 시작할 수 없어요'));

    // 공사 단계
    sec(grid, '⛏ 연구소 공사 (' + a.lab + '/3)');
    var L = X.LAB[a.lab];
    if (L) {
      var okL = coins >= L.price && !night;
      grid.appendChild(card(L.icon, L.name, L.desc, '🪙 ' + fmt(L.price), coins < L.price ? '🪙 ' + fmt(L.price - coins) + ' 더 필요' : '', [btn('공사', okL, 'lab')], 'rec'));
    } else grid.appendChild(card('🏗', '연구소 공사 완료', '계단 · 연구 장비 · 격리 실험실', '', '', [h.actBtn('완료', 'ghost', 'none', 'lab', null, true)]));

    // 연구
    if (a.lab >= 2) {
      sec(grid, '🔬 연구 — 낮에 시작하면 다음 날 아침에 끝나요 (한 번에 하나)');
      for (var i = 0; i < X.RESEARCH.length; i++) {
        var R = X.RESEARCH[i], dn = !!a.res.done[R.id], going = a.res.cur === R.id, why = '';
        if (dn || going) { grid.appendChild(card(R.icon, R.name + (dn ? ' ✅' : ' ⏳'), R.desc, '', going ? '내일 아침 완료' : '', [h.actBtn(dn ? '완료' : '연구 중', 'ghost', 'none', R.id, null, true)], dn ? 'done' : '')); continue; }
        if (a.lab < R.t) why = '🔒 ' + X.LAB[R.t - 1].name + ' 뒤에 열려요';
        else if (R.need && !a.items[R.need]) why = '🔒 ' + X.ITEMS[R.need] + ' 필요';
        else if (a.res.cur) why = '다른 연구가 진행 중';
        else if (a.samples < R.s) why = '🧪 ' + (R.s - a.samples) + '개 더 필요';
        else if (coins < R.c) why = '🪙 ' + fmt(R.c - coins) + ' 더 필요';
        var ok = !why && !night;
        grid.appendChild(card(R.icon, R.name, R.desc, '🧪 ' + R.s + ' + 🪙 ' + fmt(R.c), why, [btn('연구', ok, 'res', R.id)], (a.lab < R.t ? 'locked' : '')));
      }
    }

    // 길 개척
    sec(grid, '🕳 길 개척 — 열면 낮에 탐사(상자·쪽지), 밤엔 그쪽에서도 좀비가 와요');
    for (var k in X.TUNNELS) {
      var T = X.TUNNELS[k], ar = X.AREAS[T.area], open = !!a.tun[k], w2 = '';
      if (open) {
        var left = 0;
        for (var cid in X.CRATES) if (X.CRATES[cid].area === T.area && !a.got[cid]) left++;
        grid.appendChild(card('🚪', T.name + ' ✅', ar.full + (left ? ' · 남은 상자 ' + left + '개' : ' · 다 뒤졌어요'), '', '', [h.actBtn('열림', 'ghost', 'none', 't' + k, null, true)], 'done'));
        continue;
      }
      if (a.lab < T.lab) w2 = '🔒 ' + X.LAB[T.lab - 1].name + ' 뒤에 열려요';
      else if (T.key && !a.items[T.key]) w2 = '🔒 ' + X.ITEMS[T.key] + ' 필요';
      else if (coins < T.price) w2 = '🪙 ' + fmt(T.price - coins) + ' 더 필요';
      grid.appendChild(card('⛏', T.name, T.desc, '🪙 ' + fmt(T.price), w2, [btn('개척', !w2 && !night, 'tunnel', k)], a.lab < T.lab ? 'locked' : ''));
    }

    // 지하 방어
    if (a.lab >= 2) {
      sec(grid, '🛡 지하 방어 — 통로로 들어온 좀비는 지하 계단으로 1층에 올라와요');
      var I = DD.Indoor;
      if (I && I.gate(-1) && h.gateCard) grid.appendChild(h.gateCard(-1));
      else if (I) grid.appendChild(card('🚪', '지하 방폭문', '지하 계단 발치를 막아요 · 체력 ' + fmt(I.gateMax(-1)) + '(철문 ×1.5)', '🪙 1,200', coins < 1200 ? '🪙 ' + fmt(1200 - coins) + ' 더 필요' : '', [btn('설치', coins >= 1200 && !night, 'gateB')]));
      var ms = DD.Map && DD.Map.getMounts ? DD.Map.getMounts() : [];
      for (var mi = 0; mi < ms.length; mi++) if (ms[mi].id === X.MOUNT.id && h.mountCard) {
        var sm = (DD.Maps.stages[s.expansion || 0].mounts || []).filter(function (q) { return q.id === X.MOUNT.id; })[0] || ms[mi];
        grid.appendChild(h.mountCard(sm, false, 0));
      }
    }
    if (a.lab >= 3) grid.appendChild(card('🧫', '포획 실험 ' + (a.captive ? 'ON' : 'OFF'), a.captive ? '아침마다 🧪 +2 · 밤마다 18% 확률로 실험체 2마리 탈출' : '격리실이 비어 있어요', '', '', [btn(a.captive ? '재우기' : '가두기', !night, 'captive')]));

    // 기록
    sec(grid, '📄 기록 (' + a.notes.length + '/7)' + (a.items.card ? ' · ' + X.ITEMS.card : '') + (a.items.badge ? ' · ' + X.ITEMS.badge : ''));
    if (!a.notes.length) grid.appendChild(card('📄', '아직 주운 기록이 없어요', '지하 연구소와 새 구역에 쪽지가 떨어져 있어요(다가가면 주워요)', '', '', []));
    for (var ni = 0; ni < a.notes.length; ni++) {
      var N = X.NOTES[a.notes[ni]];
      grid.appendChild(card('📄', N.title, N.lines[0], '', '', [h.actBtn('읽기', 'green', 'act2', 'note', a.notes[ni])]));
    }
    a.newNotes = 0;
  }

  // ---------------------------------------------------------------- 라디오·쪽지 카드
  var cardEl = null, cardTimer = 0, queue = [];
  function ensureCard() {
    if (cardEl) return cardEl;
    cardEl = mk('div', '');
    cardEl.id = 'a2-card';
    var hd = mk('div', 'a2c-hd'), body = mk('div', 'a2c-body'), ft = mk('div', 'a2c-ft');
    var close = mk('button', 'btn green a2c-close', '확인');
    close.addEventListener('click', function (e) { e.preventDefault(); e.stopPropagation(); hideCard(); });
    close.addEventListener('touchend', function (e) { e.preventDefault(); e.stopPropagation(); hideCard(); });
    ft.appendChild(close);
    cardEl.appendChild(hd); cardEl.appendChild(body); cardEl.appendChild(ft);
    (document.getElementById('game') || document.body).appendChild(cardEl);
    return cardEl;
  }
  function showCard(kind, title, lines, extra, goal, ms) {
    if (cardEl && cardEl.classList.contains('on')) { queue.push([kind, title, lines, extra, goal, ms]); return; }
    var c = ensureCard();
    c.className = 'on ' + kind;
    c.querySelector('.a2c-hd').textContent = title;
    var b = c.querySelector('.a2c-body');
    b.innerHTML = '';
    for (var i = 0; i < lines.length; i++) b.appendChild(mk('p', '', lines[i]));
    for (var j = 0; j < (extra || []).length; j++) b.appendChild(mk('p', 'x', extra[j]));
    if (goal) b.appendChild(mk('p', 'g', '🎯 ' + goal));
    clearTimeout(cardTimer);
    cardTimer = setTimeout(hideCard, ms || 14000);
    if (DD.Audio && DD.Audio.play) { try { DD.Audio.play(kind === 'note' ? 'pickup' : 'radio'); } catch (e) { } }
  }
  function hideCard() {
    clearTimeout(cardTimer);
    if (cardEl) cardEl.className = '';
    if (queue.length) { var q = queue.shift(); setTimeout(function () { showCard.apply(null, q); }, 250); }
  }
  function showRadio(lines, extra, goal) {
    var k = A() ? A().kDay() : 0;
    showCard('radio', '📻 새벽 방송 · ' + S().day + '일차 아침' + (k >= 0 ? ' (2부 ' + (k + 1) + '일째)' : ''), lines.map(function (l) { return l.replace(/^📻\s*/, ''); }), extra, goal, 15000);
  }
  function showNote(id) {
    var N = A() && A().NOTES[id];
    if (!N) return;
    showCard('note', '📄 ' + N.title, N.lines, null, null, 16000);
  }

  // ---------------------------------------------------------------- HUD 목표 한 줄 + 샘플
  var goalEl = null, goalT = 0, lastGoal = '';
  function ensureGoal() {
    if (goalEl) return goalEl;
    var md = $('mission-display');
    goalEl = mk('div', 'chip');
    goalEl.id = 'a2-goal';
    if (md && md.parentNode) md.parentNode.insertBefore(goalEl, md.nextSibling);
    else (document.getElementById('game') || document.body).appendChild(goalEl);
    return goalEl;
  }
  function tick() {
    var X = A(), on = !!(X && X.active() && (S().state === 'day' || S().state === 'night'));
    var g = ensureGoal();
    if (g.classList.contains('on') !== on) g.classList.toggle('on', on);
    if (!on) return;
    var a = X.state(), t = (a.lab >= 1 ? '🧪 ' + a.samples + ' · ' : '') + X.goal();
    if (t !== lastGoal) { lastGoal = t; g.textContent = t; }
  }
  function popSample(p) {
    var g = ensureGoal();
    g.classList.remove('pop'); void g.offsetWidth; g.classList.add('pop');
    if (p && p.n >= 3 && DD.Bus) DD.Bus.emit('toast', { text: '🧪 샘플 +' + p.n + ' (보유 ' + p.total + ')', duration: 2200 });
  }

  // ---------------------------------------------------------------- 2부 엔딩
  var endEl = null;
  function showEnding() {
    var s = S();
    if (!endEl) {
      endEl = mk('div', 'screen dim');
      endEl.id = 'a2-ending';
      var p = mk('div', 'panel2');
      p.appendChild(mk('div', 'logo', '🌅 마을이 잠들었어요'));
      p.appendChild(mk('div', 'sub a2e-sub', ''));
      p.appendChild(mk('div', 'stats a2e-stats', ''));
      var b = mk('button', 'btn green', '무한 모드 계속');
      b.addEventListener('click', closeEnding);
      p.appendChild(b);
      endEl.appendChild(p);
      document.body.appendChild(endEl);
    }
    endEl.querySelector('.a2e-sub').textContent = '새벽 방송탑에서 백신 안개가 퍼졌어요. 「프로젝트 불면」에 걸린 사람들이 하나둘 곯아떨어져요. 할아버지의 연구가 마을을 구했어요!';
    var a = A().state(), st = endEl.querySelector('.a2e-stats');
    st.innerHTML = '';
    [['📅 버틴 날', s.day - 1 + '일'], ['💀 쓰러뜨린 좀비', fmt(s.totalKills || 0)], ['🔬 끝낸 연구', Object.keys(a.res.done).length + '개'], ['📄 기록', a.notes.length + '/7'], ['👔 최 부장', a.boss + '번']].forEach(function (r) {
      var d = mk('div', ''); d.appendChild(mk('b', '', r[1])); d.appendChild(mk('span', '', ' ' + r[0])); st.appendChild(d);
    });
    endEl.classList.add('show');
    prevState = s.state;
    s.state = 'ending';
    if (document.exitPointerLock) { try { document.exitPointerLock(); } catch (e) { } }
  }
  var prevState = 'day';
  function closeEnding() {
    if (endEl) endEl.classList.remove('show');
    S().state = prevState === 'ending' ? 'day' : (prevState || 'day');
    if (DD.UI && DD.UI.showBanner) DD.UI.showBanner('♾ 무한 모드 — 2부 좀비와 함께 계속!', 'info', 2500);
  }

  // 15일 엔딩 화면: 2부 예고(15일까지는 바뀌는 것 없음 — 이 화면은 15일 밤을 버틴 뒤에만 나옴)
  function tweakAct1Ending() {
    var b = $('btn-continue-end');
    if (b) b.textContent = '2부 「잠들지 않는 마을」 시작 →';
    var es = $('ending-screen'), sub = es && es.querySelector('.sub');
    if (sub) sub.textContent = '우리 집을 끝까지 지켜냈어요. 그런데… 밤마다 집 밑에서 쿵쿵 소리가 나요. 2부(무한 모드)로 계속해 볼까요?';
  }

  function init() {
    tweakAct1Ending();
    setInterval(tick, 400);
    if (DD.Bus) {
      DD.Bus.on('act2:sample', popSample);
      DD.Bus.on('game:reset', function () { queue = []; hideCard(); });
    }
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();

  DD.Act2UI = { renderLab: renderLab, showRadio: showRadio, showNote: showNote, showEnding: showEnding, hideCard: hideCard };
})();
