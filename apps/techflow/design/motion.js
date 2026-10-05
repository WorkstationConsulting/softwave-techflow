/* TechFlow design v2: motion. A highlight that slides under the selected tab, like the segmented controls on iOS.
   Pure enhancement: if this script never runs, the selected tab still shows its own highlight (CSS fallback). */
(function () {
  var SEL = '.subtabs, .ptabs';
  var ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(function (es) { es.forEach(function (e) { place(e.target, false); }); }) : null;
  function thumbOf(c) {
    var t = c.querySelector(':scope > .tab-thumb');
    if (!t) { t = document.createElement('span'); t.className = 'tab-thumb'; t.setAttribute('aria-hidden', 'true'); c.insertBefore(t, c.firstChild); c.classList.add('has-thumb'); if (ro) ro.observe(c); }
    return t;
  }
  function place(c, animate) {
    var on = c.querySelector(':scope > .on'), t = thumbOf(c);
    if (!on || !on.offsetWidth) { t.style.opacity = '0'; return; }
    if (!animate) t.style.transition = 'none';
    t.style.opacity = '1';
    t.style.width = on.offsetWidth + 'px';
    t.style.height = on.offsetHeight + 'px';
    t.style.transform = 'translate(' + on.offsetLeft + 'px,' + on.offsetTop + 'px)';
    if (!animate) { void t.offsetWidth; t.style.transition = ''; }
  }
  function all(animate) { document.querySelectorAll(SEL).forEach(function (c) { place(c, animate); }); }
  new MutationObserver(function (muts) {
    var seen = new Set(), viewChanged = false;
    muts.forEach(function (m) {
      var el = m.target;
      if (el.classList && el.classList.contains('view')) viewChanged = true;
      var c = el.closest && el.closest(SEL);
      if (c) seen.add(c);
    });
    if (viewChanged) requestAnimationFrame(function () { all(false); });
    seen.forEach(function (c) { place(c, !viewChanged); });
  }).observe(document.body, { subtree: true, attributes: true, attributeFilter: ['class'] });
  window.addEventListener('resize', function () { all(false); });
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(function () { all(false); });
  document.addEventListener('DOMContentLoaded', function () { all(false); });
  setTimeout(function () { all(false); }, 600);
})();

/* Short table cells (dates, ids, "500 S APP") never break onto a second line. Long text cells are left to wrap. */
(function () {
  var pending = false;
  function mark() {
    pending = false;
    document.querySelectorAll('.view.on td:not(.nw)').forEach(function (td) {
      if (td.children.length === 0 && td.textContent.trim().length > 0 && td.textContent.trim().length <= 40) td.classList.add('nw');
    });
  }
  function soon() { if (!pending) { pending = true; requestAnimationFrame(mark); } }
  new MutationObserver(soon).observe(document.body, { subtree: true, childList: true });
  soon();
})();

/* Tab strips that are wider than the window: drag them, use the mouse wheel, or press the arrows that appear at the edges. */
(function () {
  function mk(cls, glyph, label) { var b = document.createElement('button'); b.type = 'button'; b.className = 'tabs-arrow ' + cls; b.setAttribute('aria-label', label); b.textContent = glyph; return b; }
  /* a short ease-out glide, so the arrows behave the same in every browser */
  function glide(c, to) {
    var max = c.scrollWidth - c.clientWidth; to = Math.max(0, Math.min(max, to));
    var from = c.scrollLeft, t0 = null, dur = 260; if (c.__glide) cancelAnimationFrame(c.__glide);
    function step(ts) { if (t0 === null) t0 = ts; var p = Math.min(1, (ts - t0) / dur), e = 1 - Math.pow(1 - p, 3); c.scrollLeft = from + (to - from) * e; if (p < 1) c.__glide = requestAnimationFrame(step); else c.__glide = 0; }
    c.__glide = requestAnimationFrame(step);
  }
  function setup(c) {
    if (c.__tabScroll) return; c.__tabScroll = true;
    var l = mk('l', '\u2039', 'Scroll tabs left'), r = mk('r', '\u203a', 'Scroll tabs right');
    c.insertBefore(l, c.firstChild); c.appendChild(r);
    function upd() { var max = c.scrollWidth - c.clientWidth; l.classList.toggle('show', c.scrollLeft > 2); r.classList.toggle('show', max > 2 && c.scrollLeft < max - 2); }
    c.addEventListener('scroll', upd, { passive: true });
    if (typeof ResizeObserver !== 'undefined') new ResizeObserver(upd).observe(c);
    window.addEventListener('resize', upd);
    l.addEventListener('click', function (e) { e.stopPropagation(); glide(c, c.scrollLeft - Math.max(180, c.clientWidth * 0.6)); });
    r.addEventListener('click', function (e) { e.stopPropagation(); glide(c, c.scrollLeft + Math.max(180, c.clientWidth * 0.6)); });
    c.addEventListener('wheel', function (e) {
      var max = c.scrollWidth - c.clientWidth; if (max <= 2 || Math.abs(e.deltaY) <= Math.abs(e.deltaX)) return;
      var next = c.scrollLeft + e.deltaY; if (next < 0 || next > max) return; c.scrollLeft = next; e.preventDefault();
    }, { passive: false });
    var down = false, moved = false, sx = 0, sl = 0;
    c.addEventListener('pointerdown', function (e) {
      if (e.pointerType !== 'mouse' || e.button !== 0 || e.target.closest('.tabs-arrow')) return;
      down = true; moved = false; sx = e.clientX; sl = c.scrollLeft;
    });
    window.addEventListener('pointermove', function (e) {
      if (!down) return; var dx = e.clientX - sx;
      if (!moved && Math.abs(dx) > 5) { moved = true; c.classList.add('dragging'); }
      if (moved) c.scrollLeft = sl - dx;
    });
    window.addEventListener('pointerup', function () { if (!down) return; down = false; c.classList.remove('dragging'); setTimeout(function () { moved = false; }, 0); });
    c.addEventListener('click', function (e) { if (moved) { e.stopPropagation(); e.preventDefault(); } }, true);
    /* keep the selected tab in view when it changes */
    new MutationObserver(function (muts) { if (!muts.some(function (mu) { return mu.target.classList && mu.target.classList.contains('stab'); })) return; var on = c.querySelector(':scope > .on'); if (on && on.offsetWidth) { var a = on.offsetLeft, b = a + on.offsetWidth; if (a < c.scrollLeft + 34) glide(c, a - 40); else if (b > c.scrollLeft + c.clientWidth - 34) glide(c, b - c.clientWidth + 40); } }).observe(c, { subtree: true, attributes: true, attributeFilter: ['class'] });
    upd();
  }
  function all() { document.querySelectorAll('#view-mywork .subtabs').forEach(setup); }
  document.addEventListener('DOMContentLoaded', all); setTimeout(all, 700);
  new MutationObserver(function () { all(); }).observe(document.body, { childList: true, subtree: true });
})();
