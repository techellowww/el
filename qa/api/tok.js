const fs=require('fs');
const env=fs.readFileSync('D:/el/frontend/.env','utf8');
for(const l of env.split(/\r?\n/)){const m=l.match(/^([A-Z_]+)=(.*)$/);if(m&&!process.env[m[1]])process.env[m[1]]=m[2].replace(/^"|"$/g,'');}
const jwt=require('D:/el/frontend/node_modules/jsonwebtoken');
const U={
 admin:{userId:'user-admin-alpha',accountId:'account-alpha',email:'admin@clienthub.local',name:'Admin A',role:'ADMIN'},
 emp:{userId:'user-employee-alpha',accountId:'account-alpha',email:'employee@clienthub.local',name:'Emp A',role:'EMPLOYEE'},
 emp2:{userId:'fda34816-3a0c-488a-acac-3a7f91401d80',accountId:'account-alpha',email:'r@x',name:'Emp R',role:'EMPLOYEE'},
 beta:{userId:'c9ff228c-df7a-4a87-b766-a6a76610ca98',accountId:'account-beta',email:'beta_admin@test.com',name:'Beta Admin',role:'ADMIN'},
 betaemp:{userId:'0075b616-590e-4ec5-b651-7040224baa94',accountId:'account-beta',email:'b@x',name:'Beta Emp',role:'EMPLOYEE'},
};
module.exports=Object.fromEntries(Object.entries(U).map(([k,v])=>[k,jwt.sign(v,process.env.JWT_SECRET,{expiresIn:'1h'})]));
