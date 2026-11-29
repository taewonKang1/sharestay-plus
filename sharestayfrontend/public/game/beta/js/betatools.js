// 베타 전용 테스트 도구 (본 게임에는 없음)
(function () {
  function btn(label, fn) {
    var b = document.createElement('button');
    b.textContent = label;
    b.style.cssText = 'display:block;width:100%;margin:2px 0;padding:4px 6px;font:12px sans-serif;border-radius:6px;border:1px solid #888;background:#222;color:#ff0';
    b.addEventListener('click', function (e) { e.stopPropagation(); try { fn(); } catch (err) { console.warn(err); } });
    return b;
  }
  function T() { return window.__zh && window.__zh.test; }
  function save() { try { if (window.DD && DD.Save && DD.Save.save) DD.Save.save(); } catch (e) {} }
  // 첫 화면에서 눌러도 저장을 덮어 1일차로 만들지 않게: 먼저 저장을 불러오고, 저장된 날보다 뒤로는 안 감
  var baseDay = 0;
  function prep() {
    var S = DD.State;
    try {
      if ((S.state === 'menu' || !S.state || (S.day | 0) <= 1) && DD.Save && DD.Save.hasSave && DD.Save.hasSave() && DD.Save.load) DD.Save.load();
    } catch (e) { console.warn(e); }
    baseDay = DD.State.day | 0;
    return DD.State;
  }
  function keepDay() { var S = DD.State; if ((S.day | 0) < baseDay) S.day = baseDay; }
  document.addEventListener('DOMContentLoaded', function () {
    var box = document.createElement('div');
    box.style.cssText = 'position:fixed;left:4px;top:48%;z-index:99999;background:rgba(0,0,0,.7);padding:4px;border-radius:8px;width:96px;opacity:.85';
    var open = false, inner = document.createElement('div'); inner.style.display = 'none';
    box.appendChild(btn('🧪 베타 도구', function () { open = !open; inner.style.display = open ? 'block' : 'none'; }));
    inner.appendChild(btn('+10만 코인', function () { prep(); T().giveCoins(100000); save(); }));
    [5, 11, 13, 16].forEach(function (d) { inner.appendChild(btn(d + '일차로', function () { prep(); T().setDay(d); keepDay(); save(); })); });
    inner.appendChild(btn('2부로 (16일차)', function () {
      var S = prep(); S.endless = true; S.day = Math.max(16, baseDay);
      if (!S.act2 && DD.Act2 && DD.Act2._fresh) S.act2 = DD.Act2._fresh(16);
      save();
      alert('2부(16일차)로 저장했어요. 새로고침 후 「이어하기」를 누르세요.');
      location.reload();
    }));
    // 2부 시험(3차): 2부 안에서 날 건너뛰기·샘플·공사 다 갖추기 — 저장 뒤 새로고침, 「이어하기」
    function a2(fn, msg) {
      return function () {
        var S = prep(); S.endless = true;
        if (S.day < 16) S.day = 16;
        if (!S.act2 && DD.Act2 && DD.Act2._fresh) S.act2 = DD.Act2._fresh(16);
        fn(S, S.act2); keepDay(); save();
        alert(msg + ' 새로고침 후 「이어하기」를 누르세요.'); location.reload();
      };
    }
    [[20, '최 부장'], [23, '헬기'], [25, '마지막 밤']].forEach(function (q) {
      inner.appendChild(btn('2부 ' + q[0] + '일차(' + q[1] + ')', a2(function (S, a) { S.day = q[0]; a.start = Math.min(a.start, 16); a.radio = -1; }, '2부 ' + q[0] + '일차로 저장했어요.')));
    });
    inner.appendChild(btn('+🧪30 샘플', function () { prep(); var a = DD.State.act2; if (a) { a.samples += 30; save(); } }));
    inner.appendChild(btn('2부 다 갖춤', a2(function (S, a) {
      a.lab = 3; a.captive = true; a.tun = { n: 1, e: 1, s: 1, w: 1 }; a.items.card = 1; a.items.badge = 1; a.boss = Math.max(1, a.boss); a.samples += 40;
    }, '연구소 3단계·통로 4개·출입카드·사원증을 갖췄어요.')));
    // 옥상(js/roof.js)
    inner.appendChild(btn('🏙️ 옥상 열기(다 갖춤)', function () { prep(); if (DD.Roof) { DD.Roof._all(); alert('옥상 뚜껑·받침 4·기관총 Lv2·텃밭·조명탄 3을 갖췄어요. 3층 구석 사다리로 올라가요.'); } }));
    inner.appendChild(btn('🪂 옥상 보급 상자', function () { if (DD.Roof && DD.Roof.isOpen()) DD.Roof._crate('day'); }));
    inner.appendChild(btn('🧗 벽타기 좀비', function () { if (DD.Roof && DD.Roof.isOpen()) DD.Roof._climber(); }));
    inner.appendChild(btn('🏙️ 옥상으로 이동', function () { var L = DD.Roof && DD.Roof.isOpen() && DD.Roof.layout(); if (!L) return; var S = DD.State; S.floor = 3; S.pz = 3; S.px = L.hatch.lx + 0.5; S.py = L.hatch.ly + 0.5; }));
    // 3부(js/act3.js): 3부로 · 부품 · ICBM 준비
    inner.appendChild(btn('☄ 3부로', function () {
      var S = prep(); S.endless = true;
      if (S.day < 26) S.day = 26;
      if (!S.act2 && DD.Act2 && DD.Act2._fresh) S.act2 = DD.Act2._fresh(16);
      var a = S.act2; a.lab = Math.max(a.lab, 3); a.ended = true; a.res.done.vax = 1; a.tower = 1; a.start = Math.min(a.start, 16);
      if (!S.act3 && DD.Act3 && DD.Act3._fresh) S.act3 = DD.Act3._fresh(S.day);
      keepDay(); save();
      alert('3부(' + S.day + '일차)로 저장했어요. 새로고침 후 「이어하기」를 누르세요.'); location.reload();
    }));
    inner.appendChild(btn('+미사일 부품', function () {
      var a = DD.State.act3; if (!a) { alert('3부가 아니에요'); return; }
      ['frame', 'fuel', 'war', 'chip'].forEach(function (k) { a.parts[k] += 12; }); a.parts.rv += 1; a.parts.core += 1; save();
      DD.Bus.emit('toast', { text: '🧰 부품 +12씩 · 재진입체·코어 +1', duration: 1800 });
    }));
    inner.appendChild(btn('ICBM 준비', function () {
      var a = DD.State.act3; if (!a) { alert('3부가 아니에요'); return; }
      if (DD.Roof && !DD.Roof.isOpen() && DD.Roof._all) DD.Roof._all();
      var lab0 = a.lab; a.lab = 4; a.rail = 3; a.icbmDay = -1;
      ['rocket', 'cruise', 'bunker', 'cluster', 'thermo'].forEach(function (k) { a.mis[k] += 2; }); a.mis.icbm += 1;
      if (lab0 !== 4 && DD.Act2 && DD.Act2.reloadMap) DD.Act2.reloadMap();
      save(); DD.Bus.emit('toast', { text: '☄ 연구소 4·발사대 3·미사일 2발씩 + ICBM 1발', duration: 2000 });
    }));
    inner.appendChild(btn('⬇ 지하 2층으로', function () { var M = DD.Map; if (!M || !M.hasB2 || !M.hasB2()) { alert('지하 2층 굴착이 먼저예요'); return; } var S = DD.State; S.floor = -2; S.pz = -2; S.px = 12.5; S.py = 12.5; }));
    box.appendChild(inner);
    document.body.appendChild(box);
  });
})();
