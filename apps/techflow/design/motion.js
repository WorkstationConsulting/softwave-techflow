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
