/* 자유 배치(공용) — 바라보는 칸에 유령 상자(초록 = 놓을 수 있음, 빨강 = 안 됨)를 띄워 설치대를 놓거나 옮긴다.
 *
 * 쓰는 곳: 2부 지하 설치대(act2.js, kind 'bm', fl -1) · 실내 설치대(indoor.js, kind 'in', fl 0~2) · (나중에) 옥상.
 * 종류 등록: DD.Place.register(kind, {
 *     check(x, y, sess) → '' 이면 됨, 아니면 안 되는 까닭(문장)   — sess.fl 층에 플레이어가 있을 때만 불림
 *     commit(sess)      → { ok, msg|reason }                     — 「설치」 눌렀을 때(check 통과 뒤)
 *     canStart(o)       → '' 또는 시작 못 하는 까닭(선택)        — o = { id, fl }
 *     title(sess)       → 막대 앞말(선택), 예: '📍 2층 설치대 놓기'
 *     act(what, arg)    → 'del' 등 종류별 행동(선택)
 * })
 * 세션: DD.Place.cur() → { kind, id(옮길 설치대 또는 null = 새로), fl, x, y, ok, why } · 3D 유령 상자는 r3d/act2_3d.js placeGhost
 * 이벤트: 'place:mode' { on, kind, done }
 * 단추: 막대의 ✅ 설치 / ✖ 취소 · Enter / Esc(Backspace) · 집 관리 단추는 ui.js 'pick' 행동(id = kind, arg = 'new:층' | 'del:설치대' | 설치대 id)
 */
