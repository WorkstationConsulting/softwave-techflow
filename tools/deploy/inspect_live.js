const fs=require('fs');const a=fs.readFileSync('live_now.html','utf8');
const re=/<script>([\s\S]*?)<\/script>/g;let m,i=0;
while((m=re.exec(a))){console.log('block',i++,'start',m.index,'inner len',m[1].length,'begins',JSON.stringify(m[1].slice(0,60)),'ends',JSON.stringify(m[1].slice(-60)));}
