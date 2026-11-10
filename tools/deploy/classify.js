const fs=require('fs');const S='\u0001';
const raw=fs.readFileSync(__dirname+'/merged_lines.txt','utf8');
const re=/^<<<<<<< live\r?\n([\s\S]*?)^\|\|\|\|\|\|\| base\r?\n([\s\S]*?)^=======\r?\n([\s\S]*?)^>>>>>>> new\r?\n/gm;let m,i=0;
const lines=s=>s.split('\n').filter(x=>x!=='');
const diffCount=(a,b)=>{const A=new Set(a),B=new Set(b);return {del:a.filter(x=>!B.has(x)).length,ins:b.filter(x=>!A.has(x)).length};};
while((m=re.exec(raw))){const L=lines(m[1]),B=lines(m[2]),N=lines(m[3]);const bn=diffCount(B,N),bl=diffCount(B,L);
console.log('#'+i,'lines live/base/new',L.length,B.length,N.length,'| base->new del',bn.del,'ins',bn.ins,'| base->live del',bl.del,'ins',bl.ins);i++;}
