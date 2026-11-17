const fs=require('fs');const {locateMainScript,topLevelStatements}=require('./build_generic');
const nm=(t)=>{const m=/^(?:async\s+)?(?:function\*?\s+([A-Za-z0-9_$]+)|(?:const|let|var)\s+([A-Za-z0-9_$]+))/.exec(t);return m?(m[1]||m[2]):null;};
const get=(f)=>{const m=new Map();topLevelStatements(locateMainScript(fs.readFileSync(f,'utf8')).inner).forEach(s=>{const n=nm(s.text);if(n&&!m.has(n))m.set(n,s.text)});return m;};
const L=get('live_now.html'),P=get('patched.html');const {align}=require('./hunk_patch');
for(const n of process.argv.slice(2)){console.log('=====',n);for(const s of align(L.get(n),P.get(n))){if(s.hunk)console.log('- '+s.hunk.del.join('').slice(0,500)+'\n+ '+s.hunk.add.join('').slice(0,700)+'\n');}}
