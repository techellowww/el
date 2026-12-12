const {execFileSync}=require('child_process'),fs=require('fs'),path=require('path');
const url=fs.readFileSync('D:/el/frontend/.env','utf8').match(/^DATABASE_URL="?([^"\r\n]+)/m)[1];const u=new URL(url);
const bin='C:/Program Files/PostgreSQL/16/bin/';const env={...process.env,PGPASSWORD:decodeURIComponent(u.password)};
const c=['-h',u.hostname,'-p',u.port,'-U',decodeURIComponent(u.username)];const dump=path.join(__dirname,'copy.dump');
const run=(x,a)=>execFileSync(bin+x+'.exe',a,{env,stdio:['ignore','inherit','inherit']});
if(process.argv[2]==='drop'){run('dropdb',[...c,'--if-exists','--force','el_app_qa']);console.log('dropped');process.exit()}
run('pg_dump',[...c,'-Fc','-f',dump,'el_app']);run('createdb',[...c,'el_app_qa']);run('pg_restore',[...c,'-d','el_app_qa',dump]);fs.unlinkSync(dump);
u.pathname='/el_app_qa';
run('psql',[...c,'-d','el_app_qa','-c','update clienthub.ch_notifications set status=\'SENT\' where status=\'QUEUED\'']);
console.log('copied');
