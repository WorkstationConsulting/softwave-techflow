const fs=require('fs');const h=fs.readFileSync(process.argv[2]||'../../apps/techflow/src/index.html','utf8');
const re=/<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/g;let m,best='';while((m=re.exec(h))){if(m[1].length>best.length)best=m[1];}
fs.writeFileSync('main_script_now.js',best);console.log('main script chars',best.length);
