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
  document.addEventListener('DOMContentLoaded', function () {
    var box = document.createElement('div');
    box.style.cssText = 'position:fixed;left:4px;top:48%;z-index:99999;background:rgba(0,0,0,.7);padding:4px;border-radius:8px;width:96px;opacity:.85';
    var open = false, inner = document.createElement('div'); inner.style.display = 'none';
    box.appendChild(btn('🧪 베타 도구', function () { open = !open; inner.style.display = open ? 'block' : 'none'; }));
    inner.appendChild(btn('+10만 코인', function () { T().giveCoins(100000); save(); }));
    [5, 11, 13, 16].forEach(function (d) { inner.appendChild(btn(d + '일차로', function () { T().setDay(d); save(); })); });
    inner.appendChild(btn('2부로 (16일차)', function () {
      var S = DD.State; S.endless = true; S.day = 16;
      if (DD.Act2 && DD.Act2._fresh) S.act2 = DD.Act2._fresh(16);
      save();
      alert('2부(16일차)로 저장했어요. 새로고침 후 「이어하기」를 누르세요.');
      location.reload();
    }));
    inner.appendChild(btn('낮/밤 넘기기', function () { T().skipPhase(); }));
    box.appendChild(inner);
    document.body.appendChild(box);
  });
})();
