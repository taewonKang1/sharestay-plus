(function () {
  'use strict';

  var DD = window.DD = window.DD || {};
  var W = window;
  var H = document;

  var cache = {};
  var canvases = {};
  var loading = false;
  var ready = false;
  var progressCb = null;
  var doneCount = 0;
  var totalCount = 0;
  var errors = {};

  var ASSET_KEYS = [
    'car_p1', 'car_p2', 'car_p3', 'car_p4',
    'car_p5', 'car_p6', 'car_p7', 'car_p8',
    'traffic_sedan', 'traffic_taxi', 'traffic_van', 'traffic_truck',
    'traffic_bus', 'traffic_suv', 'traffic_mini', 'traffic_police',
    'prop_palm', 'prop_pine', 'prop_tree', 'prop_building',
    'prop_sign', 'prop_cone', 'prop_barrier', 'prop_rock', 'prop_lamp',
    'item_coin', 'item_nitro', 'item_wrench',
    'bg_city', 'bg_coast', 'bg_mountain', 'bg_night',
    'logo'
  ];

  var NO_FILE = { bg_mountain: 1, bg_night: 1 };

  var CAR_COLORS = [
    '#e8443a', '#3a8ee8', '#e8c23a', '#3ae87a',
    '#9a3ae8', '#e83a9a', '#3ae8e0', '#e8e8e8'
  ];

  var TRAFFIC_COLORS = {
    traffic_sedan: '#8a8a9a',
    traffic_taxi: '#e8c23a',
    traffic_van: '#c0c0c0',
    traffic_truck: '#6a7a8a',
    traffic_bus: '#3a6a9a',
    traffic_suv: '#5a5a6a',
    traffic_mini: '#7aaa7a',
    traffic_police: '#2a3a6a'
  };

  var PROP_COLORS = {
    prop_palm: '#2a8a3a',
    prop_pine: '#1a6a2a',
    prop_tree: '#3a9a4a',
    prop_building: '#5a5a6a',
    prop_sign: '#e8a03a',
    prop_cone: '#e85a2a',
    prop_barrier: '#e8e8e8',
    prop_rock: '#7a7a7a',
    prop_lamp: '#aaaaaa'
  };

  var ITEM_COLORS = {
    item_coin: '#e8c23a',
    item_nitro: '#3ae8e0',
    item_wrench: '#aaaaaa'
  };

  var BG_COLORS = {
    bg_city: '#2a3a5a',
    bg_coast: '#3a7aaa',
    bg_mountain: '#4a6a4a',
    bg_night: '#0a0a2a'
  };

  function logError(key, msg) {
    if (!errors[key]) {
      errors[key] = true;
      try {
        console.error('[Assets] ' + key + ': ' + msg);
      } catch (e) { /* ignore */ }
    }
  }

  function makeCanvas(w, h) {
    var c = H.createElement('canvas');
    c.width = w;
    c.height = h;
    return c;
  }

  function drawCarBack(ctx, w, h, color) {
    var cx = w / 2;
    var bodyW = w * 0.7;
    var bodyH = h * 0.55;
    var bodyX = cx - bodyW / 2;
    var bodyY = h * 0.15;
    var wheelW = w * 0.18;
    var wheelH = h * 0.12;
    var wheelY = h * 0.62;

    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.roundRect
      ? ctx.roundRect(bodyX, bodyY, bodyW, bodyH, w * 0.06)
      : ctx.rect(bodyX, bodyY, bodyW, bodyH);
    ctx.fill();

    ctx.fillStyle = 'rgba(0,0,0,0.3)';
    ctx.fillRect(bodyX + w * 0.08, bodyY + h * 0.05, bodyW - w * 0.16, h * 0.12);

    ctx.fillStyle = '#1a1a1a';
    ctx.fillRect(cx - wheelW / 2 - bodyW * 0.35, wheelY, wheelW, wheelH);
    ctx.fillRect(cx + wheelW / 2 + bodyW * 0.35 - wheelW, wheelY, wheelW, wheelH);

    ctx.fillStyle = '#ff3a2a';
    ctx.fillRect(bodyX + w * 0.04, bodyY + bodyH * 0.6, w * 0.1, h * 0.06);
    ctx.fillRect(bodyX + bodyW - w * 0.14, bodyY + bodyH * 0.6, w * 0.1, h * 0.06);

    ctx.fillStyle = '#ffaa3a';
    ctx.fillRect(cx - w * 0.08, bodyY + bodyH * 0.7, w * 0.16, h * 0.04);
  }

  function drawTrafficCar(ctx, w, h, color) {
    var cx = w / 2;
    var bodyW = w * 0.65;
    var bodyH = h * 0.5;
    var bodyX = cx - bodyW / 2;
    var bodyY = h * 0.2;
    var wheelW = w * 0.16;
    var wheelH = h * 0.1;
    var wheelY = h * 0.65;

    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.roundRect
      ? ctx.roundRect(bodyX, bodyY, bodyW, bodyH, w * 0.05)
      : ctx.rect(bodyX, bodyY, bodyW, bodyH);
    ctx.fill();

    ctx.fillStyle = 'rgba(0,0,0,0.25)';
    ctx.fillRect(bodyX + w * 0.06, bodyY + h * 0.04, bodyW - w * 0.12, h * 0.1);

    ctx.fillStyle = '#1a1a1a';
    ctx.fillRect(cx - wheelW / 2 - bodyW * 0.32, wheelY, wheelW, wheelH);
    ctx.fillRect(cx + wheelW / 2 + bodyW * 0.32 - wheelW, wheelY, wheelW, wheelH);

    ctx.fillStyle = '#ff3a2a';
    ctx.fillRect(bodyX + w * 0.03, bodyY + bodyH * 0.55, w * 0.09, h * 0.05);
    ctx.fillRect(bodyX + bodyW - w * 0.12, bodyY + bodyH * 0.55, w * 0.09, h * 0.05);
  }

  function drawProp(ctx, w, h, key) {
    var cx = w / 2;
    var color = PROP_COLORS[key] || '#8a8a8a';

    if (key === 'prop_palm' || key === 'prop_pine' || key === 'prop_tree') {
      ctx.fillStyle = '#5a3a1a';
      ctx.fillRect(cx - w * 0.04, h * 0.4, w * 0.08, h * 0.55);
      ctx.fillStyle = color;
      ctx.beginPath();
      if (key === 'prop_palm') {
        ctx.arc(cx, h * 0.3, w * 0.25, 0, Math.PI * 2);
      } else if (key === 'prop_pine') {
        ctx.moveTo(cx, h * 0.05);
        ctx.lineTo(cx - w * 0.2, h * 0.45);
        ctx.lineTo(cx + w * 0.2, h * 0.45);
        ctx.closePath();
      } else {
        ctx.arc(cx, h * 0.25, w * 0.22, 0, Math.PI * 2);
      }
      ctx.fill();
    } else if (key === 'prop_building') {
      ctx.fillStyle = color;
      ctx.fillRect(cx - w * 0.3, h * 0.1, w * 0.6, h * 0.8);
      ctx.fillStyle = '#e8e8a0';
      for (var r = 0; r < 4; r++) {
        for (var c = 0; c < 3; c++) {
          ctx.fillRect(
            cx - w * 0.22 + c * w * 0.18,
            h * 0.18 + r * h * 0.18,
            w * 0.1, h * 0.1
          );
        }
      }
    } else if (key === 'prop_sign') {
      ctx.fillStyle = '#5a5a5a';
      ctx.fillRect(cx - w * 0.03, h * 0.3, w * 0.06, h * 0.6);
      ctx.fillStyle = color;
      ctx.fillRect(cx - w * 0.2, h * 0.1, w * 0.4, h * 0.25);
    } else if (key === 'prop_cone') {
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.moveTo(cx, h * 0.15);
      ctx.lineTo(cx - w * 0.15, h * 0.8);
      ctx.lineTo(cx + w * 0.15, h * 0.8);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(cx - w * 0.1, h * 0.45, w * 0.2, h * 0.08);
    } else if (key === 'prop_barrier') {
      ctx.fillStyle = color;
      ctx.fillRect(cx - w * 0.35, h * 0.5, w * 0.7, h * 0.15);
      ctx.fillStyle = '#e83a2a';
      for (var i = 0; i < 4; i++) {
        ctx.fillRect(cx - w * 0.35 + i * w * 0.18, h * 0.5, w * 0.09, h * 0.15);
      }
    } else if (key === 'prop_rock') {
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.ellipse
        ? ctx.ellipse(cx, h * 0.6, w * 0.2, h * 0.15, 0, 0, Math.PI * 2)
        : ctx.arc(cx, h * 0.6, w * 0.15, 0, Math.PI * 2);
      ctx.fill();
    } else if (key === 'prop_lamp') {
      ctx.fillStyle = '#5a5a5a';
      ctx.fillRect(cx - w * 0.02, h * 0.1, w * 0.04, h * 0.8);
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(cx, h * 0.1, w * 0.08, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  function drawItem(ctx, w, h, key) {
    var cx = w / 2;
    var cy = h / 2;
    var color = ITEM_COLORS[key] || '#e8c23a';

    if (key === 'item_coin') {
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(cx, cy, w * 0.3, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#b89a2a';
      ctx.beginPath();
      ctx.arc(cx, cy, w * 0.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = color;
      ctx.font = 'bold ' + Math.floor(w * 0.25) + 'px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('$', cx, cy);
    } else if (key === 'item_nitro') {
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.roundRect
        ? ctx.roundRect(cx - w * 0.15, cy - h * 0.3, w * 0.3, h * 0.6, w * 0.05)
        : ctx.rect(cx - w * 0.15, cy - h * 0.3, w * 0.3, h * 0.6);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold ' + Math.floor(w * 0.2) + 'px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('N', cx, cy);
    } else if (key === 'item_wrench') {
      ctx.fillStyle = color;
      ctx.fillRect(cx - w * 0.05, cy - h * 0.25, w * 0.1, h * 0.5);
      ctx.beginPath();
      ctx.arc(cx, cy - h * 0.25, w * 0.12, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#1a1a1a';
      ctx.beginPath();
      ctx.arc(cx, cy - h * 0.25, w * 0.06, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  function drawBackground(ctx, w, h, key) {
    var color = BG_COLORS[key] || '#2a3a5a';
    var horizonY = h * 0.85;

    var grad = ctx.createLinearGradient(0, 0, 0, horizonY);
    grad.addColorStop(0, color);
    grad.addColorStop(1, shadeColor(color, 40));
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, horizonY);

    ctx.fillStyle = '#3a3a3a';
    ctx.fillRect(0, horizonY, w, h - horizonY);

    if (key === 'bg_city') {
      for (var i = 0; i < 12; i++) {
        var bx = (i / 12) * w;
        var bw = w * 0.06;
        var bh = h * (0.2 + Math.random() * 0.3);
        ctx.fillStyle = '#4a4a5a';
        ctx.fillRect(bx, horizonY - bh, bw, bh);
      }
    } else if (key === 'bg_coast') {
      ctx.fillStyle = '#2a6aaa';
      ctx.fillRect(0, horizonY - h * 0.15, w, h * 0.15);
    } else if (key === 'bg_mountain') {
      ctx.fillStyle = '#3a5a3a';
      ctx.beginPath();
      ctx.moveTo(0, horizonY);
      for (var m = 0; m <= 8; m++) {
        ctx.lineTo((m / 8) * w, horizonY - h * (0.1 + Math.random() * 0.25));
      }
      ctx.lineTo(w, horizonY);
      ctx.closePath();
      ctx.fill();
    } else if (key === 'bg_night') {
      ctx.fillStyle = '#ffffff';
      for (var s = 0; s < 30; s++) {
        ctx.fillRect(Math.random() * w, Math.random() * horizonY * 0.8, 2, 2);
      }
    }
  }

  function drawLogo(ctx, w, h) {
    ctx.fillStyle = '#e8443a';
    ctx.font = 'bold ' + Math.floor(h * 0.4) + 'px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('KALKCHI', w / 2, h * 0.35);
    ctx.fillStyle = '#e8c23a';
    ctx.fillText('RUSH', w / 2, h * 0.65);
  }

  function shadeColor(hex, amt) {
    var num = parseInt(hex.replace('#', ''), 16);
    var r = Math.min(255, Math.max(0, (num >> 16) + amt));
    var g = Math.min(255, Math.max(0, ((num >> 8) & 0xff) + amt));
    var b = Math.min(255, Math.max(0, (num & 0xff) + amt));
    return '#' + ((1 << 24) + (r << 16) + (g << 8) + b).toString(16).slice(1);
  }

  function getAssetSize(key) {
    if (key.indexOf('item_') === 0) return { w: 128, h: 128 };
    if (key.indexOf('bg_') === 0) return { w: 1024, h: 512 };
    if (key === 'logo') return { w: 512, h: 256 };
    return { w: 256, h: 256 };
  }

  function generateFallback(key) {
    var size = getAssetSize(key);
    var c = makeCanvas(size.w, size.h);
    var ctx = c.getContext('2d');

    if (key.indexOf('car_p') === 0) {
      var idx = parseInt(key.slice(5), 10) - 1;
      var color = CAR_COLORS[idx] || '#e8443a';
      drawCarBack(ctx, size.w, size.h, color);
    } else if (key.indexOf('traffic_') === 0) {
      var color = TRAFFIC_COLORS[key] || '#8a8a9a';
      drawTrafficCar(ctx, size.w, size.h, color);
    } else if (key.indexOf('prop_') === 0) {
      drawProp(ctx, size.w, size.h, key);
    } else if (key.indexOf('item_') === 0) {
      drawItem(ctx, size.w, size.h, key);
    } else if (key.indexOf('bg_') === 0) {
      drawBackground(ctx, size.w, size.h, key);
    } else if (key === 'logo') {
      drawLogo(ctx, size.w, size.h);
    } else {
      ctx.fillStyle = '#8a8a8a';
      ctx.fillRect(0, 0, size.w, size.h);
      ctx.fillStyle = '#ffffff';
      ctx.font = '16px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(key, size.w / 2, size.h / 2);
    }

    canvases[key] = c;
    return c;
  }

  function loadImage(key, timeoutMs) {
    return new Promise(function (resolve) {
      var img = new W.Image();
      var settled = false;
      var timer = null;

      function settle() {
        if (settled) return;
        settled = true;
        if (timer) W.clearTimeout(timer);
        resolve(img);
      }

      timer = W.setTimeout(function () {
        logError(key, 'timeout after ' + timeoutMs + 'ms');
        settle();
      }, timeoutMs);

      img.onload = function () {
        settle();
      };

      img.onerror = function () {
        logError(key, 'load error');
        settle();
      };

      // 그림 파일이 없는 키(산·밤 배경은 코드로 그린다)는 요청하지 않고 바로 대체 그림을 쓴다
      if (NO_FILE[key]) { img.onerror = null; settle(); return; }
      img.src = 'assets/' + key + '.png';
    });
  }

  function loadAll(onProgress) {
    if (loading) return;
    loading = true;
    totalCount = ASSET_KEYS.length;
    doneCount = 0;
    progressCb = onProgress || null;

    var promises = ASSET_KEYS.map(function (key) {
      return loadImage(key, 8000).then(function (img) {
        doneCount++;
        if (progressCb) {
          try {
            progressCb(doneCount / totalCount);
          } catch (e) { /* ignore */ }
        }
        if (img.complete && img.naturalWidth > 0) {
          cache[key] = img;
        } else {
          cache[key] = null;
        }
      });
    });

    W.Promise.all(promises).then(function () {
      loading = false;
      ready = true;
      if (DD.Bus && DD.Bus.emit) {
        try {
          DD.Bus.emit('assets:ready', null);
        } catch (e) { /* ignore */ }
      }
    }).catch(function (err) {
      loading = false;
      ready = true;
      logError('all', 'Promise.all failed: ' + (err && err.message ? err.message : String(err)));
      if (DD.Bus && DD.Bus.emit) {
        try {
          DD.Bus.emit('assets:ready', null);
        } catch (e) { /* ignore */ }
      }
    });
  }

  function get(key) {
    if (cache[key] && cache[key].complete && cache[key].naturalWidth > 0) {
      return cache[key];
    }
    if (!canvases[key]) {
      generateFallback(key);
    }
    return canvases[key];
  }

  function getCanvas(key) {
    if (!canvases[key]) {
      generateFallback(key);
    }
    return canvases[key];
  }

  function isReady() {
    return ready;
  }

  function preload(onProgress) {
    loadAll(onProgress);
  }

  DD.Assets = {
    cache: cache,
    init: function () {
      loadAll(null);
    },
    get: get,
    getCanvas: getCanvas,
    isReady: isReady,
    preload: preload
  };

})();
