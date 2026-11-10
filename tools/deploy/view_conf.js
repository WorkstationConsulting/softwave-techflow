const fs=require('fs');const raw=fs.readFileSync(__dirname+'/merged_lines.txt','utf8');
const re=/^<<<<<<< live\r?\n([\s\S]*?)^\|\|\|\|\|\|\| base\r?\n([\s\S]*?)^=======\r?\n([\s\S]*?)^>>>>>>> new\r?\n/gm;let m,i=0;const want=new Set(process.argv.slice(2).map(Number));
const lines=s=>s.split('\n').map(x=>x.replace(/^\u0001/,'')).filter(x=>x.trim()!=='');
while((m=re.exec(raw))){ if(want.has(i)){const L=lines(m[1]),B=lines(m[2]),N=lines(m[3]);const Bs=new Set(B),Ns=new Set(N),Ls=new Set(L);
console.log('===== #'+i);console.log('-- NEW inserts (not in base):');N.filter(x=>!Bs.has(x)).forEach(x=>console.log('  +',x.slice(0,150)));
console.log('-- NEW deletes (base lines not in new):');B.filter(x=>!Ns.has(x)).forEach(x=>console.log('  -',x.slice(0,150)));
console.log('-- LIVE side lines not in base:');L.filter(x=>!Bs.has(x)).forEach(x=>console.log('  L',x.slice(0,150)));
console.log('-- base lines missing from live:',B.filter(x=>!Ls.has(x)).length,'of',B.length);} i++;}
