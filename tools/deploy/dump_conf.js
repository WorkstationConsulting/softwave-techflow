const fs=require('fs');const S='\u0001';const out=fs.readFileSync(__dirname+'/merged_lines.txt','utf8');
const fromLines=t=>t.split('\n'+S).join('');
fs.mkdirSync('C:/tmp/conf',{recursive:true});
const re=/^<<<<<<< live\r?\n([\s\S]*?)^\|\|\|\|\|\|\| base\r?\n([\s\S]*?)^=======\r?\n([\s\S]*?)^>>>>>>> new\r?\n/gm;let m,i=0;
while((m=re.exec(out))){fs.writeFileSync(`C:/tmp/conf/${i}_live.txt`,fromLines(m[1]));fs.writeFileSync(`C:/tmp/conf/${i}_base.txt`,fromLines(m[2]));fs.writeFileSync(`C:/tmp/conf/${i}_new.txt`,fromLines(m[3]));i++;}
console.log('dumped',i,'conflicts');
