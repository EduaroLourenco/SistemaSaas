/* ==========================================================================
   MOTOR DE CENAS — slides que se montam passo a passo (Reveal.js 5)
   Versão automática (padrão) ou manual (window.MOTOR_MANUAL = true ou ?manual)
   ========================================================================== */
(function () {
  'use strict';

  /* ---------- configuração ---------- */
  var MANUAL = !!window.MOTOR_MANUAL || /[?&]manual\b/.test(location.search);
  var PRIMEIRA = 0.8;      // segundos até a 1ª parte aparecer (modo automático)
  var INTERVALO = 2.2;     // segundos entre partes
  var INTERVALO_DADOS = 3.2;  // slides com data-ritmo="dados" (números) vão mais devagar
  var isPrint = /print-pdf/.test(location.search);
  var reduced = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;

  /* ---------- utilidades ---------- */
  function $$(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }
  function pick(list, step) { var a = list.split('|'); return a[Math.min(step, a.length - 1)].trim(); }
  function fmt(v, d) { return v.toLocaleString('pt-BR', { minimumFractionDigits: d || 0, maximumFractionDigits: d || 0 }); }
  function tween(from, to, ms, fn) {
    if (!ms) { fn(to); return; }
    var t0 = performance.now();
    (function f(t) {
      var k = Math.min(1, (t - t0) / ms), e = 1 - Math.pow(1 - k, 3);
      fn(from + (to - from) * e);
      if (k < 1) requestAnimationFrame(f);
    })(t0);
  }

  /* ---------- construtores (rodam uma vez) ---------- */
  // Camada HUD: grade, varredura, cantos, rótulo do slide (data-tag) e numeração
  function buildHud() {
    var secs = $$('.reveal .slides > section'), n = secs.length;
    secs.forEach(function (s, i) {
      if (s.querySelector('.hud')) return;
      s.insertAdjacentHTML('afterbegin', '<div class="hud">' +
        (s.dataset.tag ? '<span class="hud-tag">' + s.dataset.tag + '</span>' : '') +
        '<span class="hud-n">' + String(i + 1).padStart(2, '0') + ' / ' + n + '</span></div>');
    });
  }
  // Ícone de traço: <i data-i="cart"></i>  (desenhos em <symbol id="i-cart">)
  function buildIcons() {
    $$('[data-i]').forEach(function (el) {
      el.innerHTML = '<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><use href="#i-' + el.dataset.i + '"/></svg>';
    });
  }
  // Anel de HUD: <div class="ring" data-ring="420"></div>
  function arc(c, R, a0, a1) {
    function p(a) { a = a * Math.PI / 180; return (c + R * Math.cos(a)).toFixed(1) + ' ' + (c + R * Math.sin(a)).toFixed(1); }
    return 'M' + p(a0) + 'A' + R + ' ' + R + ' 0 0 1 ' + p(a1);
  }
  function buildRings() {
    $$('[data-ring]').forEach(function (el) {
      var s = +el.dataset.ring, r = s / 2, t = '';
      for (var i = 0; i < 72; i++) {
        var a = i * 5 * Math.PI / 180, r1 = r * .85, r2 = r * (i % 6 ? .88 : .915);
        t += 'M' + (r + r1 * Math.cos(a)).toFixed(1) + ' ' + (r + r1 * Math.sin(a)).toFixed(1) + 'L' + (r + r2 * Math.cos(a)).toFixed(1) + ' ' + (r + r2 * Math.sin(a)).toFixed(1);
      }
      el.style.width = el.style.height = s + 'px';
      el.insertAdjacentHTML('afterbegin', '<svg viewBox="0 0 ' + s + ' ' + s + '" width="' + s + '" height="' + s + '" aria-hidden="true">' +
        '<circle class="r5" cx="' + r + '" cy="' + r + '" r="' + (r * .56) + '"/>' +
        '<circle class="r0" pathLength="1" cx="' + r + '" cy="' + r + '" r="' + (r - 1.5) + '"/>' +
        '<g class="rA"><circle class="r1" cx="' + r + '" cy="' + r + '" r="' + (r * .95) + '"/></g>' +
        '<path class="r2" d="' + t + '"/>' +
        '<g class="rB"><path class="r3" d="' + arc(r, r * .77, -50, 60) + '"/><path class="r3" d="' + arc(r, r * .77, 130, 240) + '"/></g>' +
        '<g class="rC"><circle class="r4" cx="' + r + '" cy="' + r + '" r="' + (r * .66) + '"/></g></svg>');
    });
  }
  // Texto que "decodifica" ao abrir o slide: <span data-decode>RÓTULO</span>
  var GLIFOS = 'ABCDEFGHJKLMNPQRSTUVWXYZ0123456789#/<>';
  function decode(sec) {
    $$('[data-decode]', sec).forEach(function (el) {
      var full = el.dataset.full || (el.dataset.full = el.textContent), t0 = performance.now();
      cancelAnimationFrame(el._raf);
      (function f(t) {
        var k = Math.min(1, (t - t0) / 650), n = Math.floor(full.length * k), out = full.slice(0, n);
        for (var i = n; i < full.length; i++) out += full[i] === ' ' ? ' ' : GLIFOS[Math.random() * GLIFOS.length | 0];
        el.textContent = out;
        if (k < 1) el._raf = requestAnimationFrame(f);
      })(t0);
    });
  }

  /* ---------- aplicação de um passo ---------- */
  function applyClasses(sec, step) {
    $$('[class*="on"],[class*="off"]', sec).forEach(function (el) {
      var c = el.getAttribute('class') || '', m = c.match(/\bon(\d+)\b/), o = c.match(/\boff(\d+)\b/);
      if (m) el.classList.toggle('vis', step >= +m[1]);
      if (o) el.classList.toggle('gone', step >= +o[1]);
    });
    for (var i = 1; i <= 12; i++) sec.classList.toggle('s' + i, step >= i);  // classes cumulativas
    sec.setAttribute('data-step', step);
  }
  // Mover elementos: data-mv="x y|x y|x y h|x y 1.2"  (left/top em px; h = escondido; número = escala)
  function applyMv(sec, step) {
    $$('[data-mv]', sec).forEach(function (el) {
      var p = pick(el.dataset.mv, step).split(/\s+/);
      el.style.left = p[0] + 'px'; el.style.top = p[1] + 'px';
      el.style.opacity = p[2] === 'h' ? 0 : 1;
      el.style.transform = (p[2] && p[2] !== 'h') ? 'scale(' + p[2] + ')' : '';
    });
  }
  // Trocar texto/classe por passo: data-txt="A|B|C"  data-cls="|ok|ok erro"
  function applyTxt(sec, step) {
    $$('[data-txt]', sec).forEach(function (el) { el.innerHTML = pick(el.dataset.txt, step); });
    $$('[data-cls]', sec).forEach(function (el) {
      el.dataset.cls.split('|').forEach(function (c) { c.trim().split(/\s+/).forEach(function (x) { x && x !== '-' && el.classList.remove(x); }); });
      var c = pick(el.dataset.cls, step); if (c && c !== '-') c.split(/\s+/).forEach(function (x) { el.classList.add(x); });
    });
  }
  // Contador: <b data-count="55.2" data-dec="1" data-at="1" data-suf="%">0</b>
  function applyCount(sec, step, instant) {
    $$('[data-count]', sec).forEach(function (el) {
      var at = +(el.dataset.at || 0), target = step >= at ? +el.dataset.count : 0, d = +(el.dataset.dec || 0);
      var pre = el.dataset.pre || '', suf = el.dataset.suf || '';
      if (el._v === target) return;
      var from = el._v || 0; el._v = target;
      tween(from, target, instant ? 0 : 1300, function (v) { el.textContent = pre + fmt(v, d) + suf; });
    });
  }
  // Máquina de escrever: <p data-type="texto" data-at="2"></p>
  function applyType(sec, step, instant) {
    $$('[data-type]', sec).forEach(function (el) {
      var at = +(el.dataset.at || 0), full = el.dataset.type;
      clearInterval(el._iv);
      if (step < at) { el.textContent = ''; return; }
      if (instant || el.textContent === full) { el.textContent = full; return; }
      var i = 0; el.textContent = '';
      el._iv = setInterval(function () { i++; el.textContent = full.slice(0, i); if (i >= full.length) clearInterval(el._iv); }, 28);
    });
  }
  // Lista de passos empilhada: <ul class="say"><li data-k="1">…</li></ul>  (todos ficam visíveis; o atual em destaque)
  function applySay(sec, step) {
    $$('.say', sec).forEach(function (ul) {
      $$('li', ul).forEach(function (li, i) {
        var k = li.dataset.k != null ? +li.dataset.k : i + 1;
        li.classList.toggle('shown', step >= k);
        li.classList.toggle('cur', step === k);
      });
    });
  }
  // Câmera sobre uma "tela" grande: .tour[data-cam="x,y,w,h|…"] > .stage[data-w][data-h]  + .spot[data-spot]
  function applyTour(sec, step) {
    $$('.tour', sec).forEach(function (t) {
      var st = t.querySelector('.stage'); if (!st) return;
      var W = +st.dataset.w, H = +st.dataset.h, bw = t.clientWidth, bh = t.clientHeight;
      var c = pick(t.dataset.cam, step).split(',').map(Number);
      var k = Math.min(bw / c[2], bh / c[3]);
      var dx = (bw - c[2] * k) / 2 - c[0] * k, dy = (bh - c[3] * k) / 2 - c[1] * k;
      st.style.width = W + 'px'; st.style.height = H + 'px';
      st.style.transform = 'translate(' + dx + 'px,' + dy + 'px) scale(' + k + ')';
      $$('.spot', t).forEach(function (sp) {
        var v = pick(sp.dataset.spot, step);
        if (v === '-') { sp.style.opacity = 0; return; }
        var r = v.split(',').map(Number);
        sp.style.opacity = 1;
        sp.style.left = (r[0] * k + dx) + 'px'; sp.style.top = (r[1] * k + dy) + 'px';
        sp.style.width = (r[2] * k) + 'px'; sp.style.height = (r[3] * k) + 'px';
      });
    });
  }


  var hooks = window.MOTOR_HOOKS || {};   // ganchos por id de slide: hooks['meu-slide'] = function(sec, step, instant){…}

  function fragCount(s) { return s.querySelectorAll('.fragment').length; }
  function applyStep(sec, step, instant) {
    if (instant) sec.classList.add('instant');
    applyClasses(sec, step); applyMv(sec, step); applyTxt(sec, step);
    applyCount(sec, step, instant); applyType(sec, step, instant); applySay(sec, step); applyTour(sec, step);
    if (hooks[sec.id]) hooks[sec.id](sec, step, instant);
    if (instant) { void sec.offsetWidth; setTimeout(function () { sec.classList.remove('instant'); }, 50); }
  }

  /* ---------- Reveal ---------- */
  var keyboard = MANUAL ? true : {
    39: function () { goSlide(1); }, 34: function () { goSlide(1); }, 32: function () { goSlide(1); }, 13: function () { goSlide(1); }, 78: function () { goSlide(1); },
    37: function () { goSlide(-1); }, 33: function () { goSlide(-1); }, 38: function () { goSlide(-1); }, 80: function () { goSlide(-1); },
    40: function () { stepNow(); }, 66: function () { stepNow(); },
    82: function () { replay(); }
  };
  var deck = new Reveal({
    width: 1920, height: 1080, margin: 0.04, minScale: 0.1, maxScale: 3, center: false, hash: true,
    controls: false, progress: true, slideNumber: false, transition: 'fade', backgroundTransition: 'fade',
    pdfSeparateFragments: false, keyboard: keyboard,
    plugins: window.RevealNotes ? [RevealNotes] : []
  });
  window.deck = deck;

  var lastSlide = null, autoTimers = [];
  function curStep() { var f = deck.getIndices().f; return typeof f === 'number' ? f + 1 : 0; }
  function onChange() {
    var s = deck.getCurrentSlide(), step = curStep();
    var entering = s !== lastSlide; lastSlide = s;
    applyStep(s, step, entering && step > 0);
    if (entering) autoBuild(s);
  }
  function clearAuto() { autoTimers.forEach(clearTimeout); autoTimers = []; }
  function autoBuild(s) {
    clearAuto();
    if (MANUAL || isPrint) return;
    var total = fragCount(s); if (!total) return;
    var h = deck.getIndices().h, v = deck.getIndices().v;
    if (reduced) { deck.slide(h, v, total - 1); return; }
    var gap = s.dataset.ritmo === 'dados' ? INTERVALO_DADOS : INTERVALO;
    for (var k = 1; k <= total; k++) (function (k) {
      autoTimers.push(setTimeout(function () {
        if (deck.getCurrentSlide() === s && curStep() < k) deck.slide(h, v, k - 1);
      }, (PRIMEIRA + gap * (k - 1)) * 1000));
    })(k);
  }
  function goSlide(delta) {
    clearAuto();
    var list = $$('.reveal .slides > section'), i = list.indexOf(deck.getCurrentSlide()) + delta;
    if (i < 0 || i >= list.length) return;
    deck.slide(i, 0, delta < 0 ? fragCount(list[i]) - 1 : -1);  // voltando: já aparece montado
  }
  function stepNow() { if (curStep() < fragCount(deck.getCurrentSlide())) deck.nextFragment(); }
  function replay() { var i = deck.getIndices(); deck.slide(i.h, i.v, -1); autoBuild(deck.getCurrentSlide()); }
  if (MANUAL) deck.addKeyBinding({ keyCode: 82, key: 'R', description: 'Repetir slide' }, function () { var i = deck.getIndices(); deck.slide(i.h, i.v, -1); });

  buildHud(); buildIcons(); buildRings();
  deck.initialize().then(function () {
    if (isPrint) { $$('.reveal .slides > section').forEach(function (s) { applyStep(s, 99, true); }); return; }
    onChange();
  });
  deck.on('slidechanged', onChange);
  deck.on('fragmentshown', onChange);
  deck.on('fragmenthidden', onChange);
  window.addEventListener('resize', function () { applyTour(deck.getCurrentSlide(), curStep()); });
})();
