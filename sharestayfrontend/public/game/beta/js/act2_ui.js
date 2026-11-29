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
    var s = S(), night = s.phase === 'night', coins = s.coins || 0, B = X.BUY;
    var btn = function (label, ok, what, arg) { return h.actBtn(label, ok ? 'yellow' : 'ghost', 'act2', what, arg == null ? null : arg, !ok); };
    var coinBtn = function (label, price, what, arg) { var ok = coins >= price && !night; return h.actBtn(label, ok ? 'ghost coin' : 'ghost', 'act2', what, arg == null ? null : arg, !ok); };
    var rname = function (id) { var r = X.RESEARCH.filter(function (q) { return q.id === id; })[0]; return r ? r.name : ''; };
    // 머리: 샘플·연구·목표
    var head = mk('div', 'a2head');
    head.appendChild(mk('b', '', '🧪 샘플 ' + a.samples + '개'));
    if (a.vam > 0 || a.res.done.vax) head.appendChild(mk('span', 'a2vam', ' · 💉 백신탄 ' + a.vam + '발' + (a.vOn ? '' : '(꺼짐)')));
    var curs = [a.res.cur, a.res.cur2].filter(Boolean);
    head.appendChild(mk('span', '', curs.length ? ' · 🔬 연구 중: ' + curs.map(rname).join(', ') + '(내일 아침)' : ' · 🔬 진행 중인 연구 없음'));
    head.appendChild(mk('div', 'a2goal', X.goal()));
    box.appendChild(head);
    if (night) box.appendChild(mk('div', 'sec', '🌙 밤에는 공사·연구를 시작할 수 없어요'));

    // 공사 단계
    sec(grid, '⛏ 연구소 공사 (' + a.lab + '/3)');
    var L = X.LAB[a.lab];
    if (L) {
      var okL = coins >= L.price && !night;
      grid.appendChild(card(L.icon, L.name, L.desc, '🪙 ' + fmt(L.price), coins < L.price ? '🪙 ' + fmt(L.price - coins) + ' 더 필요' : '', [btn('공사', okL, 'lab')], 'rec'));
    } else grid.appendChild(card('🏗', '연구소 공사 완료', '계단 · 연구 장비 · 격리 실험실(연구대 2곳)', '', '', [h.actBtn('완료', 'ghost', 'none', 'lab', null, true)]));

    // 연구
    if (a.lab >= 2) {
      sec(grid, '🔬 연구 — 낮에 시작하면 다음 날 아침에 끝나요 (연구대 ' + (a.lab >= 3 ? 2 : 1) + '곳)');
      for (var i = 0; i < X.RESEARCH.length; i++) {
        var R = X.RESEARCH[i], dn = !!a.res.done[R.id], going = a.res.cur === R.id || a.res.cur2 === R.id, why = '';
        if (dn) { grid.appendChild(card(R.icon, R.name + ' ✅', R.desc, '', '', [h.actBtn('완료', 'ghost', 'none', R.id, null, true)], 'done')); continue; }
        if (going) {
          var rp = X.rushPrice(R.id);
          grid.appendChild(card(R.icon, R.name + ' ⏳', R.desc, '내일 아침 완료', '', [h.actBtn('연구 중', 'ghost', 'none', R.id, null, true), coinBtn('⚡ 지금 🪙' + fmt(rp), rp, 'rush', R.id)]));
          continue;
        }
        var keyOk = !R.need || a.items[R.need] || (R.need === 'badge' && a.items.formula);
        if (a.lab < R.t) why = '🔒 ' + X.LAB[R.t - 1].name + ' 뒤에 열려요';
        else if (!keyOk) why = '🔒 ' + X.ITEMS[R.need] + ' 필요(또는 🧾 원액 기록 🪙' + fmt(B.formula) + ')';
        else if (!X.benchFree()) why = '연구대가 다 쓰이는 중';
        else if (a.samples < R.s) why = '🧪 ' + (R.s - a.samples) + '개 더 필요(🪙' + fmt((R.s - a.samples) * B.sample) + '로 살 수도)';
        else if (coins < R.c) why = '🪙 ' + fmt(R.c - coins) + ' 더 필요';
        var ok = !why && !night;
        var rb = [btn('연구', ok, 'res', R.id)];
        if (!keyOk && a.lab >= R.t && R.need === 'badge') rb.push(coinBtn('🧾 🪙' + fmt(B.formula), B.formula, 'buy', 'formula'));
        grid.appendChild(card(R.icon, R.name, R.desc, '🧪 ' + R.s + ' + 🪙 ' + fmt(R.c), why, rb, (a.lab < R.t ? 'locked' : '')));
      }
    }
    // 샘플 사기(코인 → 샘플, 비싼 환율)
    if (a.lab >= 1) grid.appendChild(card('🛒', '샘플 사기 (암시장)', '마트 생존자 모임이 모아 둔 샘플 · 1개 🪙' + fmt(B.sample) + ' — 좀비에게서 얻는 게 훨씬 싸요', '', '',
      [coinBtn('+1', B.sample, 'buySmp', 1), coinBtn('+5', B.sample * 5, 'buySmp', 5), coinBtn('+10', B.sample * 10, 'buySmp', 10)]));

    // 백신탄
    if (a.res.done.vax) {
      var V = X.VAM, okV = a.samples >= V.s && coins >= V.c && !night;
      grid.appendChild(card('💉', '백신탄 ' + V.rounds + '발 (보유 ' + a.vam + ')', '모든 총에 덧씌움 · 피해 +25%(2부 좀비 +60%) · 약해진 좀비는 한 방에 재움', '🧪 ' + V.s + ' + 🪙 ' + fmt(V.c), '',
        [btn('만들기', okV, 'vam', 1), btn('×5', okV && a.samples >= V.s * 5 && coins >= V.c * 5, 'vam', 5), h.actBtn(a.vOn ? '끄기' : '켜기', 'ghost', 'act2', 'vamOn', null, false)]));
    }

    // 길 개척 + 방송탑
    sec(grid, '🕳 길 개척 — 길고 구불구불한 통로 · 낮에 탐사(상자·쪽지·잠든 좀비), 밤엔 그쪽에서도 좀비가 와요');
    for (var k in X.TUNNELS) {
      var T = X.TUNNELS[k], ar = X.AREAS[T.area], open = !!a.tun[k], w2 = '', tb = [];
      if (open) {
        var left = 0;
        for (var cid in X.CRATES) if (X.CRATES[cid].area === T.area && !X.CRATES[cid].part && !a.got[cid]) left++;
        grid.appendChild(card('🚪', T.name + ' ✅', ar.full + (left ? ' · 남은 상자 ' + left + '개' : ' · 상자는 다 뒤졌어요'), '', '', [h.actBtn('열림', 'ghost', 'none', 't' + k, null, true)], 'done'));
        continue;
      }
      var keyHave = !T.key || X.hasKey(T.key);
      if (a.lab < T.lab) w2 = '🔒 ' + X.LAB[T.lab - 1].name + ' 뒤에 열려요';
      else if (!keyHave) w2 = '🔒 ' + X.ITEMS[T.key] + ' 필요';
      else if (coins < T.price) w2 = '🪙 ' + fmt(T.price - coins) + ' 더 필요';
      tb.push(btn('개척', !w2 && !night, 'tunnel', k));
      if (!keyHave && a.lab >= T.lab) tb.push(T.key === 'card' ? coinBtn('🪪 🪙' + fmt(B.card), B.card, 'buy', 'card') : coinBtn('🎫 🪙' + fmt(B.pass), B.pass, 'buy', 'pass'));
      grid.appendChild(card('⛏', T.name, T.desc, '🪙 ' + fmt(T.price), w2, tb, a.lab < T.lab ? 'locked' : ''));
    }
    if (a.boss || a.items.badge || a.items.pass || a.tower) {
      var have = X.partsHave();
      if (a.tower) grid.appendChild(card('📡', '방송탑 송신기 ✅', '새벽 방송이 마을 끝까지 · 아침마다 밤 예보 · 백신 안개 준비 완료', '', '', [h.actBtn('복구됨', 'ghost', 'none', 'tower', null, true)], 'done'));
      else {
        var pb = [];
        for (var pi = 0; pi < X.PARTS.length; pi++) if (!a.items[X.PARTS[pi]]) { pb.push(coinBtn('📡' + (pi + 1) + ' 🪙' + fmt(B.part), B.part, 'buy', X.PARTS[pi])); break; }
        if (have >= 3) pb.push(coinBtn('🛠 원격 복구 🪙' + fmt(B.remote), B.remote, 'buy', 'remote'));
        grid.appendChild(card('📡', '방송탑 원정 — 부품 ' + have + '/3', X.TOWER_SITE.name + '에서 송신기 부품 3개를 모아 송신 제어반에 꽂아요 · 2부 엔딩 조건', '', have >= 3 ? '제어반으로 가거나 원격 복구' : '부품은 고물상 무전으로 살 수도', pb));
      }
    }

    // 지하 방어 + 자유 배치 설치대
    if (a.lab >= 2) {
      sec(grid, '🛡 지하 방어 — 설치대를 원하는 칸에 놓아요(최대 ' + X.BM_MAX + '곳) · 통로로 들어온 좀비는 지하 계단으로 1층에 올라와요');
      var I = DD.Indoor;
      if (I && I.gate(-1) && h.gateCard) grid.appendChild(h.gateCard(-1));
      else if (I) { var gp = X.GATE_PRICE; grid.appendChild(card('🚪', '지하 방폭문', '지하 계단 발치를 막아요 · 체력 ' + fmt(I.gateMax(-1)) + '(철문 ×1.5) · 부서지면 다시 사요', '🪙 ' + fmt(gp), coins < gp ? '🪙 ' + fmt(gp - coins) + ' 더 필요' : '', [btn('설치', coins >= gp && !night, 'gateB')])); }
      var ms = DD.Map && DD.Map.getMounts ? DD.Map.getMounts() : [], bl = X.bmList();
      for (var mi = 0; mi < ms.length; mi++) if (/^ib\d+$/.test(ms[mi].id) && h.mountCard) {
        var mc = h.mountCard(ms[mi], false, 0);
        var row = mk('div', 'a2mrow');
        row.appendChild(h.actBtn('📍 옮기기', 'ghost', 'act2', 'place', ms[mi].id, night));
        if (bl.length > 1) row.appendChild(h.actBtn('치우기', 'ghost', 'act2', 'unmount', ms[mi].id, night));
        var act = mc.querySelector('.act'); (act || mc).appendChild(row);
        grid.appendChild(mc);
      }
      if (bl.length < X.BM_MAX) grid.appendChild(card('➕', '지하 설치대 놓기 (' + bl.length + '/' + X.BM_MAX + ')', '지하에서 바라보는 칸에 초록 상자가 뜨면 「설치」 · 계단 앞·통로 입구·길을 막는 칸은 안 돼요', '🪙 ' + fmt(X.BM_PRICE), '', [btn('자리 고르기', coins >= X.BM_PRICE && !night, 'place')]));
    }
    if (a.lab >= 3) grid.appendChild(card('🧫', '포획 실험 ' + (a.captive ? 'ON' : 'OFF'), a.captive ? '아침마다 🧪 +2 · 밤마다 18% 확률로 실험체 2마리 탈출' : '격리실이 비어 있어요', '', '', [btn(a.captive ? '재우기' : '가두기', !night, 'captive')]));

    // 기록
    var nTot = Object.keys(X.NOTES).length, extras = ['card', 'badge', 'pass', 'formula'].filter(function (q) { return a.items[q]; }).map(function (q) { return X.ITEMS[q]; });
    sec(grid, '📄 기록 (' + a.notes.length + '/' + nTot + ')' + (extras.length ? ' · ' + extras.join(' · ') : ''));
    if (!a.notes.length) grid.appendChild(card('📄', '아직 주운 기록이 없어요', '지하 연구소와 통로 곳곳에 쪽지가 떨어져 있어요(다가가면 주워요)', '', '', []));
    for (var ni = 0; ni < a.notes.length; ni++) {
      var N = X.NOTES[a.notes[ni]];
      grid.appendChild(card('📄', N.title, N.lines[0], '', '', [h.actBtn('읽기', 'green', 'act2', 'note', a.notes[ni])]));
    }
    a.newNotes = 0;
  }

  // ---------------------------------------------------------------- 라디오·쪽지 카드
  var cardEl = null, cardTimer = 0, queue = [], cardDay = -1;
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
  function aiOpen() { return !!(DD.UI && DD.UI.aiOpen && DD.UI.aiOpen()); }
  function showCard(kind, title, lines, extra, goal, ms) {
    var on = cardEl && cardEl.classList.contains('on');
    // 새 아침 방송이 오면 지난 아침 방송(안 닫힌 것·줄 선 것)은 버리고 바꿔 끼운다
    if (kind === 'radio' && /아침/.test(title || '')) {
      queue = queue.filter(function (q) { return !(q[0] === 'radio' && /아침/.test(q[1] || '')); });
      if (on && cardEl.classList.contains('radio')) { cardEl.className = ''; on = false; }
    }
    // 한 번에 한 장: 이 카드나 관리인(아침 브리핑) 카드가 떠 있으면 줄 세운다
    if (on || aiOpen()) { queue.push([kind, title, lines, extra, goal, ms]); return; }
    var c = ensureCard();
    c.className = 'on ' + kind;
    cardDay = S().day;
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
    else if (DD.UI && DD.UI.flushAI) setTimeout(function () { DD.UI.flushAI(); }, 250);
  }
  // 관리인 카드가 닫히면 줄 선 카드를 띄운다
  function flush() {
    if ((cardEl && cardEl.classList.contains('on')) || !queue.length || aiOpen()) return;
    var q = queue.shift(); showCard.apply(null, q);
  }
  function cardOpen() {
    if (!(cardEl && cardEl.classList.contains('on'))) return false;
    // 지난 날 카드가 아직 떠 있으면(안 닫힘) 새 아침 카드에 자리를 내준다
    if (cardDay !== S().day) { clearTimeout(cardTimer); cardEl.className = ''; return false; }
    return true;
  }
  function showRadio(lines, extra, goal, title) {
    var k = A() ? A().kDay() : 0;
    showCard('radio', title || ('📻 새벽 방송 · ' + S().day + '일차 아침' + (k >= 0 ? ' (2부 ' + (k + 1) + '일째)' : '')), lines.map(function (l) { return l.replace(/^📻\s*/, ''); }), extra, goal, 15000);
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
    var a = X.state(), t = (a.lab >= 1 ? '🧪 ' + a.samples + ' · ' : '') + (a.vam > 0 && a.vOn ? '💉' + a.vam + ' · ' : '') + X.goal();
    if (t !== lastGoal) { lastGoal = t; g.textContent = t; }
  }
  function popSample(p) {
    var g = ensureGoal();
    g.classList.remove('pop'); void g.offsetWidth; g.classList.add('pop');
    if (p && p.n >= 3 && DD.Bus) DD.Bus.emit('toast', { text: '🧪 샘플 +' + p.n + ' (보유 ' + p.total + ')', duration: 2200 });
  }

  // ---------------------------------------------------------------- 지하 설치대 배치 막대(휴대폰·PC 같은 단추)
  var placeEl = null, placeTxt = '';
  function doPlace(what) {
    var r = A() && A().act(what);
    if (r && (r.msg || r.reason) && DD.Bus) DD.Bus.emit('toast', { text: (r.ok ? '✅ ' : '⚠ ') + (r.msg || r.reason), duration: 2200 });
  }
  function ensurePlace() {
    if (placeEl) return placeEl;
    placeEl = mk('div', ''); placeEl.id = 'a2-place';
    var t = mk('div', 'a2p-t', ''), ok = mk('button', 'btn green a2p-ok', '✅ 설치'), no = mk('button', 'btn ghost a2p-no', '✖ 취소');
    var bind = function (el, what) {
      var fire = function (e) { e.preventDefault(); e.stopPropagation(); doPlace(what); };
      el.addEventListener('click', fire);
      el.addEventListener('touchend', fire);
      el.addEventListener('touchstart', function (e) { e.stopPropagation(); }, { passive: true });
      el.addEventListener('pointerdown', function (e) { e.stopPropagation(); });
    };
    bind(ok, 'placeOk'); bind(no, 'placeNo');
    placeEl.appendChild(t); placeEl.appendChild(ok); placeEl.appendChild(no);
    (document.getElementById('game') || document.body).appendChild(placeEl);
    return placeEl;
  }
  function tickPlace() {
    var P = A() && A().placing ? A().placing() : null, el = ensurePlace();
    el.classList.toggle('on', !!P);
    if (!P) return;
    var txt = P.ok ? '🟩 여기에 놓을 수 있어요' : '🟥 ' + (P.why || '바라보는 칸을 고르세요');
    if (txt !== placeTxt) { placeTxt = txt; el.querySelector('.a2p-t').textContent = (P.id ? '📍 설치대 옮기기 · ' : '📍 지하 설치대 놓기 · ') + txt; }
    el.querySelector('.a2p-ok').disabled = !P.ok;
  }
  document.addEventListener('keydown', function (e) {
    var P = A() && A().placing ? A().placing() : null;
    if (!P) return;
    if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); doPlace('placeOk'); }
    else if (e.key === 'Escape' || e.key === 'Backspace') { e.preventDefault(); e.stopPropagation(); doPlace('placeNo'); }
  }, true);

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
      var tz = mk('div', 'a2e-next');
      tz.appendChild(mk('b', '', '🚚 3부 예고 — 「새벽을 실은 트럭」'));
      tz.appendChild(mk('span', '', '강 건너 한빛시는 아직 아무도 못 자요. 냉동 트럭에 백신을 싣고, 다리를 건너 한빛제약 본사 공장으로. (준비 중)'));
      p.appendChild(tz);
      var b = mk('button', 'btn green', '무한 모드 계속');
      b.addEventListener('click', closeEnding);
      p.appendChild(b);
      endEl.appendChild(p);
      document.body.appendChild(endEl);
    }
    endEl.querySelector('.a2e-sub').textContent = '새벽 방송탑에서 백신 안개가 퍼졌어요. 마을 사람들이 하나둘 곯아떨어져요. 할아버지의 연구가 마을을 구했어요! …그런데 탑 꼭대기에서 보니, 강 건너 한빛시 공장 굴뚝에서 노란 연기가 계속 올라와요.';
    var a = A().state(), st = endEl.querySelector('.a2e-stats');
    st.innerHTML = '';
    [['📅 버틴 날', s.day - 1 + '일'], ['💀 쓰러뜨린 좀비', fmt(s.totalKills || 0)], ['🔬 끝낸 연구', Object.keys(a.res.done).length + '개'], ['📄 기록', a.notes.length + '/' + Object.keys(A().NOTES).length], ['👔 최 부장', a.boss + '번']].forEach(function (r) {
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
    if (DD.Bus) DD.Bus.emit('chapter:end', { act: 2, day: S().day, carry: A() && A().carry ? A().carry() : null });   // 3부(js/act3.js)가 여기서 이어받음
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
    setInterval(tickPlace, 120);
    if (DD.Bus) {
      DD.Bus.on('act2:sample', popSample);
      DD.Bus.on('game:reset', function () { queue = []; hideCard(); });
    }
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();

  DD.Act2UI = { renderLab: renderLab, showRadio: showRadio, showNote: showNote, showEnding: showEnding, hideCard: hideCard, flush: flush, cardOpen: cardOpen };
})();
