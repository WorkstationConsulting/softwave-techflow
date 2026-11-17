// How different are the stylesheets and the markup of the live page and the current build (comments stripped the way production strips them)?
const fs = require('fs'), path = require('path');
const { build } = require('./build_generic'); const { scrubHtml } = require('./scrub');
(async () => {
  const live = fs.readFileSync(path.join(__dirname, 'live_now.html'), 'utf8');
  const src = fs.readFileSync(path.join(__dirname, '../../apps/techflow/src/index.html'), 'utf8');
  const built = scrubHtml(await build(src));
  const styles = (h) => [...h.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/g)].map(m => m[1]);
  const ls = styles(live), bs = styles(built);
  console.log('style blocks live', ls.length, 'built', bs.length, '| sizes live', ls.map(x => x.length).join(','), 'built', bs.map(x => x.length).join(','));
  for (let i = 0; i < Math.min(ls.length, bs.length); i++) {
    const a = ls[i].split(/\r?\n/), b = bs[i].split(/\r?\n/); const sa = new Set(a), sb = new Set(b);
    const added = b.filter(l => !sa.has(l)), removed = a.filter(l => !sb.has(l));
    console.log('block', i, 'lines live', a.length, 'built', b.length, '| only in built', added.length, '| only on live', removed.length);
    fs.writeFileSync(path.join(__dirname, '_css_added_' + i + '.txt'), added.join('\n')); fs.writeFileSync(path.join(__dirname, '_css_removed_' + i + '.txt'), removed.join('\n'));
  }
  const strip = (h) => h.replace(/<style[^>]*>[\s\S]*?<\/style>/g, '').replace(/<script[^>]*>[\s\S]*?<\/script>/g, '<script></script>');
  const la = strip(live).split(/\r?\n/), ba = strip(built).split(/\r?\n/); const sla = new Set(la), sba = new Set(ba);
  const addedM = ba.filter(l => !sla.has(l)), removedM = la.filter(l => !sba.has(l));
  console.log('markup lines live', la.length, 'built', ba.length, '| only in built', addedM.length, '| only on live', removedM.length);
  fs.writeFileSync(path.join(__dirname, '_markup_added.txt'), addedM.join('\n')); fs.writeFileSync(path.join(__dirname, '_markup_removed.txt'), removedM.join('\n'));
})();
