const {createHash}=require('crypto');
const {getR2JsonObject,putR2JsonObject}=require('../src/lib/r2TransactionArchive.ts');
const apt='kapt-A10020489',key='transactions/verified-sales/v1/'+apt+'.json.gz';
const rows=[['2026-01-20',58000,59.9754],['2026-02-06',70000,59.9934]].map(([deal_date,price,area_sqm])=>{
 const id=createHash('sha256').update([apt,deal_date,price,area_sqm,14].join('|')).digest('hex');
 return {id,source_record_id:id,apartment_id:apt,lawd_code:'41360',umd_name:'와부읍 덕소리',jibun_raw:'619',apt_name_raw:'덕소강변신일해피트리',build_year:2026,apt_seq:null,trade_type:'매매',deal_date,price,area_sqm,floor:14,is_canceled:false,source:'RTMSDataSvcAptTrade',checked_at:'2026-12-13'};
});
(async()=>{
 const prev=await getR2JsonObject(key,null);
 if(!prev)await putR2JsonObject(key,rows);
 const saved=await getR2JsonObject(key,null);
 if(JSON.stringify(saved)!==JSON.stringify(rows))throw Error('conflicting records');
 console.log(saved.length);
})();
