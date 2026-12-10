/* ==========================================================================
   MOTOR DE CENAS — slides que se montam passo a passo (Reveal.js 5)
   Versão automática (padrão) ou manual (window.MOTOR_MANUAL = true ou ?manual)
   ========================================================================== */
(function () {
  'use strict';

  /* ---------- configuração ---------- */
  var MANUAL = !!window.MOTOR_MANUAL || /[?&]manual\b/.test(location.search);
  var PRIMEIRA = 2;      // segundos até a 1ª parte aparecer (modo automático)
  var INTERVALO = 4;     // segundos entre partes
  var INTERVALO_DADOS = 5.5;  // slides com data-ritmo="dados" (números) vão mais devagar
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
  // Personagens desenhados em SVG: <div data-avatar="ana"></div>
  var PRESETS = {
    ana:    { pele: '#F2C4A0', cabelo: '#3B2A20', roupa: '#47B5FF', estilo: 'longo' },
    rafa:   { pele: '#C98B62', cabelo: '#1E1B3A', roupa: '#5B4BFF', estilo: 'curto' },
    marcos: { pele: '#E8B48C', cabelo: '#8A86A8', roupa: '#22C3A0', estilo: 'careca', oculos: true },
    bia:    { pele: '#8D5A3B', cabelo: '#1E1B3A', roupa: '#FF6F59', estilo: 'coque' },
    leo:    { pele: '#F2C4A0', cabelo: '#C0662B', roupa: '#FFC63D', estilo: 'curto' }
  };
  function avatarSVG(k) {
    var o = PRESETS[k] || PRESETS.ana, h = '';
    if (o.estilo === 'longo') h = '<path d="M30 52c0-26 15-38 30-38s30 12 30 38v40H78V58H42v34H30z" fill="' + o.cabelo + '"/>';
    if (o.estilo === 'coque') h = '<circle cx="60" cy="16" r="11" fill="' + o.cabelo + '"/>';
    var topo = o.estilo === 'careca' ? '<path d="M38 44c2-14 12-20 22-20s20 6 22 20c-6-6-14-8-22-8s-16 2-22 8z" fill="' + o.cabelo + '"/>'
      : '<path d="M36 50c0-18 11-28 24-28s24 10 24 28c-7-8-15-11-24-11s-17 3-24 11z" fill="' + o.cabelo + '"/>';
    var oc = o.oculos ? '<g fill="none" stroke="#1E1B3A" stroke-width="2.5"><circle cx="51" cy="56" r="6"/><circle cx="69" cy="56" r="6"/><path d="M57 56h6"/></g>' : '';
    return '<svg viewBox="0 0 120 120" aria-hidden="true">' +
      '<circle cx="60" cy="60" r="58" fill="#FFF"/>' + h +
      '<path d="M22 118c4-22 20-32 38-32s34 10 38 32z" fill="' + o.roupa + '"/>' +
      '<rect x="52" y="74" width="16" height="16" rx="6" fill="' + o.pele + '"/>' +
      '<ellipse cx="60" cy="56" rx="22" ry="25" fill="' + o.pele + '"/>' + topo +
      '<circle cx="51" cy="57" r="2.6" fill="#1E1B3A"/><circle cx="69" cy="57" r="2.6" fill="#1E1B3A"/>' +
      '<path d="M53 67q7 6 14 0" stroke="#1E1B3A" stroke-width="2.6" fill="none" stroke-linecap="round"/>' + oc +
      '</svg>';
  }
  function buildAvatars() { $$('[data-avatar]').forEach(function (el) { el.innerHTML = avatarSVG(el.dataset.avatar); }); }

  // Grade de "rostinhos" (1 por respondente): <div class="peeps" data-peeps="29" data-on="22"></div>
  function buildPeeps() {
    var keys = Object.keys(PRESETS);
    $$('[data-peeps]').forEach(function (el) {
      var n = +el.dataset.peeps, h = '';
      var on = +(el.dataset.on || n);
      for (var i = 0; i < n; i++) h += '<i class="' + (i < on ? 'sim' : '') + '">' + avatarSVG(keys[i % keys.length]) + '</i>';
      el.innerHTML = h;
    });
  }

  // Manchas de luz no fundo de cada slide claro
  function buildBlobs() {
    $$('.reveal .slides > section:not(.escuro)').forEach(function (s) {
      if (s.querySelector('.blobs')) return;
      s.insertAdjacentHTML('afterbegin', '<div class="blobs"><i></i><i></i><i></i></div>');
    });
  }

  /* ---------- aplicação de um passo ---------- */
  function applyClasses(sec, step) {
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

  // Rostinhos acendem no passo data-at
  function applyPeeps(sec, step) { $$('[data-peeps]', sec).forEach(function (el) { el.classList.toggle('hl', step >= +(el.dataset.at || 0)); }); }

  var hooks = window.MOTOR_HOOKS || {};   // ganchos por id de slide: hooks['meu-slide'] = function(sec, step, instant){…}

  function fragCount(s) { return s.querySelectorAll('.fragment').length; }
  function applyStep(sec, step, instant) {
    if (instant) sec.classList.add('instant');
    applyClasses(sec, step); applyMv(sec, step); applyTxt(sec, step);
    applyCount(sec, step, instant); applyType(sec, step, instant); applySay(sec, step); applyTour(sec, step); applyPeeps(sec, step);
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

  buildAvatars(); buildPeeps(); buildBlobs();
  deck.initialize().then(function () {
    if (isPrint) { $$('.reveal .slides > section').forEach(function (s) { applyStep(s, 99, true); }); return; }
    onChange();
  });
  deck.on('slidechanged', onChange);
  deck.on('fragmentshown', onChange);
  deck.on('fragmenthidden', onChange);
  window.addEventListener('resize', function () { applyTour(deck.getCurrentSlide(), curStep()); });
})();
