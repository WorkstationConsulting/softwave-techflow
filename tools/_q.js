const env=require('./lib/env');
(async()=>{const q=async(sql)=>(await fetch('https://api.supabase.com/v1/projects/'+env.supabaseRef+'/database/query',{method:'POST',headers:{Authorization:'Bearer '+env.supabaseToken,'Content-Type':'application/json'},body:JSON.stringify({query:sql})})).json();
console.log(JSON.stringify(await q(process.argv[2])).slice(0,3000));})();
