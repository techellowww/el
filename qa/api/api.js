const T=require('./tok.js');
async function call(who,method,path,body){const r=await fetch('http://localhost:3100'+path,{method,headers:{'Content-Type':'application/json',...(who?{Cookie:'ch_session='+T[who]}:{})},body:body?JSON.stringify(body):undefined});let t=await r.text();try{t=JSON.parse(t)}catch{};return {s:r.status,b:t};}
module.exports={call,T};
if(require.main===module){(async()=>{const [who,method,path,body]=process.argv.slice(2);const r=await call(who==='none'?null:who,method,path,body?JSON.parse(body):undefined);console.log(r.s,JSON.stringify(r.b).slice(0,+process.env.MAX||600));})();}