(function () {
  'use strict';

  var DD = window.DD = window.DD || {};
  function S() { return DD.State; }
  function emit(n, p) { if (DD.Bus) DD.Bus.emit(n, p); }
  var kinds = {}, cur = null;

  function floorName(fl) { fl = fl | 0; return fl < 0 ? '지하' : (fl + 1) + '층'; }
  function toward(fl) { return (fl | 0) < 0 ? '지하로' : floorName(fl) + '으로'; }
  function register(kind, def) { kinds[kind] = def; }

  function start(kind, o) {
    o = o || {};
    var K = kinds[kind];
    if (!K) return { ok: false, reason: '놓을 수 없어요' };
    if (S().phase === 'night') return { ok: false, reason: '밤에는 공사할 수 없어요' };
    var no = K.canStart ? K.canStart(o) : '';
    if (no) return { ok: false, reason: no };
    cur = { kind: kind, id: o.id || null, fl: o.fl | 0, x: -1, y: -1, ok: false, why: '' };
    if (DD.UI && DD.UI.closeOverlay) DD.UI.closeOverlay();
    emit('place:mode', { on: true, kind: kind });
    return { ok: true, msg: (S().floor | 0) === cur.fl ? '바라보는 칸에 놓아요 — 초록이면 「설치」' : toward(cur.fl) + ' 가서 바라보는 칸에 놓아요' };
  }
  function cancel() { if (!cur) return; var k = cur.kind; cur = null; emit('place:mode', { on: false, kind: k }); }
  // 바라보는 칸(1.3칸 앞) 다시 살피기 — 칸·층이 바뀔 때만(force = 늘)
  function update(force) {
    if (!cur) return;
    var s = S(), K = kinds[cur.kind];
    if (s.state !== 'day' || !K) { cancel(); return; }
    var tx = Math.floor(s.px + Math.cos(s.dir) * 1.3), ty = Math.floor(s.py + Math.sin(s.dir) * 1.3), f = s.floor | 0;
    if (!force && tx === cur.x && ty === cur.y && cur._f === f) return;
    cur.x = tx; cur.y = ty; cur._f = f;
    if (f !== cur.fl) cur.why = toward(cur.fl) + ' 가서 골라요';
    else if (tx === Math.floor(s.px) && ty === Math.floor(s.py)) cur.why = '내가 서 있는 칸이에요';
    else cur.why = K.check(tx, ty, cur) || '';
    cur.ok = !cur.why;
  }
  function confirm() {
    if (!cur) return { ok: false };
    update(true);
    if (!cur) return { ok: false };
    if (!cur.ok) return { ok: false, reason: cur.why };
    var sess = cur, K = kinds[sess.kind];
    var r = K.commit(sess) || { ok: false };
    cur = null;
    emit('place:mode', { on: false, kind: sess.kind, done: !!r.ok });
    return r;
  }
  // 집 관리 단추: arg = 'new:층' | 'del:설치대 id' | 옮길 설치대 id
  function act(kind, arg) {
    var K = kinds[kind];
    if (!K) return { ok: false, reason: '놓을 수 없어요' };
    arg = arg == null ? '' : String(arg);
    if (arg.indexOf('del:') === 0) return K.act ? K.act('del', arg.slice(4)) : { ok: false };
    if (arg.indexOf('new:') === 0) return start(kind, { fl: parseInt(arg.slice(4), 10) || 0 });
    return start(kind, { id: arg, fl: K.flOf ? K.flOf(arg) : 0 });
  }

  // 길을 끊는가: start 에서 걸어서 닿는 칸 중 cand 를 막아 새로 못 닿게 되는 칸이 생기면 true
  // o = { walk(x, y) → bool, blocked: {'x,y':1}, cand: [x, y], start: [x, y], W, H }
  function cutsPath(o) {
    var W = o.W || 32, H = o.H || 32;
    function reach(extra) {
      var seen = {}, q = [o.start], n = 0, k0 = o.start[0] + ',' + o.start[1];
      if (o.blocked[k0] || k0 === extra) return 0;
      seen[k0] = 1;
      while (q.length) {
        var p = q.pop(); n++;
        var nb = [[p[0] + 1, p[1]], [p[0] - 1, p[1]], [p[0], p[1] + 1], [p[0], p[1] - 1]];
        for (var t = 0; t < 4; t++) {
          var x = nb[t][0], y = nb[t][1], key = x + ',' + y;
          if (x < 0 || y < 0 || x >= W || y >= H || seen[key] || o.blocked[key] || key === extra || !o.walk(x, y)) continue;
          seen[key] = 1; q.push(nb[t]);
        }
      }
      return { n: n, seen: seen };
    }
    var ck = o.cand[0] + ',' + o.cand[1];
    var a = reach(null), b = reach(ck);
    if (!a || !a.n) return false;
    if (!b || !b.n) return true;
    return b.n < a.n - (a.seen[ck] ? 1 : 0);
  }
  // 설치대가 바뀐 뒤 지도 다시 불러오기(플레이어 자리 그대로)
  function reload() {
    var s = S(), keep = { px: s.px, py: s.py, dir: s.dir, floor: s.floor, pz: s.pz };
    if (DD.Map && DD.Map.load) DD.Map.load(s.expansion || 0);
    if (DD.Map && !DD.Map.isSolid(keep.px, keep.py, 'player', keep.floor | 0) && (keep.floor | 0) >= (DD.Map.minFloor ? DD.Map.minFloor() : 0)) {
      s.px = keep.px; s.py = keep.py; s.dir = keep.dir; s.floor = keep.floor; s.pz = keep.pz;
    }
    var t = s.state; if ((t === 'day' || t === 'house' || t === 'shop') && DD.Save && DD.Save.save) { try { DD.Save.save(); } catch (e) { } }
  }

  // ---------------------------------------------------------------- 막대(휴대폰·PC 같은 단추)
  var el = null, txt = '';
  function toast(r) { if (r && (r.msg || r.reason)) emit('toast', { text: (r.ok ? '✅ ' : '⚠ ') + (r.msg || r.reason), duration: 2200 }); }
  function ensure() {
    if (el || typeof document === 'undefined') return el;
    el = document.createElement('div'); el.id = 'dd-place';
    var t = document.createElement('div'); t.className = 'ddp-t';
    var ok = document.createElement('button'); ok.className = 'btn green ddp-ok'; ok.textContent = '✅ 설치';
    var no = document.createElement('button'); no.className = 'btn ghost ddp-no'; no.textContent = '✖ 취소';
    var bind = function (b, fn) {
      var fire = function (e) { e.preventDefault(); e.stopPropagation(); fn(); };
      b.addEventListener('click', fire);
      b.addEventListener('touchend', fire);
      b.addEventListener('touchstart', function (e) { e.stopPropagation(); }, { passive: true });
      b.addEventListener('pointerdown', function (e) { e.stopPropagation(); });
    };
    bind(ok, function () { toast(confirm()); });
    bind(no, function () { cancel(); toast({ ok: true, msg: '배치를 그만뒀어요' }); });
    el.appendChild(t); el.appendChild(ok); el.appendChild(no);
    (document.getElementById('game') || document.body).appendChild(el);
    return el;
  }
  function tick() {
    if (cur) update(false);
    var e = ensure();
    if (!e) return;
    e.classList.toggle('on', !!cur);
    if (!cur) { txt = ''; return; }
    var K = kinds[cur.kind] || {};
    var head = K.title ? K.title(cur) : (cur.id ? '📍 설치대 옮기기' : '📍 ' + floorName(cur.fl) + ' 설치대 놓기');
    var t = head + ' · ' + (cur.ok ? '🟩 여기에 놓을 수 있어요' : '🟥 ' + (cur.why || '바라보는 칸을 고르세요'));
    if (t !== txt) { txt = t; e.querySelector('.ddp-t').textContent = t; }
    var okb = e.querySelector('.ddp-ok'), lab = cur.id ? '✅ 옮기기' : '✅ 설치';
    if (okb.textContent !== lab) okb.textContent = lab;
    okb.disabled = !cur.ok;
  }
  if (typeof document !== 'undefined') {
    document.addEventListener('keydown', function (e) {
      if (!cur) return;
      if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); toast(confirm()); }
      else if (e.key === 'Escape' || e.key === 'Backspace') { e.preventDefault(); e.stopPropagation(); cancel(); toast({ ok: true, msg: '배치를 그만뒀어요' }); }
    }, true);
    setInterval(tick, 120);
  }

  DD.Place = {
    register: register,
    start: start,
    cancel: cancel,
    confirm: confirm,
    update: update,
    act: act,
    cur: function () { return cur; },
    cutsPath: cutsPath,
    reload: reload,
    floorName: floorName
  };
})();
