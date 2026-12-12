const {p}=require('./lib.js');(async()=>{const d=(await p.$queryRawUnsafe('select current_database() d'))[0].d;if(d!=='el_app_qa')throw new Error('WRONG DB '+d);
await p.emailScheduleSetting.updateMany({data:{enabled:false,dailyEnabled:false,weeklyEnabled:false,monthlyEnabled:false,smtpHost:'127.0.0.1',smtpPort:1,smtpUser:'none',smtpPass:'none',smtpFrom:'none@clienthub.local',recipients:''}});
console.log(d,'email off; clients',await p.client.count());await p.$disconnect()})();
